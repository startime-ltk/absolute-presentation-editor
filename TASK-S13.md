# 任务书 · S13（等距吸附 + 打印选项 + 完整示例）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `src/model/snap.ts` —— S9 写的吸附纯函数，本轮要扩展
3. `src/components/canvas/useCanvasPointer.ts` —— 吸附的接线点
4. `src/export/renderHTML.ts` 与 `styleSheet.ts` —— 打印样式在这里生成
5. `src/model/templates.ts` —— 三个模板，本轮加第四项

---

## 1. 目标

`BACKLOG.md` 里最后三个「还没做的功能」。三件事互相独立，按 P1 → P2 → P3 顺序做。

---

## 2. P1 · 等距吸附（半天）

### 2.1 只做这一种

**对象被夹在两个已有对象之间时，吸附到「左右间距相等」的位置。**

不做：三个以上对象的间距统一、多行多列的网格对齐。那些复杂度高、收益低。

### 2.2 算法

在 `src/model/snap.ts` 加：

```ts
/** 等距候选：在 axis 轴上，把 moving 调整到左右邻居间距相等的位置。 */
export function computeGapSnap(
  moving: Box,
  others: Box[],
  axis: 'x' | 'y',
  threshold: number,
): { delta: number; gap: number; leftEdge: Box; rightEdge: Box } | null;
```

规则：

- **x 轴**：找 `A.right <= moving.left` 里最靠近的（即 `A.right` 最大的）作为左邻；`B.left >= moving.right` 里最靠近的（`B.left` 最小）作为右邻
- 两个邻居都存在才计算
- 目标位置：让 `moving.left - A.right === B.left - moving.right`
- 解出 `delta = ((B.left - A.right) - moving.w) / 2 - (moving.left - A.right)`
- `|delta| <= threshold` 才返回，否则 `null`
- y 轴同理（用 top/bottom）

### 2.3 与已有候选的优先级

`computeSnap` 现在有 edge / center / page 三类候选。加入 gap 后：

**统一比较，取位移绝对值最小的那个。** 绝对值相同时的优先级：`edge > center > page > gap`。

不许出现「两个候选同时生效、位移叠加」——那会让对象滑走。

### 2.4 视觉

等距吸附生效时，除参考线外，在**两个间隙里各画一条水平（或垂直）虚线**，用来示意「这两段一样长」。

- 用 `data-snap-gap="x"` 标记，方便验收时定位
- 颜色与参考线一致，但可以更淡（`opacity: .55`）
- 粗细同样按 `1/zoom` 反算

### 2.5 验收

| # | 动作 | 期望 |
|---|---|---|
| P1-1 | 放三个矩形在同一水平线上，把中间那个往左拖偏 5px | 自动吸回「左右间距相等」的位置 |
| P1-2 | 上一步吸附时 | 出现两条等长虚线标记 |
| P1-3 | 拖到偏离 30px 的位置 | 不吸附（超阈值） |
| P1-4 | 只有一侧有邻居时 | 不触发等距吸附（只有边缘/中心吸附） |
| P1-5 | 按住 `Alt` | 所有吸附（含等距）都关闭 |
| P1-6 | 松手后 `Ctrl+Z` | 一步回到拖动前 |

---

## 3. P2 · 打印选项（1 天）

### 3.1 只做两个选项

| 选项 | 值 | 默认 |
|---|---|---|
| 页码 | 开 / 关 | 关 |
| 纸张 | 16:9（13.333×7.5in） / A4 横向 | 16:9 |

不做：自定义边距、A4 纵向、讲义多页合一。

### 3.2 实现

`renderDocHTML(doc, options?)` 加第二参数：

```ts
export interface PrintOptions {
  pageSize: 'wide' | 'a4l';
  pageNumbers: boolean;
}
```

- **页码开**：产物底部居中画 `1 / N`（用 CSS `counter` 或每页一个绝对定位元素；简单起见在每页底部绝对定位一个 `.ape-page-no`，内容由 runtime 填）
- **A4 横向**：`@page { size: A4 landscape; margin: 0 }`，且内容按「A4 比例」缩放居中（A4 横是 297×210mm ≈ 1.414:1，16:9 是 1.778:1，所以内容会上下留白，要居中）
  - 做法：`.ape-slide` 内套一个缩放容器，`transform: scale(min(297mm宽 / 1280px, 210mm高 / 720px))` —— **注意单位换算**，用 px 按 96dpi 折：A4 横 = 1122.5×793.7px
- **打印对话框入口**：顶栏「打印」按钮改成先弹一个小面板（两个开关），点「开始打印」再走原来的 iframe 流程
- **产物里的打印按钮**：保持用默认选项（16:9、无页码），不弹面板（产物里没有 UI 承载面板）

### 3.3 验收

