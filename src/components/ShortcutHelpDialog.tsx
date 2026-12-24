/**
 * GAP2D-P2：快捷键一览（模态弹层，挂在 App 状态栏入口）。
 *
 * 键位全部按实现实际抄写，来源：
 *  - src/hooks/useHistoryShortcuts.ts  → Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y
 *  - electron/main.ts installMenu()    → Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Shift+S、Ctrl+X/C/V、F5
 *  - src/App.tsx                       → F5 放映、? 打开本对话框
 *  - src/components/Present.tsx handleKey() → 放映时 S / P / C / R / W、Esc 退出
 *
 * Esc 或点遮罩关闭；点对话框内部不关闭（stopPropagation）。
 */

import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../utils/focusTrap';
import { comboOf, clearShortcutPrefs, DEFAULT_SHORTCUT_PREFS, loadShortcutPrefs, saveShortcutPrefs } from '../utils/shortcutPrefs';
import type { ShortcutPrefs } from '../utils/shortcutPrefs';

export interface ShortcutHelpDialogProps {
  onClose: () => void;
}

interface ShortcutRow {
  keys: string;
  desc: string;
}

interface ShortcutGroup {
  title: string;
  rows: ShortcutRow[];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: '文件',
    rows: [
      { keys: 'Ctrl+N', desc: '新建演示文稿' },
      { keys: 'Ctrl+O', desc: '打开 .ape 项目' },
      { keys: 'Ctrl+S', desc: '保存 .ape 项目' },
      { keys: 'Ctrl+Shift+S', desc: '另存为 .ape 项目' },
    ],
  },
  {
    title: '编辑',
    rows: [
      { keys: 'Ctrl+Z', desc: '撤销' },
      { keys: 'Ctrl+Shift+Z', desc: '重做' },
      { keys: 'Ctrl+Y', desc: '重做（等价键）' },
      { keys: 'Ctrl+X', desc: '剪切' },
      { keys: 'Ctrl+C', desc: '复制' },
      { keys: 'Ctrl+V', desc: '粘贴' },
      { keys: 'Ctrl+D', desc: '直接复制选中对象' },
      { keys: 'Ctrl+G', desc: '编组选中对象' },
      { keys: 'Ctrl+Shift+G', desc: '解组' },
      { keys: 'Delete / Backspace', desc: '删除选中对象' },
      { keys: '方向键', desc: '微调位置（Shift 加速 10 倍）' },
    ],
  },
  {
    title: '视图',
    rows: [
      { keys: 'F5', desc: '开始放映' },
      { keys: 'Esc', desc: '退出放映 / 关闭对话框' },
      { keys: '?', desc: '打开快捷键一览' },
    ],
  },
  {
    title: '放映时',
    rows: [
      { keys: 'S', desc: '切换演讲者视图' },
      { keys: 'P', desc: '切换画笔' },
      { keys: 'C', desc: '清空画笔' },
      { keys: 'R', desc: '开始 / 结束排练计时' },
      { keys: 'W', desc: '打开演讲者窗口' },
    ],
  },
];

/** e2e 断言用：总条数（23）。 */
export const SHORTCUT_ROW_COUNT = GROUPS.reduce((sum, g) => sum + g.rows.length, 0);

export default function ShortcutHelpDialog({ onClose }: ShortcutHelpDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [prefs, setPrefs] = useState<ShortcutPrefs | null>(() => loadShortcutPrefs());
  const [recording, setRecording] = useState<'undo' | 'redo' | null>(null);
  useFocusTrap(dialogRef, true);
  useEffect(() => {
    if (recording === null) return;
    const onRec = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setRecording(null);
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const next: ShortcutPrefs = { ...(prefs ?? DEFAULT_SHORTCUT_PREFS), [recording]: comboOf(event) };
      saveShortcutPrefs(next);
      setPrefs(next);
      setRecording(null);
    };
    window.addEventListener('keydown', onRec, true);
    return () => window.removeEventListener('keydown', onRec, true);
  }, [recording, prefs]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      className="shortcut-overlay"
      data-shortcut-help="true"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="shortcut-dialog"
        data-shortcut-dialog="true"
        role="dialog"
        aria-modal="true"
        aria-label="快捷键一览"
        data-shortcut-count={SHORTCUT_ROW_COUNT}
        ref={dialogRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shortcut-head">
          <span className="shortcut-title">快捷键一览</span>
          <button
            type="button"
            className="shortcut-close"
            data-shortcut-help-close="true"
            onClick={onClose}
            title="关闭 (Esc)"
          >
            ×
          </button>
        </div>
        <div className="shortcut-body">
          {GROUPS.map((group) => (
            <section key={group.title} className="shortcut-group">
              <h3 className="shortcut-group-title">{group.title}</h3>
              <ul className="shortcut-list">
                {group.rows.map((row) => (
                  <li key={row.keys + row.desc} className="shortcut-row" data-shortcut-row="true">
                    <kbd className="shortcut-key">{row.keys}</kbd>
                    <span className="shortcut-desc">{row.desc}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="shortcut-custom" data-shortcut-custom="true">
          <div className="shortcut-custom-title">快捷键自定义（撤销 / 重做）</div>
          <div className="shortcut-custom-row">
            <span>撤销</span>
            <button type="button" className="shortcut-record" data-shortcut-record="undo" onClick={() => setRecording('undo')}>
              {recording === 'undo' ? '请按键…' : (prefs?.undo ?? DEFAULT_SHORTCUT_PREFS.undo)}
            </button>
            <span>重做</span>
            <button type="button" className="shortcut-record" data-shortcut-record="redo" onClick={() => setRecording('redo')}>
              {recording === 'redo' ? '请按键…' : (prefs?.redo ?? DEFAULT_SHORTCUT_PREFS.redo)}
            </button>
            <button type="button" className="shortcut-record" data-shortcut-reset="true" onClick={() => { clearShortcutPrefs(); setPrefs(null); }}>
              恢复默认
            </button>
          </div>
        </div>
        <div className="shortcut-foot">Esc 或点遮罩关闭 · 放映快捷键仅在放映时生效</div>
      </div>
    </div>
  );
}
