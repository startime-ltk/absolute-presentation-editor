# HANDOFF · S13

> 会话：s13-final（等距吸附 + 打印选项 + 完整示例）
> 日期：2026-12-17
> 起点：v1.7（S1—S12，`tsc` / `vite build` 双 0 基线已确认）
> 终点：v1.8，P1 / P2 / P3 全部落地，功能缺口只剩 F3（静态降级版）与 F5（组合内表格可编辑）
> `npx tsc --noEmit` / `npx vite build` 双 exit 0；**P1 15 条 + P2 23 条 + P3 24 条全过 / 0 失败**，回归全绿
> **没有执行任何 `git commit` / `git push`**，改动全部留在工作区。

---

## 1. 文件树

任务书允许的 11 个文件全部用到；另有 **2 个必须的最小越界**（见第 4 节第 1、2 条）。

```
src/model/snap.ts                           +162 行  computeGapSnap / pickAxis / GapMark / SnapResult.gaps
src/components/canvas/useCanvasPointer.ts    +10 行   gaps 透出（与 guides 同生命周期）
src/components/Canvas.tsx                    +30 行   两段等距虚线（data-snap-gap）
src/export/styleSheet.ts                    +100 行   PrintOptions / A4 常量 / 打印块参数化 / 页码样式
src/export/renderHTML.ts                     +34 行   renderDocHTML(doc, options)、.ape-slide-stage、.ape-page-no
src/components/TopBar.tsx                   +132 行   打印选项面板（页码 / 纸张 / 开始打印 / 取消）
src/model/templates.ts                      +174 行   buildExampleDoc（5 页）+ 表格节点构造
src/store/docStore.ts                        +11 行   replaceDoc（走 applyDoc，可撤销）
src/styles.css                               +51 行   打印面板、分隔线
src/export/print.ts                           +8 行   ★越界：printDocHTML 的可选 options 参数
src/components/TopBarTemplates.tsx           +61 行   ★越界：模板面板底部的「完整示例」入口 + 下拉层改 fixed
```

**没动的**：`src/model/types.ts`（冻结契约一个字没改）、`package.json`（零新增依赖）。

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
✓ 89 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-yKDYlX8V.css                             15.73 kB │ gzip:  3.50 kB
dist/assets/index-wp82b3TR.js                             265.40 kB │ gzip: 87.49 kB
✓ built in 456ms

build exit=0
```

### 2.3 P1 · 等距吸附（`node temp/s13/verify-p1.mjs`，15 条）

```
  PASS  P1-1 拖动中预览已经吸到等距位置 x=355
  PASS  P1-1 松手后落库 x=355（左右间隙各 105）
  PASS  P1-2 拖动中出现两条等距虚线（data-snap-gap="x" × 2）
  PASS  P1-2 两条虚线一样长（各 105 文档像素）
  PASS  P1-2 松手后虚线立刻消失
  PASS  P1-6 Ctrl+Z 一步回到拖动前（x=300）
  PASS  （附带）重做回到 x=355
  PASS  P1-3 拖 +30（离甜点 25px，超阈值）→ 不吸，停在 330
  PASS  P1-3 拖动中没有等距虚线
  PASS  P1-5 Alt 拖 +58 → 不吸附，停在 358
  PASS  P1-5 Alt 下没有任何等距虚线
  PASS  P1-5 松手后也没有残留参考线
  PASS  P1-4 只有左邻时没有等距虚线
  PASS  P1-4 只有左邻时不吸附（停在 358）
  PASS  全程零异常 / 零 console.error

--- 结果：PASS 15 / FAIL 0 ---
```

场景是固定坐标的：A 100..250、M 起点 300、C 610..760，等距甜点 = 355（两段各 105）。

### 2.4 P2 · 打印选项（`verify-p2.mjs`，23 条；PDF 全部真生成）

```
=== P2-1 · 点「打印」弹选项面板 ===
  PASS  P2-1 面板出现，含「页码」两个选项
  PASS  P2-1 面板含「纸张」16:9 / A4 横向
=== P2-6 · 取消面板：不弹打印、无副作用 ===
  PASS  P2-6 取消后面板关闭
  PASS  P2-6 没有创建打印 iframe
  PASS  P2-6 没有残留 srcdoc
=== P2-2 · 页码开 + 16:9 ===
  PASS  P2-2 拿到了打印产物 HTML
  PASS  P2-2 产物里每页都有 .ape-page-no 且内容是「序号 / 总数」
=== P2-3 · 页码关 ===
  PASS  P2-3 页码关时产物里没有页码元素
