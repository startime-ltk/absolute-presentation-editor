# HANDOFF · S11

> 会话：s11-crop（图片裁剪）
> 日期：2026-12-17
> 起点：v1.5（S1—S10，`tsc` / `vite build` 双 0 基线已确认）
> 终点：v1.6，任务书 1—15 条全部落地
> `npx tsc --noEmit` / `npx vite build` 双 exit 0；CDP 真实鼠标键盘 **40 条断言全过 / 0 失败** + 回归 **35 条全过**
> **没有执行任何 `git commit` / `git push`**，改动全部留在工作区。

---

## 1. 文件树

只动了任务书第 4 节允许的 4 个文件（`git status` 只有这 4 个 + 一个未跟踪的 `TASK-S11.md`）：

```
新建：
src/components/ImageCropDialog.tsx      403 行   全屏裁剪模态（原图显示、裁剪框、8 手柄、压暗、比例预设、快捷键）
src/utils/crop.ts                       118 行   clampCropRect / cropToDataUrl / boxAfterCrop（纯函数，不 import react）

修改：
src/components/inspector/ImageSection.tsx  75 → 107 行   加「裁剪」按钮（SVG 禁用）+ 条件渲染对话框 + 一次提交
src/styles.css                            591 → 783 行   .crop-* 全套样式（遮罩 9600、手柄、压暗、页脚）

文档：
PROGRESS.md（v1.6 + 能力表 71—75 + 已知限制 + 坑 37—40）、BACKLOG.md（删 F8）
```

**没动的**（任务书冻结项）：`src/model/types.ts`、`src/model/*`、`src/components/canvas/*`、
`src/export/*`、`src/store/docStore.ts`、`package.json`（零新增依赖）。

测试与中间产物在 `temp/s11/`（按约定不清理）：

```
make-png.mjs         本地生成 400×300 四象限纯色 PNG（纯 zlib 手写，不联网、不加依赖）
quad.png             那张测试图
verify.mjs           验收 1—13 的 CDP 脚本（40 条断言）
shots.mjs            对话框 / 裁剪后的截图
probe.mjs            样式探针（确认遮罩真的盖住视口与顶栏）
probe-shade.mjs      像素采样（确认「框内亮、框外暗」）
export-cropped.html  验收 11 的导出产物
shot-dialog.png / shot-cropped.png   目检截图
```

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
✓ 81 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-BswhU0YP.css                             14.85 kB │ gzip:  3.37 kB
dist/assets/index-Cdks7_e6.js                             255.77 kB │ gzip: 83.83 kB
✓ built in 433ms

build exit=0
```

`index-*.js` 237.44 kB（S8）→ 255.77 kB，增量 = 裁剪对话框 + 几何计算；字体仍没进 bundle。

### 2.3 真实鼠标键盘验收（`node temp/s11/verify.mjs`，headless Edge + `vite preview` 生产构建 + 全新 profile）

```
=== 1 · 插入图片，「裁剪」按钮出现 ===
  PASS  1 选中图片后属性面板出现「裁剪」按钮
  PASS  1 PNG 图片的「裁剪」按钮可用
  PASS  1 图片已插入（文档里有 image 节点）
=== 2 · 打开对话框：整图、裁剪框 = 整图、压过顶栏 ===
  PASS  2 出现全屏裁剪对话框
  PASS  2 裁剪框初始 = 整张图（与显示盒完全重合）
  PASS  2 尺寸文字 = 400 × 300
  PASS  2 层级压过顶栏（z-index ≥ 9600 且左上角命中遮罩）
  PASS  2 原图居中显示，且未被放大（400×300 原尺寸）
=== 4 · 拖右下角手柄：能变大变小、不越界 ===
  PASS  4 拖 se 向左上 → 框变小
=== 3 · 拖框内部：整体移动、大小不变 ===
  PASS  3 框整体右移 +30 / 下移 +20
  PASS  3 框大小不变
=== 4（续）· 拖到图片外 → 夹在边界 ===
  PASS  4 拖出图片外 → 框被夹在图片右下边界
=== 5/6 · 比例预设（重开对话框，从整图开始）===
  PASS  5 重开后裁剪框回到整图（400×300）
  PASS  5 点「1:1」→ 框立刻变成正方形
  PASS  6 点「16:9」→ 框变成 16:9
=== 7 · Esc 取消：图片没有任何变化 ===
  PASS  7 模态开着按 Delete 不会删掉图片（全局快捷键被吃掉）
  PASS  7 Delete 之后对话框还在
  PASS  7 Esc 后对话框关闭
  PASS  7 取消后 src 与 box 都没有变
=== 8/9 · 裁左上角一小块 → 图片真的只剩那块 ===
  PASS  8 裁剪框已缩到约 200×100
  PASS  8 确认后对话框关闭
  PASS  8 文档里的 src 换成了新图
  PASS  8 新图尺寸 = 200×100（确实只裁了那一块）
  PASS  8 新图整张都是左上角那块的颜色（红）
  PASS  8 新图里没有其它三个象限的颜色
  PASS  9 box 宽度不变、左上角不动
  PASS  9 box 高度按新图比例（400×100/200 = 200）
