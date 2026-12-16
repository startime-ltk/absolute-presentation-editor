/**
 * 导出器：Doc → 单文件 HTML 字符串（纯函数，不碰 DOM、不读 store）。
 *
 * ── 唯一原则（TASK-S6 第 2 节）────────────────────────────────────────────────
 * 导出的 HTML 必须与编辑器像素级一致。做法不是「再写一套渲染」，而是
 * **直接复用 NodeView.tsx 导出的排版函数**：
 *
 *   resolveColor(value, theme)        → 颜色（含 @text 这类主题引用）
 *   textBoxStyle(node, theme)         → 文本盒的字号 / 行高 / 字重 / 对齐 / 换行策略
 *   valignToFlex(valign)              → 上下对齐 → flex 主轴
 *   alignToFlex(align)                → 左右对齐 → flex 交叉轴（表格单元格）
 *
 * 也就是说：本文件只负责「把 CSSProperties 序列化成 inline style」和「拼 HTML 结构」，
 * 一个字号、一个行高、一个对齐都不自己算。结构上逐层复刻 NodeView 的 DOM 嵌套
 * （root → 100% 定位层 → flex 对齐层 → 文本盒），因为排版结果的相等依赖于盒子链条相同。
 *
 * ── 导出时故意不同的三处（都是编辑辅助，不是内容）─────────────────────────────
 * 1. 组合：NodeView 画虚线框 + 角标，导出**不画**。子节点本来就是画布绝对坐标，
 *    slide.nodes 是扁平数组，所以照常逐个按 box 绝对定位即可。
 * 2. 选中环 / 8 个手柄 / 旋转点 / 框选矩形 / 单元格 hover：全部不渲染（那是 Canvas 的叠加层）。
 * 3. 根元素的 user-select：编辑器是 none（拖拽不要选中文字），导出是 text
 *    （A4：文字必须可选中、可搜索）。
 */

import type { CSSProperties } from 'react';
import type {
  Doc,
  ImageNode,
  LineNode,
  Node,
  ShapeNode,
  Slide,
  TableCell,
  TableNode,
  TextNode,
  TextRun,
  Theme,
} from '../model/types';
import { alignToFlex, resolveColor, textBoxStyle, valignToFlex } from '../components/NodeView';
import { buildStyleSheet } from './styleSheet';
import { buildRuntimeScript } from './runtime';

// ─────────────────────────────────────────────────────────────────────────────
// CSSProperties → inline style 字符串
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 不带单位的 CSS 属性（React 里同理：这些写数字，不加 px）。
 *
 * 关键一条：`lineHeight` 是**数字倍数**（1.4），补成 1.4px 会让行高塌成 1px —— 这是整个导出最容易翻车的地方。
 */
const UNITLESS = new Set<string>([
  'lineHeight',
  'zIndex',
  'opacity',
  'fontWeight',
  'flex',
  'flexGrow',
  'flexShrink',
  'order',
  'zoom',
  'columnCount',
  'tabSize',
  'fontSizeAdjust',
  'gridRow',
  'gridColumn',
]);

/** camelCase → kebab-case；`--x` 自定义属性原样保留；`WebkitX` → `-webkit-x`；`msX` → `-ms-x`。 */
const hyphenate = (key: string): string => {
  if (key.slice(0, 2) === '--') return key;
  if (key === 'cssFloat') return 'float';
  const dashed = key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  return dashed.slice(0, 3) === 'ms-' ? `-${dashed}` : dashed;
};

/** 颜色 / 字体名这类值里可能出现引号与分号，落进 style 属性前先中和掉。 */
const escapeAttr = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * 把一个 CSSProperties 对象序列化成 `k:v;k:v`。
 * 规则：undefined / null 跳过；数字按 UNITLESS 决定是否补 px；0 是**合法值**，不能被当成空值丢掉。
 */
