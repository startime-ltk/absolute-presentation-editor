# HANDOFF · S9（对齐吸附 + 模板）

> 会话：`s9-snap`
> 日期：2026-12-16
> 起点：v1.3（S1—S8，`tsc` / `vite build` 双 0 基线已确认）
> 终点：**v1.4**，P1（智能吸附 + 参考线）与 P2（三个内置模板）全部落地
> `npx tsc --noEmit` / `npx vite build` 双 exit 0；模型层 **57 条断言**、CDP 真实鼠标键盘 **83 条断言**，**0 失败**
> **没有执行任何 `git commit` / `git push`**，改动全部留在工作区；**零新增依赖**；`src/model/types.ts` 一个字没动

---

## 1. 文件树与改动量

### 1.1 新建（任务书第 4 节允许的三个）

| 文件 | 行数 | 说明 |
|---|---|---|
| `src/model/snap.ts` | 202 | **吸附纯函数**：`computeSnap()` + `Guide` / `SnapResult`。不 import react、不碰 DOM、不读 store |
| `src/model/templates.ts` | 202 | **三个模板**：`TEMPLATES` / `findTemplate` / `TemplateDefinition`。纯函数，颜色全走 `@` 主题引用 |
| `src/components/TopBarTemplates.tsx` | 80 | 顶栏「模板」按钮 + 下拉面板（点外面 / Esc 关闭，选中即套用并自动关闭） |

### 1.2 修改（六份，全部在允许清单内）

| 文件 | 前 | 后 | 改了什么 |
|---|---|---|---|
| `src/components/canvas/useCanvasPointer.ts` | 473 | 562 | 接入 `computeSnap`（阈值 `4 / zoom`、`Alt` 传 0 阈值关吸附、`Shift` 锁轴不吸）；`MoveDrag` 记住 `startBox` + `others`；新增 `guides` 对外状态；`bboxOfBoxes()`；**双击进编辑分支加 `event.preventDefault()`（见第 4 节第 1 条）** |
| `src/components/Canvas.tsx` | 244 | 279 | 新增参考线层：强调色虚线，粗细 / 虚线节奏按 `1/zoom` 反算，`data-snap-guide` 便于验收 |
| `src/components/TopBar.tsx` | 448 | 454 | 插入 `<TopBarTemplates />`（3 行 jsx + 1 行 import） |
| `src/model/ops.ts` | 930 | 967 | 新增 `setSlideNodes(slide, nodes)`：整页替换节点 + 三道守卫 |
| `src/store/docStore.ts` | 517 | 532 | 新增 `applyTemplate(id)`：`applySlide → setSlideNodes → applyDoc`，一步撤销 |
| `src/styles.css` | 557 | 591 | `.tb-menu-wrap` / `.tb-menu` / `.tb-menu-item` / `.tb-menu-name` / `.tb-menu-hint` |

**未改动（冻结项）**：`model/types.ts`、`model/serialize.ts`、`export/*`（模板产物直接复用既有渲染，无需改）、`package.json`（零新依赖）。

### 1.3 中间产物（`temp/s9/`，按约定不清理）

```
unit.mjs                  模型层 57 条断言（用 esbuild 把 snap/templates/ops 打成 ESM 再测源码）
e2e.mjs                   A1—A11 + B1—B6 + R2—R6，83 条断言的完整验收
e2e.log / unit.log / tsc.log / build.log    本轮原始输出
shots.mjs                 目检截图 + 「双击进编辑后输入落盘」自检
shot-snap.png             拖动中：参考线（100%），线宽 1px
shot-snap-200.png         拖动中：参考线（200%），线宽仍是 1 屏幕像素
shot-menu.png             模板面板展开（三个选项 + 描述）
shot-cover.png / shot-bullets.png / shot-two-col.png   三个模板的样子
export-cover.html         套用封面后导出的产物（B5 / R6 用 file:// 打开过）
patch-*.mjs / fix-dblclick.mjs / debug-in.mjs           源码改动脚本（F: 盘覆盖写限制的落地方式）
probe-*.mjs               排查坑 28 的四支探针（editor-life / press / realflow / dblclick）
backup/                   临时切回 HEAD 复测时用的六个文件备份
```

