# 任务书 · S5（撤销 / 重做）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 已完成 19 项能力 + **五个已踩过的坑**（尤其坑 1、坑 2 关于 pointer 与 dblclick）
2. `src/model/types.ts` —— 冻结契约，**一个字符都不许改**
3. `src/store/docStore.ts` —— 本次改动的主战场
4. `src/model/ops.ts` —— 注意：**所有操作都是纯函数、返回新对象**
5. `C:\Users\25323\Desktop\项目方案.md` 第 8.3 节（撤销规格）

---

## 1. 目标

给编辑器加上撤销 / 重做。这是导出（S6）之前必须有的兜底——用户误删一个表格现在没法回退。

---

## 2. 架构决定（已定，不要另设计）

### 2.1 用「文档引用快照栈」，不用命令模式

`项目方案.md` 原文写的是「命令栈，不记录整份文档快照」。**这里有意偏离，理由如下：**

`ops.ts` 全部是纯函数，`addNode` 是 `{...slide, nodes: [...slide.nodes, node]}` 这种写法——**新文档与被旧文档共享所有未改动的节点对象**（结构共享）。

所以存一个 `Doc` 引用，实际内存增量只有「变更路径上的那几个对象 + 一个数组」，不是整份文档的深拷贝。

| 方案 | 正确性 | 复杂度 | 漏操作风险 |
|---|---|---|---|
| 命令模式 | 每个操作都要写正反两条命令 | 高 | **高**（新增一种操作忘写反向命令就静默坏掉） |
| 引用快照 | 天然正确 | 低 | **零** |

**决定：引用快照栈，上限 50 步。** 不要写 `undo()` / `redo()` 的反向命令。

### 2.2 数据形状

```ts
interface HistoryEntry {
  doc: Doc;
  currentSlideId: ID;
}
interface History {
  past: HistoryEntry[];    // 最多 50，越靠后越新
  future: HistoryEntry[];
  /** 连续输入合并用 */
  lastKey: string | null;
  lastAt: number;
}
```

**历史只在内存里，不进 localStorage。** 刷新页面 = 历史清空。这一点写进交接说明。

---

## 3. 具体要做的

### 3.1 记录时机（关键）

在 `docStore` 里加一个统一的收口函数，**所有会改 `doc` 或 `currentSlideId` 的动作都必须走它**：

```ts
/** 记录 + 应用 + 落盘。key 用于合并连续同类操作。 */
const applyDoc = (next: Doc, nextSlideId?: ID, mergeKey?: string) => { ... }
```

规则：

- 只有 `next !== state.doc` 或 `nextSlideId !== state.currentSlideId` 时才记历史（**无变化的操作不进栈**）
- 记的是**变更前**的 `{doc, currentSlideId}`
- `mergeKey` 相同的连续操作，若距上次不足 **1000ms**，则**替换**栈顶而不是新增（这样连打 10 个字只占 1 步）
- 任何一次成功入栈后，`future` 必须清空

**必须接进 `applyDoc` 的动作**（现在都直接 `set(patch)`，要逐个改）：
`addText` / `addShape` / `addImage` / `addLine` / `addTable` / `setBox` / `moveMany` / `updateNode` / `deleteNodes` / `reorder` / `groupSelection` / `ungroup` / `tableAddRow` / `tableRemoveRow` / `tableAddCol` / `tableRemoveCol` / `setCellText` / `patchCells` / `addSlide` / `removeSlide` / `resetDoc`

**合并键约定**：
- 文本输入：`text:${nodeId}`
- 单元格输入：`cell:${nodeId}:${index}`
- 拖动：`move:${ids.join(',')}`
- 其余操作：不传 `mergeKey`（每次都是独立一步）

### 3.2 撤销 / 重做

```ts
undo(): void
redo(): void
canUndo(): boolean
canRedo(): boolean
```

- `undo`：`past` 为空则不动；弹出栈顶 → 当前 `{doc,currentSlideId}` 推入 `future` → 应用弹出的那个 → **立即落盘**（`saveDoc`，不要走 200ms 防抖，否则连按撤销会丢状态）
- `redo`：镜像
- 撤销后如果恢复的 `currentSlideId` 已不存在（删页的情况），回退到 `doc.slides[0].id`

### 3.3 界面

- 顶栏「撤销」按钮：现在是 `disabled` 占位，接上 `undo`，`disabled={!canUndo()}`，`title` 写「撤销 (Ctrl+Z)」
- **新增**「重做」按钮，同样处理，`title` 写「重做 (Ctrl+Shift+Z)」
- 快捷键：`Ctrl+Z` 撤销、`Ctrl+Shift+Z` 与 `Ctrl+Y` 重做

### 3.4 快捷键的作用域（重要）

