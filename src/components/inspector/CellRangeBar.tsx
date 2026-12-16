/**
 * 单元格选区（S8-B）：模块级外部 store + 面板里的状态条。
 *
 * 为什么不用 zustand：
 * - `TableNode` 是冻结契约，选区不能写进文档数据；
 * - `uiStore` 也被明确要求不要塞（任务书 3.2）。
 * 所以照 `TableCellEditor.tsx` 已有的写法，用一个模块级 store + useSyncExternalStore：
 * Canvas（点选扩选）与 Inspector（状态条 + 合并/拆分）共享同一份快照。
 *
 * 选区只存两个**扁平下标**（锚点格 + 焦点格），矩形由它们推导 —— 与文档模型一样不存冗余。
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ID, TableNode } from '../../model/types';
import {
  cellRangeOf,
  normalizeCellRange,
  tableCellGrid,
  tableOwnerIndex,
} from '../../model/ops';
import type { CellRange } from '../../model/ops';
import { useDocStore } from '../../store/docStore';

export interface CellSelection {
  /** 表格节点 id。 */
  nodeId: ID;
  /** 锚点格（Shift 扩选的起点）下标。 */
  anchor: number;
  /** 焦点格（最后一次点到的格）下标。 */
  focus: number;
}

let current: CellSelection | null = null;
const listeners = new Set<() => void>();

const sameSelection = (a: CellSelection | null, b: CellSelection | null): boolean => {
  if (a === null || b === null) return a === b;
  return a.nodeId === b.nodeId && a.anchor === b.anchor && a.focus === b.focus;
};

const emit = (): void => {
  for (const fn of Array.from(listeners)) fn();
};

/** 读当前选区（非 React 语境也能用）。 */
export const getCellSelection = (): CellSelection | null => current;

/** 设置选区；传 null 清除。值没变时不通知，避免无意义重渲染。 */
export const setCellSelection = (next: CellSelection | null): void => {
  if (sameSelection(current, next)) return;
  current = next;
  emit();
};

const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** React 侧订阅钩子。 */
export const useCellSelection = (): CellSelection | null =>
  useSyncExternalStore(subscribe, getCellSelection, getCellSelection);

export interface CellRangeBarProps {
  node: TableNode;
}

/**
 * 选区状态条 + 合并 / 拆分按钮。
 *
 * 规则（任务书 3.3）：
 * - B1：选区 ≥ 2 格才能点「合并」；
 * - B2：区域里有已合并（或被区域外主格覆盖）的格 → 拒绝并提示；
 * - B5：「拆分」只对「这一格是主格且有 span」可用；
 * - B6：合并 / 拆分都走 applyDoc（store 的 action），各占撤销栈一步。
 */
export default function CellRangeBar({ node }: CellRangeBarProps) {
  const selection = useCellSelection();
  const mergeCells = useDocStore((s) => s.mergeCells);
  const splitCell = useDocStore((s) => s.splitCell);
  const [message, setMessage] = useState<string | null>(null);

  const inThisTable = selection !== null && selection.nodeId === node.id;
  const focusIndex = inThisTable ? tableOwnerIndex(node, selection.focus) : -1;
  const rect = inThisTable ? normalizeCellRange(node, cellRangeOf(node.cols, selection.anchor, selection.focus)) : null;

  // 选区一变就把上一条提示清掉：留着会让人以为新选区也被拒了。
  useEffect(() => {
    setMessage(null);
  }, [selection === null ? '' : `${selection.nodeId}:${selection.anchor}:${selection.focus}`]);

  if (!inThisTable || rect === null || focusIndex < 0) {
    return <div className="insp-note">单击单元格选中，Shift + 单击扩选矩形区域。</div>;
  }

  const grid = tableCellGrid(node);
  const slot = grid.slots.find((s) => s.index === focusIndex);
  const canMerge = rect.count >= 2;
  const canSplit = slot !== undefined && (slot.rowspan > 1 || slot.colspan > 1);

  const doMerge = () => {
    const target: CellRange = { r0: rect.r0, c0: rect.c0, r1: rect.r1, c1: rect.c1 };
    const result = mergeCells(node.id, target);
    setMessage(result.ok ? null : result.message);
  };

  const doSplit = () => {
    splitCell(node.id, focusIndex);
    setMessage(null);
  };

  const label =
    rect.count === 1
      ? `R${rect.r0 + 1} C${rect.c0 + 1}`
      : `R${rect.r0 + 1}C${rect.c0 + 1} – R${rect.r1 + 1}C${rect.c1 + 1}（${rect.count} 格）`;

  return (
    <div className="insp-section">
      <div className="insp-title">单元格</div>
      <div className="kv">
        <span className="kv-k">选区</span>
        <span className="kv-v">{label}</span>
      </div>
      {slot !== undefined && (slot.rowspan > 1 || slot.colspan > 1) ? (
        <div className="kv">
          <span className="kv-k">合并</span>
          <span className="kv-v">
            {slot.rowspan} × {slot.colspan}
          </span>
        </div>
      ) : null}
      <div className="insp-btn-grid insp-btn-grid--2">
        <button type="button" className="seg" disabled={!canMerge} onClick={doMerge}>
          合并
        </button>
        <button type="button" className="seg" disabled={!canSplit} onClick={doSplit}>
          拆分
        </button>
      </div>
      {message === null ? null : <div className="insp-note">{message}</div>}
    </div>
  );
}