---

## 2. 自检输出（真实执行，原样贴出）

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
✓ 82 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-DcuC2VMz.css                             11.94 kB │ gzip:  2.78 kB
dist/assets/index-CwKlza54.js                             243.85 kB │ gzip: 79.42 kB
✓ built in 438ms

build exit=0
```

`index-*.js` 237.44 kB → **243.85 kB**（+6.4 kB：吸附 + 模板 + 面板）；CSS 11.25 → 11.94 kB。字体仍然没有进 bundle。

### 2.3 模型层断言（`node temp/s9/unit.mjs`，57 条 / 0 失败）

`snap.ts` / `templates.ts` / `ops.ts` 都是 TS，脚本先 `esbuild --bundle` 成 ESM 再 import ——
测的是**源码本身**，不加测试框架、不加依赖。

```
=== snap · 基本吸附 ===
  PASS  S1 差 3px（阈值 4）→ 吸到左边，dx=-3
  PASS  S1 只出一条竖参考线
  PASS  S1 参考线 kind=edge、at=200
  PASS  S1 竖线纵向覆盖两盒并集 100..430
  PASS  S2 差 10px（超阈值）→ 不吸附、无参考线
  PASS  S3 中线差 3px → 中线吸附 dx=-3
  PASS  S3 参考线 kind=center、at=300
  PASS  S4 靠近画布中线（差 2）→ 吸附到 640
  PASS  S4 参考线 kind=page，且贯穿整页高度
  PASS  S5 x/y 各自独立：同时吸左边与上边
  PASS  S5 两条参考线（一竖一横）
  PASS  S5 横线横向覆盖两盒并集 200..400（两者同宽）
  PASS  S5 横线并集取较宽的一侧：200..500
=== snap · 阈值与边界 ===
  PASS  S6 阈值 0（Alt / 无效）→ 完全不吸附
  PASS  S6 阈值负 / NaN → 同样不吸附
  PASS  S7 阈值 8（50% 缩放换算后）→ 差 7 也吸
  PASS  S7 阈值 2（200% 缩放换算后）→ 差 3 不吸
  PASS  S8 已经对齐（差 0）→ dx=0 但参考线仍出现
  PASS  S9 平局取先出现的：A 在前 → 吸到 200（dx=-3）
  PASS  S9 平局取先出现的：C 在前 → 吸到 206（dx=+3）
  PASS  S10 没有元素可吸时吸画布中线
=== snap · 性能分档（>500 走邻近粗筛，结果不许变） ===
  PASS  S11 600 个远处盒子在场时，结果与只给近邻完全一致
  PASS  S11 200 次吸附耗时 < 120ms（粗筛生效，不静默退化）
=== templates · 三个模板 ===
  PASS  T1 三个模板，顺序 cover / bullets / two-col
  PASS  T1 每个模板都有名字与一句描述
  PASS  T1 findTemplate 能按 id 命中，未知 id 返回 undefined
  PASS  T2 [cover] 节点 id 唯一
  PASS  T2 [cover] 盒子全部落在页内
  PASS  T2 [cover] 颜色一律是 @ 主题引用（没有写死 hex）
  PASS  T2 [cover] 没有 parentId（模板产出的都是顶层节点）
  PASS  T2 [bullets] 节点 id 唯一
  PASS  T2 [bullets] 盒子全部落在页内
  PASS  T2 [bullets] 颜色一律是 @ 主题引用（没有写死 hex）
  PASS  T2 [bullets] 没有 parentId（模板产出的都是顶层节点）
  PASS  T2 [two-col] 节点 id 唯一
  PASS  T2 [two-col] 盒子全部落在页内
  PASS  T2 [two-col] 颜色一律是 @ 主题引用（没有写死 hex）
  PASS  T2 [two-col] 没有 parentId（模板产出的都是顶层节点）
  PASS  T3 封面 = 标题 + 副标题 + 横线
  PASS  T3 封面标题 48px / 正文色
  PASS  T3 封面副标题 24px / 次要色
  PASS  T3 横线 2px 强调色、水平（y1 === y2）
  PASS  T4 要点页 = 标题 + 4 条要点 + 1 条竖线
  PASS  T4 标题 32px
  PASS  T4 四条要点都是 18px
  PASS  T4 竖参考线（x1 === x2）且用强调色
  PASS  T4 四条要点依次下移、互不重叠
  PASS  T5 两栏 = 标题 + 正文块 + 右侧矩形
  PASS  T5 右侧矩形完全在正文块右边
  PASS  T5 正文块多行（含换行）
  PASS  T6 两次 build 的 id 不同（不会和文档里已有节点撞车）
