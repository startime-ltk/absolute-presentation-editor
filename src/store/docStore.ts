/**
 * 文档状态（Zustand）。
 *
 * 分层约定（项目方案 5.2）：store 只做「把 UI 意图翻译成 ops 调用 + 落盘」，
 * 一切数据结构变更都发生在 model/ops.ts 的纯函数里。store 自己不写节点逻辑。
 *
 * 落盘：写入后 200ms 防抖调 adapter.save；resetDoc / undo / redo 立即写。
 *
 * ── 撤销 / 重做（S5）────────────────────────────────────────────────────────
 * 用「Doc 引用快照栈」，不是命令模式。
 *
 * 依据：ops.ts 全是纯函数、返回新对象（`{...slide, nodes: [...slide.nodes, node]}`），
 * 新文档与旧文档共享所有未改动的节点对象。所以栈里存一个 Doc 引用，
 * 内存增量只有「变更路径上的那几个对象 + 一个数组」，不是整份文档的深拷贝。
 * 好处是不会漏操作：新增一种 ops 操作不需要另写一条反向命令。
 *
 * 所有会改 doc / currentSlideId 的动作都统一走 applyDoc()，
 * 由它决定「是否真变了」「是否与上一步合并」「是否清空 redo」。
 *
 * 历史以「Doc 引用快照栈」存在内存里；v3.12.1 起把最近 8 步另存到 localStorage
 * （带文档指纹，刷新后对得上才恢复；e2e 端口 4174 下不启用）。
 */

import { create } from 'zustand';
import type { Box, Doc, ID, Node, Slide, TextRun, Theme } from '../model/types';
import { evalCellFormula } from '../model/formula';
import { normalizeDoc } from '../model/serialize';
import type { AlignMode, BatchStylePatch, CellRange, LayerMove, NodeMove, NodePatch, StyleSnapshot, TableCellPatch, TableCellTarget, TextMatch, ZMove } from '../model/ops';
import {
  addNode,
  addSlide as addSlideOp,
  alignNodes,
  applyBatchStyle,
  applyStyle,
  cloneNodes,
  findTextMatches,
  replaceTextMatches,
  groupNodes,
  mergeCells as mergeCellsOp,
  moveLayer,
  moveNodes,
  moveSlide as moveSlideOp,
  removeNodes,
  removeSlide as removeSlideOp,
  reorderNode,
  setNodeBox,
  splitCell as splitCellOp,
  tableAddCol as tableAddColOp,
  tableAddRow as tableAddRowOp,
  tableMergeBlockReason,
  tableRemoveCol as tableRemoveColOp,
  tableRemoveRow as tableRemoveRowOp,
  ungroupNode,
  updateNode as updateNodeOp,
  updateTableCells,
} from '../model/ops';
import {
  cloneTheme,
  createDoc,
  createGroupNode,
  createImageNode,
  createLineNode,
  createShapeNode,
  createTableNode,
  createTextNode,
  THEME_PRESETS,
} from '../model/factory';
import { getAdapter } from '../storage/adapter';

/** 落盘防抖窗口（毫秒）。 */
export const SAVE_DEBOUNCE_MS = 200;

/** 撤销栈深度上限。 */
export const HISTORY_LIMIT = 50;

/** 连续同类操作的合并窗口（毫秒）。超过就另起一步。 */
export const MERGE_WINDOW_MS = 1000;

let saveTimer: ReturnType<typeof setTimeout> | null = null;

const scheduleSave = (doc: Doc): void => {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void getAdapter().save(doc);
  }, SAVE_DEBOUNCE_MS);
};

/**
 * 立刻落盘，并取消挂起的防抖任务。
 * 撤销 / 重做 / 重置必须走这条：连按撤销时每一步都得落盘，
 * 走 200ms 防抖的话，两次按键之间没有 flush 机会，中间状态会被后一次覆盖掉。
 */
const saveNow = (doc: Doc): void => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  void getAdapter().save(doc);
};

/** 立刻把当前文档写盘（关页面前、切换文档前调用）。 */
export const flushSave = (): void => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  void getAdapter().save(useDocStore.getState().doc);
};

// ─────────────────────────────────────────────────────────────────────────────
// 历史栈
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 一步历史：变更**前**的文档引用 + 当时的当前页。
 * 因为 doc 是不可变快照，条目之间天然结构共享，不需要深拷贝。
 */
export interface HistoryEntry {
  doc: Doc;
  currentSlideId: ID;
}

export interface History {
  /** 越靠后越新，最多 HISTORY_LIMIT 条。 */
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** 上一步的合并键（null = 上一步不可合并）。 */
  lastKey: string | null;
  /** 上一步入栈的时刻（毫秒时间戳）。 */
  lastAt: number;
}

export const createHistory = (): History => ({ past: [], future: [], lastKey: null, lastAt: 0 });

/** v3.12.1：最近 N 步撤销历史持久化（localStorage，带文档指纹校验；e2e 端口不启用）。 */
const HISTORY_STORAGE_KEY = 'ape.history.v1';
const HISTORY_PERSIST_LIMIT = 8;
const HISTORY_BYTES_LIMIT = 1_500_000;

const docFingerprint = (doc: Doc): string => {
  // v3.15.1：两侧都按 normalizeDoc 的规范形算指纹 ——
  // persistHistory 存的是内存文档，restoreHistory 拿到的是 loadDoc 归一化后的文档，
  // 直接对原始 JSON 算会因键序/默认值差异导致刷新后指纹不匹配、历史被丢弃。
  const s = JSON.stringify(normalizeDoc(doc));
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
};

