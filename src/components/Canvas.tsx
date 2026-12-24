/**
 * 画布：滚动区 + 白色页面 + 缩放层 + 节点渲染 + 交互拼装。
 *
 * 本文件只负责「外观 + 把 hook 拼起来」（S8-A 拆分，任务书 2.2）：
 * - 指针三态（移动 / 缩放 / 框选）在 `canvas/useCanvasPointer.ts`
 * - 键盘（方向键 / Delete / Ctrl+G）在 `canvas/useCanvasKeyboard.ts`
 * - 右键菜单在 `canvas/CanvasContextMenu.tsx`
 * - `resizeBox` 纯函数在 `model/resize.ts`
 *
 * 吸附参考线（S9-P1）就在这里画：数据来自 useCanvasPointer 的 guides（文档坐标），
 * 线宽 / 虚线节奏按 1/zoom 反算，松手立刻消失。
 *
 * 三条硬规则（与项目方案一致）：
 * 1. 拖拽期间绝不写 store。临时位移放在 useRef，pointerup 才一次性 moveMany()。
 * 2. 所有指针坐标都经 toModel(clientX, clientY) 换算回文档坐标，缩放不影响命中判定。
 * 3. 命中优先级：手柄 > 节点 > 画布（实现在 useCanvasPointer 的第一个分支）。
 */

