# 任务书 · S6（导出单文件 HTML + 放映）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 已完成 34 项能力 + **六个已踩过的坑**
2. `src/model/types.ts` —— 冻结契约
3. `src/components/NodeView.tsx` —— **重点**：里面导出了 `textBoxStyle` / `resolveColor` / `valignToFlex`，导出功能必须复用它
4. `C:\Users\25323\Desktop\项目方案.md` 第 9 节（导出规格）

---

## 1. 目标

让产物出得去：把当前文档导出成一个**双击就能放映的单文件 HTML**，并在编辑器内提供放映预览。

这是整个项目的价值兑现点。前五个冲刺都是"能编辑"，S6 是"能交付"。

---

## 2. 核心原则（决定成败）

> **导出的 HTML 必须与编辑器里看到的像素级一致。**

做法只有一条：**不要另写一套渲染逻辑**。

`NodeView.tsx` 已经导出了三个关键函数：

```ts
export const resolveColor = (value: string, theme: Theme) => string
export const textBoxStyle = (node: TextNode, theme?: Theme) => CSSProperties
export const valignToFlex = (v) => CSSProperties['justifyContent']
```

**导出器必须 import 它们**，把 `CSSProperties` 对象转成 inline style 字符串。绝不能在 `renderHTML.ts` 里重新写一遍字号、行高、字重、对齐的计算——那必然漂移。

`CSSProperties` → inline style 用一个小工具函数转换（camelCase → kebab-case，数字补 px，跳过 undefined）。注意 `lineHeight` 是**数字倍数**，不能补 px。

---

## 3. 范围 A · 导出单文件 HTML

### 3.1 产物结构

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{文档标题}</title>
  <style>{全部样式，内联}</style>
</head>
<body>
  <div id="ape-deck" data-w="1280" data-h="720">
    <section class="ape-slide is-active" data-index="0">{该页节点}</section>
    <section class="ape-slide" data-index="1">...</section>
  </div>
  <div class="ape-hud">1 / 3</div>
  <script>{放映脚本，内联}</script>
</body>
</html>
```

### 3.2 硬要求

| # | 要求 |
|---|---|
| A1 | **零外部请求**。不许有 `<link>`、`<script src>`、`url(http...)`。图片本来就是 data URL，天然内联 |
| A2 | 每页是一个 `position: relative` 的容器，内部节点全部 `position: absolute`，坐标 = `node.box`，`z-index` = 数组下标 |
| A3 | 画布尺寸写死在 `#ape-deck` 上（`page.w × page.h`），用 `transform: scale()` 适配窗口，保持比例、居中 |
| A4 | 文字必须**可选中、可搜索**（`user-select: text`，不要用图片替代） |
| A5 | 导出的 HTML 在 `file://` 下双击打开就能放映，不需要任何服务器 |
| A6 | 文件名 `ape-<标题或未命名>-<YYYYMMDD-HHmm>.html` |

### 3.3 六种节点的渲染

必须与 `NodeView.tsx` 的视觉一致：

- `text`：inline style 来自 `textBoxStyle()`，`runs` 按 `<span>` 拼，每个 run 的 bold/italic/color 单独套
- `shape`：背景色 + `border-radius`（ellipse → `50%`）+ triangle → `clip-path: polygon(50% 0%,100% 100%,0% 100%)` + 可选边框
- `image`：`<img src="{dataUrl}" style="object-fit:{fit}">`
- `line`：绝对定位细长 div + `transform: rotate()`
- `group`：**不渲染框**（编辑器的虚线框是编辑辅助，导出时不要），直接渲染其子节点
- `table`：按 `colWidths` / `rowHeights` 铺 `flex` 网格，与 `NodeView.TableContent` 同构

**组合的处理**：`NodeView` 里组合是渲染占位框 + 子节点各自渲染。导出时组合框要去掉，子节点照常按绝对坐标画（因为它们的 `box` 本来就是画布坐标，不是相对坐标）。

---

## 4. 范围 B · 放映脚本（内联进导出的 HTML）

| 操作 | 行为 |
|---|---|
| `→` `↓` `Space` `PageDown` | 下一页 |
| `←` `↑` `PageUp` | 上一页 |
| `Home` / `End` | 首页 / 末页 |
| 左键点右半屏 / 左半屏 | 下一张 / 上一张 |
| `F` 或双击 | 进入全屏 / 退出全屏 |
| `Esc` | 退出全屏 |

- 底部右下角显示 `当前 / 总数`
- 切换用 `display: none` + `.is-active`，**加 200ms 淡入**（`opacity` transition）
- 窗口大小变化时重算缩放
- 脚本必须**内联且无依赖**，不引任何库

---

## 5. 范围 C · 编辑器内的放映

- 顶栏加「放映」按钮（`title="放映 (F5)"`），`F5` 也触发
- 点开后全屏覆盖整个窗口，用**同一套**渲染（可以复用导出器产出的 HTML 片段，也可以直接用 React 渲染，但视觉必须和导出结果一致）
- `Esc` 退出

