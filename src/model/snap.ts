/**
 * 对齐吸附（S9-P1）：**纯几何计算**。
 *
 * 铁律（任务书 2.1）：本文件不 import react、不碰 DOM、不读 store。
 * 所以它既能被 `useCanvasPointer` 调用，也能被单测直接喂数据 —— 阈值、缩放换算、
 * 「按住 Alt 关掉吸附」这些都不在这里，全由调用方决定（任务书 2.3：调用方传 4 / zoom）。
 *
 * 坐标系：一律是**文档坐标**（1280 × 720 的逻辑像素），不是屏幕坐标。
 * 距离阈值也因此是文档单位 —— 缩放为 50% 时 4 屏幕像素 = 8 文档单位，
 * 这个换算必须由调用方做完再传进来，本文件不与 zoom 发生任何关系。
 *
 * 算法（任务书 2.2）：
 * 1. 每个盒提供 6 条候选线：x 轴的左 / 中 / 右，y 轴的上 / 中 / 下；
 * 2. 被测对象是 `moving` 的 6 条线，参考对象是 `others` + 画布的 6 条线；
 * 3. x 轴与 y 轴**各自独立**取距离最近的一对（可能同时吸左对齐和顶对齐）；
 * 4. 距离相同取先出现的候选（`others` 的顺序），保证行为可预测。
 *
 * 文档里没有「吸附强度」「磁力权重」这类概念：只吸最近的一条，不做多目标加权。
 */

import type { Box } from './types';

/** 一条参考线（文档坐标）。 */
export interface Guide {
  /** x = 竖线（对齐左右中），y = 横线（对齐上下中）。 */
  axis: 'x' | 'y';
  /** 参考线在文档坐标上的位置（竖线是 x 值，横线是 y 值）。 */
  at: number;
  /** 参考线延伸范围（竖线是 y 区间，横线是 x 区间）。 */
  from: number;
  to: number;
  /** edge = 贴别人的边，center = 对齐中线，page = 画布自身的中线 / 边。 */
  kind: 'edge' | 'center' | 'page';
}

export interface SnapResult {
  /** 需要在原位移上额外追加的吸附位移（文档单位，含 2 位小数归一）。 */
  dx: number;
  dy: number;
  /** 本次吸附产生的参考线（最多 2 条：x 一条、y 一条）。空数组 = 没吸上。 */
  guides: Guide[];
}

/**
 * 节点数 ≤ 这个值时全量线性扫描（任务书 2.6）。
 * 超过之后只取「与移动盒在 x/y 上都靠得足够近」的候选，避免拖拽期间扫描 5000 个盒。
 */
export const SNAP_LINEAR_LIMIT = 500;

/** 超出线性阈值后，候选盒在 x 与 y 上的最大间隙（文档单位）。刻意远大于阈值 4。 */
export const SNAP_NEIGHBOR_DISTANCE = 200;

/** 浮点比较容差：距离差小于它就当作「距离相同」，保留先出现的候选。 */
const EPS = 1e-6;

/** 一位候选线：值 + 它属于哪种吸附 + 参考对象在另一轴上的跨度（用于算参考线长度）。 */
interface Line {
  value: number;
  kind: Guide['kind'];
  lo: number;
  hi: number;
}

/** 保留 2 位小数：不让浮点尾巴进文档（与 model/resize.ts 的 round2 同一口径）。 */
const round2 = (value: number): number => Math.round(value * 100) / 100;

/** 一个盒在某一轴上的 3 条线；另一轴跨度用于拼参考线长度。 */
const linesX = (box: Box): Line[] => [
  { value: box.x, kind: 'edge', lo: box.y, hi: box.y + box.h },
  { value: box.x + box.w / 2, kind: 'center', lo: box.y, hi: box.y + box.h },
  { value: box.x + box.w, kind: 'edge', lo: box.y, hi: box.y + box.h },
];

const linesY = (box: Box): Line[] => [
  { value: box.y, kind: 'edge', lo: box.x, hi: box.x + box.w },
  { value: box.y + box.h / 2, kind: 'center', lo: box.x, hi: box.x + box.w },
  { value: box.y + box.h, kind: 'edge', lo: box.x, hi: box.x + box.w },
];

/** 画布的 6 条线：左 / 中 / 右 与 上 / 中 / 下，长度贯穿整页（kind 一律 'page'）。 */
const pageLinesX = (page: { w: number; h: number }): Line[] => [
  { value: 0, kind: 'page', lo: 0, hi: page.h },
  { value: page.w / 2, kind: 'page', lo: 0, hi: page.h },
  { value: page.w, kind: 'page', lo: 0, hi: page.h },
];

const pageLinesY = (page: { w: number; h: number }): Line[] => [
  { value: 0, kind: 'page', lo: 0, hi: page.w },
  { value: page.h / 2, kind: 'page', lo: 0, hi: page.w },
  { value: page.h, kind: 'page', lo: 0, hi: page.w },
];

