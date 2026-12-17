# 任务书 · S14-BC（静态降级版 + 性能测量）

> 这是 S14 的 B/C 部分。另一份 `TASK-S14-A.md` 由另一个执行体并行做，写作用域不重叠。
> 签发：Lead / 日期：2026-12-17

工作目录：`F:\deepseekharne-workspace\absolute-presentation-editor`

## 开工必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `src/export/renderHTML.ts` —— 静态版必须复用它的渲染函数
3. `BACKLOG.md` —— F3 的原始描述

---

## B · 静态降级版导出（1 天）

### 定义

**静态降级版 = 无 JavaScript、所有页顺序铺开、可滚动可打印的单文件 HTML。**

用途：老浏览器、邮件正文、归档、不支持脚本的阅读器。

**不是**放映版的简化版——它**没有翻页交互**，所有页从上到下排列，像一份长文档。

### 实现

在 `src/export/renderHTML.ts` 加：

```ts
export function renderStaticHTML(doc: Doc): string
```

**必须复用** `renderSlide` / `textBoxStyle` / `resolveColor` 等现有渲染函数。**不许另写一套节点渲染**——静态版和放映版的差别只在"壳"，不在"内容"。

| 项 | 放映版 | 静态版 |
|---|---|---|
| 脚本 | 内联放映脚本 | **完全没有 `<script>`** |
| 页容器 | 只有当前页显示 | 所有页 `display:block` 顺序排列 |
| 缩放 | `transform:scale()` | 固定 1280×720，页面自然宽度可滚动 |
| 页码/打印按钮/缺字提示 | 有 | 全无 |
| 字体 | 内嵌 | **仍然内嵌**（复用同一份字体 CSS） |
| 图片 | data URL | 相同 |

每页之间加 24px 间距或浅分隔线，明确页边界。

静态版若需要自己的 CSS，写进 `renderStaticHTML` 返回的 `<style>` 里——**不要改 `styleSheet.ts`**（那是放映版的）。

### 入口

顶栏「导出」旁边加按钮「导出静态版」，`title="导出无脚本的静态 HTML（老浏览器 / 邮件 / 归档）"`。点击后落一个 `.html` 文件，文件名加 `-static` 后缀。

### 验收

| # | 动作 | 期望 |
|---|---|---|
| 1 | 做 3 页，点「导出静态版」 | 落一个 `.html` |
| 2 | 产物搜 `<script` | **零命中** |
| 3 | 产物搜 `onclick=` | **零命中**（内联事件也算脚本） |
| 4 | 产物搜 `http://` / `https://` | 零命中 |
| 5 | 产物含两段 `@font-face` | 有（字体仍内嵌） |
| 6 | `file://` 打开 | 3 页从上到下全部可见，无白屏 |
| 7 | 框选文字 | 可选中（真文本） |
| 8 | **CDP 禁用 JS 后打开** | 仍显示全部内容（这才是"静态"的定义） |
| 9 | 对比放映版同页 | 布局几何偏差 ≤ 2px |

---

## C · 性能测量（1 天，**纯测量，不改代码**）

### 性质

这一轮**不改任何代码**。只生成测试文档、测量、记录数字。

发现问题**只报告，不修**——架构级决策要单独评估。

### 测什么

CDP + `performance.now()`，三档文档：

| 档 | 内容 |
|---|---|
| 小 | 1 页 10 个对象（文本/形状/线条混合） |
| 中 | 1 页 100 个对象 |
| 大 | 20 页 × 30 个对象 = 600 个对象 |

| 指标 | 方法 |
|---|---|
| 首屏渲染 | `Page.navigate` 到首个节点出现 |
| 拖动响应 | 拖一个节点 60 帧，`requestAnimationFrame` 记录每帧间隔，取 p50/p95/max |
| 选中响应 | 点击到选中框出现 |
| 撤销响应 | 撤销一步到 DOM 更新完成 |
| 导出耗时 | 点到文件落盘（含字体加载） |
| 内存 | `performance.memory.usedJSHeapSize`（可用时） |

参考阈值（不是硬性 pass/fail）：

| 指标 | 可接受 | 关注 |
|---|---|---|
| 100 对象拖动 p95 | < 33ms | > 50ms |
| 100 对象选中 | < 100ms | > 200ms |
| 600 对象首屏 | < 3s | > 5s |
| 导出（含字体） | < 5s | > 10s |

### 输出

写 `HANDOFF-S14-BC.md`，四节 + 第五节「性能测量」：三档 × 各指标的**真实数字**表格 + 一句结论（「可支撑典型文档（≤100 对象/页）」或「在 N 个对象时明显掉帧，建议评估 XXX」）。

**不许**为了让数字好看而挑文档或重复测取最好值。测三档就报三档。

---

## 文件边界

**允许改**：`src/export/renderHTML.ts`、`src/components/TopBar.tsx`、`src/styles.css`。

**绝对不许动**：`src/model/*`、`src/components/Canvas.tsx`、`src/components/canvas/*`、`src/components/TableCellEditor.tsx`、`src/export/styleSheet.ts`、`src/export/runtime.ts`、`package.json`（前者另一执行体在动，后几者是放映版冻结）。

## 禁止

- 不许加依赖
- 不许改 `types.ts`
- 静态版不许另写节点渲染
- 静态版不许留任何 `<script>` 或 `onclick=`
- 性能测量不许改代码、不许挑数据
- 不许留 TODO
- **不许自行 git commit / push**

## 交付

`npx tsc --noEmit` + `npx vite build` 双 exit 0，真实浏览器验 B 段 9 条，性能测三档。
聊天回一句「S14-BC 完成」，把关键数字贴出来，不贴文件全文。

⚠️ 测试：`vite build` + `vite preview --port 4173`，不用 dev server。
⚠️ 验证脚本用 `data-*` / class 定位，别用按钮文案（已误判三次）。
⚠️ 本机 CDP 的 `Page.printToPDF` 报 `Printing is not available`，本轮用不到，别试。
