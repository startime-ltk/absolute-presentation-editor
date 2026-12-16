# 任务书 · S8（重构 + 表格合并单元格）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑（坑 1、2 与本轮 P1 无关，但 P2 表格渲染会碰到坑 15 的 OOM 教训与坑 19 的 vite 监听问题）
2. `src/components/Canvas.tsx`（870 行）、`src/components/Inspector.tsx`（655 行）—— 本轮先拆它们
3. `src/model/types.ts` —— **冻结契约，一个字符都不许改**
4. `src/components/NodeView.tsx` 的 `TableContent` —— 本轮要改成 grid

---

## 1. 目标

两段，顺序不能反：

- **S8-A 重构**（1—2 天）：把 `Canvas.tsx` 与 `Inspector.tsx` 拆到可维护规模
- **S8-B 表格合并单元格**（4—5 天）：这是 `types.ts` 里 `rowspan` / `colspan` 早就预留、但一直没有入口的能力

外加一个半小时的小项（U3）。

---

## 2. S8-A · 重构

### 2.1 硬指标

| 文件 | 现在 | 目标 |
|---|---|---|
| `src/components/Canvas.tsx` | 870 行 | **≤ 400 行** |
| `src/components/Inspector.tsx` | 655 行 | **≤ 200 行**（只留外壳与分发） |

### 2.2 拆分方案（按这个拆，别自创）

```
src/components/Canvas.tsx                 外观、缩放容器、把 hook 拼起来（≤400 行）
src/components/canvas/useCanvasPointer.ts  pointerdown/move/up 全部逻辑（移动/缩放/框选三态）
src/components/canvas/useCanvasKeyboard.ts 方向键、Delete、Ctrl+G / Ctrl+Shift+G
src/components/canvas/CanvasContextMenu.tsx 右键菜单（置顶/上移/下移/置底/删除）
src/model/resize.ts                        resizeBox 纯函数（从 Canvas 移出，它是纯计算）
```

```
src/components/Inspector.tsx              外壳：选中分发、页面态面板（≤200 行）
src/components/inspector/NumField.tsx     数字输入框（草稿态 + 回车/失焦提交）
src/components/inspector/TextSection.tsx
src/components/inspector/ShapeSection.tsx
src/components/inspector/LineSection.tsx
src/components/inspector/ImageSection.tsx
src/components/inspector/TableSection.tsx
src/components/inspector/GroupSection.tsx
src/components/inspector/CellRangeBar.tsx  （S8-B 新增：单元格选区状态条 + 合并/拆分按钮）
```

### 2.3 拆分铁律

- **纯搬家，不改行为。** 拆完先跑一遍完整回归，通过后再做 S8-B。不要一边拆一边加功能。
- `resizeBox` 移到 `src/model/resize.ts` 后，**它仍然不许 import react**（模型层约定）。
- 拆分后所有导出符号的语义不变；`NodeView.tsx` 导出的 `textBoxStyle` / `resolveColor` / `valignToFlex` / `alignToFlex` 保持原样（导出器依赖它们）。

---

## 3. S8-B · 表格合并单元格

### 3.1 数据表示（不许加字段）

`types.ts` 冻结，`TableCell` 只有 `t / rowspan / colspan / align / valign / bold`。

**覆盖关系靠推导，不靠标记**：

```
渲染时从 (r=0,c=0) 开始按行扫描：
  若 (r,c) 已被前面某个主格覆盖 → 跳过
  否则它是一个主格，占据 rowspan × colspan 的区域，把这块区域内除自己以外的格子标记为「已覆盖」
```

扁平数组长度恒为 `rows * cols`，`ops.ts` 的 `assertTable()` 不变量不变。

**被覆盖的格内容一律清空（`t: ''`）**，合并时丢弃。这是标准行为，且撤销能回退。

### 3.2 单元格选区

| 操作 | 行为 |
|---|---|
| 单击单元格 | 选中该格（单选），面板显示「当前格 r,c」 |
| `Shift` + 单击 | 从锚点格扩展成**矩形区域** |
| 单击画布空白 / 选中别的节点 | 清除单元格选区 |
| 选区视觉 | 选中区域外框强调色 1.5px，内部非锚点格淡化填充 |

选区状态**不进 `uiStore`、不进 `TableNode`**（两者都冻结或不该被文档数据污染）。参照 `TableCellEditor.tsx` 已有的模块级外部 store + `useSyncExternalStore` 写法，新建一个同类 store（可放在 `inspector/CellRangeBar.tsx` 或独立文件）。

### 3.3 合并 / 拆分

| # | 规则 |
|---|---|
| B1 | 选区必须为 **≥ 2 格** 的矩形区域，否则「合并」按钮禁用 |
| B2 | 区域内**只要有任一格本身已是合并格（rowspan>1 或 colspan>1），拒绝合并**并提示「请先拆分区域内已有的合并」 |
| B3 | 合并：左上角格变成主格，`rowspan` / `colspan` = 区域高宽；其余格 `t: ''` |
| B4 | 拆分：把主格的 `rowspan` / `colspan` 归 1，被覆盖格恢复为空格（内容不恢复） |
| B5 | 拆分按钮只对「当前格是主格且有 span」时可用 |
| B6 | 合并 / 拆分都走 `applyDoc()`，各占撤销栈一步 |

### 3.4 行列增删遇合并

`tableAddRow` / `tableRemoveRow` / `tableAddCol` / `tableRemoveCol` 现在假设全是 1×1 格。遇到 span 会破坏不变量。

