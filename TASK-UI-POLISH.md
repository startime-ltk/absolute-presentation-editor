# 任务书 · UI-POLISH：美术 UI 风格完善（unslop polish mode）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.8.0 已发（HEAD 15cfe02，e2e 335/335）
> 审计与方向：`F:\deepseekharne-workspace\temp\ape-ui-audit.md`（**先读这个文件**，含五条方向 + 9 条审计 + 功能归类）

---

## 0. 硬约束（最高优先级）

1. **不破坏 e2e 335 条断言**。具体：
   - 所有 `data-*` 属性一个不动、不新增/改名（e2e 靠它们定位）
   - 顶栏按钮的 DOM 顺序与 `.tb-group` 结构序号不变（G1/GAP1A 用 `clickNth('.tb-group', 0..4)`）
   - `.tb-btn` padding 现在是 3px（坑 72/74/77/78 一路挤下来的）——**不要加大到让放映按钮溢出 1440 视口**。e2e 有断言 `[data-ape-present]` right ≤ 1440 + scrollW=clientW=1440
   - 右栏宽度 220px 若改，注意 e2e 可能有坐标断言（先 grep 确认）
2. **不新增运行时依赖**
3. **保持 core promise**：无渐变、无发光、无 emoji 图标、无彩色阴影（现有系统已经守得很干净，别破坏）
4. 不动 electron-builder / package.json / model / store / 测试文件

---

## 1. 任务目标（按 unslop passes 顺序，light slop polish）

> **⚠️ Lead 更新（撤销上面的生图替换要求）**：已评估生成的位图（照片质感 + 需裁水印），
> 与编辑器矢量 UI 不搭；你已写的 SVG 版更轻、随缩放清晰、完全用 :root 变量，**保留 SVG 版**。
> 生图仅作候选留档，不进产品。继续按原契约用内联 SVG，不要改成图片。

### A. 空状态引导（最大收益，截图里是死白画布）
- 新建 `src/components/EmptyState.tsx`：文档无节点时（`slide.nodes.length === 0`，且不在放映/不在拖动）在画布中央显示一张**代码绘制的 SVG 插画**（无生图工具，用内联 SVG）：
  - 场景：排版工作台俯视——一张米白纸卡（白色 #fff + hairline 边框），卡上几行克制的灰色排版线 + 一块赤陶色（var(--accent)）标题块；旁边一支细铅笔 + 一把直尺（细线，暖灰）
  - 下方一行克制文案：「从插入文本开始」+ 一行小字「或拖入图片 · 按 Ctrl+N 新建」
  - 颜色全部来自 :root 变量（暖灰中性 + 赤陶 accent），**无渐变、无发光、无 emoji**
- 落点：在 `Canvas.tsx` 的 `.canvas-page` 内、`canvas-layer` 之前（z 在节点下），`pointer-events:none`、无 `data-node-id`、不影响选中/拖拽/命中
- **只在空文档显示**：`nodes.length === 0` 时渲染，有任何节点即消失（e2e 大量测试从空文档插入节点，插入后引导必须消失，否则可能干扰截图/命中——pointer-events:none 保证不干扰）

### B. CSS polish（styles.css，精确修改，不整文件覆写）
按审计文件逐条修：
1. **Spacing**：右栏 `.ape-rail` 220px → 先 grep e2e 确认无坐标断言再决定（若有断言保持 220，改内部 padding）；信息区块间距统一 12/16；顶栏按钮内部改紧凑但**总宽不溢出**
2. **Color**：保持暖灰 + 赤陶。让「放映」按钮 `[data-ape-present]` 成为唯一 accent 强调（现在所有按钮等权）——用 `.tb-btn[data-ape-present] { background: var(--accent); color:#fff; border-color: var(--accent) }`，其 hover 用稍深的赤陶（不能用渐变）
3. **Type**：`body` line-height 1.45 → 1.6（中文）；字号层级收拢，减少杂多的 font-size 值（能合并的合并）
4. **状态栏**：工具入口（检查/快捷键）右对齐——`.ape-status` 里给它们加 `margin-left:auto` 的容器（需改 App.tsx 吗？**尽量只用 CSS**：给 `[data-spellcheck-btn]` 加 `margin-left:auto`）
5. **右栏区块**：标题（.insp-title）层级强化——字重/颜色/上间距统一，让「页面/画布/切换效果/节/母版/主题」读起来分组
6. **Details**：focus ring 统一（现有的 `box-shadow: 0 0 0 2px rgba(168,68,42,...)` 是 accent 环，保留但确认所有输入控件一致）；nested radius 检查

### C. 功能归类（DOM 不动，靠视觉 + title）
- 顶栏已有 `.tb-sep` 细线分组，把每组的 title 加上「文件 / 插入 / 编辑 / 视图 / 导出」前缀提示（改 title 文案，不改按钮文本——e2e 不依赖 title）

---

## 2. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS 335/335（**一条都不能挂**，这是本任务红线）
- `node tests/e2e/verify-shapes.mjs` 68/68
- 截图对比：改完再截一张（用项目根的 `temp-ui-shot.mjs`，输出路径改成新版），确认空画布有引导插画、放映按钮是赤陶强调、右栏不再拥挤

---

## 3. 写作用域

**允许写：** `src/styles.css`（精确修改）、`src/components/EmptyState.tsx`（新）、`src/components/Canvas.tsx`（只加空状态挂载，不碰指针逻辑）
**不许碰：** TopBar.tsx（顶栏 DOM/序号绝对不动——功能归类只靠 title 的话 title 在 TopBar.tsx，那允许改 title 字符串但不许改结构/顺序/data-*）、App.tsx、model/*、store/*、export/*、electron/*、package.json、tests/*、文档

---

## 4. 交付

写 `HANDOFF-UI-POLISH.md`（四节），聊天回「已写入 HANDOFF-UI-POLISH.md」+ e2e 数字 + 改了哪些审计项。

开始。
