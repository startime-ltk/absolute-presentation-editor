# HANDOFF-BUGFIX · 字体加载失败说人话 + e2e 不再杀用户服务（2026-12-17）

> 任务性质：修 bug，非新功能。未加依赖、未 git commit / push。
> 文件边界：`src/export/renderHTML.ts`、`src/components/TopBar.tsx`、`tests/e2e/*.mjs`、`BACKLOG.md`、`PROGRESS.md`。

## 1. 修了什么

**修复 1 · 网络错误翻成可操作中文（中止行为一字不改）**
- `src/export/renderHTML.ts`：新增 `FONT_NETWORK_ERROR_MESSAGE` / `isFontNetworkError()` / `formatFontError()`。
  - 只包装网络类错误（消息含 `Failed to fetch` / `networkerror` / `fetch failed` / `网络` 等特征词）。
  - HTTP 404、文件字节数异常等带独立修法的错误 **原文照搬**，不被误包装。
  - `loadFontFaceCss()` 的 fetch / 校验 / 缓存逻辑、失败即 reject 的语义全不动 —— 失败还是失败，不生成文件。
- `src/components/TopBar.tsx`：新增 `fontFailureAlert()`，导出 / 静态版 / 打印三处共用同一段人话本体，各自只补「没做成什么」一句。
  - 三处 catch 从 `err.message` 改为 `formatFontError(err)`；不再出现英文 `Failed to fetch`。

**修复 2 · e2e 只管自己启动的进程**
- `tests/e2e/run.mjs`：删掉 `killStale()`（它会 taskkill 任何占 4173 的 node/cmd/msedge，以及所有带 `--remote-debugging-port` 的 Edge —— 用户服务消失的根因）。
  - 端口改 **4174**（`APP_PORT` 常量），4173 留给用户的常驻服务。
  - 启动前只做只读端口探测（`portInUse()`）：4174 被占就明确报错退出，**不杀占用者**。
  - `cleanup()` / 看门狗 / 异常兜底只 `killProcTree()` 自己 spawn 的 `previewProc` / `edgeProc`。
- `tests/e2e/cdp.mjs`、`tests/e2e/groups.mjs`：端口字面量 4173 → 4174（含按 URL 选 target 的过滤条件）。
- `tests/e2e/verify-font-error.mjs`（新增）：第 4 条回归脚本，data-* / role 定位，不依赖 e2e 主命令。

## 2. 实测结果（四条回归，全部真实跑过）

| # | 回归项 | 结果 |
|---|---|---|
| 1 | 起长驻 4173 服务（模拟用户在用） | `vite preview --port 4173 --strictPort`，pid **32440**，`HTTP 200` |
| 2 | `npm run e2e` 全过 | **PASS 57 / FAIL 0**，exit 0；`vite build` 通过；G1—G7 全绿 |
| 3 | 跑完后 4173 还活着 | pid **32440** 未变、`HTTP 200`；e2e 自用的 **4174 已释放**、无残留 Edge |
| 4 | 停服后导出弹中文提示 | 停掉 4173（pid 34212）后，导出 / 静态版 / 打印三处均弹「字体文件加载失败，可能是本地服务已停止或网络中断…」，**零 `Failed to fetch`**；`verify-font-error.mjs` **PASS 10 / FAIL 0**，exit 0 |

补充：`npx tsc --noEmit` exit 0。三处实际 alert 文本（节选）：
```
导出失败：

字体文件加载失败，可能是本地服务已停止或网络中断。
请确认浏览器还能正常访问当前地址，然后重试导出。
（字体必须内嵌，否则导出的文件在别人机器上会变形，所以这里不会跳过。）

没有生成文件。字体未内嵌时导出的 HTML 在别人机器上会换行错位。
```
打印/静态版只把首句与末句换成各自口径，人话本体逐字相同。

> 说明：第一次回归时 4173 上原有的 pid 18972 在 e2e 启动前就已随其父进程退出（新代码里根本没有杀进程逻辑），
> 于是改成自己起一个 detached 服务（pid 32440）重测，才拿到上面干净的 1—3 条。第 4 条按契约要求主动停服务验证。
> 收尾时 4173 上没有服务（已被第 4 条停掉），不是被 e2e 杀的。

## 3. 假设与决策表

| # | 选择点 | 决定 | 理由 |
|---|---|---|---|
| A1 | 修 2 用 A/B/C 哪个方案 | **B：e2e 改用 4174** | A（复用 4173）仍要建立连接、结束时要判断归属，容易再碰用户服务；B 物理隔离，最彻底地「只管自己启动的进程」。C 只杀自己 spawn 的 preview 也够，但 4173/4174 同机并存时 A/C 都要处理端口归属判断。 |
| A2 | 4174 被别人占用怎么办 | 明确报错退出，不杀占用者 | 与「只能管理自己启动的进程」一致；把清理权交回占用者，宁可 fail 不误杀。 |
| A3 | 网络错误的判定口径 | 按错误**消息特征词**，不按 `instanceof TypeError` | 各内核 fetch 失败类型一致但消息略有差异（`Failed to fetch` / `NetworkError` / `fetch failed`）；按消息可跨内核，且不会把 HTTP 404 / 字节异常误当网络错误。 |
| A4 | 三处提示文案是否逐字相同 | 人话本体逐字相同，首句/末句各自表述 | 「导出失败 / 打印失败」与「没有生成文件 / 没有弹出打印对话框」是事实陈述，不是错误说明；统一的是错误说明本身。 |
| A5 | 中止行为 | 完全不变 | 无字体的产物在别人机器上会变形，静默降级比报错危险；用户明确要求不得降级。 |
| A6 | 第 4 条回归是否进 `npm run e2e` | 不进，单独放 `verify-font-error.mjs` | 它会**主动停掉 4173 上的服务**，进主命令会与「用户服务必须存活」的验收冲突；且主命令跑在 4174，验的也不是同一实例。 |

## 4. 给维护者 / 已知事项

- 日常回归仍只跑 `npm run e2e`（现在绑 4174）。若 4174 被占，会明确失败并提示释放端口 —— 这是刻意设计，不要再「顺手加回 killStale」。
- 想复验中文提示：先起一个 4173 preview，再 `node tests/e2e/verify-font-error.mjs <那个服务的pid>`。**这个脚本会停掉传入的服务**，只在专门验收时跑；它先校验 pid 确实是端口占用者，拒绝误杀。
- 新增坑 52（e2e 误杀用户服务）已记入 `PROGRESS.md`，`BACKLOG.md` 同步一条。
- `Page.printToPDF` 在本机报 Printing is not available，本轮没用到；打印路径只验到「字体加载失败 → 弹提示」，没真打 PDF。
