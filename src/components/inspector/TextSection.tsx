/**
 * 文本属性：字号 / 行高 / 颜色 / 对齐 / 字重。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家，DOM 结构与类名一字未改）。
 */

import type { TextNode, Theme } from '../../model/types';
import { NumField, resolvePanelColor } from './NumField';

const ALIGN_OPTIONS: ReadonlyArray<{ value: TextNode['style']['align']; label: string }> = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
];

export interface TextSectionProps {
  node: TextNode;
  theme: Theme;
  onStyle: (patch: Partial<TextNode['style']>) => void;
}

export default function TextSection({ node, theme, onStyle }: TextSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">文字</div>
      <div className="grid2">
        <NumField label="字号" value={node.style.size} min={1} onCommit={(v) => onStyle({ size: v })} />
        <NumField
          label="行高"
          value={node.style.lineHeight}
          min={0.5}
          decimals={2}
          onCommit={(v) => onStyle({ lineHeight: v })}
        />
      </div>

      <div className="field-row">
        <span className="field-label">颜色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="文字颜色"
            value={resolvePanelColor(node.style.color, theme)}
            onChange={(e) => onStyle({ color: e.target.value })}
          />
          <span className="mono" title={node.style.color}>
            {node.style.color}
          </span>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">对齐</span>
        <div className="seg-row">
          {ALIGN_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={node.style.align === opt.value ? 'seg seg--on' : 'seg'}
              onClick={() => onStyle({ align: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">字重</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.style.bold ? 'seg seg--on' : 'seg'}
            onClick={() => onStyle({ bold: !node.style.bold })}
          >
            粗体
          </button>
        </div>
      </div>
    </div>
  );
}
