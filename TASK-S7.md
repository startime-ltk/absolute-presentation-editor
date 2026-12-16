# 任务书 · S7（打磨包）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— **重点看「踩过的坑」第 1、2 条**，本轮 P1 会正面撞上
2. `src/components/Canvas.tsx` —— 现有的拖拽/框选/双击判定全在这里，P1 要复用它的模式
3. `src/components/NodeView.tsx` —— 8 个手柄在这里画，**本轮允许修改**
4. `src/store/docStore.ts` —— 所有改动走 `applyDoc()`（撤销已接好，别绕过它）

---

## 1. 目标

不加新功能，把已有的做扎实。四项，按顺序做。

做完之后，它从「demo 能用」变成「拿得出手」。

---

## 2. P1 · 手柄拖拽缩放（本轮重点，2—3 天）

### 2.1 现状

`NodeView.tsx` 的 `SelectionFrame` 画了 8 个手柄 + 1 个旋转点，但全部 `pointerEvents: 'none'`，纯装饰。用户会去抓，抓不动。

### 2.2 要做的

| # | 行为 |
|---|---|
| P1-1 | 8 个手柄（nw/n/ne/e/se/s/sw/w）可拖拽改变节点 `box` |
| P1-2 | 拖角手柄时按住 `Shift`：保持原宽高比 |
| P1-3 | 拖任意手柄时按住 `Alt`：以中心为基准缩放 |
| P1-4 | 拖动过程实时反馈，`pointerup` 才提交模型（复用现有 `offsetsRef` 模式） |
| P1-5 | 提交走 `setBox(id, box)`，一次拖拽 = 撤销栈一步 |
| P1-6 | 最小尺寸 1px（`setNodeBox` 已有下限，不要绕过） |
| P1-7 | 旋转点继续保持「只画不实现」，**本轮不做旋转** |

### 2.3 三个必须注意的技术点

**① 绝对不能在 `pointerdown` 里立即 `setPointerCapture`**

`PROGRESS.md` 坑 1 就是这条：一旦捕获，浏览器把 `click` / `dblclick` 重定向到捕获元素，双击进编辑就废了。

正确做法（`Canvas.tsx` 里已有现成范例）：**懒捕获** —— `pointermove` 超过 3 个屏幕像素才 `setPointerCapture`。

**② 命中优先级：手柄 > 节点 > 画布**

手柄现在 `pointerEvents: 'none'`，要让它们能收到事件，但**不能破坏节点本身的拖拽**。建议：
- 手柄加 `data-handle="nw"` 这类属性，`pointerEvents: 'auto'`
- `Canvas` 的 `pointerdown` 里**先查 `target.closest('[data-handle]')`**，命中就走「缩放」分支，否则再走现有的「移动」分支

**③ 手柄尺寸已经按 `1/zoom` 反算过**

`handleSize = 8 / zoom`。缩放计算里要把屏幕位移换算回文档坐标（`/ zoom`），和现有 `toModel()` 一致。

### 2.4 缩放算法

设原盒 `{x, y, w, h}`，指针文档坐标位移 `(dx, dy)`：

| 手柄 | 新值 |
|---|---|
| `se` | `w += dx`, `h += dy` |
| `nw` | `x += dx`, `y += dy`, `w -= dx`, `h -= dy` |
| `ne` | `y += dy`, `w += dx`, `h -= dy` |
| `sw` | `x += dx`, `w -= dx`, `h += dy` |
| `n` / `s` | 只改 `y,h` 或 `h` |
| `e` / `w` | 只改 `x,w` 或 `w` |

`Shift`（等比）：以变化的那个轴的比值去推另一个轴；`Alt`（中心）：把 `dx`/`dy` 的影响对半分到两侧。

**边界情况**：拖过对边时不要出现负宽高——`setNodeBox` 会夹到 1，但视觉上会「卡住」。建议在计算时先夹一次，避免手柄越界后指针与手柄分离。

### 2.5 组合与表格

- **组合**：`box` 是子节点的包围盒，只读（属性面板里已经这么做了）。**手柄不要显示**，或显示了但拖拽无效——推荐直接不渲染手柄，避免误导
- **表格**：可以缩放，但要同步 `colWidths` / `rowHeights` 吗？**本轮不做**，只改 `box`，表格按比例拉伸即可（渲染层是按数组铺的，可能出现裁切）。写进交接说明
- **线条**：`x1/y1/x2/y2` 是相对 box 的坐标，改 box 会改变视觉长度。可接受，不做特殊处理

---

## 3. P2 · 多页排序（1—2 天）

### 3.1 要做的

| # | 行为 |
|---|---|
| P2-1 | 缩略图支持拖拽重排 |
| P2-2 | 拖动时显示插入位置指示线 |
| P2-3 | 松手后页面顺序改变，缩略图与画布同步 |
| P2-4 | `Ctrl+Z` 可回退 |
| P2-5 | 拖拽不应触发「切换当前页」 |

