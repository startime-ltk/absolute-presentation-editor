# HANDOFF-GAP2B — 编辑效率补齐交付

## 1. 完成情况（P1 → P4，逐项可验收）

- **P1 标尺**：`uiStore.showRuler/toggleRuler`（默认关，纯视图）；TopBar `data-toggle-ruler` 开关与网格并列；Canvas 画布上方/左侧刻度条 `data-ruler="h|v|corner"` + `data-ruler-tick`，逻辑坐标 1280×720、每 100px 一格、刻度屏幕间距乘 zoom，文字固定大小。开标尺时滚动容器补 22px 内边距避免左刻度被裁；关标尺时 DOM/坐标与 GAP2 前完全一致。不进文档、不导出。
- **P2 层级面板**：Inspector 顶部新增可折叠「图层」区块（`data-layers`、`data-layer-row="<id>"`、`data-layer-move="up|down|top|bottom"`），只列顶层节点、倒序（z 高在上），行点击选中、Ctrl/Shift 加选。新增纯函数 `ops.moveLayer` 只在顶层子序列里重排（子节点槽位不动），经 `docStore.moveLayer → applySlide → applyDoc` 一步撤销。
- **P3 批量编辑**：多选 ≥2 出现批量样式区（`data-batch-section`、`data-batch-color/size/fill`），本地草稿 + 失焦/回车提交，一次提交 = `docStore.batchStyle → applyBatchStyle` 一次调用 = 一步撤销。兼容性：字号改 text/table/chart，字体色改 text，填充改 shape/chart；不兼容类型既不新增字段也不改动（跳过 image 的 fill，因为契约里 image 无 fill 字段）。
- **P4 主题切换**：factory 新增 `THEME_PRESETS`（default 蓝紫 / warm 暖橙 / teal 青绿 / mono 黑白）+ `cloneTheme`；Inspector 主题色板旁新增 4 个 `data-theme-preset` 按钮；`docStore.setThemePreset` 改 `doc.theme.colors + fonts` 走 applyDoc，一步撤销；重复点同一预设不进栈。NodeView/renderHTML 的 `resolveColor` 让 `@accent`/`@text` 节点自动跟色。

## 2. 变更文件清单

允许写范围内，共 10 改 + 3 新：

- 改：`src/store/uiStore.ts`、`src/components/TopBar.tsx`、`src/components/Canvas.tsx`、`src/model/ops.ts`、`src/model/factory.ts`、`src/store/docStore.ts`、`src/components/Inspector.tsx`、`src/styles.css`、`tests/e2e/groups.mjs`
- 新：`src/components/inspector/LayersSection.tsx`、`src/components/inspector/BatchStyleSection.tsx`、`tests/e2e/verify-gap2b.mjs`
- 未碰：`types.ts`、`NodeView.tsx`、`renderHTML.ts`、`pptx.ts`、`export/*`、`electron/*`、`package.json`、任何文档；未 commit / push。

** noteworthy**：TopBar 多一个「标尺」按钮后，`[data-ape-present]` 被挤出 1440px 视口（实测中心 x=1462），导致既有 GAP3-P2/P3 共 8 条断言失败。把 `.tb-btn` 内边距从 10px 收到 8px 后全部恢复。CSS 改动仅涉及顶栏按钮水平间距。

## 3. 验收结果（全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 125 / FAIL 0**（既有 108 条全过 + 新增 GAP2B 17 条全过） |
| `verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| GAP1B `verify-chart`（含在 e2e） | 14/14，无回归 |
| GAP3（含在 e2e） | 26/26，无回归 |
| 全程未捕获异常 / console.error | 0 |

新增断言分组：GAP2B-P1 标尺 4/4、GAP2B-P2 图层 5/5、GAP2B-P3 批量 4/4、GAP2B-P4 主题 4/4。`verify-gap2b.mjs` 已通过 `import { runGap2B }` 挂在 `groups.mjs` 末尾（`runChart` 之后）。

## 4. 交接说明 / 已知约束

- **测试注入坑**：批量字号断言用原生 setter + `input` 事件写草稿，必须先 `el.focus()` 再 `el.blur()`，否则 blur 不派发、草稿不提交（已写入测试注释）。
- **chart 兼容性**：`assertNode` 仍不认 chart（GAP1B 约定，ops 不碰）；`applyBatchStyle` 对 chart 直接构造新对象、不走 `updateNode`，因此批量字号/填充可以安全作用于图表。
- **主题默认色**：`createDoc()` 的 DEFAULT_THEME 仍是历史值 `#a8442a`，未改动以免既有 fixture 回归；`THEME_PRESETS.default` 按任务书设为蓝紫 `#5b4bd6`。点「蓝紫」会把历史默认色改成预设色，符合“点击预设即写文档”的语义。
- 工作区出现一个未跟踪的 `TASK-GAP1C.md`（非本任务创建），未读写、未修改。