const persistHistory = (doc: Doc, history: History): void => {
  try {
    if (typeof localStorage === 'undefined' || location.port === '4174') return;
    const base = { fp: docFingerprint(doc), lastKey: history.lastKey, lastAt: history.lastAt };
    for (const n of [HISTORY_PERSIST_LIMIT, 4, 2]) {
      const payload = JSON.stringify({
        ...base,
        past: history.past.slice(-n),
        future: history.future.slice(-n),
      });
      if (payload.length <= HISTORY_BYTES_LIMIT) {
        localStorage.setItem(HISTORY_STORAGE_KEY, payload);
        return;
      }
    }
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch { /* 配额或隐私模式：历史持久化失败不影响编辑 */ }
};

const restoreHistory = (doc: Doc): History => {
  try {
    if (typeof localStorage === 'undefined' || location.port === '4174') return createHistory();
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return createHistory();
    const saved = JSON.parse(raw) as {
      fp?: string;
      past?: HistoryEntry[];
      future?: HistoryEntry[];
      lastKey?: string | null;
      lastAt?: number;
    };
    if (saved.fp !== docFingerprint(doc)) return createHistory();
    const clean = (list: HistoryEntry[] | undefined): HistoryEntry[] =>
      Array.isArray(list) ? list.slice(-HISTORY_PERSIST_LIMIT).filter(
        (e) => e && e.doc && Array.isArray(e.doc.slides) && e.doc.slides.length > 0
      ) : [];
    return {
      past: clean(saved.past),
      future: clean(saved.future),
      lastKey: typeof saved.lastKey === 'string' ? saved.lastKey : null,
      lastAt: typeof saved.lastAt === 'number' ? saved.lastAt : 0,
    };
  } catch {
    return createHistory();
  }
};

/**
 * 快照里的 currentSlideId 兜底。
 * 「重做删页」时快照指向的是被删掉的那一页，这里回退到第一页。
 */
const resolveSlideId = (doc: Doc, wanted: ID): ID => {
  if (doc.slides.some((s) => s.id === wanted)) return wanted;
  const first = doc.slides[0];
  return first ? first.id : wanted;
};

/**
 * 一次 updateNode 是否等价于「文本连续输入」。
 *
 * TextEditor 的 onInput 每次只写 `{ runs }`，patch 里就这一个键；
 * 属性面板改的是 style / box / fill 等，不会命中，因此不会被误合并。
 * 不能在 TextEditor 里显式传 mergeKey —— 它不在本次允许改动的文件范围内。
 */
const isRunsOnlyPatch = (patch: NodePatch): boolean => {
  const keys = Object.keys(patch);
  return keys.length === 1 && keys[0] === 'runs';
};

// ─────────────────────────────────────────────────────────────────────────────
// 当前页变换
// ─────────────────────────────────────────────────────────────────────────────

interface SlideHost {
  doc: Doc;
  currentSlideId: ID;
}

/**
 * 对当前页做一次纯函数变换，返回可直接粘进 set() 的补丁。
 * 变换后引用没变（例如 id 找不到）就返回空对象，避免无意义的 re-render 与落盘。
 */
const onCurrentSlide = (
  state: SlideHost,
  mutate: (slide: Slide) => Slide,
): { doc?: Doc } => {
  const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
  if (!slide) return {};
  const nextSlide = mutate(slide);
  if (nextSlide === slide) return {};
  const slides = state.doc.slides.map((s) => (s.id === slide.id ? nextSlide : s));
  return {
    doc: { ...state.doc, meta: { ...state.doc.meta, modified: new Date().toISOString() }, slides },
  };
};

export interface DocStore extends SlideHost {
  /** 撤销 / 重做栈（只在内存里）。 */
  history: History;

  /** 在当前页追加文本节点，返回新节点 id（调用方可用它去 uiStore.select）。 */
  addText: (box: Box) => ID | null;
  /** 在当前页追加形状节点，返回新节点 id。 */
  addShape: (box: Box) => ID | null;
  /** 在当前页追加图片节点（src 为 data URL 或 http URL），返回新节点 id。 */
  addImage: (box: Box, src: string) => ID | null;
  /** 在当前页追加线条节点，返回新节点 id。 */
  addLine: (box: Box) => ID | null;
  /** 在当前页追加表格节点（默认 3×3，列宽均分），返回新节点 id。 */
  addTable: (box: Box, rows?: number, cols?: number) => ID | null;
  /** 编组：选中集里可编组的节点 ≥2 个时才生效，返回新组合 id。 */
  groupSelection: (ids: ID[]) => ID | null;
  /** 解组：返回被释放的顶层子节点 id（供调用方改选区）。 */
  ungroup: (groupId: ID) => ID[];
  /** 加一行；`at` 省略时加到末尾。 */
  tableAddRow: (id: ID, at?: number) => void;
  /** 删一行；`at` 省略时删最后一行。 */
  tableRemoveRow: (id: ID, at?: number) => void;
  /** 加一列；`at` 省略时加到末尾。 */
  tableAddCol: (id: ID, at?: number) => void;
  /** 删一列；`at` 省略时删最后一列。 */
  tableRemoveCol: (id: ID, at?: number) => void;
  /** 改一个单元格的文字（单元格编辑态回写）。 */
  setCellText: (id: ID, index: number, text: string) => void;
  /** 批量改单元格（对齐等）：target 为 'all' 或下标数组。 */
  patchCells: (id: ID, target: TableCellTarget, patch: TableCellPatch) => void;
  /**
   * 合并单元格（S8-B）：把 `range` 圈出的矩形合成左上角一格。
   * 被拒绝时返回 { ok:false, message }，调用方负责把 message 显示出来（B2 / B7）。
   */
  mergeCells: (id: ID, range: CellRange) => { ok: boolean; message: string | null };
  /** 拆分单元格：把主格的 span 归 1。只对「本身是主格且有 span」有效。 */
  splitCell: (id: ID, index: number) => void;
  /** 调整节点层级。数组顺序即绘制顺序。 */
  reorder: (id: ID, dir: ZMove) => void;
  /** GAP2B-P2：层级面板上移/下移/置顶/置底（只重排顶层节点，走 applyDoc 一步撤销）。 */
  moveLayer: (id: ID, dir: LayerMove) => void;
  /** GAP2B-P3：批量改选中节点的兼容样式（一次调用 = 一步撤销）。 */
  batchStyle: (ids: ID[], patch: BatchStylePatch) => void;
  /** GAP2B-P4：套用主题预设（改 theme.colors + fonts，走 applyDoc 一步撤销）。 */
  setThemePreset: (id: string) => boolean;
  /** v3.16.0：主题编辑器 —— 局部修改 doc.theme（颜色 / 字体 / 字号档），一步撤销。 */
  patchTheme: (patch: { colors?: Partial<Theme['colors']>; fonts?: Partial<Theme['fonts']>; scale?: Theme['scale'] }) => void;
  /** 设置单个节点的盒子（属性面板 / 缩放手柄）。 */
  setBox: (id: ID, box: Box) => void;
  /** v3.11.6：画布拖放占位符 → 写母版 box + 全页同角色占位符联动（一步撤销）。 */
  setPlaceholderBox: (role: string, box: Box) => void;
  /** 批量相对位移（拖拽）。 */
  moveMany: (moves: NodeMove[]) => void;
  /** GAP2-P1：多选对齐 / 等距分布（纯坐标，走撤销栈）。 */
  alignSelected: (ids: ID[], mode: AlignMode) => void;
  /** GAP2-P2：把格式刷快照刷到目标节点（走撤销栈）。 */
  applyFormat: (id: ID, snap: StyleSnapshot) => void;
  /** GAP2-P4：替换单处命中；返回是否真的改了文档。 */
  replaceTextAt: (match: TextMatch, replacement: string) => boolean;
  /** GAP2-P4：替换当前文档所有命中；返回替换处数。 */
  replaceTextAll: (find: string, replacement: string) => number;
  /** 局部更新节点（样式、锁定、层级等）。 */
  updateNode: (id: ID, patch: NodePatch) => void;
  /** 删除节点，组合会级联删除子节点。 */
  deleteNodes: (ids: ID[]) => void;
  /** v3.6.2：复制选中节点到内部剪贴板（含组合子节点）。 */
  copySelection: (ids: ID[]) => void;
  /** v3.6.2：粘贴剪贴板节点（复制一份新 id，右下偏移 16px），返回新选中 id。 */
  pasteClipboard: () => ID[];
  /** v3.12.0：把当前选区另存为复用块，返回新块 id。 */
  saveBlock: (name: string, ids: ID[]) => string | null;
  /** v3.12.0：把复用块插入当前页（新 id、右下偏移 16px），返回新节点 id。 */
  insertBlock: (blockId: ID) => ID[];
  /** v3.13.1：断开单个节点与复用块的同步链接。 */
  unlinkBlockInstance: (id: ID) => void;
  /** v3.14.0：多母版管理（切换时继承母版主题与占位符样式）。 */
  addMaster: (name?: string) => string;
  switchMaster: (masterId: ID) => void;
  removeMaster: (masterId: ID) => void;
  /** v3.12.0：删除复用块。 */
  removeBlock: (blockId: ID) => void;
  /** 新增一页并切到新页，返回新页 id。afterId 省略时插在当前页之后。 */
  addSlide: (afterId?: ID) => ID;
  /** 删除一页；只剩一页时不动作（不变量由 ops 兜底）。 */
  removeSlide: (id: ID) => void;
  /** 切换当前页；id 不存在时忽略。 */
  setCurrentSlide: (id: ID) => void;
  /** 页面重排：把 id 移到 toIndex（最终下标）。进撤销栈，一步可回退。 */
  moveSlide: (id: ID, toIndex: number) => void;
  /** v3.6.2：复制一页（新 id、插到该页之后、切到新页）。 */
  duplicateSlide: (id: ID) => void;
  /** 改文档标题（空标题视为取消，不写入）。进撤销栈。 */
  setTitle: (title: string) => void;
  /** v3.20.0：卡片粘贴 —— 一步插入圆角矩形底 + 文本框 + 编组（矩形底 + 文本一次到位）。
   *  v3.21.0：preset 决定底色 / 字号 / 对齐（标题卡 / 引用卡 / 数据卡）。 */
  pasteCard: (runs: TextRun[], at?: Box, preset?: 'title' | 'quote' | 'data') => ID | null;
  /** v3.18.0：改画布尺寸（page.w/h）。scaleElements=true 时节点 box / 字号 / 表格列宽按比例缩放。 */
  setPageSize: (w: number, h: number, scaleElements?: boolean) => void;
  /**
   * 套用内置模板：**替换当前页**的节点（不是新建页），一步撤销。
   * 返回 false = 模板 id 不存在（调用方据此报错，不静默改成空页）。
   */
  /** 重置为空白文档并立即落盘。 */
  resetDoc: () => void;
  /**
   * 用一整份新文档替换当前文档（S13-P3：「完整示例」用）。
   * 走 `applyDoc`，因此**进撤销栈、一步可回退**；当前页切到新文档的第一页。
   */
  replaceDoc: (doc: Doc) => void;
  /** 桌面端启动恢复 / 打开文件：整份替换 + 清空历史，不自动回写（文件已由 IPC 读出）。 */
  loadDocument: (doc: Doc) => void;

  /** 撤销一步；栈空时不动作。 */
  undo: () => void;
  /** 重做一步；future 为空时不动作。 */
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

// Web adapter 提供 loadSync（同步恢复，零回归）；桌面端由 main.desktop.tsx 异步注入。
const initialDoc: Doc = getAdapter().loadSync?.() ?? createDoc();

export const useDocStore = create<DocStore>()((set, get) => {
  /**
   * 统一收口：记录历史 + 应用 + 落盘。
   *
   * - 只有 doc 或 currentSlideId 真的变了才记历史（无变化不进栈、不落盘）；
   * - 记的是**变更前**的 {doc, currentSlideId}；
   * - mergeKey 相同且距上次不足 MERGE_WINDOW_MS：不新增条目，栈顶保持「这一串操作的起点」
   *   （否则连打 10 个字会变成 10 步，按一次 Ctrl+Z 只退一个字）；
   * - 任何一次成功入栈后 future 必须清空。
   */
  const applyDoc = (next: Doc, nextSlideId?: ID, mergeKey?: string): void => {
    const state = get();
    const slideId = nextSlideId === undefined ? state.currentSlideId : nextSlideId;
    const docChanged = next !== state.doc;
    const slideChanged = slideId !== state.currentSlideId;
    if (!docChanged && !slideChanged) return;

    const now = Date.now();
    const { past, lastKey, lastAt } = state.history;
    const mergeable =
      mergeKey !== undefined &&
      mergeKey === lastKey &&
      past.length > 0 &&
      now - lastAt < MERGE_WINDOW_MS;

    const nextPast = mergeable
      ? past
      : [...past, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT);

    set({
      doc: next,
      currentSlideId: slideId,
      history: {
        past: nextPast,
        future: [],
        lastKey: mergeKey === undefined ? null : mergeKey,
        lastAt: now,
      },
    });
    scheduleSave(next);
    persistHistory(next, {
      past: nextPast,
      future: [],
      lastKey: mergeKey === undefined ? null : mergeKey,
      lastAt: now,
    });
  };

  /** v3.6.2：内部剪贴板（复制/粘贴节点的快照；不进撤销栈，只存节点 blob）。 */
let clipboardNodes: Node[] = [];

/** 从剪贴板快照重建一组新节点：换新 id、父子映射重建、统一右下偏移。 */
const cloneFromSnapshot = (snap: Node[], off: { x: number; y: number; newId: () => string }): Node[] => {
  const idMap = new Map<string, string>();
  for (const n of snap) idMap.set(n.id, off.newId());
  return snap.map((n) => {
    const copy: Node = { ...n, id: idMap.get(n.id) as string, box: { ...n.box, x: n.box.x + off.x, y: n.box.y + off.y } };
    if (n.parentId && idMap.has(n.parentId)) {
      (copy as { parentId?: ID | null }).parentId = idMap.get(n.parentId) as ID;
    }
    if (n.type === 'group') {
      (copy as import('../model/types').GroupNode).children = (n as import('../model/types').GroupNode).children
        .map((c) => idMap.get(c))
        .filter((c): c is string => c !== undefined);
    }
    return copy;
  });
};

/** v3.13.1：全文档按 id 找节点（用于复用块实例同步）。 */
const findNodeAnywhere = (doc: Doc, id: ID): Node | undefined => {
  for (const s of doc.slides) {
    for (const n of s.nodes) if (n.id === id) return n;
  }
  return undefined;
};

/** 面板 / 按钮动作的统一入口：先在当前页上跑纯函数，再交给 applyDoc。 */
  const applySlide = (mutate: (slide: Slide) => Slide, mergeKey?: string): Doc | null => {
    const state = get();
    const patch = onCurrentSlide(state, mutate);
    if (!patch.doc) return null;
    applyDoc(patch.doc, state.currentSlideId, mergeKey);
    return patch.doc;
  };

  return {
    doc: initialDoc,
    currentSlideId: initialDoc.slides[0].id,
    history: restoreHistory(initialDoc),

    addText: (box) => {
      const node = createTextNode(box);
      return applySlide((slide) => addNode(slide, node)) ? node.id : null;
    },

    addShape: (box) => {
      const node = createShapeNode(box);
      return applySlide((slide) => addNode(slide, node)) ? node.id : null;
    },

    setBox: (id, box) => {
      const state = get();
      const target = findNodeAnywhere(state.doc, id);
      // v3.13.1：复用块实例移动 → 同槽位实例同步位移
      if (target?.blockId) {
        const bid = target.blockId;
        const dx = box.x - target.box.x;
        const dy = box.y - target.box.y;
        const slides = state.doc.slides.map((s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (n.id === id) return { ...n, box: { ...box } };
            if (n.blockId === bid) return { ...n, box: { x: n.box.x + dx, y: n.box.y + dy, w: n.box.w, h: n.box.h } };
            return n;
          }),
        }));
        applyDoc({ ...state.doc, slides }, state.currentSlideId);
        return;
      }
      applySlide((slide) => setNodeBox(slide, id, box));
    },

    setPlaceholderBox: (role, box) => {
      const state = get();
      const prev = state.doc.master?.placeholders ?? {};
      const master = {
        ...(state.doc.master ?? {}),
        placeholders: { ...prev, [role]: { ...(prev[role] ?? {}), box: { ...box } } },
      };
      const slides = state.doc.slides.map((s) => ({
        ...s,
        nodes: s.nodes.map((n) => (n.placeholder === role ? { ...n, box: { ...box } } : n)),
      }));
      applyDoc({
        ...state.doc,
        meta: { ...state.doc.meta, modified: new Date().toISOString() },
        master,
        slides,
      });
    },

    addImage: (box, src) => {
      const node = createImageNode(box, src);
      return applySlide((slide) => addNode(slide, node)) ? node.id : null;
    },

    addLine: (box) => {
      const node = createLineNode(box);
      return applySlide((slide) => addNode(slide, node)) ? node.id : null;
    },

    addTable: (box, rows, cols) => {
      const node = createTableNode(box, rows, cols);
      return applySlide((slide) => addNode(slide, node)) ? node.id : null;
    },

    groupSelection: (ids) => {
      // 先造一个空壳：包围盒由 ops.groupNodes 从子节点现算，这里的 box 只是占位。
      const group = createGroupNode();
      return applySlide((slide) => groupNodes(slide, group, ids)) ? group.id : null;
    },

    ungroup: (groupId) => {
      const state = get();
      const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
      const node = slide ? slide.nodes.find((n) => n.id === groupId) : undefined;
      const freed = node && node.type === 'group' ? node.children.slice() : [];
      return applySlide((s) => ungroupNode(s, groupId)) ? freed : [];
    },

    tableAddRow: (id, at) => {
      applySlide((slide) => tableAddRowOp(slide, id, at));
    },

    tableRemoveRow: (id, at) => {
      applySlide((slide) => tableRemoveRowOp(slide, id, at));
    },

    tableAddCol: (id, at) => {
      applySlide((slide) => tableAddColOp(slide, id, at));
    },

    tableRemoveCol: (id, at) => {
      applySlide((slide) => tableRemoveColOp(slide, id, at));
    },

    setCellText: (id, index, text) => {
      // v3.14.0：输入以 = 开头 → 公式求值，t 写计算显示值、formula 保留原式。
      let patch: { t: string; formula?: string } = { t: text, formula: '' };
      if (text.trim().startsWith('=')) {
        const slide = get().doc.slides.find((s) => s.id === get().currentSlideId);
        const table = slide?.nodes.find((n) => n.id === id) as import('../model/types').TableNode | undefined;
        if (table) {
          const res = evalCellFormula(text, table.cells, table.cols);
          patch = { t: res.display, formula: text.trim().slice(0, 120) };
        }
      }
      applySlide((slide) => updateTableCells(slide, id, [index], patch), `cell:${id}:${index}`);
    },

    patchCells: (id, target, patch) => {
      applySlide((slide) => updateTableCells(slide, id, target, patch));
    },

    mergeCells: (id, range) => {
      // 先在「当前文档」上判一次，好把拒绝原因原样交给面板；
      // 真正的写入仍然走 applySlide → ops 纯函数（一步撤销，B6）。
      const state = get();
      const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
      const node = slide ? slide.nodes.find((n) => n.id === id) : undefined;
      if (!node || node.type !== 'table') return { ok: false, message: '找不到要合并的表格' };
      const reason = tableMergeBlockReason(node, range);
      if (reason !== null) return { ok: false, message: reason };
      applySlide((s) => mergeCellsOp(s, id, range));
      return { ok: true, message: null };
    },

    splitCell: (id, index) => {
      applySlide((slide) => splitCellOp(slide, id, index));
    },

    reorder: (id, dir) => {
      applySlide((slide) => reorderNode(slide, id, dir));
    },

    moveLayer: (id, dir) => {
      applySlide((slide) => moveLayer(slide, id, dir));
    },

    batchStyle: (ids, patch) => {
      applySlide((slide) => applyBatchStyle(slide, ids, patch));
    },

    setThemePreset: (id) => {
      const preset = THEME_PRESETS.find((p) => p.id === id);
      if (!preset) return false;
      const state = get();
      const nextTheme = cloneTheme(preset.theme);
      const cur = state.doc.theme;
      const same =
        cur.colors.bg === nextTheme.colors.bg &&
        cur.colors.text === nextTheme.colors.text &&
        cur.colors.accent === nextTheme.colors.accent &&
        cur.colors.muted === nextTheme.colors.muted &&
        cur.fonts.latin === nextTheme.fonts.latin &&
        cur.fonts.cjk === nextTheme.fonts.cjk &&
        cur.scale.every((v, i) => v === nextTheme.scale[i]);
      if (same) return true; // 重复点同一预设：不进撤销栈
      applyDoc({
        ...state.doc,
        theme: nextTheme,
        meta: { ...state.doc.meta, modified: new Date().toISOString() },
      });
      return true;
    },

    patchTheme: (patch) => {
      const state = get();
      const cur = state.doc.theme;
      const nextTheme = {
        ...cur,
        colors: patch.colors ? { ...cur.colors, ...patch.colors } : cur.colors,
        fonts: patch.fonts ? { ...cur.fonts, ...patch.fonts } : cur.fonts,
        scale: patch.scale ? ([...patch.scale] as Theme['scale']) : cur.scale,
      };
      const same =
        JSON.stringify(cur.colors) === JSON.stringify(nextTheme.colors) &&
        JSON.stringify(cur.fonts) === JSON.stringify(nextTheme.fonts) &&
        JSON.stringify(cur.scale) === JSON.stringify(nextTheme.scale);
      if (same) return;
      applyDoc({
        ...state.doc,
        theme: nextTheme,
        meta: { ...state.doc.meta, modified: new Date().toISOString() },
      });
    },

    moveMany: (moves) => {
      const mergeKey = `move:${moves.map((m) => m.id).join(',')}`;
      const state = get();
      const linkDeltas = new Map<string, { dx: number; dy: number }>();
      for (const m of moves) {
        const bid = findNodeAnywhere(state.doc, m.id)?.blockId;
        if (bid) linkDeltas.set(bid, { dx: m.dx, dy: m.dy });
      }
      if (linkDeltas.size === 0) {
        applySlide((slide) => moveNodes(slide, moves), mergeKey);
        return;
      }
      // v3.13.1：复用块实例拖动 → 同槽位实例同步位移（一步撤销）
      const movedIds = new Set(moves.map((m) => m.id));
      const slides = state.doc.slides.map((s) => {
        const updated = s.nodes.some((n) => movedIds.has(n.id)) ? moveNodes(s, moves) : s;
        return {
          ...updated,
          nodes: updated.nodes.map((n) => {
            if (movedIds.has(n.id) || !n.blockId) return n;
            const d = linkDeltas.get(n.blockId);
            return d ? { ...n, box: { ...n.box, x: n.box.x + d.dx, y: n.box.y + d.dy } } : n;
          }),
        };
      });
      applyDoc({ ...state.doc, slides }, state.currentSlideId, mergeKey);
    },

    alignSelected: (ids, mode) => {
      applySlide((slide) => alignNodes(slide, ids, mode));
    },

    applyFormat: (id, snap) => {
      applySlide((slide) => applyStyle(slide, id, snap));
    },

    replaceTextAt: (match, replacement) => {
      const state = get();
      const next = replaceTextMatches(state.doc, [match], replacement);
      if (next === state.doc) return false;
      applyDoc(next);
      return true;
    },

    replaceTextAll: (find, replacement) => {
      const state = get();
      const matches = findTextMatches(state.doc, find);
      if (matches.length === 0) return 0;
      const next = replaceTextMatches(state.doc, matches, replacement);
      if (next === state.doc) return 0;
      applyDoc(next);
      return matches.length;
    },

    updateNode: (id, patch) => {
      // 文本连续输入合并成一步：TextEditor 每次 onInput 只写 runs。
      const mergeKey = isRunsOnlyPatch(patch) ? `text:${id}` : undefined;
      const state = get();
      const bid = findNodeAnywhere(state.doc, id)?.blockId;
      if (bid === undefined) {
        applySlide((slide) => updateNodeOp(slide, id, patch), mergeKey);
        return;
      }
      // v3.13.1：复用块实例改动 → 同槽位实例同步（一步撤销）
      const slides = state.doc.slides.map((s) => {
        const updated = s.nodes.some((n) => n.id === id) ? updateNodeOp(s, id, patch) : s;
        return {
          ...updated,
          nodes: updated.nodes.map((n) => (n.id === id || n.blockId !== bid ? n : ({ ...n, ...patch } as Node))),
        };
      });
      applyDoc({ ...state.doc, slides }, state.currentSlideId, mergeKey);
    },

    deleteNodes: (ids) => {
      if (ids.length === 0) return;
      applySlide((slide) => removeNodes(slide, ids));
    },

    copySelection: (ids) => {
      if (ids.length === 0) return;
      const slide = get().doc.slides.find((s) => s.id === get().currentSlideId);
      if (!slide) return;
      clipboardNodes = cloneNodes(slide, ids);
    },

    pasteClipboard: () => {
      if (clipboardNodes.length === 0) return [];
      // 用剪贴板快照重克隆（每次粘贴都是新 id + 新偏移），实现连续粘贴。
      const clones = cloneFromSnapshot(clipboardNodes, {
        x: 16, y: 16, newId: () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      });
      if (clones.length === 0) return [];
      applySlide((s) => ({ ...s, nodes: [...s.nodes, ...clones] }));
      return clones.map((n) => n.id);
    },

    saveBlock: (name, ids) => {
      if (ids.length === 0) return null;
      const state = get();
      const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
      if (!slide) return null;
      const nodes = cloneNodes(slide, ids);
      if (nodes.length === 0) return null;
      const id = `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const block = { id, name: name.trim().slice(0, 40) || '复用块', nodes };
      applyDoc({ ...state.doc, blocks: [...(state.doc.blocks ?? []), block] });
      return id;
    },

    insertBlock: (blockId) => {
      const state = get();
      const block = (state.doc.blocks ?? []).find((b) => b.id === blockId);
      if (!block) return [];
      const clones = cloneFromSnapshot(block.nodes, {
        x: 16, y: 16,
        newId: () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      }).map((n, i) => ({ ...n, blockId: `${block.id}#${i}` }));
      if (clones.length === 0) return [];
      applySlide((s) => ({ ...s, nodes: [...s.nodes, ...clones] }));
      return clones.map((n) => n.id);
    },

    unlinkBlockInstance: (id) => {
      const state = get();
      const target = findNodeAnywhere(state.doc, id);
      if (!target?.blockId) return;
      const slides = state.doc.slides.map((s) => ({
        ...s,
        nodes: s.nodes.map((n) => (n.id === id ? { ...n, blockId: undefined } : n)),
      }));
      applyDoc({ ...state.doc, slides }, state.currentSlideId);
    },

    addMaster: (name) => {
      const state = get();
      const id = `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const list = state.doc.masters ?? (state.doc.master ? [state.doc.master] : []);
      const next: import('../model/types').DocMaster = {
        ...(state.doc.master ?? {}),
        id,
        name: (name ?? '').trim().slice(0, 40) || `母版 ${list.length + 1}`,
        theme: state.doc.theme,
      };
      applyDoc({ ...state.doc, master: next, masters: [...list, next] }, state.currentSlideId);
      return id;
    },

    switchMaster: (masterId) => {
      const state = get();
      const m = (state.doc.masters ?? []).find((x) => x.id === masterId);
      if (!m) return;
      // 切换母版：生效母版 + 继承主题 + 同步各页占位符样式
      const slides = state.doc.slides.map((s) => ({
        ...s,
        nodes: s.nodes.map((n) => {
          const role = n.placeholder;
          if (!role || n.type !== 'text') return n;
          const ov = m.placeholders?.[role];
          if (!ov) return n;
          const tn = n as import('../model/types').TextNode;
          return {
            ...tn,
            style: {
              ...tn.style,
              ...(ov.size !== undefined ? { size: ov.size } : {}),
              ...(ov.color !== undefined ? { color: ov.color } : {}),
              ...(ov.align !== undefined ? { align: ov.align } : {}),
              ...(ov.bold !== undefined ? { bold: ov.bold } : {}),
            },
          };
        }),
      }));
      applyDoc({ ...state.doc, master: m, theme: m.theme ?? state.doc.theme, slides }, state.currentSlideId);
    },

    removeMaster: (masterId) => {
      const state = get();
      const list = state.doc.masters ?? (state.doc.master ? [state.doc.master] : []);
      if (list.length <= 1) return;
      const next = list.filter((x) => x.id !== masterId);
      if (next.length === list.length) return;
      const active = state.doc.master?.id === masterId ? next[0] : state.doc.master;
      applyDoc({ ...state.doc, master: active, masters: next }, state.currentSlideId);
    },

    removeBlock: (blockId) => {
      const state = get();
      if (!(state.doc.blocks ?? []).some((b) => b.id === blockId)) return;
      applyDoc({ ...state.doc, blocks: (state.doc.blocks ?? []).filter((b) => b.id !== blockId) });
    },

    addSlide: (afterId) => {
      const state = get();
      const next = addSlideOp(state.doc, afterId ?? state.currentSlideId);
      const known = new Set<ID>(state.doc.slides.map((s) => s.id));
      const created = next.slides.find((s) => !known.has(s.id));
      const currentSlideId = created ? created.id : state.currentSlideId;
      applyDoc(next, currentSlideId);
      return currentSlideId;
    },

    removeSlide: (id) => {
      const state = get();
      if (state.doc.slides.length <= 1) return; // 文档至少保留 1 页
      const index = state.doc.slides.findIndex((s) => s.id === id);
      if (index < 0) return;

      const next = removeSlideOp(state.doc, id);
      let currentSlideId = state.currentSlideId;
      if (currentSlideId === id) {
        const fallback = next.slides[Math.min(index, next.slides.length - 1)];
        currentSlideId = fallback ? fallback.id : next.slides[0].id;
      }
      applyDoc(next, currentSlideId);
    },

    setCurrentSlide: (id) => {
      const state = get();
      if (!state.doc.slides.some((s) => s.id === id)) return;
      if (state.currentSlideId === id) return;
      // 换页属于「视图位置」，不是文档变更：不进撤销栈。
      set({ currentSlideId: id });
    },

    moveSlide: (id, toIndex) => {
      const state = get();
      const next = moveSlideOp(state.doc, id, toIndex);
      // 没变化就直接走人：不白记一步撤销，也不白落一次盘。
      if (next === state.doc) return;
      // 当前页 id 不变（重排改的是顺序，不改「在看第几页」），撤销栈里仍记一步。
      applyDoc(next, state.currentSlideId);
    },

    duplicateSlide: (id) => {
      const state = get();
      const src = state.doc.slides.find((s) => s.id === id);
      if (!src) return;
      // 复制整页：页 id / 节点 id 全换新（深拷贝节点数组），父子映射重建。
      const idMap = new Map<string, string>();
      for (const n of src.nodes) idMap.set(n.id, `${n.id}_c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
      const remap = (n: import('../model/types').Node): import('../model/types').Node => {
        const copy: import('../model/types').Node = { ...n, id: idMap.get(n.id) as string };
        if (n.parentId && idMap.has(n.parentId)) (copy as { parentId?: ID | null }).parentId = idMap.get(n.parentId) as ID;
        if (n.type === 'group') {
          (copy as import('../model/types').GroupNode).children = (n as import('../model/types').GroupNode).children.map((c) => idMap.get(c)).filter((c): c is string => c !== undefined);
        }
        return copy;
      };
      const mappedNodes = src.nodes.map(remap);
      const copy: Slide = { ...src, id: `slide_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` as ID, nodes: mappedNodes, notes: src.notes };
      const at = state.doc.slides.findIndex((s) => s.id === id);
      const slides = [...state.doc.slides];
      slides.splice(at + 1, 0, copy);
      const next = { ...state.doc, slides, meta: { ...state.doc.meta, modified: new Date().toISOString() } };
      applyDoc(next, copy.id);
    },

    setTitle: (title) => {
      const state = get();
      const next = title.trim();
      // 空标题视为取消：宁可保持原样，也不要留下一份没有名字的文档。
      if (next.length === 0 || next === state.doc.meta.title) return;
      applyDoc(
        {
          ...state.doc,
          meta: { ...state.doc.meta, title: next, modified: new Date().toISOString() },
        },
        state.currentSlideId,
      );
    },

    pasteCard: (runs, at, preset = 'title') => {
      const state = get();
      const found = state.doc.slides.find((s) => s.id === state.currentSlideId);
      if (!found) return null;
      const W = 360;
      const H = 140;
      const x = at ? Math.round(at.x) : Math.round((state.doc.page.w - W) / 2);
      const y = at ? Math.round(at.y) : Math.round((state.doc.page.h - H) / 2);
      const card = { x, y, w: W, h: H };
      const shape = createShapeNode(card, 'roundRect');
      const text = createTextNode({ x: x + 18, y: y + 18, w: W - 36, h: H - 36 });
      if (preset === 'quote') {
        shape.fill = '#fff7ed';
        shape.radius = 4;
        text.style = { ...text.style, size: 16, italic: true, align: 'left', valign: 'middle' };
      } else if (preset === 'data') {
        shape.fill = '#eef6ff';
        shape.radius = 8;
        text.style = { ...text.style, size: 14, bold: true, align: 'right', valign: 'bottom' };
      } else {
        shape.fill = '#e6f4f7';
        shape.radius = 12;
        text.style = { ...text.style, size: 24, bold: true, align: 'center', valign: 'middle' };
      }
      text.runs = runs.length > 0 ? runs : [{ t: '' }];
      const group = createGroupNode(card, [shape.id, text.id]);
      shape.parentId = group.id;
      text.parentId = group.id;
      applySlide((s) => ({ ...s, nodes: [...s.nodes, shape, text, group] }));
      return group.id;
    },

    setPageSize: (w, h, scaleElements = false) => {
      const state = get();
      const nw = Math.max(1, Math.round(w));
      const nh = Math.max(1, Math.round(h));
      if (nw === state.doc.page.w && nh === state.doc.page.h) return;
      const sx = nw / state.doc.page.w;
      const sy = nh / state.doc.page.h;
      const slides = scaleElements
        ? state.doc.slides.map((s) => ({
            ...s,
            nodes: s.nodes.map((n) => {
              const box = {
                x: Math.round(n.box.x * sx),
                y: Math.round(n.box.y * sy),
                w: Math.max(1, Math.round(n.box.w * sx)),
                h: Math.max(1, Math.round(n.box.h * sy)),
              };
              if (n.type === 'text') {
                return { ...n, box, style: { ...n.style, size: Math.max(1, Math.round(n.style.size * Math.min(sx, sy))) } };
              }
              if (n.type === 'table') {
                return {
                  ...n,
                  box,
                  colWidths: n.colWidths.map((v) => Math.max(1, Math.round(v * sx))),
                  rowHeights: n.rowHeights.map((v) => Math.max(1, Math.round(v * sy))),
                };
              }
              return { ...n, box };
            }),
          }))
        : state.doc.slides;
      applyDoc({
        ...state.doc,
        page: { w: nw, h: nh },
        slides,
        meta: { ...state.doc.meta, modified: new Date().toISOString() },
      });
    },


    replaceDoc: (doc) => {
      // 空文档不合法（至少 1 页）——不猜，直接忽略，保持当前文档不动。
      if (!Array.isArray(doc.slides) || doc.slides.length === 0) return;
      applyDoc(doc, doc.slides[0].id);
    },

    loadDocument: (doc) => {
      // 空文档不合法（至少 1 页）——不猜，保持当前文档不动。
      if (!Array.isArray(doc.slides) || doc.slides.length === 0) return;
      // 不进撤销栈、不 scheduleSave：刚打开的文档不该带「上一步」，
      // 更不能把「另存为」的内容立刻写回旧路径。
      set({ doc, currentSlideId: doc.slides[0].id, history: createHistory() });
      persistHistory(doc, createHistory());
    },

    resetDoc: () => {
      const doc = createDoc();
      applyDoc(doc, doc.slides[0].id);
      // 重置仍然立即落盘（说的是文档本身，与「历史不持久化」是两件事）。
      saveNow(doc);
    },

    undo: () => {
      const state = get();
      const { past, future } = state.history;
      const entry = past[past.length - 1];
      if (!entry) return;

      const doc = entry.doc;
      const currentSlideId = resolveSlideId(doc, entry.currentSlideId);
      set({
        doc,
        currentSlideId,
        history: {
          past: past.slice(0, -1),
          future: [...future, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT),
          lastKey: null,
          lastAt: 0,
        },
      });
      // 立即落盘：走 200ms 防抖会丢掉连按撤销之间的中间状态。
      saveNow(doc);
      persistHistory(doc, {
        past: past.slice(0, -1),
        future: [...future, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT),
        lastKey: null,
        lastAt: 0,
      });
    },

    redo: () => {
      const state = get();
      const { past, future } = state.history;
      const entry = future[future.length - 1];
      if (!entry) return;

      const doc = entry.doc;
      const currentSlideId = resolveSlideId(doc, entry.currentSlideId);
      set({
        doc,
        currentSlideId,
        history: {
          past: [...past, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT),
          future: future.slice(0, -1),
          lastKey: null,
          lastAt: 0,
        },
      });
      saveNow(doc);
      persistHistory(doc, {
        past: [...past, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT),
        future: future.slice(0, -1),
        lastKey: null,
        lastAt: 0,
      });
    },

    canUndo: () => get().history.past.length > 0,

    canRedo: () => get().history.future.length > 0,
  };
});

/** 选择器：当前页。当前页 id 失效时返回 undefined，由 UI 兜底。 */
export const selectCurrentSlide = (state: SlideHost) =>
  state.doc.slides.find((s) => s.id === state.currentSlideId);
