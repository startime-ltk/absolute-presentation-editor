/**
 * 属性面板外壳：选中分发 + 页面态面板（S8-A 拆分，任务书 2.2）。
 *
 * 这里只做三件事：
 * 1. 没有单选对象时显示「页面」面板（画布尺寸 / 元素数 / 主题色板）；
 * 2. 有单选对象时按 type 分发到 `inspector/*Section`；
 * 3. 位置与尺寸那一组数字框（组合除外：组合的 box 是子对象包围盒、只读）。
 *
 * 各类型的字段细节全部在 `inspector/` 下，本文件不再出现任何具体字段布局。
 */

import type { ChartNode, Node, Theme } from '../model/types';
import type { NodePatch } from '../model/ops';
import { THEME_PRESETS } from '../model/factory';
import { selectCurrentSlide, useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import AlignBar from './inspector/AlignBar';
import BatchStyleSection from './inspector/BatchStyleSection';
import LayersSection from './inspector/LayersSection';
import ChartSection from './inspector/ChartSection';
import GroupSection from './inspector/GroupSection';
import ImageSection from './inspector/ImageSection';
import LineSection from './inspector/LineSection';
import ShapeSection from './inspector/ShapeSection';
import TableSection from './inspector/TableSection';
import { NumField } from './inspector/NumField';
import TextSection from './inspector/TextSection';

const TYPE_LABEL: Record<string, string> = {
  text: '文本',
  shape: '形状',
  image: '图片',
  line: '线条',
  table: '表格',
  group: '组合',
  chart: '图表',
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
  const setThemePreset = useDocStore((s) => s.setThemePreset);
  const setBox = useDocStore((s) => s.setBox);
  const updateNode = useDocStore((s) => s.updateNode);
  const replaceDoc = useDocStore((s) => s.replaceDoc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const tableAddRow = useDocStore((s) => s.tableAddRow);
  const tableRemoveRow = useDocStore((s) => s.tableRemoveRow);
  const tableAddCol = useDocStore((s) => s.tableAddCol);
  const tableRemoveCol = useDocStore((s) => s.tableRemoveCol);
  const patchCells = useDocStore((s) => s.patchCells);
  const selectedIds = useUiStore((s) => s.selectedIds);

  const nodes = slide ? slide.nodes : [];
  const single = selectedIds.length === 1 ? nodes.find((n) => n.id === selectedIds[0]) : undefined;
  /** GAP2-P1：多选时把对齐 / 分布工具条放在 Inspector 顶部。 */
  const alignBar = selectedIds.length > 1 ? <AlignBar /> : null;

  if (!single) {
    return (
      <section className="inspector">
        <LayersSection />
        {alignBar}
        <BatchStyleSection />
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
          {/* GAP2B-P4：主题预设。点一次改 doc.theme.colors+fonts，走 applyDoc 一步可撤销。 */}
          <div className="insp-title theme-preset-title">主题</div>
          <div className="theme-preset-row">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={theme.colors.accent === preset.theme.colors.accent ? 'theme-preset theme-preset--on' : 'theme-preset'}
                data-theme-preset={preset.id}
                title={`${preset.label}主题：${preset.theme.colors.accent}`}
                onClick={() => setThemePreset(preset.id)}
              >
                <span className="theme-preset-chip" style={{ background: preset.theme.colors.accent }} />
                <span className="theme-preset-label">{preset.label}</span>
              </button>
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
  const chartNode = single.type === 'chart' ? single : null;

  /**
   * GAP1B：chart 字段不在 ops.NodePatch 交集内，且 ops.assertNode 不认 chart 类型，
   * 所以走「整文档替换 + 恢复当前页」—— 仍然由 applyDoc 记历史、落盘、清 redo。
   */
  const patchChart = (p: Partial<ChartNode>): void => {
    const state = useDocStore.getState();
    const current = state.doc.slides.find((s) => s.id === state.currentSlideId);
    if (!current) return;
    const slides = state.doc.slides.map((s) =>
      s.id !== current.id
        ? s
        : { ...s, nodes: s.nodes.map((n): Node => (n.id === id ? ({ ...n, ...p } as Node) : n)) },
    );
    replaceDoc({
      ...state.doc,
      meta: { ...state.doc.meta, modified: new Date().toISOString() },
      slides,
    });
    // replaceDoc 把当前页切到首页；这里恢复用户正在看的那一页（不进历史）。
    setCurrentSlide(current.id);
  };

  return (
    <section className="inspector">
      <LayersSection />
      {alignBar}
      <BatchStyleSection />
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

      {chartNode ? <ChartSection node={chartNode} theme={theme} onPatch={patchChart} /> : null}
    </section>
  );
}
