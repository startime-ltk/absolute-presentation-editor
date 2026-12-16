/**
 * 顶栏「模板」按钮 + 下拉面板（S9-P2）。
 *
 * 只做三件事：
 * 1. 按钮开合面板；
 * 2. 面板里列三个内置模板（名字 + 一句描述，不做缩略图 —— 任务书 3.3）；
 * 3. 选中模板 → `docStore.applyTemplate()`（替换当前页、走 applyDoc、可撤销），面板自动关闭。
 *
 * 关闭路径照 `canvas/CanvasContextMenu.tsx` 的写法：点面板外面（捕获阶段 pointerdown）或按 Esc。
 * 用 `.tb-menu-wrap` 做「里面」的判定，所以点按钮本身也算「里面」，开合由按钮自己接管。
 */

import { useEffect, useState } from 'react';
import { TEMPLATES } from '../model/templates';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';

export default function TopBarTemplates() {
  const applyTemplate = useDocStore((state) => state.applyTemplate);
  const select = useUiStore((state) => state.select);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' && target.closest('.tb-menu-wrap')) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (id: string) => {
    applyTemplate(id);
    // 整页内容被换掉，旧选择集已经没有意义（撤销也不会自动把选择还回来）。
    select(null);
    setOpen(false);
  };

  return (
    <div className="tb-menu-wrap">
      <button
        type="button"
        className={open ? 'tb-btn tb-btn--on' : 'tb-btn'}
        onClick={() => setOpen((value) => !value)}
        title="套用内置模板（替换当前页内容，可撤销）"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        模板
      </button>

      {open ? (
        <div className="tb-menu" role="menu">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="tb-menu-item"
              role="menuitem"
              data-template-id={tpl.id}
              onClick={() => pick(tpl.id)}
            >
              <span className="tb-menu-name">{tpl.name}</span>
              <span className="tb-menu-hint">{tpl.thumbHint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