export const styleToCss = (style: CSSProperties | undefined): string => {
  if (!style) return '';
  const parts: string[] = [];
  const record = style as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const raw = record[key];
    if (raw === undefined || raw === null) continue;
    const name = hyphenate(key);
    let value: string;
    if (typeof raw === 'number') {
      value = name.slice(0, 2) === '--' || UNITLESS.has(key) ? String(raw) : `${raw}px`;
    } else if (typeof raw === 'string') {
      value = raw;
    } else {
      continue;
    }
    if (value.length === 0) continue;
    parts.push(`${name}:${value}`);
  }
  return parts.join(';');
};

/** 直接产出 ` style="..."`（空则产出空字符串，不留空属性）。 */
const styleAttr = (style: CSSProperties | undefined): string => {
  const css = styleToCss(style);
  return css.length > 0 ? ` style="${escapeAttr(css)}"` : '';
};

// ─────────────────────────────────────────────────────────────────────────────
// 六种节点
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 文本节点的 run 样式。
 * NodeView 里的 `runStyle` 没有导出（导出面只有 textBoxStyle / resolveColor / valignToFlex /
 * alignToFlex / runsToText），这里按它的定义逐条复刻：只有 b / i / color 三个键，且 color 走
 * resolveColor。它不涉及任何排版数值，不存在漂移空间。
 */
const runStyle = (run: TextRun, theme: Theme): CSSProperties => {
  const style: CSSProperties = {};
  if (run.b) style.fontWeight = 700;
  if (run.i) style.fontStyle = 'italic';
  if (run.color) style.color = resolveColor(run.color, theme);
  return style;
};

/** 文本：三层盒子，与 NodeView.TextContent 一模一样（100% 定位层 → flex 对齐层 → 文本盒）。 */
const renderText = (node: TextNode, theme: Theme): string => {
  const clipLayer: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  };
  const alignLayer: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: valignToFlex(node.style.valign),
    width: '100%',
    height: '100%',
  };
  const runs = node.runs
    .map((run) => `<span${styleAttr(runStyle(run, theme))}>${escapeHtml(run.t)}</span>`)
    .join('');
  return `<div${styleAttr(clipLayer)}><div${styleAttr(alignLayer)}><div${styleAttr(
    textBoxStyle(node, theme),
  )}>${runs}</div></div></div>`;
};

/** 形状：填充 + 圆角（ellipse → 50%）+ 三角形 clip-path + 可选描边。 */
const renderShape = (node: ShapeNode, theme: Theme): string => {
  const stroke = node.stroke;
  const strokeWidth = node.strokeWidth === undefined ? 1 : node.strokeWidth;
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    background: resolveColor(node.fill, theme),
    borderRadius: node.shape === 'ellipse' ? '50%' : node.radius === undefined ? 0 : node.radius,
  };
  if (node.shape === 'triangle') {
    style.clipPath = 'polygon(50% 0%, 100% 100%, 0% 100%)';
  }
  if (stroke !== undefined && stroke.length > 0 && strokeWidth > 0) {
    style.border = `${strokeWidth}px solid ${resolveColor(stroke, theme)}`;
  }
  return `<div${styleAttr(style)}></div>`;
};

/** 图片：data URL 已经在文档里，直接内联；object-fit 与圆角跟节点走。 */
const renderImage = (node: ImageNode): string => {
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    objectFit: node.fit,
    borderRadius: node.radius === undefined ? 0 : node.radius,
    display: 'block',
  };
  return `<img src="${escapeAttr(node.src)}" alt="" draggable="false"${styleAttr(style)}>`;
};

