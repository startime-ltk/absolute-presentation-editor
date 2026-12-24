/**
 * 导出用样式表（纯字符串）。
 *
 * 边界说明（见 TASK-S6 第 2 节 / TASK-V11 第 4 节）：
 * - 这里**不放**任何字号 / 行高 / 字重 / 对齐的计算 —— 那些全部来自 NodeView.textBoxStyle()，
 *   以 inline style 的形式写进每个节点。本文件只放「排版之外」的东西：
 *   页面底色、放映容器、翻页动画、页码、缺字提示条、线段箭头伪元素，以及 v1.1 的 @font-face。
 * - 线段箭头的规则与 NodeView.tsx 里的 LINE_ARROW_CSS 逐字一致。那段常量没有被
 *   NodeView 导出（唯一 export 的是 textBoxStyle / resolveColor / valignToFlex / alignToFlex /
 *   runsToText），而箭头是 `::after` 伪元素，只能落在样式表里，所以必须在这里复刻一份；
 *   它不参与任何排版计算，颜色与尺寸仍然走节点上的 CSS 变量（--ape-color / --ape-arrow）。
 * - v1.1 起产物里有一到两段 @font-face，src 是 `data:font/woff2;base64,...`。
 *   但仍然是**零外部请求**：没有 @import、没有 <link>、没有 url(http…)，字体本体就在文件里。
 *   字体 CSS 由调用方（renderHTML.loadFontFaceCss）现算后传进来 —— 本文件不碰网络、不碰文件系统。
 */

import type { CSSProperties } from 'react';
import type { Doc } from '../model/types';
import { NODE_ANIM_CSS, resolveColor } from '../components/NodeView';

/**
 * 内嵌字体的 CSS family 名。
 *
 * 刻意**不复用** "Noto Sans SC"：用户机器上如果装了同名的旧版本，浏览器会把内嵌字体和本地
 * 字体当成同一个族来匹配，出现「有的字用内嵌、有的字用本地」的混排，字号与字宽都会飘。
 * 自定义名让内嵌字体成为一个独立的族，命中就全命中。
 */
export const EMBED_FONT_FAMILY = 'APE Embed';

// ─────────────────────────────────────────────────────────────────────────────
// GAP1F：文档级母版（页脚 / 页码 / 水印）共享样式常量
//
// Canvas.tsx 的编辑叠加层与 renderHTML.renderSlide 的导出产物**都从这里取同一份**
// CSSProperties，确保同一份文档在编辑器里与导出 HTML 里逐像素一致。样式值是纯数据，
// 不含任何运行时依赖；颜色由调用方把 resolveColor() 的结果传进来（两边主题同一口径）。
//
// 母版元素不是 Node：不带 data-node-id、pointer-events:none、user-select:none，
// 不进 selectedIds，不参与拖拽 / 命中测试。
// ─────────────────────────────────────────────────────────────────────────────

/** 页脚：每页底部居中，10-12px、@muted。 */
export const masterFooterStyle = (muted: string): CSSProperties => ({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 22,
  textAlign: 'center',
  color: muted,
  fontSize: 11,
  lineHeight: 1.4,
  whiteSpace: 'pre-wrap',
  pointerEvents: 'none',
  userSelect: 'none',
  zIndex: 5,
});

/** 页码：右下角 "n / N"，等宽字体、tabular-nums。 */
export const masterPageNumberStyle = (muted: string): CSSProperties => ({
  position: 'absolute',
  right: 22,
  bottom: 22,
  color: muted,
  fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  fontSize: 11,
  lineHeight: 1.4,
  letterSpacing: '0.08em',
  fontVariantNumeric: 'tabular-nums',
  pointerEvents: 'none',
  userSelect: 'none',
  zIndex: 5,
});

/** 水印外层：铺满整页、flex 居中；外层不旋转，避免旋转整块导致超出页边界。 */
export const MASTER_WATERMARK_BOX_STYLE: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  pointerEvents: 'none',
  userSelect: 'none',
  zIndex: 0,
};

