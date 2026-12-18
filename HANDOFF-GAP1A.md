# HANDOFF-GAP1A · 形状库扩充（Lead 验收记录）

> 执行：GAP1A 子代理（eae1a4d2）
> 验收：Lead
> 日期：2026-12-18
> 契约：`TASK-GAP1A.md`（含 §6 Lead 授权记录）

## 一、做了什么

**把形状库从 3 种扩到 17 种**（差距1 第一项）：

- `src/model/types.ts`：`ShapeNode.shape` 字面量联合 → 17 个（**只改这一行**，见 §三）
- `src/components/NodeView.tsx`：`SHAPE_CLIP_PATHS` 表 + `clipPath` inline style（CSS clip-path，随导出 HTML 走）
- `src/model/factory.ts`：`createShapeNode(box, shape)` 的 shape 参数扩到 17 种
- `src/components/TopBar.tsx`：`data-shape-trigger` 形状下拉面板（`data-shape="<name>"` 标记）
- `src/export/pptx.ts` / `src/import/pptx.ts`：形状 ↔ OOXML preset geometry 映射（round-trip 保持）
- `src/export/renderHTML.ts`：clip-path 进导出 HTML
- `tests/e2e/verify-shapes.mjs`：68 条断言（每形状插入→渲染→clip-path→撤销、PPTX round-trip、导出 HTML）

新增 16 种：diamond / hexagon / star5 / arrowRight / arrowLeft / arrowUp / arrowDown / chevron / callout / cross / trapezoid / parallelogram / cylinder / cloud（+ 原 rect / ellipse / triangle = 17）。

## 二、验收结果

- `npx tsc --noEmit` → exit 0
- `npm run build:desktop` → exit 0
- `npm run e2e` → PASS 71 / FAIL 0（GAP2 的 14 条新断言 + 57 条既有，无回归）
- `node tests/e2e/verify-shapes.mjs` → **PASS 68 / FAIL 0**（GAP1A 独立断言）
  - 17 种形状逐个「插入 → model.shape 正确 → CSS clip-path 生效 → Ctrl+Z 退 rect → 再 Ctrl+Z 删除」
  - PPTX round-trip：diamond/hexagon/star5/arrowRight/arrowUp 类型保持
  - 导出 HTML 含 diamond / star5 / arrowRight 的 clip-path

## 三、Lead 授权修复（serialize.ts）

GAP1A 发现阻塞：`src/model/serialize.ts:89` 的 `SHAPES = ['rect','ellipse','triangle']` 会把新形状 normalize 时降级成 rect。
- 根因：Lead 在 GAP1A 任务书误把 serialize.ts 标成 GAP2 写作用域，实际 GAP2 契约不许碰——造成空白
- 处置：**Lead 直接改**（16:21:58）：SHAPES 扩成与 types.ts 一致的 17 个字面量；GAP2 未碰该文件（git 确认）
- 授权记录：`TASK-GAP1A.md` §6；改完 verify-shapes 68/68 全绿

## 四、边界核对

- `src/model/types.ts` diff 仅 shape 那一行（`git diff` 确认）
- 未动 GAP2 写作用域（ops.ts 的 ops 段由 GAP2 写，本任务未写）
- TopBar.tsx / styles.css：与 GAP2 各用 read→edit 精确插入，两边改动共存（e2e 全绿）
- 无新增运行时依赖
- 未 commit/push（Lead 汇总提交）
