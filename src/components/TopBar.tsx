import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../utils/focusTrap';
import type { Box, MediaNode, Node, ShapeNode, Slide, TextNode } from '../model/types';
import { useDocStore } from '../store/docStore';
import { ZOOM_STEPS, useUiStore } from '../store/uiStore';
import { DEFAULT_TABLE_COL_W, DEFAULT_TABLE_ROW_H, LAYOUT_KINDS, createChartNode, createLayoutNodes, createMediaNode } from '../model/factory';
import { SMART_ART_KINDS, createSmartArt } from '../model/factory';
import { isTypingTarget } from '../utils/keyboard';
import type { LayoutKind, SmartArtKind } from '../model/factory';
import { centeredBox, fileToDataUrl } from '../utils/image';
import {
  exportFileName,
  fontsUsedBy,
  formatFontError,
  loadFontFaceCss,
  renderDocHTML,
  renderStaticHTML,
  staticExportFileName,
} from '../export/renderHTML';
import { printDocHTML } from '../export/print';
import { exportDocToPptx, pptxFileName } from '../export/pptx';
import { docxFileName, exportDocToDocx } from '../export/docx';
import { exportDocToOfd, ofdFileName } from '../export/ofd';
import { importPptx } from '../import/pptx';
import { SHAPE_LIBRARY, SHAPE_LIBRARY_EXT } from './NodeView';
import FindReplaceDialog from './FindReplaceDialog';
import FileMenu from './FileMenu';
import NotesPanel from './NotesPanel';
import DocLockDialog from './DocLockDialog';
import DocTabs from './DocTabs';
import { isDesktop } from '../storage/adapter';
import { setCurrentPath } from '../storage/desktop';
import {
  IconChart, IconDoc, IconExport, IconFind, IconFormatPainter, IconGrid, IconImage,
  IconImport, IconJson, IconLayout, IconLine, IconMedia, IconMenu, IconNotes,
  IconOpen, IconPlus, IconPresent, IconPrint, IconPptx, IconRedo, IconRuler,
  IconSave, IconShape, IconShapes, IconSmartArt, IconTable, IconText, IconUndo,
} from './icons';

const TEXT_W = 420;
const TEXT_H = 120;
const SHAPE_W = 320;
const SHAPE_H = 200;
const LINE_W = 360;
const LINE_H = 24;
const CHART_W = 480;
const CHART_H = 300;
/** GAP1C：关系图（SmartArt 近似）的默认占位框。 */
const SMART_W = 760;
const SMART_H = 380;
/** GAP1D：媒体节点的默认占位框（video 16:9；audio 扁条）。 */
const MEDIA_VIDEO_W = 640;
const MEDIA_VIDEO_H = 360;
const MEDIA_AUDIO_W = 640;
const MEDIA_AUDIO_H = 72;

/** 插入表格的默认规格（任务书 B1：3×3、列宽均分、行高 40）。 */
const TABLE_ROWS = 3;
const TABLE_COLS = 3;
const TABLE_W = TABLE_COLS * DEFAULT_TABLE_COL_W;
const TABLE_H = TABLE_ROWS * DEFAULT_TABLE_ROW_H;

/** 导出体积提示的展示时长（毫秒）。 */
const NOTICE_MS = 8000;

/** 导出按钮的 title：让用户在点之前就知道代价（TASK-V11 第 5 节）。 */
const EXPORT_TITLE = '导出 · 单文件 HTML（双击即可放映）· 将内嵌字体，文件约 3.6 MB';

/**
 * 字体加载失败的统一提示（BUGFIX-2026-12-17）。
 *
 * 人话部分由 formatFontError 决定：网络错误换成可操作中文，HTTP 404 / 字节异常保留原文。
 * 三处入口只各自补「哪个动作」与「没做成什么」，人话本体逐字共用，不再各写各的。
 */
const fontFailureAlert = (action: string, err: unknown, notDone: string): string =>
  `${action}失败：\n\n${formatFontError(err)}\n\n${notDone}`;

const EPS = 1e-4;

/**
 * U3：新对象不要叠在旧对象上。
 *
 * 「插入」一律落在画布正中，连插三个就会完全重合（用户看不出发生了三次插入）。
 * 规则：先看中心点是否落在已有节点的 box 里；命中就整体 +24px 斜着挪一步再看，
 * 最多挪 8 次（+192px），8 次还重叠就照最后的位置放 —— 不无限避让，保证行为可预测。
 */
const AVOID_STEP = 24;
const AVOID_TRIES = 8;

const avoidOverlap = (box: Box, nodes: Node[]): Box => {
  let next: Box = { ...box };
  for (let i = 0; i < AVOID_TRIES; i += 1) {
    const cx = next.x + next.w / 2;
    const cy = next.y + next.h / 2;
    const hit = nodes.some(
      (node) => cx >= node.box.x && cx <= node.box.x + node.box.w && cy >= node.box.y && cy <= node.box.y + node.box.h,
    );
    if (!hit) return next;
    next = { ...next, x: next.x + AVOID_STEP, y: next.y + AVOID_STEP };
  }
  return next;
};

export interface TopBarProps {
  /** 打开编辑器内放映层（App 持有放映层与 F5 快捷键）。 */
  onPresent: () => void;
  /** 从当前页开始放映（当页播放）。 */
  onPresentFromCurrent: () => void;
  /** v3.10.3：文件菜单里的「快捷键一览」入口（App 持有对话框状态）。 */
  onShortcutHelp?: () => void;
}

