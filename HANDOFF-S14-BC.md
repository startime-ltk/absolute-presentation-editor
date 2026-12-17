# HANDOFF · S14-BC

> 会话：s14-bc（静态降级版导出 + 性能测量）
> 日期：2026-12-17
> 起点：v1.8（S1—S13），`TASK-S14-BC.md` 为唯一契约
> 终点：B 段 9 条验收全过（19 条断言 / 0 失败），C 段三档真实测量完成
> `npx tsc --noEmit` / `npx vite build` 双 exit 0
> **没有执行任何 `git commit` / `git push`**，改动全部留在工作区。

---

## 1. 文件树

只允许改的三个文件，实际只动了两个：

```
src/export/renderHTML.ts    +103 行  STATIC_SHELL_CSS / staticExportFileName / renderStaticHTML
src/components/TopBar.tsx    +52 行  saveHtmlFile 共用下载、onExportStatic、data-export-static 按钮
src/styles.css                 0 行  新按钮直接复用 .tb-btn，无需新增样式（契约允许改，但没有必要）
```

测试与交接产物（都在 `temp/s14bc/`，不进构建）：

```
temp/s14bc/lib.mjs                 CDP 公共库 + Doc 生成器 + 下载等待
temp/s14bc/verify-b.mjs            B 段 19 条端到端断言
temp/s14bc/perf.mjs                C 段三档性能测量（纯测量）
temp/s14bc/perf-results.json       原始测量数据
temp/s14bc/verify-b-results.json   B 段断言明细
temp/s14bc/static-jsdisabled.png   JS 禁用下打开产物的真实截图
```

**没动的**：`src/model/types.ts`（冻结契约一个字没改）、`package.json`（零新增依赖）、
`src/export/styleSheet.ts` / `src/export/runtime.ts`（放映版冻结）、
`src/model/*` / `src/store/*` / `Canvas.tsx` / `useCanvasPointer.ts` / `TableCellEditor.tsx`（并行任务作用域）。

---

## 2. 自检输出

### 2.1 `npx tsc --noEmit`

```
$ npx tsc --noEmit
（无输出）
tsc exit=0
```

### 2.2 `npx vite build`

```
$ npx vite build
vite v5.4.21 building for production...
transforming...
✓ 85 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-yKDYlX8V.css                             15.73 kB │ gzip:  3.50 kB
dist/assets/index-DX0iNDBq.js                             268.77 kB │ gzip: 88.42 kB
✓ built in 451ms
build exit=0
```

测试用 `vite preview --port 4173`（4173 上已有服务当前 dist 的实例，直接复用），**没有用 dev server**。
并行任务在测量之后改了 `useCanvasPointer.ts`，随后重跑双自检仍是 `TSC_EXIT=0` / `BUILD_EXIT=0`；
B 段与 C 段的数字来自测量当时的 bundle `index-oICm8BYN.js`，重构建产物为 `index-DX0iNDBq.js`。
按契约「不许重复测取最好值」，没有用重构建再跑一遍替换数字。

### 2.3 B 段验收（`node temp/s14bc/verify-b.mjs`，19 条 / 0 失败）

```
PASS 注入 Doc 后当前页 3 个节点渲染 :: ready=true
PASS 按钮 title 符合契约 :: 导出无脚本的静态 HTML（老浏览器 / 邮件 / 归档）
PASS 验收1 点击后落 .html 文件 :: ape-静态版验收-<stamp>-static.html
PASS 文件名带 -static 后缀
PASS 验收2 零 <script :: 命中 0
PASS 验收3 零 onclick= :: 命中 0
PASS 验收4 零 http(s) 外链 :: 命中 0
PASS 验收5 两段 @font-face :: 命中 2
PASS 三页全部铺开（section.ape-slide=3） :: 命中 3
PASS 产物含中文真文本 :: 对象 0 出现 true
PASS 放映版导出成功（几何对比用）
PASS 验收8 JS 禁用后仍有 3 页 DOM :: nodeIds=3
PASS 验收6 每页 1280×720 且 display:block :: [{"w":1280,"h":720,"top":16,"display":"block","position":"relative"},{"w":1280,"h":720,"top":760,"display":"block","position":"relative"},{"w":1280,"h":720,"top":1504,"display":"block","position":"relative"}]
PASS 验收6 三页顺序向下铺开 :: 16,760,1504
PASS 验收7 文本是真 DOM 文本节点 :: span=9
PASS 验收7 文本可选中 (user-select:text) :: text
PASS 验收2 DOM 层零 script 元素 :: script=0
PASS 验收9 同页几何偏差 ≤ 2px :: max=0.00px
PASS 验收9 排版样式逐项一致 :: mismatch=0
DONE pass=19 fail=0
```

