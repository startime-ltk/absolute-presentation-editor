# HANDOFF · S12

> 会话：s12-limits（补局限 + 收 UI 小毛病）
> 日期：2026-12-17
> 起点：v1.6（S1—S11，`tsc` / `vite build` 双 0 基线已确认）
> 终点：v1.7，A 段 4 条 + B 段 3 条全部落地
> `npx tsc --noEmit` / `npx vite build` 双 exit 0；CDP 真实鼠标键盘 **A 段 46 条 + B 段 13 条，全过 / 0 失败**，
> 回归 **35 + 34 + 40 条 + 逐像素 1 条** 全绿
> **没有执行任何 `git commit` / `git push`**，改动全部留在工作区。

---

## 1. 文件树

只动了任务书第 4 节允许的 9 个文件（`git status` 只有这些 + 未跟踪的 `TASK-S12.md`）：

```
src/model/ops.ts                           +84 行   tableScaledParts / tableScaleTo（唯一算法 + 精确求和）
src/components/canvas/useCanvasPointer.ts  +23 行   表格缩放提交走 tableScaledParts（其余类型仍 setBox）
src/components/NodeView.tsx                +36 行   visibleHandles：按 box×zoom 裁掉 n/s 或 e/w
src/components/inspector/TableSection.tsx  +43 行   guardSpans：有合并先 confirm，无合并不打扰
src/utils/crop.ts                          +40 行   originalSrcFor / forgetOriginalSrc（会话级原图缓存）
src/components/ImageCropDialog.tsx         +24 行   载入与预览都用缓存原图
src/components/inspector/ImageSection.tsx   +3 行   「换一张」后作废原图缓存
src/components/TopBar.tsx                   +4/-4    「导出 PDF」→「打印」+ title
src/styles.css                             +19/-4   B2 删除按钮常显、B3 顶栏 nowrap / overflow-x / 不收缩
```

**没动的**（冻结项）：`src/model/types.ts`、`src/export/*`、`src/store/docStore.ts`、`package.json`（零新增依赖）。

> `docStore.ts` 一个字没改：表格缩放的写入走的是**现成的 `updateNode(id, { box, colWidths, rowHeights })`**
> （`NodePatch` 本来就带这三个字段，一次调用 = 一步撤销）。见第 3 节第 3 条。

测试脚本在 `temp/s12/`（`patch-a1..b.mjs` 是改动脚本，`verify-a1..a4 / verify-b.mjs` 是验收脚本），
按约定不清理。

---

## 2. 自检输出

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
✓ 85 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-C0ZVaJ4t.css                             15.00 kB │ gzip:  3.40 kB
dist/assets/index-DxqbVajP.js                             256.80 kB │ gzip: 84.37 kB
✓ built in 444ms

build exit=0
```

### 2.3 A 段验收（逐条做完逐条验，`vite build` + `vite preview --port 4173`）

**A1 表格缩放同步（`node temp/s12/verify-a1.mjs`，14 条）**

```
  PASS  A1-0 初始：box 360×120，列 120/120/120，行 40/40/40
  PASS  A1-0 表格被选中、有 se 手柄
  PASS  A1-1 放大一倍：box ≈ 720×240
  PASS  A1-1 列宽每项约翻倍（≈240）
  PASS  A1-1 行高每项约翻倍（≈80）
  PASS  A1-1 不变量：sum(colWidths) = box.w，sum(rowHeights) = box.h（没有右下空白）
  PASS  A1-1 松手不跳：拖动中的预览盒 = 落库的盒
  PASS  A1-2 宽度变成 840，高度不变
  PASS  A1-2 rowHeights 完全没变
  PASS  A1-2 列宽按新的宽等比缩放（每项 ≈280）
  PASS  A1-3 缩到极小：每项列宽 / 行高都 ≥ 1
  PASS  A1-3 盒子仍在合法范围（宽高 ≥ 1）
  PASS  A1-3 全程零异常
  PASS  A1-4 一步撤销：盒子与列宽行高一起回到 A1-2 之后的状态
