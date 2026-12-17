# 任务书 · S10（打印与 PDF）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `src/export/styleSheet.ts`、`src/export/runtime.ts`、`src/export/renderHTML.ts` —— 本轮主战场
3. `src/components/Present.tsx` —— iframe + srcdoc 的现成写法，编辑器内打印可以复用
4. `C:\Users\25323\Desktop\项目方案.md` 第 9.2 节（三档降级）

---

## 1. 目标

让产物能变成一份**正式的、不可编辑的、能打印的**文件。

不做自研 PDF 生成器——走浏览器打印路径。理由：CID 字体映射 + 分页算法要 3—5 天且容易出错，而浏览器打印已经把这两件事做完了。

---

## 2. 范围 A · 导出产物支持打印（核心）

### 2.1 现在的状态

导出的 HTML 是：黑底 + 只有当前 `.ape-slide` 可见（`display:none` 隐藏其余）+ `transform: scale()` 适配窗口。

直接 `Ctrl+P` 会打出：一堆空白页、黑底、被裁切的画面。

### 2.2 要加的东西

在 `styleSheet.ts` 生成的 CSS 末尾追加 `@media print`：

```css
@media print {
  @page { size: 13.333in 7.5in; margin: 0; }   /* 1280×720 px ÷ 96 = 16:9 */

  html, body { background: #fff !important; }

  #ape-deck {
    transform: none !important;      /* 去掉屏幕上的缩放 */
    width: 1280px; height: 720px;
    display: block;
  }

  .ape-slide {
    display: block !important;        /* 全部显示，不靠 JS 切换 */
    width: 1280px; height: 720px;
    break-after: page;
    page-break-after: always;         /* 老内核兜底 */
    animation: none !important;       /* 去掉 200ms 淡入 */
    opacity: 1 !important;
  }
  .ape-slide:last-child { break-after: auto; page-break-after: auto; }

  /* 打印时不该出现的东西 */
  .ape-hud, #ape-warn, .ape-print-btn { display: none !important; }
}
```

**必须做到**：

| # | 判据 |
|---|---|
| A1 | 每张幻灯片**独占一页**，页数 = `slides.length` |
| A2 | 无黑底（background 白） |
| A3 | 无页码、无缺字提示条、无打印按钮 |
| A4 | 无动画（打印瞬间不应有半透明的页） |
| A5 | **文字是文本层**，不是图片（PDF 里能选中、能搜） |
| A6 | 16:9，不裁切、不留白边 |

### 2.3 产物里加一个打印按钮

屏幕显示时，右下角（页码旁边）放一个小按钮「打印 / 存为 PDF」，点击 `window.print()`。

- 打印时隐藏（已在上面 CSS 里）
- 样式克制：半透明深色圆角，`opacity: .6`，hover 到 `1`
- **不要**做成醒目的大按钮——它是辅助功能，不是主功能

---

## 3. 范围 B · 编辑器内「导出 PDF」入口

### 3.1 交互

顶栏加「导出 PDF」按钮，位置在「导出」右边。

点击后：

1. 生成导出 HTML（复用现有的 `renderDocHTML` + `loadFontFaceCss`，和「导出」同一条路径）
2. 用**隐藏的 iframe** 加载这份 HTML（`srcdoc`）
3. 等 iframe `load` 事件（含字体就绪）
4. 调 `iframe.contentWindow.print()`
5. 关闭 iframe

### 3.2 硬要求

| # | 判据 |
|---|---|
| B1 | 点「导出 PDF」弹出系统打印对话框 |
| B2 | 打印预览里**每页一张**，与产物一致 |
| B3 | 不下载任何文件（这是"打印"，不是"导出文件"） |
| B4 | iframe 用完即销毁，不留在 DOM 里 |
| B5 | 用户在打印对话框里取消 → 无副作用、无报错 |
| B6 | 字体必须带上（内嵌字体已在 HTML 里，Chromium 打印会嵌入） |

### 3.3 一个已知限制（写进交接说明）

浏览器打印对话框里用户需要自己选「另存为 PDF」。这是**系统行为，无法跳过**——不要试图用 JS 自动保存 PDF。

---

## 4. 文件边界

**允许修改：**

```
src/export/styleSheet.ts      追加 @media print
src/export/renderHTML.ts      产物里加打印按钮 + 打印按钮的点击脚本
src/export/runtime.ts         打印按钮的绑定（或直接 inline onclick）
src/components/TopBar.tsx     加「导出 PDF」按钮
src/components/Present.tsx    如需复用 iframe 逻辑可顺手改（见下）
src/styles.css                顶栏按钮样式
```

**允许新建：**

```
src/export/print.ts           生成 iframe 并触发打印的封装
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
src/model/*               本轮是渲染/导出的事，不碰模型
src/store/docStore.ts
package.json              不许加依赖（尤其不许装 jsPDF / pdf-lib）
```

---

## 5. 禁止事项

- 不许加依赖（尤其 jsPDF / pdf-lib / html2pdf）
- 不许自研 PDF 字节流生成
- 不许把页面渲成图片再打印（会丢文本层，违背 A5）
- 不许改 `types.ts`
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 6. 验收标准

| # | 动作 | 期望 |
|---|---|---|
| 1 | 做 3 页（含一张图片、一个表格），点「导出」 | 产物落地 |
| 2 | 用 `file://` 打开产物，`Ctrl+P` 看预览 | **正好 3 页**，每页一张，无黑底、无页码 |
| 3 | 预览第 1 页 | 与编辑器第 1 页一致，16:9，无裁切 |
| 4 | 在 PDF 预览里框选文字 | 能选中（是文本层） |
| 5 | 产物页面右下角 | 能看到「打印 / 存为 PDF」小按钮 |
| 6 | 点编辑器顶栏「导出 PDF」 | 弹出打印对话框 |
| 7 | 打印预览里 | 3 页，与产物一致 |
| 8 | 取消打印 | 页面正常，无 iframe 残留（`document.querySelectorAll('iframe').length === 0`） |
| 9 | 用 CDP 的 `Page.printToPDF` 生成 PDF | 能生成，页数 = 3 |
| 10 | `tsc` / `vite build` | 双 exit 0 |
| 11 | 回归：导出 HTML 仍能 `file://` 打开、零外部请求、字体仍内嵌 | 通过 |
| 12 | 回归：编辑器正常编辑不受影响（拖拽、双击、撤销） | 通过 |

---

## 7. 交付格式

写 `HANDOFF-S10.md`，四节。聊天里只回一句「已写入 HANDOFF-S10.md」。

**特别注意**：第 9 条要用 CDP 真实生成一次 PDF 并把页数写进交接说明——不要只靠"看起来对"。

---

## 8. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.5，能力表追加「打印 / PDF」
- BACKLOG：把 F4（PDF 导出）改成「走浏览器打印已支持，自研 PDF 仍待评估」
- 新坑写进「踩过的坑」

---

## 9. 提醒

- `@page` 的 `size` 只能用物理单位。`13.333in × 7.5in` 是 1280×720 px 在 96dpi 下的换算，写 `1280px 720px` 某些浏览器不认
- 打印时 `transform: scale()` 必须去掉，否则会被二次缩放
- 老内核用 `page-break-after: always` 兜底，现代内核用 `break-after: page`，两个都写
- iframe 打印在 Chromium 里可用；`srcdoc` 与父页同源，`contentWindow.print()` 不会被拦

---

开始。