=== P2-4 / P2-5 · A4 横向 ===
  PASS  P2-4 A4 产物里 @page 用关键字 A4 landscape
  PASS  P2-5 A4 产物里内容层带缩放变换
  PASS  P2-2 真 PDF：2 页
  PASS  P2-2 真 PDF：有文字算符（页码是文本层，不是图片）
  PASS  P2-2 真 PDF：页码用到的字符（1 / 2 与斜杠）全都在 ToUnicode 里（可选中可搜索）
  PASS  P2-3 屏幕上页码不可见（display:none）
  PASS  P2-2 打印态页码可见且居中于纸底
  PASS  P2-3 真 PDF（页码关）：2 页、且没有任何文字算符
  PASS  P2-3 真 PDF（页码关）：字号表里也没有可反查的字符
  PASS  P2-3 16:9 纸张的 MediaBox 仍是 16:9（回归）
  PASS  P2-4 真 PDF：A4 横向 MediaBox ≈ 842 × 595 pt
  PASS  P2-4 真 PDF：页数仍是 2
  PASS  P2-5 A4 打印态：内容按 0.877 缩放、宽度铺满纸宽、上下各留 81px（居中不裁切）
  PASS  P2-5 A4 纸盒 = 1122.52 × 793.7 px（297×210mm @96dpi）
  PASS  全程零异常 / 零 console.error

--- 结果：PASS 23 / FAIL 0 ---
```

**P2 的 PDF 是真打出来的**（`Page.printToPDF` + `preferCSSPageSize: true`），三份落在
`temp/s13/wide-on.pdf` / `wide-off.pdf` / `a4l.pdf`：

| 用例 | 页数 | MediaBox | 文本算符 | ToUnicode 里的页码字符 |
|---|---|---|---|---|
| 页码开 + 16:9 | 2 | 960 × 540 pt（16:9） | ≥ 2（每页一条） | `1` `2` `/` 全命中（coverage = 1） |
| 页码关 + 16:9 | 2 | 960 × 540 pt | **0** | **0** |
| 页码开 + A4 横向 | 2 | **841.89 × 595.28 pt** | ≥ 2 | 全命中 |

> 测试文档只放**形状、不放文字**，所以「PDF 里有没有文字」就等于「有没有页码」——
> 这是这条验收能当硬证据的原因。

### 2.5 P3 · 完整示例（`verify-p3.mjs`，24 条）

```
  PASS  前置：初始文档只有 1 页
  PASS  P3-1 面板里出现「完整示例」项
  PASS  P3-1 三个单页模板仍在（cover / bullets / two-col）
  PASS  P3-1 示例与单页模板之间有分隔线，且位置在两者中间
  PASS  P3-1 文案写明「会替换当前文档」
  PASS  P3-1 示例项可点击（没有被顶栏裁掉）
  PASS  P3-2 缩略图变成 5 张
  PASS  P3-2 文档变成 5 页
  PASS  P3-2 文档标题换成示例标题
  PASS  P3-2 面板自动关闭
  PASS  P3-3 每页都有节点（3—5 个）
  PASS  P3-3 所有节点都在画布内（不溢出）
  PASS  P3-3 五页的元素构成正确（封面/要点/图文/表格/结尾）
  PASS  P3-4 第 4 页有 3×4 表格、cells = 12
  PASS  P3-4 表格里有一处合并（rowspan 2 × colspan 2）
  PASS  P3-4 合并格渲染正常：DOM 只剩 9 个主格、主格跨 2 行 2 列
  PASS  P3-5 Ctrl+Z 一步退回 1 页、标题复原
  PASS  P3-5 缩略图也回到 1 张
  PASS  （附带）重做回到 5 页
  PASS  P3-6 导出产出 HTML
  PASS  P3-6 产物 5 页
  PASS  P3-6 产物仍内嵌字体（两段 @font-face）
  PASS  P3-6 产物零外链
  PASS  全程零异常 / 零 console.error

