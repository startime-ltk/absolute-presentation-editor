/**
 * 表格单元格编辑态：contentEditable + 非受控写入（与 TextEditor 同一套理由）。
 *
 * 为什么非受控：光标是浏览器内部状态，每次输入都重写 textContent 会让光标跳回行首，
 * 中文输入法下尤其明显。所以只在挂载时写一次内容，之后由浏览器持有，
 * onInput 里把 innerText 回写成 cell.t。
 *
 * 为什么要模块级 store：
 * 单元格编辑的“哪个表的第几格”不属于文档数据（不能写进 TableNode，契约冻结），
 * 又不适合塞进 uiStore（任务书 4 节：uiStore 需要新状态要先报告）。
 * 这里用一个 20 行的外部 store 顶上：Canvas 用它决定渲染哪个格子，
 * Inspector 用它决定「对齐 / 加行删行」作用于哪一格。
 * 两份消费者共享同一个 getSnapshot 值，不会各自持有不同副本。
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react';
import type { ID, TableNode, Theme } from '../model/types';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { alignToFlex, valignToFlex } from './NodeView';

// ─────────────────────────────────────────────────────────────────────────────
// 当前编辑单元格（外部 store）
// ─────────────────────────────────────────────────────────────────────────────

export interface CellFocus {
  /** 表格节点 id。 */
  nodeId: ID;
  /** 单元格下标，行优先（= row * cols + col）。 */
  index: number;
  /**
   * 是否正在编辑。
   * 退出编辑后保留 nodeId/index（`editing: false`）：属性面板要用「刚才编辑过的那个格子」
   * 作为对齐 / 加行删行的作用点（任务书 B4），所以不能一失焦就整条清空。
   */
  editing: boolean;
}

let current: CellFocus | null = null;
const listeners = new Set<() => void>();

const sameFocus = (a: CellFocus | null, b: CellFocus | null): boolean => {
  if (a === null || b === null) return a === b;
  return a.nodeId === b.nodeId && a.index === b.index && a.editing === b.editing;
};

const emit = (): void => {
  for (const fn of Array.from(listeners)) fn();
};

/** 读当前格（非 React 语境也能用）。 */
export const getCellFocus = (): CellFocus | null => current;

/**
 * 设置当前格。传 null 表示彻底忘记（表格没了 / 换页）。
 * 值没变时不通知，避免 Inspector / Canvas 无意义重渲染。
 */
export const setCellFocus = (next: CellFocus | null): void => {
  if (sameFocus(current, next)) return;
  current = next;
  emit();
};

/** 退出编辑但保留“当前格”的记忆。 */
export const clearCellEditing = (): void => {
  if (current === null || !current.editing) return;
  current = { ...current, editing: false };
  emit();
};

const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** React 侧订阅钩子。 */
export const useCellFocus = (): CellFocus | null => useSyncExternalStore(subscribe, getCellFocus, getCellFocus);

// ─────────────────────────────────────────────────────────────────────────────
// 几何：把单元格下标换算成表格内的像素矩形
// ─────────────────────────────────────────────────────────────────────────────

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 单元格在“表格节点本地坐标”里的矩形。下标越界时夹到最后一个合法格。
 *
 * S8-B：合并格（主格）返回的是**整个 span 矩形**，不是它左上角那一格 ——
 * 否则编辑层会缩在合并区域的左上角四分之一里，看起来像坏了。
 */
export const cellRectOf = (node: TableNode, index: number): CellRect => {
  const cols = Math.max(node.cols, 1);
  const rows = Math.max(node.rows, 1);
  const r = Math.min(Math.max(Math.floor(index / cols), 0), rows - 1);
  const c = Math.min(Math.max(index % cols, 0), cols - 1);

  const cell = node.cells[r * cols + c];
  const spanOf = (value: number | undefined, max: number): number => {
    if (value === undefined || !Number.isFinite(value)) return 1;
    const v = Math.trunc(value);
    return v < 1 ? 1 : v > max ? max : v;
  };
  const rowspan = spanOf(cell === undefined ? undefined : cell.rowspan, rows - r);
  const colspan = spanOf(cell === undefined ? undefined : cell.colspan, cols - c);

  let x = 0;
  for (let i = 0; i < c; i += 1) x += node.colWidths[i] ?? 0;
  let y = 0;
  for (let i = 0; i < r; i += 1) y += node.rowHeights[i] ?? 0;

  let w = node.colWidths[c] ?? node.box.w;
  for (let i = 1; i < colspan; i += 1) w += node.colWidths[c + i] ?? 0;
  let h = node.rowHeights[r] ?? node.box.h;
  for (let i = 1; i < rowspan; i += 1) h += node.rowHeights[r + i] ?? 0;

  return { x, y, w, h };
};

