/**
 * 图表属性（GAP1B）：类型 / 数据 / 数值标签。
 *
 * 图表字段不在 ops.NodePatch 的交集里（ops.ts 本轮不可改），所以每次编辑都由
 * Inspector 用一个「整文档替换 + 恢复当前页」的回调写回 —— 仍然走 applyDoc，
 * 进撤销栈、可 Ctrl+Z，不绕过 store。
 */

import type { ChartNode, Theme } from '../../model/types';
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

/** 每行「标签,数值」；没有逗号时整行当标签、值 0。坏数字降级为 0，不抛错。 */
export const parseChartData = (text: string): ChartNode['data'] => {
  const rows: ChartNode['data'] = [];
  for (const line of text.split(/\r?\n/)) {
    const at = line.lastIndexOf(',');
    if (at < 0) {
      const label = line.trim();
      if (label.length > 0) rows.push({ label, value: 0 });
      continue;
    }
    const label = line.slice(0, at).trim();
    const raw = Number(line.slice(at + 1).trim());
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
          value={dataText(node)}
          onChange={(e) => onPatch({ data: parseChartData(e.target.value) })}
        />
      </div>
      <div className="insp-note">每行一条：标签,数值（例：A,30）</div>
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
    </div>
  );
}
