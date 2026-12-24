/**
 * GAP2D-P1：拼写检查面板（fixed 浮层，挂在 App 状态栏入口）。
 *
 * 纯只读：issues 由 spellCheckDoc(doc) 现算，不写文档、不进撤销栈。
 * 点条目 → 切到 issue 所在页 + 选中对应节点（复用 FindReplaceDialog.focusMatch 的写法）。
 * Esc / 面板右上角 × 关闭；开合状态由 App 本地 state 持有。
 */

import { useEffect, useMemo, useRef } from 'react';
import { spellCheckDoc } from '../utils/spellcheck';
import { useFocusTrap } from '../utils/focusTrap';
import type { SpellIssue } from '../utils/spellcheck';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';

export interface SpellcheckPanelProps {
  onClose: () => void;
}

const KIND_LABEL: Record<SpellIssue['kind'], string> = {
  typo: '错别字',
  repeat: '重复字',
  space: '空格',
};

export default function SpellcheckPanel({ onClose }: SpellcheckPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const doc = useDocStore((s) => s.doc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const stopEdit = useUiStore((s) => s.stopEdit);
  const select = useUiStore((s) => s.select);

  const issues = useMemo(() => spellCheckDoc(doc), [doc]);

  // Esc 关闭（捕获阶段，先于放映 / 其他快捷键处理）。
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

  const focusIssue = (issue: SpellIssue) => {
    const slide = doc.slides[issue.slideIndex];
    if (!slide || !slide.nodes.some((n) => n.id === issue.nodeId)) return;
    stopEdit();
    setCurrentSlide(slide.id);
    select(issue.nodeId);
    window.requestAnimationFrame(() => {
      const el = document.querySelector(`[data-node-id="${issue.nodeId}"]`);
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', inline: 'center' });
    });
  };

  return (
    <div
      className="spellcheck-panel"
      data-spellcheck-panel="true"
      data-spellcheck-count={issues.length}
      role="dialog"
      aria-modal="true"
      aria-label="拼写检查"
      ref={panelRef}
    >
      <div className="spellcheck-head">
        <span className="spellcheck-title">拼写检查 · 共 {issues.length} 项</span>
        <button
          type="button"
          className="spellcheck-close"
          data-spellcheck-close="true"
          onClick={onClose}
          title="关闭 (Esc)"
        >
          ×
        </button>
      </div>
      <div className="spellcheck-list" data-spellcheck-list="true">
        {issues.length === 0 ? (
          <div className="spellcheck-empty" data-spellcheck-empty="true">未发现问题</div>
        ) : (
          issues.map((issue, i) => (
            <button
              key={`${issue.slideIndex}:${issue.nodeId}:${issue.kind}:${issue.match}:${i}`}
              type="button"
              className="spellcheck-item"
              data-spellcheck-item="true"
              data-kind={issue.kind}
              data-slide-index={issue.slideIndex}
              data-node-id={issue.nodeId}
              onClick={() => focusIssue(issue)}
              title="点击定位到该对象"
            >
              <span className="spellcheck-kind">{KIND_LABEL[issue.kind]}</span>
              <span className="spellcheck-msg">{issue.message}</span>
              <span className="spellcheck-meta">第 {issue.slideIndex + 1} 页 · 原文「{issue.match}」</span>
            </button>
          ))
        )}
      </div>
      <div className="spellcheck-foot">只读检查 · 点击条目定位到对应对象</div>
    </div>
  );
}
