/**
 * 交互状态（Zustand）：选择、编辑态、缩放、JSON 面板开关。
 *
 * 与 docStore 的分工：这里只放「不属于文档数据、也不该进撤销栈」的状态。
 * 不变量：
 * - 编辑态必然有且仅有一个选中对象（editingId !== null ⇒ selectedIds = [editingId]）；
 * - 选择变化一律退出编辑态，避免出现「选中 A 却在编辑 B」。
 */

import { create } from 'zustand';
import type { ID } from '../model/types';
import type { StyleSnapshot } from '../model/ops';

/** 缩放下限 / 上限。低于 0.1 画布无法辨认，高于 4 没有实用意义。 */
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;
export const ZOOM_DEFAULT = 1;

/** 缩放档位：10% 至 400%，步进 10%（顺带对齐常用档）。 */
export const ZOOM_STEPS: readonly number[] = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const clampZoom = (z: number): number => {
  if (!Number.isFinite(z)) return ZOOM_DEFAULT;
  if (z < ZOOM_MIN) return ZOOM_MIN;
  if (z > ZOOM_MAX) return ZOOM_MAX;
  return z;
};

const uniq = (ids: ID[]): ID[] => {
  const out: ID[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0 && !out.includes(id)) out.push(id);
  }
  return out;
};

export type CardPreset = 'title' | 'quote' | 'data';

export interface UiStore {
  /** 当前选中的节点 id（画布上的选择集）。 */
  selectedIds: ID[];
  /** 正在进入文本编辑态的节点 id；null 表示不在编辑态。 */
  editingId: ID | null;
  /** 画布缩放倍数，1 = 100%。 */
  zoom: number;
  /** v3.8：自动适应模式 —— 开启时页面始终等比缩放完整露出并居中，窗口 resize 实时重算；无滚动条。 */
  autoFit: boolean;
  /** 是否显示 JSON 面板。 */
  showJson: boolean;
  /** GAP2-P2：格式刷模式是否激活。 */
  formatPainter: boolean;
  /** GAP2-P2：已取的源样式快照；null = 模式刚激活、还没取到源。 */
  formatStyle: StyleSnapshot | null;
  /** GAP2-P3：是否显示网格线（纯视图，不进文档、刷新即恢复关闭）。 */
  showGrid: boolean;
  /** GAP2B-P1：是否显示标尺（纯视图，不进文档、刷新即恢复关闭；与网格独立）。 */
  showRuler: boolean;
  /** GAP2-P4：是否显示查找替换面板。 */
  showFind: boolean;
  /** DARK：编辑器 UI 是否用暗色主题（纯视图状态，不进文档，刷新恢复亮色）。 */
  darkUi: boolean;
  /** v3.21.0：卡片粘贴（Ctrl+Shift+V）的样式预设。 */
  cardPreset: CardPreset;
  /** v3.23.0：放映设置 —— 循环放映。 */
  presentLoop: boolean;
  /** v3.23.0：放映设置 —— 按排练计时自动播放（无排练计时的页用 3 秒）。 */
  presentAuto: boolean;

  /** 单选；传 null 清空选择。 */
  select: (id: ID | null) => void;
  /** 多选（框选 / 反选后整体覆盖），自动去重。 */
  selectMany: (ids: ID[]) => void;
  /** Shift + 单击：在集合里加选 / 减选。 */
  toggleSelect: (id: ID) => void;
  /** 双击进入编辑态，同时把选择收敛到该节点。 */
  startEdit: (id: ID) => void;
  /** 退出编辑态（选择保持不变）。 */
  stopEdit: () => void;
  /** 设置缩放，自动夹到 [ZOOM_MIN, ZOOM_MAX]。手动缩放应先 setAutoFit(false)。 */
  setZoom: (zoom: number) => void;
  /** v3.8：切换自动适应模式。 */
  setAutoFit: (v: boolean) => void;
  /** 切换 JSON 面板。 */
  toggleJson: () => void;
  /** GAP2-P2：进入格式刷模式（尚未取源）。重复调用不重取已取的源。 */
  enterFormatPainter: () => void;
  /** GAP2-P2：记录源节点外观快照。 */
  setFormatStyle: (snap: StyleSnapshot) => void;
  /** GAP2-P2：退出格式刷模式并丢弃快照。 */
  exitFormatPainter: () => void;
  /** GAP2-P3：切换网格线。 */
  toggleGrid: () => void;
  /** GAP2B-P1：切换标尺。 */
  toggleRuler: () => void;
  /** GAP2-P4：切换查找替换面板。 */
  toggleFind: () => void;
  /** DARK：切换编辑器 UI 暗色主题。 */
  toggleDarkUi: () => void;
  /** v3.21.0：设置卡片粘贴样式预设。 */
  setCardPreset: (p: CardPreset) => void;
  /** v3.23.0：切换放映设置。 */
  togglePresentLoop: () => void;
  togglePresentAuto: () => void;
}

export const useUiStore = create<UiStore>()((set, get) => ({
  selectedIds: [],
  editingId: null,
  zoom: ZOOM_DEFAULT,
  // v3.8：默认 false；App 挂载时非 e2e 端口（4174）自动开启，真实用户即开适应模式。
  autoFit: false,
  showJson: false,
  formatPainter: false,
  formatStyle: null,
  showGrid: false,
  showRuler: false,
  showFind: false,
  darkUi: false,
  cardPreset: 'title',
  presentLoop: false,
  presentAuto: false,

  select: (id) => {
    const selectedIds = id === null ? [] : [id];
    const state = get();
    if (state.editingId === null && state.selectedIds.length === selectedIds.length && state.selectedIds.every((v, i) => v === selectedIds[i])) {
      return;
    }
    set({ selectedIds, editingId: null });
  },

  selectMany: (ids) => {
    const selectedIds = uniq(ids);
    const state = get();
    const same =
      state.selectedIds.length === selectedIds.length &&
      state.selectedIds.every((v, i) => v === selectedIds[i]);
    if (same && state.editingId === null) return;
    set({ selectedIds, editingId: null });
  },

  toggleSelect: (id) => {
    const state = get();
    if (state.selectedIds.includes(id)) {
      const selectedIds = state.selectedIds.filter((v) => v !== id);
      const editingId = state.editingId === id ? null : state.editingId;
      set({ selectedIds, editingId });
      return;
    }
    set({ selectedIds: [...state.selectedIds, id], editingId: null });
  },

  startEdit: (id) => set({ selectedIds: [id], editingId: id }),

  stopEdit: () => {
    if (get().editingId === null) return;
    set({ editingId: null });
  },

  setZoom: (zoom) => {
    const next = clampZoom(zoom);
    if (get().zoom === next) return;
    set({ zoom: next });
  },

  setAutoFit: (v) => {
    if (get().autoFit === v) return;
    set({ autoFit: v });
  },

  toggleJson: () => set({ showJson: !get().showJson }),

  enterFormatPainter: () => set({ formatPainter: true, formatStyle: null }),

  setFormatStyle: (snap) => set({ formatStyle: snap }),

  exitFormatPainter: () => set({ formatPainter: false, formatStyle: null }),

  toggleGrid: () => set({ showGrid: !get().showGrid }),

  toggleRuler: () => set({ showRuler: !get().showRuler }),

  toggleFind: () => set({ showFind: !get().showFind }),

  toggleDarkUi: () => set({ darkUi: !get().darkUi }),

  setCardPreset: (p) => set({ cardPreset: p }),

  togglePresentLoop: () => set({ presentLoop: !get().presentLoop }),

  togglePresentAuto: () => set({ presentAuto: !get().presentAuto }),
}));