**本轮规则（简单、可预测）**：增删行列之前，**先把所有 span 拆回 1×1**，再执行增删。并在交接说明里写清这个行为。

> 更聪明的做法（按位置智能调整 span）复杂度高、容易出错，本轮不做。

### 3.5 渲染改造

`NodeView.tsx` 的 `TableContent` 现在是 `flex` 铺格，做不了跨行列。改成：

```css
display: grid;
grid-template-columns: {colWidths 拼成 "120px 120px 120px"};
grid-template-rows: {rowHeights 拼成 "40px 40px"};
```

单元格：`gridColumn: span {colspan}`, `gridRow: span {rowspan}`；被覆盖的格**不渲染 DOM**。

**硬要求**：非合并表格的视觉必须与现在**完全一致**（间距、边框、内边距、字号、对齐）。这是验收项。

### 3.6 导出侧

`src/export/renderHTML.ts` 里表格也是自己拼的 HTML。**必须同步改成 grid**，否则"导出与编辑器一致"这条会破。

> `src/export/*` 在 v1.1 已验收通过，但本轮必须跟着改——这是唯一被允许动它的理由，改完必须回归导出链。

---

## 4. U3 · 新建对象别再重叠（半小时）

现在「插入文本 / 矩形 / 线条 / 图片 / 表格」一律落在画布正中，连插三个会完全重叠。

修法：插入前检查中心位置是否已有节点的 `box` 覆盖该中心点；若有，按 `+24px` 阶梯偏移直到不重叠（最多偏移 8 次，之后不再避让）。

---

## 5. 文件边界

**允许修改：**

```
src/components/Canvas.tsx
src/components/Inspector.tsx
src/components/NodeView.tsx         TableContent 改 grid
src/components/TopBar.tsx           U3 插入避让
src/model/ops.ts                    mergeCells / splitCell / 行列增删先拆 span
src/model/resize.ts                 新建（从 Canvas 移出）
src/store/docStore.ts               mergeCells / splitCell action
src/export/renderHTML.ts            表格改 grid
src/export/styleSheet.ts            表格样式（如需要）
src/styles.css
```

**允许新建：** 第 2.2 节列出的全部文件，以及单元格选区 store。

**绝对不许动：**

```
src/model/types.ts        冻结契约（不加任何字段）
src/model/serialize.ts    除非发现归一化 bug，先报告
package.json              不许加依赖
```

---

## 6. 禁止事项

- 不许改 `types.ts`（尤其不许加 `covered` 之类字段）
- 不许加依赖
- 不许在 `pointerdown` 里立即 `setPointerCapture`（坑 1）
- 不许用原生 `dblclick` 判定（坑 2）
- 不许让 `src/model/*` import react
- 不许留 TODO / 省略号
- **不许自行 git commit / push**（上一轮有执行体越界提交了一个文件，这轮再犯视为失败）

---

## 7. 验收标准

### 7.1 重构（先验这组，不通过就别往下做）

| # | 判据 |
|---|---|
| R1 | `Canvas.tsx` ≤ 400 行、`Inspector.tsx` ≤ 200 行 |
| R2 | 拆分后 `tsc` / `vite build` 双 exit 0 |
| R3 | 手柄拖拽缩放仍可用（拖 se 宽高各 +100） |
| R4 | 拖手柄后双击文本仍能进编辑（坑 1 未复发） |
| R5 | 撤销 / 重做仍可用 |
| R6 | 多页排序仍可用 |
| R7 | 导出产物仍能 `file://` 打开、零外部请求、字体仍内嵌 |

### 7.2 合并（R1—R7 通过后再验）

| # | 动作 | 期望 |
|---|---|---|
| B1 | 插入 3×3 表格，单击一格 | 面板显示当前格 |
| B2 | 按住 Shift 单击对角格 | 选中 2×2 区域，外框高亮 |
| B3 | 点「合并」 | 该区域变成一格，跨 2 行 2 列 |
| B4 | 再点「拆分」 | 恢复 4 个格（内容不恢复） |
| B5 | 合并后 `Ctrl+Z` | 一步回到合并前 |
| B6 | 选中 L 形（非矩形）区域 | 「合并」禁用 |
| B7 | 对一个已合并的格再与其他格合并 | 拒绝并提示 |
| B8 | 合并后点「加一行」 | 先拆 span 再加行，表格不崩 |
| B9 | 合并后的表格导出 | 产物里跨行列渲染正确，与编辑器一致 |
| B10 | 非合并表格渲染 | 与改造前**逐像素一致**（截图对比） |

---

## 8. 交付格式

写 `HANDOFF-S8.md`，四节：

```markdown
# HANDOFF · S8
## 1. 文件树（含拆分前后行数对比）
## 2. 自检输出（tsc / build / 回归 / 合并用例）
## 3. 我做的假设
## 4. 我明确没做的
```

聊天里只回一句「已写入 HANDOFF-S8.md」。

---

## 9. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.3，能力表追加合并单元格，删掉「表格不支持合并」这条已知限制
- BACKLOG：删掉 F1（合并单元格）、T2（拆文件）、U3（重叠）
- 新坑写进「踩过的坑」

---

## 10. 提醒

- **先重构、回归通过、再动合并。** 混着做，出问题时你分不清是搬家搬坏了还是新功能写错了
- 表格改 grid 是风险最高的一步：非合并表格的视觉必须和现在一模一样，改完立刻截图对比
- 导出侧表格渲染不同步改 = 产品核心承诺破裂

---

开始。
