# 任务书 · DESKTOP-1（Electron 壳 + 文件系统）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 依据：`docs/DESKTOP-PLAN.md` 阶段 1+2
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `docs/DESKTOP-PLAN.md` —— 完整方案，**本轮只做阶段 1+2**
2. `PROGRESS.md` —— 53 个坑（坑 19：浏览器 profile 不能放项目目录）
3. `src/store/docStore.ts` —— 存储入口，本轮要抽一层 adapter
4. `src/main.tsx` / `src/App.tsx` —— Web 入口与根组件

---

## 1. 目标

把 APE 变成**真桌面应用**：双击图标打开、独立窗口、原生菜单、能读写本地 `.ape` 项目文件。

**本轮不做**：多标签页、文件关联、拖拽打开、托盘、自动更新、打包分发（阶段 3/4）。

---

## 2. 范围

### 2.1 Electron 壳

新建 `electron/` 目录：

```
electron/main.ts        主进程：创建 BrowserWindow、原生菜单、IPC 处理
electron/preload.ts     桥接：contextBridge 暴露白名单 API
electron/tsconfig.json  主进程编译配置
```

**安全硬要求**：

```
webPreferences: {
  nodeIntegration: false,
  contextIsolation: true,
  sandbox: true,           ← 若 preload 需要 Node API 则改 false 并说明
  preload: <path>,
}
```

preload 只暴露这五个 API，不许把 `require` / `fs` 整体漏给渲染进程：

```ts
window.ape = {
  openFile(): Promise<{ path: string; doc: Doc } | null>,
  saveFile(doc: Doc): Promise<{ path: string } | null>,      // 含另存为对话框
  loadPath(path: string): Promise<Doc>,
  getRecent(): Promise<string[]>,
  getVersion(): Promise<string>,
};
```

主进程负责：

- `app.whenReady()` 创建窗口（1280×800 起始，最小 900×600）
- 原生菜单栏：`文件`（新建 / 打开 / 保存 / 另存为 / 退出）、`编辑`（撤销 / 重做 / 剪切 / 复制 / 粘贴）、`视图`（放映 / JSON）、`帮助`（关于）
- 菜单快捷键：`Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+Z` / `Ctrl+Shift+Z` / `F5`
- IPC handler 用 `ipcMain.handle`，**路径做白名单校验**（只允许 `.ape` 扩展名，防目录穿越）

### 2.2 `.ape` 项目文件格式

就是现在的 `Doc` JSON，加一个可识别的包装：

```json
{
  "format": "ape-project",
  "version": 1,
  "doc": { ...完整 Doc... }
}
```

- 扩展名 `.ape`
- 纯文本 UTF-8、可读、可 diff
- 加载时用 `normalizeDoc` 逐层归一（已有），坏数据不崩溃
- 版本不匹配 → 提示"项目由更新版本创建"，**不强行加载**

### 2.3 存储抽象（关键设计）

现在 `docStore.ts` 直接读写 localStorage。本轮抽一层：

```
src/storage/adapter.ts
```

```ts
export interface StorageAdapter {
  load(): Promise<Doc | null>;
  save(doc: Doc): Promise<void>;
  getLocation(): string;      // Web 返回 "localStorage"，Desktop 返回文件路径
}
```

- **Web adapter**：localStorage，200ms 防抖（行为完全不变）
- **Desktop adapter**：走 IPC，保存到当前文件路径（没有路径时弹保存对话框）

`docStore` 只认接口，不关心底层。这样 Web 和桌面永远同步。

### 2.4 桌面入口

新建 `src/main.desktop.tsx`：

- 与 `main.tsx` 几乎一样，但启动时用 Desktop adapter
- 检测 `window.ape` 是否存在，不存在则降级到 Web adapter（防止误用）

### 2.5 顶栏适配

`TopBar.tsx` 加「打开」「保存」两个按钮，仅桌面环境显示：

- Web 版隐藏（不破坏现有 57 条 e2e 断言）
- 按钮用 `data-desktop-only` 标记
- 点击走 `window.ape.openFile()` / `saveFile()`

### 2.6 Vite 配置

新建 `vite.desktop.config.ts`：

- `base: './'`（桌面用 `file://` 加载，绝对路径会 404）
- build outDir → `dist-desktop/`
- 其他复用主配置