```

**A2 增删行列遇合并先确认（`verify-a2.mjs`，12 条）**

```
  PASS  A2-0 合并成功（1 个合并格、DOM 剩 6 格）
  PASS  A2-1 弹出确认框（confirm 被调用 1 次）
  PASS  A2-1 提示文案说明会拆开几个合并、以及「确定继续吗」
  PASS  A2-2 点「取消」→ 行数不变、合并仍在
  PASS  A2-3 行数 3 → 4、合并被拆开（spans = 0）、DOM 12 格
  PASS  A2-3 确认框只弹一次
  PASS  A2-4 没有合并时不弹框（confirm 调用 0 次）
  PASS  A2-4 加行照常执行（4 → 5 行）
  PASS  「删行」在没有合并时直接执行、不弹框
  PASS  「加列」在没有合并时直接执行、不弹框
  PASS  「删列」在没有合并时直接执行、不弹框
  PASS  全程零异常 / 零 console.error
```

**A3 手柄按屏幕尺寸裁剪（`verify-a3.mjs`，8 条）**

```
  PASS  A3-1 24px 高的线条：不渲染 n / s 手柄
  PASS  A3-1 剩余 6 个手柄（四角 + e / w）
  PASS  A3-2 缩放到 200%
  PASS  A3-2 同一个 24px 线条在 200% 下（屏幕上 48px）恢复 8 个手柄
  PASS  A3-3 320×200 的图形：8 个手柄齐全
  PASS  A3 宽 20px（屏幕 20px < 28）→ 不渲染 e / w，保留四角 + n / s
  PASS  A3 宽高都 20px → 只剩四个角
  PASS  全程零异常 / 零 console.error
```

**A4 重复裁剪基于原图（`verify-a4.mjs`，12 条）**

```
  PASS  图片已插入
  PASS  第一次打开：源图 = 400 × 300（原图）
  PASS  第一次裁完 = 320×240
  PASS  A4-1 第二次打开时源图仍是 400 × 300（不是上一次裁完的 320×240）
  PASS  第二次裁完 = 200×100（基于原图再裁）
  PASS  两次裁剪的 src 不同
  PASS  A4-1 第三次打开时源图仍是最初的 400 × 300
  PASS  A4-1 第三次「不缩框直接确认」→ 又得到 400×300（没有越裁越小、没有二次压缩累积）
  PASS  刷新前：当前图片已是 200×100
  PASS  刷新后文档还在（src 是最后一次裁剪的结果）
  PASS  A4-2 刷新后第一次打开：源图 = 当前 src 的尺寸（200×100，说明缓存已随刷新清空）
  PASS  全程零异常 / 零 console.error
```

> A4-2 特意先把当前图裁成 200×100 再刷新 —— 否则「400×300 前后一样」测不出缓存是否清空。

### 2.4 B 段验收（`verify-b.mjs`，13 条）

```
  PASS  B1-1 顶栏按钮里有「打印」
  PASS  B1-1 顶栏不再有「导出 PDF」
  PASS  B1-1 title 说明「在对话框里选另存为 PDF」
  PASS  B1-2 点「打印」仍然走打印路径（离屏打印 iframe 出现）
  PASS  B1-2 打印 iframe 是离屏的、内容是一整份文档
  PASS  B2-2 单页文档不渲染删除按钮
  PASS  B2-1 有删除按钮时它不是完全透明（opacity = 0.45）
  PASS  B2-1 悬停缩略图时变成完全不透明（1）
  PASS  B3-1 顶栏 overflow-x: auto + nowrap
  PASS  B3-1 900px 下内容确实溢出（可以横向滚动）
  PASS  B3-1 没有按钮被压窄（scrollWidth ≤ 实际宽度）
  PASS  B3-1 标题优先收缩 + 省略号
  PASS  全程零异常 / 零 console.error
