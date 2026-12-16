/**
 * 盒子缩放：纯计算，无 DOM、无 store、不 import react（模型层约定）。
 *
 * 从 Canvas.tsx 原样搬过来（S8-A），算法一个字没改：
 * 8 个手柄 → 哪条边跟着指针走 → Shift 等比 / Alt 中心 → 宽高夹到 1px → 保留 2 位小数。
 *
 * 调用方（useCanvasPointer）负责：把屏幕位移换算成文档位移（/ zoom）、pointerup 时才提交。
 */

import type { Box } from './types';

/** 8 个手柄的键，与 NodeView 的 HANDLE_SPOTS 一一对应。 */
export type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLE_KEYS: readonly HandleKey[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const isHandleKey = (value: string | null): value is HandleKey =>
  value !== null && (HANDLE_KEYS as readonly string[]).includes(value);

/** 手柄 → 它会移动哪几条边。角手柄移动两条，边手柄移动一条。 */
export const HANDLE_EDGES: Record<HandleKey, { left: boolean; right: boolean; top: boolean; bottom: boolean }> = {
  nw: { left: true, right: false, top: true, bottom: false },
  n: { left: false, right: false, top: true, bottom: false },
  ne: { left: false, right: true, top: true, bottom: false },
  e: { left: false, right: true, top: false, bottom: false },
  se: { left: false, right: true, top: false, bottom: true },
  s: { left: false, right: false, top: false, bottom: true },
  sw: { left: true, right: false, top: false, bottom: true },
  w: { left: true, right: false, top: false, bottom: false },
};

/** 角手柄（nw/ne/se/sw）：只有它们吃 Shift 等比。 */
export const isCornerHandle = (key: HandleKey): boolean => key.length === 2;

/**
 * 盒子宽高下限：与 ops.setNodeBox 的 normalizeBox 同一个值
 * （这里先夹一次，避免手柄越界后与指针分离）。
 */
export const MIN_BOX = 1;

/** 保留 2 位小数：不让浮点尾巴进模型（属性面板只显示整数）。 */
export const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * 手柄缩放的核心算法（纯函数：无 DOM、无 store、不改入参）。
 *
 * @param start  按下时的盒子
 * @param handle 手柄键
 * @param dx,dy  指针在**文档坐标**下的位移（已 / zoom）
 * @param shift  等比（只对角手柄生效，用变化比例大的那个轴推另一个轴）
 * @param alt    以中心为基准（任意手柄：宽/高的变化量对半分到两侧）
 *
 * 边界：拖过对边时把「正在移动的那条边」停在 1px 处 —— 不这样夹，手柄会跑到指针另一边，
 * 视觉上就是「手柄从光标底下逃走了」。
 */
export const resizeBox = (
  start: Box,
  handle: HandleKey,
  dx: number,
  dy: number,
  shift: boolean,
  alt: boolean,
): Box => {
  const edges = HANDLE_EDGES[handle];
  const ratio = start.h > 0 ? start.w / start.h : 1;
  const cx = start.x + start.w / 2;
  const cy = start.y + start.h / 2;

  let left = start.x;
  let right = start.x + start.w;
  let top = start.y;
  let bottom = start.y + start.h;
  if (edges.left) left = start.x + dx;
  if (edges.right) right = start.x + start.w + dx;
  if (edges.top) top = start.y + dy;
  if (edges.bottom) bottom = start.y + start.h + dy;

  // Shift：等比。以比例变化更大的那个轴为准，另一轴由它推出来，最后按锚定的边回写。
  if (shift && isCornerHandle(handle)) {
    const changedW = Math.abs(right - left - start.w) / (start.w > 0 ? start.w : 1);
    const changedH = Math.abs(bottom - top - start.h) / (start.h > 0 ? start.h : 1);
    let w = right - left;
    let h = bottom - top;
    if (changedW >= changedH) h = w / ratio;
    else w = h * ratio;
    if (edges.left) left = right - w;
    if (edges.right) right = left + w;
    if (edges.top) top = bottom - h;
    if (edges.bottom) bottom = top + h;
  }

  // Alt：中心不动。宽（高）的变化量左右（上下）各一半。
  if (alt) {
    const halfW = (right - left) / 2;
    const halfH = (bottom - top) / 2;
    if (edges.left || edges.right) {
      left = cx - halfW;
      right = cx + halfW;
    }
    if (edges.top || edges.bottom) {
      top = cy - halfH;
      bottom = cy + halfH;
    }
  }

  let w = right - left;
  let h = bottom - top;

  if (w < MIN_BOX) {
    w = MIN_BOX;
    if (alt) {
      left = cx - MIN_BOX / 2;
      right = cx + MIN_BOX / 2;
    } else if (edges.left) {
      left = right - MIN_BOX;
    } else if (edges.right) {
      right = left + MIN_BOX;
    } else {
      left = cx - MIN_BOX / 2;
      right = cx + MIN_BOX / 2;
    }
  }

  if (h < MIN_BOX) {
    h = MIN_BOX;
    if (alt) {
      top = cy - MIN_BOX / 2;
      bottom = cy + MIN_BOX / 2;
    } else if (edges.top) {
      top = bottom - MIN_BOX;
    } else if (edges.bottom) {
      bottom = top + MIN_BOX;
    } else {
      top = cy - MIN_BOX / 2;
      bottom = cy + MIN_BOX / 2;
    }
  }

  return {
    x: round2(left),
    y: round2(top),
    w: round2(right - left),
    h: round2(bottom - top),
  };
};
