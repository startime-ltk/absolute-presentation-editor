/**
 * 画布：滚动区 + 白色页面 + 缩放层 + 节点渲染 + 指针交互 + 键盘。
 *
 * 三条硬规则（与项目方案一致）：
 * 1. 拖拽期间绝不写 store。临时位移放在 useRef，pointerup 才一次性 moveMany()。
 *    用 useState 存位移会让 pointerup 读到上一帧的旧值，表现为松手回跳。
 * 2. 所有指针坐标都经 toModel(clientX, clientY) 换算回文档坐标，缩放不影响命中判定。
 * 3. moveNodes 不级联移动子节点，所以拖动组合时必须把 parentId 指向它的节点 id 一并放进 moves。
 * 4. 命中优先级：手柄 > 节点 > 画布。手柄分支必须在节点分支之前 return，
 *    但它和节点拖拽共用同一套「懒捕获」规则（pointerdown 里绝不 setPointerCapture，坑 1）。
 * 5. 缩放同样不写 store：pointermove 只更新 dragRef 里的预览盒 + bump()，pointerup 才 setBox 一次。
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Box, ID, Node } from '../model/types';
import { selectCurrentSlide, useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import NodeView, { resolveColor } from './NodeView';
import TextEditor from './TextEditor';
import TableCellEditor, { cellIndexAt, setCellFocus, useCellFocus } from './TableCellEditor';

const EMPTY_NODES: Node[] = [];

/** 矩形包含判定：inner 完全落在 outer 内（框选用，贴边算命中）。 */
const containsBox = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

const rectOf = (x0: number, y0: number, x1: number, y1: number): Box => ({
  x: Math.min(x0, x1),
  y: Math.min(y0, y1),
  w: Math.abs(x1 - x0),
  h: Math.abs(y1 - y0),
});

/** 事件源是否属于「正在输入」的控件（键盘快捷键必须让路）。 */
const isTypingTarget = (el: HTMLElement | null): boolean => {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return el.closest('[contenteditable="true"]') !== null;
};

/** 从事件目标往上找最近的节点根元素。 */
const nodeIdFromEvent = (target: EventTarget | null): ID | null => {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return null;
  const host = el.closest('[data-node-id]');
  if (!host) return null;
  const id = host.getAttribute('data-node-id');
  return id !== null && id.length > 0 ? id : null;
};

/** 选中集 + 所有 parentId 指向它们（含多层）的子节点。 */
const expandWithChildren = (ids: ID[], nodes: Node[]): ID[] => {
  const out = new Set<ID>(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      const parent = node.parentId;
      if (typeof parent === 'string' && out.has(parent) && !out.has(node.id)) {
        out.add(node.id);
        grew = true;
      }
    }
  }
  return Array.from(out);
};

/** 去掉锁定节点：锁定只影响位移，不影响选中。 */
const movableIds = (ids: ID[], nodes: Node[]): ID[] => {
  const locked = new Set<ID>();
  for (const node of nodes) {
    if (node.locked) locked.add(node.id);
  }
  return expandWithChildren(ids, nodes).filter((id) => !locked.has(id));
};

/**
 * 命中提升：把点到的节点沿 parentId 往上推到最顶层祖先（任务书 A4）。
 *
 * 组合是扁平结构，子元素照常独立渲染、DOM 上也带着自己的 data-node-id，
 * 所以点进组合内部时 nodeIdFromEvent() 拿到的是子元素 id。
 * 这里统一往上找根：命中组合一律返回组合本身，不做“组内单独选中子元素”。
 * 链条异常（环 / 悬空 parentId）时停下来返回当前位置，不会死循环。
 */
const promoteToTop = (id: ID | null, nodes: Node[]): ID | null => {
  if (id === null) return null;
  const byId = new Map<ID, Node>();
  for (const node of nodes) byId.set(node.id, node);

  let cursor = id;
  for (let guard = 0; guard <= byId.size; guard += 1) {
    const node = byId.get(cursor);
    const parent = node ? node.parentId : null;
    if (typeof parent !== 'string' || parent.length === 0 || !byId.has(parent)) return cursor;
    cursor = parent;
  }
  return cursor;
};

