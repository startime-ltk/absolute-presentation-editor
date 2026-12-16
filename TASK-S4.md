# 任务书 · S4（组合 + 表格基础编辑）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读（按顺序）

1. `PROGRESS.md` —— 已完成的 19 项能力、**四个已踩过的坑**、剩余未做项
2. `src/model/types.ts` —— **冻结契约，一个字符都不许改**
3. `src/model/ops.ts`、`src/model/factory.ts`、`src/store/docStore.ts`、`src/store/uiStore.ts`
4. `src/components/Canvas.tsx`（交互核心）、`NodeView.tsx`（渲染分发）、`TextEditor.tsx`（非受控编辑）
5. `C:\Users\25323\Desktop\项目方案.md` 第 7 节（六种对象）、第 8 节（交互规格）

---

## 1. 目标

补上 v1 缺的最后两块：**组合**与**表格基础编辑**。

做完之后，六种对象全部可创建、可编辑、可持久化。

---

## 2. 范围 A · 组合

### 要做的

| # | 功能 | 交互 |
|---|---|---|
| A1 | 编组 | 选中 ≥2 个对象，`Ctrl+G`，生成 `GroupNode` |
| A2 | 解组 | 选中组合，`Ctrl+Shift+G`，子节点恢复为顶层 |
| A3 | 组合包围盒 | `group.box` = 所有子节点的最小外接矩形；编组时重算一次 |
| A4 | 点击选中组合 | 点到组合内的任意子元素，选中**组合本身**，不是子元素 |
| A5 | 整体拖动 | 拖动组合时，子节点跟随，相对位置不变 |
| A6 | 属性面板 | 选中组合时显示「组合」+ 子对象数量 + 只读尺寸 |

### 关键实现要点（不要自己另设计）

- **数据结构已经是扁平的**：子节点的 `parentId` 指向组合 id，组合的 `children` 列出子 id。两处都要维护。
- **拖动已经支持级联**：`Canvas.tsx` 里已有 `expandWithChildren()` 和 `movableIds()`，选中组合时会把子节点 id 一起放进 moves。**不要重写这段**，只要保证 `Ctrl+G` 时把 `parentId` 正确写进子节点。
- **A4 是本次唯一的交互难点**：`nodeIdFromEvent()` 目前返回最内层的 `data-node-id`。需要加一层：拿到 id 后，沿着 `parentId` 往上找到最顶层的祖先，用它做命中结果。
- 编组后子节点的 `box` **保持画布坐标不变**（不要转成相对坐标）。组合的 box 只是包围盒，用于显示和选中。
- 解组时把子节点的 `parentId` 置为 `null`，并删掉组合节点本身。

### 不做的

- 组合套组合（v1 限制，单层）
- 双击进入组内编辑
- 组内单独选中某个子元素

---

## 3. 范围 B · 表格基础编辑

### 要做的

| # | 功能 | 交互 |
|---|---|---|
| B1 | 插入表格 | 顶栏「插入表格」→ 3×3，列宽均分，行高 40 |
| B2 | 单元格文字编辑 | 双击单元格进入编辑，`Esc` / 失焦退出，支持中文 |
| B3 | 加行 / 删行 / 加列 / 删列 | 属性面板四个按钮 |
| B4 | 单元格对齐 | 左 / 中 / 右（作用于当前编辑过的单元格或全部） |
| B5 | 表格样式 | 字号、边框颜色、边框粗细 |

### 关键实现要点

- `TableNode` 的字段：`rows`、`cols`、`colWidths[]`、`rowHeights[]`、`cells[]`（长度恒为 `rows*cols`，行优先）、`borderColor`、`borderWidth`、`fontSize`。
- **不变量必须守住**：`ops.ts` 里已有 `assertTable()`，任何改行列的操作都要同步调整 `colWidths` / `rowHeights` / `cells` 三个数组，否则会抛错。
- **加行**：`rowHeights` push 默认值，`cells` 在**对应位置插入** `cols` 个空格子（不是追加到末尾）。
- **加列**：`colWidths` push，`cells` 要**每行都插一个**（不能只插一次）。
- B2 的编辑层可参照 `TextEditor.tsx` 的**非受控写法**：只在挂载时写一次 `textContent`，`onInput` 回写模型，`onKeyDown` 里 `stopPropagation()` 防止方向键冒泡到画布。