=== ops.setSlideNodes ===
  PASS  S12 setSlideNodes 换掉 nodes、保留页 id 与 bg
  PASS  S12 入参 slide 没被改（不可变）
  PASS  S12 内容相同时原样返回入参（不白进撤销栈）
  PASS  S12 id 重复 → 当场抛错（不把坏数据写进文档）
  PASS  S12 parentId 悬空 → 当场抛错
  PASS  S12 页背景不被模板改掉

--- 结果：PASS 57 / FAIL 0 ---
```

### 2.4 CDP 真实鼠标键盘验收（`node temp/s9/e2e.mjs`，83 条 / 0 失败）

环境：headless Edge + 全新 `--user-data-dir`（profile 放 `%TEMP%`）+ `npx vite preview --port 4173` 的**生产构建** + `Emulation.setDeviceMetricsOverride(1800×1000)`。

```
=== A1 / A6 / A7 · 边吸附、松手清参考线、一步撤销 ===
  PASS  A0 场景就位：B 在 (700,310)
  PASS  A1 拖动中出现 1 条竖参考线
  PASS  A1 参考线是边对齐（kind=edge）
  PASS  A1 参考线落在 400（A 的右边）
  PASS  A1 参考线纵向覆盖两盒并集 100..430
  PASS  A1 参考线粗细 = 1/zoom（100% 下 1px）
  PASS  A1 参考线是虚线（repeating-linear-gradient）
  PASS  A1 落点被吸到 400（原 403）
  PASS  A1 吸附只动 x，y 不变（310）
  PASS  A6 松手后参考线立刻消失
  PASS  A6 松手后停在吸附后的位置（400）
  PASS  A7 Ctrl+Z 一步回到拖动前（700）

=== A2 · 超阈值不吸附 ===
  PASS  A2 差 10px → 全程无参考线
  PASS  A2 没有被拽走（410）

=== A5 · 按住 Alt 临时关闭吸附 ===
  PASS  A5 Alt 拖动 → 无参考线
  PASS  A5 Alt 拖动 → 停在 403（没有吸）

=== A4 · 吸附到画布中线 ===
  PASS  A4 出现 1 条参考线且 kind=page
  PASS  A4 参考线在 640（画布中线）
  PASS  A4 画布参考线贯穿整页高度
  PASS  A4 落点：中心吸到 640（B.x = 540）

=== A3 · 中线对中线 ===
  PASS  A3 出现 1 条 kind=center 的参考线
  PASS  A3 参考线在 300（A 的中心线）
  PASS  A3 落点：B 中心吸到 300（B.x = 240）

=== A10 · 多选以整体包围盒吸附 ===
  PASS  A10 前置：两个对象同时选中（各 8 个手柄 = 16）
  PASS  A10 出现 1 条竖参考线（包围盒中线）
  PASS  A10 参考线落在 452（C 的中心线）
  PASS  A10 两个对象位移完全一致（都是 +2）
  PASS  A10 没有逐个节点各自吸附（A 的边 202 不在任何参考线上）
  PASS  A10 未选中的 C 不动

=== A11 · 拖手柄缩放不出参考线 ===
  PASS  A11 前置：选中 B 后出现 e 手柄
  PASS  A11 缩放全程无参考线
  PASS  A11 缩放结果没有被吸附（宽 103、右边 403）

