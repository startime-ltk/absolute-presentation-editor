# HANDOFF-GAP2D.md

> 任务：GAP2D — P1 拼写检查 + P2 快捷键一览
> 签发对象：Lead / 父会话
> 完成时间：2026-12-18
> 基线：HEAD 480271b（v2.7.0，e2e 269/269），本轮未 commit / 未 push。

---

## 1. 完成情况

### P1 拼写检查（轻量只读文本检查）
- 新增 `src/utils/spellcheck.ts`：
  - `SpellIssue { slideIndex, nodeId, kind: 'typo'|'repeat'|'space', message, match }`
  - `spellCheckDoc(doc: Doc): SpellIssue[]`，空文档 → `[]`。
  - 三类规则：**错别字**（内置 51 对常见词表，如 按装→安装 / 即然→既然 / 以经→已经 / 在次→再次 / 做业→作业 / 兰色→蓝色，含「必须/必需」这类双合法词不收）；**重复字**（相邻相同汉字，29 个叠词白名单：谢谢/常常/刚刚/渐渐/仅仅/明明/天天/年年/人人/处处/时时/慢慢/悄悄…不算）；**多余空格**（连续空白 ≥2，或中文标点前有空格；同一处空白不与连续空白规则重复计数）。
  - 遍历口径与字数统计一致：TextNode 所有 runs 先拼接再扫；TableNode 逐 cell 扫，nodeId 记表格节点；返回顺序按 slide → node → 文本位置。
- 新增 `src/components/SpellcheckPanel.tsx`：fixed 浮层 `data-spellcheck-panel`，头部「拼写检查 · 共 N 项」+ `data-spellcheck-count`；条目 `data-spellcheck-item`（含 `data-kind` / `data-slide-index` / `data-node-id`），点击 → `stopEdit()` + `setCurrentSlide()` + `select()` + 滚动定位；空结果 `data-spellcheck-empty`「未发现问题」；右上角 × / Esc 关闭。纯只读，不改文档、不进撤销栈。
- 入口：`src/App.tsx` footer 的 `data-word-count` 之后加 `data-spellcheck-btn`「检查」（二次点击可关面板）。**TopBar.tsx 一行未动。**

### P2 快捷键一览
- 新增 `src/components/ShortcutHelpDialog.tsx`：模态 `data-shortcut-help` + 本体 `data-shortcut-dialog`，遮罩点击 / Esc / 右上角 × 关闭，点内部不关闭；18 条 `data-shortcut-row`。
- 键位按实现逐条核对（未写错）：
  - `useHistoryShortcuts.ts`：Ctrl+Z、Ctrl+Shift+Z、Ctrl+Y
  - `electron/main.ts` installMenu：Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Shift+S、Ctrl+X/C/V、F5
  - `App.tsx`：F5 放映、新增 `?` 打开本对话框（输入态让路）
  - `Present.tsx` handleKey：放映时 S（演讲者视图）/ P（画笔）/ C（清空画笔）/ R（排练）/ W（演讲者窗口），Esc 退出
- 入口：`src/App.tsx` footer 的 `data-shortcut-help-btn`「快捷键」。

---

## 2. 改动文件

**新增：**
- `src/utils/spellcheck.ts`
- `src/components/SpellcheckPanel.tsx`
- `src/components/ShortcutHelpDialog.tsx`
- `tests/e2e/verify-gap2d.mjs`

**修改（精确插入）：**
- `src/App.tsx`：+42 行（2 个组件 import、`isTypingTarget` import、2 个 state + 2 个 useCallback close、`?` 快捷键 effect、footer 两个按钮、两个面板挂载）
- `src/styles.css`：+168 行（文件末尾追加 `.ape-status-btn` / `.spellcheck-*` / `.shortcut-*`）
- `tests/e2e/groups.mjs`：+4 行（import `runGap2D`；`runGap3B(c)` 之后调用 `runGap2D(c)`）

**未碰（契约禁止）：** `TopBar.tsx`、`model/types.ts`、`model/ops.ts`、`store/*`、`NodeView.tsx`、`export/*`、`electron/*`、`package.json`。运行时依赖零增加，types.ts 一字未改。

---

## 3. 验收结果

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 301 / FAIL 0**（既有 269 + 新增 32；全程零未捕获异常 / 零 console.error） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0** |

新增 32 条断言分布：`GAP2D-P1 拼写检查面板` 17 条、`GAP2D-P1 未发现问题` 3 条、`GAP2D-P2 快捷键一览` 12 条。覆盖：三类问题全报出、TextNode runs + TableNode cells 都扫、点条目切页并选中节点、只读不改文档、空结果文案、开关与 Esc、≥10 条键位且关键键位齐全、`?` 开关、遮罩与内部点击区分。

---

## 4. 备注与后续

- 顶栏已满的约束已遵守：两个入口都在 footer 状态栏，未往 TopBar 加任何按钮；`.ape-status-btn` 高 18px / 字号 10.5px，与 26px 状态栏对齐。
- 错别字词表是「小词表、离线、零依赖」的刻意选择；如后续要扩充，只需在 `TYPO_PAIRS` 加对，不影响 UI 与 store。白名单同理在 `REPEAT_WHITELIST`。
- 空格规则只处理中文/全角标点前的空格，英文半角标点前空格按常规排版放行，避免把正常英文排版误判为问题。
- 面板开合状态放在 App 本地 state，未进 uiStore：本轮 store/* 属禁改区，且状态栏入口与面板生命周期都在 App 内闭合。
- `?` 为契约里的可选项，已实现；如需去掉，删 App 里那段 effect 与对话框中的说明行即可，不影响其余断言（e2e 第 9 条需同步移除）。
