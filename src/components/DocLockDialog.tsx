/**
 * v3.26.5：文档加密对话框（桌面端）。
 * mode='set'：设置新密码 / 清除密码；mode='unlock'：打开加密 .ape 时输入密码。
 */
import { useState } from 'react';
import { useDocStore } from '../store/docStore';
import { setCurrentPath } from '../storage/desktop';
import type { Doc } from '../model/types';

export interface DocLockDialogProps {
  mode: 'set' | 'unlock';
  path?: string;
  onClose: () => void;
  onUnlocked?: (doc: Doc) => void;
}

export default function DocLockDialog({ mode, path, onClose, onUnlocked }: DocLockDialogProps) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  const applySet = async (): Promise<void> => {
    const bridge = window.ape;
    if (!bridge) return;
    if (!pw) {
      setErr('请输入密码');
      return;
    }
    if (pw !== pw2) {
      setErr('两次输入的密码不一致');
      return;
    }
    setBusy(true);
    try {
      await bridge.setPassword(pw);
      // v3.26.12：走另存框（saveAs=true），不吃 main 的 currentSavePath ——
      // 防「新建文档后点设置密码并保存」把上一份打开的文件覆盖。
      const r = await bridge.saveFile(useDocStore.getState().doc, true);
      if (!r) {
        await bridge.setPassword(null); // 取消另存 → 回滚密码，防下次保存被误加密
        setBusy(false);
        return;
      }
      setCurrentPath(r.path);
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  };

  const applyClear = async (): Promise<void> => {
    const bridge = window.ape;
    if (!bridge) return;
    setBusy(true);
    try {
      await bridge.setPassword(null);
      const r = await bridge.saveFile(useDocStore.getState().doc, true);
      if (r) setCurrentPath(r.path);
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  };

  const applyUnlock = async (): Promise<void> => {
    const bridge = window.ape;
    if (!bridge || !path) return;
    if (!pw) {
      setErr('请输入密码');
      return;
    }
    setBusy(true);
    try {
      const doc = await bridge.loadPath(path, pw);
      onUnlocked?.(doc);
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  };

  return (
    <div className="shortcut-overlay" data-lock-dialog="true" role="presentation" onClick={onClose}>
      <div
        className="shortcut-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'set' ? '文档加密' : '输入密码'}
        style={{ width: 360, padding: 20 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcut-head">
          <span className="shortcut-title">{mode === 'set' ? '文档加密' : '该文档已加密'}</span>
          <button type="button" className="shortcut-close" data-lock-close="true" onClick={onClose} title="关闭 (Esc)">
            ×
          </button>
        </div>
        {mode === 'set' ? (
          <>
            <div className="field-row">
              <span className="field-label">新密码</span>
              <input type="password" className="num-input" data-lock-pw="true" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <div className="field-row">
              <span className="field-label">确认密码</span>
              <input type="password" className="num-input" data-lock-pw2="true" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
            <div className="seg-row">
              <button type="button" className="seg seg--on" data-lock-apply="true" disabled={busy} onClick={() => void applySet()}>
                设置密码并保存
              </button>
              <button type="button" className="seg" data-lock-clear="true" disabled={busy} onClick={() => void applyClear()}>
                清除密码
              </button>
            </div>
            <div className="insp-note">设密码后保存的 .ape 会被 AES-GCM 加密（打开时需输入密码）；清除密码后保存即恢复明文。</div>
          </>
        ) : (
          <>
            <div className="field-row">
              <span className="field-label">密码</span>
              <input type="password" className="num-input" data-lock-pw="true" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <div className="seg-row">
              <button type="button" className="seg seg--on" data-lock-unlock="true" disabled={busy} onClick={() => void applyUnlock()}>
                解锁打开
              </button>
            </div>
          </>
        )}
        {err ? (
          <div className="insp-note" data-lock-error="true" style={{ color: '#d33' }}>
            {err}
          </div>
        ) : null}
      </div>
    </div>
  );
}
