/**
 * v3.23.0：快捷键自定义（撤销 / 重做）。
 *
 * 本地 localStorage 持久化；存的是组合键字符串（如 'ctrl+shift+z'）。
 * 未设置时回退到默认行为：Ctrl+Z 撤销，Ctrl+Shift+Z 或 Ctrl+Y 重做。
 */
export interface ShortcutPrefs {
  undo: string;
  redo: string;
}

const KEY = 'ape.shortcut.prefs.v1';

export const DEFAULT_SHORTCUT_PREFS: ShortcutPrefs = { undo: 'ctrl+z', redo: 'ctrl+shift+z' };

export const comboOf = (event: KeyboardEvent): string => {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('ctrl');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(event.key.toLowerCase());
  return parts.join('+');
};

export const loadShortcutPrefs = (): ShortcutPrefs | null => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Partial<ShortcutPrefs>;
    if (typeof obj.undo === 'string' && typeof obj.redo === 'string' && obj.undo && obj.redo) {
      return { undo: obj.undo, redo: obj.redo };
    }
  } catch {
    /* 损坏的偏好 → 当没设置 */
  }
  return null;
};

export const saveShortcutPrefs = (prefs: ShortcutPrefs): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* 存不下就仅本次有效 */
  }
};

export const clearShortcutPrefs = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
};
