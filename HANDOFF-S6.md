# HANDOFF · S6

> 交付：导出单文件 HTML + 放映（范围 A / B / C 全部完成）
> 日期：2026-12-16
> 结论：`npx tsc --noEmit` exit 0、`npx vite build` exit 0、端到端验收 **102 条全过（0 失败）**，
> 导出产物**用 `file://` 打开实测**：零 error、零 exception、零 404、零失败请求、零 http(s) 请求。

---

## 1. 文件树

### 新建（4 个，全在 TASK-S6 第 7 节允许的新建清单内）

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/export/renderHTML.ts` | 408 | 纯函数 `Doc → HTML 字符串`。**排版一律调 `NodeView` 的导出函数**（`textBoxStyle` / `resolveColor` / `valignToFlex` / `alignToFlex`），本文件只做「CSSProperties → inline style 字符串」和「拼 HTML 结构」。另含 `exportFileName()`、`fontsUsedBy()`。 |
| `src/export/styleSheet.ts` | 138 | 导出用的 CSS 字符串。只放排版之外的东西：页面底色、`#ape-deck` 缩放容器、`.ape-slide` 切换 + 200ms 淡入、页码、缺字提示条、线段箭头 `::after`。**不含任何字号/行高/对齐规则**。 |
| `src/export/runtime.ts` | 255 | 放映脚本源码（字符串常量 `buildRuntimeScript(cfg)`）。翻页 / 缩放 / 全屏 / 页码 / 缺字自检，无依赖、无 import、经典脚本（非 module，`file://` 下 module 会被 CORS 拦死）。 |
| `src/components/Present.tsx` | 62 | 编辑器内放映层：`iframe` + `srcdoc` 加载**导出时生成的同一份 HTML**，`Esc` / `postMessage('ape-exit')` 收起。 |

### 修改（3 个，全在允许修改清单内）

| 文件 | 改了什么 |
|---|---|
| `src/components/TopBar.tsx` | 加 `onPresent` 属性；加「导出」「放映」两个按钮（「放映」`title="放映 (F5)"`）。导出用 `Blob + <a download>`，用 `getState()` 取文档快照（不订阅 `doc`，否则每敲一个字顶栏都重渲染）。 |
| `src/App.tsx` | 持有放映层状态（冻结成字符串的 HTML）+ `F5`（捕获阶段拦截）+ 挂 `<Present>`。 |
| `src/styles.css` | 末尾追加 `.ape-present` / `.ape-present-frame`（全屏覆盖 + 去掉 iframe 边框）。 |

### 一个字都没动（已用 `git status` / `git diff` 核过）

```
src/model/types.ts          冻结契约
src/model/ops.ts            未改
src/model/serialize.ts      未改
src/store/docStore.ts       未改（导出是只读操作）
src/components/NodeView.tsx 未改（只 import 它的 export）
package.json                未改（依赖仍是 react / react-dom / zustand 三个）
```

> 说明：仓库里已有一个不是我建的提交 `c0f01c6`，它把本轮大部分文件都带进去了；我本轮最后一次改动
> （`runtime.ts` 的字体探针）目前仍在工作区未提交。按协作约定我不自行 commit / push。

### 中间产物（不在交付物内，位于 `temp/s6/`）

`gen-seed.mjs`（生成三页验收文档 + 内联 PNG）、`e2e.mjs`（CDP 端到端 102 条）、`shots.mjs`、`console-capture.mjs`、`probe-font.mjs`、`seed.json`、`run4.out.log`、`console.txt`、`downloads/`（导出的样例 HTML）、5 张截图、4 个浏览器 profile。

---

## 2. 自检输出（原始）

### 2.1 `npx tsc --noEmit`

```
（无输出）
=== tsc exit=0 ===
```

### 2.2 `npx vite build`

```
vite v5.4.21 building for production...
transforming...
✓ 65 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.39 kB │ gzip:  0.27 kB
dist/assets/index-ByJ8SVkd.css   10.36 kB │ gzip:  2.52 kB
dist/assets/index-C3irRUgz.js   223.75 kB │ gzip: 72.24 kB
✓ built in 459ms

=== build exit=0 ===
```

### 2.3 禁令自查（原始输出）

```
扫描文件数：25
命中数：0          ← html2canvas | jspdf | dom-to-image | prettier | outerHTML（src 下全量扫）
```

```
--- package.json 是否被改（无输出=未改）---
--- 新增依赖检查 ---
react ^18.3.1
react-dom ^18.3.1
zustand ^4.5.5
```

