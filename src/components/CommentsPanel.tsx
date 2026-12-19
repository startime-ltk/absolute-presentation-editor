/**
 * GAP3D：幻灯片批注（评论）面板（浮动层）。
 *
 * 契约：`Slide.comments?: SlideComment[]`（可选；旧文档没有该字段照常打开）。
 * 面板开关由 App 状态栏的 `data-toggle-comments` 按钮控制；列表绑定当前 slide 的 comments。
 * 增删走 replaceDoc（applyDoc 一步撤销）→ setCurrentSlide 还原当前页。
 */
import { useState } from 'react';
import { useDocStore } from '../store/docStore';
import type { Slide, SlideComment } from '../model/types';

const newCommentId = (): string =>
  'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export default function CommentsPanel() {
  const slideId = useDocStore((s) => s.currentSlideId);
  const slide = useDocStore((s) => s.doc.slides.find((x) => x.id === s.currentSlideId));
  const [draft, setDraft] = useState('');
  const comments = slide?.comments ?? [];

  const commit = (nextComments: SlideComment[]): void => {
    const state = useDocStore.getState();
    const cur = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!cur) return;
    const nextSlide: Slide = { ...cur, comments: nextComments };
    if (nextComments.length === 0) delete nextSlide.comments;
    const slides = state.doc.slides.map((s) => (s.id === cur.id ? nextSlide : s));
    state.replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    useDocStore.getState().setCurrentSlide(cur.id);
  };

  const addComment = (): void => {
    const text = draft.trim();
    if (text.length === 0) return;
    commit([...comments, { id: newCommentId(), text, created: new Date().toISOString() }]);
    setDraft('');
  };

  const removeComment = (id: string): void => {
    commit(comments.filter((c) => c.id !== id));
  };

  return (
    <div className="comments-panel" data-comments-panel="true" role="dialog" aria-label="当前幻灯片批注">
      <div className="comments-head">
        <span className="comments-title">批注 · 当前幻灯片</span>
        <span className="comments-hint" data-comments-count="true">
          {comments.length} 条
        </span>
      </div>
      <div className="comments-list">
        {comments.length === 0 ? (
          <div className="comments-empty" data-comments-empty="true">
            还没有批注
          </div>
        ) : (
          comments.map((c) => (
            <div key={c.id} className="comment-item" data-comment-item="true" data-comment-id={c.id}>
              <span className="comment-text">{c.text}</span>
              <button
                type="button"
                className="comment-del"
                data-comment-del={c.id}
                title="删除此批注"
                onClick={() => removeComment(c.id)}
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
      <div className="comments-add">
        <input
          className="comments-input"
          data-comment-input="true"
          value={draft}
          placeholder="写一条批注…"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addComment();
            }
          }}
        />
        <button type="button" className="comments-add-btn" data-comment-add="true" onClick={addComment}>
          添加
        </button>
      </div>
      <div className="comments-footnote" data-comments-slide={slideId}>
        批注只随 .ape 保存，不进导出 HTML
      </div>
    </div>
  );
}
