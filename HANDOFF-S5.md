# HANDOFF · S5

> 交付时间：2026-12-16
> 范围：撤销 / 重做（引用快照栈）+ 顶栏按钮 + 快捷键（含输入态让路）
> 结论：`npx tsc --noEmit` exit 0、`npx vite build` exit 0；状态层 47 条断言、headless 真实鼠标键盘 33 条验收全过。

## 1. 文件树

```
absolute-presentation-editor/
├─ src/
│  ├─ store/
│  │  └─ docStore.ts                 【改】主战场：History 类型 + applyDoc 收口 + undo/redo/canUndo/canRedo
│  │                                      + 21 个动作全部改走 applyDoc（含 resetDoc）
│  ├─ components/
│  │  └─ TopBar.tsx                  【改】「撤销」接上 undo（disabled={!undoable}），新增「重做」按钮
│  ├─ App.tsx                        【改】挂 useHistoryShortcuts()
│  ├─ utils/
│  │  └─ keyboard.ts                 【新】isTypingTarget（与 Canvas 内副本逐字一致）
│  └─ hooks/
│     └─ useHistoryShortcuts.ts      【新】Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y，输入态放行
├─ temp/s5/                          自测中间产物（不进 src、不在 tsconfig include 里、不影响构建）
│  ├─ shim.ts                        Node 里的 localStorage 垫片
│  ├─ selfcheck.ts                   状态层自测（18 组 / 47 条断言）
│  ├─ selfcheck.mjs                  esbuild 产物（可直接 node 跑）
│  ├─ e2e.mjs                        headless + CDP 真实鼠标键盘自测（9 组 / 33 条断言）
│  ├─ probe*.mjs                     排查坑 9 / 坑 10 用的一次性脚本
│  ├─ preview.log、profile-1..4/     本地预览日志与几个一次性浏览器用户目录
├─ HANDOFF-S5.md                     【新】本文件
└─ PROGRESS.md                       【改】版本 → S1—S5；已完成表 +13；已知限制加「历史不持久化」；剩余未做删「撤销重做」；坑 9/10/11
```

**冻结文件一个字符都没动**（mtime 仍早于本次会话）：

```
types.ts      2026/12/16 14:50:37
ops.ts        2026/12/16 16:19:22
serialize.ts  2026/12/16 14:59:32
package.json  2026/12/16 14:50:40   sha256=BA3517BE89C3AAE40C632F897628A4B60E7B0845AA2EA3265DCA110E9037C088（未加任何依赖）
styles.css    未改（`.tb-btn:disabled { opacity:.38; cursor:default }` 已有，够用）
```

## 2. 自检输出（原始）

### 2.1 `npx tsc --noEmit`

```
=== tsc ===
tsc exit=0
```

（无任何输出，exit 0。）

### 2.2 `npx vite build`

```
=== build ===
vite v5.4.21 building for production...
transforming...
✓ 61 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.39 kB │ gzip:  0.27 kB
dist/assets/index-BTGV2czr.css   10.19 kB │ gzip:  2.47 kB
dist/assets/index-BAcy2WcQ.js   206.66 kB │ gzip: 66.50 kB
✓ built in 472ms

build exit=0
```

### 2.3 禁令自查（原始输出）

```
=== 禁令自查 ===
1) JSON.parse/JSON.stringify 快照:
0
2) localStorage 出现在 docStore/新增文件:
 * 历史只在内存里（不进 localStorage，也不进 serialize.ts）：刷新 = 历史清空。   ← 仅注释
3) TODO / 省略号:
0
4) 依赖未变 (package.json):
BA3517BE89C3AAE40C632F897628A4B60E7B0845AA2EA3265DCA110E9037C088
5) 冻结文件 mtime:
types.ts     2026/12/16 14:50:37
ops.ts       2026/12/16 16:19:22
serialize.ts 2026/12/16 14:59:32
package.json 2026/12/16 14:50:40
6) 本次改动文件 mtime:
docStore.ts             17202 2026/12/16 17:25:29
TopBar.tsx               6231 2026/12/16 17:25:52
App.tsx                  1942 2026/12/16 17:26:01
keyboard.ts              1033 2026/12/16 17:25:33
useHistoryShortcuts.ts   1527 2026/12/16 17:25:37
7) 中文乱码自查(坑 6):
0
8) BOM 自查:
src\store\docStore.ts bytes=17202 head=47,42,42
src\utils\keyboard.ts bytes=1033 head=47,42,42
src\hooks\useHistoryShortcuts.ts bytes=1527 head=47,42,42
src\components\TopBar.tsx bytes=6231 head=105,109,112
src\App.tsx bytes=1942 head=105,109,112          （都不是 239,187,191，没有 BOM）
```