=== 11 · 导出产物里是新图 ===
  PASS  11 导出真的产出了 HTML
  PASS  11 产物里带的是裁剪后的新图
  PASS  11 产物里没有原图
=== 10 · Ctrl+Z 一步回到裁剪前 ===
  PASS  10 一步撤销：src 与 box 一起回到裁剪前
  PASS  10 重做回到裁剪后的状态
=== 13 · 连续裁两次 ===
  PASS  13 第二次仍能打开裁剪框（新图 200×100 已载入）
  PASS  13 第二次的初始框 = 新图整张（200×100）
  PASS  13 第二次裁剪生效（src 再次变化）
  PASS  13 二次裁剪后仍是纯色块（没有出现糊边噪点）
  PASS  13 二次裁剪后的尺寸与预设一致（16:9 → 约 1.778）
=== 12 · SVG 图片禁用裁剪 ===
  PASS  12 选中 SVG 图片时「裁剪」按钮禁用
  PASS  12 按钮 title 写「矢量图不支持裁剪」
  PASS  1—13 全程零未捕获异常 / 零 console.error

--- 结果：PASS 40 / FAIL 0 ---
```

判据的含金量（不是"看起来对"）：

- **验收 8** 是**像素级**的。测试图是四象限纯色（左上红 / 右上绿 / 左下蓝 / 右下黄），
  裁左上 200×100 之后把新图 `src` 画进 canvas，按 4×4 网格采样：平均色必须≈红、通道离散度 < 30、
  且不接近绿 / 蓝 / 黄。这同时证明了「新图只包含被框住的那块」和「裁的不是缩放后的显示图」。
- **验收 10** 读的是落盘文档：一步 `Ctrl+Z` 之后 `src` 与原值逐字相等、`box` 四个字段全部回到原值。
- **验收 11** 比的是字符串：产物里必须出现**新** `src`、且**不含原** `src`。
- **验收 2** 的「压过顶栏」不看 z-index 数字就算数，而是 `document.elementFromPoint(10, 10)` 命中的元素
  必须 `closest('[data-crop-dialog]')`（左上角就是顶栏所在的位置）。

### 2.4 回归（验收 15，`node temp/s8/regress.mjs`）

S8 的那套 35 条回归重跑：

```
--- 结果：PASS 35 / FAIL 0 ---
```

覆盖：手柄拖拽缩放（R3-1）、拖手柄后双击三次仍能进编辑（R4-1）、撤销 / 重做（R5）、
多页排序（R6）、导出（R7-1..6：真产物 3.6MB、两段 @font-face、零外链、`file://` 零外部请求零异常）、
六种属性面板、右键菜单、Delete、图片面板。

### 2.5 目检

- `temp/s11/shot-dialog.png`：对话框全貌（顶栏被盖住、原图居中、框内亮框外暗、页脚比例与按钮）
- `temp/s11/shot-cropped.png`：裁完的节点（400×275，红为主，右缘一条绿、下缘一条蓝 —— 正是框到的那块）
- 压暗的量化证据（`probe-shade.mjs`）：框内像素 `[214,49,45]`（原色），框外 `[100,84,25]` / `[16,33,84]`（压暗后）

---

## 3. 我做的假设

**坐标与几何**

1. 裁剪框的一切坐标都是**源图像素坐标**；显示坐标 = 源坐标 × `scale`（`scale = min(1, 80% 视口 / 原图)`，
   小图不放大）。确认时把**源矩形**直接交给 `cropToDataUrl`，中间不再过一次显示尺寸 —— 这样「框到的」
   与「裁出来的」天然是同一块（任务书第 9 节第二条的落点）。
2. 「视口 80%」与「头脚要放得下」取更小者：`maxW = min(viewportW*0.8, viewportW-96)`、
   `maxH = min(viewportH*0.8, viewportH-144)`。所以超大图在矮窗口里会略小于 80%，但不会顶到页脚。
3. 源坐标一律取整（`Math.round`）：`drawImage` 传整数可避免边缘半像素重采样；代价是比例可能有
   ≤0.5px 的取整误差（见 `PROGRESS.md` 坑 40）。
4. 最小裁剪边长 8px（`CROP_MIN`），比 8px 还小的图按图的实际尺寸收敛。

**交互**

5. 比例预设选中即**锁定该比例**（角手柄续拖仍保持该比例）；点「自由」解锁。
   角手柄按住 `Shift` 时锁的是**当前框的比例**（与 S7 缩放「Shift 等比」的语义一致）；
   边手柄在锁定态下也保持比例，未被拖的那一轴按**原中心对称**伸缩（不让框跳到一边）。
6. 预设是「以当前框为上限、居中收缩」到该比例，**不放大**（放大就会超出图外，等于把框顶到边界）。
7. 初始裁剪框 = 整张图，此时拖框内部**不会移动** —— 这是 `clampCropRect` 的正确结果（坑 38），不是 bug。
8. 三次信息性文案：尺寸 `w × h px`、`比例` 行的 5 个按钮、页脚 `取消 / 确认裁剪`；`Esc` 取消、`Enter` 确认。
9. 模态用**捕获阶段 + `stopImmediatePropagation()`** 吃掉除「焦点在输入框」以外的所有按键。
   没有这一步，`useCanvasKeyboard` 的全局 `Delete` 会在裁剪框开着时把正在裁的图删掉（已加验收断言）。
