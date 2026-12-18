# HANDOFF-GAP1C — SmartArt 近似 + 基础页切换 + 对象进场动画 交付

## 1. 完成情况（P1 → P3，逐项可验收）

- **P1 SmartArt 近似（关系图模板）**：`src/model/factory.ts` 新增 `createSmartArt(box, kind, theme)` → `Node[]`（返回 `[group, ...子节点]`；group.children=子节点 id，子节点 parentId=group.id，全绝对坐标、标准 shape/line/text，走标准 addNode 路径）。4 种模板 `SMART_ART_KINDS`：`process` 流程（4 框 + 3 arrowRight + 4 文本，11 子）、`cycle` 循环（4 ellipse + 4 带箭头连线 + 4 文本，12 子）、`hierarchy` 层级（1 根 + 3 子 + 3 连线 + 4 文本，11 子）、`list` 列表（4 行序号圆 + 横条 + 文本，16 子）。TopBar 插入组末尾加「关系图 ▾」按钮 `data-insert-smartart` → 4 模板面板（`data-smartart-panel`、`data-smartart="process|cycle|hierarchy|list"`），点击插入；插入为可编辑普通 group（replaceDoc 整文档替换，一步撤销）。
- **P2 基础页切换效果**：`types.ts` 加 `Slide.transition?: 'fade' | 'slide'`；`serialize.ts` 归一保留；Inspector 页面态加 `data-slide-transition="none|fade|slide"` 三选一（replaceDoc 整文档替换，一步撤销）；`renderHTML.renderSlide` 的 section 按 transition 加 `data-transition="fade|slide"`；`styleSheet.ts` 加 `SLIDE_TRANSITION_CSS`（`@keyframes ape-trans-fade` / `ape-trans-slide` + `.ape-slide[data-transition="fade|slide"].ape-transit`）；`runtime.ts` 的 `paint()` 每次翻页在 active slide 上 移除 .ape-transit → 强制 reflow → 加回（键盘/点击翻页都经 next/prev/show → paint）。编辑器内放映（Present.tsx 的 srcdoc）天然一致，未改 Present.tsx；静态版无脚本、无 .ape-transit，不播 transition。
- **P3 基础对象进场动画**：`types.ts` 加 `BaseNode.anim?: 'fadeIn' | 'slideUp' | 'zoomIn'`；serialize 归一保留；Inspector 节点态加 `data-node-anim="none|fadeIn|slideUp|zoomIn"`（updateNode，一步撤销）；`NodeView.tsx` 新增 `NODE_ANIM_NAMES` / `NODE_ANIM_CSS`（**唯一 keyframes 源**），有 anim 的节点 root 挂 `data-anim` + `class="ape-anim"` 并在节点内 `<style>` 注入；`renderHTML.renderNode` 的 wrapper 挂 `data-anim` + `class="ape-anim"`；`styleSheet.buildStyleSheet` 末尾拼 `NODE_ANIM_CSS`（导出 HTML 内联 CSS 含 keyframes，零外部请求）；`runtime.ts` paint() 对当前页 `[data-anim]` 节点 remove/reflow/add `.ape-anim` 重播。keyframes 的 to 不写 transform → 浏览器插值回元素内联 transform（rotate 不丢）。
- **回归修复（必须知道）**：新增「关系图」按钮后顶栏 `scrollWidth 1564 > 1440`，`[data-ape-present]` right=1472 被挤出 → GAP3-P2/P3 共 8 条失败。把 `.tb-btn` 的 `padding: 0 8px` 收到 `0 5px` 后 scrollW=1440、放映 right=1340 回到 1440 视口内（e2e 有专门断言 GAP1C-P1-6 复验）。另：`setSlideTransition` 必须定义在 `if (!single)` early return **之前**，否则页面态按钮 onClick 闭包 TDZ ReferenceError（曾致 Uncaught + 点击无效）。

## 2. 变更文件清单

允许写范围内，11 改 + 1 新：

- 改：`src/model/types.ts`（仅 §1 两处：BaseNode.anim、Slide.transition）、`src/model/factory.ts`、`src/model/serialize.ts`、`src/components/TopBar.tsx`、`src/components/Inspector.tsx`、`src/components/NodeView.tsx`、`src/export/renderHTML.ts`、`src/export/runtime.ts`、`src/export/styleSheet.ts`、`src/styles.css`、`tests/e2e/groups.mjs`
- 新：`tests/e2e/verify-gap1c.mjs`（`import { runGap1C }`，在 groups.mjs 的 runGap2B 之后调用）
- 未碰：`src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`electron/*`、`package.json`、既有文档；未 commit / push。
- `HANDOFF-GAP1C.md` 为本次交付文档（新建）。

## 3. 验收结果（全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 154 / FAIL 0**（既有 125 全过 + 新增 GAP1C 29 全过） |
| `verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| GAP1B `verify-chart`（含在 e2e） | 14/14，无回归 |
| GAP3（含在 e2e） | 23/23，无回归（GAP3-P2 7、GAP3-P3 5 全恢复） |
| 全程未捕获异常 / console.error | 0 |

新增断言分组：GAP1C-P1 SmartArt 12/12、GAP1C-P2 页切换 10/10、GAP1C-P3 进场动画 7/7。

## 4. 交接说明 / 已知约束

- **transition 写入路径**：Slide.transition 没有 store action → Inspector 用 `replaceDoc` 整文档替换（同 GAP1B 的 patchChart），随后 `setCurrentSlide(current.id)` 恢复当前页；仍走 applyDoc 一步撤销。anim 走 `updateNode(id, { anim })`（NodePatch 是 PatchOf 交集，含 BaseNode 可选字段；置「无」传 `anim: undefined`）。
- **serialize 必须归一**：`loadDoc` 走 fromJSON → normalizeDoc；不归一两个字段会被丢（注入/落盘 e2e 会失败）。`oneOfOptional` 对非法值当没写、旧文档保持 undefined。
- **keyframes 共用**：`NODE_ANIM_CSS` 只在 NodeView.tsx 定义一份，styleSheet.ts import 它拼进导出 CSS；NodeView 只对带 anim 的节点注入 `<style>`（无 anim 节点 DOM 零新增）。导出节点初始就带 `class="ape-anim"`，runtime paint() 再 remove/add 重播。
- **runtime**：`paint()` 对每个 active slide 都 add `.ape-transit`（无 transition 页不匹配任何规则，仍走 `.ape-slide.is-active` 的默认 ape-fade-in）；有 `[data-transition]` 的页才命中 `ape-trans-fade` / `ape-trans-slide`。
- **e2e 场景坑**：切换效果的动画断言必须把 transition 设到「翻页后的目标页」（第 2 页，先点 `[data-thumb-index="1"]`）——设第 1 页翻到第 2 页看到的是默认 ape-fade-in。
- **顶栏 padding**：GAP2B 的 8px 不够容纳新按钮，本次收到 5px（`styles.css` 的 `.tb-btn`），否则 GAP3 放映断言全挂（见 §1 回归修复）。
