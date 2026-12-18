# 任务书 · GAP3：放映体验（备注 + 演讲者视图 + 画笔）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`

---

## 0. 契约解锁说明（Lead 决策）

用户要求补齐差距3（放映体验）。备注页需要存数据——`Slide` 目前没有 notes 字段。

**Lead 决定：审慎扩展冻结契约**——给 `Slide` 加一个**可选字段** `notes?: string`，不改现有字段语义，向后兼容（旧文档没有 notes 照常打开）。

这是 GAP3 唯一允许的 types.ts 改动。

---

## 1. 任务目标（差距3）

### P1. 备注页（最核心）
- **契约**：`Slide` 加 `notes?: string`（可选）
- **UI**：
  - 编辑器底部/右侧加"备注"面板开关（TopBar 按钮 `data-toggle-notes`），打开后显示一个 textarea，绑定当前 slide 的 notes
  - 输入走 applyDoc（进撤销栈，但连续输入合并——参考现有文本编辑的合并策略）
  - 切换页时 textarea 跟着切
- **导出**：备注**不进**放映 HTML（保持产物极简），可选导出为单独的 notes.txt（不做也行）
- **PPTX**：导出时写 `<p:notes>`（PowerPoint 原生备注），导入时读取——至少不丢备注

### P2. 演讲者视图（简化版）
- **方案**：不做第二屏幕 API（复杂），做"当前窗口内切换"的演讲者模式
- **UI**：放映时按 `S` 键切换演讲者视图：左侧当前页、右侧备注 + 下一页预览 + 计时器
- **实现**：`src/components/Present.tsx` 加模式切换；计时器用 performance.now()
- 放映 HTML（导出产物）**不含**演讲者视图（那是编辑器内功能，不进产物）

### P3. 放映画笔（基础标注）
- **UI**：放映时按 `P` 键进入画笔模式，鼠标拖拽在页面上画线（canvas 覆盖层）
- **实现**：独立的 `<canvas>` 覆盖层，画线只存在内存里（不进文档、不导出、放映结束清空）
- 按 `C` 清空画笔，`P` 退出
- 颜色固定红色（或提供 3 色切换）

### P4. 放映计时
- 演讲者视图里显示已用时间（时:分:秒），从进入放映开始计时
- 不做排练/自动换页（成本高，收益低）

---

## 2. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` PASS 57/57（现有断言不能挂）
- 新增 e2e 断言（tests/e2e/verify-gap3.mjs）：
  - 备注面板开关 → 输入文本 → 切换页 → 切回来文本还在
  - PPTX round-trip 备注不丢（导出再导入）
  - 放映时按 S 切演讲者视图（DOM 类名变化）
  - 画笔模式画线（canvas 有内容）、清空
- types.ts 只改了 `Slide` 的 notes 那一行

---

## 3. 写作用域（与 GAP1A/GAP2 互斥）

**允许写：**
- `src/model/types.ts`（**仅** `Slide` 加 `notes?: string` 那一行）
- `src/model/serialize.ts`（normalizeDoc 里补 notes 默认值为 undefined）
- `src/components/Present.tsx`（演讲者视图 + 画笔覆盖层 + 计时器）
- `src/components/NotesPanel.tsx`（新建：备注编辑面板）
- `src/components/TopBar.tsx`（备注开关按钮，精确 edit，不覆写——另外两个执行体也在改 TopBar）
- `src/export/pptx.ts` + `src/import/pptx.ts`（备注映射，但 GAP1A 也在改这两个文件做形状映射！）
  - **解法**：你只加 notes 相关代码，GAP1A 只加 shape 相关代码，都用 edit 精确插入。Lead 最后 review diff。
- `src/styles.css`（精确 insert，不覆写）
- `tests/e2e/verify-gap3.mjs`（新建）

**不许碰：**
- `src/model/ops.ts`、`src/model/factory.ts`
- `src/components/Inspector.tsx`、`inspector/*`、`Canvas.tsx`、`uiStore.ts`（GAP2 的）
- `src/components/NodeView.tsx`（GAP1A 的）
- `electron/*`、`package.json`、文档

---

## 4. 交付

写 `HANDOFF-GAP3.md`（四节），聊天回「已写入 HANDOFF-GAP3.md」+ e2e 数字。

开始。
