/**
 * tests/e2e/verify-gap1f.mjs — GAP1F 文档级母版（页脚 / 页码 / 水印）断言
 *
 * 覆盖：
 * - Inspector 页面态（无选中）出现 data-master-footer / data-master-page-number /
 *   data-master-watermark；写入走 replaceDoc（applyDoc 一步撤销），Canvas 实时反映。
 * - 页脚：设值 → doc.master.footer + Canvas 有文本 + 放映版 / 静态版导出 HTML 都有；清空 → 消失。
 * - 页码：勾选 → 每页右下 "n / N"；切页 → 数字随页变；导出 HTML 每页一份；取消勾选 → 消失。
 * - 水印：设值 → Canvas 水印文本、旋转 -30deg、opacity 0.12、pointer-events:none；导出 HTML 有。
 * - 母版元素不是 Node：不带 data-node-id、不可选中、不参与拖拽命中。
 * - serialize 归一：footer/watermark 空串不写、pageNumber 非布尔不写、合法 master 保留。
 *
 * 由 groups.mjs 在 runGap2D 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOfSlides, slide, textNode } from './fixtures.mjs';

/** React 可控 input：原生 value setter + input 事件（同 verify-gap2c 的写法）。 */
const setInputValue = (c, selector, value) =>
  c.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);

/** 两页文档，可选 master。 */
const twoPageDoc = (master) => {
  const d = docOfSlides([
    slide('mf-s1', [textNode('MT1', 80, 80, 360, 60, '第一页正文')]),
    slide('mf-s2', [textNode('MT2', 80, 80, 360, 60, '第二页正文')]),
  ]);
  if (master !== undefined) d.master = master;
  return d;
};

/** 读 Canvas 母版叠层（文本 / 水印计算样式 / 是否混进 Node）。 */
const readCanvasMaster = (c) =>
  c.eval(`(() => {
    const one = (sel) => document.querySelector('.canvas-layer ' + sel);
    const text = (sel) => { const el = one(sel); return el ? (el.textContent || '').trim() : null; };
    const wm = one('[data-master-el="watermark-text"]');
    const cs = wm ? getComputedStyle(wm) : null;
    const all = Array.from(document.querySelectorAll('[data-master-el]'));
    return {
      footer: text('[data-master-el="footer"]'),
      pageNumber: text('[data-master-el="page-number"]'),
      watermark: text('[data-master-el="watermark-text"]'),
      wmOpacity: cs ? cs.opacity : null,
      wmTransform: cs ? cs.transform : null,
      wmPointer: cs ? cs.pointerEvents : null,
      count: all.length,
      anyNodeId: all.some((el) => el.hasAttribute('data-node-id')),
      pointers: all.map((el) => getComputedStyle(el).pointerEvents),
    };
  })()`);

