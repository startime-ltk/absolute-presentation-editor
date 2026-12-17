/**
 * 内置模板（S9-P2）：三个「套到当前页」的版式。
 *
 * 约定：
 * - 纯函数、不 import react、不碰 DOM（模型层约定）；只按 `page` 尺寸算位置，不读主题值。
 * - **颜色一律用主题引用**（`@text` / `@accent` / `@muted`），绝不写死 hex：
 *   换主题时模板元素要跟着变（验收 B6）。
 * - 产出的是 `Slide`，但**只取它的 `nodes`**：套用模板是替换当前页的内容，
 *   不是新建页（任务书 3.2），所以 `id` 由调用方（docStore）丢弃、沿用当前页的。
 * - 不做模板预览缩略图、不做「存当前页为模板」、不做模板库管理（任务书 3.3）。
 *
 * 版式按 `page.w` / `page.h` 的比例算，固定像素的只有字号与行距 —— 这样换画布尺寸不会崩，
 * 而字号跟着缩会让「48px 大标题」失去意义。
 */

import type { Box, Doc, LineNode, Node, ShapeNode, Slide, TableCell, TableNode, TextNode } from './types';
import { DEFAULT_PAGE, createDoc, createSlide, evenSplit } from './factory';
import { uid } from '../utils/id';

export type TemplateId = 'cover' | 'bullets' | 'two-col';

export interface TemplateDefinition {
  id: TemplateId;
  /** 面板上显示的名字。 */
  name: string;
  /** 面板上显示的一句描述（不做缩略图，成本低）。 */
  thumbHint: string;
  /** 按画布尺寸造一页内容（`id` 会被调用方丢弃）。 */
  build: (page: { w: number; h: number }) => Slide;
}

/** 盒子取整：模板里的坐标不该带小数（面板显示整数、参考线也干净）。 */
const box = (x: number, y: number, w: number, h: number): Box => ({
  x: Math.round(x),
  y: Math.round(y),
  w: Math.max(Math.round(w), 1),
  h: Math.max(Math.round(h), 1),
});

/** 文本节点的唯一构造入口：保证每个模板的 runs / style 形状一致。 */
const text = (
  b: Box,
  content: string,
  opts: {
    size: number;
    lineHeight: number;
    color: string;
    bold?: boolean;
    align?: TextNode['style']['align'];
    valign?: TextNode['style']['valign'];
  },
): TextNode => {
  const node: TextNode = {
    id: uid('n'),
    type: 'text',
    box: b,
    runs: [{ t: content }],
    style: {
      size: opts.size,
      lineHeight: opts.lineHeight,
      color: opts.color,
      align: opts.align === undefined ? 'left' : opts.align,
      valign: opts.valign === undefined ? 'top' : opts.valign,
    },
  };
  if (opts.bold === true) node.style.bold = true;
  return node;
};

/** 水平线 / 竖线：端点坐标相对 box（types.ts 的 LineNode 契约）。 */
const line = (b: Box, vertical: boolean, strokeWidth: number, stroke: string): LineNode => ({
  id: uid('n'),
  type: 'line',
  box: b,
  x1: vertical ? Math.round(b.w / 2) : 0,
  y1: vertical ? 0 : Math.round(b.h / 2),
  x2: vertical ? Math.round(b.w / 2) : Math.round(b.w),
  y2: vertical ? Math.round(b.h) : Math.round(b.h / 2),
  stroke,
  strokeWidth,
  arrow: false,
});

/**
 * 占位矩形：右侧「示意插图位」用。
 *
 * 用「页背景色填充 + 次要色描边」而不是节点级 `opacity`：opacity 会把选中环、手柄一起变淡，
 * 选中时看着像出了 bug。两个颜色同样走主题引用（`@bg` / `@muted`），换主题照样跟着变。
 */
const rect = (b: Box, fill: string, stroke: string, strokeWidth: number, radius: number): ShapeNode => ({
  id: uid('n'),
  type: 'shape',
  box: b,
  shape: 'rect',
  fill,
  stroke,
  strokeWidth,
  radius,
});

const coverNodes = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.1, page.h * 0.38, page.w * 0.8, 96), '在这里输入标题', {
    size: 48,
    lineHeight: 1.25,
    color: '@text',
  });
  const subtitle = text(
    box(page.w * 0.1, title.box.y + title.box.h + 12, page.w * 0.8, 40),
    '副标题：一句话说明这份材料要讲什么',
    { size: 24, lineHeight: 1.4, color: '@muted' },
  );
  // 2px 强调色横线：默认 160px 长，留在标题块左下方（box.h 只是给 line 的定位余量）。
  const rule = line(
    box(page.w * 0.1, subtitle.box.y + subtitle.box.h + 26, 160, 24),
    false,
    2,
    '@accent',
  );
  return [title, subtitle, rule];
};

