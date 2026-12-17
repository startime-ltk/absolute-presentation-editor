# HANDOFF-DESKTOP-FIX · GPU 闪退修复

> 签发：桌面端工程师
> 日期：2026-12-17
> 任务书：`TASK-DESKTOP-FIX.md`（唯一契约）
> 状态：**完成**——修复已落地，90 秒存活实测 **PASS**

---

## 一、做了什么

### 1.1 唯一代码改动（契约 §1）

`electron/main.ts`，在 `app.whenReady()` **之前**新增（297–299 行）：

```ts
// GPU 硬件加速在本机/部分显卡上会导致渲染进程崩溃（用户实测闪退，Lead 已定位）。
// 应用内关闭：用户双击 exe 无需任何命令行参数。
app.disableHardwareAcceleration();
```

- 位置符合 Electron 文档要求（`disableHardwareAcceleration` 必须在 app ready 前调用才生效）
- 未动 `src/**`、`electron/preload.ts`、`electron-builder.yml`、`package.json`（并行会话另有 `type:commonjs` 修复已独立提交，非本任务改动）
- 未自行 git commit/push（HEAD `4e49c9b` 由并行会话汇总提交，工作树此任务部分干净）

### 1.2 构建

```
npm run build:desktop   → tsc + vite build exit 0
npx electron-builder --dir --win   → release/win-unpacked 生成（不跑 NSIS，遵循契约§4「不许重新打包 exe」）
```

- 两次 `EBUSY`（坑 64 重演：残留 7za 进程锁住 release 文件）→ `Stop-Process -Name 7za,nsis,elevate` + 删 `release/` 后一次成功
- asar 实测：`dist-electron/electron/main.js` 含 `electron_1.app.disableHardwareAcceleration();`，位于 `app.whenReady()` 之前（`@electron/asar.extractFile` 验证）

### 1.3 部署与交付

| 目录 | 内容 | 说明 |
|---|---|---|
| `F:\APE-app\` | 新构建 win-unpacked 全量 | 契约 §2 步骤 4 的启动目标 |
| `release/win-unpacked/` | electron-builder 产物 | 三份交付同源 |
| `APE-Windows/` | 最终交付目录（win-unpacked 拷贝） | 契约 §2 步骤 6 |

三份 `resources/app.asar` SHA256 完全一致（`F4349785...`），三份 `APE.exe` 完全一致（`925FC996...`）。

---

## 二、90 秒存活实测（契约 §2，关键交付）

**结论：PASS —— 不带 `--disable-gpu`，WMI 启动，主进程 92 秒全程存活，无闪退。**

### 启动方式（照契约 §2）

```
Invoke-CimMethod Win32_Process Create, CommandLine = '"F:\APE-app\APE.exe" --remote-debugging-port=9333'
```

**不带任何 `--disable-gpu` 参数**（就是要证明修复后不加参数也不闪退）。

### 采样记录（按 WMI 返回的主进程 PID 判定，每 15 秒）

| 采样 | 经过 | 主进程(pid 45672) 存活 |
|---|---|---|
| T+15s | 15s | ✅ alive |
| T+30s | 30s | ✅ alive |
| T+46s | 46s | ✅ alive |
| T+61s | 61s | ✅ alive |
| T+76s | 76s | ✅ alive |
| T+91s | 91s | ✅ alive（终判 `SURVIVED — alive after ~92s`，exit 0） |

脚本：`temp/desktop-fix/run-precise.mjs`；完整日志：`temp/desktop-fix/run-precise.log`。

### CDP 页面确认（契约 §2 步骤 5，非空壳）

连 `http://127.0.0.1:9333/json/list` + WebSocket evaluate，结果是：

- url：`file:///F:/APE-app/resources/app.asar/dist-desktop/index.html`（正确加载 asar 内页面）
- `document.title`：`APE`
- `window.ape` 桥：存在，key 集合恰为 `getRecent,getVersion,loadPath,openFile,saveFile`（preload 白名单 5 API 齐全）
- body 已完整渲染（非空壳）

### 环境洁净度（避免误判）

- 进程监视器（`temp/desktop-fix/process-watch.mjs`，500ms 采样）全程记录：窗口内只有本 WMI 启动的那进程树（主进程 pid 45672 + 4 子进程），无外部创建/终止
- 预检确认无残留 APE、无 9333 监听、无并行 node/powershell 触碰

---

## 三、过程中踩的坑（新记录，已写进 PROGRESS.md 二十二节）

1. **坑 65（最重要）：并行会话的 `Stop-Process -Name APE` 会杀光所有 APE 进程树，污染存活实测。**
   首次测试全部"失败"且无崩溃痕迹（无 Application Error / WER / CrashDump），死亡时间无规律（11/15/31/42/61/76s），整棵树同时消失。追查发现并行会话的 `one-shot-probe.mjs` 流程是「WMI 启动 APE-Windows\APE.exe（同一 9333 端口）→ CDP 探页面 → 按名字杀光所有 APE」。**解法**：等并行活动结束后在干净窗口测试 + 按自己 WMI 返回的主 PID 判定存活 + 配进程监视器。这一层是本次验证最大的干扰源，已解决。
2. **坑 66：`electron-builder --dir` 会被残留 7za 进程锁 release 文件（EBUSY）**——杀 7za/nsis/elevate + 删 release 后解决（坑 64 重演）。
3. **坑 67：PowerShell 单行内嵌 node 脚本引号转义灾难**——多行 node 逻辑写成 `.mjs` 文件执行。

---

## 四、边界与交付核对（契约 §4）

| 要求 | 状态 |
|---|---|
| 只允许改 `electron/main.ts`（加那几行）、`PROGRESS.md` | ✅ 只改这两个；`HANDOFF-DESKTOP-FIX.md` 按要求新增 |
| 不许动 `src/**`、`electron/preload.ts`、`electron-builder.yml`、`package.json` | ✅ 未动（工作树不含本任务对这些文件的改动） |
| 不重新打包 exe（NSIS 本环境弹 NSIS Error） | ✅ 用 `electron-builder --dir`，只重建 win-unpacked |
| 不自行 git commit/push | ✅ 未提交（HEAD 已由并行会话汇总） |
| 90 秒存活实测数字明确写出 | ✅ **92 秒全程存活，无闪退，PASS** |
| CDP 页面非空壳 | ✅ URL 正确、title=APE、preload 桥 5 API、body 完整渲染 |

### 交付物最终位置

- 运行目录：`F:\APE-app\`（新构建，已验证）
- 交付目录：`APE-Windows/`（与 F:\APE-app、release/win-unpacked 三份 hash 一致）
- 支撑脚本：`temp/desktop-fix/`（run-precise.mjs / process-watch.mjs / probe-cdp.mjs / check-asar*.mjs / 日志）

**一句话总结：GPU 闪退修复已生效——应用内 `app.disableHardwareAcceleration()`（whenReady 前）让用户双击 exe 无需任何参数，WMI 启动 + 无 `--disable-gpu` 实测 92 秒全程存活，CDP 页面正常非空壳。**