# HANDOFF · S7

> 会话：s7-polish（打磨包）
> 日期：2026-12-16
> 起点：v1.1（S1—S6 + 字体嵌入，`tsc` / `vite build` 双 0 基线已确认）
> 终点：v1.2，四项全部落地，`npx tsc --noEmit` 与 `npx vite build` 双 exit 0，CDP 真实鼠标键盘 **72 条断言全过 / 0 失败**

---

## 1. 文件树

只动了任务书第 6 节允许的 7 个文件（`git status` 只有这 7 个 M + 一个未跟踪的 `TASK-S7.md`）：

```
src/components/Canvas.tsx       +226 行  缩放分支（ResizeDrag）、resizeBox 纯函数、命中优先级
src/components/NodeView.tsx     +86 行   手柄加 data-handle + pointerEvents:auto、组合不渲染手柄、override 盒
src/components/Thumbnails.tsx   +165 行  pointer 拖拽重排 + 插入指示线 + 「点/拖」判定
src/components/TopBar.tsx       +84 行   顶栏标题原地编辑
src/model/ops.ts                +25 行   moveSlide 纯函数
src/store/docStore.ts           +28 行   moveSlide / setTitle 两个 action（都走 applyDoc）
src/styles.css                  +60 行   .ape-handle / .thumb-drop-line / .tb-title-input / 标签不折行
```

改动要点：

- `Canvas.tsx`
  - 新增 `ResizeDrag`（第三种拖拽态）与 `resizeBox(start, handle, dx, dy, shift, alt)` 纯函数（无 DOM、无 store）。
  - `handlePointerDown` 第一件事就是 `target.closest('[data-handle]')`，命中即进缩放分支并 **return**（否则缩放会顺带触发一次移动）。命中优先级：**手柄 > 节点 > 画布**。
  - 缩放与移动共用同一条懒捕获规则：`pointerdown` 里**绝不** `setPointerCapture`，`pointermove` 超过 3 个屏幕像素才捕获。
  - 预览盒存在 `dragRef.current.box`，`pointermove` 只改它 + `bump()`；`pointerup` 才 `setBox(id, box)` 一次，且**只有真的变了才提交**（点一下手柄不拖不会白占一步撤销）。
- `NodeView.tsx`
  - `SelectionFrame` 新增 `showHandles`；手柄从「纯装饰」变成 14 屏幕像素的透明命中区（可视方块仍是原来的 8px，样式没变），外层带 `data-handle="nw"` 这类属性，内层 `.ape-handle-dot` 才是画出来的方块。
  - 组合节点 `showHandles={false}`：不渲染手柄（选中环与旋转杆保留）。
  - `NodeViewProps` 新增可选 `override?: Box | null`，供画布传缩放预览盒。
- `Thumbnails.tsx`：整文件重写交互层（`ThumbNode` 渲染逻辑逐字保留）。pointerdown 只记录起点，越过 4px 才升级成拖拽并捕获指针；`pointerup` 决定「切页」还是「重排」；指示线是 `position: fixed` 的 2px 强调色横线（不参与布局，不会把缩略图挤动）。
- `ops.ts`：`moveSlide(doc, slideId, toIndex)`，`toIndex` 是**移动完成后**的下标；不论 id 不存在、下标越界、还是位置没变，一律原样返回入参（引用不变）。
- `docStore.ts`：`moveSlide` / `setTitle` 都走 `applyDoc()`，因此天然进撤销栈、天然落盘。
- `styles.css`：手柄指针与悬停、拖拽半透明、插入指示线、标题输入框；`.field-label` 加 `white-space: nowrap`、`.field-row .field-label` 从 30px 加宽到 36px。

**没有动的**（任务书冻结项）：`src/model/types.ts`、`src/model/serialize.ts`、`src/export/*`、`package.json`。零新增依赖。

测试脚本与中间产物都在 `temp/s7/`（`e2e.mjs`、`export-check.mjs`、`smoke.mjs`、`zoom-check.mjs`、`patch.mjs`），按约定不清理。

---

## 2. 自检输出（tsc / build / 真实交互自测）