const bulletNodes = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.12, page.h * 0.14, page.w * 0.76, 56), '要点页标题', {
    size: 32,
    lineHeight: 1.25,
    color: '@text',
  });

  const items = ['要点一', '要点二', '要点三', '要点四'];
  const itemH = 40;
  const itemGap = 24;
  const top = title.box.y + title.box.h + 36;
  const itemsBottom = top + items.length * itemH + (items.length - 1) * itemGap;

  // 左侧竖参考线：贯穿四条要点的高度（3px 强调色）。
  const rule = line(box(page.w * 0.12, top, 6, itemsBottom - top), true, 3, '@accent');

  const nodes: Node[] = [title, rule];
  const left = Math.round(page.w * 0.12) + 26;
  for (let i = 0; i < items.length; i += 1) {
    nodes.push(
      text(box(left, top + i * (itemH + itemGap), page.w * 0.88 - left, itemH), items[i], {
        size: 18,
        lineHeight: 1.5,
        color: '@text',
        valign: 'middle',
      }),
    );
  }
  return nodes;
};

const twoColNodes = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.09, page.h * 0.1, page.w * 0.82, 56), '两栏页标题', {
    size: 32,
    lineHeight: 1.25,
    color: '@text',
  });

  const bodyTop = title.box.y + title.box.h + 32;
  const bodyH = page.h * 0.44;
  const bodyLeft = text(
    box(page.w * 0.09, bodyTop, page.w * 0.4, bodyH),
    '左侧正文。\n双击可以改成你自己的内容。\n这里适合放解释、数据或引用。',
    { size: 18, lineHeight: 1.6, color: '@text' },
  );
  // 右侧占位：示意「这里放插图」，用主题次要色 + 低透明度，不抢版面。
  const placeholder = rect(
    box(page.w * 0.55, bodyTop, page.w * 0.36, bodyH),
    '@bg',
    '@muted',
    2,
    6,
  );
  return [title, bodyLeft, placeholder];
};

// ─────────────────────────────────────────────────────────────────────────────
// 完整示例文档（S13-P3）：5 页，一次技术分享
//
// 与上面三个模板的区别：模板**只替换当前页**，示例**替换整份文档**（可撤销）。
// 内容全部用主题引用（@text / @accent / @muted / @bg），换主题时整套跟着变。
// 排版刻意留白：内容不要顶到页边，避免暴露"溢出即裁切"的边界（任务书第 10 节）。
// ─────────────────────────────────────────────────────────────────────────────

/** 表格节点：列宽按宽度均分、行高按高度均分（与 factory.createTableNode 同一套算法）。 */
const tableNode = (b: Box, rows: number, cols: number, cells: TableCell[]): TableNode => ({
  id: uid('n'),
  type: 'table',
  box: b,
  rows,
  cols,
  colWidths: evenSplit(b.w, cols),
  rowHeights: evenSplit(b.h, rows),
  cells,
  borderColor: '@muted',
  borderWidth: 1,
  fontSize: 14,
});

const exampleCover = (page: { w: number; h: number }): Node[] => {
  const eyebrow = text(box(page.w * 0.1, page.h * 0.3, page.w * 0.8, 28), '技术分享 · 2026', {
    size: 16,
    lineHeight: 1.4,
    color: '@muted',
  });
  const title = text(box(page.w * 0.1, page.h * 0.37, page.w * 0.8, 96), '把一致性做进流程', {
    size: 52,
    lineHeight: 1.2,
    color: '@text',
    bold: true,
  });
  const subtitle = text(
    box(page.w * 0.1, title.box.y + title.box.h + 14, page.w * 0.72, 44),
    '一次关于「设计与实现如何对齐」的复盘',
    { size: 22, lineHeight: 1.4, color: '@muted' },
  );
  const rule = line(box(page.w * 0.1, subtitle.box.y + subtitle.box.h + 26, 180, 24), false, 3, '@accent');
  return [eyebrow, title, subtitle, rule];
};

const exampleBullets = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.1, page.h * 0.13, page.w * 0.8, 52), '四件正在做的事', {
    size: 32,
    lineHeight: 1.25,
    color: '@text',
    bold: true,
  });

  const items = [
    '把设计稿里的间距写成组件参数，而不是靠目测',
    '所有颜色走主题引用，换主题不需要改任何一个节点',
    '导出产物与编辑器共用同一套排版函数',
    '每一条交互都配一条可复现的自动化断言',
  ];
  const itemH = 44;
  const itemGap = 22;
  const top = title.box.y + title.box.h + 40;
  const rule = line(box(page.w * 0.1, top, 6, items.length * itemH + (items.length - 1) * itemGap), true, 3, '@accent');

  const nodes: Node[] = [title, rule];
  const left = Math.round(page.w * 0.1) + 28;
  for (let i = 0; i < items.length; i += 1) {
    nodes.push(
      text(box(left, top + i * (itemH + itemGap), page.w * 0.86 - left, itemH), items[i], {
        size: 18,
        lineHeight: 1.6,
        color: '@text',
        valign: 'middle',
      }),
    );
  }
  return nodes;
};

