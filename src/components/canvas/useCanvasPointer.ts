/**
 * 画布指针交互：pointerdown / move / up 的全部逻辑（移动 / 缩放 / 框选三态）。
 *
 * 从 Canvas.tsx 原样搬出（S8-A，纯搬家，行为不变）。三条硬规则照旧：
 * 1. 拖拽期间绝不写 store。临时位移放在 useRef，pointerup 才一次性 moveMany()。
 *    用 useState 存位移会让 pointerup 读到上一帧的旧值，表现为松手回跳。
 * 2. 所有指针坐标都经 toModel(clientX, clientY) 换算回文档坐标，缩放不影响命中判定。
 * 3. 命中优先级：手柄 > 节点 > 画布。手柄分支必须在节点分支之前 return，
 *    但它和节点拖拽共用同一套「懒捕获」规则（pointerdown 里绝不 setPointerCapture，坑 1）。
 *
 * 本文件同时承载命中判定用到的几个纯函数（containsBox / rectOf / nodeIdFromEvent /
 * promoteToTop / movableIds 等）：它们是指针分支的私有工具，放在这里而不是再开一个文件，
 * 以免把拆分方案（任务书 2.2）扩成自创结构。CanvasContextMenu 需要的
 * promoteToTop / nodeIdFromEvent、useCanvasKeyboard 需要的 movableIds 都以具名导出共享；
 * `isTypingTarget` 不再有第二份 —— 统一用 `utils/keyboard.ts`（顺手清掉 BACKLOG T1）。
 */

