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
import { useDocStore } from '../store/docStore';
import { renderDocHTML } from '../export/renderHTML';

export interface PresentProps {
  /** 与导出产物逐字相同的整份 HTML。 */
  html: string;
  /** 关闭放映层（Esc / 脚本通知）。 */
  onClose: () => void;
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

export default function Present({ html, onClose }: PresentProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  /* ── GAP3 状态 ─────────────────────────────────────────────────────────── */
  const [speaker, setSpeaker] = useState(false);
  const [pen, setPen] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);

  /** 计时起点：进入放映 = 本组件挂载那一刻。 */
  const startRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const pendingPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const strokesRef = useRef<PenStroke[]>([]);

  const doc = useDocStore((s) => s.doc);
  const slides = doc.slides;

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
    }
  };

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
    if (!speaker || !nextSlide) return '';
    return renderDocHTML({ ...doc, slides: [nextSlide] });
  }, [speaker, nextSlide, doc]);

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
    >
      <iframe
        ref={frameRef}
        className="ape-present-frame"
        title="放映"
        srcDoc={html}
        allow="fullscreen"
        allowFullScreen
        onLoad={attachFrameKeys}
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
      <div className="ape-present-hint" data-present-hint="true">
        S 演讲者视图 · P 画笔 · Esc 退出
      </div>
    </div>
  );
}
