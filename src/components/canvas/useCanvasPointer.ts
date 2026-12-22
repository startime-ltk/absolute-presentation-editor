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
 * 吸附（S9-P1）也走这里，但**只做接线**：几何计算全在 `model/snap.ts` 的纯函数里
 * （阈值 4 / zoom 由本文件算好传进去，Alt 关吸附靠「传 0 阈值」实现）。
 * 反馈用的参考线存在 `guidesRef` 里，松手 / 取消立刻清空。
 *
 * 本文件同时承载命中判定用到的几个纯函数（containsBox / rectOf / nodeIdFromEvent /
 * promoteToTop / movableIds 等）：它们是指针分支的私有工具，放在这里而不是再开一个文件，
 * 以免把拆分方案（任务书 2.2）扩成自创结构。CanvasContextMenu 需要的
 * promoteToTop / nodeIdFromEvent、useCanvasKeyboard 需要的 movableIds 都以具名导出共享；
 * `isTypingTarget` 不再有第二份 —— 统一用 `utils/keyboard.ts`（顺手清掉 BACKLOG T1）。
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { Box, ID, Node } from '../../model/types';
import { selectCurrentSlide, useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';
import { isHandleKey, resizeBox } from '../../model/resize';
import type { HandleKey } from '../../model/resize';
import { computeSnap } from '../../model/snap';
import type { GapMark, Guide } from '../../model/snap';
import { cellIndexAt, setCellFocus } from '../TableCellEditor';
import { tableOwnerIndex, tableScaledParts } from '../../model/ops';
import { getCellSelection, setCellSelection } from '../inspector/CellRangeBar';

/** 当前页没有任何节点时用的稳定空数组（避免每次渲染新引用）。 */
const EMPTY_NODES: Node[] = [];

/**
 * 吸附阈值，**屏幕像素**。调用方传给 computeSnap 时必须换算成文档单位（4 / zoom）。
 * 4 是刻意保守的值：再大就会「粘手」（想微调 2px 却被拽走），任务书第 9 节明确不许放大。
 */
const SNAP_SCREEN_PX = 4;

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

/**
 * 若个盒子的最小外接矩形（多选拖动时以**选区包围盒**参与吸附，任务书 2.5）。
 * 与 ops.bboxOf 同一个语义，但这里输入是 Box 而不是 Node：拖拽期间要用的是盒、不是节点。
 */
const bboxOfBoxes = (boxes: Box[]): Box => {
  if (boxes.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const box of boxes) {
    x0 = Math.min(x0, box.x);
    y0 = Math.min(y0, box.y);
    x1 = Math.max(x1, box.x + box.w);
    y1 = Math.max(y1, box.y + box.h);
  }
  return { x: x0, y: y0, w: Math.max(x1 - x0, 1), h: Math.max(y1 - y0, 1) };
};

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

/**
 * S14-A：组合内「几何上」实际命中的子节点。
 *
 * 组合根 div 覆盖整个 bbox 且 pointerEvents:auto（NodeView 的 rootStyle），DOM 命中
 * 永远落到组合本身，nodeIdFromEvent 拿不到子节点。所以这里用文档坐标在组合 children
 * 里找包含该点的最上层子节点（nodes 数组靠后 = zIndex 高 = 更上层）。
 * 只服务于「双击是否穿透」；单击 / 拖动 / 多选 / 吸附仍一律用 promoteToTop 的 hitId。
 */
const childAtPoint = (group: Node, px: number, py: number, nodes: Node[]): Node | null => {
  if (group.type !== 'group') return null;
  const childIds = new Set<ID>(group.children);
  let found: Node | null = null;
  for (const node of nodes) {
    if (!childIds.has(node.id)) continue;
    const b = node.box;
    if (px >= b.x && py >= b.y && px <= b.x + b.w && py <= b.y + b.h) found = node;
  }
  // v3.1.1：递归穿透嵌套组合，直到最深层的非组合子节点。
  if (found && found.type === 'group') {
    const deeper = childAtPoint(found, px, py, nodes);
    if (deeper) return deeper;
  }
  return found;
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
  /**
   * 按下时选区包围盒。整次拖拽的吸附都以它为基准（不是每帧从节点现算）：
   * 拖拽期间不写 store，节点盒本来就不会变，存一份也让「多选按整体吸」这件事更直白。
   */
  startBox: Box;
  /** 参考盒（除正在拖的节点以外的所有节点）。按下时算一次，拖拽期间复用。 */
  others: Box[];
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
  /** 当前吸附参考线（文档坐标）。空数组 = 没有吸附，Canvas 不画任何线。 */
  guides: Guide[];
  /** 当前等距标记（S13-P1）。空数组 = 没有等距吸附。 */
  gaps: GapMark[];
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
  /** 画布尺寸：吸附到页面中线 / 页边要用（只在这里订阅一次，页面尺寸极少变）。 */
  const page = useDocStore((state) => state.doc.page);
  const moveMany = useDocStore((state) => state.moveMany);
  const setBox = useDocStore((state) => state.setBox);
  const setPlaceholderBox = useDocStore((state) => state.setPlaceholderBox);
  const updateNode = useDocStore((state) => state.updateNode);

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
  /**
   * S14-A：双击穿透到组内 text / table 编辑时，记下「被编辑的子节点 + 外层组合」。
   * 编辑退出（Esc / 失焦）后由下面的 effect 把选中集还给组合（P1-5）。
   */
  const groupEditRestoreRef = useRef<{ editedId: ID; groupId: ID } | null>(null);
  /** 吸附参考线（渲染态，不进 store、不进撤销栈）。 */
  const guidesRef = useRef<Guide[]>([]);
  /** 等距标记（与参考线同生命周期：拖拽中才有，松手立刻清空）。 */
  const gapsRef = useRef<GapMark[]>([]);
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
    // 新的一次按下：上一次拖拽留下的参考线一律作废（正常路径在 finishDrag 里已清）。
    guidesRef.current = [];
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
    // 点到组合内部 → 命中提升到组合本身（A4）。promoteToTop 语义一个字不改。
    const hitId = promoteToTop(rawId, nodes);
    const hitNode = findNode(hitId);

    if (hitId !== null && hitNode) {
      // S14-A：组合根 div 挡住子节点命中，用几何测试还原「实际点到的子节点」。
      // 它只决定双击要不要穿透；单击 / 拖动 / 多选 / 吸附继续用 hitId，语义不变。
      const geoChild = childAtPoint(hitNode, point.x, point.y, nodes);
      // 点击正在编辑的节点（含组内子节点）：保持编辑态，不重新 select（select 会退出编辑）。
      if (rawId === editingId || (geoChild !== null && geoChild.id === editingId)) return;

      // 双击靠自己在 pointerdown 里判定，不依赖浏览器原生 dblclick：
      // 原生 dblclick 会被 pointer capture、焦点切换吞掉，实测会出现
      // 「前两次能进编辑、第三次进不去」这种间歇性失效。
      //
      // 单击选区仍按「提升到组合」算：点组内表格不进单元格选区，单击语义一个字不变。
      const rawCell = hitNode.type === 'table' ? cellIndexAt(hitNode, point.x, point.y) : -1;
      const cellIndex = rawCell >= 0 && hitNode.type === 'table' ? tableOwnerIndex(hitNode, rawCell) : -1;

      // S14-A：双击穿透。只有「几何命中的是组内 text / table 子节点」时，才把编辑目标
      // 换成那个子节点；其余情况编辑目标仍是 hitNode（组外行为完全不变）。
      // 判定键同样细化到 nodeId#cellIndex，组内表格的不同单元格互不串。
      const penetrate =
        geoChild !== null && (geoChild.type === 'text' || geoChild.type === 'table');
      const editId: ID = penetrate && geoChild !== null ? geoChild.id : hitId;
      const editNode: Node = penetrate && geoChild !== null ? geoChild : hitNode;
      const editRawCell = editNode.type === 'table' ? cellIndexAt(editNode, point.x, point.y) : -1;
      const editCellIndex =
        editRawCell >= 0 && editNode.type === 'table' ? tableOwnerIndex(editNode, editRawCell) : -1;
      const hitKey = editCellIndex >= 0 ? `${editId}#${editCellIndex}` : String(editId);
      const now = Date.now();
      const prev = lastDownRef.current;
      lastDownRef.current = { id: hitKey, t: now };
      if (prev !== null && prev.id === hitKey && now - prev.t <= 350) {
        lastDownRef.current = null;
        if (editNode.type === 'text' && editCellIndex < 0) {
          // S9：取消这一次 pointerdown 的默认动作。不取消的话，紧随其后的 mousedown 默认动作
          // 会把焦点从「刚挂载的编辑器」抢回 body，触发 TextEditor 的 onBlur → stopEdit，
          // 编辑器闪一下就消失（PROGRESS 坑 5 的文本版；TableCellEditor 用「焦点抢两次 + armedRef」
          // 解决的是同一件事，但 TextEditor.tsx 不在 S9 的文件边界内）。
          // 只取消「真的进入编辑」的那一次按下：画布上其余的按下、编辑器内部的按下都不受影响。
          event.preventDefault();
          if (penetrate) groupEditRestoreRef.current = { editedId: editId, groupId: hitId };
          startEdit(editId);
          return;
        }
        if (editNode.type === 'table' && editCellIndex >= 0) {
          if (penetrate) groupEditRestoreRef.current = { editedId: editId, groupId: hitId };
          enterCellEdit(editId, editCellIndex);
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
      // 吸附上下文：选区包围盒 + 参考盒。一次拖拽只算一次（拖拽期间 store 不写，盒不会变）。
      const moving = new Set<ID>(ids);
      const movingBoxes: Box[] = [];
      const others: Box[] = [];
      for (const node of nodes) {
        if (moving.has(node.id)) movingBoxes.push(node.box);
        else others.push(node.box);
      }
      dragRef.current = {
        mode: 'move',
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        ids,
        pressedId: hitId,
        captured: false,
        startBox: bboxOfBoxes(movingBoxes),
        others,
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
      /** Shift 锁住的那条轴：它的位移必须保持 0，吸附也不许把它推开。 */
      let lockedAxis: 'x' | 'y' | null = null;
      if (event.shiftKey) {
        // Shift 锁单轴：主轴保留，副轴归零。
        if (Math.abs(dx) >= Math.abs(dy)) {
          dy = 0;
          lockedAxis = 'y';
        } else {
          dx = 0;
          lockedAxis = 'x';
        }
      }

      // 吸附（任务书 2.5）：候选盒 = 选区包围盒 + 本次原始位移；阈值 4 屏幕像素换算成文档单位。
      // Alt = 临时关掉吸附 —— 传 0 阈值，computeSnap 原样返回零位移与空参考线。
      const threshold = event.altKey ? 0 : SNAP_SCREEN_PX / z;
      const candidate: Box = {
        x: drag.startBox.x + dx,
        y: drag.startBox.y + dy,
        w: drag.startBox.w,
        h: drag.startBox.h,
      };
      const snap = computeSnap(candidate, drag.others, page, threshold);
      if (lockedAxis !== 'x') dx += snap.dx;
      if (lockedAxis !== 'y') dy += snap.dy;
      guidesRef.current =
        lockedAxis === null ? snap.guides : snap.guides.filter((guide) => guide.axis !== lockedAxis);
      // Shift 锁轴时，被锁那条轴的等距标记也一并去掉（它的位移已被归零，标记会骗人）。
      gapsRef.current = lockedAxis === null ? snap.gaps : snap.gaps.filter((mark) => mark.axis !== lockedAxis);

      // 吸附位移叠加在原有临时位移上，pointerup 时一起提交（一次拖动仍只占一步撤销）。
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
    // 参考线是拖拽反馈：松手或取消必须立刻消失（任务书 2.4）。
    guidesRef.current = [];
    gapsRef.current = [];

    if (drag.mode === 'resize') {
      const next = drag.box;
      const start = drag.startBox;
      const changed =
        next.x !== start.x || next.y !== start.y || next.w !== start.w || next.h !== start.h;
      // 一次拖拽 = 撤销栈一步：这里只提交一次（P1-5）。
      if (commit && changed) {
        const target = findNode(drag.id);
        if (target?.placeholder) {
          // v3.11.6：占位符缩放 = 改母版 box 并同步全页同角色占位符
          setPlaceholderBox(target.placeholder, next);
        } else if (target !== undefined && target.type === 'table') {
          // S12-A1：表格要把 colWidths / rowHeights 一起缩。
          // 预览盒（drag.box）与这里的 parts.box 是同一个盒子、同一套算法，
          // 所以「松手后不会跳」。docStore 本轮不许动，因此仍然走现成的 updateNode
          // （它天然支持 patch 带 box + 两个数组，且只占一步撤销）。
          const parts = tableScaledParts(target, next);
          updateNode(drag.id, {
            box: parts.box,
            colWidths: parts.colWidths,
            rowHeights: parts.rowHeights,
          });
        } else {
          setBox(drag.id, next);
        }
      }
    } else if (drag.mode === 'move') {
      const moves = offsetsRef.current;
      offsetsRef.current = [];
      if (commit && moves.length > 0) {
        const target = moves.length === 1 ? findNode(moves[0].id) : undefined;
        if (target?.placeholder) {
          // v3.11.6：占位符拖动 = 改母版 box 并同步全页同角色占位符
          const b = target.box;
          setPlaceholderBox(target.placeholder, {
            x: b.x + moves[0].dx, y: b.y + moves[0].dy, w: b.w, h: b.h,
          });
        } else moveMany(moves);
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

  /**
   * S14-A / P1-5：组内 text / table 双击穿透编辑后，退出编辑（Esc / 失焦）时把选中集
   * 还给外层组合——既不能停在组内子节点，也不能什么都不选。
   * 只有「退出时选中仍停在刚编辑的那个子节点」才恢复；用户主动点了别处
   * （pointerdown 里已经改过选区）则不打扰。select / stopEdit 都不写文档，不多占撤销步骤。
   */
  useEffect(() => {
    const restore = groupEditRestoreRef.current;
    if (restore === null) return;
    if (editingId !== null) return;
    groupEditRestoreRef.current = null;
    const selected = useUiStore.getState().selectedIds;
    if (selected.length === 1 && selected[0] === restore.editedId) {
      select(restore.groupId);
    }
  }, [editingId, select]);

  const activeDrag = dragRef.current;
  const marquee = marqueeRef.current;

  return {
    pageRef,
    layerRef,
    offsets: offsetsRef.current,
    marqueeBox: marquee ? rectOf(marquee.x0, marquee.y0, marquee.x1, marquee.y1) : null,
    guides: guidesRef.current,
    gaps: gapsRef.current,
    resizingId: activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.id : null,
    resizePreview: activeDrag !== null && activeDrag.mode === 'resize' ? activeDrag.box : null,
    toModel,
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: (event) => finishDrag(event, true),
    onPointerCancel: (event) => finishDrag(event, false),
  };
};