/** 两个区间（a0..a1 与 b0..b1）之间的间隙；重叠时为负数。 */
const gap1d = (a0: number, a1: number, b0: number, b1: number): number => {
  if (b0 > a1) return b0 - a1;
  if (a0 > b1) return a0 - b1;
  return 0;
};

/**
 * 粗筛（任务书 2.6）：只保留「x 与 y 上都离得够近」的候选。
 * 相邻 / 重叠的元素一定留下，远处的元素（用户拖动时根本吸不到）不必进内层循环。
 */
const nearby = (moving: Box, others: Box[]): Box[] => {
  const out: Box[] = [];
  for (const box of others) {
    const gx = gap1d(moving.x, moving.x + moving.w, box.x, box.x + box.w);
    const gy = gap1d(moving.y, moving.y + moving.h, box.y, box.y + box.h);
    if (gx < SNAP_NEIGHBOR_DISTANCE && gy < SNAP_NEIGHBOR_DISTANCE) out.push(box);
  }
  return out;
};

/** 一轴上最近的一对线。`null` = 阈值内没有任何候选。 */
interface AxisHit {
  /** 参考线位置 − 被测线位置，即需要追加的位移。 */
  delta: number;
  /** 参考线本身（用来算 kind / at / 延伸范围）。 */
  line: Line;
  /** 被测线在吸附前的位置（吸附后它就落在 at 上）。 */
  movingValue: number;
}

/**
 * 取一轴上距离最近的一对线。
 *
 * 平局规则：`d < best - EPS` 才算「更近」，所以 `others` 里先出现的候选胜出（任务书 2.2）。
 * 同一参考对象内部，被测线按 左/中/右（上/中/下）的顺序参与比较 —— 这个顺序也是稳定的。
 */
const pickNearest = (moving: Line[], refs: Line[], threshold: number): AxisHit | null => {
  let best: AxisHit | null = null;
  let bestDist = Infinity;
  for (const m of moving) {
    for (const r of refs) {
      const dist = Math.abs(r.value - m.value);
      if (dist > threshold + EPS) continue;
      if (best === null || dist < bestDist - EPS) {
        best = { delta: r.value - m.value, line: r, movingValue: m.value };
        bestDist = dist;
      }
    }
  }
  return best;
};

/**
 * 算一次吸附。
 *
 * @param moving    移动后的候选盒（**已含**本次拖动的原始位移）
 * @param others    其他节点的盒（不含正在拖动的那些；调用方负责排除）
 * @param page      画布尺寸（吸附到页面中线 / 页边用）
 * @param threshold 吸附阈值，文档单位。调用方传 4 / zoom（4 个屏幕像素）。
 *                  `<= 0` 或非有限值时直接不吸附（Alt 关吸附只需要这么传）。
 */
export const computeSnap = (
  moving: Box,
  others: Box[],
  page: { w: number; h: number },
  threshold: number,
): SnapResult => {
  const none: SnapResult = { dx: 0, dy: 0, guides: [] };
  if (!Number.isFinite(threshold) || threshold <= 0) return none;
  if (!Number.isFinite(moving.x) || !Number.isFinite(moving.y)) return none;

  const pool = others.length <= SNAP_LINEAR_LIMIT ? others : nearby(moving, others);

  // 参考线候选：others 的 6 条线按数组顺序排在前面，画布的 6 条排在最后。
  // 平局时「先出现」优先 —— 所以元素之间的对齐会压过「恰好也在页面中线上」。
  const refsX: Line[] = [];
  const refsY: Line[] = [];
  for (const box of pool) {
    for (const line of linesX(box)) refsX.push(line);
    for (const line of linesY(box)) refsY.push(line);
  }
  for (const line of pageLinesX(page)) refsX.push(line);
  for (const line of pageLinesY(page)) refsY.push(line);

  const hitX = pickNearest(linesX(moving), refsX, threshold);
  const hitY = pickNearest(linesY(moving), refsY, threshold);

  // 位移先归一：吸附后的坐标只保留 2 位小数，避免把 1e-13 这种浮点尾巴写进文档。
  const targetX = hitX === null ? moving.x : round2(moving.x + hitX.delta);
  const targetY = hitY === null ? moving.y : round2(moving.y + hitY.delta);
  const dx = targetX - moving.x;
  const dy = targetY - moving.y;

  const guides: Guide[] = [];
  if (hitX !== null) {
    // 竖线：纵向跨度取「移动盒」（吸附后的 y）与「产生吸附的参考盒」的并集；
    // 画布线则贯穿整页高度（pageLinesX 的 lo/hi 已经是 0..page.h）。
    const top = Math.min(targetY, hitX.line.lo);
    const bottom = Math.max(targetY + moving.h, hitX.line.hi);
    guides.push({ axis: 'x', at: targetX + (hitX.movingValue - moving.x), from: top, to: bottom, kind: hitX.line.kind });
  }
  if (hitY !== null) {
    const left = Math.min(targetX, hitY.line.lo);
    const right = Math.max(targetX + moving.w, hitY.line.hi);
    guides.push({ axis: 'y', at: targetY + (hitY.movingValue - moving.y), from: left, to: right, kind: hitY.line.kind });
  }

  return { dx, dy, guides };
};