import { useCallback, useReducer, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { Box, ID, Node } from '../../model/types';
import { selectCurrentSlide, useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';
import { isHandleKey, resizeBox } from '../../model/resize';
import type { HandleKey } from '../../model/resize';
import { cellIndexAt, setCellFocus } from '../TableCellEditor';
import { tableOwnerIndex } from '../../model/ops';
import { getCellSelection, setCellSelection } from '../inspector/CellRangeBar';

/** 当前页没有任何节点时用的稳定空数组（避免每次渲染新引用）。 */
const EMPTY_NODES: Node[] = [];

/** 矩形包含判定：inner 完全落在 outer 内（框选用，贴边算命中）。 */
export const containsBox = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

/** 两点 → 归一化矩形（框选、框选框都用它）。 */
export const rectOf = (x0: number, y0: number, x1: number, y1: number): Box => ({
  x: Math.min(x0, x1),
  y: Math.min(y0, y1),
  w: Math.abs(x1 - x0),
  h: Math.abs(y1 - y0),
});

/** 从事件目标往上找最近的节点根元素。 */
export const nodeIdFromEvent = (target: EventTarget | null): ID | null => {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return null;
  const host = el.closest('[data-node-id]');
  if (!host) return null;
  const id = host.getAttribute('data-node-id');
  return id !== null && id.length > 0 ? id : null;
};

/** 选中集 + 所有 parentId 指向它们（含多层）的子节点。 */
export const expandWithChildren = (ids: ID[], nodes: Node[]): ID[] => {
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
export const movableIds = (ids: ID[], nodes: Node[]): ID[] => {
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
 * 这里统一往上找根：命中组合一律返回组合本身，不做「组内单独选中子元素」。
 * 链条异常（环 / 悬空 parentId）时停下来返回当前位置，不会死循环。
 */
export const promoteToTop = (id: ID | null, nodes: Node[]): ID | null => {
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
export const isTopLevel = (node: Node): boolean => typeof node.parentId !== 'string' || node.parentId.length === 0;

interface MoveDrag {
  mode: 'move';
  pointerId: number;
  startX: number;
  startY: number;
  ids: ID[];
  /** 按下时命中的节点（含组合提升后的 id）。用于「点了多项选区里的某一个」。 */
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
 * 手柄缩放（S7）。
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

export interface CanvasPointerState {
  /** 页面根元素（同时是指针捕获的宿主）。 */
  pageRef: RefObject<HTMLDivElement>;
  /** 缩放层（toModel 以它的包围盒为文档原点）。 */
  layerRef: RefObject<HTMLDivElement>;
  /** 拖拽期间的临时位移（只在 ref 里，靠 bump 触发重渲染）。 */
  offsets: { id: ID; dx: number; dy: number }[];
  /** 框选矩形（文档坐标），不在框选时为 null。 */
  marqueeBox: Box | null;
  /** 正在被缩放的节点 id（渲染预览盒用）。 */
  resizingId: ID | null;
  /** 缩放预览盒（只给正在被缩放的那一个节点）。 */
  resizePreview: Box | null;
  /** 指针坐标 → 文档坐标。 */
  toModel: (clientX: number, clientY: number) => { x: number; y: number };
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

export const useCanvasPointer = (): CanvasPointerState => {
  const slide = useDocStore(selectCurrentSlide);
  const moveMany = useDocStore((state) => state.moveMany);
  const setBox = useDocStore((state) => state.setBox);

  const selectedIds = useUiStore((state) => state.selectedIds);
  const editingId = useUiStore((state) => state.editingId);
  const zoom = useUiStore((state) => state.zoom);
  const select = useUiStore((state) => state.select);
  const selectMany = useUiStore((state) => state.selectMany);
  const toggleSelect = useUiStore((state) => state.toggleSelect);
  const startEdit = useUiStore((state) => state.startEdit);
  const stopEdit = useUiStore((state) => state.stopEdit);

  const pageRef = useRef<HTMLDivElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const offsetsRef = useRef<{ id: ID; dx: number; dy: number }[]>([]);
  const marqueeRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /** 自己判定双击用：上一次 pointerdown 命中的节点与时刻。 */
  const lastDownRef = useRef<{ id: ID; t: number } | null>(null);
  /** 只为让 ref 里的临时位移能触发重渲染，位移本身不进 state。 */
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const nodes = slide ? slide.nodes : EMPTY_NODES;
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
   * 「第几格」记在 TableCellEditor 的外部 store 里；同时把单元格选区收敛到这一格。
   */
  const enterCellEdit = (tableId: ID, index: number): void => {
    startEdit(tableId);
    setCellFocus({ nodeId: tableId, index, editing: true });
    setCellSelection({ nodeId: tableId, anchor: index, focus: index });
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
      // 表格要做「同一个单元格」才成立，所以判定键从节点 id 细化成 nodeId#cellIndex。
      // S8-B：点在合并区域的任何位置都要落到「主格」，所以这里再映射一次 owner。
      const rawCell = hitNode.type === 'table' ? cellIndexAt(hitNode, point.x, point.y) : -1;
      const cellIndex = rawCell >= 0 && hitNode.type === 'table' ? tableOwnerIndex(hitNode, rawCell) : -1;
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

      // S8-B：表格单元格选区。单击 = 单选该格；Shift + 单击 = 从锚点扩选成矩形区域。
      // 选中别的节点或点画布空白都会清掉它（见下面的 else 与「空白处」分支）。
      if (cellIndex >= 0) {
        const prevSelection = getCellSelection();
        const anchor =
          event.shiftKey && prevSelection !== null && prevSelection.nodeId === hitId
            ? prevSelection.anchor
            : cellIndex;
        if (!selectedIds.includes(hitId)) select(hitId);
        setCellSelection({ nodeId: hitId, anchor, focus: cellIndex });
        // Shift 只负责扩选：不切换节点选择、也不开始拖动。
        if (event.shiftKey) return;
      } else {
        setCellSelection(null);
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
    // 点画布空白 = 清除单元格选区（任务书 3.2）。
    setCellSelection(null);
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
        // 没有这一条，解组后（子节点被整体选中）点任何一个都只是「继续多选」，
        // 用户会觉得「解组之后还是选不中单个对象」。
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

  const activeDrag = dragRef.current;
  const marquee = marqueeRef.current;

  return {
    pageRef,
    layerRef,
    offsets: offsetsRef.current,
    marqueeBox: marquee ? rectOf(marquee.x0, marquee.y0, marquee.x1, marquee.y1) : null,
    resizingId: activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.id : null,
    resizePreview: activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.box : null,
    toModel,
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: (event) => finishDrag(event, true),
    onPointerCancel: (event) => finishDrag(event, false),
  };
};
