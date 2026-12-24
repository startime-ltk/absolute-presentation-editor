/**
 * 模型层操作：增删改节点 / 增删页面。
 *
 * 硬约束：
 * - 全部是纯函数、不可变：只返回新对象，绝不 push、绝不原地改传入的 slide / doc。
 * - 不 import react，不碰 DOM（见项目方案 5.2「模型层是纯函数」）。
 * - 语义未命中（如 id 不存在）时原样返回入参，保证引用不变，便于上层用 `!==` 判断是否有变化。
 * - 结构性错误（破坏运行时不变量）直接抛错，不做静默修复：这是 bug，必须当场暴露。
 *   唯一的例外是「加载外部 JSON」——那条路径的修复责任在 serialize.ts，不在 ops。
 */

import type {
  BaseNode,
  Box,
  Doc,
  GroupNode,
  ID,
  LineNode,
  ImageNode,
  Node,
  ShapeNode,
  Slide,
  TableCell,
  TableNode,
  TextNode,
} from './types';
import { DEFAULT_TABLE_COL_W, DEFAULT_TABLE_ROW_H, createSlide, nowIso } from './factory';

// ─────────────────────────────────────────────────────────────────────────────
// 对外类型
// ─────────────────────────────────────────────────────────────────────────────

/** 相对位移：把 `id` 对应节点的 box 平移 (dx, dy)。 */
export interface NodeMove {
  id: ID;
  dx: number;
  dy: number;
}

type PatchOf<T> = Partial<Omit<T, 'id' | 'type'>>;

/**
 * 节点局部更新。故意做成六种节点 patch 的交集：
 * 调用方可以只给 `{ box }`、只给 `{ style }`，也可以给 `{ shape, fill }`；
 * `id` 与 `type` 被排除，不允许通过 patch 改身份与种类。
 *
 * 注意：交集写法会让同名字段取交集，`type` 已被排除，因此 `{ type: 'text' }` 在类型层不可写。
 */
export type NodePatch = PatchOf<TextNode> &
  PatchOf<ImageNode> &
  PatchOf<ShapeNode> &
  PatchOf<LineNode> &
  PatchOf<GroupNode> &
  PatchOf<TableNode>;

// ─────────────────────────────────────────────────────────────────────────────
// 运行时断言（不变量守卫）
// ─────────────────────────────────────────────────────────────────────────────

const fail = (msg: string): never => {
  throw new Error(`[ops] ${msg}`);
};

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const assertBox = (box: Box, where: string): void => {
  if (
    box === null ||
    typeof box !== 'object' ||
    !isFiniteNum(box.x) ||
    !isFiniteNum(box.y) ||
    !isFiniteNum(box.w) ||
    !isFiniteNum(box.h)
  ) {
    fail(`${where}: box 必须是四个有限数字 {x,y,w,h}，实际收到 ${JSON.stringify(box)}`);
  }
  if (box.w < 1 || box.h < 1) {
    fail(`${where}: 盒子宽高下限为 1，实际收到 w=${box.w} h=${box.h}`);
  }
};

/**
 * 表格不变量（见 types.ts 备注 3、项目方案 7 的表格一行）：
 * - cells.length === rows * cols（行优先）
 * - colWidths.length === cols
 * - rowHeights.length === rows
 */
const assertTable = (n: TableNode, where: string): void => {
  if (!Number.isInteger(n.rows) || n.rows < 1) {
    fail(`${where}: 表格 rows 必须是 >= 1 的整数，实际 ${String(n.rows)}`);
  }
  if (!Number.isInteger(n.cols) || n.cols < 1) {
    fail(`${where}: 表格 cols 必须是 >= 1 的整数，实际 ${String(n.cols)}`);
  }
  const expected = n.rows * n.cols;
  if (!Array.isArray(n.cells) || n.cells.length !== expected) {
    fail(
      `${where}: 表格不变量被破坏，cells.length 必须等于 rows*cols = ${String(n.rows)}*${String(n.cols)} = ${expected}，` +
        `实际 ${Array.isArray(n.cells) ? n.cells.length : String(n.cells)}`,
    );
  }
  if (!Array.isArray(n.colWidths) || n.colWidths.length !== n.cols) {
    fail(
      `${where}: 表格不变量被破坏，colWidths.length 必须等于 cols = ${n.cols}，` +
        `实际 ${Array.isArray(n.colWidths) ? n.colWidths.length : String(n.colWidths)}`,
    );
  }
  if (!Array.isArray(n.rowHeights) || n.rowHeights.length !== n.rows) {
    fail(
      `${where}: 表格不变量被破坏，rowHeights.length 必须等于 rows = ${n.rows}，` +
        `实际 ${Array.isArray(n.rowHeights) ? n.rowHeights.length : String(n.rowHeights)}`,
    );
  }
  // S8-B：span 只能是 >= 1 的整数。越界（超出表外）由 tableCellGrid 夹住，
  // 但 0 / 负数 / NaN 属于写坏了数据，必须当场暴露，不能带进文档。
  for (let i = 0; i < n.cells.length; i += 1) {
    const cell = n.cells[i];
    for (const key of ['rowspan', 'colspan'] as const) {
      const value = cell[key];
      if (value !== undefined && (!Number.isInteger(value) || value < 1)) {
        fail(`${where}: 单元格 ${i} 的 ${key} 必须是 >= 1 的整数，实际 ${String(value)}`);
      }
    }
  }
};

/** 节点不变量总守卫。任何进入模型的节点都必须先过这一关。 */
const assertNode = (n: Node, where: string): void => {
  if (n === null || typeof n !== 'object') {
    fail(`${where}: 节点必须是对象`);
  }
  if (typeof n.id !== 'string' || n.id.length === 0) {
    fail(`${where}: 节点缺少非空 id`);
  }
  if (n.parentId === n.id) {
    fail(`${where}(${n.id}): 节点的 parentId 不能指向自己`);
  }
  assertBox(n.box, `${where}(${n.id})`);
  if (n.opacity !== undefined && (!isFiniteNum(n.opacity) || n.opacity < 0 || n.opacity > 1)) {
    fail(`${where}(${n.id}): opacity 必须在 [0,1]，实际 ${String(n.opacity)}`);
  }
  if (n.rotate !== undefined && !isFiniteNum(n.rotate)) {
    fail(`${where}(${n.id}): rotate 必须是有限数字，实际 ${String(n.rotate)}`);
  }

  switch (n.type) {
    case 'text': {
      if (!Array.isArray(n.runs) || n.runs.length === 0) {
        fail(`${where}(${n.id}): 文本节点 runs 必须是非空数组（空文本也要至少一个 {t:''}）`);
      }
      if (!isFiniteNum(n.style.size) || n.style.size <= 0) {
        fail(`${where}(${n.id}): 文本节点 style.size 必须 > 0，实际 ${String(n.style.size)}`);
      }
      if (!isFiniteNum(n.style.lineHeight) || n.style.lineHeight <= 0) {
        fail(`${where}(${n.id}): 文本节点 style.lineHeight 必须是 > 0 的倍数（如 1.4），实际 ${String(n.style.lineHeight)}`);
      }
      if (n.style.align !== 'left' && n.style.align !== 'center' && n.style.align !== 'right') {
        fail(`${where}(${n.id}): 文本节点 style.align 只能是 left/center/right，实际 ${String(n.style.align)}`);
      }
      if (n.style.valign !== 'top' && n.style.valign !== 'middle' && n.style.valign !== 'bottom') {
        fail(`${where}(${n.id}): 文本节点 style.valign 只能是 top/middle/bottom，实际 ${String(n.style.valign)}`);
      }
      break;
    }
    case 'table':
      assertTable(n, `${where}(${n.id})`);
      break;
    case 'group': {
      if (!Array.isArray(n.children)) {
        fail(`${where}(${n.id}): 组合节点 children 必须是数组`);
      }
      if (n.children.some((c) => c === n.id)) {
        fail(`${where}(${n.id}): 组合节点不能把自己作为子节点`);
      }
      break;
    }
    case 'image':
    case 'shape':
    case 'line':
      break;
    default: {
      // 走到这里说明 type 是契约外的值（外部数据 / 手写对象）。n 已被收窄成 never，
      // 所以先还原成 BaseNode 再取字段，只为把错误信息说清楚。
      const alien = n as BaseNode;
      fail(`${where}(${String(alien.id)}): 未知节点类型 ${String(alien.type)}`);
    }
  }
};