> 建议：放映层直接 `iframe` 加载"导出时生成的同一份 HTML 字符串"（用 `srcdoc`）。这样**编辑器放映和导出产物天然同源**，不会出现"预览是对的、导出是错的"。若采用此方案，写进交接说明。

---

## 6. 字体：本轮**不嵌入字体文件**

原规格要求"交付时嵌入常用字子集字体文件"。**本轮不做**，原因：

1. 项目里没有字体文件，需要联网下载并核对 OFL 授权，不在本次范围内
2. 嵌入会让每个导出文件增加 2—3MB

**替代做法（必须做）**：在导出的 HTML 里加一段**字体自检**：

```js
// 放在放映脚本开头
const need = ['Noto Sans SC', 'Inter']; // 取文档 theme.fonts 里实际用到的
const missing = need.filter(f => !document.fonts.check(`16px "${f}"`));
if (missing.length) {
  // 右下角显示一条可关闭的黄色提示条：
  // 「缺少字体：xxx。文字可能换行或错位。建议改用系统自带字体后重新导出。」
  // 同时 console.warn
}
```

这条把"静默变形"变成"显式告警"，符合 `项目方案.md` 第 9.3 节的「缺字四步」。

**字体嵌入列进 v1.1**，写进交接说明的「没做的」一节。

---

## 7. 文件边界

**允许新建：**

```
src/export/renderHTML.ts        纯函数 Doc → HTML 字符串
src/export/styleSheet.ts        导出用的 CSS 字符串（或并入 renderHTML.ts）
src/export/runtime.ts           放映脚本源码（字符串常量）
src/components/Present.tsx      编辑器内放映层（若不用 iframe 方案）
```

**允许修改：**

```
src/components/TopBar.tsx       加「导出」「放映」两个按钮
src/App.tsx                     挂 F5 / 放映层
src/styles.css                  放映层与提示条样式
```

**绝对不许动：**

```
src/model/types.ts       冻结契约
src/model/ops.ts / serialize.ts
src/store/docStore.ts    导出是只读操作，不改文档
package.json             不许加依赖
src/components/NodeView.tsx  ← 只能 import 它的导出，不许改它
```

---

## 8. 禁止事项

- 不许加依赖（不许用 html2canvas、jsPDF、dom-to-image、prettier）
- 不许用 `document.documentElement.outerHTML` 之类抓取渲染结果当导出——会带进 React 痕迹和编辑器辅助元素（虚线框、手柄、选中环）
- 不许在 `renderHTML.ts` 里重新实现字号/行高/对齐计算——必须用 `NodeView` 导出的函数
- 不许导出成图片
- 不许留 TODO / 省略号
- 不许写测试文件、不许写 README

---

## 9. 验收标准（Lead 会用真实浏览器逐条实测）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 做 3 页（1 页文本+矩形、1 页图片、1 页表格），点「导出」 | 下载到一个 `.html` 文件 |
| 2 | **用 `file://` 直接打开这个文件**（不是 localhost） | 能正常显示，无白屏 |
| 3 | 打开时 Console | **零错误、零 404**（不许有任何外部请求） |
| 4 | 按 `→` 三次 | 翻到第 3 页，页码显示 `3 / 3` |
| 5 | 按 `←` / `Home` / `End` | 翻页正确 |
| 6 | 用鼠标框选一段文字 | 能选中（证明是真文本不是图） |
| 7 | `Ctrl+F` 搜文字 | 能搜到 |
| 8 | 缩放窗口 | 画布等比缩放、居中、不变形 |
| 9 | 对比：导出页截图 vs 编辑器截图 | 布局、位置、字号肉眼一致（±2px 内） |
| 10 | 点顶栏「放映」 | 全屏覆盖，能翻页，`Esc` 退出 |
| 11 | 组合对象 | 导出后**看不到虚线框**，但子对象位置正确 |
| 12 | 文件体积 | 3 页含 1 张图 < 5MB |
| 13 | `npx tsc --noEmit` / `npx vite build` | 双双 exit 0 |

---

## 10. 交付格式

写 `HANDOFF-S6.md` 到项目根目录，四节：

```markdown
# HANDOFF · S6
## 1. 文件树
## 2. 自检输出（tsc / build 原始输出 + 你实际打开导出文件时的 console 输出）
## 3. 我做的假设
## 4. 我明确没做的
```

聊天里只回一句「已写入 HANDOFF-S6.md」，不要贴文件全文。

---

## 11. 收尾

更新 `PROGRESS.md`：
- 版本 → 「S1—S6 完成，v1 功能闭环」
- 已完成表追加 S6 行
- 剩余未做删掉「导出」
- 已知限制加：「导出不嵌字体，只有运行时字体自检」「无静态降级版」
- 新坑写进「踩过的坑」

---

## 12. 测试提示

- 验证导出文件**必须用 `file://` 协议**，用 `http://localhost` 验会掩盖路径与内联问题
- 清 `localStorage` 有防抖竞态（见 PROGRESS 坑 7），自测请用全新 `--user-data-dir`
- headless 默认视口 500×320，记得 `Emulation.setDeviceMetricsOverride`

---

开始。
