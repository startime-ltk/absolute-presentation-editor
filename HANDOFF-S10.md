# HANDOFF · S10（打印 / PDF）

> 会话：`s10-print` ｜ 日期：2026-12-17 ｜ 契约：`TASK-S10.md`（204 行，唯一契约）
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor` ｜ 版本：v1.4 → **v1.5**
> 结论：**A / B 两段全部落地，57 条 CDP 断言全过，真实 `Page.printToPDF` 出 3 页**。
> 没有自研 PDF 生成器，没有加依赖，没动 `types.ts` / `model/*` / `docStore.ts` / `package.json`，没有 git commit / push。

---

## 1. 文件树与改动量

### 1.1 新建（契约第 4 节允许的范围内）

| 文件 | 行数 | 作用 |
|---|---|---|
| `src/export/print.ts` | 153 | 「导出 PDF」的全部实现：读字体 → 渲染同一份导出 HTML → 离屏 iframe → `contentWindow.print()` → `afterprint` 后销毁 |
| `HANDOFF-S10.md` | — | 本文件 |

`temp/s10/`（中间产物，按约定不清理）：

| 文件 | 说明 |
|---|---|
| `verify.mjs` | 主验收脚本，57 条断言（任务书第 6 节 1—12 条全覆盖）|
| `pdf-lib.mjs` | 手写最小 PDF 解析：页数 / MediaBox / 文本算子 / ToUnicode 覆盖率（零依赖）|
| `pdf-text.mjs` | 上面那个的 CLI 外壳，人工排查用 |
| `shots.mjs` + `shot-print-3pages.png` / `shot-print-btn.png` / `shot-topbar.png` | 目检截图 |
| `patch-verify*.mjs` / `patch-progress.mjs` / `patch-backlog.mjs` | 一次锚点一处替换的修订脚本（锚点没命中即 `exit 1`）|
| `artifact.html`（3.65 MB）/ `artifact.pdf`（67 KB） | 本轮真实产物与真实 PDF，可直接双击打开看 |
| `tsc.log`（0 字节）/ `build.log` / `verify.log` / `preview.log` | 自检原始输出 |

### 1.2 修改（六份，全部在允许清单内）

```
 src/components/TopBar.tsx |  35 ++++++
 src/export/renderHTML.ts  |  12 +++
 src/export/runtime.ts     |  24 ++++++--
 src/export/styleSheet.ts  | 109 +++++++++++++++++++++++++++++-
 PROGRESS.md               |  86 ++++++++++++++++--
 BACKLOG.md                |  20 +++++-
 6 files changed, 275 insertions(+), 11 deletions(-)
```

逐条说明改了什么：

1. **`src/export/styleSheet.ts`（+109）** —— 追加 `printMediaBlock(doc)`（`@media print` 整块）与 `.ape-print-btn` 屏幕态样式；
   `#ape-warn` 的 `bottom` 由 `46px` 抬到 `82px`（给打印按钮让位，见假设 P4）。
2. **`src/export/renderHTML.ts`（+12）** —— body 里加 `PRINT_BUTTON_MARKUP`（一个 `.ape-print-btn` 按钮）。
   **不写 `onclick`**：绑定交给放映脚本，产物里仍然零内联事件。
3. **`src/export/runtime.ts`（+24/-11）** —— ① 新增 `inControls(target)`，click / dblclick 两处提前 return
   （否则点打印按钮会顺带翻页、双击会进全屏，见坑 35）；② 绑定 `.ape-print-btn` → `window.print()`。
4. **`src/components/TopBar.tsx`（+35）** —— `导出 PDF` 按钮（在「导出」右边）、`onExportPdf()`、`printing` 状态（连点防护）。
5. **`PROGRESS.md` / `BACKLOG.md`** —— 版本升 v1.5、能力表 67—70、坑 31—36、F4 改口、新增 F10 / U6。

**没碰**：`src/model/types.ts`、`src/model/*`、`src/store/docStore.ts`、`package.json`、`package-lock.json`。
**没加依赖**：没有 jsPDF / pdf-lib / html2pdf，`node_modules` 未变。

### 1.3 本次交付的成品长什么样

产物里新增的打印规则（原样摘自 `temp/s10/artifact.html`）：

```css
@media print {
  @page { size: 13.333in 7.5in; margin: 0; }

  html, body { height: auto !important; background: #ffffff !important; }
  body {
    display: block !important;
    overflow: visible !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  #ape-deck {
    transform: none !important;
    transform-origin: 0 0 !important;
    display: block !important;
    width: 1280px;
    height: auto !important;
    background: transparent;
  }

  .ape-slide {
    position: relative;
    display: block !important;
    left: auto;
    top: auto;
    width: 1280px;
    height: 720px;
    animation: none !important;
    opacity: 1 !important;
    break-after: page;
    page-break-after: always;
  }
  .ape-slide:last-child { break-after: auto; page-break-after: auto; }

  .ape-hud, .ape-warn, #ape-warn, .ape-print-btn { display: none !important; }

  body, #ape-deck, .ape-slide {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
```

与契约 2.2 的片段相比多了 5 处，每一处都是实测出来的（理由在假设 P1—P3 与坑 31/32）：
`position: relative`、`left/top: auto`、`height: auto !important`、`body { display/overflow/height }`、`print-color-adjust: exact`。

---

## 2. 自检输出（真实执行，原样贴出）

### 2.1 `npx tsc --noEmit`

```
（无任何输出）
tsc exit=0
```

`temp/s10/tsc.log` 是 0 字节 —— 没有警告、没有错误，也没有"别人文件不存在"这类噪声。

### 2.2 `npx vite build`

```
vite v5.4.21 building for production...
transforming...
✓ 83 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-DcuC2VMz.css                             11.94 kB │ gzip:  2.78 kB
dist/assets/index-D9z31CeM.js                             247.92 kB │ gzip: 80.92 kB
✓ built in 417ms
vite exit=0
```

bundle `index-D9z31CeM.js` 247.92 KB / gzip 80.92 KB —— 打印逻辑没有把任何字体或 PDF 库带进首屏：
两个 woff2 仍然是构建期复制进 `dist/assets/` 的资源，只有点「导出」或「导出 PDF」时才 `fetch`。
`package.json` / `package-lock.json` 一个字节都没动。

### 2.3 CDP 端到端验收（`node temp/s10/verify.mjs`，**57 条 / 0 失败**）

环境：headless Edge 159（`--headless=new`）、全新 profile 放 `%TEMP%`（坑 7 / 19）、
`Emulation.setDeviceMetricsOverride` 1800×1000（坑 9）、seed 用 `localStorage` + 刷新（坑 23）。
服务是 **`vite build` 产物 + `vite preview --port 4173`**，全程没起 dev server（契约里的环境提示）。

```
=== 1. 导出产物（任务书第 1 条） ===
  PASS  1 点「导出」产出 Blob
  PASS  1 产物落地（>1MB，含内嵌字体）
  NOTE  产物 3.65 MB，F:\deepseekharne-workspace\absolute-presentation-editor\temp\s10\artifact.html

=== 产物字符串自检 ===
  PASS  产物含 @media print
  PASS  产物含物理单位页尺寸 13.333in 7.5in
  PASS  产物含 break-after: page
  PASS  产物含 page-break-after: always
  PASS  产物含打印按钮
  PASS  产物无内联 onclick
  PASS  产物 2 段 @font-face
  PASS  产物零 http(s) 外链

=== 2/3/4/5. file:// 打开产物 + 打印媒体仿真（任务书第 2/3/4/5 条） ===
  PASS  产物在 file:// 下加载
  PASS  11 回归：file:// 下零外部请求
  PASS  屏幕态：只有 1 页参与布局（对照）
  PASS  屏幕态：deck 被 transform: scale() 缩放（对照）
  PASS  屏幕态：body 黑底（对照）
  PASS  5 打印按钮存在且在右下角
  PASS  5 按钮文案为「打印 / 存为 PDF」
  PASS  5 按钮克制（opacity .6）
  PASS  5 点产物上的「打印 / 存为 PDF」→ window.print() 被调用一次
  PASS  5 点打印按钮不会顺带翻页（页码仍是 1 / 3）
  PASS  回归：点右半屏下一页 / 左半屏上一页（2/3 → 1/3）
  PASS  A1 三页在打印态全部参与布局
  PASS  A1 每页 position: relative（不再叠在 0,0）
  PASS  A1 每页 1280×720
  PASS  A1 打印态 deck 高度 = 页数 × 页高（2160px，不是被 inline 的 720 钉住）
  PASS  A1 前 N-1 页 break-after: page
  PASS  A1 前 N-1 页 page-break-after: always（老内核兜底）
  PASS  A1 最后一页取消分页（不多出空白页）
  PASS  A2 打印态无黑底（body 白）
  PASS  A2 页面底色保留（print-color-adjust: exact）
  PASS  A3 打印态无页码 / 无缺字条 / 无打印按钮
  PASS  A4 打印态无动画、无半透明页
  PASS  A6 deck 的 transform 被清掉（不二次缩放）
  PASS  A6 body overflow 放开（后两页不被裁掉）
  PASS  A5 没有把页面渲成图片（canvas 0、img 只有那 1 张）
  PASS  A5 文本仍是 DOM 文本（4 个文本框 + 1 张表）
  PASS  A5 能框选到文字（文本节点 3 = TEXT_NODE）

=== 9. CDP Page.printToPDF 真实生成 PDF（任务书第 9 条） ===
  NOTE  PDF 67 KB，页数 3，MediaBox [0,0,960,540]，图片 XObject 1，字体 21（Type3），文本块 BT 8，文本算子 67，ToUnicode 覆盖 100%（52 个字）
  PASS  9 生成的是合法 PDF
  PASS  2/9 页数 = 3（每页一张）
  PASS  A6 页面 16:9（MediaBox 比例）
  PASS  A6 页面 = 13.333in × 7.5in（960 × 540 pt）
  PASS  A5 PDF 里文字由文本算子绘制（不是整页位图）
  PASS  A5 整页没有被栅格化（图片 XObject 只有那 1 张图）
  PASS  A5/B6 PDF 的 ToUnicode 覆盖文档里每一个字（可选中、可搜索）

=== 6/7/8. 编辑器内「导出 PDF」（任务书第 6/7/8 条） ===
  PASS  6 顶栏有「导出 PDF」且位于「导出」右边
  PASS  6 点「导出 PDF」调用了子框架的 window.print()
  PASS  7 iframe 里就是产物（3 页）
  PASS  7 iframe 带打印按钮（与产物同源同字节）
  PASS  B3 没有下载任何文件（没有新建 Blob）
  PASS  B4 iframe 不可见（离屏 + aria-hidden）
  PASS  8 取消后 iframe 归零
  PASS  8 取消后无 JS 报错 / 无 alert
  PASS  8 取消后编辑器正常、按钮复位

=== 3/12. 与编辑器一致性 + 编辑回归 ===
  PASS  前置：编辑器缩放为 100%（否则几何不可比）
  PASS  3 产物第 1 页节点几何 = 编辑器第 1 页（≤1px）
  PASS  3 第 1 页正好铺满页面（无裁切/无偏移）
  PASS  12 回归：插入文本 / 撤销仍可用

===== 结果：57 通过 / 0 失败 =====
```

**两条对照断言值得单独说明**（它们证明"打印规则真的生效"，而不是"本来就长这样"）：

| 量 | 屏幕态 | 打印态 |
|---|---|---|
| `.ape-slide` display | `block / none / none`（只有 1 页参与布局） | `block / block / block` |
| `#ape-deck` transform | `matrix(1.38889, 0, 0, 1.38889, 0, 0)`（放映脚本 inline 写的 `scale(1.38889)`，视口 1800×1000） | `none` |
| `body` background | `rgb(20, 19, 15)`（黑底） | `rgb(255, 255, 255)` |
| `#ape-deck` 高度 | 720px | **2160px**（= 3 × 720） |

**第 6 / 7 / 8 条是怎么测的（诚实说明）**：headless 里没有真的系统打印对话框，
所以用 `Page.addScriptToEvaluateOnNewDocument` 在**每一个新文档**（含 srcdoc iframe）里
把子窗口的 `window.print` 换成一个"给父页 `postMessage` 的计数器"，然后点顶栏按钮：

- 父页收到 1 次 → `print()` 真的被调了（这是"弹对话框"在 headless 里唯一可观测的证据）；
- 同时读 `[data-ape-print-frame]` 的 `contentDocument`：3 个 `.ape-slide`、带打印按钮、`left < 0`；
- 然后**手动派发 `afterprint`**（浏览器关掉对话框时就是派发这个事件，取消也派发），
  断言 `document.querySelectorAll('iframe').length === 0`、没有 `Page.javascriptDialogOpening`（无 alert）。

### 2.4 第 9 条：`Page.printToPDF` 真实生成（不是"看起来对"）

```js
// temp/s10/verify.mjs
const printed = await cdp.send('Page.printToPDF', {
  printBackground: true,
  preferCSSPageSize: true,          // 关键：让 @page 的 size 生效，而不是默认 Letter
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
});
await fs.writeFile('temp/s10/artifact.pdf', Buffer.from(printed.data, 'base64'));
```

**结果（真实生成，文件在 `temp/s10/artifact.pdf`）**：

| 量 | 实测值 | 说明 |
|---|---|---|
| 文件 | `%PDF-1.4`，68,926 字节 | Skia/PDF m159（Edge 159）|
| **页数** | **3** | 数 `/Type /Page`（Skia 不写对象流，顶层对象里就有）|
| MediaBox | `[0 0 960 540]` pt | = 13.333in × 7.5in = 16:9，无边距 |
| 文本层 | 8 个 `BT`、**67 个 `Tj`/`TJ`** | 页面上的字是"画"出来的，不是贴图 |
| 图片 XObject | **1** | 只有文档里那 1 张真图，没有整页位图 |
| 字体 | 21 个字体对象，全 Type3 | 见 4.2 |
| **ToUnicode 覆盖** | **52 / 52 个字 = 100%** | 文档里每一个非空白字符都能在 PDF 的反查表里找到 → 能选中、能搜 |

命令（复跑用）：`node temp/s10/pdf-text.mjs temp/s10/artifact.pdf`

### 2.5 目检截图

| 文件 | 看什么 |
|---|---|
| `temp/s10/shot-print-3pages.png` | 打印媒体下三页叠放（1280×2160 @0.5）：白底、每页一张、无页码、无按钮、无黑底 |
| `temp/s10/shot-print-btn.png` | 产物右下角：半透明「打印 / 存为 PDF」在页码上方，hover 变实 |
| `temp/s10/shot-topbar.png` | 编辑器顶栏：`导出 → 导出 PDF → 放映` |

---

## 3. 我做的假设（任务书没写死、我自己定的）

### P1 页尺寸从 `doc.page` 算，不硬编码 1280×720

`@page { size: … }` 用的是 `toInches(doc.page.w) + ' ' + toInches(doc.page.h)`，
1280/720 得 `13.333in 7.5in`，与契约字面一致；页面改成 1920×1080 时自动变 `20in 11.25in`。
`toInches` 做 `toFixed(3)` **然后去掉尾零** —— 不去的话 720 会写成 `7.500in`，功能等价但和契约文本对不上。

### P2 对契约 2.2 的 CSS 片段做了三处必要增补（不加就是错）

| 增补 | 不加会怎样 |
|---|---|
| `.ape-slide { position: relative; left: auto; top: auto }` | 屏幕态是 `position: absolute; left/top: 0`，只改 display 的话 **3 页叠在 (0,0)**，打印只有 1 页 |
| `#ape-deck { height: auto !important }` | deck 的 `width/height` 是 `renderDocHTML` 写在 **inline style** 上的，普通 `height: auto` 压不住 → deck 盒只有 1 页高，后两页变"溢出内容"（见坑 31） |
| `html,body { height: auto }` + `body { display: block; overflow: visible }` | 屏幕态是 `height:100%` + `overflow:hidden` + flex 居中，会把第 2 页起**裁掉** |

另外补了 `print-color-adjust: exact`：浏览器的"背景图形"默认关，不加的话深色 / 米色主题会被打成白页，
与编辑器不一致（验收 A2 只要求"无黑底"，但页面自己的底色是内容，不该丢）。

### P3 打印态**故意不加** `overflow: hidden` 与 `break-inside: avoid`

- 每页加 `overflow:hidden` 会把"故意伸出画布的节点"裁掉，和编辑器不一致；
- `break-inside: avoid` 遇到"元素高度 = 页高"时反而可能整页推到下一页（多出空白页）。
两者都不加，分页只由 `break-after` 决定 —— 实测 3 页正好 3 页，没有多余空白页。

### P4 打印按钮在 `bottom: 44px`，缺字提示条从 46px 抬到 82px

契约要求按钮在"右下角（页码旁边）"。页码 HUD 在 `right:16 / bottom:14`，
按钮放它正上方（`right:16 / bottom:44`）最省地方，也不会遮住页码。
缺字条原本在 `bottom:46px`，正好和按钮重叠 → 抬到 82px。缺字条是极少数情况（字体加载失败）才出现，
抬高 36px 不影响它的作用。

### P5 iframe：离屏、`afterprint` 销毁、60 秒兜底、全局单例

- **离屏而不是 `display:none`**：`display:none` 的 iframe 没有布局盒，Chromium 打出来是空白页（坑 36）。
- **销毁时机**：`afterprint`（关掉对话框时派发，取消也派发）。`print()` 同步阻塞的实现里，
  `afterprint` 会在 `print()` 返回前就派发，所以监听是**在 `print()` 之前**挂的。
- **60 秒兜底定时器**：只防"某个实现里 `print()` 立刻返回但 `afterprint` 不派发"造成的 iframe 泄漏；
  正常路径不会用到它（用户可能真的在对话框里挑纸张，给足时间）。
- **同一时刻只允许一个打印任务**（模块级 `printing` 标记 + 顶栏按钮 disabled）：连点两次不该弹两个对话框。

### P6 打印按钮绑定放在放映脚本里，不用 `onclick`

产物要过"零内联事件"的自检（`/\sonclick=/` 不得命中），所以 markup 里只有 class，
绑定在 `runtime.ts` 里做。顺带把 `.ape-print-btn` 加进 `inControls()`，
让 click / dblclick 两处都提前 return（坑 35）。

### P7 打印前必须先 `await loadFontFaceCss()`，失败就报错停下

和顶栏「导出」**同一条路径**（`loadFontFaceCss()` → `renderDocHTML()`）。
字体读不到就 reject → 顶栏 `alert`，绝不"悄悄打一份回退字体的 PDF"：那种 PDF 到了别人手里排版已经变了。
iframe 里还会再等一次 `document.fonts.ready` + 图片解码完成，避免打印预览用兜底字体分页 / 换行。

### P8 「另存为 PDF」交给用户，不做任何自动保存

契约 3.3 明确：这是系统行为。实现里没有 Blob、没有 `<a download>`、没有 `URL.createObjectURL`（B3 实测断言：`blobs = 0`）。

### P9 顶栏按钮名就叫「导出 PDF」

契约 3.1 原文是"顶栏加「导出 PDF」按钮，位置在「导出」右边"，照抄。
它与「导出」的区别写在 `title` 里（"走系统打印，在对话框里选「另存为 PDF」"）。
名字容易混淆这件事我记进了 BACKLOG 的 U6，没有自己改文案。

---

## 4. 发现的问题

### 4.1 【要 Lead 知情】契约 2.2 的 CSS 片段照抄会打出 1 页，不是 3 页

片段里只有 `display: block !important` + 尺寸 + `break-after`。三处缺失（见 P2）里，
**`position: relative` 缺失是致命的**：三页会全叠在 (0,0)，`break-after` 落在同一个静态位置上，
打印结果 1 页。`height: auto` 缺失更阴险 —— 它看起来是对的（Chromium 会给溢出内容分页，`printToPDF`
照样出 3 页），但 deck 盒只有 1 页高，换内核就可能只剩 1 页。这是典型的"假绿"，
所以我专门加了一条断言：**打印态 deck 高度必须 = 页数 × 页高（2160px）**，而不只是看页数。

### 4.2 【要 Lead 知情】PDF 里的字体是 **Type3**，不是 Type0/FontFile2

用 `FontFile2` / `FontFile3` / `Type0` 去判断"字体有没有嵌进 PDF"，在这份产物上**全部是 0**，
看上去像"字体没进去"。实际 Skia 把 Noto Sans SC 子集（源文件是 `.otf`，CFF 轮廓）写成了
**21 个 Type3 字体**：每个都带 `/FontDescriptor`（`/FontFamily (Noto Sans SC)`）与 `/ToUnicode`，
字形轮廓在 charproc 里（矢量，不是位图）。

- 观感与打印质量不受影响（矢量）；
- **能选中、能搜**：文档里 52 个字在 ToUnicode 里 100% 有反查项；
- 但**"有没有 FontFile2"不能拿来判断字体内嵌**，可靠判据是 ToUnicode 覆盖率 + 文本算子。

如果 Lead 要求 PDF 里必须是"标准 TrueType 嵌入"（某些印厂/上传系统会挑字体类型），
那就得把字体源换成 TTF 轮廓再子集化 —— 属于新的一轮，不在 S10 范围。

### 4.3 行为变化（需要 Lead 知情，不是 bug）

| 变化 | 影响 |
|---|---|
| 产物 DOM 多 1 个 `<button class="ape-print-btn">` | 产物体积 +155 字节（实测 markup 105 字符 / UTF-8 155 字节）；不影响放映脚本的翻页 / 全屏（已排除）|
| 缺字提示条 `bottom: 46px → 82px` | 只有在字体加载失败（极少数）时才可见，位置抬高 36px |
| 顶栏多 1 个按钮 | 窄窗口下更挤（BACKLOG 已有 U4 记着顶栏无响应式）|
| `runtime.ts` 的 click / dblclick 多了 `inControls()` 判断 | 已回归：点右半屏下一页、左半屏上一页均正常（断言见 2.3）|

### 4.4 范围外，已记进 BACKLOG（没有自己扩范围）

- **F10 打印设置面板**（纸张 / 方向 / 是否带页码）：S10 固定 13.333×7.5in、无边距、无页码。
- **U6**「导出 PDF」与「导出」两个按钮名字太像。

### 4.5 已知限制（已写进 PROGRESS 的 S10 章节）

- 打印对话框里用户要**自己选「另存为 PDF」**——系统行为，JS 跳不过去，也不该跳。
- 打印是 1:1 像素映射，**不重排版**：故意伸出画布的节点在 PDF 里也照原样溢出（与编辑器一致）。
- 「导出 PDF」不落地文件；想要文件请用「导出」拿 HTML，或打印时另存为 PDF。
- 自研 PDF 生成器**仍不做**（BACKLOG F4 已改口并写明理由）。

---

## 附：怎么复跑这套自检

```powershell
cd F:\deepseekharne-workspace\absolute-presentation-editor

# 1. 双自检
npx tsc --noEmit
npx vite build

# 2. 起服务（**不要用 vite dev**，这台机器上它会因文件监听不稳而崩 —— PROGRESS 坑 3 / 19）
#    另开一个窗口：
npx vite preview --port 4173 --strictPort

# 3. 真鼠标真打印验收（会自动起 headless Edge，profile 放 %TEMP%）
node temp/s10/verify.mjs
# 期望：===== 结果：57 通过 / 0 失败 =====

# 4. PDF 结构体检（页数 / MediaBox / 文本算子 / ToUnicode）
node temp/s10/pdf-text.mjs temp/s10/artifact.pdf

# 5. 目检截图
node temp/s10/shots.mjs
```

产物与 PDF 已经落在 `temp/s10/`：`artifact.html` 双击即可放映（右下角有打印按钮），
`artifact.pdf` 可以直接用阅读器打开、框选文字、搜索"打印验证"。
