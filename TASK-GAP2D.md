# 任务书 · GAP2D：拼写检查 + 快捷键一览

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.7.0 已发（HEAD 480271b，e2e 269/269）
> ⚠️ 顶栏按钮已挤到极限：**本轮不许往 TopBar 加按钮**（.tb-btn padding 已 3px）。入口放状态栏 footer 或对话框。

---

## 0. 硬约束

- 运行时依赖不增加；core promise 不变
- **types.ts 不许改**（本轮都是纯前端功能，不需要新字段）

---

## 1. 任务目标

### P1. 拼写检查（轻量文本检查）
- 新 `src/utils/spellcheck.ts`：
  ```ts
  export interface SpellIssue { slideIndex: number; nodeId: string; kind: 'typo' | 'repeat' | 'space'; message: string; match: string; }
  export function spellCheckDoc(doc: Doc): SpellIssue[]
  ```
  规则（3 类，都能离线跑）：
  1. **常见错别字**：内置小词表（≥30 对，如 按装→安装、即然→既然、以经→已经、在次→再次、做业→作业、兰色→蓝色、必须/必需 别看…）——命中原文 `match` + 建议词 message
  2. **重复字**：相邻相同汉字（如「的的」「了了」），白名单（谢谢/常常/刚刚/渐渐/仅仅/明明/天天/年年/人人/处处/时时/慢慢/悄悄…）不算
  3. **多余空格**：连续空白 ≥2 / 标点前有空格
  - 遍历所有 slide 的 TextNode runs（合并成一个字符串再扫）+ TableNode cells（可同扫）
  - 返回带 slideIndex/nodeId/match/message；空文档 → []
- **UI**：
  - 状态栏 footer（字数统计之后）加按钮 `data-spellcheck-btn`「检查」→ 弹出面板 `data-spellcheck-panel`（浮层，可关闭）
  - 面板列出 issue：`data-spellcheck-item`（显示 message + match + 所在页）；点击 issue → 切到那个 slide + select 该 node（可用 useDocStore 现有 select/setCurrentSlide）
  - 面板头显示「共 N 项」
  - 空结果 → 显示「未发现问题」
- 只读检查，不改文档

### P2. 快捷键一览
- 新 `src/components/ShortcutHelpDialog.tsx`：模态弹层 `data-shortcut-help`
- 状态栏 footer 加按钮 `data-shortcut-help-btn`「快捷键」→ 打开
- 列出现有快捷键（按实现实际为准，先读代码确认）：Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y、Ctrl+O、Ctrl+S、Ctrl+Shift+S、Ctrl+N、F5（放映）、Esc、放映时 S（演讲者视图）/P（画笔）/C（清空画笔）/R（排练）/W（演讲者窗口）
- `Esc` 或点遮罩关闭；`?` 也可开（可选）

---

## 2. 验收标准

- typecheck exit 0、build:desktop exit 0
- e2e PASS（既有 269 + 新断言）
- verify-shapes 68/68 不回归
- 新 `tests/e2e/verify-gap2d.mjs` 接 groups.mjs 末尾（runGap3B 之后）：至少
  - 造一个含错字/重复字/多空格的 doc → 点 data-spellcheck-btn → 面板出现、条目数 >0、点条目 → 选中节点/切页
  - 无问题 doc → 「未发现问题」
  - 打开/关闭快捷键对话框 → 列出 ≥10 条
  - 不影响既有断言

---

## 3. 写作用域

**允许写：** `src/utils/spellcheck.ts`（新）、`src/components/SpellcheckPanel.tsx`（新）、`src/components/ShortcutHelpDialog.tsx`（新）、`src/App.tsx`（footer 加两个按钮 + 挂载面板 state）、`src/styles.css`（精确 insert）、`tests/e2e/verify-gap2d.mjs`（新）、`tests/e2e/groups.mjs`
**不许碰：** `src/components/TopBar.tsx`（顶栏满了）、`src/model/types.ts`、`src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`

---

## 4. 交付

写 `HANDOFF-GAP2D.md`（四节），聊天回「已写入 HANDOFF-GAP2D.md」+ e2e 数字。

开始。
