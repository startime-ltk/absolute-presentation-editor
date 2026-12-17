/**
 * 图片裁剪的纯计算与重编码（S11）。
 *
 * 三条约定（任务书第 2、3 节）：
 * 1. 裁剪 = 重编码：`drawImage` 按**源矩形**切出新图，再以 WebP 0.92 重编码，最后替换 `src`。
 *    所以这里所有坐标都是**源图像素坐标**，不是显示坐标 —— 调用方负责除以显示缩放系数。
 * 2. 不碰模型层：本文件只产出新 `src` 与新 `box`，写不写回去由 UI 决定（一次 `updateNode`）。
 * 3. 纯函数优先：`clampCropRect` / `boxAfterCrop` 不碰 DOM、不 import react；
 *    只有 `cropToDataUrl` 必须用 canvas（这正是"重编码"的落地处）。
 */

import type { Box } from '../model/types';

/** 源图像素坐标下的矩形。x/y 为左上角，w/h 为正。 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 裁剪框最小边长（源图像素）。比图还小的图按图的实际尺寸收敛。 */
export const CROP_MIN = 8;

/** 重编码质量。0.92 让重复裁剪的压缩累积在视觉上不可见（任务书 2.1 的代价条款）。 */
export const CROP_QUALITY = 0.92;

const clampNum = (value: number, lo: number, hi: number): number => {
  if (!Number.isFinite(value)) return lo;
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
};

/**
 * 裁剪框约束：限制在图内、最小 8px、可选锁定比例。
 *
 * 比例的收敛顺序刻意写成「先以宽推高，超界再反过来」：
 * 这样用户拖动时**宽的意图优先**（手指跟着走的那个方向不会被反向改掉），
 * 只有在高度确实放不下时才让宽度退让。
 *
 * 位置按左上角夹进图内；需要锚定另一边（拖 nw / w 手柄）的调用方，
 * 先用锚点算好 x / y 再调进来 —— 本函数不做锚点推断，避免两处各猜一次。
 */
export function clampCropRect(rect: Rect, imgW: number, imgH: number, ratio: number | null): Rect {
  const width = Math.max(1, Math.round(imgW));
  const height = Math.max(1, Math.round(imgH));
  const minW = Math.min(CROP_MIN, width);
  const minH = Math.min(CROP_MIN, height);

  let w = clampNum(Math.abs(rect.w), minW, width);
  let h = clampNum(Math.abs(rect.h), minH, height);

  if (ratio !== null && Number.isFinite(ratio) && ratio > 0) {
    h = w / ratio;
    if (h > height) {
      h = height;
      w = h * ratio;
    }
    if (w > width) {
      w = width;
      h = w / ratio;
    }
    if (h < minH) {
      h = minH;
      w = h * ratio;
    }
    if (w < minW) {
      w = minW;
      h = w / ratio;
    }
    // 极端长宽比下可能又被推回越界，最后再夹一次尺寸（此时比例已被图本身限制）。
    w = clampNum(w, 1, width);
    h = clampNum(h, 1, height);
  }

  const x = clampNum(rect.x, 0, Math.max(width - w, 0));
  const y = clampNum(rect.y, 0, Math.max(height - h, 0));

  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.max(1, Math.round(w)),
    h: Math.max(1, Math.round(h)),
  };
}

/**
 * 按裁剪框生成新图的 data URL（WebP 0.92；不支持 WebP 时退 JPEG 0.92）。
 *
 * 关键：`drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)` —— **直接从源图取那块像素**，
 * 不是先把整图缩到显示尺寸再裁。后者会把「用户框的那一块」和「实际裁出来的那一块」
 * 通过显示缩放耦合起来，缩放一变就对不上，而且多一次重采样会糊（任务书第 9 节第一条）。
 *
 * 抛错情形：浏览器不支持 canvas、图源跨域（canvas 被污染，`toDataURL` 抛 SecurityError）。
 * 由调用方把 message 显示给用户，不要静默失败。
 */
export function cropToDataUrl(img: HTMLImageElement, rect: Rect): string {
  const sw = Math.max(1, Math.round(rect.w));
  const sh = Math.max(1, Math.round(rect.h));
  const sx = Math.max(0, Math.round(rect.x));
  const sy = Math.max(0, Math.round(rect.y));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 canvas，无法裁剪');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  let out = canvas.toDataURL('image/webp', CROP_QUALITY);
  // 不支持 WebP 的实现会静默退回 PNG（与 utils/image.ts 同一套判据）。
  if (out.startsWith('data:image/png')) out = canvas.toDataURL('image/jpeg', CROP_QUALITY);
  if (!out.startsWith('data:image/')) throw new Error('无法生成裁剪后的图片');
  return out;
}

/**
 * 裁剪后的节点 box：**左上角不动，宽度不变，高度按新图比例算**（任务书 3.4）。
 *
 * 只做计算，不碰 store —— 调用方要和 `src` 一起走同一次 `updateNode`，
 * 分两次写会占两步撤销（验收第 10 条）。
 */
export function boxAfterCrop(box: Box, cropW: number, cropH: number): Box {
  const ratio = cropW > 0 ? cropH / cropW : 1;
  return {
    x: box.x,
    y: box.y,
    w: box.w,
    h: Math.max(1, Math.round(box.w * ratio)),
  };
}

/** 由裁剪框算出比例（w / h）；用于「原图」预设与 Shift 锁比例。 */
export const ratioOfRect = (rect: Rect): number => (rect.h > 0 ? rect.w / rect.h : 1);

// ─────────────────────────────────────────────────────────────────────────────
// 原图缓存（S12-A4）：同一会话内反复裁剪都从**最初那张原图**出发
//
// 裁剪 = 重编码替换 src（S11 的既定做法），裁三次就压三次。这里用一份**模块级、只在内存里**
// 的映射把「节点最初的原图」记下来，再裁时从原图重来，画质不递减。
//
// 三条边界：
// 1. 不进文档模型（types.ts 冻结）、不进 localStorage —— 刷新即清空；
// 2. 确认裁剪后**不写缓存**（缓存永远保留最初那张）；
// 3. 跨刷新仍然会有累积损失（原图没存进文档），这是刻意接受的取舍。
// ─────────────────────────────────────────────────────────────────────────────

const originalSrcCache = new Map<string, string>();

/**
 * 取这个节点「最初的原图」。第一次调用会把当前 `src` 记下来，之后一直返回它。
 *
 * @param nodeId     节点 id（缓存键；节点被删掉后条目会自然失效成一个孤儿，会话结束即清空）
 * @param currentSrc 当前 src（首次裁剪时它就是原图）
 */
export function originalSrcFor(nodeId: string, currentSrc: string): string {
  const cached = originalSrcCache.get(nodeId);
  if (cached !== undefined) return cached;
  originalSrcCache.set(nodeId, currentSrc);
  return currentSrc;
}

/**
 * 丢掉某个节点的原图缓存。`ImageSection` 在「换一张」之后必须调用它 ——
 * 否则下一次裁剪会拿**上一张图**当原图，裁出来的内容完全不对。
 */
export function forgetOriginalSrc(nodeId: string): void {
  originalSrcCache.delete(nodeId);
}

/** 这个节点是否已经有缓存的原图（测试与调试用）。 */
export function hasOriginalSrc(nodeId: string): boolean {
  return originalSrcCache.has(nodeId);
}

/** 把比例收敛成「保留 6 位小数」的数，避免 4/3 这类值把框算成 0.0001 的抖动。 */
export const tidyRatio = (value: number): number => Math.round(value * 1e6) / 1e6;
