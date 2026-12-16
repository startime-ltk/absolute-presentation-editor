# PROGRESS · APE

> 最后更新：2026-12-16
> 当前版本：**S1—S5 完成**（骨架 + 画布交互 + 文本编辑 + 属性面板 + 图片/线条/形状 + 组合 + 表格编辑 + 撤销重做）
> 状态：可运行、可编辑、可持久化、可撤销重做。六种对象（文本/形状/图片/线条/组合/表格）全部可创建、可编辑、可重置后可恢复，误操作可按 Ctrl+Z 回退（最多 50 步）。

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
**代码位置**：`Canvas.tsx` 的 `MoveDrag.captured` + `handlePointerMove`。

### 坑 2：原生 `dblclick` 本身不可靠

**现象**：改成懒捕获后，前两次双击能进编辑，**第三次又不行**（间歇失效）。
**原因**：原生 `dblclick` 会被焦点切换吞掉。
**解法**：**自己在 `pointerdown` 里判定双击** —— 350ms 内在同一文本节点上第二次按下即进入编辑。
**代码位置**：`Canvas.tsx` 的 `lastDownRef`。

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

---

## 三、已知限制（不是 bug，是范围外）

- 8 个缩放手柄**只画不可拖**，改尺寸只能走属性面板（S3 做）
- 文本 `runs` 退化为纯文本按行切分，无行内富文本（粗体/颜色是整段级的）
- 表格不支持合并单元格（`rowspan` / `colspan`），也不能拖拽调列宽 / 行高（走面板加删行列）
- 组合只支持**单层**：不能嵌套、不能双击进组内编辑、组内子元素不能单独选中；被编进组合的
  表格点不开单元格编辑（`promoteToTop` 会把命中直接提升到组合）
- 单元格编辑的「当前格」不在 `uiStore` 里，由 `TableCellEditor.tsx` 的模块级 store 持有：
  刷新页面后「当前格」归零（内容不受影响）
- 撤销 / 重做的历史**只在内存里**（不进 `localStorage`、不进 `serialize.ts`）：刷新页面 = 历史清空，
  「撤销」按钮变灰，但文档内容照常保留。上限 50 步，更早的操作永久丢弃。
- 撤销不会同步清理选择集：撤销后若选中的对象已不存在，`uiStore.selectedIds` 里会留一个失效 id
  （渲染与命中判定对不存在的 id 是安全的；编辑态由 `Canvas` 的兜底 `useEffect` 清掉）
- 无导出（S6）
- 只支持单页增删，无排序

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
- 导出单文件 HTML（S6）
- 多页排序
