/**
 * 模型层工厂：创建文档 / 幻灯片 / 节点。
 *
 * 约束：
 * - 纯 TypeScript，不 import react，不碰 DOM。
 * - 每次调用都返回全新对象（含嵌套对象），调用方拿到后可以安全地当作自己的数据。
 * - 类型全部来自 `./types`，本文件不新增、不修改任何契约字段。
 */

import type {
  Box,
  ChartNode,
  Doc,
  GroupNode,
  ID,
  ImageNode,
  LineNode,
  ShapeNode,
  Slide,
  TableCell,
  TableNode,
  TextNode,
  Theme,
} from './types';
import { uid } from '../utils/id';

/** 文档 schema 版本。必须与 `Doc.schema` 的字面量类型 `1` 保持一致。 */
export const DOC_VERSION = 1;

/** 默认画布尺寸（逻辑像素，见项目方案 6.1 第一条硬规则）。 */
export const DEFAULT_PAGE: Readonly<{ w: number; h: number }> = { w: 1280, h: 720 };

/** 默认主题。只读语义：文档里请用 createTheme() 拿副本，别直接引用这个对象。 */
export const DEFAULT_THEME: Theme = {
  colors: {
    bg: '#ffffff',
    text: '#191816',
    accent: '#a8442a',
    muted: '#6f6c66',
  },
  fonts: {
    latin: 'Inter',
    cjk: 'Noto Sans SC',
  },
  scale: [48, 32, 24, 18, 14],
};

/** 默认文本样式。文档里请用 createTextStyle() 拿副本。 */
export const DEFAULT_TEXT_STYLE: TextNode['style'] = {
  size: 24,
  lineHeight: 1.4,
  color: '@text',
  align: 'left',
  valign: 'top',
};

/** 默认形状外观。 */
export const DEFAULT_SHAPE: Readonly<{ shape: ShapeNode['shape']; fill: string }> = {
  shape: 'rect',
  fill: '@accent',
};

/** 默认文档标题。 */
export const DEFAULT_TITLE = '未命名演示文稿';

/** 当前时刻的 ISO 字符串。序列化、meta 时间戳统一走这里，便于将来替换时钟。 */
export const nowIso = (): string => new Date().toISOString();

/** 深拷贝一份主题（theme.scale 是元组，必须复制成新数组）。 */
export const cloneTheme = (theme: Theme): Theme => ({
  colors: { ...theme.colors },
  fonts: { ...theme.fonts },
  scale: [theme.scale[0], theme.scale[1], theme.scale[2], theme.scale[3], theme.scale[4]],
});

/** 深拷贝一份默认主题（theme.scale 是元组，必须复制成新数组）。 */
export const createTheme = (): Theme => cloneTheme(DEFAULT_THEME);

/** GAP2B-P4：主题预设。点击只写 doc.theme；用 '@accent' / '@text' 的节点会自动跟色。 */
export interface ThemePreset {
  id: string;
  label: string;
  theme: Theme;
}

const presetTheme = (
  colors: Theme['colors'],
  fonts: Theme['fonts'] = { ...DEFAULT_THEME.fonts },
): Theme => ({ colors: { ...colors }, fonts: { ...fonts }, scale: [...DEFAULT_THEME.scale] as Theme['scale'] });

/** 四套固定预设：默认（蓝紫）/ 暖橙 / 青绿 / 黑白。顺序即按钮顺序。 */
export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'default',
    label: '蓝紫',
    theme: presetTheme({
      bg: '#ffffff', text: '#1d1b2e', accent: '#5b4bd6', muted: '#74708a',
    }),
  },
  {
    id: 'warm',
    label: '暖橙',
    theme: presetTheme({
      bg: '#fffaf4', text: '#2b211b', accent: '#d9622b', muted: '#8a6f5c',
    }),
  },
  {
    id: 'teal',
    label: '青绿',
    theme: presetTheme({
      bg: '#f4fbfa', text: '#162725', accent: '#0f8f83', muted: '#5f7d79',
    }),
  },
  {
    id: 'mono',
    label: '黑白',
    theme: presetTheme(
      { bg: '#ffffff', text: '#111111', accent: '#222222', muted: '#6b6b6b' },
      { latin: 'Georgia', cjk: 'Noto Sans SC' },
    ),
  },
];

/** 复制一份默认文本样式。 */
export const createTextStyle = (): TextNode['style'] => ({ ...DEFAULT_TEXT_STYLE });

/** 复制一份盒子，避免调用方与被调用方共享同一个对象引用。 */
export const cloneBox = (box: Box): Box => ({ x: box.x, y: box.y, w: box.w, h: box.h });

/** 新建一页：无节点、无自定义背景。 */
export const createSlide = (): Slide => ({
  id: uid('s'),
  nodes: [],
  bg: null,
});

/** 新建文本节点。默认 size 24 / lineHeight 1.4 / color '@text' / 左对齐 / 顶对齐。 */
export const createTextNode = (box: Box): TextNode => ({
  id: uid('n'),
  type: 'text',
  box: cloneBox(box),
  runs: [{ t: '' }],
  style: createTextStyle(),
});