/** 点落在表格上的哪个单元格；落在表格外返回 -1。坐标是文档坐标。 */
export const cellIndexAt = (node: TableNode, x: number, y: number): number => {
  const lx = x - node.box.x;
  const ly = y - node.box.y;
  if (lx < 0 || ly < 0 || lx > node.box.w || ly > node.box.h) return -1;

  let col = node.colWidths.length - 1;
  let accX = 0;
  for (let i = 0; i < node.colWidths.length; i += 1) {
    accX += node.colWidths[i];
    if (lx < accX) {
      col = i;
      break;
    }
  }

  let row = node.rowHeights.length - 1;
  let accY = 0;
  for (let i = 0; i < node.rowHeights.length; i += 1) {
    accY += node.rowHeights[i];
    if (ly < accY) {
      row = i;
      break;
    }
  }

  const index = row * node.cols + col;
  return index >= 0 && index < node.cells.length ? index : -1;
};

// ─────────────────────────────────────────────────────────────────────────────
// 编辑层
// ─────────────────────────────────────────────────────────────────────────────

export interface TableCellEditorProps {
  node: TableNode;
  index: number;
  theme: Theme;
  /** 画布缩放：边框 / 光标辅助线按 1/zoom 反算，保证任意缩放下视觉粗细恒定。 */
  zoom: number;
}

export default function TableCellEditor({ node, index, theme, zoom }: TableCellEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  /** 焦点是否已经“坐稳”。坐稳之前收到的 blur 一律忽略，见下面 useEffect 的说明。 */
  const armedRef = useRef(false);
  const setCellText = useDocStore((state) => state.setCellText);
  const stopEdit = useUiStore((state) => state.stopEdit);

  const cell = node.cells[index];
  const rect = cellRectOf(node, index);
  const align = cell && cell.align ? cell.align : 'left';
  const valign = cell && cell.valign ? cell.valign : 'top';
  const z = zoom > 0 ? zoom : 1;

  /** 退出编辑：只清“正在编辑”，保留“当前格”给属性面板用。 */
  const exit = (): void => {
    clearCellEditing();
    stopEdit();
  };

  // 只在挂载时写一次内容；之后 React 不再碰这里的文本。
  //
  // 焦点要抢两次：进入编辑是在 pointerdown 里触发的，React 会把这次更新同步提交，
  // 编辑器随即 focus()；但紧接着，**同一个 mousedown 的默认动作**会把焦点收回 body
  // （因为鼠标点在不可聚焦的 div 上），表现为“编辑器刚出现就被自己的 onBlur 关掉”。
  // 所以：立刻 focus 一次（拿到光标），下一帧再 focus 一次（抢回被默认动作夺走的焦点），
  // 并在第二次 focus 之前把 blur 当成噪声忽略。
  useEffect(() => {
    const placeCaretAtEnd = (el: HTMLDivElement): void => {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    };

    const el = editorRef.current;
    if (!el) return;
    el.textContent = cell ? (cell.formula ?? cell.t) : '';
    placeCaretAtEnd(el);

    const timer = window.setTimeout(() => {
      const again = editorRef.current;
      if (!again) return;
      placeCaretAtEnd(again);
      armedRef.current = true;
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
    // 依赖故意为空：内容变化是本组件 onInput 写出去的，回读会导致光标复位。
  }, []);

  const handleInput = (event: FormEvent<HTMLDivElement>) => {
    setCellText(node.id, index, event.currentTarget.innerText);
  };

  const handleBlur = (): void => {
    // 焦点还没坐稳时的 blur 是浏览器默认动作造成的，不算“用户点走了”。
    if (!armedRef.current) return;
    exit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // 方向键 / 删除键在编辑态属于光标操作，不能冒泡到画布的节点位移与删除。
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      exit();
    }
  };

  const frameStyle: CSSProperties = {
    position: 'absolute',
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: alignToFlex(align),
    justifyContent: valignToFlex(valign),
    flexDirection: 'column',
    padding: 4,
    background: '#ffffff',
    outline: `${2 / z}px solid ${theme.colors.accent}`,
    outlineOffset: `${-1 / z}px`,
    pointerEvents: 'auto',
    cursor: 'text',
    overflow: 'hidden',
    zIndex: 1,
  };

  const textStyle: CSSProperties = {
    width: '100%',
    minHeight: '1em',
    fontSize: node.fontSize,
    lineHeight: 1.3,
    fontFamily: 'inherit',
    color: theme.colors.text,
    fontWeight: cell && cell.bold ? 700 : 400,
    textAlign: align,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    outline: 'none',
    cursor: 'text',
    userSelect: 'text',
    caretColor: theme.colors.text,
  };

  return (
    <div data-cell-editor="true" className="ape-cell-editor" style={frameStyle}>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        style={textStyle}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />
    </div>
  );
}
