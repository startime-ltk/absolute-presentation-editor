import { useCallback, useEffect, useState } from 'react';
import TopBar from './components/TopBar';
import PanelResizers from './components/PanelResizers';
import Thumbnails from './components/Thumbnails';
import Canvas from './components/Canvas';
import Inspector from './components/Inspector';
import JsonPanel from './components/JsonPanel';
import RailFuncs from './components/RailFuncs';
import Present from './components/Present';
import SlideSorter from './components/SlideSorter';
import SpellcheckPanel from './components/SpellcheckPanel';
import CommentsPanel from './components/CommentsPanel';
import ComparePanel from './components/ComparePanel';
import RevisionsPanel from './components/RevisionsPanel';
import ShortcutHelpDialog from './components/ShortcutHelpDialog';
import { flushSave, useDocStore } from './store/docStore';
import { useHistoryShortcuts } from './hooks/useHistoryShortcuts';
import { useUiStore } from './store/uiStore';
import { renderDocHTML } from './export/renderHTML';
import { isTypingTarget } from './utils/keyboard';
import type { Doc, Node, Slide } from './model/types';

/** GAP2C-P1：字数统计 —— TextNode 的 runs + TableNode 的 cell 文本，只数非空白字符。 */
const countTextChars = (text: string): number => text.replace(/\s/g, '').length;

const countNodeChars = (node: Node): number => {
  if (node.type === 'text') return countTextChars(node.runs.map((r) => r.t).join(''));
  if (node.type === 'table') return node.cells.reduce((sum, cell) => sum + countTextChars(cell.t), 0);
  return 0;
};

const countSlideChars = (slide: Slide): number =>
  slide.nodes.reduce((sum, node) => sum + countNodeChars(node), 0);