### 2.4 状态层自测（真实跑 docStore，`node temp\s5\selfcheck.mjs`）

复现：

```
node_modules\.bin\esbuild.cmd temp\s5\selfcheck.ts --bundle --format=esm --platform=node --outfile=temp\s5\selfcheck.mjs
node temp\s5\selfcheck.mjs
```

```
[1] 插入 → 撤销 → 重做
  PASS  addShape 返回 id
  PASS  插入后 past +1
  PASS  插入后节点在
  PASS  撤销后节点消失
  PASS  撤销后 future +1
  PASS  redo 后节点回来且位置一致
[2] 新操作清空 redo
  PASS  撤销后 canRedo
  PASS  新操作后 redo 被清空
[3] 连续 moveMany 合并
  PASS  三次连续微调只占 1 步
  PASS  一次撤销退回三次微调之前
[4] 文本连续输入合并（8 个字 → 1 步）
  PASS  连打 8 字只占 1 步
  PASS  当前文本是 8 个字
  PASS  一次撤销退回空文本
[5] 超过 1000ms 窗口另起一步
  PASS  超过窗口的两个输入是 2 步
[6] 换操作类型打断合并
  PASS  被 style 打断后是 3 步
[7] 单元格输入合并
  PASS  单元格连打 3 次只占 1 步
  PASS  单元格当前内容正确
  PASS  一次撤销退回空单元格
[8] 编组 → 撤销
  PASS  编组成功
  PASS  撤销后组合消失
  PASS  两个矩形恢复为独立顶层节点
[9] 表格加行 → 撤销
  PASS  加行后 rows = 4
  PASS  撤销后 rows = 3
[10] 删除 → 撤销
  PASS  删除后节点不在
  PASS  撤销后节点回来
[11] 删页 → 撤销
  PASS  新增页后当前页是新页
  PASS  删页后只剩 1 页
  PASS  撤销后页数回到 2
  PASS  撤销后当前页是被删的那页
  PASS  撤销后当前页确实存在
[12] 无变化的操作不进栈
  PASS  空操作没有改动栈
[13] 换页不进撤销栈
  PASS  切页没有新增历史
[14] 撤销到底后再撤销
  PASS  到底后继续撤销：doc 不变
  PASS  到底后继续撤销：当前页不变
  PASS  到底后 canUndo = false
[15] 60 次操作 → 上限 50 步
  PASS  past 被截到上限
  PASS  最多只能回退 50 步
[16] 撤销立即落盘
  PASS  撤销后 localStorage 立刻反映撤销结果（没有残留刚插入的节点）
[17] 结构共享（不深拷贝）
  PASS  两次操作产出不同 doc
  PASS  未改动的节点对象在前后两份文档里是同一个引用
  PASS  撤销后拿回的就是快照引用（同一个对象）
  PASS  撤销后的节点引用也没变
  PASS  重做后回到 docB
  PASS  重做后首个节点还是同一个引用
  PASS  首个节点 id 正确
[18] resetDoc 可撤销
  PASS  重置后空白
  PASS  撤销重置后节点回来

结果：PASS 47 / FAIL 0
```

### 2.5 UI 自测（headless Chromium + CDP 真实鼠标键盘，`node temp\s5\e2e.mjs 9336 http://127.0.0.1:4173/`）

环境：`npx vite preview --port 4173` 提供 `dist`（即上面那次 build 的产物），
浏览器用 **全新 `--user-data-dir`** 起（不走 `removeItem()`，按任务书第 9 节避开防抖竞态），
连上后 `Emulation.setDeviceMetricsOverride(1440×900)`（headless 默认视口 500×320，见坑 9）。

