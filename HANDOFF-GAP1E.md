# HANDOFF-GAP1E — 版式模板（母版轻量替代）交付

## 1. 完成情况（TASK-GAP1E §1 → §2，逐项可验收）

- **P1 factory `createLayoutNodes(layout, page)`**（`src/model/factory.ts`，**未改 types.ts**）：
  - `export type LayoutKind = 'cover' | 'title-content' | 'two-col' | 'end'`
  - `export const LAYOUT_KINDS`：4 套模板的 id / label / hint（面板按此顺序出按钮）
  - `export const LAYOUT_TEXT`：占位文案（e2e 与模板共用同一份）
  - `createLayoutNodes(layout: LayoutKind, page: { w: number; h: number }): Node[]`——全部用现有 `TextNode` / `ShapeNode` 拼装：
    - **cover**：48px 居中大标题 + 24px 居中副标题 + 12% 页宽 `@accent` 装饰线（3 节点：2 文本 + 1 形状）
    - **title-content**：顶部 32px 标题 + 细分隔线 + 下方 18px 内容占位框（3 节点）
    - **two-col**：标题 + 左右两栏文本框（各 0.4w）+ 中间竖分隔线（4 节点：3 文本 + 1 形状）
    - **end**：居中 72px「谢谢」+ 小字「感谢观看」+ 装饰线（3 节点）
  - 全部坐标按 `page.w` / `page.h` 比例算（1600×900 已验：封面标题 w 1024→1280、x 128→160，节点不溢出）；颜色一律 `@text` / `@muted` / `@accent` 主题引用。
- **P2 UI**（`src/components/TopBar.tsx`）：
  - 插入组末尾（媒体之后）加「版式 ▾」按钮，`data-layout-trigger="true"` → 面板 `data-layout-panel="true"` → 4 个选项 `data-layout="cover|title-content|two-col|end"`（顺序同 LAYOUT_KINDS）。
  - 点选项走 `applyLayout(layout)`：`createLayoutNodes(layout, doc.page)` → `replaceDoc` 整文档替换（applyDoc 记历史，**一步 Ctrl+Z 可回退**）→ `setCurrentSlide(slide.id)` 还原当前页（replaceDoc 会把 currentSlideId 设到 slides[0]）→ `select(null)` → 关面板。**无 window.confirm**（不阻塞）。点面板外 / Esc 关闭（照 smartPanel 写法）。
  - 原「模板」(TopBarTemplates / templates.ts) 未动，两者 data 属性互不冲突（`data-template-id` vs `data-layout`）。
- **⚠️ 顶栏视口**：加「版式 ▾」后（padding 仍 4px）scrollW=1469 > 1440（此时 `[data-ape-present]` right=1384 仍在视口内）→ 把 `.tb-btn` padding 4px→3px → scrollW=1440 / clientW=1440，内容右缘 1430，`[data-ape-present]` left=1304 / right=1336 / bottom=35。GAP1E-P1-2、GAP1C-P1-6、GAP1D-P1-2 全过；styles.css 的 padding 注释已记录。
- **styles.css**：追加 `.layout-panel` / `.layout-panel-title` / `.layout-menu-item` / `.layout-menu-label` / `.layout-menu-hint`（照 .smart-panel 的样式）。
- **e2e**：`tests/e2e/verify-gap1e.mjs`（`runGap1E`，`groups.mjs` 的 `await runGap1D(c);` 之后调用）共 **26 条**：GAP1E-P1 6 条（按钮/视口/面板/4 选项/替换/关面板）、GAP1E-P2 8 条（4 套版式逐个：旧节点换掉 + 文案 + 结构）、GAP1E-P3 5 条（Ctrl+Z 一步回退、重做、连续两套版式再撤销）、GAP1E-P4 4 条（导出 HTML 含版式内容）、GAP1E-P5 3 条（换页尺寸按比例）。

## 2. 变更文件清单

- 改：`src/model/factory.ts`、`src/components/TopBar.tsx`、`src/styles.css`、`tests/e2e/groups.mjs`
- 新：`tests/e2e/verify-gap1e.mjs`、`HANDOFF-GAP1E.md`
- 未碰：`src/model/types.ts`、`src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`（`Inspector.tsx`、`TopBarTemplates.tsx`、`templates.ts` 也未改）；未 commit / push。

## 3. 验收结果（全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 217 / FAIL 0**（既有 191 全过 + 新增 GAP1E 26 全过） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| 全程未捕获异常 / console.error | 0 |

GAP1E 新增分组：GAP1E-P1 6/6、GAP1E-P2 8/8、GAP1E-P3 5/5、GAP1E-P4 4/4、GAP1E-P5 3/3（合计 26）。
顶栏实测：加「版式 ▾」后 scrollW 1469 → `.tb-btn` padding 3px 后 scrollW=1440 / clientW=1440，内容右缘 1430，`[data-ape-present]` right=1336 ≤ 1440（GAP1E-P1-2），GAP1C-P1-6 / GAP1D-P1-2 同过。

## 4. 交接说明 / 已知约束

- **替换语义**：版式是「替换当前页 nodes」不是追加；原内容没有 confirm，只能靠 Ctrl+Z 回退（applyDoc 一步撤销）。无母版继承 / 不改文档全局结构（轻量替代的范围）。
- **必须走 replaceDoc**：一次要换整页 nodes（多节点 + 要一步撤销），同 GAP1B 图表 / GAP1C 关系图的做法——`replaceDoc` 之后要 `setCurrentSlide(slide.id)` 把 currentSlideId 还原到当前页（replaceDoc 内部会设 `doc.slides[0].id`）；随后 `select(null)` 清掉旧选区。不要用 `addNode` 逐个小改。
- **`createLayoutNodes` 是纯函数**（不 import react / 不碰 DOM），每次调用都新建对象 + 新 `uid('n')` id；只吃 `{w,h}`（传 `doc.page`）。**types.ts 未改**，无新字段。
- **文案 / 尺寸是 e2e 契约**：`LAYOUT_TEXT`、封面 48 / 副标题 24、end「谢谢」72 等被 verify-gap1e 断言锁定；要改同步改 `tests/e2e/verify-gap1e.mjs`（或从 factory 导出的常量对齐）。
- **顶栏 padding 已到 3px**：如再加按钮先跑 GAP1E-P1-2 / GAP1C-P1-6 / GAP1D-P1-2 看 `[data-ape-present]` right 是否仍 ≤1440（当时 1336）与 scrollW=clientW=1440 是否保持。
- **e2e 顺序**：groups.mjs 顶部 import `runGap1E`，`await runGap1D(c);` 之后 `await runGap1E(c);`（全程异常检查之前）。
- **已知限制**：套版式会丢失当前页原 nodes（只可 Ctrl+Z 回退）；对多个页面只影响当前页；没有「版式预览缩略图」。