export default function TopBar({ onPresent, onPresentFromCurrent, onShortcutHelp }: TopBarProps) {
  const page = useDocStore((s) => s.doc.page);
  const title = useDocStore((s) => s.doc.meta.title);
  const setTitle = useDocStore((s) => s.setTitle);
  const addText = useDocStore((s) => s.addText);
  const addShape = useDocStore((s) => s.addShape);
  const updateNode = useDocStore((s) => s.updateNode);
  const addImage = useDocStore((s) => s.addImage);
  const addLine = useDocStore((s) => s.addLine);
  const addTable = useDocStore((s) => s.addTable);
  /** S16：导入 PPTX 走 replaceDoc（进撤销栈，一步 Ctrl+Z 可回退）。 */
  const replaceDoc = useDocStore((s) => s.replaceDoc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const resetDoc = useDocStore((s) => s.resetDoc);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  // 选择器返回布尔值：只有「能不能撤销 / 重做」真的翻面时才重渲染本组件。
  const undoable = useDocStore((s) => s.canUndo());
  const redoable = useDocStore((s) => s.canRedo());

  const zoom = useUiStore((s) => s.zoom);
  const setZoom = useUiStore((s) => s.setZoom);
  const setAutoFit = useUiStore((s) => s.setAutoFit);
  const showJson = useUiStore((s) => s.showJson);
  const toggleJson = useUiStore((s) => s.toggleJson);
  const select = useUiStore((s) => s.select);
  const startEdit = useUiStore((s) => s.startEdit);
  /** GAP2-P2 格式刷 / P3 网格 / P4 查找替换：只读 uiStore，不订阅文档。 */
  const formatPainter = useUiStore((s) => s.formatPainter);
  const enterFormatPainter = useUiStore((s) => s.enterFormatPainter);
  const exitFormatPainter = useUiStore((s) => s.exitFormatPainter);
  const showGrid = useUiStore((s) => s.showGrid);
  const toggleGrid = useUiStore((s) => s.toggleGrid);
  /** GAP2B-P1：标尺开关（与网格独立，纯视图状态）。 */
  const showRuler = useUiStore((s) => s.showRuler);
  const toggleRuler = useUiStore((s) => s.toggleRuler);
  const showFind = useUiStore((s) => s.showFind);
  const toggleFind = useUiStore((s) => s.toggleFind);
  const selectedIds = useUiStore((s) => s.selectedIds);
  /** GAP3-P1：备注面板开关（TopBar 本地状态；面板是浮动层）。 */
  const [showNotes, setShowNotes] = useState(false);
  /** v3.26.5：文档加密对话框（null = 关）。 */
  const [lockDlg, setLockDlg] = useState<{ mode: 'set' | 'unlock'; path?: string } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  /** S16：导入 PPTX 的隐藏文件输入。 */
  const pptxFileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  /** S16：导出 / 导入 PPTX 进行中，期间禁用两个按钮防连点。 */
  const [pptxBusy, setPptxBusy] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [exporting, setExporting] = useState(false);
  /** v3.1.1：生僻字兼容档 —— 勾上后导出嵌 full-CJK 字体（U+4E00–9FFF 全块，约 9.1MB）。 */
  const [fullCjk, setFullCjk] = useState(false);
  /** 「导出静态版」进行中：读字体 + 拼长文档，禁用按钮防止连点。 */
  const [exportingStatic, setExportingStatic] = useState(false);
  /** 「导出 PDF」进行中：从读字体到打印对话框关闭为止都算，防止连点弹两个对话框。 */
  const [printing, setPrinting] = useState(false);
  /** S13-P2：打印选项面板。面板开着时点「开始打印」才真的打印。 */
  const [printPanel, setPrintPanel] = useState(false);
  const printPanelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(printPanelRef, printPanel);
  /** 打印面板位置（fixed）：顶栏 overflow 会裁掉绝对定位的下拉层，理由同 TopBarTemplates。 */
  const [printPos, setPrintPos] = useState<{ left: number; top: number } | null>(null);
  const printWrapRef = useRef<HTMLDivElement | null>(null);
  /** 纸张：16:9（跟随画布）/ A4 横向。 */
  const [printPaper, setPrintPaper] = useState<'wide' | 'a4l'>('wide');
  /** 页码：默认关（任务书 3.1 的默认值）。 */
  const [printNumbers, setPrintNumbers] = useState(false);
  /** v3.23.0：打印附备注页。 */
  const [printNotes, setPrintNotes] = useState(false);
  /** v3.23.0：讲义版式（0 = 普通逐页）。 */
  const [printHandout, setPrintHandout] = useState<0 | 2 | 3 | 6>(0);
  /** GAP1A：形状下拉面板。顶栏 overflow 会裁绝对定位，故用 fixed + 视口坐标（同打印面板）。 */
  const [shapePanel, setShapePanel] = useState(false);
  const [shapePos, setShapePos] = useState<{ left: number; top: number } | null>(null);
  const shapeBtnRef = useRef<HTMLButtonElement | null>(null);
  /** GAP1C：关系图（SmartArt 近似）下拉面板。同 shapePanel，fixed + 视口坐标。 */
  const [smartPanel, setSmartPanel] = useState(false);
  const [smartPos, setSmartPos] = useState<{ left: number; top: number } | null>(null);
  const smartBtnRef = useRef<HTMLButtonElement | null>(null);
  /** GAP1D：媒体（视频 / 音频）下拉面板。同 smartPanel，fixed + 视口坐标。 */
  const [mediaPanel, setMediaPanel] = useState(false);
  const [mediaPos, setMediaPos] = useState<{ left: number; top: number } | null>(null);
  const mediaBtnRef = useRef<HTMLButtonElement | null>(null);
  /** GAP1E：版式模板（母版轻量替代）下拉面板。同 smartPanel，fixed + 视口坐标。 */
  const [layoutPanel, setLayoutPanel] = useState(false);
  const [layoutAll, setLayoutAll] = useState(false);
  const [layoutPos, setLayoutPos] = useState<{ left: number; top: number } | null>(null);
  const layoutBtnRef = useRef<HTMLButtonElement | null>(null);
  /** 导出结果提示（实际体积）。空 = 不显示。 */
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  /** 桌面：仅在桌面环境渲染打开/保存按钮，Web 版 DOM 完全不变（e2e 零回归）。 */
  const desktop = isDesktop();
  /** 新建之后必须先另存为一次：主进程仍记着旧路径，不能让空白文档覆盖它。 */
  const forceSaveAs = useRef(false);

  /** APE 工具条：菜单标签行的当前激活项。'开始' 显示全部组；其它标签只显示对应组（用 CSS data-active-tab 控制显隐）。 */
  const [activeTab, setActiveTab] = useState('开始');

  /** 顶栏标题原地编辑（P3）：编辑态 + 草稿 + 输入框引用。 */
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const titleRef = useRef<HTMLInputElement | null>(null);
  /** Esc 取消之后浏览器可能还会补一个 blur：用这个标记让那一次 blur 不提交。 */
  const skipTitleCommit = useRef(false);

  // 进入编辑态后自己 focus + 全选。
  // 放在 effect 里而不是 autoFocus：进入编辑是 click（不是 pointerdown）触发的，
  // 默认动作已经结束，不存在坑 5 那种「焦点被同一个 mousedown 夺走」的问题，一次 focus 就够。
  useEffect(() => {
    if (!editingTitle) return;
    const el = titleRef.current;
    if (el === null) return;
    el.focus();
    el.select();
  }, [editingTitle]);

  useEffect(() => {
    return () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const showNotice = (text: string) => {
    setNotice(text);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      noticeTimer.current = null;
      setNotice(null);
    }, NOTICE_MS);
  };

  /** 桌面桥接失败文案：不吞错误，原样给用户看。 */
  const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
  const pathBase = (p: string): string => {
    const parts = p.split(/[\\/]/);
    return parts[parts.length - 1] || p;
  };

  /** 打开 .ape 项目：系统对话框由主进程负责，渲染层只接管归一后的文档。 */
  const onOpenApe = async (): Promise<void> => {
    const bridge = window.ape;
    if (!bridge) return;
    try {
      const result = await bridge.openFile();
      if (!result) return; // 用户取消，静默
      if ('encrypted' in result && result.encrypted) {
        // v3.26.5：加密文档 → 弹密码框，输对了再 loadPath 装载
        setLockDlg({ mode: 'unlock', path: result.path });
        return;
      }
      forceSaveAs.current = false;
      setCurrentPath(result.path);
      if (result.doc) useDocStore.getState().loadDocument(result.doc);
      showNotice(`已打开 ${pathBase(result.path)}`);
    } catch (err) {
      window.alert('打开失败：\n\n' + errText(err));
    }
  };

  /** 保存 / 另存为 .ape；无路径或 saveAs=true 时主进程弹系统保存对话框。 */
  const onSaveApe = async (saveAs = false): Promise<void> => {
    const bridge = window.ape;
    if (!bridge) return;
    try {
      const result = await bridge.saveFile(useDocStore.getState().doc, saveAs || forceSaveAs.current);
      if (!result) return;
      forceSaveAs.current = false;
      setCurrentPath(result.path);
      showNotice(`已保存 ${pathBase(result.path)}`);
    } catch (err) {
      window.alert('保存失败：\n\n' + errText(err));
    }
  };

  /** v3.6.3：Ctrl+N/O/S/Shift+S 全局快捷键。桌面版由 electron 菜单 accelerator 处理（避免双触发），
   浏览器 / e2e 环境没有原生菜单，这里兜底补齐。 */
  useEffect(() => {
    if (desktop) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (isTypingTarget(event.target as HTMLElement | null)) return;
      const k = event.key.toLowerCase();
      if (k === 'n') {
        event.preventDefault();
        forceSaveAs.current = true;
        setCurrentPath(null);
        resetDoc();
      } else if (k === 'o') {
        event.preventDefault();
        void onOpenApe();
      } else if (k === 's') {
        event.preventDefault();
        void onSaveApe(event.shiftKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** 当前页的节点（只在「插入」这一刻读一次，不为此多订阅一次 store）。 */
  const currentNodes = (): Node[] => {
    const state = useDocStore.getState();
    const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
    return slide ? slide.nodes : [];
  };

  const insertText = () => {
    const id = addText(
      avoidOverlap({ x: (page.w - TEXT_W) / 2, y: (page.h - TEXT_H) / 2, w: TEXT_W, h: TEXT_H }, currentNodes()),
    );
    if (id) {
      select(id);
      // 插入后直接进入编辑态：主流演示程序的习惯，省掉「还要再双击一次」的困惑。
      startEdit(id);
    }
  };

  const insertShape = () => {
    const id = addShape(
      avoidOverlap({ x: (page.w - SHAPE_W) / 2, y: (page.h - SHAPE_H) / 2, w: SHAPE_W, h: SHAPE_H }, currentNodes()),
    );
    if (id) select(id);
  };

  /**
   * GAP1A：插入指定形状。
   * addShape 走工厂默认 rect，紧接着 updateNode 写 shape —— 两步各自进撤销栈，
   * 所以 Ctrl+Z 第一次退回矩形、第二次才删除节点（e2e 按这个语义断言）。
   */
  const insertShapeKind = (kind: ShapeNode['shape']) => {
    const id = addShape(
      avoidOverlap({ x: (page.w - SHAPE_W) / 2, y: (page.h - SHAPE_H) / 2, w: SHAPE_W, h: SHAPE_H }, currentNodes()),
    );
    if (id) {
      updateNode(id, { shape: kind });
      select(id);
    }
    setShapePanel(false);
  };

  const insertLine = () => {
    const id = addLine(
      avoidOverlap(
        {
          x: Math.round((page.w - LINE_W) / 2),
          y: Math.round((page.h - LINE_H) / 2),
          w: LINE_W,
          h: LINE_H,
        },
        currentNodes(),
      ),
    );
    if (id) select(id);
  };

  const pickImage = () => fileRef.current?.click();

  const insertTable = () => {
    const id = addTable(
      avoidOverlap(
        {
          x: Math.round((page.w - TABLE_W) / 2),
          y: Math.round((page.h - TABLE_H) / 2),
          w: TABLE_W,
          h: TABLE_H,
        },
        currentNodes(),
      ),
      TABLE_ROWS,
      TABLE_COLS,
    );
    if (id) select(id);
  };

  /**
   * GAP1B：插入默认柱状图。
   * store/ops 本轮不可改（assertNode 不认 chart），所以走 replaceDoc 整文档替换：
   * 它内部就是 applyDoc —— 进撤销栈、落盘、清 redo；随后恢复当前页（不进历史）。
   */
  const insertChart = () => {
    const state = useDocStore.getState();
    const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!slide) return;
    const box = avoidOverlap(
      {
        x: Math.round((page.w - CHART_W) / 2),
        y: Math.round((page.h - CHART_H) / 2),
        w: CHART_W,
        h: CHART_H,
      },
      currentNodes(),
    );
    const node = createChartNode(box, 'bar');
    const slides = state.doc.slides.map((s) =>
      s.id === slide.id ? { ...s, nodes: [...s.nodes, node] } : s,
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(slide.id);
    select(node.id);
  };

  /**
   * GAP1C：插入关系图（SmartArt 近似）。
   * createSmartArt 返回 [group, ...子节点]（全是标准 shape/line/text）。
   * 一次要多节点，store 没有批量 addNode 的 action → 与 GAP1B 图表同款：
   * replaceDoc 整文档替换（applyDoc 记历史、落盘、清 redo），随后恢复当前页与选区。
   */
  const insertSmartArt = (kind: SmartArtKind) => {
    const state = useDocStore.getState();
    const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!slide) return;
    const box = avoidOverlap(
      { x: Math.round((page.w - SMART_W) / 2), y: Math.round((page.h - SMART_H) / 2), w: SMART_W, h: SMART_H },
      currentNodes(),
    );
    const nodes = createSmartArt(box, kind, state.doc.theme);
    const slides = state.doc.slides.map((s) =>
      s.id === slide.id ? { ...s, nodes: [...s.nodes, ...nodes] } : s,
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(slide.id);
    select(nodes[0].id);
    setSmartPanel(false);
  };

  /**
   * GAP1D：插入媒体占位节点（空 src）。media 属 assertNode 未收录的类型（同 chart），
   * 所以走 replaceDoc 整文档替换（applyDoc 一步撤销），随后恢复当前页与选区。
   * 真正的 src 由 Inspector 的 MediaSection 输入（data URL 或 URL）。
   */
  const insertMedia = (kind: MediaNode['media']) => {
    const state = useDocStore.getState();
    const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!slide) return;
    const w = kind === 'audio' ? MEDIA_AUDIO_W : MEDIA_VIDEO_W;
    const h = kind === 'audio' ? MEDIA_AUDIO_H : MEDIA_VIDEO_H;
    const box = avoidOverlap(
      { x: Math.round((page.w - w) / 2), y: Math.round((page.h - h) / 2), w, h },
      currentNodes(),
    );
    const node = createMediaNode(box, kind, '');
    const slides = state.doc.slides.map((s) =>
      s.id === slide.id ? { ...s, nodes: [...s.nodes, node] } : s,
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(slide.id);
    select(node.id);
    setMediaPanel(false);
  };

  /**
   * GAP1E：把当前页的 nodes 换成该版式模板的节点（**替换**，不是追加）。
   *
   * 走 replaceDoc 整文档替换 → applyDoc 记历史 → 一步 Ctrl+Z 可回退。
   * 不弹 window.confirm（阻塞会卡住 e2e）；替换这件事已经写进按钮的 title。
   */
  const applyLayout = (layout: LayoutKind, all = false) => {
    const state = useDocStore.getState();
    const slide = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!slide) return;
    const nodes = createLayoutNodes(layout, state.doc.page);
    // v3.6：套用版式 = 生成占位文案（GAP1E 契约）+ 标记 placeholder 角色 + 记录 slide.layout。
    // 不保留旧文本（旧行为），placeholder 字段供后续母版自动填充使用。
    const marked = nodes.map((n, i) => {
      if (n.type !== 'text') return n;
      const role = i === 0 ? 'title' : i === 1 ? 'subtitle' : 'body';
      const base = { ...(n as TextNode), placeholder: role };
      // v3.7.1：应用母版占位符样式覆盖（字号/颜色/对齐/粗体）。v3.10.1：box 覆盖（位置/大小）。
      const ov = state.doc.master?.placeholders?.[role];
      if (!ov) return base;
      const withBox = ov.box ? { ...base, box: { ...ov.box } } : base;
      if (ov.size !== undefined || ov.color !== undefined || ov.align !== undefined || ov.bold !== undefined) {
        return {
          ...withBox,
          style: {
            ...base.style,
            ...(ov.size !== undefined ? { size: ov.size } : {}),
            ...(ov.color !== undefined ? { color: ov.color } : {}),
            ...(ov.align !== undefined ? { align: ov.align } : {}),
            ...(ov.bold !== undefined ? { bold: ov.bold } : {}),
          },
        };
      }
      return withBox;
    });
    const slides = state.doc.slides.map((s) =>
      all || s.id === slide.id ? { ...s, nodes: marked, layout } : s,
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    setCurrentSlide(slide.id);
    select(null);
    setLayoutPanel(false);
    setLayoutAll(false);
  };

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // 允许连续选同一个文件
    if (!file) return;
    setBusy(true);
    try {
      const img = await fileToDataUrl(file);
      const box = avoidOverlap(centeredBox(img.w, img.h, page.w, page.h), currentNodes());
      const id = addImage(box, img.src);
      if (id) select(id);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '图片导入失败');
    } finally {
      setBusy(false);
    }
  };

  /** 把 HTML 字符串落成一个文件：放映版与静态版共用同一份下载样板。 */
  const saveHtmlFile = (html: string, fileName: string): number => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // 立刻 revoke 会让部分浏览器的下载中断，给足时间再回收。
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return blob.size;
  };

  /**
   * 导出单文件 HTML。
   *
   * 只读操作：从 store 里取当前文档的快照，交给纯函数 renderDocHTML 生成字符串，
   * 再用 Blob + 临时 <a download> 落盘 —— 不写 store、不改文档、不动撤销栈。
   * 用 getState() 而不是订阅 doc：否则每敲一个字都会让顶栏重渲染一次。
   *
   * v1.1：导出前先 await loadFontFaceCss() —— 这是**唯一**读 woff2 的地方（懒加载）。
   * 字体读不到就报错停下，绝不「悄悄导出一个不带字体的文件」：那种文件到了别人机器上照样变形，
   * 比失败更难排查。成功后把实际体积提示出来（约 3.6MB 的增量来自两个字重）。
   */
  const onExport = async () => {
    if (exporting) return;
    const doc = useDocStore.getState().doc;
    const needsFonts = fontsUsedBy(doc).length > 0;
    setExporting(true);
    let html: string;
    try {
      if (needsFonts) await loadFontFaceCss(fullCjk);
      html = renderDocHTML(doc);
    } catch (err) {
      setExporting(false);
      window.alert(fontFailureAlert('导出', err, '没有生成文件。字体未内嵌时导出的 HTML 在别人机器上会换行错位。'));
      return;
    }
    setExporting(false);

    const size = saveHtmlFile(html, exportFileName(doc));
    const mb = size / (1024 * 1024);
    showNotice(`已导出 ${mb.toFixed(2)} MB${needsFonts ? '（内嵌字体）' : '（无文本，未嵌字体）'}`);
  };

  /**
   * 导出 PPTX（S16）：Doc → 原生 OOXML 对象包 → Blob → <a download>。
   * 零新增运行时依赖：ZIP 手写（zlib 风格 store 模式），结构可导回。
   */
  const onExportPptx = () => {
    if (pptxBusy) return;
    setPptxBusy(true);
    try {
      const doc = useDocStore.getState().doc;
      const { bytes, unrecognized } = exportDocToPptx(doc);
      const blob = new Blob([bytes as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pptxFileName(doc);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const kb = (bytes.length / 1024).toFixed(1);
      showNotice(
        `已导出 PPTX ${kb} KB（可编辑对象）${unrecognized > 0 ? `；${unrecognized} 个对象未导出` : ''}`,
      );
    } catch (err) {
      window.alert('导出 PPTX 失败：\n\n' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setPptxBusy(false);
    }
  };

  /**
   * v3.26.8：导出 Word（.docx）—— 每页文字 → wordprocessingml 段落 + 分页符。
   */
  const onExportDocx = () => {
    try {
      const doc = useDocStore.getState().doc;
      const bytes = exportDocToDocx(doc);
      const blob = new Blob([bytes as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docxFileName(doc);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotice(`已导出 Word ${(bytes.length / 1024).toFixed(1)} KB`);
    } catch (err) {
      window.alert('导出 Word 失败：\n\n' + (err instanceof Error ? err.message : String(err)));
    }
  };

  /**
   * 导入 PPTX（S16）：读文件 → 解析 OOXML → Doc → replaceDoc（可撤销）。
   * 解析失败：弹原文，不替换文档，撤销栈不变。
   */
  const onImportPptx = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = ''; // 允许重复选同一个文件
    if (!file) return;
    setPptxBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await importPptx(buffer);
      replaceDoc(result.doc);
      showNotice(
        `已导入 PPTX：${result.doc.slides.length} 页` +
          (result.unrecognized > 0
            ? `；有 ${result.unrecognized} 个对象未识别` +
              (result.skipped && result.skipped.length > 0 ? `（${result.skipped.slice(0, 2).join('、')}）` : '')
            : ''),
      );
    } catch (err) {
      window.alert('导入 PPTX 失败：\n\n' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setPptxBusy(false);
    }
  };

  /**
   * 导出静态降级版（TASK-S14-BC · B）。
   *
   * 与「导出」唯一的差别是渲染函数：renderStaticHTML 产出无脚本、所有页顺序铺开的
   * 单文件 HTML。仍然先 await 字体（同一份内嵌 CSS），文件名加 -static 后缀。
   */
  const onExportStatic = async () => {
    if (exportingStatic) return;
    const doc = useDocStore.getState().doc;
    const needsFonts = fontsUsedBy(doc).length > 0;
    setExportingStatic(true);
    let html: string;
    try {
      if (needsFonts) await loadFontFaceCss(fullCjk);
      html = renderStaticHTML(doc);
    } catch (err) {
      setExportingStatic(false);
      window.alert(fontFailureAlert('导出静态版', err, '没有生成文件。'));
      return;
    }
    setExportingStatic(false);
    const size = saveHtmlFile(html, staticExportFileName(doc));
    showNotice(`已导出静态版 ${(size / (1024 * 1024)).toFixed(2)} MB${needsFonts ? '（内嵌字体）' : ''}`);
  };

  /** v3.12.0：桌面壳一键 PDF（主进程 printToPDF，不弹打印对话框）。 */
  const onExportPdf = async () => {
    const bridge = window.ape;
    if (!bridge) return;
    const doc = useDocStore.getState().doc;
    try {
      if (fontsUsedBy(doc).length > 0) await loadFontFaceCss(fullCjk);
      const result = await bridge.exportPdf(renderDocHTML(doc));
      if (result) showNotice(`已导出 PDF（${(result.bytes / (1024 * 1024)).toFixed(2)} MB）`);
    } catch (err) {
      window.alert(`PDF 导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /** v3.24.0：导出图片集（桌面壳）——每页一张 PNG，存到用户选的目录。 */
  const onExportImages = async () => {
    const bridge = window.ape;
    if (!bridge) return;
    const doc = useDocStore.getState().doc;
    try {
      if (fontsUsedBy(doc).length > 0) await loadFontFaceCss(fullCjk);
      const htmls = doc.slides.map((s) => renderDocHTML({ ...doc, slides: [s] }));
      const result = await bridge.exportImages({ htmls, w: doc.page.w, h: doc.page.h });
      if (result) showNotice(`已导出图片集：${result.count} 张 → ${result.path}`);
    } catch (err) {
      window.alert(`图片导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /** v3.26.6：导出长图（桌面壳）——所有页竖向拼成一张 PNG。 */
  const onExportLongImage = async () => {
    const bridge = window.ape;
    if (!bridge || !bridge.exportLongImage) return;
    const doc = useDocStore.getState().doc;
    try {
      if (fontsUsedBy(doc).length > 0) await loadFontFaceCss(fullCjk);
      const htmls = doc.slides.map((s) => renderDocHTML({ ...doc, slides: [s] }));
      const result = await bridge.exportLongImage({ htmls, w: doc.page.w, h: doc.page.h });
      if (result) showNotice(`已导出长图：${result.height}px 高 → ${result.path}`);
    } catch (err) {
      window.alert(`长图导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /** v3.26.10：导出 GIF（桌面壳）——逐页截帧 → gifenc 编码。 */
  const onExportGif = async () => {
    const bridge = window.ape;
    if (!bridge || !bridge.exportGif) return;
    const doc = useDocStore.getState().doc;
    try {
      if (fontsUsedBy(doc).length > 0) await loadFontFaceCss(fullCjk);
      const htmls = doc.slides.map((s) => renderDocHTML({ ...doc, slides: [s] }));
      const result = await bridge.exportGif({ htmls, w: doc.page.w, h: doc.page.h });
      if (result) showNotice(`已导出 GIF：${result.count} 帧 → ${result.path}`);
    } catch (err) {
      window.alert(`GIF 导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /** v3.26.10：导出视频（WebM，桌面壳）。 */
  const onExportVideo = async () => {
    const bridge = window.ape;
    if (!bridge || !bridge.exportVideo) return;
    const doc = useDocStore.getState().doc;
    try {
      if (fontsUsedBy(doc).length > 0) await loadFontFaceCss(fullCjk);
      const htmls = doc.slides.map((s) => renderDocHTML({ ...doc, slides: [s] }));
      const result = await bridge.exportVideo({ htmls, w: doc.page.w, h: doc.page.h });
      if (result) showNotice(`已导出视频：${result.count} 帧 → ${result.path}`);
    } catch (err) {
      window.alert(`视频导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /** v3.26.10：导出 OFD（纯前端，zip 字节 → Blob 下载）。 */
  const onExportOfd = () => {
    try {
      const doc = useDocStore.getState().doc;
      const bytes = exportDocToOfd(doc);
      const blob = new Blob([bytes as BlobPart], { type: 'application/ofd' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ofdFileName(doc);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotice(`已导出 OFD ${(bytes.length / 1024).toFixed(1)} KB`);
    } catch (err) {
      window.alert('导出 OFD 失败：\n\n' + (err instanceof Error ? err.message : String(err)));
    }
  };

  /**
   * 导出 PDF = 走浏览器打印（TASK-S10 第 3 节）。
   *
   * 不做自研 PDF 生成器：CID 字体映射 + 分页算法要 3—5 天，而且浏览器已经做完了，
   * 还顺带保留了文本层（PDF 里能选中、能搜）。
   *
   * 三步：渲染出与「导出」逐字相同的 HTML → 塞进离屏 iframe → 请浏览器弹打印对话框。
   * 不下载文件；用户取消 → 无副作用（iframe 由 afterprint 拆除）。
   */
  const runPrint = async () => {
    if (printing) return;
    const doc = useDocStore.getState().doc;
    setPrintPanel(false);
    setPrinting(true);
    try {
      await printDocHTML(doc, { pageSize: printPaper, pageNumbers: printNumbers, notesPage: printNotes, handout: printHandout });
    } catch (err) {
      window.alert(fontFailureAlert('打印', err, '没有弹出打印对话框。'));
    } finally {
      setPrinting(false);
    }
  };

  /** GAP1A：形状面板开着时，点外面 / Esc 关掉。 */
  useEffect(() => {
    if (!shapePanel) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' &&
          (target.closest('.shape-panel') || target.closest('[data-shape-trigger]'))) return;
      setShapePanel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShapePanel(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [shapePanel]);

  /** GAP1C：关系图面板开着时，点外面 / Esc 关掉（照 shapePanel 的写法）。 */
  useEffect(() => {
    if (!smartPanel) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' &&
          (target.closest('.smart-panel') || target.closest('[data-insert-smartart]'))) return;
      setSmartPanel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSmartPanel(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [smartPanel]);

  /** GAP1D：媒体面板开着时，点外面 / Esc 关掉（照 smartPanel 的写法）。 */
  useEffect(() => {
    if (!mediaPanel) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' &&
          (target.closest('.media-panel') || target.closest('[data-insert-media]'))) return;
      setMediaPanel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMediaPanel(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [mediaPanel]);

  /** GAP1E：版式面板开着时，点外面 / Esc 关掉（照 smartPanel 的写法）。 */
  useEffect(() => {
    if (!layoutPanel) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' &&
          (target.closest('.layout-panel') || target.closest('[data-layout-trigger]'))) return;
      setLayoutPanel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLayoutPanel(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [layoutPanel]);

  /** 面板开着时：点面板外面 / 按 Esc 关掉（照模板面板的写法）。 */
  useEffect(() => {
    if (!printPanel) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' && target.closest('.print-panel-wrap')) return;
      setPrintPanel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPrintPanel(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [printPanel]);

  /** 点标题 → 原地换成 input（不弹窗、不模态）。 */
  const beginTitleEdit = () => {
    skipTitleCommit.current = false;
    setDraftTitle(title);
    setEditingTitle(true);
  };

  /** 回车 / 失焦提交。空标题由 store 视为取消（保持原样）。 */
  const commitTitle = () => {
    if (!editingTitle) return;
    if (skipTitleCommit.current) {
      skipTitleCommit.current = false;
      return;
    }
    setEditingTitle(false);
    setTitle(draftTitle);
  };

  /** Esc 取消：草稿丢弃，标题不动。 */
  const cancelTitleEdit = () => {
    skipTitleCommit.current = true;
    setEditingTitle(false);
    setDraftTitle(title);
  };

  const zoomInStep = ZOOM_STEPS.find((s) => s > zoom + EPS);
  const zoomOutStep = ZOOM_STEPS.slice()
    .reverse()
    .find((s) => s < zoom - EPS);

  const zoomIn = () => {
    setAutoFit(false);
    if (zoomInStep !== undefined) setZoom(zoomInStep);
  };

  const zoomOut = () => {
    setAutoFit(false);
    if (zoomOutStep !== undefined) setZoom(zoomOutStep);
  };

  // ── v3.4 工具下拉：节 / 字体 / 重置 ────────────────────────────────────────
  /** 给当前页设节名（与 Inspector 的 setSlideSection 同逻辑，replaceDoc 一步撤销）。 */
  const setRibbonSection = (value: string): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    if ((current.section ?? '') === value) return;
    const next: Slide = { ...current };
    if (value.length > 0) next.section = value;
    else delete next.section;
    const slides = state.doc.slides.map((s) => (s.id === current.id ? next : s));
    state.replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    useDocStore.getState().setCurrentSlide(current.id);
    showNotice(value.length > 0 ? `本页已归入「${value}」节` : '已清除本页节名');
  };

  /** 切换选中文本节点的 B/I（走 updateNode，一步撤销）。 */
  const toggleTextStyle = (key: 'bold' | 'italic'): void => {
    if (selectedIds.length !== 1) {
      showNotice('先在画布上选中一个文本对象，再设置字体样式');
      return;
    }
    const node = useDocStore.getState().doc.slides
      .find((s) => s.id === useDocStore.getState().currentSlideId)?.nodes
      .find((n) => n.id === selectedIds[0]);
    if (!node || node.type !== 'text') {
      showNotice('选中的不是文本对象');
      return;
    }
    const label = key === 'bold' ? '粗体' : '斜体';
    showNotice(`已切换${label}：${node.style[key] ? '关' : '开'}`);
    updateNode(selectedIds[0], { style: { ...node.style, [key]: !node.style[key] } });
  };

  /** 重置本页：清空节点、保留背景与节（「重置」对应恢复干净版式）。 */
  const resetCurrentSlide = (): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    if (current.nodes.length === 0) {
      showNotice('本页已经是空白页');
      return;
    }
    const next: Slide = { ...current, nodes: [] };
    const slides = state.doc.slides.map((s) => (s.id === current.id ? next : s));
    state.replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    useDocStore.getState().setCurrentSlide(current.id);
    showNotice('已重置本页内容（可 Ctrl+Z 撤销）');
  };

  return (
    <header className="ape-topbar ape-topbar">
      {/* v3.9.2：双层工具区 —— 第一层：文档标签 + 菜单标签同行 */}
      <div className="ape-topstrip">
      {/* APE 工具条第一层：文档标签栏（文件名 + 新建 +） */}
      <div className="ape-tabbar">
        <FileMenu
          onNew={() => { forceSaveAs.current = true; setCurrentPath(null); resetDoc(); }}
          onOpen={() => void onOpenApe()}
          onSave={() => void onSaveApe(false)}
          onSaveAs={() => void onSaveApe(true)}
          onImportPptx={() => pptxFileRef.current?.click()}
          onExportPptx={() => onExportPptx()}
          onExportDocx={() => onExportDocx()}
          onExportHtml={() => void onExport()}
          onExportStatic={() => void onExportStatic()}
          onExportPdf={isDesktop() ? () => void onExportPdf() : undefined}
          onExportImages={isDesktop() ? () => void onExportImages() : undefined}
        onExportLongImage={isDesktop() ? () => void onExportLongImage() : undefined}
        onExportGif={isDesktop() ? () => void onExportGif() : undefined}
        onExportVideo={isDesktop() ? () => void onExportVideo() : undefined}
        onExportOfd={() => onExportOfd()}
          onPrint={() => setPrintPanel(true)}
          onShortcutHelp={onShortcutHelp}
        />
        <div className="ape-doctab ape-doctab--on">
          <IconDoc size={15} />
          <span className="ape-doctab-name" title={`${title}（点击可改名）`} onClick={beginTitleEdit}>{title}</span>
          <span
            className="ape-doctab-close"
            title="关闭文档（清空为新建空白，可 Ctrl+Z 撤销）"
            aria-label="关闭文档"
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); forceSaveAs.current = true; setCurrentPath(null); resetDoc(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); forceSaveAs.current = true; setCurrentPath(null); resetDoc(); } }}
          >×</span>
        </div>
        <button
          type="button"
          className="ape-tabbar-add"
          title="新建文档 (Ctrl+N)"
          onClick={() => {
            forceSaveAs.current = true;
            setCurrentPath(null);
            resetDoc();
          }}
        >
          <IconPlus size={15} />
        </button>
        <DocTabs />
      </div>
      {/* APE 工具条第二层：菜单标签行（点击切换功能区显示；「开始」= 全部） */}
      <div className="ape-menubar" role="tablist" aria-label="功能区菜单">
        {['开始', '插入', '视图', '放映'].map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={m === activeTab}
            className={m === activeTab ? 'ape-menutab ape-menutab--on' : 'ape-menutab'}
            title={`功能区 · ${m}`}
            onClick={() => setActiveTab(m)}
          >
            {m}
          </button>
        ))}
      </div>
      </div>
      {/* APE 工具条第二层：Ribbon 功能区（原有按钮结构完全保留，data-* 与序号不变；「开始」显示全部） */}
      <div className="ape-ribbon" data-active-tab={activeTab}>
      {desktop ? (
        <div className="tb-group" data-desktop-only="true" data-ribbon-group="文件">
          <button type="button" className="tb-btn" data-ape-open="true" onClick={() => void onOpenApe()} title="文件 · 打开 .ape 项目 (Ctrl+O)">
            <IconOpen size={16} /> 打开
          </button>
          <button type="button" className="tb-btn" data-ape-save="true" onClick={() => void onSaveApe(false)} title="文件 · 保存 .ape 项目 (Ctrl+S)">
            <IconSave size={16} /> 保存
          </button>
          <button type="button" className="tb-btn" data-ape-lock="true" onClick={() => setLockDlg({ mode: 'set' })} title="文件 · 文档加密（设置/清除打开密码）">
            文档加密
          </button>
          {/* 原生菜单专用触发器：不占可视位置，仍由同一套渲染层逻辑处理 */}
          <button type="button" data-ape-save-as="true" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} onClick={() => void onSaveApe(true)} />
          <button
            type="button"
            data-ape-new="true"
            style={{ display: 'none' }}
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => {
              forceSaveAs.current = true;
              setCurrentPath(null);
              resetDoc();
            }}
          />
        </div>
      ) : null}
      {desktop ? <span className="tb-sep" data-desktop-only="true" /> : null}
      <div className="tb-group" data-ribbon-group="插入">
        <button type="button" className="tb-btn" onClick={insertText} title="插入 · 文本（画布中央新增可编辑文本框）">
          <IconText size={16} /> 插入文本
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={insertShape}
          title="插入 · 图形（默认矩形，点右侧「形状」选其余 16 种）"
        >
          <IconShape size={16} /> 插入图形
        </button>
        <button type="button" className="tb-btn" onClick={insertLine} title="插入 · 线条（水平线，可在右侧面板改端点与粗细）">
          <IconLine size={16} /> 插入线条
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={pickImage}
          disabled={busy}
          title="插入 · 图片（从本地选一张图片）"
        >
          <IconImage size={16} /> {busy ? '处理中…' : '插入图片'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          style={{ display: 'none' }}
          onChange={onFile}
        />
        <button type="button" className="tb-btn" onClick={insertTable} title="插入 · 表格（3 × 3）">
          <IconTable size={16} /> 插入表格
        </button>
        {/* GAP1A：形状下拉面板。触发按钮放在插入组末尾，保证原有 5 个按钮的结构序号不变（e2e 靠它定位）。 */}
        <button
          ref={shapeBtnRef}
          type="button"
          className={shapePanel ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-shape-trigger="true"
          onClick={() => {
            if (shapePanel) {
              setShapePanel(false);
              return;
            }
            const el = shapeBtnRef.current;
            if (el !== null) {
              const rect = el.getBoundingClientRect();
              setShapePos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
            }
            setShapePanel(true);
          }}
          title="插入 · 形状库：矩形 / 椭圆 / 三角形 / 菱形 / 六边形 / 五角星 / 箭头等"
          aria-haspopup="menu"
          aria-expanded={shapePanel}
        >
          <IconShapes size={16} /> 形状 ▾
        </button>
        {shapePanel ? (
          <div
            className="shape-panel"
            data-shape-panel="true"
            role="menu"
            aria-label="插入形状"
            style={
              shapePos === null
                ? { position: 'fixed' }
                : { position: 'fixed', left: shapePos.left, top: shapePos.top }
            }
          >
            <div className="shape-panel-title">形状库 · {SHAPE_LIBRARY.length} 种</div>
            <div className="shape-panel-grid">
              {SHAPE_LIBRARY.map((spec) => (
                <button
                  key={spec.name}
                  type="button"
                  className="shape-menu-item"
                  role="menuitem"
                  data-shape={spec.name}
                  title={spec.label}
                  onClick={() => insertShapeKind(spec.name)}
                >
                  <span
                    className="shape-menu-swatch"
                    style={{
                      clipPath: spec.clipPath,
                      borderRadius: spec.name === 'ellipse' ? '50%' : undefined,
                    }}
                  />
                  <span className="shape-menu-label">{spec.label}</span>
                </button>
              ))}
            </div>
            {/* v3.5：按演示需求扩展的 15 种（折叠，新 data 名不影响原 17 种断言） */}
            <details className="shape-panel-ext">
              <summary className="shape-panel-title">更多形状 · {SHAPE_LIBRARY_EXT.length} 种</summary>
              <div className="shape-panel-grid">
                {SHAPE_LIBRARY_EXT.map((spec) => (
                  <button
                    key={spec.name}
                    type="button"
                    className="shape-menu-item"
                    role="menuitem"
                    data-shape-ext={spec.name}
                    title={spec.label}
                    onClick={() => insertShapeKind(spec.name)}
                  >
                    <span className="shape-menu-swatch" style={{ clipPath: spec.clipPath }} />
                    <span className="shape-menu-label">{spec.label}</span>
                  </button>
                ))}
              </div>
            </details>
          </div>
        ) : null}
        {/* GAP1B：图表按钮放在插入组最后，既有按钮（0 文本 / 1 图形 / 2 线条 / 3 图片 / 4 表格 / 5 形状）序号不变。 */}
        <button
          type="button"
          className="tb-btn"
          data-insert-chart="true"
          onClick={insertChart}
          title="插入 · 默认柱状图（可在右侧面板改类型和数据）"
        >
          <IconChart size={16} /> 图表 ▾
        </button>
        {/* GAP1C：关系图（SmartArt 近似）按钮，仍放插入组最后（图表之后），既有按钮序号不变。 */}
        <button
          ref={smartBtnRef}
          type="button"
          className={smartPanel ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-insert-smartart="true"
          onClick={() => {
            if (smartPanel) {
              setSmartPanel(false);
              return;
            }
            const el = smartBtnRef.current;
            if (el !== null) {
              const rect = el.getBoundingClientRect();
              setSmartPos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
            }
            setSmartPanel(true);
          }}
          title="插入 · 关系图：流程 / 循环 / 层级 / 列表 4 种模板（插入为可编辑组合）"
          aria-haspopup="menu"
          aria-expanded={smartPanel}
        >
          <IconSmartArt size={16} /> 关系图 ▾
        </button>
        {smartPanel ? (
          <div
            className="smart-panel"
            data-smartart-panel="true"
            role="menu"
            aria-label="插入关系图"
            style={
              smartPos === null
                ? { position: 'fixed' }
                : { position: 'fixed', left: smartPos.left, top: smartPos.top }
            }
          >
            <div className="smart-panel-title">关系图模板 · {SMART_ART_KINDS.length} 种</div>
            {SMART_ART_KINDS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                className="smart-menu-item"
                role="menuitem"
                data-smartart={spec.id}
                onClick={() => insertSmartArt(spec.id)}
              >
                <span className="smart-menu-label">{spec.label}</span>
                <span className="smart-menu-hint">{spec.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
        {/* GAP1D：媒体按钮，仍放插入组最后（关系图之后），既有按钮序号不变。 */}
        <button
          ref={mediaBtnRef}
          type="button"
          className={mediaPanel ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-insert-media="true"
          onClick={() => {
            if (mediaPanel) {
              setMediaPanel(false);
              return;
            }
            const el = mediaBtnRef.current;
            if (el !== null) {
              const rect = el.getBoundingClientRect();
              setMediaPos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
            }
            setMediaPanel(true);
          }}
          title="插入 · 媒体：插入视频 / 音频（原生 video / audio）"
          aria-haspopup="menu"
          aria-expanded={mediaPanel}
        >
          <IconMedia size={16} /> 媒体
        </button>
        {mediaPanel ? (
          <div
            className="media-panel"
            data-media-panel="true"
            role="menu"
            aria-label="插入媒体"
            style={
              mediaPos === null
                ? { position: 'fixed' }
                : { position: 'fixed', left: mediaPos.left, top: mediaPos.top }
            }
          >
            <div className="media-panel-title">媒体</div>
            <button
              type="button"
              className="media-menu-item"
              role="menuitem"
              data-media-kind="video"
              onClick={() => insertMedia('video')}
            >
              视频
            </button>
            <button
              type="button"
              className="media-menu-item"
              role="menuitem"
              data-media-kind="audio"
              onClick={() => insertMedia('audio')}
            >
              音频
            </button>
          </div>
        ) : null}
        {/* GAP1E：版式模板按钮，仍放插入组最后（媒体之后），既有按钮序号不变。 */}
        <button
          ref={layoutBtnRef}
          type="button"
          className={layoutPanel ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-layout-trigger="true"
          onClick={() => {
            if (layoutPanel) {
              setLayoutPanel(false);
              return;
            }
            const el = layoutBtnRef.current;
            if (el !== null) {
              const rect = el.getBoundingClientRect();
              setLayoutPos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
            }
            setLayoutPanel(true);
          }}
          title="插入 · 版式模板：套用到当前页（替换本页 nodes，可 Ctrl+Z 撤销）"
          aria-haspopup="menu"
          aria-expanded={layoutPanel}
        >
          <IconLayout size={16} /> 版式 ▾
        </button>
        {layoutPanel ? (
          <div
            className="layout-panel"
            data-layout-panel="true"
            role="menu"
            aria-label="版式模板"
            style={
              layoutPos === null
                ? { position: 'fixed' }
                : { position: 'fixed', left: layoutPos.left, top: layoutPos.top }
            }
          >
            <div className="layout-panel-title">版式模板 · {LAYOUT_KINDS.length} 种</div>
            {/* v3.18.0：套用到所有页开关（默认只改当前页） */}
            <button
              type="button"
              className={layoutAll ? 'seg seg--on' : 'seg'}
              data-layout-all="true"
              onClick={() => setLayoutAll((v) => !v)}
            >
              {layoutAll ? '✓ 套用到所有页' : '套用到所有页'}
            </button>
            {LAYOUT_KINDS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                className="layout-menu-item"
                role="menuitem"
                data-layout={spec.id}
                onClick={() => applyLayout(spec.id, layoutAll)}
              >
                <span className="layout-menu-label">{spec.label}</span>
                <span className="layout-menu-hint">{spec.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <span className="tb-sep" />

      <div className="tb-group" data-ribbon-group="撤销">
        <button
          type="button"
          className="tb-btn"
          data-ape-undo="true"
          onClick={undo}
          disabled={!undoable}
          title="编辑 · 撤销 (Ctrl+Z)"
        >
          <IconUndo size={16} /> 撤销
        </button>
        <button
          type="button"
          className="tb-btn"
          data-ape-redo="true"
          onClick={redo}
          disabled={!redoable}
          title="编辑 · 重做 (Ctrl+Shift+Z)"
        >
          <IconRedo size={16} /> 重做
        </button>
      </div>

      {/* GAP2-P2/P3/P4：编辑效率工具（格式刷 / 网格 / 查找替换） */}
      <span className="tb-sep" />
      <div className="tb-group" data-gap2-tools="true" data-ribbon-group="编辑">
        <button
          type="button"
          className={formatPainter ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-format-painter="true"
          onClick={() => (formatPainter ? exitFormatPainter() : enterFormatPainter())}
          title="编辑 · 格式刷：点本按钮进入取格式 → 点源对象 → 点目标对象；Esc 退出"
        >
          <IconFormatPainter size={16} /> {formatPainter ? '取格式…' : '格式刷'}
        </button>
        <button
          type="button"
          className={showGrid ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-toggle-grid="true"
          onClick={toggleGrid}
          title="视图 · 切换画布网格（40px，仅视图辅助，不进文档、不导出）"
        >
          <IconGrid size={16} /> 网格
        </button>
        {/* GAP2B-P1：标尺（与网格并列，纯视图辅助，不进文档、不导出）。 */}
        <button
          type="button"
          className={showRuler ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-toggle-ruler="true"
          onClick={toggleRuler}
          title="视图 · 切换画布标尺（逻辑坐标 1280×720，每 100px 标注，随缩放同步；不进文档、不导出）"
        >
          <IconRuler size={16} /> 标尺
        </button>
        <button
          type="button"
          className={showFind ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-find="true"
          onClick={toggleFind}
          title="编辑 · 查找 / 替换文本"
        >
          <IconFind size={16} /> 查找
        </button>
        <div className="tb-menu-wrap">
          <button
            type="button"
            className={showTools ? 'tb-btn tb-btn--on' : 'tb-btn'}
            data-tools-menu="true"
            onClick={() => setShowTools((v) => !v)}
            title="工具 · 节 / 字体样式 / 重置本页"
          >
            <IconMenu size={16} /> 工具
          </button>
          {showTools ? (
            <div className="tb-menu" data-tools-panel="true">
              <button
                type="button"
                className="tb-menu-item"
                data-tool-new-section="true"
                onClick={() => {
                  const name = window.prompt('节名（留空 = 清除本页节名）', useDocStore.getState().doc.slides.find((s) => s.id === useDocStore.getState().currentSlideId)?.section ?? '');
                  if (name !== null) setRibbonSection(name.trim());
                  setShowTools(false);
                }}
              >
                节 · 新建 / 重命名
              </button>
              <button
                type="button"
                className="tb-menu-item"
                data-tool-bold="true"
                onClick={() => { toggleTextStyle('bold'); setShowTools(false); }}
              >
                字体 · 粗体 (B)
              </button>
              <button
                type="button"
                className="tb-menu-item"
                data-tool-italic="true"
                onClick={() => { toggleTextStyle('italic'); setShowTools(false); }}
              >
                字体 · 斜体 (I)
              </button>
              <div className="tb-menu-sep" />
              <button
                type="button"
                className="tb-menu-item"
                data-tool-reset="true"
                onClick={() => { resetCurrentSlide(); setShowTools(false); }}
              >
                重置本页内容
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* GAP3-P1：备注面板开关（面板本体是 fixed 浮层，见文件末尾） */}
      <div className="tb-group" data-gap3-tools="true" data-ribbon-group="视图">
        <button
          type="button"
          className={showNotes ? 'tb-btn tb-btn--on' : 'tb-btn'}
          data-toggle-notes="true"
          onClick={() => setShowNotes((v) => !v)}
          title="视图 · 幻灯片备注：打开 / 关闭当前页的备注编辑面板"
        >
          <IconNotes size={16} /> 备注
        </button>
      </div>

      <span className="tb-sep" />

      <div className="tb-zoom" data-ribbon-group="缩放">
        <button
          type="button"
          className="tb-zoom-btn"
          onClick={zoomOut}
          disabled={zoomOutStep === undefined}
          title="视图 · 缩小"
        >
          −
        </button>
        <button type="button" className="tb-zoom-pct" onClick={() => { setAutoFit(false); setZoom(1); }} title="视图 · 重置为 100%">
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="tb-zoom-btn"
          onClick={zoomIn}
          disabled={zoomInStep === undefined}
          title="视图 · 放大"
        >
          +
        </button>
      </div>

      <span className="tb-sep" />

      <div className="tb-group" data-ribbon-group="导出">
        <label
          className="tb-fullcjk"
          title="生僻字兼容：内嵌 U+4E00–9FFF 全块字体（约 9.1MB）；不勾选约 3.6MB（GB2312 子集）"
        >
          <input
            type="checkbox"
            data-export-full-cjk="true"
            checked={fullCjk}
            onChange={(e) => setFullCjk(e.target.checked)}
          />
          生僻字
        </label>
        <button
          type="button"
          className="tb-btn"
          data-export="true"
          onClick={onExport}
          disabled={exporting || exportingStatic}
          title={EXPORT_TITLE}
        >
          <IconExport size={16} /> {exporting ? '导出中…' : '导出'}
        </button>
        <button
          type="button"
          className="tb-btn"
          data-export-static="true"
          onClick={onExportStatic}
          disabled={exportingStatic || exporting}
          title="导出 · 无脚本的静态 HTML（老浏览器 / 邮件 / 归档）"
        >
          <IconExport size={16} /> {exportingStatic ? '导出中…' : '导出静态版'}
        </button>
        <button
          type="button"
          className="tb-btn"
          data-export-pptx="true"
          onClick={onExportPptx}
          disabled={pptxBusy || exporting || exportingStatic}
          title="导出 · 可编辑的 PPTX（主流演示程序原生对象，非截图）"
        >
          <IconPptx size={16} /> {pptxBusy ? '处理中…' : '导出 PPTX'}
        </button>
        <button
          type="button"
          className="tb-btn"
          data-import-pptx="true"
          onClick={() => pptxFileRef.current?.click()}
          disabled={pptxBusy || exporting || exportingStatic}
          title="导出 · 导入 PPTX 并转成可编辑文档（可 Ctrl+Z 撤销）"
        >
          <IconImport size={16} /> 导入 PPTX
        </button>
        <input
          ref={pptxFileRef}
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          style={{ display: 'none' }}
          data-pptx-file-input="true"
          onChange={onImportPptx}
        />
        <div className="print-panel-wrap" ref={printWrapRef}>
          <button
            type="button"
            className={printPanel ? 'tb-btn tb-btn--on' : 'tb-btn'}
            data-print-open="true"
            onClick={() => {
              if (printPanel) {
                setPrintPanel(false);
                return;
              }
              const el = printWrapRef.current;
              if (el !== null) {
                const rect = el.getBoundingClientRect();
                setPrintPos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
              }
              setPrintPanel(true);
            }}
            disabled={printing || exporting}
            title="导出 · 打印当前文档（在对话框里选另存为 PDF，每页一张、文字可选中）"
            aria-haspopup="dialog"
            aria-expanded={printPanel}
          >
            <IconPrint size={16} /> {printing ? '打印中…' : '打印'}
          </button>

          {printPanel ? (
            <div
              className="print-panel"
              data-print-panel="true"
              role="dialog"
              aria-modal="true"
              aria-label="打印选项"
              ref={printPanelRef}
              style={
                printPos === null
                  ? { position: 'fixed' }
                  : { position: 'fixed', left: printPos.left, top: printPos.top }
              }
            >
              <div className="print-row">
                <span className="print-label">页码</span>
                <div className="seg-row">
                  <button
                    type="button"
                    className={printNumbers ? 'seg' : 'seg seg--on'}
                    data-print-numbers="off"
                    onClick={() => setPrintNumbers(false)}
                  >
                    关
                  </button>
                  <button
                    type="button"
                    className={printNumbers ? 'seg seg--on' : 'seg'}
                    data-print-numbers="on"
                    onClick={() => setPrintNumbers(true)}
                  >
                    开
                  </button>
                </div>
              </div>
              <div className="print-row">
                <span className="print-label">纸张</span>
                <div className="seg-row">
                  <button
                    type="button"
                    className={printPaper === 'wide' ? 'seg seg--on' : 'seg'}
                    data-print-paper="wide"
                    onClick={() => setPrintPaper('wide')}
                  >
                    16:9
                  </button>
                  <button
                    type="button"
                    className={printPaper === 'a4l' ? 'seg seg--on' : 'seg'}
                    data-print-paper="a4l"
                    onClick={() => setPrintPaper('a4l')}
                  >
                    A4 横向
                  </button>
                </div>
              </div>
              <div className="print-row">
                <span className="print-label">讲义</span>
                <div className="seg-row">
                  {([[0, '逐页'], [2, '2 张/页'], [3, '3 张/页'], [6, '6 张/页']] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={printHandout === v ? 'seg seg--on' : 'seg'}
                      data-print-handout={v}
                      onClick={() => setPrintHandout(v)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="print-row">
                <span className="print-label">备注页</span>
                <div className="seg-row">
                  <button
                    type="button"
                    className={!printNotes ? 'seg seg--on' : 'seg'}
                    data-print-notes="off"
                    onClick={() => setPrintNotes(false)}
                  >
                    关
                  </button>
                  <button
                    type="button"
                    className={printNotes ? 'seg seg--on' : 'seg'}
                    data-print-notes="on"
                    onClick={() => setPrintNotes(true)}
                  >
                    附备注页
                  </button>
                </div>
              </div>
              <div className="print-actions">
                <button type="button" className="tb-btn" data-print-cancel="true" onClick={() => setPrintPanel(false)}>
                  取消
                </button>
                <button type="button" className="tb-btn tb-btn--on" data-print-start="true" onClick={runPrint}>
                  开始打印
                </button>
              </div>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="tb-btn"
          data-ape-present-current="true"
          onClick={onPresentFromCurrent}
          title="当页播放 · 从当前幻灯片开始放映"
        >
          <IconPresent size={16} /> 当页
        </button>
        <button type="button" className="tb-btn" data-ape-present="true" onClick={onPresent} title="放映 · 放映当前演示 (F5)">
          <IconPresent size={16} /> 放映
        </button>
      </div>

      <span className="tb-sep" />

      <button
        type="button"
        className={showJson ? 'tb-btn tb-btn--on' : 'tb-btn'}
        data-ape-json="true"
        onClick={toggleJson}
        title="视图 · 切换 JSON 面板"
      >
        <IconJson size={16} /> JSON
      </button>

      {notice === null ? null : (
        <span
          role="status"
          style={{
            marginLeft: 'auto',
            marginRight: 10,
            padding: '2px 8px',
            borderRadius: 4,
            background: 'rgba(120, 200, 150, 0.16)',
            color: '#9fe0b5',
            fontSize: 12,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: 320,
          }}
        >
          {notice}
        </span>
      )}

      {editingTitle ? (
        <input
          ref={titleRef}
          className="tb-title-input"
          type="text"
          value={draftTitle}
          aria-label="文档标题"
          onChange={(event) => setDraftTitle(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitTitle();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              cancelTitleEdit();
            }
          }}
        />
      ) : (
        <div
          className="tb-title"
          title={`${title}（点击可改名）`}
          style={notice === null ? undefined : { marginLeft: 0 }}
          role="button"
          tabIndex={0}
          onClick={beginTitleEdit}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              beginTitleEdit();
            }
          }}
        >
          {title}
        </div>
      )}

      {/* GAP2-P4：查找替换面板（开合在 uiStore，fixed 定位不被顶栏 overflow 裁剪） */}
      {showFind ? <FindReplaceDialog /> : null}
      {/* GAP3-P1：备注面板（TopBar 本地开关，fixed 浮层） */}
      {showNotes ? <NotesPanel /> : null}
      {/* v3.26.5：文档加密对话框 */}
      {lockDlg ? (
        <DocLockDialog
          mode={lockDlg.mode}
          path={lockDlg.path}
          onClose={() => setLockDlg(null)}
          onUnlocked={(doc) => {
            if (lockDlg.path) setCurrentPath(lockDlg.path);
            useDocStore.getState().loadDocument(doc);
            showNotice(`已打开 ${pathBase(lockDlg.path ?? '')}`);
            setLockDlg(null);
          }}
        />
      ) : null}
      </div>
    </header>
  );
}
