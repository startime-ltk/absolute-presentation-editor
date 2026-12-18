# 任务书 · GAP1B：图表（自绘，保证一致性）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：GAP1A/GAP2/GAP3 已提交（HEAD b7ed4bb，e2e 94/94，verify-shapes 68/68）

---

## 0. 硬约束

- 核心承诺：「同一份文件任何环境看起来一样」→ 图表必须**自绘**（纯 DOM/CSS/SVG inline），绝不用外部图表库。
- 运行时依赖不增加（react/react-dom/zustand）。
- 契约已由 Lead 解锁：**允许给 `src/model/types.ts` 加 `ChartNode` + 并入 `Node` 联合**（见 §1）。

---

## 1. 契约改动（唯一允许的 types.ts 改动）

在 `src/model/types.ts` 的 TableNode 之后、`export type Node = ...` 之前加：

```ts
export interface ChartNode extends BaseNode {
  type: 'chart';
  chart: 'bar' | 'line' | 'pie';       // 柱状 / 折线 / 饼
  data: Array<{ label: string; value: number }>;
  color?: string;                       // 主色，可主题引用（默认 '@accent'）
  showValues?: boolean;                 // 柱顶显示数值
  fontSize?: number;                    // 标签字号，默认 12
}
```

并把 `Node` 联合改为：
```ts
export type Node = TextNode | ImageNode | ShapeNode | LineNode | GroupNode | TableNode | ChartNode;
```

**只加这些，其他一行不动。**

---

## 2. 任务目标

### 2.1 渲染（两套渲染器都要改，保持一致）
- `src/components/NodeView.tsx`：`case 'chart'` 分支 → 用绝对定位 DOM 自绘
- `src/export/renderHTML.ts`：`renderChart(node, theme)` + `renderNode` 的 `case 'chart'`
- **两套必须逐像素一致**（同一套算法：根据 box 尺寸算图形位置）。

三种图形（都要支持）：
- **bar**：竖直柱状图。N 个柱，底部基线，柱高按 value 比例；x 轴标签在柱下；`showValues` 时柱顶数值。
- **line**：折线。按 value 画折线（用 SVG `<polyline>` inline，或绝对定位的旋转线段——选简单的），点+标签。
- **pie**：饼图。用 CSS `conic-gradient`（`background: conic-gradient(#color 0 25%, #color2 25% 50%, ...)`）画扇区 + 图例（label + 百分比）。
- 颜色：从主题 `@accent`/`@text`/`@muted` + 主题色衍生（可用 color-mix / 透明度）；像素一致优先。
- 空数据/单值要容错不崩。
- 加 `data-node-type="chart"`（renderNode 已有统一 wrapper）。

### 2.2 工厂 + normalize
- `src/model/factory.ts`：`createChartNode(box, chart='bar')` — 默认 data 给示例（如 `[{label:'A',value:30},{label:'B',value:50},{label:'C',value:20}]`）
- `src/model/serialize.ts`：normalize 里加 chart 节点分支（data 数组、chart 枚举校验、数值容错）

### 2.3 UI
- **插入**：TopBar 插入组末尾加「图表 ▾」按钮（`data-insert-chart`），点击插入默认 bar 图表（**必须放在插入组最后一个按钮之后**，不能让现有 e2e 的 `.tb-group` 结构序号塌掉——读 tests/e2e 现有断言确认）
- **Inspector 编辑**：新 `src/components/inspector/ChartSection.tsx`：
  - 图表类型选择（bar/line/pie）`data-chart-type="bar|line|pie"`
  - 数据编辑：textarea，每行 `标签,数值`（`data-chart-data`）
  - `showValues` 开关
- 走 `applyDoc` 进撤销栈

### 2.4 PPTX
- 导出：**图表转成 1 个文本框摘要**（如 "图表：柱状\nA 30\nB 50\nC 20"）或跳过——**如实标注限制**（PPTX 无原生图表对象）；选哪个都不许崩
- 导入：不需要支持
- 在 HANDOFF 里写清楚：PPTX 图表不是原生图表对象（`editable=false` 限制）

---

## 3. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS 94+（既有 94 不能挂 + 你的新断言）
- `node tests/e2e/verify-shapes.mjs` 68/68 不回归
- 新断言 `tests/e2e/verify-chart.mjs`（并接入 groups.mjs 末尾）：至少
  - 插入 bar 图 → NodeView 渲染出来（有 chart 根元素）
  - 改 chart 类型 bar→pie（Inspector 选择）→ DOM 更新
  - 改 data → 柱数量/高度变
  - 导出 HTML 含图表（与 NodeView 同样的结构）
  - 撤销可用

---

## 4. 写作用域

**允许写：**
- `src/model/types.ts`（§1 的 ChartNode + Node 联合）
- `src/model/factory.ts`、`src/model/serialize.ts`
- `src/components/NodeView.tsx`
- `src/components/Inspector.tsx`、`src/components/inspector/ChartSection.tsx`（新）
- `src/export/renderHTML.ts`、`src/export/pptx.ts`
- `src/components/TopBar.tsx`（加插入按钮，**精确 edit**，读后再改）
- `src/styles.css`（精确插入）
- `tests/e2e/verify-chart.mjs`（新）、`tests/e2e/groups.mjs`（加调用）

**不许碰：** `src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`electron/*`、`package.json`、文档。
不在允许写的文件里发现了要改的，先在 HANDOFF 里报告，不要硬改。

---

## 5. 交付

写 `HANDOFF-GAP1B.md`（四节），聊天回「已写入 HANDOFF-GAP1B.md」+ e2e 数字。

开始。