```
[1] 初始按钮态
  PASS  初始「撤销」disabled
  PASS  初始「重做」disabled
  PASS  「撤销」title = 撤销 (Ctrl+Z)
  PASS  「重做」title = 重做 (Ctrl+Shift+Z)
[2] 插入 → Ctrl+Z → Ctrl+Shift+Z
  PASS  插入后 +1 个节点
  PASS  插入后「撤销」可用
  PASS  Ctrl+Z 后矩形消失
  PASS  Ctrl+Z 后「重做」可用
  PASS  Ctrl+Shift+Z 后矩形回来
[3] 顶栏按钮
  PASS  点「撤销」后矩形消失
  PASS  「撤销」变灰
  PASS  点「重做」后矩形回来
  PASS  「重做」变灰
[4] 拖动 → 一次 Ctrl+Z
  PASS  找到矩形
  PASS  拖动确实位移了
  PASS  一次 Ctrl+Z 回到拖动前位置
[5] 文本连打 8 字 → 一次 Ctrl+Z
  PASS  插入文本后进入编辑态
  PASS  文本框里有 8 个字
  PASS  文本编辑态按 Ctrl+Z 不撤销文档（节点还在）
  PASS  一次 Ctrl+Z 把 8 个字全退掉（合并生效）
[6] 属性面板输入框内 Ctrl+Z
  PASS  属性面板输入框可聚焦
  PASS  输入框内 Ctrl+Z 不撤销文档（节点数不变）
  PASS  输入框内 Ctrl+Z 不消耗撤销栈
[7] 单元格编辑态 Ctrl+Z
  PASS  双击进入单元格编辑态
  PASS  单元格里有「测试」
  PASS  单元格编辑态 Ctrl+Z 不撤销文档
[8] 刷新
  PASS  localStorage 里有文档
  PASS  刷新后节点还在
  PASS  刷新后「撤销」disabled（历史不持久化）
  PASS  刷新后「重做」disabled
[9] 到底后继续 Ctrl+Z
  PASS  到底后连按 Ctrl+Z 没抛异常
  PASS  到底后「撤销」仍然 disabled
  PASS  到底后文档还在（节点数不变）

结果：PASS 33 / FAIL 0
```

> 自测跑完后已把 `vite preview` 与 headless 浏览器进程全部结束，`temp/s5` 按「中间产物不自清理」留着。

## 3. 我做的假设

