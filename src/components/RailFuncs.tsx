/**
 * APE3-P1：右侧竖排功能图标栏（APE 365 右侧窄条）。
 *
 * 放在 .ape-rail 的左侧（40px 竖排）：属性 / 动画 / 切换 / 主题 / 帮助。
 * 点击 = 把右侧 .inspector 滚到对应区块（纯滚动，零 Inspector 数据改动）；
 * 帮助 = 打开快捷键一览（复用 App 里 data-shortcut-help-btn 的同一个 state）。
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { IconHelp, IconLayout, IconPresent, IconShapes, IconSliders } from './icons';

export type RailFuncKey = 'props' | 'anim' | 'transition' | 'theme' | 'help';

interface RailFuncsProps {
  /** 帮助：打开快捷键一览（App 的 showShortcutHelp state）。 */
  onHelp: () => void;
}

const ITEMS: ReadonlyArray<{ key: RailFuncKey; label: string; title: string; icon: ReactNode }> = [
  { key: 'props', label: '属性', title: '属性 · 滚动到右侧属性面板顶部', icon: <IconSliders size={18} /> },
  { key: 'anim', label: '动画', title: '动画 · 滚动到「进场动画」', icon: <IconPresent size={18} /> },
  { key: 'transition', label: '切换', title: '切换 · 滚动到「切换效果」', icon: <IconLayout size={18} /> },
  { key: 'theme', label: '主题', title: '主题 · 滚动到「主题色板」', icon: <IconShapes size={18} /> },
  { key: 'help', label: '帮助', title: '帮助 · 快捷键一览 (?)', icon: <IconHelp size={18} /> },
];

/** 各按钮对应的 Inspector 区块标题（文本取自 Inspector 的 .insp-title，只读不改）。 */
const ANCHOR: Record<'anim' | 'transition' | 'theme', string> = {
  anim: '进场动画',
  transition: '切换效果',
  theme: '主题色板',
};

/** 把 .inspector（真正的滚动容器）滚到指定区块。找不到区块就回到顶部。 */
function scrollToSection(key: RailFuncKey): void {
  const inspector = document.querySelector<HTMLElement>('.ape-rail .inspector');
  if (!inspector) return;
  if (key === 'props') {
    inspector.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (key === 'help') return;
  const title = Array.from(inspector.querySelectorAll<HTMLElement>('.insp-title')).find(
    (el) => (el.textContent ?? '').trim() === ANCHOR[key],
  );
  if (!title) {
    // 有选中对象时 Inspector 是「对象态」（没有 主题色板 / 切换效果 / 进场动画 区块）→
    // 先清掉选中，回到页面态再找（下一帧 DOM 才更新）。找不到也只滚回顶部。
    if (key === 'theme' || key === 'transition') {
      try {
        // 动态 import 避免顶层耦合（同样走 store 的公开 action）
        void import('../store/uiStore').then(({ useUiStore }) => {
          useUiStore.getState().select(null);
          window.requestAnimationFrame(() => scrollToSection(key));
        });
      } catch {
        inspector.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    inspector.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const section = title.closest<HTMLElement>('.insp-section') ?? title;
  // 顶部有 32px 的 sticky .insp-head，把目标再往上留一点，标题不会被盖住。
  const top =
    section.getBoundingClientRect().top - inspector.getBoundingClientRect().top + inspector.scrollTop - 32;
  inspector.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

export default function RailFuncs({ onHelp }: RailFuncsProps) {
  const [active, setActive] = useState<RailFuncKey>('props');

  const onClick = (key: RailFuncKey) => {
    setActive(key);
    if (key === 'help') {
      onHelp();
      return;
    }
    scrollToSection(key);
  };

  return (
    <nav className="rail-funcs" aria-label="右侧功能导航" data-rail-funcs="true">
      {ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={item.key === active ? 'rail-func rail-func--on' : 'rail-func'}
          data-rail-func={item.key}
          aria-pressed={item.key === active}
          title={item.title}
          onClick={() => onClick(item.key)}
        >
          {item.icon}
          <span className="rail-func-label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