### 3.2 实现建议

- 用 **pointer 事件**，不要用 HTML5 原生 `draggable`（和现有的 pointer 体系不一致，而且在某些浏览器下会与图片拖拽冲突）
- `ops.ts` 加纯函数 `moveSlide(doc, slideId, toIndex): Doc`
- `docStore` 加 `moveSlide` action，走 `applyDoc()`
- 阈值：移动超过 4px 才算拖拽，否则视为点击切页

---

## 4. P3 · 改文档标题（半天）

| # | 行为 |
|---|---|
| P3-1 | 顶栏右侧的标题可点击编辑 |
| P3-2 | 回车 / 失焦提交，`Esc` 取消 |
| P3-3 | 写入 `doc.meta.title`，进撤销栈 |
| P3-4 | 导出文件名用新标题 |
| P3-5 | 刷新后标题保留 |

实现建议：点击后原地换成 `<input>`，样式与标题一致，不要弹窗、不要模态框。

---

## 5. P4 · 属性面板标签换行（半小时）

`Inspector.tsx` 里「边框色」「边框粗」两个 `.field-label` 宽度只有 30px，中文两个词会折行。

修法：该处标签改成不折行（`white-space: nowrap` + 适当加宽），或把文案缩短成「边框」「粗细」。**选一种，别两种都上。**

---

## 6. 文件边界

**允许修改：**

```
src/components/Canvas.tsx        缩放分支、命中优先级
src/components/NodeView.tsx      手柄加 data-handle + pointerEvents
src/components/Thumbnails.tsx    拖拽重排
src/components/TopBar.tsx        标题编辑
src/components/Inspector.tsx     标签换行
src/model/ops.ts                 moveSlide 纯函数
src/store/docStore.ts            moveSlide / setTitle action
src/styles.css                   手柄、插入指示线、标题输入框
```

**绝对不许动：**

```
src/model/types.ts       冻结契约
src/model/serialize.ts
src/export/*             导出已验收通过，本轮不碰
package.json             不许加依赖
```

---

## 7. 禁止事项

- 不许加依赖
- 不许在 `pointerdown` 里立即 `setPointerCapture`（坑 1）
- 不许用原生 `dblclick` 判定（坑 2，用 `lastDownRef` 自判那套）
- 不许用 HTML5 `draggable` 做缩略图排序
- 不许改 `types.ts`
- 不许留 TODO / 省略号

---

## 8. 验收标准（Lead 会用真实鼠标键盘逐条实测）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 插入矩形，拖右下角手柄向右下 100px | 宽高各 +100，左上角不动 |
| 2 | 拖左上角手柄向右下 50px | 左上角移动，右下角不动 |
| 3 | 按住 `Shift` 拖角手柄 | 宽高比保持不变（误差 < 2%） |
| 4 | 按住 `Alt` 拖角手柄 | 以中心为基准，中心点不动 |
| 5 | 拖手柄后 `Ctrl+Z` | **一步**回到原尺寸 |
| 6 | 拖手柄时 | 节点位置不跟着平移（不误触移动） |
| 7 | 双击文本节点 | 仍能进编辑（坑 1 未复发） |
| 8 | 选中组合 | 不显示可拖手柄 |
| 9 | 三页文档，把第 1 页拖到末尾 | 顺序变成 2,3,1，内容跟着走 |
| 10 | 上一步后 `Ctrl+Z` | 顺序回退 |
| 11 | 点缩略图（不拖） | 正常切页，不触发重排 |
| 12 | 点顶栏标题改成「测试文档」回车 | 标题更新 |
| 13 | 接着点导出 | 文件名含「测试文档」 |
| 14 | 标题改完 `Ctrl+Z` | 标题回退 |
| 15 | 刷新页面 | 标题与页面顺序都保留 |
| 16 | 属性面板 | 「边框色」「边框粗」不换行 |
| 17 | `npx tsc --noEmit` / `npx vite build` | 双 exit 0 |
| 18 | 导出产物回归 | 仍能 `file://` 打开、零外部请求（本轮不该影响它） |

---

## 9. 交付格式

写 `HANDOFF-S7.md`，四节：

```markdown
# HANDOFF · S7
## 1. 文件树
## 2. 自检输出（tsc / build / 真实交互自测）
## 3. 我做的假设
## 4. 我明确没做的
```

聊天里只回一句「已写入 HANDOFF-S7.md」。

---

## 10. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v1.2，能力表追加 S7 四项
- BACKLOG：删掉已修的项（U1 标签换行、F2 多页排序、F7 改标题、U2 手柄不可拖）
- 新坑写进「踩过的坑」

---

## 11. 提醒

- 本轮四项互相独立，**先做完 P1 再动 P2**——P1 会改 `Canvas.tsx` 的命中优先级，P2 会改 `Thumbnails.tsx`，混着改容易把 pointer 逻辑搅乱
- 每完成一项，先用编辑器手动试一遍再往下

---

开始。
