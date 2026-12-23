/**
 * v3.20.0：切换效果缩略图预览（Inspector 内 mini 画布）。
 *
 * 只做视觉预览：把当前页节点按比例缩成小色块，套用 SLIDE_TRANSITION_CSS 的对应
 * keyframes（选择器从 .ape-slide 映射到 .trans-mini-slide）。点预览盒或选新切换即重播。
 * 不写文档、不进撤销栈。
 */
import { useEffect, useState } from 'react';
import type { Slide } from '../../model/types';
import { SLIDE_TRANSITION_CSS } from '../../export/styleSheet';

export interface TransitionMiniPreviewProps {
  slide: Slide | undefined;
  page: { w: number; h: number };
  transition: string;
  replayKey: number;
}

const MINI_W = 160;
const MINI_H = 90;
let cssInjected = false;

export default function TransitionMiniPreview({ slide, page, transition, replayKey }: TransitionMiniPreviewProps) {
  const [plays, setPlays] = useState(0);

  useEffect(() => {
    if (cssInjected || document.getElementById('ape-mini-trans-css')) return;
    const style = document.createElement('style');
    style.id = 'ape-mini-trans-css';
    style.textContent = SLIDE_TRANSITION_CSS.replace(/\.ape-slide/g, '.trans-mini-slide');
    document.head.appendChild(style);
    cssInjected = true;
  }, []);

  const sx = MINI_W / Math.max(1, page.w);
  const sy = MINI_H / Math.max(1, page.h);
  const effective = transition === 'none' ? 'fade' : transition;

  return (
    <div
      className="trans-mini-stage"
      data-transition-mini="true"
      title="点击重播切换效果"
      onClick={() => setPlays((v) => v + 1)}
    >
      <div
        key={`${effective}-${replayKey}-${plays}`}
        className="trans-mini-slide ape-transit"
        data-transition={effective}
        data-transition-mini-play={effective}
        style={{ width: MINI_W, height: MINI_H }}
      >
        {(slide?.nodes ?? []).filter((n) => !n.hidden).slice(0, 24).map((n) => (
          <span
            key={n.id}
            className="trans-mini-node"
            style={{
              left: n.box.x * sx,
              top: n.box.y * sy,
              width: Math.max(2, n.box.w * sx),
              height: Math.max(2, n.box.h * sy),
              background: n.type === 'text' ? '#9aa4ad' : n.type === 'shape' ? '#0e7490' : '#cbd5dc',
            }}
          />
        ))}
      </div>
      <span className="trans-mini-label">切换预览 · {effective}</span>
    </div>
  );
}