/** 水印文字：居中大字号、旋转 -30deg、半透明 ~0.12。 */
export const masterWatermarkTextStyle = (text: string): CSSProperties => ({
  color: text,
  fontSize: 44,
  fontWeight: 700,
  letterSpacing: '0.1em',
  whiteSpace: 'nowrap',
  opacity: 0.12,
  transform: 'rotate(-30deg)',
  pointerEvents: 'none',
  userSelect: 'none',
});

/** 把字体名变成一个安全的 CSS 字符串字面量（去掉可能破坏声明块的字符）。 */
const cssFamily = (name: string): string => `"${name.replace(/["\\;{}<>]/g, '')}"`;

/**
 * 字体栈：**内嵌字体优先**，后面保留原栈作为兜底。
 *
 * 编辑器里 body 是 `"Inter", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`，
 * Inter / Noto Sans SC 正是 DEFAULT_THEME.fonts 的两个值。导出时在最前面插入 "APE Embed"：
 * 子集里有的字一定走内嵌字体（版本锁定，跨机器一致）；子集里没有的字（GB2312 以外的生僻字）
 * 依次回退到主题字体 / 微软雅黑 / 系统字体，不至于画出豆腐块。
 */
const fontStack = (doc: Doc): string => {
  const parts: string[] = [cssFamily(EMBED_FONT_FAMILY)];
  const latin = doc.theme.fonts.latin;
  const cjk = doc.theme.fonts.cjk;
  if (typeof latin === 'string' && latin.length > 0) parts.push(cssFamily(latin));
  if (typeof cjk === 'string' && cjk.length > 0) parts.push(cssFamily(cjk));
  parts.push('"Microsoft YaHei"');
  parts.push('system-ui');
  parts.push('sans-serif');
  return parts.join(', ');
};

/**
 * CSS 里 1in = 96px 是规范定死的换算（`in` 在 CSS 里不是物理英寸，是 96 个 CSS 像素）。
 * 所以 1280 × 720 px 的 16:9 画布 = 13.333in × 7.5in —— 这是 @page 里唯一可移植的写法。
 *
 * 为什么不能写 `size: 1280px 720px`：`@page` 的 size 接受 <length>，理论上 px 合法，
 * 但打印管线在部分内核（以及部分"另存为 PDF"的驱动）上会把 px 当成屏幕像素再换算一次，
 * 结果是页面被缩小或裁切。物理单位没有这个歧义 —— 这是 TASK-S10 第 9 节的硬要求。
 */
const CSS_PX_PER_INCH = 96;

/** 3 位小数，并去掉多余的 0：1280 → 13.333in、720 → 7.5in（打印驱动本身按点取整，再长没意义）。 */
const toInches = (px: number): string => {
  const fixed = (px / CSS_PX_PER_INCH).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return `${fixed}in`;
};

/**
 * 打印选项（S13-P2）。只做两个：纸张与页码。
 *
 * 定义放在 styleSheet 而不是 renderHTML：样式表要用它，而 renderHTML 已经 import 本文件，
 * 反过来定义会形成循环（即使只是类型也没必要）。renderHTML 会把它再导出一次给调用方。
 */
