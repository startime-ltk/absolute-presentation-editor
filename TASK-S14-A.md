# 任务书 · S14-A（组合内表格可编辑）

> 这是 S14 的 A 部分。另一份 `TASK-S14-BC.md` 由另一个执行体并行做，写作用域不重叠。
> 签发：Lead / 日期：2026-12-17

工作目录：`F:\deepseekharne-workspace\absolute-presentation-editor`

## 开工必读

1. `PROGRESS.md` —— 六个已踩过的坑（**坑 1、2 与本任务正面相关**）
2. `src/components/Canvas.tsx` 的 `promoteToTop` 与命中逻辑
3. `src/components/canvas/useCanvasPointer.ts` 的 `handlePointerDown`（约 320 行，已有 `rawId` / `hitId`）、`lastDownRef` 双击自判、`TableCellEditor` 的挂载点

## 唯一目标

组合里的文本 / 表格能被双击编辑。

## 交互规则（已定，不要另设计）

| 操作 | 行为 |
|---|---|
| **单击**组合内任意子节点 | 仍然选中**整个组合**（现有行为绝不能变） |
| 双击组合内文本 | 进入该子节点的文本编辑 |
| 双击组合内表格单元格 | 进入该单元格编辑 |
| 双击组合本身空白处 | 无动作 |

**核心**：只把「双击」穿透到组内。单击的选中、拖动、多选、吸附语义全部不动。

## 实现要点

`handlePointerDown` 已经同时算出了 `rawId`（`nodeIdFromEvent(event.target)`）和 `hitId`（`promoteToTop(rawId, nodes)`）。双击命中时：

```
若 rawId !== hitId 且 rawId 对应的节点是 text / table：
   对 rawId 触发编辑（复用现有 startEdit / 单元格编辑入口）
```

**不许改 `promoteToTop` 本身**。

表格穿透若改动面大，可用这个简化方案：双击组内单元格时临时把编辑目标设为该表格，进入单元格编辑；`Esc` 退出后恢复原来的组合选中。但必须保证 `Ctrl+Z` 不因此多出步骤。

## 最关键的验收项

**P1-5：组内文本编辑后按 `Esc`，选中状态回到组合**——不能变成选中组内子节点，也不能什么都不选。这是最容易错的地方。

## 验收（逐条实测）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 组合里放文本，双击 | 进编辑，可打字 |
| 2 | 组合里放表格，双击单元格 | 进单元格编辑，可打字 |
| 3 | 单击（非双击）组合内子节点 | 仍选中整个组合 |
| 4 | 拖动组合 | 子节点跟着走（不变） |
| 5 | 组内编辑后 `Esc` | 选中回到组合 |
| 6 | 组外普通文本双击 | 仍能进编辑（回归坑 1、2） |
| 7 | 组内编辑后 `Ctrl+Z` | 撤销文字改动，不多占步骤 |
| 8 | 解组后同样操作 | 行为不变 |

## 文件边界

**允许改**：`src/components/Canvas.tsx`、`src/components/canvas/useCanvasPointer.ts`、`src/components/TableCellEditor.tsx`（如需）。

**绝对不许动**：`src/model/*`、`src/export/*`、`src/store/*`、`src/components/TopBar.tsx`、`package.json`（另一执行体正在动这些）。

## 禁止

- 不许改 `promoteToTop` 语义
- 不许用原生 `dblclick`（用 `lastDownRef` 自判）
- 不许在 `pointerdown` 里立即 `setPointerCapture`
- 不许加依赖、不许留 TODO
- **不许自行 git commit / push**

## 交付

`npx tsc --noEmit` + `npx vite build` 双 exit 0，真实鼠标逐条验上面 8 项。
聊天回一句「S14-A 完成，8 项全过」，把关键实测数字贴出来即可，不写 HANDOFF 文件。

⚠️ 测试：`vite build` + `vite preview --port 4173`，不用 dev server。
⚠️ 验证脚本用 `data-*` / class 定位，别用按钮文案。
