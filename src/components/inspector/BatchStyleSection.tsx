/**
 * GAP2B-P3：批量样式区。
 *
 * 多选（≥2）时出现在 Inspector 顶部，统一改字体颜色 / 字号 / 填充色。
 * 三个输入都走「本地草稿 + 失焦/回车提交」，一次提交 = 一次 docStore.batchStyle 调用 = 一步撤销。
 * 只改选中集里兼容的节点类型：字号 → text/table/chart，字体色 → text，填充 → shape/chart；
 * 不兼容的节点一个字段都不会被新增（见 model/ops.ts 的 applyBatchStyle）。
 */

import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { selectCurrentSlide, useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';

const HEX = /^#[0-9a-f]{6}$/i;

export default function BatchStyleSection() {
  const selectedIds = useUiStore((s) => s.selectedIds);
  const slide = useDocStore(selectCurrentSlide);
  const batchStyle = useDocStore((s) => s.batchStyle);
  const [color, setColor] = useState('#191816');
  const [size, setSize] = useState('24');
  const [fill, setFill] = useState('#a8442a');
  const [radius, setRadius] = useState('8');

  if (selectedIds.length < 2) return null;

  const ids = selectedIds.slice();
  const nodes = slide ? slide.nodes.filter((n) => ids.includes(n.id)) : [];
  const colorCount = nodes.filter((n) => n.type === 'text').length;
  const sizeCount = nodes.filter((n) => n.type === 'text' || n.type === 'table' || n.type === 'chart').length;
  const fillCount = nodes.filter((n) => n.type === 'shape' || n.type === 'chart').length;

  const commitColor = (): void => {
    if (!HEX.test(color)) return;
    batchStyle(ids, { color });
  };
  const commitSize = (): void => {
    const n = Number(size.trim());
    if (!Number.isFinite(n) || n <= 0) return;
    batchStyle(ids, { size: n });
  };
  const commitFill = (): void => {
    if (!HEX.test(fill)) return;
    batchStyle(ids, { fill });
  };
  const commitRadius = (): void => {
    const n = Number(radius.trim());
    if (!Number.isFinite(n) || n < 0) return;
    batchStyle(ids, { radius: n });
  };
  const onEnter = (event: KeyboardEvent<HTMLInputElement>, commit: () => void): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.currentTarget.blur();
    }
  };

  return (
    <div className="insp-section batch-section" data-batch-section="true">
      <div className="insp-title">批量样式 · {ids.length} 个对象</div>
      <label className="batch-row">
        <span className="batch-label">字体色</span>
        <input
          type="color"
          className="batch-color"
          data-batch-color="true"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          onBlur={commitColor}
          onKeyDown={(e) => onEnter(e, commitColor)}
          title={`仅改 ${colorCount} 个文本节点`}
        />
        <span className="batch-hint">{colorCount}</span>
      </label>
      <label className="batch-row">
        <span className="batch-label">字号</span>
        <input
          type="number"
          className="num-input batch-size"
          data-batch-size="true"
          min={1}
          step={1}
          value={size}
          onChange={(e) => setSize(e.target.value)}
          onBlur={commitSize}
          onKeyDown={(e) => onEnter(e, commitSize)}
          title={`改 text/table/chart，共 ${sizeCount} 个`}
        />
        <span className="batch-hint">{sizeCount}</span>
      </label>
      <label className="batch-row">
        <span className="batch-label">填充色</span>
        <input
          type="color"
          className="batch-color"
          data-batch-fill="true"
          value={fill}
          onChange={(e) => setFill(e.target.value)}
          onBlur={commitFill}
          onKeyDown={(e) => onEnter(e, commitFill)}
          title={`仅改 ${fillCount} 个形状/图表节点`}
        />
        <span className="batch-hint">{fillCount}</span>
      </label>
      <label className="batch-row">
        <span className="batch-label">圆角</span>
        <input
          type="number"
          className="num-input batch-size"
          data-batch-radius="true"
          min={0}
          step={1}
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
          onBlur={commitRadius}
          onKeyDown={(e) => onEnter(e, commitRadius)}
          title="统一 shape / image 的圆角（px）"
        />
        <span className="batch-hint">{fillCount}</span>
      </label>
      <div className="batch-row">
        <span className="batch-label">阴影</span>
        {([['', '无'], ['sm', '轻'], ['md', '中'], ['lg', '重']] as const).map(([v, label]) => (
          <button
            key={v || 'none'}
            type="button"
            className="seg"
            data-batch-shadow={v || 'none'}
            onClick={() => batchStyle(ids, { shadow: v })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="insp-note">只对兼容类型生效，一次修改一步撤销</div>
    </div>
  );
}
