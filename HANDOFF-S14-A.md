# HANDOFF-S14-A（组合内文本 / 表格双击编辑）

> 2026-12-17。工作目录：`F:\deepseekharne-workspace\absolute-presentation-editor`。
> 唯一契约：`TASK-S14-A.md`。本文件按直接任务指令要求写四节。

---

## 1. 文件树

改动 / 新增的文件（其余文件一律未碰）：

```
src/components/canvas/useCanvasPointer.ts     [修改] 唯一源码改动：几何穿透 + Esc 恢复选中
temp/s14-a/probe-hit.mjs                      [新增] 前置探针：实测组合内子节点的 DOM 命中目标
temp/s14-a/verify.mjs                         [新增] 8 条验收的 CDP 真实鼠标 / 键盘脚本
temp/s14-a/lib 复用 ../s8/lib.mjs              [无改动] CDP 公共库
temp/s14-a/u1.txt .. u6.txt                   [新增] 补丁 OLD/NEW 单元
temp/s14-a/apply-patch.mjs                    [新增] 补丁应用器（node 原地写，规避 F: 盘 EIO）
temp/s14-a/patch-verify.mjs                   [新增] 验证脚本端口 / 缓存修正器
HANDOFF-S14-A.md                              [新增] 本文件

未改但相关（明确列出，证明没有越界）：
src/components/Canvas.tsx                     [未改] 编辑层本来就按 editingId 找节点渲染，位置正确
src/components/TableCellEditor.tsx            [未改] Esc / 失焦 exit() 已会触发 stopEdit
src/model/types.ts                            [未改]
src/store/uiStore.ts / docStore.ts            [未改]
src/export/* / src/components/TopBar.tsx       [未改] 另一个并行任务的作用域
package.json                                  [未改]
```

构建产物：`dist/`（由 `npx vite build` 生成，最新 bundle `index-DX0iNDBq.js`）。

测试用的浏览器 profile 全部放在 `%TEMP%`（`ape-s14a-probe`、`ape-s14a-verify`），不在项目目录内（PROGRESS 坑 19）。

---

## 2. 自检输出

### 2.1 `npx tsc --noEmit`

```
TSC_EXIT=0
```

无错误输出，exit 0。

### 2.2 `npx vite build`

```
vite v5.4.21 building for production...
transforming...
✓ 85 modules transformed.
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-yKDYlX8V.css                             15.73 kB │ gzip:  3.50 kB
dist/assets/index-DX0iNDBq.js                             268.77 kB │ gzip: 88.42 kB
✓ built in 468ms

BUILD_EXIT=0
```

（woff2 已经是压缩格式，gzip 后不会更小，vite 因此不显示字体的 gzip 列；上面是终端原始输出。）

### 2.3 前置命中介言（决定实现路径的实测数据）

用全新 profile 的 headless Edge + `vite preview --port 4173`，注入「组合 G1 含文本 T1 与表格 TB1」的文档后，
`document.elementFromPoint()` 在各节点中心的命中结果：

```
T1 中心   -> hitNodeId = G1
TB1 中心  -> hitNodeId = G1
G1 中心   -> hitNodeId = G1
data-cell-index="0" 中心 -> hitNodeId = G1
```

即组合根 div（`pointerEvents: auto`，覆盖整块 bbox）挡住了子节点，`nodeIdFromEvent()` 拿到的
`rawId` 永远是组合 id。任务书里「rawId 是实际命中的子节点」这个前提在当前 DOM 结构下不成立，
因此改用几何命中还原「实际点到的子节点」（见第 3 节假设 1）。

### 2.4 8 条验收实测（`node temp/s14-a/verify.mjs`）

服务：`vite preview --port 4173`（复用已在监听的进程，其 dist 与本次 build 的 hash 一致）。
浏览器：全新 profile 的 headless Edge，CDP 9229；每次注入用 `Page.reload({ ignoreCache: true })` 强制拉新 bundle。
定位：全部用 `[data-node-id]` / `[data-cell-index]` / `[data-text-editor]` / `[data-cell-editor]`，没有用按钮文案。

```
PASS PRE  场景节点存在
PASS 1-1  组内文本双击进编辑
PASS 1-2  焦点在编辑器
PASS 1-3  打字落盘 :: 组内文本编辑A
PASS 2-1  组内单元格双击进编辑
PASS 2-2  焦点在单元格编辑器
PASS 2-3  单元格文字落盘 :: 格A
PASS 3-1  单击组内文本 → 组合有选中环
PASS 3-2  单击组内文本 → 子节点无选中环
PASS 3-3  组合不渲染手柄
PASS 3-4  单击组内表格 → 组合有选中环
PASS 3-5  单击组内表格 → 表格无选中环
PASS 4-1  组合被拖动约 60/40 :: 60.0,40.0
PASS 4-2  表格子节点与文本子节点位移相同
PASS 4-3  组合包围盒同步位移
PASS 5-0  文本进编辑
PASS 5-1  编辑器已关闭
PASS 5-2  Esc 后组合有选中环
PASS 5-3  Esc 后组内文本节点无选中环
PASS 5-4  不是空选（组外节点也无环）
PASS 5-5  表格进编辑
PASS 5-6  表格 Esc 后组合有选中环
PASS 5-7  表格 Esc 后表格节点无选中环
PASS 6-1  组外文本双击进编辑
PASS 6-2  组外文本打字落盘 :: 组外文本外部编辑
PASS 6-3  组外文本 Esc 后选中它自己
PASS 7-0  两处编辑都已落盘
PASS 7-1  一次 Ctrl+Z 回退组内文字 :: 组内文本
PASS 7-2  组外编辑未被多占步骤误退 :: 组外文本OUT1
PASS 7-3  第二次 Ctrl+Z 回退组外文字 :: 组外文本
PASS 8-1  组合已删除
PASS 8-2  子节点 parentId 清空
PASS 8-3  解组后双击文本仍进编辑
PASS 8-4  解组后文字落盘 :: 组内文本解组编辑
PASS 8-5  解组后 Esc 选中子节点自己
PASS 8-6  解组后单元格双击仍进编辑
PASS 8-7  解组后单元格文字落盘 :: 解组格

RESULT pass=37 fail=0
```