/** 盒子归一：断言合法后把宽高夹到下限 1（缩放时可能出现 0 或负数）。 */
const normalizeBox = (box: Box): Box => {
  assertBox({ ...box, w: Math.max(box.w, 1), h: Math.max(box.h, 1) }, 'box');
  return { x: box.x, y: box.y, w: Math.max(box.w, 1), h: Math.max(box.h, 1) };
};

// ─────────────────────────────────────────────────────────────────────────────
// 内部工具
// ─────────────────────────────────────────────────────────────────────────────

const mapNode = (slide: Slide, id: ID, fn: (n: Node) => Node): Slide => {
  let changed = false;
  const nodes = slide.nodes.map((n) => {
    if (n.id !== id) return n;
    const next = fn(n);
    if (next !== n) changed = true;
    return next;
  });
  return changed ? { ...slide, nodes } : slide;
};

/** 组合子节点被删掉后，把 group.children 里已不存在的 id 摘掉。 */
const pruneGroupChildren = (nodes: Node[]): Node[] => {
  const alive = new Set<ID>(nodes.map((n) => n.id));
  let dirty = false;
  const next = nodes.map((n) => {
    if (n.type !== 'group') return n;
    if (n.children.every((c) => alive.has(c))) return n;
    dirty = true;
    return { ...n, children: n.children.filter((c) => alive.has(c)) };
  });
  return dirty ? next : nodes;
};

const touchDoc = (doc: Doc): Doc => ({ ...doc, meta: { ...doc.meta, modified: nowIso() } });

// ─────────────────────────────────────────────────────────────────────────────
// 节点级操作
// ─────────────────────────────────────────────────────────────────────────────

/** 读节点。找不到返回 undefined，不抛错。 */
export const getNode = (slide: Slide, id: ID): Node | undefined =>
  slide.nodes.find((n) => n.id === id);

/** 追加节点到扁平列表末尾。id 冲突直接抛错（不得产生两个同 id 节点）。 */
export const addNode = (slide: Slide, node: Node): Slide => {
  assertNode(node, 'addNode');
  if (slide.nodes.some((n) => n.id === node.id)) {
    fail(`addNode: 节点 id 已存在，不能重复插入: ${node.id}`);
  }
  return { ...slide, nodes: [...slide.nodes, node] };
};

/**
 * v3.6.2 克隆选中节点（含组合子节点），全部换新 id，粘贴到画布时右下偏移 16px。
 * 返回新节点数组（新 id 已建立父子映射）；调用方负责把节点追加进 slide 并返回新 id 供选中。
 */
export const cloneNodes = (slide: Slide, ids: ID[]): Node[] => {
  const idMap = new Map<string, string>();
  const newId = (): string => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  // 展开：选中集 + 所有组合子节点（扁平结构按 parentId 找）
  const wanted = new Set<string>(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of slide.nodes) {
      if (typeof n.parentId === 'string' && wanted.has(n.parentId) && !wanted.has(n.id)) {
        wanted.add(n.id);
        grew = true;
      }
    }
  }
  const out: Node[] = [];
  for (const n of slide.nodes) {
    if (!wanted.has(n.id)) continue;
    const nextId = newId();
    idMap.set(n.id, nextId);
    const copy: Node = {
      ...n,
      id: nextId,
      box: { ...n.box, x: n.box.x + 16, y: n.box.y + 16 },
    };
    if (n.parentId && idMap.has(n.parentId)) {
      (copy as { parentId?: ID | null }).parentId = idMap.get(n.parentId) as ID;
    }
    if (n.type === 'group') {
      (copy as GroupNode).children = (n as GroupNode).children.map((c) => idMap.get(c) as ID).filter((c) => c !== undefined);
    }
    out.push(copy);
  }
  return out;
};

/**
 * 删除节点。
 *
 * 级联规则（项目方案 6.4：组合用扁平 + parentId 存）：
 * 删除一个组合节点时，所有 parentId 指向它的子节点一并删除；
 * 用不动点循环处理多层引用，避免依赖「只允许单层组合」这条 v1 限制。
 * 删除子节点本身时不会反向删除父节点（父节点只是少一个孩子，children 会被同步摘除）。
 */
export const removeNodes = (slide: Slide, ids: ID[]): Slide => {
  if (!Array.isArray(ids) || ids.length === 0) return slide;

  const doomed = new Set<ID>();
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0) doomed.add(id);
  }
  if (doomed.size === 0) return slide;

  let grew = true;
  while (grew) {
    grew = false;
    for (const n of slide.nodes) {
      const parent = n.parentId;
      if (typeof parent === 'string' && doomed.has(parent) && !doomed.has(n.id)) {
        doomed.add(n.id);
        grew = true;
      }
    }
  }

  const kept = slide.nodes.filter((n) => !doomed.has(n.id));
  if (kept.length === slide.nodes.length) return slide;
  return { ...slide, nodes: pruneGroupChildren(kept) };
};

/**
 * 批量相对位移。
 *
 * 只改 `moves` 里列出的节点的 box.x / box.y：
 * - 同一个 id 出现多次时，位移先求和，最终只应用一次；
 * - 不存在的 id 直接忽略（拖拽过程中选择集可能已过期），不抛错；
 * - 不级联移动子节点：组合的框由其自身 box 承载，需要整体移动时请把子 id 一并传进来。
 */
export const moveNodes = (slide: Slide, moves: NodeMove[]): Slide => {
  if (!Array.isArray(moves) || moves.length === 0) return slide;

  const delta = new Map<ID, NodeMove>();
  for (const m of moves) {
    if (!m || typeof m.id !== 'string' || m.id.length === 0) continue;
    if (!isFiniteNum(m.dx) || !isFiniteNum(m.dy)) {
      fail(`moveNodes: 位移必须是有限数字，收到 id=${m.id} dx=${String(m.dx)} dy=${String(m.dy)}`);
    }
    const prev = delta.get(m.id);
    delta.set(m.id, prev ? { id: m.id, dx: prev.dx + m.dx, dy: prev.dy + m.dy } : { id: m.id, dx: m.dx, dy: m.dy });
  }
  if (delta.size === 0) return slide;

  let changed = false;
  const nodes = slide.nodes.map((n) => {
    const d = delta.get(n.id);
    if (!d || (d.dx === 0 && d.dy === 0)) return n;
    changed = true;
    return { ...n, box: { ...n.box, x: n.box.x + d.dx, y: n.box.y + d.dy } };
  });
  return changed ? { ...slide, nodes } : slide;
};

/** 直接设置盒子（属性面板输入、缩放手柄落点）。宽高会被夹到下限 1。 */
export const setNodeBox = (slide: Slide, id: ID, box: Box): Slide => {
  const next = normalizeBox(box);
  return mapNode(slide, id, (n) => ({ ...n, box: next }));
};

/**
 * 局部更新节点。
 *
 * - `box` 走归一（宽高下限 1）；
 * - 文本节点的 `style` 与既有样式浅合并，调用方可以只给 `{ size: 32 }`；
 * - 合并结果必须重新通过 assertNode，表格不变量在每次写入时都会再校验一次；
 * - id 与 type 不可改：即使 patch 里塞了也会被入参覆盖回去。
 */
