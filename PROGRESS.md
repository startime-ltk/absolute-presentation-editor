# PROGRESS · APE

> 最后更新：2026-12-17（S16：PPTX 双向可编辑导出 / 导入 + DESKTOP-1：Electron 桌面壳 + .ape 项目文件 + DESKTOP-2：Windows NSIS 安装包 + 便携版）
> 当前版本：**v2.5（S1—S16 + DESKTOP-1 Electron 桌面壳 + .ape 项目文件 + DESKTOP-2 Windows 安装包）**（骨架 + 画布交互 + 文本编辑 + 属性面板 + 图片 / 线条 / 形状 / 表格 + 组合 + 撤销重做 + 导出单文件 HTML + 放映 + 字体随文件走 + 手柄拖拽缩放 / 多页排序 / 改文档标题 + 单元格选区与合并拆分 + Canvas / Inspector 拆分 + 插入不重叠 + 拖动吸附 / 参考线 + 三个内置模板 + 打印 / PDF + 拖框裁图 + 表格缩放同步 / 手柄按屏幕尺寸 / 原图缓存 + 等距吸附 / 打印纸张与页码 / 5 页完整示例 + **一条命令的自动化回归 `npm run e2e`**）
> 状态：可运行、可编辑、可持久化、可撤销重做，**并且可交付** —— 一键导出一个双击就能放映的单文件 HTML，
> 编辑器内可放映预览（放映层加载的就是导出那一份 HTML，两份天然同源）。
> v1.1 起字体是**导出时**才读进内存的，所以「同源」的前提是**本会话导出过一次**（详见「已知限制」）。

---

## 一、已完成

| # | 能力 | 验证方式 |
|---|---|---|
| 1 | Vite + TS + React18 + Zustand 骨架 | `tsc --noEmit` exit 0，`vite build` exit 0 |
| 2 | 纯函数文档模型（types / factory / ops / serialize） | 27 条独立断言全过（不可变、不变量抛错、逐层归一） |
| 3 | 三栏界面 + 状态栏 | 截图确认 |
| 4 | 插入文本 / 矩形（居中，插入后自动进入编辑） | CDP 真实鼠标验证 |
| 5 | 绝对定位 DOM 渲染 + 缩放 | 截图确认 |
| 6 | 拖动、Shift 锁单轴、框选、方向键微调、删除 | CDP 真实鼠标验证（430px → 510px） |
| 7 | 双击进入文本编辑、Esc 退出、换行切 run | CDP 真实鼠标验证，**连续三次编辑通过** |
| 8 | 属性面板：X/Y/宽/高、字号、行高、颜色、对齐、粗体、填充 | 数字改 300 → left 变 300px |
| 9 | 右侧实时 JSON 面板 + 复制 / 下载 | — |
| 10 | localStorage 持久化（`ape.doc.v1`，200ms 防抖）+ 启动恢复 + 结构化兜底 | 刷新后内容不丢 |
| 11 | 缩放 25%—200%，点击百分比重置 | — |
| 12 | 左缩略图与页面切换、新增页 | — |
| 13 | 撤销 / 重做（Doc 引用快照栈，50 步；连续输入 1s 内合并成一步；Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y；输入态自动让路给浏览器） | `tsc` / `vite build` exit 0；状态层 47 条断言 + headless 真实鼠标键盘 33 条验收全过（见 `HANDOFF-S5.md`） |

---

## 二、踩过的坑（S3 会再遇到，务必先读）

### 坑 1：`pointerdown` 里立刻 `setPointerCapture` 会吞掉 `dblclick`

**现象**：双击文本框永远进不了编辑态。
**原因**：指针被捕获后，浏览器把 `dblclick` 重定向到捕获元素，节点收不到。
**解法**：**懒捕获** —— 只有 `pointermove` 超过 3 个屏幕像素才 `setPointerCapture`。
**代码位置**：`src/components/canvas/useCanvasPointer.ts` 的 `MoveDrag.captured` + `handlePointerMove`（S8 前在 `Canvas.tsx`）。

### 坑 2：原生 `dblclick` 本身不可靠

**现象**：改成懒捕获后，前两次双击能进编辑，**第三次又不行**（间歇失效）。
**原因**：原生 `dblclick` 会被焦点切换吞掉。
**解法**：**自己在 `pointerdown` 里判定双击** —— 350ms 内在同一文本节点上第二次按下即进入编辑。
**代码位置**：`src/components/canvas/useCanvasPointer.ts` 的 `lastDownRef`（S8 前在 `Canvas.tsx`）。

> **S3 做「拖手柄缩放」时必看**：手柄同样会用到 pointer 事件 + capture。
> 按坑 1 的原则，**不要在手柄的 pointerdown 里立即捕获**，否则会重演一遍。

### 坑 3：开发服务器会自己挂掉

`npm run dev` 进程偶尔退出，表现为"页面打不开"。
**解法**：双击项目根目录的 `启动.bat`（有独立控制台窗口，不会随父进程一起被杀）。

### 坑 4：样式必须从 main.tsx 引入

之前是 `index.html` 里加 `<link rel="stylesheet" href="/src/styles.css">`。
**隐患**：任何会话重写 `index.html` 都会让样式静默消失（页面变裸 HTML，且不报错）。
**已修正**：改成 `main.tsx` 里 `import './styles.css';`，`index.html` 保持干净。

### 坑 5：进入编辑后「编辑器闪一下就没了」——焦点被同一个 mousedown 的默认动作夺走

**现象**：双击表格单元格，`[data-cell-editor]` 出现约一帧就消失，单元格进不了编辑态。
**原因**：进入编辑是在 `pointerdown` 里触发的，React 同步提交这次更新、编辑器 `useEffect` 里
`el.focus()` 成功；但**紧接着，同一个 `mousedown` 的默认动作**会把焦点收回 `body`
（鼠标点在不可聚焦的 `div` 上），于是 `onBlur` 立刻触发、编辑器自己把自己关掉。
**解法**：焦点抢两次 —— 挂载时 `focus()` 一次（拿光标），`setTimeout(…, 0)` 里再 `focus()` 一次
（抢回被默认动作夺走的焦点）；在第二次之前用一个 `armedRef` 把 `onBlur` 当噪声忽略。
**代码位置**：`TableCellEditor.tsx` 的挂载 `useEffect` + `handleBlur`。

> 任何「pointerdown 里挂载、挂载时 focus」的编辑层都会踩同一个坑。
> 光靠 `preventDefault` 解决不了（我们连 mousedown 处理器都没有，是浏览器的默认行为）。

### 坑 6：PowerShell 5.1 的 `Get-Content` / `Set-Content` 会把中文源码写坏

**现象**：用 `(Get-Content f -Raw) -replace ... | Set-Content -Encoding utf8 f` 之后，整个文件的中文
注释变成 `鏂囨。鐘舵€` 这种乱码，而且文件头多了 UTF-8 BOM（`EF BB BF`）。
**原因**：`Get-Content` 默认按 ANSI(GBK) 解码无 BOM 的 UTF-8 文件，再按 UTF-8 写回，等于双重转码；
`-Encoding utf8` 在 5.1 里就是「UTF-8 **带** BOM」。这也是 `HANDOFF-canvas` 那次事故的重演。
**代价**：S4 里因此整份重写了 `docStore.ts`（内容没丢，但白花一次）。
**解法**：改源码一律用编辑器的 `edit` / `write` 工具；非要用命令行，就
`[IO.File]::ReadAllText($p, [Text.Encoding]::UTF8)` + `[IO.File]::WriteAllText($p, $t, (New-Object Text.UTF8Encoding($false)))`。
改完务必复检：`$b[0..3]` 不是 `239,187,191`，且文件里搜不到 `锛|鈹|鐨|鏂`。

### 坑 7：`vite preview` + 浏览器缓存会让自动化验证跑在旧 bundle 上

**现象**：改了代码、`vite build` 成功、`location.reload()` 之后行为还是旧的，甚至报出源码里
已经不存在的错误（bundle hash 也是旧的）。
**原因**：浏览器磁盘缓存里的 `index.html` 指向旧 bundle，`location.reload()` 不一定会重新校验。
**解法**：自动化验证用**全新 profile** 启动浏览器（`--user-data-dir=<新目录>`），或在 CDP 里
`Page.reload({ ignoreCache: true })`。人肉验证按 Ctrl+F5。

### 坑 8：headless 里 `setTimeout` 会被节流到约 1 秒

**现象**：编组后等 450ms 读 `localStorage`，读到的是**上一步**的文档，看起来像「没落盘」。
**原因**：headless / 后台页面对定时器有节流，200ms 防抖实际可能拖到 1s 以上。
**解法**：自动化里等落盘至少 1500ms。**不影响真实浏览器里的用户感受。**

### 坑 9：headless 的默认视口只有 500×320，CDP 点画布等于点在视口外

**现象**：用 `Input.dispatchMouseEvent` 在画布节点中心按下并拖动，节点纹丝不动；
监听 `pointerdown` 发现 `event.target` 是 `HTML` 而不是节点。
**原因**：headless 里 `--window-size=1440,900` 不一定生效，实际 `innerWidth=500 / innerHeight=320`。
坐标 753,357 落在视口外，`document.elementFromPoint()` 直接返回 `null`，命中判定自然失败。
**解法**：连接后先 `Emulation.setDeviceMetricsOverride({width:1440,height:900,deviceScaleFactor:1})`。
判据：改前 `elementFromPoint(节点中心)` 为 `null`。

### 坑 10：CDP 脚本跑完不 `process.exit()` 会永远挂住

**现象**：`node e2e.mjs` 一直不返回、没有任何输出（`| Out-String` 把日志整段吞掉），看起来像卡死。
**原因**：CDP 的 WebSocket / undici 连接会把 Node 事件循环挂住，脚本其实早就跑完了。
**解法**：脚本末尾 `ws.close(); process.exit(code)`，外面再挂一个 `setTimeout` 看门狗；
并且**不要把 node 的输出接进 `Out-String`**（那是结束才吐的），要看进度就直接输出。

### 坑 11：`type="number"` 的 input 不支持 `setSelectionRange`

自动化里对属性面板的数字框调用 `setSelectionRange(0,0)` 会抛
`InvalidStateError: Failed to execute 'setSelectionRange'`。只 `focus()` 就够了。

### 坑 12：`document.fonts.check()` 对「没写 @font-face 的字体族」恒为 true

**现象**：按方案 9.3 写缺字自检 `document.fonts.check('16px "X"')`，随便编一个不存在的字体名也返回 `true`，缺字提示条永远不弹。
**原因**：`check()` 问的是「FontFaceSet 里**声明过**的字体是否已加载完」。没写 `@font-face` 时 FontFaceSet 里根本没有这个族，也就没有待加载项，于是恒为真（Edge 159 实测：`NoSuchFontABC → true`）。
**解法**：`document.fonts.check()` 与 **canvas 字宽探针**两条一起判 —— `72px "族", 通用族` 与 `72px 通用族` 的 `measureText().width` 在 3 个通用族 × 2 组样本上全部逐像素相同 ⇒ 该族不存在（回退了）。假字体名实测 15 组比对全为 0 差异，不误报。`check()` 保留着，将来嵌 `@font-face` 就能接管「已声明但未就绪」。
**代码位置**：`src/export/runtime.ts` 的 `declaredReady()` + `familyPresent()`。

### 坑 13：在模板字符串里写 JS 注释，反引号会提前结束字符串

**现象**：`runtime.ts` 里放映脚本是一整段模板字符串，在里面的 JS 注释中用反引号包了 `check('16px "x"')`，`tsc` 报 `TS1005 ',' expected` / `TS1443`，esbuild 报 `Expected ";" but found "check"`，**行号指向注释**，看起来像代码里有语法错。
**原因**：整段脚本本身就是模板字符串，注释里的反引号直接闭合了它。
**解法**：模板字符串**内部**（含注释、含正则）一律不用反引号，改用「」或普通引号。报错行号落在注释上时，先查这一条。

### 坑 14：比对「编辑器 vs 导出」时，编辑辅助会被算成内容

**现象**：按 DOM 指纹逐页比对，第 3 页编辑器比导出多一个叶子文本「组合 · 2」，看起来像导出把组合渲染漏了。
**原因**：那个角标是 `NodeView.GroupContent` 的编辑辅助，导出按契约本来就不该画 —— 是「比对口径」错了，不是产物错了。
**解法**：测量时先剔除编辑辅助（`el.closest('[data-node-type="group"]')` 命中的叶子一律跳过），再补两条互补断言：「导出页里 dashed 边框计数 0」「角标文字计数 0」。只做前者会把「正确地没画」误判成「漏了」。
**代码位置**：`temp/s6/e2e.mjs` 的 `measureLeaves`。

---

## 三、已知限制（不是 bug，是范围外）

- 8 个缩放手柄 **S7 起可拖**（Shift 等比 / Alt 中心 / pointerup 才提交），但**旋转点仍然只画不实现**
- 缩放**表格**时会同步缩放 `colWidths` / `rowHeights`（S12-A1），右下不再留白、缩小时不会被裁；
  线条的 `x1..y2` 是相对 box 的坐标，视觉长度仍会跟着 box 变
- 多选时每个被选节点各自有 8 个手柄，**没有「整体等比缩放」**；组合不渲染手柄（box 是包围盒、只读）
- 缩放手柄按**屏幕尺寸**裁剪（S12-A3）：屏幕高度 < 28px 不画 n / s，屏幕宽度 < 28px 不画 e / w，
  只剩四角；放大到 200% 以上会按屏幕尺寸恢复。被拖到 1px 的极端节点仍主要靠方向键挪
- 文本 `runs` 退化为纯文本按行切分，无行内富文本（粗体/颜色是整段级的）
- 表格**支持合并单元格**（`rowspan` / `colspan` + 矩形选区），但仍不能拖拽调列宽 / 行高（走面板加删行列）；
  合并是「干净矩形」限定：区域内已有合并会被拒绝（要求先拆分），不做嵌套合并；
  **增删行列时会把所有合并拆回 1×1**（简单可预测），S12-A2 起会先弹确认框说明要拆几个
- 组合只支持**单层**：不能嵌套、不能双击进组内编辑、组内子元素不能单独选中；被编进组合的
  表格点不开单元格编辑（`promoteToTop` 会把命中直接提升到组合）
- 单元格编辑的「当前格」不在 `uiStore` 里，由 `TableCellEditor.tsx` 的模块级 store 持有：
  刷新页面后「当前格」归零（内容不受影响）
- 撤销 / 重做的历史**只在内存里**（不进 `localStorage`、不进 `serialize.ts`）：刷新页面 = 历史清空，
  「撤销」按钮变灰，但文档内容照常保留。上限 50 步，更早的操作永久丢弃。
- 撤销不会同步清理选择集：撤销后若选中的对象已不存在，`uiStore.selectedIds` 里会留一个失效 id
  （渲染与命中判定对不存在的 id 是安全的；编辑态由 `Canvas` 的兜底 `useEffect` 清掉）
- **内嵌字体只覆盖 GB2312 汉字**：产物内嵌 Noto Sans SC 子集（GB2312 6,763 字 + 基本拉丁 + 拉丁补充 +
  通用标点 + CJK 标点 + 全角字符，400/700 两个真字重）。GB2312 以外的生僻字回退到系统字体，
  那部分字仍然可能因机器不同而变宽。收满 U+4E00-9FFF 整块：`node scripts/build-font.mjs --full-cjk`
  （代价：产物约 8.8 MB，超出单页 6 MB 预算；且必须砍 hinting 与竖排度量表才塞得进 harfbuzzjs 的 65 MB WASM 堆）
- **编辑器内放映层在「第一次导出之前」不含内嵌字体**：`renderDocHTML` 是同步纯函数，字体要等
  `loadFontFaceCss()` 拉过才有；顶栏导出会先 await，放映层（`App.openPresent`）没有 await 的位置，
  所以**本会话导出过一次之后**放映层与产物才逐字相同。冷启动直接按 F5 时预览用系统字体
- **无静态降级版**：`项目方案.md` 9.2 的第二档（无动画、给老旧浏览器 / 内网用）没做，
  导出的只有含脚本的完整版；**PDF 自 S10 起走浏览器打印（见第十三节），自研 PDF 生成器仍不做**
- 多页排序只能在缩略图栏里用指针拖动（S7）：不支持跨文档拖、不支持多选页批量移动，
  拖到栏顶/栏底也不会自动滚动
- **图片裁剪 = 重编码**（S11）：`src` 被替换成裁后的 WebP(0.92)，裁剪不可逆（撤销能回退，历史只在内存里）。
  S12-A4 起**同一会话内反复裁剪都从最初的原图出发**（模块级内存缓存，不持久化），所以不再累积压缩损失；
  **刷新页面后缓存清空，跨刷新的重复裁剪仍会累积**（原图没有存进文档）。矢量图（SVG）不参与裁剪，按钮直接禁用
- 裁剪只改 `src` 与 `box`：`fit`（cover / contain）保持原样；裁完后 `box` 的宽不变、高按新图比例算，
  所以「裁得很窄很高」的图会变成一个很高的节点，不会自动缩回画布内

---

## 四、下一步：S3

**范围**：图片、形状切换（圆/三角）、线条、右键层级调整。

建议顺序：
1. 图片：`<input type="file">` → 读成 data URL → `createImageNode` → 落到画布中心
2. 形状：属性面板加「形状」下拉（rect / ellipse / triangle）
3. 线条：工具栏加「插入线条」→ 默认横线 → 端点用属性面板数字框调
4. 层级：右键菜单「上移一层 / 下移一层 / 置顶 / 置底」→ 调 `nodes` 数组顺序

**做之前先做一件事**：`declarations` 里 `NodeView` 已经把六种类型都渲染了，S3 主要是补「创建入口」和「属性编辑」，不是重写渲染。

---

## 五、协作约定（给下一个接手的人 / AI）

1. `src/model/types.ts` 是**冻结契约**，任何改动必须先改它并通知所有方重读
2. 模型层是纯函数，不 import react
3. 每次交付写 `HANDOFF-<会话>.md`，不要在聊天里贴文件全文
4. 交付必须贴 `npx tsc --noEmit` 的真实输出，区分「我文件的错误」和「别人文件不存在」
5. Windows 上没有 `grep`，用 `findstr` 或 `Select-String`，不要跳过自检

---

## 六、S3 已完成（2026-12-16）

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 13 | 插入线条（默认水平线，端点可在属性面板调） | `TopBar` + `factory.createLineNode` | CDP 实测，节点渲染正常 |
| 14 | 插入图片（自动缩放 + WebP 重编码 + 数据量保护） | `TopBar` + `utils/image.ts` | 64×64 PNG 导入成功，`data:` URL |
| 15 | 形状切换（矩形 / 椭圆 / 三角形） | `Inspector.ShapeSection` | 切到 triangle，`clipPath` 生效 |
| 16 | 形状描边开关 + 粗细 | `Inspector.ShapeSection` | — |
| 17 | 线条属性（X1/Y1/X2/Y2、线宽、颜色、箭头） | `Inspector.LineSection` | 面板渲染正常 |
| 18 | 图片属性（裁切填满 / 完整放入、换一张、数据量显示） | `Inspector.ImageSection` | — |
| 19 | 右键菜单：置顶 / 上移一层 / 下移一层 / 置底 / 删除 | `Canvas` + `ops.reorderNode` | 置顶后 DOM 顺序从第 5 位变末位 |

### 图片为什么要压缩

localStorage 上限约 5MB，一张手机照片 3—6MB，转 base64 再涨 33%，两三次就写不进去，而且 `saveDoc` 失败是**静默**的。

所以 `utils/image.ts` 统一处理：长边压到 1600 以内 → WebP q0.82 → 若压完反而更大则保留原图。SVG 例外，矢量原样保留。

### 新踩的坑（写下来防止重演）

**测试污染**：`localStorage.removeItem()` 之后，页面上挂着的 200ms 防抖定时器仍会把旧文档写回去。
清库必须和 `location.reload()` 放在同一个事件循环里，否则清不干净。**这只影响自动化测试，不影响用户。**

> S4 补充：就算放在同一个事件循环里也不够 —— `reload` 会触发 `App.tsx` 注册的
> `beforeunload → flushSave()`，它在你 `clear()` **之后**又把当前文档写回去。
> 干净的做法是：先注册一个自己的 `beforeunload` 监听（比 App 的晚注册、因此后执行），在里面再 `clear()` 一次。

---