**dev 模式**：Electron 加载 `http://localhost:5173`（方便调试）；prod 加载 `dist-desktop/index.html`。

---

## 3. 验收标准

| # | 动作 | 期望 |
|---|---|---|
| 1 | `npx tsc --noEmit` | exit 0（含 electron/ 与 src/） |
| 2 | `npm run build:desktop` | 产出 `dist-desktop/` + `dist-electron/` |
| 3 | `npm run dev:desktop` | Electron 窗口打开，显示 APE 编辑器 |
| 4 | 在桌面版里编辑、插入文本、改属性 | 全部正常（与 Web 版一致） |
| 5 | 点「保存」 | 系统对话框弹出，选路径后生成 `.ape` 文件 |
| 6 | 关掉应用，重新打开，点「打开」选刚才的 `.ape` | 文档完整恢复（节点、顺序、标题） |
| 7 | **同一份 `.ape` 在 Web 版导入**（通过 JSON 面板粘贴） | 也能打开（格式通用） |
| 8 | 原生菜单「文件 → 新建 / 打开 / 保存」 | 可用，快捷键生效 |
| 9 | 安全配置 | `nodeIntegration:false` + `contextIsolation:true`，preload 只暴露五个 API |
| 10 | IPC 路径校验 | 传 `../evil.txt` 被拒绝 |
| 11 | `npm run e2e` | PASS 57 / FAIL 0（Web 版零回归） |
| 12 | `git diff --name-only HEAD -- src/model/` | 为空（契约冻结） |
| 13 | Web 版行为 | 与桌面版共用同一份 `src/`，无分叉 |

---

## 4. 文件边界

**允许新建：**

```
electron/main.ts / preload.ts / tsconfig.json
src/storage/adapter.ts + web.ts + desktop.ts
src/main.desktop.tsx
vite.desktop.config.ts
scripts/verify-desktop.mjs
docs/DESKTOP-TEST.md（可选）
```

**允许修改：**

```
src/store/docStore.ts       存储改走 adapter（行为不变）
src/components/TopBar.tsx   桌面专属按钮
package.json                只加 electron/electron-builder 相关 devDependencies + 3 条 script
tsconfig.json               如需要包含 electron/
README.md / PROGRESS.md
```

**绝对不许动：**

```
src/model/**               冻结契约
src/export/**              S16 正在改 pptx，别碰
src/import/**              S16 正在改
src/components/Canvas.tsx / NodeView.tsx / 其余组件（TopBar 除外）
```

---

## 5. 禁止事项

- 不许加运行时依赖（Electron 相关只进 devDependencies）
- 不许 `nodeIntegration: true`
- 不许把 `fs` / `require` 通过 preload 整体暴露
- 不许改 `src/model/**`
- 不许碰 `src/export/**` / `src/import/**`（S16 正在写）
- 不许用 `localStorage` 当桌面版的最终存储（那不叫桌面应用）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 6. 交付格式

写 `HANDOFF-DESKTOP1.md`，四节。聊天里只回一句「已写入 HANDOFF-DESKTOP1.md」。

**特别注意**：第 5、6 条（保存 / 打开 `.ape`）必须用真实 Electron 窗口 + 系统对话框验证，不许只测 adapter 的单元测试。
如果本机装不了 Electron 或起不了窗口，**如实报告卡在哪**，不许假装成功。

---

## 7. 收尾

更新 `PROGRESS.md`：版本 → v2.4，能力表追加「Electron 桌面壳 + .ape 项目文件」。
更新 `docs/DESKTOP-PLAN.md`：阶段 1+2 标记完成，剩 3+4。

---

## 8. 提醒（血泪）

- Vite 产物在 Electron 里必须 `base: './'`，否则 `file://` 下所有资源 404 白屏
- Electron 菜单快捷键会**先于**页面收到 `Ctrl+Z`，要和 `useHistoryShortcuts` 协调——菜单项里调 `webContents.send('menu-undo')` 让页面自己处理，不要主进程直接改文档
- `.ape` 文件保存要**原子写**（写临时文件再 rename），防崩溃产生半截文件
- 最近文档列表存 `app.getPath('userData')/recent.json`，不要塞进 `.ape`
- 测试环境：`npm run e2e` 用 4174，别碰用户 4173
- 验证脚本用 `data-*` / class 定位，不用按钮文案

---

开始。
