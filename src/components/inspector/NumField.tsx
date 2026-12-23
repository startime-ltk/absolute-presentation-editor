/**
 * 属性面板的原子件（各 Section 共用）：
 * 1. `NumField`：数字输入框（本地草稿 + 回车 / 失焦提交，Esc 还原）；
 * 2. `resolvePanelColor`：把 `@text` 这类主题引用解析成「显示用」的具体色值。
 *
 * 为什么颜色解析放在这里：面板里每个 Section 都要用它给 `<input type="color">` 取值，
 * 而它只服务面板（比 NodeView.resolveColor 多一道 hex 校验：`<input type=color>` 收不含
 * 非法值），所以跟数字框一起作为面板最小构件发在这里，而不是在六个 Section 里各留一份。
 *
 * 重要：**只做显示用解析**。一进面板绝不把 `@text` 改写成 hex，
 * 只有用户主动改色时才写入具体颜色（否则主题引用会被悄悄固化）。
 */

import { useEffect, useState } from 'react';
import type { Theme } from '../../model/types';

const THEME_KEYS: Record<string, keyof Theme['colors']> = {
  '@bg': 'bg',
  '@text': 'text',
  '@accent': 'accent',
  '@muted': 'muted',
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** 面板显示用颜色解析：主题引用 → 主题色，合法 hex 原样，其余回退到正文色。 */
export const resolvePanelColor = (value: string, theme: Theme): string => {
  if (!value) return theme.colors.text;
  if (value.charAt(0) === '@') {
    const key = THEME_KEYS[value];
    return key ? theme.colors[key] : theme.colors.text;
  }
  return HEX.test(value) ? value : theme.colors.text;
};

export interface NumFieldProps {
  label: string;
  value: number;
  min?: number;
  decimals?: number;
  onCommit: (next: number) => void;
  /** v3.17.0：可选 data 名（e2e 定位用）。 */
  dataName?: string;
}

export function NumField({ label, value, min, decimals = 0, onCommit, dataName }: NumFieldProps) {
  const fmt = (v: number): string => (decimals > 0 ? v.toFixed(decimals) : String(Math.round(v)));
  const [draft, setDraft] = useState<string>(() => fmt(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) setDraft(fmt(value));
  }, [value, focused]);

  const commit = () => {
    const raw = draft.trim();
    if (raw === '') {
      setDraft(fmt(value));
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setDraft(fmt(value));
      return;
    }
    const next = min !== undefined && n < min ? min : n;
    setDraft(fmt(next));
    if (next === value) return;
    onCommit(next);
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        className="num-input"
        data-numfield={dataName}
        value={draft}
        step={decimals > 0 ? 0.1 : 1}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(fmt(value));
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
