/**
 * v3.26.6：修订面板 —— 修订模式开关 + 逐条接受/拒绝。
 * 接受 = 保留新文本删记录；拒绝 = 把 run 文本回滚为 before 再删记录。
 * 文档写走 replaceDoc（一步撤销）+ setCurrentSlide 还原当前页。
 */
import { useRef } from 'react';
import { useDocStore } from '../store/docStore';
import { useFocusTrap } from '../utils/focusTrap';
import type { Doc, Revision, TextNode } from '../model/types';

export interface RevisionsPanelProps {
  onClose: () => void;
}

export default function RevisionsPanel({ onClose }: RevisionsPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const doc = useDocStore((s) => s.doc);
  const replaceDoc = useDocStore((s) => s.replaceDoc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const revisions = doc.revisions ?? [];

  const writeDoc = (next: Doc, slideId?: string): void => {
    const cur = useDocStore.getState().currentSlideId;
    replaceDoc({ ...next, meta: { ...next.meta, modified: new Date().toISOString() } });
    setCurrentSlide(slideId ?? cur);
  };

  const toggleTrack = (): void => {
    const next: Doc = { ...doc };
    if (next.trackChanges) delete next.trackChanges;
    else next.trackChanges = true;
    writeDoc(next);
  };

  const accept = (rev: Revision): void => {
    writeDoc({ ...doc, revisions: revisions.filter((r) => r.id !== rev.id) });
  };

  const reject = (rev: Revision): void => {
    const slides = doc.slides.map((s) => {
      if (s.id !== rev.slideId) return s;
      return {
        ...s,
        nodes: s.nodes.map((n) => {
          if (n.id !== rev.nodeId || n.type !== 'text') return n;
          const tn = n as TextNode;
          // v3.26.12：整段文本修订 → 拒绝时整段还原（不再按 run 下标 → 多 run 塌成单 run 时不会丢字）
          const first = tn.runs[0];
          const runs = [{ ...(first ?? { t: '' }), t: rev.before }];
          return { ...tn, runs };
        }),
      };
    });
    writeDoc({ ...doc, slides, revisions: revisions.filter((r) => r.id !== rev.id) }, rev.slideId);
  };

  const acceptAll = (): void => writeDoc({ ...doc, revisions: [] });

  return (
    <div className="comments-panel" data-revisions-panel="true" role="dialog" aria-modal="true" aria-label="修订" ref={panelRef}>
      <div className="comments-head">
        <span className="comments-title">修订 · {revisions.length} 条</span>
        <button type="button" className="comments-close" data-revisions-close="true" onClick={onClose} title="关闭">
          ×
        </button>
      </div>
      <div className="seg-row">
        <button
          type="button"
          className={doc.trackChanges ? 'seg seg--on' : 'seg'}
          data-track-toggle="true"
          onClick={toggleTrack}
        >
          修订模式：{doc.trackChanges ? '开' : '关'}
        </button>
        {revisions.length > 0 ? (
          <button type="button" className="seg" data-rev-accept-all="true" onClick={acceptAll}>
            全部接受
          </button>
        ) : null}
      </div>
      {revisions.length === 0 ? (
        <div className="comments-empty" data-revisions-empty="true">
          {doc.trackChanges ? '修订模式已开：编辑文本后这里会列出改动' : '没有修订记录（打开修订模式后编辑文本开始记录）'}
        </div>
      ) : (
        revisions.map((rev) => (
          <div key={rev.id} className="comment-item" data-rev-item={rev.id}>
            <div className="comment-row">
              <span className="comment-text">
                <del style={{ color: '#d33' }}>{rev.before || '（空）'}</del>
                {' → '}
                <ins style={{ color: '#0a7d32' }}>{rev.after || '（空）'}</ins>
              </span>
              <button type="button" className="comment-mini" data-rev-accept={rev.id} onClick={() => accept(rev)}>
                接受
              </button>
              <button type="button" className="comment-mini" data-rev-reject={rev.id} onClick={() => reject(rev)}>
                拒绝
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
