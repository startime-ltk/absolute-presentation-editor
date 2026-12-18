# 任务书 · GAP1E：版式模板（母版轻量替代）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.6.0 已发；GAP1D 音视频进行中（本任务书暂不派，Lead 按序调度）

---

## 0. 背景

「母版/版式」是 WPS/PowerPoint 的复杂特性，完整实现成本高。本轮做**轻量版**：4 套「版式模板」一键套到当前页（生成占位文本节点 + 文本框），用户后续自由改。不改文档全局结构（无母版继承）。

## 0. 硬约束

- 运行时依赖不增加；core promise 不变（纯 DOM）
- **types.ts 不许改**（本轮不加新字段，版式 = 用现有 TextNode/ShapeNode 组合生成）
- 生成全部走现有节点类型 → 导出/PPTX round-trip 自动兼容

---

## 1. 任务目标

### P1. 4 套版式模板（factory 纯函数）
`src/model/factory.ts` 加 `createLayoutNodes(layout: 'cover' | 'title-content' | 'two-col' | 'end', page: {w,h}): Node[]`：
- **cover 封面**：大标题（48px 居中）+ 副标题（24px 居中小字）+ 一条装饰线
- **title-content 标题+内容**：顶部标题 + 下方内容占位文本框
- **two-col 两栏**：标题 + 左右两栏文本框
- **end 结束页**：居中「谢谢」大字
- 坐标基于 doc.page（1280×720）比例，换页尺寸也能算
- 返回 2–4 个 TextNode（+ 可选 ShapeNode 装饰）

### P2. UI 应用
- TopBar 加「版式 ▾」按钮（`data-layout-trigger`）→ 4 个选项（`data-layout="cover|title-content|two-col|end"`）
- 点击 → **替换当前页的 nodes**（清空重建？还是插入？）：
  - 设计：点击后**把当前页 nodes 换成该版式的节点**（若当前页已有内容，给一次 confirm 吗？e2e 不要 window.confirm — 用非阻塞：直接替换并进撤销栈，Ctrl+Z 可回退）
  - 走 replaceDoc/applyDoc 一步撤销
- **⚠️ 顶栏视口**：加按钮前先量 `[data-ape-present]` 的 right 是否 <= 1440（坑 72/74），不够就调 .tb-btn padding
- 新增 e2e `tests/e2e/verify-gap1e.mjs` ✓

---

## 2. 验收标准

- typecheck exit 0、build:desktop exit 0、e2e PASS（既有 154+ 新增）、verify-shapes 68/68
- 新断言：4 种版式各自点击 → 当前页 nodes 换掉、出现对应文本（标题文案）；Ctrl+Z 一步回退；导出的 HTML 含版式内容

---

## 3. 写作用域

**允许写：** `src/model/factory.ts`、`src/components/TopBar.tsx`、`src/styles.css`、`tests/e2e/verify-gap1e.mjs`（新）、`tests/e2e/groups.mjs`
**可能还要：** `src/components/Inspector.tsx`（若非必要不改）
**不许碰：** `src/model/types.ts`、`src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`

---

## 4. 交付

写 `HANDOFF-GAP1E.md`（四节），聊天回「已写入 HANDOFF-GAP1E.md」+ e2e 数字。

开始。
