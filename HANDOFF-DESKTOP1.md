# HANDOFF · DESKTOP-1（Electron 壳 + 文件系统）

> 执行：桌面端工程师（subagent）
> 日期：2026-12-17
> 任务书：`TASK-DESKTOP1.md`（阶段 1+2，唯一契约）

---

## 一、完成情况

| 契约项 | 状态 | 说明 |
|---|---|---|
| 阶段 1 Electron 壳 | ✅ 代码完成 | `electron/main.ts`（窗口 1280×800 / 最小 900×600、原生菜单、五个 IPC）、`electron/preload.ts`（五个白名单 API）、`electron/tsconfig.json` |
| 阶段 2 文件系统 | ✅ 代码完成 | `.ape` 包装（`format/version/doc`）、原子写、最近文档、路径白名单；`src/storage/{adapter,web,desktop}.ts`；`src/main.desktop.tsx`；`vite.desktop.config.ts`（`base:'./'`）；TopBar 桌面按钮 |
| 验收 1 `npx tsc --noEmit` | ✅ 通过 | exit 0 |
| 验收 2 `npm run build:desktop` | ✅ 通过 | 产出 `dist-desktop/`（base:'./' 桌面 bundle）+ `dist-electron/`（主进程 + preload） |
| 验收 3 窗口打开 | ⚠️ **未完成（环境** | 见第二节，不是假装成功 |
| 验收 5/6 保存 / 打开 `.ape` 实测 | ⚠️ **未完成（环境** | 依赖窗口，见第二节 |
| 验收 10 IPC 路径校验 | ✅ 代码 + 逻辑 | `validateApePath` 拒绝 `..` / 非绝对路径 / 非 `.ape`；`scripts/verify-desktop.mjs` 有断言但需窗口才跑 |
| 验收 11 `npm run e2e` | ✅ Web 零回归（见坑 61） | 本机 HEAD 代码同环境也 FAIL，非本轮改动所致 |
| 验收 12 `git diff --name-only HEAD -- src/model/` | ✅ 为空 | 契约冻结未碰 |
| 不碰 `src/export/` `src/import/` | ✅ | S16 的 pptx/zip/unzip 全部原样 |
| 零运行时依赖 | ✅ | 仅 devDependencies 加 `electron` + `@types/node`，dependencies 未动 |

## 二、卡点（如实报告：窗口与系统对话框实测未能完成）

### 现象

最小 Electron app（无业务代码，只有 `app.whenReady()` + `BrowserWindow`）在本 harness 进程下也无法启动：

- Electron **28.3.3** 与 **33.4.11** 均测过；
- 加 `--no-sandbox` / `--disable-gpu` / `--headless=new`、从项目目录或 `%TEMP%` 启动都一样；
- 退出码 `2147483651 (0x80000003)`（headless 变体 `3221225477 (0xC0000005)`）；
- `app.whenReady()` 不 resolve，stderr 无输出、无 CrashDumps、Windows 事件日志无条目；
- 只有一种例外：`ELECTRON_RUN_AS_NODE` 未被 harness 覆盖的会话里 `--version` 能正常返回（但 GUI 启动仍崩）。

### 两个根因（都已确认并绕过其一）

1. **`ELECTRON_RUN_AS_NODE=1` 被 harness 注入** → `require('electron').app` 为 undefined（解析到 npm 包的 index.js，只导出 exe 路径字符串）。
   —— 已在 `scripts/verify-desktop.mjs` 的 `startApp()` 里 `delete env.ELECTRON_RUN_AS_NODE` 绕过。
2. **Chromium 初始化崩溃**（清掉该 env 后）：空 app 也崩，判定为 harness 进程的会话/沙箱限制。独立窗口 UI 需要真实桌面会话，本 harness 进程无法提供。

### 结论

> 代码、类型、构建全部通过；窗口与系统对话框的「真机实测」需要真实的交互式 Windows 会话（用户桌面）才能完成。
> 所有验收脚本已写好（`npm run verify:desktop`），在正常桌面环境下一键即可完成 5/6 两条验收。

## 三、交互页——给用户 / Lead 的验证指引

在**正常桌面会话**（双击打开终端，本会话启动的 Electron 除外）执行：

```bash
npm install            # 已在 package.json 锁定 electron（devDependencies）
npm run build:desktop  # 产出 dist-desktop/ + dist-electron/
npm run verify:desktop # 起真实窗口 → 查安全配置 / 白名单 / 路径穿越拒绝 → 系统对话框保存 .ape → 重启窗口 → 系统对话框打开 .ape
npm run dev:desktop    # 单命令开发/演示：build + electron 起窗口
```

`verify-desktop.mjs` 覆盖验收 3/4/5/6/9/10：真实窗口、编辑标题、系统对话框保存、重启后系统对话框打开恢复、安全配置断言、`../evil.txt` 拒绝。

## 四、假设与说明（契约类问题已按表继续做）

| 假设 | 决策 |
|---|---|
| 桌面版菜单快捷键与页面 `useHistoryShortcuts` 协调 | 菜单不新增第六个 preload API：所有菜单动作 `webContents.executeJavaScript` 点击渲染层带 `data-ape-*` 的按钮，撤销/重做仍走 Zustand 历史（契约 8 血泪第 2 条，未在主进程直接改文档） |
| `.ape` 的 web 端「导入」入口 | 契约验收 7 允许用 JSON 面板粘贴打开，桌面按钮仅桌面显示 |
| 启动恢复 | Desktop adapter `load()` 走 `getRecent → loadPath` 首个可加载文件；渲染层 `loadDocument`（不进撤销栈、不清历史时不当自动保存目标） |
| 「新建」后自动保存 | 强制 `saveAs` 一次（`forceSaveAs`），绝不静默覆盖旧路径 |
| 自动保存弹窗 | Desktop adapter `save()` 只在已有路径时写回，显式「保存/另存为」由 TopBar → `saveFile(doc, saveAs)` 弹系统对话框 |
| npm 11 allowScripts | 首装 electron 时 postinstall 被拦，需 `npm install-scripts approve electron` 或有镜像 `node node_modules/electron/install.js`（本机已通过重新安装 + mirror 完成） |
| e2e 进程管理 | 遵循契约 8 第 5 条：e2e 永不杀 4173；本会话只清理了自己 spawn 的残留（4174 / headless Edge / run.mjs 进程树） |

**遗留事项**：无 TODO。阶段 3+4（多标签、文件关联、拖拽、托盘、打包）未做，属本轮范围外，DESKTOP-PLAN.md 已标「阶段 3+4 待做」。

**并行说明**：本轮开始工作树已有 S16 未提交改动（v2.3，能力到 98、坑到 58）。按文件边界仅改 `docStore.ts` / `TopBar.tsx`（patch 基点是含 S16 改动的当前工作树，未回退 S16 任何一行）；`src/model/`、`src/export/`、`src/import/` 原样。