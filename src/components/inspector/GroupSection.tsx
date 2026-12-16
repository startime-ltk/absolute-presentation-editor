/**
 * 组合属性：子对象数 / 位置 / 尺寸（只读）。
 *
 * 组合的 box 是子对象的包围盒（A3），改它不会带着子对象一起缩放，
 * 所以这里一律只读展示，不给数字输入框（A6 要求「只读尺寸」）。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）。
 */

import type { GroupNode } from '../../model/types';

export interface GroupSectionProps {
  node: GroupNode;
}

export default function GroupSection({ node }: GroupSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">组合</div>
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
    </div>
  );
}
