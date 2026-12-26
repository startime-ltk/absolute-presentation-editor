/**
 * 编辑器内放映层。
 *
 * 关键决策（TASK-S6 第 5 节的建议，已采用）：**iframe + srcdoc 加载「导出时生成的那一份 HTML」**。
 * 于是「放映预览」与「导出产物」是同一份字节，不存在「预览对、导出错」的分叉；
 * 也不需要为放映再写一遍渲染或再复刻一遍键盘语义 —— 全部由导出脚本自己负责。
 *
 * 与宿主的两个约定：
 * 1. 放映层自己监听 Esc（焦点在宿主文档里时）收起。
 * 2. 焦点在 iframe 里时 Esc 由 iframe 内的放映脚本处理，它无法直接调用 React 的 onClose，
 *    所以用 `window.parent.postMessage('ape-exit', '*')` 通知宿主（导出脚本里的 exitToHost）。
 *
 * ── GAP3 放映体验（全部是编辑器内功能，不进导出产物）─────────────────────────
 * - S：切换「演讲者视图」——左侧当前页（还是同一个 iframe 在放）、右侧备注 + 下一页预览
 *      + 计时器。当前第几页从 iframe 的 `.ape-slide.is-active[data-index]` 轮询读回。
 * - P：进入「放映画笔」——全屏 <canvas> 覆盖层，鼠标拖拽画线；C 清空，P 退出。
 *      画线只在内存里（strokesRef），不进文档、不导出、放映结束（组件卸载）即清空。
 * - 计时：从进入放映（本组件挂载）开始用 performance.now() 计时，时:分:秒。
 *
 * 键盘为什么要挂两个地方：焦点在 iframe 里时 keydown 只在 iframe 的 document 里跑，
 * 宿主 window 收不到（原 Esc 注释里说过同一件事）。所以除 window 捕获监听外，
 * 还在 iframe onLoad 时给 iframe.contentWindow 挂一份同样的监听（srcdoc 同源可访问）。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useDocStore, flushSave, HISTORY_LIMIT, MERGE_WINDOW_MS } from '../store/docStore';
import { renderDocHTML } from '../export/renderHTML';
import type { Doc, ID, Slide } from '../model/types';

export interface PresentProps {
  /** 与导出产物逐字相同的整份 HTML。 */
  html: string;
  /** 关闭放映层（Esc / 脚本通知）。 */
  onClose: () => void;
  /** 起始页下标（0-based）；「当页播放」时从当前页开始，默认 0。 */
  startIndex?: number;
}

interface PenStroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

const PEN_COLOR = '#e53935';
const PEN_WIDTH = 3;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 毫秒 → 时:分:秒（HH:MM:SS）。 */
export const formatElapsed = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
};

