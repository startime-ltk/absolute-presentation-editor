# 任务书 · S9（对齐吸附 + 模板）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 六个已踩过的坑
2. `src/components/canvas/useCanvasPointer.ts`（S8 刚拆出来的，473 行）—— 拖动逻辑在这里
3. `src/model/ops.ts` 的 `moveNodes` / `setNodeBox` —— 吸附最终是通过它们落地的
4. `src/export/renderHTML.ts` —— 模板产出的文档必须能导出，本轮要回归它

---

## 1. 目标

不加新能力，补**手感**。

现在摆版式只能靠右侧面板输数字——做一页三个元素就要输六次坐标。这是拿它做真实材料时最累的地方。

两件事：

- **P1 智能吸附 + 参考线**（1.5 天）
- **P2 模板**（1 天）

---

## 2. P1 · 智能吸附

### 2.1 算法必须是纯函数

新建 `src/model/snap.ts`：

```ts
export interface Guide {
  axis: 'x' | 'y';       // x = 竖线（对齐左右中），y = 横线（对齐上下中）
  at: number;            // 文档坐标上的位置
  from: number;          // 参考线延伸范围（另一端元素的起止）
  to: number;
  kind: 'edge' | 'center' | 'page';
}

export interface SnapResult {
  dx: number;            // 需要在原位移上额外追加的吸附位移
  dy: number;
  guides: Guide[];
}

export function computeSnap(
  moving: Box,                       // 移动后的候选盒（已含原始位移）
  others: Box[],                     // 其他节点的盒（不含正在移动的那些）
  page: { w: number; h: number },
  threshold: number,                 // 文档单位，调用方传 4 / zoom
): SnapResult;
```

**铁律**：这个文件不许 import react、不许碰 DOM、不许读 store。它只做几何计算。

### 2.2 吸附对象

每个盒提供 6 条候选线：

| 轴 | 线 | 值 |
|---|---|---|
| x | 左 / 中 / 右 | `box.x` / `box.x + box.w/2` / `box.x + box.w` |
| y | 上 / 中 / 下 | `box.y` / `box.y + box.h/2` / `box.y + box.h` |

- 被测对象：`moving` 的 6 条线
- 参考对象：`others` 的 6 条线 + **画布**的左/中/右与上/中/下（`kind: 'page'`）

**取距离最近的一条**：x 轴与 y 轴各自独立取最近（所以可能同时吸左对齐和顶对齐）。距离相同取「先出现的」（others 顺序），保证行为可预测。

### 2.3 阈值

- 由调用方传 **`4 / zoom`**（4 个屏幕像素）
- `computeSnap` 内部不做除 zoom 的事，只管文档单位

### 2.4 参考线的视觉

- 强调色 `1px` 虚线，**按 `1/zoom` 反算**保证任意缩放下视觉粗细恒定
- 竖线从 `from` 到 `to`，覆盖「移动盒」与「产生吸附的那个参考盒」的纵向并集（画布线则贯穿整页高度）
- 松手 / 取消拖动时立刻消失

### 2.5 交互规则

| 情形 | 行为 |
|---|---|
| 默认 | 吸附开启 |
| 按住 `Alt` 拖动 | **临时关闭吸附**（`Shift` 已被单轴锁定占用） |
| 多选拖动 | 以**选区包围盒**参与吸附，不是逐个节点各自吸 |
| 拖手柄缩放 | **不做吸附**（本轮只做移动吸附） |
| 吸附后的位移 | 叠加到已有的临时位移上，`pointerup` 时一起提交；**一次拖动仍然只占一步撤销** |
| 拖动中实时预览 | 吸附要在拖动过程中生效（不是松手才跳） |

### 2.6 性能

`others` 每帧全量扫描。节点数 ≤ 500 时直接线性扫；超过 500 时只取「与移动盒在 x/y 上有重叠或距离 < 200」的候选。写清阈值，不要静默退化。

---

## 3. P2 · 模板

### 3.1 三个模板

新建 `src/model/templates.ts`，导出 `TEMPLATES: { id, name, thumbHint, build(page): Slide }[]`：

| id | 名称 | 内容 |
|---|---|---|
| `cover` | 封面 | 大标题（48px）+ 副标题（24px，灰）+ 一条 2px 强调色横线 |
| `bullets` | 要点页 | 标题（32px）+ 4 条要点（18px，左侧一条竖参考线） |
| `two-col` | 两栏 | 标题 + 左侧正文块 + 右侧矩形占位（示意插图位） |

所有模板用**主题色引用**（`@text` / `@accent` / `@muted`），不要写死 hex，这样换主题时跟着变。