export const updateNode = (slide: Slide, id: ID, patch: NodePatch): Slide => {
  const target = getNode(slide, id);
  if (!target) return slide;

  let merged = { ...target, ...patch, id: target.id, type: target.type } as Node;

  if (patch.box !== undefined) {
    merged = { ...merged, box: normalizeBox(patch.box) } as Node;
  }
  if (target.type === 'text' && patch.style !== undefined) {
    merged = { ...merged, style: { ...target.style, ...patch.style } } as Node;
  }

  assertNode(merged, 'updateNode');
  return mapNode(slide, id, () => merged);
};

// ─────────────────────────────────────────────────────────────────────────────
// 页面级操作
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 新增一页。
 * - 给了 afterId 且存在：插在它后面；
 * - 没给 / 找不到：追加到末尾。
 */
export const addSlide = (doc: Doc, afterId?: ID): Doc => {
  const slide = createSlide();
  const index = afterId === undefined ? -1 : doc.slides.findIndex((s) => s.id === afterId);
  const slides =
    index < 0
      ? [...doc.slides, slide]
      : [...doc.slides.slice(0, index + 1), slide, ...doc.slides.slice(index + 1)];
  return touchDoc({ ...doc, slides });
};

/**
 * 删除一页。
 * 不变量：文档至少保留 1 页，删最后一页直接抛错（项目方案不是「可以变空的画布」）。
 * id 不存在时原样返回（双击 / 重复派发不报错）。
 */
export const removeSlide = (doc: Doc, id: ID): Doc => {
  const index = doc.slides.findIndex((s) => s.id === id);
  if (index < 0) return doc;
  if (doc.slides.length <= 1) {
    fail('removeSlide: 至少保留 1 页，不能删除文档的最后一个页面');
  }
  const slides = doc.slides.filter((s) => s.id !== id);
  return touchDoc({ ...doc, slides });
};

/**
 * 页面重排：把 `slideId` 移到 `toIndex`（移动**完成后**的下标，0 基）。
 *
 * 语义说清楚，否则很容易实现成「差一位」：
 * - `toIndex` 是最终下标，不是「插到谁前面」的原始下标；
 * - 越界夹到 [0, slides.length - 1]；
 * - 下标与当前位置相同、id 不存在、下标不是有限数字时**原样返回**（引用不变，
 *   上层用 `!==` 判断「没有变化」，于是不会白进一次撤销栈）。
 */
export const moveSlide = (doc: Doc, slideId: ID, toIndex: number): Doc => {
  const from = doc.slides.findIndex((s) => s.id === slideId);
  if (from < 0) return doc;
  if (!isFiniteNum(toIndex)) return doc;

  const last = doc.slides.length - 1;
  const raw = Math.trunc(toIndex);
  const to = raw < 0 ? 0 : raw > last ? last : raw;
  if (to === from) return doc;

  const slides = doc.slides.slice();
  const [moved] = slides.splice(from, 1);
  slides.splice(to, 0, moved);
  return touchDoc({ ...doc, slides });
};

// ─────────────────────────────────────────────────────────────────────────────
// 层级
// ─────────────────────────────────────────────────────────────────────────────

/** 层级调整方向。数组顺序即绘制顺序：越靠后越在上层。 */
export type ZMove = 'forward' | 'backward' | 'front' | 'back';

/**
 * 调整节点层级（改的是 nodes 数组顺序，节点本身不带层级字段）。
 *
 * - forward / backward：与相邻的一个节点交换，已在端点时原样返回；
 * - front / back：整块移动到末尾 / 开头（多选时保持彼此的相对顺序）；
 * - id 不存在时原样返回。
 */
export const reorderNode = (slide: Slide, id: ID, dir: ZMove): Slide => {
  const from = slide.nodes.findIndex((n) => n.id === id);
  if (from < 0) return slide;

  const nodes = slide.nodes.slice();
  const last = nodes.length - 1;

  if (dir === 'forward') {
    if (from === last) return slide;
    [nodes[from], nodes[from + 1]] = [nodes[from + 1], nodes[from]];
  } else if (dir === 'backward') {
    if (from === 0) return slide;
    [nodes[from], nodes[from - 1]] = [nodes[from - 1], nodes[from]];
  } else {
    const [moved] = nodes.splice(from, 1);
    if (dir === 'front') nodes.push(moved);
    else nodes.unshift(moved);
  }

  return { ...slide, nodes };
};

/**
 * GAP2B-P2：层级面板按钮方向。面板倒序显示（z 高的在上），所以 up = 往绘制顺序后端走。
 */
export type LayerMove = 'up' | 'down' | 'top' | 'bottom';

/**
 * GAP2B-P2：只在**顶层节点**之间调整顺序。
 *
 * 与 reorderNode 的差别：reorderNode 在完整扁平数组上交换，相邻位可能是某个组合的子节点；
 * 本函数把顶层节点抽成子序列来重排，再回填到原来的顶层槽位，子节点在数组中的位置保持不变。
 * 已在端点 / id 不是顶层节点时原样返回（引用不变 → 上层据此不进撤销栈）。
 */
export const moveLayer = (slide: Slide, id: ID, dir: LayerMove): Slide => {
  const tops = slide.nodes.filter(isTopLevel);
  const at = tops.findIndex((n) => n.id === id);
  if (at < 0) return slide;

  let to = at;
  if (dir === 'up') to = Math.min(at + 1, tops.length - 1);
  else if (dir === 'down') to = Math.max(at - 1, 0);
  else if (dir === 'top') to = tops.length - 1;
  else if (dir === 'bottom') to = 0;
  if (to === at) return slide;

  const order = tops.slice();
  const [moved] = order.splice(at, 1);
  order.splice(to, 0, moved);

  const queue = order.slice();
  let changed = false;
  const nodes = slide.nodes.map((n) => {
    if (!isTopLevel(n)) return n;
    const next = queue.shift();
    if (!next || next.id === n.id) return n;
    changed = true;
    return next;
  });
  return changed ? { ...slide, nodes } : slide;
};

// ─────────────────────────────────────────────────────────────────────────────
// 组合（扁平结构：子节点 parentId 指向组合，组合 children 列出子 id）
// ─────────────────────────────────────────────────────────────────────────────

/** 顶层节点判定：parentId 未定义 / 为 null / 空串都算顶层。 */
const isTopLevel = (n: Node): boolean => typeof n.parentId !== 'string' || n.parentId.length === 0;

/** 最小外接矩形。子节点全部重合时宽高取 1，避免违反 box 的下限不变量。 */
const bboxOf = (nodes: Node[]): Box | null => {
  if (nodes.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.box.x);
    y0 = Math.min(y0, n.box.y);
    x1 = Math.max(x1, n.box.x + n.box.w);
    y1 = Math.max(y1, n.box.y + n.box.h);
  }
  return { x: x0, y: y0, w: Math.max(x1 - x0, 1), h: Math.max(y1 - y0, 1) };
};

/**
 * 选中集里真正可以参与编组的 id：
 * - 必须存在；
 * - 必须是顶层节点（已在别的组合里就不能再编）；
 * - 不能是组合自己（v1 只允许单层，不做组合套组合）。
 */
/**
 * 可编组的 id：顶层节点，或**另一个顶层组合**（v3.1.1 支持嵌套组合）。
 * 组合本身不许跟自己的后代一起编组（会形成环），后代也不能被单独编组。
 */