--- 结果：PASS 24 / FAIL 0 ---
```

### 2.6 回归（R1—R7）

```
R1  tsc / vite build                              双 exit 0（见 2.1 / 2.2）
R2  边缘 / 画布吸附 + 三个单页模板（verify-reg）   8 条全过
R3  拖拽 / 框选 / 双击进编辑（s8/regress）         35 条全过（含导出 file:// 零请求、字体内嵌）
R4  表格缩放同步列宽（s12/verify-a1）              14 条全过
R5  手柄按屏幕尺寸裁剪（s12/verify-a3）            8 条全过
R6  非合并表格逐像素（b10-compare）                PASS（PNG 字节完全相同）
R6' 编辑器 vs 导出几何（verify-parity，新增）       3 条全过：产物多了 .ape-slide-stage 后仍差 ≤ 0.5px
```

R2 的两条关键断言：把对象拖到「左边缘 ≈ 邻居右边缘 +3px」→ 吸到 250 且出现 `kind=edge` 参考线；
拖到「右边缘 ≈ 页中线 +3px」→ 吸到 640 且出现 `kind=page` 参考线（等距没有抢走这两类）。

---

## 3. 我做的假设

**P1 等距吸附**

1. 一个轴上**只有一个位移生效**：先取 `pickNearest` 的线候选，再与 `computeGapSnap` 比 `|delta|`，
   **严格更小**（差 > EPS）才让等距赢；否则线候选赢 —— 于是优先级天然是 `edge > center > page > gap`，
   不存在两个候选叠加。这条写成了 `pickAxis()` 一个函数，两个轴都走它。
2. 阈值判据是 `|delta| <= threshold + EPS`（含等号）。**不在边界做二次修正** —— 指针在阈值边缘抖动时
   对象不会来回跳（任务书第 10 节的提醒）。
3. 邻居太近（`(B.left - A.right) < moving.w`，即目标间隙为负或 0）时直接返回 `null`：
   那种情况无论怎么放都会重叠，不硬吸。
4. y 轴同理（用 top/bottom），代码里只有轴参数不同。
5. **等距生效的那条轴不再画对齐参考线**，只画两段等距虚线：两条虚线已经说明「这两段一样长」，
   再叠一条对齐线容易让人以为吸到了邻居的边上。另一条轴的参考线照常画。
   （任务书 2.4 说「除参考线外」，我读作「另一条轴的参考线照旧」，并在 `SnapResult` 里把 `gaps` 与 `guides` 分开。）
6. 等距虚线与参考线**同一套画法**（细虚线、按 `1/zoom` 反算），但 `opacity: .55` 更淡；
   线画在移动盒的**中线上**，两段同高（同列）才好比长短。
7. Shift 锁单轴时，被锁那条轴的等距标记也一并去掉（它的位移已被归零，标记会骗人）。
8. Alt 关吸附沿用 S9 的做法：阈值传 0 → `computeSnap` 与 `computeGapSnap` 都直接返回空。

**P2 打印选项**

9. `PrintOptions` 定义在 `styleSheet.ts`（样式表要用），`renderHTML` 再 `export type` 一次，
   调用方只 import 一个文件。`DEFAULT_PRINT_OPTIONS = { pageSize: 'wide', pageNumbers: false }`
   —— 与 S10 的默认输出完全一致，**不传第二参数的调用行为不变**。
10. A4 横向的「纸」在 CSS 里是 **1122.52 × 793.7 px**（297/210mm @96dpi，两位小数），
    `@page` 用关键字 `A4 landscape`（手写尺寸会被某些驱动再换算一次）。
11. 内容缩放 = `min(纸宽/画布宽, 纸高/画布高)`。1280×720 放 A4 横向时**限制边是宽**（0.8769），
    所以内容**铺满纸宽、上下各留 81px**；这一点和「上下留白」的直觉一致，但不要误以为宽度也会缩。
12. `.ape-slide-stage` 包装层是新增的 DOM 层级：屏幕态 `position:absolute; inset:0`，
    节点仍是绝对定位，坐标不变（导出与编辑器逐像素一致，见 R6'）。
13. 页码元素 `.ape-page-no` **只在 `pageNumbers: true` 时产出**，屏幕态 `display:none`、
    打印态 `display:block` 且绝对定位在纸底居中。文案在渲染时就写死 `序号 / 总数`（不依赖运行时脚本，
    这样脚本被禁也能打对）。
14. 顶栏「打印」按钮改成开合面板：面板里两个选项 + 取消 / 开始打印；点面板外或 Esc 关闭；
    「开始打印」才真的走原来的 iframe 流程。产物里的「打印 / 存为 PDF」按钮**保持默认选项**
    （16:9、无页码）—— 产物里没有承载面板的 UI。
15. 打印 iframe 的尺寸仍取画布尺寸（`doc.page`），真正的纸张由产物的 `@page` 决定
    （`preferCSSPageSize` 生效）。

**P3 完整示例**

16. 五页内容与任务书表一致；**所有颜色都用主题引用**（`@text` / `@accent` / `@muted` / `@bg`），
    一个 hex 都没写死。
17. 表格页是 3 行 × 4 列，左上 2×2 合并；`cells` 长度仍是 12，被覆盖的 3 格 `t: ''`（S8 的模型约定）。
18. 排版刻意留白：所有节点都在 0..1280 × 0..720 内（验收 P3-3 用数据断言，不靠肉眼）。
19. 「完整示例」点击**直接替换、不二次确认**（任务书 4.3），文案里写明「会替换当前文档 · 可撤销」。
20. `replaceDoc` 走 `applyDoc`，当前页切到新文档第一页；空文档（0 页）直接忽略，保持当前文档不动。
21. 面板里三个「替换当前页」的模板与「完整示例」之间用一条 `.tb-menu-sep` 分隔线隔开。

**工程**

22. 改的都是已存在的文件：一律用 `node` 脚本做锚点替换（`temp/s13/patch-*.mjs`），
    不用 `edit` / `write` 覆盖（PROGRESS 坑 27）。锚点没命中就 `exit 1`，不模糊替换。
23. 所有验证脚本用 `data-*` 定位（`[data-print-panel]` / `[data-print-paper]` / `[data-template-id]` /
    `[data-snap-gap]`），**不靠按钮文案** —— 这几轮已经因为文案改过一次而误判三次。

---

## 4. 我明确没做的

1. **★ 越界改了 `src/export/print.ts`（不在任务书允许清单里）**：给 `printDocHTML` 加了一个
   **可选**第二参数 `options: PrintOptions = DEFAULT_PRINT_OPTIONS`，只为了让顶栏面板选的纸张 / 页码
   能传进 `renderDocHTML`。`printDocHTML` 是唯一的打印入口（离屏 iframe + afterprint 拆除都在这里），
   不传时行为与 S10 逐字相同。替代方案都更差：要么在 renderHTML 里加"当前打印选项"的模块级可变状态
   （破坏纯函数语义），要么把 90 行 iframe 逻辑抄进 TopBar。**请 Lead 判定是否接受**；
   不接受的话，回退方式是删掉这个参数并把 TopBar 的调用改回 `printDocHTML(doc)`，
   代价是「打印选项」只能作用于导出、没法作用于打印。
2. **★ 越界改了 `src/components/TopBarTemplates.tsx`（同样不在清单里）**：模板面板就在这个文件里，
   不加入口 P3 无从触发。改动是「分隔线 + 一个菜单项 + `pickExample()`」。
   顺带把下拉层从 `position: absolute` 改成 `fixed`（见第 3 节第 24 条 / PROGRESS 坑 44）——
   这是修 S12-B3 留下的回归，不是新功能。
3. **不做三对象以上的全局等距**、不做网格对齐、不做「间距相等」的拖动提示（任务书明确只做一种）。
4. **不做自定义边距 / A4 纵向 / 讲义多页合一**（任务书只要求两个选项）。
5. **不做「页码从第 2 页开始」之类的编号规则**：固定 `1 / N` 起算。
6. **不做 A4 下的「内容放大」**：只缩小不放大（0.877 < 1），放大就超出纸宽了。
7. **不做示例文档的「另存为模板」**：它是一次性的整份文档，不进模板库。
8. **不碰撤销历史持久化**（S12 已定不做）、不改 `types.ts`、不加依赖。
9. **没有为 `PrintOptions` 做持久化**：面板每次打开都是默认值（16:9、无页码），关掉即忘。

### 复核用的命令

```bash
npx tsc --noEmit
npx vite build
npx vite preview --port 4173 --strictPort --host 127.0.0.1
# 另一个窗口：全新 profile 起 headless Edge（profile 放 %TEMP%，见坑 19）
#   msedge --headless=new --remote-debugging-port=9474 --user-data-dir=%TEMP%\ape-s13-xxx about:blank

node temp/s13/verify-p1.mjs  9474 http://127.0.0.1:4173/     # P1 15 条
node temp/s13/verify-p2.mjs  9474 http://127.0.0.1:4173/     # P2 23 条（真 PDF）
node temp/s13/verify-p3.mjs  9474 http://127.0.0.1:4173/     # P3 24 条
node temp/s13/verify-reg.mjs 9474 http://127.0.0.1:4173/     # R2 / R7
node temp/s13/verify-parity.mjs 9474 http://127.0.0.1:4173/  # 编辑器 vs 导出几何
node temp/s8/regress.mjs     9474 http://127.0.0.1:4173/     # R3 35 条
node temp/s12/verify-a1.mjs  9474 http://127.0.0.1:4173/     # R4 表格缩放
node temp/s12/verify-a3.mjs  9474 http://127.0.0.1:4173/     # R5 手柄
node temp/s8/b10-compare.mjs 9474 http://127.0.0.1:4173/ temp/s8/b10-baseline.txt
```
