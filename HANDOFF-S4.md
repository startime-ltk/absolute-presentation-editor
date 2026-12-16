# HANDOFF · S4

> 会话：S4（组合 + 表格基础编辑）
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 日期：2026-12-16

## 1. 文件树

只列改过与新建的文件（`+` 为相对开工前的行数增量）：

```
src/model/ops.ts                676 行   (+280)  追加 groupNodes / ungroupNode / groupableIds
                                                  与 tableAddRow / tableRemoveRow / tableAddCol /
                                                  tableRemoveCol / updateTableCells
src/model/factory.ts            204 行   (+75)   createGroupNode / createTableNode / evenSplit
                                                  + DEFAULT_TABLE_ROW_H=40 / DEFAULT_TABLE_COL_W=120
src/store/docStore.ts           348 行   (+114)  addTable / groupSelection / ungroup /
                                                  tableAddRow / tableRemoveRow / tableAddCol /
                                                  tableRemoveCol / setCellText / patchCells
src/components/Canvas.tsx       650 行   (+132)  Ctrl+G / Ctrl+Shift+G、命中提升 promoteToTop、
                                                  单元格双击判定、单元格编辑层、框选只命中顶层、
                                                  点击多项选区里的某一个收敛为单选
src/components/NodeView.tsx     474 行   (+20)   组合改成虚线框 + 「组合 · N」角标；单元格加
                                                  .ape-cell / data-cell-index
src/components/Inspector.tsx    655 行   (+194)  GroupSection（只读）/ TableSection（行列增删、
                                                  作用范围、对齐、字号、边框色/粗细）
src/components/TopBar.tsx       204 行   (+25)   「插入表格」→ 3×3、列宽 120 均分、行高 40
src/components/TableCellEditor.tsx  283 行 (新建) 单元格非受控编辑层 + 当前格外部 store
                                                  + cellRectOf / cellIndexAt
src/styles.css                  473 行   (+23)   .ape-cell 悬停、.ape-cell-editor、.insp-btn-grid
```

未动（逐字节保持原样）：`src/model/types.ts`、`src/model/serialize.ts`、`src/store/uiStore.ts`、
`package.json`、`src/components/TextEditor.tsx`、`src/App.tsx`、`src/main.tsx`、`src/utils/*`。
`package.json` 的依赖没有任何新增。

## 2. 自检输出

### 2.1 `npx tsc --noEmit`

```
=== npx tsc --noEmit ===
exit=0
```

（无任何输出，exit 0。）

### 2.2 `npx vite build`

```
=== npx vite build ===
vite v5.4.21 building for production...
transforming...
✓ 59 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.39 kB │ gzip:  0.27 kB
dist/assets/index-BTGV2czr.css   10.19 kB │ gzip:  2.47 kB
dist/assets/index-DxmiUKdV.js   205.24 kB │ gzip: 65.99 kB
✓ built in 381ms

exit=0
```

### 2.3 全局搜 canvas / antd / tailwind（Windows 没有 grep，用 findstr）

```
=== findstr antd ===
exit=1
```

```
=== findstr tailwind ===
exit=1
```

（exit=1 表示零匹配。）

```
=== findstr react-dnd / immer / uuid ===
src\utils\id.ts:6: * - 不引入任何依赖（不用 uuid / nanoid），因此用「进程内自增序号 + 随机片段」。
exit=0
```

（唯一命中是 `utils/id.ts` 里的注释文字，不是依赖；`package.json` 里没有这三个包。）

```
=== createElement('canvas') 出现位置 ===
src\utils\image.ts:75:  const canvas = document.createElement('canvas');
exit=0
```

```
=== <canvas> / <svg> 标签 ===
src\App.tsx:33:          <Canvas />
exit=0
```

`canvas` 的全部命中只有两类：① 组件名 / CSS 类名（`Canvas.tsx`、`.canvas-page`、
`.canvas-layer`、`.canvas-scroll`、`.ape-canvas-area`，任务书允许）；② `utils/image.ts` 里
**S3 就有的**图片压缩用的离屏 canvas，不是主体渲染。本轮没有新增任何 `<canvas>` / `<svg>` /
Canvas 2D / SVG 画布渲染，六种对象仍然全部是绝对定位 DOM。

### 2.4 追加自检（不在上面命令里，但确实跑过）

