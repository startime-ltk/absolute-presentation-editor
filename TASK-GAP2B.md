# 任务书 · GAP2B：编辑效率补齐（标尺/层级面板/批量编辑/主题切换）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：GAP1A/GAP2/GAP3 已提交；GAP1B 图表由另一执行体进行中（TopBar/styles.css 共享，精确 edit）

---

## 0. 硬约束

- `src/model/types.ts` 冻结（本轮**不许改**——GAP1B 正在改它加 ChartNode）
- 运行时依赖不增加
- 所有写文档操作走 applyDoc 进撤销栈

---

## 1. 任务目标（差距2剩余 4 项）

### P1. 标尺（Ruler）
- TopBar 加开关 `data-toggle-ruler`（与现有 grid 开关并列），uiStore 加 `showRuler`
- Canvas 画布上方（横向）+ 左侧（纵向）显示标尺条，刻度按逻辑坐标（1280×720），每 100px 标注数字，随缩放 z 同步
- 纯视觉辅助，不进文档不导出
- 网格已有（data-toggle-grid），标尺与网格独立

### P2. 层级面板（Layers panel）
- Inspector 顶部加折叠区块「图层」，列出当前 slide.nodes 的**顶层节点**（parentId 为空/无），倒序显示（zIndex 高的在上）
- 每行：类型图标/文字 + 名称（text 取 runs 文本前 12 字、shape 取 shape 名、其它取 type）+ 点击选中（多选支持 Ctrl/Shift）
- 提供上移/下移到前端/后端按钮（复用 ops 的 z-order 逻辑，或纯函数改 nodes 数组顺序）——走 applyDoc 可撤销
- 用 `data-layer-row="<id>"`、`data-layer-move="up|down|top|bottom"` 标记

### P3. 批量编辑（多选统一改样式）
- 多选（≥2）时 Inspector 出现「批量样式」区块：
  - 统一改字体颜色（color input，`data-batch-color`）
  - 统一改字号（number，`data-batch-size`）
  - 统一改填充色（shape/image 的 fill，`data-batch-fill`）
- 仅对选中的兼容类型生效（如字号只 text/table），走 applyDoc 一步撤销
- 不要破坏现有单选 Inspector 编辑

### P4. 主题切换（Theme presets）
- Inspector 顶部已有主题色板 SWATCHES，旁边加「主题」下拉/按钮组（`data-theme-preset="..."`）
- 提供 4 套主题预设：默认（蓝紫）、暖橙、青绿、黑白
- 点击后改 doc.theme.colors（bg/text/accent/muted）+ fonts，走 applyDoc 进撤销栈（一步可回退）
- 现有节点用 '@accent'/'@text' 等主题引用的会自动跟着变（NodeView 已有 resolveColor，renderHTML 也是）

---

## 2. 验收标准

- `npm run typecheck` exit 0（注意 GAP1B 已改 types.ts 加 ChartNode，你的代码要兼容）
- `npm run build:desktop` exit 0
- `npm run e2e` PASS（既有 94+，你的新断言）
- `verify-shapes.mjs` 68/68、`verify-gap3.mjs` 不回归
- 新断言 `tests/e2e/verify-gap2b.mjs` 并接入 groups.mjs 末尾：至少
  - 标尺开关 → DOM 出现刻度；关闭消失
  - 图层面板列出节点 → 点击选中 → 上移后 nodes 顺序变 → Ctrl+Z 回退
  - 批量改字号 → 2 个 text 节点 size 都变 → 一步撤销
  - 主题切换 → doc.theme.colors.accent 变 → NodeView 用 @accent 的形状颜色跟着变

---

## 3. 写作用域（与 GAP1B 图表互斥）

**允许写：**
- `src/components/Canvas.tsx`（标尺 UI）
- `src/components/Inspector.tsx` + `src/components/inspector/LayersSection.tsx`（新）+ `src/components/inspector/BatchStyleSection.tsx`（新）
- `src/components/TopBar.tsx`（标尺开关，精确 edit；GAP1B 也在改 TopBar 加图表按钮）
- `src/store/uiStore.ts`（showRuler）
- `src/model/ops.ts`（层级移动/批量编辑纯函数；GAP1B 不许碰 ops）
- `src/store/docStore.ts`（actions；GAP1B 不许碰 store）
- `src/model/factory.ts`（主题预设常量，GAP1B 也在改 factory 加 createChartNode——精确 edit）
- `src/styles.css`（精确插入）
- `tests/e2e/verify-gap2b.mjs`（新）、`tests/e2e/groups.mjs`（加调用）

**不许碰：**
- `src/model/types.ts`（GAP1B 正在改）
- `src/components/NodeView.tsx`、`src/export/renderHTML.ts`、`src/export/pptx.ts`（GAP1B 的）
- `electron/*`、`package.json`、文档

---

## 4. 交付

写 `HANDOFF-GAP2B.md`（四节），聊天回「已写入 HANDOFF-GAP2B.md」+ e2e 数字。

开始。
