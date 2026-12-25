/**
 * 属性面板外壳：选中分发 + 页面态面板（S8-A 拆分，任务书 2.2）。
 *
 * 这里只做三件事：
 * 1. 没有单选对象时显示「页面」面板（画布尺寸 / 元素数 / 主题色板）；
 * 2. 有单选对象时按 type 分发到 `inspector/*Section`；
 * 3. 位置与尺寸那一组数字框（组合除外：组合的 box 是子对象包围盒、只读）。
 *
 * 各类型的字段细节全部在 `inspector/` 下，本文件不再出现任何具体字段布局。
 */

import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../utils/focusTrap';
import type { ChartNode, CustomShow, DocMaster, MediaNode, Node, Slide, Theme } from '../model/types';
import type { NodePatch } from '../model/ops';
import { THEME_PRESETS } from '../model/factory';
import { SLIDE_TRANSITION_CSS } from '../export/styleSheet';
import { renderDocHTML } from '../export/renderHTML';
import { listFontsUsed, replaceFontFamily } from '../utils/fontReplace';
import { fileToDataUrl } from '../utils/image';
import { getAnimClip, setAnimClip } from '../utils/animClip';
import { selectCurrentSlide, useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import AlignBar from './inspector/AlignBar';
import BatchStyleSection from './inspector/BatchStyleSection';
import LayersSection from './inspector/LayersSection';
import ChartSection from './inspector/ChartSection';
import GroupSection from './inspector/GroupSection';
import ImageSection from './inspector/ImageSection';
import LineSection from './inspector/LineSection';
import MediaSection from './inspector/MediaSection';
import ShapeSection from './inspector/ShapeSection';
import TableSection from './inspector/TableSection';
import { NumField, resolvePanelColor } from './inspector/NumField';
import TextSection from './inspector/TextSection';
import TransitionMiniPreview from './inspector/TransitionMiniPreview';

const TYPE_LABEL: Record<string, string> = {
  text: '文本',
  shape: '形状',
  image: '图片',
  line: '线条',
  table: '表格',
  group: '组合',
  chart: '图表',
  media: '媒体',
};

const SWATCHES: ReadonlyArray<{ key: keyof Theme['colors']; label: string }> = [
  { key: 'bg', label: '背景' },
  { key: 'text', label: '文字' },
  { key: 'accent', label: '强调' },
  { key: 'muted', label: '次要' },
];

export default function Inspector() {
  const slide = useDocStore(selectCurrentSlide);
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const master = useDocStore((s) => s.doc.master);
  const masters = useDocStore((s) => s.doc.masters ?? (s.doc.master ? [s.doc.master] : []));
  const customShows = useDocStore((s) => s.doc.customShows ?? []);
  const docForStats = useDocStore((s) => s.doc);
  const addMaster = useDocStore((s) => s.addMaster);
  const switchMaster = useDocStore((s) => s.switchMaster);
  const removeMaster = useDocStore((s) => s.removeMaster);
  const blocks = useDocStore((s) => s.doc.blocks ?? []);
  const saveBlock = useDocStore((s) => s.saveBlock);
  const insertBlock = useDocStore((s) => s.insertBlock);
  const removeBlock = useDocStore((s) => s.removeBlock);
  const unlinkBlockInstance = useDocStore((s) => s.unlinkBlockInstance);
  const [blockName, setBlockName] = useState('');
  const setThemePreset = useDocStore((s) => s.setThemePreset);
  const patchTheme = useDocStore((s) => s.patchTheme);
  const setPageSize = useDocStore((s) => s.setPageSize);
  const cardPreset = useUiStore((s) => s.cardPreset);
  const setCardPreset = useUiStore((s) => s.setCardPreset);
  const presentLoop = useUiStore((s) => s.presentLoop);
  const presentAuto = useUiStore((s) => s.presentAuto);
  const togglePresentLoop = useUiStore((s) => s.togglePresentLoop);
  const togglePresentAuto = useUiStore((s) => s.togglePresentAuto);
  const [pageScale, setPageScale] = useState(false);
  const [miniReplay, setMiniReplay] = useState(0);
  const [masterViewOpen, setMasterViewOpen] = useState(false);
  const masterViewRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(masterViewRef, masterViewOpen);
  // v3.25.0：母版视图弹层按 Esc 关闭（之前只能点 ×）
  useEffect(() => {
    if (!masterViewOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMasterViewOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [masterViewOpen]);
  const [customShowName, setCustomShowName] = useState('');
  const [customShowPages, setCustomShowPages] = useState('');
  const [fontFrom, setFontFrom] = useState('');
  const [fontTo, setFontTo] = useState('');
  const [bgGradA, setBgGradA] = useState('#0e7490');
  const [bgGradB, setBgGradB] = useState('#e6f4f7');
  const setBox = useDocStore((s) => s.setBox);
  const updateNode = useDocStore((s) => s.updateNode);
  const replaceDoc = useDocStore((s) => s.replaceDoc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const tableAddRow = useDocStore((s) => s.tableAddRow);
  const tableRemoveRow = useDocStore((s) => s.tableRemoveRow);
  const tableAddCol = useDocStore((s) => s.tableAddCol);
  const tableRemoveCol = useDocStore((s) => s.tableRemoveCol);
  const patchCells = useDocStore((s) => s.patchCells);
  const selectedIds = useUiStore((s) => s.selectedIds);

  /** GAP1C：页面切换效果的三个选项（Inspector 页面态用）。 */
  const TRANSITION_OPTIONS: ReadonlyArray<{ id: 'none' | 'fade' | 'slide'; label: string }> = [
    { id: 'none', label: '无' },
    { id: 'fade', label: '淡入' },
    { id: 'slide', label: '滑入' },
  ];

  /** GAP1C：节点进场动画的四个选项（Inspector 节点态用）。 */
  const ANIM_OPTIONS: ReadonlyArray<{ id: 'none' | 'fadeIn' | 'slideUp' | 'zoomIn'; label: string }> = [
    { id: 'none', label: '无' },
    { id: 'fadeIn', label: '淡入' },
    { id: 'slideUp', label: '上滑' },
    { id: 'zoomIn', label: '缩放' },
  ];

  const currentTransition = slide?.transition ?? 'none';

  /**
   * GAP1C：当前页切换效果。Slide.transition 没有 store action → replaceDoc 整文档替换（一步撤销）。
   * 必须定义在 if (!single) early return 之前：页面态按钮的 onClick 闭包会引用它（否则 TDZ ReferenceError）。
   */
  const setSlideTransition = (value: 'none' | 'fade' | 'slide' | 'wipe' | 'zoom' | 'flip' | 'cube' | 'rotate' | 'blur' | 'split' | 'dissolve' | 'morph'): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const next: Slide = { ...current };
    if (value === 'none') delete next.transition;
    else next.transition = value;
    const slides = state.doc.slides.map((s) => (s.id === current.id ? next : s));
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(current.id);
    setMiniReplay((v) => v + 1);
  };

  /**
   * v3.17.0：隐藏幻灯片（放映时跳过）。Slide.hidden 走 replaceDoc 一步撤销。
   */
  const setSlideHidden = (value: boolean): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const next: Slide = { ...current };
    if (value) next.hidden = true;
    else delete next.hidden;
    const slides = state.doc.slides.map((s) => (s.id === current.id ? next : s));
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(current.id);
  };

  /**
   * v3.19.0：预览当前页动画 —— 去掉再重挂 .ape-anim，强制 reflow 重播进场动画。
   * NODE_ANIM_CSS 已由各带动画节点的 NodeView 注入；这里只做重播，不写文档。
   */
  const previewAnimations = (): void => {
    const pageEl = document.querySelector<HTMLElement>('.canvas-page');
    if (!pageEl) return;
    const anims = Array.from(pageEl.querySelectorAll('[data-anim]'));
    for (const el of anims) {
      el.classList.remove('ape-anim');
    }
    void pageEl.offsetWidth;
    for (const el of anims) {
      el.classList.add('ape-anim');
    }
    pageEl.setAttribute('data-anim-preview', String(Date.now()));
  };

  /** v3.19.0：预览当前页切换 —— 把 SLIDE_TRANSITION_CSS 映射给 .canvas-page 后重播 ape-transit。 */
  const previewTransition = (): void => {
    const pageEl = document.querySelector<HTMLElement>('.canvas-page');
    if (!pageEl) return;
    const transition = useDocStore.getState().doc.slides.find((s) => s.id === useDocStore.getState().currentSlideId)?.transition;
    if (!transition) return;
    if (!document.getElementById('ape-trans-preview-css')) {
      const style = document.createElement('style');
      style.id = 'ape-trans-preview-css';
      style.textContent = SLIDE_TRANSITION_CSS.replace(/\.ape-slide/g, '.canvas-page');
      document.head.appendChild(style);
    }
    pageEl.classList.remove('ape-transit');
    pageEl.setAttribute('data-transition', transition);
    void pageEl.offsetWidth;
    pageEl.classList.add('ape-transit');
    pageEl.setAttribute('data-transition-preview', transition);
  };

  /**
   * GAP2C-P2：当前页节名。Slide.section 没有 store action → replaceDoc 整文档替换（applyDoc 一步撤销），
   * 再把 currentSlideId 还原到当前页（replaceDoc 会把它设到 slides[0]）。空字符串 = 无节（删掉字段）。
   */
  const setSlideSection = (value: string): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    if ((current.section ?? '') === value) return;
    const next: Slide = { ...current };
    if (value.length > 0) next.section = value;
    else delete next.section;
    const slides = state.doc.slides.map((s) => (s.id === current.id ? next : s));
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(current.id);
  };

  /**
   * GAP1F：文档级母版字段（页脚 / 页码 / 水印）。Doc.master 没有 store action →
   * replaceDoc 整文档替换（applyDoc 一步撤销），再把 currentSlideId 还原到当前页。
   * 空的 footer / watermark 直接删字段（与 serialize 归一「非空串才写」一致）。
   */
  const setMasterField = (patch: Partial<DocMaster>): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const next: DocMaster = { ...(state.doc.master ?? {}), ...patch };
    if (next.footer !== undefined && next.footer.length === 0) delete next.footer;
    if (next.watermark !== undefined && next.watermark.length === 0) delete next.watermark;
    if (next.header !== undefined && next.header.length === 0) delete next.header;
    if (next.dateText !== undefined && next.dateText.length === 0) delete next.dateText;
    replaceDoc({
      ...state.doc,
      master: Object.keys(next).length > 0 ? next : undefined,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
    });
    setCurrentSlide(current.id);
  };

  /** v3.7.1：更新某角色的母版占位符样式覆盖。 */
  const setPlaceholderField = (role: string, patch: Partial<NonNullable<DocMaster['placeholders']>[string]>): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const ph = { ...(state.doc.master?.placeholders ?? {}) };
    ph[role] = { ...(ph[role] ?? {}), ...patch };
    const next: DocMaster = { ...(state.doc.master ?? {}), placeholders: ph };
    replaceDoc({
      ...state.doc,
      master: next,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
    });
    setCurrentSlide(current.id);
  };

  /** v3.26.0：改当前页背景（渐变 / 图片），整文档替换一步撤销。 */
  const setSlideBg = (patch: { bgGradient?: [string, string] | undefined; bgImage?: string | undefined }): void => {
    const st = useDocStore.getState();
    const current = st.doc.slides.find((s) => s.id === st.currentSlideId);
    if (!current) return;
    const next: Slide = { ...current };
    if (patch.bgGradient === undefined) delete next.bgGradient;
    else next.bgGradient = patch.bgGradient;
    if (patch.bgImage === undefined) delete next.bgImage;
    else next.bgImage = patch.bgImage;
    replaceDoc({ ...st.doc, slides: st.doc.slides.map((s) => (s.id === current.id ? next : s)), meta: { ...st.doc.meta, modified: new Date().toISOString() } });
    setCurrentSlide(current.id);
  };

  /** v3.26.7：改讲义 / 备注母版（页眉 / 页脚 / 页码）—— 整文档替换一步撤销。 */
  const setPrintMaster = (kind: 'handout' | 'notes', patch: { header?: string; footer?: string; pageNumber?: boolean }): void => {
    const st = useDocStore.getState();
    const cur = st.doc.slides.find((s) => s.id === st.currentSlideId);
    const key = kind === 'handout' ? 'handoutMaster' : 'notesMaster';
    const prev = { ...(st.doc[key] ?? {}) } as { header?: string; footer?: string; pageNumber?: boolean };
    const next = { ...prev, ...patch };
    if (next.header === '') delete next.header;
    if (next.footer === '') delete next.footer;
    const doc = { ...st.doc, meta: { ...st.doc.meta, modified: new Date().toISOString() }, [key]: next } as typeof st.doc;
    replaceDoc(doc);
    if (cur) setCurrentSlide(cur.id);
  };

  /** v3.26.0：自定义放映 —— 整文档替换（一步撤销），保存后恢复当前页。 */
  const setCustomShows = (list: CustomShow[]): void => {
    const st = useDocStore.getState();
    const cur = st.doc.slides.find((s) => s.id === st.currentSlideId);
    const next = { ...st.doc, meta: { ...st.doc.meta, modified: new Date().toISOString() } } as typeof st.doc;
    if (list.length > 0) next.customShows = list;
    else delete next.customShows;
    replaceDoc(next);
    if (cur) setCurrentSlide(cur.id);
  };
  const addCustomShow = (): void => {
    const name = customShowName.trim();
    if (!name) return;
    const st = useDocStore.getState();
    const ids = customShowPages
      .split(/[\s,，]+/)
      .map((x) => Number(x))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= st.doc.slides.length)
      .map((n) => st.doc.slides[n - 1].id);
    if (ids.length === 0) return;
    const cs: CustomShow = { id: `cs-${Date.now().toString(36)}`, name, slides: ids };
    setCustomShows([...customShows, cs]);
    setCustomShowName('');
    setCustomShowPages('');
  };
  const playCustomShow = (cs: CustomShow): void => {
    const st = useDocStore.getState();
    const picked = cs.slides.map((id) => st.doc.slides.find((s) => s.id === id)).filter((s): s is Slide => !!s);
    if (picked.length === 0) return;
    const html = renderDocHTML({ ...st.doc, slides: picked });
    window.dispatchEvent(new CustomEvent('ape-present-custom', { detail: html }));
  };

  /** v3.24.0：文档统计（页数 / 节点数 / 文本字符数）。 */
  const docStats = (() => {
    let nodeCount = 0;
    let chars = 0;
    for (const s of docForStats.slides) {
      nodeCount += s.nodes.length;
      for (const n of s.nodes) {
        if (n.type === 'text') for (const r of n.runs) chars += r.t.length;
      }
    }
    return { slides: docForStats.slides.length, nodes: nodeCount, chars };
  })();
  const fontUsages = listFontsUsed(docForStats);
  const applyFontReplace = (): void => {
    const to = fontTo.trim();
    if (!fontFrom || !to) return;
    const st = useDocStore.getState();
    const next = replaceFontFamily(st.doc, fontFrom, to);
    if (next === st.doc) return;
    replaceDoc({ ...next, meta: { ...next.meta, modified: new Date().toISOString() } });
    setCurrentSlide(st.currentSlideId);
    setFontTo('');
  };

  const nodes = slide ? slide.nodes : [];
  const single = selectedIds.length === 1 ? nodes.find((n) => n.id === selectedIds[0]) : undefined;
  /** v3.6 动画窗格：本页所有带动画的节点（按 animOrder 排序，缺省按节点顺序；animProps 是渲染用的展示名）。 */
  const animatedNodes = nodes
    .map((n, idx) => ({ n, idx }))
    .filter(({ n }) => n.anim !== undefined)
    .sort((a, b) => {
      const ao = (a.n as { animOrder?: number }).animOrder;
      const bo = (b.n as { animOrder?: number }).animOrder;
      if (ao !== undefined && bo !== undefined) return ao - bo || a.idx - b.idx;
      if (ao !== undefined) return -1;
      if (bo !== undefined) return 1;
      return a.idx - b.idx;
    })
    .map(({ n }) => {
      const label = TYPE_LABEL[n.type] ?? n.type;
      const extra = n.type === 'text'
        ? (n.runs ?? []).map((r: { t: string }) => r.t).join('').slice(0, 8)
        : n.type === 'shape' ? (n as { shape?: string }).shape : n.type === 'chart' ? (n as { chart?: string }).chart : '';
      return { id: n.id, anim: n.anim as string, name: `${label}${extra ? '·' + extra : ''}`, kind: n.anim as string };
    });
  const nodeNameForAnim = (n: { name: string }): string => n.name;
  /** GAP2-P1：多选时把对齐 / 分布工具条放在 Inspector 顶部。 */
  const alignBar = selectedIds.length > 1 ? <AlignBar /> : null;

  /** v3.12.0：复用块面板（页面态 / 对象态都能保存选区）。 */
  const reusableBlocksPanel = (
    <details className="insp-section anim-ext-details" data-reusable-blocks="true">
      <summary className="insp-title">复用块 · {blocks.length}</summary>
      <div className="field-row">
        <input
          type="text"
          className="num-input"
          data-block-name="true"
          value={blockName}
          placeholder="块名称"
          aria-label="复用块名称"
          onChange={(e) => setBlockName(e.target.value)}
        />
        <button
          type="button"
          className="anim-pane-clear"
          data-block-save="true"
          disabled={selectedIds.length === 0}
          onClick={() => { saveBlock(blockName, selectedIds); setBlockName(''); }}
        >
          保存选区
        </button>
      </div>
      {blocks.length === 0 ? (
        <div className="anim-pane-empty" data-blocks-empty="true">暂无复用块（选中对象后保存）</div>
      ) : (
        <div className="anim-pane-list" data-block-list="true">
          {blocks.map((b) => (
            <div key={b.id} className="anim-pane-row" data-block-row={b.id}>
              <span className="anim-pane-name">{b.name}</span>
              <button type="button" className="anim-pane-clear" data-block-insert={b.id} onClick={() => insertBlock(b.id)}>插入</button>
              <button type="button" className="anim-pane-x" data-block-del={b.id} title="删除复用块" onClick={() => removeBlock(b.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </details>
  );

  /** v3.14.0：多母版面板（页面态；切换母版继承主题与占位符样式）。 */
  const mastersPanel = (
    <details className="insp-section anim-ext-details" data-masters-panel="true">
      <summary className="insp-title">母版 · {masters.length}</summary>
      <div className="anim-pane-list" data-master-list="true">
        {masters.map((m, i) => {
          const key = m.id ?? `legacy-${i}`;
          return (
            <div key={key} className="anim-pane-row" data-master-row={key}>
              <span className="anim-pane-name">{m.name ?? `母版 ${i + 1}`}</span>
              <button
                type="button"
                className="anim-pane-clear"
                data-master-switch={key}
                disabled={m.id !== undefined && m.id === master?.id}
                onClick={() => { if (m.id) switchMaster(m.id); }}
              >切换</button>
              <button
                type="button"
                className="anim-pane-x"
                data-master-remove={key}
                title="删除母版"
                disabled={masters.length <= 1 || !m.id}
                onClick={() => { if (m.id) removeMaster(m.id); }}
              >×</button>
            </div>
          );
        })}
      </div>
      <button type="button" className="anim-pane-clear" data-master-add="true" onClick={() => addMaster()}>
        + 新建母版（继承当前主题）
      </button>
      <button type="button" className="anim-pane-clear" data-master-view-open="true" onClick={() => setMasterViewOpen(true)}>
        进入母版视图
      </button>
    </details>
  );

  if (!single) {
    return (
      <section className="inspector">
        <LayersSection />
        {alignBar}
        <BatchStyleSection />
        <div className="insp-head">页面</div>
        <div className="insp-section">
          <div className="insp-title">画布</div>
          <div className="kv">
            <span className="kv-k">宽度</span>
            <span className="kv-v">{page.w} px</span>
          </div>
          <div className="kv">
            <span className="kv-k">高度</span>
            <span className="kv-v">{page.h} px</span>
          </div>
          <div className="kv">
            <span className="kv-k">本页元素</span>
            <span className="kv-v">{nodes.length}</span>
          </div>
          {selectedIds.length > 1 ? <div className="insp-note">已选中 {selectedIds.length} 个对象</div> : null}
        </div>
        {/* v3.18.0：画布尺寸可编辑 + 预设 + 按比例缩放元素 */}
        <details className="insp-section anim-ext-details" data-page-size="true">
          <summary className="insp-title">画布尺寸 · {page.w}×{page.h}</summary>
          <div className="grid2">
            <NumField label="宽" value={page.w} min={1} dataName="page-w" onCommit={(v) => setPageSize(v, page.h, pageScale)} />
            <NumField label="高" value={page.h} min={1} dataName="page-h" onCommit={(v) => setPageSize(page.w, v, pageScale)} />
          </div>
          <div className="seg-row">
            {([['16:9', 1280, 720], ['4:3', 1024, 768], ['16:10', 1280, 800], ['A4横', 1123, 794]] as const).map(([label, w, h]) => (
              <button
                key={label}
                type="button"
                className={page.w === w && page.h === h ? 'seg seg--on' : 'seg'}
                data-page-size-preset={label}
                onClick={() => setPageSize(w, h, pageScale)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">缩放元素</span>
            <input
              type="checkbox"
              data-page-scale-elements="true"
              checked={pageScale}
              onChange={(e) => setPageScale(e.target.checked)}
            />
          </label>
        </details>
        {/* GAP1C：当前页的切换效果（三选一，走 replaceDoc 一步撤销）。 */}
        <div className="insp-section">
          <div className="insp-title">切换效果</div>
          <div className="seg-row" data-slide-transition-row="true">
            {TRANSITION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={currentTransition === opt.id ? 'seg seg--on' : 'seg'}
                data-slide-transition={opt.id}
                onClick={() => setSlideTransition(opt.id)}
                title={`当前页切换效果：${opt.label}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        {/* v3.5：扩展切换效果（折叠，新 data 名，不影响原 3 按钮断言） */}
        <details className="insp-section anim-ext-details" data-transition-ext-section="true">
          <summary className="insp-title">更多切换效果</summary>
          <TransitionMiniPreview slide={slide} page={page} transition={currentTransition} replayKey={miniReplay} />
          <div className="seg-row">
            {([
              ['wipe', '擦除'], ['zoom', '缩放'], ['flip', '翻转'], ['cube', '立方'],
              ['rotate', '旋转'], ['blur', '模糊'], ['split', '分割'], ['dissolve', '溶解'], ['morph', '平滑'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={currentTransition === id ? 'seg seg--on' : 'seg'}
                data-transition-ext={id}
                onClick={() => setSlideTransition(id)}
                title={`当前页切换效果：${label}`}
              >
                {label}
              </button>
            ))}
          </div>
        </details>
        {/* GAP2C-P2：当前页节名（相邻同 section 算一节；空 = 无节）。改值走 replaceDoc，一步撤销。 */}
        <div className="insp-section">
          <div className="insp-title">节</div>
          <input
            className="num-input"
            data-slide-section="true"
            type="text"
            aria-label="当前页节名"
            placeholder="未分节"
            value={slide?.section ?? ''}
            onChange={(e) => setSlideSection(e.target.value)}
          />
        </div>
        {/* v3.6：版式 / 占位符信息（只读；套用版式入口在顶栏「版式」面板）。
            折叠：默认收起，不占垂直空间（否则把下方主题预设挤出可视区，GAP2B 点不到）。 */}
        <details className="insp-section anim-ext-details" data-layout-info="true">
          <summary className="insp-title">版式</summary>
          <div className="insp-note" data-layout-name="true">
            {slide?.layout ?? '未套用版式'} · 占位符 {slide?.nodes.filter((n) => n.placeholder).length ?? 0} 个
          </div>
          <div className="seg-row" data-card-preset-row="true">
            {([['title', '标题卡'], ['quote', '引用卡'], ['data', '数据卡']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={cardPreset === id ? 'seg seg--on' : 'seg'}
                data-card-preset={id}
                onClick={() => setCardPreset(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {/* v3.17.0：隐藏幻灯片（放映时跳过）—— 折叠块内，不挤走主题预设 */}
          <div className="seg-row">
            <button
              type="button"
              className={slide?.hidden ? 'seg seg--on' : 'seg'}
              data-slide-hidden="true"
              onClick={() => setSlideHidden(slide?.hidden !== true)}
            >
              {slide?.hidden ? '已隐藏（放映跳过）' : '显示中'}
            </button>
          </div>
        </details>
        {/* GAP1F：文档级母版（页脚 / 页码 / 水印），所有页自动显示。改值走 replaceDoc，一步撤销。 */}
        <div className="insp-section" data-master-section="true">
          <div className="insp-title">母版（所有页）</div>
          <div className="master-field">
            <span className="field-label">页脚文字</span>
            <input
              className="num-input"
              data-master-footer="true"
              type="text"
              aria-label="母版页脚文字"
              placeholder="每页底部居中显示"
              value={master?.footer ?? ''}
              onChange={(e) => setMasterField({ footer: e.target.value })}
            />
          </div>
          <label className="master-check">
            <input
              data-master-page-number="true"
              type="checkbox"
              checked={master?.pageNumber === true}
              onChange={(e) => setMasterField({ pageNumber: e.target.checked })}
            />
            <span>显示页码（右下 n / N）</span>
          </label>
          <div className="master-field">
            <span className="field-label">水印文字</span>
            <input
              className="num-input"
              data-master-watermark="true"
              type="text"
              aria-label="母版水印文字"
              placeholder="居中斜向、半透明"
              value={master?.watermark ?? ''}
              onChange={(e) => setMasterField({ watermark: e.target.value })}
            />
          </div>
          {/* v3.7.1：母版占位符样式编辑面板移到主题区块之后（见下方 data-master-placeholders），
              避免挤走主题预设按钮的 e2e 点击位置。 */}
        </div>
        <div className="insp-section">
          <div className="insp-title">主题色板</div>
          <div className="swatch-row">
            {SWATCHES.map((item) => (
              <div key={item.key} className="swatch">
                <span className="swatch-chip" style={{ background: theme.colors[item.key] }} />
                <span className="swatch-name">{item.label}</span>
              </div>
            ))}
          </div>
          {/* GAP2B-P4：主题预设。点一次改 doc.theme.colors+fonts，走 applyDoc 一步可撤销。 */}
          <div className="insp-title theme-preset-title">主题</div>
          <div className="theme-preset-row">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={theme.colors.accent === preset.theme.colors.accent ? 'theme-preset theme-preset--on' : 'theme-preset'}
                data-theme-preset={preset.id}
                title={`${preset.label}主题：${preset.theme.colors.accent}`}
                onClick={() => setThemePreset(preset.id)}
              >
                <span className="theme-preset-chip" style={{ background: preset.theme.colors.accent }} />
                <span className="theme-preset-label">{preset.label}</span>
              </button>
            ))}
          </div>
          {/* v3.16.0：主题编辑器 —— 自定义色板 / 字体 / 字号档（折叠，不挤占上方预设的 e2e 点击位置） */}
          <details className="anim-ext-details" data-theme-editor="true">
            <summary className="insp-title">自定义主题</summary>
            <div className="grid2">
              {SWATCHES.map((item) => (
                <div key={item.key} className="field-row">
                  <span className="field-label">{item.label}</span>
                  <input
                    type="color"
                    className="color-input"
                    data-theme-color={item.key}
                    aria-label={`主题${item.label}色`}
                    value={resolvePanelColor(theme.colors[item.key], theme)}
                    onChange={(e) => patchTheme({ colors: { [item.key]: e.target.value } })}
                  />
                </div>
              ))}
            </div>
            <div className="field-row">
              <span className="field-label">西文字体</span>
              <input
                type="text"
                className="num-input"
                data-theme-font-latin="true"
                aria-label="西文字体"
                value={theme.fonts.latin}
                onChange={(e) => patchTheme({ fonts: { latin: e.target.value } })}
              />
            </div>
            <div className="field-row">
              <span className="field-label">中文字体</span>
              <input
                type="text"
                className="num-input"
                data-theme-font-cjk="true"
                aria-label="中文字体"
                value={theme.fonts.cjk}
                onChange={(e) => patchTheme({ fonts: { cjk: e.target.value } })}
              />
            </div>
            <div className="grid2">
              {theme.scale.map((v, i) => (
                <NumField
                  key={i}
                  label={`字档${i + 1}`}
                  value={v}
                  min={8}
                  onCommit={(nv) => {
                    const next = [...theme.scale] as Theme['scale'];
                    next[i] = nv;
                    patchTheme({ scale: next });
                  }}
                />
              ))}
            </div>
            <div className="insp-note">色板 / 字体 / 字号档即时生效，一步撤销。</div>
          </details>
          {/* v3.7.1：母版占位符样式（title/subtitle/body），套用版式时应用。
              放在主题按钮之后，不影响上方主题预设的 e2e 点击位置。 */}
          <details className="anim-ext-details" data-master-placeholders="true">
            <summary className="insp-title">占位符样式（套用版式时生效）</summary>
            {(['title', 'subtitle', 'body'] as const).map((role) => {
              const slot = master?.placeholders?.[role] ?? {};
              // v3.10.1：默认读当前页同角色占位符的 box，编辑即存为母版覆盖
              const curBox = nodes.find((n) => (n as { placeholder?: string }).placeholder === role)?.box;
              const bx = slot.box ?? curBox;
              return (
                <div key={role} className="master-ph-row" data-master-ph={role}>
                  <span className="master-ph-label">{role === 'title' ? '标题' : role === 'subtitle' ? '副标题' : '正文'}</span>
                  <div className="grid2">
                    <NumField label="字号" value={slot.size ?? 0} min={0} onCommit={(v) => setPlaceholderField(role, { size: v > 0 ? v : undefined })} />
                    <div className="field-row">
                      <span className="field-label">颜色</span>
                      <input
                        type="color"
                        className="color-input"
                        data-master-ph-color={role}
                        aria-label={`${role} 占位符颜色`}
                        value={resolvePanelColor(slot.color ?? '@text', theme)}
                        onChange={(e) => setPlaceholderField(role, { color: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="seg-row">
                    {(['left', 'center', 'right'] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={(slot.align ?? 'left') === a ? 'seg seg--on' : 'seg'}
                        data-master-ph-align={`${role}-${a}`}
                        onClick={() => setPlaceholderField(role, { align: a })}
                      >
                        {a === 'left' ? '左' : a === 'center' ? '中' : '右'}
                      </button>
                    ))}
                  </div>
                  <div className="grid2">
                    <NumField label="X" value={bx?.x ?? 0} min={0} onCommit={(v) => setPlaceholderField(role, { box: { ...(bx ?? { x: 0, y: 0, w: 1, h: 1 }), x: v } })} />
                    <NumField label="Y" value={bx?.y ?? 0} min={0} onCommit={(v) => setPlaceholderField(role, { box: { ...(bx ?? { x: 0, y: 0, w: 1, h: 1 }), y: v } })} />
                    <NumField label="宽" value={bx?.w ?? 0} min={1} onCommit={(v) => setPlaceholderField(role, { box: { ...(bx ?? { x: 0, y: 0, w: 1, h: 1 }), w: v } })} />
                    <NumField label="高" value={bx?.h ?? 0} min={1} onCommit={(v) => setPlaceholderField(role, { box: { ...(bx ?? { x: 0, y: 0, w: 1, h: 1 }), h: v } })} />
                  </div>
                </div>
              );
            })}
          </details>
          {/* v3.6 动画窗格：本页所有带动画的节点列表（折叠；不影响上方主题按钮位置） */}
          <details className="insp-section anim-ext-details" data-anim-pane="true">
            <summary className="insp-title">本页动画 · {animatedNodes.length} 个</summary>
            {/* v3.19.0：预览当前页动画 / 切换（即时重播，不写文档） */}
            <div className="seg-row">
              <button
                type="button"
                className="seg"
                data-anim-preview="true"
                title="重播本页对象进场动画"
                onClick={previewAnimations}
              >
                预览动画
              </button>
              <button
                type="button"
                className="seg"
                data-transition-preview="true"
                title="重播本页切换效果"
                onClick={previewTransition}
              >
                预览切换
              </button>
            </div>
            {animatedNodes.length === 0 ? (
              <div className="anim-pane-empty" data-anim-pane-empty="true">本页暂无动画（选中对象设置进场动画）</div>
            ) : (
              <div className="anim-pane-list" data-anim-pane-list="true">
                {animatedNodes.map((n, idx) => (
                  <div key={n.id} className="anim-pane-row" data-anim-pane-row={n.id}>
                    <span className="anim-pane-idx">{idx + 1}</span>
                    <span className="anim-pane-name" data-anim-pane-name={n.id}>{nodeNameForAnim(n)}</span>
                    <span className="anim-pane-kind">{n.kind}</span>
                    <button
                      type="button"
                      className="anim-pane-x"
                      data-anim-pane-del={n.id}
                      title="删除此动画"
                      onClick={() => updateNode(n.id, { anim: undefined, animDuration: undefined, animDelay: undefined, animTrigger: undefined })}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="anim-pane-clear"
                  data-anim-pane-clear="true"
                  onClick={() => {
                    for (const n of animatedNodes) {
                      updateNode(n.id, { anim: undefined, animDuration: undefined, animDelay: undefined, animTrigger: undefined });
                    }
                  }}
                >
                  清除全部动画
                </button>
              </div>
            )}
          </details>
          {reusableBlocksPanel}
          {mastersPanel}
          {/* v3.24.0：更多工具（字体替换 / 文档统计 / 自定义放映）—— 收在一个折叠 details 里，不占页面态高度 */}
          <details className="insp-section anim-ext-details" data-more-tools="true">
            <summary className="insp-title">更多工具</summary>
          {/* v3.26.0：页面背景填充 */}
          <details className="anim-ext-details" data-bg-fill="true">
            <summary className="insp-title">页面背景</summary>
            <div className="field-row">
              <span className="field-label">渐变</span>
              <input type="color" className="color-input" data-bg-grad-a="true" value={bgGradA} onChange={(e) => setBgGradA(e.target.value)} />
              <input type="color" className="color-input" data-bg-grad-b="true" value={bgGradB} onChange={(e) => setBgGradB(e.target.value)} />
              <button type="button" className="anim-pane-clear" data-bg-grad-apply="true" onClick={() => setSlideBg({ bgGradient: [bgGradA, bgGradB] })}>
                应用渐变
              </button>
            </div>
            <div className="field-row">
              <span className="field-label">图片</span>
              <input
                type="file"
                className="num-input"
                data-bg-image-input="true"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  void fileToDataUrl(f).then((im) => setSlideBg({ bgImage: im.src })).catch(() => undefined);
                }}
              />
            </div>
            <button type="button" className="anim-pane-clear" data-bg-clear="true" onClick={() => setSlideBg({ bgGradient: undefined, bgImage: undefined })}>
              清除背景
            </button>
          </details>
          {/* v3.26.7：讲义 / 备注母版 */}
          <details className="anim-ext-details" data-print-master="true">
            <summary className="insp-title">讲义 / 备注母版</summary>
            <div className="field-row">
              <span className="field-label">讲义页眉</span>
              <input className="num-input" data-handout-master-header-input="true" value={docForStats.handoutMaster?.header ?? ''} onChange={(e) => setPrintMaster('handout', { header: e.target.value })} />
            </div>
            <div className="field-row">
              <span className="field-label">讲义页脚</span>
              <input className="num-input" data-handout-master-footer-input="true" value={docForStats.handoutMaster?.footer ?? ''} onChange={(e) => setPrintMaster('handout', { footer: e.target.value })} />
            </div>
            <label className="field">
              <span className="field-label">讲义页码</span>
              <input type="checkbox" data-handout-master-pagenumber-input="true" checked={docForStats.handoutMaster?.pageNumber === true} onChange={(e) => setPrintMaster('handout', { pageNumber: e.target.checked })} />
            </label>
            <div className="field-row">
              <span className="field-label">备注页眉</span>
              <input className="num-input" data-notes-master-header-input="true" value={docForStats.notesMaster?.header ?? ''} placeholder="留空=第 N 页 · 演讲者备注" onChange={(e) => setPrintMaster('notes', { header: e.target.value })} />
            </div>
            <div className="field-row">
              <span className="field-label">备注页脚</span>
              <input className="num-input" data-notes-master-footer-input="true" value={docForStats.notesMaster?.footer ?? ''} onChange={(e) => setPrintMaster('notes', { footer: e.target.value })} />
            </div>
            <label className="field">
              <span className="field-label">备注页码</span>
              <input type="checkbox" data-notes-master-pagenumber-input="true" checked={docForStats.notesMaster?.pageNumber === true} onChange={(e) => setPrintMaster('notes', { pageNumber: e.target.checked })} />
            </label>
          </details>
          {/* v3.24.0：字体替换 */}
          <details className="insp-section anim-ext-details" data-font-replace="true">
            <summary className="insp-title">字体替换 · {fontUsages.length}</summary>
            <div className="seg-row">
              {fontUsages.map((u) => (
                <button
                  key={u.name}
                  type="button"
                  className={fontFrom === u.name ? 'seg seg--on' : 'seg'}
                  data-font-replace-pick={u.name}
                  onClick={() => setFontFrom(u.name)}
                >
                  {u.name}（{u.count}）
                </button>
              ))}
            </div>
            <div className="field-row">
              <span className="field-label">替换为</span>
              <input
                type="text"
                className="num-input"
                data-font-replace-to="true"
                placeholder="目标字体族"
                value={fontTo}
                onChange={(e) => setFontTo(e.target.value)}
              />
              <button type="button" className="anim-pane-clear" data-font-replace-apply="true" onClick={applyFontReplace}>
                替换
              </button>
            </div>
          </details>
          {/* v3.24.0：文档属性 / 统计 */}
          <details className="insp-section anim-ext-details" data-doc-stats="true">
            <summary className="insp-title">文档统计 · {docStats.slides} 页</summary>
            <div data-doc-stats-body="true">
              <div className="kv"><span className="kv-k">幻灯片</span><span className="kv-v">{docStats.slides}</span></div>
              <div className="kv"><span className="kv-k">节点</span><span className="kv-v">{docStats.nodes}</span></div>
              <div className="kv"><span className="kv-k">文本字符</span><span className="kv-v">{docStats.chars}</span></div>
              <div className="kv"><span className="kv-k">创建</span><span className="kv-v">{docForStats.meta.created}</span></div>
              <div className="kv"><span className="kv-k">修改</span><span className="kv-v">{docForStats.meta.modified}</span></div>
            </div>
          </details>
          {/* v3.24.0：自定义放映 */}
          <details className="insp-section anim-ext-details" data-custom-shows="true">
            <summary className="insp-title">自定义放映 · {customShows.length}</summary>
            {customShows.length === 0 ? (
              <div className="anim-pane-empty">还没有自定义放映</div>
            ) : (
              <div className="anim-pane-list">
                {customShows.map((cs) => (
                  <div key={cs.id} className="anim-pane-row" data-custom-show-row={cs.id}>
                    <span className="anim-pane-name">{cs.name} · {cs.slides.length} 页</span>
                    <button type="button" className="anim-pane-clear" data-custom-show-play={cs.id} onClick={() => playCustomShow(cs)}>放映</button>
                    <button type="button" className="anim-pane-x" data-custom-show-del={cs.id} onClick={() => setCustomShows(customShows.filter((x) => x.id !== cs.id))}>×</button>
                  </div>
                ))}
              </div>
            )}
            <div className="field-row">
              <input type="text" className="num-input" data-custom-show-name="true" placeholder="放映名" value={customShowName} onChange={(e) => setCustomShowName(e.target.value)} />
              <input type="text" className="num-input" data-custom-show-pages="true" placeholder="页码 1,3,5" value={customShowPages} onChange={(e) => setCustomShowPages(e.target.value)} />
              <button type="button" className="anim-pane-clear" data-custom-show-add="true" onClick={addCustomShow}>新建</button>
            </div>
          </details>
          {/* v3.23.0：放映设置（循环放映 / 按排练计时自动播放） */}
          <details className="insp-section anim-ext-details" data-present-settings="true">
            <summary className="insp-title">放映设置</summary>
            <div className="seg-row">
              <button
                type="button"
                className={presentLoop ? 'seg seg--on' : 'seg'}
                data-present-loop="true"
                onClick={togglePresentLoop}
              >
                循环放映：{presentLoop ? '开' : '关'}
              </button>
              <button
                type="button"
                className={presentAuto ? 'seg seg--on' : 'seg'}
                data-present-auto="true"
                onClick={togglePresentAuto}
              >
                按排练计时自动播放：{presentAuto ? '开' : '关'}
              </button>
            </div>
            <div className="insp-note">循环放映：播完最后一页回到第一页。自动播放：用每页排练计时（未计时用 3 秒）。放映中按 B 黑屏。</div>
          </details>
          </details>
          {masterViewOpen ? (
            <div className="master-view-overlay" data-master-view="true" role="dialog" aria-modal="true" aria-label="母版视图" ref={masterViewRef}>
              <div className="master-view-panel">
                <div className="master-view-head">
                  <span>母版视图 · {master?.name ?? '母版 1'}</span>
                  <button type="button" className="shortcut-close" data-master-view-close="true" onClick={() => setMasterViewOpen(false)}>×</button>
                </div>
                <div className="seg-row">
                  {masters.map((m, i) => (
                    <button
                      key={m.id ?? i}
                      type="button"
                      className={m.id !== undefined && m.id === master?.id ? 'seg seg--on' : 'seg'}
                      data-master-view-pick={m.id ?? `legacy-${i}`}
                      onClick={() => { if (m.id) switchMaster(m.id); }}
                    >
                      {m.name ?? `母版 ${i + 1}`}
                    </button>
                  ))}
                </div>
                {(['title', 'subtitle', 'body'] as const).map((role) => {
                  const slot = master?.placeholders?.[role] ?? {};
                  const bx = slot.box ?? { x: 0, y: 0, w: 0, h: 0 };
                  return (
                    <div key={role} className="master-view-role" data-master-view-role={role}>
                      <div className="master-ph-label">{role === 'title' ? '标题' : role === 'subtitle' ? '副标题' : '正文'}</div>
                      <div className="grid2">
                        <NumField label="字号" value={slot.size ?? 0} min={0} onCommit={(v) => setPlaceholderField(role, { size: v > 0 ? v : undefined })} />
                        <NumField label="X" value={bx.x} min={0} onCommit={(v) => setPlaceholderField(role, { box: { ...bx, x: v } })} />
                        <NumField label="Y" value={bx.y} min={0} onCommit={(v) => setPlaceholderField(role, { box: { ...bx, y: v } })} />
                        <NumField label="宽" value={bx.w} min={1} onCommit={(v) => setPlaceholderField(role, { box: { ...bx, w: v } })} />
                        <NumField label="高" value={bx.h} min={1} onCommit={(v) => setPlaceholderField(role, { box: { ...bx, h: v } })} />
                      </div>
                    </div>
                  );
                })}
                <div className="field-row">
                  <span className="field-label">页眉</span>
                  <input type="text" className="num-input" data-master-view-header="true" value={master?.header ?? ''} onChange={(e) => setMasterField({ header: e.target.value })} />
                </div>
                <div className="field-row">
                  <span className="field-label">日期</span>
                  <input type="text" className="num-input" data-master-view-date="true" value={master?.dateText ?? ''} onChange={(e) => setMasterField({ dateText: e.target.value })} />
                </div>
                <div className="field-row">
                  <span className="field-label">页脚</span>
                  <input type="text" className="num-input" data-master-view-footer="true" value={master?.footer ?? ''} onChange={(e) => setMasterField({ footer: e.target.value })} />
                </div>
                <label className="field">
                  <span className="field-label">页码</span>
                  <input type="checkbox" data-master-view-pagenumber="true" checked={master?.pageNumber === true} onChange={(e) => setMasterField({ pageNumber: e.target.checked })} />
                </label>
                <div className="field-row">
                  <span className="field-label">起始编号</span>
                  <input type="number" className="num-input" data-master-view-pn-start="true" min={0} value={master?.pageNumberStart ?? 1} onChange={(e) => setMasterField({ pageNumberStart: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
                </div>
                <div className="seg-row">
                  {([['number', '纯数字'], ['numberTotal', '数字 / 总数'], ['pageOf', '第 N 页 / 共 M 页']] as const).map(([f, lb]) => (
                    <button
                      key={f}
                      type="button"
                      className={(master?.pageNumberFormat ?? 'numberTotal') === f ? 'seg seg--on' : 'seg'}
                      data-master-view-pn-format={f}
                      onClick={() => setMasterField({ pageNumberFormat: f })}
                    >
                      {lb}
                    </button>
                  ))}
                </div>
                <label className="field">
                  <span className="field-label">日期自动（当天）</span>
                  <input type="checkbox" data-master-view-dateauto="true" checked={master?.dateAuto === true} onChange={(e) => setMasterField({ dateAuto: e.target.checked })} />
                </label>
                <div className="field-row">
                  <span className="field-label">水印</span>
                  <input type="text" className="num-input" data-master-view-watermark="true" value={master?.watermark ?? ''} onChange={(e) => setMasterField({ watermark: e.target.value })} />
                </div>
                <div className="insp-note">母版视图：占位符位置 / 字号、页脚 / 页码 / 水印，改完一步撤销，点 × 关闭。</div>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  const id = single.id;
  const box = single.box;
  const patch = (p: NodePatch) => updateNode(id, p);
  const head = TYPE_LABEL[single.type] ?? single.type;
  const textNode = single.type === 'text' ? single : null;
  const shapeNode = single.type === 'shape' ? single : null;
  const lineNode = single.type === 'line' ? single : null;
  const imageNode = single.type === 'image' ? single : null;
  const groupNode = single.type === 'group' ? single : null;
  const tableNode = single.type === 'table' ? single : null;
  const chartNode = single.type === 'chart' ? single : null;
  const mediaNode = single.type === 'media' ? single : null;

  /**
   * GAP1B：chart 字段不在 ops.NodePatch 交集内，且 ops.assertNode 不认 chart 类型，
   * 所以走「整文档替换 + 恢复当前页」—— 仍然由 applyDoc 记历史、落盘、清 redo。
   */
  const patchChart = (p: Partial<ChartNode>): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const slides = state.doc.slides.map((s) =>
      s.id !== current.id
        ? s
        : { ...s, nodes: s.nodes.map((n): Node => (n.id === id ? ({ ...n, ...p } as Node) : n)) },
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    // replaceDoc 把当前页切到首页；这里恢复用户正在看的那一页（不进历史）。
    setCurrentSlide(current.id);
  };

  /** GAP1D：media 同理 —— assertNode 不认 media，走整文档替换 + 恢复当前页（一步撤销）。 */
  const patchMedia = (p: Partial<MediaNode>): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const slides = state.doc.slides.map((s) =>
      s.id !== current.id
        ? s
        : { ...s, nodes: s.nodes.map((n): Node => (n.id === id ? ({ ...n, ...p } as Node) : n)) },
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(current.id);
  };

  return (
    <section className="inspector">
      <LayersSection />
      {alignBar}
      <BatchStyleSection />
      <div className="insp-head">{head}</div>

      {groupNode ? (
        <GroupSection
          node={groupNode}
          nodesById={new Map(nodes.map((n) => [n.id, n]))}
          onSmartArtText={(childId, text) => {
            const child = nodes.find((n) => n.id === childId);
            if (child && child.type === 'text') {
              updateNode(childId, { runs: [{ ...(child.runs[0] ?? { t: '' }), t: text }] });
            }
          }}
          onSmartArtLevel={(childId, delta) => {
            const child = nodes.find((n) => n.id === childId);
            if (child && child.type === 'text') {
              const level = Math.max(0, Math.min(2, (child.style.level ?? 0) + delta));
              updateNode(childId, { style: { ...child.style, level, size: Math.max(10, 18 - level * 2) } });
            }
          }}
        />
      ) : (
        <div className="insp-section">
          <div className="insp-title">位置与尺寸</div>
          <div className="grid2">
            <NumField label="X" value={box.x} onCommit={(v) => setBox(id, { ...box, x: v })} />
            <NumField label="Y" value={box.y} onCommit={(v) => setBox(id, { ...box, y: v })} />
            <NumField label="宽" value={box.w} min={1} onCommit={(v) => setBox(id, { ...box, w: v })} />
            <NumField label="高" value={box.h} min={1} onCommit={(v) => setBox(id, { ...box, h: v })} />
          </div>
        </div>
      )}

      {/* v3.6：图层操作（隐藏 / 锁定 / 重命名）——对象态，折叠不挤面板高度 */}
      <details className="insp-section anim-ext-details" data-node-actions-section="true">
        <summary className="insp-title">图层操作</summary>
        <div className="seg-row">
          <button
            type="button"
            className={single.hidden ? 'seg seg--on' : 'seg'}
            data-node-action="hide"
            onClick={() => patch({ hidden: !single.hidden })}
          >
            {single.hidden ? '显示' : '隐藏'}
          </button>
          <button
            type="button"
            className={single.locked ? 'seg seg--on' : 'seg'}
            data-node-action="lock"
            onClick={() => patch({ locked: !single.locked })}
          >
            {single.locked ? '解锁' : '锁定'}
          </button>
          <button
            type="button"
            className="seg"
            data-node-action="rename"
            onClick={() => {
              const name = window.prompt('图层名称（留空 = 自动）', single.name ?? '');
              if (name !== null) patch({ name: name.trim() || undefined });
            }}
          >
            重命名
          </button>
        </div>
        {/* v3.18.0：替代文本（无障碍 aria-label）—— 放进已有折叠块，不占面板高度 */}
        <div className="field-row">
          <span className="field-label">替代文本</span>
          <input
            className="num-input"
            data-node-alt="true"
            type="text"
            aria-label="替代文本"
            placeholder="给图片 / 形状等一个文字描述"
            value={single.alt ?? ''}
            onChange={(e) => {
              const v = e.target.value.trim();
              patch({ alt: v.length > 0 ? v : undefined });
            }}
          />
        </div>
      </details>

      {/* v3.17.0：对象效果 —— 阴影预设 */}
      <details className="insp-section anim-ext-details" data-node-effects="true">
        <summary className="insp-title">对象效果</summary>
        <div className="field-row">
          <span className="field-label">阴影</span>
          <div className="seg-row">
            {([['none', '无'], ['sm', '轻'], ['md', '中'], ['lg', '重']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={(single.shadow ?? 'none') === id ? 'seg seg--on' : 'seg'}
                data-node-shadow={id}
                onClick={() => patch({ shadow: id === 'none' ? undefined : id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </details>

      {/* GAP1C：当前节点进场动画（走 updateNode，一步撤销）。 */}
      <div className="insp-section">
        <div className="insp-title">进场动画</div>
        <div className="seg-row" data-node-anim-row="true">
          {ANIM_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={(single.anim ?? 'none') === opt.id ? 'seg seg--on' : 'seg'}
              data-node-anim={opt.id}
              onClick={() => patch({ anim: opt.id === 'none' ? undefined : opt.id })}
              title={`进场动画：${opt.label}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* v3.6：动画时间参数（折叠，不影响原按钮位置） */}
      <details className="insp-section anim-ext-details" data-anim-timing-section="true">
        <summary className="insp-title">动画时间参数</summary>
        <div className="grid2">
          <NumField label="时长ms" value={single.animDuration ?? 420} min={0} onCommit={(v) => patch({ animDuration: v })} />
          <NumField label="延迟ms" value={single.animDelay ?? 0} min={0} onCommit={(v) => patch({ animDelay: v })} />
        </div>
        <div className="field-row">
          <span className="field-label">开始方式</span>
          <div className="seg-row">
            {([['click', '单击'], ['with', '同时'], ['after', '之后']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={(single.animTrigger ?? 'click') === id ? 'seg seg--on' : 'seg'}
                data-anim-timing={id}
                onClick={() => patch({ animTrigger: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <span className="field-label">触发对象</span>
          <input
            type="text"
            className="num-input"
            data-anim-trigger-node="true"
            placeholder="点该对象 id 才播（空=自动）"
            value={single.animTriggerNode ?? ''}
            onChange={(e) => patch({ animTriggerNode: e.target.value.trim() || undefined })}
          />
        </div>
        <div className="field-row">
          <span className="field-label">附加动画</span>
          <input
            type="text"
            className="num-input"
            data-anim-extra-input="true"
            placeholder="逗号分隔，如 pulse,shake"
            value={(single.animExtra ?? []).map((x) => x.anim).join(',')}
            onChange={(e) => patch({ animExtra: e.target.value.trim() ? e.target.value.split(/[,\s]+/).filter(Boolean).map((anim) => ({ anim })) : undefined })}
          />
        </div>
        <div className="field-row">
          <button type="button" className="anim-pane-clear" data-anim-brush-copy="true" onClick={() => setAnimClip({ anim: single.anim, animDuration: single.animDuration, animDelay: single.animDelay, animTrigger: single.animTrigger, animExtra: single.animExtra })}>
            复制动画
          </button>
          <button type="button" className="anim-pane-clear" data-anim-brush-paste="true" onClick={() => { const clip = getAnimClip(); if (clip) patch(clip as unknown as NodePatch); }}>
            应用动画
          </button>
        </div>
      </details>

      {/* v3.5：按演示需求扩展的动画（进入 / 强调 / 退出），原 4 按钮不动。
          用 details 折叠：默认收起，不占垂直空间（否则会把下方表格按钮挤到可视区外，G3 用例点不到）。 */}
      <details className="insp-section anim-ext-details" data-anim-ext-section="true">
        <summary className="insp-title">更多动画（进入 / 强调 / 退出）</summary>
        {([
          { cat: '进入', items: [['flyIn', '飞入'], ['wipeIn', '擦除'], ['bounceIn', '弹跳'], ['spinIn', '旋转'], ['dropIn', '落下'], ['pathLine', '直线路径'], ['pathArc', '弧线路径']] },
          { cat: '强调', items: [['pulse', '脉冲'], ['shake', '摇摆'], ['grow', '放大'], ['bounce', '跳动']] },
          { cat: '退出', items: [['fadeOut', '淡出'], ['flyOut', '飞出'], ['shrinkOut', '缩小'], ['wipeOut', '擦除']] },
        ] as const).map((group) => (
          <div key={group.cat} className="anim-ext-group">
            <div className="anim-ext-cat">{group.cat}</div>
            <div className="seg-row">
              {group.items.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={single.anim === id ? 'seg seg--on' : 'seg'}
                  data-anim-ext={id}
                  onClick={() => patch({ anim: id })}
                  title={`${group.cat}动画：${label}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </details>

      {/* GAP3C：超链接 —— 文本 / 形状 / 图片等节点可挂链接（BaseNode.link，走 updateNode 一步撤销）。 */}
      <div className="insp-section">
        <div className="insp-title">超链接</div>
        <input
          className="num-input"
          data-node-link="true"
          type="text"
          aria-label="超链接地址"
          placeholder="https://…（留空 = 无链接）"
          value={single.link ?? ''}
          onChange={(e) => {
            const v = e.target.value.trim();
            patch({ link: v.length > 0 ? v : undefined });
          }}
        />
      </div>

      {/* v3.18.0：替代文本（无障碍 aria-label）已在「图层操作」折叠块内 */}
      {textNode ? (
        <TextSection
          node={textNode}
          theme={theme}
          onStyle={(p) => patch({ style: { ...textNode.style, ...p } })}
          onRuns={(runs) => patch({ runs })}
        />
      ) : null}

      {shapeNode ? <ShapeSection node={shapeNode} theme={theme} onPatch={patch} /> : null}

      {lineNode ? <LineSection node={lineNode} theme={theme} onPatch={patch} /> : null}

      {imageNode ? <ImageSection node={imageNode} theme={theme} onPatch={patch} /> : null}

      {tableNode ? (
        <TableSection
          node={tableNode}
          theme={theme}
          onPatch={patch}
          onCells={(target, cellPatch) => patchCells(tableNode.id, target, cellPatch)}
          onRow={(mode, at) => (mode === 'add' ? tableAddRow(tableNode.id, at) : tableRemoveRow(tableNode.id, at))}
          onCol={(mode, at) => (mode === 'add' ? tableAddCol(tableNode.id, at) : tableRemoveCol(tableNode.id, at))}
        />
      ) : null}

      {chartNode ? <ChartSection node={chartNode} theme={theme} onPatch={patchChart} /> : null}

      {mediaNode ? <MediaSection node={mediaNode} onPatch={patchMedia} /> : null}

      {single.blockId ? (
        <div className="insp-section" data-block-instance="true">
          <div className="insp-title">复用块实例</div>
          <div className="insp-note">修改本对象会同步到其它同块实例</div>
          <button
            type="button"
            className="anim-pane-clear"
            data-block-unlink="true"
            onClick={() => unlinkBlockInstance(single.id)}
          >
            断开同步
          </button>
        </div>
      ) : null}

      {reusableBlocksPanel}
    </section>
  );
}