export default function App() {
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y（输入态自动让路给浏览器）。
  useHistoryShortcuts();

  const slides = useDocStore((s) => s.doc.slides);
  const page = useDocStore((s) => s.doc.page);
  const currentSlideId = useDocStore((s) => s.currentSlideId);
  const zoom = useUiStore((s) => s.zoom);
  const setZoom = useUiStore((s) => s.setZoom);
  const setAutoFit = useUiStore((s) => s.setAutoFit);
  const showJson = useUiStore((s) => s.showJson);
  const darkUi = useUiStore((s) => s.darkUi);
  const toggleDarkUi = useUiStore((s) => s.toggleDarkUi);

  // DARK：编辑器 UI 暗色主题 —— 把 data-ui-theme 挂到 <html>，CSS 变量在那边覆盖。
  useEffect(() => {
    if (darkUi) document.documentElement.setAttribute('data-ui-theme', 'dark');
    else document.documentElement.removeAttribute('data-ui-theme');
  }, [darkUi]);

  // v3.8：真实用户默认进入「自动适应」模式（页面始终完整居中、无滚动条）。
  // e2e 跑在 4174 端口、依赖 zoom=1 的坐标断言，排除在外。
  useEffect(() => {
    if (location.port !== '4174') setAutoFit(true);
  }, [setAutoFit]);

  /**
   * 放映层的 HTML 在「打开那一刻」冻结成字符串：
   * - 交给 Present 的 iframe srcdoc，与导出产物逐字相同（同源，不存在预览 / 导出的分叉）；
   * - 冻结成 string 而不是每次渲染现算，是为了避免编辑器里任何一个状态变化
   *   都重设 srcdoc 把放映打回第一页。
   * null = 未在放映。
   */
  const [presentHTML, setPresentHTML] = useState<string | null>(null);
  /** 当页播放：进入放映的起始页下标（0 = 从头放映）。 */
  const [presentStart, setPresentStart] = useState(0);

  /** GAP2D：状态栏入口的面板开关（纯视图状态，不进 store / 不进文档）。 */
  const [showSpellcheck, setShowSpellcheck] = useState(false);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [showComments, setShowComments] = useState(false);
  /** v3.15.0：审阅对比（两页文本与结构差异）。 */
  const [showCompare, setShowCompare] = useState(false);
  /** v3.26.6：修订面板开关。 */
  const [showRevisions, setShowRevisions] = useState(false);
  /** 视图模式：normal（普通）/ sorter（幻灯片浏览）/ reading（阅读）。 */
  const [viewMode, setViewMode] = useState<'normal' | 'sorter' | 'reading'>('normal');
  const closeSpellcheck = useCallback(() => setShowSpellcheck(false), []);
  const closeShortcutHelp = useCallback(() => setShowShortcutHelp(false), []);
  /** APE3-P1：右侧竖排栏「帮助」与状态栏「快捷键」共用同一个开关。 */
  const openShortcutHelp = useCallback(() => setShowShortcutHelp(true), []);

  const openPresent = useCallback((startIndex: number | unknown = 0) => {
    // onClick={onPresent} 会把 React 事件当第一个参数传进来 —— 只认 number，其余按 0
    const start = typeof startIndex === 'number' && Number.isFinite(startIndex) ? startIndex : 0;
    setPresentStart(start);
    const ui = useUiStore.getState();
    setPresentHTML(renderDocHTML(useDocStore.getState().doc, undefined, { loop: ui.presentLoop, auto: ui.presentAuto, startIndex: start }));
  }, []);

  /** v3.24.0：自定义放映 —— Inspector 派发 html 字符串，这里直接进放映层。 */
  useEffect(() => {
    const onCustom = (event: Event) => {
      const html = (event as CustomEvent<string>).detail;
      if (typeof html === 'string' && html.length > 0) {
        setPresentStart(0);
        setPresentHTML(html);
      }
    };
    window.addEventListener('ape-present-custom', onCustom);
    return () => window.removeEventListener('ape-present-custom', onCustom);
  }, []);

  /** 当页播放：从当前页开始放映。 */
  const presentFromCurrent = useCallback(() => {
    const state = useDocStore.getState();
    const idx = state.doc.slides.findIndex((s) => s.id === state.currentSlideId);
    openPresent(idx >= 0 ? idx : 0);
  }, [openPresent]);

  /** 适应窗口：把当前页完整缩放进画布区并居中（对标 APE 右下角「适应窗口」）。 */
  const fitZoom = useCallback(() => {
    // v3.8：点「适应」进入自动适应模式；Canvas 的 ResizeObserver 会实时重算。
    // 这里也立即算一次，避免等待 observer 的下一帧。
    setAutoFit(true);
    const host = document.querySelector<HTMLElement>('.canvas-scroll');
    const state = useDocStore.getState();
    if (!host) return;
    const availW = host.clientWidth - 64;
    const availH = host.clientHeight - 64;
    if (availW <= 0 || availH <= 0) return;
    const raw = Math.min(availW / state.doc.page.w, availH / state.doc.page.h);
    const clamped = Math.max(0.1, Math.min(4, raw));
    setZoom(Math.round(clamped * 20) / 20); // 对齐 5% 刻度
  }, [setZoom, setAutoFit]);

  const closePresent = useCallback(() => {
    setPresentHTML(null);
  }, []);

  // F5 打开放映。用捕获阶段拦：浏览器把 F5 当刷新，必须在冒泡之前吃掉。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'F5') return;
      event.preventDefault();
      if (presentHTML === null) openPresent();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [openPresent, presentHTML]);

  // GAP2D-P2：? 打开快捷键一览（焦点在输入框里时让路，不抢输入）。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '?') return;
      if (isTypingTarget(event.target as HTMLElement | null)) return;
      event.preventDefault();
      setShowShortcutHelp(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 关页面前强制落盘：防抖窗口内的编辑（最后 200ms）否则会丢。
  useEffect(() => {
    const h = () => flushSave();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  // v2.5.0 功能补强：文件 → 最近打开。主进程读文件后用 executeJavaScript 调这个全局钩子。
  useEffect(() => {
    const w = window as unknown as { __apeOpenRecentDoc?: (doc: Doc) => void };
    w.__apeOpenRecentDoc = (doc: Doc) => {
      useDocStore.getState().loadDocument(doc);
    };
    return () => {
      delete w.__apeOpenRecentDoc;
    };
  }, []);

  const index = slides.findIndex((s) => s.id === currentSlideId);
  const pageNo = index < 0 ? 1 : index + 1;
  // GAP2C-P1：字数实时跟着 doc 算；本页 = 当前 slide，总计 = 全部 slide。
  const currentSlide = index < 0 ? undefined : slides[index];
  const pageChars = currentSlide ? countSlideChars(currentSlide) : 0;
  const totalChars = slides.reduce((sum, s) => sum + countSlideChars(s), 0);

  return (
    <div className="ape-app">
      <TopBar onPresent={openPresent} onPresentFromCurrent={presentFromCurrent} onShortcutHelp={openShortcutHelp} />
      <div className="ape-body">
        {viewMode === 'sorter' ? (
          <SlideSorter onBack={() => setViewMode('normal')} />
        ) : viewMode === 'reading' ? (
          <>
            <Thumbnails />
            <main className="ape-canvas-area ape-canvas-area--reading" aria-label="画布（阅读视图）">
              <Canvas />
            </main>
          </>
        ) : (
          <>
            <Thumbnails />
            <main className="ape-canvas-area" aria-label="画布">
              <Canvas />
            </main>
            <aside className={showJson ? 'ape-rail ape-rail--split' : 'ape-rail'}>
              <RailFuncs onHelp={openShortcutHelp} />
              <div className="ape-rail-main">
                <Inspector />
                {showJson ? <JsonPanel /> : null}
              </div>
            </aside>
          </>
        )}
      </div>
      <footer className="ape-status">
        <span>
          第 {pageNo} / {slides.length} 页
        </span>
        <span className="ape-status-dot">·</span>
        <span>
          {page.w} × {page.h}
        </span>
        <span className="ape-status-dot">·</span>
        <span>缩放 {Math.round(zoom * 100)}%</span>
        <span className="ape-status-dot">·</span>
        <span data-word-count="true" data-word-total={totalChars} data-word-page={pageChars}>字数 {totalChars}（本页 {pageChars}）</span>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-view-normal="true"
          onClick={() => setViewMode('normal')}
          title="普通视图 · 可编辑"
        >
          普通
        </button>
        <button
          type="button"
          className="ape-status-btn"
          data-view-sorter="true"
          onClick={() => setViewMode('sorter')}
          title="幻灯片浏览视图 · 网格查看全部页"
        >
          浏览
        </button>
        <button
          type="button"
          className="ape-status-btn"
          data-view-reading="true"
          onClick={() => setViewMode('reading')}
          title="阅读视图 · 隐藏属性面板，专注看幻灯片"
        >
          阅读
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-spellcheck-btn="true"
          onClick={() => setShowSpellcheck((v) => !v)}
          title="拼写检查：常见错别字 / 重复字 / 多余空格（只读检查）"
        >
          检查
        </button>
        <button
          type="button"
          className="ape-status-btn"
          data-shortcut-help-btn="true"
          onClick={() => setShowShortcutHelp(true)}
          title="快捷键一览 (?)"
        >
          快捷键
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-toggle-comments="true"
          onClick={() => setShowComments((v) => !v)}
          title="当前幻灯片批注 / 评论"
        >
          批注
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-compare-btn="true"
          onClick={() => setShowCompare((v) => !v)}
          title="页面对比：两页文本与结构差异"
        >
          对比
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-revisions-btn="true"
          onClick={() => setShowRevisions((v) => !v)}
          title="修订：记录文本改动，逐条接受/拒绝"
        >
          修订
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-toggle-dark-ui="true"
          onClick={toggleDarkUi}
          title="切换编辑器界面暗色主题（不影响文档内容）"
        >
          {darkUi ? '亮色' : '暗色'}
        </button>
        <span className="ape-status-dot">·</span>
        <button
          type="button"
          className="ape-status-btn"
          data-zoom-fit="true"
          onClick={fitZoom}
          title="适应窗口 · 把当前页完整缩放进画布区并居中"
        >
          适应
        </button>
        <label className="zoom-control" title="缩放滑块：拖动调整画布缩放（10%–400%）">
          <input
            type="range"
            className="zoom-slider"
            min={10}
            max={400}
            step={10}
            value={Math.round(zoom * 100)}
            aria-label="缩放滑块"
            onChange={(e) => { setAutoFit(false); setZoom(Number(e.target.value) / 100); }}
          />
          <span className="zoom-slider-pct">{Math.round(zoom * 100)}%</span>
        </label>
      </footer>
      <PanelResizers />
      {showSpellcheck ? <SpellcheckPanel onClose={closeSpellcheck} /> : null}
      {showShortcutHelp ? <ShortcutHelpDialog onClose={closeShortcutHelp} /> : null}
      {showComments ? <CommentsPanel /> : null}
      {showCompare ? <ComparePanel onClose={() => setShowCompare(false)} /> : null}
      {showRevisions ? <RevisionsPanel onClose={() => setShowRevisions(false)} /> : null}
      {presentHTML === null ? null : <Present html={presentHTML} startIndex={presentStart} onClose={closePresent} />}
    </div>
  );
}