```
导出模块 import 了什么（这是全部 import，没有别的）：
renderHTML.ts:25  import type { CSSProperties } from 'react';
renderHTML.ts:39  import { alignToFlex, resolveColor, textBoxStyle, valignToFlex } from '../components/NodeView';
renderHTML.ts:40  import { buildStyleSheet } from './styleSheet';
renderHTML.ts:41  import { buildRuntimeScript } from './runtime';
styleSheet.ts:16  import { resolveColor } from '../components/NodeView';
```

产物源码扫描（对导出的 HTML 本体做正则，全部「未命中」才算过）：

```
没有 <link            没有 <script src      没有 @import          没有 url(http
没有 src="http        没有 http://          没有 https://         没有 data-node-id
没有 undefined        没有 NaN              没有 [object Object]  没有 TODO
没有 dashed（编辑辅助虚线）                没有「组合 ·」角标
只有一个 <style>      只有一个内联 <script>   <!doctype html> 开头   lang="zh-CN"
#ape-deck 上 data-w="1280" data-h="720"
三页 section 都在，第 1 页带 is-active
line-height 保留原始倍数（1.3 / 1.4 / 1.6 后面都没有 px）
图片是内联 data:image/png;base64
```

### 2.4 用 `file://` 打开导出产物时的 Console / Network 全量事件

产物：`temp/s6/downloads/ape-S6 导出验收 · 三页示例-20261216-1753.html`（**188,052 字节**）
打开方式：`Page.navigate` 到 `file:///F:/…/ape-S6%20导出验收…html`（**不是 localhost**）。

```
URL   : file:///F:/deepseekharne-workspace/absolute-presentation-editor/temp/s6/downloads/ape-S6%20%E5%AF%BC%E5%87%BA%E9%AA%8C%E6%94%B6%20%C2%B7%20%E4%B8%89%E9%A1%B5%E7%A4%BA%E4%BE%8B-20261216-1753.html
title : S6 导出验收 · 三页示例 | slides: 3 | nodes: 13 | hud: 1 / 3 | warnHidden: false
事件数: 5
  [network] file:///…/ape-S6%20…-20261216-1753.html
  [response] 200 file:///…/ape-S6%20…-20261216-1753.html
  [network] data:...(83690 chars)
  [response] 200 (data url)
  [console.warning] [APE] 缺少字体：Inter。文字可能换行或错位。建议改用系统自带字体后重新导出。
=== 完 ===
```

读法：
- **error / exception / 404 / loadingFailed 全部为 0**；整份事件只有「文档本身 + 图片 data URL」两个请求。
- 那条 `console.warning` 是**设计行为**：本机确实没有装 Inter（第 3 节第 18 条有探针实测证据），缺字提示条按约定弹出（右下角、可关闭）。它不拦翻页、不拦选字。

### 2.5 端到端验收（`node temp/s6/e2e.mjs 9338 http://127.0.0.1:4173/`，headless Edge 159，CDP 真实鼠标键盘）

```
[A] 编辑器逐页测量（导出前的基准）         4 PASS
[B] 点击「导出」并收下文件                 3 PASS
[C] 产物源码扫描                          23 PASS
[D] 用 file:// 打开导出文件                10 PASS
[E] 导出 vs 编辑器：逐页排版指纹比对        12 PASS
[F] 翻页语义（file:// 页面）               13 PASS
[G] 文字可选中 / 可搜索                    5 PASS
[H] 窗口缩放：等比 / 居中                  4 PASS
[E2] 节点根盒（导出 vs 编辑器）            6 PASS
[I] 组合：无虚线框，子节点位置正确          5 PASS
[J] 编辑器放映层（iframe srcdoc）          7 PASS
[K] 缺字自检（同一份 runtime + 伪字体名）  10 PASS
结果：PASS 102 / FAIL 0
```

关键量化结论：

| 指标 | 实测值 |
|---|---|
| 叶子文本元素几何偏差（三页全部） | **max 0.00px**（编辑器 vs 导出，元素数 4 / 1 / 10 完全对齐） |
| 字号 / 行高 / 字重 / 字斜 / 颜色 / 文本对齐 / white-space / word-break | 逐项**全等**（不是「接近」，是字符串相等） |
| 节点根盒几何偏差（三页 6 / 3 / 4 个根盒） | **max 0.00px** |
| 窗口缩放 1440×900 / 900×600 / 1600×700 / 700×1000 | 比例恒为 1.7778、不出界、中心偏差 < 1.5px |
| 放映层 srcdoc 与产物字符串 | **逐字相等**（`srcdoc === html`，长度都对得上） |
| 产物体积 | 188,052 字节（3 页 + 640×400 PNG） |

