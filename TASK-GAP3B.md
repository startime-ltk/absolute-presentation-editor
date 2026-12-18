# 任务书 · GAP3B：双屏演讲者窗口 + 排练计时

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.7 轮 GAP1D/1E/2C 完成后才派

---

## 0. 硬约束

- 运行时依赖不增加；core promise 不变（导出产物不含演讲者功能）
- 契约解锁一处：`Slide.rehearsalMs?: number`（可选，排练记录）
- 只改编辑器内 Present.tsx（导出 runtime.ts 不动）

---

## 1. 任务目标

### P1. 双屏演讲者窗口（window.open 独立窗）
- 放映中按 `W` 键（或按钮 `data-open-speaker-window`）→ `window.open('', 'ape-speaker', 'width=900,height=650')` 打开**独立的演讲者窗口**
- 窗口内容：当前页号 / 总页数、当前页备注（只读）、下一页预览（可复用 Present 现有 data-speaker-next 的渲染思路）、计时器
- 与主窗口同步：用 `BroadcastChannel` / localStorage（storag e event）同步「当前页/计时」即可；同源 window.open 也可以直接访问 `window.opener`
- 关闭放映时把窗口关掉；重复按 W 不重开
- **e2e 验证**：headless Edge 下 window.open 可能被 popup blocker 拦——e2e 可只断言「按 W 后 `window.open` 被调用（用 stub/monkeypatch 记录）或新 window 引用存在」；若 headless 真开不出来，e2e 断言可以弱化为「按 W 后 state/类名变化」，并在 HANDOFF 说明

### P2. 排练计时（rehearsal）
- `Slide.rehearsalMs?: number`（该页排练耗时）
- 放映中按 `R` 进「排练模式」（`data-rehearsal="true"`）：
  - 每页停留时间累计；切换页时把耗时写进 slide.rehearsalMs（走 applyDoc 一步撤销？或直接写 store —— 按已有 store 能力）
  - 演讲者视图里显示当前页排练耗时
  - 退出排练（再按 R）时，把全程用时显示出来
- 简化：只需记录每页耗时 + 在演讲者视图/状态显示；不做「自动换页」

---

## 2. 验收标准

- typecheck exit 0、build:desktop exit 0
- e2e PASS（既有 + 新断言）；verify-shapes 68/68
- 新 `tests/e2e/verify-gap3b.mjs`（接 groups.mjs 末尾）：至少
  - 按 R → 排练态（data-rehearsal），翻页 → slide.rehearsalMs 有值
  - 按 W → 断言 window.open 的调用/窗口 state 变化
  - Esc 退出正常
- 不回归 GAP3 现有 23 条演讲者视图/画笔/计时断言

---

## 3. 写作用域

**允许写：** `src/components/Present.tsx`、`src/model/types.ts`（仅 Slide.rehearsalMs 一行）、`src/model/serialize.ts`、`src/styles.css`、`tests/e2e/verify-gap3b.mjs`（新）、`tests/e2e/groups.mjs`
**不许碰：** `src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`、文档

---

## 4. 交付

写 `HANDOFF-GAP3B.md`（四节），聊天回「已写入 HANDOFF-GAP3B.md」+ e2e 数字。

开始。