对应任务书 8 项：1 → 1-1..1-3；2 → 2-1..2-3；3 → 3-1..3-5；4 → 4-1..4-3；
5 → 5-0..5-7（P1-5，文本与表格两条路径都验）；6 → 6-1..6-3；7 → 7-0..7-3；8 → 8-1..8-7。
`RESULT pass=37 fail=0`，脚本 exit 0。

---

## 3. 我做的假设

1. **几何命中代替代替 DOM 命中拿到组内子节点。** 前置探针证明组合根 div 挡住子节点，
   `rawId !== hitId` 永远不成立。所以在 `useCanvasPointer.ts` 里新增私有纯函数 `childAtPoint()`：
   用文档坐标在组合的 `children` 里找包含该点的最上层子节点（数组靠后 = zIndex 高）。
   它**只**用于判断「双击是否穿透」；单击选中、拖动、多选、吸附、框选仍一律使用
   `promoteToTop()` 的 `hitId`。`promoteToTop` 函数本体一个字未改。

2. **双击判定复用现有 `lastDownRef` 自判，不引入原生 `dblclick` 新逻辑。**
   判定键仍是 `nodeId#cellIndex`，但节点 id 换成穿透后的子节点 id（组内表格不同格互不串）。
   组内文本进入编辑的那一次 `pointerdown` 同样调用 `event.preventDefault()`，规避 PROGRESS 坑 28
   （编辑器挂载后被 mousedown 默认动作夺走焦点自毁）。

3. **组内编辑退出后恢复选中，用 hook 内的 ref + `useEffect`。**
   `groupEditRestoreRef` 记录 `{ editedId: 子节点 id, groupId: 组合 id }`；`useEffect` 监听
   `editingId`，当它从非 null 变为 null、且当前 `selectedIds` 仍恰好是 `[editedId]` 时，
   `select(groupId)`。若用户主动点了别处（`pointerdown` 已改选区）则不覆盖用户意图。
   `select` / `stopEdit` 都不写文档，因此不进撤销栈，不多占步骤（7-1、7-2 已实测）。

4. **子节点 box 是绝对文档坐标。** 组合是扁平结构，`groupNodes()` 只写 `parentId`，
   不改子节点的 `box`。因此 `cellIndexAt(子节点, point.x, point.y)` 与 `childAtPoint()` 的
   包含判定都直接用文档坐标，无需坐标换算。

5. **几何命中用未旋转的 box 判定。** 与 `promoteToTop` / bbox 的语义一致。旋转子节点在
   box 之外但视觉可见的区域未做精确多边形命中；任务书没有要求，组合只支持单层。

6. **任务书说「不写 HANDOFF 文件」，直接任务指令说「结束前写 HANDOFF-S14-A.md（四节）」。**
   按直接任务指令执行（优先级更高），写了本文件。

7. **表格穿透采用任务书允许的简化方向**：双击组内单元格时把编辑目标临时设为该表格子节点，
   进入单元格编辑；`Esc` 后恢复组合选中。没有改 `TableCellEditor.tsx` 的焦点逻辑
   （「焦点抢两次 + armedRef」已能覆盖坑 5）。

---

## 4. 我明确没做的

- 没有修改 `promoteToTop` 的函数体或语义。
- 没有修改 `Canvas.tsx`、`TableCellEditor.tsx`、`types.ts`、`model/*`、`store/*`、
  `export/*`、`TopBar.tsx`、`package.json`，也没有加任何依赖。
- 没有用原生 `dblclick` 实现组内穿透；`Canvas.tsx` 里原有的 `onDoubleClick` 兜底一行未动，
  它对组内目标仍提升到组合、不进编辑，不会与新路径冲突。
- 没有在 `pointerdown` 里立即 `setPointerCapture`；移动 / 缩放仍是超过 3 屏幕像素才懒捕获。
- 没有留 TODO、占位符或省略号。
- 没有执行 `git commit` 或 `git push`，由 Lead 统一提交。
- 没有做组合嵌套、组内旋转子节点的精确多边形命中、双指 / 触控笔的穿透编辑；
  这些超出 `TASK-S14-A.md` 的范围。
- 没有改 `dist/` 里的任何文件（它是 build 的产物）；没有改 4173 端口上正在运行的 preview 进程。
