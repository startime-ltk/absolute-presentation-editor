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
  /** edge = 贴别人的边，center = 对齐中线，page = 画布自身的中线 / 边，gap = 等距。 */
  kind: 'edge' | 'center' | 'page' | 'gap';
}

/**
 * 等距标记（S13-P1）：两条「一样长」的间隙示意线。
 *
 * 与 `Guide` 分开是因为语义不同：参考线是「对齐到某条线」，等距线是「这两段一样长」。
 * 画法共用同一套（细虚线、按 1/zoom 反算），但 DOM 上分别打 `data-snap-guide` / `data-snap-gap`。
 */
export interface GapMark {
  /** x = 水平的两段虚线（表示横向两个间隙），y = 竖直的两段。 */
  axis: 'x' | 'y';
  /** 线所在的位置：x 轴用 y（横线的高度），y 轴用 x（竖线的横向位置）。 */
  at: number;
  /** 起点（轴线坐标）。 */
  from: number;
  /** 终点（轴线坐标）。 */
  to: number;
}

export interface SnapResult {
  /** 需要在原位移上额外追加的吸附位移（文档单位，含 2 位小数归一）。 */
  dx: number;
  dy: number;
  /** 本次吸附产生的参考线（最多 2 条：x 一条、y 一条）。空数组 = 没吸上。 */
  guides: Guide[];
  /** 等距吸附产生的示意线（最多 4 条：每轴两段）。空数组 = 没有等距吸附。 */
  gaps: GapMark[];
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
 * 等距候选（S13-P1）：在 `axis` 轴上，把 `moving` 调整到「左右两个邻居的间隙相等」的位置。
 *
 * 邻居的定义（任务书 2.2）：
 * - 左邻 = `A.right <= moving.left` 里 `A.right` 最大的那个；
 * - 右邻 = `B.left >= moving.right` 里 `B.left` 最小的那个；
 * - 两个都存在才算候选（只有一侧有邻居时，交给边缘 / 中心吸附）。
 *
 * 目标：`moving.left - A.right === B.left - moving.right`
 *   ⇒ 目标左间隙 = (可分配空间 - moving.w) / 2
 *   ⇒ delta = 目标左间隙 - 当前左间隙
 *
 * 阈值判据用 `|delta| <= threshold`（含等号，任务书第 10 节）：边界上直接吸住，
 * **不在边界做二次修正**，否则指针在阈值附近抖动时对象会来回跳。
 *
 * 邻居太近（可分配空间放不下 moving）时返回 null —— 那种情况无论怎么放都会重叠。
 */
export function computeGapSnap(
  moving: Box,
  others: Box[],
  axis: 'x' | 'y',
  threshold: number,
): { delta: number; gap: number; leftEdge: Box; rightEdge: Box } | null {
  if (!Number.isFinite(threshold) || threshold <= 0) return null;

  const lo = (b: Box): number => (axis === 'x' ? b.x : b.y);
  const hi = (b: Box): number => (axis === 'x' ? b.x + b.w : b.y + b.h);
  const size = axis === 'x' ? moving.w : moving.h;
  const m0 = lo(moving);
  const m1 = hi(moving);

  let leftEdge: Box | null = null;
  let leftMax = -Infinity;
  let rightEdge: Box | null = null;
  let rightMin = Infinity;

  for (const b of others) {
    const bLo = lo(b);
    const bHi = hi(b);
    if (bHi <= m0 && bHi > leftMax) {
      leftEdge = b;
      leftMax = bHi;
    }
    if (bLo >= m1 && bLo < rightMin) {
      rightEdge = b;
      rightMin = bLo;
    }
  }

  if (leftEdge === null || rightEdge === null) return null;

  const span = rightMin - leftMax;
  if (!Number.isFinite(span) || span <= 0) return null;

  const targetGap = (span - size) / 2;
  if (targetGap <= 0) return null;

  const currentGap = m0 - leftMax;
  const delta = targetGap - currentGap;
  if (Math.abs(delta) > threshold + EPS) return null;

  return { delta, gap: targetGap, leftEdge, rightEdge };
}

/**
 * 一轴上「线候选」与「等距候选」的**唯一裁决**（S13-P1 第 2.3 节）。
 *
 * 规则：比较位移绝对值，取更小的那个；**相同（差 < EPS）时线候选胜出**，
 * 于是优先级自动是 `edge / center / page > gap`。
 * 关键点：一轴只有一个 delta 生效 —— 绝不允许两个候选的位移叠加（那会让对象滑走）。
 */
const pickAxis = (
  moving: Box,
  pool: Box[],
  axis: 'x' | 'y',
  lineHit: AxisHit | null,
  threshold: number,
): { delta: number; gap: { gap: number; leftEdge: Box; rightEdge: Box } | null } => {
  const gapHit = computeGapSnap(moving, pool, axis, threshold);
  if (gapHit === null) return { delta: lineHit === null ? 0 : lineHit.delta, gap: null };
  if (lineHit === null) return { delta: gapHit.delta, gap: gapHit };
  if (Math.abs(gapHit.delta) < Math.abs(lineHit.delta) - EPS) {
    return { delta: gapHit.delta, gap: gapHit };
  }
  return { delta: lineHit.delta, gap: null };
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
  const none: SnapResult = { dx: 0, dy: 0, guides: [], gaps: [] };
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

  // 一轴只允许一个位移生效（S13-P1 第 2.3 节）：线候选与等距候选比大小，小的赢。
  const axisX = pickAxis(moving, pool, 'x', hitX, threshold);
  const axisY = pickAxis(moving, pool, 'y', hitY, threshold);

  // 位移先归一：吸附后的坐标只保留 2 位小数，避免把 1e-13 这种浮点尾巴写进文档。
  const targetX = round2(moving.x + axisX.delta);
  const targetY = round2(moving.y + axisY.delta);
  const dx = targetX - moving.x;
  const dy = targetY - moving.y;

  const guides: Guide[] = [];
  // 等距生效的那条轴不再画对齐参考线：两条等距虚线已经说明「这两段一样长」，
  // 再叠一条对齐线反而让人以为吸到了邻居的边上（另一条轴的参考线照常画）。
  if (hitX !== null && axisX.gap === null) {
    // 竖线：纵向跨度取「移动盒」（吸附后的 y）与「产生吸附的参考盒」的并集；
    // 画布线则贯穿整页高度（pageLinesX 的 lo/hi 已经是 0..page.h）。
    const top = Math.min(targetY, hitX.line.lo);
    const bottom = Math.max(targetY + moving.h, hitX.line.hi);
    guides.push({ axis: 'x', at: targetX + (hitX.movingValue - moving.x), from: top, to: bottom, kind: hitX.line.kind });
  }
  if (hitY !== null && axisY.gap === null) {
    const left = Math.min(targetX, hitY.line.lo);
    const right = Math.max(targetX + moving.w, hitY.line.hi);
    guides.push({ axis: 'y', at: targetY + (hitY.movingValue - moving.y), from: left, to: right, kind: hitY.line.kind });
  }

  // 等距标记：每个生效的轴画两段虚线（左 / 右或上 / 下两个间隙），
  // 线画在移动盒的中线上 —— 两段同高（同列），一眼能比长短。
  const gaps: GapMark[] = [];
  if (axisX.gap !== null) {
    const at = round2(targetY + moving.h / 2);
    gaps.push({
      axis: 'x',
      at,
      from: round2(axisX.gap.leftEdge.x + axisX.gap.leftEdge.w),
      to: round2(targetX),
    });
    gaps.push({
      axis: 'x',
      at,
      from: round2(targetX + moving.w),
      to: round2(axisX.gap.rightEdge.x),
    });
  }
  if (axisY.gap !== null) {
    const at = round2(targetX + moving.w / 2);
    gaps.push({
      axis: 'y',
      at,
      from: round2(axisY.gap.leftEdge.y + axisY.gap.leftEdge.h),
      to: round2(targetY),
    });
    gaps.push({
      axis: 'y',
      at,
      from: round2(targetY + moving.h),
      to: round2(axisY.gap.rightEdge.y),
    });
  }

  return { dx, dy, guides, gaps };
};
