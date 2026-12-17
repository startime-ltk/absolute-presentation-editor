# 任务书 · S11（图片裁剪）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `src/components/inspector/ImageSection.tsx` —— 裁剪入口加在这里
3. `src/utils/image.ts` —— 已有的图片压缩逻辑，裁剪生成新图要复用它
4. `src/store/docStore.ts` 的 `updateNode` —— 裁剪要靠它一次提交

---

## 1. 目标

现在插入图片只能选「裁切填满 / 完整放入」，**没法调构图**。做简历放头像、放产品图时，比例不对就是硬伤。

这一轮补上：能拖一个框，裁出想要的那一块。

---

## 2. 核心决策（已定，不要另设计）

### 2.1 裁剪 = 重编码，不改数据类型

`types.ts` 冻结，`ImageNode` 没有裁剪字段。

**做法**：裁剪确认时，用 `canvas.drawImage` 按裁剪框切出新图 → 高质量 WebP 重编码 → **替换 `src`**。

**代价**（必须写进交接说明）：
- 重复裁剪会有压缩累积。用 `quality: 0.92` 压住，视觉不可见
- 裁剪不可逆（但撤销能回退，因为历史栈存的是旧 `Doc` 引用）

**不许**为此改 `types.ts`。

### 2.2 裁剪用独立模态，不嵌在画布上

**不要**在画布上直接拖裁剪框——那要和 `useCanvasPointer` 的移动/缩放/框选三态纠缠，回归风险极高。

做成全屏模态覆盖层：

```
┌──────────────────────────────────────┐
│  裁剪图片                     [×]     │
├──────────────────────────────────────┤
│                                      │
│        ┌──────────────┐              │
│        │              │              │   ← 原图（按视口缩放显示）
│        │   裁剪框      │              │      框外压暗
│        │              │              │
│        └──────────────┘              │
│                                      │
├──────────────────────────────────────┤
│ 比例: [自由] [1:1] [4:3] [16:9] [原图] │
│                    [取消]  [确认裁剪]  │
└──────────────────────────────────────┘
```

### 2.3 一次提交，只占一步撤销

裁剪后要改两样：`src`（新图）和 `box`（新比例）。

**必须用一次 `updateNode(id, { src, box })`**，不要先 `updateNode` 再 `setBox`——那会占两步撤销。

`ops.updateNode` 已经支持 patch 里带 `box`（会走 `normalizeBox`），直接用。

---

## 3. 具体要做的

### 3.1 裁剪对话框

新建 `src/components/ImageCropDialog.tsx`：

| 元素 | 要求 |
|---|---|
| 遮罩 | 全屏 `position: fixed`，背景 `rgba(0,0,0,.72)`，`z-index` 高于画布 |
| 原图 | 居中显示，**按「视口 80%」等比缩放**（超出则缩小，小图不放大） |
| 裁剪框 | 初始 = 整张图；带 8 个手柄（四角 + 四边中点） |
| 框外遮罩 | 裁剪框以外压暗（用 4 个半透明 div 或 `clip-path`） |
| 拖框内部 | 移动裁剪框（不改变大小） |
| 拖手柄 | 调整裁剪框（对角手柄按住 `Shift` 锁定当前比例） |
| 比例预设 | 自由 / 1:1 / 4:3 / 16:9 / 原图比例；选中后**立刻把当前框调成该比例**（居中收缩） |
| 按钮 | 取消（`Esc` 也可）/ 确认裁剪 |
| 键盘 | `Esc` 取消；`Enter` 确认 |

### 3.2 裁出图片

新建 `src/utils/crop.ts`：

```ts
/** 裁剪框约束：限制在图内、最小 8px、可选锁定比例。 */
export function clampCropRect(rect: Rect, imgW: number, imgH: number, ratio: number | null): Rect;

/** 按裁剪框生成新图的 data URL（WebP 0.92；不支持 WebP 时退 JPEG 0.92）。 */
export function cropToDataUrl(img: HTMLImageElement, rect: Rect): string;

/** 裁剪后的节点 box：左上角不动，宽不变，高按新比例算。 */
export function boxAfterCrop(box: Box, cropW: number, cropH: number): Box;
```

