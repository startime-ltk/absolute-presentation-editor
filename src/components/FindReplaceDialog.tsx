/**
 * GAP2-P4：查找 / 替换面板。
 *
 * 遍历整份文档所有 TextNode 的 runs（大小写不敏感），命中即选中对应节点并滚动到；
 * 替换走 docStore → ops.replaceTextMatches → applyDoc，因此可 Ctrl+Z 一步回退。
 * 面板是纯视图，开合状态在 uiStore（showFind），不进文档。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { TextMatch } from '../model/ops';
import { findTextMatches } from '../model/ops';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { useFocusTrap } from '../utils/focusTrap';

export default function FindReplaceDialog() {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [cursor, setCursor] = useState(0);
  const [status, setStatus] = useState('');

  const doc = useDocStore((s) => s.doc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const replaceTextAt = useDocStore((s) => s.replaceTextAt);
  const replaceTextAll = useDocStore((s) => s.replaceTextAll);
  const select = useUiStore((s) => s.select);
  const stopEdit = useUiStore((s) => s.stopEdit);
  const toggleFind = useUiStore((s) => s.toggleFind);

  const matches = useMemo(() => findTextMatches(doc, query), [doc, query]);

  useEffect(() => {
    setCursor(0);
    setStatus('');
  }, [query]);

  const focusMatch = useCallback(
    (match: TextMatch) => {
      stopEdit();
      setCurrentSlide(match.slideId);
      select(match.nodeId);
      window.requestAnimationFrame(() => {
        const el = document.querySelector(`[data-node-id="${match.nodeId}"]`);
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', inline: 'center' });
      });
    },
    [select, setCurrentSlide, stopEdit],
  );

  const findNext = () => {
    if (matches.length === 0) {
      setStatus('未找到');
      return;
    }
    const index = cursor % matches.length;
    setCursor(index + 1);
    setStatus(`第 ${index + 1} / ${matches.length} 处`);
    focusMatch(matches[index]);
  };

  const replaceOne = () => {
    if (matches.length === 0) {
      setStatus('未找到');
      return;
    }
    const index = cursor % matches.length;
    const match = matches[index];
    focusMatch(match);
    const changed = replaceTextAt(match, replacement);
    setStatus(changed ? `已替换第 ${index + 1} 处` : '替换未生效');
    setCursor(index);
  };

  const replaceAll = () => {
    const count = replaceTextAll(query, replacement);
    setStatus(count > 0 ? `已替换 ${count} 处` : '未找到可替换文本');
    setCursor(0);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      toggleFind();
    }
  };

  return (
    <div className="find-panel" data-find-panel="true" role="dialog" aria-modal="true" aria-label="查找替换" onKeyDown={onKeyDown} ref={panelRef}>
      <div className="find-head">
        <span>查找 / 替换</span>
        <button type="button" className="find-close" data-find-close="true" onClick={toggleFind} title="关闭 (Esc)">
          ×
        </button>
      </div>
      <div className="find-row">
        <input
          className="find-input"
          data-find-input="true"
          type="text"
          placeholder="查找文本"
          value={query}
          aria-label="查找文本"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="button" className="find-btn" data-find-next="true" onClick={findNext}>
          下一个
        </button>
      </div>
      <div className="find-row">
        <input
          className="find-input"
          data-replace-input="true"
          type="text"
          placeholder="替换为"
          value={replacement}
          aria-label="替换为"
          onChange={(event) => setReplacement(event.target.value)}
        />
        <button type="button" className="find-btn" data-replace-one="true" onClick={replaceOne}>
          替换
        </button>
        <button type="button" className="find-btn find-btn--primary" data-replace-all="true" onClick={replaceAll}>
          全部替换
        </button>
      </div>
      <div className="find-status" data-find-status="true">
        {status || `共 ${matches.length} 处命中（不区分大小写）`}
      </div>
    </div>
  );
}
