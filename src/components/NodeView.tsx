/**
 * 节点渲染：把 model 层的六种节点画成 DOM。
 *
 * 约定：
 * - 只读 model，不写 store。选择 / 拖拽 / 编辑这些交互全部由 Canvas 负责，
 *   本文件只接受「是否选中」「是否编辑中」「临时位移」这类渲染参数。
 * - 根元素必须带 data-node-id，Canvas 用 closest('[data-node-id]') 做命中测试。
 * - 选中环、8 个手柄、旋转点的尺寸一律按 1 / zoom 反算，
 *   因为它们处在 scale(zoom) 的 .canvas-layer 里，只有反算才能保证任意缩放下视觉粗细恒定。
 * - S7：8 个手柄可拖了。但**拖拽逻辑不在本文件**：这里只负责给每个手柄挂 `data-handle`
 *   并把 pointerEvents 打开，真正的缩放分支在 Canvas 的 handlePointerDown / handlePointerMove
 *   （命中优先级 手柄 > 节点 > 画布）。旋转点仍然只画不实现。
 * - 组合不渲染手柄：组合的 box 是子节点包围盒、只读，给个拖不动的手柄等于骗用户。
 */

import type { CSSProperties } from 'react';
import type {
  Box,
  ImageNode,
  LineNode,
  Node,
  ShapeNode,
  TableNode,
  TextNode,
  TextRun,
  Theme,
} from '../model/types';
import { DEFAULT_THEME } from '../model/factory';

// ─────────────────────────────────────────────────────────────────────────────
// 颜色与文本工具
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 颜色解析：`@text` 这类以 @ 开头的值去 theme.colors 里取，其余当普通 CSS 色值用。
 * 主题里没有的键回退到 text 色，保证永远返回一个可用色值。
 */
export const resolveColor = (value: string, theme: Theme): string => {
  if (typeof value !== 'string' || value.length === 0) return theme.colors.text;
  if (value.charAt(0) !== '@') return value;
  const key = value.slice(1);
  const palette = theme.colors as unknown as Record<string, string | undefined>;
  const hit = palette[key];
  return typeof hit === 'string' && hit.length > 0 ? hit : theme.colors.text;
};

/** 把 runs 拼成纯文本（编辑态初始化、导出、比较都用它）。 */
export const runsToText = (runs: TextRun[]): string => runs.map((run) => run.t).join('');

/** valign → flex 主轴对齐。文本展示、文本编辑、表格单元格三处共用。 */
export const valignToFlex = (valign: TextNode['style']['valign']): CSSProperties['justifyContent'] => {
  if (valign === 'middle') return 'center';
  if (valign === 'bottom') return 'flex-end';
  return 'flex-start';
};

/** 水平对齐 → flex 交叉轴对齐（表格单元格用）。 */
export const alignToFlex = (align: 'left' | 'center' | 'right'): CSSProperties['alignItems'] => {
  if (align === 'center') return 'center';
  if (align === 'right') return 'flex-end';
  return 'flex-start';
};

/**
 * 文本盒样式：展示态与编辑态共用，保证进入 / 退出编辑时光标位置、行高、字重不跳动。
 * 只放「排版」属性，不含尺寸与定位——尺寸与定位属于节点根元素。
 */
export const textBoxStyle = (node: TextNode, theme: Theme = DEFAULT_THEME): CSSProperties => {
  const style = node.style;
  return {
    fontSize: style.size,
    lineHeight: style.lineHeight,
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    color: resolveColor(style.color, theme),
    textAlign: style.align,
    letterSpacing: 0,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    boxSizing: 'border-box',
    margin: 0,
    padding: 0,
    border: 'none',
    overflow: 'hidden',
  };
};

const runStyle = (run: TextRun, theme: Theme): CSSProperties => {
  const style: CSSProperties = {};
  if (run.b) style.fontWeight = 700;
  if (run.i) style.fontStyle = 'italic';
  if (run.color) style.color = resolveColor(run.color, theme);
  return style;
};

// ─────────────────────────────────────────────────────────────────────────────
// 线段箭头：::after 只能靠伪元素，这里自带一段样式表，颜色与尺寸走 CSS 变量
// ─────────────────────────────────────────────────────────────────────────────

const LINE_ARROW_CSS = `
.ape-line-arrow::after {
  content: "";
  position: absolute;
  top: 50%;
  right: calc(var(--ape-arrow) * -0.55);
  width: 0;
  height: 0;
  transform: translateY(-50%);
  border-top: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-bottom: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-left: var(--ape-arrow) solid var(--ape-color);
}
`;

// ─────────────────────────────────────────────────────────────────────────────
// 各类型节点内容
// ─────────────────────────────────────────────────────────────────────────────