**纯函数，不许 import react。**

### 3.3 入口

`ImageSection.tsx` 加一个「裁剪」按钮（与「换一张」并排）。

选中 SVG 图片时该按钮**禁用**，`title` 写「矢量图不支持裁剪」。

### 3.4 box 怎么变

裁剪后：**左上角不动，宽度保持不变，高度按新图比例计算**。

```
newH = round(box.w * cropH / cropW)
```

`boxAfterCrop` 只做这个计算，不碰 `setNodeBox`。

下限保护：`newH` 最小 1。

---

## 4. 文件边界

**允许新建：**

```
src/components/ImageCropDialog.tsx
src/utils/crop.ts
```

**允许修改：**

```
src/components/inspector/ImageSection.tsx   加裁剪按钮 + 打开对话框
src/styles.css                              对话框与裁剪框样式
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
src/model/*               本轮不碰模型层
src/components/canvas/*   不许碰画布交互
src/export/*              不许碰导出
src/store/docStore.ts
package.json              不许加依赖
```

> 注意：`ImageSection` 要打开对话框，需要把对话框挂在哪里？建议在 `ImageSection` 内部条件渲染（`position: fixed` 的元素放哪都能盖住全屏），这样**不用改 App.tsx / Canvas.tsx**。

---

## 5. 禁止事项

- 不许加依赖
- 不许改 `types.ts`（尤其不许加 `crop` 字段）
- 不许碰 `useCanvasPointer` / `Canvas.tsx`
- 不许把裁剪做成"在画布上拖框"
- 不许把图片渲成 canvas 再截图当裁剪（要用 `drawImage` 按源矩形裁）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 6. 验收标准

| # | 动作 | 期望 |
|---|---|---|
| 1 | 插入一张图片，选中 | 属性面板出现「裁剪」按钮 |
| 2 | 点「裁剪」 | 出现全屏对话框，原图居中，裁剪框 = 整图 |
| 3 | 拖裁剪框内部 | 框整体移动，大小不变 |
| 4 | 拖右下角手柄 | 框变大/变小，不超过图片边界 |
| 5 | 点「1:1」 | 框立刻变成正方形 |
| 6 | 点「16:9」 | 框变成 16:9 |
| 7 | 按 `Esc` | 对话框关闭，**图片没有任何变化** |
| 8 | 重新打开，裁一个明显的小区域，点「确认裁剪」 | 图片被裁，只剩选中的那块 |
| 9 | 看节点 `box` 的高度 | 按新图比例变了（宽度不变，左上角不动） |
| 10 | 上一步后 `Ctrl+Z` | **一步**回到裁剪前（图和 box 都回来） |
| 11 | 裁剪后点导出 | 产物里是新裁剪的图（不是原图） |
| 12 | 选中 SVG 图片 | 「裁剪」按钮禁用 |
| 13 | 连续裁两次 | 第二次仍能用，图不糊（视觉检查） |
| 14 | `tsc` / `vite build` | 双 exit 0 |
| 15 | 回归：拖拽、双击进编辑、手柄缩放、导出 | 全部正常 |

---

## 7. 交付格式

写 `HANDOFF-S11.md`，四节。聊天里只回一句「已写入 HANDOFF-S11.md」。

---

## 8. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.6，能力表追加「图片裁剪」，已知限制里加「重复裁剪有压缩累积」
- BACKLOG：删掉 F8（图片裁剪）
- 新坑写进「踩过的坑」

---

## 9. 提醒

- 裁剪是 `drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)`，不是先缩放再裁——顺序错了会糊
- 预览里原图的缩放系数要和生成时用的**源坐标**对应，否则用户框选的和裁出来的不是同一块
- 对话框必须能盖住顶栏（`z-index` 要压过 `.ape-topbar` 的 50）
- 浏览器打印测试环境提示：`vite dev` 在这个项目里会崩，**用 `vite build` + `vite preview --port 4173`**

---

开始。
