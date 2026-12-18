# 任务书 · GAP1A：形状库扩充（契约解锁版）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`

---

## 0. 契约解锁说明（Lead 决策）

用户明确要求按差距1/2/3补齐 vs WPS/PPT 的功能。形状库是差距1第一项，用 group 组合硬凑（如五角星用三角形拼）效果差、不符合"正经 PPT 编辑器"目标。

**Lead 决定：审慎扩展冻结契约**——只加**可选字段/字面量**，不改现有字段语义，保持向后兼容（旧文档照常打开）。

---

## 1. 唯一允许的 types.ts 改动

`ShapeNode.shape` 从：
```ts
shape: 'rect' | 'ellipse' | 'triangle';
```
改为：
```ts
shape: 'rect' | 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'star5' | 'arrowRight' | 'arrowLeft' | 'arrowUp' | 'arrowDown' | 'chevron' | 'callout' | 'cross' | 'trapezoid' | 'parallelogram' | 'cylinder' | 'cloud';
```

**只加字面量，不动其他任何一行。** 这是契约的唯一改动点。

---

## 2. 任务目标

### 2.1 绘制（NodeView.tsx）
用 CSS `clip-path` 实现新形状（浏览器原生、绝对定位、导出 HTML 天然一致）：
- diamond: `polygon(50% 0, 100% 50%, 50% 100%, 0 50%)`
- hexagon: `polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)`
- star5: `polygon(...)` 五角星坐标
- arrowRight/Left/Up/Down: 箭头多边形
- chevron: `polygon(0 0, 60% 0, 100% 50%, 60% 100%, 0 100%, 40% 50%)`
- callout: 圆角矩形 + 小三角（可用 clip-path 或伪元素）
- cross: 十字多边形
- trapezoid/parallelogram/cylinder/cloud: 各自 clip-path

**关键**：`clip-path` 是 CSS 属性，导出 HTML 时跟着 style 走，在任何现代浏览器/Chromium 里渲染一致——符合核心承诺。

### 2.2 工厂（factory.ts）
`createShapeNode` 的 `shape` 参数扩到新字面量；默认值仍是 rect。

### 2.3 UI（TopBar.tsx 或新组件）
"插入形状"按钮改成下拉面板，列出 16 种形状，点击插入。用 `data-shape="<name>"` 标记。

### 2.4 导出/导入兼容
- PPTX 导出：新形状映射到 OOXML preset geometry（如 `diamond`/`hexagon`/`star5` 都有对应 `<a:prstGeom prst="...">`），导入时反向映射
- 导出 HTML/静态版：clip-path 跟着 style 走，自动兼容

---

## 3. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS 57/57（现有断言不能挂）
- 新增 e2e 断言（新文件）：每个新形状插入 → 渲染 → CSS clip-path 生效 → 撤销
- PPTX round-trip：新形状导出再导入，类型保持（至少 diamond/hexagon/star5/arrow 四种）

---

## 4. 写作用域

**允许写：**
- `src/model/types.ts`（**仅** `shape` 字面量联合那一行，加 16 个新值）
- `src/model/factory.ts`
- `src/components/NodeView.tsx`
- `src/components/TopBar.tsx`（形状下拉面板，精确插入，不整文件覆写——GAP2 也在改 TopBar）
- `src/export/pptx.ts`、`src/import/pptx.ts`（形状映射）
- `src/styles.css`（精确插入，不覆写）
- `tests/e2e/verify-shapes.mjs`（新建）

**不许碰：**
- `src/model/ops.ts`、`src/model/serialize.ts`（GAP2 在用）
- `src/components/Inspector.tsx`、`src/components/inspector/*`（GAP2 在用）
- `src/components/Canvas.tsx`、`src/store/uiStore.ts`（GAP2 在用）
- `electron/*`、`package.json`、文档

---

## 5. 交付

写 `HANDOFF-GAP1A.md`（四节），聊天回「已写入 HANDOFF-GAP1A.md」+ e2e 结果。

开始。

## 6. Lead 授权记录（2026-12-18 16:22）

**serialize.ts 已由 Lead 授权并直接修复**：`SHAPES` 常量第 89 行从 3 个扩到 17 个，与 types.ts 完全一致。
GAP2 未碰该文件（git 确认），此改动仅一行，不影响 GAP2 任务。
GAP1A 不需要再改 serialize.ts；请重跑 verify-shapes.mjs 确认全绿后继续交付。