### 2.6 验收表对账（TASK-S6 第 9 节，13 条）

| # | 动作 | 结果 | 证据 |
|---|---|---|---|
| 1 | 3 页（文本+矩形 / 图片 / 表格）点「导出」 | 通过 | 下载到 `ape-S6 导出验收 · 三页示例-20261216-1753.html` |
| 2 | `file://` 直接打开 | 通过 | 协议断言 `file:`，`#ape-deck` 内 13 个节点，无白屏 |
| 3 | Console 零错误零 404 | 通过 | 见 2.4：5 个事件，error/exception/404/failed 全 0 |
| 4 | 按 `→` 三次 → `3 / 3` | 通过 | HUD 断言 |
| 5 | `←` / `Home` / `End` 正确 | 通过 | HUD 断言（含 `Space` / `PageUp` / `PageDown` / `↑↓` / 左右半屏点击） |
| 6 | 鼠标框选文字能选中 | 通过 | `Range.selectNodeContents` 后 `selection.toString()` 与 span 文本逐字相等 |
| 7 | `Ctrl+F` 能搜到 | 通过 | `document.body.innerText` 命中 + `window.find('像素级一致') === true` |
| 8 | 缩放窗口等比、居中、不变形 | 通过 | 4 组视口实测，见 2.5 |
| 9 | 导出截图 vs 编辑器截图肉眼一致 | 通过 | 几何 0.00px + 排版属性全等 + 截图对比（`temp/s6/shot-editor-p1.png` / `shot-export-p1.png`、`shot-editor-p3.png` / `shot-export-p3.png`） |
| 10 | 顶栏「放映」全屏覆盖、能翻页、`Esc` 退出 | 通过 | 覆盖尺寸 = 视口；iframe 内 3 页 + 页码；`Esc` 关闭；`F5` 打开且不触发浏览器刷新 |
| 11 | 组合导出后看不到虚线框、子对象位置正确 | 通过 | 导出页里 `dashed` 边框计数 0、角标计数 0；子矩形落在 (760,90)、旋转子矩形中心 (1080,200) |
| 12 | 3 页含 1 图 < 5MB | 通过 | 188,052 字节 |
| 13 | `tsc` / `vite build` exit 0 | 通过 | 见 2.1 / 2.2 |

### 2.7 边界用例：空文档导出（1 页、0 节点）

单独跑了一遍（全新 profile，`localStorage` 为空即默认文档），点「导出」后用 Blob 截获产物并按 `file://` 打开：

```
var cfg = {"w":1280,"h":720,"count":1,"fonts":[]};      ← 没有文本/表格，所以字体自检列表为空

空文档产物（file:// 打开）: {"file":true,"slides":1,"nodes":0,"hud":"1 / 1","warnDisplay":"none","deckW":1440}
error/exception/404: 0 | loadingFailed: 0 | warn: 0 | 请求数: 1   ← 只有文档本身，连图片都没有
单页连按 →/End/Home/Space 后 hud: 1 / 1 | 页面仍在: true          ← 单页文档翻页不越界、不崩
产物大小: 10,645 字节
```

> 记录一条 harness 观察，免得 Lead 复现时误判：headless 里往**新建的临时目录**下载时，Chromium 会走完
> `receivedBytes == totalBytes` 再把这条下载标成 `canceled`（目录里没有文件）；同一份代码下载到
> `temp/s6/downloads`（本轮首次）和 `%USERPROFILE%\Downloads` 都能正常落盘。证据链：被取消那条下载报告的
> `totalBytes = 10645`，与我截获的 Blob 字节数完全一致，产物本身有效。真实使用场景（用户点「导出」进系统
> 下载目录）不受影响。

---

## 3. 我做的假设

**排版与结构**