模型层纯函数 43 条断言（不可变性、包围盒、父子两处维护、表格三数组不变量、行列插入位置、
只剩一行/一列时不动作、坏表抛错）——用 `esbuild` 把 `ops.ts` + `factory.ts` 打成 mjs 后跑
Node：

```
合计 43 条：PASS 43 / FAIL 0
```

界面 36 条断言，用 CDP 真实鼠标/键盘事件跑任务书第 6 节验收 1—9（清库、插两个矩形、框选、
Ctrl+G、点子元素、拖组合、Ctrl+Shift+G、插表格、双击单元格输入「测试」+ Esc、加行、加列、
刷新恢复）：

```
PASS  初始画布为空
PASS  插入两个矩形
PASS  两个矩形分开了（第二个被拖动）
PASS  框选选中 2 个对象
PASS  出现 1 个组合节点
PASS  右侧面板标题变成「组合」
PASS  面板显示子对象数量 2
PASS  组合框 = 子对象最小外接矩形
PASS  localStorage：组合 children 有 2 项
PASS  localStorage：子节点 parentId 指向组合
PASS  点击组合内子元素 → 面板仍是「组合」
PASS  组合自身出现选中框（子元素没有被单独选中）
PASS  拖动组合：两个子对象同步位移、相对位置不变
PASS  解组：组合节点消失
PASS  解组：两个矩形仍在
PASS  解组后可单独选中矩形
PASS  localStorage：解组后子节点 parentId 为 null
PASS  插入 3×3 表格（9 个格子）
PASS  列宽均分
PASS  双击单元格进入编辑态
PASS  Esc 退出编辑态
PASS  单元格里保留了中文「测试」
PASS  加一行 → 4×3 = 12 格
PASS  加一行后原有内容不丢
PASS  加一列 → 4×4 = 16 格
PASS  加一列后原有内容不丢
PASS  对齐：全表居中已落盘
PASS  刷新后表格还在（4×4）
PASS  刷新后单元格文字还在
PASS  刷新后两个矩形还在
PASS  刷新后仍能编组

合计 36 条：PASS 36 / FAIL 0
```

界面补测 17 条（删行、删列、属性面板改字号/边框粗细/边框色、双击第 4 格写入、退出后
面板仍记得当前格、只对齐当前格、加行插在当前格之后）：

```
合计 17 条：PASS 17 / FAIL 0
```

> 自检用的临时脚本写在 `temp/`，跑完已删除（不在交付文件树里）。

## 3. 我做的假设