/** 点第 index 个缩略图切页。 */
const clickThumb = async (c, index) => {
  const p = await c.eval(`(() => {
    const el = document.querySelector('[data-thumb-index="${index}"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!p) throw new Error(`找不到缩略图 ${index}`);
  await c.clickAt(p.x, p.y);
  await sleep(300);
};

export async function runGap1F(c) {
  // ── P1 Inspector 页面态控件 + 页脚 ─────────────────────────────────────────
  await suite('GAP1F-P1 母版页脚 / 编辑 UI', async () => {
    await c.loadDoc(twoPageDoc());
    await sleep(250);

    const controls = await c.eval(`({
      section: !!document.querySelector('[data-master-section]'),
      footer: !!document.querySelector('[data-master-footer]'),
      pageNumber: !!document.querySelector('[data-master-page-number]'),
      watermark: !!document.querySelector('[data-master-watermark]'),
    })`);
    check(
      'GAP1F-P1-1 页面态（无选中）Inspector 有「母版」区块 + data-master-footer/page-number/watermark 三个控件',
      controls.section && controls.footer && controls.pageNumber && controls.watermark,
      controls,
    );

    check(
      'GAP1F-P1-2 初始无 master → 三个控件为空值（footer/watermark 空串、pageNumber 未勾选）',
      await c.eval(`(() => {
        const f = document.querySelector('[data-master-footer]');
        const w = document.querySelector('[data-master-watermark]');
        const p = document.querySelector('[data-master-page-number]');
        return !!f && !!w && !!p && f.value === '' && w.value === '' && p.checked === false;
      })()`),
    );

    await setInputValue(c, '[data-master-footer]', '母版页脚文字');
    await sleep(300);
    let doc = await c.getDoc();
    check('GAP1F-P1-3 设页脚 → doc.master.footer 落盘', doc.master && doc.master.footer === '母版页脚文字', doc.master);

    let canvas = await readCanvasMaster(c);
    check('GAP1F-P1-4 Canvas 叠加层出现页脚文本', canvas.footer === '母版页脚文字', canvas);

    check('GAP1F-P1-5 受控：data-master-footer 输入框值 = 母版页脚文字', (await c.eval(`document.querySelector('[data-master-footer]').value`)) === '母版页脚文字');

    const html = await c.exportHtml('[data-export="true"]');
    check(
      'GAP1F-P1-6 放映版导出 HTML 每页都有页脚文本 + data-master-el="footer"（2 页 = 2 份）',
      html.includes('母版页脚文字') &&
        (html.match(/data-master-el="footer"/g) ?? []).length === 2 &&
        (html.match(/>母版页脚文字</g) ?? []).length === 2,
      { footerEls: (html.match(/data-master-el="footer"/g) ?? []).length },
    );

    const staticHtml = await c.exportHtml('[data-export-static="true"]');
    check('GAP1F-P1-7 静态版导出 HTML 也带母版页脚（走同一 renderSlide）', staticHtml.includes('母版页脚文字') && staticHtml.includes('data-master-el="footer"'));

    await setInputValue(c, '[data-master-footer]', '');
    await sleep(300);
    doc = await c.getDoc();
    check('GAP1F-P1-8 清空页脚 → doc.master.footer 消失（空串 = 无页脚）', !doc.master || doc.master.footer === undefined, doc.master);
    canvas = await readCanvasMaster(c);
    check('GAP1F-P1-9 清空页脚 → Canvas 页脚消失', canvas.footer === null, canvas);

    // 撤销一步：清空前的页脚回来（每个 onChange 一步，同 GAP2C section 先例）。
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(300);
    check('GAP1F-P1-10 Ctrl+Z 一步撤销 → 页脚回到 母版页脚文字', (await c.getDoc()).master?.footer === '母版页脚文字' && (await readCanvasMaster(c)).footer === '母版页脚文字');
  });

  // ── P2 页码 ───────────────────────────────────────────────────────────────
  await suite('GAP1F-P2 页码 n / N', async () => {
    await c.loadDoc(twoPageDoc());
    await sleep(250);

    check('GAP1F-P2-1 初始未勾页码 → Canvas 无 data-master-el="page-number"', (await readCanvasMaster(c)).pageNumber === null);

    await c.clickSel('[data-master-page-number]');
    await sleep(300);
    let doc = await c.getDoc();
    check('GAP1F-P2-2 勾选 → doc.master.pageNumber === true', doc.master && doc.master.pageNumber === true, doc.master);

    let canvas = await readCanvasMaster(c);
    check('GAP1F-P2-3 第 1 页 Canvas 页码 = "1 / 2"', canvas.pageNumber === '1 / 2', canvas.pageNumber);

    await clickThumb(c, 1);
    canvas = await readCanvasMaster(c);
    check('GAP1F-P2-4 切到第 2 页 → Canvas 页码 = "2 / 2"', canvas.pageNumber === '2 / 2', canvas.pageNumber);

    const html = await c.exportHtml('[data-export="true"]');
    const pNoEls = (html.match(/data-master-el="page-number"/g) ?? []).length;
    check('GAP1F-P2-5 导出 HTML 每页一份页码元素（2 页 = 2 份）', pNoEls === 2, { pNoEls });
    check('GAP1F-P2-6 导出 HTML 含 "1 / 2" 与 "2 / 2"', html.includes('1 / 2') && html.includes('2 / 2'));

    await c.clickSel('[data-master-page-number]');
    await sleep(300);
    doc = await c.getDoc();
    check('GAP1F-P2-7 取消勾选 → doc.master.pageNumber === false（布尔仍保留）', doc.master && doc.master.pageNumber === false, doc.master);
    check('GAP1F-P2-8 取消勾选 → Canvas 页码消失', (await readCanvasMaster(c)).pageNumber === null);
  });

  // ── P3 水印 ───────────────────────────────────────────────────────────────
  await suite('GAP1F-P3 水印 / 非 Node', async () => {
    await c.loadDoc(twoPageDoc());
    await sleep(250);

    await setInputValue(c, '[data-master-watermark]', '机密');
    await sleep(300);
    let doc = await c.getDoc();
    check('GAP1F-P3-1 设水印 → doc.master.watermark 落盘', doc.master && doc.master.watermark === '机密', doc.master);

    let canvas = await readCanvasMaster(c);
    check('GAP1F-P3-2 Canvas 叠加层出现水印文字', canvas.watermark === '机密', canvas);
    check(
      'GAP1F-P3-3 水印样式：opacity 0.12、rotate(-30deg)（computed transform 非 none）、pointer-events:none',
      canvas.wmOpacity === '0.12' && canvas.wmTransform !== null && canvas.wmTransform !== 'none' && canvas.wmPointer === 'none',
      { opacity: canvas.wmOpacity, transform: canvas.wmTransform, pointer: canvas.wmPointer },
    );

    const html = await c.exportHtml('[data-export="true"]');
    check(
      'GAP1F-P3-4 导出 HTML 每页都有水印文本 + data-master-el="watermark"（2 页 = 2 份）',
      (html.match(/data-master-el="watermark"/g) ?? []).length === 2 &&
        (html.match(/>机密</g) ?? []).length === 2 &&
        html.includes('rotate(-30deg)') &&
        html.includes('opacity:0.12'),
      { wmEls: (html.match(/data-master-el="watermark"/g) ?? []).length },
    );

    canvas = await readCanvasMaster(c);
    check('GAP1F-P3-5 母版元素不是 Node（不带 data-node-id），且全部 pointer-events:none', canvas.count > 0 && !canvas.anyNodeId && canvas.pointers.every((p) => p === 'none'), canvas);

    // 点击水印中心不应选中任何节点（pointer-events:none 穿透到画布背景）。
    const wmCenter = await c.eval(`(() => {
      const el = document.querySelector('.canvas-layer [data-master-el="watermark-text"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (wmCenter) await c.clickAt(wmCenter.x, wmCenter.y);
    await sleep(250);
    check('GAP1F-P3-6 点水印中心 → 不选中任何节点（无 data-handle）', (await c.eval(`document.querySelectorAll('.canvas-page [data-handle]').length`)) === 0);
  });

  // ── P4 清空 ───────────────────────────────────────────────────────────────
  await suite('GAP1F-P4 清空母版', async () => {
    await c.loadDoc(twoPageDoc({ footer: '页脚A', watermark: '水印A' }));
    await sleep(250);
    let canvas = await readCanvasMaster(c);
    check('GAP1F-P4-1 带 master 的文档载入 → Canvas 页脚 + 水印都在', canvas.footer === '页脚A' && canvas.watermark === '水印A', canvas);

    await setInputValue(c, '[data-master-footer]', '');
    await sleep(450);
    canvas = await readCanvasMaster(c);
    check('GAP1F-P4-2 清空页脚 → 只剩水印，doc.master 仍在', canvas.footer === null && canvas.watermark === '水印A', canvas);

    await setInputValue(c, '[data-master-watermark]', '');
    await sleep(450);
    canvas = await readCanvasMaster(c);
    check('GAP1F-P4-3 清空水印 → Canvas 无任何母版元素', canvas.count === 0, canvas);
    const doc = await c.getDoc();
    check('GAP1F-P4-4 全清空 → doc.master 消失（空 master 不落盘）', doc.master === undefined, doc.master);
  });

  // ── P5 serialize 归一 ─────────────────────────────────────────────────────
  await suite('GAP1F-P5 serialize 归一', async () => {
    // 非法 master：footer/watermark 空串、pageNumber 非布尔 → 全部丢弃。
    // loadDoc 的 beforeunload 钩子写进 localStorage 的是「注入原文」，要触发一次真实落盘
    // （点「切换效果 无」→ replaceDoc → toJSON → normalizeDoc）才能读到归一后的结果。
    await c.loadDoc(twoPageDoc({ footer: '', watermark: '', pageNumber: 'yes' }));
    await sleep(250);
    await c.clickSel('[data-slide-transition="none"]');
    await sleep(300);
    let doc = await c.getDoc();
    check('GAP1F-P5-1 serialize：空串 footer/watermark + 非布尔 pageNumber → master 归一后不存在', doc.master === undefined, doc.master);
    check('GAP1F-P5-2 serialize：归一后 Canvas 无母版元素', (await readCanvasMaster(c)).count === 0);

    // 合法 master：重载后三个字段都保留，Canvas 全显示。
    await c.loadDoc(twoPageDoc({ footer: '持久页脚', pageNumber: true, watermark: '持久水印' }));
    await sleep(250);
    doc = await c.getDoc();
    check(
      'GAP1F-P5-3 serialize：合法 master 重载后 footer/pageNumber/watermark 全保留',
      doc.master && doc.master.footer === '持久页脚' && doc.master.pageNumber === true && doc.master.watermark === '持久水印',
      doc.master,
    );
    const canvas = await readCanvasMaster(c);
    check('GAP1F-P5-4 serialize：重载后 Canvas 三个母版元素都显示', canvas.footer === '持久页脚' && canvas.pageNumber === '1 / 2' && canvas.watermark === '持久水印', canvas);

    // pageNumber:false 是合法布尔：字段保留但不渲染页码。
    await c.loadDoc(twoPageDoc({ pageNumber: false }));
    await sleep(250);
    doc = await c.getDoc();
    check('GAP1F-P5-5 serialize：pageNumber:false 是合法布尔 → 归一保留 false', doc.master && doc.master.pageNumber === false, doc.master);
    check('GAP1F-P5-6 pageNumber:false → Canvas 不渲染页码元素', (await readCanvasMaster(c)).pageNumber === null);
  });
}
