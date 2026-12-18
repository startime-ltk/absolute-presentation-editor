/**
 * GAP2-P1：多选对齐 / 分布工具条。
 *
 * 只有选中集 ≥2 个节点时才渲染。所有按钮都走 docStore.alignSelected()，
 * 由 ops.alignNodes 纯函数直接改绝对坐标，再经 applyDoc 进入撤销栈。
 * data-align 是验收用的稳定钩子，不依赖按钮文案。
 */

import type { AlignMode } from '../../model/ops';
import { useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';

interface AlignButton {
  mode: AlignMode;
  label: string;
  title: string;
}

const BUTTONS: ReadonlyArray<AlignButton> = [
  { mode: 'left', label: '左对齐', title: '左对齐：所有节点的左边缘对齐到包围盒左边缘' },
  { mode: 'center-h', label: '水平居中', title: '水平居中：所有节点中心对齐到包围盒水平中心' },
  { mode: 'right', label: '右对齐', title: '右对齐：所有节点的右边缘对齐到包围盒右边缘' },
  { mode: 'top', label: '顶部对齐', title: '顶部对齐：所有节点的上边缘对齐到包围盒上边缘' },
  { mode: 'center-v', label: '垂直居中', title: '垂直居中：所有节点中心对齐到包围盒垂直中心' },
  { mode: 'bottom', label: '底部对齐', title: '底部对齐：所有节点的下边缘对齐到包围盒下边缘' },
  { mode: 'dist-h', label: '水平等距', title: '水平等距：按中心点排序，首尾不动、中间均匀分布' },
  { mode: 'dist-v', label: '垂直等距', title: '垂直等距：按中心点排序，首尾不动、中间均匀分布' },
];

export default function AlignBar() {
  const selectedIds = useUiStore((s) => s.selectedIds);
  const alignSelected = useDocStore((s) => s.alignSelected);
  const count = selectedIds.length;

  if (count < 2) return null;

  return (
    <div className="insp-section align-bar-wrap" data-align-bar="true">
      <div className="insp-title">对齐 / 分布（已选中 {count} 个）</div>
      <div className="align-bar">
        {BUTTONS.map((b) => (
          <button
            key={b.mode}
            type="button"
            className="align-btn"
            data-align={b.mode}
            title={b.title}
            aria-label={b.label}
            onClick={() => alignSelected(selectedIds.slice(), b.mode)}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}