/** 新建形状节点。默认 rect + 主题强调色填充；GAP1A：shape 可指定，默认仍是 rect。 */
export const createShapeNode = (box: Box, shape: ShapeNode['shape'] = DEFAULT_SHAPE.shape): ShapeNode => ({
  id: uid('n'),
  type: 'shape',
  box: cloneBox(box),
  shape,
  fill: DEFAULT_SHAPE.fill,
});

/** 新建图片节点。src 必须是可直接放进 <img src> 的地址（data URL 或 http URL）。 */
export const createImageNode = (box: Box, src: string, fit: ImageNode['fit'] = 'cover'): ImageNode => ({
  id: uid('n'),
  type: 'image',
  box: cloneBox(box),
  src,
  fit,
});

/** 新建线条节点。默认从左中点到右中点的水平线，端点坐标相对 box。 */
export const createLineNode = (box: Box): LineNode => ({
  id: uid('n'),
  type: 'line',
  box: cloneBox(box),
  x1: 0,
  y1: Math.round(box.h / 2),
  x2: Math.round(box.w),
  y2: Math.round(box.h / 2),
  stroke: '@text',
  strokeWidth: 2,
  arrow: false,
});

// ─────────────────────────────────────────────────────────────────────────────
// S4：组合 / 表格
// ─────────────────────────────────────────────────────────────────────────────

/** 表格新增一行时的行高（像素，与任务书 B1「行高 40」一致）。 */
export const DEFAULT_TABLE_ROW_H = 40;

/** 表格新增一列时的列宽（像素）。 */
export const DEFAULT_TABLE_COL_W = 120;

/**
 * 把 `total` 均分成 `count` 份，最后一份吃掉除不尽的余数。
 * 保证 `sum(result) === total`（total 不小于 count 时），这样 colWidths / rowHeights
 * 的和恰好等于 box.w / box.h，渲染时不会出现溢出裁切。
 */
export const evenSplit = (total: number, count: number): number[] => {
  const n = Math.max(1, Math.floor(count));
  const base = Math.max(1, Math.floor(total / n));
  const out: number[] = [];
  let used = 0;
  for (let i = 0; i < n; i += 1) {
    const v = i === n - 1 ? Math.max(total - used, 1) : base;
    out.push(v);
    used += v;
  }
  return out;
};

/**
 * 新建组合节点。
 *
 * `box` 只是占位：真正的包围盒必须由 ops.groupNodes() 从子节点现算（任务书 A3），
 * 所以单独用本工厂造出来的 GroupNode 只适合当“待填的壳”。
 */
export const createGroupNode = (box: Box = { x: 0, y: 0, w: 1, h: 1 }, children: ID[] = []): GroupNode => ({
  id: uid('n'),
  type: 'group',
  box: cloneBox(box),
  children: children.slice(),
});

/** 新建表格节点：默认 3×3，列宽按 box.w 均分，行高按 box.h 均分，单元格全空。 */
export const createTableNode = (box: Box, rows = 3, cols = 3): TableNode => {
  const r = Math.max(1, Math.floor(rows));
  const c = Math.max(1, Math.floor(cols));
  const cells: TableCell[] = [];
  for (let i = 0; i < r * c; i += 1) cells.push({ t: '' });
  return {
    id: uid('n'),
    type: 'table',
    box: cloneBox(box),
    rows: r,
    cols: c,
    colWidths: evenSplit(box.w, c),
    rowHeights: evenSplit(box.h, r),
    cells,
    borderColor: '@muted',
    borderWidth: 1,
    fontSize: 14,
  };
};

/** 图表默认示例数据：三柱，和任务书 §2.2 的样例一致。 */
export const DEFAULT_CHART_DATA: ReadonlyArray<{ label: string; value: number }> = [
  { label: 'A', value: 30 },
  { label: 'B', value: 50 },
  { label: 'C', value: 20 },
];

/**
 * 新建图表节点。默认 bar + 示例数据 + 主题强调色 + 12px 标签 + 不显示数值。
 * data 每次都复制成新数组/新对象，避免调用方改到默认常量。
 */
export const createChartNode = (box: Box, chart: ChartNode['chart'] = 'bar'): ChartNode => ({
  id: uid('n'),
  type: 'chart',
  box: cloneBox(box),
  chart,
  data: DEFAULT_CHART_DATA.map((d) => ({ label: d.label, value: d.value })),
  color: '@accent',
  showValues: false,
  fontSize: 12,
});

/** 新建空文档：1 页、页内无节点、默认主题。 */
export const createDoc = (title: string = DEFAULT_TITLE): Doc => {
  const now = nowIso();
  return {
    schema: DOC_VERSION,
    meta: { title, created: now, modified: now },
    page: { w: DEFAULT_PAGE.w, h: DEFAULT_PAGE.h },
    theme: createTheme(),
    slides: [createSlide()],
  };
};
