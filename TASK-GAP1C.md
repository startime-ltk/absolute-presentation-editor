# 任务书 · GAP1C：SmartArt 近似 + 基础切换效果

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：HEAD 3b55edf，e2e 108/108；GAP2B 由另一执行体进行中（Inspector/Canvas/TopBar/styles 共享，精确 edit）

---

## 0. 硬约束

- 核心承诺："同一文件任何环境看起来一样"——两种功能都用纯 DOM/CSS 自绘，不接外部库
- 运行时依赖不增加
- 契约由 Lead 解锁两处（见 §1），其他 types.ts 行不动

---

## 1. 契约改动（仅两处）

### 1.1 Slide 加切换字段
```ts
export interface Slide {
  id: ID;
  nodes: Node[];
  bg?: string | null;
  notes?: string;
  transition?: 'fade' | 'slide';   // GAP1C：页切换效果（可选，默认 none）
}
```

### 1.2 BaseNode 加进场动画字段（可选）
```ts
export interface BaseNode {
  ...现有字段不变...
  anim?: 'fadeIn' | 'slideUp' | 'zoomIn';   // GAP1C：进入动画（可选，默认无）
}
```

只加这两处，其他一行不动。

---

## 2. 任务目标

### P1. SmartArt 近似（关系图模板）
不做真 SmartArt，用**预设组合模板**（现有 node 类型拼装）实现常见关系图：
- 至少要 4 种：流程（process：3-4 框 + 箭头）、循环（cycle：环形排布）、层级（hierarchy：树形）、列表（list：并列项）
- 实现：`src/model/factory.ts` 加 `createSmartArt(box, kind, theme)` → 返回 `Node[]`（group + 子节点，用 shape/line/text 拼装，含绝对坐标）
- UI：TopBar 插入组加「关系图 ▾」按钮（`data-insert-smartart`，放插入组最后，不动现有按钮序号），弹出 4 种模板选择，点击插入
- 插入后是可编辑的普通 group（子节点可单独改），不强求"改数据自动重排"

### P2. 基础页切换效果（fade / slide）
- **数据**：Slide.transition（§1.1）
- **UI**：Inspector 里（或 TopBar 放映设置处）加当前页切换效果选择 `data-slide-transition="none|fade|slide"`（单选三按钮），走 applyDoc
- **渲染一致性**：
  - `src/export/renderHTML.ts`：每页 section 根据 transition 加 `data-transition="fade|slide"`；CSS 里加 `.ape-slide[data-transition="fade"]` / `[data-transition="slide"]` 的切换样式
  - `src/export/runtime.ts`：翻页 `show(i)` 里触发切换（加临时 class 或设置 CSS 变量），键盘/点击翻页都生效
  - **编辑器内放映**（Present.tsx 的 srcdoc = 导出 HTML）天然一致，不用改 Present.tsx
  - 静态版 HTML（renderStaticHTML 无翻页）忽略 transition

### P3. 基础对象进场动画（fadeIn / slideUp / zoomIn）
- **数据**：BaseNode.anim（§1.2）
- **UI**：Inspector 加当前节点进场动画选择 `data-node-anim="none|fadeIn|slideUp|zoomIn"`
- **渲染一致性**：
  - `NodeView.tsx`（编辑器）：节点渲染时根据 anim 加 class + keyframes 动画（进入时播放）
  - `renderHTML.ts`：`renderNode` 的 wrapper 加 `data-anim` 属性 + CSS keyframes；放映时 runtime 的 `show()` 触发当前页节点的动画重播（移除→重加 class）
  - 两套 keyframes 定义必须一致（可以共用常量）
  - 导出 HTML 的 CSS 里包含 keyframes（inline，零外部请求）

---

## 3. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS（既有 108 + 你的新断言）
- verify-shapes 68/68、verify-chart、verify-gap3 不回归
- 新断言 `tests/e2e/verify-gap1c.mjs` 接入 groups.mjs 末尾：至少
  - 4 种 SmartArt 模板每种插入 → group 节点 + 子节点 >2
  - 切换效果设置 → 导出 HTML section 有 data-transition → runtime 翻页时 class 变化
  - 进场动画设置 → NodeView 与导出 HTML 都有 data-anim + keyframes
  - 撤销可用

---

## 4. 写作用域（与 GAP2B 互斥）

**允许写：**
- `src/model/types.ts`（仅 §1 两处）
- `src/model/factory.ts`、`src/model/serialize.ts`、`src/components/TopBar.tsx`（精确 edit，GAP2B 也在改）
- `src/export/renderHTML.ts`、`src/export/runtime.ts`
- `src/components/NodeView.tsx`
- `src/components/Inspector.tsx`（精确 edit，GAP2B 也在改）
- `src/styles.css`（精确 insert）
- `tests/e2e/verify-gap1c.mjs`（新）、`tests/e2e/groups.mjs`（加调用）

**不许碰：** `src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`electron/*`、`package.json`、文档

---

## 5. 交付

写 `HANDOFF-GAP1C.md`（四节），聊天回「已写入 HANDOFF-GAP1C.md」+ e2e 数字。

开始。