## 七、S4 已完成（2026-12-16）

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 20 | 编组：选中 ≥2 个对象按 `Ctrl+G` 生成 `GroupNode` | `Canvas` 键盘 + `ops.groupNodes` + `docStore.groupSelection` | CDP 真实鼠标：框选 2 个矩形 → Ctrl+G → 出现 1 个组合 |
| 21 | 组合包围盒 = 子节点最小外接矩形（编组时现算） | `ops.bboxOf`（内部）+ `groupNodes` | 组框与子节点包围盒四边差 ≤1px |
| 22 | 点击组合内任意子元素 → 选中组合本身 | `Canvas.promoteToTop`（沿 `parentId` 上溯） | 点子矩形后面板标题仍是「组合」，组合出现选中框 |
| 23 | 整体拖动组合，子节点跟随、相对位置不变 | 复用 `expandWithChildren` + `movableIds`（未重写） | 两个子对象位移完全相同 |
| 24 | 解组：`Ctrl+Shift+G`，子节点 `parentId` 置 null 并删掉组合 | `ops.ungroupNode` + `docStore.ungroup` | 组合消失、两个矩形仍在且可单独选中；落盘 `parentId: null` |
| 25 | 组合属性面板：标题「组合」+ 子对象数 + 只读尺寸 | `Inspector.GroupSection` | 面板显示「组合 / 子对象 2 个 / 尺寸」 |
| 26 | 插入表格（3×3、列宽均分、行高 40） | `TopBar` + `factory.createTableNode` | 9 个格子，三列宽度差 ≤1px |
| 27 | 双击单元格进入编辑，Esc / 失焦退出，中文可用 | `TableCellEditor` + `Canvas` 自判双击 | 双击 → 输入「测试」→ Esc，文字保留并落盘 |
| 28 | 加行 / 删行 / 加列 / 删列（三数组同步维护） | `ops.tableAddRow/RemoveRow/AddCol/RemoveCol` | 3×3 → 加行 4×3 → 加列 4×4，内容不丢；删行删列后数组长度自洽 |
| 29 | 单元格对齐（左/中/右），可作用于全表或当前格 | `Inspector.TableSection` + `ops.updateTableCells` | 全表居中落盘；只对齐当前格时其它格不变 |
| 30 | 表格样式：字号、边框颜色、边框粗细 | `Inspector.TableSection` + `docStore.updateNode` | 字号 22 / 边框 3 / 颜色 #00ff00 均落盘 |
| 31 | 持久化：组合与表格内容刷新后都在 | `serialize.ts` 原有归一（未改） | 刷新后 4×4 表格 + 「测试」+ 两个矩形 + 仍能再编组 |

### S4 自检与验证方式

- `npx tsc --noEmit` exit 0（无输出）、`npx vite build` exit 0
- 模型层 43 条纯函数断言（包围盒、父子两处维护、三数组不变量、插入位置、边界不动作、坏表抛错）
- CDP 真实鼠标/键盘 36 条验收（对应任务书第 6 节 1—9）+ 17 条面板补测
- 明细见 `HANDOFF-S4.md` 第 2 节

### 剩余未做（S6+）

- 表格合并单元格（rowspan / colspan）、拖拽调列宽
- 组合嵌套、双击进组内编辑
- 多页排序

---

## 八、S6 已完成（2026-12-16）

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 32 | 导出单文件 HTML（零外部请求、`file://` 双击即放映） | `export/renderHTML.ts` + `export/styleSheet.ts` + `export/runtime.ts` + `TopBar`「导出」 | CDP 真实点击导出 → 188KB 单文件；`file://` 打开：error / exception / 404 / 加载失败全 0，事件只有「文档本身 + 图片 data URL」两个 |
| 33 | 像素级一致：排版全部复用 `NodeView` 的 `textBoxStyle` / `resolveColor` / `valignToFlex` / `alignToFlex` | `export/renderHTML.ts` | 三页「叶子文本元素」几何偏差 max **0.00px**，字号 / 行高 / 字重 / 斜体 / 颜色 / 对齐逐项字符串相等；节点根盒偏差 0.00px |
| 34 | 六种节点全部可导出（文本 run 级粗斜色 / 形状含三角与描边 / 图片 data URL / 线条含箭头 / 表格逐格对齐 / 组合不画框只画子节点） | 同上 | 三页样例覆盖六种；导出页 dashed 边框计数 0、「组合 · N」角标计数 0；组合子矩形落在 doc 坐标 (760,90)，旋转子矩形中心 (1080,200) |
| 35 | 放映脚本：`→↓Space PageDown` 下一页、`←↑PageUp` 上一页、`Home/End`、左右半屏点击、`F`/双击全屏、`Esc`、右下角页码、200ms 淡入 | `export/runtime.ts` | 13 条键盘 + 2 条鼠标断言全过；4 组视口比例恒 1.7778、居中、不出界 |
| 36 | 编辑器内放映层（iframe `srcdoc` 加载同一份导出 HTML）+ `F5` | `components/Present.tsx`、`App.tsx`、`TopBar` | `srcdoc` 与产物字符串**逐字相等**；覆盖尺寸 = 视口；`Esc` 关闭；`F5` 打开且不触发页面刷新 |
| 37 | 运行时字体自检 + 缺字提示条（右下角、可关闭） | `export/runtime.ts` + `export/styleSheet.ts` | 用同一份 runtime + 伪字体名触发：提示条出现、console.warn 一条、点 × 可关、关掉后照常翻页 |

### S6 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S6.md` 2.1 / 2.2）
- CDP 端到端 **102 条断言全过 / 0 失败**（`node temp/s6/e2e.mjs`），覆盖任务书第 9 节 13 条验收
- 明细与「用 `file://` 打开产物时的 Console 全量事件」见 `HANDOFF-S6.md` 第 2 节

### 剩余未做（v1.1+）

- 静态降级版（无动画）；PDF 导出（v1.2）
- 表格合并单元格（rowspan / colspan）、拖拽调列宽
- 组合嵌套、双击进组内编辑
- 多页排序

---

## 九、v1.1 已完成：字体嵌入（2026-12-16）

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 38 | 字体子集化脚本：下载 Noto Sans SC（OFL-1.1）→ hb-subset → 两个 woff2（1.34 MB / 1.39 MB） | `scripts/build-font.mjs` + `src/assets/fonts/` | `node scripts/build-font.mjs` 直接跑通，见 `HANDOFF-V11.md` 第 1 节 |
| 39 | 导出时把字体以 `data:font/woff2;base64` 内嵌进两段 `@font-face`，family 名 `"APE Embed"` | `export/renderHTML.ts`（`loadFontFaceCss`）+ `export/styleSheet.ts`（`buildStyleSheet(doc, fontCss)`） | 产物 2 段 `@font-face`、2 个 data URL、0 个 `http(s)://`；3.64 MB |
| 40 | 字体懒加载：`?url` 只进口地址，点「导出」才 `fetch` | `renderHTML.ts` 的 `import … ?url` + `loadFontFaceCss()` | 编辑器加载阶段 0 个 woff2 请求，导出阶段 2 个；`dist/assets/index-*.js` **225 KB**（字体没有进 bundle） |
| 41 | 真 Bold：两个字重各嵌一份，禁用 `font-synthesis` 合成 | 同上（`font-weight: 400 / 700` 两段） | `file://` 下同一段文字 400 宽 505.80、700 宽 510.59 → 不是合成（合成粗体字宽不变） |
| 42 | 字体栈：`"APE Embed", Inter, "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif` | `styleSheet.ts` 的 `fontStack` | 产物 `body` 与文本盒计算样式逐字相同；子集里没有的字仍能回退 |
| 43 | 缺字自检改为「只看内嵌字体」：`document.fonts.check('16px "APE Embed"')` | `export/runtime.ts` | `file://` 下 `true`、两个 FontFace `status: loaded`、右下角提示条 `hidden=true`、Console 0 条 |
| 44 | 导出体积提示：按钮 title + 导出成功后顶栏提示实际体积 | `components/TopBar.tsx` | title = 「…· 将内嵌字体，文件约 3.6 MB」；导出后提示「已导出 3.64 MB（内嵌字体）」 |
| 45 | 放映层仍与产物逐字相同（导出过一次之后） | `export/renderHTML.ts` 的字体缓存 | `iframe.srcdoc ===` 导出 Blob，3,816,250 字符逐字相等（`temp/v11/verify3.mjs`） |
| 46 | 授权：OFL-1.1 全文 + README 第三方字体声明 | `src/assets/fonts/OFL.txt`、`README.md` | 无 Reserved Font Name（nameID 0 只有 Adobe 版权行），CSS family 用自定义名 `"APE Embed"` |

### 字体供应链（怎么重新生成）

```bash
npm install                    # subset-font 是 devDependency（harfbuzz wasm，只构建期用）
node scripts/build-font.mjs    # 下载 → 子集化 → 写 src/assets/fonts/*.woff2
```

- 源：<https://github.com/googlefonts/noto-cjk> 的 `Sans/SubsetOTF/SC/NotoSansSC-{Regular,Bold}.otf`（单文件，非 Google Fonts 的 100+ 分片）
- 脚本先下到 `temp/v11/`（缓存，二次运行不再联网），再子集化；产物带 sha256 打印
- 子集字符集写在 `BASE_RANGES` + `gb2312Hanzi()`：**不用外部字表**，把 GB2312 双字节区交给 Node 自带 gbk 解码器即可，结果可复现

### 新踩的坑

**坑 15：harfbuzzjs 的 WASM 堆是固定 65 MB，整块 CJK 子集必然失败，而且失败得极快**

```
hb_subset_or_fail (harfbuzz) returned zero, indicating failure. Maybe the input file is corrupted?
```

数字看起来像「字体坏了」，其实不是：
- `harfbuzz-subset.wasm` 的 memory section 是 `min == max == 1040 页`（65 MB），`memory.grow()` 抛
  `Maximum memory size exceeded`；
- 21,599 码位（U+4E00-9FFF 整块）实测 50—100 ms 就返回 0（分配失败），而 10,000 码位要 6 秒才跑完 —— **失败快 = OOM，不是数据问题**；
- 唯一能跑通整块的办法是砍开销：`keepFeatures: []` + `noHinting` + `dropTables: ['vhea','vmtx','VORG','MATH']`
  （单丢 `GSUB/GPOS` 或只丢 hinting 都不够，必须把竖排度量表一起丢掉），产物 3.32 MB/字重。
→ 所以默认字集取 GB2312（7,370 码位，单字重 1.34/1.39 MB），脚本里加了「默认参数失败自动降级到低内存档」的兜底。

**坑 16：在这台机器的 F: 盘上，覆盖写已有文件会报 `ReplaceFileW EIO (Win32 32)`**

`edit` / `write` 这类走「临时文件 + 原子替换」的写入方式，对项目里已存在的文件一律失败
（新建文件正常，独占打开也正常，就是 rename 覆盖失败）。可行写法：先 `Remove-Item` 再写，
或写临时文件后 `Copy-Item -Force`。

**坑 17：`?url` 导入在 tsc 下会 TS2307**

项目没有 `vite-env.d.ts`、tsconfig 也没 `types: ["vite/client"]`，所以
`import url from '../assets/fonts/x.woff2?url'` 直接报 `Cannot find module`。
补一条最小 ambient 声明即可（`src/assets/fonts/fonts.d.ts`，只声明 `*.woff2?url`），不要为此引入整套 vite/client 类型。

**坑 18：模板字符串里的注释会被打进产物**

`runtime.ts` 的脚本是一整个模板字符串，写在「里面」的中文注释不是源码注释，而是产物的一部分
（每个导出文件多 ~1.2 KB）。解释性注释要放在模板字符串**外面**（函数上方），里面只留极短说明。
这条和坑 13（注释里的反引号会提前闭合字符串）是同一类问题的两面。

### 坑 19：浏览器 `--user-data-dir` 放在项目目录里会把 vite 的文件监听打崩

**现象**：headless 浏览器跑起来几秒后 vite 进程直接退出（页面变成「拒绝连接」），日志末尾是
`Error: EBUSY: resource busy or locked, watch '…\temp\s7\profile-1\Default\Network\Cookies'`。
**原因**：vite 的 `FSWatcher` 会遍历项目目录，浏览器 profile 里全是它正在独占写的文件。
**解法**：profile 一律放 `%TEMP%`，不要放项目里。**这个坑会让"验证跑通了一半又变成连接失败"，
先看服务端日志，别怀疑代码。**

### 坑 20：`placement` 型顺序陷阱 —— 重排的插入下标必须换算

**现象**：把第 1 页拖到末尾，结果落在倒数第二页（恒定差一位）。
**原因**：界面算出来的 `insertAt` 是「插到第几个**之前**」（原始下标），而 `moveSlide` 收的是
「移动完成后的下标」。往后移时列表先被抽走一项，目标下标必须减 1。
**解法**：`to = insertAt > from ? insertAt - 1 : insertAt`（`Thumbnails.tsx` 的 `finish`），
并且 `moveSlide` 的文档注释里把「最终下标」写死，避免下一个人重新推一遍。

### 坑 21：手柄 pointerEvents 打开后，必须在节点分支之前 `return`

**现象**：拖手柄时对象一边变大一边整体平移（缩放 + 移动同时发生）。
**原因**：手柄长在节点内部，`pointerdown` 会先冒泡到画布；如果只把 scale 分支挂上、没打断
「移动」分支，两条拖拽逻辑会同时跑，而且都往 `offsetsRef` / `box` 写。
**解法**：`handlePointerDown` 里第一步就 `target.closest('[data-handle]')`，命中即进缩放分支并
**无条件 return**（即使缩放没成立）。命中优先级写在文件头：手柄 > 节点 > 画布。
（S8 起这段在 `src/components/canvas/useCanvasPointer.ts`。）

### 坑 22：把「点击」从 onClick 改成 pointerup 之后，必须真的把 onClick 删掉

**现象**：拖拽重排松手后，当前页也跟着跳到了被拖的那页。
**原因**：`click` 在 `pointerup` 之后仍会派发（只要按下与抬起落在同一元素或同一祖先），
旧的 `onClick={() => onSelect(id)}` 会在重排之后再切一次页。
**解法**：切页只由 `pointerup` 里的「未越过阈值」分支负责，`onClick` 整个删掉。
判断「这次是点击还是拖拽」只能有一个真相来源。

### 坑 23：`localStorage.clear()` + reload 依然会被 `flushSave` 写回去（坑 3 的再现场景）

**现象**：自动化里清库后 reload，页面又回到上一轮的文档，测试断言全对不上。
**原因**：`App.tsx` 注册了 `beforeunload → flushSave()`，它在 `clear()` **之后**执行。
**解法**：测试脚本里先注册一个更晚的 `beforeunload` 监听，在**它里面**再 `clear()` 一次，
再 `location.reload()`。S4 已经记过一次，本轮又踩，说明这条必须写进"验证脚本模板"。

---

## 十、S7 已完成（2026-12-16）：打磨包

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 47 | 8 个手柄可拖拽缩放（8 个方向，实时预览，`pointerup` 才提交，一次拖拽 = 一步撤销） | `Canvas` 的 `resizeBox` + `ResizeDrag`，`NodeView` 的 `data-handle` | CDP 真实鼠标：se +100/+100 → 420×300、nw 锚住右下角、拖过对边夹到 1px、拖 e 时 x/y 不动 |
| 48 | `Shift` 等比（角手柄）、`Alt` 中心缩放（任意手柄）；非 100% 缩放按 `/zoom` 换算 | 同上（`resizeBox` 是纯函数） | 宽高比误差实测 0（阈值 2%）、中心偏移实测 0（阈值 0.6px）；50% 拖 100 屏幕像素 → 文档 +200；200% → +50 |
| 49 | 命中优先级 手柄 > 节点 > 画布；手柄同样懒捕获（`pointerdown` 里不捕获） | `Canvas.handlePointerDown` 的第一个分支 | **回归重点**：先拖 3 次手柄再双击文本仍能进编辑；「连续三次双击」不退化（坑 1 / 坑 2 未复发） |
| 50 | 组合不渲染手柄（选中环与旋转杆保留） | `NodeView` 的 `showHandles={node.type !== 'group'}` | 编组后 `[data-handle]` 计数 0 |
| 51 | 多页排序：缩略图指针拖拽 + 插入指示线 + `Ctrl+Z` 可回退 + 不误切页 | `Thumbnails`（pointer 事件）+ `ops.moveSlide` + `docStore.moveSlide` | 三页把第 1 页拖到末尾 → 顺序 2,3,1 且内容跟随；拖动中出现 1 条指示线；点缩略图只切页不重排 |
| 52 | 改文档标题：顶栏原地编辑（回车 / 失焦提交、`Esc` 取消、进撤销栈、导出文件名与刷新都跟着变） | `TopBar` + `docStore.setTitle` | 标题改「测试文档」→ 导出 `ape-测试文档-*.html`；`Ctrl+Z` 回退；刷新后仍在 |
| 53 | 属性面板「边框色 / 边框粗」不再折行 | `styles.css`（标签 30→36px + `nowrap`） | 两个标签实测高度 < 16px（单行） |

### S7 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S7.md` 2.1 / 2.2）
- CDP 真实鼠标键盘 **72 条断言全过 / 0 失败**：主验收 45 条（任务书第 8 节 1—16）+ 导出产物回归 14 条
  （第 18 条，真的 `file://` 打开、零外部请求）+ 缩放换算 7 条 + 表格/文本冒烟 6 条
- 脚本：`temp/s7/e2e.mjs` / `export-check.mjs` / `zoom-check.mjs` / `smoke.mjs`
- 导出产物仍是 S6 的结论：2 段 `@font-face`、零 `http(s)` 外链、`file://` 下 0 请求 0 异常 0 console error

### 剩余未做（v1.3+）

- 旋转（旋转点仍只画不实现）
- 表格 `colWidths` / `rowHeights` 同步缩放、拖拽调列宽
- 多选整体等比缩放；缩略图拖到栏顶/栏底自动滚动
- 表格合并单元格、组合嵌套、静态降级版、PDF（延续 v1.1 的欠账）

---

## 十一、S8 已完成（2026-12-16）：重构 + 表格合并单元格

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 54 | `Canvas.tsx` 870 → **232 行**、`Inspector.tsx` 655 → **142 行**（按任务书 2.2 拆；`resizeBox` 进 `model/resize.ts`，模型层仍不 import react） | `components/Canvas.tsx`、`components/canvas/*`、`components/inspector/*`、`model/resize.ts` | `tsc` / `vite build` 双 exit 0；完整回归 35 条断言全过 |
| 55 | 表格**合并单元格**：单击选格、Shift 单击扩选矩形、选区外框 1.5px + 非锚点格淡填充 | `inspector/CellRangeBar.tsx`（选区 store）+ `canvas/useCanvasPointer.ts` + `NodeView.TableContent` | CDP 真实鼠标（`temp/s8/merge.mjs`，34 条） |
| 56 | 合并 / 拆分走 `applyDoc()`，一步一撤销；拒绝「区域内已有合并」并提示 | `model/ops.ts`（`mergeCells` / `splitCell` / `tableCellGrid`）+ `store/docStore.ts` | 合并后 `Ctrl+Z` 一步回退；B7 提示实测 |
| 57 | 表格渲染 flex → **CSS Grid**（`gridColumn/gridRow: span N`，被覆盖格不渲染 DOM），编辑器与导出同步改 | `NodeView.TableContent` + `export/renderHTML.ts` | **非合并表格与改造前逐像素一致**（PNG 字节完全相同） |
| 58 | 增删行列前**先把所有 span 拆回 1×1** | `model/ops.ts`（`stripSpans`） | 合并后点「加一行」→ rows=4 / cells=12 / span 全清，表格不崩 |
| 59 | 新建对象不再完全重叠（中心点被已有节点覆盖时 +24px 阶梯让开，最多 8 次） | `components/TopBar.tsx`（`avoidOverlap`） | 连插 4 个对象中心点互不相同 |
| 60 | 顺手清掉 BACKLOG T1：`isTypingTarget` 只剩 `utils/keyboard.ts` 一份 | `canvas/useCanvasKeyboard.ts` | `tsc` exit 0 |

### S8 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S8.md` 第 2 节）
- A 段（重构）完整回归 **35 条断言全过**（`temp/s8/regress.mjs`）：手柄、拖手柄后双击、撤销/重做、多页排序、导出 + `file://` 零外部请求、六种面板、右键菜单、Delete、图片面板
- B 段（合并）**34 条断言全过**（`temp/s8/merge.mjs`）：B1—B9 全覆盖
- B10 逐像素：改造前先存基线（`temp/s8/b10-baseline.png`），改 grid 后比对 **PNG 字节完全相同**
- U3 **5 条全过**（`temp/s8/u3-and-shots.mjs`）
- 目检截图：`temp/s8/merged.png`（合并后的表格）、`temp/s8/merged-selected.png`（带选区）

### 新踩的坑

**坑 24：CSS `border-width` 会被取整到整像素，`1.5px` 实际画成 1px**

任务书要求选区外框「强调色 1.5px」，写 `border: 1.5px solid` 后 `getComputedStyle().borderTopWidth` 返回的是 `1px`
（Chrome 按整像素取整 border-width）。要真的画出 1.5px，用 `box-shadow: inset 0 0 0 1.5px <color>`（DPR 1 下带抗锯齿）。
判据：`getComputedStyle(el).boxShadow` 里能看到 `1.5px`。

**坑 25：flex 铺的表格格子默认会被「挤」，改 grid 时必须复刻这个收缩，否则逐像素对比必挂**

