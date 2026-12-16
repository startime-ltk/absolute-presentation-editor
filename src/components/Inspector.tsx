import { useEffect, useRef, useState } from 'react';
import type { GroupNode, ImageNode, LineNode, ShapeNode, TableNode, TextNode, Theme } from '../model/types';
import type { NodePatch, TableCellPatch, TableCellTarget } from '../model/ops';
import { fileToDataUrl } from '../utils/image';
import { selectCurrentSlide, useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { useCellFocus } from './TableCellEditor';

// ── 主题色引用解析 ───────────────────────────────────────────────────────────
// 模型里的颜色可能是 "@text" 这种主题引用，不是合法 hex。这里只做「显示用」解析：
// 一进面板绝不把 @ 引用改写成 hex，只有用户主动改色时才写入具体颜色。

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

// ── 数字输入框：本地草稿 + 回车/失焦提交 ─────────────────────────────────────

interface NumFieldProps {
  label: string;
  value: number;
  min?: number;
  decimals?: number;
  onCommit: (next: number) => void;
}

function NumField({ label, value, min, decimals = 0, onCommit }: NumFieldProps) {
  const fmt = (v: number): string => (decimals > 0 ? v.toFixed(decimals) : String(Math.round(v)));
  const [draft, setDraft] = useState<string>(() => fmt(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) setDraft(fmt(value));
  }, [value, focused]);

  const commit = () => {
    const raw = draft.trim();
    if (raw === '') {
      setDraft(fmt(value));
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setDraft(fmt(value));
      return;
    }
    const next = min !== undefined && n < min ? min : n;
    setDraft(fmt(next));
    if (next === value) return;
    onCommit(next);
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        className="num-input"
        value={draft}
        step={decimals > 0 ? 0.1 : 1}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(fmt(value));
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

// ── 文本属性 ─────────────────────────────────────────────────────────────────

const ALIGN_OPTIONS: ReadonlyArray<{ value: TextNode['style']['align']; label: string }> = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
];

interface TextSectionProps {
  node: TextNode;
  theme: Theme;
  onStyle: (patch: Partial<TextNode['style']>) => void;
}

function TextSection({ node, theme, onStyle }: TextSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">文字</div>
      <div className="grid2">
        <NumField label="字号" value={node.style.size} min={1} onCommit={(v) => onStyle({ size: v })} />
        <NumField
          label="行高"
          value={node.style.lineHeight}
          min={0.5}
          decimals={2}
          onCommit={(v) => onStyle({ lineHeight: v })}
        />
      </div>

      <div className="field-row">
        <span className="field-label">颜色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="文字颜色"
            value={resolveColor(node.style.color, theme)}
            onChange={(e) => onStyle({ color: e.target.value })}
          />
          <span className="mono" title={node.style.color}>
            {node.style.color}
          </span>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">对齐</span>
        <div className="seg-row">
          {ALIGN_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={node.style.align === opt.value ? 'seg seg--on' : 'seg'}
              onClick={() => onStyle({ align: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">字重</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.style.bold ? 'seg seg--on' : 'seg'}
            onClick={() => onStyle({ bold: !node.style.bold })}
          >
            粗体
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 矩形属性 ─────────────────────────────────────────────────────────────────

interface ShapeSectionProps {
  node: ShapeNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

const SHAPE_OPTIONS: ReadonlyArray<{ value: ShapeNode['shape']; label: string }> = [
  { value: 'rect', label: '矩形' },
  { value: 'ellipse', label: '椭圆' },
  { value: 'triangle', label: '三角形' },
];

function ShapeSection({ node, theme, onPatch }: ShapeSectionProps) {
  const strokeOn = typeof node.stroke === 'string' && node.stroke.length > 0;
  return (
    <div className="insp-section">
      <div className="insp-title">形状</div>
      <div className="field-row">
        <span className="field-label">类型</span>
        <select
          className="sel-input"
          value={node.shape}
          onChange={(e) => onPatch({ shape: e.target.value as ShapeNode['shape'] })}
        >
          {SHAPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">填充</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="填充颜色"
            value={resolveColor(node.fill, theme)}
            onChange={(e) => onPatch({ fill: e.target.value })}
          />
          <span className="mono" title={node.fill}>
            {node.fill}
          </span>
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">描边</span>
        <div className="seg-row">
          <button
            type="button"
            className={strokeOn ? 'seg seg--on' : 'seg'}
            onClick={() => onPatch(strokeOn ? { stroke: '' } : { stroke: '@text', strokeWidth: node.strokeWidth ?? 2 })}
          >
            {strokeOn ? '开' : '关'}
          </button>
        </div>
        {strokeOn ? (
          <NumField label="粗" value={node.strokeWidth ?? 2} min={0} onCommit={(v) => onPatch({ strokeWidth: v })} />
        ) : null}
      </div>
    </div>
  );
}

// ── 线条属性 ─────────────────────────────────────────────────────────────────

interface LineSectionProps {
  node: LineNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

function LineSection({ node, theme, onPatch }: LineSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">线条</div>
      <div className="grid2">
        <NumField label="X1" value={node.x1} onCommit={(v) => onPatch({ x1: v })} />
        <NumField label="Y1" value={node.y1} onCommit={(v) => onPatch({ y1: v })} />
        <NumField label="X2" value={node.x2} onCommit={(v) => onPatch({ x2: v })} />
        <NumField label="Y2" value={node.y2} onCommit={(v) => onPatch({ y2: v })} />
      </div>
      <div className="field-row">
        <span className="field-label">线宽</span>
        <NumField label="" value={node.strokeWidth} min={1} onCommit={(v) => onPatch({ strokeWidth: v })} />
      </div>
      <div className="field-row">
        <span className="field-label">颜色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="线条颜色"
            value={resolveColor(node.stroke, theme)}
            onChange={(e) => onPatch({ stroke: e.target.value })}
          />
          <span className="mono" title={node.stroke}>
            {node.stroke}
          </span>
        </div>
      </div>
      <div className="field-row">
        <span className="field-label">箭头</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.arrow ? 'seg seg--on' : 'seg'}
            onClick={() => onPatch({ arrow: !node.arrow })}
          >
            {node.arrow ? '有' : '无'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 图片属性 ─────────────────────────────────────────────────────────────────

interface ImageSectionProps {
  node: ImageNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

function ImageSection({ node, theme, onPatch }: ImageSectionProps) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const replace = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const img = await fileToDataUrl(file);
      onPatch({ src: img.src });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '图片替换失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="insp-section">
      <div className="insp-title">图片</div>
      <div className="field-row">
        <span className="field-label">填充</span>
        <select
          className="sel-input"
          value={node.fit}
          onChange={(e) => onPatch({ fit: e.target.value as ImageNode['fit'] })}
        >
          <option value="cover">裁切填满</option>
          <option value="contain">完整放入</option>
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">操作</span>
        <button type="button" className="seg" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? '处理中…' : '换一张'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          style={{ display: 'none' }}
          onChange={replace}
        />
      </div>
      <div className="kv">
        <span className="kv-k">数据</span>
        <span className="kv-v">{Math.round(node.src.length / 1024)} KB</span>
      </div>
      <div className="kv">
        <span className="kv-k">主题</span>
        <span className="kv-v" style={{ color: theme.colors.muted }}>
          {node.src.startsWith('data:') ? '内嵌' : '外链'}
        </span>
      </div>
    </div>
  );
}

// ── 组合属性 ─────────────────────────────────────────────────────────────────
//
// 组合的 box 是子对象的包围盒（A3），改它不会带着子对象一起缩放，
// 所以这里一律只读展示，不给数字输入框（A6 要求“只读尺寸”）。

interface GroupSectionProps {
  node: GroupNode;
}

function GroupSection({ node }: GroupSectionProps) {
  return (
    <div className="insp-section">
      <div className="insp-title">组合</div>
      <div className="kv">
        <span className="kv-k">子对象</span>
        <span className="kv-v">{node.children.length} 个</span>
      </div>
      <div className="kv">
        <span className="kv-k">位置</span>
        <span className="kv-v">
          {Math.round(node.box.x)}, {Math.round(node.box.y)}
        </span>
      </div>
      <div className="kv">
        <span className="kv-k">尺寸</span>
        <span className="kv-v">
          {Math.round(node.box.w)} × {Math.round(node.box.h)} px
        </span>
      </div>
      <div className="insp-note">尺寸取自子对象包围盒，只读。Ctrl+Shift+G 解组。</div>
    </div>
  );
}

// ── 表格属性 ─────────────────────────────────────────────────────────────────

const TABLE_ALIGN_OPTIONS: ReadonlyArray<{ value: 'left' | 'center' | 'right'; label: string }> = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
];

interface TableSectionProps {
  node: TableNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
  onCells: (target: TableCellTarget, patch: TableCellPatch) => void;
  onRow: (mode: 'add' | 'remove', at: number) => void;
  onCol: (mode: 'add' | 'remove', at: number) => void;
}

function TableSection({ node, theme, onPatch, onCells, onRow, onCol }: TableSectionProps) {
  // 当前格 = 正在编辑或刚编辑过的那一格（TableCellEditor 里的外部 store）。
  const active = useCellFocus();
  const inThisTable = active !== null && active.nodeId === node.id;
  const cellIndex = inThisTable && active.index >= 0 && active.index < node.cells.length ? active.index : -1;
  const [scope, setScope] = useState<'all' | 'cell'>('all');

  const useCell = scope === 'cell' && cellIndex >= 0;
  const target: TableCellTarget = useCell ? [cellIndex] : 'all';
  const cell = cellIndex >= 0 ? node.cells[cellIndex] : undefined;

  const row = cellIndex >= 0 ? Math.floor(cellIndex / node.cols) : -1;
  const col = cellIndex >= 0 ? cellIndex % node.cols : -1;

  const alignOf = (c: TableNode['cells'][number]): 'left' | 'center' | 'right' => c.align ?? 'left';
  const first = node.cells[0];
  const allSame = node.cells.every((c) => alignOf(c) === alignOf(first));
  const shownAlign = useCell && cell ? alignOf(cell) : allSame ? alignOf(first) : null;

  return (
    <div className="insp-section">
      <div className="insp-title">表格</div>
      <div className="kv">
        <span className="kv-k">规格</span>
        <span className="kv-v">
          {node.rows} 行 × {node.cols} 列
        </span>
      </div>
      <div className="kv">
        <span className="kv-k">当前格</span>
        <span className="kv-v">{cellIndex >= 0 ? `R${row + 1} C${col + 1}` : '—'}</span>
      </div>
      <div className="insp-note">双击单元格改文字，Esc 或点别处退出。</div>

      <div className="insp-btn-grid">
        <button type="button" className="seg" onClick={() => onRow('add', row >= 0 ? row + 1 : node.rows)}>
          加行
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.rows <= 1}
          onClick={() => onRow('remove', row >= 0 ? row : node.rows - 1)}
        >
          删行
        </button>
        <button type="button" className="seg" onClick={() => onCol('add', col >= 0 ? col + 1 : node.cols)}>
          加列
        </button>
        <button
          type="button"
          className="seg"
          disabled={node.cols <= 1}
          onClick={() => onCol('remove', col >= 0 ? col : node.cols - 1)}
        >
          删列
        </button>
      </div>

      <div className="field-row">
        <span className="field-label">范围</span>
        <div className="seg-row">
          <button
            type="button"
            className={useCell ? 'seg' : 'seg seg--on'}
            onClick={() => setScope('all')}
          >
            全表
          </button>
          <button
            type="button"
            className={useCell ? 'seg seg--on' : 'seg'}
            disabled={cellIndex < 0}
            onClick={() => setScope('cell')}
          >
            当前格
          </button>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">对齐</span>
        <div className="seg-row">
          {TABLE_ALIGN_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={shownAlign === opt.value ? 'seg seg--on' : 'seg'}
              onClick={() => onCells(target, { align: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 9 }}>
        <NumField label="字号" value={node.fontSize} min={1} onCommit={(v) => onPatch({ fontSize: v })} />
        <NumField label="边框粗" value={node.borderWidth} min={0} onCommit={(v) => onPatch({ borderWidth: v })} />
      </div>

      <div className="field-row">
        <span className="field-label">边框色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="表格边框颜色"
            value={resolveColor(node.borderColor, theme)}
            onChange={(e) => onPatch({ borderColor: e.target.value })}
          />
          <span className="mono" title={node.borderColor}>
            {node.borderColor}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── 面板 ─────────────────────────────────────────────────────────────────────

const TYPE_LABEL: Record<string, string> = {
  text: '文本',
  shape: '形状',
  image: '图片',
  line: '线条',
  table: '表格',
  group: '组合',
};

const SWATCHES: ReadonlyArray<{ key: keyof Theme['colors']; label: string }> = [
  { key: 'bg', label: '背景' },
  { key: 'text', label: '文字' },
  { key: 'accent', label: '强调' },
  { key: 'muted', label: '次要' },
];

export default function Inspector() {
  const slide = useDocStore(selectCurrentSlide);
  const page = useDocStore((s) => s.doc.page);
  const theme = useDocStore((s) => s.doc.theme);
  const setBox = useDocStore((s) => s.setBox);
  const updateNode = useDocStore((s) => s.updateNode);
  const tableAddRow = useDocStore((s) => s.tableAddRow);
  const tableRemoveRow = useDocStore((s) => s.tableRemoveRow);
  const tableAddCol = useDocStore((s) => s.tableAddCol);
  const tableRemoveCol = useDocStore((s) => s.tableRemoveCol);
  const patchCells = useDocStore((s) => s.patchCells);
  const selectedIds = useUiStore((s) => s.selectedIds);

  const nodes = slide ? slide.nodes : [];
  const single = selectedIds.length === 1 ? nodes.find((n) => n.id === selectedIds[0]) : undefined;

  if (!single) {
    return (
      <section className="inspector">
        <div className="insp-head">页面</div>
        <div className="insp-section">
          <div className="insp-title">画布</div>
          <div className="kv">
            <span className="kv-k">宽度</span>
            <span className="kv-v">{page.w} px</span>
          </div>
          <div className="kv">
            <span className="kv-k">高度</span>
            <span className="kv-v">{page.h} px</span>
          </div>
          <div className="kv">
            <span className="kv-k">本页元素</span>
            <span className="kv-v">{nodes.length}</span>
          </div>
          {selectedIds.length > 1 ? <div className="insp-note">已选中 {selectedIds.length} 个对象</div> : null}
        </div>
        <div className="insp-section">
          <div className="insp-title">主题色板</div>
          <div className="swatch-row">
            {SWATCHES.map((item) => (
              <div key={item.key} className="swatch">
                <span className="swatch-chip" style={{ background: theme.colors[item.key] }} />
                <span className="swatch-name">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const id = single.id;
  const box = single.box;
  const patch = (p: NodePatch) => updateNode(id, p);
  const head = TYPE_LABEL[single.type] ?? single.type;
  const textNode = single.type === 'text' ? single : null;
  const shapeNode = single.type === 'shape' ? single : null;
  const lineNode = single.type === 'line' ? single : null;
  const imageNode = single.type === 'image' ? single : null;
  const groupNode = single.type === 'group' ? single : null;
  const tableNode = single.type === 'table' ? single : null;

  return (
    <section className="inspector">
      <div className="insp-head">{head}</div>

      {groupNode ? (
        <GroupSection node={groupNode} />
      ) : (
        <div className="insp-section">
          <div className="insp-title">位置与尺寸</div>
          <div className="grid2">
            <NumField label="X" value={box.x} onCommit={(v) => setBox(id, { ...box, x: v })} />
            <NumField label="Y" value={box.y} onCommit={(v) => setBox(id, { ...box, y: v })} />
            <NumField label="宽" value={box.w} min={1} onCommit={(v) => setBox(id, { ...box, w: v })} />
            <NumField label="高" value={box.h} min={1} onCommit={(v) => setBox(id, { ...box, h: v })} />
          </div>
        </div>
      )}

      {textNode ? (
        <TextSection
          node={textNode}
          theme={theme}
          onStyle={(p) => patch({ style: { ...textNode.style, ...p } })}
        />
      ) : null}

      {shapeNode ? <ShapeSection node={shapeNode} theme={theme} onPatch={patch} /> : null}

      {lineNode ? <LineSection node={lineNode} theme={theme} onPatch={patch} /> : null}

      {imageNode ? <ImageSection node={imageNode} theme={theme} onPatch={patch} /> : null}

      {tableNode ? (
        <TableSection
          node={tableNode}
          theme={theme}
          onPatch={patch}
          onCells={(target, cellPatch) => patchCells(tableNode.id, target, cellPatch)}
          onRow={(mode, at) => (mode === 'add' ? tableAddRow(tableNode.id, at) : tableRemoveRow(tableNode.id, at))}
          onCol={(mode, at) => (mode === 'add' ? tableAddCol(tableNode.id, at) : tableRemoveCol(tableNode.id, at))}
        />
      ) : null}
    </section>
  );
}
