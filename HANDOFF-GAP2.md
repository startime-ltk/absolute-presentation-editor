# HANDOFF-GAP2 · 编辑效率工具集

> 作者：GAP2 子代理（编辑效率工程师）
> 日期：2026-12-18
> 契约：`TASK-GAP2.md`（唯一契约）

## 一、实现总览

按优先级 P1→P4 全部实现，每项独立可验收，全部走契约规定的写作用域：

| 项 | 交付内容 | 关键文件 |
|---|---|---|
| **P1 对齐/分布** | Inspector 顶部工具条（`data-align="left\|center-h\|right\|top\|center-v\|bottom\|dist-h\|dist-v"`），选中 ≥2 节点时出现；纯函数直接改 node.box 绝对坐标，走 `applyDoc` 进撤销栈 | `src/model/ops.ts`（`alignNodes`）、`src/store/docStore.ts`（`alignSelected`）、`src/components/inspector/AlignBar.tsx`（新建）、`src/components/Inspector.tsx`、`src/styles.css` |
| **P2 格式刷** | TopBar 按钮（`data-format-painter`）：点按钮进入取格式 → 点源对象（`captureStyle` 记快照）→ 点目标对象（`applyStyle` 刷同类型）→ 自动退出；Esc 退出；走 `applyDoc` 进撤销栈 | `src/model/ops.ts`（`captureStyle` / `applyStyle` + `StyleSnapshot`）、`src/store/docStore.ts`（`applyFormat`）、`src/store/uiStore.ts`（`formatPainter` / `formatStyle`）、`src/components/TopBar.tsx`、`src/components/Canvas.tsx`（pointerdown 接管 + 十字光标 + Esc） |
| **P3 网格** | TopBar 开关（`data-toggle-grid`），画布 `canvas-page--grid` 类名 + `repeating-linear-gradient` 背景（40px 逻辑坐标，在 `.canvas-layer` 内随 scale(z) 缩放）；状态存 uiStore 不持久化，不进文档不导出 | `src/store/uiStore.ts`（`showGrid` / `toggleGrid`）、`src/components/TopBar.tsx`、`src/components/Canvas.tsx`（`canvas-grid` 层） |
| **P4 查找替换** | TopBar 按钮（`data-find`）+ 新面板 `FindReplaceDialog`（`data-find-panel`，输入框 + 下一个 + 替换 + 全部替换 + 命中状态）；遍历当前文档所有 TextNode runs，大小写不敏感，替换走 `applyDoc`（`replaceTextAt` 单处 / `replaceTextAll` 全部，均进撤销栈） | `src/model/ops.ts`（`findTextMatches` / `replaceTextMatches` + `TextMatch`）、`src/store/docStore.ts`（`replaceTextAt` / `replaceTextAll`）、`src/components/FindReplaceDialog.tsx`（新建）、`src/components/TopBar.tsx`、`src/styles.css` |

实现要点（契约对齐）：
- **纯函数 + 撤销栈**：所有写文档的操作都先经 ops 纯函数产出新 Doc 引用，由 `docStore` 统一走 `applyDoc` / `applySlide`——对齐、格式刷、替换都能一步 Ctrl+Z 回退（e2e GAP2-3 已验证对齐单步撤销）。
- **绝对坐标**：对齐/分布只改 `box.x / box.y`，不改 w/h/rotate/parentId，不级联子节点，不依赖任何 CSS 量（`useCanvasPointer` 里的吸附参考线是拖拽路径，未受影响）。
- **格式刷类型安全**：`StyleSnapshot` 按 kind 判别联合，`applyStyle` 里目标类型不匹配直接原样返回（引用不变），绝不跨类型写坏数据；快照不含 id/type/box/内容。
- **查找替换不破坏 run 样式**：替换只改写 `run.t`，保留 b/i/color；同一 run 多处命中从后往前写避免偏移漂移；找不到或没真变时引用不变、不进撤销栈。

## 二、验收结果（全绿）

- `npm run typecheck` → **exit 0**
- `npm run build:desktop` → **exit 0**
- `npm run e2e` → **PASS 71 / FAIL 0**（57 条既有断言 0 回归 + 14 条 GAP2 新断言全过）
- `src/model/types.ts` 零改动（见第三节说明）

新增 e2e 断言 `tests/e2e/verify-gap2.mjs`（由 `groups.mjs` 在 G7 之后调用）：
- GAP2-P1（4 条）：多选 3 节点出现 8 个对齐按钮（`data-align-bar` + `data-align`×8）；左对齐后 3 个 box.x 相等；一步 Ctrl+Z 回退；水平等距后中心点间距相等。
- GAP2-P2（4 条）：按钮高亮进入格式刷；text→text 样式复制成功（size/color/align/bold）；内容与位置不变；刷完自动退出。
- GAP2-P3（2 条）：开 → `canvas-page--grid` + `.canvas-grid`（repeating-linear-gradient 40px）；关 → 类名恢复 + 层消失。
- GAP2-P4（4 条）：查找命中计数（3 处、大小写不敏感）；全部替换后 run 文本被改写；回显「已替换 3 处」；APPLE 大小写不敏感命中 3 处。

## 三、并行冲突处理（与 GAP1A）

- **TopBar.tsx / styles.css 精确插入、绝不覆写**：每次 edit 前重新 read，共插入三处（uiStore 订阅、撤销/重做后的 tb-group、末尾 dialog）与两段 CSS，均未覆盖 GAP1A 的形状库入口（`data-shape-trigger` / 形状库面板）且与之共存（见 e2e 全绿）。
- **写作用域互斥确认**：`ops.ts`、`docStore.ts`、`uiStore.ts`、`Canvas.tsx`、`Inspector.tsx` 由我方新增段落；`types.ts` / `factory.ts` / `NodeView.tsx` / `export/pptx.ts` / `import/pptx.ts` 的改动全部来自 GAP1A，我方未触碰——`git diff src/model/types.ts` 里的 `diamond/hexagon/star5…` 等是 GAP1A 形状库的合法改动，**不要回滚**。
- 踩到的坑：`npm run e2e` 首次运行被 GAP1A 的 `verify-shapes.mjs` 占用 4174 端口拒绝（e2e 明确不杀占用者）；等其释放后重跑即通过，未强杀任何进程。

## 四、遗留与建议（BACKLOG 候选）

1. **P4 只覆盖 TextNode.runs**：表格 `TableCell.t` 未纳入查找/替换（契约定的是 TextNode runs，表格可作后续扩展）。
2. **P4 无"批量替换前高亮预览"**：当前「下一个」会选中并滚动到命中节点；全部替换没有逐条确认。按契约验收即可，若产品要 Word 式弹窗可再议。
3. **P1 等价物**：对齐按钮未分组图标化，纯文字按钮；若有 UI 设计稿可换成图标（data-align 不变，不影响验收）。
4. **P2 group→group**：组合无外观快照（`captureStyle` 返回 null），点组合直接退出格式刷——语义明确，未做组合内部样式传播。
5. 建议后续：给 GAP2 工具加键盘快捷方式（如格式刷复用 Ctrl+Shift+C/V），并在 README 里补一小节说明这四个工具的用法。