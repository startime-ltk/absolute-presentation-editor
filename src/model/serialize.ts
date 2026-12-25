/**
 * 序列化：JSON 存取 + 逐层归一（normalize）。
 *
 * 设计原则：
 * - 读入方向（fromJSON / loadDoc）**永不抛错**：外部数据可能是任何东西，
 *   坏一处只降级一处，不能让整份文档打不开。
 * - 写出方向（toJSON）先归一，保证落盘的东西自己一定是合法的。
 * - 归一顺序：Doc → Slide → Node → Box / TextRun / Theme。
 * - schema 不是 1 时返回 null，交由上层决定是迁移还是丢弃——本文件不猜。
 */

import type {
  Box,
  ChartNode,
  CustomShow,
  Doc,
  DocMaster,
  GroupNode,
  ID,
  ImageNode,
  LineNode,
  MediaNode,
  Node,
  PrintMaster,
  ReusableBlock,
  Revision,
  ShapeNode,
  Slide,
  SlideComment,
  SlideCommentReply,
  TableCell,
  TableNode,
  TextNode,
  TextRun,
  Theme,
} from './types';
import {
  DEFAULT_PAGE,
  DEFAULT_TITLE,
  DOC_VERSION,
  createDoc,
  createTextStyle,
  createTheme,
  nowIso,
} from './factory';
import { uid } from '../utils/id';

/** localStorage 键名。带版本后缀，将来升 schema 时开新键、不覆盖老数据。 */
export const STORAGE_KEY = 'ape.doc.v1';

// ─────────────────────────────────────────────────────────────────────────────
// 基础取值器：非法值一律回退默认
// ─────────────────────────────────────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const asRecord = (v: unknown): Record<string, unknown> => (isObj(v) ? v : {});

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);

const finiteNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** 有限数字，且不低于 min。 */
const numMin = (v: unknown, min: number, fallback: number): number => {
  const n = finiteNum(v);
  if (n === undefined) return fallback;
  return n < min ? min : n;
};

/**
 * 必须 > 0 的量（字号、行高、列宽）：非有限或 <= 0 时回退默认，
 * 而不是夹到下限——字号 -1 没有「夹成 1」的合理解释，只能当非法值丢弃。
 */
const positiveOr = (v: unknown, fallback: number): number => {
  const n = finiteNum(v);
  return n !== undefined && n > 0 ? n : fallback;
};

/** >= min 的整数，向上取整到整数边界。 */
const intMin = (v: unknown, min: number, fallback: number): number => {
  const n = finiteNum(v);
  if (n === undefined) return fallback;
  const i = Math.trunc(n);
  return i < min ? min : i;
};

const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);

/** GAP1D：媒体节点的布尔字段容错 —— 布尔值原样，字符串 "true"/"false" 也认（其余当没写）。 */
const boolFlex = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return undefined;
};

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => {
  if (typeof v !== 'string') return fallback;
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
};

/** 可选枚举：非法值当「没写」丢弃，不塞默认值（旧文档没有该字段时保持 undefined）。 */
const oneOfOptional = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => {
  if (typeof v !== 'string') return undefined;
  return (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
};

const ALIGNS = ['left', 'center', 'right'] as const;
const VALIGNS = ['top', 'middle', 'bottom'] as const;
const SHAPES = [
  'rect',
  'ellipse',
  'triangle',
  'diamond',
  'hexagon',
  'star5',
  'arrowRight',
  'arrowLeft',
  'arrowUp',
  'arrowDown',
  'chevron',
  'callout',
  'cross',
  'trapezoid',
  'parallelogram',
  'cylinder',
  'cloud',
  'pentagon', 'heptagon', 'octagon', 'star4', 'star6', 'star8',
  'arrowLeftRight', 'arrowUpDown', 'chevronRight', 'chevronLeft',
  'roundRect', 'roundTriangle', 'donut', 'lightning', 'heart',
] as const;
const FITS = ['cover', 'contain'] as const;
const IMAGE_FILTERS = ['grayscale', 'sepia', 'invert', 'brighten', 'contrast'] as const;
const CHART_TYPES = ['bar', 'line', 'pie', 'column', 'barH', 'area', 'donut'] as const;
const MEDIA_KINDS = ['video', 'audio'] as const;
const ANIMS = [
  'fadeIn', 'slideUp', 'zoomIn',
  'flyIn', 'wipeIn', 'bounceIn', 'spinIn', 'dropIn',
  'pulse', 'shake', 'grow', 'bounce',
  'fadeOut', 'flyOut', 'shrinkOut', 'wipeOut',
  'pathLine', 'pathArc',
] as const;
const TRANSITIONS = ['fade', 'slide', 'wipe', 'zoom', 'flip', 'cube', 'rotate', 'blur', 'split', 'dissolve', 'morph'] as const;

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);

// ─────────────────────────────────────────────────────────────────────────────
// Box
// ─────────────────────────────────────────────────────────────────────────────