export interface PrintOptions {
  /** wide = 16:9（跟随画布尺寸）；a4l = A4 横向。 */
  pageSize: 'wide' | 'a4l';
  /** 页码开 / 关。默认关。 */
  pageNumbers: boolean;
  /** v3.23.0：打印附备注页（每页后面跟一页备注文本）。 */
  notesPage?: boolean;
  /** v3.23.0：讲义版式，每页 N 张（0 = 普通逐页）；2 / 3 / 6 为讲义。 */
  handout?: 0 | 2 | 3 | 6;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = { pageSize: 'wide', pageNumbers: false };

/**
 * A4 横向在 CSS 像素下的尺寸（96dpi）：297mm × 210mm。
 * 297 / 25.4 × 96 = 1122.52，210 / 25.4 × 96 = 793.70。
 *
 * `@page` 里用关键字 `A4 landscape`（比手写尺寸可靠，任务书第 10 节），
 * 但**页面盒**（打印态的 .ape-slide 宽高）必须给具体 px，否则内容无从缩放居中。
 */
const A4L_W = 1122.52;
const A4L_H = 793.7;

/**
 * A4 横向下内容的缩放系数：宽 / 高各能放多少，取小的那个。
 * 1280×720 放 A4 横向：1122.52/1280 = 0.877 < 793.7/720 = 1.102 ⇒ 0.877，
 * 于是内容上下留白（这就是任务书说的「A4 要缩放居中」）。
 */
const a4Scale = (page: { w: number; h: number }): number => {
  const k = Math.min(A4L_W / page.w, A4L_H / page.h);
  return Math.round(k * 1e6) / 1e6;
};

/**
 * `@media print` 整块（TASK-S10 第 2.2 节）。
 *
 * 屏幕态与打印态的四处根本差异，必须逐条掰回来：
 * 1. 屏幕用 `display: none/block` 只让一页参与布局 —— 打印要把**所有**页排出来，
 *    所以除了 `display: block !important`，还得把 `position: absolute` 改回 `relative`，
 *    否则 N 页全叠在 (0,0)，只会打出一页。
 * 2. 屏幕用 `transform: scale()` 适配窗口 —— print 里必须 `none !important`。
 *    注意 `!important` 在这里是**必需的**：deck 的 transform 是放映脚本写在 **inline style** 上的，
 *    而作者样式表里的 `!important` 优先级高于普通 inline 声明，这是唯一能压住它的写法。
 * 3. `html/body { height: 100% }` + `body { overflow: hidden }` + flex 居中都是屏幕态的东西：
 *    打印时 height 100% 会把 body 固定成一页高、overflow: hidden 会把第 2 页起全裁掉。
 * 4. 背景色默认**不打印**（浏览器的「背景图形」选项）—— 用 `print-color-adjust: exact` 强制带上，
 *    否则深色主题会被打成白页，与编辑器不一致。
 *
 * 分页双写：现代内核认 `break-after: page`，老内核只认 `page-break-after: always`。
 * 最后一页必须把分页取消，否则会多出一张空白页。
 *
 * deck 的高度写 `auto` 而不是页高：三页各 720px 叠起来是 2160px，
 * 固定成 720px 会让后两页变成「溢出容器」，分页结果依赖浏览器对溢出内容的处理；
 * auto 让容器高度正好等于 N × 页高，分页由每页自己的 break-after 决定（可预测）。
 */
const printMediaBlock = (doc: Doc, options: PrintOptions): string => {
  const w = doc.page.w;
  const h = doc.page.h;
  // 纸张：16:9 用画布尺寸折成英寸；A4 横向用关键字（手写尺寸会被某些驱动再换算一次）。
  const paper = options.pageSize === 'a4l' ? 'A4 landscape' : `${toInches(w)} ${toInches(h)}`;
  // 打印态的「纸」有多大：A4 固定，16:9 就是画布本身。
  const paperW = options.pageSize === 'a4l' ? A4L_W : w;
  const paperH = options.pageSize === 'a4l' ? A4L_H : h;
  // 内容承载层的打印规则：wide 保持铺满；a4l 缩放并居中（上下留白）。
  const stageCss =
    options.pageSize === 'a4l'
      ? `  .ape-slide-stage {
    position: absolute;
    left: 50%;
    top: 50%;
    width: ${w}px;
    height: ${h}px;
    transform: translate(-50%, -50%) scale(${a4Scale(doc.page)});
    transform-origin: center center;
  }`
      : `  .ape-slide-stage { width: 100%; height: 100%; }`;
  return `@media print {
  @page { size: ${paper}; margin: 0; }

  html, body { height: auto !important; background: #ffffff !important; }
  body {
    display: block !important;
    overflow: visible !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  #ape-deck {
    transform: none !important;
    transform-origin: 0 0 !important;
    display: block !important;
    /* width 在元素上是 inline style（doc.page.w），只有 !important 能压住（与 transform 同理） */
    width: ${paperW}px !important;
    height: auto !important;
    background: transparent;
  }

  .ape-slide {
    position: relative;
    display: block !important;
    left: auto;
    top: auto;
    width: ${paperW}px;
    height: ${paperH}px;
    animation: none !important;
    opacity: 1 !important;
    break-after: page;
    page-break-after: always;
  }
  .ape-slide:last-child { break-after: auto; page-break-after: auto; }

  /* 内容承载层（S13-P2）：屏幕态 100% 铺满；打印态按纸张决定是否缩放居中 */
${stageCss}

  /* 页码：只在打印时出现（任务书第 10 节）。屏幕上 .ape-page-no 是 display:none */
  .ape-page-no {
    display: block;
    position: absolute;
    left: 0;
    right: 0;
    bottom: ${Math.round(paperH * 0.024)}px;
    text-align: center;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.4;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
    color: ${resolveColor(doc.theme.colors.muted, doc.theme)};
  }

  .ape-hud, .ape-warn, #ape-warn, .ape-print-btn { display: none !important; }

  body, #ape-deck, .ape-slide {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}`;
};

/**
 * GAP1C：页切换效果（fade / slide）。
 * section 上的 data-transition 选择规则；runtime 的 paint() 每次翻页给 active slide 加 .ape-transit 重播。
 * 没有 transition 的页仍走上面的 .ape-slide.is-active 默认 ape-fade-in。
 */
export const SLIDE_TRANSITION_CSS = `
@keyframes ape-trans-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes ape-trans-slide {
  from { opacity: 0; transform: translateX(64px); }
  to { opacity: 1; }
}
.ape-slide[data-transition="fade"].ape-transit { animation: ape-trans-fade 360ms ease both; }
.ape-slide[data-transition="slide"].ape-transit { animation: ape-trans-slide 360ms ease both; }

/* v3.5：按演示需求扩展的 8 种切换（原 fade/slide 保持兼容） */
@keyframes ape-trans-wipe {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes ape-trans-zoom {
  from { opacity: 0; transform: scale(0.85); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes ape-trans-flip {
  from { opacity: 0; transform: perspective(800px) rotateY(90deg); }
  to { opacity: 1; transform: perspective(800px) rotateY(0); }
}
@keyframes ape-trans-cube {
  from { opacity: 0; transform: perspective(800px) translateX(60px) rotateY(-25deg); }
  to { opacity: 1; transform: perspective(800px) translateX(0) rotateY(0); }
}
@keyframes ape-trans-rotate {
  from { opacity: 0; transform: rotate(-8deg) scale(0.92); }
  to { opacity: 1; transform: rotate(0) scale(1); }
}
@keyframes ape-trans-blur {
  from { opacity: 0; filter: blur(12px); }
  to { opacity: 1; filter: blur(0); }
}
@keyframes ape-trans-split {
  from { clip-path: inset(0 50% 0 50%); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes ape-trans-dissolve {
  0% { opacity: 0; }
  50% { opacity: 0.5; }
  100% { opacity: 1; }
}
.ape-slide[data-transition="wipe"].ape-transit { animation: ape-trans-wipe 480ms ease both; }
.ape-slide[data-transition="zoom"].ape-transit { animation: ape-trans-zoom 420ms ease both; }
.ape-slide[data-transition="flip"].ape-transit { animation: ape-trans-flip 560ms ease both; }
.ape-slide[data-transition="cube"].ape-transit { animation: ape-trans-cube 560ms ease both; }
.ape-slide[data-transition="rotate"].ape-transit { animation: ape-trans-rotate 500ms ease both; }
.ape-slide[data-transition="blur"].ape-transit { animation: ape-trans-blur 440ms ease both; }
.ape-slide[data-transition="split"].ape-transit { animation: ape-trans-split 520ms ease both; }
.ape-slide[data-transition="dissolve"].ape-transit { animation: ape-trans-dissolve 520ms ease both; }
/* v3.15.0：平滑（Morph）切换 —— 缩放 + 柔和虚化的连续插值观感 */
@keyframes ape-trans-morph {
  from { opacity: 0; transform: scale(0.92); filter: blur(3px); }
  to { opacity: 1; transform: scale(1); filter: blur(0); }
}
.ape-slide[data-transition="morph"].ape-transit { animation: ape-trans-morph 480ms ease both; }
`;

/**
 * 生成导出产物的全部样式。
 *
 * 结构约定：
 * - body 用 flex 居中 #ape-deck —— 缩放用 transform: scale()（transform 不改变布局盒），
 *   所以布局盒始终居中，视觉盒与它同心，任意窗口比例下都是「等比 + 居中」。
 * - .ape-slide 用 display: none / block 切换（同一时刻只有一个参与布局，不会互相盖住），
 *   淡入交给 CSS 动画（display 无法过渡 opacity，用 200ms 的 keyframes 实现同样的观感）。
 *
 * @param fontFaceCss 已经拼好的 @font-face 块（含 data URL）。空字符串 = 不嵌字体（纯形状文档）。
 */
export const buildStyleSheet = (
  doc: Doc,
  fontFaceCss = '',
  options: PrintOptions = DEFAULT_PRINT_OPTIONS,
): string => {
  const bg = resolveColor(doc.theme.colors.bg, doc.theme);
  const text = resolveColor(doc.theme.colors.text, doc.theme);
  const faces = fontFaceCss.length > 0 ? `${fontFaceCss}\n` : '';
  return `${faces}*, *::before, *::after { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #14130f;
  color: ${text};
  font-family: ${fontStack(doc)};
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  user-select: text;
  -webkit-user-select: text;
}
[hidden] { display: none !important; }
/* v3.23.0：放映中按 B 黑屏 */
body.ape-blackout { background: #000 !important; }
body.ape-blackout #ape-deck, body.ape-blackout .ape-hud { visibility: hidden !important; }
/* v3.26.0：再按 B → 白屏 */
body.ape-whiteout { background: #fff !important; }
body.ape-whiteout #ape-deck, body.ape-whiteout .ape-hud { visibility: hidden !important; }
#ape-deck {
  position: relative;
  flex: 0 0 auto;
  transform-origin: center center;
  background: ${bg};
}
.ape-slide {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: none;
}
.ape-slide.is-active {
  display: block;
  animation: ape-fade-in 200ms ease both;
}
/* 内容承载层：屏幕态铺满整页（节点仍是绝对定位，坐标不受影响） */
.ape-slide-stage {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
}
/* 页码只在打印时出现：屏幕上不占位、不可见 */
.ape-page-no { display: none; }
@keyframes ape-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
.ape-hud {
  position: fixed;
  right: 16px;
  bottom: 14px;
  padding: 2px 9px;
  border-radius: 4px;
  background: rgba(20, 19, 15, 0.72);
  color: #ffffff;
  font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}
.ape-warn {
  position: fixed;
  right: 16px;
  bottom: 82px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 8px 30px 8px 12px;
  border-radius: 4px;
  background: #f6e3a0;
  color: #3a2f0c;
  font-family: "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12.5px;
  line-height: 1.5;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  user-select: text;
  -webkit-user-select: text;
}
.ape-warn-close {
  position: absolute;
  top: 50%;
  right: 5px;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: #3a2f0c;
  font-family: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  transform: translateY(-50%);
}
.ape-warn-close:hover { background: rgba(58, 47, 12, 0.14); }
.ape-print-btn {
  position: fixed;
  right: 16px;
  bottom: 44px;
  padding: 2px 9px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  background: rgba(20, 19, 15, 0.72);
  color: #ffffff;
  font-family: "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  line-height: 1.6;
  white-space: nowrap;
  opacity: 0.6;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: opacity 120ms ease;
}
.ape-print-btn:hover { opacity: 1; }
.ape-print-btn:focus-visible { opacity: 1; outline: 2px solid rgba(255, 255, 255, 0.6); outline-offset: 1px; }
.ape-line-arrow::after {
  content: "";
  position: absolute;
  top: 50%;
  right: calc(var(--ape-arrow) * -0.55);
  width: 0;
  height: 0;
  transform: translateY(-50%);
  border-top: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-bottom: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-left: var(--ape-arrow) solid var(--ape-color);
}
${printMediaBlock(doc, options)}
${SLIDE_TRANSITION_CSS}${NODE_ANIM_CSS}`;
};