```

B1-2 的判据说明：S10 的打印是「离屏 iframe + 子窗口 `print()`」，顶层 `window.print` 根本不会被调用，
所以断言「离屏 iframe `[data-ape-print-frame]` 出现且 `left < 0`」才是真的走了打印路径。

### 2.5 回归（R2—R6）

```
temp/s8/regress.mjs     --- 结果：PASS 35 / FAIL 0 ---   拖拽 / 框选 / 双击进编辑 / 手柄缩放 / 撤销重做 / 多页 / 导出 + file:// 零外部请求
temp/s8/merge.mjs       --- 结果：PASS 34 / FAIL 0 ---   合并单元格全链路（含「合并后加行」，S12 起会先 confirm，测试里给了替身）
temp/s11/verify.mjs     --- 结果：PASS 40 / FAIL 0 ---   图片裁剪全链路（两条断言按 A4 新语义改写，见第 3 节第 8 条）
temp/s8/b10-compare.mjs PASS  B10 非合并表格与改造前逐像素一致（PNG 字节完全相同）
```

---

## 3. 我做的假设

**A1 表格缩放**

1. 比例分母用 **`sum(colWidths)`**，不是 `box.w`。两者正常相等；历史文档里若已漂移（旧 BACKLOG T6），
   用数组自身之和当分母能让缩放**收敛**而不是把误差放大。
2. 逐项保留 2 位小数，**最后一项用「总额 − 前面各项之和」反算**，于是 `sum === box.w` 精确成立
   （误差只剩 2 位小数舍入）。这一条是「没有右下空白」的保证。
3. 每项下限 1。极端情况（`box.w < 列数`，比如 3 列共 1px）时三项都是 1、`sum > box.w`，
   渲染层 `overflow: hidden` + 既有的按内容盒收缩逻辑会裁掉，不会撑破节点 —— 与 A1-3「每项 ≥ 1」的验收一致。
4. **预览盒与提交盒是同一个对象**：拖动时 `drag.box` 就是预览，提交时把它交给 `tableScaledParts`
   算数组，`parts.box` 是 `normalizeBox(drag.box)`（幂等，值不变）。所以不存在「松手跳一下」。
   验收里专门量了「最后一步的预览盒 == 落库的盒」。
5. 拖动过程中的**表格内容**仍按旧列宽渲染（行/列轨道要到提交后才变）——这是既有行为，
   本轮只保证「盒子不跳」。没有在拖拽中实时重建 colWidths（那会让 pointermove 也写模型）。
6. 表格缩放的写入没有新增 store action：走现成的 `updateNode(id, { box, colWidths, rowHeights })`，
   一次调用 = 一步撤销。`tableScaleTo` 仍然实现了并在模型层可用（测试与将来直接用），
   两者共用 `tableScaledParts`，不存在第二套算法。

**A2 增删行列确认**

7. 只统计「主格」（`rowspan/colspan > 1`）的个数，文案是「这张表里有 N 个合并单元格，继续会先把它们全部拆开。确定继续吗？」。
   一个 2×2 合并算 **1 个**（它就是一格）。
8. 四个按钮（加行 / 删行 / 加列 / 删列）都过同一道闸；**没有合并时直接执行、一行 confirm 都不弹**。
   不做「智能保留合并」（新功能，明确范围外）。

**A3 手柄**

9. 门槛常量 `HANDLE_MIN_SCREEN = 28`（屏幕像素）。判据是 `box.w * zoom` / `box.h * zoom`：
   屏幕高度 < 28 去 n/s，屏幕宽度 < 28 去 e/w，两个都小只剩四角。四角永不裁剪。
10. `box` 取的是**当前渲染盒**（缩放拖拽期间是预览盒 `override`），所以拖到手柄时手柄跟手。
11. 旋转点（顶部小圆）不参与裁剪，仍然常显。

**A4 原图缓存**

12. 缓存键是 **节点 id**，值是**最初那张 src**。第一次打开裁剪对话框时写入，之后只读不写；
    确认裁剪**不回写缓存**（这是「不累积」的关键）。
13. **不做持久化**：刷新页面后 Map 为空，第一次裁剪从当前 src 开始。所以
    「同会话内反复裁剪无累积损失，跨刷新仍有」——这一点已写进 `PROGRESS.md` 的已知限制。
14. 「换一张」必须**作废缓存**（`forgetOriginalSrc`），否则换图后裁剪会拿上一张图当原图 —— 这是个真实 bug，已处理。
15. 裁剪对话框的预览显示的是**缓存原图**（不是当前已裁过的图），框也从整张原图开始 ——
    与「每次都从原图重来」一致。老用户可能觉得「咦怎么又变回原图了」，这是这条设计的必然表现。
16. 节点删除后缓存条目会留成孤儿（最多几十 KB 的字符串引用），会话结束即释放；没有做 LRU / 清理钩子。

**B 段**

17. B1 只改文案与 title，行为、禁用条件（打印中 / 导出中）都没动。
18. B2 用 `opacity: .45`，悬停与 `:focus-visible` 仍到 1；单页时按钮**不渲染**这条保持原样。
19. B3 只做「不挤压 + 可横向滚动」：`.ape-topbar` 加 `overflow-x: auto` + `flex-wrap: nowrap`，
    `.tb-btn` / `.tb-group` / `.tb-sep` / `.tb-zoom` / `.tb-menu-wrap` 全部 `flex: 0 0 auto`，
    `.tb-title` 改 `flex: 0 1 auto; min-width: 0`（已有 `text-overflow: ellipsis`）。**不做折叠菜单**（Lead 已定）。
20. 顶栏加了 `overflow-y: hidden`：横向滚动条在 44px 高的条里出现时不挤压按钮高度。

---

## 4. 我明确没做的

1. **没做「智能保留合并」**（增删行列时按位置调整 span）：复杂度高，任务书明确本轮不做。
2. **没做撤销历史持久化**：Lead 已决定不做（文档 + 历史会超 localStorage 配额，刷新后内容本身还在）。
3. **没做顶栏折叠 / 汉堡菜单**：Lead 已定，只做横向滚动。
4. **没做「导入时记住原图」**：A4 的缓存只在会话内存里；想让跨刷新也不累积，就得把原图存进文档
   （会显著增大体积、且要改 `types.ts`），不做。
5. **没在拖拽过程中实时重建表格列宽行高**：预览只保证盒子一致，内容在松手后按新列宽重排。
6. **没给手柄加「极扁节点优先保角」以外的策略**（例如把 n/s 挪到外面）：只按屏幕尺寸裁，不做位移。
7. **没做裁剪对话框的「恢复原图」按钮**：A4 只保证再次打开时从原图开始，没有额外的「撤销裁剪」入口。
8. **改了两条 S11 的旧断言**（不是代码）：A4 让「第二次裁剪的初始框」从「上一次裁完的尺寸」变成
   「缓存原图尺寸」，第 13 条的期望值随之改写；同时把「不糊」的判据从「采样离散度 < 40」换成
   「每个采样点都落在四象限纯色邻域内」—— 多色图上离散度必然很大，原判据是误判源。
9. **没碰导出**：`src/export/*` 一个字没动，B1 只是按钮文案。
10. **没有为 `tableScaleTo` 新增 docStore action**：用现成的 `updateNode` 一次提交（见第 3 节第 6 条）。

### 复核用的命令

```bash
npx tsc --noEmit
npx vite build
npx vite preview --port 4173 --strictPort --host 127.0.0.1
# 另一个窗口：全新 profile 起 headless Edge（profile 放 %TEMP%，见坑 19）
#   msedge --headless=new --remote-debugging-port=9473 --user-data-dir=%TEMP%\ape-s12-xxx about:blank

node temp/s12/verify-a1.mjs 9473 http://127.0.0.1:4173/                        # A1 14 条
node temp/s12/verify-a2.mjs 9473 http://127.0.0.1:4173/                        # A2 12 条
node temp/s12/verify-a3.mjs 9473 http://127.0.0.1:4173/                        # A3 8 条
node temp/s12/verify-a4.mjs 9473 http://127.0.0.1:4173/ temp/s11/quad.png      # A4 12 条
node temp/s12/verify-b.mjs  9473 http://127.0.0.1:4173/                        # B 13 条

node temp/s8/regress.mjs    9473 http://127.0.0.1:4173/                        # 回归 35 条
node temp/s8/merge.mjs      9473 http://127.0.0.1:4173/                        # 合并回归 34 条
node temp/s11/verify.mjs    9473 http://127.0.0.1:4173/ temp/s11/quad.png      # 裁剪回归 40 条
node temp/s8/b10-compare.mjs 9473 http://127.0.0.1:4173/ temp/s8/b10-baseline.txt
```
