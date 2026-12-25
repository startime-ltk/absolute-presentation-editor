/**
 * 节点渲染：把 model 层的六种节点画成 DOM。
 *
 * 约定：
 * - 只读 model，不写 store。选择 / 拖拽 / 编辑这些交互全部由 Canvas 负责，
 *   本文件只接受「是否选中」「是否编辑中」「临时位移」这类渲染参数。
 * - 根元素必须带 data-node-id，Canvas 用 closest('[data-node-id]') 做命中测试。
 * - 选中环、8 个手柄、旋转点的尺寸一律按 1 / zoom 反算，
 *   因为它们处在 scale(zoom) 的 .canvas-layer 里，只有反算才能保证任意缩放下视觉粗细恒定。
 * - S7：8 个手柄可拖了。但**拖拽逻辑不在本文件**：这里只负责给每个手柄挂 `data-handle`
 *   并把 pointerEvents 打开，真正的缩放分支在 Canvas 的 handlePointerDown / handlePointerMove
 *   （命中优先级 手柄 > 节点 > 画布）。旋转点仍然只画不实现。
 * - 组合不渲染手柄：组合的 box 是子节点包围盒、只读，给个拖不动的手柄等于骗用户。
 */

import type { CSSProperties } from 'react';
import type {
  Box,
  ChartNode,
  ImageNode,
  LineNode,
  MediaNode,
  Node,
  ShapeNode,
  TableNode,
  TextNode,
  TextRun,
  Theme,
} from '../model/types';
import { DEFAULT_THEME } from '../model/factory';
import { cellRangeOf, normalizeCellRange, tableCellGrid } from '../model/ops';
import { resolveCellFill } from '../model/conditionalFormat';
import { formulaRefs } from '../model/formula';

/** v3.17.0：对象阴影预设 → CSS box-shadow。 */
const SHADOW_CSS: Record<string, string> = {
  sm: '0 1px 3px rgba(0,0,0,0.18)',
  md: '0 4px 12px rgba(0,0,0,0.22)',
  lg: '0 10px 28px rgba(0,0,0,0.28)',
};

// ─────────────────────────────────────────────────────────────────────────────
// 形状库（GAP1A）：shape 字面量 → CSS clip-path
//
// clip-path 是 CSS 属性，跟着 inline style 走：编辑器预览 / 放映版 HTML / 静态版
// 只要拿到同一个 style 对象就天然一致，不需要第二套 SVG 渲染器。
// rect 与 ellipse 不用 clip-path（ellipse 用 borderRadius:50%，描边才不会被裁掉）。
// ─────────────────────────────────────────────────────────────────────────────

export interface ShapeSpec {
  name: ShapeNode['shape'];
  label: string;
  /** CSS clip-path 值；rect / ellipse 为 undefined。 */
  clipPath?: string;
}

