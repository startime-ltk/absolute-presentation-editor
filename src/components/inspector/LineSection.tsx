/**
 * 线条属性：端点 / 线宽 / 颜色 / 箭头。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）。
 */

import type { LineNode, Theme } from '../../model/types';
import type { NodePatch } from '../../model/ops';
import { NumField, resolvePanelColor } from './NumField';

export interface LineSectionProps {
  node: LineNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

export default function LineSection({ node, theme, onPatch }: LineSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">线条</div>
      <div className="grid2">
        <NumField label="X1" value={node.x1} onCommit={(v) => onPatch({ x1: v })} />
        <NumField label="Y1" value={node.y1} onCommit={(v) => onPatch({ y1: v })} />
        <NumField label="X2" value={node.x2} onCommit={(v) => onPatch({ x2: v })} />
        <NumField label="Y2" value={node.y2} onCommit={(v) => onPatch({ y2: v })} />
      </div>
      <div className="field-row">
        <span className="field-label">线宽</span>
        <NumField label="" value={node.strokeWidth} min={1} onCommit={(v) => onPatch({ strokeWidth: v })} />
      </div>
      <div className="field-row">
        <span className="field-label">颜色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="线条颜色"
            value={resolvePanelColor(node.stroke, theme)}
            onChange={(e) => onPatch({ stroke: e.target.value })}
          />
          <span className="mono" title={node.stroke}>
            {node.stroke}
          </span>
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">箭头</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.arrow ? 'seg seg--on' : 'seg'}
            onClick={() => onPatch({ arrow: !node.arrow })}
          >
            {node.arrow ? '有' : '无'}
          </button>
        </div>
      </div>
    </div>
  );
}