### 3.2 入口

顶栏加「模板」按钮，点开一个小面板（三个选项，每个显示名称 + 一句描述）。选中后：

- 用模板内容**替换当前页**的节点（不是新建页）
- 走 `applyDoc()`，**可撤销**
- 面板自动关闭

实现建议：`.tb-menu` 绝对定位在按钮下方，点外面关闭（参照 `CanvasContextMenu` 的写法）。

### 3.3 不做

- 不做模板预览缩略图（先只给名字和描述，成本低）
- 不做「把当前页存为模板」
- 不做模板库管理

---

## 4. 文件边界

**允许新建：**

```
src/model/snap.ts           吸附纯函数
src/model/templates.ts      模板定义
src/components/TopBarTemplates.tsx   模板选择面板（或并入 TopBar）
```

**允许修改：**

```
src/components/canvas/useCanvasPointer.ts   接入 snap、暴露 guides
src/components/Canvas.tsx                   渲染参考线层
src/components/TopBar.tsx                   模板按钮
src/model/ops.ts                            如需要 setSlideNodes 之类的纯函数
src/store/docStore.ts                       套用模板的 action
src/styles.css                              参考线、模板面板
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
src/model/serialize.ts
src/export/*              除非模板产出无法导出，先报告
package.json              不许加依赖
```

---

## 5. 禁止事项

- 不许加依赖
- 不许在 `pointerdown` 里立即 `setPointerCapture`（坑 1）
- 不许用原生 `dblclick` 判定（坑 2）
- 不许让 `src/model/*` import react
- 不许把吸附写进 `useCanvasPointer` 的计算里（必须是 `model/snap.ts` 的纯函数，否则没法单测）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 6. 验收标准

### 6.1 吸附

| # | 动作 | 期望 |
|---|---|---|
| A1 | 拖矩形靠近另一个矩形的左边（差 3px） | 吸附对齐，出现一条竖参考线 |
| A2 | 继续拖到差 10px | **不吸附**（超阈值），无参考线 |
| A3 | 拖到两个矩形的**中心线**接近 | 中线吸附，参考线显示 |
| A4 | 拖到接近画布水平中央 | 吸附到页面中线 |
| A5 | 按住 `Alt` 重复 A1 | **不吸附** |
| A6 | 松手 | 参考线立刻消失，位置停在吸附后的位置 |
| A7 | 上一步后 `Ctrl+Z` | **一步**回到拖动前 |
| A8 | 缩放到 50% 后重复 A1 | 4 屏幕像素的吸附手感不变（阈值按 zoom 换算） |
| A9 | 缩放到 200% 后重复 A1 | 同上 |
| A10 | 多选两个对象一起拖 | 以整体包围盒吸附，不是各自吸 |
| A11 | 拖手柄缩放 | 不出现参考线（本轮不做缩放吸附） |

### 6.2 模板

| # | 动作 | 期望 |
|---|---|---|
| B1 | 点「模板」按钮 | 弹出三个选项 |
| B2 | 选「封面」 | 当前页出现标题 + 副标题 + 横线 |
| B3 | 上一步后 `Ctrl+Z` | 回到套用前的页面内容 |
| B4 | 选「要点页」 | 标题 + 4 条要点 |
| B5 | 套用模板后点导出 | 产物正常，文字可选中、能翻页 |
| B6 | 套用模板后改主题色 | 模板里的元素颜色跟着变（说明用的是 `@` 引用而不是写死 hex） |

### 6.3 回归

| # | 判据 |
|---|---|
| R1 | `tsc` / `vite build` 双 exit 0 |
| R2 | 手柄拖拽缩放仍可用 |
| R3 | 拖手柄后双击文本仍能进编辑 |
| R4 | 撤销 / 重做仍可用 |
| R5 | 表格合并仍可用 |
| R6 | 导出产物仍 `file://` 可打开、零外部请求、字体内嵌 |

---

## 7. 交付格式

写 `HANDOFF-S9.md`，四节。聊天里只回一句「已写入 HANDOFF-S9.md」。

---

## 8. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.4，能力表追加吸附与模板
- BACKLOG：删掉「对齐吸附」与「模板/示例」两条，把「等距分布提示」保留（本轮没做）
- 新坑写进「踩过的坑」

---

## 9. 提醒

- **吸附最容易出的问题是"粘手"**：阈值太大，用户想微调却总被拽走。4 屏幕像素是保守值，先按这个做，别自作主张放大
- 参考线粗细必须按 `1/zoom` 反算，否则放大后会变成一条粗带
- 模板里的颜色必须用 `@` 引用，写死 hex 会导致 B6 直接挂

---

开始。
