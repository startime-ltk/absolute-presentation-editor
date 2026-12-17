# 任务书 · DESKTOP-2（Windows 安装包打包）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 依据：`docs/DESKTOP-PLAN.md` 阶段 4
> 前置：DESKTOP-1 已完成（Electron 壳 + .ape 文件系统，代码在 main，`674ec05`）

---

## 0. 开工前必读

1. `docs/DESKTOP-PLAN.md` 阶段 4
2. `HANDOFF-DESKTOP1.md` —— 尤其第二节「窗口未能实测」的原因
3. `package.json` / `vite.desktop.config.ts` / `electron/main.ts`

---

## 1. 目标

把已经写好的 Electron 应用打成**能双击安装的 Windows 安装包**——这是用户说的"WPS 那种形态"的最后一步。

用户要的是：下载一个 `.exe` → 双击安装 → Start 菜单有图标 → 双击图标打开 APE 编辑器。

---

## 2. 环境事实（Lead 已确认）

| 项 | 值 |
|---|---|
| Node / npm | v24.22.2 / 11.19.1 |
| electron | 28.3.3（已在 devDependencies，二进制已下载） |
| electron-builder | **未装**，需要安装（devDependency） |
| 磁盘 | F 盘 174 GB 可用，充足 |
| 交互式桌面会话 | **本 harness 没有**——见 HANDOFF-DESKTOP1 第二节 |
| `ELECTRON_RUN_AS_NODE` | harness 注入了 `=1`，会干扰 Electron 启动 |

---

## 3. 要做的事

### 3.1 打包配置

新增 `electron-builder.yml`（或写进 package.json 的 `build` 字段）：

```yaml
appId: com.ape.editor
productName: APE - Absolute Presentation Editor
directories:
  output: release/
win:
  target:
    - nsis      # 安装版
    - portable  # 免安装版
  artifactName: ${productName}-${version}-${arch}.${ext}
nsis:
  createDesktopShortcut: true
  createStartMenuEntry: true
  oneClick: false
  allowToChangeInstallationDirectory: true
```

package.json 加：

```json
"dist:win": "npm run build:desktop && electron-builder --win"
```

### 3.2 打包前自检（重要）

`electron-builder` 打包时会尝试下载 Electron 二进制——本机已经有了，配置 `electronDist` 指向 `node_modules/electron/dist` 避免重复下载（网络不稳）。

打包产物必须在 `release/`，且 `release/` 加进 `.gitignore`（构建产物不入库）。

### 3.3 图标

如果项目里没有 `.ico` 图标：

- **先用 electron-builder 的默认图标打包**，不要卡在图标上
- 在交接说明里写「图标待替换」，并把这件事列为「没做的」
- **不许**为了找图标联网下载随机图片（版权不清）

### 3.4 关键：本环境无法真机运行，但要尽量验证产物

已知 harness 会话下 Electron GUI 起不来。所以：

- **必须**验证：安装包能打出来、结构正确（用 `7z l` 或 electron-builder 的 `--dir` 产物检查）
- **必须**验证：NSIS 安装脚本里的文件清单完整（app.asar 存在、Electron 二进制在）
- **必须**验证：`app.asar` 里含桌面 bundle（`dist-desktop/index.html`）与主进程代码
- **如实报告**：无法在本会话真机双击安装 / 打开窗口，这一条留给用户在正常桌面验

### 3.5 交付给用户的话术

在 HANDOFF 里写清楚：

```
产物在 release/：
- APE-...-x64.exe         安装版（双击安装，Start 菜单有图标）
- APE-...-x64-portable.exe 免安装版（双击即用）

在真实 Windows 桌面上：
1. 双击安装版 → 完成安装
2. 双击桌面图标 → 应打开 APE 编辑器
3. 若能打开 → npm run verify:desktop 一键补验文件读写
```

---

## 4. 验收标准

| # | 判据 |
|---|---|
| 1 | `npm run dist:win` 成功，exit 0 |
| 2 | `release/` 下有 NSIS 安装包 `.exe` |
| 3 | `release/` 下有 portable 版 `.exe`（若配置成功） |
| 4 | 安装包体积记录（预期 80—150MB） |
| 5 | `release/win-unpacked/` 结构正确：APE.exe + resources/app.asar |
| 6 | app.asar 含 `dist-desktop/index.html`（用 `npx asar list` 检查） |
| 7 | `.gitignore` 已排除 `release/` |
| 8 | `npm run e2e` 仍 PASS 57 / FAIL 0（Web 零回归） |
| 9 | `src/model/` 零改动 |
| 10 | **如实报告**：本会话无法真机双击安装 / 打开窗口 |

---

## 5. 文件边界

**允许新建：**

```
electron-builder.yml
release/  （构建产物，进 .gitignore）
```

**允许修改：**

```
package.json          加 dist:win script + electron-builder devDependency
.gitignore            加 release/
README.md             加「桌面版」一节：怎么装、产物在哪
PROGRESS.md           版本 → v2.4
docs/DESKTOP-PLAN.md  阶段 4 标记完成
```

**绝对不许动：**

```
src/**                本轮零源码改动（只打包）
electron/**           已完成的壳，不碰
```

---

## 6. 禁止事项

- 不许改 `src/**` / `electron/**`
- 不许联网下载随机图标（版权不清）
- 不许把 `release/` 提交进 git
- 不许假装真机验证过（本会话做不到）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 7. 交付格式

写 `HANDOFF-DESKTOP2.md`，四节。聊天里只回一句「已写入 HANDOFF-DESKTOP2.md」+ 产物体积 + 安装包的实际路径。

**特别说明**：验收第 10 条必须写明"本会话无法真机验证"——不许含糊成"已验证可用"。

---

## 8. 提醒

- `electron-builder` 首次运行会下载 nsis / winCodeSign 资源，网络可能失败。失败就重试，最多 3 次；仍失败则报告卡在哪，不许假装成功
- 打包时设置 `ELECTRON_RUN_AS_NODE` 为空（harness 注入的 `=1` 会干扰 electron-builder 调用 Electron）
- `appId` 用 `com.ape.editor`，别用默认值——影响 Windows 的 installed app 识别
- NSIS 安装包默认中文/英文，不用做多语言
- 如果 portable 版打包失败，只出 NSIS 版也算过——如实报告

---

开始。
