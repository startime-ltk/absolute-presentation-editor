/**
 * GAP3-P1：幻灯片备注编辑面板（浮动层）。
 *
 * 契约：`Slide.notes?: string`（可选；没有该字段的旧文档照常打开）。
 * 面板开关由 TopBar 的 `data-toggle-notes` 按钮控制；textarea 绑定当前 slide 的 notes。
 *
 * 输入要走「与 docStore.applyDoc 等价」的一条历史快照：
 * - 进撤销栈（past 里记的是变更前的 {doc, currentSlideId}）；
 * - 连续输入按 MERGE_WINDOW_MS 合并成一步（mergeKey = notes:<slideId>，同文本编辑的合并策略）；
 * - 任何一次成功入栈后 future 清空。
 *
 * docStore.ts 不在 GAP3 的写作用域内（GAP2 改过它），所以这里不新增 store action，
 * 而是用 `useDocStore.setState` 复刻 applyDoc 的三段行为（记历史 → 写 doc → 落盘）。
 * 落盘走 docStore 已经导出的 flushSave()（内部 getAdapter().save(getState().doc)）。
 */

import { useRef } from 'react';
import { useDocStore, flushSave, HISTORY_LIMIT, MERGE_WINDOW_MS } from '../store/docStore';
import { useFocusTrap } from '../utils/focusTrap';
import type { Doc, ID, Slide } from '../model/types';

const notesMergeKey = (slideId: ID): string => `notes:${slideId}`;

/** 把 slideId 那页的 notes 写成 next；按 applyDoc 的同一条规则记一步历史。 */
export function setSlideNotes(slideId: ID, next: string): void {
  const state = useDocStore.getState();
  const slide = state.doc.slides.find((s) => s.id === slideId);
  if (!slide) return;
  if ((slide.notes ?? '') === next) return;

  const nextSlide: Slide = { ...slide, notes: next };
  const slides = state.doc.slides.map((s) => (s.id === slideId ? nextSlide : s));
  const doc: Doc = {
    ...state.doc,
    meta: { ...state.doc.meta, modified: new Date().toISOString() },
    slides,
  };

  const now = Date.now();
  const mergeKey = notesMergeKey(slideId);
  const { past, lastKey, lastAt } = state.history;
  const mergeable = mergeKey === lastKey && past.length > 0 && now - lastAt < MERGE_WINDOW_MS;
  const nextPast = mergeable
    ? past
    : [...past, { doc: state.doc, currentSlideId: state.currentSlideId }].slice(-HISTORY_LIMIT);

  useDocStore.setState({
    doc,
    history: { past: nextPast, future: [], lastKey: mergeKey, lastAt: now },
  });
  flushSave();
}

export default function NotesPanel() {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const slideId = useDocStore((s) => s.currentSlideId);
  const slide = useDocStore((s) => s.doc.slides.find((x) => x.id === s.currentSlideId));
  const notes = slide?.notes ?? '';

  return (
    <div className="notes-panel" data-notes-panel="true" role="dialog" aria-modal="true" aria-label="当前幻灯片备注" ref={panelRef}>
      <div className="notes-head">
        <span className="notes-title">备注 · 当前幻灯片</span>
        <span className="notes-hint">{notes.length} 字</span>
      </div>
      <textarea
        className="notes-input"
        data-notes-input="true"
        value={notes}
        placeholder="为当前幻灯片写备注（演讲者视图里可见，不进放映 HTML）…"
        onChange={(event) => setSlideNotes(slideId, event.target.value)}
      />
    </div>
  );
}
