/**
 * 鹰眼导航图（v3.4.2）：放大后画布超出视口时，右下角显示整页缩略图 + 当前视口框。
 *
 * 点击 / 拖动缩略图可跳转视口（改 canvas-scroll 的 scrollLeft/Top）。
 * 只在 zoom > 1.05 时显示（缩小或适应窗口时整页已可见，无需导航）。
 * 纯视图：不改文档、不进撤销栈，用 data-minimap 标记供 e2e 定位。
 */
import { useEffect, useRef, useState } from 'react';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { ThumbNode } from './Thumbnails';
import { slideBgCss } from '../utils/slideBg';

interface Viewport {
  /** 视口在文档坐标中的矩形。 */
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAP_W = 200;

export default function CanvasMinimap() {
  const zoom = useUiStore((s) => s.zoom);
  const slide = useDocStore((s) => s.doc.slides.find((x) => x.id === s.currentSlideId));
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const draggingRef = useRef(false);

  const visible = zoom > 1.05;
  const mapH = Math.round(MAP_W * (page.h / page.w));

  // 监听滚动容器：把 scrollLeft/Top + 视口尺寸换算成文档坐标
  useEffect(() => {
    if (!visible) return;
    const host = document.querySelector<HTMLElement>('.canvas-scroll');
    if (!host) return;
    const update = () => {
      const z = zoom > 0 ? zoom : 1;
      // scrollLeft/Top 是布局盒（已 = 文档×z）的滚动量，除以 z 得文档坐标。
      setViewport({
        x: host.scrollLeft / z,
        y: host.scrollTop / z,
        w: host.clientWidth / z,
        h: host.clientHeight / z,
      });
    };
    update();
    host.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      host.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [visible, zoom]);

  if (!visible || !slide || !viewport) return null;

  const scale = MAP_W / page.w;
  const jumpTo = (clientX: number, clientY: number, el: HTMLElement) => {
    const host = document.querySelector<HTMLElement>('.canvas-scroll');
    if (!host) return;
    const r = el.getBoundingClientRect();
    // 让视口中心对齐点击点
    const docX = (clientX - r.left) / scale - viewport.w / 2;
    const docY = (clientY - r.top) / scale - viewport.h / 2;
    const z = zoom > 0 ? zoom : 1;
    host.scrollLeft = Math.max(0, docX * z);
    host.scrollTop = Math.max(0, docY * z);
  };

  return (
    <div className="canvas-minimap" data-minimap="true" aria-hidden="true">
      <div className="minimap-label">导航</div>
      <div
        className="minimap-map"
        style={{ width: MAP_W, height: mapH }}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          jumpTo(e.clientX, e.clientY, e.currentTarget);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) jumpTo(e.clientX, e.clientY, e.currentTarget);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
      >
        <div
          className="minimap-stage"
          style={{
            width: page.w,
            height: page.h,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: slideBgCss(slide, theme),
          }}
        >
          {slide.nodes.map((node) => (
            <ThumbNode key={node.id} node={node} theme={theme} />
          ))}
        </div>
        <div
          className="minimap-viewport"
          data-minimap-viewport="true"
          style={{
            left: Math.max(0, viewport.x * scale),
            top: Math.max(0, viewport.y * scale),
            width: Math.min(MAP_W, viewport.w * scale),
            height: Math.min(mapH, viewport.h * scale),
          }}
        />
      </div>
    </div>
  );
}
