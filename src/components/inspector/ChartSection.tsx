/**
 * 图表属性（GAP1B）：类型 / 数据 / 数值标签。
 *
 * 图表字段不在 ops.NodePatch 的交集里（ops.ts 本轮不可改），所以每次编辑都由
 * Inspector 用一个「整文档替换 + 恢复当前页」的回调写回 —— 仍然走 applyDoc，
 * 进撤销栈、可 Ctrl+Z，不绕过 store。
 */

import type { ChartNode, Theme } from '../../model/types';
import { useEffect, useState } from 'react';
import { NumField } from './NumField';

export interface ChartSectionProps {
  node: ChartNode;
  theme: Theme;
  onPatch: (patch: Partial<ChartNode>) => void;
}

const TYPES: ReadonlyArray<{ key: ChartNode['chart']; label: string }> = [
  { key: 'bar', label: '柱状' },
  { key: 'line', label: '折线' },
  { key: 'pie', label: '饼图' },
];

/** v3.16.0：CSV 单行拆分 —— 逗号或制表符（Excel 复制），支持双引号包裹与 "" 转义。 */
const splitCsvLine = (line: string): string[] => {
  const cells: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
};

/** 每行「标签,数值」（也接受 Excel 的 Tab 分隔 / 带引号 CSV）；没有分隔符时整行当标签、值 0。坏数字降级为 0，不抛错。 */
export const parseChartData = (text: string): ChartNode['data'] => {
  const rows: ChartNode['data'] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const cells = splitCsvLine(line);
    if (cells.length < 2) {
      const label = line.trim();
      if (label.length > 0) rows.push({ label, value: 0 });
      continue;
    }
    const label = cells[0].trim();
    const raw = Number(cells[1].trim());
    rows.push({
      label,
      value: typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0,
    });
  }
  return rows;
};

const dataText = (node: ChartNode): string =>
  (Array.isArray(node.data) ? node.data : [])
    .map((d) => `${d && typeof d.label === 'string' ? d.label : ''},${d && typeof d.value === 'number' ? d.value : 0}`)
    .join('\n');

