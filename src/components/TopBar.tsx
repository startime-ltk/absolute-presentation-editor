import { useRef, useState } from 'react';
import { useDocStore } from '../store/docStore';
import { ZOOM_STEPS, useUiStore } from '../store/uiStore';
import { DEFAULT_TABLE_COL_W, DEFAULT_TABLE_ROW_H } from '../model/factory';
import { centeredBox, fileToDataUrl } from '../utils/image';
import { exportFileName, renderDocHTML } from '../export/renderHTML';

const TEXT_W = 420;
const TEXT_H = 120;
const SHAPE_W = 320;
const SHAPE_H = 200;
const LINE_W = 360;
const LINE_H = 24;

/** 插入表格的默认规格（任务书 B1：3×3、列宽均分、行高 40）。 */
const TABLE_ROWS = 3;
const TABLE_COLS = 3;
const TABLE_W = TABLE_COLS * DEFAULT_TABLE_COL_W;
const TABLE_H = TABLE_ROWS * DEFAULT_TABLE_ROW_H;

const EPS = 1e-4;

export interface TopBarProps {
  /** 打开编辑器内放映层（App 持有放映层与 F5 快捷键）。 */
  onPresent: () => void;
}

export default function TopBar({ onPresent }: TopBarProps) {
  const page = useDocStore((s) => s.doc.page);
  const title = useDocStore((s) => s.doc.meta.title);
  const addText = useDocStore((s) => s.addText);
  const addShape = useDocStore((s) => s.addShape);
  const addImage = useDocStore((s) => s.addImage);
  const addLine = useDocStore((s) => s.addLine);
  const addTable = useDocStore((s) => s.addTable);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  // 选择器返回布尔值：只有「能不能撤销 / 重做」真的翻面时才重渲染本组件。
  const undoable = useDocStore((s) => s.canUndo());
  const redoable = useDocStore((s) => s.canRedo());

  const zoom = useUiStore((s) => s.zoom);
  const setZoom = useUiStore((s) => s.setZoom);
  const showJson = useUiStore((s) => s.showJson);
  const toggleJson = useUiStore((s) => s.toggleJson);
  const select = useUiStore((s) => s.select);
  const startEdit = useUiStore((s) => s.startEdit);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const insertText = () => {
    const id = addText({
      x: (page.w - TEXT_W) / 2,
      y: (page.h - TEXT_H) / 2,
      w: TEXT_W,
      h: TEXT_H,
    });
    if (id) {
      select(id);
      // 插入后直接进入编辑态：PowerPoint 的习惯，省掉「还要再双击一次」的困惑。
      startEdit(id);
    }
  };

  const insertShape = () => {
    const id = addShape({
      x: (page.w - SHAPE_W) / 2,
      y: (page.h - SHAPE_H) / 2,
      w: SHAPE_W,
      h: SHAPE_H,
    });
    if (id) select(id);
  };

  const insertLine = () => {
    const id = addLine({
      x: Math.round((page.w - LINE_W) / 2),
      y: Math.round((page.h - LINE_H) / 2),
      w: LINE_W,
      h: LINE_H,
    });
    if (id) select(id);
  };

  const pickImage = () => fileRef.current?.click();

  const insertTable = () => {
    const id = addTable(
      {
        x: Math.round((page.w - TABLE_W) / 2),
        y: Math.round((page.h - TABLE_H) / 2),
        w: TABLE_W,
        h: TABLE_H,
      },
      TABLE_ROWS,
      TABLE_COLS,
    );
    if (id) select(id);
  };

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // 允许连续选同一个文件
    if (!file) return;
    setBusy(true);
    try {
      const img = await fileToDataUrl(file);
      const box = centeredBox(img.w, img.h, page.w, page.h);
      const id = addImage(box, img.src);
      if (id) select(id);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '图片导入失败');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 导出单文件 HTML。
   *
   * 只读操作：从 store 里取当前文档的快照，交给纯函数 renderDocHTML 生成字符串，
   * 再用 Blob + 临时 <a download> 落盘 —— 不写 store、不改文档、不动撤销栈。
   * 用 getState() 而不是订阅 doc：否则每敲一个字都会让顶栏重渲染一次。
   */
  const onExport = () => {
    const doc = useDocStore.getState().doc;
    const html = renderDocHTML(doc);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(doc);
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // 立刻 revoke 会让部分浏览器的下载中断，给足时间再回收。
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const zoomInStep = ZOOM_STEPS.find((s) => s > zoom + EPS);
  const zoomOutStep = ZOOM_STEPS.slice()
    .reverse()
    .find((s) => s < zoom - EPS);

  const zoomIn = () => {
    if (zoomInStep !== undefined) setZoom(zoomInStep);
  };

  const zoomOut = () => {
    if (zoomOutStep !== undefined) setZoom(zoomOutStep);
  };

  return (
    <header className="ape-topbar">
      <div className="tb-group">
        <button type="button" className="tb-btn" onClick={insertText}>
          插入文本
        </button>
        <button type="button" className="tb-btn" onClick={insertShape}>
          插入矩形
        </button>
        <button type="button" className="tb-btn" onClick={insertLine}>
          插入线条
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={pickImage}
          disabled={busy}
          title="从本地选一张图片"
        >
          {busy ? '处理中…' : '插入图片'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          style={{ display: 'none' }}
          onChange={onFile}
        />
        <button type="button" className="tb-btn" onClick={insertTable} title="插入 3 × 3 表格">
          插入表格
        </button>
      </div>

      <span className="tb-sep" />

      <div className="tb-group">
        <button
          type="button"
          className="tb-btn"
          onClick={undo}
          disabled={!undoable}
          title="撤销 (Ctrl+Z)"
        >
          撤销
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={redo}
          disabled={!redoable}
          title="重做 (Ctrl+Shift+Z)"
        >
          重做
        </button>
      </div>

      <span className="tb-sep" />

      <div className="tb-zoom">
        <button
          type="button"
          className="tb-zoom-btn"
          onClick={zoomOut}
          disabled={zoomOutStep === undefined}
          title="缩小"
        >
          −
        </button>
        <button type="button" className="tb-zoom-pct" onClick={() => setZoom(1)} title="重置为 100%">
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="tb-zoom-btn"
          onClick={zoomIn}
          disabled={zoomInStep === undefined}
          title="放大"
        >
          +
        </button>
      </div>

      <span className="tb-sep" />

      <div className="tb-group">
        <button type="button" className="tb-btn" onClick={onExport} title="导出单文件 HTML（双击即可放映）">
          导出
        </button>
        <button type="button" className="tb-btn" onClick={onPresent} title="放映 (F5)">
          放映
        </button>
      </div>

      <span className="tb-sep" />

      <button
        type="button"
        className={showJson ? 'tb-btn tb-btn--on' : 'tb-btn'}
        onClick={toggleJson}
        title="切换 JSON 面板"
      >
        JSON
      </button>

      <div className="tb-title" title={title}>
        {title}
      </div>
    </header>
  );
}
