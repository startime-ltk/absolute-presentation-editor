/**
 * 撤销 / 重做快捷键。
 *
 * 绑定：
 * - Ctrl+Z（mac 上 Cmd+Z）→ 撤销
 * - Ctrl+Shift+Z / Ctrl+Y   → 重做
 *
 * 作用域（任务书 3.4）：焦点在 input / textarea / select / contenteditable 内时**不拦截**，
 * 让浏览器自己做原生文本撤销；其余情况才 preventDefault 后执行文档撤销。
 */

import { useEffect } from 'react';
import { useDocStore } from '../store/docStore';
import { isTypingTarget } from '../utils/keyboard';
import { comboOf, loadShortcutPrefs } from '../utils/shortcutPrefs';

export const useHistoryShortcuts = (): void => {
  const undo = useDocStore((state) => state.undo);
  const redo = useDocStore((state) => state.redo);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier || event.altKey) return;

      // 输入态：放行给浏览器（原生文本撤销 / 重做）。
      if (isTypingTarget(event.target as HTMLElement | null)) return;

      // v3.23.0：用户自定义过快捷键 → 按自定义表匹配（不再走默认）
      const prefs = loadShortcutPrefs();
      if (prefs) {
        const combo = comboOf(event);
        if (combo === prefs.undo) {
          event.preventDefault();
          undo();
          return;
        }
        if (combo === prefs.redo) {
          event.preventDefault();
          redo();
          return;
        }
        return;
      }

      // 用 event.key 的小写形式：Shift+Z 在多数键盘上仍然是 'z'（部分布局会是 'Z'）。
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;

      if (key === 'y') {
        if (event.shiftKey) return;
        event.preventDefault();
        redo();
        return;
      }

      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, undo]);
};