### 2.1 `npx tsc --noEmit`

```
$ npx tsc --noEmit
（无输出）
tsc exit=0
```

### 2.2 `npx vite build`

```
$ npx vite build
vite v5.4.21 building for production...
transforming...
✓ 67 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-7t8hLP0S.css                             11.20 kB │ gzip:  2.67 kB
dist/assets/index-D-jSVMl-.js                             230.29 kB │ gzip: 74.28 kB
✓ built in 470ms

build exit=0
```

`index-*.js` 仍是 230.29 kB（与 v1.1 的 225 KB 同量级，增量来自缩放分支，字体没有进 bundle）。

### 2.3 真实鼠标键盘验收（CDP，headless Edge，`vite preview` 起的**生产构建**）

命令（端口 9451 是全新 profile，避免坑 7 的缓存）：

```
msedge --headless=new --remote-debugging-port=9451 --user-data-dir=%TEMP%\ape-s7-profile-final ...
node temp\s7\e2e.mjs 9451 http://127.0.0.1:4173/
```

结果 `PASS 45 / FAIL 0`，逐条对应任务书第 8 节：

```
=== P1 · 手柄拖拽缩放 ===
  PASS  P1-0 选中矩形后出现 8 个手柄
  PASS  P1-0 矩形初始盒 = 320×200 @ (480,260)
  PASS  P1-1 手柄命中区 ≥ 12px（好抓）
  PASS  P1-1 拖 se +100/+100 → 宽高各 +100，左上角不动
  PASS  P1-2 拖 nw +50/+50 → 左上角移动、右下角不动
  PASS  P1-6 拖动中 / 松手后节点位置都没有平移（x、y 不变）
  PASS  P1-6 拖 e +60 → 只有宽 +60
  PASS  P1-3 Shift 拖角：宽度确实变了（不只是原样不动）
  PASS  P1-3 Shift 拖角：宽高比误差 < 2%
  PASS  P1-4 Alt 拖 se +40/+40 → 宽高各 +40
  PASS  P1-4 Alt：中心点不动（±0.6px）
  PASS  P1-5 Ctrl+Z 一步回到上一次拖拽之前（不是回到更早）
  PASS  P1-4 点手柄不拖 → 盒子不变
  PASS  P1-4 手柄点击没有多占一步撤销（Ctrl+Z 退回的是上一次真拖拽之前 = 拖 e 后的盒子）
  PASS  P1-6 拖过对边：宽高夹在 1px（不出现负宽高）
  PASS  P1-7 插入文本后直接进入编辑态
    第 1 次双击文本节点 → 进编辑=true
    第 2 次双击文本节点 → 进编辑=true
    第 3 次双击文本节点 → 进编辑=true
  PASS  P1-7 连续三次双击文本节点都能进编辑（坑 1 未复发）
  PASS  P1-7 刚拖过手柄之后，双击文本仍能进编辑
  PASS  P1-8 多选时两个被选节点各自有 8 个手柄
  PASS  P1-8 选中组合：不渲染任何手柄

=== P2 · 多页排序 ===
  PASS  P2-0 三页就绪（页1:1 节点 / 页2:0 / 页3:1）
  PASS  P2-0 当前页是第 3 页
  PASS  P2-0 缩略图 3 张可见
  PASS  P2-2 拖动中出现插入指示线
  PASS  P2-2 被拖的那页有「正在拖」的视觉状态
  PASS  P2-1 第 1 页拖到末尾 → 顺序变成 2,3,1
  PASS  P2-3 内容跟着走（节点数按 2,3,1 的顺序整体重排）
  PASS  P2-5 拖拽没有触发切页（当前仍是原来那页，只是下标变成 1）
  PASS  P2-4 Ctrl+Z 顺序回退
  PASS  P2-4 回退后内容也回来了（节点数顺序复原）
  PASS  P2-5 点缩略图正常切页（当前页 = 第 2 页）
  PASS  P2-5 点击没有触发重排（页面数仍是 3）
  PASS  P2-5 点击后顺序没变

=== P3 · 改文档标题 ===
  PASS  P3-1 点顶栏标题 → 原地变成 input（不弹窗、不换页）
  PASS  P3-1 进入编辑即全选（直接打字就替换）
  PASS  P3-2 回车提交 → 标题变成「测试文档」
  PASS  P3-2 提交后输入框收起
  PASS  P3-4 导出文件名含新标题（ape-测试文档-*.html）
  PASS  P3-3/14 Ctrl+Z 标题回退到「未命名演示文稿」
  PASS  （附带）Ctrl+Shift+Z 能把标题重做回来
  PASS  P3-2 Esc 取消 → 标题保持「测试文档」
  PASS  P3-5 刷新后标题仍是「测试文档」
  PASS  P2-3/15 刷新后页面顺序也保留（逐页点数与刷新前一致）

=== P4 · 属性面板标签换行 ===
  PASS  P4-16 「边框色」单行显示（高 < 16px，white-space: nowrap）
  PASS  P4-16 「边框粗」单行显示（高 < 16px）

--- 结果：PASS 45 / FAIL 0 ---
```