### 不做的

- **合并单元格（rowspan / colspan）** —— 推到 S5。理由：需要一套「单元格选择」交互模型，成本高且简历场景用得少。
- 拖拽调列宽 / 行高（走属性面板数字框）
- 表格内嵌套表格、单元格内富文本

---

## 4. 文件边界

**只许改这些文件：**

```
src/model/ops.ts            追加组合与表格相关纯函数
src/model/factory.ts        追加 createGroupNode / createTableNode
src/store/docStore.ts       追加对应 action
src/components/Canvas.tsx   Ctrl+G / Ctrl+Shift+G、命中提升到组合祖先
src/components/NodeView.tsx 组合渲染（现在是占位框，改成虚线框 + 子元素照常渲染）
src/components/Inspector.tsx 追加 GroupSection / TableSection
src/components/TopBar.tsx   追加「插入表格」
src/styles.css              追加表格编辑与组合样式
```

**新建允许：**

```
src/components/TableCellEditor.tsx
```

**绝对不许动：**

```
src/model/types.ts      ← 冻结契约
src/model/serialize.ts  ← 除非表格归一化有 bug，发现问题先报告不要自己改
src/store/uiStore.ts    ← 除非确实需要新状态，先报告
package.json            ← 不许加任何依赖
```

---

## 5. 禁止事项

- 不许加任何新依赖（不许用 react-dnd、immer、uuid、任何表格库）
- 不许用 `<canvas>` / Canvas 2D / SVG 画布做主体渲染
- 不许改 `types.ts` 的任何字段名、类型、嵌套层级
- 不许在 `pointerdown` 里立即 `setPointerCapture`（见 `PROGRESS.md` 坑 1）
- 不许依赖浏览器原生 `dblclick` 做单元格进入编辑（见坑 2，用 `lastDownRef` 那套自判逻辑）
- 不许留 `// TODO` / 省略号 / 占位实现
- 不许写测试文件、不许写 README

---

## 6. 验收标准（Lead 会用这些逐条实测）

| # | 动作 | 期望结果 |
|---|---|---|
| 1 | 插入两个矩形，框选，按 `Ctrl+G` | 出现一个组合框，右侧面板显示「组合」，子对象数 = 2 |
| 2 | 点击组合内的某个矩形 | 选中的是**组合**，不是那个矩形 |
| 3 | 拖动组合 | 两个矩形一起移动，相对位置不变 |
| 4 | 按 `Ctrl+Shift+G` | 变回两个独立矩形，可分别选中 |
| 5 | 点「插入表格」 | 3×3 表格出现，列宽均分 |
| 6 | 双击左上角单元格，输入「测试」，按 `Esc` | 文字保留在单元格里 |
| 7 | 属性面板点「加一行」 | 表格变成 4 行，原有内容不丢 |
| 8 | 属性面板点「加一列」 | 表格变成 4 列，原有内容不丢 |
| 9 | 刷新页面 | 组合与表格内容都还在（localStorage） |
| 10 | `npx tsc --noEmit` | exit 0，无输出 |
| 11 | `npx vite build` | exit 0 |
| 12 | 全局搜 `canvas` / `antd` / `tailwind` | 无命中（CSS 类名除外） |

---

## 7. 交付格式

**不要在聊天里贴文件全文。** 写一个 `HANDOFF-S4.md` 到项目根目录，只含这四节：

```markdown
# HANDOFF · S4

## 1. 文件树
只列改过和新建的文件，带行数

## 2. 自检输出
npx tsc --noEmit 的原始输出
npx vite build 的原始输出
（Windows 没有 grep，用 findstr 或 Select-String，不要跳过）

## 3. 我做的假设
| 位置 | 我的假设 | 如果猜错会怎样 |

## 4. 我明确没做的
3—5 条
```

聊天里只回一句：`已写入 HANDOFF-S4.md`。

---

## 8. 收尾

完成后更新 `PROGRESS.md`：
- 已完成表追加 S4 的行
- 剩余未做项删掉「组合」「表格编辑」
- 如果踩到新坑，写进「踩过的坑」一节

---

开始。