/** 线条：绝对定位的细长盒 + rotate；箭头由样式表里的 ::after 画，颜色与尺寸走 CSS 变量。 */
const renderLine = (node: LineNode, theme: Theme): string => {
  const dx = node.x2 - node.x1;
  const dy = node.y2 - node.y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const color = resolveColor(node.stroke, theme);
  const arrowSize = Math.max(node.strokeWidth * 4, 8);

  const style = {
    position: 'absolute',
    left: node.x1,
    top: node.y1,
    width: Math.max(length, 1),
    height: Math.max(node.strokeWidth, 1),
    background: color,
    transform: `rotate(${angle}deg)`,
    transformOrigin: '0 0',
    pointerEvents: 'none',
    '--ape-color': color,
    '--ape-arrow': `${arrowSize}px`,
  } as CSSProperties;

  const frame: CSSProperties = { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' };
  return `<div${styleAttr(frame)}><div class="${node.arrow ? 'ape-line ape-line-arrow' : 'ape-line'}"${styleAttr(
    style,
  )}></div></div>`;
};

/** 表格：与 NodeView.TableContent 同构（外层 flex 列 + 每行 flex + 每格 flex 列 + 内层 span）。 */
const renderTable = (node: TableNode, theme: Theme): string => {
  const borderColor = resolveColor(node.borderColor, theme);
  const borderWidth = Math.max(node.borderWidth, 0);
  const line = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';

  const outer: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    border: borderWidth > 0 ? line : 'none',
  };

  const rows: string[] = [];
  for (let r = 0; r < node.rowHeights.length; r += 1) {
    const cells: string[] = [];
    for (let c = 0; c < node.colWidths.length; c += 1) {
      const cell: TableCell | undefined = node.cells[r * node.cols + c];
      const cellAlign = cell && cell.align ? cell.align : 'left';
      const cellValign = cell && cell.valign ? cell.valign : 'top';
      const cellStyle: CSSProperties = {
        width: node.colWidths[c],
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: alignToFlex(cellAlign),
        justifyContent: valignToFlex(cellValign),
        flexDirection: 'column',
        padding: 4,
        overflow: 'hidden',
        fontSize: node.fontSize,
        lineHeight: 1.3,
        color: theme.colors.text,
        fontWeight: cell && cell.bold ? 700 : 400,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        borderRight: borderWidth > 0 && c < node.cols - 1 ? line : 'none',
        borderBottom: borderWidth > 0 && r < node.rows - 1 ? line : 'none',
      };
      const text = escapeHtml(cell ? cell.t : '');
      cells.push(
        `<div${styleAttr(cellStyle)}><span style="width:100%;text-align:${cellAlign}">${text}</span></div>`,
      );
    }
    const rowStyle: CSSProperties = { display: 'flex', flex: '0 0 auto', height: node.rowHeights[r] };
    rows.push(`<div${styleAttr(rowStyle)}>${cells.join('')}</div>`);
  }

  return `<div${styleAttr(outer)}>${rows.join('')}</div>`;
};

/**
 * 单个节点 → HTML。
 *
 * 根元素复刻 NodeView 的 rootStyle：绝对定位、尺寸 = box、box-sizing、rotate、opacity、zIndex = 数组下标。
 * 差异只有 user-select（导出要可选）与不留任何 data-node-id（产物里不该出现编辑器的内部 id）。
 *
 * 组合返回空字符串：虚线框与「组合 · N」角标是编辑辅助，导出不渲染；
 * 子节点仍是顶层条目，由 renderSlide 逐个按自己的 box 画，位置天然正确。
 */
const renderNode = (node: Node, theme: Theme, index: number): string => {
  let content: string;
  switch (node.type) {
    case 'text':
      content = renderText(node, theme);
      break;
    case 'shape':
      content = renderShape(node, theme);
      break;
    case 'image':
      content = renderImage(node);
      break;
    case 'line':
      content = renderLine(node, theme);
      break;
    case 'table':
      content = renderTable(node, theme);
      break;
    case 'group':
      return '';
    default:
      return '';
  }

  const box = node.box;
  const rootStyle: CSSProperties = {
    position: 'absolute',
    left: box.x,
    top: box.y,
    width: box.w,
    height: box.h,
    boxSizing: 'border-box',
    transform: node.rotate === undefined ? undefined : `rotate(${node.rotate}deg)`,
    opacity: node.opacity === undefined ? 1 : node.opacity,
    zIndex: index,
    userSelect: 'text',
    WebkitUserSelect: 'text',
  };

  return `<div data-node-type="${node.type}"${styleAttr(rootStyle)}>${content}</div>`;
};