| # | 动作 | 期望 |
|---|---|---|
| P2-1 | 点「打印」 | 弹出选项面板，有「页码」和「纸张」两个控件 |
| P2-2 | 页码开 + 16:9，用 CDP `printToPDF` | PDF 每页底部出现 `1 / N` 形式的页码 |
| P2-3 | 页码关 | PDF 里没有页码 |
| P2-4 | 纸张选 A4 横向 | PDF 的 MediaBox 是 A4 横向比例（约 842×595pt） |
| P2-5 | A4 下内容 | 完整可见、居中，不被裁切 |
| P2-6 | 取消面板 | 不弹打印对话框，无副作用 |

---

## 4. P3 · 完整示例文档（半天）

### 4.1 内容

一份 **5 页**的完整样例，主题是「一次技术分享」：

| 页 | 内容 |
|---|---|
| 1 | 封面：标题 + 副标题 + 强调色横线 |
| 2 | 要点页：4 条要点 |
| 3 | 图文页：左文右图（用一个形状占位） |
| 4 | 表格页：3×4 表格（含一处合并） |
| 5 | 结尾页：一句话 + 联系方式 |

全部用 `@text` / `@accent` / `@muted` 主题引用，不写死 hex。

### 4.2 入口

「模板」面板底部加一项 **「完整示例（5 页，会替换当前文档）」**，与上面三个「替换当前页」的模板在视觉上分开（加一条分隔线）。

### 4.3 实现

- `templates.ts` 加 `buildExampleDoc(): Doc`（返回整份文档，不是单页）
- `docStore` 加 `replaceDoc(doc)`，走 `applyDoc()`，可撤销
- 点击后**直接替换**，不二次确认（撤销能救回来）；但文案里写明「会替换当前文档」

### 4.4 验收

| # | 动作 | 期望 |
|---|---|---|
| P3-1 | 点「模板」 | 面板里出现「完整示例（5 页…）」，与三个单页模板之间有分隔 |
| P3-2 | 点它 | 文档变成 5 页，缩略图 5 张 |
| P3-3 | 逐页看 | 五页内容都对，没有溢出画布的内容 |
| P3-4 | 第 4 页的表格 | 有合并单元格，且渲染正常 |
| P3-5 | `Ctrl+Z` | 一步退回加载前的文档 |
| P3-6 | 加载示例后导出 | 产物 5 页、能放映、字体仍内嵌 |

---

## 5. 文件边界

**允许修改：**

```
src/model/snap.ts                          加 computeGapSnap，并入 computeSnap 的候选比较
src/components/canvas/useCanvasPointer.ts  接线（gap 标记透出）
src/components/Canvas.tsx                  渲染等距虚线
src/export/renderHTML.ts                   PrintOptions 参数、页码元素
src/export/styleSheet.ts                   @page 尺寸切换、A4 缩放居中
src/export/runtime.ts                      填页码（如需要）
src/components/TopBar.tsx                  打印选项面板
src/model/templates.ts                     加 buildExampleDoc
src/store/docStore.ts                      replaceDoc
src/styles.css                             gap 标记、打印面板、页码
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
package.json              不许加依赖
```

---

## 6. 禁止事项

- 不许加依赖
- 不许改 `types.ts`
- 不许在 `pointerdown` 里立即 `setPointerCapture`（坑 1）
- 不许让多个吸附候选同时生效（位移叠加会让对象滑走）
- 不许把等距做成「三对象以上全局等距」（本轮只做夹在两邻居之间）
- 不许加 A4 纵向 / 自定义边距（本轮只做两个选项）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 7. 回归

| # | 判据 |
|---|---|
| R1 | `tsc` / `vite build` 双 exit 0 |
| R2 | 边缘 / 中心 / 画布吸附仍正常（S9 行为不变） |
| R3 | 拖拽、框选、双击进编辑（坑 1） |
| R4 | 表格缩放同步列宽（S12） |
| R5 | 手柄按屏幕尺寸裁剪（S12） |
| R6 | 导出产物 `file://` 可打开、零外部请求、字体内嵌 |
| R7 | 三个单页模板仍能套用 |

---

## 8. 交付格式

写 `HANDOFF-S13.md`，四节。聊天里只回一句「已写入 HANDOFF-S13.md」。

**特别注意 P2**：必须用 CDP `printToPDF` 真实生成 PDF 来验页码与 A4 尺寸，不能只看 CSS。

---

## 9. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.8，能力表追加三项
- BACKLOG：删掉 F7 / F9 / F10，只剩 F5（组合内表格可编辑）与 F3（静态降级版）
- 新坑写进「踩过的坑」

---

## 10. 提醒

- 等距算法最容易出的是「抖动」：算出来的 delta 在阈值边缘反复触发。用 `|delta| <= threshold`，不要在边界上做二次修正
- A4 的 `@page` 单位用 `A4 landscape` 关键字，比手写尺寸可靠
- 页码必须**打印时才出现**，屏幕上不能有（加 `@media print` 限定）
- 完整示例的内容不要太满——留白是设计的一部分，也避免溢出暴露排版边界

---

开始。