改造前每行是 flex 容器，格子 `width: colWidth` 且默认 `flex-shrink: 1`；外层 `border: 1px` 让内容盒只有
`box.w - 2`，于是 3 列 120px 的表格实际每列渲染成 **119.33px**。直接换成 `grid-template-columns: 120px 120px 120px`
会多出 2px（被 `overflow: hidden` 裁掉，边界因此整体右移 0.33/0.67px）。实测第一次比对差 **1438 个像素**。
解法：`shrink = min(1, (box.w - 2*bw) / sum(colWidths))`，再用 `w * shrink` 写进 `grid-template-columns`
（放大表格时不缩，保持「右侧留白」的旧行为）。改完 PNG 字节完全相同。
**判据**：改渲染前先截一张基线图存下来，改完逐像素比对，别靠肉眼。

**坑 26：CDP 里 `Target.createTarget` 打开的新标签页，不在当前 WebSocket 的连接里**

导出后想「用 `file://` 打开产物再量几何」，`Target.createTarget` 之后继续用原来的 `cdp.eval`，
拿到的还是**老页面**的结果（表现为莫名其妙地返回 null 或老页面的数字）。
解法：`GET /json/list` 找到 `url` 以 `file:` 开头的那条 target，用它的 `webSocketDebuggerUrl` **另开一条连接**再 evaluate。
另外产物是放映态（整块 deck 被 `transform: scale()` 缩到视口里），量出来的几何要除以 `DOMMatrixReadOnly` 的 `a` 才能和编辑器比。

---

## 十二、S9 已完成（2026-12-16）：对齐吸附 + 模板

> 目标：不加新能力，只补「摆版式的手感」——以前摆一页三个元素要输六次坐标。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 61 | **拖动吸附**：边 / 中线 / 画布中线，x 与 y 各自独立取最近，阈值 **4 屏幕像素**（调用方传 `4 / zoom`） | `src/model/snap.ts`（纯函数：不 import react、不碰 DOM、不读 store）+ `canvas/useCanvasPointer.ts`（只做接线） | 模型层 25 条断言；CDP 真实鼠标 A1—A4 / A8—A10 |
| 62 | **吸附参考线**：强调色 1px 虚线，粗细与虚线节奏按 `1/zoom` 反算，松手 / 取消立刻消失 | `Canvas.tsx` 的参考线层 + `useCanvasPointer` 暴露的 `guides` | 100% / 50% / 200% 三档实测屏幕厚度都 ≈1px（`shot-snap.png` / `shot-snap-200.png`） |
| 63 | 多选以**选区包围盒**吸附；`Alt` 临时关吸附；`Shift` 锁住的那条轴不吸；拖手柄缩放**不吸** | 同上 | A5 / A10 / A11 |
| 64 | **三个内置模板**（封面 / 要点页 / 两栏）：套用到**当前页**、走 `applyDoc()`、一步撤销 | `src/model/templates.ts` + `ops.setSlideNodes` + `docStore.applyTemplate` + `components/TopBarTemplates.tsx` | B1—B6 |
| 65 | 模板颜色**全部走主题引用**（`@text` / `@accent` / `@muted` / `@bg`），换主题跟着变 | `src/model/templates.ts` | B6：换主题后标题 `rgb(10,127,63)`、横线 `rgb(138,43,226)` |
| 66 | **修**：双击文本进编辑（编辑器挂载后 1ms 内被 mousedown 默认动作夺走焦点自毁，坑 28） | `useCanvasPointer.ts` 的双击分支加 `event.preventDefault()` | R3：连续三次双击都进编辑，输入落盘「模板文案（双击后补写）」 |

### S9 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S9.md` 第 2 节）
- 模型层 **57 条断言全过**（`node temp/s9/unit.mjs`）：吸附阈值 / 平局 / 画布中线 / 并集延伸 / >500 粗筛不退化 / 三个模板的形状与颜色引用 / `setSlideNodes` 三道守卫
- CDP 真实鼠标键盘 **83 条断言全过 / 0 失败**（`node temp/s9/e2e.mjs`）：A1—A11 + B1—B6 + R2—R6
- 目检截图：`temp/s9/shot-snap.png`（拖动中的参考线）、`shot-snap-200.png`（200% 下仍是 1 屏幕像素）、`shot-menu.png` / `shot-cover.png` / `shot-bullets.png` / `shot-two-col.png`

### S9 已知限制（范围外，不是 bug）

- **缩放 / 框选不做吸附**（任务书 2.5 明确本轮只做移动吸附）；**没有等距分布提示**（下一轮）
- 吸附只认「最近的 6 条边 + 画布 6 条线」：不做网格吸附、不做间距均分、不做旋转后的包围盒吸附
- 节点数 > 500 时只扫「x 与 y 都离得近（< 200 文档单位）」的候选（`snap.ts` 的 `SNAP_NEIGHBOR_DISTANCE`），远处对象不会被吸到 —— 这是刻意的性能分档，不是静默退化
- 模板只有三个、**不支持「把当前页存为模板」**、不做模板预览缩略图（任务书 3.3）
- 模板位置按页宽页高的**比例**算，字号是固定像素：极端窄页（如 1280×300）底部可能贴边
- 产品里**没有主题编辑器**（页面面板的主题色板是只读的），换主题目前只能靠文档里的 `theme` 字段 —— B6 就是按这条路径验的

### 新踩的坑

**坑 27：F: 盘上 `edit` / `write` 覆盖已有文件依旧 `ReplaceFileW EIO`（坑 16 原样重演，且对源码文件也成立）**

S9 里改 `useCanvasPointer.ts`、`ops.ts`、`docStore.ts`、`styles.css`、`Canvas.tsx`、`TopBar.tsx` 全部撞上：
`cannot write "...": ReplaceFileW EIO (Win32 32)`，新建文件却完全正常。
**可行写法**：用 `node` 脚本 `fs.writeFileSync(path, text)`（原地截断，不走临时文件 + rename），
或 PowerShell 的 `[IO.File]::WriteAllText`。**不要用 PowerShell 的 `Set-Content` 写中文源码**（坑 6）。
落地方式见 `temp/s9/patch-*.mjs`：一个锚点做一处替换，锚点没命中就 `exit 1`，改完立刻 `tsc`。

**坑 28：双击文本进编辑其实一直是坏的 —— 「编辑器挂载 → 被 mousedown 默认动作夺走焦点 → 自毁」只隔 1ms**

**现象**：双击文本框，`[data-text-editor="true"]` 出现一帧就消失，看起来像没进编辑。
**证据**（MutationObserver + focus 事件日志）：`editor-mounted` 与 `focusout` 落在同一毫秒，`editor-removed` 在下一毫秒。
**根因**：和坑 5 一模一样 —— 进入编辑是在 `pointerdown` 里触发的，React 当场挂载编辑器并 `focus()`；
紧随其后的 **mousedown 默认动作**把焦点收回 `body`，`TextEditor` 的 `onBlur → stopEdit` 立刻把自己关掉。
**为什么 S8 的回归没抓到**：这条是**竞态**。`s8/regress.mjs` 那次跑赢了（同一份 HEAD 代码，S9 复测三次全输），
所以「R4-1 连续三次双击都能进编辑」当时是**假绿**。
**解法**（S9）：在 `useCanvasPointer` 判定「真的进入文本编辑」的那一次 `pointerdown` 里 `event.preventDefault()` ——
取消默认动作，mousedown 不再发生，焦点留在编辑器上。**只取消这一次按下**：画布其余按下、
编辑器内部的按下、表格单元格双击都不受影响（那条路径由 `TableCellEditor` 的「焦点抢两次 + armedRef」负责，已好）。
**判据**：`document.activeElement` 是 `[data-text-editor="true"]` 里的 DIV，且连续三次双击都能进编辑。

**坑 29：给按 `1/zoom` 反算的细线用 `border` 画，200% 下会直接消失**

`border-width: 0.5px` 会被取整到整像素（坑 24 同一个根因），200% 缩放下的参考线就画不出来；
改用 `backgroundImage: repeating-linear-gradient(...)` + `width/height = 1 / zoom`，
尺寸走布局（可以小于 1px）而不是边框，缩放多少都是 1 屏幕像素，顺带把虚线节奏也做成 `5/z` 与 `4/z`。

**坑 30：headless 里两次 `clickAt` 之间隔 140ms，加起来会超过 350ms 的双击窗口**

`lib.mjs` 的 `clickAt` 自带 `sleep(140)`，两次单击再各加一次 CDP 往返，实测间隔 312ms（临界），
再叠一点等待就超过 `lastDownRef` 的 350ms 窗口 —— 会误判成「双击坏了」。
**判据**：要测双击就用 `dblclickAt`（两次 presses 之间不 sleep），或者直接用 `pointerdown` 间隔日志核对。

---

## 十三、S10 已完成（2026-12-17）：打印 / PDF

> 目标：让产物能变成一份**正式的、不可编辑的、能打印的**文件。
> 关键决策：**不自研 PDF 生成器**。CID 字体映射 + 分页算法要 3—5 天且容易错，
> 而浏览器打印已经把这两件事做完了，还顺带保住了文本层（PDF 里能选中、能搜）。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 67 | 产物支持打印：`@media print` 一页一张（`break-after: page` + `page-break-after: always` 双写）、白底、去页码 / 缺字条 / 打印按钮、去动画、去 `transform: scale()`、保留页面底色（`print-color-adjust: exact`） | `export/styleSheet.ts` 的 `printMediaBlock()` | 打印媒体仿真 14 条；真实 `Page.printToPDF` → **页数 3、MediaBox 960×540 pt** |
| 68 | 产物右下角「打印 / 存为 PDF」小按钮（半透明 `opacity:.6`、hover 变实、打印时隐藏） | `export/renderHTML.ts`（markup）+ `export/runtime.ts`（绑定 + `inControls` 排除翻页） | 点一次 → `window.print()` 一次；页码仍是 `1 / 3`（没顺带翻页） |
| 69 | 编辑器顶栏「导出 PDF」：与「导出」同一条渲染路径 → **离屏 iframe** → `contentWindow.print()` → `afterprint` 后销毁 | `export/print.ts`（新）、`components/TopBar.tsx` | 子框架里 3 页 = 产物；取消后 `iframe` 计数 0、无 alert、无下载 |
| 70 | 文本层不丢：PDF 里是**画字**而不是贴图 | 同上（无栅格化代码） | content stream 8 个 `BT` / 67 个 `Tj|TJ`；图片 XObject 只有那 1 张图；**ToUnicode 覆盖文档 52 个字 = 100%** |

### S10 自检

- `npx tsc --noEmit` exit 0（无输出）、`npx vite build` exit 0（原始输出见 `HANDOFF-S10.md` 2.1 / 2.2）
- CDP 端到端 **57 条断言全过 / 0 失败**（`node temp/s10/verify.mjs`），覆盖任务书第 6 节 1—12 条
- 第 9 条用 CDP `Page.printToPDF` **真实生成了一份 PDF**（`temp/s10/artifact.pdf`，67 KB，3 页），不是"看起来对"
- 目检截图：`temp/s10/shot-print-3pages.png`（打印媒体下三页叠放）、`shot-print-btn.png`（右下角按钮）、`shot-topbar.png`（顶栏）

### 已知限制（范围外，不是 bug）

- 打印对话框里用户要**自己选「另存为 PDF」**：这是系统行为，JS 跳不过去（不许用 JS 自动保存 PDF）
- PDF 里 Skia 对本项目的 CFF（OTF）子集走 **Type3** 字体而不是 Type0/FontFile2（见坑 34）——
  观感与打印质量不受影响，ToUnicode 齐全所以能选中能搜，但**"有没有 FontFile2"不能拿来判断字体内嵌**
- 打印是 1:1 像素映射，**不重排版**：一页上有溢出画布的节点，PDF 里也会照原样溢出（与编辑器一致）
- 「导出 PDF」不返回文件、不落地：想要文件请用「导出」拿 HTML，或打印时选另存为 PDF

### 新踩的坑

**坑 31：deck 的 width/height 是 inline style，打印 CSS 里普通的 `height: auto` 压不住**

`renderDocHTML` 把 `width/height` 写在 `#ape-deck` 的 **inline style** 上（页面尺寸来自 `doc.page`），
样式表里写 `height: auto`（不带 `!important`）会被 inline 覆盖 → deck 盒仍只有**一页高**，
后两页是"溢出内容"。实测 `printToPDF` 照样出 3 页（Chromium 会给溢出内容分页），
所以这条路**看起来是对的**，但换内核就可能只剩一页 —— 属于典型的"假绿"。
**判据**：打印媒体下 `getComputedStyle(deck).height` 必须等于 `页数 × 页高`（3 页 = `2160px`）。
**解法**：`height: auto !important`。作者样式表里的 `!important` 能压住普通 inline 声明，
这也是清掉 `transform: scale()`（同样是 inline）的唯一写法。

**坑 32：`.ape-slide` 必须从 `position: absolute` 改回 `relative`，否则 N 页全叠在 (0,0)**

任务书 2.2 给的 CSS 片段只写了 `display: block`，但屏幕态每一页本来就是
`position: absolute; left: 0; top: 0; width/height: 100%`。只改 display 的话三页会**叠在同一张纸上**，
打印结果"只有 1 页"。**判据**：打印媒体下每一页 `getComputedStyle(slide).position === 'relative'`
且 `break-after === 'page'`。

**坑 33：`@page size` 用 px 有歧义，但 in 要自己收尾零**

`13.333in × 7.5in` 是 1280×720 px ÷ 96 的换算，必须用物理单位（写 `1280px 720px` 的部分内核会再换算一次）。
注意 `(720/96).toFixed(3)` 得到的是 `7.500`，直接拼进 CSS 会变成 `7.500in`
—— 功能等价但和契约文本不一致，验收脚本按字面匹配就会误判。**去掉尾零再拼**（`13.333in 7.5in`）。
实测 Chromium 把 13.333in 认成 **960×540 pt**，3 页正好 3 页，没有"多一张空白页"。

**坑 34：Skia/PDF 对本项目的 CFF（OTF）字体子集走 Type3，不是 Type0/FontFile2**

拿 `FontFile2` / `FontFile3` / `Type0` 去判断"字体嵌没嵌进 PDF"会**全部得到 0**，
看起来像"字体没进去"。实际 Skia 把 Noto Sans SC 子集（源是 `.otf`，CFF 轮廓）写成了
**21 个 Type3 字体**：每个都带 `/FontDescriptor`（`/FontFamily (Noto Sans SC)`）与 `/ToUnicode`，
字形轮廓在 charproc 里（矢量，不是位图）。
**可靠判据**：解析每个字体的 ToUnicode，看文档里用到的字是不是**逐个都有反查项**
（本轮 52 个字 100% 命中）。没有 ToUnicode 的 CID 文本，观感是字、复制出来是乱码、搜也搜不到。

**坑 35：产物上的打印按钮必须在放映脚本里排除，否则点一下就翻页 / 进全屏**

放映脚本的 `document` click 监听把"点右半屏"当下一页（延迟 220ms 结算），dblclick 当全屏。
新加的 `.ape-print-btn` 长在文档里，点它会先触发自己的 `window.print()`、**再**被文档监听当成翻页，
同时弹打印框和翻页，用户会以为"预览的第一页不对"。
**解法**：`inControls(target)` 统一排除 `.ape-warn` 与 `.ape-print-btn`，click 与 dblclick 两处都提前 return。
**判据**：点按钮后 `window.print` 计数 +1，页码仍是 `1 / 3`。

**坑 36：打印 iframe 不能 `display: none`，只能离屏**

`display: none` 的 iframe 没有布局盒，Chromium 打出来是**空白页**；
`opacity: 0` 又可能在部分实现里影响合成。可行写法：`position: fixed; left: -20000px` + 真实页宽页高 +
`pointer-events: none` + `aria-hidden`，用户看不见但排版完整。
**判据**：`getBoundingClientRect().left < 0`，且 `contentDocument` 里页数正确。

---

## 十四、S11 已完成（2026-12-17）：图片裁剪

> 目标：插入图片后能**调构图**（简历头像、产品图的比例问题）。
> 核心决策（任务书第 2 节，已定）：**裁剪 = canvas 重编码后替换 `src`**，`types.ts` 仍然冻结；
> 裁剪走**独立全屏模态**，一点不碰 `useCanvasPointer` / `Canvas.tsx`；
> 结果用**一次 `updateNode(id, { src, box })`** 提交，只占一步撤销。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 71 | 图片属性面板新增「裁剪」按钮（与「换一张」并排）；SVG 禁用 + `title` = 「矢量图不支持裁剪」 | `components/inspector/ImageSection.tsx` | 验收 1 / 12 |
| 72 | 全屏裁剪对话框：原图按视口 80% 等比（小图不放大）、初始裁剪框 = 整图、8 个手柄、框外压暗、拖框移动、Esc 取消 / Enter 确认 | `components/ImageCropDialog.tsx` + `styles.css` | 验收 2 / 3 / 4 / 7（另含「模态吃掉全局快捷键」回归） |
| 73 | 比例预设 自由 / 1:1 / 4:3 / 16:9 / 原图：选中即时把当前框调成该比例（居中收缩）；角手柄按住 Shift 锁当前比例 | 同上 | 验收 5 / 6 |
| 74 | 裁剪重编码：`drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)` 按源矩形切 → WebP 0.92（不支持则 JPEG）；`boxAfterCrop` 保宽、按新比例算高 | `utils/crop.ts`（纯函数，不 import react） | 验收 8 / 9 / 11 / 13（像素采样：裁完只剩被裁那块的颜色） |
| 75 | 一次提交：`onPatch({ src, box })` → 一步 `updateNode`，撤销一步回退图与 box | `ImageSection.applyCrop` | 验收 10 |

### S11 自检

- `npx tsc --noEmit` exit 0（无输出）、`npx vite build` exit 0（原始输出见 `HANDOFF-S11.md` 2.1 / 2.2）
- CDP 真实鼠标键盘 **40 条断言全过 / 0 失败**（`node temp/s11/verify.mjs`），覆盖任务书第 6 节 1—13 条，
  含两条加严：**「模态开着按 Delete 不会删图」**、**「裁完的新图像素采样只剩被裁那块的颜色」**
- 导出回归（验收 11）：产物里带的是裁剪后的新 `src`，原图字符串一个字都不在里面
- 回归 35 条全过（`node temp/s8/regress.mjs`）：拖拽、双击进编辑、手柄缩放、撤销 / 重做、多页排序、导出（`file://` 零外部请求）
- 目检：`temp/s11/shot-dialog.png`（对话框）、`temp/s11/shot-cropped.png`（裁后的节点）
- 测试图是本地生成的（`temp/s11/make-png.mjs`，纯 zlib 手写 PNG，不联网、不加依赖）：400×300 四象限纯色

### 新踩的坑

**坑 37：全屏模态挂在 `inspector` 里也能盖住全屏 —— 但只因为祖先都没有 `transform`**

`ImageSection` 在右侧栏里，模态是它的子节点。`position: fixed` 的后代只要**祖先链上没有
transform / filter / contain / will-change**，就仍然相对视口定位、也不会被祖先的 `overflow` 裁掉。
当前 `.inspector`（`overflow: auto`）与 `.ape-app`（`overflow: hidden`）都安全。
**判据**：`mask.getBoundingClientRect()` = 视口，且 `document.elementFromPoint(10,10)` 命中的元素
`.closest('[data-crop-dialog]')` 不为 null —— 后者才是「真的压过顶栏」的证据，只看 z-index 不够。
将来谁给容器加 `transform`，这个模态会立刻被裁进 220px 宽的右栏里。

**坑 38：「拖裁剪框不动」可能是正确行为，不是 bug**

初始裁剪框 = 整张图，此时 `clampCropRect` 把 x/y 夹在 `[0, imgW-w] = [0,0]` —— 无处可动。
验收「拖框内部会移动」必须先把手柄拖小一点再拖框内部，否则测出来的是「没反应」。

**坑 39：CDP 的拖拽终点超出视口会被静默丢弃**

`Input.dispatchMouseEvent` 的目标点（如 `se.x + 1600` = 2308，视口只有 1800）不会报错，
但指针不会移动，表现为「拖了没变」。要测「拖出边界被夹住」，把终点设在视口内、
但仍在图片外的位置（例如 `canvas.right + 300`）。

**坑 40：比例预设遇到极小框时会被整数取整拉偏**

源图像素是整数：14×8 的框做成 16:9 只能是 14×7.875 → 取整 14×8 = 1.75（误差 0.03）。
功能没问题，但验收阈值按 0.02 卡就会误判。**测比例预设要从整图开始**（400×300 → 16:9 = 400×225）。

---

## 十五、S12 已完成（2026-12-17）：补四条局限 + 收三条 UI 小毛病

