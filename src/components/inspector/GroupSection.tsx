/**
 * 组合属性：子对象数 / 位置 / 尺寸（只读）。
 *
 * 组合的 box 是子对象的包围盒（A3），改它不会带着子对象一起缩放，
 * 所以这里一律只读展示，不给数字输入框（A6 要求「只读尺寸」）。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）。
 *
 * v3.7.2：SmartArt 近似组合（node.smartArt）额外显示「数据编辑」窗格，
 * 列出组内文本子节点，可编辑文本、实时重绘画布。
 */

import type { GroupNode, Node, TextNode } from '../../model/types';

export interface GroupSectionProps {
  node: GroupNode;
  /** v3.7.2：按 id 取子节点（用于 SmartArt 数据编辑）。 */
  nodesById?: Map<string, Node>;
  /** v3.7.2：编辑 SmartArt 组内某文本节点的文字。 */
  onSmartArtText?: (childId: string, text: string) => void;
  /** v3.14.0：SmartArt 文本层级升级 / 降级（delta = -1 / +1）。 */
  onSmartArtLevel?: (childId: string, delta: number) => void;
}

const SA_LABEL: Record<string, string> = {
  process: '流程', cycle: '循环', hierarchy: '层级', list: '列表',
};

export default function GroupSection({ node, nodesById, onSmartArtText, onSmartArtLevel }: GroupSectionProps) {
  const textChildren: TextNode[] = node.smartArt && nodesById
    ? node.children
        .map((id) => nodesById.get(id))
        .filter((n): n is TextNode => !!n && n.type === 'text')
    : [];
  return (
    <div className="insp-section">
      <div className="insp-title">{node.smartArt ? `SmartArt · ${SA_LABEL[node.smartArt] ?? node.smartArt}` : '组合'}</div>
      <div className="kv">
        <span className="kv-k">子对象</span>
        <span className="kv-v">{node.children.length} 个</span>
      </div>
      <div className="kv">
        <span className="kv-k">位置</span>
        <span className="kv-v">
          {Math.round(node.box.x)}, {Math.round(node.box.y)}
        </span>
      </div>
      <div className="kv">
        <span className="kv-k">尺寸</span>
        <span className="kv-v">
          {Math.round(node.box.w)} × {Math.round(node.box.h)} px
        </span>
      </div>
      <div className="insp-note">尺寸取自子对象包围盒，只读。Ctrl+Shift+G 解组。</div>

      {/* v3.7.2：SmartArt 数据编辑窗格 —— 编辑组内文本，实时重绘 */}
      {node.smartArt ? (
        <div className="smartart-data" data-smartart-data="true">
          <div className="insp-title">数据 · {textChildren.length} 项</div>
          {textChildren.map((child, i) => (
            <div key={child.id} className="smartart-data-row" data-smartart-row={child.id}>
              <span className="smartart-data-idx">{i + 1}</span>
              <span className="smartart-data-level" data-smartart-level={child.id}>
                L{(child.style.level ?? 0) + 1}
              </span>
              <input
                className="num-input"
                data-smartart-input={child.id}
                aria-label={`SmartArt 第 ${i + 1} 项`}
                value={child.runs.map((r) => r.t).join('')}
                onChange={(e) => onSmartArtText?.(child.id, e.target.value)}
              />
              <button
                type="button"
                className="smartart-data-del"
                data-smartart-promote={child.id}
                title="升级"
                disabled={(child.style.level ?? 0) <= 0}
                onClick={() => onSmartArtLevel?.(child.id, -1)}
              >↑</button>
              <button
                type="button"
                className="smartart-data-del"
                data-smartart-demote={child.id}
                title="降级"
                disabled={(child.style.level ?? 0) >= 2}
                onClick={() => onSmartArtLevel?.(child.id, 1)}
              >↓</button>
              <button
                type="button"
                className="smartart-data-del"
                data-smartart-del={child.id}
                title="清空此项文本"
                onClick={() => onSmartArtText?.(child.id, '')}
              >
                ×
              </button>
            </div>
          ))}
          <div className="insp-note">改文字会实时更新画布；Ctrl+Z 可逐步撤销。</div>
        </div>
      ) : null}
    </div>
  );
}