`Ctrl+Z` **只在不处于输入状态时**才触发文档撤销：

- 焦点在 `input` / `textarea` / `select` 内 → 不拦截，让浏览器做原生文本撤销
- 焦点在 `contenteditable` 内（文本编辑层、单元格编辑层）→ 同样不拦截
- 其他情况 → `preventDefault()` 后执行文档撤销

参考 `Canvas.tsx` 里已有的 `isTypingTarget()`，可以抽到 `utils/` 复用，但**不要改它的行为**。

---

## 4. 文件边界

**只许改：**

```
src/store/docStore.ts        主战场：applyDoc + undo/redo + 把所有动作接进去
src/components/TopBar.tsx    撤销/重做按钮
src/App.tsx                  挂快捷键（或新建 hook，见下）
src/styles.css               按钮禁用态微调（如需要）
```

**允许新建：**

```
src/utils/keyboard.ts                isTypingTarget（从 Canvas 抽出来复用）
src/store/history.ts                 历史栈纯逻辑（若不放在 docStore 里）
src/hooks/useHistoryShortcuts.ts     快捷键 hook
```

**绝对不许动：**

```
src/model/types.ts       冻结契约
src/model/ops.ts         本次不需要改它——撤销是状态层的事
src/model/serialize.ts
package.json             不许加依赖
```

---

## 5. 禁止事项

- 不许加任何依赖（不许用 zundo、immer、redux-undo）
- 不许把历史写进 localStorage / 不许进 `serialize.ts`
- 不许改 `types.ts`
- 不许在 `pointerdown` 里立即 `setPointerCapture`（PROGRESS 坑 1）
- 不许用原生 `dblclick` 判定进入编辑（PROGRESS 坑 2）
- 不许用 `JSON.parse(JSON.stringify(doc))` 做历史快照——那会丢掉结构共享，内存翻几十倍
- 不许留 TODO / 省略号
- 不许写测试文件、不许写 README

---

## 6. 验收标准（Lead 会用真实鼠标键盘逐条实测）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 插入矩形 → `Ctrl+Z` | 矩形消失 |
| 2 | 再 `Ctrl+Shift+Z` | 矩形回来，位置一致 |
| 3 | 拖矩形 → `Ctrl+Z` | 回到拖动前位置（**只回退一步**，不是几步） |
| 4 | 双击文本框连续输入 8 个字 → `Ctrl+Z` | **一次撤销把 8 个字全退掉**（合并生效） |
| 5 | 选中矩形 → `Ctrl+G` 编组 → `Ctrl+Z` | 解组，两个矩形变独立 |
| 6 | 表格点「加行」→ `Ctrl+Z` | 回到原行数 |
| 7 | 删除一个对象 → `Ctrl+Z` | 对象回来 |
| 8 | 删到最后只剩一页时删页 → `Ctrl+Z` | 页面回来，且当前页正确 |
| 9 | 顶栏「撤销」按钮初始 | `disabled`，做一次操作后变可用 |
| 10 | 撤销到底后继续按 `Ctrl+Z` | 不崩、不报错、状态不变 |
| 11 | 在属性面板输入框里按 `Ctrl+Z` | **不触发**文档撤销，只做原生文本撤销 |
| 12 | 在单元格编辑态按 `Ctrl+Z` | 同上，不触发文档撤销 |
| 13 | 连续做 60 次操作后一直撤销 | 最多回退 50 步，之后按钮变灰 |
| 14 | 刷新页面 | 内容保留，撤销按钮变灰（历史不持久化） |
| 15 | `npx tsc --noEmit` / `npx vite build` | 双双 exit 0 |

---

## 7. 交付格式

写 `HANDOFF-S5.md` 到项目根目录，四节：

```markdown
# HANDOFF · S5
## 1. 文件树
## 2. 自检输出（tsc / build / 搜索的原始输出）
## 3. 我做的假设（表格）
## 4. 我明确没做的
```

聊天里只回一句「已写入 HANDOFF-S5.md」，**不要贴文件全文**。

---

## 8. 收尾

更新 `PROGRESS.md`：
- 版本改为「S1—S5 完成」
- 已完成表追加 S5 行
- 剩余未做项删掉「撤销重做」
- 把「历史不持久化」写进已知限制
- 新踩的坑写进「踩过的坑」

---

## 9. 测试提示（避免重蹈覆辙）

S3、S4 两次自测都被「localStorage 与 200ms 防抖定时器的竞态」污染过：清库之后旧的防抖定时器仍会把文档写回去。

清库要用「覆写 `Storage.prototype.setItem` 为空函数 → 清库 → 重载」或直接换一个全新的浏览器用户目录，不要只调 `removeItem()`。

---

开始。
