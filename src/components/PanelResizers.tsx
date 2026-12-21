/**
 * v3.8 面板尺寸拖拽：左侧缩略图栏、右侧属性栏、顶部 Ribbon 高度。
 *
 * 尺寸写进 documentElement 的 CSS 变量（--thumbs-w / --rail-w / --ribbon-h），
 * CSS 里各面板用这些变量，改变量即改布局。偏好存 localStorage，刷新保留。
 * 手柄用 fixed 定位，位置由各面板 getBoundingClientRect 实时算，避免脆弱的高度拼接。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

type Sizes = { thumbs: number; rail: number; ribbon: number };
const KEY = 'ape.panel-sizes.v1';
const DEFAULT: Sizes = { thumbs: 112, rail: 240, ribbon: 58 };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const load = (): Sizes => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const p = JSON.parse(raw);
    return {
      thumbs: clamp(Number(p.thumbs) || DEFAULT.thumbs, 72, 260),
      rail: clamp(Number(p.rail) || DEFAULT.rail, 180, 420),
      ribbon: clamp(Number(p.ribbon) || DEFAULT.ribbon, 44, 110),
    };
  } catch {
    return DEFAULT;
  }
};

type Pos = { lThumb: number; tThumb: number; hThumb: number; lRail: number; tRail: number; hRail: number; tRibbon: number };
const EMPTY_POS: Pos = { lThumb: 0, tThumb: 0, hThumb: 0, lRail: 0, tRail: 0, hRail: 0, tRibbon: 0 };

export default function PanelResizers() {
  const [sizes, setSizes] = useState<Sizes>(load);
  const [pos, setPos] = useState<Pos>(EMPTY_POS);
  const drag = useRef<{ which: keyof Sizes; start: number; base: number } | null>(null);
  const [active, setActive] = useState<keyof Sizes | null>(null);

  // 应用 CSS 变量 + 持久化
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--thumbs-w', `${sizes.thumbs}px`);
    root.style.setProperty('--rail-w', `${sizes.rail}px`);
    root.style.setProperty('--ribbon-h', `${sizes.ribbon}px`);
    try { localStorage.setItem(KEY, JSON.stringify(sizes)); } catch { /* 忽略隐私模式 */ }
  }, [sizes]);

  // 实时计算手柄位置（面板尺寸 / 窗口变化后重算）
  const place = useCallback(() => {
    const t = document.querySelector('.ape-thumbs')?.getBoundingClientRect();
    const r = document.querySelector('.ape-rail')?.getBoundingClientRect();
    const b = document.querySelector('.wps-ribbon')?.getBoundingClientRect();
    if (!t || !r || !b) return;
    setPos({
      lThumb: t.right, tThumb: t.top, hThumb: t.height,
      lRail: r.left, tRail: r.top, hRail: r.height,
      tRibbon: b.bottom,
    });
  }, []);

  useEffect(() => {
    place();
    const ro = new ResizeObserver(place);
    for (const sel of ['.ape-thumbs', '.ape-rail', '.wps-ribbon']) {
      const el = document.querySelector(sel);
      if (el) ro.observe(el);
    }
    window.addEventListener('resize', place);
    return () => { ro.disconnect(); window.removeEventListener('resize', place); };
  }, [place, sizes]);

  const startDrag = (which: keyof Sizes) => (e: ReactPointerEvent) => {
    e.preventDefault();
    drag.current = { which, start: which === 'ribbon' ? e.clientY : e.clientX, base: sizes[which] };
    setActive(which);
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const delta = (d.which === 'ribbon' ? ev.clientY : ev.clientX) - d.start;
      // 左栏：向右拖变宽；右栏：向左拖变宽；ribbon：向下拖变高
      const next = d.which === 'rail' ? d.base - delta : d.base + delta;
      const lo = d.which === 'thumbs' ? 72 : d.which === 'rail' ? 180 : 44;
      const hi = d.which === 'thumbs' ? 260 : d.which === 'rail' ? 420 : 110;
      setSizes((s) => ({ ...s, [d.which]: clamp(next, lo, hi) }));
    };
    const up = () => {
      drag.current = null;
      setActive(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const cls = (which: keyof Sizes) => `panel-resizer panel-resizer--${which}${active === which ? ' panel-resizer--active' : ''}`;

  return (
    <>
      {/* 左栏右缘：竖向拖拽 */}
      {pos.hThumb > 0 ? (
        <div
          className={cls('thumbs') + ' panel-resizer--v'}
          data-panel-resizer="thumbs"
          title="拖动调整左侧缩略图栏宽度"
          style={{ left: pos.lThumb - 2, top: pos.tThumb, height: pos.hThumb }}
          onPointerDown={startDrag('thumbs')}
        />
      ) : null}
      {/* 右栏左缘：竖向拖拽 */}
      {pos.hRail > 0 ? (
        <div
          className={cls('rail') + ' panel-resizer--v'}
          data-panel-resizer="rail"
          title="拖动调整右侧属性栏宽度"
          style={{ left: pos.lRail - 2, top: pos.tRail, height: pos.hRail }}
          onPointerDown={startDrag('rail')}
        />
      ) : null}
      {/* Ribbon 下缘：横向拖拽 */}
      {pos.tRibbon > 0 ? (
        <div
          className={cls('ribbon') + ' panel-resizer--h'}
          data-panel-resizer="ribbon"
          title="拖动调整工具栏高度"
          style={{ top: pos.tRibbon - 2, left: 0, right: 0 }}
          onPointerDown={startDrag('ribbon')}
        />
      ) : null}
    </>
  );
}