export const groupableIds = (slide: Slide, ids: ID[]): ID[] => {
  if (!Array.isArray(ids)) return [];
  const out: ID[] = [];
  const descendantOf = (nodeId: ID, maybeAncestor: ID): boolean => {
    let cur: Node | undefined = slide.nodes.find((n) => n.id === nodeId);
    const seen = new Set<ID>();
    while (cur && typeof cur.parentId === 'string' && cur.parentId.length > 0 && !seen.has(cur.parentId)) {
      if (cur.parentId === maybeAncestor) return true;
      seen.add(cur.parentId);
      cur = slide.nodes.find((n) => n.id === cur!.parentId);
    }
    return false;
  };
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0 || out.includes(id)) continue;
    const node = slide.nodes.find((n) => n.id === id);
    if (!node) continue;
    // 组内后代不单独编组；顶层节点与顶层组合都可以。
    if (!isTopLevel(node)) continue;
    // 若同时选了某组合和它的后代，跳过后代（后代已被组合覆盖）。
    if (out.some((picked) => descendantOf(id, picked))) continue;
    out.push(id);
  }
  // 二次过滤：若先选了后代再选祖先，移除后代。
  const final = out.filter((id) => !out.some((other) =>
    other !== id && slide.nodes.find((n) => n.id === other)?.type === 'group' && descendantOf(id, other),
  ));
  return final;
};

/**
 * 编组：把 `ids` 里的顶层节点收进 `group`。
 *
 * - `group.box` 在这里现算成子节点最小外接矩形（任务书 A3），调用方传进来的 box 会被覆盖；
 * - 子节点的 box 保持画布坐标不变，只写 parentId（任务书：“不要转成相对坐标”）；
 * - 组合节点追加到 nodes 末尾，保证它画在子节点之上；
 * - 可用子节点少于 2 个时原样返回（不产生只有一个孩子的组合）。
 */
export const groupNodes = (slide: Slide, group: GroupNode, ids: ID[]): Slide => {
  const picked = groupableIds(slide, ids);
  if (picked.length < 2) return slide;

  const members = slide.nodes.filter((n) => picked.includes(n.id));
  const box = bboxOf(members);
  if (box === null) return slide;

  const node: GroupNode = { ...group, box, children: picked };
  assertNode(node, 'groupNodes');

  const nodes: Node[] = slide.nodes.map((n) =>
    picked.includes(n.id) ? ({ ...n, parentId: node.id } as Node) : n,
  );
  nodes.push(node);
  return { ...slide, nodes };
};

/**
 * 解组：把子节点的 parentId 清成 null，并删掉组合节点本身。
 * 子节点在 nodes 数组里的相对顺序不变（层级不动）。
 * `groupId` 不是组合时原样返回。
 */
export const ungroupNode = (slide: Slide, groupId: ID): Slide => {
  const group = slide.nodes.find((n) => n.id === groupId);
  if (!group || group.type !== 'group') return slide;

  const kids = new Set<ID>(group.children);
  const nodes: Node[] = [];
  for (const n of slide.nodes) {
    if (n.id === groupId) continue;
    if (kids.has(n.id) && n.parentId === groupId) {
      nodes.push({ ...n, parentId: null } as Node);
    } else {
      nodes.push(n);
    }
  }
  if (nodes.length === slide.nodes.length) return slide;
  return { ...slide, nodes };
};

// ─────────────────────────────────────────────────────────────────────────────
// 表格
//
// 每次改行列都必须同步维护 cells / colWidths / rowHeights 三个数组，
// 否则 assertTable() 会抛错（这是故意的：宁可当场崩，也不要写进一份坏文档）。
// ─────────────────────────────────────────────────────────────────────────────

/** 单元格可改字段。rowspan / colspan 属于 S5 的合并单元格，这里不给入口。 */
export type TableCellPatch = Partial<Pick<TableCell, 't' | 'align' | 'valign' | 'bold' | 'fill' | 'formula'>>;

/** 表格单元格目标：`'all'` 表示全表，数字数组表示按下标挑选。 */
export type TableCellTarget = number[] | 'all';

const clampIndex = (v: number, min: number, max: number): number => {
  if (!isFiniteNum(v)) return max;
  const i = Math.trunc(v);
  if (i < min) return min;
  if (i > max) return max;
  return i;
};

const asTable = (slide: Slide, id: ID): TableNode | undefined => {
  const node = getNode(slide, id);
  return node && node.type === 'table' ? node : undefined;
};

/** 写回一张校验过的表格。 */
const writeTable = (slide: Slide, id: ID, next: TableNode, where: string): Slide => {
  assertTable(next, where);
  assertBox(next.box, `${where}(${id}).box`);
  return mapNode(slide, id, () => next);
};

/** 去掉一格上的 span（保留文字 / 对齐 / 粗体）。 */
const stripCellSpan = (cell: TableCell): TableCell => {
  if (cell.rowspan === undefined && cell.colspan === undefined) return cell;
  const next: TableCell = { t: cell.t };
  if (cell.align !== undefined) next.align = cell.align;
  if (cell.valign !== undefined) next.valign = cell.valign;
  if (cell.bold !== undefined) next.bold = cell.bold;
  return next;
};

/**
 * 把整张表的 span 全部拆回 1×1。
 *
 * S8-B 的规则（任务书 3.4）：增删行列之前先把 span 拆掉再增删。
 * 「按位置智能调整 span」复杂度高、边界多，本轮不做——先把破坏不变量的入口堵死。
 */
const stripSpans = (n: TableNode): TableNode => {
  if (n.cells.every((c) => c.rowspan === undefined && c.colspan === undefined)) return n;
  return { ...n, cells: n.cells.map(stripCellSpan) };
};

/**
 * 加一行。`at` 是插入位置（0..rows），省略则加到末尾。
 * 新行高固定取 DEFAULT_TABLE_ROW_H，box.h 同步增高同样的值。
 *
 * S8-B：增删行列前先把所有 span 拆回 1×1（任务书 3.4 定下的简单规则），
 * 否则按行优先下标搬运会破坏「cells.length === rows*cols」与覆盖关系。
 */
export const tableAddRow = (slide: Slide, id: ID, at?: number): Slide => {
  const raw = asTable(slide, id);
  if (!raw) return slide;
  const n = stripSpans(raw);
  const index = clampIndex(at === undefined ? n.rows : at, 0, n.rows);

  const cells: TableCell[] = [];
  for (let r = 0; r < n.rows + 1; r += 1) {
    if (r === index) {
      for (let c = 0; c < n.cols; c += 1) cells.push({ t: '' });
    } else {
      const src = r < index ? r : r - 1;
      for (let c = 0; c < n.cols; c += 1) cells.push({ ...n.cells[src * n.cols + c] });
    }
  }

  const rowHeights = n.rowHeights.slice();
  rowHeights.splice(index, 0, DEFAULT_TABLE_ROW_H);

  return writeTable(
    slide,
    id,
    {
      ...n,
      rows: n.rows + 1,
      cells,
      rowHeights,
      box: { ...n.box, h: n.box.h + DEFAULT_TABLE_ROW_H },
    },
    'tableAddRow',
  );
};

/** 删一行。`at` 省略则删最后一行；只剩一行时不动作（assertTable 要求 rows >= 1）。同样先拆 span。 */
export const tableRemoveRow = (slide: Slide, id: ID, at?: number): Slide => {
  const raw = asTable(slide, id);
  if (!raw || raw.rows <= 1) return slide;
  const n = stripSpans(raw);
  const index = clampIndex(at === undefined ? n.rows - 1 : at, 0, n.rows - 1);

  const cells = n.cells.filter((_, i) => Math.floor(i / n.cols) !== index);
  const rowHeights = n.rowHeights.filter((_, i) => i !== index);
  const lost = n.rowHeights[index];

  return writeTable(
    slide,
    id,
    {
      ...n,
      rows: n.rows - 1,
      cells,
      rowHeights,
      box: { ...n.box, h: Math.max(n.box.h - lost, 1) },
    },
    'tableRemoveRow',
  );
};

/**
 * 加一列。`at` 是插入位置（0..cols），省略则加到末尾。
 * 每行都要插一个空格子（不能只插一次），否则行优先下标会整体错位。
 */