`P1-7` 那条是本轮的回归重点：**先拖三次手柄、再双击文本，仍能进编辑**（坑 1 未复发）；另外单独验证了「连续三次双击」不退化（坑 2 未复发）。

### 2.4 导出产物回归（验收第 18 条，13 + 1 条）

真的点「导出」落一个文件、真的用 `file://` 打开产物：

```
  PASS  导出前标题已是「测试文档」
  PASS  点「导出」真的落地了一个 .html
  PASS  P3-4 导出文件名含新标题（ape-测试文档-*.html）
  PASS  产物体积 > 3MB（字体仍然内嵌）
  PASS  产物里有两段 @font-face
  PASS  产物里零 http(s) 外链
  PASS  产物 <title> 用新标题
  PASS  产物在 file:// 下零外部请求
  PASS  产物在 file:// 下零异常
  PASS  产物在 file:// 下零 console error
  PASS  产物打开后 document.title = 测试文档
  PASS  产物里页数与文档一致（1 页）
  PASS  放映页码 HUD 正常（1 / 1）
  PASS  缺字提示条不弹（内嵌字体已就绪）

--- 结果：PASS 14 / FAIL 0 ---
```

### 2.5 补充自检（任务书没要求，但属于「本轮会撞上」的地方）

**缩放换算（`temp/s7/zoom-check.mjs`，7 条全过）**

```
  PASS  缩放到 50%
  PASS  50% 下手柄命中区仍是约 14 屏幕像素（按 1/zoom 反算）
  PASS  50% 下拖 100 屏幕像素 → 文档尺寸 +200
  PASS  缩放到 200%
  PASS  200% 下 nw 手柄仍在视口内、可命中
  PASS  200% 下拖 100 屏幕像素 → 位移与尺寸各变化 50（除以 zoom）
  PASS  非 100% 缩放下全程零异常
```

**表格 / 文本缩放冒烟（`temp/s7/smoke.mjs`，6 条全过）**

```
  PASS  表格可缩放（se +60/+30）
  PASS  表格缩放后 9 个格子还在（结构没被破坏）
  PASS  P1·表格：只改 box，colWidths / rowHeights 保持原值（本轮范围外的已知表现）
  PASS  文本节点可缩放（宽度变小、高度变大）
  PASS  全程零未捕获异常
  PASS  全程零 console error
```

另用截图目检了手柄外观：仍是原来的白底 + 强调色描边小方块，位置与旋转点不变（截图：`%TEMP%\ape-s7-smoke.png`）。

合计 **72 条断言 / 0 失败**。

---

## 3. 我做的假设（实现细节自己决定的都记在这里）

**P1 手柄缩放**