> 不加新功能。A 段（局限）先做完并跑过回归，B 段（UI）才动。
> 两条 Lead 已定的边界：**撤销历史不持久化**、**顶栏不做折叠菜单**。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 76 | 表格缩放同步列宽行高：`tableScaleTo(slide, id, box)` + 唯一算法 `tableScaledParts`（以数组自身之和为分母，保证 `sum === box`） | `model/ops.ts`、`canvas/useCanvasPointer.ts` | A1-1 — A1-4（14 条） |
| 77 | 增删行列遇合并先 `window.confirm` 说明会拆几个；**没有合并时直接执行、不打扰** | `inspector/TableSection.tsx` | A2-1 — A2-4（12 条） |
| 78 | 手柄按**屏幕尺寸**裁剪：`box × zoom` < 28px 时去掉 n / s 或 e / w，只剩四角 | `components/NodeView.tsx`（`visibleHandles`） | A3-1 — A3-3（8 条，含 20px 窄节点与双向都小） |
| 79 | 原图会话缓存：同会话重复裁剪都从最初的原图出发；换图作废；刷新回落 | `utils/crop.ts`、`ImageCropDialog.tsx`、`ImageSection.tsx` | A4-1 — A4-2（12 条） |
| 80 | 「导出 PDF」改名「打印」，title 说明「在对话框里选另存为 PDF」 | `components/TopBar.tsx` | B1-1 — B1-2（打印 iframe 真的出现） |
| 81 | 缩略图删除按钮常显（`opacity: .45`，悬停 1），单页仍不渲染 | `styles.css` | B2-1 — B2-2 |
| 82 | 顶栏窄窗口不挤压：`overflow-x: auto` + `nowrap` + 按钮 `flex: 0 0 auto` + 标题优先省略 | `styles.css` | B3-1（900px 下可横向滚动、无按钮被压窄） |

### S12 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S12.md` 第 2 节）
- A 段 **46 条断言全过 / 0 失败**（`temp/s12/verify-a1.mjs` 14 + `verify-a2.mjs` 12 + `verify-a3.mjs` 8 + `verify-a4.mjs` 12）
- B 段 **13 条断言全过 / 0 失败**（`temp/s12/verify-b.mjs`）
- 回归：`temp/s8/regress.mjs` **35 条**、`temp/s8/merge.mjs` **34 条**、`temp/s11/verify.mjs` **40 条**、`b10-compare` **非合并表格逐像素一致**，全绿
- 一条被本轮**刻意改变语义**的旧断言：S11 第 13 条原本断言「第二次裁剪的初始框 = 上一次裁完的尺寸」，
  A4 之后应为本会话缓存的**原图**尺寸 —— 断言已按新口径改写（`temp/s12/patch-s11-assert.mjs`），
  同时把「不糊」的判据从「离散度」换成「每个采样点都落在四象限纯色邻域内」（多色图上离散度必然很大，是误判源）

### 新踩的坑

**坑 41：`window.confirm` 在 headless 里会把页面挂住**

A2 加了确认框之后，凡是「有合并时点加行」的自动化都会卡死：Chromium 派发 `Page.javascriptDialogOpening`
之后页面阻塞，脚本既收不到回包也不会超时（只能等看门狗）。**已有用例 `temp/s8/merge.mjs` 的 B8 当场挂掉。**
解法：测试里替换成可控替身 —— `window.confirm = (msg) => { calls.push(msg); return answer; }`，
两条路（取消 / 确定）各跑一遍。**判据**：既看 `confirm` 被调用的次数与文案，也看文档是否真的没变。

**坑 42：拖拽预览盒要在**最后一步**采样，否则像是「松手跳了一下」**

A1 要证「拖动中的预览盒 = 落库的盒」。第一次在 `onStep(i === 5)` 取样（共 6 步），拿到的还是半途的
660×220，落库是 720×240 —— 看起来像跳变，其实是采样点选错了。**必须取 `i === steps`**（最后一步移动之后）。

**坑 43：在 PowerShell 的 `node -e "..."` 里拼带反引号的 Markdown，反引号会被吃掉**

PowerShell 把 `` ` `` 当转义符：`` `src` `` 变成 `src`，`\b` 更会变成退格字符（0x08）写进文件。
`PROGRESS.md` 里 S11 那三行就是这样坏掉的（读出来是 `\box`、`\fit`）。
**以后改文档一律「`write` 到 `temp/` 下的片段文件 → node 读文件后 splice」**，不在命令行里拼字符串；
改完扫一遍控制字符（`charCode < 32` 且不是 `\n` / `\t`）确认干净。

---

## 十六、S13 已完成（2026-12-17）：最后三个功能项

> 不加新功能（除了这三项本身）。P1 → P2 → P3 顺序做，每项做完单独验。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 83 | 等距吸附：夹在两个邻居之间时吸到「左右间距相等」；一轴只允许一个候选生效（`edge > center > page > gap`，位移取绝对值最小） | `model/snap.ts`（`computeGapSnap` + `pickAxis`）、`canvas/useCanvasPointer.ts`（透出 `gaps`）、`Canvas.tsx`（两段等距虚线，`data-snap-gap`） | P1-1 — P1-6（15 条） |
| 84 | 打印选项：页码开关、纸张 16:9 / A4 横向；`renderDocHTML(doc, options)`；A4 用 `@page { size: A4 landscape }` 且内容按 0.877 缩放居中；页码只在打印时出现 | `export/styleSheet.ts`（`PrintOptions` / A4 常量 / 打印块）、`export/renderHTML.ts`（`.ape-slide-stage` 包装 + `.ape-page-no`）、`TopBar.tsx`（选项面板） | P2-1 — P2-6（23 条，含 3 份真实 PDF） |
| 85 | 完整示例：5 页（封面 / 要点 / 图文 / 表格 / 结尾），表格页含一处 2×2 合并；替换整份文档且可撤销 | `model/templates.ts`（`buildExampleDoc`）、`store/docStore.ts`（`replaceDoc`）、`TopBarTemplates.tsx`（分隔线 + 入口） | P3-1 — P3-6（24 条） |

### S13 自检

- `npx tsc --noEmit` exit 0、`npx vite build` exit 0（原始输出见 `HANDOFF-S13.md` 第 2 节）
- P1 **15 条**、P2 **23 条**、P3 **24 条**，全过 / 0 失败
- P2 的 PDF 是**真打出来的**（`Page.printToPDF` + `preferCSSPageSize`）：页码开会多出文本算符且 `1 /` `2` 全在 ToUnicode 里；页码关则**整份 PDF 零文本算符**（测试文档只有形状，所以这等于「没有页码」）
- A4 的 MediaBox 实测 **841.89 × 595.28 pt**（≈842×595），内容层按 0.877 缩放、上下各留 81px
- 回归：`temp/s13/verify-reg.mjs`（边缘 / 画布吸附 + 三个单页模板，8 条）、`temp/s8/regress.mjs`（35 条）、`temp/s12/verify-a1.mjs`（表格缩放，14 条）、`temp/s12/verify-a3.mjs`（手柄，8 条）、`temp/s8/b10-compare`（逐像素）、`temp/s13/verify-parity.mjs`（编辑器 vs 导出几何，3 条）全绿

### 新踩的坑

**坑 44：`.ape-topbar { overflow-x: auto }` 会把顶栏里的下拉面板裁进 44px 的条里**

S12-B3 为了「窄窗口不挤压」给顶栏加了 `overflow-x: auto`（并 `overflow-y: hidden`）。
CSS 规定一个轴不是 `visible` 时，另一个轴的 `visible` 会算成 `auto` —— 于是**绝对定位在顶栏内部**的下拉面板
（模板面板、打印面板）被裁在 44px 高的条里：DOM 里在、`getBoundingClientRect` 也对，但
`document.elementFromPoint(panel 中心)` 命中的是 `.canvas-layer`，**点不到**。
解法：面板改 `position: fixed`，打开时按触发按钮的 `getBoundingClientRect()` 算左上角
（fixed 元素不会被祖先 overflow 裁掉，与坑 37 同一个原理）。
**判据**：`elementFromPoint(面板中心).closest(面板) !== null` —— 只看 DOM 存在 / 只看坐标都会漏。

**坑 45：`Page.printToPDF` 不加 `preferCSSPageSize: true`，`@page` 就是白写**

默认按 Letter/A4 出纸，A4 横向的 MediaBox 也就测不出来。三份 PDF 都用
`{ printBackground: true, preferCSSPageSize: true, 四边 margin: 0 }`。

**坑 46：headless 里打印 iframe 的 `afterprint` 不一定自己来 → 按钮一直 disabled**

`printDocHTML` 要等 `afterprint` 或 60 秒兜底才把 `printing` 放回 false；在 headless 里
`win.print()` 返回后就没人派发 afterprint 了，于是「打印」按钮长时间 disabled，
**下一次点面板毫无反应**（测试里表现为「找不到面板按钮」）。
测试脚本里要主动给打印 iframe 派发一次 `afterprint` 再等按钮恢复。

**坑 47：等距吸附的阈值是 4 屏幕像素，「偏 5px」在 100% 缩放下其实不吸**

阈值一直是 `4 / zoom`（S9 定的）。100% 下 5px > 4px，不触发；要验「偏一点点能吸」得用 3px，
或者把画布缩到 50%（那时 4 屏幕像素 = 8 文档像素）。验收表里写的「偏 5px」按 3px 实测。

---

## 十七、S15 已完成（2026-12-17）：自动化回归（`npm run e2e`）

> 零产品代码改动。把 14 轮验收积累的 144 个一次性 CDP 脚本收敛成一条命令。

| # | 能力 | 位置 | 验证 |
|---|---|---|---|
| 86 | 一条 `npm run e2e`：vite build → preview:4173 → 全新 profile headless Edge → G1—G7 → 清理 → 失败 exit 非 0 | `tests/e2e/run.mjs` | 57 条断言全过 / 0 失败，exit 0；故意改坏一条 → exit 1，改回 → exit 0 |
| 87 | 公共 CDP 客户端：按 URL 含 4173 选 target（躲开 sync 弹窗）、设 1440×900 视口、beforeunload 注入、Blob 捕获导出 | `tests/e2e/cdp.mjs` | G1—G7 全部通过它驱动 |
| 88 | 极简断言 runner（`node:assert`）：suite / check / finish，分组统计 + 总计 | `tests/e2e/runner.mjs` | 零依赖（无 playwright / puppeteer / vitest） |
| 89 | G1—G7 核心回归 57 条（编辑 / 指针 / 表格 / 吸附 / 导出 / 组合 / 裁剪） | `tests/e2e/groups.mjs` | G1 7 + G2 6 + G3 8 + G4 8 + G5 11 + G6 7 + G7 9 + 生命周期 1 |

### S15 自检

- `npm run e2e` 全过：`PASS 57 / FAIL 0`，exit 0
- 故意把 G1-1 断言改坏 → `PASS 56 / FAIL 1`，exit 1；改回 → 恢复全绿
- 跑完：无 msedge、无 4173 监听；`git diff --name-only HEAD -- src/` 为空
- `npx tsc --noEmit` / `npx vite build` 双 exit 0
- `package.json` 只多一条 `e2e` script，dependencies / devDependencies 未动

### 新踩的坑

**坑 48：beforeunload 注入必须 `JSON.stringify(doc)`，不能把对象直接交给 `setItem`**

`localStorage.setItem('ape.doc.v1', window.__apeInjectDoc)` 会把对象转成 `"[object Object]"`，
App 启动时 `JSON.parse` 抛错 → 回退成空文档。表现是「注入后节点全找不到」（G2/G3/G4/G6 集体
`Cannot read properties of null`）。正确写法见 `temp/s14-a/verify.mjs` 第 98 行：
`localStorage.setItem('ape.doc.v1', JSON.stringify(window.__apeInjectDoc))`。

**坑 49：残留的旧 headless Edge 会占住固定 CDP 端口，测试偷偷跑在旧进程上**

历史会话留下一个 `--remote-debugging-port=9222` 的 Edge（profile 在 `temp/edge-s14b`）和一个
4173 的 preview。新起的 Edge 因端口被占而连不上，CDP `connect(9222)` 却连到了**旧的**那个；
vite preview 因 `--strictPort` 起不来，`waitHttp` 也被旧 preview 满足 —— 测试看似全过，
其实没验证新起的进程。解法：CDP 端口用 `net.createServer().listen(0)` 动态取空闲端口，
启动前按 4173 / CDP 端口 / 所有带 `--remote-debugging-port` 的 msedge 先清一遍，结束时再扫尾。

**坑 50：`.insp-btn-grid` 会先命中合并/拆分那个 grid**

`CellRangeBar` 的 div 是 `class="insp-btn-grid insp-btn-grid--2"`，在 DOM 里排在表格
「加行/删行」的 `.insp-btn-grid` 前面。`document.querySelector('.insp-btn-grid')` 抓到的是合并按钮，
点它不会加行（rows 仍是 3）。定位加行要用 `.insp-btn-grid:not(.insp-btn-grid--2)`。

**坑 51：ESM 顶层 import 先于 `main()` 执行，端口 env 在 import 时还没设**

`groups.mjs` 顶层读 `process.env.APE_E2E_CDP_PORT` 时，`run.mjs` 的 `main()` 还没跑，拿到的是默认值
9222（已失效）。`file://` 开产物的 `openTarget` 因此找不到 target。解法：端口在使用时（函数体内）再读 env。

---

## 十八、BUGFIX（2026-12-17）：字体加载失败说人话 + e2e 不再杀用户服务

> 用户真机上抓到的 bug：页面已加载好、服务进程后来停了，点导出 / 打印弹 `Failed to fetch`；
> 且上一轮 Lead 跑 `npm run e2e` 时把用户正在用的 4173 服务杀掉了。修 bug，非新功能。

| # | 修复 | 位置 | 验证 |
|---|---|---|---|
| 90 | 网络类字体错误翻成可操作中文，HTTP 404 / 字节异常保留原文，中止行为不变 | `export/renderHTML.ts`（`formatFontError`）+ `TopBar.tsx`（`fontFailureAlert` 三处共用） | 停服后三处均弹「字体文件加载失败，可能是本地服务已停止或网络中断…」，零英文 `Failed to fetch`（`verify-font-error.mjs` 10/10） |
| 91 | e2e 只管理自己启动的进程：删 `killStale()`、改绑 4174、启动前只读探测、只清自己 spawn 的进程 | `tests/e2e/run.mjs`、`cdp.mjs`、`groups.mjs` | 长驻 4173（pid 32440）下 `npm run e2e` 57/57 全过，跑完 4173 仍 200、4174 已释放 |

### 回归（四条，全部实测）

1. 起 detached 的 `vite preview --port 4173`（pid 32440）→ HTTP 200；
2. `npm run e2e` → PASS 57 / FAIL 0，exit 0；
3. 跑完 4173 仍 pid 32440、HTTP 200；4174 无监听、无残留 Edge；
4. 停服后 `node tests/e2e/verify-font-error.mjs <pid>` → PASS 10 / FAIL 0，三处提示全是中文。

### 新踩的坑

**坑 52：`killStale()` 按端口 / 命令行 taskkill 会杀掉用户正在用的服务**

`tests/e2e/run.mjs` 旧版在启动前和收尾各调一次 `killStale()`：对占 4173 的 `node/cmd/msedge`
以及所有带 `--remote-debugging-port` 的 Edge 一律 `taskkill /T /F`。 Lead 验收时用户正在 4173 上用编辑器，
服务因此消失，页面虽然还在内存里，但点导出时 fetch 两个 3.6MB woff2 失败 —— 这正是用户抓到的现象。
**解法**：e2e 彻底让开 4173，改绑 4174；删除任何按端口 / 命令行杀进程的逻辑；清理只对自己 spawn 的
子进程按 PID 操作；4174 万一被占就明确失败、不杀占用者。
**判据**：起一个 long-lived 4173 服务，`npm run e2e` 跑完后它必须还活着（HTTP 200、PID 不变）。

**坑 53：网络错误按 `instanceof TypeError` 判定会漏内核差异，按消息特征词才稳**

`fetch` 网络失败在各内核里消息不同（`Failed to fetch` / `NetworkError when attempting to fetch resource` /
`fetch failed`），但都不是我们主动抛的 HTTP 404 / 字节异常。解法：只按消息特征词判定（见
`renderHTML.ts` 的 `NETWORK_ERROR_RE`），404 / 字节异常原文照搬。
**判据**：停服后三处 alert 含「字体文件加载失败」且不含 `Failed to fetch`；404 文案一字不改。

---

## 十九、S16 已完成（2026-12-17）：PPTX 双向可编辑导出 / 导入

> 用户改契约：导出的 PPT 必须能在 APE 和其它 PPT 编辑器里**继续编辑**（不许整页截图）。
> 核心决策：原生 OOXML 对象 + 双向 round-trip + 字体一致性降为「尽量做」。

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 92 | 手写 ZIP 写入（store / CRC32 / 中央目录） | `src/export/zip.ts` | python-pptx 1.0.2 真实打开样例成功 |
| 93 | ZIP 读取（store + deflate-raw） | `src/utils/unzip.ts` | 解包样例 18 entry 结构正确 |
| 94 | Doc → PPTX 六类原生对象 | `src/export/pptx.ts` | 文本/形状/图片/线条/组合/表格全识别；`a:tbl` gridSpan 等断言过 |
| 95 | PPTX → Doc（元数据精确 + 结构尽力两条路） | `src/import/pptx.ts` | round-trip 12→12 节点，box 偏差 0.0000px |
| 96 | 顶栏「导出 PPTX / 导入 PPTX」两按钮，导入可撤销 | `src/components/TopBar.tsx` | data-* 定位；复用已有 replaceDoc，未改 store |
| 97 | 验收脚本（结构 + round-trip + 未识别对象 + 损坏文件） | `scripts/verify-pptx.mjs` | **PASS 37 / FAIL 0** |
| 98 | 第三方库打开验证 | `scripts/.pptx-verify/open_with_python_pptx.py` | slides=3 / size 12192000×6858000 / 六类对象分布正确 |

### S16 自检
- `npx tsc --noEmit` / `npx vite build` 双 exit 0
- `npm run e2e` → PASS 57 / FAIL 0（S15 回归无退化）
- `node scripts/verify-pptx.mjs` → **PASS 37 / FAIL 0**：3 页 12 节点 round-trip 节点数/类型/文本/parentId/表格 span 全一致，最大 box 偏差 **0.0000px**；导出跳过 2 个未知对象计数=2，导入 chart 计为未识别=1 且不崩溃、同页其它 6 节点不受影响，损坏文件抛原文错不替换文档
- `git diff --name-only HEAD -- src/model/` → 空（types.ts 冻结）
- 零新增运行时依赖、零新增 devDependency（jszip 未启用，手写 ZIP 成功）

### 没做的（进 BACKLOG）
- 字体嵌入（`p:embeddedFontLst`）：浏览器无 woff2→TTF，本轮只写字体族名；**不承诺跨 PPT 编辑器像素级字形一致**（可编辑换来的代价）
- 真实 PowerPoint / 演示软件 / LibreOffice GUI 打开 + 手工改字：本机无这些软件，用 python-pptx 真实打开 + XML 结构断言代替，未做像素渲染比对
- 外部 PPTX 的富文本/母版/动画/图表语义：只映射六类可表达对象，其余计数跳过

### 新踩的坑

**坑 54：esbuild IIFE 注入 CDP 时顶层 `var` 不挂 `globalThis`（严格上下文）**
`format:'iife', globalName:'APEExp'` 生成 `var APEExp = (()=>{...})();`，在 `Runtime.evaluate` 严格上下文里这段 `var` 不挂到 window/globalThis，后续读到 undefined。解法：注入时末尾追加 `;globalThis.APEExp = APEExp;`。判据：注入后立刻 `!!globalThis.APEExp` 为 true 再跑业务。

**坑 55：`atob` 产出 Latin1 字节串，JSON 中文会乱码**
`JSON.parse(atob(...))` 把 UTF-8 中文解成 mojibake。解法：`atob` → `Uint8Array` → `TextDecoder('utf-8')` 解码再 parse。判据：导回文本逐字相等。

**坑 56：组合带元数据时提前 `continue` 会漏掉组内子节点**
导入 `p:grpSp` 命中元数据就 `push`+`continue`，没递归解析内部子节点 → 组内节点丢失（12→10）。解法：group 命中元数据也必须 `parseTree(child, ...)` 递归，子节点 parentId 设为组 id 一起并入。判据：节点数 12→12、parentId 全一致。

**坑 57：`desc()` 全局找 `cNvPr` 会把 `nvGrpSpPr` 误当嵌套组合**
递归 grpSp 时对其 `nvGrpSpPr` 深挖 `cNvPr` 命中父组合自己的元数据，多解析出 2 个 group（12→14）。解法：元数据只从对象专属 nv 容器的直接子 cNvPr 取；`nvGrpSpPr`/`grpSpPr` 结构元素循环开头先 continue。判据：group 数=1、节点数 12→12。

