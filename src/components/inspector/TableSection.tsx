/**
 * 表格属性：规格 / 当前格 / 加删行列 / 范围 / 对齐 / 字号 / 边框。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家；DOM 结构与类名一字未改）。
 *
 * 「当前格」= 正在编辑或刚编辑过的那一格（TableCellEditor 里的模块级外部 store）。
 */

import { useState } from 'react';
import type { TableNode, Theme } from '../../model/types';
import type { NodePatch, TableCellPatch, TableCellTarget } from '../../model/ops';
import { tableOwnerIndex } from '../../model/ops';
import { useCellFocus } from '../TableCellEditor';
import CellRangeBar, { useCellSelection } from './CellRangeBar';
import { NumField, resolvePanelColor } from './NumField';

const TABLE_ALIGN_OPTIONS: ReadonlyArray<{ value: 'left' | 'center' | 'right'; label: string }> = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
];

export interface TableSectionProps {
  node: TableNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
  onCells: (target: TableCellTarget, patch: TableCellPatch) => void;
  onRow: (mode: 'add' | 'remove', at: number) => void;
  onCol: (mode: 'add' | 'remove', at: number) => void;
}

export default function TableSection({ node, theme, onPatch, onCells, onRow, onCol }: TableSectionProps) {
  // 当前格：优先取单元格选区（单击即选中，S8-B），没有选区时退回「刚才编辑过的那一格」。
  const selection = useCellSelection();
  const active = useCellFocus();
  const cellIndex = (() => {
    if (selection !== null && selection.nodeId === node.id) {
      const owner = tableOwnerIndex(node, selection.focus);
      if (owner >= 0) return owner;
    }
    if (active !== null && active.nodeId === node.id && active.index >= 0 && active.index < node.cells.length) {
      return active.index;
    }
    return -1;
  })();
  const [scope, setScope] = useState<'all' | 'cell'>('all');

  const useCell = scope === 'cell' && cellIndex >= 0;
  const target: TableCellTarget = useCell ? [cellIndex] : 'all';
  const cell = cellIndex >= 0 ? node.cells[cellIndex] : undefined;

  const row = cellIndex >= 0 ? Math.floor(cellIndex / node.cols) : -1;
  const col = cellIndex >= 0 ? cellIndex % node.cols : -1;

  const alignOf = (c: TableNode['cells'][number]): 'left' | 'center' | 'right' => c.align ?? 'left';
  const first = node.cells[0];
  const allSame = node.cells.every((c) => alignOf(c) === alignOf(first));
  const shownAlign = useCell && cell ? alignOf(cell) : allSame ? alignOf(first) : null;

  return (
    <div className="insp-section">
      <div className="insp-title">表格</div>
      <div className="kv">
        <span className="kv-k">规格</span>
        <span className="kv-v">
          {node.rows} 行 × {node.cols} 列
        </span>
      </div>
      <div className="kv">
        <span className="kv-k">当前格</span>
        <span className="kv-v">{cellIndex >= 0 ? `R${row + 1} C${col + 1}` : '—'}</span>
      </div>
      <div className="insp-note">双击单元格改文字，Esc 或点别处退出。</div>

      <CellRangeBar node={node} />

      <div className="insp-btn-grid">
        <button type="button" className="seg" onClick={() => onRow('add', row >= 0 ? row + 1 : node.rows)}>
          加行
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.rows <= 1}
          onClick={() => onRow('remove', row >= 0 ? row : node.rows - 1)}
        >
          删行
        </button>
        <button type="button" className="seg" onClick={() => onCol('add', col >= 0 ? col + 1 : node.cols)}>
          加列
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.cols <= 1}
          onClick={() => onCol('remove', col >= 0 ? col : node.cols - 1)}
        >
          删列
        </button>
      </div>

      <div className="field-row">
        <span className="field-label">范围</span>
        <div className="seg-row">
          <button type="button" className={useCell ? 'seg' : 'seg seg--on'} onClick={() => setScope('all')}>
            全表
          </button>
          <button
            type="button"
            className={useCell ? 'seg seg--on' : 'seg'}
            disabled={cellIndex < 0}
            onClick={() => setScope('cell')}
          >
            当前格
          </button>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">对齐</span>
        <div className="seg-row">
          {TABLE_ALIGN_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={shownAlign === opt.value ? 'seg seg--on' : 'seg'}
              onClick={() => onCells(target, { align: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 9 }}>
        <NumField label="字号" value={node.fontSize} min={1} onCommit={(v) => onPatch({ fontSize: v })} />
        <NumField label="边框粗" value={node.borderWidth} min={0} onCommit={(v) => onPatch({ borderWidth: v })} />
      </div>

      <div className="field-row">
        <span className="field-label">边框色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="表格边框颜色"
            value={resolvePanelColor(node.borderColor, theme)}
            onChange={(e) => onPatch({ borderColor: e.target.value })}
          />
          <span className="mono" title={node.borderColor}>
            {node.borderColor}
          </span>
        </div>
      </div>
    </div>
  );
}