1. `Shift` **只对角手柄**生效（任务书 P1-2 的措辞就是「拖角手柄时」）。边手柄拖拽时按 Shift 不锁比例，保持单轴行为。
2. `Alt` 对**任意**手柄生效（P1-3 写的是「拖任意手柄」）：把宽/高的变化量对半分到两侧，中心点不动。`Shift+Alt` 同时按时，先锁比例、再以中心回写两侧。
3. 等比时以「比例变化更大的那个轴」为准推另一个轴（`|Δw|/w0` 与 `|Δh|/h0` 比较），不是简单地取 `max` 像素数。
4. 手柄可视尺寸仍是 `8/zoom`，但**命中区放大到 14 屏幕像素**（`HANDLE_HIT = 14`）——8px 的方块用鼠标抓太苛刻，放大命中区不改变任何视觉。悬停时内层方块填充强调色，作为「这里能拖」的提示。
5. **锁定节点（`locked: true`）不可缩放**。项目里 `locked` 只被用来表示「不可位移」，我按同样的语义处理：拖它的手柄不产生任何行为。
6. 缩放开始时若正处于文本编辑态，先 `stopEdit()` 退出编辑（编辑层的位置/尺寸读的是 `node.box`，不会跟着 `override` 预览盒走；不退出会出现编辑层与预览脱节）。
7. 缩放结果保留 **2 位小数**（`round2`）。模型允许浮点，属性面板只显示整数，留 2 位既不丢精度也不让浮点尾巴进模型。
8. 拖过对边时**先自己夹一次**：把正在移动的那条边停在 `1px` 处（`MIN_BOX = 1`，与 `ops.normalizeBox` 同一个下限）。这样手柄不会跑到光标另一侧，视觉上不会「从指针底下逃走」。
9. **多选时每个被选节点各自有 8 个手柄，拖谁只改谁**，不做「整体等比缩放」（本轮没有这个需求，实现整体缩放会引入新的选区语义）。
10. 组合**不渲染**手柄（任务书 2.5 的推荐做法），但保留选中环与顶部旋转杆——旋转点「只画不实现」的现状没变。
11. 表格缩放**只改 `box`**，不同步 `colWidths` / `rowHeights`（任务书明确本轮不做）。渲染层仍按数组铺格，所以把表格拉大后右下角会出现空白、拉小会裁切——这是已知表现，写进 `PROGRESS.md` 的已知限制。
12. 线条缩放只改 `box`，`x1/y1/x2/y2` 是相对坐标所以不动；视觉长度会随 box 变化，按任务书「可接受，不做特殊处理」。

**P2 多页排序**

13. 拖拽阈值 **4 屏幕像素**（任务书建议值）；未越阈值一律按「点击切页」处理。
14. 插入点判定：以每个缩略图的**垂直中线**为界，光标在某页中线之上就插到它之前；越到最后一页中线之下就插到末尾。
15. `moveSlide` 的 `toIndex` 是**最终下标**；界面层把「插到第几个之前」换算成最终下标时做了 `insertAt > from ? insertAt - 1 : insertAt`。
16. 缩略图的切页从 `onClick` 改成 `pointerup` 驱动，并且**彻底删掉了 `onClick`**（留着会双触发 / 拖完误切页）。
17. 指示线用 `position: fixed` 画在视口坐标系里，不参与 `.thumbs-list` 的布局（塞进流里会把缩略图挤动，导致中线判定抖动）。
18. 重排**不改当前页**：`currentSlideId` 原样保留，只改顺序（「在看第几页」是视图状态，不该被排序顺手改掉）。
19. 拖拽期间被拖的那页 `opacity: 0.45`；没有做「拖到栏外自动滚动」。

**P3 改标题**

20. 空标题（或全空白）视为**取消**，不写入——宁可保持原名，也不要留下没有名字的文档。
21. 提交时 `trim()`；与当前标题相同时不进撤销栈（`applyDoc` 里 doc 引用没变就返回）。
22. 标题改动**不与任何操作合并**（`setTitle` 不带 mergeKey），一次改名 = 一步撤销。
23. 进入编辑用 `click`（不是 `pointerdown`），所以不存在坑 5 那种「同一个 mousedown 的默认动作把焦点夺走」的问题，`focus()` 一次就够；进入时全选，直接打字即替换。
24. `Esc` 取消用 `skipTitleCommit` 标记挡掉随后可能补上来的 `blur`，避免「取消完又被提交」。
25. 顶栏标题在只读态加了 `cursor: text` 与 `title="…（点击可改名）"` 的提示。