export const tableAddCol = (slide: Slide, id: ID, at?: number): Slide => {
  const raw = asTable(slide, id);
  if (!raw) return slide;
  const n = stripSpans(raw);
  const index = clampIndex(at === undefined ? n.cols : at, 0, n.cols);

  const cells: TableCell[] = [];
  for (let r = 0; r < n.rows; r += 1) {
    for (let c = 0; c < n.cols + 1; c += 1) {
      if (c === index) {
        cells.push({ t: '' });
      } else {
        const src = r * n.cols + (c < index ? c : c - 1);
        cells.push({ ...n.cells[src] });
      }
    }
  }

  const colWidths = n.colWidths.slice();
  colWidths.splice(index, 0, DEFAULT_TABLE_COL_W);

  return writeTable(
    slide,
    id,
    {
      ...n,
      cols: n.cols + 1,
      cells,
      colWidths,
      box: { ...n.box, w: n.box.w + DEFAULT_TABLE_COL_W },
    },
    'tableAddCol',
  );
};

/** 删一列。`at` 省略则删最后一列；只剩一列时不动作。同样先拆 span。 */
export const tableRemoveCol = (slide: Slide, id: ID, at?: number): Slide => {
  const raw = asTable(slide, id);
  if (!raw || raw.cols <= 1) return slide;
  const n = stripSpans(raw);
  const index = clampIndex(at === undefined ? n.cols - 1 : at, 0, n.cols - 1);

  const cells = n.cells.filter((_, i) => i % n.cols !== index);
  const colWidths = n.colWidths.filter((_, i) => i !== index);
  const lost = n.colWidths[index];

  return writeTable(
    slide,
    id,
    {
      ...n,
      cols: n.cols - 1,
      cells,
      colWidths,
      box: { ...n.box, w: Math.max(n.box.w - lost, 1) },
    },
    'tableRemoveCol',
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// 表格缩放（S12-A1）：box 与 colWidths / rowHeights 一起变
// ─────────────────────────────────────────────────────────────────────────────

/** 2 位小数：与 `model/resize.ts` 的 round2 同一精度，避免浮点尾巴进文档。 */
const round2 = (value: number): number => Math.round(value * 100) / 100;

export interface TableScaledParts {
  /** 归一后的新盒子（宽高下限 1）。 */
  box: Box;
  colWidths: number[];
  rowHeights: number[];
}

/**
 * 把一个列表按 `total` 等比缩放，保证**缩放后的和正好等于 total**。
 *
 * 为什么不是简单的「每项 × total / box.w」：
 * 1. 历史文档里 `sum(colWidths)` 与 `box.w` 可能已经漂移（BACKLOG T6），拿 box.w 当分母
 *    会让误差越滚越大；这里拿**列表自己的和**当分母，缩完必然自洽。
 * 2. 逐项四舍五入会有累积误差，所以最后一项用「总额 − 前面各项之和」反算，
 *    这样 `sum === total` 精确成立（误差只来自 2 位小数舍入，≤ 0.005）。
 * 3. 每项下限 1（`colWidths` / `rowHeights` 的下限与 assertTable 的语义一致）。
 */
const scaleList = (list: number[], total: number): number[] => {
  const sum = list.reduce((acc, v) => acc + v, 0);
  if (sum <= 0 || list.length === 0) return list.slice();
  const k = total / sum;
  const out: number[] = [];
  let used = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (i === list.length - 1) {
      out.push(Math.max(1, round2(total - used)));
      break;
    }
    const v = Math.max(1, round2(list[i] * k));
    out.push(v);
    used = round2(used + v);
  }
  return out;
};

/**
 * 表格缩放的**唯一算法**：给定新盒子，算出新的 colWidths / rowHeights。
 *
 * 预览（拖手柄时的 `ResizeDrag.box`）与提交都用这一个盒子和这一份算法，
 * 所以不会出现「松手后跳一下」。`tableScaleTo` 与本函数共用它，不存在第二套实现。
 */
export const tableScaledParts = (n: TableNode, box: Box): TableScaledParts => {
  const next = normalizeBox(box);
  return {
    box: next,
    colWidths: scaleList(n.colWidths, next.w),
    rowHeights: scaleList(n.rowHeights, next.h),
  };
};

/**
 * 表格缩放：把 `box` 设成新值，同时按比例缩放 `colWidths` / `rowHeights`（S12-A1）。
 *
 * 不变量：缩放后 `sum(colWidths) === box.w`、`sum(rowHeights) === box.h`（±0.01 的 2 位小数舍入）。
 * 不是表格、或算完与原来完全一致时**原样返回入参**（引用不变，上层据此判断「没有变化」）。
 */
export const tableScaleTo = (slide: Slide, id: ID, box: Box): Slide => {
  const n = asTable(slide, id);
  if (!n) return slide;

  const parts = tableScaledParts(n, box);
  const sameBox =
    parts.box.x === n.box.x && parts.box.y === n.box.y && parts.box.w === n.box.w && parts.box.h === n.box.h;
  const sameCols =
    parts.colWidths.length === n.colWidths.length && parts.colWidths.every((v, i) => v === n.colWidths[i]);
  const sameRows =
    parts.rowHeights.length === n.rowHeights.length && parts.rowHeights.every((v, i) => v === n.rowHeights[i]);
  if (sameBox && sameCols && sameRows) return slide;

  return writeTable(
    slide,
    id,
    { ...n, box: parts.box, colWidths: parts.colWidths, rowHeights: parts.rowHeights },
    'tableScaleTo',
  );
};

/**
 * 批量改单元格。`target` 为 `'all'` 时作用于全表（对齐 / 字号这类“整表设置”），
 * 为数字数组时只改命中的下标。越界下标直接忽略；一个都没命中时原样返回。
 */
export const updateTableCells = (
  slide: Slide,
  id: ID,
  target: TableCellTarget,
  patch: TableCellPatch,
): Slide => {
  const n = asTable(slide, id);
  if (!n) return slide;

  const wanted = target === 'all' ? null : new Set(target.filter((i) => Number.isInteger(i) && i >= 0 && i < n.cells.length));
  if (wanted !== null && wanted.size === 0) return slide;

  let changed = false;
  const cells = n.cells.map((cell, i) => {
    if (wanted !== null && !wanted.has(i)) return cell;
    changed = true;
    const next: TableCell = { ...cell };
    if (patch.t !== undefined) next.t = patch.t;
    if (patch.align !== undefined) next.align = patch.align;
    if (patch.valign !== undefined) next.valign = patch.valign;
    if (patch.bold !== undefined) next.bold = patch.bold;
    if (patch.fill !== undefined) {
      if (patch.fill === '') delete next.fill;
      else next.fill = patch.fill;
    }
    // v3.14.0：空串表示清除公式
    if (patch.formula !== undefined) {
      if (patch.formula === '') delete next.formula;
      else next.formula = patch.formula;
    }
    return next;
  });
  if (!changed) return slide;

  return writeTable(slide, id, { ...n, cells }, 'updateTableCells');
};

// ─────────────────────────────────────────────────────────────────────────────
// 合并单元格（S8-B）
//
// 数据表示（任务书 3.1）：**不加任何字段**。`TableCell.rowspan / colspan` 是契约里
// 早就预留的，覆盖关系靠「从 (0,0) 按行扫描 + span 推导」算出来，不落任何 covered 标记：
// 扁平数组长度恒为 rows * cols，assertTable 的不变量一个都没变。
// ─────────────────────────────────────────────────────────────────────────────

/** 矩形单元格区域（行列下标都是 0 基，含端点）。 */
export interface CellRange {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

/** 一个「主格」：它的 index，以及它占据的行列与跨度。 */
export interface TableCellSlot {
  index: number;
  r: number;
  c: number;
  rowspan: number;
  colspan: number;
}

/** 由扁平数组推导出来的二维关系。 */
export interface TableCellGrid {
  /** 所有主格（覆盖别人或被覆盖的都不算），按行优先顺序。 */
  slots: TableCellSlot[];
  /** 长度 = rows*cols：这一格是否被别的主格覆盖。 */
  covered: boolean[];
  /** 长度 = rows*cols：这一格的「归属主格」下标（主格指向自己）。 */
  ownerAt: number[];
}

/** span 归一：未定义 / 非法 / 越界都收敛到 [1, max]。 */
const spanOf = (value: number | undefined, max: number): number => {
  if (value === undefined || !isFiniteNum(value)) return 1;
  const v = Math.trunc(value);
  if (v < 1) return 1;
  return v > max ? max : v;
};

/**
 * 从 (0,0) 按行扫描推导覆盖关系（任务书 3.1 的算法）：
 * 已被前面某个主格覆盖 → 跳过；否则它是一个主格，占据 rowspan × colspan，
 * 把这块区域内除自己以外的格子标成「已覆盖」。
 *
 * 纯函数、无 DOM：渲染（NodeView / renderHTML）、命中测试（Canvas）、
 * 合并校验（ops）三处共用同一份推导，不会各算各的。
 */
export const tableCellGrid = (n: TableNode): TableCellGrid => {
  const total = n.rows * n.cols;
  const covered = new Array<boolean>(total).fill(false);
  const ownerAt = new Array<number>(total).fill(-1);
  const slots: TableCellSlot[] = [];

  for (let r = 0; r < n.rows; r += 1) {
    for (let c = 0; c < n.cols; c += 1) {
      const index = r * n.cols + c;
      if (covered[index]) continue;
      const cell = n.cells[index];
      const rowspan = spanOf(cell === undefined ? undefined : cell.rowspan, n.rows - r);
      const colspan = spanOf(cell === undefined ? undefined : cell.colspan, n.cols - c);
      slots.push({ index, r, c, rowspan, colspan });
      ownerAt[index] = index;
      for (let dr = 0; dr < rowspan; dr += 1) {
        for (let dc = 0; dc < colspan; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const j = (r + dr) * n.cols + (c + dc);
          covered[j] = true;
          ownerAt[j] = index;
        }
      }
    }
  }
  return { slots, covered, ownerAt };
};

/** 命中格的「归属主格」下标：点在被覆盖的格上时返回主格（编辑 / 选区都落到主格）。 */
export const tableOwnerIndex = (n: TableNode, index: number): number => {
  if (!Number.isInteger(index) || index < 0 || index >= n.cells.length) return -1;
  const { ownerAt } = tableCellGrid(n);
  return ownerAt[index];
};

export interface NormalizedCellRange {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
  /** 区域高度（行数）。 */
  h: number;
  /** 区域宽度（列数）。 */
  w: number;
  /** 区域里的格子数 = h * w。 */
  count: number;
}

/** 规范化区域：夹到表内、左上 / 右下统一成 min/max。 */
export const normalizeCellRange = (n: TableNode, range: CellRange): NormalizedCellRange => {
  const clampRow = (v: number): number => (isFiniteNum(v) ? Math.min(Math.max(Math.trunc(v), 0), n.rows - 1) : 0);
  const clampCol = (v: number): number => (isFiniteNum(v) ? Math.min(Math.max(Math.trunc(v), 0), n.cols - 1) : 0);
  const a = clampRow(range.r0);
  const b = clampRow(range.r1);
  const c = clampCol(range.c0);
  const d = clampCol(range.c1);
  const r0 = Math.min(a, b);
  const r1 = Math.max(a, b);
  const c0 = Math.min(c, d);
  const c1 = Math.max(c, d);
  const h = r1 - r0 + 1;
  const w = c1 - c0 + 1;
  return { r0, c0, r1, c1, h, w, count: h * w };
};

/** 由锚点格与焦点格（都是扁平下标）算出矩形区域。 */
export const cellRangeOf = (cols: number, anchor: number, focus: number): CellRange => ({
  r0: Math.floor(anchor / cols),
  c0: anchor % cols,
  r1: Math.floor(focus / cols),
  c1: focus % cols,
});

/**
 * 合并前校验。返回 null = 可以合并；返回字符串 = 拒绝原因（直接显示给用户）。
 *
 * B1：必须 ≥ 2 格；B2：区域内只要有一格本身已是合并格（或有格被区域外的主格覆盖）就拒绝。
 * 第二条的后半句是必须的：被覆盖格自己没有 span，但它属于另一个主格，
 * 放它进区域会产生两块互相重叠的覆盖关系。
 */
export const tableMergeBlockReason = (n: TableNode, range: CellRange): string | null => {
  const rect = normalizeCellRange(n, range);
  if (rect.count < 2) return '请选择至少 2 个单元格再合并';
  const grid = tableCellGrid(n);
  for (let r = rect.r0; r <= rect.r1; r += 1) {
    for (let c = rect.c0; c <= rect.c1; c += 1) {
      const index = r * n.cols + c;
      if (grid.covered[index]) return '请先拆分区域内已有的合并';
      const slot = grid.slots.find((s) => s.index === index);
      if (slot !== undefined && (slot.rowspan > 1 || slot.colspan > 1)) return '请先拆分区域内已有的合并';
    }
  }
  return null;
};

/**
 * 合并：左上角格变成主格（rowspan / colspan = 区域高宽），其余格 `t: ''`（任务书 B3）。
 * 参数非法或被拒绝时**原样返回入参**（引用不变，上层据此判断「没有变化」）。
 */
export const mergeCells = (slide: Slide, id: ID, range: CellRange): Slide => {
  const n = asTable(slide, id);
  if (!n) return slide;
  if (tableMergeBlockReason(n, range) !== null) return slide;

  const rect = normalizeCellRange(n, range);
  const cells = n.cells.slice();
  const main = rect.r0 * n.cols + rect.c0;
  cells[main] = { ...cells[main], rowspan: rect.h, colspan: rect.w };
  for (let r = rect.r0; r <= rect.r1; r += 1) {
    for (let c = rect.c0; c <= rect.c1; c += 1) {
      const index = r * n.cols + c;
      if (index === main) continue;
      cells[index] = { t: '' };
    }
  }
  return writeTable(slide, id, { ...n, cells }, 'mergeCells');
};

/**
 * 拆分：把主格的 rowspan / colspan 归 1，被覆盖的格恢复成空格（内容不恢复，任务书 B4）。
 *
 * 只对「这一格本身是主格且有 span」有效；点到被覆盖的格时，调用方应先用
 * tableOwnerIndex() 换成主格下标。
 */
export const splitCell = (slide: Slide, id: ID, index: number): Slide => {
  const n = asTable(slide, id);
  if (!n) return slide;
  if (!Number.isInteger(index) || index < 0 || index >= n.cells.length) return slide;

  const grid = tableCellGrid(n);
  if (grid.ownerAt[index] !== index) return slide;
  const cell = n.cells[index];
  if (cell.rowspan === undefined && cell.colspan === undefined) return slide;

  const cells = n.cells.slice();
  cells[index] = stripCellSpan(cell);
  return writeTable(slide, id, { ...n, cells }, 'splitCell');
};;

// ─────────────────────────────────────────────────────────────────────────────
// 整页节点替换（S9-P2：套用模板）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 用一个全新的节点列表替换当前页的内容（套用模板走这条）。
 *
 * 只替换 `nodes`：`slide.id` 与 `slide.bg` 原样保留 —— 套用模板是「换这一页的内容」，
 * 不是新建页（任务书 3.2）。
 *
 * 三道守卫（宁可当场抛错，也不要把坏数据写进文档）：
 * - 每个节点都过 assertNode（box / 表格不变量 / span 合法性）；
 * - id 不得重复；
 * - parentId 必须指向本次列表里存在的节点（模板产出的都是顶层节点，不带 parentId）。
 *
 * 内容没变（长度相同且逐个引用相同）时原样返回入参：上层据此判断「没有变化」，不白进撤销栈。
 */
export const setSlideNodes = (slide: Slide, nodes: Node[]): Slide => {
  if (!Array.isArray(nodes)) fail('setSlideNodes: nodes 必须是数组');

  const seen = new Set<ID>();
  for (const node of nodes) {
    assertNode(node, 'setSlideNodes');
    if (seen.has(node.id)) fail(`setSlideNodes: 节点 id 重复: ${node.id}`);
    seen.add(node.id);
  }
  for (const node of nodes) {
    const parent = node.parentId;
    if (typeof parent === 'string' && parent.length > 0 && !seen.has(parent)) {
      fail(`setSlideNodes: 节点 ${node.id} 的 parentId 指向不存在的节点 ${parent}`);
    }
  }

  if (nodes.length === slide.nodes.length && nodes.every((node, i) => node === slide.nodes[i])) return slide;
  return { ...slide, nodes: nodes.slice() };
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP2-P1：多选对齐 / 等距分布
//
// 与 CSS 完全无关：直接改 node.box 的绝对坐标，写入的每一组 x/y 都是文档坐标，
// 因此任何环境（编辑器 / 导出 HTML / PPTX / 打印）看到的都是同一份布局。
// 对齐基准是选中集的最小外接矩形；等距按中心点排序、首尾中心不动、中间均分。
// ─────────────────────────────────────────────────────────────────────────────

/** 对齐 / 分布方式，与 Inspector 按钮的 data-align 字面量一一对应。 */
export type AlignMode =
  | 'left'
  | 'center-h'
  | 'right'
  | 'top'
  | 'center-v'
  | 'bottom'
  | 'dist-h'
  | 'dist-v';

const H_ALIGN = new Set<AlignMode>(['left', 'center-h', 'right']);
const V_ALIGN = new Set<AlignMode>(['top', 'center-v', 'bottom']);

const centerX = (n: Node): number => n.box.x + n.box.w / 2;
const centerY = (n: Node): number => n.box.y + n.box.h / 2;

/**
 * 对选中集做一次对齐或等距分布。
 *
 * - ids 去重后必须有 ≥2 个在页面上存在的节点，否则原样返回（引用不变）；
 * - left/center-h/right 用包围盒的横向边界，top/center-v/bottom 用纵向边界；
 * - dist-h/dist-v 按中心点排序，首尾中心保持原位，其余均分在首尾之间；
 * - 只改 x / y，不改 w / h，不动 rotate / parentId，不级联子节点。
 */
export const alignNodes = (slide: Slide, ids: ID[], mode: AlignMode): Slide => {
  if (!Array.isArray(ids) || ids.length < 2) return slide;

  const selected: Node[] = [];
  const seen = new Set<ID>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const node = getNode(slide, id);
    if (node) {
      selected.push(node);
      seen.add(id);
    }
  }
  if (selected.length < 2) return slide;

  const nextBoxes = new Map<ID, Box>();

  if (mode === 'dist-h' || mode === 'dist-v') {
    const vertical = mode === 'dist-v';
    const sorted = selected.slice().sort((a, b) =>
      vertical ? centerY(a) - centerY(b) || centerX(a) - centerX(b) : centerX(a) - centerX(b) || centerY(a) - centerY(b),
    );
    const center = vertical ? centerY : centerX;
    const first = center(sorted[0]);
    const last = center(sorted[sorted.length - 1]);
    const step = (last - first) / (sorted.length - 1);
    sorted.forEach((n, i) => {
      const c = first + step * i;
      nextBoxes.set(n.id, vertical ? { ...n.box, y: c - n.box.h / 2 } : { ...n.box, x: c - n.box.w / 2 });
    });
  } else {
    const bounds = bboxOf(selected);
    if (bounds === null) return slide;
    if (H_ALIGN.has(mode)) {
      for (const n of selected) {
        const x =
          mode === 'left'
            ? bounds.x
            : mode === 'right'
              ? bounds.x + bounds.w - n.box.w
              : bounds.x + (bounds.w - n.box.w) / 2;
        nextBoxes.set(n.id, { ...n.box, x });
      }
    } else if (V_ALIGN.has(mode)) {
      for (const n of selected) {
        const y =
          mode === 'top'
            ? bounds.y
            : mode === 'bottom'
              ? bounds.y + bounds.h - n.box.h
              : bounds.y + (bounds.h - n.box.h) / 2;
        nextBoxes.set(n.id, { ...n.box, y });
      }
    } else {
      return slide;
    }
  }

  let changed = false;
  const nodes = slide.nodes.map((n) => {
    const next = nextBoxes.get(n.id);
    if (!next) return n;
    if (next.x === n.box.x && next.y === n.box.y) return n;
    changed = true;
    return { ...n, box: next };
  });
  return changed ? { ...slide, nodes } : slide;
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP2-P2：格式刷（取源样式 → 刷到同类型目标）
//
// 快照只含「外观字段」，绝不含 id / type / box / 内容 / 几何。
// 目标是不同类型时直接忽略：格式刷跨类型会写坏运行时不变量，宁可什么也不做。
// ─────────────────────────────────────────────────────────────────────────────

/** 一种节点类型对应的一份外观快照；kind 同时充当类型兼容校验的钥匙。 */
export type StyleSnapshot =
  | { kind: 'text'; style: TextNode['style'] }
  | { kind: 'shape'; fill: string; stroke?: string; strokeWidth?: number; radius?: number }
  | { kind: 'line'; stroke: string; strokeWidth: number; arrow: boolean }
  | { kind: 'image'; radius?: number }
  | { kind: 'table'; borderColor: string; borderWidth: number; fontSize: number };

/** 从源节点取外观快照。组合没有可刷的外观，返回 null。 */
export const captureStyle = (node: Node): StyleSnapshot | null => {
  switch (node.type) {
    case 'text':
      return { kind: 'text', style: { ...node.style } };
    case 'shape': {
      const snap: StyleSnapshot = { kind: 'shape', fill: node.fill };
      if (node.stroke !== undefined) snap.stroke = node.stroke;
      if (node.strokeWidth !== undefined) snap.strokeWidth = node.strokeWidth;
      if (node.radius !== undefined) snap.radius = node.radius;
      return snap;
    }
    case 'line':
      return { kind: 'line', stroke: node.stroke, strokeWidth: node.strokeWidth, arrow: node.arrow };
    case 'image': {
      const snap: StyleSnapshot = { kind: 'image' };
      if (node.radius !== undefined) snap.radius = node.radius;
      return snap;
    }
    case 'table':
      return {
        kind: 'table',
        borderColor: node.borderColor,
        borderWidth: node.borderWidth,
        fontSize: node.fontSize,
      };
    case 'group':
    default:
      return null;
  }
};

/** 把快照刷到目标节点。类型不兼容 / 目标不存在时原样返回（引用不变）。 */
export const applyStyle = (slide: Slide, id: ID, snap: StyleSnapshot): Slide => {
  const target = getNode(slide, id);
  if (!target || target.type !== snap.kind) return slide;

  let patch: NodePatch;
  switch (snap.kind) {
    case 'text': {
      const text = target as TextNode;
      patch = { style: { ...text.style, ...snap.style } };
      break;
    }
    case 'shape': {
      const patchShape: NodePatch = { fill: snap.fill };
      if (snap.stroke !== undefined) patchShape.stroke = snap.stroke;
      if (snap.strokeWidth !== undefined) patchShape.strokeWidth = snap.strokeWidth;
      if (snap.radius !== undefined) patchShape.radius = snap.radius;
      patch = patchShape;
      break;
    }
    case 'line':
      patch = { stroke: snap.stroke, strokeWidth: snap.strokeWidth, arrow: snap.arrow };
      break;
    case 'image':
      patch = snap.radius === undefined ? {} : { radius: snap.radius };
      break;
    case 'table':
      patch = { borderColor: snap.borderColor, borderWidth: snap.borderWidth, fontSize: snap.fontSize };
      break;
    default:
      return slide;
  }

  if (Object.keys(patch).length === 0) return slide;
  return updateNode(slide, id, patch);
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP2B-P3：批量样式（多选统一改字体颜色 / 字号 / 填充色）
//
// 一次调用只产出一份新 slide，交 applySlide → applyDoc，因此**一步撤销**。
// 兼容性：只改选中集里「有该字段」的节点类型；不兼容类型原样跳过，绝不新建字段。
// chart 节点虽然 types.ts 已声明，但 assertNode 尚未收录 chart（GAP1B 约定），
// 所以这里直接构造新对象，不经过 updateNode/assertNode，避免抛错。
// ─────────────────────────────────────────────────────────────────────────────

export interface BatchStylePatch {
  /** 文字颜色：只写 text.style.color（主题引用可直接写 '@accent'）。 */
  color?: string;
  /** 字号：text.style.size / table.fontSize / chart.fontSize。 */
  size?: number;
  /** 填充主色：shape.fill / chart.color（image 没有 fill 字段，故跳过）。 */
  fill?: string;
  /** v3.23.0：统一圆角（shape / image 的 radius）。 */
  radius?: number;
  /** v3.23.0：统一阴影预设；空串 = 清除阴影。 */
  shadow?: 'sm' | 'md' | 'lg' | '';
}

export const applyBatchStyle = (slide: Slide, ids: ID[], patch: BatchStylePatch): Slide => {
  if (!Array.isArray(ids) || ids.length === 0) return slide;
  const wanted = new Set<ID>(ids);
  const size = patch.size;
  const sizeOk = size !== undefined && Number.isFinite(size) && size > 0;

  let changed = false;
  const nodes = slide.nodes.map((node): Node => {
    if (!wanted.has(node.id)) return node;
    let next: Node = node;

    switch (node.type) {
      case 'text': {
        if (patch.color === undefined && !sizeOk) break;
        const style = { ...node.style };
        if (patch.color !== undefined && style.color !== patch.color) style.color = patch.color;
        if (sizeOk && style.size !== size) style.size = size as number;
        if (style.color === node.style.color && style.size === node.style.size) break;
        next = { ...node, style };
        break;
      }
      case 'table':
        if (sizeOk && node.fontSize !== size) next = { ...node, fontSize: size as number };
        break;
      case 'shape':
        if (patch.fill !== undefined && node.fill !== patch.fill) next = { ...node, fill: patch.fill };
        break;
      case 'chart': {
        let chart = node;
        if (patch.fill !== undefined && chart.color !== patch.fill) chart = { ...chart, color: patch.fill };
        if (sizeOk && chart.fontSize !== size) chart = { ...chart, fontSize: size as number };
        next = chart;
        break;
      }
      case 'line':
      case 'image':
      case 'group':
        break;
      default:
        break;
    }

    // v3.23.0：统一阴影（所有节点类型）与统一圆角（shape / image）
    if (patch.shadow !== undefined) {
      const want = patch.shadow === '' ? undefined : patch.shadow;
      if ((next as Node & { shadow?: string }).shadow !== want) {
        next = { ...next, shadow: want } as Node;
      }
    }
    if (patch.radius !== undefined && (node.type === 'shape' || node.type === 'image')) {
      if ((next as Node & { radius?: number }).radius !== patch.radius) {
        next = { ...next, radius: patch.radius } as Node;
      }
    }

    if (next !== node) changed = true;
    return next;
  });

  return changed ? { ...slide, nodes } : slide;
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP2-P4：文本查找 / 替换
//
// 只处理 TextNode.runs 里的 t（cell 文本不在本轮范围），替换后仍保留该 run 的
// b / i / color。大小写默认不敏感。所有写操作返回整份新 Doc，交 applyDoc 进撤销栈。
// ─────────────────────────────────────────────────────────────────────────────

/** 一处命中：定位到 slide / node / run / run 内偏移。 */
export interface TextMatch {
  slideId: ID;
  nodeId: ID;
  runIndex: number;
  start: number;
  /** 命中文本的长度（等于查询串长度）。 */
  length: number;
}

/**
 * 遍历整份文档的所有文本 run，找出 query 的所有非重叠命中。
 * query 为空时返回空数组（避免匹配到每一格）。
 */
export const findTextMatches = (doc: Doc, query: string, caseSensitive = false): TextMatch[] => {
  if (typeof query !== 'string' || query.length === 0) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const out: TextMatch[] = [];
  for (const slide of doc.slides) {
    for (const node of slide.nodes) {
      if (node.type !== 'text') continue;
      node.runs.forEach((run, runIndex) => {
        const hay = caseSensitive ? run.t : run.t.toLowerCase();
        if (hay.length < needle.length) return;
        let from = 0;
        for (;;) {
          const at = hay.indexOf(needle, from);
          if (at < 0) break;
          out.push({ slideId: slide.id, nodeId: node.id, runIndex, start: at, length: query.length });
          from = at + query.length;
        }
      });
    }
  }
  return out;
};

/**
 * 按给定命中位置替换文本。同一 run 内多处命中时从后往前写，避免偏移漂移。
 * 命中列表为空 / query 无变化时原样返回入参（引用不变，上层据此不进撤销栈）。
 */
export const replaceTextMatches = (doc: Doc, matches: TextMatch[], replacement: string): Doc => {
  if (!Array.isArray(matches) || matches.length === 0) return doc;

  // slideId → nodeId → runIndex → 命中位置列表
  const grouped = new Map<ID, Map<ID, Map<number, Array<{ start: number; length: number }>>>>();
  for (const m of matches) {
    if (typeof m.slideId !== 'string' || typeof m.nodeId !== 'string') continue;
    if (!Number.isInteger(m.runIndex) || m.runIndex < 0 || !Number.isInteger(m.start) || m.start < 0) continue;
    let byNode = grouped.get(m.slideId);
    if (!byNode) {
      byNode = new Map();
      grouped.set(m.slideId, byNode);
    }
    let byRun = byNode.get(m.nodeId);
    if (!byRun) {
      byRun = new Map();
      byNode.set(m.nodeId, byRun);
    }
    const hits = byRun.get(m.runIndex) ?? [];
    hits.push({ start: m.start, length: m.length });
    byRun.set(m.runIndex, hits);
  }
  if (grouped.size === 0) return doc;

  let changed = false;
  const slides = doc.slides.map((slide) => {
    const byNode = grouped.get(slide.id);
    if (!byNode) return slide;
    let slideChanged = false;
    const nodes = slide.nodes.map((node) => {
      const byRun = byNode.get(node.id);
      if (!byRun || node.type !== 'text') return node;
      let nodeChanged = false;
      const runs = node.runs.map((run, index) => {
        const hits = byRun.get(index);
        if (!hits) return run;
        let text = run.t;
        // 从后往前替换，前面的偏移不受影响。
        for (const hit of hits.slice().sort((a, b) => b.start - a.start)) {
          if (hit.start < 0 || hit.start + hit.length > text.length) continue;
          text = text.slice(0, hit.start) + replacement + text.slice(hit.start + hit.length);
          nodeChanged = true;
        }
        return text === run.t ? run : { ...run, t: text };
      });
      if (!nodeChanged) return node;
      slideChanged = true;
      return { ...node, runs } as Node;
    });
    if (!slideChanged) return slide;
    changed = true;
    return { ...slide, nodes };
  });

  if (!changed) return doc;
  return touchDoc({ ...doc, slides });
};