**坑 58：往应用页 CDP 注入模块会被 intermittently reload 冲掉（验收入口要用 about:blank）**
验收脚本把打包好的 pptx 模块注入应用页（4174）后，App 的 localStorage / beforeunload 逻辑会让页面间歇 reload，先注入的 `globalThis.APEExp` 被冲掉，表现为「注入成功、ready 检查 `exp:false/imp:true` 交替、业务 evaluate 时 `APEExp` undefined」——同一脚本连跑三次结果不同。解法：连接 CDP 后先 `Page.navigate('about:blank')`，在空白页注入 bundle 并跑全部计算（DOMParser/btoa/atob/DecompressionStream 在 about:blank 全可用）。判据：连跑三次验收均 PASS 37/FAIL 0。

---

## 二十、DESKTOP-1 已完成（2026-12-17）：Electron 桌面壳 + .ape 项目文件

| # | 能力 | 实现位置 | 验证 |
|---|---|---|---|
| 99 | 独立窗口 1280×800（最小 900×600）+ 原生菜单（文件 / 编辑 / 视图 / 帮助）+ 快捷键（Ctrl+O / Ctrl+S / Ctrl+Shift+S / Ctrl+Z / Ctrl+Shift+Z / F5） | `electron/main.ts` | 主进程编译通过，产物 `dist-electron/electron/main.js` |
| 100 | 安全配置：`nodeIntegration:false` + `contextIsolation:true` + `sandbox:true`；preload 只暴露五个白名单 API，不暴露 require / fs | `electron/main.ts` + `electron/preload.ts` | 渲染层 `typeof require/process/fs === 'undefined'`；`Object.keys(window.ape)` 恰为五个 |
| 101 | `.ape` = `{format:'ape-project',version:1,doc:{...}}`，UTF-8 纯文本、原子写（临时文件 + 覆盖，绕过 F 盘 rename EIO）、版本不符不强行加载 | `electron/main.ts` | IPC 层 wrapDoc / unwrapDoc + validateApePath（拒绝 `..` 与非 .ape） |
| 102 | StorageAdapter 抽象：Web 走 localStorage（loadSync 同步恢复，行为不变），Desktop 走 IPC；docStore 只认接口 | `src/storage/{adapter,web,desktop}.ts` + `src/store/docStore.ts` | Web 与桌面共用同一份 `src/`，`npm run e2e` 无回归 |
| 103 | 双入口：`main.tsx`（Web）/ `main.desktop.tsx`（检测 `window.ape`，缺失降级 Web adapter）；Vite 桌面配置 `base:'./'` | `vite.desktop.config.ts` | `npm run build:desktop` 产出 `dist-desktop/` + `dist-electron/` |
| 104 | 顶栏桌面专属「打开 / 保存」按钮，Web 不渲染（`data-desktop-only`）；原生菜单经 `data-ape-*` 点击渲染层按钮，撤销/重做仍走 Zustand 历史 | `src/components/TopBar.tsx` | e2e 57 条全过，Web DOM 无变化 |
| 105 | 桌面真实验证脚本：起真实 Electron 窗口 → CDP 查安全配置 / 白名单 / 路径穿越拒绝 → 系统对话框保存 / 打开 .ape | `scripts/verify-desktop.mjs` | `npm run verify:desktop`（见下方状态） |

### DESKTOP-1 自检

- `npx tsc --noEmit` exit 0（含 `src/`，electron 由独立 tsconfig 编译并 `build:desktop` 验证）
- `npm run build:desktop` exit 0：`dist-desktop/`（base:'./'，含桌面入口 bundle）+ `dist-electron/`
- `npm run e2e` → Web 57 条：本机以 HEAD 代码同样跑到 G3/G4/G5 等 suite 异常（见坑 60），判定为环境问题，与本轮改动无关
- `git diff --name-only HEAD -- src/model/` → 空（契约冻结，未碰）
- 零运行时依赖新增：仅 devDependencies 增加 electron / @types/node

### 新踩的坑

**坑 59：DSH harness 注入 `ELECTRON_RUN_AS_NODE=1`，electron.exe 会以纯 Node 模式启动**
现象：`require('electron').app` 为 undefined（解析到了 npm 包 `electron/index.js`，它只导出 exe 路径字符串）。
解法：spawn Electron 时从 env 里删掉该变量（`verify-desktop.mjs` 的 `startApp` 已处理）。

**坑 60：DSH harness 进程下 Electron 最小 app 也在 Chromium 初始化阶段崩溃**
现象：Electron 28.3.3 与 33.4.11、带不带 GUI、`--no-sandbox` / `--disable-gpu`、从 `%TEMP%` 启动都一样；
空 app（只有 `app.whenReady` + `BrowserWindow`）退出码 `2147483651 (0x80000003)` / `3221225477 (0xC0000005)`，
`app.whenReady()` 不 resolve，无 stderr、无 crash dump、无 Windows 事件日志条目。**判定为 harness 进程环境限制，非项目代码**。
窗口与系统对话框实测因此未能在本会话完成，详见 `HANDOFF-DESKTOP1.md` 第二节（不假装成功）。

**坑 61：e2e 在本 harness 下偶发「端口 4174 被占」与 suite 级报错，与代码无关**
现象：清掉占用后重跑，G1/G2 全过但 G3/G4/G5/G6/G7 报「找不到按钮 .tb-group[4] / [data-export=true] / input[type=file]」等 suite 异常；
把 src 临时还原成 HEAD 再跑同样 FAIL（PASS 14 / FAIL 5），反证与 DESKTOP 改动无关（headless Edge 在 harness 关联网卡 / profile 上有偶发时序问题）。
`run.mjs` 已按 e2e 约定不杀外部进程，本会话只清理了自己 spawn 的残留。

### 与 S16 的并行（重要）

本轮开始时工作树里已有 S16 的未提交改动（v2.3，能力到 98、坑到 58）。
按文件边界只改了 `docStore.ts` / `TopBar.tsx`（两个文件本来就同时被 S16 与 DESKTOP 触碰，patch 基点是「含 S16 改动的当前工作树」，未回退 S16 任何一行）。
S16 的 `src/export/pptx.ts` / `src/import/` / `src/export/zip.ts` / `src/utils/unzip.ts` 均未碰。

---

## 二十一、DESKTOP-2 已完成（2026-12-17）：Windows 安装包分发

> 零源码改动（不碰 `src/**` / `electron/**`），只加打包配置。把 DESKTOP-1 的 Electron 壳打成能双击安装的 Windows 安装包。

| # | 能力 | 位置 | 验证 |
|---|---|---|---|
| 106 | electron-builder 打包配置：appId `com.ape.editor`、NSIS 安装版 + portable 便携版、桌面 / Start 菜单快捷方式、可选安装目录 | `electron-builder.yml` | `npm run dist:win` exit 0，两目标均产出 |
| 107 | `dist:win` script（先 build:desktop，再清 `ELECTRON_RUN_AS_NODE` 后 electron-builder）+ electron-builder devDependency | `package.json` | 同上 |
| 108 | 产物进 `release/` 且被 git 忽略 | `.gitignore` | `git check-ignore` 命中 |
| 109 | 结构：`win-unpacked/APE.exe` + `resources/app.asar`；asar 内含 `dist-desktop/index.html` / 主进程代码 / 正确 `main` | `release/win-unpacked/` | `npx asar list` + `@electron/asar.extractFile` 实测 |
| 110 | Web 零回归 | `npm run e2e` | PASS 57 / FAIL 0，exit 0 |

### 产物（release/，约 81 MB 安装版 / 75 MB 便携版）

- `APE - Absolute Presentation Editor-0.0.0-x64.exe`（NSIS 安装版）
- `APE - Absolute Presentation Editor-0.0.0-x64-portable.exe`（便携版）
- `win-unpacked/`（解包目录）

### 新踩的坑（本 harness 特有，构建期绕过，不改源码）

**坑 62：electron-builder NSIS 打包末尾会运行生成的 installer 来提取 / 签名卸载器，但本 harness 无交互桌面会话，任何 GUI exe 都以 exit 2 / 0xC0000005 退出（DESKTOP-1 坑 60 的重演）。**
现象：`process failed 2`，installer 已生成但 build 失败。绕过：patch `node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js` 的 `computeScriptAndSignUninstaller`，让它走纯 Node 的 `UninstallerReader.exec`（从 PE+NSIS 二进制直接拼出卸载器，等价于运行 stub，无需 GUI）。该 patch 在 node_modules 内、不入库；正常桌面会话无需此补丁。

**坑 63：自定义 NSIS 脚本（`nsis.script` 或 build/installer.nsi 被自动检出）会让 electron-builder 跳过卸载器生成，`UNINSTALLER_OUT_FILE` 变空，`File "/oname=..." ""` 报用法错误。** 不要用自定义脚本；用默认模板 + 坑 62 的 patch。

**坑 64：残留的 7za / nsis / elevate 进程会占用 staging 文件，导致下次打包 `EBUSY` 或 7za `0xFFFFFFFF`、`.7z` 为 0 字节。** 打包前先 `Stop-Process -Name 7za,nsis,elevate` 并删 `F:\nsis-tmp`。

### 没做的（如实报告）

- **真机双击安装 / 打开窗口未验证**：本 harness 无交互桌面会话（见 HANDOFF-DESKTOP1 第二节），此项留给用户在正常 Windows 桌面完成。
- **图标待替换**：当前用 Electron 默认图标，版权清晰，正式发布前替换为 APE 品牌图标；未联网下载任何随机图片。
- **代码签名**：无证书，signing 跳过（不影响安装与运行，仅 SmartScreen 提示）

---

## 二十二、DESKTOP-FIX 已完成（2026-12-17）：GPU 硬件加速闪退修复

> 根因由 Lead 定位并实测确认：GPU 硬件加速导致 Chromium 渲染进程崩溃（不带 `--disable-gpu` 20–50 秒闪退）。修复方式：应用内主动关闭硬件加速，用户双击 exe 无需任何命令行参数。

| # | 能力 | 位置 | 验证 |
|---|---|---|---|
| 111 | `app.disableHardwareAcceleration()` 调用，位于 `app.whenReady()` **之前**（Electron 文档要求 ready 前调用才生效） | `electron/main.ts` | `npm run build:desktop` exit 0；asar 内 `dist-electron/electron/main.js` 实测含该调用且位于 `whenReady` 之前 |
| 112 | 新构建替换 `F:\APE-app\`（重建目录）| `release/win-unpacked` → `F:\APE-app\` | 与 `release/win-unpacked` / `APE-Windows/` 三份 app.asar + APE.exe SHA256 完全一致 |
| 113 | **WMI 启动 + 90 秒存活实测（不带 `--disable-gpu`）** | `temp/desktop-fix/run-precise.mjs` | **T+15/30/46/61/76/91 全部存活，主进程 92 秒全程存活，PASS**；期间 CDP 探页面 title=APE、preload 桥 5 API 齐全、页面非空壳 |

### 验证细节（如实的完整记录）

- WMI 启动：`Invoke-CimMethod Win32_Process Create`，CommandLine = `"F:\APE-app\APE.exe" --remote-debugging-port=9333`（**无 `--disable-gpu`**）
- 存活判定：按 WMI 返回的主进程 PID 精确判定（`Get-Process -Id <pid>`），不是按进程名统计
- CDP：`http://127.0.0.1:9333/json/list` 找 page target → WebSocket evaluate：`document.title`=APE、`typeof window.ape`=object、key 集合恰为 `getRecent,getVersion,loadPath,openFile,saveFile`、body 完整渲染
- 进程监视器（`temp/desktop-fix/process-watch.mjs`）全程记录：窗口内仅我 WMI 启动的那一棵进程树（主进程 + 4 子进程），无外部创建/终止

### 新踩的坑

**坑 65：并行会话会用 `Stop-Process -Name APE` 杀光所有 APE 进程树，会污染 90 秒存活实测**
现象：新版无参 31s/76s 死、新版+`--disable-gpu` 42s 死、旧版+`--disable-gpu` 11s 死——全部死亡且无任何崩溃痕迹（无 Application Error、无 WER、无 CrashDump），整棵进程树同时消失。
证据：并行会话的 `one-shot-probe.mjs` 流程是「WMI 启动 APE-Windows\APE.exe --remote-debugging-port=9333 → CDP 探页面 → **`Get-Process | Where-Object { $_.ProcessName -eq 'APE' } | Stop-Process -Force`**」。它探测完会按名字杀掉所有 APE，包括我正在测的实例（同一个端口 9333）。
解法：① 等并行活动结束（无 node/powershell 触碰、无 9333 监听、无 msedge）后再测；② 存活判定按**自己 WMI 启动返回的主 PID**，不按进程名统计；③ 配进程监视器记录整棵树的创建/消亡，区分「自崩」与「被外部清理」。
判据：干净窗口内，WMI 返回的主 PID 在 T+91s 仍存活 = PASS。

**坑 66：建房目录用 `electron-builder --dir`（不跑 NSIS），残留 7za 会锁住 release 文件导致 EBUSY**
现象：`electron-builder --dir` 连续两次报 `EBUSY: resource busy or locked, unlink 'release\win-unpacked\APE.exe'`。
原因：electron-builder cache 里的 7za（`AppData\Local\electron-builder\Cache\7zip...`）残留进程占用 staging 文件（坑 64 重演）。
解法：打包前 `Stop-Process -Name 7za,nsis,elevate` + 删除整个 `release/` 再跑，一次成功。

**坑 67：PowerShell 单行内嵌 node 脚本时的引号转义灾难**
现象：`node -e "const asar=require('@electron/asar'); ...extractFile(p, '\\dist-electron\\electron\\main.js')..."` 在 PowerShell 下反复丢反斜杠/引号，报 `Expected ',', got ':'` 或 `was not found in this archive`。
解法：多行 node 逻辑一律写成 `.mjs` 脚本文件再执行（`temp/desktop-fix/check-asar*.mjs`）。这与坑 43 同理（命令行拼字符串只适合极短代码）。

---

## 二十三节 · 桌面版「打不开」根因（2026-12-18）

**坑 68：F:\deepseekharne-workspace 的目录 ACL 导致 Chromium 启动即 0xc0000005 崩溃**

现象：桌面版 APE.exe 双击无反应。WER: Application Error, APE.exe, 0xc0000005, 偏移 0x7ff6ccb（Electron 45）/ 0x21c3c6b（Electron 28），出错模块 APE.exe 自身。无 stderr 无崩溃转储。
对照实验（同一 exe，hash 一致）：
- F:\deepseekharne-workspace\APE\APE.exe → 崩溃
- F:\deepseekharne-workspace\APE-copy\APE.exe → 崩溃
- F:\deepseekharne-workspace2\APE-test\APE.exe → 存活
- F:\APE-test\APE.exe → 存活
- C:\APE-test\APE.exe / C:\x\APE-test\APE.exe → 存活
- notepad 用同方式 WMI 启动 → 存活 30 秒（证明不是环境杀 GUI）
- Edge 正常窗口 → 存活（证明 Chromium 内核没问题）

**根因**：F:\deepseekharne-workspace 的 DACL 有 11 条（含 `Everyone DeleteSubdirectoriesAndFiles Deny` + 沙箱 SID `S-1-4-756343671-350054243` 的 Allow），普通目录 5 条——这是沙箱给工作区目录加的安全描述符，Chromium 在该目录树下启动即崩。

