/**
 * 矩形 / 椭圆 / 三角形属性：类型 / 填充 / 描边开关与粗细。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）。
 */

import type { ShapeNode, Theme } from '../../model/types';
import type { NodePatch } from '../../model/ops';
import { NumField, resolvePanelColor } from './NumField';

const SHAPE_OPTIONS: ReadonlyArray<{ value: ShapeNode['shape']; label: string }> = [
  { value: 'rect', label: '矩形' },
  { value: 'ellipse', label: '椭圆' },
  { value: 'triangle', label: '三角形' },
];

export interface ShapeSectionProps {
  node: ShapeNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

export default function ShapeSection({ node, theme, onPatch }: ShapeSectionProps) {
  const strokeOn = typeof node.stroke === 'string' && node.stroke.length > 0;
  return (
    <div className="insp-section">
      <div className="insp-title">形状</div>
      <div className="field-row">
        <span className="field-label">类型</span>
        <select
          className="sel-input"
          value={node.shape}
          onChange={(e) => onPatch({ shape: e.target.value as ShapeNode['shape'] })}
        >
          {SHAPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">填充</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="填充颜色"
            value={resolvePanelColor(node.fill, theme)}
            onChange={(e) => onPatch({ fill: e.target.value })}
          />
          <span className="mono" title={node.fill}>
            {node.fill}
          </span>
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">描边</span>
        <div className="seg-row">
          <button
            type="button"
            className={strokeOn ? 'seg seg--on' : 'seg'}
            onClick={() => onPatch(strokeOn ? { stroke: '' } : { stroke: '@text', strokeWidth: node.strokeWidth ?? 2 })}
          >
            {strokeOn ? '开' : '关'}
          </button>
        </div>
        {strokeOn ? (
          <NumField label="粗" value={node.strokeWidth ?? 2} min={0} onCommit={(v) => onPatch({ strokeWidth: v })} />
        ) : null}
      </div>
      {/* v3.17.0：渐变填充 */}
      <details className="anim-ext-details" data-shape-gradient="true">
        <summary className="insp-title">渐变填充</summary>
        <div className="field-row">
          <span className="field-label">渐变</span>
          <div className="seg-row">
            <button
              type="button"
              className={node.gradient ? 'seg seg--on' : 'seg'}
              data-shape-gradient-toggle="true"
              onClick={() =>
                onPatch(
                  node.gradient
                    ? { gradient: undefined }
                    : { gradient: { from: node.fill || '@accent', to: '@muted' } },
                )
              }
            >
              {node.gradient ? '开' : '关'}
            </button>
          </div>
        </div>
        {node.gradient ? (
          <div className="grid2">
            <div className="field-row">
              <span className="field-label">起始色</span>
              <input
                type="color"
                className="color-input"
                data-shape-gradient-from="true"
                value={resolvePanelColor(node.gradient.from, theme)}
                onChange={(e) => onPatch({ gradient: { ...node.gradient!, from: e.target.value } })}
              />
            </div>
            <div className="field-row">
              <span className="field-label">结束色</span>
              <input
                type="color"
                className="color-input"
                data-shape-gradient-to="true"
                value={resolvePanelColor(node.gradient.to, theme)}
                onChange={(e) => onPatch({ gradient: { ...node.gradient!, to: e.target.value } })}
              />
            </div>
          </div>
        ) : null}
      </details>
    </div>
  );
}
