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

import { useEffect, useRef, useState } from 'react';
import { TEMPLATES, buildExampleDoc } from '../model/templates';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';

export default function TopBarTemplates() {
  const applyTemplate = useDocStore((state) => state.applyTemplate);
  const replaceDoc = useDocStore((state) => state.replaceDoc);
  const select = useUiStore((state) => state.select);
  const [open, setOpen] = useState(false);
  /** 面板位置（fixed 坐标）：见下方 toggle 的注释 —— 顶栏的 overflow 会裁掉绝对定位的下拉层。 */
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const openMenu = (): void => {
    const el = wrapRef.current;
    if (el !== null) {
      const rect = el.getBoundingClientRect();
      setMenuPos({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) });
    }
    setOpen(true);
  };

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

  /**
   * 完整示例（S13-P3）：**替换整份文档**，不二次确认 —— 撤销能救回来（任务书 4.3）。
   * 文案里已经写明「会替换当前文档」，所以这里不再弹窗打扰。
   */
  const pickExample = () => {
    replaceDoc(buildExampleDoc());
    select(null);
    setOpen(false);
  };

  return (
    <div className="tb-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={open ? 'tb-btn tb-btn--on' : 'tb-btn'}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          openMenu();
        }}
        title="套用内置模板（替换当前页内容，可撤销）"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        模板
      </button>

      {open ? (
        <div
          className="tb-menu"
          role="menu"
          style={
            menuPos === null
              ? { position: 'fixed' }
              : { position: 'fixed', left: menuPos.left, top: menuPos.top }
          }
        >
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

          {/* 与上面三个「替换当前页」的模板分开：这一项会替换整份文档 */}
          <div className="tb-menu-sep" data-template-sep="true" />

          <button
            type="button"
            className="tb-menu-item"
            role="menuitem"
            data-template-id="example"
            onClick={pickExample}
          >
            <span className="tb-menu-name">完整示例（5 页）</span>
            <span className="tb-menu-hint">会替换当前文档 · 可撤销（Ctrl+Z）</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