import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { ID } from '../model/types';
import { slideBgCss } from '../utils/slideBg';
import { captureStyle } from '../model/ops';
import { selectCurrentSlide, useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import NodeView, { resolveColor } from './NodeView';
import EmptyState from './EmptyState';
import CanvasMinimap from './CanvasMinimap';
import TextEditor from './TextEditor';
import TableCellEditor, { setCellFocus, useCellFocus } from './TableCellEditor';
import CanvasContextMenu from './canvas/CanvasContextMenu';
import type { ContextMenuState } from './canvas/CanvasContextMenu';
import { nodeIdFromEvent, promoteToTop, useCanvasPointer } from './canvas/useCanvasPointer';
import { useCanvasKeyboard } from './canvas/useCanvasKeyboard';
import { getCellSelection, setCellSelection, useCellSelection } from './inspector/CellRangeBar';
import {
  MASTER_WATERMARK_BOX_STYLE,
  masterFooterStyle,
  masterPageNumberStyle,
  masterWatermarkTextStyle,
} from '../export/styleSheet';

export default function Canvas() {
  const doc = useDocStore((state) => state.doc);
  const slide = useDocStore(selectCurrentSlide);

  const selectedIds = useUiStore((state) => state.selectedIds);
  const editingId = useUiStore((state) => state.editingId);
  const zoom = useUiStore((state) => state.zoom);
  const autoFit = useUiStore((state) => state.autoFit);
  const setZoom = useUiStore((state) => state.setZoom);
  const select = useUiStore((state) => state.select);
  const startEdit = useUiStore((state) => state.startEdit);
  const stopEdit = useUiStore((state) => state.stopEdit);
  /** GAP2-P3：网格是纯视图状态，不进 docStore、不导出。 */
  const showGrid = useUiStore((state) => state.showGrid);
  /** GAP2B-P1：标尺是纯视图状态，与网格独立，不进 docStore、不导出。 */
  const showRuler = useUiStore((state) => state.showRuler);
  /** GAP2-P2：格式刷模式与已取的源样式。 */
  const formatPainter = useUiStore((state) => state.formatPainter);
  const formatStyle = useUiStore((state) => state.formatStyle);
  const setFormatStyle = useUiStore((state) => state.setFormatStyle);
  const exitFormatPainter = useUiStore((state) => state.exitFormatPainter);
  const applyFormat = useDocStore((state) => state.applyFormat);
  /** 当前格（正在编辑 or 刚编辑过；模块级外部 store，见 TableCellEditor.tsx）。 */
  const cellFocus = useCellFocus();

  const pointer = useCanvasPointer();
  useCanvasKeyboard();
  /** 单元格选区（模块级外部 store）：表格节点渲染选区高亮用。 */
  const cellSelection = useCellSelection();

  /** 右键菜单：坐标是视口坐标（position: fixed）。 */
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  /**
   * GAP2-P2：格式刷激活时接管 pointerdown。
   * 第一次点节点 = 取源样式（不改选区、不进撤销栈）；第二次点节点 = 刷目标（走 applyDoc），
   * 刷完自动退出。点到空白处仍走原来的画布逻辑，让用户可以取消。
   */
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!formatPainter) {
      pointer.onPointerDown(event);
      return;
    }
    const id = promoteToTop(nodeIdFromEvent(event.target), nodes);
    if (id === null) {
      pointer.onPointerDown(event);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (formatStyle === null) {
      const node = nodes.find((n) => n.id === id);
      const snap = node ? captureStyle(node) : null;
      if (snap !== null) setFormatStyle(snap);
      else exitFormatPainter();
      return;
    }
    applyFormat(id, formatStyle);
    exitFormatPainter();
  };

  /** 格式刷模式下 Esc 退出（与右键菜单 / 文本编辑的 Esc 互不干扰）。 */
  useEffect(() => {
    if (!formatPainter) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exitFormatPainter();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [formatPainter, exitFormatPainter]);

  const nodes = slide ? slide.nodes : [];
  const theme = doc.theme;
  const page = doc.page;
  const z = zoom > 0 ? zoom : 1;

  /**
   * GAP1F：文档级母版叠层（页脚 / 页码 / 水印）。样式常量与导出共用 styleSheet 的同一份，
   * 颜色口径也一致（resolveColor + 主题）。它们不是 Node：不带 data-node-id、
   * pointer-events:none，不进选中集、不参与拖拽与命中测试（仅作视觉叠加）。
   */
  const master = doc.master;
  const masterMuted = resolveColor(theme.colors.muted, theme);
  const masterText = resolveColor(theme.colors.text, theme);
  const masterSlideIndex = doc.slides.findIndex((s) => s.id === slide?.id);
  const masterSlideNo = masterSlideIndex >= 0 ? masterSlideIndex + 1 : 1;
  const masterSlideTotal = doc.slides.length;
  // v3.26.0：母版页码的起始编号 + 格式（与 renderHTML 同口径）
  const masterPageLabel = (() => {
    const pn = (master?.pageNumberStart ?? 1) + (masterSlideNo - 1);
    const fmt = master?.pageNumberFormat ?? 'numberTotal';
    return fmt === 'number' ? `${pn}` : fmt === 'pageOf' ? `第 ${pn} 页 / 共 ${masterSlideTotal} 页` : `${pn} / ${masterSlideTotal}`;
  })();
  const masterDateText = master?.dateAuto
    ? new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
    : (master?.dateText ?? '');

  /**
   * GAP2B-P1：标尺常量与刻度。刻度值是**逻辑坐标**（1280×720），每 100px 一格；
   * 渲染位置乘 z，所以视觉上永远贴着缩放后的画布边缘，文字却保持可读。
   * 纯 DOM 覆盖层：不写文档、不导出、不影响命中测试（pointerEvents:none）。
   */
  const RULER_SIZE = 22;
  const rulerXTicks: number[] = [];
  for (let v = 0; v <= page.w; v += 100) rulerXTicks.push(v);
  const rulerYTicks: number[] = [];
  for (let v = 0; v <= page.h; v += 100) rulerYTicks.push(v);

  const findNode = useCallback(
    (id: ID | null) => (id === null ? undefined : nodes.find((node) => node.id === id)),
    [nodes],
  );

  /**
   * 编辑态兜底：被编辑的节点已经不在当前页（删除、换页、重置文档）时，
   * 把 uiStore 的编辑态与单元格编辑一起清掉。
   * 否则 editingId 会一直非空，键盘处理（方向键 / 删除）会被永久挡住。
   */
  useEffect(() => {
    if (editingId === null) return;
    if (nodes.some((node) => node.id === editingId)) return;
    stopEdit();
    setCellFocus(null);
  }, [editingId, nodes, stopEdit]);

  /**
   * 单元格选区的兜底清理：选区指向的表格已经不在当前页、或已经不在选中集里
   * （换页 / 删除 / 框选到别处 / 撤销后节点消失），就把选区清掉。
   * 少了这一条，面板会对着一个不存在的表格显示「当前格」。
   */
  useEffect(() => {
    const selection = getCellSelection();
    if (selection === null) return;
    const alive = nodes.some((node) => node.id === selection.nodeId);
    if (!alive || !selectedIds.includes(selection.nodeId)) setCellSelection(null);
  }, [nodes, selectedIds]);

  /**
   * v3.8 自动适应：监听画布区尺寸，把当前页等比缩放完整放进可视区并居中。
   * 只在 autoFit 开启时生效；手动缩放（slider / +/-）会关掉 autoFit。
   * ResizeObserver 观察的 host 尺寸不受内容影响（overflow hidden + flex），不会自激循环。
   */
  useEffect(() => {
    if (!autoFit) return;
    const host = document.querySelector<HTMLElement>('.canvas-scroll');
    if (!host) return;
    const fit = () => {
      const ruler = showRuler ? RULER_SIZE : 0;
      const availW = host.clientWidth - ruler - 64;
      const availH = host.clientHeight - ruler - 64;
      if (availW <= 0 || availH <= 0) return;
      const raw = Math.min(availW / doc.page.w, availH / doc.page.h);
      const clamped = Math.max(0.1, Math.min(4, raw));
      const snapped = Math.round(clamped * 20) / 20; // 对齐 5% 刻度
      setZoom(snapped);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    return () => ro.disconnect();
  }, [autoFit, doc.page.w, doc.page.h, showRuler, setZoom]);

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target && target.closest('[data-text-editor="true"]')) return;
    if (target && target.closest('[data-cell-editor="true"]')) return;
    // 原生 dblclick 只作为兜底路径（主路径是 pointerdown 里的自判）。
    // 组合内的子元素同样提升到组合：组合没有「进入组内编辑」这回事。
    const id = promoteToTop(nodeIdFromEvent(event.target), nodes);
    const node = findNode(id);
    if (node && node.type === 'text') startEdit(node.id);
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const id = promoteToTop(nodeIdFromEvent(event.target), nodes);
    if (id === null) {
      setMenu(null);
      return;
    }
    event.preventDefault();
    if (!selectedIds.includes(id)) select(id);
    setMenu({ x: event.clientX, y: event.clientY, id });
  };

  const editingNode = editingId === null ? undefined : nodes.find((node) => node.id === editingId);

  // 单元格编辑层：只有「当前格」确实还属于这张表时才渲染，避免刷新 / 删除后残留幽灵输入框。
  const cellNode = cellFocus === null ? undefined : nodes.find((node) => node.id === cellFocus.nodeId);
  const editingTable =
    cellNode && cellNode.type === 'table' && cellFocus !== null && cellFocus.editing ? cellNode : undefined;

  const pageBackground = slideBgCss(slide, theme);

  const scrollStyle: CSSProperties = {
    position: 'relative',
    flex: '1 1 auto',
    minWidth: 0,
    minHeight: 0,
    // v3.8：autoFit 时页面等比完整露出、无滚动条；手动缩放时恢复可滚动。
    overflow: autoFit ? 'hidden' : 'auto',
    background: '#e9e7e2',
    display: autoFit ? 'flex' : 'block',
    alignItems: autoFit ? 'center' : undefined,
    justifyContent: autoFit ? 'center' : undefined,
    // 标尺挂在页面外侧（负偏移）；开标尺时留出 22px 内边距，否则左侧刻度会被滚动容器裁掉。
    // 关标尺时不加 padding —— DOM 与坐标都和 GAP2 之前逐像素一致。
    paddingLeft: showRuler ? RULER_SIZE : 0,
    paddingTop: showRuler ? RULER_SIZE : 0,
  };

  const pageStyle: CSSProperties = {
    position: 'relative',
    // v3.4.1：布局盒尺寸 = 文档尺寸 × zoom。
    // 之前布局盒固定 page.w×page.h，缩放靠内层 canvas-layer 的 transform（不改变布局盒），
    // 导致 margin:auto 基于未缩放的 1280px 宽计算 → 页面贴左、小缩放时也不居中。
    // 让布局盒跟着缩放变，margin:auto 就能在任意缩放下正确居中；
    // 命中测试不受影响（toModel 用的是 layerRef 的包围盒，layer 内部坐标仍是文档坐标）。
    width: page.w * z,
    height: page.h * z,
    boxSizing: 'border-box',
    // v3.8：autoFit 时父容器 flex 居中，去掉 margin 避免额外 32px 破坏垂直居中；
    // 手动缩放时保留原 margin:32px auto（ZF-2/3 断言依赖）。
    margin: autoFit ? 0 : '32px auto',
    flex: autoFit ? '0 0 auto' : undefined,
    background: pageBackground,
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.16)',
    userSelect: 'none',
    touchAction: 'none',
    cursor: formatPainter ? 'crosshair' : undefined,
  };

  const layerStyle: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: page.w,
    height: page.h,
    transform: `scale(${z})`,
    transformOrigin: '0 0',
  };

  const overlayZ = nodes.length + 1;
  const marqueeBox = pointer.marqueeBox;

  return (
    <div className="canvas-scroll" style={scrollStyle}>
      <div
        className={showGrid ? 'canvas-page canvas-page--grid' : 'canvas-page'}
        ref={pointer.pageRef}
        style={pageStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={pointer.onPointerMove}
        onPointerUp={pointer.onPointerUp}
        onPointerCancel={pointer.onPointerCancel}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
      >
        {showRuler ? (
          <>
            <div
              className="ape-ruler ape-ruler--h"
              data-ruler="h"
              style={{
                position: 'absolute',
                left: 0,
                top: -RULER_SIZE,
                width: page.w * z,
                height: RULER_SIZE,
                zIndex: overlayZ + 5,
              }}
            >
              {rulerXTicks.map((v) => (
                <div
                  key={v}
                  className="ape-ruler-tick--h"
                  data-ruler-tick="h"
                  data-ruler-value={v}
                  style={{ left: v * z }}
                >
                  <span>{v}</span>
                </div>
              ))}
            </div>
            <div
              className="ape-ruler ape-ruler--v"
              data-ruler="v"
              style={{
                position: 'absolute',
                left: -RULER_SIZE,
                top: 0,
                width: RULER_SIZE,
                height: page.h * z,
                zIndex: overlayZ + 5,
              }}
            >
              {rulerYTicks.map((v) => (
                <div
                  key={v}
                  className="ape-ruler-tick--v"
                  data-ruler-tick="v"
                  data-ruler-value={v}
                  style={{ top: v * z }}
                >
                  <span>{v}</span>
                </div>
              ))}
            </div>
            <div
              className="ape-ruler ape-ruler--corner"
              data-ruler="corner"
              style={{
                position: 'absolute',
                left: -RULER_SIZE,
                top: -RULER_SIZE,
                width: RULER_SIZE,
                height: RULER_SIZE,
                zIndex: overlayZ + 6,
              }}
            />
          </>
        ) : null}
        {/* 空文档引导：纯视觉覆盖层（pointer-events:none、无 data-*），在节点之下、canvas-layer 之前。
            一旦有任何节点即不再渲染，不干扰选中 / 拖拽 / 命中测试。 */}
        {nodes.length === 0 ? <EmptyState /> : null}
        <div className="canvas-layer" ref={pointer.layerRef} style={layerStyle}>
          {showGrid ? (
            <div
              className="canvas-grid"
              data-grid="true"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: page.w,
                height: page.h,
                // 逻辑坐标 40px 间距；这一层.scale(z)，所以缩放时网格跟着一起缩放。
                // 纯 DOM 背景：不写文档、不导出、不影响「同一文件任何环境看起来一样」。
                backgroundImage:
                  'repeating-linear-gradient(to right, rgba(120,116,108,0.18) 0 1px, transparent 1px 40px), ' +
                  'repeating-linear-gradient(to bottom, rgba(120,116,108,0.18) 0 1px, transparent 1px 40px)',
                pointerEvents: 'none',
                zIndex: 0,
              }}
            />
          ) : null}

          {/* GAP1F：母版水印（不是 Node，pointer-events:none，处在节点之下）。 */}
          {master && master.watermark ? (
            <div data-master-el="watermark" style={MASTER_WATERMARK_BOX_STYLE}>
              <span data-master-el="watermark-text" style={masterWatermarkTextStyle(masterText)}>
                {master.watermark}
              </span>
            </div>
          ) : null}

          {nodes.map((node, index) =>
            node.hidden ? null : (
              <NodeView
                key={node.id}
                node={node}
                theme={theme}
                zoom={z}
              index={index}
              selected={selectedIds.includes(node.id)}
              editing={editingId === node.id}
              offset={pointer.offsets.find((item) => item.id === node.id) ?? null}
              override={node.id === pointer.resizingId ? pointer.resizePreview : null}
              cellRange={
                cellSelection !== null && cellSelection.nodeId === node.id
                  ? { anchor: cellSelection.anchor, focus: cellSelection.focus }
                  : null
              }
            />
          ))}

          {/* GAP1F：母版页眉 / 页脚 / 页码 / 日期（不是 Node，pointer-events:none，永远在最上层可见）。 */}
          {master && master.header ? (
            <div data-master-el="header" style={{ position: 'absolute', left: 0, right: 0, top: 14, textAlign: 'center', fontSize: 12, color: masterMuted, pointerEvents: 'none', zIndex: overlayZ + 2 }}>
              {master.header}
            </div>
          ) : null}
          {master && masterDateText ? (
            <div data-master-el="date" style={{ position: 'absolute', right: 24, top: 14, fontSize: 12, color: masterMuted, pointerEvents: 'none', zIndex: overlayZ + 2 }}>
              {masterDateText}
            </div>
          ) : null}
          {master && master.footer ? (
            <div data-master-el="footer" style={masterFooterStyle(masterMuted)}>
              {master.footer}
            </div>
          ) : null}
          {master && master.pageNumber ? (
            <div data-master-el="page-number" style={masterPageNumberStyle(masterMuted)}>
              {masterPageLabel}
            </div>
          ) : null}

          {marqueeBox ? (
            <div
              style={{
                position: 'absolute',
                left: marqueeBox.x,
                top: marqueeBox.y,
                width: marqueeBox.w,
                height: marqueeBox.h,
                boxSizing: 'border-box',
                border: `${1 / z}px dashed ${theme.colors.accent}`,
                background: 'rgba(0, 0, 0, 0.06)',
                pointerEvents: 'none',
                zIndex: overlayZ + 1,
              }}
            />
          ) : null}

          {pointer.guides.map((guide, index) => {
            // 参考线粗细与虚线节奏都按 1/zoom 反算：它们处在 scale(z) 的层里，
            // 不反算的话放大到 200% 就成了一条 2px 粗带、缩到 50% 又细到看不见（任务书 2.4）。
            const thickness = 1 / z;
            const dash = 5 / z;
            const gap = 4 / z;
            const vertical = guide.axis === 'x';
            const accent = theme.colors.accent;
            return (
              <div
                key={`${guide.axis}-${guide.kind}-${index}`}
                data-snap-guide={guide.axis}
                data-snap-kind={guide.kind}
                style={{
                  position: 'absolute',
                  // 线中心压在吸附坐标上（而不是左边缘对齐），视觉上才是「对齐到这条线」。
                  left: vertical ? guide.at - thickness / 2 : guide.from,
                  top: vertical ? guide.from : guide.at - thickness / 2,
                  width: vertical ? thickness : guide.to - guide.from,
                  height: vertical ? guide.to - guide.from : thickness,
                  // 不用 border 画线：CSS 的 border-width 会被取整到整像素（PROGRESS 坑 24），
                  // 200% 下 1/zoom = 0.5px 用 border 会直接画不出来。
                  backgroundImage: vertical
                    ? `repeating-linear-gradient(to bottom, ${accent} 0 ${dash}px, transparent ${dash}px ${dash + gap}px)`
                    : `repeating-linear-gradient(to right, ${accent} 0 ${dash}px, transparent ${dash}px ${dash + gap}px)`,
                  pointerEvents: 'none',
                  zIndex: overlayZ + 2,
                }}
              />
            );
          })}

          {pointer.gaps.map((mark, index) => {
            // 等距虚线：与参考线同一套画法（细虚线 + 按 1/zoom 反算），但更淡（opacity .55），
            // 用来示意「这两段一样长」。data-snap-gap 供验收定位。
            const thickness = 1 / z;
            const dash = 5 / z;
            const gapLen = 4 / z;
            const vertical = mark.axis === 'y';
            const accent = theme.colors.accent;
            const len = Math.max(mark.to - mark.from, 1);
            return (
              <div
                key={`gap-${mark.axis}-${index}`}
                data-snap-gap={mark.axis}
                style={{
                  position: 'absolute',
                  left: vertical ? mark.at - thickness / 2 : mark.from,
                  top: vertical ? mark.from : mark.at - thickness / 2,
                  width: vertical ? thickness : len,
                  height: vertical ? len : thickness,
                  backgroundImage: vertical
                    ? `repeating-linear-gradient(to bottom, ${accent} 0 ${dash}px, transparent ${dash}px ${dash + gapLen}px)`
                    : `repeating-linear-gradient(to right, ${accent} 0 ${dash}px, transparent ${dash}px ${dash + gapLen}px)`,
                  opacity: 0.55,
                  pointerEvents: 'none',
                  zIndex: overlayZ + 2,
                }}
              />
            );
          })}

          {editingNode && editingNode.type === 'text' ? (
            <div
              style={{
                position: 'absolute',
                left: editingNode.box.x,
                top: editingNode.box.y,
                width: editingNode.box.w,
                height: editingNode.box.h,
                zIndex: overlayZ,
              }}
            >
              <TextEditor key={editingNode.id} node={editingNode} theme={theme} />
            </div>
          ) : null}

          {editingTable && cellFocus !== null ? (
            <div
              style={{
                position: 'absolute',
                left: editingTable.box.x,
                top: editingTable.box.y,
                width: editingTable.box.w,
                height: editingTable.box.h,
                zIndex: overlayZ,
                pointerEvents: 'none',
              }}
            >
              <TableCellEditor
                key={`${editingTable.id}#${cellFocus.index}`}
                node={editingTable}
                index={cellFocus.index}
                theme={theme}
                zoom={z}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* 鹰眼导航图：放大后画布超出视口时显示整页缩略图 + 视口框 */}
      <CanvasMinimap />

      <CanvasContextMenu menu={menu} onClose={closeMenu} />
    </div>
  );
}
