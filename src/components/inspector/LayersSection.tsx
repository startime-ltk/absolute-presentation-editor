/**
 * GAP2B-P2：图层面板。
 *
 * 只列当前页的顶层节点（parentId 为空），倒序显示（z 高的在上）。
 * 点击行选中（Ctrl / Shift 加选），行内按钮走 docStore.moveLayer → applyDoc，一步可撤销。
 * 组合的子节点不单独列出：它们是组合的一部分，选中/移动都以组合为单位。
 */

import { useState } from 'react';
import type { MouseEvent } from 'react';
import type { Node } from '../../model/types';
import { selectCurrentSlide, useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';

const TYPE_LABEL: Record<string, string> = {
  text: '文本',
  shape: '形状',
  image: '图片',
  line: '线条',
  table: '表格',
  group: '组合',
  chart: '图表',
};

/** 行标题：text 取正文前 12 字，shape 取形状名，chart 取图表类型，其它取类型标签。 */
const nodeName = (node: Node): string => {
  if (node.type === 'text') {
    const text = node.runs.map((run) => run.t).join('');
    return text.length > 0 ? text.slice(0, 12) : '文本';
  }
  if (node.type === 'shape') return node.shape;
  if (node.type === 'chart') return node.chart;
  return TYPE_LABEL[node.type] ?? node.type;
};

export default function LayersSection() {
  const slide = useDocStore(selectCurrentSlide);
  const moveLayer = useDocStore((s) => s.moveLayer);
  const selectedIds = useUiStore((s) => s.selectedIds);
  const select = useUiStore((s) => s.select);
  const toggleSelect = useUiStore((s) => s.toggleSelect);
  const [open, setOpen] = useState(true);

  const nodes = slide ? slide.nodes : [];
  const topNodes = nodes.filter((n) => typeof n.parentId !== 'string' || n.parentId.length === 0);
  const rows = topNodes.slice().reverse();

  const onRowClick = (event: MouseEvent<HTMLDivElement>, id: string): void => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) toggleSelect(id);
    else select(id);
  };

  return (
    <div className="insp-section layer-section" data-layers="true">
      <button
        type="button"
        className="layer-toggle"
        data-layer-toggle="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="layer-caret">{open ? '▾' : '▸'}</span>
        <span>图层</span>
        <span className="layer-count">{topNodes.length}</span>
      </button>
      {open ? (
        <div className="layer-list">
          {rows.length === 0 ? <div className="layer-empty">本页暂无对象</div> : null}
          {rows.map((node) => {
            const selected = selectedIds.includes(node.id);
            const onMove = (event: MouseEvent<HTMLButtonElement>, dir: 'up' | 'down' | 'top' | 'bottom'): void => {
              event.stopPropagation();
              moveLayer(node.id, dir);
            };
            return (
              <div
                key={node.id}
                className={selected ? 'layer-row layer-row--on' : 'layer-row'}
                data-layer-row={node.id}
                data-selected={selected ? 'true' : 'false'}
                onClick={(event) => onRowClick(event, node.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    select(node.id);
                  }
                }}
              >
                <span className="layer-type">{TYPE_LABEL[node.type] ?? node.type}</span>
                <span className={node.hidden ? 'layer-name layer-name--muted' : 'layer-name'}>{node.name ?? nodeName(node)}</span>
                <span className="layer-moves">
                  <button type="button" data-layer-move="top" title="置于顶层" onClick={(e) => onMove(e, 'top')}>⇈</button>
                  <button type="button" data-layer-move="up" title="上移一层" onClick={(e) => onMove(e, 'up')}>↑</button>
                  <button type="button" data-layer-move="down" title="下移一层" onClick={(e) => onMove(e, 'down')}>↓</button>
                  <button type="button" data-layer-move="bottom" title="置于底层" onClick={(e) => onMove(e, 'bottom')}>⇊</button>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