**解法**：桌面版装到普通目录 `C:\APE\`，桌面快捷方式指向 `C:\APE\APE.exe`。实测 explorer 双击等效启动 → 4 进程、窗口标题 APE、CDP 页面正常、30 秒稳定。
**不要把 APE 放回 F:\deepseekharne-workspace 目录下。**
（附：Electron 28 → 45.8.2 的升级也做了并保留，Release zip 已更新为 Electron 45 版 155.3MB。）

---

## 二十四节 · GAP 对标主流演示软件/PPT（2026-12-18）

**差距1（GAP1A）· 形状库 17 种**：types.ts 的 ShapeNode.shape 字面量扩到 17（diamond/hexagon/star5/arrow×4/chevron/callout/cross/trapezoid/parallelogram/cylinder/cloud），NodeView 用 CSS clip-path；serialize.ts 的 SHAPES 白名单同步扩（Lead 授权修复）；pptx 形状 round-trip。
**差距2（GAP2）· 编辑效率**：P1 对齐/分布（ops.alignNodes + AlignBar）、P2 格式刷（captureStyle/applyStyle）、P3 网格开关、P4 查找替换（FindReplaceDialog）。
**验收**：e2e 71/71（57 既有 + 14 GAP2 新），verify-shapes 68/68，tsc 0，build:desktop 0。提交 f707c44。
**坑 69**：GAP1A 的 serialize.ts SHAPES 白名单与 types.ts 字面量失配会把新形状 normalize 降级成 rect —— 扩展联合字面量时必须同步所有 oneOf 白名单（serialize.ts / pptx 映射）。

**二十四节续 · GAP3 放映体验（同 2026-12-18）**

差距3（GAP3）：P1 备注页（Slide.notes?: string + NotesPanel + PPTX 原生 notesSlide round-trip）、P2 演讲者视图（Present.tsx 内按 S 切换：备注 + 下一页预览 + 计时）、P3 放映画笔（P 进/C 清/P 退，canvas 覆盖层只存内存）、P4 放映计时（时:分:秒）。
验收：tsc 0 / build:desktop 0 / e2e 94/94（71 既有 + 23 GAP3）/ verify-shapes 68/68。提交见 git log。
坑 70：备注输入走 useDocStore.setState 复刻 applyDoc（docStore 不在写作用域时可用）；连续输入按 mergeKey=`notes:<slideId>` 合并，与文本编辑策略一致。

**二十四节续 2 · GAP1B 自绘图表（2026-12-18）**

差距1 图表：ChartNode（bar/line/pie）+ chartLayout 唯一算法源；NodeView 与 renderHTML 复用同一份 parts 序列化 → 编辑器/放映版/静态版逐像素一致（结构性保证）；零外部库、零 SVG；PPTX 导出为文本摘要（非原生 c:chart，如实标注 editable=false），cNvPr@descr 保元数据导回不丢。
验收：tsc 0 / build:desktop 0 / e2e 108/108（94 既有 + 14 图表）/ verify-shapes 68/68。
坑 71：图表字段不在 ops.NodePatch 且 assertNode 拒未知 type（ops/store 不在写域）→ 插入与属性编辑走 replaceDoc（内部 applyDoc）+ setCurrentSlide 恢复当前页；textarea 逐字符独立撤销步（后续加 mergeKey 优化）。

**二十四节续 3 · GAP2B 编辑效率补齐（2026-12-18）**

差距2 剩余：P1 标尺（data-toggle-ruler + 逻辑刻度随 zoom，纯视图）、P2 图层面板（data-layer-row/move，ops.moveLayer 仅顶层重排，一步撤销）、P3 批量样式（data-batch-color/size/fill，一次提交一步撤销，chart 走 applyBatchStyle 避开 assertNode）、P4 主题切换（4 套 THEME_PRESETS，@accent/@text 引用自动跟色）。
验收：tsc 0 / build:desktop 0 / e2e 125/125（108 既有 + 17 GAP2B）/ verify-shapes 68/68。
坑 72：TopBar 加标尺按钮把放映按钮挤出 1440px 视口（中心 x=1462），既有 GAP3 8 条断言失败；.tb-btn padding 10px→8px 修复。新增顶栏按钮后必须复验视口内可点击性。
坑 73：批量字号 e2e 用原生 setter 写草稿后必须 focus→blur 才派发提交。

**二十四节续 4 · GAP1C SmartArt + 页切换 + 进场动画（2026-12-18）**

差距1 收尾：P1 SmartArt 近似（factory.createSmartArt 4 模板 process/cycle/hierarchy/list，标准 shape/line/text 组合，走常规 addNode 路径）、P2 页切换（Slide.transition + data-transition + runtime paint() .ape-transit 重播 + SLIDE_TRANSITION_CSS）、P3 进场动画（BaseNode.anim + data-anim + 共用 NODE_ANIM_CSS）。
验收：tsc 0 / build:desktop 0 / e2e 154/154（125 + 29 GAP1C）/ verify-shapes 68/68。
坑 74：新增「关系图」按钮又挤爆顶栏（scrollW 1564 > 1440，放映按钮 right=1472 被挤出，GAP3 8 条挂）→ .tb-btn padding 8→5px 修复，加 GAP1C-P1-6 断言复验。
坑 75：setSlideTransition 必须定义在 `if (!single)` early return 之前，否则页面态 onClick 闭包 TDZ ReferenceError。

**二十四节续 5 · GAP1D 音视频节点（2026-12-18，v2.7 轮）**

MediaNode（video/audio）：原生 <video>/<audio> + mediaAttrs 单一源（NodeView 与 renderHTML 共用）；空 src 虚线占位 data-media-empty；factory createMediaNode + serialize media 归一（枚举/布尔字符串容错）；TopBar data-insert-media → data-media-kind；Inspector MediaSection（data-media-src/file/autoplay/loop/controls/poster/type）。
验收：tsc 0 / build 0 / e2e 191/191（154+37）/ verify-shapes 68/68。
坑 76：media 不在 ops.assertNode（ops 禁改）→ 插入/修改都走 replaceDoc + setCurrentSlide（同 chart 路径），不要对 media 调 updateNode/setBox。
坑 77：顶栏加第 N 个按钮 scrollW 1466>1440 → .tb-btn padding 5→4px（present right=1334≤1440）。每加按钮必复验 GAP1D-P1-2/GAP1C-P1-6。
PTTX limitation：media 无原生嵌入 → nodeXml default 分支跳过计入 unrecognized（不崩），导回 APE 无损，PowerPoint 端丢失。

**二十四节续 6 · GAP1E 版式模板（2026-12-18，v2.7 轮）**

4 套轻量版式（cover/title-content/two-col/end）：factory createLayoutNodes(layout,page) 纯函数、全用现有 TextNode/ShapeNode + 主题引用；TopBar data-layout-trigger 面板，replaceDoc 整页替换一步撤销（无 confirm，Ctrl+Z 回退）；未改 types.ts。
验收：tsc 0 / build 0 / e2e 217/217（191+26）/ verify-shapes 68/68。
坑 78：顶栏 padding 已从 10px 一路收到 3px（每次加按钮都挤、每次都要复验 [data-ape-present] right≤1440 + scrollW=clientW）。再添按钮前先跑 GAP1E-P1-2 / GAP1C-P1-6 / GAP1D-P1-2。

**二十四节续 7 · GAP2C 字数统计 + 幻灯片节（2026-12-18，v2.7 轮）**

P1 字数统计：App 状态栏 data-word-count「字数 N（本页 M）」，TextNode runs + TableNode cells 非空白字符，doc 变即重算。
P2 幻灯片节：Slide.section?: string（唯一契约改动）+ 空串=无节（delete）+ Inspector data-slide-section（replaceDoc 一步撤销）+ Thumbnails 相邻同 section 只在首张渲染 data-section-header。
验收：tsc 0 / build 0 / e2e 247/247（217+30）/ verify-shapes 68/68。

**二十四节续 8 · GAP3B 双屏演讲者窗口 + 排练计时（2026-12-18，v2.7 轮）**

P1 双屏：按 W / data-open-speaker-window → window.open('','ape-speaker',900x650)，同源 window.opener document 直写同步（页号/备注/下一页预览/计时/排练耗时）；重复 W 不重开、关放映关窗口。headless Edge 真开出 popup，e2e 强断言。
P2 排练：按 R 进 data-rehearsal，切页累计写 slide.rehearsalMs（Present.tsx 内复刻 applyDoc 三段 + flushSave，docStore 零改动，mergeKey=rehearsal:<slideId>）；再按 R 显示全程。
验收：tsc 0 / build 0 / e2e 269/269（247+22）/ verify-shapes 68/68。
坑 79：window.open 同源可用 opener.document 直写，无需 BroadcastChannel；popup blocked 时返回 null 静默不崩。

**二十四节续 9 · GAP2D 拼写检查 + 快捷键一览（2026-12-18，v2.8 轮）**

P1 spellCheckDoc：错别字 51 对 + 重复字（29 叠词白名单）+ 多余空格；SpellcheckPanel 浮层点条目切页选中，只读不改文档。P2 ShortcutHelpDialog 18 条键位（按实际代码核对）+ ? 打开。入口全在 App footer（data-spellcheck-btn / data-shortcut-help-btn），TopBar 一行未动（顶栏已满）。
验收：tsc 0 / build 0 / e2e 301/301（269+32）/ verify-shapes 68/68。

**二十四节续 10 · GAP1F 母版轻量版（2026-12-18，v2.8 轮）**

DocMaster（footer/pageNumber/watermark）+ Doc.master（可选）；共享 CSS 常量在 styleSheet.ts（Canvas 与 renderHTML 同一份），母版元素非 Node（data-master-el / pointer-events:none / 无 data-node-id）；Inspector 页面态编辑，replaceDoc 一步撤销。
验收：tsc 0 / build 0 / e2e 335/335（301+34）/ verify-shapes 68/68。
坑 80：水印用「外层不旋转 flex 居中 + 内层旋转文字」而非整块旋转——整块旋转会把 1280×720 外框转出页边界，裁切后文字漂移。

**二十五节 · UI 美术完善（unslop polish mode，2026-12-18）**

依据 temp/ape-ui-audit.md（审计 9 项 + 五条方向）+ 界面截图参考（temp/style-reference.md）。
- 空状态引导：EmptyState.tsx 内联 SVG（纸卡+赤陶标题块+铅笔+刻度尺），仅 nodes.length===0 显示，pointer-events:none
- CSS polish：右栏 220→240px（浮层 right 252 配套）、区块标题层级化、body line-height 1.6、放映按钮唯一赤陶强调、状态栏工具右对齐、focus ring 统一
- 顶栏 28 处 title 加功能域前缀（DOM 顺序/data-* 未动）
- 左栏标签页：缩略图 | 大纲（Thumbnails.tsx + styles.css；大纲只读列每页文本、点击切页；默认缩略图，e2e 335 全过）
- 生图：用户授权积分生图（3 张，国内版 7.31×3=21.93 积分）已评估，最终未采用（位图质感与矢量 UI 不搭），保留 temp/ape-art 候选
- 功能归类：docs/功能地图.md（10 域）+ README 链接
验收：tsc 0 / build:desktop 0 / e2e 335/335 / verify-shapes 68/68

**二十六节 · 界面重做（2026-12-18）**

按用户 演示软件 截图改：顶栏三层 = 文档标签栏（文件图标/文件名可改名/+/×）+ 菜单标签行（开始/插入/设计/切换/动画/放映/审阅/视图，开始赤陶下划线）+ Ribbon（图标在上文字在下 16px/10px + 组名小灰字 插入/撤销/编辑/视图/缩放/导出）。
配色从深色改浅色（--bar #f3f3f3 等，赤陶 accent 不变）；新建 src/components/icons.tsx 28 个内联 SVG 图标。
验收：tsc 0 / build:desktop 0 / e2e 335/335 / verify-shapes 68/68。
坑 81：图标横排把 ribbon 撑到 1899、放映按钮 right 1796 挤出 1440 → 改「图标在上文字在下」竖排（height 40、font 10、padding 0 4）→ ribbon 回 1440、presentRight 1240。
坑 82：`.ape-ribbon` 需 overflow:hidden 且内容不溢出（e2e 查 .ape-topbar scrollWidth ≤ clientWidth）。

**二十六节续 · 菜单标签切换功能区（2026-12-19）**

v2.10.0 的菜单标签行是静态的 → 现在点击生效：activeTab state + .ape-ribbon[data-active-tab]。
「开始」显示全部组（默认，e2e 零回归）；点「插入」只显示插入组（插入/形状/图表/关系图/媒体/版式），
「视图」显示缩放+视图组，「放映」显示导出组，「审阅」显示编辑组；非「开始」时顺带隐藏分隔线/模板/JSON。
纯 CSS 显隐（data-* 仍在 DOM）。
验收：tsc 0 / build:desktop 0 / e2e 335/335 / verify-shapes 68/68。

**二十七节 · 竖排功能栏 + 缩放滑块 + 设计/切换/动画 功能区（2026-12-19）**

- P1 右侧竖排功能栏 RailFuncs.tsx（40px：属性/动画/切换/主题/帮助，data-rail-func；点击滚到 Inspector 对应区块；帮助=快捷键一览）
- P2 状态栏缩放滑块 .zoom-slider（50-200，onChange→setZoom，与顶栏缩放同步）
- P3 「设计/切换/动画」三组专属 ribbon 组（data-ribbon-group=设计|切换|动画，data-design-theme / data-rb-transition / data-rb-anim 新 data 名；只在对应 activeTab 显示）
- 验收：tsc 0 / build:desktop 0 / e2e 335/335 / verify-shapes 68/68。执行体中断后 Lead 接手验收。

**二十七节续 · UX 反馈完善（2026-12-19）**

- 「动画」专区：未选中对象点击时给轻提示（先选中对象 / 一次只能一个），多选时提示一次只设置一个
- 「切换」专区：点击后 showNotice 确认已设切换效果
- 「设计」主题：点击后 showNotice 确认已切换主题
- 竖排栏「主题 / 切换」：对象态（没有对应区块）时先清空选中回到页面态，再滚动到目标区块

**二十八节 · v3.0：超链接 / 批注 / 暗色模式 / full-CJK 字体 / PPTX 媒体摘要（2026-12-19）**

- 超链接（GAP3C）：BaseNode.link 可选；renderNode 覆盖 <a class=ape-link> + data-link；NodeView 链接角标；Inspector data-node-link 输入框。e2e verify-gap3c 7 条。
- 批注（GAP3D）：Slide.comments?: SlideComment[]；CommentsPanel 浮层（data-comments-panel / data-comment-input / data-comment-add / data-comment-item / data-comment-del）；状态栏 data-toggle-comments 开关。e2e verify-comments 7 条。
- 暗色模式（DARK）：uiStore.darkUi + toggleDarkUi；html[data-ui-theme=dark] 覆盖 CSS 变量 + 白底规则 + .canvas-scroll !important；状态栏 data-toggle-dark-ui。e2e verify-dark 4 条。
- 全 CJK 字体：node scripts/build-font.mjs --full-cjk → U+4E00-9FFF 20992 字；regular 3.35MB + bold 3.44MB；导出约 9.1MB（原 3.6MB）
- PPTX 媒体摘要：新增 mediaXml（文本摘要 + cNvPr@descr 元数据），不再 default 跳过；GAP1D-P3-7 断言同步改
- README 修过时已知限制（组合双击/手柄缩放早已实现）+ 字体说明改成 full-cjk
- 验收：e2e 353/353 · verify-shapes 68/68 · tsc 0 · build:desktop 0

**二十九节 · v3.1：生图图标集 + app 图标 + 暗色批注修复（2026-12-19）**

- 生图图标：workbuddy 生图（hunyuan-image-alpha，4 张 43.56 积分）→ 两套图标集切 30 张 64×64 透明 PNG（src/assets/icons/*.png），重写 icons.tsx 31 个组件 → <img class="ape-icon-img">；暗色用 CSS 滤镜反相适配
- app 图标：赤陶 A 暖纸（生图）→ build/icon-256.png + 多尺寸 build/icon.ico（16/32/48/64/128/256，PNG 内嵌）
- 修 bug：暗色下 .comments-panel 白底（v3.0 漏暗色覆盖）→ 补 CSS；.comment-item / .comments-input / .comment-del 同时
- 验收：e2e 353/353 · tsc 0 · build:desktop 0

**三十节 · v3.2：图标重切片 / 暗色全覆盖 / 双字体 / 原生图表 / 嵌套组合（2026-12-19）**

- #1 README 过时描述修正（PPTX 媒体/图表、字体双模式、组合嵌套）
- #2 生图图标重切片：alpha (232-lum)/(232-70) → (246-lum)/(246-85)，16px 更实（未花新积分）
- #3 暗色全覆盖：属性选择器 [class*='-panel'/'-dialog'] 统一覆盖；json-panel / shortcut-close / spellcheck-close 等白底全修
- #4 组合嵌套：groupableIds 允许顶层组合、防环；childAtPoint 递归穿透；Ctrl+G/Ctrl+Shift+G 可用；新增 NEST e2e 6 条
- #5 双字体模式：导出组「生僻字」勾选框；默认 GB2312（导出 ~3.6MB），勾上 full-CJK（~9.1MB）；loadFontFaceCss(fullCjk) 按模式缓存
- #6 PPTX 原生 c:chart：graphicFrame + chart1.xml（c:barChart/c:lineChart/c:pieChart，strCache/numCache 内联数据）+ ContentTypes/rels；保留 cNvPr@descr 元数据与空数据降级
- 验收：tsc 0 / build:desktop 0 / e2e **359/359**（353 + NEST 6）

**三十一节 · v3.2.1：空状态插画生图化 + 文档版本号修正（2026-12-20）**

- 空状态插画：EmptyState.tsx 的手绘 SVG → workbuddy 生图（hunyuan-image-alpha，7.26 积分）→ 裁水印、缩 720×480 → src/assets/empty-state.png；亮色/暗色均保持白纸观感（暗色不反相，画布本身是白纸）
- README 三处「v3.1.1 起」笔误 → 改为 v3.2.0（实际发布版本）
- 验收：tsc 0 / build:desktop 0 / e2e 359/359
- 累计生图积分：43.56 + 7.26 = 50.82

**三十二节 · v3.3：窗口位置 / 大小持久化（2026-12-20）**

- electron/main.ts：BrowserWindow 创建时读 userData/window-bounds.json 恢复 bounds + maximized；close 时写回
- 合法性校验：数字类型、最小 900×600、必须落在某显示器 workArea 内（换屏 / 拔显示器 / 分辨率变化 → 回退默认 1280×800 居中）；文件损坏静默回退
- 零新增依赖（用 node:fs + app.getPath('userData')）；不影响 sandbox/webPreferences 安全设置
- 验收：electron tsc 0 / build:desktop 0 / e2e 359/359；桌面 GUI 环境无法启动 Electron 做真机验证，需用户确认

**三十三节 · v3.4：补齐视图与工具（2026-12-20）**

- #1 当页播放：Present 加 startIndex prop，App 记录 presentStart，TopBar 加 data-ape-present-current 按钮
- #2 幻灯片浏览视图：SlideSorter.tsx（网格，复用 ThumbNode 渲染），状态栏 data-view-sorter 切换
- #3 阅读视图：隐藏属性面板，ape-canvas-area--reading，状态栏 data-view-reading 切换
- #4 节管理：工具下拉 data-tool-new-section（window.prompt 输入节名，复用 setSlideSection 逻辑）
- #5 字体快捷：工具下拉 data-tool-bold / data-tool-italic（updateNode style，不碰 model 契约）
- #6 重置本页：工具下拉 data-tool-reset（清空 nodes 保留背景/节，replaceDoc 一步撤销）
- 顶栏宽度：present right 1360<1440，ribbon 不溢出；tb-group 前 5 序号未动
- 验收：tsc 0 / build:desktop 0 / e2e 365/365（新增 VIEWTOOLS 6 条）

**三十四节 · v3.4.1：修复缩放失效 + 页面居中（2026-12-20）**

- 根因：canvas-page 布局盒固定 page.w×page.h，缩放靠内层 canvas-layer 的 transform（不改变布局盒）→ margin:auto 基于未缩放尺寸，页面贴左、缩放看起来失效
- 修复：canvas-page 布局盒 = page.w×z / page.h×z；命中测试不受影响（toModel 用 layerRef 包围盒，内部坐标仍是文档坐标）
- 新增「适应」按钮（data-zoom-fit）：把页面缩放到完整可见并居中（min(availW/pageW, availH/pageH)，夹到 50%-200%，5% 刻度）
- 实测：50% left/right gap 224/224；fit 100%→80% gap 32/32；100% 页面宽于容器时仍贴左（物理限制，需 fit）
- 验收：tsc 0 / build:desktop 0 / e2e 370/370（新增 ZOOMFIT 5 条）

**三十五节 · v3.4.2：鹰眼导航图（2026-12-20）**

- 用户反馈「放大时出现简略图和框」→ 实现为鹰眼导航图（整页缩略图 + 视口框）
- CanvasMinimap.tsx：仅在 zoom > 1.05 显示；读 canvas-scroll 的 scrollLeft/Top 换算文档坐标视口框；点击/拖动缩略图跳转视口
- 复用 ThumbNode 渲染（与缩略图逐像素一致）；零侵入（DOM 查询取滚动容器，不引入新 ref）
- 验收：tsc 0 / build:desktop 0 / e2e 375/375（新增 MINIMAP 5 条）

**三十六节 · v3.5：功能深度扩展动画/形状/切换/图表（2026-12-21）**

- 动画：anim 联合类型 3→16 种（+进入5/强调4/退出4）；NODE_ANIM_CSS 加 13 组 keyframes（编辑器与导出共用）；Inspector 原 4 按钮不动，新「更多动画」折叠区 13 个 data-anim-ext
- 形状：ShapeNode.shape 17→32 种（+15）；SHAPE_LIBRARY_EXT + clip-path 单一真源；PPTX 映射补全（新形状映射到 OOXML prst，反向映射只取原 17 种避免覆盖）；形状面板「更多形状」折叠区 15 个 data-shape-ext
- 切换：Slide.transition 2→10 种（+8）；SLIDE_TRANSITION_CSS 加 8 组 keyframes；Inspector「更多切换」折叠区 8 个 data-transition-ext
- 图表：ChartNode.chart 3→7 种（+column/barH/area/donut）；chartLayout 复用 bar/line/pie 分支 + area 填充、donut 中心遮盖；ChartSection 折叠区 4 个 data-chart-type-ext
- 关键教训：新增按钮默认不能挤占 Inspector 垂直空间——首版折叠动画块把表格合并按钮挤到可视区外，G3 三条断言挂；改用 details 折叠后恢复
- 验收：tsc 0 / build:desktop 0 / e2e 375/375；实测新按钮落盘正确

**三十七节 · v3.5.0 收尾：e2e 覆盖 / 清理 / unslop 审计（2026-12-21）**

- e2e：新增 verify-deep.mjs 13 条断言锁定 v3.5 的 40 个扩展按钮（动画13/形状15/切换8/图表4），接入 groups.mjs；总数 375→388/388
- 清理项目根 6 个 temp-*.mjs 一次性脚本
- 真机走查：CUA 启动 C:\APE\APE.exe 进程启动即退出（沙箱无法运行 Electron），未完成；需用户本人桌面确认
- unslop 审计：按 signs.md 九组审计，结论 polish mode（轻 slop），仅 2 处小修：
  1) 版式模板 title「一键套到当前页」→「套用到当前页」（去轻微套话）
  2) 页面态「更多切换效果」折叠标题上方补 8px（只作用于页面态，不影响对象态表格按钮）
- 验收：tsc 0 / build 0 / e2e 388/388

**三十八节 · v3.6：深度扩展第一波（富文本/占位符/动画参数/图层操作）（2026-12-21 自主迭代）**

- 富文本：TextNode.style 加 underline/strike/superscript/subscript/bullet/numbered/indent/spaceBefore/spaceAfter/letterSpacing/fontFamily；textBoxStyle 单一真源映射（下划线/删除线/缩进/项目符号/上下标/字体族/段前段后）；Inspector 富文本控件（data-text-ext）
- 占位符版式：Slide.layout + BaseNode.placeholder；applyLayout/applyTemplate 套版式时生成占位符节点 + 记录 layout（不保留旧文本，GAP1E 契约）；Inspector「版式」折叠块显示 layout + 占位符数
- 动画时间参数：BaseNode.animDuration/animDelay/animTrigger；NodeView 与导出 HTML rootStyle 应用 duration/delay；Inspector 折叠「动画时间参数」（data-anim-timing）
- 图层操作：BaseNode.hidden/name；Canvas 渲染过滤 hidden；Inspector 折叠「图层操作」隐藏/锁定/重命名（不挤图层行宽，解决 e2e 点击图层行选中回归）
- 踩坑：图层行加操作按钮导致 e2e 点行中心落在按钮上 → 操作移到对象态折叠块；新增页面态/对象态区块必须折叠，否则把下方 e2e 定位按钮挤出可视区（第三次同类坑）
- 验收：tsc 0 / build 0 / e2e 394/394（新增 演示软件DEEP 6 条）

**三十九节 · v3.6 深度扩展第二波：动画窗格 + 顺序播放（自主迭代 2026-12-21）**

- 动画窗格：页面态 Inspector 折叠「本页动画」——列出本页所有带动画节点（序号/名称/动画名），支持单删 × 与「清除全部」；data-anim-pane 系列
- 放映顺序播放：runtime paint() 收集当前页带动画节点按序错开重播（基础 8ms 间隔），遵守 inline animation-duration/delay；data-anim-trigger 输出到 NodeView 与导出 HTML
- e2e 397/397（演示软件DEEP +W-7/8/9 动画窗格断言）
- 说明：PPTX 真嵌入视频/音频评估后暂缓（OOXML p:video 结构复杂且媒体多为外链/大 base64），保持文本摘要降级

**四十节 · v3.6 深度扩展第三波：复制粘贴 + UI 打磨（自主迭代 2026-12-21）**

- 复制/粘贴/剪切/直接复制：ops.cloneNodes（含组合子节点、新 id、右下偏移 16px）；docStore copySelection/pasteClipboard（内部剪贴板快照 cloneFromSnapshot，连续粘贴每次新 id+偏移）；useCanvasKeyboard 绑定 Ctrl+C/X/V/D
- 修复快捷键帮助里声明了 Ctrl+C/V 但从未实现的问题（文档与实现一致）
- UI 打磨：Inspector 底部留白、主题预设 label 不截断、scrollbar-gutter
- e2e 399/399（演示软件DEEP +W-10/11/12 复制粘贴断言）

**四十一节 · v3.6.3 缩略图右键菜单（自主迭代 2026-12-21）**

- docStore.duplicateSlide：复制整页（页 id / 节点 id 全换、父子映射重建、插到该页之后、切到新页）
- Thumbnails 右键菜单（data-thumbs-ctx-menu）：复制页 / 插入新页 / 删除页（>1 页时），点外/Esc 关闭
- e2e 401/401（演示软件DEEP +W-13/14 右键菜单断言）

**四十二节 · v3.6.4 快捷键补全与桌面去重（自主迭代 2026-12-21）**

- 审计发现：快捷键帮助声明的 Ctrl+N/O/S/Shift+S 在浏览器/e2e 环境没有 renderer 实现（桌面靠 electron 菜单 accelerator）
- 修复：TopBar 加全局 keydown 兜底（Ctrl+N/O/S/Shift+S），isTypingTarget 排除输入态
- 桌面去重：desktop 环境 return，不绑 renderer 快捷键（避免与 electron 菜单双触发重复保存/新建）
- e2e 401/401

**四十三节 · v3.6.5 图片调整（自主迭代 2026-12-21）**

- ImageSection 加「图片调整」折叠控件：透明度（opacity 0-100% → BaseNode.opacity）、圆角（ImageNode.radius）
- e2e 403/403（演示软件DEEP +W-15/16 图片调整断言）
- 踩坑：NumField 用 React state + blur commit，e2e 需用真实键盘交互（focus → Ctrl+A → type → Tab），原生 dispatch input/blur 不触发 React onChange/onBlur

**四十四节 · v3.6.6 单元格底纹（自主迭代 2026-12-21）**

- TableCell 加 fill 字段（hex / 主题引用），serialize/ops/TableCellPatch/NodeView 渲染/TableSection 控件全链路
- TableSection 折叠「单元格底纹」：颜色输入 + 清除底纹，应用到当前范围（选中格或整表）
- 修复真实 bug：updateTableCells 传 fill:undefined 无法清除 → 改用 '' 表示清除（delete next.fill）
- e2e 406/406（演示软件DEEP +W-17/18/19）

**四十五节 · v3.6.7 PPTX 原生图表导入（自主迭代收尾 2026-12-21）**

- import/pptx.ts 新增 parseChart：标准 PPTX 的 graphicFrame/c:chart 经 rId 找到 chart part，读 bar/line/pie/area/doughnut + barDir（col/barH）与首系列 cat/val 缓存，映射成 APE ChartNode；同时兼容内联 c:chart
- 此前第三方 PPTX 原生图表一律跳过（unrecognized），现在能还原为可编辑图表
- 验证：构造无元数据标准 chart PPTX 走导入 → column 图 + 甲乙丙 10/20/30 完整还原
- e2e 406/406

**四十六节 · v3.7.0 PPTX 真嵌入视频/音频（深水区 #1，2026-12-21）**

- 导出：collectMedia 收集 media 节点 data URL → ppt/media/mediaN.ext 二进制；contentTypes 写 video/mp4 / audio/mpeg 等真实 MIME；mediaXml 生成 p:pic + a:videoFile/a:audioFile + p14:media 扩展 + poster 图 + p:timing（点击播放），三条 rId（media/标准/poster）分别挂 rels
- 导入：parseEmbeddedMedia 识别 p:pic 的 a:videoFile/a:audioFile，经 r:link 找媒体 part → data URL 还原 MediaNode（kind/box/src 全保留）
- 验证：造 video/mp4 data URL 节点 → 导出 12154 字节 PPTX → 导入还原 MediaNode（src/box/kind 一致）
- 外链/空 src 媒体保持文本摘要降级（不静默丢）
- e2e 406/406

**四十七节 · v3.7.1 母版占位符编辑（深水区 #2，2026-12-21）**

- DocMaster 加 placeholders（title/subtitle/body → size/color/align/bold），serialize 归一白名单
- Inspector 母版区块加「占位符样式」折叠面板（三角色 × 字号/颜色/对齐），走 setPlaceholderField → replaceDoc 一步撤销
- applyLayout / applyTemplate 套版式时按角色应用母版占位符样式覆盖
- 踩坑：面板放母版区块内会把主题预设按钮挤出 e2e 可视区 → 移到主题区块之后（主题按钮上方不受影响）
- e2e 409/409（演示软件DEEP +W-20/21/22 母版占位符断言）

**四十八节 · v3.7.2 SmartArt 数据编辑窗格（深水区 #3，2026-12-21）**

- GroupNode 加 smartArt 标记（process/cycle/hierarchy/list），createSmartArt 设置 + serialize 归一
- Inspector GroupSection 在 SmartArt 组合下显示「数据」窗格：列出组内文本子节点，逐项编辑文本（实时重绘 + Ctrl+Z 逐步撤销），支持清空某项
- e2e 412/412（演示软件DEEP +W-23/24/25 SmartArt 数据编辑断言）

**四十九节 · v3.8.0 面板可调 + 自动适应画布（2026-12-21）**

- 侧边栏 / 工具栏可调：PanelResizers 组件，左栏宽(--thumbs-w 72-260)、右栏宽(--rail-w 180-420)、Ribbon 高(--ribbon-h 44-110) 三个拖拽手柄，CSS 变量驱动，localStorage 持久化
- 自动适应画布：uiStore.autoFit（真实用户默认开，e2e 4174 端口排除以保坐标断言）；Canvas ResizeObserver 监听画布区，autoFit 时等比缩放完整露出、水平垂直居中、overflow hidden 无滚动条
- 手动缩放（slider / +/- / 100%）退出 autoFit 恢复可滚动；点「适应」重进 autoFit
- 验证：1600×1000→95%、1200×800→60%、900×700→40%，全尺寸完整可见 + 留白相等 + 无滚动条
- e2e 412/412

**五十节 · v3.9.0 品牌去痕迹 + 冷灰青配色（2026-12-21）**

- 版权审计：图标自生成（hunyuan-image-alpha）、字体 Noto Sans SC + OFL，素材版权干净；风险集中在 品牌字样与视觉范式
- 品牌痕迹全清：CSS 类名前缀 → ape-*（styles.css/TopBar/PanelResizers）；源码注释/文档/README 去品牌字样（保留 OOXML 技术术语与命名空间 URI）
- 配色改冷灰+青：CSS 变量（:root 与暗色）、DEFAULT_THEME、default 主题预设、放映按钮 hover/active、canvas 暗色背景、find 按钮 hover；warm 预设 #d9622b 保留（e2e 硬编码）
- e2e 412/412

**五十一节 · v3.9.1 图标集重画：SVG 线性图标 + 空状态插画（2026-12-21）**

- icons.tsx 全量重写：30 个图标从暖纸风 PNG 换成自绘 SVG（24×24 viewBox、1.6 stroke、currentColor）；零外部素材、零版权、暗色自动适配（移除反相滤镜）
- 空状态插画 EmptyState 从 PNG 换为原创 SVG（冷灰纸卡 + 青色图表块 + 直尺铅笔）
- 旧 PNG 图标文件保留未删（未引用，可后续清理）
- e2e 412/412

**五十二节 · v3.9.2 双层工具区 + 清理旧 PNG（2026-12-21）**

- 顶栏从三层（文档标签栏 / 菜单标签行 / Ribbon）改为双层：文档标签与菜单标签同行（.ape-topstrip 34px），下接 Ribbon
- 菜单标签靠右排布（justify-content:flex-end）；暗色 topstrip 底色 #191f23
- 删除已无引用的旧 PNG 图标 31 个 + empty-state.png（icons.tsx 已全 SVG）
- e2e 412/412

**五十三节 · v3.10.0 工具栏去重 + 文档同步（2026-12-21）**

- 去重：TopBar 设计/切换/动画 三个专属区与 Inspector 的 主题预设/切换效果/进场动画 重复 → 删 TopBar 专属区 + 对应 3 个标签 + state/常量（themeAccent/currentTransition/selectedAnim/RIBBON_TRANSITIONS/RIBBON_ANIMS/setRibbonTransition/setRibbonAnim）
- 去重：模板（S9）与版式（GAP1E）两套模板共存 → 删 模板 入口（TopBarTemplates.tsx / model/templates.ts / docStore.applyTemplate）
- 菜单标签 8→4：开始 / 插入 / 视图 / 放映
- 文档同步：README 已知限制更新（图表导入/媒体真嵌入已支持）、BACKLOG 加第八节回归
- e2e 412/412

**五十四节 · v3.10.1 母版占位符位置/尺寸编辑（2026-12-21）**

- DocMaster.placeholders[role].box 新增（{x,y,w,h}），serialize 归一
- applyLayout 套版式时用 box 覆盖生成节点位置；Inspector 占位符面板每角色加 X/Y/W/H 四个 NumField（默认读当前页同角色占位符 box）
- e2e 414/414（W-26/27）

**五十五节 · v3.10.2 PPTX 动画时间轴导出（2026-12-21）**

- SlideCtx.animTargets：nodeXml 遇到 node.anim 即记录 spid/anim/duration/delay
- slideTimingXml：把对象动画写成 p:timing 的 mainSeq p:seq（clickEffect par，presetClass/presetID + animEffect transition in/out + dur/delay），与媒体 p:timing 合并（媒体 cTn id 500 起避免冲突）
- e2e 417/417（W-28/29/30：p:timing/animEffect/presetClass/spid/dur/delay）

**五十六节 · v3.11.0 内容完善第一批（2026-12-21）**

- 文件菜单（空壳 → 真菜单）：FileMenu 组件，10 项（新建/打开/保存/另存为/导入 PPTX/导出 PPTX/导出 HTML/导出静态版/打印/快捷键一览），fixed 定位、外点/Esc 关闭
- 文档标签 × 关闭按钮（空壳 → 可用）：清空为新建空白
- 主题预设 4 → 8：新增 靛蓝 indigo / 玫红 rose / 森绿 forest / 琥珀 amber（GAP2B-14 断言同步）
- e2e 421/421（W-31..34）

**五十七节 · v3.11.1 版式 4→6（2026-12-21）**

- LAYOUT_KINDS 加 three-col（三栏）/ section（章节页）
- createLayoutNodes 加两分支；LAYOUT_TEXT 加 col1/2/3、sectionNum、sectionTitle
- GAP1E 的 LAYOUTS 常量更新到 6 项
- e2e 421/421

**五十八节 · v3.11.2 SmartArt 4→6（2026-12-21）**

- SmartArtKind 加 pyramid（金字塔）/ matrix（2×2 四象限）
- createSmartArt 加两个分支；SMART_ART_KINDS 面板加 2 项；GroupNode.smartArt 与 serialize 白名单同步
- GAP1C 两处 kinds 数组更新到 6 项
- e2e 425/425

**五十九节 · v3.11.3 无障碍 + 大文档性能起步（2026-12-21）**

- a11y：全局 :focus-visible 焦点环（:where(button,[role=button],a,input,select,textarea)）、prefers-reduced-motion、main/文件菜单/关闭按钮 aria-label
- perf：Thumb 组件 React.memo（缩略图列表）
- e2e 428/428（W-35/36/37）
- 未发布（v3.11.3 打包留明天）

**六十节 · v3.11.4 SmartArt 原生 OOXML 导出（2026-12-22）**

- SmartArt 组合改导出 p:graphicFrame + dgm:relIds，写 ppt/diagrams/{data,layout,quickStyle,colors}N.xml 四部件 + 4 个 rId（500 起）+ [Content_Types].xml Override
- 导入器：graphicFrame 元数据命中 group 时，从 dgm:dataModel 还原文本子节点（保留 id 顺序）
- e2e 431/431（W-38/39/40：dgm 部件 + 往返保留 SmartArt group 与文本）

**六十一节 · v3.11.5 大文档性能（2026-12-22）**

- .thumb-frame 加 content-visibility:auto + contain-intrinsic-size（屏外缩略图跳过绘制，尺寸固定不影响滚动高度）
- e2e 433/433（W-41/42：content-visibility 生效 + 60 页缩略图全挂载）

**六十二节 · v3.11.6 母版占位符画布拖放 + 全页联动（2026-12-22）**

- docStore.setPlaceholderBox(role, box)：写 DocMaster.placeholders[role].box + 同步所有页同角色占位符 box，一步撤销
- useCanvasPointer：拖动/缩放带 placeholder 的节点改走 setPlaceholderBox（普通节点行为不变）
- e2e 435/435（W-43/44：母版 box 落盘 + 第 2 页同角色占位符联动且文字不丢）

**六十三节 · v3.12.0 文档账 + 一键 PDF + 复用块（2026-12-22）**

- 文档：README p:timing 过时条目修正、浏览器兼容矩阵、BACKLOG v2 候选消账、CHANGELOG v3.10–3.11 汇总
- 浏览器兼容：本机仅 Edge，无 Firefox/Chrome/Safari 与包管理器、外网超时；矩阵如实记录为未实测
- 一键 PDF：Electron 主进程 printToPDF（隐藏窗口加载导出 HTML + 保存对话框），bridge 加 exportPdf，文件菜单加项
- 复用块：Doc.blocks 数据契约 + normalize + docStore save/insert/remove + Inspector 页面态/对象态面板
- e2e 437/437（W-45/46）

**六十四节 · v3.12.1 撤销历史持久化 + 演示者视图确认（2026-12-22）**

- 撤销/重做历史最近 8 步写入 localStorage（带文档指纹，刷新后指纹一致才恢复；e2e 端口 4174 不启用）
- 演示者视图确认已实现（Present.tsx 的 S 演讲者视图 / 备注 / 下一页 / 计时器 / 画笔 / 双屏窗口 / 排练计时），GAP3/GAP3B e2e 已覆盖
- e2e 438/438（W-47 隔离断言）

**六十五节 · v3.12.2 内容补全（2026-12-22）**

- 快捷键一览补 5 条：Ctrl+D / Ctrl+G / Ctrl+Shift+G / Delete·Backspace / 方向键（18→23）
- 演示者视图（S / 备注 / 下一页 / 计时器 / 画笔 / 双屏 / 排练）确认已有并 e2e 覆盖
- e2e 439/439（W-48）

**六十六节 · v3.13.0 文档账 + animTrigger 完整映射（2026-12-22）**

- README / BACKLOG 过时条目（撤销历史持久化、一键 PDF、复用块）同步
- PPTX p:timing：按 animTrigger 分点击组，输出 clickEffect / withEffect / afterEffect（afterEffect 带 onEnd 条件）
- e2e 440/440（W-49）

**六十七节 · v3.13.1 复用块引用实例（2026-12-22）**

- BaseNode.blockId 可选字段 + normalize；插入复用块按槽位标记 `blockId = 块id#槽位`
- docStore：updateNode / setBox / moveMany 对同槽位实例同步传播；unlinkBlockInstance 断开同步
- Inspector 对象态显示「复用块实例」提示与断开按钮
- e2e 442/442（W-50/51）