export const SHAPE_LIBRARY: ReadonlyArray<ShapeSpec> = [
  { name: 'rect', label: '矩形' },
  { name: 'ellipse', label: '椭圆' },
  { name: 'triangle', label: '三角形', clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' },
  { name: 'diamond', label: '菱形', clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' },
  { name: 'hexagon', label: '六边形', clipPath: 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)' },
  { name: 'star5', label: '五角星', clipPath: 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' },
  { name: 'arrowRight', label: '右箭头', clipPath: 'polygon(0 20%, 60% 20%, 60% 0, 100% 50%, 60% 100%, 60% 80%, 0 80%)' },
  { name: 'arrowLeft', label: '左箭头', clipPath: 'polygon(100% 20%, 40% 20%, 40% 0, 0 50%, 40% 100%, 40% 80%, 100% 80%)' },
  { name: 'arrowUp', label: '上箭头', clipPath: 'polygon(20% 100%, 20% 40%, 0 40%, 50% 0, 100% 40%, 80% 40%, 80% 100%)' },
  { name: 'arrowDown', label: '下箭头', clipPath: 'polygon(20% 0, 20% 60%, 0 60%, 50% 100%, 100% 60%, 80% 60%, 80% 0)' },
  { name: 'chevron', label: 'V 形', clipPath: 'polygon(0 0, 60% 0, 100% 50%, 60% 100%, 0 100%, 40% 50%)' },
  { name: 'callout', label: '标注气泡', clipPath: 'polygon(0 0, 100% 0, 100% 75%, 30% 75%, 15% 100%, 12% 75%, 0 75%)' },
  { name: 'cross', label: '十字形', clipPath: 'polygon(35% 0, 65% 0, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0 65%, 0 35%, 35% 35%)' },
  { name: 'trapezoid', label: '梯形', clipPath: 'polygon(20% 0, 80% 0, 100% 100%, 0 100%)' },
  { name: 'parallelogram', label: '平行四边形', clipPath: 'polygon(20% 0, 100% 0, 80% 100%, 0 100%)' },
  { name: 'cylinder', label: '圆柱', clipPath: 'polygon(0 8%, 50% 0, 100% 8%, 100% 92%, 50% 100%, 0 92%)' },
  { name: 'cloud', label: '云朵', clipPath: 'polygon(18% 78%, 8% 78%, 0 68%, 0 52%, 8% 42%, 20% 40%, 24% 26%, 36% 18%, 50% 20%, 58% 10%, 74% 12%, 82% 22%, 92% 26%, 100% 38%, 100% 58%, 92% 72%, 80% 78%)' },
];

/** 面板 / 测试共用的顺序：与 SHAPE_LIBRARY 一致。 */
export const SHAPE_NAMES: ReadonlyArray<ShapeNode['shape']> = SHAPE_LIBRARY.map((s) => s.name);

/**
 * v3.5：按演示需求扩展的 15 种形状。
 * 与原 SHAPE_LIBRARY 分开：verify-shapes 依赖原 17 种的顺序与数量，不能改动。
 * UI 用 data-shape-ext 标记，clip-path 仍走同一个 shapeClipPath 单一真源。
 */
export const SHAPE_LIBRARY_EXT: ReadonlyArray<ShapeSpec> = [
  { name: 'pentagon', label: '五边形', clipPath: 'polygon(50% 0, 100% 38%, 81% 100%, 19% 100%, 0 38%)' },
  { name: 'heptagon', label: '七边形', clipPath: 'polygon(50% 0, 90% 20%, 100% 65%, 75% 100%, 25% 100%, 0 65%, 10% 20%)' },
  { name: 'octagon', label: '八边形', clipPath: 'polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%)' },
  { name: 'star4', label: '四角星', clipPath: 'polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%)' },
  { name: 'star6', label: '六角星', clipPath: 'polygon(50% 0, 61% 25%, 88% 25%, 72% 43%, 82% 68%, 55% 54%, 50% 100%, 45% 54%, 18% 68%, 28% 43%, 12% 25%, 39% 25%)' },
  { name: 'star8', label: '八角星', clipPath: 'polygon(50% 0, 58% 35%, 85% 15%, 65% 42%, 100% 50%, 65% 58%, 85% 85%, 58% 65%, 50% 100%, 42% 65%, 15% 85%, 35% 58%, 0 50%, 35% 42%, 15% 15%, 42% 35%)' },
  { name: 'arrowLeftRight', label: '双向箭头', clipPath: 'polygon(0 35%, 25% 35%, 25% 15%, 55% 0, 85% 15%, 85% 35%, 100% 35%, 100% 65%, 85% 65%, 85% 85%, 55% 100%, 25% 85%, 25% 65%, 0 65%)' },
  { name: 'arrowUpDown', label: '上下箭头', clipPath: 'polygon(35% 0, 50% 15%, 65% 0, 65% 25%, 85% 25%, 85% 40%, 65% 40%, 65% 60%, 85% 60%, 85% 75%, 65% 75%, 65% 100%, 50% 85%, 35% 100%, 35% 75%, 15% 75%, 15% 60%, 35% 60%, 35% 40%, 15% 40%, 15% 25%, 35% 25%)' },
  { name: 'chevronRight', label: '右 V 形', clipPath: 'polygon(0 0, 40% 0, 100% 50%, 40% 100%, 0 100%, 60% 50%)' },
  { name: 'chevronLeft', label: '左 V 形', clipPath: 'polygon(100% 0, 60% 0, 0 50%, 60% 100%, 100% 100%, 40% 50%)' },
  { name: 'roundRect', label: '圆角矩形', clipPath: 'inset(0 round 16px)' },
  { name: 'roundTriangle', label: '圆角三角', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' },
  { name: 'donut', label: '圆环', clipPath: 'polygon(50% 0, 61% 12%, 76% 8%, 85% 22%, 100% 30%, 96% 46%, 100% 62%, 85% 72%, 76% 88%, 61% 84%, 50% 100%, 39% 84%, 24% 88%, 15% 72%, 0 62%, 4% 46%, 0 30%, 15% 22%, 24% 8%, 39% 12%)' },
  { name: 'lightning', label: '闪电', clipPath: 'polygon(55% 0, 20% 55%, 45% 55%, 35% 100%, 80% 40%, 55% 40%)' },
  { name: 'heart', label: '心形', clipPath: 'polygon(50% 88%, 15% 58%, 5% 40%, 12% 22%, 28% 18%, 40% 25%, 50% 36%, 60% 25%, 72% 18%, 88% 22%, 95% 40%, 85% 58%)' },
];

/** 单一真源：给 NodeView 渲染与 UI 下拉面板共用同一份 clip-path 定义。 */
export const shapeClipPath = (shape: ShapeNode['shape']): string | undefined => {
  const spec = SHAPE_LIBRARY.find((s) => s.name === shape) ?? SHAPE_LIBRARY_EXT.find((s) => s.name === shape);
  return spec && spec.clipPath;
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP1C：对象进场动画（编辑器 NodeView 与导出 HTML 共用同一份 keyframes 常量）
//
// 唯一源就是下面这个字符串：NodeView 在有 anim 的节点里 <style> 注入它，
// styleSheet.ts 的 buildStyleSheet 把它拼进导出 HTML 的 <style>。
// 两边选择器一致：节点根元素挂 class="ape-anim" + data-anim="fadeIn|slideUp|zoomIn"。
// keyframes 的 to 不写 transform —— 浏览器会插值回元素自身的 inline transform（rotate 不丢）。
// 导出侧初始没有 .ape-anim，由 runtime 的 paint() 在翻页时 add（重播动画）。
// ─────────────────────────────────────────────────────────────────────────────

export const NODE_ANIM_CSS = `
@keyframes ape-anim-fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes ape-anim-slideUp {
  from { opacity: 0; transform: translateY(24px); }
  to { opacity: 1; }
}
@keyframes ape-anim-zoomIn {
  from { opacity: 0; transform: scale(0.82); }
  to { opacity: 1; }
}
.ape-anim[data-anim="fadeIn"] { animation: ape-anim-fadeIn 420ms ease both; }
.ape-anim[data-anim="slideUp"] { animation: ape-anim-slideUp 420ms ease both; }
.ape-anim[data-anim="zoomIn"] { animation: ape-anim-zoomIn 420ms ease both; }

/* v3.5：按演示需求扩展 —— 进入 / 强调 / 退出三类 */
@keyframes ape-anim-flyIn {
  from { opacity: 0; transform: translateX(-48px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes ape-anim-wipeIn {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
@keyframes ape-anim-bounceIn {
  0% { opacity: 0; transform: scale(0.6); }
  60% { opacity: 1; transform: scale(1.08); }
  100% { transform: scale(1); }
}
@keyframes ape-anim-spinIn {
  from { opacity: 0; transform: rotate(-90deg) scale(0.8); }
  to { opacity: 1; transform: rotate(0) scale(1); }
}
@keyframes ape-anim-dropIn {
  from { opacity: 0; transform: translateY(-56px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes ape-anim-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.12); }
}
@keyframes ape-anim-shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-8px); }
  40%, 80% { transform: translateX(8px); }
}
@keyframes ape-anim-grow {
  from { transform: scale(1); }
  to { transform: scale(1.25); }
}
@keyframes ape-anim-bounce {
  0%, 100% { transform: translateY(0); }
  30% { transform: translateY(-18px); }
  60% { transform: translateY(-6px); }
}
@keyframes ape-anim-fadeOut {
  from { opacity: 1; }
  to { opacity: 0; }
}
@keyframes ape-anim-flyOut {
  from { opacity: 1; transform: translateX(0); }
  to { opacity: 0; transform: translateX(48px); }
}
@keyframes ape-anim-shrinkOut {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(0.6); }
}
@keyframes ape-anim-wipeOut {
  from { clip-path: inset(0 0 0 0); }
  to { clip-path: inset(0 0 0 100%); }
}
/* v3.14.2：路径动画（直线 / 弧线） */
@keyframes ape-anim-pathLine {
  0% { opacity: 0; transform: translate(-120px, 0); }
  20% { opacity: 1; }
  100% { opacity: 1; transform: translate(0, 0); }
}
@keyframes ape-anim-pathArc {
  0% { opacity: 0; transform: translate(-100px, 80px); }
  20% { opacity: 1; }
  50% { transform: translate(-40px, -24px); }
  100% { opacity: 1; transform: translate(0, 0); }
}
.ape-anim[data-anim="flyIn"] { animation: ape-anim-flyIn 480ms ease both; }
.ape-anim[data-anim="wipeIn"] { animation: ape-anim-wipeIn 520ms ease both; }
.ape-anim[data-anim="bounceIn"] { animation: ape-anim-bounceIn 620ms ease both; }
.ape-anim[data-anim="spinIn"] { animation: ape-anim-spinIn 560ms ease both; }
.ape-anim[data-anim="dropIn"] { animation: ape-anim-dropIn 480ms ease both; }
.ape-anim[data-anim="pulse"] { animation: ape-anim-pulse 700ms ease-in-out 2; }
.ape-anim[data-anim="shake"] { animation: ape-anim-shake 600ms ease-in-out; }
.ape-anim[data-anim="grow"] { animation: ape-anim-grow 500ms ease both; }
.ape-anim[data-anim="bounce"] { animation: ape-anim-bounce 700ms ease-in-out 2; }
.ape-anim[data-anim="fadeOut"] { animation: ape-anim-fadeOut 420ms ease both; }
.ape-anim[data-anim="flyOut"] { animation: ape-anim-flyOut 480ms ease both; }
.ape-anim[data-anim="shrinkOut"] { animation: ape-anim-shrinkOut 480ms ease both; }
.ape-anim[data-anim="wipeOut"] { animation: ape-anim-wipeOut 520ms ease both; }
.ape-anim[data-anim="pathLine"] { animation: ape-anim-pathLine 720ms ease-in-out both; }
.ape-anim[data-anim="pathArc"] { animation: ape-anim-pathArc 820ms ease-in-out both; }
`;

// ─────────────────────────────────────────────────────────────────────────────
// 颜色与文本工具
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 颜色解析：`@text` 这类以 @ 开头的值去 theme.colors 里取，其余当普通 CSS 色值用。
 * 主题里没有的键回退到 text 色，保证永远返回一个可用色值。
 */
export const resolveColor = (value: string, theme: Theme): string => {
  if (typeof value !== 'string' || value.length === 0) return theme.colors.text;
  if (value.charAt(0) !== '@') return value;
  const key = value.slice(1);
  const palette = theme.colors as unknown as Record<string, string | undefined>;
  const hit = palette[key];
  return typeof hit === 'string' && hit.length > 0 ? hit : theme.colors.text;
};

/** 把 runs 拼成纯文本（编辑态初始化、导出、比较都用它）。 */
export const runsToText = (runs: TextRun[]): string => runs.map((run) => run.t).join('');

/** valign → flex 主轴对齐。文本展示、文本编辑、表格单元格三处共用。 */
export const valignToFlex = (valign: TextNode['style']['valign']): CSSProperties['justifyContent'] => {
  if (valign === 'middle') return 'center';
  if (valign === 'bottom') return 'flex-end';
  return 'flex-start';
};

/** 水平对齐 → flex 交叉轴对齐（表格单元格用）。 */
export const alignToFlex = (align: 'left' | 'center' | 'right'): CSSProperties['alignItems'] => {
  if (align === 'center') return 'center';
  if (align === 'right') return 'flex-end';
  return 'flex-start';
};

/**
 * 文本盒样式：展示态与编辑态共用，保证进入 / 退出编辑时光标位置、行高、字重不跳动。
 * 只放「排版」属性，不含尺寸与定位——尺寸与定位属于节点根元素。
 */
export const textBoxStyle = (node: TextNode, theme: Theme = DEFAULT_THEME): CSSProperties => {
  const style = node.style;
  const decorations: string[] = [];
  if (style.underline) decorations.push('underline');
  if (style.strike) decorations.push('line-through');
  /** v3.17.0：文本框自动适应 —— 文字量估算超过框面积时按比例缩字号（下限 6）。 */
  const fontSize = (() => {
    if (!style.autofit) return style.size;
    const chars = node.runs.reduce((n, r) => n + r.t.length, 0) || 1;
    const area = Math.max(1, node.box.w * node.box.h);
    const need = chars * style.size * style.size * 1.2;
    if (need <= area) return style.size;
    return Math.max(6, Math.floor(style.size * Math.sqrt(area / need)));
  })();
  return {
    fontSize,
    lineHeight: style.lineHeight,
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    color: resolveColor(style.color, theme),
    textAlign: style.align,
    letterSpacing: style.letterSpacing ?? 0,
    textDecoration: decorations.length > 0 ? decorations.join(' ') : undefined,
    fontFamily: style.fontFamily,
    padding: style.padding ?? 0,
    // 段落缩进 / 段前段后（APE 深度）
    textIndent: style.indent ? Math.min(style.size * 2, style.indent) : style.bullet ? style.size : undefined,
    paddingLeft: style.indent ? style.indent : style.bullet || style.numbered ? style.size * 1.6 : undefined,
    marginTop: style.spaceBefore,
    marginBottom: style.spaceAfter,
    // 上下标用字号缩小 + 垂直对齐近似（编辑器与导出共用同一份样式）
    verticalAlign: style.superscript ? 'super' : style.subscript ? 'sub' : undefined,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    boxSizing: 'border-box',
    border: 'none',
    overflow: 'hidden',
    // v3.26.0：文字分栏（>=2 生效；CSS column-count）
    columnCount: style.columns !== undefined && style.columns >= 2 ? style.columns : undefined,
    columnGap: style.columns !== undefined && style.columns >= 2 ? 16 : undefined,
  };
};

export const runStyle = (run: TextRun, theme: Theme): CSSProperties => {
  const style: CSSProperties = {};
  if (run.b) style.fontWeight = 700;
  if (run.i) style.fontStyle = 'italic';
  // v3.19.0：渐变与描边优先于纯色（两者可叠加）
  if (run.gradient) {
    style.backgroundImage = `linear-gradient(90deg, ${resolveColor(run.gradient[0], theme)}, ${resolveColor(run.gradient[1], theme)})`;
    style.WebkitBackgroundClip = 'text';
    style.backgroundClip = 'text';
    style.color = 'transparent';
    style.WebkitTextFillColor = 'transparent';
  } else if (run.color) {
    style.color = resolveColor(run.color, theme);
  }
  if (run.stroke) {
    style.WebkitTextStroke = `${run.strokeWidth ?? 1}px ${resolveColor(run.stroke, theme)}`;
  }
  return style;
};

// ─────────────────────────────────────────────────────────────────────────────
// 图表自绘（GAP1B）：唯一算法源，编辑器 / 导出 HTML / 静态版共用
//
// chartLayout 是纯函数：输入 ChartNode + Theme，输出一串「绝对定位盒 + 可选文本」
// 的 part 描述。NodeView 把它画成 React DOM，renderHTML 把同一串 part 序列化成
// inline style 的 HTML —— 两边不各自算坐标，逐像素一致是结构性保证。
// 全部用 DOM/CSS（conic-gradient + 旋转线段），零外部图表库、零 SVG 依赖。
// ─────────────────────────────────────────────────────────────────────────────

export interface ChartPart {
  /** React key；不进 DOM。 */
  key: string;
  /** 落进 data-chart-role，e2e / 调试用。 */
  role: string;
  style: CSSProperties;
  text?: string;
}

export interface ChartLayout {
  parts: ChartPart[];
}

const CHART_PAD = 10;

const chartValue = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0;

const chartNum = (n: number): string => String(Math.round(n * 100) / 100);

/** #rgb / #rrggbb → RGB；非 hex 返回 null（调用方用 color-mix 兜底）。 */
const hexRgb = (value: string): [number, number, number] | null => {
  if (typeof value !== 'string') return null;
  let s = value.trim();
  if (s.charAt(0) === '#') s = s.slice(1);
  if (s.length === 3) s = s.split('').map((ch) => ch + ch).join('');
  if (s.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};

/**
 * 确定性调色板：主色 → 次色线性插值（hex 字节级一致，不依赖 color-mix 实现）。
 * 主题色不是 hex 时退化为 color-mix，仍然只靠 inline CSS，且两套渲染器拿到同一字符串。
 */
const chartPalette = (accent: string, muted: string, n: number): string[] => {
  if (n <= 0) return [];
  const a = hexRgb(accent);
  const b = hexRgb(muted);
  const toHex = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return Array.from({ length: n }, (_, i) => {
    if (!a || !b) {
      if (n === 1) return accent;
      const pct = Math.round(100 - (90 * i) / (n - 1));
      return `color-mix(in srgb, ${accent} ${pct}%, ${muted})`;
    }
    const t = n === 1 ? 0 : i / (n - 1);
    return `#${toHex(a[0] + (b[0] - a[0]) * t)}${toHex(a[1] + (b[1] - a[1]) * t)}${toHex(a[2] + (b[2] - a[2]) * t)}`;
  });
};

/** v3.14.2：线性趋势线（最小二乘），输出一条旋转细线 part。 */
const addTrendline = (
  push: (role: string, style: CSSProperties, text?: string) => void,
  values: number[], plotX: number, baseY: number, plotH: number,
  scaleMax: number, slot: number, color: string,
): void => {
  const n = values.length;
  if (n < 2) return;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i += 1) {
    sx += i; sy += values[i]; sxx += i * i; sxy += i * values[i];
  }
  const den = n * sxx - sx * sx;
  const b = den === 0 ? 0 : (n * sxy - sx * sy) / den;
  const a = (sy - b * sx) / n;
  const x0 = plotX + slot * 0.5;
  const x1 = plotX + slot * (n - 0.5);
  const y0 = baseY - (a / scaleMax) * plotH;
  const y1 = baseY - ((a + b * (n - 1)) / scaleMax) * plotH;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  push('trendline', {
    position: 'absolute', left: x0, top: y0 - 1,
    width: Math.max(len, 0.01), height: 2,
    background: color, opacity: 0.75, transformOrigin: '0 50%',
    transform: `rotate(${angle}deg)`, pointerEvents: 'none',
  });
};

/** v3.14.2：组合图次坐标轴系列（按自身最大值独立缩放的折线）。 */
const addSecondaryLine = (
  push: (role: string, style: CSSProperties, text?: string) => void,
  data: Array<{ label: string; value: number }>,
  plotX: number, plotW: number, baseY: number, plotH: number,
  color: string, fs: number,
): void => {
  const vals = data.map((d) => chartValue(d ? d.value : 0));
  const n = vals.length;
  if (n < 2) return;
  let secMax = 0;
  for (const v of vals) if (v > secMax) secMax = v;
  if (secMax <= 0) secMax = 1;
  const slot = plotW / n;
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < n; i += 1) {
    px.push(plotX + slot * (i + 0.5));
    py.push(baseY - (vals[i] / secMax) * plotH);
  }
  for (let i = 0; i + 1 < n; i += 1) {
    const dx = px[i + 1] - px[i], dy = py[i + 1] - py[i];
    const len = Math.sqrt(dx * dx + dy * dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    push('secondary-segment', {
      position: 'absolute', left: px[i], top: py[i] - 1,
      width: Math.max(len, 0.01), height: 2, background: color,
      transformOrigin: '0 50%', transform: `rotate(${angle}deg)`, pointerEvents: 'none',
    });
  }
  for (let i = 0; i < n; i += 1) {
    push('secondary-point', {
      position: 'absolute', left: px[i] - 3, top: py[i] - 3,
      width: 6, height: 6, borderRadius: '50%', background: color, boxSizing: 'border-box',
    });
  }
  push('secondary-axis', {
    position: 'absolute', left: plotX + plotW - 48, top: CHART_PAD, width: 48,
    height: fs * 1.4, fontSize: fs, color, textAlign: 'right', whiteSpace: 'nowrap',
    pointerEvents: 'none',
  }, chartNum(secMax));
};

/**
 * 图表布局：根据 box 尺寸算所有图形位置。空数据 / 单值 / 非有限数值全部容错。
 * 输出的每个 part 都是「绝对定位 div + 可选纯文本」，NodeView 与 renderHTML 共用。
 */
export const chartLayout = (node: ChartNode, theme: Theme): ChartLayout => {
  const parts: ChartPart[] = [];
  const fs = node.fontSize !== undefined && node.fontSize > 0 ? node.fontSize : 12;
  const labelH = fs * 1.6;
  const accent = resolveColor(node.color ?? '@accent', theme);
  const muted = theme.colors.muted;
  const textColor = theme.colors.text;
  const box = node.box;
  const plotX = CHART_PAD;
  const plotY = CHART_PAD;
  const plotW = Math.max(1, box.w - CHART_PAD * 2);
  const plotH = Math.max(1, box.h - CHART_PAD * 2 - labelH);
  const baseY = plotY + plotH;

  const push = (role: string, style: CSSProperties, text?: string): void => {
    parts.push({ key: `${role}-${parts.length}`, role, style, ...(text === undefined ? {} : { text }) });
  };

  if (!Array.isArray(node.data) || node.data.length === 0) {
    push(
      'empty',
      {
        position: 'absolute', left: 0, top: 0, width: '100%', height: '100%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: fs, color: muted, boxSizing: 'border-box',
      },
      '无数据',
    );
    return { parts };
  }

  const data = node.data;
  const values = data.map((d) => chartValue(d ? d.value : 0));
  let maxValue = 0;
  for (const v of values) if (v > maxValue) maxValue = v;
  const scaleMax = maxValue > 0 ? maxValue : 1;

  const baselineStyle: CSSProperties = {
    position: 'absolute', left: plotX, top: baseY, width: plotW, height: 1,
    background: muted, pointerEvents: 'none',
  };

  /** x 轴标签：柱 / 折线共用，槽宽 = plotW / N。 */
  const addXLabel = (i: number, centerX: number, slot: number) => {
    const d = data[i];
    parts.push({
      key: `xlabel-${i}`,
      role: 'x-label',
      style: {
        position: 'absolute',
        left: centerX - slot / 2,
        top: baseY + 2,
        width: slot,
        height: Math.max(1, labelH - 2),
        boxSizing: 'border-box',
        fontSize: fs,
        lineHeight: 1.3,
        color: muted,
        textAlign: 'center',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
      },
      text: d && typeof d.label === 'string' ? d.label : '',
    });
  };

  if (node.chart === 'bar' || node.chart === 'column') {
    parts.push({ key: 'baseline', role: 'baseline', style: baselineStyle });
    const slot = plotW / data.length;
    const barW = Math.max(1, slot * 0.6);
    for (let i = 0; i < data.length; i += 1) {
      const v = values[i];
      const h = (v / scaleMax) * plotH;
      const left = plotX + slot * i + (slot - barW) / 2;
      const top = baseY - h;
      parts.push({
        key: `bar-${i}`,
        role: 'bar',
        style: {
          position: 'absolute', left, top, width: barW, height: h,
          boxSizing: 'border-box', background: accent,
        },
      });
      const centerX = plotX + slot * (i + 0.5);
      addXLabel(i, centerX, slot);
      if (node.showValues) {
        parts.push({
          key: `value-${i}`,
          role: 'value',
          style: {
            position: 'absolute', left: plotX + slot * i,
            top: Math.max(plotY - fs * 1.4, top - fs * 1.4),
            width: slot, height: fs * 1.4, fontSize: fs, lineHeight: 1.3,
            color: textColor, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden',
          },
          text: chartNum(v),
        });
      }
      if (node.trendline) addTrendline(push, values, plotX, baseY, plotH, scaleMax, slot, textColor);
      if (node.secondaryData && node.secondaryData.length > 0) {
        addSecondaryLine(push, node.secondaryData, plotX, plotW, baseY, plotH, chartPalette(accent, muted, 2)[1], fs);
      }
    }
    return { parts };
  }

  if (node.chart === 'barH') {
    // v3.5：横向条形 —— 数值沿 X 轴，标签在左侧。
    parts.push({ key: 'baseline', role: 'baseline', style: baseline(plotX, plotY + plotH, plotW, muted) });
    const rowH = plotH / Math.max(1, data.length);
    const barH = Math.max(1, rowH * 0.6);
    for (let i = 0; i < data.length; i += 1) {
      const v = values[i];
      const w = (v / scaleMax) * plotW;
      const top = plotY + rowH * i + (rowH - barH) / 2;
      parts.push({
        key: `barh-${i}`,
        role: 'bar',
        style: {
          position: 'absolute', left: plotX, top, width: w, height: barH,
          boxSizing: 'border-box', background: accent,
        },
      });
      const label = typeof data[i].label === 'string' ? data[i].label : '';
      parts.push({
        key: `ylabel-${i}`,
        role: 'y-label',
        style: {
          position: 'absolute', left: plotX + w + 6, top,
          height: barH, fontSize: fs, lineHeight: `${barH}px`, color: textColor,
          whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box',
        },
        text: label,
      });
    }
    return { parts };
  }

  if (node.chart === 'line' || node.chart === 'area') {
    if (node.chart === 'area') {
      // v3.5：面积图 —— 每条折线段下补一层淡色填充（用细长盒 + rotate 近似）。
      const slot = plotW / data.length;
      const px: number[] = [];
      const py: number[] = [];
      for (let i = 0; i < data.length; i += 1) {
        px.push(plotX + slot * (i + 0.5));
        py.push(baseY - (values[i] / scaleMax) * plotH);
      }
      for (let i = 0; i + 1 < px.length; i += 1) {
        const dx = px[i + 1] - px[i];
        const dy = py[i + 1] - py[i];
        const len = Math.sqrt(dx * dx + dy * dy);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        parts.push({
          key: `area-${i}`,
          role: 'area',
          style: {
            position: 'absolute', left: px[i], top: py[i],
            width: Math.max(len, 0.01), height: baseY - Math.min(py[i], py[i + 1]),
            background: accent, opacity: 0.14, transformOrigin: '0 0',
            transform: `rotate(${angle}deg)`, pointerEvents: 'none',
          },
        });
      }
    }
    parts.push({ key: 'baseline', role: 'baseline', style: baseline(plotX, baseY, plotW, muted) });
    const slot = plotW / data.length;
    const px: number[] = [];
    const py: number[] = [];
    for (let i = 0; i < data.length; i += 1) {
      px.push(plotX + slot * (i + 0.5));
      py.push(baseY - (values[i] / scaleMax) * plotH);
    }
    // 折线段：绝对定位的细长盒 + rotate（与 LineContent 同一套路，无需 SVG）。
    for (let i = 0; i + 1 < px.length; i += 1) {
      const dx = px[i + 1] - px[i];
      const dy = py[i + 1] - py[i];
      const len = Math.sqrt(dx * dx + dy * dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      parts.push({
        key: `seg-${i}`,
        role: 'line-segment',
        style: {
          position: 'absolute', left: px[i], top: py[i] - 1,
          width: Math.max(len, 0.01), height: 2,
          background: accent, transformOrigin: '0 50%',
          transform: `rotate(${angle}deg)`, pointerEvents: 'none',
        },
      });
    }
    for (let i = 0; i < px.length; i += 1) {
      parts.push({
        key: `point-${i}`,
        role: 'line-point',
        style: {
          position: 'absolute', left: px[i] - 3, top: py[i] - 3,
          width: 6, height: 6, borderRadius: '50%', background: accent,
          boxSizing: 'border-box',
        },
      });
      parts.push({
        key: `xlabel-${i}`,
        role: 'x-label',
        style: {
          position: 'absolute', left: plotX + slot * i, top: baseY + 2,
          width: slot, height: Math.max(1, labelH - 2),
          fontSize: fs, lineHeight: 1.3, color: muted, textAlign: 'center',
          whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box',
        },
        text: typeof data[i].label === 'string' ? data[i].label : '',
      });
      if (node.showValues) {
        parts.push({
          key: `value-${i}`,
          role: 'value',
          style: {
            position: 'absolute', left: plotX + slot * i,
            top: Math.max(plotY - fs * 1.4, py[i] - fs * 1.4),
            width: slot, height: fs * 1.4,
            fontSize: fs, lineHeight: 1.3, color: textColor, textAlign: 'center',
            whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box',
          },
          text: chartNum(values[i]),
        });
      }
      if (node.trendline) addTrendline(push, values, plotX, baseY, plotH, scaleMax, slot, textColor);
      if (node.secondaryData && node.secondaryData.length > 0) {
        addSecondaryLine(push, node.secondaryData, plotX, plotW, baseY, plotH, chartPalette(accent, muted, 2)[1], fs);
      }
    }
    return { parts };
  }

  // pie（含所有非 bar/line 的兜底）：conic-gradient + 图例。
  const total = values.reduce((sum, v) => sum + v, 0);
  if (!(total > 0)) {
    parts.push({ key: 'empty', role: 'empty', style: emptyFs(fs, muted), text: '无数据' });
    return { parts };
  }
  const colors = chartPalette(accent, muted, values.length);
  const legendW = Math.min(160, plotW * 0.42);
  const pieSize = Math.max(1, Math.min(plotH, plotW - legendW - 12));
  const pieLeft = plotX;
  const pieTop = plotY + (plotH - pieSize) / 2;
  let acc = 0;
  const stops = values.map((v, i) => {
    const from = acc;
    acc += (v / total) * 100;
    return `${colors[i]} ${chartNum(from)}% ${chartNum(acc)}%`;
  });
  parts.push({
    key: 'pie',
    role: 'pie',
    style: {
      position: 'absolute', left: pieLeft, top: pieTop,
      width: pieSize, height: pieSize, borderRadius: '50%',
      background: `conic-gradient(${stops.join(',')})`,
      boxSizing: 'border-box',
    },
  });
  if (node.chart === 'donut') {
    // v3.5：环形图 —— 中心挖空（用页面背景色圆形盖住中心）。
    const hole = pieSize * 0.55;
    parts.push({
      key: 'donut-hole',
      role: 'donut-hole',
      style: {
        position: 'absolute', left: pieLeft + (pieSize - hole) / 2, top: pieTop + (pieSize - hole) / 2,
        width: hole, height: hole, borderRadius: '50%',
        background: resolveColor(theme.colors.bg, theme), boxSizing: 'border-box',
      },
    });
  }
  const lx = pieLeft + pieSize + 12;
  const lw = Math.max(1, plotX + plotW - lx);
  const rowH = fs * 1.7;
  const swatch = Math.max(4, Math.min(10, rowH * 0.6));
  for (let i = 0; i < values.length; i += 1) {
    const ly = pieTop + i * rowH;
    if (ly + rowH > pieTop + pieSize + rowH) break;
    parts.push({
      key: `swatch-${i}`,
      role: 'legend-swatch',
      style: {
        position: 'absolute', left: lx, top: ly + (rowH - swatch) / 2,
        width: swatch, height: swatch, background: colors[i], boxSizing: 'border-box',
      },
    });
    const pct = chartNum((values[i] / total) * 100);
    const label = typeof data[i].label === 'string' ? data[i].label : '';
    parts.push({
      key: `legend-${i}`,
      role: 'legend-label',
      style: {
        position: 'absolute', left: lx + swatch + 6, top: ly,
        width: Math.max(1, lw - swatch - 6), height: rowH,
        fontSize: fs, lineHeight: `${rowH}px`, color: textColor,
        whiteSpace: 'nowrap', overflow: 'hidden', boxSizing: 'border-box',
      },
      text: node.showValues ? `${label} ${pct}%（${chartNum(values[i])}）` : `${label} ${pct}%`,
    });
  }
  return { parts };
};

/** 基线小工具（折线用）。 */
const baseline = (x: number, y: number, w: number, muted: string): CSSProperties => ({
  position: 'absolute', left: x, top: y, width: w, height: 1,
  background: muted, pointerEvents: 'none',
});

/** 空态文字：整盒居中。 */
const emptyFs = (fs: number, muted: string): CSSProperties => ({
  position: 'absolute', left: 0, top: 0, width: '100%', height: '100%',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  fontSize: fs, color: muted,
});

// ─────────────────────────────────────────────────────────────────────────────
// 线段箭头：::after 只能靠伪元素，这里自带一段样式表，颜色与尺寸走 CSS 变量
// ─────────────────────────────────────────────────────────────────────────────

const LINE_ARROW_CSS = `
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
`;

// ─────────────────────────────────────────────────────────────────────────────
// GAP1D：媒体节点（video / audio）—— 原生 <video> / <audio>，零第三方播放器
//
// NodeView 与 renderHTML 共用同一套属性映射（mediaAttrs）和同一组样式常量
// （mediaVideoStyle / mediaAudioStyle / mediaEmptyStyle），两边逐条一致。
// ─────────────────────────────────────────────────────────────────────────────

/** 空 src 占位框文字（NodeView 与 renderHTML 共用）。 */
export const MEDIA_EMPTY_TEXT = '未选择媒体';

export interface MediaAttrs {
  media: 'video' | 'audio';
  src: string;
  controls: boolean;
  autoplay: boolean;
  loop: boolean;
  poster: string | undefined;
}

/**
 * 节点 → 原生媒体元素的统一属性映射。
 * controls 默认 true（只有显式 false 才关）；autoplay / loop 默认 false；
 * poster 只有 video 才生效（audio 没有这个属性）。
 */
export const mediaAttrs = (node: MediaNode): MediaAttrs => ({
  media: node.media === 'audio' ? 'audio' : 'video',
  src: typeof node.src === 'string' ? node.src : '',
  controls: node.controls !== false,
  autoplay: node.autoplay === true,
  loop: node.loop === true,
  poster:
    node.media !== 'audio' && typeof node.poster === 'string' && node.poster.length > 0
      ? node.poster
      : undefined,
});

/** video：填满 box，object-fit: contain（不裁切）。 */
export const mediaVideoStyle: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  display: 'block',
};

/** audio：宽度 100%，高度按 box。 */
export const mediaAudioStyle: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  display: 'block',
};

/** 空 src 占位框：虚线边框 + 居中「未选择媒体」。 */
export const mediaEmptyStyle = (theme: Theme): CSSProperties => ({
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  border: `1px dashed ${theme.colors.muted}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: theme.colors.muted,
  fontSize: 13,
});

// ─────────────────────────────────────────────────────────────────────────────
// 各类型节点内容
// ─────────────────────────────────────────────────────────────────────────────

function TextContent({ node, theme, editing }: { node: TextNode; theme: Theme; editing: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: valignToFlex(node.style.valign),
          width: '100%',
          height: '100%',
        }}
      >
        {editing ? null : (
          <div style={textBoxStyle(node, theme)}>
            {node.runs.map((run, index) => (
              <span key={index} style={runStyle(run, theme)}>
                {run.pinyin && run.pinyin.some((p) => p.length > 0)
                  ? Array.from(run.t).map((ch, ci) =>
                      run.pinyin![ci] ? (
                        <ruby key={ci} data-pinyin="true">
                          {ch}
                          <rt style={{ fontSize: '0.45em', fontWeight: 400 }}>{run.pinyin![ci]}</rt>
                        </ruby>
                      ) : (
                        ch
                      ),
                    )
                  : run.t}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ShapeContent({ node, theme }: { node: ShapeNode; theme: Theme }) {
  const stroke = node.stroke;
  const strokeWidth = node.strokeWidth === undefined ? 1 : node.strokeWidth;
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    background: node.gradient
      ? `linear-gradient(135deg, ${resolveColor(node.gradient.from, theme)}, ${resolveColor(node.gradient.to, theme)})`
      : resolveColor(node.fill, theme),
    borderRadius: node.shape === 'ellipse' ? '50%' : node.radius === undefined ? 0 : node.radius,
  };
  const clip = shapeClipPath(node.shape);
  if (clip !== undefined) {
    style.clipPath = clip;
  }
  if (stroke !== undefined && stroke.length > 0 && strokeWidth > 0) {
    style.border = `${strokeWidth}px solid ${resolveColor(stroke, theme)}`;
  }
  return <div data-shape={node.shape} style={style} />;
}

/** v3.16.0：图片滤镜预设 → CSS filter 值。 */
const IMAGE_FILTER_CSS: Record<string, string> = {
  grayscale: 'grayscale(1)',
  sepia: 'sepia(0.8)',
  invert: 'invert(1)',
  brighten: 'brightness(1.25)',
  contrast: 'contrast(1.4)',
};

function ImageContent({ node, theme }: { node: ImageNode; theme: Theme }) {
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
  if (node.filter !== undefined && IMAGE_FILTER_CSS[node.filter] !== undefined) {
    style.filter = IMAGE_FILTER_CSS[node.filter];
  }
  if (node.borderWidth !== undefined && node.borderWidth > 0) {
    style.boxSizing = 'border-box';
    style.border = `${node.borderWidth}px solid ${resolveColor(node.borderColor ?? '@accent', theme)}`;
  }
  return <img src={node.src} alt={node.alt ?? ''} draggable={false} style={style} />;
}

/** 图表内容：chartLayout 的唯一消费者（编辑器侧）。导出侧序列化同一份 parts。 */
function ChartContent({ node, theme }: { node: ChartNode; theme: Theme }) {
  const layout = chartLayout(node, theme);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
      {layout.parts.map((part) => (
        <div key={part.key} data-chart-role={part.role} style={part.style}>
          {part.text ?? ''}
        </div>
      ))}
    </div>
  );
}

/** 媒体内容（GAP1D）：原生 <video> / <audio>；空 src 画虚线占位框，不崩。 */
function MediaContent({ node, theme }: { node: MediaNode; theme: Theme }) {
  const a = mediaAttrs(node);
  if (a.src.length === 0) {
    return (
      <div data-media-empty="true" data-media-kind={a.media} style={mediaEmptyStyle(theme)}>
        {MEDIA_EMPTY_TEXT}
      </div>
    );
  }
  if (a.media === 'audio') {
    return (
      <audio
        src={a.src}
        controls={a.controls}
        autoPlay={a.autoplay}
        loop={a.loop}
        preload="none"
        style={mediaAudioStyle}
      />
    );
  }
  return (
    <video
      src={a.src}
      controls={a.controls}
      autoPlay={a.autoplay}
      loop={a.loop}
      poster={a.poster}
      preload="none"
      style={mediaVideoStyle}
    />
  );
}

function LineContent({ node, theme }: { node: LineNode; theme: Theme }) {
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

  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }}>
      <style>{LINE_ARROW_CSS}</style>
      <div className={node.arrow ? 'ape-line ape-line-arrow' : 'ape-line'} style={style} />
    </div>
  );
}

/**
 * 组合内容：只画一圈虚线框 + 左上角的子对象数角标。
 *
 * 子节点不在这里渲染 —— 它们仍是 slide.nodes 里的顶层条目，由 Canvas 逐个交给 NodeView。
 * 数据结构是扁平的（types.ts：子节点 parentId 指向组合），所以组合本身只是一个“框”。
 * 角标与虚线都不吃指针事件：整块 bbox 的命中由根元素负责，点哪儿都算选中组合。
 */
function GroupContent({ theme, children }: { theme: Theme; children: number }) {
  const muted = theme.colors.muted;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        border: `1px dashed ${muted}`,
        borderRadius: 4,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <span
        className="ape-group-badge"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: 'translate(0, -100%)',
          padding: '1px 5px',
          borderRadius: '3px 3px 0 0',
          background: muted,
          color: '#ffffff',
          fontFamily: 'ui-monospace, monospace',
          fontSize: 10,
          lineHeight: 1.3,
          whiteSpace: 'nowrap',
        }}
      >
        组合 · {children}
      </span>
    </div>
  );
}

type TableCellOrUndefined = TableNode['cells'][number] | undefined;

/** 前缀和：把「第 from 个起、共 count 个」的像素宽（高）加起来。 */
const sumOf = (values: number[], from: number, count: number): number => {
  let total = 0;
  for (let i = from; i < from + count && i < values.length; i += 1) total += values[i];
  return total;
};

/**
 * 表格内容（S8-B：flex 链改 CSS Grid）。
 *
 * 为什么要改：flex 铺格做不了跨行跨列（一个格只能占自己那一格）。
 * grid 用 `gridColumn: span N` / `gridRow: span N` 表达合并，被覆盖的格**不渲染 DOM**
 * （任务书 3.5），DOM 里剩下的就是「主格」。
 *
 * 逐像素一致的要求（B10）靠三件事保证：
 * 1. 列宽 / 行高仍取 colWidths / rowHeights 的原始像素值（grid-template-* 显式写死，不吃 fr）；
 * 2. 单元格的 padding / 字号 / 行高 / 对齐 / 边框规则与改造前逐条相同（只把 width 换成 span）；
 * 3. 外层仍是 100% 的绝对定位盒 + box-sizing:border-box + overflow:hidden + 自身边框。
 */
function TableContent({
  node,
  theme,
  range,
}: {
  node: TableNode;
  theme: Theme;
  /** 单元格选区（锚点格 + 焦点格，扁平下标）；null = 没有选区。 */
  range: { anchor: number; focus: number } | null;
}) {
  const borderColor = resolveColor(node.borderColor, theme);
  const borderWidth = Math.max(node.borderWidth, 0);
  const line = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';

  const grid = tableCellGrid(node);
  const colWidths = node.colWidths.slice(0, node.cols);
  const rowHeights = node.rowHeights.slice(0, node.rows);

  /** v3.16.0：引用着色 —— 选区焦点格是公式时，标出它引用的格子。 */
  const formulaRefSet = (() => {
    if (range === null) return null;
    const focusCell = node.cells[range.focus];
    if (!focusCell || !focusCell.formula) return null;
    return new Set(formulaRefs(focusCell.formula, node.cols));
  })();

  /**
   * 列宽的有效像素：**必须复刻改造前 flex 版的收缩行为**，否则 B10 不是逐像素一致。
   *
   * 改造前：每行是 flex 容器，格子 `width: colWidth` 且默认 `flex-shrink: 1`。
   * 外层有 border 时内容盒只有 box.w - 2*bw，于是所有格子按比例收缩到刚好填满内容盒
   * （默认 3 列 120px 的表格实际每列 ≈119.33px）。放大表格时不收缩（flex-grow 默认 0），
   * 所以在图上留白——这里用 min 语义照抄：只在总宽超出内容盒时按比例缩。
   *
   * 行不缩：改造前每行是 `flex: 0 0 auto` 的固定高度，多出来的部分直接 overflow 裁掉。
   */
  const contentWidth = Math.max(node.box.w - borderWidth * 2, 1);
  const rawWidth = colWidths.reduce((sum, w) => sum + w, 0);
  const shrink = rawWidth > contentWidth && rawWidth > 0 ? contentWidth / rawWidth : 1;
  const effWidths = colWidths.map((w) => w * shrink);

  const outer: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    display: 'grid',
    gridTemplateColumns: effWidths.map((w) => `${w}px`).join(' '),
    gridTemplateRows: rowHeights.map((h) => `${h}px`).join(' '),
    overflow: 'hidden',
    border: borderWidth > 0 ? line : 'none',
  };

  // 选区矩形（表格本地坐标）：外框一整块，非锚点格各自铺一层淡填充。
  const anchorIndex = range === null ? -1 : range.anchor;
  const rangeRect =
    range === null
      ? null
      : normalizeCellRange(node, cellRangeOf(node.cols, range.anchor, range.focus));
  const rangeBox =
    rangeRect === null
      ? null
      : {
          x: sumOf(effWidths, 0, rangeRect.c0),
          y: sumOf(rowHeights, 0, rangeRect.r0),
          w: sumOf(effWidths, rangeRect.c0, rangeRect.w),
          h: sumOf(rowHeights, rangeRect.r0, rangeRect.h),
        };

  return (
    <div style={outer}>
      {grid.slots.map((slot) => {
        const cell: TableCellOrUndefined = node.cells[slot.index];
        const cellAlign = cell && cell.align ? cell.align : 'left';
        const cellValign = cell && cell.valign ? cell.valign : 'top';
        return (
          <div
            key={slot.index}
            className="ape-cell"
            data-cell-index={slot.index}
            data-formula-ref={formulaRefSet !== null && formulaRefSet.has(slot.index) ? 'true' : undefined}
            style={{
              gridColumn: `span ${slot.colspan}`,
              gridRow: `span ${slot.rowspan}`,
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
              background: (() => {
                const effFill = resolveCellFill(node.cells, node.condRules, slot.index);
                return effFill ? resolveColor(effFill, theme) : undefined;
              })(),
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              boxShadow: formulaRefSet !== null && formulaRefSet.has(slot.index) ? `inset 0 0 0 2px ${theme.colors.accent}` : undefined,
              borderRight: borderWidth > 0 && slot.c + slot.colspan < node.cols ? line : 'none',
              borderBottom: borderWidth > 0 && slot.r + slot.rowspan < node.rows ? line : 'none',
            }}
          >
            <span style={{ width: '100%', textAlign: cellAlign }}>{cell ? cell.t : ''}</span>
          </div>
        );
      })}

      {rangeRect === null || rangeBox === null
        ? null
        : grid.slots
            .filter(
              (slot) =>
                slot.index !== anchorIndex &&
                slot.r >= rangeRect.r0 &&
                slot.r <= rangeRect.r1 &&
                slot.c >= rangeRect.c0 &&
                slot.c <= rangeRect.c1,
            )
            .map((slot) => (
              <div
                key={`fill-${slot.index}`}
                data-cell-range-fill={slot.index}
                style={{
                  position: 'absolute',
                  left: sumOf(effWidths, 0, slot.c),
                  top: sumOf(rowHeights, 0, slot.r),
                  width: sumOf(effWidths, slot.c, slot.colspan),
                  height: sumOf(rowHeights, slot.r, slot.rowspan),
                  background: `${theme.colors.accent}1f`,
                  pointerEvents: 'none',
                }}
              />
            ))}

      {rangeBox === null ? null : (
        <div
          data-cell-range-box="true"
          style={{
            position: 'absolute',
            left: rangeBox.x,
            top: rangeBox.y,
            width: rangeBox.w,
            height: rangeBox.h,
            boxSizing: 'border-box',
            // 用 inset 阴影而不是 border：CSS 的 border-width 会被取整到整像素（1.5px 会画成 1px），
            // 而 box-shadow 的 1.5px 会真的按 1.5px 画（DPR 1 下带抗锯齿），才符合「1.5px 外框」。
            boxShadow: `inset 0 0 0 1.5px ${theme.colors.accent}`,
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 选中框：环线 + 8 手柄 + 顶部旋转点
// ─────────────────────────────────────────────────────────────────────────────

const HANDLE_SPOTS: { key: string; x: number; y: number; cursor: string }[] = [
  { key: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { key: 'n', x: 50, y: 0, cursor: 'ns-resize' },
  { key: 'ne', x: 100, y: 0, cursor: 'nesw-resize' },
  { key: 'e', x: 100, y: 50, cursor: 'ew-resize' },
  { key: 'se', x: 100, y: 100, cursor: 'nwse-resize' },
  { key: 's', x: 50, y: 100, cursor: 'ns-resize' },
  { key: 'sw', x: 0, y: 100, cursor: 'nesw-resize' },
  { key: 'w', x: 0, y: 50, cursor: 'ew-resize' },
];

/** 手柄命中区（屏幕像素）：比 8px 的可视方块大一圈，鼠标才抓得住；小节点上也不至于把本体挤没。 */
const HANDLE_HIT = 14;

/**
 * 手柄的「最小屏幕尺寸」门槛（S12-A3）。
 *
 * 14px 的命中区在**屏幕上**不足 28px 的节点上会互相重叠：上下两个手柄（n / s）几乎贴在一起，
 * 甚至整块把节点本体盖住，鼠标抓不准。所以按屏幕尺寸（box × zoom）裁掉那一对，
 * 四角始终保留 —— 缩放这件事靠角就够了。
 *
 * 注意判据是 `box.w * zoom`，不是 `box.w`：同一个 24px 高的线条，在 200% 下屏幕上有 48px，
 * 应该恢复上下手柄。
 */
const HANDLE_MIN_SCREEN = 28;

/** 按屏幕尺寸筛掉会互相打架的手柄。 */
const visibleHandles = (screenW: number, screenH: number) =>
  HANDLE_SPOTS.filter((spot) => {
    if (spot.key === 'n' || spot.key === 's') return screenH >= HANDLE_MIN_SCREEN;
    if (spot.key === 'e' || spot.key === 'w') return screenW >= HANDLE_MIN_SCREEN;
    return true;
  });

/** 说明：环线 1px、手柄 8px、旋转点 10px、旋转杆 18px，全部除以 zoom。 */
function SelectionFrame({
  zoom,
  theme,
  showHandles,
  boxW,
  boxH,
}: {
  zoom: number;
  theme: Theme;
  /** 组合传 false：只留选中环与旋转杆，不渲染 8 个手柄（见文件头约定）。 */
  showHandles: boolean;
  /** 节点在**文档坐标**下的宽高；屏幕尺寸 = 它 × zoom（A3 的门槛按屏幕尺寸算）。 */
  boxW: number;
  boxH: number;
}) {
  const z = zoom > 0 ? zoom : 1;
  const ring = 1 / z;
  const handle = 8 / z;
  const hit = HANDLE_HIT / z;
  const knob = 10 / z;
  const arm = 18 / z;
  const accent = theme.colors.accent;
  const handles = visibleHandles(boxW * z, boxH * z);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: '100%',
          height: '100%',
          boxSizing: 'border-box',
          outline: `${ring}px solid ${accent}`,
          outlineOffset: 0,
          pointerEvents: 'none',
        }}
      />
      {showHandles
        ? handles.map((spot) => (
            <div
              key={spot.key}
              data-handle={spot.key}
              className="ape-handle"
              style={{
                position: 'absolute',
                left: `${spot.x}%`,
                top: `${spot.y}%`,
                width: hit,
                height: hit,
                transform: 'translate(-50%, -50%)',
                cursor: spot.cursor,
                touchAction: 'none',
              }}
            >
              <div
                className="ape-handle-dot"
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: handle,
                  height: handle,
                  transform: 'translate(-50%, -50%)',
                  boxSizing: 'border-box',
                  border: `${ring}px solid ${accent}`,
                  borderRadius: handle * 0.2,
                }}
              />
            </div>
          ))
        : null}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: ring,
          height: arm,
          transform: 'translate(-50%, -100%)',
          background: accent,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: knob,
          height: knob,
          transform: `translate(-50%, calc(-100% - ${arm}px))`,
          boxSizing: 'border-box',
          background: '#ffffff',
          border: `${ring}px solid ${accent}`,
          borderRadius: '50%',
          pointerEvents: 'none',
        }}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 主组件
// ─────────────────────────────────────────────────────────────────────────────

export interface NodeViewProps {
  node: Node;
  theme: Theme;
  zoom: number;
  /** 节点在 slide.nodes 里的下标，唯一层级来源（不读 node 上的任何层级字段）。 */
  index: number;
  selected: boolean;
  /** 正在文本编辑态：隐藏文字，由 Canvas 叠在上层的 TextEditor 接管。 */
  editing: boolean;
  /** 拖拽期间的临时位移，仅用于渲染，不落 store。 */
  offset: { dx: number; dy: number } | null;
  /**
   * 缩放手柄拖拽期间的临时盒子（只给正在被缩放的那一个节点）。
   * 与 offset 一样是「渲染态」，pointerup 之前绝不写 store。
   */
  override?: Box | null;
  /**
   * 单元格选区（S8-B）：只给表格节点，且只在「这一张表」被选中时传。
   * 形状是 { anchor, focus } 两个扁平下标，矩形由它们推导 —— 与 TableNode 一样不存冗余状态。
   */
  cellRange?: { anchor: number; focus: number } | null;
}

function renderContent(
  node: Node,
  theme: Theme,
  editing: boolean,
  cellRange: { anchor: number; focus: number } | null,
) {
  switch (node.type) {
    case 'text':
      return <TextContent node={node} theme={theme} editing={editing} />;
    case 'shape':
      return <ShapeContent node={node} theme={theme} />;
    case 'image':
      return <ImageContent node={node} theme={theme} />;
    case 'line':
      return <LineContent node={node} theme={theme} />;
    case 'chart':
      return <ChartContent node={node} theme={theme} />;
    case 'media':
      return <MediaContent node={node} theme={theme} />;
    case 'group':
      return <GroupContent theme={theme} children={node.children.length} />;
    case 'table':
      return <TableContent node={node} theme={theme} range={cellRange} />;
    default:
      return null;
  }
}

export default function NodeView({
  node,
  theme,
  zoom,
  index,
  selected,
  editing,
  offset,
  override,
  cellRange = null,
}: NodeViewProps) {
  const dx = offset ? offset.dx : 0;
  const dy = offset ? offset.dy : 0;
  const box = override ?? node.box;

  const rootStyle: CSSProperties = {
    position: 'absolute',
    left: box.x + dx,
    top: box.y + dy,
    width: box.w,
    height: box.h,
    boxSizing: 'border-box',
    transform: node.rotate === undefined ? undefined : `rotate(${node.rotate}deg)`,
    opacity: node.opacity === undefined ? 1 : node.opacity,
    zIndex: index,
    userSelect: 'none',
    ...(node.shadow ? { boxShadow: SHADOW_CSS[node.shadow] } : {}),
    ...(node.anim ? {
      animationDuration: node.animDuration === undefined ? undefined : `${node.animDuration}ms`,
      animationDelay: node.animDelay === undefined ? undefined : `${node.animDelay}ms`,
    } : {}),
  };

  const anim = node.anim;

  return (
    <div
      data-node-id={node.id}
      data-node-type={node.type}
      data-anim={anim}
      data-anim-trigger={node.animTrigger}
      data-anim-trigger-node={node.animTriggerNode}
      data-anim-extra={node.animExtra ? JSON.stringify(node.animExtra) : undefined}
      aria-label={node.alt}
      className={anim ? 'ape-anim' : undefined}
      style={rootStyle}
    >
      {/* GAP1C：进场动画的 keyframes 与导出 HTML 共用同一份常量（仅在有 anim 的节点注入）。 */}
      {anim ? <style>{NODE_ANIM_CSS}</style> : null}
      {renderContent(node, theme, editing, cellRange)}
      {node.link ? (
        <span className="ape-link-badge" title={`超链接：${node.link}`} aria-hidden="true">
          ↗
        </span>
      ) : null}
      {selected ? (
        <SelectionFrame
          zoom={zoom}
          theme={theme}
          showHandles={node.type !== 'group'}
          boxW={box.w}
          boxH={box.h}
        />
      ) : null}
    </div>
  );
}
