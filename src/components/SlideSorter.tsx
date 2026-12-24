/**
 * 幻灯片浏览视图（v3.4，对标 APE「视图 → 幻灯片浏览」）。
 *
 * 网格铺开所有页，每页用 ThumbNode 渲染（与左侧缩略图同一份节点渲染，逐像素一致）。
 * 单击切页并回普通视图；键盘方向键翻页。
 * 纯视图：不改文档、不进撤销栈；用 data-sorter-slide 便于 e2e 定位。
 */
import { useDocStore } from '../store/docStore';
import type { CSSProperties } from 'react';
import { ThumbNode } from './Thumbnails';
import { slideBgCss } from '../utils/slideBg';

interface SlideSorterProps {
  /** 切回普通视图。 */
  onBack: () => void;
}

export default function SlideSorter({ onBack }: SlideSorterProps) {
  const slides = useDocStore((s) => s.doc.slides);
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const currentSlideId = useDocStore((s) => s.currentSlideId);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);

  const CARD_W = 260;
  const scale = CARD_W / page.w;
  const cardH = Math.round(page.h * scale);

  const cardStyle: CSSProperties = {
    width: CARD_W,
    height: cardH,
    background: theme.colors.bg,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
  };

  return (
    <div className="ape-sorter" data-sorter="true" role="list" aria-label="幻灯片浏览">
      <div className="ape-sorter-head">
        <span className="ape-sorter-title">幻灯片浏览</span>
        <button type="button" className="sorter-back" data-sorter-back="true" onClick={onBack}>
          返回普通视图
        </button>
      </div>
      <div className="ape-sorter-grid">
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className={'sorter-card' + (slide.id === currentSlideId ? ' sorter-card--on' : '')}
            data-sorter-slide={i}
            role="listitem"
            tabIndex={0}
            onClick={() => {
              setCurrentSlide(slide.id);
              onBack();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setCurrentSlide(slide.id);
                onBack();
              }
            }}
            title={`第 ${i + 1} 页 · ${slide.section ?? ''}`}
          >
            <div className="sorter-card-top">
              <span className="sorter-page-no">{i + 1}</span>
              {slide.section ? <span className="sorter-section">{slide.section}</span> : null}
            </div>
            <div className="sorter-frame" style={{ width: CARD_W, height: cardH }}>
              <div
                className="sorter-stage"
                style={{
                  ...cardStyle,
                  background: slideBgCss(slide, theme),
                }}
              >
                {slide.nodes.map((node) => (
                  <ThumbNode key={node.id} node={node} theme={theme} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