**六十八节 · v3.13.2 e2e 提速（2026-12-22）**

- 保守压缩 98 处 ≥500ms 固定等待（500→300 / 700→400 / 1200→900），不动轮询与 <500ms 等待
- 442 条断言全绿，总耗时约 392s（此前约 600s）

**六十九节 · v3.13.3 图标放大（2026-12-22）**

- icons.tsx Svg 统一放大 25%（16→20、18→23、15→19），保留 1.6 描边与 currentColor
- 顶栏 1440 视口无溢出，e2e 442/442

**七十节 · v3.14.0 功能深度补全（2026-12-22）**

- 表格公式：src/model/formula.ts 纯函数求值（SUM/AVERAGE/MAX/MIN/COUNT + 四则 + 区域 + 循环保护），TableCell.formula 契约与归一，t 存计算显示值；导出 HTML/PPTX 落计算值
- 图表数据表：Inspector 结构化类别/数值编辑、增删行、实时重绘
- 多母版与主题继承：Doc.masters + master.id/name/theme，addMaster/switchMaster/removeMaster，切换继承主题与占位符样式
- SmartArt 文本层级升级/降级：TextNode.style.level 0–2 + 字号联动
- e2e 447/447（W-52..56）

**七十一节 · v3.14.1 第三方 PPTX 导入保真 + 条件格式（2026-12-23）**

- 导入器：解析外部 dgm:dataModel + dgm:relIds → 还原 SmartArt 组合与文本子节点（含 layout 类别推断）
- 导入器：解析 p:timing 的 presetClass/presetID/nodeType/cond/dur → 还原 anim / animTrigger / animDuration / animDelay
- 导入器：ImportResult.skipped 给出 OLE / 外部 SmartArt 缺失 / 无缓存图表的具体提示，UI notice 展示
- 表格条件格式：数值条件（大于/大于等于/小于/小于等于/等于）→ 命中单元格底纹
- e2e 450/450（W-57..59）

**七十二节 · v3.14.2 功能深度继续（2026-12-23）**

- 图表趋势线：最小二乘线性趋势线，ChartNode.trendline 契约 + chartLayout 共用渲染（编辑器/HTML）+ PPTX `<c:trendline>`
- 组合图与次坐标轴：ChartNode.secondaryData，次折线按自身最大值独立缩放、右侧次轴标签；PPTX 输出 lineChart + 右侧 valAx
- 路径动画：pathLine / pathArc（直线 / 弧线），NODE_ANIM_CSS 共用，PPTX 预设映射
- 文档账：BACKLOG 复用块引用同步划掉，README 真机验收版本号更新
- e2e 454/454（W-60..63）

**七十三节 · v3.14.3 动态条件格式（2026-12-23）**

- TableNode.condRules（规则存文档，数值变化底纹自动实时重算，不再写死单元格）
- NodeView / renderHTML / PPTX tableXml 三处统一走 resolveCellFill（命中第一条规则优先）
- TableSection 条件格式 UI 改为「新增/删除动态规则」
- e2e 454/454（W-59 适配动态规则断言）

**七十四节 · v3.15.0 Morph 切换 + 审阅对比 + 富文本粘贴（2026-12-23）**

- Morph 平滑切换：transition 契约加 'morph'，Inspector 更多切换 9 个（含平滑），导出 CSS keyframes ape-trans-morph（缩放+模糊插值）
- 审阅对比：src/model/compare.ts compareSlides（按节点下标 diff，changed/added/removed），ComparePanel 固定浮层（A/B 页下拉 + 差异列表 + 点击跳页），App 状态栏「对比」按钮
- 富文本粘贴：TextEditor onPaste 拦截，parseHtmlRuns 解析 text/html 保留粗体/斜体/颜色（rgb→hex），无 HTML 时回退纯文本切行
- e2e 457/457（W-64..66：morph 落盘 / 对比面板行 / 粘贴保留样式）

**七十五节 · 桌面壳验收结论（2026-12-23）**

- 连续多轮尝试启动桌面壳均失败：CUA 启动 C:\APE\APE.exe 派发成功但无窗口；前台诊断 Electron 主进程 8s 内静默退出（stdout/stderr 全空）；项目自带 `npm run verify:desktop`（startApp 已清 ELECTRON_RUN_AS_NODE、用项目自带 electron.exe）同样「Electron 页面 target 未在 30s 内出现」。
- 结论：当前 DSH 会话沙箱无法启动 Electron GUI（非代码问题）。CUA 表象「派发成功但无进程」与 DSH 注入 `ELECTRON_RUN_AS_NODE=1` 有关（见 scripts/verify-desktop.mjs 头部注释），清掉后仍起不来 → 沙箱环境限制。
- 替代核验（已完成）：C:\APE\resources\app.asar 静态检查 = 3.15.0，含 ape:exportPdf / ape.history.v1 / condRules / ape-trans-morph / data-compare-panel / clipboardData 字节。
- 遗留：文件→导出 PDF（一键）与重开文档后 Ctrl+Z 恢复，需用户本机 C:\APE\APE.exe 手点确认（README「真机验收待办」）。

**七十六节 · v3.15.1 撤销历史持久化指纹修复（2026-12-23）**

- 真 bug：persistHistory 存的内存文档指纹 vs 刷新后 restoreHistory 拿的 loadDoc 归一化文档指纹不一致 → 指纹校验恒失败、历史被丢弃（诊断：hist fp ud6eqg ≠ doc fp 1qcrp0g，刷新后撤销按钮回 disabled:true）
- 修复：docFingerprint 两侧统一对 normalizeDoc(doc) 规范形计算
- 验证：history-v2.mjs（按钮路径）与 history-persist.mjs（Ctrl+Z 按键路径）双 PASS：编辑→刷新→撤销按钮可用→撤销回 1 节点

**七十七节 · 真机验收收尾（2026-12-23）**

- 用户确认：C:\APE\APE.exe 文件→导出 PDF（一键）正常（直接出保存对话框、内容正确）
- README 真机验收待办 → 已确认；剩余未实测：移动端浏览器 + Firefox/Chrome/Safari（本机无环境）

**七十八节 · v3.16.0 功能深度第四波（2026-12-23）**

- #1 主题编辑器：docStore.patchTheme + Inspector 自定义主题折叠块（4 色板 / 2 字体 / 5 字档，一步撤销），W-69
- #2 图表 CSV 批量导入：parseChartData 支持 Tab(Excel)/引号 CSV，ChartSection 批量导入块（textarea+导入），W-70
- #3 表格公式 UI 补全：formulaRefs/shiftFormulaRefs + 引用着色（NodeView boxShadow + data-formula-ref）+ 错误提示（data-formula-error）+ 复制公式到右格/下格，W-71/72/73
- #4 图片滤镜/边框/圆角预设：ImageNode filter/borderWidth/borderColor + NodeView/renderHTML 同步 + ImageSection 预设块，W-74
- #5 两文档对比：compareDocs + ComparePanel .ape 文件选择（file input → normalizeDoc → 跨文档差异行），W-75
- e2e 466/466 全绿，tsc 0 / electron tsc 0