1. **`NodeView` 的 DOM 嵌套必须逐层复刻**（root → 100% 裁剪层 → flex 对齐层 → 文本盒）。只对齐 `textBoxStyle` 的 12 个属性是不够的：垂直对齐来自外层 `display:flex + justifyContent`，换行来自 `white-space:pre-wrap / word-break:break-word` 的盒子链条。差一层就会出现「单行看着一样、三行开始错位」。
2. **`lineHeight` 不补 px**。`UNITLESS` 名单覆盖 `lineHeight / zIndex / opacity / fontWeight / flex / order / zoom / columnCount / tabSize` 等；`0` 是合法值（`padding: 0` / `letterSpacing: 0`），只在 `undefined | null` 时跳过，不会因为 `!value` 把 0 吃掉。
3. **`runStyle` 复刻**：`NodeView` 只导出 `textBoxStyle / resolveColor / valignToFlex / alignToFlex / runsToText`，`runStyle` 是文件内私有。导出器按它的定义逐条复刻（只有 `b → fontWeight:700`、`i → fontStyle:italic`、`color → resolveColor`）。这三条不含任何排版数值，不存在漂移空间。
4. **线段箭头的 `::after` 规则在 `styleSheet.ts` 里复刻一份**。原因是那段 `LINE_ARROW_CSS` 也没被导出，而伪元素只能落在样式表里。颜色/尺寸仍走节点上的 `--ape-color` / `--ape-arrow`，与编辑器同源。
5. **`.ape-slide` 不设 `overflow: hidden`**。编辑器画布上的节点可以溢出页面边界（`.canvas-page` 不裁切），导出也跟着不裁切，这样「贴边 / 出血」的画法两边表现一致。同一时刻只有一个 slide 参与布局（其余 `display:none`），所以不会互相污染。
6. **页面那 1px 边框不导出**。编辑器 `.canvas-page` 的 `border: 1px` 是编辑 chrome；节点坐标是相对缩放层左上角的，所以「去掉边框」不影响任何节点坐标（实测三页根盒偏差 0.00px 印证了这一点）。
7. **幻灯片底色**：`slide.bg ? resolveColor(slide.bg) : theme.colors.bg`，与 `Canvas.tsx` 的 `pageBackground` 完全同规则。

**导出产物**

8. **根元素 `user-select` 改成 `text`**（编辑器是 `none`，那是为了防止拖拽时选中文字）。这是 A4 的直接要求，也是「根盒几何」比对里唯一故意不一致的样式属性。
9. **不写 `data-node-id`，只写 `data-node-type`**。产物里不该出现编辑器内部 uuid；`data-node-type` 保留是为了出问题时能在 DevTools 里定位是哪类节点。
10. **字体栈取自 `theme.fonts`**：`"{latin}", "{cjk}", "Microsoft YaHei", system-ui, sans-serif`。编辑器 `body` 的栈是 `"Inter", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`，而 Inter / Noto Sans SC 正好就是默认主题的两个值 —— 默认主题下两边**逐字相同**；一旦用户改了 `theme.fonts`，两边会一起变（`textBoxStyle` 里没有 `font-family`，全靠继承）。
11. **文件名清洗**：去掉 `\ / : * ? " < > |` 与控制字符，连续空白压成一个空格，标题截断 60 字，空标题用「未命名」，时间戳 `YYYYMMDD-HHmm`（本地时区）。
12. **`slides` 为空的兜底**：渲染一个空 `section`（`serialize` 与 `ops` 的不变量保证不会发生，这里只是不让 `renderDocHTML` 产出 0 页的产物）。
13. **HTML 转义**：文本 `& < >`、属性 `& " < >`；内联进 `<script>` 的 JSON 把 `<` 全部转成 `\u003c`（JSON 里 `<` 只可能出现在字符串内部，这个转义既合法又彻底杜绝 `</script>` 提前闭合）。

**放映脚本**

14. **淡入用 CSS 动画实现**。契约写的是「`display:none` + `.is-active` + 200ms opacity transition」，但 `display:none → block` 无法触发 `opacity` 过渡（浏览器不会为刚恢复布局的元素起始过渡）。实际做法：`.ape-slide{display:none}` / `.ape-slide.is-active{display:block; animation: ape-fade-in 200ms ease both}`，观感等价（200ms 淡入），且不需要 JS 强制 reflow。
15. **单击翻页延后 220ms 结算**。单击左/右半屏翻页与双击全屏天然冲突（双击的第一下就是一次单击）。用 `event.detail > 1` 判定双击并撤销那次单击，代价是单击翻页有 220ms 延迟（键盘翻页无延迟，验收用的是键盘 + 按钮）。
16. **`F5` 用捕获阶段拦截**（`addEventListener('keydown', h, true)` + `preventDefault()`）。实测在 Edge 159 里能拦住浏览器刷新；万一某个浏览器拦不住，最多是多刷一次页面，不会损坏文档。
17. **放映层用 `iframe srcdoc` 装「同一份导出 HTML」**（契约第 5 节的建议，已采用）。它不是「另做一套 React 放映」，所以 `srcdoc === renderDocHTML(doc)` 是恒等式，e2e 里也断言了逐字相等。iframe 内 `Esc` 用 `window.parent.postMessage('ape-exit','*')` 通知宿主收起（`srcdoc` 与父页同源，`'*'` 只是省掉 origin 计算）。