export default function ChartSection({ node, theme, onPatch }: ChartSectionProps) {
  const rows: ChartNode['data'] = Array.isArray(node.data) ? node.data : [];
  const [csvText, setCsvText] = useState('');
  /** v3.25.0：数据文本用本地草稿承接 —— 否则每按 Enter，parse→dataText 立刻把尾部换行抹掉，加不了新行 */
  const [dataDraft, setDataDraft] = useState(() => dataText(node));
  useEffect(() => {
    setDataDraft(dataText(node));
  }, [node.id]);
  useEffect(() => {
    // 外部（撤销 / 其它面板）改了 data 才回填；自己打字引起的 data 变化不回写，保住输入中的换行
    let same = false;
    try {
      same = JSON.stringify(parseChartData(dataDraft)) === JSON.stringify(Array.isArray(node.data) ? node.data : []);
    } catch {
      same = false;
    }
    if (!same) setDataDraft(dataText(node));
    // 依赖只列 node.data：dataDraft 变化由 onChange 自己设
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.data]);
  const commit = (next: ChartNode['data']) => onPatch({ data: next });
  const updateRow = (i: number, patch: Partial<{ label: string; value: number }>) =>
    commit(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const delRow = (i: number) => commit(rows.filter((_, k) => k !== i));
  const addRow = () => commit([...rows, { label: `项目 ${rows.length + 1}`, value: 10 }]);
  return (
    <div className="insp-section">
      <div className="insp-title">图表</div>
      <div className="field-row">
        <span className="field-label">类型</span>
        <div className="seg-row">
          {TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              className={node.chart === t.key ? 'seg seg--on' : 'seg'}
              data-chart-type={t.key}
              onClick={() => onPatch({ chart: t.key })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {/* v3.5：扩展图表类型（折叠，新 data 名，不影响原 3 按钮断言） */}
      <details className="anim-ext-details" data-chart-ext-section="true">
        <summary className="field-label" style={{ cursor: 'pointer' }}>更多类型</summary>
        <div className="seg-row" style={{ marginTop: 6 }}>
          {([
            ['column', '柱状'], ['barH', '横向条形'], ['area', '面积'], ['donut', '环形'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={node.chart === key ? 'seg seg--on' : 'seg'}
              data-chart-type-ext={key}
              onClick={() => onPatch({ chart: key })}
            >
              {label}
            </button>
          ))}
        </div>
      </details>
      <div className="field-row" style={{ alignItems: 'flex-start' }}>
        <span className="field-label" style={{ paddingTop: 4 }}>数据</span>
        <textarea
          className="chart-data-input"
          data-chart-data="true"
          aria-label="图表数据（每行：标签,数值）"
          spellCheck={false}
          value={dataDraft}
          onChange={(e) => { setDataDraft(e.target.value); onPatch({ data: parseChartData(e.target.value) }); }}
        />
      </div>
      <div className="insp-note">每行一条：标签,数值（例：A,30）</div>
      {/* v3.16.0：CSV / Excel 批量粘贴导入 —— 整块文本一次解析进数据表 */}
      <details className="anim-ext-details" data-chart-csv-import="true">
        <summary className="insp-title">批量导入（CSV / Excel）</summary>
        <textarea
          className="chart-data-input"
          data-chart-csv-input="true"
          aria-label="批量导入图表数据（CSV / Excel 多行）"
          placeholder={'标签,数值\nA,30\nB,20'}
          spellCheck={false}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
        />
        <button
          type="button"
          className="anim-pane-clear"
          data-chart-csv-apply="true"
          onClick={() => { const next = parseChartData(csvText); if (next.length) commit(next); }}
        >
          导入到数据表
        </button>
      </details>
      <div className="field-row">
        <span className="field-label">数值</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.showValues ? 'seg seg--on' : 'seg'}
            data-chart-show-values="true"
            onClick={() => onPatch({ showValues: !node.showValues })}
          >
            {node.showValues ? '显示' : '隐藏'}
          </button>
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">字号</span>
        <NumField
          label=""
          value={node.fontSize ?? 12}
          min={1}
          onCommit={(v) => onPatch({ fontSize: v })}
        />
      </div>
      <div className="field-row">
        <span className="field-label">主色</span>
        <span className="mono" title={node.color ?? '@accent'}>{node.color ?? '@accent'}</span>
      </div>
      <div className="insp-note">示例主题色板：强调 {theme.colors.accent} / 次要 {theme.colors.muted}</div>
      {/* v3.14.0：结构化数据表（折叠，改类别/数值/增删行，实时重绘） */}
      <details className="anim-ext-details" data-chart-table-section="true">
        <summary className="insp-title">数据表 · {rows.length} 行</summary>
        <div className="chart-table" data-chart-table="true">
          {rows.map((row, i) => (
            <div key={i} className="chart-table-row" data-chart-row={i}>
              <input
                className="num-input"
                data-chart-label={i}
                aria-label={`图表第 ${i + 1} 行标签`}
                value={row.label}
                onChange={(e) => updateRow(i, { label: e.target.value })}
              />
              <input
                className="num-input"
                type="number"
                data-chart-value={i}
                aria-label={`图表第 ${i + 1} 行数值`}
                value={row.value}
                onChange={(e) => updateRow(i, { value: Number(e.target.value) || 0 })}
              />
              <button
                type="button"
                className="anim-pane-x"
                data-chart-del={i}
                title="删除此行"
                onClick={() => delRow(i)}
              >×</button>
            </div>
          ))}
          <button type="button" className="anim-pane-clear" data-chart-add="true" onClick={addRow}>
            + 添加行
          </button>
        </div>
      </details>
      {/* v3.14.2：趋势线 / 组合图次坐标轴 */}
      <details className="anim-ext-details" data-chart-analysis="true">
        <summary className="insp-title">趋势线 / 组合图</summary>
        <div className="field-row">
          <span className="field-label">趋势线</span>
          <div className="seg-row">
            <button
              type="button"
              className={node.trendline ? 'seg seg--on' : 'seg'}
              data-chart-trendline="true"
              onClick={() => onPatch({ trendline: !node.trendline })}
            >
              {node.trendline ? '显示' : '隐藏'}
            </button>
          </div>
        </div>
        <div className="field-row">
          <span className="field-label">次轴</span>
          <div className="seg-row">
            <button
              type="button"
              className={node.secondaryData ? 'seg seg--on' : 'seg'}
              data-chart-combo="true"
              onClick={() => onPatch({
                secondaryData: node.secondaryData
                  ? undefined
                  : rows.map((r, i) => ({ label: r.label, value: Math.round(r.value * 0.4) + 10 + i })),
              })}
            >
              {node.secondaryData ? '启用' : '关闭'}
            </button>
          </div>
        </div>
        {node.secondaryData && node.secondaryData.length > 0 ? (
          <div className="field-row" style={{ alignItems: 'flex-start' }}>
            <span className="field-label" style={{ paddingTop: 4 }}>次轴值</span>
            <textarea
              className="chart-data-input"
              data-chart-secondary-values="true"
              aria-label="次坐标轴数值（逗号分隔）"
              spellCheck={false}
              value={node.secondaryData.map((d) => d.value).join(',')}
              onChange={(e) => {
                const nums = e.target.value.split(/[,，\n]/).map((s) => Number(s.trim()));
                onPatch({
                  secondaryData: node.secondaryData!.map((d, i) => ({
                    label: d.label,
                    value: Number.isFinite(nums[i]) ? Math.max(0, nums[i]) : 0,
                  })),
                });
              }}
            />
          </div>
        ) : null}
      </details>
    </div>
  );
}
