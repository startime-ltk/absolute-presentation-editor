# HANDOFF-GAP3B · 双屏演讲者窗口（W）+ 排练计时（R）

> 作者：GAP3B 子代理（放映体验工程师）
> 日期：2026-12-18
> 契约：`TASK-GAP3B.md`（唯一契约，Lead 已解锁 `Slide.rehearsalMs?: number` 一处）
> 基线：HEAD f447daf（v2.7.0 GAP2C 已提交，e2e 247/247），工作区干净

## 一、实现总览

按 P1→P2 全部实现；契约解锁的唯一 types.ts 改动是 `Slide.rehearsalMs?: number`。

| 项 | 交付内容 | 关键文件 |
|---|---|---|
| **P1 双屏演讲者窗口** | 放映中按 `W`（或按钮 `data-open-speaker-window`）→ `window.open('', 'ape-speaker', 'width=900,height=650')` 打开独立演讲者窗口；窗口内容：当前页号/总页数、当前页备注（只读）、下一页预览（`renderDocHTML` 单页文档嵌套 iframe，与导出同一套渲染）、计时器、当前页排练耗时。同步用**同源 `window.opener` document 直写**（主窗口状态变化 → `syncSpeakerWindow` 往新窗 DOM 写文本，新窗不带 React，无 BroadcastChannel 依赖也无跨窗事件问题）。重复按 W 不重开（`speakerWinRef` 判 `!closed`）；关闭放映（组件卸载）把窗口 `win.close()`；被 popup blocker 拦时（`window.open` 返回 null）静默不崩、下次再按可重试。P1 按钮入口点了不重开也不重新聚焦（简化，HANDOFF 说明） | `src/components/Present.tsx`、`src/styles.css` |
| **P2 排练计时** | 放映中按 `R` 进排练态（根节点 `data-rehearsal="true"`，出现状态条 `[data-rehearsal-bar]`：全程 + 本页耗时）；每页从进入/翻入那刻 `performance.now()` 起算停留时间，**切页时**把离开页的耗时**累计**写进 `slide.rehearsalMs`（累计：`prev + spent`，mergeKey=`rehearsal:<slideId>` 可合并）；再按 R 退出：把当前页最后一段也记上、显示全程用时 `[data-rehearsal-total]`。演讲者视图与演讲者窗口都显示当前页排练耗时（`[data-speaker-rehearsal]` / `data-speaker-window-rehearsal`）。不做自动换页。**强调**：排练写的 rehearsalMs 会真实落进文档（与 notes 同权）——`Esc` 中途退出放映时当前页最后一段不会记（只记「显式 R 退出」那一次），已在遗留节说明 | `src/components/Present.tsx`、`src/model/types.ts`（一行）、`src/model/serialize.ts`、`src/styles.css` |

实现要点：
- **键盘挂载沿用 GAP3 的模式**：S/P/C 的 keydown 已挂宿主 window（capture）+ iframe contentWindow（onLoad）两处；本轮把 R/W 加进**同一个 `handleKey`**（同一处挂载点，不新增监听），导出 runtime.ts 一字未改。
- **排练累计写回的 store 写法**：`src/store/docStore.ts` 不在本轮写作用域（GAP2 改过它），照 GAP3 NotesPanel 的 `setSlideNotes` 先例，在 Present.tsx 内用 `useDocStore.setState` 复刻 `applyDoc` 三段（旧快照入 history.past → 写 doc + history{lastKey,lastAt,future:[]} → `flushSave()` 立即落盘）；`HISTORY_LIMIT` / `MERGE_WINDOW_MS` / `flushSave` 直接 import docStore 已有导出。连续同页累计按 `rehearsal:<slideId>` mergeKey 合并（与 notes / 文本编辑同策略）。**docStore.ts 未改任何一行**。
- **翻页检测**：沿用 GAP3 的 200ms 轮询 `activeIndex`；新增 `useEffect([activeIndex])` —— 若在排练态且 index 变了，把离开页的停留时间 `commitRehearsalMs` 写进模型。因为写的是**离开的那一页**（`slides[prev]`），新页的 `rehearsalMs` 不会预写。
- **演讲者窗口只占轻量 UI**：窗口本体是个 `data-speaker-window` div（内联样式，不依赖编辑器 styles.css），`syncSpeakerWindow` 幂等写入（重建/复用 node，srcdoc 只在变化时重设，避免嵌套 iframe 反复重载）。
- **键盘闭包只挂一次**（现有 effect 依赖空数组）：R/W handler 里读的当前页 / slides 走 ref（`activeIndexRef` / `slidesRef`），避免闭包陈旧；`toggleRehearsal` 退出分支用 `slidesRef.current[activeIndexRef.current]` 拿「现在正停着的那页」。

## 二、验收结果（全绿，全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | **exit 0** |
| `npm run build:desktop` | **exit 0** |
| `npm run e2e` | **PASS 269 / FAIL 0**（既有 247 条 0 回归 + GAP3B 新断言 22 条全过；GAP3 现有 23 条断言全绿） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| 全程未捕获异常 / console.error | 0（runner 生命周期断言 PASS） |