const paintStroke = (ctx: CanvasRenderingContext2D, stroke: PenStroke): void => {
  if (stroke.points.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  stroke.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
};

/* ── GAP3B：排练计时写回 ──────────────────────────────────────────────────
 * docStore.ts 不在本轮写作用域（GAP2 改过它），没有 setRehearsalMs 这样的 action。
 * 照 GAP3 NotesPanel 的 setSlideNotes 写法：用 useDocStore.setState 复刻 applyDoc 的
 * 三段（旧快照入 history.past → 写 doc + history{lastKey,lastAt,future:[]} → flushSave()）。
 * mergeKey=`rehearsal:<slideId>` 同页多次累计可合并；docStore.ts 不改一行。
 */
const commitRehearsalMs = (slideId: ID, addMs: number): void => {
  if (!Number.isFinite(addMs) || addMs <= 0) return;
  const state = useDocStore.getState();
  const slide = state.doc.slides.find((s) => s.id === slideId);
  if (!slide) return;
  const prevMs = slide.rehearsalMs ?? 0;
  const nextMs = Math.round(prevMs + addMs);
  if (nextMs <= prevMs) return;

  const nextSlide: Slide = { ...slide, rehearsalMs: nextMs };
  const slides = state.doc.slides.map((s) => (s.id === slideId ? nextSlide : s));
  const doc: Doc = {
    ...state.doc,
    meta: { ...state.doc.meta, modified: new Date().toISOString() },
    slides,
  };

  const now = Date.now();
  const mergeKey = `rehearsal:${slideId}`;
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
};

/* ── v3.26.5：录制放映旁白 —— 把录音的 data URL 写回 slide.narration（同 commitRehearsalMs 的写法） ── */
const commitNarration = (slideId: ID, dataUrl: string): void => {
  const state = useDocStore.getState();
  const slide = state.doc.slides.find((s) => s.id === slideId);
  if (!slide) return;
  if ((slide.narration ?? '') === dataUrl) return;

  const nextSlide: Slide = { ...slide, narration: dataUrl };
  const slides = state.doc.slides.map((s) => (s.id === slideId ? nextSlide : s));
  const doc: Doc = {
    ...state.doc,
    meta: { ...state.doc.meta, modified: new Date().toISOString() },
    slides,
  };

  const now = Date.now();
  const mergeKey = `narration:${slideId}`;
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
};

/* ── GAP3B：双屏演讲者窗口（window.open 独立窗）────────────────────────────
 * 同源 window.open 可以直接访问 window.opener 的 React state —— 但这里更简单：
 * 主窗口每次状态变化（activeIndex / elapsedMs / slides / rehearsal）直接往新窗
 * 的 document 里写文本（同源 document 可访问）。新窗只读展示，不带 React。
 */
interface SpeakerWindowView {
  pos: string;
  notes: string;
  timer: string;
  rehearsal: string;
  nextHtml: string;
}

const SPEAKER_WINDOW_SKELETON = `
  <div style="display:flex;justify-content:space-between;align-items:baseline">
    <span style="font-size:13px;letter-spacing:.05em;color:#b8b2a8">演讲者窗口</span>
    <span data-speaker-window-timer="true" style="font-size:24px;font-variant-numeric:tabular-nums"></span>
  </div>
  <div data-speaker-window-pos="true" style="color:#b8b2a8;font-size:12px;font-variant-numeric:tabular-nums"></div>
  <div data-speaker-window-rehearsal="true" style="color:#b8b2a8;font-size:12px"></div>
  <div style="display:flex;flex-direction:column;gap:5px">
    <div style="color:#b8b2a8;font-size:11px;letter-spacing:.06em">备注</div>
    <div data-speaker-window-notes="true" style="white-space:pre-wrap;font-size:14px;line-height:1.6;max-height:32vh;overflow:auto;padding:8px 10px;border:1px solid #3b3733;border-radius:4px;background:#14130f"></div>
  </div>
  <div style="flex:1 1 auto;display:flex;flex-direction:column;gap:5px">
    <div style="color:#b8b2a8;font-size:11px;letter-spacing:.06em">下一页预览</div>
    <div data-speaker-window-next-wrap="true"></div>
  </div>`;

/** 把当前状态写进演讲者窗口的 document（同源，可直接操作它的 DOM）。 */
const syncSpeakerWindow = (win: Window, view: SpeakerWindowView): void => {
  try {
    const d = win.document;
    if (!d || !d.body) return;
    d.body.style.margin = '0';
    d.body.style.background = '#1c1a17';
    d.body.style.color = '#ece7dc';
    d.body.style.fontFamily = 'system-ui, -apple-system, "Segoe UI", sans-serif';

    let root = d.querySelector('[data-speaker-window="true"]') as HTMLElement | null;
    if (!root) {
      root = d.createElement('div');
      root.setAttribute('data-speaker-window', 'true');
      root.style.cssText = 'box-sizing:border-box;min-height:100vh;padding:20px;display:flex;flex-direction:column;gap:12px;';
      root.innerHTML = SPEAKER_WINDOW_SKELETON;
      d.body.appendChild(root);
    }

    const setText = (sel: string, text: string): void => {
      const el = root ? root.querySelector(sel) : null;
      if (el) el.textContent = text;
    };
    setText('[data-speaker-window-pos]', view.pos);
    setText('[data-speaker-window-notes]', view.notes);
    setText('[data-speaker-window-timer]', view.timer);
    setText('[data-speaker-window-rehearsal]', view.rehearsal);

    const wrap = root.querySelector('[data-speaker-window-next-wrap]') as HTMLElement | null;
    if (wrap) {
      let frame = wrap.querySelector('iframe[data-speaker-window-next]') as HTMLIFrameElement | null;
      if (view.nextHtml) {
        if (!frame) {
          frame = d.createElement('iframe');
          frame.setAttribute('data-speaker-window-next', 'true');
          frame.title = '下一页预览';
          frame.style.cssText = 'width:100%;height:300px;border:1px solid #3b3733;background:#14130f;pointer-events:none;';
          wrap.appendChild(frame);
        }
        if (frame.getAttribute('srcdoc') !== view.nextHtml) frame.srcdoc = view.nextHtml;
      } else {
        if (frame) frame.remove();
        wrap.textContent = '已是最后一页';
      }
    }
  } catch {
    /* 窗口被关掉 / 不可访问：不影响主窗口 */
  }
};

export default function Present({ html, onClose, startIndex = 0 }: PresentProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  /* ── GAP3 状态 ─────────────────────────────────────────────────────────── */
  const [speaker, setSpeaker] = useState(false);
  const [pen, setPen] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  /** v3.26.2：激光笔（L 开关；红点跟随鼠标） */
  const [laser, setLaser] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  /** v3.26.3：放大镜（M 开关；iframe 放大 1.5 倍） */
  const [magnify, setMagnify] = useState(false);
  const [activeIndex, setActiveIndex] = useState(startIndex);
  const [elapsedMs, setElapsedMs] = useState(0);

  /** 计时起点：进入放映 = 本组件挂载那一刻。 */
  const startRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const pendingPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const strokesRef = useRef<PenStroke[]>([]);

  const doc = useDocStore((s) => s.doc);
  const slides = doc.slides;

  /* ── GAP3B 状态：排练计时 + 双屏演讲者窗口 ───────────────────────────── */
  const [rehearsal, setRehearsal] = useState(false);
  const [rehearsalTotalMs, setRehearsalTotalMs] = useState<number | null>(null);
  const [speakerWindowOpen, setSpeakerWindowOpen] = useState(false);

  const rehearsalRef = useRef(false);
  const rehearsalStartRef = useRef(0);
  const rehearsalPageStartRef = useRef(0);
  const prevRehearsalIndexRef = useRef(0);
  const activeIndexRef = useRef(startIndex);
  const slidesRef = useRef(slides);
  const speakerWinRef = useRef<Window | null>(null);

  /* v3.26.5：录制放映旁白（N 键开关；MediaRecorder → data URL → slide.narration） */
  const [narrating, setNarrating] = useState(false);
  const [narrateError, setNarrateError] = useState('');
  const narratingRef = useRef(false);
  const narrRecRef = useRef<MediaRecorder | null>(null);
  const narrChunksRef = useRef<Blob[]>([]);
  const narrStreamRef = useRef<MediaStream | null>(null);

  /* ── 原有：Esc / ape-exit 关放映层 ─────────────────────────────────────── */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data === 'ape-exit') onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('message', onMessage);
    };
  }, [onClose]);

  // 焦点交给 iframe，让键盘直接进放映脚本（否则方向键会落在编辑器上）。
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const timer = window.setTimeout(() => {
      try {
        frame.focus();
        const inner = frame.contentWindow;
        if (inner) inner.focus();
      } catch {
        /* 焦点抢不到也不影响：放映层自己也能收 Esc */
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  /* ── GAP3：画笔清空 ────────────────────────────────────────────────────── */
  const clearPen = () => {
    strokesRef.current = [];
    pendingPointsRef.current = [];
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setStrokeCount(0);
  };

  /* ── GAP3B：R 排练计时 / W 演讲者窗口 ─────────────────────────────────── */
  const toggleRehearsal = () => {
    if (!rehearsalRef.current) {
      rehearsalRef.current = true;
      rehearsalStartRef.current = performance.now();
      rehearsalPageStartRef.current = performance.now();
      setRehearsalTotalMs(null);
      setRehearsal(true);
      return;
    }
    // 退出排练：把当前页最后一段停留时间也记上，再把全程用时显示出来。
    const now = performance.now();
    const spent = now - rehearsalPageStartRef.current;
    const curSlide = slidesRef.current[activeIndexRef.current];
    if (curSlide && spent > 0) commitRehearsalMs(curSlide.id, spent);
    rehearsalRef.current = false;
    rehearsalPageStartRef.current = 0;
    setRehearsalTotalMs(now - rehearsalStartRef.current);
    setRehearsal(false);
  };

  /* ── v3.26.5：N 录制本页旁白（MediaRecorder） ─────────────────────────── */
  const stopNarration = () => {
    const rec = narrRecRef.current;
    narratingRef.current = false;
    setNarrating(false);
    if (rec && rec.state !== 'inactive') rec.stop();
  };

  const startNarration = async () => {
    setNarrateError('');
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
        setNarrateError('当前环境不支持录音');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      narrStreamRef.current = stream;
      narrChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      narrRecRef.current = rec;
      const slideId = slidesRef.current[activeIndexRef.current]?.id;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) narrChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        try {
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          /* noop */
        }
        narrStreamRef.current = null;
        const chunks = narrChunksRef.current;
        narrChunksRef.current = [];
        if (chunks.length === 0 || !slideId) return;
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const url = typeof reader.result === 'string' ? reader.result : '';
          if (url) commitNarration(slideId, url);
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      narratingRef.current = true;
      setNarrating(true);
    } catch (err) {
      narratingRef.current = false;
      setNarrating(false);
      setNarrateError(err instanceof Error ? err.message : '无法开始录音');
    }
  };

  const toggleNarration = () => {
    if (narratingRef.current) stopNarration();
    else void startNarration();
  };

  const openSpeakerWindow = () => {
    const existing = speakerWinRef.current;
    if (existing && !existing.closed) return; // 重复按 W 不重开
    let win: Window | null = null;
    try {
      win = window.open('', 'ape-speaker', 'width=900,height=650');
    } catch {
      win = null;
    }
    if (!win) return; // 被 popup blocker 拦了：不崩，下次再试
    speakerWinRef.current = win;
    setSpeakerWindowOpen(true);
    try {
      win.document.title = '演讲者窗口';
    } catch {
      /* noop */
    }
  };

  /* ── GAP3：S / P / C 键盘（宿主 window + iframe contentWindow 各挂一份） ── */
  const handleKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === 's' || key === 'S') {
      event.preventDefault();
      setSpeaker((v) => !v);
      return;
    }
    if (key === 'p' || key === 'P') {
      event.preventDefault();
      setPen((v) => !v);
      return;
    }
    if (key === 'c' || key === 'C') {
      event.preventDefault();
      clearPen();
      return;
    }
    if (key === 'r' || key === 'R') {
      event.preventDefault();
      toggleRehearsal();
      return;
    }
    if (key === 'w' || key === 'W') {
      event.preventDefault();
      openSpeakerWindow();
      return;
    }
    if (key === 'l' || key === 'L') {
      event.preventDefault();
      setLaser((v) => !v);
      return;
    }
    if (key === 'm' || key === 'M') {
      event.preventDefault();
      setMagnify((v) => !v);
      return;
    }
    if (key === 'n' || key === 'N') {
      event.preventDefault();
      toggleNarration();
    }
  };

  useEffect(() => {
    if (!laser) return;
    const onMove = (e: MouseEvent) => setLaserPos({ x: e.clientX, y: e.clientY });
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, [laser]);

  useEffect(() => {
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
    // handleKey 只碰 ref 与 setState（稳定），挂一次就够。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** iframe onLoad：焦点在 iframe 里时 keydown 不会冒到宿主 window，所以给 contentWindow 也挂一份。 */
  const attachFrameKeys = () => {
    const frame = frameRef.current;
    if (!frame) return;
    try {
      frame.contentWindow?.addEventListener('keydown', handleKey, true);
    } catch {
      /* 取不到 contentWindow 时还有宿主 window 上的监听 */
    }
  };

  /* ── GAP3：从 iframe 的 is-active 读当前页（演讲者视图用） ─────────────── */
  useEffect(() => {
    const timer = window.setInterval(() => {
      const frame = frameRef.current;
      if (!frame) return;
      try {
        const innerDoc = frame.contentDocument;
        if (!innerDoc) return;
        const current = innerDoc.querySelector('.ape-slide.is-active');
        if (!current) return;
        const next = Number(current.getAttribute('data-index') ?? '0');
        if (Number.isFinite(next)) setActiveIndex((prev) => (prev === next ? prev : next));
      } catch {
        /* 读不到就保持上一次的值 */
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  /* ── GAP3B：activeIndex / slides 同步进 ref（只挂一次的 keydown 闭包读 ref） ── */
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    slidesRef.current = slides;
  }, [slides]);

  /* ── GAP3B：翻页时把「离开那一页」的停留时间写进 slide.rehearsalMs ───── */
  useEffect(() => {
    const prev = prevRehearsalIndexRef.current;
    prevRehearsalIndexRef.current = activeIndex;
    if (prev === activeIndex || !rehearsalRef.current) return;
    const now = performance.now();
    const spent = now - rehearsalPageStartRef.current;
    rehearsalPageStartRef.current = now;
    const leaving = slides[prev];
    if (leaving && spent > 0) commitRehearsalMs(leaving.id, spent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  /* ── GAP3-P4：计时器（每 500ms 刷一次） ───────────────────────────────── */
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedMs(performance.now() - startRef.current);
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  /* ── GAP3：下一页预览 HTML（单页文档交给 renderDocHTML，保持与导出同一套渲染） ── */
  const nextSlide = slides[activeIndex + 1];
  const nextHtml = useMemo(() => {
    if ((!speaker && !speakerWindowOpen) || !nextSlide) return '';
    // v3.25.2：下一页预览是单页 doc（total=1）→ 页码会变成 1 / 1；用 pageLabel 改回真实页号
    return renderDocHTML({ ...doc, slides: [nextSlide] }, undefined, { pageLabel: `${activeIndex + 2} / ${slides.length}` });
  }, [speaker, speakerWindowOpen, nextSlide, doc, activeIndex, slides.length]);

  /* ── GAP3B：当前页排练耗时 / 全程用时（elapsedMs 每 500ms 触发重算） ──── */
  const recordedRehearsalMs = slides[activeIndex]?.rehearsalMs ?? 0;
  const liveRehearsalMs = rehearsal ? Math.max(0, performance.now() - rehearsalPageStartRef.current) : 0;
  const currentRehearsalMs = recordedRehearsalMs + liveRehearsalMs;
  const rehearsalRunMs = rehearsal ? Math.max(0, performance.now() - rehearsalStartRef.current) : 0;

  /* ── GAP3B：把当前状态写进演讲者窗口（同源 document，直接写 DOM） ────── */
  useEffect(() => {
    if (!speakerWindowOpen) return;
    const win = speakerWinRef.current;
    if (!win || win.closed) return;
    syncSpeakerWindow(win, {
      pos: `第 ${activeIndex + 1} / ${slides.length} 页`,
      notes: slides[activeIndex]?.notes || '（本页无备注）',
      timer: formatElapsed(elapsedMs),
      rehearsal:
        `本页排练耗时 ${formatElapsed(currentRehearsalMs)}` +
        (rehearsal ? ` · 排练中（全程 ${formatElapsed(rehearsalRunMs)}）` : ''),
      nextHtml,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakerWindowOpen, activeIndex, elapsedMs, slides, rehearsal, currentRehearsalMs, rehearsalRunMs, nextHtml]);

  /* ── GAP3B：组件卸载（关闭放映）时把演讲者窗口关掉 ─────────────────── */
  useEffect(() => {
    return () => {
      const win = speakerWinRef.current;
      speakerWinRef.current = null;
      try {
        if (win && !win.closed) win.close();
      } catch {
        /* noop */
      }
    };
  }, []);

  /* v3.26.12：组件卸载（Esc 关掉放映）时把旁白录音停掉、释放麦克风 */
  useEffect(() => {
    return () => {
      try {
        const rec = narrRecRef.current;
        if (rec && rec.state !== 'inactive') rec.stop();
      } catch {
        /* noop */
      }
      try {
        narrStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* noop */
      }
    };
  }, []);

  /* ── GAP3：画笔 canvas 尺寸同步 + 重绘 ─────────────────────────────────── */
  useEffect(() => {
    if (!pen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const stroke of strokesRef.current) paintStroke(ctx, stroke);
    }
  }, [pen]);

  const penPointOf = (event: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPenDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pen) return;
    event.preventDefault();
    drawingRef.current = true;
    pendingPointsRef.current = [penPointOf(event)];
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* 捕获不到也能画：move 事件照样来 */
    }
  };

  const onPenMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    event.preventDefault();
    const point = penPointOf(event);
    const prev = pendingPointsRef.current[pendingPointsRef.current.length - 1];
    pendingPointsRef.current.push(point);
    const ctx = event.currentTarget.getContext('2d');
    if (ctx && prev) {
      ctx.strokeStyle = PEN_COLOR;
      ctx.lineWidth = PEN_WIDTH;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
  };

  const onPenUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const points = pendingPointsRef.current;
    pendingPointsRef.current = [];
    if (points.length > 0) {
      strokesRef.current = [...strokesRef.current, { color: PEN_COLOR, width: PEN_WIDTH, points }];
      setStrokeCount(strokesRef.current.length);
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* noop */
    }
  };

  return (
    <div
      className={speaker ? 'ape-present ape-present--speaker' : 'ape-present'}
      role="dialog"
      aria-modal="true"
      aria-label="放映"
      data-present-mode={speaker ? 'speaker' : 'normal'}
      data-rehearsal={rehearsal ? 'true' : 'false'}
      data-speaker-window-open={speakerWindowOpen ? 'true' : 'false'}
      data-narrating={narrating ? 'true' : 'false'}
    >
      <iframe
        ref={frameRef}
        className="ape-present-frame"
        title="放映"
        srcDoc={html}
        allow="fullscreen"
        allowFullScreen
        onLoad={attachFrameKeys}
        style={magnify ? { transform: 'scale(1.5)', transformOrigin: 'center center' } : undefined}
      />
      {pen ? (
        <canvas
          ref={canvasRef}
          className="ape-pen-canvas"
          data-pen-canvas="true"
          data-pen-strokes={strokeCount}
          onPointerDown={onPenDown}
          onPointerMove={onPenMove}
          onPointerUp={onPenUp}
          onPointerCancel={onPenUp}
        />
      ) : null}
      {pen ? (
        <div className="ape-pen-hint" data-pen-hint="true">
          画笔模式 · 拖拽画线 · C 清空 · P 退出
        </div>
      ) : null}
      {rehearsal ? (
        <div className="ape-rehearsal-bar" data-rehearsal-bar="true">
          <span data-rehearsal-timer="true">{formatElapsed(rehearsalRunMs)}</span>
          <span data-rehearsal-page="true">本页 {formatElapsed(currentRehearsalMs)}</span>
          <span>排练中 · R 退出</span>
        </div>
      ) : null}
      {!rehearsal && rehearsalTotalMs !== null ? (
        <div className="ape-rehearsal-total" data-rehearsal-total="true">
          排练全程用时 {formatElapsed(rehearsalTotalMs)}
        </div>
      ) : null}
      <div className="ape-present-tools">
        <button
          type="button"
          className="ape-present-tool"
          data-narrate-toggle="true"
          onClick={toggleNarration}
          title="录制本页旁白 (N)"
        >
          {narrating ? '停止旁白录制 (N)' : '录制旁白 (N)'}
        </button>
        <button
          type="button"
          className="ape-present-tool"
          data-open-speaker-window="true"
          onClick={openSpeakerWindow}
          title="打开独立的演讲者窗口 (W)"
        >
          演讲者窗口 (W)
        </button>
      </div>
      {narrating ? (
        <div className="ape-narrate-bar" data-narrate-bar="true">
          ● 正在录制本页旁白 · 按 N 停止
        </div>
      ) : null}
      {narrateError ? (
        <div className="ape-narrate-error" data-narrate-error="true">
          {narrateError}
        </div>
      ) : null}
      {speaker ? (
        <aside className="speaker-panel" data-speaker-panel="true">
          <div className="speaker-head">
            <span className="speaker-title">演讲者视图</span>
            <span className="speaker-timer" data-speaker-timer="true">
              {formatElapsed(elapsedMs)}
            </span>
          </div>
          <div className="speaker-pos" data-speaker-pos="true">
            第 {activeIndex + 1} / {slides.length} 页
          </div>
          <div className="speaker-rehearsal" data-speaker-rehearsal="true">
            本页排练耗时 {formatElapsed(currentRehearsalMs)}
          </div>
          <div className="speaker-block">
            <div className="speaker-label">备注</div>
            <div className="speaker-notes" data-speaker-notes="true">
              {slides[activeIndex]?.notes || '（本页无备注）'}
            </div>
          </div>
          <div className="speaker-block speaker-next-block">
            <div className="speaker-label">下一页预览</div>
            {nextHtml ? (
              <iframe
                key={activeIndex + 1}
                className="speaker-next-frame"
                data-speaker-next="true"
                title="下一页预览"
                srcDoc={nextHtml}
                tabIndex={-1}
              />
            ) : (
              <div className="speaker-next-empty">已是最后一页</div>
            )}
          </div>
        </aside>
      ) : null}
      {laser ? (
        <div data-laser-dot="true" className="ape-laser-dot" style={{ left: laserPos?.x ?? -100, top: laserPos?.y ?? -100 }} aria-hidden="true" />
      ) : null}
      <div className="ape-present-hint" data-present-hint="true">
        S 演讲者视图 · P 画笔 · L 激光笔 · M 放大镜 · W 演讲者窗口 · R 排练计时 · N 录制旁白 · Esc 退出
      </div>
    </div>
  );
}
