# 任务书 · GAP2C：字数统计 + 幻灯片节

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.7 轮 GAP1D/GAP1E 已完成后才派

---

## 0. 硬约束

- 运行时依赖不增加；core promise 不变
- 契约由 Lead 解锁一处：`Slide.section?: string`（可选，向后兼容）

---

## 1. 任务目标

### P1. 字数统计（App 状态栏）
- `src/App.tsx` 的 `<footer className="ape-status">` 加：`data-word-count` 元素，显示「字数 N（本页 M）」
- 统计口径：遍历 `doc.slides[].nodes` 的 TextNode → `runs.map(r=>r.t).join('')`；再数**非空白字符数**（含中文字符逐个计）。也包含 TableNode 的 cell 文本（t）。
- 本页 = 当前 slide 的文本框；总计 = 全部 slide。
- 实时更新（doc 变则重算）。

### P2. 幻灯片节（section）
- `src/model/types.ts`：`Slide` 加 `section?: string`（可选）。
- `src/model/serialize.ts`：normalize 保留 section（非空字符串才写）。
- **UI**：
  - Inspector 页面态（无选中节点时）加：当前页节名输入框 `data-slide-section`（受控，onChange 提交走 applyDoc 一步撤销；空字符串 = 无节）。
  - **Thumbnails 面板**：如果 slide.section 有值，在**该节第一张缩略图上方**渲染一条节标题 `data-section-header="<name>"`；同节后续页不重复显示。
  - （可选）切页时显示节名。
- 节名数据存 slide 上（相邻同 section string 即一节）。

---

## 2. 验收标准

- typecheck exit 0、build:desktop exit 0
- e2e PASS（既有 + 新断言）
- verify-shapes 68/68 不回归
- 新 `tests/e2e/verify-gap2c.mjs`（接 groups.mjs 末尾）：至少
  - 设 section 名 → 缩略图出现 data-section-header；清空 → 消失
  - 字数统计元素存在且数值符合（改文本后变化）
  - 撤销可用

---

## 3. 写作用域

**允许写：** `src/App.tsx`、`src/model/types.ts`（仅 Slide.section 那一行）、`src/model/serialize.ts`、`src/components/Inspector.tsx`、`src/components/Thumbnails.tsx`、`src/styles.css`、`tests/e2e/verify-gap2c.mjs`（新）、`tests/e2e/groups.mjs`
**不许碰：** `src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`、文档

---

## 4. 交付

写 `HANDOFF-GAP2C.md`（四节），聊天回「已写入 HANDOFF-GAP2C.md」+ e2e 数字。

开始。