const exampleTwoCol = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.08, page.h * 0.12, page.w * 0.84, 52), '为什么"看起来一样"还不够', {
    size: 32,
    lineHeight: 1.25,
    color: '@text',
    bold: true,
  });
  const bodyTop = title.box.y + title.box.h + 34;
  const bodyH = page.h * 0.42;
  const body = text(
    box(page.w * 0.08, bodyTop, page.w * 0.38, bodyH),
    '设计稿是静态的，产品是活的。\n\n同一段文字在编辑器里和导出的 HTML 里，\n只要行高差 0.5px，一页就会挪位。\n\n所以我们不比"看起来"，比的是逐像素的几何。',
    { size: 18, lineHeight: 1.7, color: '@text' },
  );
  const placeholder = rect(box(page.w * 0.52, bodyTop, page.w * 0.4, bodyH), '@bg', '@muted', 2, 8);
  const caption = text(
    box(page.w * 0.52, bodyTop + bodyH + 10, page.w * 0.4, 28),
    '右侧放一张示意图（双击可替换为图片）',
    { size: 14, lineHeight: 1.4, color: '@muted' },
  );
  return [title, body, placeholder, caption];
};

const exampleTable = (page: { w: number; h: number }): Node[] => {
  const title = text(box(page.w * 0.08, page.h * 0.12, page.w * 0.84, 52), '这一季的数字', {
    size: 32,
    lineHeight: 1.25,
    color: '@text',
    bold: true,
  });

  // 3 行 × 4 列，左上 2×2 合并成一格（It 有一处合并 —— 验收 P3-4）
  const cells: TableCell[] = [
    { t: '指标', rowspan: 2, colspan: 2, align: 'center', valign: 'middle', bold: true },
    { t: '' },
    { t: 'Q3', align: 'center', valign: 'middle', bold: true },
    { t: 'Q4', align: 'center', valign: 'middle', bold: true },
    { t: '' },
    { t: '' },
    { t: '转化率', valign: 'middle' },
    { t: '12%', align: 'right', valign: 'middle' },
    { t: '平均时长', valign: 'middle' },
    { t: '4.2 分钟', align: 'right', valign: 'middle' },
    { t: '上线数', valign: 'middle' },
    { t: '18', align: 'right', valign: 'middle' },
  ];
  const table = tableNode(box(page.w * 0.08, page.h * 0.24, page.w * 0.84, 264), 3, 4, cells);

  const note = text(box(page.w * 0.08, page.h * 0.24 + 264 + 18, page.w * 0.84, 26), '数据为示意，非真实统计', {
    size: 14,
    lineHeight: 1.4,
    color: '@muted',
  });
  return [title, table, note];
};

const exampleEnding = (page: { w: number; h: number }): Node[] => {
  const line1 = text(box(page.w * 0.12, page.h * 0.36, page.w * 0.76, 72), '一致性不是一次改完的，是每次都少偏一点。', {
    size: 34,
    lineHeight: 1.35,
    color: '@text',
    align: 'center',
    valign: 'middle',
  });
  const rule = line(box(page.w * 0.44, line1.box.y + line1.box.h + 22, page.w * 0.12, 20), false, 3, '@accent');
  const contact = text(box(page.w * 0.12, rule.box.y + 44, page.w * 0.76, 30), '有问题欢迎随时找我 · hello@example.com', {
    size: 16,
    lineHeight: 1.5,
    color: '@muted',
    align: 'center',
  });
  return [line1, rule, contact];
};

/**
 * 完整示例文档：5 页、替换整份文档（`docStore.replaceDoc`，可撤销）。
 *
 * 页序：封面 / 要点 / 图文 / 表格 / 结尾。画布尺寸取默认 1280×720。
 */
export const buildExampleDoc = (): Doc => {
  const page = { w: DEFAULT_PAGE.w, h: DEFAULT_PAGE.h };
  const doc = createDoc('把一致性做进流程');
  const slides: Slide[] = [
    { ...createSlide(), nodes: exampleCover(page) },
    { ...createSlide(), nodes: exampleBullets(page) },
    { ...createSlide(), nodes: exampleTwoCol(page) },
    { ...createSlide(), nodes: exampleTable(page) },
    { ...createSlide(), nodes: exampleEnding(page) },
  ];
  return { ...doc, slides };
};

/** 三个内置模板。顺序即面板里的显示顺序。 */
export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: 'cover',
    name: '封面',
    thumbHint: '大标题 + 副标题 + 一条强调色横线',
    build: (page) => ({ ...createSlide(), nodes: coverNodes(page) }),
  },
  {
    id: 'bullets',
    name: '要点页',
    thumbHint: '标题 + 四条要点，左侧一条竖参考线',
    build: (page) => ({ ...createSlide(), nodes: bulletNodes(page) }),
  },
  {
    id: 'two-col',
    name: '两栏',
    thumbHint: '标题 + 左侧正文 + 右侧插图占位',
    build: (page) => ({ ...createSlide(), nodes: twoColNodes(page) }),
  },
];

/** 按 id 找模板（找不到返回 undefined，调用方据此报错而不是静默套一个空页）。 */
export const findTemplate = (id: string): TemplateDefinition | undefined =>
  TEMPLATES.find((tpl) => tpl.id === id);
