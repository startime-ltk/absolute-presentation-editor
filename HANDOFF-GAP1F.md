# HANDOFF-GAP1F.md

> 任务：GAP1F — 母版轻量版（文档级 DocMaster：页脚文字 / 页码 / 水印，所有页自动显示）
> 签发对象：Lead / 父会话
> 完成时间：2026-12-18
> 基线：HEAD f154b5a（v2.8，GAP2D 完成后，e2e 301/301），本轮未 commit / 未 push。

---

## 1. 完成情况

### 契约（types.ts，唯一一处）
- 新增 `DocMaster { footer?: string; pageNumber?: boolean; watermark?: string }`；`Doc` 在 `slides` 之后加 `master?: DocMaster`（可选，旧文档照常打开）。
- `serialize.normalizeDoc` 新增 `normalizeMaster`：`footer`/`watermark` 只有非空字符串才写、`pageNumber` 只有布尔值才写；三字段全空 → 不写 `master`（空 master 不落盘）。写回走 toJSON → normalizeDoc，归一口径统一。

### 渲染（Canvas 编辑层 + 导出，共用同一份常量）
- 共享常量放在 `src/export/styleSheet.ts`：`masterFooterStyle` / `masterPageNumberStyle` / `MASTER_WATERMARK_BOX_STYLE` / `masterWatermarkTextStyle` / `MASTER_EL_ATTR`，由 Canvas.tsx 与 renderHTML.ts 同时 import。颜色由调用方 `resolveColor(theme.colors.muted/text, theme)` 传入，两边同一口径。
- 页脚：底部居中、@muted、11px；页码：右下 `n / N`、等宽 + tabular-nums；水印：44px、旋转 -30deg、opacity 0.12、外层 flex 居中不旋转（避免溢出页边界）。
- 所有母版元素带 `data-master-el="footer|page-number|watermark"`，**不带 `data-node-id`**、`pointer-events:none`、`user-select:none`：不进节点数组、不可选中/拖拽、不参与命中。
- Canvas 叠加层挂在 `.canvas-layer` 内（跟缩放走），水印在节点之前（z 0）、页脚/页码在节点之后（z 5）。
- `renderSlide` 每页产出同样的元素；`renderDocHTML` 放映版与 `renderStaticHTML` 静态版都走 renderSlide，自动带上（静态版壳 CSS 只隐藏 `.ape-page-no`，不隐藏母版元素）。
- PPTX 导出未改（契约§2.3 不要求）：母版不进 PPTX，只在 HTML/编辑器生效。

### 编辑 UI（Inspector 页面态，无选中节点时）
- 新增「母版（所有页）」区块：`data-master-footer` 输入框、`data-master-page-number` 复选、`data-master-watermark` 输入框；受控值来自 `doc.master`。
- 写入走 `setMasterField` → `replaceDoc`（applyDoc 一步撤销）+ `setCurrentSlide` 还原当前页（同 GAP1C transition / GAP2C section 先例）；空串 footer/watermark 直接删字段，全空则 master=undefined。
- 改完实时反映在 Canvas（同一 store 快照）。**TopBar.tsx 一行未动**，入口不在顶栏。

---

## 2. 改动文件

**新增：**
- `tests/e2e/verify-gap1f.mjs`（`runGap1F`，5 组共 34 条断言）

**修改（精确插入）：**
- `src/model/types.ts`：+9 行（DocMaster 接口 + Doc.master 字段）
- `src/model/serialize.ts`：+25/-2 行（DocMaster import + normalizeMaster + normalizeDoc 写回）
- `src/export/styleSheet.ts`：+76 行（共享母版样式常量，CSSProperties import）
- `src/export/renderHTML.ts`：+37/-2 行（import 常量 + renderSlide 产出三种母版元素）
- `src/components/Canvas.tsx`：+39 行（import 常量 + 母版叠层 JSX + 页码索引计算）
- `src/components/Inspector.tsx`：+60/-1 行（master 读取 + setMasterField + 页面态「母版」区块）
- `src/styles.css`：+6 行（`.master-field` / `.master-check`）
- `tests/e2e/groups.mjs`：+4 行（import `runGap1F`；`runGap2D(c)` 之后调用）

**未碰（契约禁止）：** `TopBar.tsx`、`model/ops.ts`、`store/*`、`components/NodeView.tsx`、`electron/*`、`package.json`、文档；未 commit / 未 push。运行时依赖零增加，core promise 不变（导出仍是纯 DOM、无外链）。

---

## 3. 验收结果

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0（103 modules，built in ~600ms） |
| `npm run e2e` | **PASS 335 / FAIL 0**（既有 301 + 新增 34；全程零未捕获异常 / 零 console.error） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0**（68/68 不回归） |

新增 34 条断言分布：
- `GAP1F-P1 母版页脚 / 编辑 UI` 10 条：三控件存在、初值空、设 footer 落盘 + Canvas 文本 + 放映版/静态版导出每页一份、清空消失、Ctrl+Z 一步撤销。
- `GAP1F-P2 页码 n / N` 8 条：勾选落盘 `true`、切页 `1 / 2 → 2 / 2`、导出每页一份、取消勾选落盘 `false` 且 Canvas 消失。
- `GAP1F-P3 水印 / 非 Node` 6 条：水印落盘 + Canvas 文本、opacity 0.12 / rotate(-30deg) / pointer-events none、导出每页一份、无 data-node-id、点水印中心不选中节点。
- `GAP1F-P4 清空母版` 4 条：带 master 载入显示、逐项清空、全清后 Canvas 无元素且 master 消失。
- `GAP1F-P5 serialize 归一` 6 条：空串/非布尔归一丢弃、合法 master 重载保留、pageNumber:false 保留布尔但不渲染。

---

## 4. 备注与后续

- 母版元素不是 Node 的保证是双重的：数据层不进 `slides.nodes`、DOM 层不带 `data-node-id` 且 `pointer-events:none`；因此选中集、拖拽、框选、导出节点数组都不受影响（e2e 用「点水印中心无 data-handle」验证穿透）。
- 水印用「外层不旋转的 flex 居中盒 + 内层旋转文字」而非整块旋转：整块旋转会把 1280×720 的外框转出页边界，靠 `overflow:hidden` 裁切后文字位置会漂移；当前写法旋转只作用于文字，中心点稳定。
- `pageNumber:false` 被 serialize 视为合法布尔保留（不渲染但字段在），与媒体节点布尔字段的「显式 false 也落盘」口径一致；如果 Lead 希望 false 直接删字段，只需改 `setMasterField` 在 false 时 delete，并在 normalizeMaster 里对 false 不写，e2e P2-7 / P5-5 同步调整。
- `data-master-el` 与 Inspector 的 `data-master-*` 刻意分开：前者是渲染产物标记（Canvas + 导出），后者是编辑控件，e2e 定位不会串。
- PPTX 未承载母版：契约§2.3 明示不要求。若后续要做，建议在 `src/export/pptx.ts` 里把 footer 作为每页文本框、watermark 作为半透明文本追加（pageNumber 需按页序生成），不影响本轮 HTML 链路。