/** 一页：position: relative 的容器（.ape-slide），内部节点全部绝对定位。 */
const renderSlide = (slide: Slide, doc: Doc, index: number): string => {
  const background = slide.bg ? resolveColor(slide.bg, doc.theme) : doc.theme.colors.bg;
  const nodes = slide.nodes
    .map((node, nodeIndex) => renderNode(node, doc.theme, nodeIndex))
    .filter((html) => html.length > 0)
    .join('');
  const style: CSSProperties = { background };
  const className = index === 0 ? 'ape-slide is-active' : 'ape-slide';
  return `<section class="${className}" data-index="${index}"${styleAttr(style)}>${nodes}</section>`;
};

// ─────────────────────────────────────────────────────────────────────────────
// 文档 → 整份 HTML
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 文档里「实际用到」的字体：只有出现文本 / 表格时字体才影响排版，
 * 否则纯形状的册子不该弹出缺字提示。
 */
export const fontsUsedBy = (doc: Doc): string[] => {
  const hasText = doc.slides.some((slide) =>
    slide.nodes.some((node) => node.type === 'text' || node.type === 'table'),
  );
  if (!hasText) return [];
  const out: string[] = [];
  for (const name of [doc.theme.fonts.latin, doc.theme.fonts.cjk]) {
    if (typeof name === 'string' && name.length > 0 && !out.includes(name)) out.push(name);
  }
  return out;
};

/** 标题 → 可安全用于文件名的一段（去掉路径分隔符与控制字符）。 */
const safeTitle = (doc: Doc): string => {
  const raw = doc.meta.title.trim();
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned.length > 0 ? cleaned : '未命名';
};

/** A6：`ape-<标题或未命名>-<YYYYMMDD-HHmm>.html`。 */
export const exportFileName = (doc: Doc): string => {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
  return `ape-${safeTitle(doc)}-${stamp}.html`;
};

/** 缺字提示条骨架（默认隐藏，由放映脚本按 document.fonts.check 的结果决定是否露出）。 */
const WARN_MARKUP =
  '<div class="ape-warn" id="ape-warn" hidden><span class="ape-warn-text"></span>' +
  '<button class="ape-warn-close" type="button" aria-label="关闭">×</button></div>';

/**
 * 唯一入口：Doc → 单文件 HTML。
 *
 * 产物是自洽的：一个 `<style>`、一个内联 `<script>`、图片全是 data URL。
 * 零 `<link>`、零 `<script src>`、零 `url(http…)` —— `file://` 双击即可放映。
 */
export const renderDocHTML = (doc: Doc): string => {
  const title = doc.meta.title.trim().length > 0 ? doc.meta.title.trim() : '未命名';
  const slides = doc.slides.length > 0 ? doc.slides.map((slide, i) => renderSlide(slide, doc, i)) : [renderSlide({ id: 'empty', nodes: [], bg: null }, doc, 0)];
  const pageStyle: CSSProperties = { width: doc.page.w, height: doc.page.h };
  const runtime = buildRuntimeScript({
    w: doc.page.w,
    h: doc.page.h,
    count: doc.slides.length,
    fonts: fontsUsedBy(doc),
  });

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${buildStyleSheet(doc)}</style>
</head>
<body>
<div id="ape-deck" data-w="${doc.page.w}" data-h="${doc.page.h}"${styleAttr(pageStyle)}>
${slides.join('\n')}
</div>
<div class="ape-hud">1 / ${slides.length}</div>
${WARN_MARKUP}
<script>
${runtime}</script>
</body>
</html>
`;
};
