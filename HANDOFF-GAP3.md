# HANDOFF-GAP3 · 放映体验（备注 + 演讲者视图 + 画笔 + 计时）

> 作者：GAP3 子代理（放映体验工程师）
> 日期：2026-12-18
> 契约：`TASK-GAP3.md`（唯一契约，Lead 已解锁 `Slide.notes?: string`）

## 一、实现总览

按 P1→P4 全部实现；契约解锁的唯一 types.ts 改动是 `Slide.notes?: string`。

| 项 | 交付内容 | 关键文件 |
|---|---|---|
| **P1 备注页** | `Slide.notes?: string`（可选，旧文档照常打开）；`normalizeSlide` 保留 notes（非空字符串才写）；TopBar 新增按钮 `data-toggle-notes` 开合浮动备注面板 `<textarea data-notes-input>`，绑定当前 slide 的 notes，切换页跟着切；输入走与 applyDoc 等价的历史快照（进撤销栈、连续输入按 MERGE_WINDOW_MS 合并，mergeKey=`notes:<slideId>`）；备注**不进**放映 HTML；PPTX 导出写 `notesSlide`（PowerPoint 原生备注，含 notesMaster + 关系 + content-type），导入读回 | `src/model/types.ts`（仅 notes 一行）、`src/model/serialize.ts`、`src/components/NotesPanel.tsx`（新建）、`src/components/TopBar.tsx`（精确 edit）、`src/export/pptx.ts`、`src/import/pptx.ts`、`src/styles.css` |
| **P2 演讲者视图** | 放映时按 `S` 在窗口内切换：容器加 `ape-present--speaker` 类名；左侧当前页仍是同一个放映 iframe（宽度缩到 `calc(100% - 420px)`），右侧 `[data-speaker-panel]` 显示备注 `[data-speaker-notes]` + 下一页预览 `[data-speaker-next]`（用 `renderDocHTML` 的单页文档嵌套 iframe）+ 计时器；当前页号从 iframe 的 `.ape-slide.is-active[data-index]` 轮询读回（`data-speaker-pos`）。**只改编辑器内 Present.tsx，未改导出 runtime.ts** | `src/components/Present.tsx`、`src/styles.css` |
| **P3 放映画笔** | 放映时按 `P` 切画笔模式：全屏 `<canvas data-pen-canvas>` 覆盖层，鼠标拖拽画红线（pointer 事件，`data-pen-strokes` 记笔画数）；`C` 清空（像素清零 + 笔画 0）、`P` 退出（canvas 卸载）。只存内存（strokesRef），不进文档、不导出、放映结束清空 | `src/components/Present.tsx`、`src/styles.css` |
| **P4 放映计时** | 从进入放映（Present 挂载）起 `performance.now()` 计时，每 500ms 刷新；演讲者视图里 `[data-speaker-timer]` 显示 `时:分:秒`（HH:MM:SS）。不做排练/自动换页 | `src/components/Present.tsx`、`src/styles.css` |

实现要点：
- 键盘：S/P/C 的 keydown 同时挂在宿主 `window`（capture）和 `iframe.contentWindow`（onLoad 时挂，srcdoc 同源）——焦点在 iframe 里时宿主 window 收不到 keydown（原 Esc 注释里说过的同一件事）。导出 runtime 一字未改。
- 演讲者视图的「当前页」不靠私有状态：直接读 iframe DOM 的 `.ape-slide.is-active` 的 `data-index`（200ms 轮询），所以鼠标点着翻页 / 键盘翻页都同步。
- 下一页预览：`renderDocHTML({ ...doc, slides: [nextSlide] })` 生成单页 HTML 塞进小 iframe（同一套渲染，无重复实现）。
- 备注输入为什么用 `useDocStore.setState`：`src/store/docStore.ts` 不在 GAP3 的允许写列表（GAP2 改过它），不能加新 action / 不能改 `applyDoc`。NotesPanel 里用 `useDocStore.setState` 复刻 `applyDoc` 的三段行为（push 旧快照进 history.past → 写 doc + history{lastKey,lastAt, future:[]} → `flushSave()` 立即落盘），`HISTORY_LIMIT` / `MERGE_WINDOW_MS` 直接 import docStore 已有导出。连续输入按 `notes:<slideId>` 的 mergeKey 合并（与文本编辑 `text:<nodeId>` 策略一致）。**docStore.ts 未改任何一行**。

## 二、验收结果（全绿）