/** 顶层节点（不在任何组合里）。框选、编组都只认它。 */
const isTopLevel = (node: Node): boolean => typeof node.parentId !== 'string' || node.parentId.length === 0;

/** 8 个手柄的键，与 NodeView 的 HANDLE_SPOTS 一一对应。 */
type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLE_KEYS: readonly HandleKey[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const isHandleKey = (value: string | null): value is HandleKey =>
  value !== null && (HANDLE_KEYS as readonly string[]).includes(value);

/** 手柄 → 它会移动哪几条边。角手柄移动两条，边手柄移动一条。 */
const HANDLE_EDGES: Record<HandleKey, { left: boolean; right: boolean; top: boolean; bottom: boolean }> = {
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
const isCornerHandle = (key: HandleKey): boolean => key.length === 2;

/** 盒子宽高下限：与 ops.setNodeBox 的 normalizeBox 同一个值（这里先夹一次，避免手柄越界后与指针分离）。 */
const MIN_BOX = 1;

/** 保留 2 位小数：不让浮点尾巴进模型（属性面板只显示整数）。 */
const round2 = (value: number): number => Math.round(value * 100) / 100;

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
const resizeBox = (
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

interface MoveDrag {
  mode: 'move';
  pointerId: number;
  startX: number;
  startY: number;
  ids: ID[];
  /** 按下时命中的节点（含组合提升后的 id）。用于“点了多项选区里的某一个”。 */
  pressedId: ID;
  /** 是否已经 setPointerCapture。懒捕获：只有真的拖起来才捕获。 */
  captured: boolean;
}

interface MarqueeDrag {
  mode: 'select';
  pointerId: number;
  startX: number;
  startY: number;
  additive: boolean;
}

/**
 * 手柄缩放（P1）。
 *
 * 与 MoveDrag 的关键差别：它改的是 box，不是位移，所以预览值直接存在 drag 对象上
 * （`box` 字段），pointermove 里原地更新 + bump()，pointerup 才 setBox 一次。
 */
interface ResizeDrag {
  mode: 'resize';
  pointerId: number;
  /** 按下时的指针文档坐标（缩放算法的原点）。 */
  startX: number;
  startY: number;
  handle: HandleKey;
  id: ID;
  /** 按下时的盒子，整个拖拽期间不变（算法永远从它算起，避免误差累积）。 */
  startBox: Box;
  /** 当前预览盒，拖拽中不断更新。 */
  box: Box;
  /** 是否已经 setPointerCapture（同样是懒捕获，见坑 1）。 */
  captured: boolean;
}

type DragState = MoveDrag | MarqueeDrag | ResizeDrag;

export default function Canvas() {
  const doc = useDocStore((state) => state.doc);
  const slide = useDocStore(selectCurrentSlide);
  const moveMany = useDocStore((state) => state.moveMany);
  const setBox = useDocStore((state) => state.setBox);
  const deleteNodes = useDocStore((state) => state.deleteNodes);
  const reorder = useDocStore((state) => state.reorder);
  const groupSelection = useDocStore((state) => state.groupSelection);
  const ungroup = useDocStore((state) => state.ungroup);

  const selectedIds = useUiStore((state) => state.selectedIds);
  const editingId = useUiStore((state) => state.editingId);
  const zoom = useUiStore((state) => state.zoom);
  const select = useUiStore((state) => state.select);
  const selectMany = useUiStore((state) => state.selectMany);
  const toggleSelect = useUiStore((state) => state.toggleSelect);
  const startEdit = useUiStore((state) => state.startEdit);
  const stopEdit = useUiStore((state) => state.stopEdit);
  /** 当前格（正在编辑 or 刚编辑过；模块级外部 store，见 TableCellEditor.tsx）。 */
  const cellFocus = useCellFocus();

  const pageRef = useRef<HTMLDivElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const offsetsRef = useRef<{ id: ID; dx: number; dy: number }[]>([]);
  const marqueeRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /** 自己判定双击用：上一次 pointerdown 命中的节点与时刻。 */
  const lastDownRef = useRef<{ id: ID; t: number } | null>(null);
  /** 右键菜单：坐标是视口坐标（position: fixed）。 */
  const [menu, setMenu] = useState<{ x: number; y: number; id: ID } | null>(null);
  /** 只为让 ref 里的临时位移能触发重渲染，位移本身不进 state。 */
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const nodes = slide ? slide.nodes : EMPTY_NODES;
  const theme = doc.theme;
  const page = doc.page;
  const z = zoom > 0 ? zoom : 1;

  /**
   * 指针坐标 → 文档坐标：(clientX - rect.left) / zoom。
   * rect 取缩放层自身的包围盒（它的左上角就是文档原点，且已被 zoom 放大），
   * 这样 .canvas-page 上的边框 / 内边距不会让命中判定偏移 1px。
   */
  const toModel = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = layerRef.current ?? pageRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return { x: (clientX - rect.left) / z, y: (clientY - rect.top) / z };
    },
    [z],
  );

  const findNode = useCallback(
    (id: ID | null): Node | undefined => (id === null ? undefined : nodes.find((node) => node.id === id)),
    [nodes],
  );

  /**
   * 进入单元格编辑：uiStore 的编辑态记在表格节点上（不变量：editingId !== null ⇒ 选中集只有它），
   * “第几格”记在 TableCellEditor 的外部 store 里。
   */
  const enterCellEdit = (tableId: ID, index: number): void => {
    startEdit(tableId);
    setCellFocus({ nodeId: tableId, index, editing: true });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    // 点在文本编辑器 / 单元格编辑器里：交给 contentEditable，不改选区、不抢指针。
    if (target && target.closest('[data-text-editor="true"]')) return;
    if (target && target.closest('[data-cell-editor="true"]')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const pageEl = pageRef.current;
    if (!pageEl) return;

    const point = toModel(event.clientX, event.clientY);

    // 命中优先级 1/3：手柄。手柄长在节点内部，所以必须在「节点」判定之前先截住，
    // 否则一次缩放会被当成一次拖动。这里同样不 setPointerCapture（坑 1）。
    const handleEl = target === null ? null : target.closest('[data-handle]');
    if (handleEl !== null) {
      const key = handleEl.getAttribute('data-handle');
      const hostEl = handleEl.closest('[data-node-id]');
      const hostId = hostEl === null ? null : hostEl.getAttribute('data-node-id');
      const host = hostId === null ? undefined : findNode(hostId);
      // 锁定的节点不可缩放（锁定在项目里只表示「不可动」，这里保持一致）。
      if (host !== undefined && isHandleKey(key) && host.locked !== true) {
        // 缩放期间不进编辑态：文本编辑层的尺寸不会跟着 override 走。
        if (editingId !== null) stopEdit();
        // 手柄按下不该参与双击判定，清掉上一次记录。
        lastDownRef.current = null;
        dragRef.current = {
          mode: 'resize',
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          handle: key,
          id: host.id,
          startBox: host.box,
          box: host.box,
          captured: false,
        };
        bump();
      }
      return;
    }

    const rawId = nodeIdFromEvent(event.target);
    // 点到组合内部 → 命中提升到组合本身（A4）。
    const hitId = promoteToTop(rawId, nodes);
    const hitNode = findNode(hitId);

    if (hitId !== null && hitNode) {
      // 点击正在编辑的节点：保持编辑态，不重新 select（select 会退出编辑）。
      if (rawId === editingId) return;

      // 双击靠自己在 pointerdown 里判定，不依赖浏览器原生 dblclick：
      // 原生 dblclick 会被 pointer capture、焦点切换吞掉，实测会出现
      // 「前两次能进编辑、第三次进不去」这种间歇性失效。
      //
      // 表格要做“同一个单元格”才成立，所以判定键从节点 id 细化成 nodeId#cellIndex。
      const cellIndex = hitNode.type === 'table' ? cellIndexAt(hitNode, point.x, point.y) : -1;
      const hitKey = cellIndex >= 0 ? `${hitId}#${cellIndex}` : String(hitId);
      const now = Date.now();
      const prev = lastDownRef.current;
      lastDownRef.current = { id: hitKey, t: now };
      if (prev !== null && prev.id === hitKey && now - prev.t <= 350) {
        lastDownRef.current = null;
        if (hitNode.type === 'text' && cellIndex < 0) {
          startEdit(hitId);
          return;
        }
        if (hitNode.type === 'table' && cellIndex >= 0) {
          enterCellEdit(hitId, cellIndex);
          return;
        }
      }

      if (event.shiftKey) {
        toggleSelect(hitId);
        return;
      }
      const already = selectedIds.includes(hitId);
      if (!already) select(hitId);
      const base = already ? selectedIds : [hitId];
      const ids = movableIds(base, nodes);
      if (ids.length === 0) return;
      dragRef.current = {
        mode: 'move',
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        ids,
        pressedId: hitId,
        captured: false,
      };
      // 注意：这里故意不 setPointerCapture。
      // 一旦在 pointerdown 就捕获，浏览器会把后续 click / dblclick 重定向到本元素，
      // 节点自身收不到 dblclick —— 表现就是「已有文本框无法再次双击进入编辑」。
      // 真正的捕获推迟到 pointermove 超过阈值时（见 handlePointerMove）。
      return;
    }

    // 空白处：先处理选区，再进入框选。
    if (!event.shiftKey) select(null);
    dragRef.current = {
      mode: 'select',
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      additive: event.shiftKey,
    };
    marqueeRef.current = { x0: point.x, y0: point.y, x1: point.x, y1: point.y };
    pageEl.setPointerCapture(event.pointerId);
    bump();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = toModel(event.clientX, event.clientY);

    if (drag.mode === 'resize') {
      // 懒捕获（坑 1 / 坑 2）：超过 3 个屏幕像素才抢指针，之前一律不抢 ——
      // 抢早了浏览器会把 click / dblclick 重定向，双击进编辑照样会废。
      if (!drag.captured) {
        const moved = Math.hypot(point.x - drag.startX, point.y - drag.startY) * z;
        if (moved < 3) return;
        drag.captured = true;
        const pageEl = pageRef.current;
        if (pageEl) pageEl.setPointerCapture(drag.pointerId);
      }
      // 算法永远从 startBox 算起（不是从上一帧算），所以来回拖不会累积误差。
      drag.box = resizeBox(
        drag.startBox,
        drag.handle,
        point.x - drag.startX,
        point.y - drag.startY,
        event.shiftKey,
        event.altKey,
      );
    } else if (drag.mode === 'move') {
      // 懒捕获：超过 3 个屏幕像素才算拖动，此前不抢指针，
      // 这样单击 / 双击仍然是正常语义（双击要能落到节点上）。
      if (!drag.captured) {
        const moved = Math.hypot(point.x - drag.startX, point.y - drag.startY) * z;
        if (moved < 3) return;
        drag.captured = true;
        const pageEl = pageRef.current;
        if (pageEl) pageEl.setPointerCapture(drag.pointerId);
      }
      let dx = point.x - drag.startX;
      let dy = point.y - drag.startY;
      if (event.shiftKey) {
        // Shift 锁单轴：主轴保留，副轴归零。
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const next: { id: ID; dx: number; dy: number }[] = [];
      for (const id of drag.ids) next.push({ id, dx, dy });
      offsetsRef.current = next;
    } else {
      marqueeRef.current = { x0: drag.startX, y0: drag.startY, x1: point.x, y1: point.y };
    }
    bump();
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pageEl = pageRef.current;
    dragRef.current = null;

    if (drag.mode === 'resize') {
      const next = drag.box;
      const start = drag.startBox;
      const changed =
        next.x !== start.x || next.y !== start.y || next.w !== start.w || next.h !== start.h;
      // 一次拖拽 = 撤销栈一步：这里只调一次 setBox（P1-5）。
      if (commit && changed) setBox(drag.id, next);
    } else if (drag.mode === 'move') {
      const moves = offsetsRef.current;
      offsetsRef.current = [];
      if (commit && moves.length > 0) {
        moveMany(moves);
      } else if (commit && moves.length === 0 && !drag.captured) {
        // 按下后没有真正拖动：如果按的是多项选区里的某一个，就把选区收敛到它。
        // 没有这一条，解组后（子节点被整体选中）点任何一个都只是“继续多选”，
        // 用户会觉得“解组之后还是选不中单个对象”。
        if (selectedIds.length > 1 && selectedIds.includes(drag.pressedId)) select(drag.pressedId);
      }
    } else {
      const marquee = marqueeRef.current;
      marqueeRef.current = null;
      if (commit && marquee) {
        const box = rectOf(marquee.x0, marquee.y0, marquee.x1, marquee.y1);
        // 只框顶层节点：组合内的子元素跟着组合走，单独选中它们既没有交互入口
        // （A4 一律提升到组合），又会让编组按 Ctrl+G 变成空操作。
        const hit = nodes
          .filter((node) => isTopLevel(node) && containsBox(box, node.box))
          .map((node) => node.id);
        if (drag.additive) selectMany([...selectedIds, ...hit]);
        else selectMany(hit);
      }
    }

    if (pageEl && pageEl.hasPointerCapture(event.pointerId)) {
      pageEl.releasePointerCapture(event.pointerId);
    }
    bump();
  };

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target && target.closest('[data-text-editor="true"]')) return;
    if (target && target.closest('[data-cell-editor="true"]')) return;
    // 原生 dblclick 只作为兜底路径（主路径是 pointerdown 里的自判）。
    // 组合内的子元素同样提升到组合：组合没有“进入组内编辑”这回事。
    const id = promoteToTop(nodeIdFromEvent(event.target), nodes);
    const node = findNode(id);
    if (node && node.type === 'text') startEdit(node.id);
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const id = promoteToTop(nodeIdFromEvent(event.target), nodes);
    if (id === null) {
      setMenu(null);
      return;
    }
    event.preventDefault();
    if (!selectedIds.includes(id)) select(id);
    setMenu({ x: event.clientX, y: event.clientY, id });
  };

  // 点菜单外面关掉；按 Esc 也关掉。
  useEffect(() => {
    if (menu === null) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('.ctx-menu')) return;
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  /**
   * 编辑态兜底：被编辑的节点已经不在当前页（删除、换页、重置文档）时，
   * 把 uiStore 的编辑态与单元格编辑一起清掉。
   * 否则 editingId 会一直非空，键盘处理（方向键 / 删除）会被永久挡住。
   */
  useEffect(() => {
    if (editingId === null) return;
    if (nodes.some((node) => node.id === editingId)) return;
    stopEdit();
    setCellFocus(null);
  }, [editingId, nodes, stopEdit]);

  // 键盘：方向键微调 / 删除 / 编组解组。编辑态、输入控件内一律不响应。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (editingId !== null) return;
      if (isTypingTarget(event.target as HTMLElement | null)) return;
      if (selectedIds.length === 0) return;

      // Ctrl+G 编组 / Ctrl+Shift+G 解组（mac 上同样吃 Cmd）。
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        if (event.shiftKey) {
          const groups = selectedIds.filter((id) => {
            const node = nodes.find((item) => item.id === id);
            return node !== undefined && node.type === 'group';
          });
          const freed: ID[] = [];
          for (const groupId of groups) {
            for (const childId of ungroup(groupId)) {
              if (!freed.includes(childId)) freed.push(childId);
            }
          }
          if (freed.length > 0) selectMany(freed);
          else if (groups.length > 0) select(null);
          return;
        }
        const created = groupSelection(selectedIds);
        if (created !== null) select(created);
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteNodes(selectedIds);
        select(null);
        return;
      }

      const step = event.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      switch (event.key) {
        case 'ArrowLeft':
          dx = -step;
          break;
        case 'ArrowRight':
          dx = step;
          break;
        case 'ArrowUp':
          dy = -step;
          break;
        case 'ArrowDown':
          dy = step;
          break;
        default:
          return;
      }
      event.preventDefault();
      const ids = movableIds(selectedIds, nodes);
      if (ids.length === 0) return;
      const moves = ids.map((id) => ({ id, dx, dy }));
      moveMany(moves);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteNodes, editingId, groupSelection, moveMany, nodes, select, selectMany, selectedIds, ungroup]);

  const offsets = offsetsRef.current;
  // 缩放的临时盒子：和 offsets 一样只活在 ref 里（靠 bump() 触发重渲染），pointerup 之前不落 store。
  const activeDrag = dragRef.current;
  const resizingId = activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.id : null;
  const resizePreview = activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.box : null;
  const editingNode = editingId === null ? undefined : nodes.find((node) => node.id === editingId);
  const marquee = marqueeRef.current;
  const marqueeBox = marquee ? rectOf(marquee.x0, marquee.y0, marquee.x1, marquee.y1) : null;

  // 单元格编辑层：只有“当前格”确实还属于这张表时才渲染，避免刷新 / 删除后残留幽灵输入框。
  const cellNode = cellFocus === null ? undefined : nodes.find((node) => node.id === cellFocus.nodeId);
  const editingTable = cellNode && cellNode.type === 'table' && cellFocus !== null && cellFocus.editing ? cellNode : undefined;

  const pageBackground = slide && slide.bg ? resolveColor(slide.bg, theme) : theme.colors.bg;

  const scrollStyle: CSSProperties = {
    position: 'relative',
    flex: '1 1 auto',
    minWidth: 0,
    minHeight: 0,
    overflow: 'auto',
    background: '#e9e7e2',
    display: 'block',
  };

  const pageStyle: CSSProperties = {
    position: 'relative',
    width: page.w,
    height: page.h,
    boxSizing: 'border-box',
    margin: '32px auto',
    background: pageBackground,
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.16)',
    userSelect: 'none',
    touchAction: 'none',
  };

  const layerStyle: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: page.w,
    height: page.h,
    transform: `scale(${z})`,
    transformOrigin: '0 0',
  };

  const overlayZ = nodes.length + 1;

  return (
    <div className="canvas-scroll" style={scrollStyle}>
      <div
        className="canvas-page"
        ref={pageRef}
        style={pageStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishDrag(event, true)}
        onPointerCancel={(event) => finishDrag(event, false)}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
      >
        <div className="canvas-layer" ref={layerRef} style={layerStyle}>
          {nodes.map((node, index) => (
            <NodeView
              key={node.id}
              node={node}
              theme={theme}
              zoom={z}
              index={index}
              selected={selectedIds.includes(node.id)}
              editing={editingId === node.id}
              offset={offsets.find((item) => item.id === node.id) ?? null}
              override={node.id === resizingId ? resizePreview : null}
            />
          ))}

          {marqueeBox ? (
            <div
              style={{
                position: 'absolute',
                left: marqueeBox.x,
                top: marqueeBox.y,
                width: marqueeBox.w,
                height: marqueeBox.h,
                boxSizing: 'border-box',
                border: `${1 / z}px dashed ${theme.colors.accent}`,
                background: 'rgba(0, 0, 0, 0.06)',
                pointerEvents: 'none',
                zIndex: overlayZ + 1,
              }}
            />
          ) : null}

          {editingNode && editingNode.type === 'text' ? (
            <div
              style={{
                position: 'absolute',
                left: editingNode.box.x,
                top: editingNode.box.y,
                width: editingNode.box.w,
                height: editingNode.box.h,
                zIndex: overlayZ,
              }}
            >
              <TextEditor key={editingNode.id} node={editingNode} theme={theme} />
            </div>
          ) : null}

          {editingTable && cellFocus !== null ? (
            <div
              style={{
                position: 'absolute',
                left: editingTable.box.x,
                top: editingTable.box.y,
                width: editingTable.box.w,
                height: editingTable.box.h,
                zIndex: overlayZ,
                pointerEvents: 'none',
              }}
            >
              <TableCellEditor
                key={`${editingTable.id}#${cellFocus.index}`}
                node={editingTable}
                index={cellFocus.index}
                theme={theme}
                zoom={z}
              />
            </div>
          ) : null}
        </div>
      </div>

      {menu !== null ? (
        <div className="ctx-menu" style={{ left: menu.x, top: menu.y }}>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              reorder(menu.id, 'front');
              setMenu(null);
            }}
          >
            置顶
          </button>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              reorder(menu.id, 'forward');
              setMenu(null);
            }}
          >
            上移一层
          </button>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              reorder(menu.id, 'backward');
              setMenu(null);
            }}
          >
            下移一层
          </button>
          <button
            type="button"
            className="ctx-item"
            onClick={() => {
              reorder(menu.id, 'back');
              setMenu(null);
            }}
          >
            置底
          </button>
          <div className="ctx-sep" />
          <button
            type="button"
            className="ctx-item ctx-item--danger"
            onClick={() => {
              deleteNodes([menu.id]);
              select(null);
              setMenu(null);
            }}
          >
            删除
          </button>
        </div>
      ) : null}
    </div>
  );
}
