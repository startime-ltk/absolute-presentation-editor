/**
 * 图片裁剪对话框（S11）。
 *
 * 设计要点（任务书 2.2）：
 * - **独立全屏模态**，不嵌在画布上。完全不碰 `useCanvasPointer` / `Canvas.tsx`
 *   —— 那三个拖拽态（移动 / 缩放 / 框选）与裁剪框纠缠是回归风险最高的地方。
 * - 挂在 `ImageSection` 内部条件渲染就够了：外层是 `position: fixed`，放哪都能盖住全屏，
 *   因此不需要改 `App.tsx` / `Canvas.tsx`。
 * - 所有裁剪框坐标都是**源图像素坐标**；显示坐标 = 源坐标 × scale（scale 由「视口 80%」算出）。
 *   两边只有一个系数，确认时把源矩形直接交给 `cropToDataUrl`，保证「框到的」就是「裁出来的」。
 *
 * 交互（任务书 3.1）：拖框内部移动、8 个手柄缩放、角手柄按 Shift 锁当前比例、
 * 比例预设即时生效（居中收缩）、Esc 取消、Enter 确认。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ImageNode } from '../model/types';
import type { Rect } from '../utils/crop';
import {
  CROP_MIN,
  boxAfterCrop,
  clampCropRect,
  cropToDataUrl,
  originalSrcFor,
  ratioOfRect,
  tidyRatio,
} from '../utils/crop';

type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** 8 个手柄的位置（百分比）与光标。与 NodeView 的 HANDLE_SPOTS 同一套摆法，但互不共享。 */
const HANDLES: ReadonlyArray<{ key: HandleKey; x: number; y: number; cursor: string }> = [
  { key: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { key: 'n', x: 50, y: 0, cursor: 'ns-resize' },
  { key: 'ne', x: 100, y: 0, cursor: 'nesw-resize' },
  { key: 'e', x: 100, y: 50, cursor: 'ew-resize' },
  { key: 'se', x: 100, y: 100, cursor: 'nwse-resize' },
  { key: 's', x: 50, y: 100, cursor: 'ns-resize' },
  { key: 'sw', x: 0, y: 100, cursor: 'nesw-resize' },
  { key: 'w', x: 0, y: 50, cursor: 'ew-resize' },
];

/** 手柄 → 它会移动哪几条边。 */
const HANDLE_EDGES: Record<HandleKey, { left: boolean; right: boolean; top: boolean; bottom: boolean }> = {
  nw: { left: true, right: false, top: true, bottom: false },
  n: { left: false, right: false, top: true, bottom: false },
  ne: { left: false, right: true, top: true, bottom: false },
  e: { left: false, right: true, top: false, bottom: false },
  se: { left: false, right: true, top: false, bottom: true },
  s: { left: false, right: false, top: false, bottom: true },
  sw: { left: true, right: false, top: false, bottom: true },
  w: { left: true, right: false, top: false, bottom: false },
};

type PresetKey = 'free' | '1:1' | '4:3' | '16:9' | 'orig';

const PRESETS: ReadonlyArray<{ key: PresetKey; label: string }> = [
  { key: 'free', label: '自由' },
  { key: '1:1', label: '1:1' },
  { key: '4:3', label: '4:3' },
  { key: '16:9', label: '16:9' },
  { key: 'orig', label: '原图' },
];

/** 对话框自己的内边距预算：头 48 + 脚 64 + 上下留白 32。用来把原图收进可视区。 */
const CHROME_H = 144;

export interface CropResult {
  /** 裁剪后的新图（data URL）。 */
  src: string;
  /** 按新图比例算出来的节点 box。 */
  box: ImageNode['box'];
}

export interface ImageCropDialogProps {
  node: ImageNode;
  onCancel: () => void;
  onConfirm: (result: CropResult) => void;
}

interface DragState {
  mode: 'move' | HandleKey;
  startX: number;
  startY: number;
  start: Rect;
  ratio: number | null;
}

export default function ImageCropDialog({ node, onCancel, onConfirm }: ImageCropDialogProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [preset, setPreset] = useState<PresetKey>('free');
  const [error, setError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  const dragRef = useRef<DragState | null>(null);

  /**
   * 裁剪的**源图**：优先用本会话缓存下来的最初原图（S12-A4）。
   *
   * 这样即使这个节点已经被裁过两次，第三次仍然从原图重裁 —— 不会「压上加压」。
   * 刷新页面后缓存为空，第一次裁剪就从当前 src 开始（可接受，见交接说明）。
   */
  const cropSource = originalSrcFor(node.id, node.src);

  // ── 载入原图 ───────────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    const el = new Image();
    el.onload = () => {
      if (!alive) return;
      const w = el.naturalWidth;
      const h = el.naturalHeight;
      if (w === 0 || h === 0) {
        setError('图片尺寸为 0，无法裁剪');
        return;
      }
      setImg(el);
      setNatural({ w, h });
      // 初始裁剪框 = 整张图（任务书 3.1）
      setCrop({ x: 0, y: 0, w, h });
    };
    el.onerror = () => {
      if (alive) setError('图片无法解码，不能裁剪');
    };
    el.src = cropSource;
    return () => {
      alive = false;
    };
  }, [cropSource]);

  // ── 视口尺寸（原图按 80% 视口等比缩放；小图不放大）──────────────────────────
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const stage = useMemo(() => {
    if (natural.w <= 0 || natural.h <= 0) return { scale: 1, dispW: 0, dispH: 0 };
    const maxW = Math.max(64, Math.min(viewport.w * 0.8, viewport.w - 96));
    const maxH = Math.max(64, Math.min(viewport.h * 0.8, viewport.h - CHROME_H));
    const scale = Math.min(1, maxW / natural.w, maxH / natural.h);
    return { scale, dispW: natural.w * scale, dispH: natural.h * scale };
  }, [natural, viewport]);

  const presetRatio = useMemo(() => {
    if (preset === '1:1') return 1;
    if (preset === '4:3') return tidyRatio(4 / 3);
    if (preset === '16:9') return tidyRatio(16 / 9);
    if (preset === 'orig' && natural.w > 0 && natural.h > 0) return tidyRatio(natural.w / natural.h);
    return null;
  }, [preset, natural]);

  /**
   * 一次拖拽的几何：全部在**源图坐标**里算，指针位移先除以 scale。
   *
   * 比例锁定（ratio !== null）时：
   * - 角手柄：以「宽」的意图为准推高；高放不下再反过来推宽（保证不出图、不出现负尺寸）。
   * - 左右边手柄：高由宽推出来，上下按原中心对称伸缩（用户没碰上下边，就不要让框跳走）。
   * - 上下边手柄：宽由高推出来，左右按原中心对称伸缩。
   */
  const resizeRect = useCallback(
    (start: Rect, mode: HandleKey, dx: number, dy: number, ratio: number | null): Rect => {
      const edges = HANDLE_EDGES[mode];
      const imgW = natural.w;
      const imgH = natural.h;
      const minW = Math.min(CROP_MIN, imgW);
      const minH = Math.min(CROP_MIN, imgH);

      let left = start.x;
      let right = start.x + start.w;
      let top = start.y;
      let bottom = start.y + start.h;

      if (edges.left) left = Math.min(Math.max(start.x + dx, 0), right - minW);
      if (edges.right) right = Math.max(Math.min(start.x + start.w + dx, imgW), left + minW);
      if (edges.top) top = Math.min(Math.max(start.y + dy, 0), bottom - minH);
      if (edges.bottom) bottom = Math.max(Math.min(start.y + start.h + dy, imgH), top + minH);

      if (ratio !== null) {
        const cx = start.x + start.w / 2;
        const cy = start.y + start.h / 2;
        let w = right - left;
        let h = bottom - top;
        const corner = (edges.left || edges.right) && (edges.top || edges.bottom);

        if (corner) {
          h = w / ratio;
          const availH = edges.top ? bottom : imgH - top;
          if (h > availH) {
            h = availH;
            w = h * ratio;
          }
          const availW = edges.left ? right : imgW - left;
          if (w > availW) {
            w = availW;
            h = w / ratio;
          }
        } else if (edges.left || edges.right) {
          h = w / ratio;
          if (h > imgH) {
            h = imgH;
            w = h * ratio;
          }
          top = cy - h / 2;
          bottom = top + h;
          if (top < 0) {
            top = 0;
            bottom = h;
          }
          if (bottom > imgH) {
            bottom = imgH;
            top = imgH - h;
          }
        } else {
          w = h * ratio;
          if (w > imgW) {
            w = imgW;
            h = w / ratio;
          }
          left = cx - w / 2;
          right = left + w;
          if (left < 0) {
            left = 0;
            right = w;
          }
          if (right > imgW) {
            right = imgW;
            left = imgW - w;
          }
        }

        // 按「没被拖的那条边」锚回去，保证拖左手柄时右边不动。
        if (edges.left) left = right - w;
        if (edges.right) right = left + w;
        if (edges.top) top = bottom - h;
        if (edges.bottom) bottom = top + h;
      }

      return clampCropRect({ x: left, y: top, w: right - left, h: bottom - top }, imgW, imgH, ratio);
    },
    [natural],
  );

  const beginDrag = (mode: 'move' | HandleKey, event: React.PointerEvent<HTMLDivElement>) => {
    // 阻止默认动作：否则拖框会顺带选中页面文字（模态里没有输入框，取消默认没有副作用）。
    event.preventDefault();
    event.stopPropagation();
    if (img === null) return;
    const ratio =
      mode === 'move' ? null : event.shiftKey ? tidyRatio(ratioOfRect(crop)) : presetRatio;
    dragRef.current = { mode, startX: event.clientX, startY: event.clientY, start: crop, ratio };
  };

  // 拖动统一挂在 window 上：指针移出裁剪框 / 移出窗口也不会「粘住」。
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (drag === null || stage.scale <= 0) return;
      const dx = (event.clientX - drag.startX) / stage.scale;
      const dy = (event.clientY - drag.startY) / stage.scale;
      if (drag.mode === 'move') {
        setCrop(clampCropRect({ ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy }, natural.w, natural.h, null));
      } else {
        setCrop(resizeRect(drag.start, drag.mode, dx, dy, drag.ratio));
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [natural, resizeRect, stage.scale]);

  const applyPreset = (key: PresetKey) => {
    setPreset(key);
    if (natural.w <= 0) return;
    const ratio =
      key === '1:1' ? 1 : key === '4:3' ? 4 / 3 : key === '16:9' ? 16 / 9 : key === 'orig' ? natural.w / natural.h : null;
    if (ratio === null) return;
    // 「立刻把当前框调成该比例（居中收缩）」：先以当前框为上限缩到该比例。
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    let w = crop.w;
    let h = w / ratio;
    if (h > crop.h) {
      h = crop.h;
      w = h * ratio;
    }
    setCrop(clampCropRect({ x: cx - w / 2, y: cy - h / 2, w, h }, natural.w, natural.h, tidyRatio(ratio)));
  };

  const confirm = useCallback(() => {
    if (img === null) return;
    try {
      const src = cropToDataUrl(img, crop);
      onConfirm({ src, box: boxAfterCrop(node.box, crop.w, crop.h) });
    } catch (err) {
      setError(err instanceof Error ? err.message : '裁剪失败');
    }
  }, [crop, img, node.box, onConfirm]);

  // 键盘：Esc 取消、Enter 确认（任务书 3.1）。
  //
  // 另外：模态开着的时候必须**吃掉其余按键**，否则画布上的全局快捷键仍然生效
  // （`useCanvasKeyboard` 把 Delete / 方向键 / Ctrl+G 挂在 window 上，它只挡「正在输入」的目标，
  // 挡不住模态）。这里用捕获阶段 + `stopImmediatePropagation()`：
  // 同一个 window 上的冒泡监听因此收不到事件，用户按 Delete 不会把正在裁的那张图删掉。
  // 唯一放行的是焦点真在输入框里的情况（正常进不来，遮罩挡住了点击）。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      // v3.24.0：Tab 焦点圈闭在裁剪弹层内（这一层对所有键 stopImmediatePropagation，故在这里自己循环）
      if (event.key === 'Tab') {
        const root = document.querySelector<HTMLElement>('[data-crop-dialog="true"]');
        if (root) {
          const items = Array.from(
            root.querySelectorAll<HTMLElement>(
              'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
            ),
          );
          if (items.length > 0) {
            event.preventDefault();
            event.stopImmediatePropagation();
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length];
            next.focus();
            return;
          }
        }
      }
      const typing =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onCancel();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopImmediatePropagation();
        confirm();
        return;
      }
      event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [confirm, onCancel]);

  const s = stage.scale;
  const boxLeft = crop.x * s;
  const boxTop = crop.y * s;
  const boxW = crop.w * s;
  const boxH = crop.h * s;

  return (
    <div className="crop-mask" data-crop-dialog="true" role="dialog" aria-modal="true" aria-label="裁剪图片">
      <div className="crop-head">
        <span className="crop-title">裁剪图片</span>
        <button type="button" className="crop-close" aria-label="关闭" onClick={onCancel}>
          ×
        </button>
      </div>

      <div className="crop-stage">
        {img !== null && natural.w > 0 ? (
          <div
            className="crop-canvas"
            style={{ width: stage.dispW, height: stage.dispH }}
            onPointerDown={(event) => beginDrag('move', event)}
          >
            <img className="crop-img" src={cropSource} alt="" draggable={false} />

            {/* 框外压暗：四块拼出来，比 clip-path 更好量、也好调试 */}
            <div className="crop-shade" style={{ left: 0, top: 0, width: '100%', height: boxTop }} />
            <div
              className="crop-shade"
              style={{ left: 0, top: boxTop + boxH, width: '100%', height: Math.max(0, stage.dispH - boxTop - boxH) }}
            />
            <div className="crop-shade" style={{ left: 0, top: boxTop, width: boxLeft, height: boxH }} />
            <div
              className="crop-shade"
              style={{
                left: boxLeft + boxW,
                top: boxTop,
                width: Math.max(0, stage.dispW - boxLeft - boxW),
                height: boxH,
              }}
            />

            <div
              className="crop-box"
              data-crop-box="true"
              style={{ left: boxLeft, top: boxTop, width: boxW, height: boxH }}
            >
              {HANDLES.map((handle) => (
                <div
                  key={handle.key}
                  className="crop-handle"
                  data-crop-handle={handle.key}
                  style={{ left: `${handle.x}%`, top: `${handle.y}%`, cursor: handle.cursor }}
                  onPointerDown={(event) => beginDrag(handle.key, event)}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="crop-placeholder">{error === null ? '正在载入图片' : error}</div>
        )}
      </div>

      <div className="crop-foot">
        <div className="crop-ratios">
          <span className="crop-ratio-label">比例</span>
          {PRESETS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={preset === item.key ? 'seg seg--on' : 'seg'}
              data-crop-preset={item.key}
              onClick={() => applyPreset(item.key)}
            >
              {item.label}
            </button>
          ))}
          <span className="crop-size">
            {Math.round(crop.w)} × {Math.round(crop.h)} px
          </span>
        </div>
        <div className="crop-actions">
          <button type="button" className="seg" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="seg seg--primary" disabled={img === null} onClick={confirm}>
            确认裁剪
          </button>
        </div>
      </div>

      {error !== null && img !== null ? <div className="crop-error">{error}</div> : null}
    </div>
  );
}
