# 任务书 · DESKTOP-FIX（GPU 闪退修复）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 性质：单点 bug 修复，根因已由 Lead 定位并实测确认

---

## 0. 背景：Lead 已完成的定位（不要再重复排查）

用户报告桌面版"打开后闪退"。Lead 用同一份 `F:\APE-app\APE.exe`（解包版）反复实测：

| 条件 | 结果 |
|---|---|
| 不带 `--disable-gpu` | **20–50 秒内稳定闪退**（多次复现） |
| 带 `--disable-gpu` | **90 秒稳定存活**，窗口标题 APE、CDP 页面正常（编辑器完整渲染，含字体/preload 桥） |

**结论：GPU 硬件加速导致 Chromium 渲染进程崩溃。** 修复方式是应用内主动关掉硬件加速，用户双击时不需要任何参数。

---

## 1. 修复（唯一改动）

`src/electron/main.ts` 里，在 `app.whenReady()` **之前**调用：

```ts
// GPU 硬件加速在本机/部分显卡上会导致渲染进程崩溃（用户实测闪退，Lead 已定位）。
// 应用内关闭：用户双击 exe 无需任何命令行参数。
app.disableHardwareAcceleration();
```

**位置要求**：必须在 `app.whenReady()` 之前（Electron 文档明确：必须在 app ready 前调用才生效）。

改完把桌面构建跑通：

```bash
npm run build:desktop
```

---

## 2. 验证（必须在真实启动下测，不能只看构建）

Lead 实测可用的启动方法（WMI 拉起，能脱离 harness 限制）：

```powershell
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = '"F:\APE-app\APE.exe" --remote-debugging-port=9333'
}
```

**步骤：**

1. `npm run build:desktop` 通过
2. 把新构建的 `win-unpacked` 内容替换到 `F:\APE-app\`（重建该目录）
3. 用上面的 WMI 方法启动 **不带** `--disable-gpu`
4. **90 秒采样**：每 15 秒查一次进程存活；必须全程存活
5. 期间用 CDP 探一次页面（`http://127.0.0.1:9333/json/list` + evaluate `document.title`），确认不是空壳
6. 通过后，把 `release/` 下最新的 `win-unpacked` 拷成新的 `APE-Windows/` 交付目录

> 注意：验证时**不要**加任何 `--disable-gpu` 参数——就是要证明不加参数也不闪退。

---

## 3. 交付

写 `HANDOFF-DESKTOP-FIX.md`（四节）。聊天回一句「已写入 HANDOFF-DESKTOP-FIX.md」+ 90 秒存活实测结果。

---

## 4. 边界与纪律

- **允许改**：`electron/main.ts`（只加那几行）、`PROGRESS.md`（新坑）
- **不许动**：`src/**` 其他任何文件、`electron/preload.ts`、`electron-builder.yml`、`package.json`
- **不许**重新打包 exe（NSIS 在本环境会弹 NSIS Error，先不做）；只重建 `win-unpacked` 并更新 `APE-Windows/`
- 不许自行 git commit / push
- 完成后把验证数字（90 秒存活、无闪退）明确写出来

---

开始。