新增 `tests/e2e/verify-gap3b.mjs`（由 `groups.mjs` 在 `runGap2C(c)` 之后 import + `await runGap3B(c)`；既有断言未动）：
- GAP3B-P2 排练计时（10 条）：初始 `data-rehearsal="false"`；按 R → `"true"` + `[data-rehearsal-bar]`；停留 700ms 后翻页 → `slides[0].rehearsalMs` 正数（实测 1137ms）；新页不预写（undefined）；演讲者视图 `[data-speaker-rehearsal]` 显示「本页排练耗时 HH:MM:SS」；再按 R → 回 false + `[data-rehearsal-total]` 全程用时；退出时当前页最后一段也记上（`slides[1].rehearsalMs` 1275ms）；Esc 正常退出。
- GAP3B-P1 双屏演讲者窗口（9 条）：monkeypatch `window.open` 记录调用 → 按 W 恰好 1 次、参数 `["", "ape-speaker", "width=900,height=650"]`；新窗口引用存在且未关闭（headless Edge **真的开出了窗口**，不是弱断言）；窗口内容：页号 `第 1 / 3 页` + 备注 + 计时器 + 下一页预览 iframe + 排练耗时；主窗口翻页 → 窗口页号同步 `第 2 / 3 页`；重复按 W 仍只 1 次；根节点 `data-speaker-window-open="true"`；Esc 退出后窗口 `closed === true`。
- GAP3B-P1 按钮入口（3 条）：放映层有 `[data-open-speaker-window]` 按钮；点击 → `window.open` 被调用（ape-speaker）；Esc 正常退出。

> 关于任务书 §1 的 e2e 弱化条款：**不需要走弱断言**。headless Edge 里 `window.open('', 'ape-speaker', features)` 实际开出了 popup 且 `win.closed === false`，窗口内容全部可读。e2e 仍保留了 monkeypatch 记录作为第一断言（就算换环境被拦也能 PASS 主体），窗口引用/内容断言在 `winState.exists === true` 时才跑（防御式分支，已全过）。

## 三、边界核对（写作用域）

- 改了：`src/model/types.ts`（**仅** `Slide.rehearsalMs?: number` 一行）、`src/model/serialize.ts`（normalizeSlide 追加 3 行：只有正数才写、并 `Math.round`）、`src/components/Present.tsx`、`src/styles.css`（末尾追加 GAP3B 段，含 `.speaker-rehearsal` 一条既有块内新增规则）、`tests/e2e/verify-gap3b.mjs`（新）、`tests/e2e/groups.mjs`（import + 调用点）。
- 未碰：`src/model/ops.ts`、`src/store/*`（docStore/uiStore 零改动，排练写回走 Present.tsx 内复刻 applyDoc）、`src/components/canvas/*`、`src/components/NodeView.tsx`、`src/export/*`（runtime.ts 一字未改，导出产物不含排练/窗口功能）、`electron/*`、`package.json`、文档。未 commit/push（工作区仅上述 6 个文件，见 `git status`）。
- `git diff src/model/types.ts` 只有 rehearsalMs 一行；`git diff src/model/serialize.ts` 只有 normalizeSlide 的 3 行。

## 四、遗留与建议（BACKLOG 候选）

1. **Esc 中途退出不记当前页最后一段**：排练的「记时」只发生在「切页」与「显式 R 退出」两个点；放映被 Esc（`onClose`）收掉时没有把当前页最后一段写进文档（需要 onClose 钩子挂排练结算）。当前行为对用户可解释（没退出排练就不算结束），但严格说和「切页即记」的口径不完全一致，建议后续在关闭路径补一次结算。
2. **双屏窗口是简化同步**：没有用 BroadcastChannel / storage event（任务书允许 window.opener 或两者任一）。窗口内容靠主窗口单向推送（状态变化即写），因此**窗口内无法操作**（只读展示，与任务书「备注只读」一致）；窗口关掉后主窗口状态仍正常（下次按 W 重开）；按钮重复点击只判「窗口未关闭」不重新聚焦（球在用户侧，单击新窗口即可；BACKLOG 可给 openSpeakerWindow 加 focus()）。嵌套「下一页预览」是单页 `renderDocHTML` 的 iframe（与演讲者视图同一套，非缩放截图）。
3. **排练数据会真实进文档 + 落盘 + 进撤销栈**：`rehearsalMs` 与 notes 同权（serialize 保留、saveDoc 落盘、history 记快照，Ctrl+Z 可回退一次累计）。这意味着排练痕迹会跟着导出/另存走（导出产物不含，但 .ape/JSON 里有）。若产品不想让排练计时污染正式文档，需要另开契约做「排练数据不入文档」的隔离方案。
4. **当前页排练耗时的显示刷新**：演讲者视图与窗口里的「实时 + 已记录」数字靠既有 500ms `elapsedMs` 计时器驱动重渲染（`data-speaker-rehearsal` 显示 `recorded + live`），尾数最多差 500ms，可接受；若要做 ms 级刷新可自行加间隔。
5. **mergeKey 语义**：多次排练同一页会累积（merge 窗口内累计、超过窗口另起一步历史）。历史里因此可能压出一条过长条目链（每次切页都入栈一次），50 步上限照旧截断；BACKLOG 可考虑排练写回走「不入撤销栈」的专用通道。