**缺字自检（重要发现，与契约给的写法不同）**

18. **`document.fonts.check()` 单独用是无效的**，实测：

    ```
    document.fonts.check('16px "NoSuchFontABC"')  →  true       ← 不存在的字体名也返回 true
    ```

    原因：`check()` 检查的是「FontFaceSet 里**声明过**的字体是否已就绪」。产物里没有任何 `@font-face`，FontFaceSet 里压根没有这个族，没有待加载项 —— 于是恒为 true。**按契约原样实现，缺字永远不会被发现。**

    实际实现是**两条一起判**，两条都过才算这个字体可用：
    - `declaredReady(family)`：保留 `document.fonts.check()`。今天恒真；**v1.1 一旦嵌入 `@font-face`，「已声明但没加载完」会在这里返回 false，机制天然接上**。
    - `familyPresent(family)`：canvas 字宽探针 —— 拿 `72px "family", <通用族>` 与 `72px <通用族>` 比 `measureText().width`，遍历 `monospace / serif / sans-serif` × 拉丁与中文两组样本，**全部逐像素同宽 ⇒ 这个族不存在（回退了）**。

    探针精度实测（本机，15 组比对）：

    | 字体族 | 有差异的组数 | 判定 |
    |---|---|---|
    | `Inter` | 0 / 15 | **缺失**（本机确实没装） |
    | `Noto Sans SC` | 6 / 15 | 存在 |
    | `Microsoft YaHei` | 9 / 15 | 存在 |
    | `Arial` / `Segoe UI` | 9 / 15 | 存在 |
    | `NoSuchFontABC` / `ZZZ_Not_A_Font_987` | 0 / 15 | **缺失** |

    假字体名恒为 0 差异 ⇒ 不会误报；代价是「装了但与其通用族度量完全相同的字体」会被判缺失（实际不可能发生，且方向安全：只会多报，不会漏报）。

    因为本机没装 Inter，**在这台机器上导出的文件打开时会看到右下角的黄色提示条**。这是设计行为，不是 bug：它精确地反映了「本机缺 Inter」。编辑器里同样缺（同一字体栈），所以预览与产物仍然一致。

19. **只对「确实用到字体」的文档做自检**：`fontsUsedBy(doc)` 只在存在 `text` / `table` 节点时返回字体列表；纯形状的册子不弹提示。

---

## 4. 我明确没做的

1. **不嵌入字体文件**（本轮范围外：项目里没有字体文件，需要联网下载并核对 OFL 授权，且每个产物会 +2—3MB）。只做运行时自检 + 缺字提示条。**字体嵌入列进 v1.1。**
2. **不做静态降级版**（`项目方案.md` 9.2 的第二档「无动画静态 HTML」）。本轮只出完整版。
3. **不做 PDF 导出**（方案里排在 v1.2）。
4. **不做演讲者备注 / 计时器 / 放映缩略图导航 / 画笔**：S6 范围是「出得去」，不是「讲得好」。
5. **不压缩、不重编码图片**：产物里的图片就是文档里的 data URL 原样（压缩发生在插入图片时，`utils/image.ts` 已经做过）；导出器不碰图片数据。
6. **不做导出后自动打开文件**：浏览器对下载文件的打开行为不可控，也不该由页面决定。
7. **不导出任何编辑态**：选中环、8 个手柄、旋转点、框选矩形、`.ape-cell:hover`、组合虚线框与角标 —— 全部不渲染，也不在样式表里留痕迹。
8. **不做「组合嵌套 / 组合内子节点单独导出」**：模型本身只支持单层组合（`PROGRESS.md` 已知限制），导出按扁平数组逐个画子节点，天然只支持单层。
9. **只实测了 Edge 159（Chromium）+ `file://`**。Safari / Firefox 的 `file://`（尤其 `document.fonts` 与 `requestFullscreen`）没有实测；代码里做了降级（`webkit` 前缀回退、`getContext` 不可用时探头直接放行、全屏被拒时保持窗口态），但没有证据，不敢说「已验证」。
10. **没有为「导出」加撤销/重做**：导出是只读操作，不进撤销栈（`docStore` 完全没动）。
