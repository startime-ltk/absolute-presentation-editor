/**
 * 画布键盘：方向键微调 / Delete / Backspace / Ctrl+G 编组 / Ctrl+Shift+G 解组。
 *
 * 从 Canvas.tsx 原样搬出（S8-A，纯搬家）。规则不变：
 * - 编辑态（editingId !== null）与输入控件内一律不响应（快捷键让路给浏览器）；
 * - shiftKey 把步长从 1 提到 10；
 * - 位移只作用于「选中集 + 其子节点 − 锁定节点」，一次 moveMany 进撤销栈一步。
 */

import { useEffect } from 'react';
import type { ID } from '../../model/types';
import { selectCurrentSlide, useDocStore } from '../../store/docStore';
import { useUiStore } from '../../store/uiStore';
import { isTypingTarget } from '../../utils/keyboard';
import { movableIds } from './useCanvasPointer';

export const useCanvasKeyboard = (): void => {
  const slide = useDocStore(selectCurrentSlide);
  const moveMany = useDocStore((state) => state.moveMany);
  const deleteNodes = useDocStore((state) => state.deleteNodes);
  const groupSelection = useDocStore((state) => state.groupSelection);
  const ungroup = useDocStore((state) => state.ungroup);
  const copySelection = useDocStore((state) => state.copySelection);
  const pasteClipboard = useDocStore((state) => state.pasteClipboard);

  const editingId = useUiStore((state) => state.editingId);
  const selectedIds = useUiStore((state) => state.selectedIds);
  const select = useUiStore((state) => state.select);
  const selectMany = useUiStore((state) => state.selectMany);

  const nodes = slide ? slide.nodes : [];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (editingId !== null) return;
      if (isTypingTarget(event.target as HTMLElement | null)) return;
      if (selectedIds.length === 0) return;

      // Ctrl+G 编组 / Ctrl+Shift+G 解组（mac 上同样吃 Cmd）。
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        if (event.shiftKey) {
          const groups = selectedIds.filter((id) => {
            const node = nodes.find((item) => item.id === id);
            return node !== undefined && node.type === 'group';
          });
          const freed: ID[] = [];
          for (const groupId of groups) {
            for (const childId of ungroup(groupId)) {
              if (!freed.includes(childId)) freed.push(childId);
            }
          }
          if (freed.length > 0) selectMany(freed);
          else if (groups.length > 0) select(null);
          return;
        }
        const created = groupSelection(selectedIds);
        if (created !== null) select(created);
        return;
      }

      // v3.6.2：复制 / 粘贴 / 剪切 / 直接复制（mac 用 Cmd）。
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const k = event.key.toLowerCase();
        if (k === 'c') {
          event.preventDefault();
          copySelection(selectedIds);
          return;
        }
        if (k === 'x') {
          event.preventDefault();
          copySelection(selectedIds);
          deleteNodes(selectedIds);
          select(null);
          return;
        }
        if (k === 'v') {
          event.preventDefault();
          const pasted = pasteClipboard();
          if (pasted.length > 0) selectMany(pasted);
          return;
        }
        if (k === 'd') {
          event.preventDefault();
          copySelection(selectedIds);
          const dup = pasteClipboard();
          if (dup.length > 0) selectMany(dup);
          return;
        }
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteNodes(selectedIds);
        select(null);
        return;
      }

      const step = event.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      switch (event.key) {
        case 'ArrowLeft':
          dx = -step;
          break;
        case 'ArrowRight':
          dx = step;
          break;
        case 'ArrowUp':
          dy = -step;
          break;
        case 'ArrowDown':
          dy = step;
          break;
        default:
          return;
      }
      event.preventDefault();
      const ids = movableIds(selectedIds, nodes);
      if (ids.length === 0) return;
      const moves = ids.map((id) => ({ id, dx, dy }));
      moveMany(moves);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelection, deleteNodes, editingId, groupSelection, moveMany, nodes, pasteClipboard, select, selectMany, selectedIds, ungroup]);
};
