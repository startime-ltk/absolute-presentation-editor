/**
 * GAP3D：幻灯片批注（评论）面板（浮动层）。
 *
 * 契约：`Slide.comments?: SlideComment[]`（可选；旧文档没有该字段照常打开）。
 * 面板开关由 App 状态栏的 `data-toggle-comments` 按钮控制；列表绑定当前 slide 的 comments。
 * 增删走 replaceDoc（applyDoc 一步撤销）→ setCurrentSlide 还原当前页。
 *
 * v3.19.0：支持每条批注的回复列表 + 已解决标记。
 */
import { useRef, useState } from 'react';
import { useDocStore } from '../store/docStore';
import { commentsToMarkdown } from '../export/comments';
import { useFocusTrap } from '../utils/focusTrap';
import type { Slide, SlideComment } from '../model/types';

const newCommentId = (): string =>
  'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** v3.26.3：@提醒 —— 把评论里的 @词 高亮出来 */
const renderMentions = (text: string) =>
  text.split(/(@[^\s@]+)/g).map((part, i) =>
    part.startsWith('@') && part.length > 1 ? (
      <mark key={i} className="comment-mention" data-comment-mention="true">
        {part}
      </mark>
    ) : (
      part
    ),
  );

export default function CommentsPanel() {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const slideId = useDocStore((s) => s.currentSlideId);
  const slide = useDocStore((s) => s.doc.slides.find((x) => x.id === s.currentSlideId));
  const [draft, setDraft] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unresolved'>('all');
  const comments = slide?.comments ?? [];
  const visible = filter === 'all' ? comments : comments.filter((c) => c.resolved !== true);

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
    if (replyingId === id) setReplyingId(null);
  };

  const toggleResolved = (id: string): void => {
    commit(comments.map((c) => (c.id === id ? { ...c, resolved: c.resolved !== true } : c)));
  };

  const addReply = (id: string): void => {
    const text = replyDraft.trim();
    if (text.length === 0) return;
    commit(
      comments.map((c) =>
        c.id === id
          ? {
              ...c,
              replies: [
                ...(c.replies ?? []),
                { id: newCommentId(), text, created: new Date().toISOString() },
              ],
            }
          : c,
      ),
    );
    setReplyDraft('');
    setReplyingId(null);
  };

  const exportList = (): void => {
    const md = commentsToMarkdown(useDocStore.getState().doc);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(useDocStore.getState().doc.meta.title || 'APE').replace(/[\\/:*?"<>|]/g, '_')}-批注清单.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="comments-panel" data-comments-panel="true" role="dialog" aria-modal="true" aria-label="当前幻灯片批注" ref={panelRef}>
      <div className="comments-head">
        <span className="comments-title">批注 · 当前幻灯片</span>
        <button
          type="button"
          className="comment-mini"
          data-comment-export="true"
          title="导出整份文档的批注清单（Markdown）"
          onClick={exportList}
        >
          导出清单
        </button>
        <span className="comments-hint" data-comments-count="true">
          {visible.length} / {comments.length} 条
        </span>
      </div>
      <div className="comments-filter" data-comment-filter-row="true">
        <button
          type="button"
          className={filter === 'all' ? 'seg seg--on' : 'seg'}
          data-comment-filter="all"
          onClick={() => setFilter('all')}
        >
          全部
        </button>
        <button
          type="button"
          className={filter === 'unresolved' ? 'seg seg--on' : 'seg'}
          data-comment-filter="unresolved"
          onClick={() => setFilter('unresolved')}
        >
          仅未解决
        </button>
      </div>
      <div className="comments-list">
        {visible.length === 0 ? (
          <div className="comments-empty" data-comments-empty="true">
            {filter === 'unresolved' && comments.length > 0 ? '没有未解决的批注' : '还没有批注'}
          </div>
        ) : (
          visible.map((c) => (
            <div
              key={c.id}
              className={c.resolved ? 'comment-item comment-item--resolved' : 'comment-item'}
              data-comment-item="true"
              data-comment-id={c.id}
              data-resolved={c.resolved ? 'true' : undefined}
            >
              <div className="comment-row">
                <span className="comment-text">{renderMentions(c.text)}</span>
                <button
                  type="button"
                  className="comment-mini"
                  data-comment-resolve={c.id}
                  title={c.resolved ? '重新打开' : '标记已解决'}
                  onClick={() => toggleResolved(c.id)}
                >
                  {c.resolved ? '重开' : '解决'}
                </button>
                <button
                  type="button"
                  className="comment-mini"
                  data-comment-reply={c.id}
                  title="回复此批注"
                  onClick={() => {
                    setReplyingId(replyingId === c.id ? null : c.id);
                    setReplyDraft('');
                  }}
                >
                  回复
                </button>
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
              {c.replies && c.replies.length > 0 ? (
                <div className="comment-replies" data-comment-replies={c.id}>
                  {c.replies.map((r) => (
                    <div key={r.id} className="comment-reply" data-comment-reply-item="true">
                      {r.text}
                    </div>
                  ))}
                </div>
              ) : null}
              {replyingId === c.id ? (
                <div className="comment-reply-add">
                  <input
                    className="comments-input"
                    data-comment-reply-input="true"
                    value={replyDraft}
                    placeholder="回复这条批注…"
                    onChange={(e) => setReplyDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addReply(c.id);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="comments-add-btn"
                    data-comment-reply-add="true"
                    onClick={() => addReply(c.id)}
                  >
                    回复
                  </button>
                </div>
              ) : null}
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