10. 遮罩层 `z-index: 9600`：高于顶栏（50）、缩略图插入指示线（60）、放映层（9000）、模板面板（9500）；
    低于右键菜单（9999），但模态开着时右键菜单不会出现，实际不冲突。
11. 框外压暗用**4 个 `div`** 拼（不用 `clip-path`）：几何好量、调试直观，也不依赖裁剪路径的兼容性。

**数据与提交**

12. 一次 `onPatch({ src, box })`：`ImageSection` 走的是 `Inspector` 传下来的 `updateNode(id, patch)`，
    `patch` 里同时有 `src` 与 `box`，`docStore` 的 `isRunsOnlyPatch` 不会命中 → 只记一步历史。
13. `boxAfterCrop`：`x/y/w` 原样，`h = max(1, round(w * cropH / cropW))`。裁得又高又窄时节点会变很高，
    **不会**自动缩回画布内（那是另一件事，见第 4 节）。
14. `fit`（cover / contain）保持原样不动：裁完的 `box` 与新图同比例，两种 fit 视觉一致。
15. 重编码：优先 `image/webp` q0.92；若返回 `data:image/png`（不支持 WebP 的实现）就换 `image/jpeg` q0.92
    —— 判据与 `utils/image.ts` 完全一致。透明图走 JPEG 回退时会丢 alpha（记录在案）。
16. SVG 判定：`src` 以 `data:image/svg` 开头，或（外链）以 `.svg` 结尾 / 后接 `?` `#`。命中即禁用按钮并给 title。
17. 对话框记的是**节点 id**（`croppingId === node.id`）而不是布尔：切换选中对象时对话框自动收起，不会「串图」。
18. GIF 允许裁剪：裁完是静态的第一帧（重编码的自然结果），没有额外提示。

**工程**

19. 改的是已存在的 `ImageSection.tsx` / `styles.css`：用 `node -e "fs.writeFileSync(...)"` 原地写（PROGRESS 坑 27），
    没有用 `edit` / `write` 覆盖（F: 盘会 `ReplaceFileW EIO`）。
20. 测试图不用网络图：`temp/s11/make-png.mjs` 用 `zlib.deflateSync` + 手写 CRC 生成 PNG（零依赖）。

---

## 4. 我明确没做的

1. **不裁剪 SVG**（任务书要求禁用）；也没有「把 SVG 栅格化后再裁」的降级路径。
2. **不做旋转 / 翻转 / 拉直**：只有矩形裁剪框。
3. **裁剪后不把节点缩回画布内**：`box.w` 不变、`h` 按比例算，极端比例可能超出画布（用户可再拖手柄）。
4. **不支持多选 / 组合内的图片裁剪**：属性面板本来就只处理单选，组合节点不显示图片面板（F5 欠账）。
5. **没有「重置裁剪」/「恢复原图」**：原图只在撤销栈里（刷新即无）。要保底请保留原始文件。
6. **不做键盘微调裁剪框**：方向键在模态里被吃掉（不响应），只用鼠标。
7. **重复裁剪的压缩累积是既定代价**（任务书 2.1 明确接受）：0.92 的 WebP 实测两次后仍是纯色无噪点，
   但理论上每裁一次都会再压一次。
8. **不保存裁剪历史 / 不做非破坏裁剪**：没有 `crop` 字段，`types.ts` 一个字没动。
9. **触摸 / 触控笔未实测**：只验了鼠标指针（`touch-action: none` 已加）。
10. **跨域外链图片**：canvas 会被污染，`toDataURL` 抛 `SecurityError`，对话框底部会显示错误文案并停在那里；
    没有做「自动转同源代理」之类的兜底（不在本轮范围）。
11. **不碰 `App.tsx` / `Canvas.tsx` / `docStore` / `export` / `model`**：遵守任务书第 4 节的文件边界。
12. **没有为对话框加「打开时锁定页面滚动」**：遮罩已经挡住指针，滚轮滚动底层画布不影响正确性。

### 复核用的命令

```bash
npx tsc --noEmit
npx vite build
npx vite preview --port 4173 --strictPort --host 127.0.0.1
# 另一个窗口：全新 profile 起 headless Edge（profile 放 %TEMP%，见坑 19）
#   msedge --headless=new --remote-debugging-port=9471 --user-data-dir=%TEMP%\ape-s11-xxx about:blank
node temp/s11/make-png.mjs temp/s11/quad.png 400 300        # 生成测试图（不联网）
node temp/s11/verify.mjs 9471 http://127.0.0.1:4173/ temp/s11/quad.png   # 验收 1—13（40 条）
node temp/s11/shots.mjs 9471 http://127.0.0.1:4173/ temp/s11/quad.png    # 截图
node temp/s8/regress.mjs 9471 http://127.0.0.1:4173/                     # 回归 35 条
```