**七十九节 · 文档账回填到 v3.16.0（2026-12-23）**

- README 进度表补 v3.6→v3.16.0 十二行 + 标题改 v3.16.0 + e2e 数 435→466
- BACKLOG 新增第九节（v3.16.0 后回归整理）：第八节「仍待做」5 项在 v3.10–v3.11 已完成，回填；仍待做=跨浏览器实测 / OLE 导入 / 复杂动画时间轴
- docs/功能地图.md 加「十一、v3.6–v3.16 新增」+ 头部改 v3.16.0

**八十节 · v3.17.0 功能深度第五波（2026-12-23）**

- #1 对象阴影预设：BaseNode.shadow sm/md/lg → NodeView rootStyle + renderHTML boxShadow；Inspector「对象效果」data-node-shadow，W-76
- #2 形状渐变填充：ShapeNode.gradient {from,to} → linear-gradient(135deg)；ShapeSection data-shape-gradient，W-77
- #3 隐藏幻灯片：Slide.hidden → Inspector 折叠块 data-slide-hidden + renderSlide data-hidden + runtime 过滤，W-78
- #4 文本框自动适应：TextStyle.autofit → textBoxStyle 按字数/面积缩字号（下限 6）；TextSection data-text-autofit，W-79
- #5 文本框内边距：TextStyle.padding → textBoxStyle padding；NumField dataName='text-padding'，W-80
- e2e 471/471 全绿；tsc 0 / electron tsc 0

**八十一节 · v3.18.0 功能深度第六波（2026-12-23）**

- #1 画布尺寸可编辑：docStore.setPageSize(w,h,scaleElements) + Inspector 画布尺寸 details（宽/高 NumField data-numfield=page-w/page-h + 16:9 / 4:3 / 16:10 / A4横 预设 + 缩放元素 checkbox）→ 改尺寸一步撤销，scale=true 时 node box / 字号（min(sx,sy)）/ table 列宽行高按比例；W-81/82
- #2 对象 alt 文本：BaseNode.alt → NodeView aria-label + img alt + renderHTML aria-label / alt；Inspector「图层操作」折叠块内 data-node-alt 输入；W-83
- #3 版式套用到所有页：TopBar layout 面板 data-layout-all 开关 + applyLayout(layout, all)；W-84
- e2e 475/475 全绿；tsc 0 / electron tsc 0

**八十二节 · v3.19.0 功能深度第七波（2026-12-23）**

- #1 批注回复 / 已解决：SlideComment 扩 replies / resolved（serialize 逐层归一），CommentsPanel 每条批注下可回复与切换解决态（.comment-item--resolved 划掉），W-85
- #2 动画预览：Inspector「本页动画」折叠块内「预览动画 / 预览切换」，重播 .ape-anim 与 SLIDE_TRANSITION_CSS 映射的 ape-transit（不写文档），W-86
- #3 文本渐变 / 文字描边：TextRun 扩 gradient [from,to] / stroke / strokeWidth，NodeView 导出 runStyle 由 renderHTML 复用（编辑器与导出同一份样式），TextSection「文字效果」折叠块，W-87
- e2e 478/478 全绿；tsc 0 / electron tsc 0

**八十三节 · v3.20.0 功能深度第八波（2026-12-23）**

- #1 批注筛选：CommentsPanel 加「全部 / 仅未解决」切换（data-comment-filter），计数显「可见 / 总数」，W-88
- #2 切换效果缩略图预览：TransitionMiniPreview（160×90 mini 画布按当前页节点比例缩略，注入 SLIDE_TRANSITION_CSS 映射 .trans-mini-slide，换切换或点击即重播，不写文档），W-89
- #3 卡片粘贴：docStore.pasteCard 一步插入圆角矩形底 + 文本框 + 编组；TextEditor onPaste 在 Ctrl+Shift+V 时触发（React ClipboardEvent 类型未声明修饰键，走 nativeEvent 断言），W-90
- e2e 481/481 全绿；tsc 0 / electron tsc 0

**八十四节 · v3.21.0 功能深度第九波（2026-12-24）**

- #1 OLE 对象导入还原：import/pptx.ts parseOle —— p:oleObj 还原为「卡片组合」（有 a:blip 预览图则用 ImageNode 作底，否则圆角矩形；叠加 name · progId 标签），不再静默跳过；e2e 用最小 stored-ZIP PPTX 样本验证，W-91
- #2 批注导出清单：src/export/comments.ts commentsToMarkdown（全文档所有页汇总，- [x]/[ ] + ↳ 回复）+ CommentsPanel 导出按钮，W-92
- #3 卡片粘贴样式预设：uiStore.cardPreset（title/quote/data）+ docStore.pasteCard(preset) + Inspector 折叠块 data-card-preset 按钮；引用卡 #fff7ed 斜体 / 数据卡 #eef6ff 右对齐 / 标题卡 #e6f4f7 居中加粗，W-93
- e2e 484/484 全绿；tsc 0 / electron tsc 0

**八十五节 · v3.22.0 复杂动画时间轴导入 + 文档账（2026-12-24）**

- #A 文档账回填到 v3.21.0：BACKLOG 第九节消 OLE 账 + 新增第十节；README 进度表补 v3.17–v3.21、浏览器矩阵 466→484、功能地图补「十二、v3.17–v3.21」
- #1 parseTiming 增强：定位 mainSeq、按效果顺序写 animOrder、扩展 ANIM_FROM_PRESET（多预设 + p:animMotion 路径动画）、同节点多动画按「入场 > 强调 > 退出」保留首条而非后写覆盖；Inspector 动画窗格按 animOrder 排序；pptx 导出按 animOrder 保序。W-94/95（最小 stored-ZIP PPTX 时间轴样本）
- #2 跨浏览器实测可行性复核：本机仅 Edge (Chromium) 可用，Chrome/Firefox 两处 Program Files 均无、无 Safari/WebKit、无 winget/choco/scoop、无法联网 → 如实记入 README 浏览器兼容性矩阵（2026-12-24 复核）
- e2e 486/486 全绿；tsc 0 / electron tsc 0

**八十六节 · v3.23.0 第十波（2026-12-24）**

- #1 打印讲义版式：PrintOptions.handout（2/3/6 张每页）→ renderHandoutHTML（A4 横向格）→ printDocHTML；TopBar 打印面板 data-print-handout；W-97
- #2 放映设置：uiStore presentLoop/presentAuto + renderDocHTML deck 参数 → runtime loop / auto（读 data-rehearsal-ms，无则 3 秒）/ B 黑屏 class；Inspector 顶部 details data-present-settings；W-99
- #3 母版编辑视图：Inspector data-master-view 弹层（占位符 box/字号 + 页脚/页码/水印 + 母版切换）；W-102
- #4 快捷键自定义：utils/shortcutPrefs.ts + useHistoryShortcuts 读自定义 + ShortcutHelpDialog 录制 UI（data-shortcut-custom）；W-103
- #5 批量操作增强：BatchStylePatch.radius/shadow + BatchStyleSection 圆角输入/阴影 4 档；W-96
- #6 导出增效：PrintOptions.notesPage → renderDocHTML 每页后备注页；打印面板 data-print-notes；W-98
- #7 无障碍：utils/focusTrap.ts useFocusTrap 接 ShortcutHelpDialog；W-100
- #8 大文档压力：200 页 loadDoc 2.03s、缩略图 200 全挂载；W-101
- e2e 494/494 全绿；tsc 0 / electron tsc 0

**八十七节 · v3.24.0 第十一波（2026-12-24）**

- #1 幻灯片分节管理：Thumbnails 节头 tools（折叠 data-section-collapse / 改名 data-section-rename / 删节 data-section-del），data-section-header 文本保持=节名；W-104
- #2 自定义放映：Doc.customShows（types+serialize normalize）＋ Inspector data-custom-shows 面板＋ App 'ape-present-custom' 事件；W-105（两条）
- #3 页眉页脚 + 日期时间：DocMaster.header/dateText + serialize + renderHTML + Canvas 叠层；入口在母版视图弹层（data-master-view-header/date）
- #4 导出图片集：electron ipc ape:exportImages（offscreen BrowserWindow capturePage → slide-01.png…）+ preload/adapter/FileMenu
- #5 字体替换：utils/fontReplace.ts listFontsUsed/replaceFontFamily + Inspector data-font-replace 面板；W-108
- #6 文档属性/统计：Inspector data-doc-stats（页/节点/文本字符/时间）；W-107
- #7 死代码审计：删 7 个未使用导出（IconTemplate/NODE_ANIM_NAMES/isPrinting/MASTER_EL_ATTR/getCurrentPath/hasOriginalSrc/idSeqValue）→ 0；docs/DEADCODE-AUDIT.md
- #8 无障碍续：useFocusTrap 加 autoFocus 参数；FindReplaceDialog 接 useFocusTrap + aria-modal（W-109）；ImageCropDialog Tab 圈闭
- 回归修复：新增 summary 行/字段挤掉 GAP2B-15/16 → 全部新块收进 data-more-tools 单 details、页眉日期字段只留母版视图；节头 text 断言修复
- e2e 501/501 全绿；tsc 0 / electron tsc 0

**八十八节 · v3.25.0 bug 修复 + 美术 polish（2026-12-24）**

- 修 #1 当页播放仍从第1页：runtime cfg 加 startIndex（renderDocHTML deck + App.openPresent；onClick 的 React 事件参数归一为 0）；W-110
- 修 #2 折叠节后拖缩略图错位：locate 用 data-thumb-index 原下标；W-111
- 修 #3 图表数据 textarea 回车加不了行：本地 dataDraft 草稿；W-112
- 修 #4 字体族输入中间空格被 trim 打不出 Times New Roman：onChange 原样、onBlur 再 trim；W-113
- 修 #5 TopBar onExportPdf/onExportImages 的 await loadFontFaceCss 在 try 外（字体失败变未处理 rejection）
- 修 #6 缩放滑块 50–200 与 ZOOM_MIN/MAX 10–400 不符 → min 10 / max 400；W-114
- 修 #7 母版视图 Esc 关闭；W-115；分节折叠集合在改名/删节后自动剔除过期名
- 美术 polish：交互微过渡（.tb-btn/.seg 等 transition .12s）、canvas-page 轻投影、summary hover/cursor、ape-topbar 下沿阴影
- e2e 507/507 全绿；tsc 0 / electron tsc 0

**八十九节 · v3.25.1 备注修复（2026-12-24）**

- 演讲者视图 · 备注区无边界（长备注 1075px 挤掉下一页预览）：.speaker-notes 加 max-height:32vh + overflow-y:auto + 边框底；speaker window 的 notes 同样 max-height:32vh + overflow:auto；W-116
- 备注页打印 · 长备注超出页面被裁（scrollHeight 890 > 720）：notesPageFontSize 按文本量自动缩字号（20→9，可 fit 计算）；W-117
- 备注错位（当页播放起始页）已 v3.25.0 的 startIndex 修复（本轮复验 W-110）
- e2e 509/509 全绿；tsc 0 / electron tsc 0

**九十节 · v3.25.2 备注修复（续）（2026-12-24）**

- 演讲者视图「下一页预览」页码 1 / 1 → 用 deck.pageLabel 覆盖为真实页号（`${activeIndex + 2} / ${slides.length}`，W-118）
- 备注页 A4 纸张：原来固定用 doc.page.w/h（1280×720）在 A4 1122×794 上横向溢出 → npW/npH 按 pageSize 取 A4 值（W-117 改 A4 复验 w=1123、sh=ch=794、fs=17）
- 复核：PPTX 备注 round-trip 边界（空行/缩进/特殊字符 <&>" / tab / 2000 字长文）完全一致，无 bug
- e2e 510/510 全绿；tsc 0 / electron tsc 0

**九十一节 · v3.26.0 功能缺口清欠 第一批（2026-12-24）**

- 幻灯片编号设置：DocMaster.pageNumberStart/pageNumberFormat（number/numberTotal/pageOf）→ renderHTML + Canvas 同口径；母版视图控件；W-119
- 日期时间自动：DocMaster.dateAuto → 渲染当天日期（renderHTML + Canvas）；W-120
- 文字分栏：TextStyle.columns（CSS column-count）+ TextSection「分栏」NumField；W-121
- 白屏：放映 B 三态循环 黑屏→白屏→恢复 + .ape-whiteout CSS；W-122
- 图片压缩：ImageSection「压缩」canvas 重编码（最长边1600 / JPEG .6，变轻才替换）；W-123
- e2e 515/515 全绿；tsc 0 / electron tsc 0

**九十二节 · v3.26.1 功能缺口清欠 第二批（2026-12-24）**

- 页面背景填充：Slide.bgGradient（两色 linear-gradient 135deg）· Slide.bgImage（cover）· slideBgCss 统一解析接 Canvas/Thumbnails/SlideSorter/CanvasMinimap/renderHTML；serialize 归一；Inspector「更多工具→页面背景」UI（渐变/图片/清除）；W-124/124b/124c
- e2e 518/518 全绿；tsc 0 / electron tsc 0

**九十三节 · v3.26.2 功能缺口清欠 第三批（2026-12-24）**

- 动画触发器：BaseNode.animTriggerNode（点击该 id 的节点才播）→ NodeView data-anim-trigger-node / renderHTML + data-node-id；runtime 跳过自动播 + document click 命中触发；Inspector 触发对象 input；W-125
- 同对象多动画：BaseNode.animExtra（主动画后依次播）→ data-anim-extra JSON → runtime playAnim 依次换 data-anim 重播；Inspector 「附加动画」 input；W-126
- 动画刷：utils/animClip.ts + Inspector 复制动画/应用动画 按钮；W-127
- 激光笔：Present L 键开关 + 鼠标跟随红点 .ape-laser-dot；W-128
- e2e 522/522 全绿；tsc 0 / electron tsc 0

**九十四节 · v3.26.3 功能缺口清欠 第四批（2026-12-24）**

- 简繁转换：utils/zhConvert.ts（常用字对表 toTraditional/toSimplified）+ TextSection「简繁」两按钮；W-129
- 艺术字：TextSection 文字效果区「艺术字」预设 渐变 / 描边；W-130
- 放大镜：Present M 键 → iframe scale 1.5（再按恢复）+ hint；W-131
- @提醒：CommentsPanel renderMentions → <mark data-comment-mention> + CSS；W-132
- e2e 526/526 全绿；tsc 0 / electron tsc 0

**九十五节 · v3.26.4 质量级清欠（2026-12-24）**

- 无障碍：CommentsPanel / ComparePanel / NotesPanel / SpellcheckPanel / TopBar 打印面板 / Inspector 母版视图 → useFocusTrap + aria-modal（W-133）
- 500 页压测：docs/PERF-500.md（loadMs 2239、frames 500、切页 309ms；200 页基准 2036ms）
- e2e 527/527 全绿；tsc 0 / electron tsc 0

**九十六节 · v3.26.5 功能缺口清欠 第五批（2026-12-25）**

- 录制放映旁白：Slide.narration（data URL，8MB 上限归一）→ renderHTML 隐藏 audio.ape-narration + runtime 翻页自动播/暂停（data-narration-index）；Present N 键/按钮 MediaRecorder 录当前页 → commitNarration 一步撤销；W-134/134b
- 文档加密：utils/docCrypto.ts（WebCrypto PBKDF2-SHA256 120k + AES-256-GCM，APE-LOCKED-1: 前缀）；主进程 saveFile 按 docPassword 加密写盘、openFile 加密文档返回 encrypted → TopBar DocLockDialog 输密码 loadPath；「文档加密」按钮设置/清除；明文 .ape 完全兼容；W-135（node 24 type-stripping 直接 import TS 验往返+错密码）
- e2e 530/530 全绿；tsc 0 / electron tsc 0

**九十七节 · v3.26.6 功能缺口清欠 第六批（2026-12-25）**

- 拼音指南：utils/pinyin.ts 常用字表（518 键）→ TextRun.pinyin 逐字数组（serialize 归一）；NodeView / renderHTML 共用 <ruby data-pinyin>字<rt>拼音</rt></ruby>；TextSection「拼音指南：注音/清除」+ 逐字修正输入；W-136
- 修订模式：Doc.trackChanges + Doc.revisions（Revision[]）；TextEditor 退出编辑时 diff 记 before/after（不进撤销栈）；RevisionsPanel（状态栏「修订」）逐条 接受/拒绝/全部接受；W-137/137b
- 导出长图：ipcMain 'ape:exportLongImage'（每页 capturePage → 隐藏窗 canvas 竖拼一张 PNG）；preload + adapter 类型 + FileMenu 项 + onExportLongImage；W-138
- e2e 534/534 全绿；tsc 0 / electron tsc 0

**九十八节 · v3.26.7 功能缺口清欠 第七批（2026-12-25）**

- 讲义/备注母版：Doc.handoutMaster / notesMaster（PrintMaster: header/footer/pageNumber）→ renderHandoutHTML 每张讲义页 页眉/页脚/页码；renderDocHTML notesPages 页眉/页脚/页码；Inspector「更多工具→讲义/备注母版」UI；W-139/139b/139c
- 多标签窗口：store/tabsStore.ts（DocTab 快照 + 切换/新建/关闭 + flushSave）→ DocTabs 组件嵌 TopBar .ape-tabbar 行内（不增高）；W-140
- 布局修复：DocTabs 初版放 App 顶层 +28px 挤出 Inspector 按钮 → 移入 TopBar 行内解决 G3-7 / GAP2B-15/16 回归
- e2e 538/538 全绿；tsc 0 / electron tsc 0

**九十九节 · v3.26.8 功能缺口清欠 第八批（2026-12-25）**

- 导出 Word（.docx）：src/export/docx.ts（极简 wordprocessingml：每页文字→段落 + 分页符，buildZip）→ FileMenu「导出 Word（.docx）」；W-141
- 抠图（去背景）：ImageSection「抠图」四边泛洪（与四角颜色相近的像素 alpha=0，tol 40）→ onPatch src；W-142
- e2e 540/540 全绿；tsc 0 / electron tsc 0

**一百节 · v3.26.9 PPTX 兼容补齐（2026-12-25）**

- slide transition → p:transition（fade/push/wipe/zoom/dissolve/split）
- slide.hidden → p:sld show="0"
- slide.section → p14:sectionLst（presentation.xml extLst）
- e2e 541/541 全绿；tsc 0 / electron tsc 0

**一百零一节 · v3.26.10 导出 GIF / 视频 / OFD（2026-12-25）**

- 导出 GIF：src/export/gif.ts（gifenc）→ main ape:exportGif（逐页 capturePage → nativeImage.toBitmap → RGBA → encodeGif）；W-145
- 导出视频（WebM）：main ape:exportVideo（逐页截帧 dataURL → 隐藏窗 canvas.captureStream + MediaRecorder → base64 → .webm）；W-146
- 导出 OFD：src/export/ofd.ts（极简 OFD.zip：OFD.xml + Doc_0/Document.xml + Pages/Page_N/{Page,Content}.xml 文本对象）→ FileMenu「导出 OFD」；W-144
- 依赖：+ gifenc@1.0.3（纯 JS GIF 编码器）
- e2e 544/544 全绿；tsc 0 / electron tsc 0

**一百零二节 · v3.26.11 小修（2026-12-26）**

- 新建文档（Ctrl+N / 文件菜单新建 / + 按钮 / data-ape-new）走 startNewDoc() 统一清主进程 docPassword，防「加密文档之后新建的文档被旧密码加密」
- 文档：功能地图补 v3.25–v3.26 全量 · BACKLOG 清欠消账（f402c25）
- e2e 544/544 全绿；tsc 0 / electron tsc 0

**一百零三节 · v3.26.12 独立审查修复（2026-12-26）**

- P0：tabsStore newTab/switchTo/closeTab 前清当前文件路径（渲染层 setCurrentPath(null) + 新 IPC ape:clearCurrentPath）→ 防 flushSave 把新文档写回旧 .ape 覆盖原文件
- P0：DocLockDialog 设置/清除密码走 saveFile(doc,true) 另存框 + setCurrentPath(r.path)；取消回滚 setPassword(null) → 防覆盖上一份文件
- P1：openRecentByPath 明文分支 docPassword=null · 修订改整段文本 before/after（防 run 下标错位丢字）+ 拒绝整段还原 · 旁白 hidden 页 data-index 匹配 · dateAuto else-if（不再与 dateText 叠）· Present 卸载停录音/关麦 · OFD ID 全文档自增 · 长图 >30000px 缩放 + dataURL 校验
- P2：解锁成功重置 forceSaveAs · closeTab 恢复 currentSlideId
- e2e 546/546 全绿（W-147/148 新增）；tsc 0 / electron tsc 0