/** 盒子归一：x/y 允许负数（对象可以部分出画布），宽高下限 1。 */
const normalizeBox = (raw: unknown, fallback: Box): Box => {
  const src = asRecord(raw);
  return {
    x: finiteNum(src.x) ?? fallback.x,
    y: finiteNum(src.y) ?? fallback.y,
    w: numMin(src.w, 1, fallback.w),
    h: numMin(src.h, 1, fallback.h),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// TextRun / TableCell / Theme
// ─────────────────────────────────────────────────────────────────────────────

const normalizeRun = (raw: unknown): TextRun => {
  const src = asRecord(raw);
  const run: TextRun = { t: str(src.t, '') };
  const b = bool(src.b);
  if (b !== undefined) run.b = b;
  const i = bool(src.i);
  if (i !== undefined) run.i = i;
  if (typeof src.color === 'string') run.color = src.color;
  // v3.19.0：渐变填充 + 文字描边
  if (Array.isArray(src.gradient) && src.gradient.length === 2 &&
      typeof src.gradient[0] === 'string' && typeof src.gradient[1] === 'string') {
    run.gradient = [src.gradient[0], src.gradient[1]];
  }
  if (typeof src.stroke === 'string' && src.stroke.trim().length > 0) {
    run.stroke = src.stroke.trim().slice(0, 40);
    const sw = finiteNum(src.strokeWidth);
    if (sw !== undefined) run.strokeWidth = Math.max(0, Math.min(8, sw));
  }
  // v3.26.6：拼音指南（逐字符对齐；长度不符按字符数截断/补齐）
  if (Array.isArray(src.pinyin) && src.pinyin.length > 0) {
    const rawPy = src.pinyin as unknown[];
    const chars = Array.from(run.t);
    const py = chars.map((_, i) => (typeof rawPy[i] === 'string' ? (rawPy[i] as string).slice(0, 12) : ''));
    if (py.some((s) => s.length > 0)) run.pinyin = py;
  }
  return run;
};

const normalizeRuns = (raw: unknown): TextRun[] => {
  if (!Array.isArray(raw) || raw.length === 0) return [{ t: '' }];
  return raw.map(normalizeRun);
};

const normalizeCell = (raw: unknown): TableCell => {
  const src = asRecord(raw);
  const cell: TableCell = { t: str(src.t, '') };
  if (typeof src.formula === 'string' && src.formula.trim().startsWith('=')) {
    cell.formula = src.formula.trim().slice(0, 120);
  }
  const rowspan = finiteNum(src.rowspan);
  if (rowspan !== undefined && rowspan >= 1) cell.rowspan = Math.trunc(rowspan);
  const colspan = finiteNum(src.colspan);
  if (colspan !== undefined && colspan >= 1) cell.colspan = Math.trunc(colspan);
  if (typeof src.align === 'string') cell.align = oneOf(src.align, ALIGNS, 'left');
  if (typeof src.valign === 'string') cell.valign = oneOf(src.valign, VALIGNS, 'top');
  const bold = bool(src.bold);
  if (bold !== undefined) cell.bold = bold;
  if (typeof src.fill === 'string' && src.fill.trim().length > 0) cell.fill = src.fill.trim().slice(0, 40);
  return cell;
};

/** 主题归一：缺哪个补哪个，scale 固定为 5 个 > 0 的数字。 */
const normalizeTheme = (raw: unknown): Theme => {
  const src = asRecord(raw);
  const base = createTheme();
  const colors = asRecord(src.colors);
  const fonts = asRecord(src.fonts);
  const scale: unknown[] = Array.isArray(src.scale) ? src.scale : [];
  return {
    colors: {
      bg: str(colors.bg, base.colors.bg),
      text: str(colors.text, base.colors.text),
      accent: str(colors.accent, base.colors.accent),
      muted: str(colors.muted, base.colors.muted),
    },
    fonts: {
      latin: str(fonts.latin, base.fonts.latin),
      cjk: str(fonts.cjk, base.fonts.cjk),
    },
    scale: [
      numMin(scale[0], 1, base.scale[0]),
      numMin(scale[1], 1, base.scale[1]),
      numMin(scale[2], 1, base.scale[2]),
      numMin(scale[3], 1, base.scale[3]),
      numMin(scale[4], 1, base.scale[4]),
    ],
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Node
// ─────────────────────────────────────────────────────────────────────────────

/** 节点共有字段。不合法的一律不写入，而不是写成 undefined 占位。 */
interface BaseFields {
  id: ID;
  box: Box;
  rotate?: number;
  parentId?: ID | null;
  locked?: boolean;
  hidden?: boolean;
  name?: string;
  opacity?: number;
  shadow?: 'sm' | 'md' | 'lg';
  alt?: string;
  anim?: 'fadeIn' | 'slideUp' | 'zoomIn'
    | 'flyIn' | 'wipeIn' | 'bounceIn' | 'spinIn' | 'dropIn'
    | 'pulse' | 'shake' | 'grow' | 'bounce'
    | 'fadeOut' | 'flyOut' | 'shrinkOut' | 'wipeOut'
    | 'pathLine' | 'pathArc';
  link?: string;
  placeholder?: string;
  blockId?: string;
  animDuration?: number;
  animDelay?: number;
  animTrigger?: 'click' | 'with' | 'after';
  animOrder?: number;
  animTriggerNode?: string;
  animExtra?: Array<{ anim: string; duration?: number; delay?: number }>;
}

const baseFields = (src: Record<string, unknown>, fallbackBox: Box): BaseFields => {
  const out: BaseFields = {
    id: str(src.id, '') || uid('n'),
    box: normalizeBox(src.box, fallbackBox),
  };
  const rotate = finiteNum(src.rotate);
  if (rotate !== undefined) out.rotate = rotate;
  if (src.parentId === null) out.parentId = null;
  else if (typeof src.parentId === 'string' && src.parentId.length > 0) out.parentId = src.parentId;
  const locked = bool(src.locked);
  if (locked !== undefined) out.locked = locked;
  const hidden = bool(src.hidden);
  if (hidden !== undefined) out.hidden = hidden;
  if (typeof src.name === 'string' && src.name.trim().length > 0) {
    out.name = src.name.trim().slice(0, 60);
  }
  const opacity = finiteNum(src.opacity);
  if (opacity !== undefined) out.opacity = clamp01(opacity);
  const shadow = oneOfOptional(src.shadow, ['sm', 'md', 'lg'] as const);
  if (shadow !== undefined) out.shadow = shadow;
  if (typeof src.alt === 'string' && src.alt.trim().length > 0) out.alt = src.alt.trim().slice(0, 200);
  // GAP1C：进场动画是可选字段，非法值当没写；旧节点没有该字段保持 undefined。
  const anim = oneOfOptional(src.anim, ANIMS);
  if (anim !== undefined) out.anim = anim;
  // GAP3C：超链接是可选字段（http/https/mailto/#slide-N 等），空串或非法类型当没写。
  if (typeof src.link === 'string' && src.link.trim().length > 0) {
    out.link = src.link.trim();
  }
  if (typeof src.placeholder === 'string' && src.placeholder.trim().length > 0) {
    out.placeholder = src.placeholder.trim().slice(0, 40);
  }
  if (typeof src.blockId === 'string' && src.blockId.trim().length > 0) {
    out.blockId = src.blockId.trim().slice(0, 80);
  }
  for (const key of ['animDuration', 'animDelay', 'animOrder'] as const) {
    const v = finiteNum(src[key]);
    if (v !== undefined) out[key] = Math.max(0, Math.round(v));
  }
  const trigger = oneOfOptional(src.animTrigger, ['click', 'with', 'after'] as const);
  if (trigger !== undefined) out.animTrigger = trigger;
  if (typeof src.animTriggerNode === 'string' && src.animTriggerNode.length > 0) out.animTriggerNode = src.animTriggerNode;
  if (Array.isArray(src.animExtra)) {
    const ex: NonNullable<BaseFields['animExtra']> = [];
    for (const raw of src.animExtra.slice(0, 6)) {
      if (!isObj(raw)) continue;
      const a = oneOfOptional(raw.anim, ANIMS);
      if (a === undefined) continue;
      const d = finiteNum(raw.duration);
      const dl = finiteNum(raw.delay);
      ex.push({ anim: a, ...(d !== undefined ? { duration: Math.max(0, Math.round(d)) } : {}), ...(dl !== undefined ? { delay: Math.max(0, Math.round(dl)) } : {}) });
    }
    if (ex.length > 0) out.animExtra = ex;
  }
  return out;
};

const normalizeTextStyle = (raw: unknown): TextNode['style'] => {
  const src = asRecord(raw);
  const d = createTextStyle();
  const style: TextNode['style'] = {
    size: positiveOr(src.size, d.size),
    lineHeight: positiveOr(src.lineHeight, d.lineHeight),
    color: str(src.color, d.color),
    align: oneOf(src.align, ALIGNS, d.align),
    valign: oneOf(src.valign, VALIGNS, d.valign),
  };
  const bold = bool(src.bold);
  if (bold !== undefined) style.bold = bold;
  const italic = bool(src.italic);
  if (italic !== undefined) style.italic = italic;
  // v3.6：富文本 / 段落深度（全部可选，旧文档没有这些字段保持 undefined）
  for (const key of ['underline', 'strike', 'superscript', 'subscript', 'bullet', 'numbered'] as const) {
    const v = bool(src[key]);
    if (v !== undefined) style[key] = v;
  }
  const level = finiteNum(src.level);
  if (level !== undefined) style.level = Math.max(0, Math.min(2, Math.round(level)));
  for (const key of ['indent', 'spaceBefore', 'spaceAfter', 'letterSpacing'] as const) {
    const v = finiteNum(src[key]);
    if (v !== undefined) style[key] = Math.max(0, v);
  }
  if (typeof src.fontFamily === 'string' && src.fontFamily.trim().length > 0) {
    style.fontFamily = src.fontFamily.trim().slice(0, 120);
  }
  // v3.17.0：文本框自动适应 / 内边距
  const autofit = bool(src.autofit);
  if (autofit !== undefined) style.autofit = autofit;
  const padding = finiteNum(src.padding);
  if (padding !== undefined) style.padding = Math.max(0, padding);
  // v3.26.0：文字分栏
  const columns = finiteNum(src.columns);
  if (columns !== undefined && columns >= 2) style.columns = Math.min(6, Math.round(columns));
  return style;
};

/** 定长数字数组：长度不足用 fallback 补齐，超长截断。 */
const normalizeSizes = (raw: unknown, length: number, fallback: number): number[] => {
  const src: unknown[] = Array.isArray(raw) ? raw : [];
  const out: number[] = [];
  for (let i = 0; i < length; i += 1) {
    out.push(positiveOr(src[i], fallback));
  }
  return out;
};

/**
 * 单元格定长化。
 * 注意这里是「修复」而不是「拒绝」：读外部数据时 cells 长度不对要补齐/截断，
 * 补完再交给 ops 的不变量校验。真正拒绝非法表格的责任在 ops.ts。
 */
const normalizeCells = (raw: unknown, total: number): TableCell[] => {
  const src: unknown[] = Array.isArray(raw) ? raw : [];
  const out: TableCell[] = [];
  for (let i = 0; i < total; i += 1) {
    out.push(normalizeCell(src[i]));
  }
  return out;
};

/** 图表数据：逐项修复，坏值降级为 0；非数组直接当空数据（渲染层有空态）。 */
const normalizeChartData = (raw: unknown): ChartNode['data'] => {
  if (!Array.isArray(raw)) return [];
  const out: ChartNode['data'] = [];
  for (const item of raw) {
    const src = asRecord(item);
    const value = finiteNum(src.value);
    out.push({ label: str(src.label, ''), value: value === undefined ? 0 : Math.max(0, value) });
  }
  return out;
};

const normalizeNode = (raw: unknown): Node | null => {
  if (!isObj(raw)) return null;
  const type = str(raw.type, '');

  switch (type) {
    case 'text': {
      const f = baseFields(raw, { x: 0, y: 0, w: 240, h: 48 });
      const node: TextNode = {
        ...f,
        type: 'text',
        runs: normalizeRuns(raw.runs),
        style: normalizeTextStyle(raw.style),
      };
      return node;
    }
    case 'image': {
      const f = baseFields(raw, { x: 0, y: 0, w: 320, h: 180 });
      const node: ImageNode = {
        ...f,
        type: 'image',
        src: str(raw.src, ''),
        fit: oneOf(raw.fit, FITS, 'cover'),
      };
      const radius = finiteNum(raw.radius);
      if (radius !== undefined) node.radius = Math.max(0, radius);
      // v3.16.0：滤镜预设 + 边框
      const filt = oneOfOptional(raw.filter, IMAGE_FILTERS);
      if (filt !== undefined) node.filter = filt;
      const bw = finiteNum(raw.borderWidth);
      if (bw !== undefined && bw > 0) node.borderWidth = Math.min(99, bw);
      if (typeof raw.borderColor === 'string' && raw.borderColor.length > 0) node.borderColor = raw.borderColor;
      return node;
    }
    case 'shape': {
      const f = baseFields(raw, { x: 0, y: 0, w: 160, h: 160 });
      const node: ShapeNode = {
        ...f,
        type: 'shape',
        shape: oneOf(raw.shape, SHAPES, 'rect'),
        fill: str(raw.fill, '@accent'),
      };
      if (typeof raw.stroke === 'string') node.stroke = raw.stroke;
      const strokeWidth = finiteNum(raw.strokeWidth);
      if (strokeWidth !== undefined) node.strokeWidth = Math.max(0, strokeWidth);
      const radius = finiteNum(raw.radius);
      if (radius !== undefined) node.radius = Math.max(0, radius);
      // v3.17.0：渐变填充
      if (isObj(raw.gradient)) {
        const g = raw.gradient as Record<string, unknown>;
        if (typeof g.from === 'string' && typeof g.to === 'string') {
          node.gradient = { from: g.from, to: g.to };
        }
      }
      return node;
    }
    case 'line': {
      const f = baseFields(raw, { x: 0, y: 0, w: 200, h: 2 });
      const node: LineNode = {
        ...f,
        type: 'line',
        x1: finiteNum(raw.x1) ?? 0,
        y1: finiteNum(raw.y1) ?? 0,
        x2: finiteNum(raw.x2) ?? f.box.w,
        y2: finiteNum(raw.y2) ?? 0,
        stroke: str(raw.stroke, '@text'),
        strokeWidth: numMin(raw.strokeWidth, 0, 1),
        arrow: bool(raw.arrow) ?? false,
      };
      return node;
    }
    case 'group': {
      const f = baseFields(raw, { x: 0, y: 0, w: 320, h: 200 });
      const node: GroupNode = {
        ...f,
        type: 'group',
        children: Array.isArray(raw.children)
          ? raw.children.filter((c): c is string => typeof c === 'string' && c.length > 0)
          : [],
      };
      // v3.7.2：SmartArt 近似标记归一。
      const sa = oneOfOptional(raw.smartArt, ['process', 'cycle', 'hierarchy', 'list', 'pyramid', 'matrix'] as const);
      if (sa !== undefined) node.smartArt = sa;
      return node;
    }
    case 'table': {
      const f = baseFields(raw, { x: 0, y: 0, w: 400, h: 200 });
      const rows = intMin(raw.rows, 1, 1);
      const cols = intMin(raw.cols, 1, 1);
      const node: TableNode = {
        ...f,
        type: 'table',
        rows,
        cols,
        colWidths: normalizeSizes(raw.colWidths, cols, Math.max(f.box.w / cols, 0.1)),
        rowHeights: normalizeSizes(raw.rowHeights, rows, Math.max(f.box.h / rows, 0.1)),
        cells: normalizeCells(raw.cells, rows * cols),
        borderColor: str(raw.borderColor, '@muted'),
        borderWidth: numMin(raw.borderWidth, 0, 1),
        fontSize: positiveOr(raw.fontSize, 14),
      };
      // v3.14.3：动态条件格式规则归一
      if (Array.isArray(raw.condRules)) {
        const ops = ['gt', 'gte', 'lt', 'lte', 'eq'] as const;
        const rules = raw.condRules.slice(0, 20).map((r, i) => {
          const o = asRecord(r);
          const op = oneOfOptional(o.op, ops) ?? 'gt';
          const val = finiteNum(o.value);
          const fill = typeof o.fill === 'string' && o.fill.trim().length > 0 ? o.fill.trim().slice(0, 40) : '';
          if (!op || val === undefined || !fill) return null;
          return {
            id: str(o.id, `cr-${i}`).slice(0, 60),
            op,
            value: val,
            fill,
            ...(Array.isArray(o.target) ? { target: o.target.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0).slice(0, 200) } : {}),
          };
        }).filter((r): r is NonNullable<typeof r> => r !== null);
        if (rules.length > 0) node.condRules = rules;
      }
      return node;
    }
    case 'chart': {
      const f = baseFields(raw, { x: 0, y: 0, w: 480, h: 300 });
      const node: ChartNode = {
        ...f,
        type: 'chart',
        chart: oneOf(raw.chart, CHART_TYPES, 'bar'),
        data: normalizeChartData(raw.data),
        fontSize: positiveOr(raw.fontSize, 12),
      };
      if (typeof raw.color === 'string' && raw.color.length > 0) node.color = raw.color;
      const showValues = bool(raw.showValues);
      if (showValues !== undefined) node.showValues = showValues;
      const trendline = bool(raw.trendline);
      if (trendline !== undefined) node.trendline = trendline;
      if (Array.isArray(raw.secondaryData)) {
        const sec = normalizeChartData(raw.secondaryData);
        if (sec.length > 0) node.secondaryData = sec;
      }
      return node;
    }
    case 'media': {
      const f = baseFields(raw, { x: 0, y: 0, w: 640, h: 360 });
      const node: MediaNode = {
        ...f,
        type: 'media',
        media: oneOf(raw.media, MEDIA_KINDS, 'video'),
        src: str(raw.src, ''),
      };
      if (typeof raw.poster === 'string' && raw.poster.length > 0) node.poster = raw.poster;
      const autoplay = boolFlex(raw.autoplay);
      if (autoplay !== undefined) node.autoplay = autoplay;
      const loop = boolFlex(raw.loop);
      if (loop !== undefined) node.loop = loop;
      const controls = boolFlex(raw.controls);
      if (controls !== undefined) node.controls = controls;
      return node;
    }
    default:
      return null;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Slide / Doc
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 幻灯片归一：
 * - 节点逐个归一，无法识别的整块丢弃（不污染整份文档）；
 * - 节点 id 去重，撞车的那一个重新发号；
 * - parentId 指向不存在的节点时提升为顶层（parentId = null），不丢内容；
 * - group.children 里已不存在的 id 摘掉。
 */
const normalizeSlide = (raw: unknown): Slide | null => {
  if (!isObj(raw)) return null;

  const rawNodes: unknown[] = Array.isArray(raw.nodes) ? raw.nodes : [];
  const alive = new Set<ID>();
  const nodes: Node[] = [];

  for (const item of rawNodes) {
    const node = normalizeNode(item);
    if (!node) continue;
    if (alive.has(node.id)) node.id = uid('n');
    alive.add(node.id);
    nodes.push(node);
  }

  const repaired = nodes.map((n) => {
    const parent = n.parentId;
    if (typeof parent === 'string' && !alive.has(parent)) {
      return { ...n, parentId: null } as Node;
    }
    return n;
  });

  const cleaned = repaired.map((n) => {
    if (n.type !== 'group') return n;
    const children = n.children.filter((c) => alive.has(c));
    return children.length === n.children.length ? n : { ...n, children };
  });

  const slide: Slide = {
    id: str(raw.id, '') || uid('s'),
    nodes: cleaned,
  };
  if (typeof raw.bg === 'string') slide.bg = raw.bg;
  else if (raw.bg === null) slide.bg = null;
  // v3.26.0：背景渐变 / 背景图片
  if (Array.isArray(raw.bgGradient) && raw.bgGradient.length === 2 && typeof raw.bgGradient[0] === 'string' && typeof raw.bgGradient[1] === 'string') {
    slide.bgGradient = [raw.bgGradient[0], raw.bgGradient[1]];
  }
  if (typeof raw.bgImage === 'string' && raw.bgImage.length > 0) slide.bgImage = raw.bgImage;
  // GAP3-P1：备注是可选字段，只有非空字符串才写入（旧文档没有 notes → 保持 undefined）。
  if (typeof raw.notes === 'string' && raw.notes.length > 0) slide.notes = raw.notes;
  // GAP1C：页切换效果可选；非法值当没写。
  const transition = oneOfOptional(raw.transition, TRANSITIONS);
  if (transition !== undefined) slide.transition = transition;
  // v3.17.0：隐藏幻灯片（放映时跳过）。
  if (raw.hidden === true) slide.hidden = true;
  // GAP2C：节名可选；只有非空字符串才写入（空串 = 无节，旧文档没有该字段保持 undefined）。
  if (typeof raw.section === 'string' && raw.section.length > 0) slide.section = raw.section;
  if (typeof raw.layout === 'string' && raw.layout.length > 0) slide.layout = raw.layout;
  // GAP3B：排练计时可选；只有正数才写入（0 / 负数 / 非法值当没写，旧文档没有该字段保持 undefined）。
  const rehearsalMs = finiteNum(raw.rehearsalMs);
  if (rehearsalMs !== undefined && rehearsalMs > 0) slide.rehearsalMs = Math.round(rehearsalMs);
  // v3.26.5：旁白音频可选；只保留非空字符串，长度上限 8MB（防误写巨数据撑爆文件）。
  if (typeof raw.narration === 'string' && raw.narration.length > 0) {
    slide.narration = raw.narration.slice(0, 8_000_000);
  }
  // GAP3D：批注可选数组；只保留 text 非空字符串的条目，空数组不写。
  if (Array.isArray(raw.comments)) {
    const list: SlideComment[] = [];
    for (const c of raw.comments) {
      if (!isObj(c)) continue;
      const src = c as Record<string, unknown>;
      if (typeof src.text !== 'string' || src.text.trim().length === 0) continue;
      const item: SlideComment = { id: str(src.id, '') || uid('c'), text: src.text };
      if (typeof src.created === 'string' && src.created.length > 0) item.created = src.created;
      // v3.19.0：回复列表 + 已解决标记
      if (Array.isArray(src.replies)) {
        const replies: SlideCommentReply[] = [];
        for (const r of src.replies) {
          if (!isObj(r)) continue;
          const rr = r as Record<string, unknown>;
          if (typeof rr.text !== 'string' || rr.text.trim().length === 0) continue;
          const reply: SlideCommentReply = { id: str(rr.id, '') || uid('c'), text: rr.text };
          if (typeof rr.created === 'string' && rr.created.length > 0) reply.created = rr.created;
          replies.push(reply);
        }
        if (replies.length > 0) item.replies = replies;
      }
      const resolved = bool(src.resolved);
      if (resolved !== undefined) item.resolved = resolved;
      list.push(item);
    }
    if (list.length > 0) slide.comments = list;
  }
  return slide;
};

/**
 * GAP1F：文档级母版归一。
 * - footer / watermark：只有非空字符串才写入（空串 = 不显示，不落盘）；
 * - pageNumber：只有布尔值才写入（非法值 / 旧文档没有该字段 → 保持 undefined，即不显示）；
 * - 三个字段都没有时返回 undefined：旧文档不带 master，归一后也不凭空造一个空对象。
 */
const normalizeMaster = (raw: unknown): DocMaster | undefined => {
  if (!isObj(raw)) return undefined;
  const src = asRecord(raw);
  const master: DocMaster = {};
  // v3.14.0：多母版 id / 名称 / 主题
  if (typeof src.id === 'string' && src.id.trim().length > 0) master.id = src.id.trim().slice(0, 80);
  if (typeof src.name === 'string' && src.name.trim().length > 0) master.name = src.name.trim().slice(0, 40);
  if (isObj(src.theme)) master.theme = normalizeTheme(src.theme);
  if (typeof src.footer === 'string' && src.footer.length > 0) master.footer = src.footer;
  if (typeof src.header === 'string' && src.header.length > 0) master.header = src.header;
  if (typeof src.dateText === 'string' && src.dateText.length > 0) master.dateText = src.dateText;
  const pageNumber = bool(src.pageNumber);
  if (pageNumber !== undefined) master.pageNumber = pageNumber;
  const pnStart = finiteNum(src.pageNumberStart);
  if (pnStart !== undefined) master.pageNumberStart = Math.max(0, Math.round(pnStart));
  if (src.pageNumberFormat === 'number' || src.pageNumberFormat === 'numberTotal' || src.pageNumberFormat === 'pageOf') {
    master.pageNumberFormat = src.pageNumberFormat;
  }
  const dateAuto = bool(src.dateAuto);
  if (dateAuto !== undefined) master.dateAuto = dateAuto;
  if (typeof src.watermark === 'string' && src.watermark.length > 0) master.watermark = src.watermark;
  // v3.7.1：占位符样式覆盖（按角色，键白名单 title/subtitle/body）。
  if (isObj(src.placeholders)) {
    const ph: NonNullable<DocMaster['placeholders']> = {};
    for (const role of ['title', 'subtitle', 'body'] as const) {
      const v = asRecord((src.placeholders as Record<string, unknown>)[role]);
      if (Object.keys(v).length === 0) continue;
      const slot: NonNullable<DocMaster['placeholders']>[string] = {};
      const size = finiteNum(v.size);
      if (size !== undefined) slot.size = Math.max(1, Math.round(size));
      if (typeof v.color === 'string' && v.color.trim().length > 0) slot.color = v.color.trim().slice(0, 40);
      if (typeof v.align === 'string') slot.align = oneOf(v.align, ['left', 'center', 'right'] as const, 'left');
      const bold = bool(v.bold);
      if (bold !== undefined) slot.bold = bold;
      // v3.10.1：占位符框位置/大小覆盖
      const b = asRecord(v.box);
      const bx = finiteNum(b.x);
      const by = finiteNum(b.y);
      const bw = finiteNum(b.w);
      const bh = finiteNum(b.h);
      if (bx !== undefined && by !== undefined && bw !== undefined && bh !== undefined && bw > 0 && bh > 0) {
        slot.box = { x: Math.round(bx), y: Math.round(by), w: Math.max(1, Math.round(bw)), h: Math.max(1, Math.round(bh)) };
      }
      ph[role] = slot;
    }
    if (Object.keys(ph).length > 0) master.placeholders = ph;
  }
  return Object.keys(master).length > 0 ? master : undefined;
};

/**
 * 文档归一（对外可见的 normalizeDoc，toJSON 也走它）。
 * slides 非数组或归一后为空 → 整体回退为空白文档。
 */
/** v3.12.0：复用块归一（坏块跳过，节点逐层归一）。 */
/** v3.24.0：自定义放映归一（最多 50 个；slides 只保留真实存在的 Slide.id，按序去重）。 */
const normalizeCustomShows = (raw: unknown, slideIds: Set<string>): CustomShow[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const out: CustomShow[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!isObj(item)) continue;
    const name = typeof item.name === 'string' && item.name.trim().length > 0 ? item.name.trim().slice(0, 60) : '';
    if (!name) continue;
    const id = typeof item.id === 'string' && item.id.length > 0 ? item.id.slice(0, 80) : `cs-${out.length + 1}`;
    const slides: string[] = [];
    if (Array.isArray(item.slides)) {
      for (const s of item.slides) {
        if (typeof s === 'string' && slideIds.has(s) && !slides.includes(s)) slides.push(s);
      }
    }
    if (slides.length === 0) continue;
    out.push({ id, name, slides });
  }
  return out.length > 0 ? out : undefined;
};

const normalizeBlocks = (raw: unknown): ReusableBlock[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const out: ReusableBlock[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 100)) {
    const r = asRecord(item);
    const id = str(r.id, '');
    const name = str(r.name, '').slice(0, 40);
    if (!id || !name || seen.has(id)) continue;
    const rawNodes = Array.isArray(r.nodes) ? r.nodes.slice(0, 200) : [];
    const nodes = rawNodes.map(normalizeNode).filter((n): n is Node => n !== null);
    if (nodes.length === 0) continue;
    seen.add(id);
    out.push({ id, name, nodes });
  }
  return out.length > 0 ? out : undefined;
};

export const normalizeDoc = (raw: unknown): Doc => {
  const src = asRecord(raw);
  const rawSlides = src.slides;
  if (!Array.isArray(rawSlides) || rawSlides.length === 0) return createDoc();

  const seenSlides = new Set<ID>();
  const slides: Slide[] = [];
  for (const item of rawSlides) {
    const slide = normalizeSlide(item);
    if (!slide) continue;
    if (seenSlides.has(slide.id)) continue;
    seenSlides.add(slide.id);
    slides.push(slide);
  }
  if (slides.length === 0) return createDoc();

  const meta = asRecord(src.meta);
  const page = asRecord(src.page);
  const now = nowIso();

  const doc: Doc = {
    schema: DOC_VERSION,
    meta: {
      title: str(meta.title, DEFAULT_TITLE),
      created: str(meta.created, now),
      modified: str(meta.modified, now),
    },
    page: {
      w: numMin(page.w, 1, DEFAULT_PAGE.w),
      h: numMin(page.h, 1, DEFAULT_PAGE.h),
    },
    theme: normalizeTheme(src.theme),
    slides,
  };
  // GAP1F：母版是可选字段，只有真的有内容才写回（旧文档不带 master → 保持不带）。
  const master = normalizeMaster(src.master);
  if (master !== undefined) doc.master = master;
  // v3.14.0：多母版列表（逐项归一，坏项跳过）
  if (Array.isArray(src.masters)) {
    const list = src.masters.slice(0, 20).map(normalizeMaster).filter((m): m is DocMaster => m !== undefined);
    if (list.length > 0) doc.masters = list;
  }
  const blocks = normalizeBlocks(src.blocks);
  if (blocks !== undefined) doc.blocks = blocks;
  const customShows = normalizeCustomShows(src.customShows, new Set(doc.slides.map((s) => s.id)));
  if (customShows !== undefined) doc.customShows = customShows;
  // v3.26.6：修订模式 + 修订记录（slideId/nodeId 必须真实存在；最多 200 条）
  if (src.trackChanges === true) doc.trackChanges = true;
  if (Array.isArray(src.revisions)) {
    const revs: Revision[] = [];
    for (const item of src.revisions.slice(0, 200)) {
      if (!isObj(item)) continue;
      const slideId = str(item.slideId, '');
      const nodeId = str(item.nodeId, '');
      const slide = doc.slides.find((s) => s.id === slideId);
      if (!slide || !slide.nodes.some((n) => n.id === nodeId)) continue;
      const ri = finiteNum(item.runIndex);
      if (ri === undefined || ri < 0) continue;
      const rev: Revision = {
        id: str(item.id, '') || uid('rev'),
        slideId,
        nodeId,
        runIndex: Math.round(ri),
        before: str(item.before, ''),
        after: str(item.after, ''),
      };
      if (typeof item.created === 'string' && item.created.length > 0) rev.created = item.created;
      revs.push(rev);
    }
    if (revs.length > 0) doc.revisions = revs;
  }
  // v3.26.7：讲义 / 备注母版
  const normPrintMaster = (raw: unknown): PrintMaster | undefined => {
    if (!isObj(raw)) return undefined;
    const m: PrintMaster = {};
    if (typeof raw.header === 'string' && raw.header.length > 0) m.header = raw.header.slice(0, 200);
    if (typeof raw.footer === 'string' && raw.footer.length > 0) m.footer = raw.footer.slice(0, 200);
    if (raw.pageNumber === true) m.pageNumber = true;
    return Object.keys(m).length > 0 ? m : undefined;
  };
  const hm = normPrintMaster(src.handoutMaster);
  if (hm !== undefined) doc.handoutMaster = hm;
  const nm = normPrintMaster(src.notesMaster);
  if (nm !== undefined) doc.notesMaster = nm;
  return doc;
};

// ─────────────────────────────────────────────────────────────────────────────
// 读写入口

/** 序列化：先归一再输出，缩进 2 空格，便于 JsonPanel 直接展示与 diff。 */
export const toJSON = (doc: Doc): string => JSON.stringify(normalizeDoc(doc), null, 2);

/**
 * 反序列化。
 * 解析失败、顶层不是对象、schema 不等于 1 → 一律返回 null（不猜、不迁移）。
 */
export const fromJSON = (str0: unknown): Doc | null => {
  if (typeof str0 !== 'string' || str0.length === 0) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(str0);
  } catch {
    return null;
  }
  if (!isObj(parsed)) return null;
  if (parsed.schema !== DOC_VERSION) return null;

  return normalizeDoc(parsed);
};

/** 从 localStorage 读。任何异常（隐私模式、配额、坏 JSON）都返回 null。 */
export const loadDoc = (): Doc | null => {
  if (typeof localStorage === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null || raw.length === 0) return null;
  return fromJSON(raw);
};

/** 写 localStorage。返回是否写成功，调用方可以据此提示「本地保存不可用」。 */
export const saveDoc = (doc: Doc): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(STORAGE_KEY, toJSON(doc));
    return true;
  } catch {
    return false;
  }
};