**关键一条**：JS 禁用是在新 target 上 `Emulation.setScriptExecutionDisabled({value:true})` 之后
再 `Page.navigate` 到 `file://` 产物；所有断言走 CDP 的 `DOM` / `CSS` 域，不依赖页面脚本。
截图 `temp/s14bc/static-jsdisabled.png` 可见三页从上到下排开（第一屏两页的首部已经在视口里）。

### 2.4 C 段测量脚本（`node temp/s14bc/perf.mjs`）

三档文档全部经 `localStorage.setItem('ape.doc.v1', JSON.stringify(doc))` 在 document-start 注入，
没有靠 UI 点 600 次。每档只跑一次，原始数据见 `temp/s14bc/perf-results.json`。

```
===== 小档 1页×10对象 =====
首屏 51.2 ms; 当前页节点 10 (期望 10); Doc JSON 1924 B
拖动 p50=7 p95=42 max=111.2 ms (66 帧, moved=true)
选中 3.8 ms (点击前 handles=0)
撤销 1.6 ms (DOM 变化=true)
导出 204.1 ms, 3824652 B

===== 中档 1页×100对象 =====
首屏 18.8 ms; 当前页节点 100 (期望 100); Doc JSON 16017 B
拖动 p50=6.9 p95=7 max=26 ms (62 帧, moved=true)
选中 3.3 ms (点击前 handles=0)
撤销 1.9 ms (DOM 变化=true)
导出 139.1 ms, 3874612 B

===== 大档 20页×30对象 =====
首屏 19.7 ms; 当前页节点 30 (期望 30); Doc JSON 94980 B
拖动 p50=6.9 p95=7 max=7 ms (61 帧, moved=true)
选中 3.3 ms (点击前 handles=0)
撤销 4.3 ms (DOM 变化=true)
导出 140.3 ms, 4154104 B

DONE success
```

---

## 3. 我做的假设

1. **静态版的 CSS 复用方式**：`renderStaticHTML` 先取 `buildStyleSheet(doc, fontCss, staticOptions)`
   的全部 CSS（@font-face、字体栈、线段箭头 `::after`、打印 `@page` 都在这里），再在**同一个
   `<style>` 里追加** `STATIC_SHELL_CSS` 覆盖放映壳。这样没有另写一套节点渲染，也没有改
   `styleSheet.ts` / `runtime.ts`；契约说的「静态版自己的 CSS 写进 renderStaticHTML 返回的
   `<style>`」按这条理解执行。
2. **固定选项**：静态版写死 `{ pageSize: 'wide', pageNumbers: false }`。契约明确要求「页码 / 打印
   按钮 / 缺字提示全无」，所以不把打印选项暴露成参数。
3. **页边界**：每页 24px 下间距（`margin: 0 auto 24px`），最后一页清零；打印媒体里把间距与
   body padding 全部清零，避免多出空白页。实测三页 top 为 16 / 760 / 1504，间隔恒为 744 = 720 + 24。
4. **文件名**：`staticExportFileName(doc)` 在 `exportFileName(doc)` 的结果上把 `.html` 换成
   `-static.html`，标题清洗 / 时间戳规则与放映版完全共用。
5. **字体策略不变**：沿用 `fontsUsedBy` + `embeddedFontCss()`。纯形状文档仍不嵌字体（避免白背
   3.6MB）；有文本的文档两段 `@font-face` 与放映版逐字相同。