function TextContent({ node, theme, editing }: { node: TextNode; theme: Theme; editing: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: valignToFlex(node.style.valign),
          width: '100%',
          height: '100%',
        }}
      >
        {editing ? null : (
          <div style={textBoxStyle(node, theme)}>
            {node.runs.map((run, index) => (
              <span key={index} style={runStyle(run, theme)}>
                {run.t}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ShapeContent({ node, theme }: { node: ShapeNode; theme: Theme }) {
  const stroke = node.stroke;
  const strokeWidth = node.strokeWidth === undefined ? 1 : node.strokeWidth;
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    background: resolveColor(node.fill, theme),
    borderRadius: node.shape === 'ellipse' ? '50%' : node.radius === undefined ? 0 : node.radius,
  };
  if (node.shape === 'triangle') {
    style.clipPath = 'polygon(50% 0%, 100% 100%, 0% 100%)';
  }
  if (stroke !== undefined && stroke.length > 0 && strokeWidth > 0) {
    style.border = `${strokeWidth}px solid ${resolveColor(stroke, theme)}`;
  }
  return <div style={style} />;
}

function ImageContent({ node }: { node: ImageNode }) {
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    objectFit: node.fit,
    borderRadius: node.radius === undefined ? 0 : node.radius,
    display: 'block',
  };
  return <img src={node.src} alt="" draggable={false} style={style} />;
}

function LineContent({ node, theme }: { node: LineNode; theme: Theme }) {
  const dx = node.x2 - node.x1;
  const dy = node.y2 - node.y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const color = resolveColor(node.stroke, theme);
  const arrowSize = Math.max(node.strokeWidth * 4, 8);

  const style = {
    position: 'absolute',
    left: node.x1,
    top: node.y1,
    width: Math.max(length, 1),
    height: Math.max(node.strokeWidth, 1),
    background: color,
    transform: `rotate(${angle}deg)`,
    transformOrigin: '0 0',
    pointerEvents: 'none',
    '--ape-color': color,
    '--ape-arrow': `${arrowSize}px`,
  } as CSSProperties;

  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }}>
      <style>{LINE_ARROW_CSS}</style>
      <div className={node.arrow ? 'ape-line ape-line-arrow' : 'ape-line'} style={style} />
    </div>
  );
}

/**
 * 组合内容：只画一圈虚线框 + 左上角的子对象数角标。
 *
 * 子节点不在这里渲染 —— 它们仍是 slide.nodes 里的顶层条目，由 Canvas 逐个交给 NodeView。
 * 数据结构是扁平的（types.ts：子节点 parentId 指向组合），所以组合本身只是一个“框”。
 * 角标与虚线都不吃指针事件：整块 bbox 的命中由根元素负责，点哪儿都算选中组合。
 */
function GroupContent({ theme, children }: { theme: Theme; children: number }) {
  const muted = theme.colors.muted;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        border: `1px dashed ${muted}`,
        borderRadius: 4,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <span
        className="ape-group-badge"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: 'translate(0, -100%)',
          padding: '1px 5px',
          borderRadius: '3px 3px 0 0',
          background: muted,
          color: '#ffffff',
          fontFamily: 'ui-monospace, monospace',
          fontSize: 10,
          lineHeight: 1.3,
          whiteSpace: 'nowrap',
        }}
      >
        组合 · {children}
      </span>
    </div>
  );
}

type TableCellOrUndefined = TableNode['cells'][number] | undefined;

