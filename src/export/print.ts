/**
 * 编辑器内「导出 PDF」入口（TASK-S10 第 3 节）。
 *
 * ── 为什么是打印，而不是自己生成 PDF ──────────────────────────────────────────
 * 一份像样的 PDF 需要两件我们做不了又快又对的事：
 *   1. **CID 字体映射**：把内嵌的 woff2 子集拆成 PDF 的 Type0/CIDFontType2，重排 cmap 与 W 数组；
 *   2. **分页算法**：把绝对定位的 DOM 切成 N 页 FixedLayout，还要处理跨页元素。
 * 这两件事浏览器已经做完了，而且它打印出来的 PDF **保留文本层**（可选中、可搜索），
 * 这正是 HTML 相对"截图式 PDF"的唯一优势。所以这里只做一件事：
 * 把导出用工的那一份 HTML 塞进隐藏 iframe，请浏览器自己弹打印对话框。
 *
 * ── 与「导出」共用同一条渲染路径 ───────────────────────────────────────────
 * `loadFontFaceCss()` + `renderDocHTML()` 一行不改地复用：打印预览里的每一页，
 * 与用户双击打开的那份 HTML 是同一份字节，不存在"编辑器里对、导出错"的分叉。
 *
 * ── 这个文件**不下载任何东西** ─────────────────────────────────────────────
 * 没有 Blob、没有 <a download>、没有 URL.createObjectURL。「另存为 PDF」是用户在
 * 系统打印对话框里的选择，属于浏览器行为，JS 无法也不该跳过（见交接说明的已知限制）。
 */

import type { Doc } from '../model/types';
import { fontsUsedBy, loadFontFaceCss, renderDocHTML, renderHandoutHTML } from './renderHTML';
import { DEFAULT_PRINT_OPTIONS } from './styleSheet';
import type { PrintOptions } from './styleSheet';

/** 隐藏 iframe 的身份标记：既给自检用，也给"不留残留"用。 */
export const PRINT_FRAME_ATTR = 'data-ape-print-frame';

/**
 * 兜底拆除时限。
 *
 * 正常路径是子窗口的 `afterprint`（关掉打印对话框时触发，取消也会触发），
 * 这个定时器只防"某个实现里 print() 同步返回、afterprint 却不派发"造成的 iframe 泄漏。
 * 给足 60 秒：用户可能真的在对话框里挑纸张、看预览。
 */
const AFTERPRINT_FALLBACK_MS = 60_000;

/** srcdoc 是本地字符串，正常几十毫秒就 load；15 秒还没 load 说明环境坏了，不要无限等。 */
const LOAD_TIMEOUT_MS = 15_000;

/** 同一时刻只允许一个打印任务：连点两次不该弹两个对话框、也不该留两个 iframe。 */
let printing = false;

/** 当前是否正在打印（顶栏用它禁用按钮，避免重复点击）。 */
export const isPrinting = (): boolean => printing;

/**
 * 等子文档「排好了」再打。
 *
 * 两件事必须等：字体就绪（否则打印预览会用兜底字体分页/换行）与图片解码完成
 * （图片全是 data URL，等的是解码而不是网络）。任一失败都不阻断打印 ——
 * 打出一份"字体回退版"总比点了没反应好，而且缺字提示条在产物里本来就会亮。
 */
const waitLayoutReady = async (win: Window): Promise<void> => {
  const doc = win.document;
  try {
    if (doc.fonts) await doc.fonts.ready;
  } catch {
    /* 字体 API 不可用：按就绪处理 */
  }
  const pending: Promise<void>[] = [];
  const images = Array.from(doc.images);
  for (const img of images) {
    if (img.complete) continue;
    pending.push(
      new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      }),
    );
  }
  if (pending.length > 0) await Promise.all(pending);
};

/**
 * 把整份 HTML 打印一次。resolve = 打印对话框已关闭且 iframe 已销毁。
 *
 * iframe 用**离屏**而不是 `display: none` / `opacity: 0`：
 * - `display: none` 的 iframe 没有布局盒，Chromium 打出来是空白页（这是最经典的一个坑）；
 * - 离屏 + 真实尺寸（页宽页高）既保证排版与产物一致，用户又完全看不见。
 */
const printHTML = (html: string, w: number, h: number): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute(PRINT_FRAME_ATTR, '');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.title = '打印';
    frame.style.cssText = [
      'position:fixed',
      'left:-20000px',
      'top:0',
      `width:${w}px`,
      `height:${h}px`,
      'border:0',
      'margin:0',
      'pointer-events:none',
    ].join(';');

    let settled = false;
    let printWin: Window | null = null;
    let afterTimer = 0;
    let loadTimer = 0;

    function onAfterPrint(): void {
      teardown();
    }

    function teardown(error?: Error): void {
      if (settled) return;
      settled = true;
      window.clearTimeout(afterTimer);
      window.clearTimeout(loadTimer);
      frame.removeEventListener('load', onLoad);
      if (printWin) {
        try {
          printWin.removeEventListener('afterprint', onAfterPrint);
        } catch {
          /* 文档已经走了 */
        }
        printWin = null;
      }
      if (frame.parentNode) frame.parentNode.removeChild(frame);
      if (error) reject(error);
      else resolve();
    }

    function onLoad(): void {
      window.clearTimeout(loadTimer);
      const win = frame.contentWindow;
      if (!win) {
        teardown(new Error('打印页面的窗口不可用'));
        return;
      }
      printWin = win;
      waitLayoutReady(win)
        .catch(() => undefined)
        .then(() => {
          if (settled) return;
          // 先挂 afterprint 再 print()：print() 同步阻塞的实现里，afterprint 会在 print() 返回前就派发。
          win.addEventListener('afterprint', onAfterPrint);
          afterTimer = window.setTimeout(() => teardown(), AFTERPRINT_FALLBACK_MS);
          try {
            win.focus();
          } catch {
            /* 焦点拿不到不影响 print() */
          }
          try {
            win.print();
          } catch (err) {
            teardown(err instanceof Error ? err : new Error(String(err)));
          }
        });
    }

    frame.addEventListener('load', onLoad, { once: true });
    frame.srcdoc = html;
    document.body.appendChild(frame);
    loadTimer = window.setTimeout(() => teardown(new Error('打印页面加载超时')), LOAD_TIMEOUT_MS);
  });

/**
 * 唯一入口：把当前文档打印成 PDF（由用户在弹出的系统对话框里选「另存为 PDF」）。
 *
 * 字体先 await 再渲染 —— 与顶栏「导出」完全同一条路径；字体读不到会直接 reject，
 * 绝不"悄悄打一份回退字体的 PDF"（那种 PDF 到了别人手里排版已经变了，比报错更难查）。
 */
export const printDocHTML = async (doc: Doc, options: PrintOptions = DEFAULT_PRINT_OPTIONS): Promise<void> => {
  if (printing) return;
  printing = true;
  try {
    if (fontsUsedBy(doc).length > 0) await loadFontFaceCss();
    // S13-P2：纸张 / 页码只影响产物，不影响这条 iframe 流程。
    // iframe 的尺寸仍取画布尺寸：真正的纸张由产物的 @page 决定（preferCSSPageSize 生效）。
    // v3.23.0：handout（讲义）走独立的 A4 讲义 HTML；普通路径不受影响。
    if (options.handout === 2 || options.handout === 3 || options.handout === 6) {
      await printHTML(renderHandoutHTML(doc, options.handout), 1122.52, 793.7);
    } else {
      await printHTML(renderDocHTML(doc, options), doc.page.w, doc.page.h);
    }
  } finally {
    printing = false;
  }
};
