/**
 * 画布右键菜单：置顶 / 上移一层 / 下移一层 / 置底 / 删除。
 *
 * 从 Canvas.tsx 原样搬出（S8-A，纯搬家）。菜单本身只负责「画」和「关」：
 * - 打开时机与坐标由 Canvas 的 onContextMenu 决定（坐标是视口坐标，position: fixed）；
 * - 点菜单外面（捕获阶段）或按 Esc 关闭；
 * - 每个条目点完先执行动作，再关菜单（顺序与改造前一致）。
 */

import { useEffect } from 'react';
import type { ID } from '../../model/types';
import { useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';

export interface ContextMenuState {
  x: number;
  y: number;
  id: ID;
}

export interface CanvasContextMenuProps {
  /** null = 不显示。 */
  menu: ContextMenuState | null;
  onClose: () => void;
}

export default function CanvasContextMenu({ menu, onClose }: CanvasContextMenuProps) {
  const reorder = useDocStore((state) => state.reorder);
  const deleteNodes = useDocStore((state) => state.deleteNodes);
  const select = useUiStore((state) => state.select);

  // 点菜单外面关掉；按 Esc 也关掉。
  useEffect(() => {
    if (menu === null) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('.ctx-menu')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (menu === null) return null;

  return (
    <div className="ctx-menu" style={{ left: menu.x, top: menu.y }}>
      <button
        type="button"
        className="ctx-item"
        onClick={() => {
          reorder(menu.id, 'front');
          onClose();
        }}
      >
        置顶
      </button>
      <button
        type="button"
        className="ctx-item"
        onClick={() => {
          reorder(menu.id, 'forward');
          onClose();
        }}
      >
        上移一层
      </button>
      <button
        type="button"
        className="ctx-item"
        onClick={() => {
          reorder(menu.id, 'backward');
          onClose();
        }}
      >
        下移一层
      </button>
      <button
        type="button"
        className="ctx-item"
        onClick={() => {
          reorder(menu.id, 'back');
          onClose();
        }}
      >
        置底
      </button>
      <div className="ctx-sep" />
      <button
        type="button"
        className="ctx-item ctx-item--danger"
        onClick={() => {
          deleteNodes([menu.id]);
          select(null);
          onClose();
        }}
      >
        删除
      </button>
    </div>
  );
}