| 位置 | 我的假设 | 如果猜错会怎样 |
|---|---|---|
| `factory.createGroupNode()` | 只造壳，`box` 是占位 `{0,0,1,1}`；真包围盒由 `ops.groupNodes()` 从子节点现算（A3「编组时重算一次」） | 若要求 factory 自己算 bbox，得把子节点传进工厂；现接口签名要改，`docStore.groupSelection` 跟着改一行 |
| `ops.groupableIds` | 只有「存在 + 顶层 + 不是组合」的节点能参与编组；可选节点 < 2 时整条操作原样返回，不生成单孩子组合 | 若「组合 + 矩形」要求再编一层，会被静默拒绝（v1 明确不做嵌套，故按拒绝实现） |
| `ops.groupNodes` | 组合节点追加到 `nodes` 末尾（画在最上层），子节点在数组里的位置不动 | 若要求组框保持原来那层的层级，视觉上组框可能盖住后插入的对象；因为组框透明，只影响虚线压住谁 |
| `Canvas` 命中提升 | 沿 `parentId` 一路找到最顶层祖先；子节点的 `box` 不转相对坐标，所以提升只影响「选中谁」，不影响位置 | 若产品要求「点组内子元素也选中组，但双击进组内」，需要再补一套层级穿透，A4 之外的范围 |
| `Canvas` 框选 | 只命中顶层节点（`parentId` 为空） | 若要求框选能扫进组内，会少选子节点（但子节点本来也不可单独选中） |
| `Canvas` pointerup | 新增：按下后在多项选区里没有真正拖动 → 收敛为单选。原代码点击已选中的节点永远保留多选，解组后就「选不中单个」 | 若要求「点击多选中的成员保持多选」，删掉 `finishDrag` 里那 3 行 `selectedIds.length > 1` 分支即可 |
| 双击判定键 | 从 `nodeId` 细化成 `nodeId#cellIndex`：同一个格子才算双击，仍然用 `lastDownRef` 那套自判（不用原生 dblclick） | 若按节点粒度判定，两次点到相邻格也会进编辑，位置会跳到第一个格 |
| 单元格编辑状态 | 不进 `uiStore`、不写进 `TableNode`（契约冻结），放在 `TableCellEditor.tsx` 的模块级外部 store，用 `useSyncExternalStore` 订阅 | 若要求 `uiStore` 持有该状态（例如要进撤销栈），需要一次契约级改动 + 报告 |
| 单元格编辑状态的两段式 | `{nodeId,index,editing}`：退出编辑只把 `editing` 置 false，保留「当前格」 | 若一失焦就整条清空，面板的「当前格」会立刻变 `—`，B4「作用于当前编辑过的单元格」就没有作用点（本轮就是这么写错、补测时发现并改掉的） |
| `docStore.ungroup` | 返回被释放的子节点 id 数组，由 Canvas 决定新选区（store 不 import uiStore） | 若要求 store 直接改选区，需要引入 `docStore → uiStore` 的反向依赖 |
| 表格加行 / 加列 | 行高固定 40、列宽固定 120，同时把 `box.h` / `box.w` 加减同样的值；`at` 省略时加在末尾、删时删最后一个 | 若表格被属性面板手工改过宽高，`colWidths/rowHeights` 之和与 box 会越差越多（渲染按数组走，超出部分被 `overflow:hidden` 裁掉，不报错） |
| `Inspector` 行列表格按钮 | 有「当前格」时以它为基准：加行插在该行之后、删行删该行、加列插在该列之后、删列删该列；没有当前格时加在末尾 / 删末尾 | 若要求固定只追加到末尾，把 `TableSection` 里 `row >= 0 ? row + 1 : node.rows` 这类三处三元改成常量即可 |
| `Inspector` 对齐作用范围 | 默认「全表」，可切「当前格」（当前格没失效才可点） | 若要求默认只作用于当前格，改 `useState<'all'\|'cell'>('all')` 的初值即可 |
| `Inspector` 组合面板 | 组合不显示可编辑的位置与尺寸，改只读（A6 要求「只读尺寸」，且改 box 不会带动子节点） | 若要求组合也能改 X/Y，需要先定义「改 box 时子节点怎么跟」，属于新交互 |
| `NodeView` 组合外观 | 虚线框 + 左上角「组合 · N」角标（角标是我加的可见性提示，任务书只要求虚线框） | 若判断角标越界，删掉 `GroupContent` 里那个 `<span>` 即可，不影响功能 |
| `TableCellEditor` 焦点 | 进入编辑后要**抢两次焦点**（挂载时 + 下一帧），并在第二次之前忽略 `onBlur` | 不这么做就会出现「双击后编辑器闪一下就消失」——本轮实测确实如此，原因见 PROGRESS 坑 5 |
| 数字框测试路径 | 改字号 / 边框粗细走的是「点进去 → 全选 → 输入 → 回车」的真实路径 | 这也说明 `NumField` 的 Enter 提交路径可用；若只派发合成 `input` + 立即 `blur`，React 闭包里还是旧草稿，看起来像「改了没生效」（是测试写法问题，不是产品 bug） |

## 4. 我明确没做的

1. **合并单元格**（`rowspan` / `colspan`）：`TableCell` 有字段、`serialize.ts` 也会归一，但没有入口，
   渲染仍是一格一格铺。按任务书推到 S5（需要一套单元格选择模型）。
2. **组合嵌套 / 双击进组内编辑 / 组内单独选中子元素**：单层组合。因此被编进组合的表格也
   点不开单元格编辑（`promoteToTop` 会把命中直接提升到组合）。
3. **拖拽调列宽 / 行高**，以及表格里再嵌表格、单元格内富文本：`colWidths` / `rowHeights` 只有
   加列 / 删列会动，面板上没有逐列宽度输入框。
4. **撤销重做（S5）与导出（S6）**：`Ctrl+G` 之后按 `Ctrl+Z` 不会回退组合，顶栏「撤销」按钮仍是禁用态。
5. **缩放手柄拖动**：S3 遗留的「8 个手柄只画不可拖」保持原样，本轮没有接管手柄的 pointerdown；
   表格被选中时也只有属性面板能改尺寸，不是拖手柄。