| # | 假设 | 为什么 |
|---|---|---|
| 1 | **合并 = 不新增条目（栈顶保留这一串操作的起点）**，而不是用「本次变更前的文档」去覆盖栈顶 | 任务书 3.1 写的是「替换栈顶而不是新增」。若真的把栈顶覆盖成「打完第 1 个字之后」的状态，连打 8 个字只会退最后 1 个字，直接与验收 #4、用户要求「1 秒窗口合并成一步」冲突。两种写法栈深度完全一样（都只占 1 步），选保留起点的那种才是 Turn 4 想要的语义 |
| 2 | 文本输入的 `mergeKey` 在 **store 内部推断**：`updateNode` 的 patch 只有 `runs` 一个键时用 `text:${nodeId}` | `TextEditor.tsx` 不在任务书第 4 节允许改动的文件里，没法在调用点显式传 `mergeKey`。`Inspector` 改的是 `style`/`box`/`fill`，键数不是 1 或不含 `runs`，不会被误合并（已用 [6] 组断言验证被打断后会另起一步） |
| 3 | `isTypingTarget` 复制一份到 `src/utils/keyboard.ts`，**不从 Canvas.tsx 抽走** | 任务书允许新建 `utils/keyboard.ts`，但「抽出来」必须改 `Canvas.tsx`，而它不在允许改动的清单里。行为逐字一致（input/textarea/select/contenteditable + `closest('[contenteditable="true"]')`），Canvas 里的本地副本留给后续会话统一 |
| 4 | `moveMany` 的 `mergeKey` 用**传入 moves 的 id 顺序**拼 `move:${ids.join(',')}` | 与任务书 3.1 的写法一致。拖动一次只调 `moveMany` 一次，所以一次拖动 = 一步；只有方向键连按（同一组 id 反复位移）才会在 1s 内合并成一步 |
| 5 | `setBox` / `patchCells` / 表格加删行列 / 编组解组 / 增删页 **不传 `mergeKey`** | 任务书 3.1「其余操作：不传 mergeKey（每次都是独立一步）」。属性面板数字框逐次提交，就是逐次一步 |
| 6 | **换页 `setCurrentSlide` 不进撤销栈**，但历史条目里带 `currentSlideId` | 任务书 3.1 的动作清单里没有 `setCurrentSlide`；换页是视图位置不是文档变更。历史条目带当前页后，撤销跨页操作会自动跳回那一页（验收 #8 就靠这个） |
| 7 | `resetDoc` 也进栈（可被撤销），且仍然**立即**落盘 | 任务书 3.1 把 `resetDoc` 列进必须接 `applyDoc` 的动作；它原本就是「立即写」的，所以 `applyDoc` 之后再 `saveNow(doc)`，语义不变 |
| 8 | `future` 也做 50 上限 | 任务书只对 `past` 说了 50。给 `future` 同样上限只是为了不出现「撤销 50 步后 future 无限长」，不影响任何验收项 |
| 9 | 合并窗口从**上一次同键操作**算起（`lastAt`），不是从这一串的起点算起 | 任务书 3.1「若距上次不足 1000ms」。代价是：连续输入中间停顿超过 1 秒会分成两步（已用 [5] 组断言把这个行为钉住） |
| 10 | 撤销 / 重做 / 重置都走 `saveNow()`：**取消防抖定时器 + 立即 `saveDoc`** | 任务书 3.2「立即落盘，不要走 200ms 防抖」。取消防抖是必需的：否则撤销之后那个挂着的旧定时器会把撤销掉的状态又写回去（验收 #14 与 S3/S4 的竞态同源） |
| 11 | 顶栏可用性用 `useDocStore((s) => s.canUndo())` 选择器，而不是在 render 里裸调 `canUndo()` | 返回布尔值，zustand 按 `Object.is` 比较，栈一变就重渲染、不变就不重渲染。裸调 `canUndo()` 不会订阅，按钮会停在初始的 disabled 态（验收 #9 会挂） |
| 12 | 撤销后**不**主动清 `uiStore` 的选择集 | 选择集不属于文档，也不在任务书要求里；`Canvas` 对「选中 id 不存在」是安全的（`findNode` 返回 undefined），编辑态由已有的兜底 `useEffect` 清掉。写进「已知限制」了 |
| 13 | 自测用 **headless Edge + CDP**，与 S3/S4 的验证方式一致；每次新起 `--user-data-dir` | 任务书第 9 节明确要求别只 `removeItem()`；清库竞态在这一版依旧存在（200ms 防抖 + `beforeunload → flushSave`），换全新用户目录最省事，也顺带避开坑 7 的浏览器缓存 |
| 14 | 没有改 `styles.css` | `.tb-btn:disabled { opacity: .38; cursor: default }` 已经存在，两个按钮直接继承，禁用态肉眼可辨 |

## 4. 我明确没做的

1. **没有把历史做持久化**（不写 `localStorage`、不改 `serialize.ts`）。刷新页面 = 撤销栈清空，这是任务书 2.2 的明确要求，已写进 `PROGRESS.md` 已知限制。
2. **没有实现命令模式的正反命令**（`undo()`/`redo()` 里没有任何反向操作逻辑，只有弹栈 / 压栈 + 应用快照）。
3. **没有用 `JSON.parse(JSON.stringify(doc))`**。自测 [17] 组专门用 `===` 断言前后两份文档共享未改动的节点对象，证明是引用快照而不是深拷贝。
4. **没有做撤销栈的可视化面板 / 历史列表**（任务书没要求）。
5. **没有合并属性面板数字框的连续输入**（任务书只给了文本、单元格、拖动三种合并键）。
6. **没有在 UI 上跑「插入图片 → 撤销」**：`addImage` 与 `addShape` 走同一个 `applySlide`，状态层同路径已覆盖；UI 上需要拉起系统文件选择框，headless 里没法点。
7. **没有在 UI 上跑「表格加行 → 撤销」的 Inspector 按钮**：状态层 [9] 组已覆盖 `tableAddRow` 的入栈与回退，UI 路径只是多一层按钮。
8. **没有动 `Canvas.tsx`、`TextEditor.tsx`、`TableCellEditor.tsx`、`Inspector.tsx`、`NodeView.tsx`、`Thumbnails.tsx`**（全部在允许清单外）。快捷键的输入态判定因此走 `utils/keyboard.ts` 的副本，而不是改造 Canvas 里那一份。
9. **没有清理 `temp/s5/`**：按「中间产物不自清理」的约定留着，里面有可复现的脚本与 `preview.log`；它不在 `src` 下、不在 `tsconfig.json` 的 `include` 里，不影响 `tsc` / `vite build` / 发布产物。
