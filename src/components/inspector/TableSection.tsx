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
import type { CondOp } from '../../model/conditionalFormat';
import { formulaRefs, shiftFormulaRefs } from '../../model/formula';
import { useDocStore } from '../../store/docStore';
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
  // v3.14.1：条件格式状态
  const [condOp, setCondOp] = useState<CondOp>('gt');
  const [condVal, setCondVal] = useState('0');
  const [condColor, setCondColor] = useState('#e6f4f7');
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
  /** v3.6.5：底纹颜色草稿（默认取当前格 fill 或主题背景色）。 */
  const [selectedFill, setSelectedFill] = useState<string>(() => {
    const activeCell = cellIndex >= 0 ? node.cells[cellIndex] : undefined;
    return activeCell?.fill ?? theme.colors.bg;
  });

  /** 这张表里有多少个「合并出来的主格」（rowspan / colspan > 1）。 */
  const spanCount = node.cells.reduce(
    (count, cell) => ((cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1 ? count + 1 : count),
    0,
  );

  /**
   * 增删行列前的闸门（S12-A2）。
   *
   * 模型层执行增删之前会 `stripSpans` 把所有合并拆回 1×1 —— 那是对的（不变量不能破），
   * 但对用户来说就是「点一下加行，我辛苦合并的格全散了」。所以：
   * - 没有合并 → 直接执行，**不弹框**（不打扰）；
   * - 有合并 → 说清楚会拆几个，用户点「确定」才动手。
   *
   * 刻意不做「智能保留合并」（按位置调 span）：那是新功能，本轮范围外。
   */
  const guardSpans = (action: () => void): void => {
    if (spanCount === 0) {
      action();
      return;
    }
    const proceed = window.confirm(
      `这张表里有 ${spanCount} 个合并单元格，继续会先把它们全部拆开。确定继续吗？`,
    );
    if (proceed) action();
  };

  const useCell = scope === 'cell' && cellIndex >= 0;
  const target: TableCellTarget = useCell ? [cellIndex] : 'all';
  const cell = cellIndex >= 0 ? node.cells[cellIndex] : undefined;

  const row = cellIndex >= 0 ? Math.floor(cellIndex / node.cols) : -1;
  const col = cellIndex >= 0 ? cellIndex % node.cols : -1;

  const alignOf = (c: TableNode['cells'][number]): 'left' | 'center' | 'right' => c.align ?? 'left';
  const first = node.cells[0];
  const allSame = node.cells.every((c) => alignOf(c) === alignOf(first));
  const shownAlign = useCell && cell ? alignOf(cell) : allSame ? alignOf(first) : null;

  /** v3.16.0：复制当前格的公式到相邻格（引用按位移改写）。 */
  const copyFormula = (dr: number, dc: number): void => {
    if (cellIndex < 0 || !cell?.formula) return;
    const tr = row + dr;
    const tc = col + dc;
    if (tr < 0 || tr >= node.rows || tc < 0 || tc >= node.cols) return;
    const targetIndex = tr * node.cols + tc;
    const shifted = shiftFormulaRefs(cell.formula, dr, dc);
    useDocStore.getState().setCellText(node.id, targetIndex, shifted);
  };
  const refName = (i: number): string => `${String.fromCharCode(65 + (i % node.cols))}${Math.floor(i / node.cols) + 1}`;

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
        <button
          type="button"
          className="seg"
          onClick={() => guardSpans(() => onRow('add', row >= 0 ? row + 1 : node.rows))}
        >
          加行
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.rows <= 1}
          onClick={() => guardSpans(() => onRow('remove', row >= 0 ? row : node.rows - 1))}
        >
          删行
        </button>
        <button
          type="button"
          className="seg"
          onClick={() => guardSpans(() => onCol('add', col >= 0 ? col + 1 : node.cols))}
        >
          加列
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.cols <= 1}
          onClick={() => guardSpans(() => onCol('remove', col >= 0 ? col : node.cols - 1))}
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
      {/* v3.6.5：单元格底纹（应用到当前范围：选中格或整表），折叠不挤面板 */}
      <details className="anim-ext-details" data-table-fill="true">
        <summary className="insp-title">单元格底纹</summary>
        <div className="field-row">
          <span className="field-label">底纹色</span>
          <div className="color-field">
            <input
              type="color"
              className="color-input"
              aria-label="单元格底纹颜色"
              data-table-fill-input="true"
              value={resolvePanelColor(selectedFill, theme)}
              onChange={(e) => { setSelectedFill(e.target.value); onCells(target, { fill: e.target.value }); }}
            />
            <button
              type="button"
              className="seg"
              data-table-fill-clear="true"
              onClick={() => onCells(target, { fill: '' })}
            >
              清除底纹
            </button>
          </div>
        </div>
      </details>
      {/* v3.14.1：条件格式（折叠，按数值条件给命中单元格上底纹） */}
      <details className="anim-ext-details" data-cond-format-section="true">
        <summary className="insp-title">条件格式 · {node.condRules?.length ?? 0} 条规则</summary>
        <div className="anim-pane-list" data-cond-rule-list="true">
          {(node.condRules ?? []).map((rule) => (
            <div key={rule.id} className="anim-pane-row" data-cond-rule={rule.id}>
              <span className="anim-pane-name">{rule.op} {rule.value}</span>
              <span className="swatch-chip" style={{ background: rule.fill }} />
              <button
                type="button"
                className="anim-pane-x"
                data-cond-rule-del={rule.id}
                title="删除规则"
                onClick={() => {
                  const next = (node.condRules ?? []).filter((r) => r.id !== rule.id);
                  onPatch({ condRules: next.length > 0 ? next : undefined });
                }}
              >×</button>
            </div>
          ))}
        </div>
        <div className="field-row">
          <span className="field-label">条件</span>
          <select
            className="num-input"
            data-cond-op="true"
            aria-label="条件运算符"
            value={condOp}
            onChange={(e) => setCondOp(e.target.value as CondOp)}
          >
            <option value="gt">大于</option>
            <option value="gte">大于等于</option>
            <option value="lt">小于</option>
            <option value="lte">小于等于</option>
            <option value="eq">等于</option>
          </select>
          <input
            className="num-input"
            type="number"
            data-cond-value="true"
            aria-label="条件阈值"
            value={condVal}
            onChange={(e) => setCondVal(e.target.value)}
          />
        </div>
        <div className="field-row">
          <span className="field-label">底纹</span>
          <input
            type="color"
            className="color-input"
            data-cond-color="true"
            aria-label="条件格式底纹色"
            value={condColor}
            onChange={(e) => setCondColor(e.target.value)}
          />
          <button
            type="button"
            className="anim-pane-clear"
            data-cond-apply="true"
            onClick={() => {
              const idxs = target === undefined || target === 'all' ? undefined : target;
              const rules = [...(node.condRules ?? [])];
              // v3.14.3：规则存文档，数值变化自动实时重算底纹，不再写死单元格
              rules.push({
                id: `cr-${Date.now().toString(36)}`,
                op: condOp,
                value: Number(condVal) || 0,
                fill: condColor,
                ...(idxs ? { target: idxs as number[] } : {}),
              });
              onPatch({ condRules: rules });
            }}
          >
            添加规则
          </button>
        </div>
        <div className="insp-note">数值变化后底纹自动实时更新（动态规则）。</div>
      </details>
      {/* v3.16.0：公式工具 —— 错误提示 / 引用着色列表 / 复制公式到相邻格 */}
      <details className="anim-ext-details" data-formula-tools="true">
        <summary className="insp-title">公式{cell?.formula ? ` · ${cell.formula}` : ''}</summary>
        {cell?.formula ? (
          <>
            <div className="field-row">
              <span className="field-label">公式</span>
              <span className="mono" data-formula-text="true">{cell.formula}</span>
            </div>
            {cell.t === '#ERROR' || cell.t === '#CYCLE' ? (
              <div className="insp-note" data-formula-error="true">
                {cell.t === '#CYCLE'
                  ? '循环引用（#CYCLE）：公式直接或间接引用了自己'
                  : '公式错误（#ERROR）：检查语法、引用或除零'}
              </div>
            ) : (
              <div className="insp-note" data-formula-ok="true">结果：{cell.t}</div>
            )}
            <div className="insp-note">
              引用：{formulaRefs(cell.formula, node.cols).map(refName).join('、') || '—'}（画布上描边）
            </div>
            <div className="insp-btn-grid">
              <button
                type="button"
                className="seg"
                data-formula-copy-right="true"
                onClick={() => copyFormula(0, 1)}
              >
                复制公式到右格
              </button>
              <button
                type="button"
                className="seg"
                data-formula-copy-down="true"
                onClick={() => copyFormula(1, 0)}
              >
                复制公式到下格
              </button>
            </div>
          </>
        ) : (
          <div className="insp-note">当前格不是公式。在单元格里以 = 开头输入（例：=SUM(A1:A2)）。</div>
        )}
      </details>
    </div>
  );
}
