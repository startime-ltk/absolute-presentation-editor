# HANDOFF-GAP1B.md · 图表（自绘，保证一致性）

> 签发日期：2026-12-18
> 任务书：`TASK-GAP1B.md`
> 状态：**完成**，无阻塞卡点；越界项均按契约「只报告不硬改」处理。

---

## 1. 完成内容

| 文件 | 改动 |
|---|---|
| `src/model/types.ts` | 严格按 §1 在 TableNode 后加 `ChartNode`，`Node` 联合加 `ChartNode`。**其他行未动** |
| `src/model/factory.ts` | 新增 `DEFAULT_CHART_DATA` + `createChartNode(box, chart='bar')`（A30/B50/C20，`@accent`，12px，showValues=false） |
| `src/model/serialize.ts` | 新增 `CHART_TYPES`（bar/line/pie）、`normalizeChartData`；`normalizeNode` 加 `case 'chart'`（枚举校验、数值有限化/负数归零、非数组→空数据、字号正数兜底） |
| `src/components/NodeView.tsx` | 新增 **`chartLayout(node, theme)` 唯一算法源** + `ChartPart`/`ChartLayout` 类型 + `ChartContent` + `case 'chart'`。纯 DOM/CSS：柱=绝对定位盒、折线=旋转细长盒、饼=`conic-gradient` + 图例，零外部库、零 SVG |
| `src/export/renderHTML.ts` | 新增 `renderChart`，**直接复用 `chartLayout` 的 parts** 序列化成 inline style；`renderNode` 加 `case 'chart'`。放映版/静态版共用，逐像素一致 |
| `src/components/inspector/ChartSection.tsx` | 新文件：类型按钮 `data-chart-type=bar\|line\|pie`、数据 textarea `data-chart-data`（每行 `标签,数值`）、`data-chart-show-values`、字号；导出 `parseChartData` |
| `src/components/Inspector.tsx` | TYPE_LABEL 加 chart；接入 ChartSection；`patchChart` 走「replaceDoc + 恢复当前页」，底层仍是 applyDoc（进撤销栈/落盘/清 redo） |
| `src/components/TopBar.tsx` | 插入组**末尾**加 `data-insert-chart="true"`（按钮 index 6）。既有 0 文本/1 图形/2 线条/3 图片/4 表格/5 形状序号**未变**，G1/GAP1A 断言不塌 |
| `src/styles.css` | 精确追加 `.chart-data-input`（仅新增一条类规则） |
| `src/export/pptx.ts` | 新增 `chartXml`：图表 → 文本框摘要；`nodeXml` 加 `case 'chart'`；cNvPr@descr 保留完整节点元数据，导回 APE 不丢图表 |
| `tests/e2e/verify-chart.mjs` | 新文件，14 条断言，覆盖插入/撤销/类型切换/数据变更/导出一致性/空数据/单值 |
| `tests/e2e/groups.mjs` | 末尾 `await runChart(c)`，接在 runGap3 之后 |

**逐像素一致的实现方式**：`chartLayout` 输出一串「绝对定位 div + 可选文本」的 part。NodeView 用 React 渲染这些 part，renderHTML 用 `styleToCss` 序列化**同一串 part**。两边不各自算坐标，所以一致性是结构性保证。e2e GAP1B-13 比对首根柱子的全部 inline style（颜色归一成 rgb、数值 0.01px 容差以吸收 React 自身的格式化），逐条相等。

**容错**：空数据 → 居中「无数据」；单值 bar 满高、line 一个点零线段、pie 单扇区 100%；非有限数值→0；负数值→0；全 0 饼图 → 空态而非除零崩溃。

---

## 2. 验收结果

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | **exit 0** |
| `npm run build:desktop` | **exit 0**（97 modules，vite 0.55s） |
| `npm run e2e` | **PASS 108 / FAIL 0**（既有 94 全过 + 新增图表 14） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0**（无回归） |
| verify-gap3（随 npm run e2e 内的 GAP3-P1/P2/P3/P4 共 23 条） | **23/23 全过，无回归** |

新增 14 条：GAP1B-1 插入生成 chart+3 示例数据、2 NodeView 出 3 根柱、3 Ctrl+Z 一步撤销、4 Ctrl+Shift+Z 重做、5 Inspector 三类型按钮、6 bar→pie DOM 更新、7 两条数据两根柱、8 柱高按 value 比例（10→28.98px / 90→260.8px）、9 textarea 改数据落盘并变 3 根柱、10 空数据占位、11 单值折线 1 点 0 线段、12 导出 HTML 含 chart 根与 bar 元素、13 导出与 NodeView 的 bar inline style 语义逐条相等、14 导出是只读操作（不新增撤销步）。

全程零未捕获异常 / 零 console.error（GAP1B suite 末尾全局断言通过）。

---

## 3. 设计决策与限制（如实标注）

1. **PPTX 不是原生图表对象**：APE 的图表是自绘 DOM/CSS，落成 OOXML `c:chart` 会让各版本 PowerPoint 自行排版，直接破坏「同一文件任何环境看起来一样」。因此导出为**一个文本框摘要**（`图表：柱状` + 每行 `标签 数值`，空数据为 `（无数据）`），文字可选中可编辑，但 **`editable=false`（作为图表的可编辑性不存在）**；节点元数据仍在 cNvPr@descr，导入 APE 可无损还原成图表。PPTX 导入侧按契约不新增支持。
2. **chart 字段不在 `ops.NodePatch` 交集内，且 `ops.assertNode` 拒绝未知 type**：`src/model/ops.ts` 与 `src/store/*` 本轮禁止修改，所以插入与属性编辑走 `replaceDoc`（其内部就是 `applyDoc`），随后 `setCurrentSlide` 恢复当前页（不进历史）。撤销栈语义、落盘、redo 清空全部保留；e2e 已验证插入/类型编辑/数据编辑均可 Ctrl+Z。
3. **位置/尺寸/旋转/透明度/层级/组合等通用操作仍可用**：`setNodeBox` / `moveNodes` 只走 `assertBox`，不触发 `assertNode`，图表节点照常拖拽、缩放、编组、调 z 序。
4. **数据 textarea 每次 onChange 提交一次**：即逐字符产生撤销步（store 的合并键只识别 `{runs}`，本轮不能改 store）。功能正确，体验上可后续在 store 加 chart 合并键优化。
5. **饼图调色板**：主题色可解析为 hex 时在 JS 里做 RGB 线性插值（字节级确定，无 `color-mix` 兼容风险）；非 hex 主题色退化为 `color-mix(in srgb, ...)`，两套渲染器仍拿到同一字符串。

---

## 4. 越界报告 / 后续建议

- **未改任何禁止文件**：`src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`electron/*`、`package.json`、文档，均未触碰。无「允许写范围外但必须改」的情况。
- **未 commit / 未 push**（按要求）。
- 后续若开启 ops/store 权限，建议两步收尾：① `NodePatch` 并入 `Partial<ChartNode>`、`assertNode` 加 `case 'chart'`（校验 chart 枚举、data 数组、fontSize>0）；② store 增加 `addChart` 与 chart 数据编辑的 mergeKey，替掉本轮的 `replaceDoc` 路径，并把 textarea 连打合并成一步撤销。这两步不改变本轮已交付的功能与渲染结果。