- `npm run typecheck` → **exit 0**
- `npm run build:desktop` → **exit 0**
- `npm run e2e` → **PASS 94 / FAIL 0**（既有 71 条 0 回归 + GAP3 新断言 23 条全过）
- `node tests/e2e/verify-shapes.mjs` → **PASS 68 / FAIL 0**（GAP1A 未回归）

新增 `tests/e2e/verify-gap3.mjs`（由 `groups.mjs` 在 `runGap2(c)` 之后 import + `await runGap3(c)`；既有断言未动）：
- GAP3-P1 备注面板（8 条）：`data-toggle-notes` → 面板出现；textarea 输入 → 值正确；Slide.notes 落盘；切页 → textarea 跟着切；切回 → 文本还在；备注不进放映 HTML；Ctrl+Z 一步撤整段（合并生效）；Ctrl+Shift+Z 回来。
- GAP3-P1 PPTX 备注 round-trip（3 条）：导出 PPTX 抓到字节流 → 用 `[data-pptx-file-input]` 再导入 → 第 1 页备注不丢；无备注页不被凭空加 notes、第 3 页备注也在。
- GAP3-P2 演讲者视图 / P4 放映计时（7 条）：点放映（`data-ape-present`）初始非演讲者；按 S → `.ape-present--speaker` 类名 + `[data-speaker-panel]`；备注 + 下一页预览存在；计时器 `时:分:秒` 格式；1.3s 后计时前进；再按 S 回普通放映；Esc 退出。
- GAP3-P3 放映画笔（5 条）：按 P → `[data-pen-canvas]` 出现；鼠标拖拽 → 像素采样 >0 且 strokes>0；按 C → 像素 0 + strokes 0；再按 P → canvas 消失；Esc 正常关放映。

## 三、边界核对（写作用域）

- 改了：`src/model/types.ts`（**仅** `Slide.notes?: string` 一行）、`src/model/serialize.ts`（normalizeSlide 2 行）、`src/components/Present.tsx`、`src/components/NotesPanel.tsx`（新）、`src/components/TopBar.tsx`（3 处精确插入：import + showNotes state + data-toggle-notes 组 + 末尾挂载）、`src/export/pptx.ts`、`src/import/pptx.ts`（notes 段）、`src/styles.css`（末尾追加 GAP3 段）、`tests/e2e/verify-gap3.mjs`（新）、`tests/e2e/groups.mjs`（import + 调用）。
- 未碰：`src/model/ops.ts`、`src/model/factory.ts`、`src/components/NodeView.tsx`、`src/components/Inspector.tsx`、`inspector/*`、`src/components/Canvas.tsx`、`src/store/uiStore.ts`、`src/store/docStore.ts`、`src/export/runtime.ts`、`electron/*`、`package.json`。未 commit/push。
- ⚠️ 发现一处**非本轮**的工作区改动：`src/components/Thumbnails.tsx`（2 行：`import { shapeClipPath } from './NodeView'` + `clipPath: shapeClipPath(node.shape)`，把缩略图形状渲染改成 17 种 clip-path）。无 GAP1A 交接单记录、不在 GAP1A 提交 f707c44 的文件清单里——**不是本轮 GAP3 改的，我未触碰**，请 Lead 复核归属。
- `git diff src/model/types.ts` 只有 notes 一行（`+  notes?: string;  // GAP3…`）。

## 四、遗留与建议（BACKLOG 候选）

1. **备注不在导出产物里**（契约明确要求保持极简）：如果产品以后要「导出 PDF 带备注」或「notes.txt 副本」，需另开契约。
2. **演讲者视图是简化版**：无第二屏 API（window.open），无「备注可点击/可编辑」（只读显示）；下一页预览是单页 `renderDocHTML` 的 iframe（非缩放截图）。
3. **画笔固定红色**（契约允许 3 色切换，本轮未做）、线宽 3px 固定；笔画只存在内存（`strokesRef`），不跟随翻页保留（翻页不清，但也不进文档）。
4. **备注面板的撤销是手写复刻 applyDoc**：因为 docStore.ts 不在写作用域（GAP2 已改）。后续若给 docStore 加 `setSlideNotes` action，建议把 NotesPanel 的 `setSlideNotes` 挪回 store（行为等价，见 NotesPanel 顶部注释）。
5. PPTX 的 notesSlide 只写了最小结构（notesMaster 空 spTree + clrMap + notesStyle）；PowerPoint 能认（原生备注），本仓库的 round-trip 已验；未在真实 PowerPoint 上人工打开验证（harness 无 GUI）。
6. `src/components/Present.tsx` 的 `handleKey` effect 依赖数组为空（只读 ref/setState，稳定）；若以后在 handler 里读 props 需补依赖（已加 eslint-disable 注释说明）。
