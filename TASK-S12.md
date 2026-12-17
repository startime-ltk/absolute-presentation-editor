# 任务书 · S12（补局限 + 收小毛病）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `BACKLOG.md` —— 本轮的欠账来源
3. `src/model/ops.ts` 的表格相关函数（`tableAddRow` / `writeTable` / `stripSpans`）
4. `src/components/canvas/useCanvasPointer.ts` 的 `ResizeDrag` 分支
5. `src/components/NodeView.tsx` 的 `SelectionFrame`

---

## 1. 目标

不加新功能。把「做了但有边界」的补齐，把散落的小毛病收掉。

本轮 **A 段（局限）优先，B 段（UI）随后**。A 段做完先跑一遍回归，通过后再动 B。

---

## 2. A 段 · 补四条局限

### A1 · 表格缩放同步列宽行高（半天）

**现状**：表格缩放只改 `box`，`colWidths` / `rowHeights` 不动。拉大后右下出现空白，缩小则被裁切。这是 S7 明确留下的。

**要做**：

- 新增 `ops.tableScaleTo(slide, id, box)`：把表格的 `box` 设成新值，同时**按比例**缩放 `colWidths` 与 `rowHeights`
- `useCanvasPointer` 里「拖手柄缩放」命中 `type === 'table'` 时改用这个函数，其余类型仍用 `setNodeBox`
- 比例计算：
  - `scaleX = newW / oldW` → 每个 `colWidths[i] *= scaleX`
  - `scaleY = newH / oldH` → 每个 `rowHeights[i] *= scaleY`
  - 保留 2 位小数（与 `resizeBox` 一致）
- **不变量**：缩放后 `colWidths` 之和 ≈ `box.w`，误差 ≤ 1px（逐项取整允许累积误差，但要有断言或说明）

**验收**：
- 拖右下角把表格放大一倍 → `colWidths` 每项约翻倍，`box.w` 也约翻倍
- 只拉宽不拉高 → 只有 `colWidths` 变，`rowHeights` 不变
- 缩到很小 → 每项列宽不低于 1

### A2 · 增删行列遇合并时明确提示（半天）

**现状**：有合并单元格时点「加行」，内部先 `stripSpans` 把合并全拆开再增删——**静默破坏用户的合并**。

**要做**：`TableSection` 的加行/删行/加列/删列四个按钮，在动手前检查：

- 若该表**没有任何 span**（`cells.every(c => !c.rowspan && !c.colspan)`）→ 直接执行，不打扰
- 若有 span → `window.confirm('这张表里有 N 个合并单元格，继续会先把它们全部拆开。确定继续吗？')`，用户确认才执行

**不要**改成"智能保留合并"——那是另一件事，复杂度高，本轮不做（写进「没做的」）。

### A3 · 极扁 / 极扁小节点的手柄可用性（半天）

**现状**（S7 已知）：节点高度 < 28px 时，上下两个手柄（n / s）的命中区（14 屏幕像素）会互相重叠甚至盖住整个节点，导致抓不准。

**要做**：在 `SelectionFrame` 里按**节点在屏幕上的尺寸**（`box.h * zoom`、`box.w * zoom`）判断：

- 屏幕高度 < 28px → **不渲染 n / s 手柄**（保留四角与 e / w）
- 屏幕宽度 < 28px → **不渲染 e / w 手柄**（保留四角与 n / s）
- 两个方向都小于 28px → 只保留四角
- 判断用 `zoom` 换算，不是文档尺寸——放大到 400% 时同一个节点应该恢复全部手柄

**验收**：
- 插入线条（默认 24px 高）→ 选中它，**不应看到上下手柄**
- 把窗口缩放到 200% 后再选中同一节点 → 手柄数量按屏幕尺寸重新计算

### A4 · 图片重复裁剪不再累积损失（半天）

**现状**：裁剪 = 重编码替换 `src`。裁三次，压缩累积三次。

**要做**：加一个**模块级、会话内存缓存**（不持久化、不进文档模型）：

```ts
// src/utils/crop.ts 或独立文件
const originalSrcCache = new Map<string, string>();  // nodeId -> 最初的原图 src
```

- 打开裁剪对话框时：若缓存里有该 `nodeId`，用缓存的原图；否则把当前 `node.src` 存进缓存再打开
- 确认裁剪后：生成的新图**不写缓存**（缓存永远保留最初的原图）
- **不做**持久化：刷新页面后缓存清空，第一次裁剪基于当前（已裁过的）src

**这条要在交接说明里写清楚**：同一会话内反复裁剪无累积损失，跨刷新仍有（因为原图没有存进文档）。

---

## 3. B 段 · 收 UI 小毛病

### B1 · 「导出 PDF」改名为「打印 / PDF」（半小时）

现状两个按钮「导出」和「导出 PDF」太像，用户容易以为点后者会落地一个文件。

- 按钮文案改成 **「打印」**，`title` 写「打印当前文档（在对话框里选另存为 PDF，每页一张、文字可选中）」
- 不要改动其行为

### B2 · 删除页按钮常显（半小时）

现状：缩略图右上角的 `×` 只在悬停时 `opacity: 0 → 1`，不容易发现。

