/**
 * v3.23.0：对话框焦点圈闭（无障碍键盘导航）。
 *
 * 打开时把焦点移进容器里的第一个可聚焦元素；Tab / Shift+Tab 在容器内循环；
 * 卸载时把焦点还给打开前的元素。只做键盘焦点，不改任何视觉。
 */
import { useEffect } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export const useFocusTrap = (ref: RefObject<HTMLElement | null>, active = true, autoFocus = true): void => {
  useEffect(() => {
    if (!active) return;
    const root = ref.current;
    if (!root) return;
    const prev = document.activeElement as HTMLElement | null;
    const list = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (autoFocus) {
      const first = list()[0];
      if (first) first.focus();
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return;
      const items = list();
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLElement);
      let next = idx + (event.shiftKey ? -1 : 1);
      if (next < 0) next = items.length - 1;
      if (next >= items.length) next = 0;
      event.preventDefault();
      items[next].focus();
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) prev.focus();
    };
  }, [ref, active]);
};