function TableContent({ node, theme }: { node: TableNode; theme: Theme }) {
  const borderColor = resolveColor(node.borderColor, theme);
  const borderWidth = Math.max(node.borderWidth, 0);
  const line = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        border: borderWidth > 0 ? line : 'none',
      }}
    >
      {node.rowHeights.map((rowHeight, r) => (
        <div key={r} style={{ display: 'flex', flex: '0 0 auto', height: rowHeight }}>
          {node.colWidths.map((colWidth, c) => {
            const cell = node.cells[r * node.cols + c] as TableCellOrUndefined;
            const cellAlign = cell && cell.align ? cell.align : 'left';
            const cellValign = cell && cell.valign ? cell.valign : 'top';
            return (
              <div
                key={c}
                className="ape-cell"
                data-cell-index={r * node.cols + c}
                style={{
                  width: colWidth,
                  height: '100%',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: alignToFlex(cellAlign),
                  justifyContent: valignToFlex(cellValign),
                  flexDirection: 'column',
                  padding: 4,
                  overflow: 'hidden',
                  fontSize: node.fontSize,
                  lineHeight: 1.3,
                  color: theme.colors.text,
                  fontWeight: cell && cell.bold ? 700 : 400,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  borderRight: borderWidth > 0 && c < node.cols - 1 ? line : 'none',
                  borderBottom: borderWidth > 0 && r < node.rows - 1 ? line : 'none',
                }}
              >
                <span style={{ width: '100%', textAlign: cellAlign }}>{cell ? cell.t : ''}</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 选中框：环线 + 8 手柄 + 顶部旋转点
// ─────────────────────────────────────────────────────────────────────────────

const HANDLE_SPOTS: { key: string; x: number; y: number; cursor: string }[] = [
  { key: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { key: 'n', x: 50, y: 0, cursor: 'ns-resize' },
  { key: 'ne', x: 100, y: 0, cursor: 'nesw-resize' },
  { key: 'e', x: 100, y: 50, cursor: 'ew-resize' },
  { key: 'se', x: 100, y: 100, cursor: 'nwse-resize' },
  { key: 's', x: 50, y: 100, cursor: 'ns-resize' },
  { key: 'sw', x: 0, y: 100, cursor: 'nesw-resize' },
  { key: 'w', x: 0, y: 50, cursor: 'ew-resize' },
];

/** 手柄命中区（屏幕像素）：比 8px 的可视方块大一圈，鼠标才抓得住；小节点上也不至于把本体挤没。 */
const HANDLE_HIT = 14;

/** 说明：环线 1px、手柄 8px、旋转点 10px、旋转杆 18px，全部除以 zoom。 */
function SelectionFrame({
  zoom,
  theme,
  showHandles,
}: {
  zoom: number;
  theme: Theme;
  /** 组合传 false：只留选中环与旋转杆，不渲染 8 个手柄（见文件头约定）。 */
  showHandles: boolean;
}) {
  const z = zoom > 0 ? zoom : 1;
  const ring = 1 / z;
  const handle = 8 / z;
  const hit = HANDLE_HIT / z;
  const knob = 10 / z;
  const arm = 18 / z;
  const accent = theme.colors.accent;

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: '100%',
          height: '100%',
          boxSizing: 'border-box',
          outline: `${ring}px solid ${accent}`,
          outlineOffset: 0,
          pointerEvents: 'none',
        }}
      />
      {showHandles
        ? HANDLE_SPOTS.map((spot) => (
            <div
              key={spot.key}
              data-handle={spot.key}
              className="ape-handle"
              style={{
                position: 'absolute',
                left: `${spot.x}%`,
                top: `${spot.y}%`,
                width: hit,
                height: hit,
                transform: 'translate(-50%, -50%)',
                cursor: spot.cursor,
                touchAction: 'none',
              }}
            >
              <div
                className="ape-handle-dot"
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: handle,
                  height: handle,
                  transform: 'translate(-50%, -50%)',
                  boxSizing: 'border-box',
                  border: `${ring}px solid ${accent}`,
                  borderRadius: handle * 0.2,
                }}
              />
            </div>
          ))
        : null}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: ring,
          height: arm,
          transform: 'translate(-50%, -100%)',
          background: accent,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 0,
          width: knob,
          height: knob,
          transform: `translate(-50%, calc(-100% - ${arm}px))`,
          boxSizing: 'border-box',
          background: '#ffffff',
          border: `${ring}px solid ${accent}`,
          borderRadius: '50%',
          pointerEvents: 'none',
        }}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 主组件
// ─────────────────────────────────────────────────────────────────────────────

export interface NodeViewProps {
  node: Node;
  theme: Theme;
  zoom: number;
  /** 节点在 slide.nodes 里的下标，唯一层级来源（不读 node 上的任何层级字段）。 */
  index: number;
  selected: boolean;
  /** 正在文本编辑态：隐藏文字，由 Canvas 叠在上层的 TextEditor 接管。 */
  editing: boolean;
  /** 拖拽期间的临时位移，仅用于渲染，不落 store。 */
  offset: { dx: number; dy: number } | null;
  /**
   * 缩放手柄拖拽期间的临时盒子（只给正在被缩放的那一个节点）。
   * 与 offset 一样是「渲染态」，pointerup 之前绝不写 store。
   */
  override?: Box | null;
}

function renderContent(node: Node, theme: Theme, editing: boolean) {
  switch (node.type) {
    case 'text':
      return <TextContent node={node} theme={theme} editing={editing} />;
    case 'shape':
      return <ShapeContent node={node} theme={theme} />;
    case 'image':
      return <ImageContent node={node} />;
    case 'line':
      return <LineContent node={node} theme={theme} />;
    case 'group':
      return <GroupContent theme={theme} children={node.children.length} />;
    case 'table':
      return <TableContent node={node} theme={theme} />;
    default:
      return null;
  }
}

export default function NodeView({
  node,
  theme,
  zoom,
  index,
  selected,
  editing,
  offset,
  override,
}: NodeViewProps) {
  const dx = offset ? offset.dx : 0;
  const dy = offset ? offset.dy : 0;
  const box = override ?? node.box;

  const rootStyle: CSSProperties = {
    position: 'absolute',
    left: box.x + dx,
    top: box.y + dy,
    width: box.w,
    height: box.h,
    boxSizing: 'border-box',
    transform: node.rotate === undefined ? undefined : `rotate(${node.rotate}deg)`,
    opacity: node.opacity === undefined ? 1 : node.opacity,
    zIndex: index,
    userSelect: 'none',
  };

  return (
    <div data-node-id={node.id} data-node-type={node.type} style={rootStyle}>
      {renderContent(node, theme, editing)}
      {selected ? (
        <SelectionFrame zoom={zoom} theme={theme} showHandles={node.type !== 'group'} />
      ) : null}
    </div>
  );
}