- 改成默认 `opacity: .45`，悬停变 `1`
- 只有一页时仍然不渲染（这条现在是对的，别破坏）

### B3 · 顶栏在窄窗口下不挤压（半天）

现状：窗口变窄时顶栏按钮互相挤压、文字被截。

- `.ape-topbar` 加 `overflow-x: auto`，`flex-wrap: nowrap`
- 按钮加 `flex: 0 0 auto`，不允许被压缩
- 右侧标题（`.tb-title`）在宽度不足时优先收缩（`min-width: 0` + `text-overflow: ellipsis`）
- **不要**做折叠菜单 / 汉堡菜单——那是新交互，本轮不做

---

## 4. 文件边界

**允许修改：**

```
src/model/ops.ts                         新增 tableScaleTo
src/components/canvas/useCanvasPointer.ts 表格缩放走 tableScaleTo
src/components/NodeView.tsx               SelectionFrame 按屏幕尺寸裁剪手柄
src/components/inspector/TableSection.tsx 增删行列前 confirm
src/components/ImageCropDialog.tsx        或 ImageSection.tsx：原图缓存
src/utils/crop.ts                         原图缓存（也可放新文件）
src/components/TopBar.tsx                 按钮改名
src/components/Thumbnails.tsx             删除按钮常显
src/styles.css                            顶栏响应式、缩略图按钮
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
src/export/*              本轮不碰导出
src/store/docStore.ts     除非 tableScaleTo 必须加 action（需要的话先报告）
package.json              不许加依赖
```

---

## 5. 禁止事项

- 不许加依赖
- 不许改 `types.ts`
- 不许在 `pointerdown` 里立即 `setPointerCapture`（坑 1）
- 不许把 A2 做成「智能保留合并」（那是新功能）
- 不许把 B3 做成折叠菜单（那是新交互）
- 不许把撤销历史持久化（**Lead 已决定不做**：文档 + 历史会超出 localStorage 配额，而刷新后内容本身还在，损失可接受）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 6. 验收标准

### A 段（先验这组）

| # | 动作 | 期望 |
|---|---|---|
| A1-1 | 插入表格，拖右下角放大一倍 | `colWidths` 每项约翻倍，表格没有右下空白 |
| A1-2 | 只拉宽不拉高 | `rowHeights` 不变 |
| A1-3 | 表格缩到很小 | 每项列宽 ≥ 1，不报错 |
| A1-4 | 上一步后 `Ctrl+Z` | 一步回到缩放前（尺寸与列宽都回来） |
| A2-1 | 合并 2×2 后点「加行」 | 弹出确认框，说明会拆开几个合并 |
| A2-2 | 确认框里点「取消」 | 表格完全不变 |
| A2-3 | 确认后 | 行数 +1，合并被拆开 |
| A2-4 | 没有合并的表格点「加行」 | **不弹框**，直接执行 |
| A3-1 | 插入线条（24px 高），选中 | 不显示上下手柄 |
| A3-2 | 放大到 200% 后选中同一节点 | 手柄数量按屏幕尺寸重新算（应变多） |
| A3-3 | 正常尺寸的矩形 | 8 个手柄都在 |
| A4-1 | 裁剪一次 → 再裁剪一次 → 再裁剪一次 | 每次裁出的图都基于原图，画质不递减 |
| A4-2 | 刷新后再裁剪 | 基于当前 src（可接受，见交接说明） |

### B 段

| # | 判据 |
|---|---|
| B1-1 | 顶栏按钮文案是「打印」，不是「导出 PDF」 |
| B1-2 | 点它仍然弹出打印对话框 |
| B2-1 | 缩略图上的删除按钮默认可见（不再是完全透明） |
| B2-2 | 只有一页时不显示删除按钮（回归） |
| B3-1 | 窗口缩到 900px 宽，顶栏不挤压、可横向滚动 |

### 回归

| # | 判据 |
|---|---|
| R1 | `tsc` / `vite build` 双 exit 0 |
| R2 | 拖拽移动、框选、双击进文本编辑（坑 1） |
| R3 | 非表格的手柄缩放正常 |
| R4 | 撤销 / 重做 |
| R5 | 导出产物仍能 `file://` 打开、零外部请求、字体内嵌 |
| R6 | 图片裁剪仍可用 |

---

## 7. 交付格式

写 `HANDOFF-S12.md`，四节。聊天里只回一句「已写入 HANDOFF-S12.md」。

---

## 8. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.7，已知限制里删掉本轮修掉的四条，其余保留
- BACKLOG：删掉 U4 / U5 / U6，以及「表格缩放不同步」「手柄挤压」「裁剪累积」相关描述
- 新坑写进「踩过的坑」

---

## 9. 提醒

- A 段四条互相独立，**一条做完手动验一条**，别攒到最后一起调
- A1 最容易出错的地方是「缩放过程中」的预览盒与最终提交不一致——预览用 `ResizeDrag.box`，提交走 `tableScaleTo`，两边算出来的必须是同一个盒
- A3 判断手柄要不要渲染时，用的是 `box.w * zoom`，**不是** `box.w`

---

开始。