=== A8 · 缩放到 50% 后阈值按 zoom 换算 ===
  PASS  A8 前置：缩放 50%
  PASS  A8 文档差 6（3 屏幕 px）→ 吸到 400
  PASS  A8 参考线粗细仍是 1 屏幕像素（1/zoom = 2 文档单位）
  PASS  A8 文档差 9（4.5 屏幕 px）→ 不吸（409）

=== A9 · 缩放到 200% 后阈值按 zoom 换算 ===
  PASS  A9 前置：缩放 200%
  PASS  A9 文档差 2（4 屏幕 px）→ 吸到 400
  PASS  A9 参考线粗细仍是 1 屏幕像素（1/zoom = 0.5 文档单位）
  PASS  A9 文档差 3（6 屏幕 px）→ 不吸（403）

=== B1 / B2 / B3 · 模板面板、套封面、一步撤销 ===
  PASS  B1 点「模板」弹出面板
  PASS  B1 三个选项：封面 / 要点页 / 两栏，各带一句描述
  PASS  B2 选完面板自动关闭
  PASS  B2 当前页出现 2 个文本 + 1 条线
  PASS  B2 大标题 48px
  PASS  B2 副标题 24px
  PASS  B2 落的文档是 3 个节点（替换而不是追加）
  PASS  B2 副标题颜色是 @muted 引用
  PASS  B2 横线是 2px 强调色引用
  PASS  B2 页 id 没变（替换内容不换页）
  PASS  B2 第 2 页没被碰
  PASS  B3 Ctrl+Z 一步回到套用前（1 个矩形、0 文本）

=== B4 · 要点页 ===
  PASS  B4 标题 + 4 条要点（5 个文本）
  PASS  B4 标题 32px、四条要点 18px
  PASS  B4 左侧竖参考线用强调色
  PASS  B4 画布上真的渲染出 5 文本 + 1 线

=== B5 / R6 · 套用模板后导出（产物 + file://） ===
  PASS  B5 导出真的产出了 HTML 字符串
  PASS  B5 产物里带模板文字
  PASS  R6 产物内嵌两段 @font-face（字体内嵌）
  PASS  R6 产物零 http(s) 外链
  PASS  R6 产物体积 > 3MB（字体在文件里）
  PASS  B5 产物能用 file:// 打开（target 存在）
  PASS  R6 产物 2 页都在
  PASS  B5 产物右下角页码是 1 / 2
  PASS  B5 产物能翻页（→ 后页码变 2 / 2，且只有一页是 active）
  PASS  B5 产物文字可选中（body user-select = text）
  PASS  R6 file:// 产物零外部请求
  PASS  R6 file:// 产物零异常 / 零 error

=== B6 · 模板颜色跟主题变（不是写死 hex） ===
  PASS  B6 标题用的是 @text 引用
  PASS  B6 换主题前标题是原正文色
  PASS  B6 换主题后标题跟着变绿（rgb(10,127,63)）
  PASS  B6 换主题后强调横线跟着变紫（rgb(138,43,226)）

=== R2 / R3 / R4 · 手柄缩放、拖手柄后双击进编辑、撤销重做 ===
  PASS  R2 前置：选中后出现 se 手柄
  PASS  R2 拖 se +100/+100 → 300×220、左上角不动
  PASS  R4 Ctrl+Z 撤销缩放（回到 200×120）
  PASS  R4 Ctrl+Shift+Z 重做缩放（300×220）
  PASS  R3 拖手柄后双击文本进入编辑
  PASS  R3 连续三次双击都能进编辑（坑 1 / 坑 2 未复发）

=== R5 · 表格合并仍可用 ===
  PASS  R5 前置：插入 3×3 表格（9 格）
  PASS  R5 Shift 扩选成 2×2 区域
  PASS  R5 合并后只剩 6 个 DOM 格
  PASS  R5 Ctrl+Z 撤销合并（回到 9 格）

全程 problems=0
  PASS  全程零未捕获异常 / 零 console.error

