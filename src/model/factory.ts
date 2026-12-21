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
  MediaNode,
  Node,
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
    text: '#161b20',
    accent: '#0e7490',
    muted: '#5f6b73',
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
    label: '青蓝',
    theme: presetTheme({
      bg: '#ffffff', text: '#161b20', accent: '#0e7490', muted: '#5f6b73',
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
  {
    id: 'indigo',
    label: '靛蓝',
    theme: presetTheme({
      bg: '#f8f9ff', text: '#1a1b3a', accent: '#4338ca', muted: '#6a6f8a',
    }),
  },
  {
    id: 'rose',
    label: '玫红',
    theme: presetTheme({
      bg: '#fff8fa', text: '#2a1a20', accent: '#b83262', muted: '#8a6a76',
    }),
  },
  {
    id: 'forest',
    label: '森绿',
    theme: presetTheme({
      bg: '#f6fbf5', text: '#16241a', accent: '#2f7d32', muted: '#5f7a61',
    }),
  },
  {
    id: 'amber',
    label: '琥珀',
    theme: presetTheme({
      bg: '#fffdf5', text: '#241d0f', accent: '#a16207', muted: '#7d7152',
    }),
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

/** GAP1D：媒体节点可选类型（TopBar 面板按这个顺序出按钮）。 */
export const MEDIA_KINDS: ReadonlyArray<{ id: MediaNode['media']; label: string }> = [
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
];

/**
 * GAP1D：新建媒体节点。默认 video + 空 src（渲染层画「未选择媒体」占位框）。
 * box 省略时用 16:9 的 640×360；controls 默认 true（渲染层以 controls !== false 判）。
 */
export const createMediaNode = (
  box: Box = { x: 0, y: 0, w: 640, h: 360 },
  media: MediaNode['media'] = 'video',
  src = '',
): MediaNode => ({
  id: uid('n'),
  type: 'media',
  box: cloneBox(box),
  media,
  src,
  controls: true,
});

// ─────────────────────────────────────────────────────────────────────────────
// GAP1C：SmartArt 近似（关系图模板）
//
// 不做真 SmartArt：每种模板就是一组「绝对坐标的 shape / line / text + 一个 group」。
// 插入后是普通可编辑的扁平节点（子节点 parentId 指向 group），不强求改数据自动重排。
// 全部用现有 node 类型拼装，走标准 addNode 路径（不碰 ops 的 assertNode 判定）。
// ─────────────────────────────────────────────────────────────────────────────

export type SmartArtKind = 'process' | 'cycle' | 'hierarchy' | 'list' | 'pyramid' | 'matrix';

/** 模板清单（TopBar 面板按这个顺序出按钮）。 */
export const SMART_ART_KINDS: ReadonlyArray<{ id: SmartArtKind; label: string; hint: string }> = [
  { id: 'process', label: '流程', hint: '步骤依次推进' },
  { id: 'cycle', label: '循环', hint: '环形往复' },
  { id: 'hierarchy', label: '层级', hint: '树形上下级' },
  { id: 'list', label: '列表', hint: '并列条目' },
  { id: 'pyramid', label: '金字塔', hint: '自下而上层级递进' },
  { id: 'matrix', label: '矩阵', hint: '2×2 四象限' },
];

/**
 * GAP1C：按模板生成一组节点（[group, ...子节点]）。
 * box 是整组的占位区，子节点都用绝对文档坐标（相对 box 的 x/y 加偏移）。
 * 返回数组里的 group 最先，其 children = 其余节点 id；子节点 parentId = group.id。
 */
export const createSmartArt = (box: Box, kind: SmartArtKind, theme: Theme): Node[] => {
  const groupId = uid('n');
  const parts: Node[] = [];
  const { x: X, y: Y, w: W, h: H } = box;
  const accent = theme.colors.accent;
  const muted = theme.colors.muted;
  const paper = theme.colors.bg;

  const boxAt = (x: number, y: number, w: number, h: number): Box => ({
    x: Math.round(x),
    y: Math.round(y),
    w: Math.max(1, Math.round(w)),
    h: Math.max(1, Math.round(h)),
  });

  const addShape = (
    x: number, y: number, w: number, h: number,
    shape: ShapeNode['shape'], fill: string, stroke?: string,
  ): void => {
    const node = createShapeNode(boxAt(x, y, w, h), shape);
    node.fill = fill;
    if (stroke) {
      node.stroke = stroke;
      node.strokeWidth = 1;
    }
    node.parentId = groupId;
    parts.push(node);
  };

  const addText = (
    x: number, y: number, w: number, h: number,
    t: string, size: number, color: string,
    align: 'left' | 'center' | 'right' = 'center',
    valign: 'top' | 'middle' | 'bottom' = 'middle',
    bold = true,
  ): void => {
    const node = createTextNode(boxAt(x, y, w, h));
    node.runs = [{ t, b: bold, color }];
    node.style = { size, lineHeight: 1.2, color, align, valign };
    node.parentId = groupId;
    parts.push(node);
  };

  const addLine = (
    x: number, y: number, w: number, h: number,
    x1: number, y1: number, x2: number, y2: number,
    arrow = true,
  ): void => {
    const node = createLineNode(boxAt(x, y, w, h));
    node.x1 = Math.round(x1);
    node.y1 = Math.round(y1);
    node.x2 = Math.round(x2);
    node.y2 = Math.round(y2);
    node.stroke = muted;
    node.strokeWidth = 2;
    node.arrow = arrow;
    node.parentId = groupId;
    parts.push(node);
  };

  const fontSize = theme.scale[3];
  const smallFont = theme.scale[4];
  const pad = Math.max(16, Math.round(Math.min(W, H) * 0.06));
  const gap = Math.max(10, Math.round(pad * 0.6));

  if (kind === 'process') {
    // 4 个横排框 + 3 个箭头
    const n = 4;
    const bw = Math.max(40, Math.round((W - pad * 2 - gap * (n - 1)) / n));
    const bh = Math.max(48, Math.round(Math.min(H * 0.4, 120)));
    const by = Y + Math.round((H - bh) / 2);
    for (let i = 0; i < n; i += 1) {
      const bx = X + pad + i * (bw + gap);
      addShape(bx, by, bw, bh, 'rect', accent);
      addText(bx + 4, by + 4, bw - 8, bh - 8, `步骤 ${i + 1}`, fontSize, paper);
      if (i < n - 1) addShape(bx + bw, by + Math.round((bh - 16) / 2), gap, 16, 'arrowRight', muted);
    }
  } else if (kind === 'cycle') {
    // 4 个圆环排布 + 4 条带箭头连线
    const s = Math.max(40, Math.round(Math.min(W, H) * 0.24));
    const cx = X + W / 2;
    const cy = Y + H / 2;
    const off = s + gap + 8;
    const centers = [
      { x: cx, y: cy - off, label: '计划' },
      { x: cx + off, y: cy, label: '执行' },
      { x: cx, y: cy + off, label: '检查' },
      { x: cx - off, y: cy, label: '改进' },
    ];
    addLine(X, Y, W, H, centers[0].x - X, centers[0].y + s / 2 - Y, centers[1].x - s / 2 - X, centers[1].y - Y);
    addLine(X, Y, W, H, centers[1].x + s / 2 - X, centers[1].y - Y, centers[2].x - X, centers[2].y - s / 2 - Y);
    addLine(X, Y, W, H, centers[2].x - X, centers[2].y + s / 2 - Y, centers[3].x + s / 2 - X, centers[3].y - Y);
    addLine(X, Y, W, H, centers[3].x - s / 2 - X, centers[3].y - Y, centers[0].x - X, centers[0].y - s / 2 - Y);
    for (const c of centers) {
      addShape(c.x - s / 2, c.y - s / 2, s, s, 'ellipse', accent);
      addText(c.x - s / 2 + 3, c.y - s / 2 + 3, s - 6, s - 6, c.label, smallFont, paper);
    }
  } else if (kind === 'hierarchy') {
    // 1 个根 + 3 个子 + 3 条连接线
    const rootW = Math.max(80, Math.round(Math.min(W * 0.34, 240)));
    const nodeW = Math.max(60, Math.round((W - pad * 2 - gap * 2) / 3));
    const bh = Math.max(44, Math.round(Math.min(H * 0.22, 76)));
    const rootX = X + Math.round((W - rootW) / 2);
    const rootY = Y + pad;
    const childY = Y + H - pad - bh;
    const labels = ['甲', '乙', '丙'];
    const childXs: number[] = [];
    for (let i = 0; i < 3; i += 1) childXs.push(X + pad + i * (nodeW + gap));
    const rx = rootX + rootW / 2 - X;
    const ry = rootY + bh - Y;
    for (let i = 0; i < 3; i += 1) {
      addLine(X, Y, W, H, rx, ry, childXs[i] + nodeW / 2 - X, childY - Y, false);
    }
    addShape(rootX, rootY, rootW, bh, 'rect', accent);
    addText(rootX + 4, rootY + 4, rootW - 8, bh - 8, '总览', fontSize, paper);
    for (let i = 0; i < 3; i += 1) {
      addShape(childXs[i], childY, nodeW, bh, 'rect', muted);
      addText(childXs[i] + 4, childY + 4, nodeW - 8, bh - 8, labels[i], smallFont, paper);
    }
  } else if (kind === 'list') {
    // list：4 行并列条目（序号圆 + 横条 + 文本）
    const rows = 4;
    const rowH = Math.max(32, Math.round((H - pad * 2 - gap * (rows - 1)) / rows));
    const circle = Math.max(20, Math.round(rowH * 0.7));
    for (let i = 0; i < rows; i += 1) {
      const ry = Y + pad + i * (rowH + gap);
      addShape(X + pad, ry + Math.round((rowH - circle) / 2), circle, circle, 'ellipse', accent);
      addText(X + pad, ry + Math.round((rowH - circle) / 2), circle, circle, String(i + 1), smallFont, paper);
      addShape(X + pad + circle + gap, ry, W - pad * 2 - circle - gap, rowH, 'rect', muted);
      addText(
        X + pad + circle + gap + 8, ry + 2,
        W - pad * 2 - circle - gap - 16, rowH - 4,
        `条目 ${i + 1}`, smallFont, paper, 'left',
      );
    }
  } else if (kind === 'pyramid') {
    // v3.11.2：三层金字塔（上窄下宽）
    const levels = 3;
    const bh = Math.max(24, Math.round((H - pad * 2 - gap * (levels - 1)) / levels));
    for (let i = 0; i < levels; i += 1) {
      const w = Math.round(W * (0.42 + i * 0.24));
      const bx = X + Math.round((W - w) / 2);
      const by = Y + pad + i * (bh + gap);
      addShape(bx, by, w, bh, 'rect', i === 0 ? accent : muted);
      addText(bx + 4, by + 4, w - 8, bh - 8, `层级 ${i + 1}`, fontSize, paper);
    }
  } else if (kind === 'matrix') {
    // v3.11.2：2×2 四象限
    const cw = Math.round((W - pad * 2 - gap) / 2);
    const ch = Math.round((H - pad * 2 - gap) / 2);
    const labels = ['象限一', '象限二', '象限三', '象限四'];
    for (let i = 0; i < 4; i += 1) {
      const bx = X + pad + (i % 2) * (cw + gap);
      const by = Y + pad + Math.floor(i / 2) * (ch + gap);
      addShape(bx, by, cw, ch, 'rect', i === 0 ? accent : muted);
      addText(bx + 4, by + 4, cw - 8, ch - 8, labels[i], fontSize, paper);
    }
  }

  const group = createGroupNode(cloneBox(box), parts.map((p) => p.id));
  group.id = groupId; // 子节点 parentId 用的就是 groupId，这里对齐 group 自己的 id
  group.smartArt = kind; // v3.7.2：标记为 SmartArt，Inspector 显示数据编辑窗格
  return [group, ...parts];
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP1E：版式模板（母版轻量替代）—— 4 套「一键套到当前页」的节点组合
//
// 不改 types.ts：没有新字段。全部用现有 TextNode / ShapeNode 拼出来
// （颜色走主题引用 @text / @muted / @accent，随主题切换）。
// 坐标一律按 page.w / page.h 的比例算 —— 换画布尺寸照样成立。
// ─────────────────────────────────────────────────────────────────────────────

export type LayoutKind = 'cover' | 'title-content' | 'two-col' | 'end' | 'three-col' | 'section';

/** 6 套版式模板（TopBar「版式」面板按这个顺序出按钮）。 */
export const LAYOUT_KINDS: ReadonlyArray<{ id: LayoutKind; label: string; hint: string }> = [
  { id: 'cover', label: '封面', hint: '大标题 + 副标题 + 装饰线' },
  { id: 'title-content', label: '标题 + 内容', hint: '顶部标题 + 内容占位' },
  { id: 'two-col', label: '两栏', hint: '标题 + 左右两栏文本框' },
  { id: 'end', label: '结束页', hint: '居中「谢谢」大字' },
  { id: 'three-col', label: '三栏', hint: '标题 + 三栏内容文本框' },
  { id: 'section', label: '章节页', hint: '大号章节序号 + 章节标题' },
];

/** 版式模板的占位文案（面板文案 / e2e 断言共用同一份）。 */
export const LAYOUT_TEXT = {
  coverTitle: '在此输入标题',
  coverSubtitle: '副标题：一句话说明这份材料要讲什么',
  title: '在此输入标题',
  content: '在此输入内容',
  leftCol: '左栏内容',
  rightCol: '右栏内容',
  thanks: '谢谢',
  thanksSub: '感谢观看',
  col1: '栏目一内容',
  col2: '栏目二内容',
  col3: '栏目三内容',
  sectionNum: '01',
  sectionTitle: '章节标题',
} as const;

/** 版式盒：一律取整，避免模板坐标带小数。 */
const layoutBox = (x: number, y: number, w: number, h: number): Box => ({
  x: Math.round(x),
  y: Math.round(y),
  w: Math.max(1, Math.round(w)),
  h: Math.max(1, Math.round(h)),
});

/** 版式文本节点：runs / style 的形状统一在这里造。 */
const layoutText = (
  b: Box,
  t: string,
  size: number,
  color: string,
  align: TextNode['style']['align'],
  valign: TextNode['style']['valign'],
  bold = false,
): TextNode => {
  const node = createTextNode(b);
  node.runs = [{ t }];
  node.style = { size, lineHeight: 1.3, color, align, valign };
  if (bold) node.style.bold = true;
  return node;
};

/** 版式装饰线：一条细的强调色矩形。 */
const layoutRule = (x: number, y: number, w: number, h: number): ShapeNode => {
  const node = createShapeNode(layoutBox(x, y, w, h), 'rect');
  node.fill = '@accent';
  node.radius = 2;
  return node;
};

/**
 * GAP1E：按版式名生成一组节点（2–4 个 TextNode + 可选 ShapeNode 装饰）。
 *
 * page 是 doc.page（默认 1280×720）—— 所有坐标按它的比例算。
 * 调用方用这组节点**替换**当前页 nodes（replaceDoc → 一步撤销）。
 */
export const createLayoutNodes = (layout: LayoutKind, page: { w: number; h: number }): Node[] => {
  const W = Math.max(1, page.w);
  const H = Math.max(1, page.h);

  if (layout === 'cover') {
    // 大标题 48px 居中 + 副标题 24px 居中 + 一条 12% 页宽的强调色装饰线
    const title = layoutText(
      layoutBox(W * 0.1, H * 0.34, W * 0.8, 96),
      LAYOUT_TEXT.coverTitle, 48, '@text', 'center', 'middle', true,
    );
    const subtitle = layoutText(
      layoutBox(W * 0.1, title.box.y + title.box.h + 16, W * 0.8, 40),
      LAYOUT_TEXT.coverSubtitle, 24, '@muted', 'center', 'top',
    );
    const ruleW = Math.round(W * 0.12);
    const rule = layoutRule((W - ruleW) / 2, subtitle.box.y + subtitle.box.h + 24, ruleW, 4);
    return [title, subtitle, rule];
  }

  if (layout === 'title-content') {
    // 顶部标题 + 一条细分隔线 + 下方内容占位文本框
    const title = layoutText(
      layoutBox(W * 0.08, H * 0.08, W * 0.84, 56),
      LAYOUT_TEXT.title, 32, '@text', 'left', 'middle', true,
    );
    const rule = layoutRule(W * 0.08, title.box.y + title.box.h + 12, Math.round(W * 0.84), 3);
    const content = layoutText(
      layoutBox(W * 0.08, title.box.y + title.box.h + 28, W * 0.84, H * 0.55),
      LAYOUT_TEXT.content, 18, '@text', 'left', 'top',
    );
    return [title, rule, content];
  }

  if (layout === 'two-col') {
    // 标题 + 左右两栏文本框 + 中间一条竖分隔线
    const title = layoutText(
      layoutBox(W * 0.08, H * 0.08, W * 0.84, 56),
      LAYOUT_TEXT.title, 32, '@text', 'left', 'middle', true,
    );
    const top = title.box.y + title.box.h + 28;
    const colH = H * 0.56;
    const left = layoutText(layoutBox(W * 0.08, top, W * 0.4, colH), LAYOUT_TEXT.leftCol, 18, '@text', 'left', 'top');
    const right = layoutText(layoutBox(W * 0.52, top, W * 0.4, colH), LAYOUT_TEXT.rightCol, 18, '@text', 'left', 'top');
    const divider = layoutRule(W * 0.5 - 2, top, 4, colH);
    return [title, left, right, divider];
  }

  if (layout === 'three-col') {
    // v3.11.1：标题 + 三栏内容文本框
    const title = layoutText(
      layoutBox(W * 0.08, H * 0.08, W * 0.84, 56),
      LAYOUT_TEXT.title, 32, '@text', 'left', 'middle', true,
    );
    const top = title.box.y + title.box.h + 28;
    const colH = H * 0.56;
    const c1 = layoutText(layoutBox(W * 0.06, top, W * 0.27, colH), LAYOUT_TEXT.col1, 18, '@text', 'left', 'top');
    const c2 = layoutText(layoutBox(W * 0.365, top, W * 0.27, colH), LAYOUT_TEXT.col2, 18, '@text', 'left', 'top');
    const c3 = layoutText(layoutBox(W * 0.67, top, W * 0.27, colH), LAYOUT_TEXT.col3, 18, '@text', 'left', 'top');
    return [title, c1, c2, c3];
  }

  if (layout === 'section') {
    // v3.11.1：大号章节序号 + 章节标题 + 装饰线
    const num = layoutText(layoutBox(W * 0.12, H * 0.30, W * 0.22, 120), LAYOUT_TEXT.sectionNum, 96, '@accent', 'left', 'middle', true);
    const st = layoutText(layoutBox(W * 0.36, H * 0.36, W * 0.52, 90), LAYOUT_TEXT.sectionTitle, 44, '@text', 'left', 'middle', true);
    const rule = layoutRule(W * 0.12, num.box.y + num.box.h + 16, Math.round(W * 0.6), 4);
    return [num, st, rule];
  }

  // end：居中「谢谢」大字 + 小字 + 一条装饰线
  const thanks = layoutText(
    layoutBox(W * 0.2, H * 0.38, W * 0.6, 110),
    LAYOUT_TEXT.thanks, 72, '@text', 'center', 'middle', true,
  );
  const sub = layoutText(
    layoutBox(W * 0.2, thanks.box.y + thanks.box.h + 14, W * 0.6, 36),
    LAYOUT_TEXT.thanksSub, 20, '@muted', 'center', 'top',
  );
  const ruleW = Math.round(W * 0.12);
  const rule = layoutRule((W - ruleW) / 2, sub.box.y + sub.box.h + 20, ruleW, 4);
  return [thanks, sub, rule];
};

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
