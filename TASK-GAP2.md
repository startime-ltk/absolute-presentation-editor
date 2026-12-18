# 任务书 · GAP2：编辑效率工具集

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`

---

## 0. 硬约束

- `src/model/types.ts` 冻结，不许改。
- 运行时依赖不增加（react/react-dom/zustand）。
- 核心承诺："同一文件任何环境看起来一样"——所有对齐/吸附结果必须是绝对坐标，不依赖 CSS。

---

## 1. 任务目标（差距2：编辑效率）

按优先级实现以下 4 项：

### P1. 对齐/分布工具（多选后一键对齐）
- **UI**：选中 ≥2 个节点时，属性面板（Inspector）顶部出现一排按钮：左对齐 / 水平居中 / 右对齐 / 顶部对齐 / 垂直居中 / 底部对齐 / 水平等距 / 垂直等距
- **实现**：纯 `ops.ts` 风格的纯函数，直接改 node.box 的绝对坐标（走 `applyDoc` 进撤销栈）
- 对齐基准：多选时以**包围盒**（最左/最右/最上/最下）为基准；等距：按选中节点中心点排序，均匀分布首尾之间
- 吸附/参考线不受影响
- 用 `data-align="left|center-h|right|top|center-v|bottom|dist-h|dist-v"` 标记按钮

### P2. 格式刷
- **UI**：TopBar 加"格式刷"按钮（`data-format-painter`），点击后进入"取格式"模式；再点另一个节点把格式刷过去
- **实现**：
  - 取格式：记录源节点的样式（text.style / shape.fill+stroke / line.stroke / image.radius / table.borderColor+fontSize 等）
  - 刷格式：目标节点类型必须兼容（text→text、shape→shape、line→line、image→image、table→table），只刷样式不改内容/位置/尺寸
  - 刷完自动退出模式；Esc 退出
  - 走 `applyDoc` 进撤销栈

### P3. 标尺 / 网格线（视图辅助）
- **UI**：TopBar 加"网格"开关（`data-toggle-grid`），画布上显示淡色网格线（间距 40px，逻辑坐标）
- 网格线纯 CSS 背景（repeating-linear-gradient），不进文档、不导出、不影响一致性
- 状态存 uiStore，不持久化（刷新即恢复默认关闭）

### P4. 查找替换（文本）
- **UI**：TopBar 加"查找"按钮（`data-find`），弹出小面板：输入框 + 查找下一个 + 替换 + 全部替换
- **实现**：遍历当前文档所有 TextNode 的 runs，匹配子串；高亮命中节点（选中+滚动到）；替换走 `applyDoc`
- 支持大小写不敏感（默认）

---

## 2. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS 57/57（现有断言不能挂）
- 新增 e2e 断言（新文件 `tests/e2e/verify-gap2.mjs`）：至少验证
  - 多选 3 个节点 → 左对齐 → 3 个 box.x 相等
  - 格式刷 text→text 样式复制成功
  - 网格开关切换类名
  - 查找替换改文本
- `src/model/types.ts` 零改动

---

## 3. 写作用域（与并行任务互斥）

**允许写：**
- `src/components/Inspector.tsx` + `src/components/inspector/*`（对齐按钮面板）
- `src/components/TopBar.tsx`（格式刷/网格/查找按钮）—— **注意 GAP1A 也在改 TopBar，你俩写作用域冲突！**
  - **解法**：TopBar 的改动你俩合并到一个文件——你只加按钮，GAP1A 只加形状库入口，各自用 edit 精确插入，不要整文件覆写。Lead 会在最后 review diff。
- `src/components/FindReplaceDialog.tsx`（新建）
- `src/store/uiStore.ts`（加格式刷模式/网格状态/查找面板状态）
- `src/model/ops.ts`（加对齐/分布/格式刷纯函数）—— **但 GAP1A 也在改 ops.ts？不，GAP1A 不改 ops.ts，安全**
- `src/components/Canvas.tsx`（网格背景）—— **GAP1A 不改 Canvas，安全**
- `src/styles.css`（按钮/面板样式）—— **GAP1A 也在改 styles.css，同样精确插入不要覆写**
- `tests/e2e/verify-gap2.mjs`（新建）+ `tests/e2e/groups.mjs`（import）

**不许碰：**
- `src/model/types.ts`、`src/model/factory.ts`、`src/model/serialize.ts`
- `src/components/NodeView.tsx`
- `electron/*`、`package.json`
- 文档文件

---

## 4. 交付

写 `HANDOFF-GAP2.md`（四节），聊天回「已写入 HANDOFF-GAP2.md」+ e2e 结果。

开始。
