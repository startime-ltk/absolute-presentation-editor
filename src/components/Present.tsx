/**
 * 编辑器内放映层。
 *
 * 关键决策（TASK-S6 第 5 节的建议，已采用）：**iframe + srcdoc 加载「导出时生成的那一份 HTML」**。
 * 于是「放映预览」与「导出产物」是同一份字节，不存在「预览对、导出错」的分叉；
 * 也不需要为放映再写一遍渲染或再复刻一遍键盘语义 —— 全部由导出脚本自己负责。
 *
 * 与宿主的两个约定：
 * 1. 放映层自己监听 Esc（焦点在宿主文档里时）收起。
 * 2. 焦点在 iframe 里时 Esc 由 iframe 内的放映脚本处理，它无法直接调用 React 的 onClose，
 *    所以用 `window.parent.postMessage('ape-exit', '*')` 通知宿主（导出脚本里的 exitToHost）。
 */

import { useEffect, useRef } from 'react';

export interface PresentProps {
  /** 与导出产物逐字相同的整份 HTML。 */
  html: string;
  /** 关闭放映层（Esc / 脚本通知）。 */
  onClose: () => void;
}

export default function Present({ html, onClose }: PresentProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data === 'ape-exit') onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('message', onMessage);
    };
  }, [onClose]);

  // 焦点交给 iframe，让键盘直接进放映脚本（否则方向键会落在编辑器上）。
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const timer = window.setTimeout(() => {
      try {
        frame.focus();
        const inner = frame.contentWindow;
        if (inner) inner.focus();
      } catch {
        /* 焦点抢不到也不影响：放映层自己也能收 Esc */
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="ape-present" role="dialog" aria-modal="true" aria-label="放映">
      <iframe
        ref={frameRef}
        className="ape-present-frame"
        title="放映"
        srcDoc={html}
        allow="fullscreen"
        allowFullScreen
      />
    </div>
  );
}