**P4 标签换行**

26. 选的是**「不折行 + 加宽」**这一种修法（另一种是缩短文案成「边框」「粗细」），所以面板上仍然是「边框色」「边框粗」原文案。`30px → 36px`（10.5px × 3 ≈ 31.5px 放不下）+ `white-space: nowrap`。

**工程与验证**

27. 改源码没有用 `edit` / `write` 直接覆盖（这台机器 F: 盘上会 `ReplaceFileW EIO (Win32 32)`，PROGRESS 坑 16）：做法是先用 `write` 把「锚点片段 / 替换片段」写成独立 UTF-8 文件，再用 `temp/s7/patch.mjs` 让 Node 直接覆盖写入，并且校验锚点唯一命中、写入后不含 U+FFFD。新文件（`Thumbnails.tsx`）用 `Copy-Item -Force` 安装。
28. 自动化验证的浏览器 profile 放在 `%TEMP%`，**不放在项目目录里**（否则 vite 的文件监听会 EBUSY 崩掉，见 PROGRESS 新坑 19）。

---

## 4. 我明确没做的

按任务书范围外，或我判断本轮不该夹带：

1. **旋转**：旋转点仍然只画不实现（P1-7 明确要求）。
2. **表格 `colWidths` / `rowHeights` 同步缩放、拖拽调列宽**：本轮只改 `box`；拉大表格会出现右下空白、缩小会裁切。要修得先定「列宽是比例还是像素」的语义。
3. **多选整体缩放**：多选时只能逐个节点拖手柄，没有「整组等比」。
4. **键盘缩放**：方向键仍然只做位移（1px / Shift 10px），没有 `Ctrl+方向键` 改尺寸。
5. **手柄在极扁节点上的可用性优化**：节点高度 < 28px 时，上下两个手柄的命中区会互相挤压，可拖动区域变窄；宽度/高度被拖到 1px 的极端情况下用鼠标基本挪不动（要挪请用方向键）。没有为此改命中区策略（会让另一头的抓取变差）。
6. **重叠节点的手柄可达性**：手柄画在节点自身内部，若上层节点压住下层节点的角，下层的手柄点不到。没有把选中框提到独立浮层（那会改变现有层级与命中语义，属于结构调整）。
7. **缩略图拖拽时的自动滚动**：页数多到需要滚动时，拖到栏顶部/底部不会自动滚，需要先滚动再拖。
8. **拖拽中的光标切换**：拖动过程中指针移出手柄后，光标会回落到默认箭头（没有全局 `cursor: nwse-resize`）。功能不受影响，只是少了点提示。
9. **触摸 / 触控笔实测**：只验了鼠标指针。触摸走的是同一套 pointer 分支（`touchAction: none` 也加了），但没有真机或触摸事件实测。
10. **导出在真实 Safari / macOS 上的复验**：只在本机 Edge（Chromium）验了 `file://` 零外部请求。`export/*` 本轮一个字没动。
11. **新坑之外的历史欠账**：`isTypingTarget` 双副本（BACKLOG T1）、`Canvas.tsx` 继续变长（T2，已从 650 行到 870 行）都没动——T2 建议在下一次动 `Inspector` 之前一起拆。

复核用的命令（源码里没有任何隐藏开关）：

```bash
npx tsc --noEmit
npx vite build
npx vite preview --port 4173 --strictPort --host 127.0.0.1
# 另一个窗口：全新 profile 起 Edge，然后
node temp/s7/e2e.mjs 9451 http://127.0.0.1:4173/          # 45 条主验收
node temp/s7/export-check.mjs 9451 http://127.0.0.1:4173/ %TEMP%\ape-s7-dl   # 14 条导出回归
node temp/s7/zoom-check.mjs 9451 http://127.0.0.1:4173/   # 7 条缩放换算
node temp/s7/smoke.mjs 9451 http://127.0.0.1:4173/        # 6 条表格/文本冒烟
```