6. **几何对比口径**：取导出产物里前 3 个 `[data-node-type]` 的 `offsetLeft/Top/Width/Height`
   与计算样式（字号 / 行高 / 字重 / 颜色 / 对齐 / 文本）逐项比。`offset*` 是布局值，不受放映版
   `transform: scale()` 影响，所以这是「同页几何」的正确口径；实测最大偏差 0.00px。
7. **禁用 JS 的判定口径**：不能只看源码里没有 `<script`，所以用 CDP 在页面脚本被禁真的前提下
   打开 `file://` 产物，用 DOM/CSS 域读三页盒子与文本 span。这条是「静态」的定义本身。
8. **注入方式**：document-start 脚本写 `localStorage` 并挂首节点 MutationObserver 记
   `performance.now()`，绕开 `beforeunload → flushSave()` 把注入文档写回去的坑（PROGRESS 坑 23）。
9. **导出耗时口径**：点击 `[data-export="true"]` 到下载目录出现 `.html` 文件；每档导航都会重新
   加载模块，所以三档都各自付了字体加载的成本。数字是单次测量，没有重复取最好值。
10. **大档首屏只统计当前页**：现有 `Canvas` 只渲染 `currentSlideId` 那一页的节点，所以 600 对象
    文档首屏 DOM 里是 30 个节点。这是既有设计，不是测量口径问题，如实记录。

---

## 4. 我明确没做的

1. **C 段没有修任何性能问题**。任务书要求纯测量；发现的东西只报告，架构级决策留给 Lead。
2. **没有改 `src/styles.css`**。新按钮复用已有 `.tb-btn` / `.tb-btn:disabled`，无需新增样式。
3. **没有碰并行任务的文件**：`Canvas.tsx` / `useCanvasPointer.ts` / `TableCellEditor.tsx` /
   `src/model/*` / `src/store/*`。
4. **没有动放映版冻结文件**：`styleSheet.ts` / `runtime.ts`。静态版只是调用 `buildStyleSheet`。
5. **没有改 `types.ts`、没有加依赖、没有留下未完成标记**。
6. **没有用 `Page.printToPDF`**（契约明确说本轮用不到），也没有用 dev server。
7. **没有 git commit / git push**，所有改动都在工作区等 Lead 统一提交。

---

## 5. 性能测量

三档 × 各指标的真实数字（CDP + `performance.now()`，每档只测一次）：

| 档 | 文档 | Doc JSON | 首屏 | 拖动 p50 | 拖动 p95 | 拖动 max | 选中 | 撤销 | 导出（含字体） | 内存 usedJSHeapSize |
|---|---|---|---|---|---|---|---|---|---|---|
| 小 | 1 页 × 10 对象 | 1,924 B | 51.2 ms | 7.00 ms | 42.00 ms | 111.20 ms | 3.8 ms | 1.6 ms | 204.1 ms / 3.65 MB | 20.04 MB |
| 中 | 1 页 × 100 对象 | 16,017 B | 18.8 ms | 6.90 ms | 7.00 ms | 26.00 ms | 3.3 ms | 1.9 ms | 139.1 ms / 3.69 MB | 25.69 MB |
| 大 | 20 页 × 30 对象（600） | 94,980 B | 19.7 ms | 6.90 ms | 7.00 ms | 7.00 ms | 3.3 ms | 4.3 ms | 140.3 ms / 3.96 MB | 29.76 MB |

对照契约参考阈值：100 对象拖动 p95 7.00 ms（可接受 < 33 ms）、100 对象选中 3.3 ms
（可接受 < 100 ms）、600 对象首屏 19.7 ms（可接受 < 3 s）、导出最长 204.1 ms（可接受 < 5 s）。
小档的 max 111.20 ms 出现在全新浏览器的第一档、第一帧采样，属于冷启动样本；按契约要求原样
上报，没有重测替换。

**结论：可支撑典型文档（≤100 对象/页）**，三档全部指标均低于契约的「关注」线，没有需要立刻
评估的架构级瓶颈。
