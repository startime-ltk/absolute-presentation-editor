/**
 * v3.10.3：顶栏「文件菜单」按钮 + 下拉（以前这个按钮是个没有 onClick 的空壳）。
 *
 * 菜单复用 .tb-menu 的样式（与其它下拉一致），fixed 定位避免被顶栏 overflow 裁掉。
 * 点外面 / Esc 关闭；每个条目点击后执行并关闭。
 */
import { useEffect, useRef, useState } from 'react';
import { IconMenu } from './icons';

export interface FileMenuProps {
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onImportPptx: () => void;
  onExportPptx: () => void;
  onExportHtml: () => void;
  onExportStatic: () => void;
  onExportPdf?: () => void;
  onExportImages?: () => void;
  /** v3.26.6：导出长图（桌面壳）。 */
  onExportLongImage?: () => void;
  /** v3.26.8：导出 Word（.docx）。 */
  onExportDocx?: () => void;
  /** v3.26.10：导出 GIF / 视频 / OFD。 */
  onExportGif?: () => void;
  onExportVideo?: () => void;
  onExportOfd?: () => void;
  onPrint: () => void;
  onShortcutHelp?: () => void;
}

export default function FileMenu(props: FileMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('.file-menu-wrap')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    const el = wrapRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({ left: Math.round(r.left), top: Math.round(r.bottom + 4) });
    }
    setOpen(true);
  };

  const pick = (fn: () => void) => () => { setOpen(false); fn(); };

  const items: Array<{ k: string; label: string; hint?: string; fn: () => void }> = [
    { k: 'new', label: '新建', hint: 'Ctrl+N', fn: props.onNew },
    { k: 'open', label: '打开…', hint: 'Ctrl+O', fn: props.onOpen },
    { k: 'save', label: '保存', hint: 'Ctrl+S', fn: props.onSave },
    { k: 'save-as', label: '另存为…', hint: 'Ctrl+Shift+S', fn: props.onSaveAs },
    { k: 'import-pptx', label: '导入 PPTX', fn: props.onImportPptx },
    { k: 'export-pptx', label: '导出 PPTX', fn: props.onExportPptx },
    { k: 'export-html', label: '导出 HTML', fn: props.onExportHtml },
    { k: 'export-static', label: '导出静态版', fn: props.onExportStatic },
  ];
  if (props.onExportPdf) items.push({ k: 'export-pdf', label: '导出 PDF（一键）', fn: props.onExportPdf });
  if (props.onExportDocx) items.push({ k: 'export-docx', label: '导出 Word（.docx）', fn: props.onExportDocx });
  if (props.onExportGif) items.push({ k: 'export-gif', label: '导出 GIF 动图', fn: props.onExportGif });
  if (props.onExportVideo) items.push({ k: 'export-video', label: '导出视频（WebM）', fn: props.onExportVideo });
  if (props.onExportOfd) items.push({ k: 'export-ofd', label: '导出 OFD（.ofd）', fn: props.onExportOfd });
  if (props.onExportImages) items.push({ k: 'export-images', label: '导出图片集（每页 PNG）', fn: props.onExportImages });
  if (props.onExportLongImage) items.push({ k: 'export-long-image', label: '导出长图（全部页拼一张 PNG）', fn: props.onExportLongImage });
  items.push({ k: 'print', label: '打印 / 导出 PDF', fn: props.onPrint });
  if (props.onShortcutHelp) items.push({ k: 'shortcut', label: '快捷键一览', hint: '?', fn: props.onShortcutHelp });

  return (
    <div className="tb-menu-wrap file-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={open ? 'ape-tabbar-menu ape-tabbar-menu--on' : 'ape-tabbar-menu'}
        title="文件菜单"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="文件菜单"
        data-file-menu-trigger="true"
        onClick={toggle}
      >
        <IconMenu size={16} />
      </button>
      {open ? (
        <div
          className="tb-menu file-menu"
          role="menu"
          data-file-menu="true"
          style={pos ? { position: 'fixed', left: pos.left, top: pos.top, minWidth: 190 } : { position: 'fixed' }}
        >
          {items.map((it) => (
            <button
              key={it.k}
              type="button"
              role="menuitem"
              className="tb-menu-item"
              data-file-menu-item={it.k}
              onClick={pick(it.fn)}
            >
              <span className="tb-menu-name">{it.label}</span>
              {it.hint ? <span className="tb-menu-hint">{it.hint}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
