import type { CSSProperties } from 'react';
import type { Node, Slide, Theme } from '../model/types';
import { useDocStore } from '../store/docStore';

/** 缩略图内容区宽度（左侧栏 112px 减去两侧内边距）。 */
const THUMB_W = 100;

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
 */
function ThumbNode({ node, theme }: { node: Node; theme: Theme }) {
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
            clipPath: node.shape === 'triangle' ? 'polygon(50% 0%, 100% 100%, 0% 100%)' : undefined,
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
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

function Thumb({ slide, index, pageW, pageH, theme, current, deletable, onSelect, onRemove }: ThumbProps) {
  const scale = THUMB_W / pageW;
  const height = Math.round(pageH * scale);

  return (
    <div className="thumb">
      <div className="thumb-index">{index + 1}</div>
      <div
        className={current ? 'thumb-frame thumb-frame--on' : 'thumb-frame'}
        style={{ width: THUMB_W, height }}
        onClick={() => onSelect(slide.id)}
        role="button"
        tabIndex={0}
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
            background: slide.bg ? resolveColor(slide.bg, theme) : theme.colors.bg,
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
}

export default function Thumbnails() {
  const slides = useDocStore((s) => s.doc.slides);
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const currentSlideId = useDocStore((s) => s.currentSlideId);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const addSlide = useDocStore((s) => s.addSlide);
  const removeSlide = useDocStore((s) => s.removeSlide);

  const deletable = slides.length > 1;

  return (
    <nav className="ape-thumbs" aria-label="页面缩略图">
      <div className="thumbs-list">
        {slides.map((slide, index) => (
          <Thumb
            key={slide.id}
            slide={slide}
            index={index}
            pageW={page.w}
            pageH={page.h}
            theme={theme}
            current={slide.id === currentSlideId}
            deletable={deletable}
            onSelect={setCurrentSlide}
            onRemove={removeSlide}
          />
        ))}
      </div>
      <button type="button" className="thumbs-add" title="新增一页" onClick={() => addSlide()}>
        +
      </button>
    </nav>
  );
}
