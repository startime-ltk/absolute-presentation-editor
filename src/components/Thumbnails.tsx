import { Fragment, memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Node, Slide, Theme } from '../model/types';
import { useDocStore } from '../store/docStore';
import { shapeClipPath } from './NodeView';
import { slideBgCss } from '../utils/slideBg';

/** 缩略图内容区宽度（左侧栏 112px 减去两侧内边距）。 */
const THUMB_W = 100;

/** 超过这个位移（屏幕像素）才算「拖拽」，否则算「点击切页」（P2-5）。 */
const DRAG_THRESHOLD = 4;

const THEME_KEYS: Record<string, keyof Theme['colors']> = {
  '@bg': 'bg',
  '@text': 'text',
  '@accent': 'accent',
  '@muted': 'muted',
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const resolveColor = (value: string, theme: Theme): string => {
  if (!value) return theme.colors.text;
  if (value.charAt(0) === '@') {
    const key = THEME_KEYS[value];
    return key ? theme.colors[key] : theme.colors.text;
  }
  return HEX.test(value) ? value : theme.colors.text;
};

/**
 * 用真实节点渲染缩略图内容，靠外层 transform: scale 缩小，
 * 不另画一套简化图形——缩略图与画布读的是同一份节点数据。
 * v3.4：导出给「幻灯片浏览视图」复用（同一份渲染，缩略图与浏览页逐像素一致）。
 */
export function ThumbNode({ node, theme }: { node: Node; theme: Theme }) {
  const base: CSSProperties = {
    position: 'absolute',
    left: node.box.x,
    top: node.box.y,
    width: node.box.w,
    height: node.box.h,
    opacity: node.opacity === undefined ? 1 : node.opacity,
    transform: node.rotate ? `rotate(${node.rotate}deg)` : undefined,
  };

  switch (node.type) {
    case 'text':
      return (
        <div
          style={{
            ...base,
            color: resolveColor(node.style.color, theme),
            fontSize: node.style.size,
            lineHeight: node.style.lineHeight,
            textAlign: node.style.align,
            fontWeight: node.style.bold ? 700 : 400,
            fontStyle: node.style.italic ? 'italic' : 'normal',
            overflow: 'hidden',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {node.runs.map((run) => run.t).join('')}
        </div>
      );
    case 'shape':
      return (
        <div
          style={{
            ...base,
            background: resolveColor(node.fill, theme),
            border: node.stroke ? `${Math.max(1, node.strokeWidth ?? 0)}px solid ${resolveColor(node.stroke, theme)}` : undefined,
            borderRadius: node.shape === 'ellipse' ? '50%' : node.radius ?? 0,
            clipPath: shapeClipPath(node.shape),
          }}
        />
      );
    case 'image':
      return (
        <div
          style={{
            ...base,
            backgroundImage: node.src ? `url(${node.src})` : undefined,
            backgroundSize: node.fit,
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
            borderRadius: node.radius ?? 0,
          }}
        />
      );
    case 'line':
      return (
        <div
          style={{
            ...base,
            borderTop: `${Math.max(1, node.strokeWidth)}px solid ${resolveColor(node.stroke, theme)}`,
          }}
        />
      );
    case 'table':
      return (
        <div
          style={{
            ...base,
            border: `${Math.max(1, node.borderWidth)}px solid ${resolveColor(node.borderColor, theme)}`,
            background: '#ffffff',
          }}
        />
      );
    default:
      return null;
  }
}

interface ThumbProps {
  slide: Slide;
  index: number;
  pageW: number;
  pageH: number;
  theme: Theme;
  current: boolean;
  deletable: boolean;
  dragging: boolean;
  onRemove: (id: string) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>, id: string, index: number) => void;
  onSelect: (id: string) => void;
}

const Thumb = memo(function Thumb({
  slide,
  index,
  pageW,
  pageH,
  theme,
  current,
  deletable,
  dragging,
  onRemove,
  onPointerDown,
  onSelect,
}: ThumbProps) {
  const scale = THUMB_W / pageW;
  const height = Math.round(pageH * scale);

  return (
    <div className="thumb">
      <div className="thumb-index">{index + 1}</div>
      <div
        className={
          'thumb-frame' + (current ? ' thumb-frame--on' : '') + (dragging ? ' thumb-frame--drag' : '')
        }
        style={{ width: THUMB_W, height }}
        data-thumb-index={index}
        role="button"
        tabIndex={0}
        // 切页由 pointerup 负责（拖拽阈值内才算点击）；这里不再挂 onClick，
        // 否则「拖完松手」会额外触发一次切页（P2-5）。
        onPointerDown={(event) => onPointerDown(event, slide.id, index)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(slide.id);
          }
        }}
      >
        <div
          className="thumb-stage"
          style={{
            width: pageW,
            height: pageH,
            transform: `scale(${scale})`,
            background: slideBgCss(slide, theme),
          }}
        >
          {slide.nodes.map((node) => (
            <ThumbNode key={node.id} node={node} theme={theme} />
          ))}
        </div>
        {deletable ? (
          <button
            type="button"
            className="thumb-del"
            title="删除此页"
            aria-label="删除此页"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(slide.id);
            }}
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
});

/** 拖拽重排的临时状态：只活在 ref 里，松手才写 store（与画布拖拽同一套原则）。 */
interface ThumbDrag {
  pointerId: number;
  slideId: string;
  fromIndex: number;
  startX: number;
  startY: number;
  /** 是否已经越过 4px 阈值 —— 越过之前一切按「点击」处理。 */
  active: boolean;
  /** 当前落点：插到第几个缩略图之前（= frames.length 表示插到末尾）。 */
  insertAt: number;
}

/** 插入指示线（视口坐标；position: fixed，不受滚动容器影响）。 */
interface DropLine {
  top: number;
  left: number;
  width: number;
}

export default function Thumbnails() {
  const slides = useDocStore((s) => s.doc.slides);
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const currentSlideId = useDocStore((s) => s.currentSlideId);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const addSlide = useDocStore((s) => s.addSlide);
  const removeSlide = useDocStore((s) => s.removeSlide);
  const moveSlide = useDocStore((s) => s.moveSlide);
  const duplicateSlide = useDocStore((s) => s.duplicateSlide);

  const listRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ThumbDrag | null>(null);
  /** 正在被拖的那一页（只为渲染半透明样式与指示线，所以放 state）。 */
  const [dragId, setDragId] = useState<string | null>(null);
  const [line, setLine] = useState<DropLine | null>(null);
  /** APE 风格左栏：缩略图 / 大纲 两个标签页（默认缩略图，e2e 结构不变）。 */
  const [view, setView] = useState<'thumbs' | 'outline'>('thumbs');
  /** v3.6.2 缩略图右键菜单：{ slideId, x, y } | null。 */
  const [ctxMenu, setCtxMenu] = useState<{ slideId: string; x: number; y: number } | null>(null);
  /** v3.24.0：分节管理 —— 折叠的节名集合。 */
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // v3.25.0：节改名 / 删除后，折叠集合里残留的旧节名会失效 → 自动剔除
  useEffect(() => {
    setCollapsed((prev) => {
      if (prev.size === 0) return prev;
      const names = new Set(slides.map((s) => s.section ?? ''));
      let changed = false;
      const next = new Set<string>();
      for (const n of prev) {
        if (names.has(n)) next.add(n);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [slides]);

  /** v3.24.0：把某节所有页的 section 改成 value（空串 = 删除节名）。 */
  const setSectionName = (oldName: string, value: string): void => {
    const st = useDocStore.getState();
    const doc = st.doc;
    const nextSlides = doc.slides.map((s) => {
      if ((s.section ?? '') !== oldName) return s;
      if (value.length === 0) {
        const c = { ...s };
        delete c.section;
        return c;
      }
      return { ...s, section: value };
    });
    st.replaceDoc({ ...doc, slides: nextSlides, meta: { ...doc.meta, modified: new Date().toISOString() } });
    st.setCurrentSlide(st.currentSlideId);
  };
  const toggleSection = (name: string): void => {
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });
  };
  const renameSection = (oldName: string): void => {
    const v = window.prompt('重命名节', oldName);
    if (v === null) return;
    setSectionName(oldName, v.trim());
  };

  // 右键菜单：点外面 / Esc 关闭。
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [ctxMenu]);

  const deletable = slides.length > 1;

  /**
   * 屏幕纵坐标 → 插入位置 + 指示线的 y。
   * 判据是每个缩略图中线的上下：cursor 落在第 i 个的中线之上就插到 i 之前。
   * 指示线放在两页之间的缝里（top - 1 / bottom + 1），视觉上正好落在 10px 的 gap 中间。
   */
  const locate = (clientY: number): { insertAt: number; top: number } => {
    const list = listRef.current;
    if (!list) return { insertAt: 0, top: 0 };
    const frames = Array.from(list.querySelectorAll('[data-thumb-index]')) as HTMLElement[];
    if (frames.length === 0) return { insertAt: 0, top: 0 };

    for (let i = 0; i < frames.length; i += 1) {
      const rect = frames[i].getBoundingClientRect();
      // v3.25.0：用 data-thumb-index（原始页下标）而不是循环下标 —— 折叠节后只剩部分帧，
      // 循环下标会让 moveSlide 的 insertAt 错位。
      const orig = Number(frames[i].getAttribute('data-thumb-index'));
      if (clientY < rect.top + rect.height / 2) {
        return { insertAt: Number.isFinite(orig) ? orig : i, top: rect.top - 1 };
      }
    }
    const lastRect = frames[frames.length - 1].getBoundingClientRect();
    const lastOrig = Number(frames[frames.length - 1].getAttribute('data-thumb-index'));
    return { insertAt: Number.isFinite(lastOrig) ? lastOrig + 1 : frames.length, top: lastRect.bottom + 1 };
  };

  const handleThumbDown = (event: ReactPointerEvent<HTMLDivElement>, slideId: string, index: number) => {
    const target = event.target as HTMLElement | null;
    // 删除按钮自己有点击语义，不参与拖拽。
    if (target !== null && target.closest('.thumb-del') !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // 这里**不** setPointerCapture：先当点击，越过阈值才升级成拖拽。
    // 提前捕获会把 click 重定向到列表容器，「点一下切页」当场失效（同坑 1 的机制）。
    dragRef.current = {
      pointerId: event.pointerId,
      slideId,
      fromIndex: index,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      insertAt: index,
    };
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (!drag.active) {
      const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (moved < DRAG_THRESHOLD) return;
      drag.active = true;
      setDragId(drag.slideId);
      const list = listRef.current;
      if (list !== null) {
        // 真的拖起来了才捕获：之后指针跑到栏外（甚至画布上）也能收到事件。
        list.setPointerCapture(event.pointerId);
      }
    }

    const spot = locate(event.clientY);
    drag.insertAt = spot.insertAt;
    const list = listRef.current;
    const rect = list === null ? null : list.getBoundingClientRect();
    setLine({
      top: spot.top,
      left: rect === null ? 0 : rect.left + 6,
      width: rect === null ? 0 : rect.width - 12,
    });
  };

  const finish = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;

    const list = listRef.current;
    if (list !== null && list.hasPointerCapture(event.pointerId)) {
      list.releasePointerCapture(event.pointerId);
    }
    setDragId(null);
    setLine(null);

    if (!drag.active) {
      // 没越过阈值 = 点击：这才是切页。
      if (commit) setCurrentSlide(drag.slideId);
      return;
    }
    if (!commit) return;

    // insertAt 是「插到第几个之前」（原始下标）；移动是从列表里抽走再插入，
    // 所以往后移时要减 1，否则会恒定差一位。
    const to = drag.insertAt > drag.fromIndex ? drag.insertAt - 1 : drag.insertAt;
    if (to !== drag.fromIndex) moveSlide(drag.slideId, to);
  };

  return (
    <nav className="ape-thumbs" aria-label="页面缩略图">
      <div className="thumbs-tabs" role="tablist" aria-label="左栏视图">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'thumbs'}
          className={view === 'thumbs' ? 'thumbs-tab thumbs-tab--on' : 'thumbs-tab'}
          data-thumbs-view="thumbs"
          onClick={() => setView('thumbs')}
        >
          缩略图
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'outline'}
          className={view === 'outline' ? 'thumbs-tab thumbs-tab--on' : 'thumbs-tab'}
          data-thumbs-view="outline"
          onClick={() => setView('outline')}
        >
          大纲
        </button>
      </div>
      {view === 'thumbs' ? (
        <>
      <div
        className="thumbs-list"
        ref={listRef}
        onPointerMove={handleMove}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
      >
        {slides.map((slide, index) => {
          // GAP2C-P2：相邻同 section 算一节，只在该节第一张缩略图上方显示节标题。
          const sectionName = slide.section ?? '';
          const showSection = sectionName.length > 0 && (index === 0 || (slides[index - 1].section ?? '') !== sectionName);
          // v3.24.0：折叠的节只留节头，不下渲染缩略图
          if (sectionName.length > 0 && collapsed.has(sectionName) && !showSection) return null;
          return (
            <Fragment key={slide.id}>
              <div
                key={slide.id}
                className="thumb-ctx"
                data-thumb-ctx={slide.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCtxMenu({ slideId: slide.id, x: e.clientX, y: e.clientY });
                }}
              >
                {showSection ? (
                  <>
                    <div className="thumb-section-tools">
                      <button type="button" className="thumb-section-btn" data-section-collapse={sectionName} onClick={() => toggleSection(sectionName)} title={collapsed.has(sectionName) ? '展开本节' : '折叠本节'}>
                        {collapsed.has(sectionName) ? '▸' : '▾'}
                      </button>
                      <button type="button" className="thumb-section-btn" data-section-rename={sectionName} onClick={() => renameSection(sectionName)} title="重命名本节">
                        改名
                      </button>
                      <button type="button" className="thumb-section-btn" data-section-del={sectionName} onClick={() => setSectionName(sectionName, '')} title="删除本节（清空这些页的节名）">
                        删节
                      </button>
                    </div>
                    <div className="thumb-section-header" data-section-header={sectionName}>{sectionName}</div>
                  </>
                ) : null}
                <Thumb
                  slide={slide}
                  index={index}
                  pageW={page.w}
                  pageH={page.h}
                  theme={theme}
                  current={slide.id === currentSlideId}
                  deletable={deletable}
                  dragging={slide.id === dragId}
                  onSelect={setCurrentSlide}
                  onRemove={removeSlide}
                  onPointerDown={handleThumbDown}
                />
              </div>
            </Fragment>
          );
        })}
      </div>
      {line === null ? null : (
        <div
          className="thumb-drop-line"
          style={{ top: line.top, left: line.left, width: line.width }}
        />
      )}
      <button type="button" className="thumbs-add" title="新增一页" onClick={() => addSlide()}>
        +
      </button>
        {ctxMenu === null ? null : (
          <div
            className="thumbs-ctx-menu"
            data-thumbs-ctx-menu="true"
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="thumbs-ctx-item"
              data-ctx-duplicate={ctxMenu.slideId}
              onClick={() => { duplicateSlide(ctxMenu.slideId); setCtxMenu(null); }}
            >
              复制页
            </button>
            <button
              type="button"
              className="thumbs-ctx-item"
              data-ctx-insert={ctxMenu.slideId}
              onClick={() => { const id = addSlide(ctxMenu.slideId); setCtxMenu(null); void id; }}
            >
              插入新页
            </button>
            {deletable ? (
              <button
                type="button"
                className="thumbs-ctx-item thumbs-ctx-item--danger"
                data-ctx-remove={ctxMenu.slideId}
                onClick={() => { removeSlide(ctxMenu.slideId); setCtxMenu(null); }}
              >
                删除页
              </button>
            ) : null}
          </div>
        )}
        </>
      ) : (
        <div className="thumbs-outline" data-outline-view="true">
          {slides.map((slide, index) => {
            const texts = slide.nodes
              .filter((n) => n.type === 'text')
              .map((n) => (n.type === 'text' ? n.runs.map((r) => r.t).join('') : ''))
              .filter((t) => t.trim().length > 0);
            return (
              <button
                key={slide.id}
                type="button"
                className={
                  'outline-row' + (slide.id === currentSlideId ? ' outline-row--on' : '')
                }
                data-outline-index={index}
                onClick={() => setCurrentSlide(slide.id)}
                title={texts.length > 0 ? texts.join(' / ') : '（无文本）'}
              >
                <span className="outline-index">{index + 1}</span>
                <span className="outline-text">
                  {texts.length > 0 ? texts.join(' ') : '（无文本）'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </nav>
  );
}
