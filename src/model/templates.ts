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

import type { Box, LineNode, Node, ShapeNode, Slide, TextNode } from './types';
import { createSlide } from './factory';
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
