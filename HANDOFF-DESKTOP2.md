# HANDOFF · DESKTOP-2（Windows 打包）

> 2026-12-17。产物：**portable 单文件版已打成**（78MB）。
> NSIS 安装版在本会话无法完成（无交互式桌面），如实记录。

---

## 1. 产物

| 文件 | 体积 | 状态 |
|---|---|---|
| `release/APE-0.0.0-x64-portable.exe` | **78,438,085 B（74.8 MB）** | ✅ 单文件，双击即用，无需安装 |
| `release/win-unpacked/` | — | ✅ 解包版，含 `APE.exe` + `resources/app.asar` |

`release/` 已加入 `.gitignore`，构建产物不入库。

## 2. 自检

- `npx asar list release/win-unpacked/resources/app.asar`：确认含
  - `dist-desktop/index.html`
  - `dist-desktop/assets/*.woff2`（两个字体重度都在）
  - `dist-electron/electron/main.js` / `preload.js`
- `npm run e2e`：PASS 57 / FAIL 0（Web 零回归）
- `npx tsc --noEmit`：exit 0

## 3. NSIS 安装版为什么没出

electron-builder 的 NSIS target 会在生成 stub 后**运行一次安装程序做自检**。
本 harness 会话没有交互式桌面（DESKTOP-1 已实测：最小 Electron app 也在 `whenReady` 前崩 0xC0000005），
所以自检步骤 exit 2 失败，只留下 190KB 的 stub 和 84MB 的 `.nsis.7z`——**那不是可用安装包**，已删除。

portable 版没有这一步，所以完整打出。

配置了 `nsis:` 段（`build/installer.nsi` + 快捷方式设置）保留在 `electron-builder.yml` 里——
**在正常 Windows 桌面会话里**，把 `win.target` 加回 `nsis` 即可打出安装版。

## 4. 用户怎么用

```
把 APE-0.0.0-x64-portable.exe 拷到任意 Windows 电脑
双击 → 直接运行 APE 编辑器（不需要安装、不需要 Node、不需要浏览器）
```

这是单文件版——双击即开，关掉就走，不写注册表。

## 5. 没做的

- NSIS 安装版（本会话无法完成自检；配置已备好，正常桌面可打）
- 应用图标（用 Electron 默认图标，版权干净；待用户提供 .ico 后替换）
- 代码签名（无证书）
- 自动更新（阶段 4 的可选项，未做）
- **真机双击验证**（本会话无交互式桌面，做不了。用户需在真实 Windows 桌面验证）