--- 结果：PASS 83 / FAIL 0 ---
```

**A8 / A9 的判据怎么来的**：阈值是「屏幕像素」，所以 50% 下等于 8 文档单位、200% 下等于 2 文档单位。
- 50%：文档差 6（=3 屏幕 px）必须吸，文档差 9（=4.5 屏幕 px）必须不吸；
- 200%：文档差 2（=4 屏幕 px，正好卡线）必须吸，文档差 3（=6 屏幕 px）必须不吸。
如果阈值写死成 4 文档单位，这两组会全部反过来 —— 断言会直接挂。

**参考线 1/zoom 的判据**：`getBoundingClientRect()` 量出来的屏幕宽度三档都是 `1px`（±0.25），
而元素自身的 `style.width` 分别是 `1 / 2 / 0.5`（对应 100% / 50% / 200%）。

### 2.5 目检截图

| 文件 | 看什么 |
|---|---|
| `temp/s9/shot-snap.png` | 100% 拖动中：一条虚线从红块顶边（100）拉到被拖块底边（430），正好压在两块的右边 400 上 |
| `temp/s9/shot-snap-200.png` | 200% 拖动中：线仍然是 1 屏幕像素的细虚线，没有变成粗带 |
| `temp/s9/shot-menu.png` | 模板面板：三个选项各一行名字 + 一行描述，按钮高亮 |
| `temp/s9/shot-cover.png` | 封面：48px 标题 + 24px 灰副标题 + 2px 强调色横线 |
| `temp/s9/shot-bullets.png` | 要点页：32px 标题 + 左侧 3px 强调色竖线 + 四条 18px 要点 |
| `temp/s9/shot-two-col.png` | 两栏：标题 + 左正文（三行）+ 右侧描边占位框 |

`shots.mjs` 里还做了一条 UI 自检：双击进编辑后输入「（双击后补写）」，落盘文字 = `"模板文案（双击后补写）"`。

---

## 3. 我做的假设（任务书没写死、我自己定的）

### P1 吸附

1. **平局与遍历顺序**：`moving` 的线在外层、候选线在内层；`others` 的 6 条线按数组顺序排在**画布 6 条线之前**，
   所以「距离相同」时元素之间的对齐压过「恰好也在页面中线上」。判「更近」用 `d < best - 1e-6`（浮点噪声不算更近）。
2. **阈值边界含等号**：`|距离| <= threshold` 就吸（所以 200% 下差 2 文档单位 = 4 屏幕像素正好吸）。
3. **位移归一 2 位小数**：吸附后的坐标 `round2()`，再反推 `dx/dy` —— 避免 `1e-13` 这种尾巴进文档，
   与 `model/resize.ts` 的 `round2` 同一口径。
4. **参考线落点**用「吸附后移动盒那条线的实际位置」（≈参考值，误差 ≤0.005），这样线和被拖对象的边永远贴在一起。
5. **参考线延伸**：竖线 = 移动盒（吸附后）的 y 区间 ∪ 参考盒的 y 区间；横线同理取 x 区间；
   画布线（`kind: 'page'`）贯穿整页（0..h / 0..w）。
6. **参考线的画法**：`backgroundImage: repeating-linear-gradient(...)` + `width/height = 1/zoom`，
   虚线 5/z、间隙 4/z，线中心压在吸附坐标上（`left = at - thickness/2`）。**不用 border**（见坑 29）。
7. **guides 存 ref 不进 state**：与临时位移同一套「ref + bump」策略；`pointerdown`、`pointerup`、`pointercancel` 三处都清。
8. **Alt 关吸附 = 传 0 阈值**，不在调用处写 `if`：`computeSnap` 对 `threshold <= 0` / 非有限值直接返回零位移 + 空参考线，
   一个语义只有一处实现。
9. **Shift 锁轴时该轴不吸**：锁住的那条轴 `dx/dy` 强制 0，对应轴的参考线也不显示 —— 否则「锁单轴」会被吸附悄悄推开。
10. **`others` 排除的是 `movableIds()` 之后的 id**（不是原始选中集）：所以锁定节点会**成为参考对象**
    （它们拖不动，反而是最合适的参照），组合的子节点跟着组合一起被排除。
11. **`startBox` 只算被拖节点**（`drag.ids` 的包围盒），不是所有选中项：锁定的节点不属于「正在移动的东西」。
12. **性能分档**：`others.length <= 500` 全量线性扫；`> 500` 只保留「x 与 y 的间隙都 < 200 文档单位」的候选。
    粗筛条件包含「重叠」（间隙为 0），所以贴着的对象一个都不会漏；单测里用 600 个远处盒子验证「结果与只给近邻逐字节相同」。

### P2 模板

13. **`build(page)` 返回整页 `Slide`，但调用方只取 `nodes`**：页 `id` 与 `bg` 沿用当前页（替换内容 ≠ 新建页）。
14. **`ops.setSlideNodes` 三道守卫**：逐个 `assertNode`、id 不得重复、`parentId` 不得悬空；内容没变时返回原引用
    （上层 `applySlide` 据此判断「没变化」，不会白记一步撤销）。
15. **版式用比例 + 固定字号**：x/w/y 按 `page.w` / `page.h` 的比例算，字号是任务书指定的像素值（48/32/24/18）——
    字号跟着页宽缩会让「48px 大标题」失去意义。
16. **两栏的右侧占位用「`@bg` 填充 + `@muted` 2px 描边」而不是节点 `opacity`**：节点级 opacity 会把选中环、手柄一起变淡，
    选中时看着像 bug；两个颜色同样是主题引用，B6 照样过。
17. **模板面板放在新文件 `TopBarTemplates.tsx`（任务书允许的三个位置之一）**：开合、点外面关闭、Esc 全在组件内，
    `TopBar` 只插一行；套用后 `select(null)`（整页内容换了，旧选择集已失效）；不做缩略图。
18. **模板的占位文案**（「在这里输入标题」等）是我定的：模板的价值是给出结构与层级，文字要明显是占位符。
19. **B6 的验证路径**：产品里**没有主题编辑器**（页面面板的主题色板只读），所以「换主题」只能通过文档里的 `theme` 字段 ——
    验证方式是：套模板 → 读落盘文档确认是 `@` 引用 → 把 `theme.colors` 换成绿/紫 → 重载 → 量渲染色。
    **这不是新增能力**，只是唯一可行的验证手段（如果 Lead 认为该给用户一个主题编辑器，那是另一轮的事，已记进 BACKLOG F9 旁边的说明）。

### 其他

20. **双击进编辑的 `preventDefault` 只加在「真的进入文本编辑」那一次 `pointerdown` 上**：
    表格单元格那条路径已经由 `TableCellEditor` 的「焦点抢两次 + armedRef」修好，不动它。
21. **F: 盘上覆盖写已有文件一律走 `node fs.writeFileSync`**（坑 27），没有用 PowerShell 的 `Set-Content`（坑 6）。

---

## 4. 发现的问题（一条重要，需要 Lead 知情）

### 4.1 【重要】R3「拖手柄后双击文本仍能进编辑」在 S8 基线就是坏的 —— 当时是假绿，本轮已修

**现象**：双击文本框，`[data-text-editor="true"]` 出现**一帧**就消失，用户看到的是「双击没反应」。

**证据（不是推测）**：用 `MutationObserver` + focus 事件日志观察，同一毫秒内发生
`editor-mounted` → `focusout` → `editor-removed`（`temp/s9/probe-editor-life.mjs`）。
并且**把工作区临时切回 `git HEAD`（S8 的 v1.3 代码）重新 `vite build` 后复测，行为完全一致**：

```
# HEAD（S8 / v1.3）构建
editor = false
life = [focusin:DIV, editor-mounted, focusout:DIV, editor-removed]   ← 全在 1625—1626ms
activeElement = BODY
```

所以这不是 S9 的回归，而是**坑 5 的文本版一直存在**：进入编辑在 `pointerdown` 里触发，
React 当场挂载编辑器并 `focus()`，**紧随其后的 mousedown 默认动作**把焦点收回 `body`，
`TextEditor` 的 `onBlur → stopEdit` 立刻把自己关掉。
`s8/regress.mjs` 那次跑赢了这场竞态（同一份代码 S9 复测三次全输），所以「R4-1 连续三次双击都能进编辑」当时是假绿。

**本轮的处理**：在 `useCanvasPointer.ts` 的双击分支里 `event.preventDefault(); startEdit(hitId);` ——
取消那一次按下的默认动作，mousedown 不再发生，焦点留在编辑器上。
- 只影响「真的进入文本编辑」的那一次按下；画布其余按下、编辑器内部按下、表格单元格双击都不变；
- 已验证：连续三次双击都进编辑、双击后输入能落盘（`shots.mjs` 落盘 `"模板文案（双击后补写）"`）、
  R5 表格合并、R2 手柄缩放、R4 撤销重做全部照旧。

**没有动 `TextEditor.tsx`**：它在 S9 的文件边界之外。更彻底的做法是把它改成 `TableCellEditor` 那套
「焦点抢两次 + `armedRef`」，与坑 5 的记录对齐 —— 建议下一轮统一（已写进 `PROGRESS.md` 的 S9 限制与坑 28）。

### 4.2 行为变化（需要 Lead 知情，不是 bug）

`preventDefault` 让「进入编辑的那一次按下」不再产生 `mousedown` / `click`。
画布目前不依赖这两个事件（切页、右键菜单、手柄、框选都走 pointer 事件），所以没有影响；
但**将来若加「点击画布空白处做某事」这类依赖 mousedown/click 的功能**，要记得这条路径上没有 click。

### 4.3 范围外，已记进 BACKLOG（没有自己扩范围）

| 项 | 状态 |
|---|---|
| 等距分布提示（拖动时提示「与左边间距相等」） | 本轮没做 → BACKLOG **F7**（复用 `snap.ts`，加 `kind: 'gap'`） |
| 一份完整示例文档 | 模板只解决了「空页面怎么起手」 → BACKLOG **F9** |
| 主题编辑器（产品里改主题色的入口） | 没有 → BACKLOG 里 F9 的备注提到；S9 不改产品面 |
| 缩放 / 框选吸附、网格吸附、旋转后吸附 | 任务书明确本轮不做 |
| 文本编辑器的坑 5 通用修法（`TextEditor.tsx`） | 建议下一轮统一，见 4.1 |

### 4.4 已知限制（写进 PROGRESS 的 S9 章节）

- 吸附只做**移动**：拖手柄缩放、框选都不吸；
- 只吸「最近的 6 条边 + 画布 6 条线」：不做网格、不做间距均分；
- > 500 节点时只扫近邻（间隙 < 200 文档单位），远处对象不会被吸到 —— 刻意分档，不是静默退化；
- 模板只有三个、不支持「把当前页存为模板」、没有预览缩略图；
- 模板位置按比例算、字号固定像素：极端窄页（如 1280×300）底部可能贴边。

---

## 附：怎么复跑这套自检

```powershell
cd F:\deepseekharne-workspace\absolute-presentation-editor
npx tsc --noEmit                                  # 期望：无输出，exit 0
npx vite build                                    # 期望：exit 0
node temp/s9/unit.mjs                             # 期望：PASS 57 / FAIL 0，exit 0

# 真鼠标验收（生产构建 + 全新 profile + 视口 1800×1000）
Start-Process npx.cmd -ArgumentList "vite","preview","--port","4173","--strictPort","--host","127.0.0.1"
msedge --headless=new --remote-debugging-port=9462 --user-data-dir=%TEMP%\ape-s9-profile about:blank
node temp/s9/e2e.mjs  9462 http://127.0.0.1:4173/   # 期望：PASS 83 / FAIL 0，exit 0
node temp/s9/shots.mjs 9462 http://127.0.0.1:4173/  # 重新生成六张目检截图
```

> 端口 / profile 目录每次都换新的：坑 7（缓存让你跑在旧 bundle 上）、坑 19（profile 放项目里会把 vite 的文件监听打崩）。
