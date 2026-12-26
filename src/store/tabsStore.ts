/**
 * v3.26.7：多标签窗口 —— 内存里的多文档标签。
 * 每个 tab 存一份文档快照（doc + currentSlideId）；切换时先快照当前、再 loadDocument 目标。
 */
import { create } from 'zustand';
import type { Doc } from '../model/types';
import { createDoc } from '../model/factory';
import { flushSave, useDocStore } from './docStore';
import { setCurrentPath } from '../storage/desktop';

/** v3.26.12：切标签时清「当前文件路径」缓存（渲染层 + 主进程），防 flushSave 把新文档写回旧路径。 */
const clearCurrentFilePath = (): void => {
  try { setCurrentPath(null); } catch { /* noop */ }
  try { void window.ape?.clearCurrentPath?.(); } catch { /* noop */ }
};

export interface DocTab {
  id: string;
  title: string;
  doc: Doc;
  currentSlideId: string;
}

interface TabsState {
  tabs: DocTab[];
  activeId: string;
  ensureInit: () => void;
  newTab: () => void;
  switchTo: (id: string) => void;
  closeTab: (id: string) => void;
}

let tabSeq = 1;
const nextTabId = (): string => `tab-${Date.now().toString(36)}-${tabSeq++}`;

const snapCurrent = (tab: DocTab): DocTab => {
  const st = useDocStore.getState();
  return { ...tab, doc: st.doc, title: st.doc.meta.title || '未命名', currentSlideId: st.currentSlideId };
};

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [],
  activeId: '',
  ensureInit: () => {
    if (get().tabs.length > 0) return;
    const st = useDocStore.getState();
    set({
      tabs: [{ id: 'tab-1', title: st.doc.meta.title || '未命名', doc: st.doc, currentSlideId: st.currentSlideId }],
      activeId: 'tab-1',
    });
  },
  newTab: () => {
    if (get().tabs.length === 0) get().ensureInit();
    const st = get();
    const tabs = st.tabs.map((t) => (t.id === st.activeId ? snapCurrent(t) : t));
    const doc = createDoc('未命名演示');
    const id = nextTabId();
    tabs.push({ id, title: doc.meta.title, doc, currentSlideId: doc.slides[0].id });
    set({ tabs, activeId: id });
    clearCurrentFilePath();
    useDocStore.getState().loadDocument(doc);
    flushSave();
  },
  switchTo: (id: string) => {
    const st = get();
    if (id === st.activeId) return;
    const target0 = st.tabs.find((t) => t.id === id);
    if (!target0) return;
    const tabs = st.tabs.map((t) => (t.id === st.activeId ? snapCurrent(t) : t));
    const target = tabs.find((t) => t.id === id)!;
    set({ tabs, activeId: id });
    clearCurrentFilePath();
    useDocStore.getState().loadDocument(target.doc);
    if (target.currentSlideId && target.doc.slides.some((s) => s.id === target.currentSlideId)) {
      useDocStore.getState().setCurrentSlide(target.currentSlideId);
    }
    flushSave();
  },
  closeTab: (id: string) => {
    const st = get();
    if (st.tabs.length <= 1) return;
    const idx = st.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tabs = st.tabs.filter((t) => t.id !== id);
    if (st.activeId === id) {
      const next = tabs[Math.min(idx, tabs.length - 1)];
      set({ tabs, activeId: next.id });
      clearCurrentFilePath();
      useDocStore.getState().loadDocument(next.doc);
      if (next.currentSlideId && next.doc.slides.some((s) => s.id === next.currentSlideId)) {
        useDocStore.getState().setCurrentSlide(next.currentSlideId);
      }
      flushSave();
    } else {
      set({ tabs });
    }
  },
}));
