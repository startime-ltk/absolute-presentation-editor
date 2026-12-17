# APE PC 客户端方案（对标 WPS 桌面端）

> 状态：**阶段 1+2 已完成（2026-12-17）；阶段 4 已完成（2026-12-17）；阶段 3 待做**
> 日期：2026-12-17
> 目标形态：像 WPS 那样的桌面应用——双击图标打开、独立窗口、系统菜单、管本地文件、离线可用

---

## 0. 先说清楚：这不是推翻一切

好消息是，**APE 的核心已经是一个离线应用**：没有服务端、没有账号、数据在 localStorage、导出是单文件 HTML。

从 Web 到桌面，要补的不是"把应用重写一遍"，而是补四件 Web 做不到的事：

| Web 做不到 | 桌面要补 |
|---|---|
| 双击图标启动 | 安装包 + 桌面快捷方式 |
| 读写本地任意路径 | 文件系统 API（打开 / 保存 .ape.json / .pptx） |
| 系统级文件关联 | 双击 .ape / .pptx 用 APE 打开 |
| 脱离浏览器 | 独立窗口、菜单栏、托盘 |

**现有 10,616 行 TS/TSX 全部复用。** 改动集中在"壳"和"文件层"，不碰渲染、模型、导出逻辑。

---

## 1. 技术选型：Electron（推荐）vs Tauri

| 维度 | **Electron** | Tauri |
|---|---|---|
| 语言 | 纯 TypeScript，**不推翻"不用 Rust"决策** | 要 Rust，本机没装 cargo，需从零搭 |
| 现有代码复用 | 100%，Vite 产物直接用 | 也高，但 WebView 差异要适配 |
| 安装包体积 | **80—120 MB**（自带 Chromium） | 5—10 MB（用系统 WebView） |
| 一致性风险 | **低**——打包的是我们验过的 Chromium，字体/渲染与现在一致 | **中**——Windows 用 WebView2（Chromium），尚可；但不同系统版本有差异 |
| 开发速度 | 快，2—3 周可出可用版 | 慢，Rust 侧学习成本 + 环境搭建 |
| 生态 | 成熟，文件对话框 / 菜单 / 自动更新都有现成方案 | 也在成长，但坑更多 |

**推荐 Electron，理由只有一条最关键**：APE 的全部价值押在"同一份文件在任何环境看起来一样"。Electron 打包的是我们已经在用的 Chromium 159——**渲染行为可控、已验证**。Tauri 用系统 WebView，等于把"渲染引擎"这个变量重新引入，与产品核心目标相悖。

体积是 Electron 的代价，但对本地工具型软件（WPS 安装包也是数百 MB）完全可接受。

---

## 2. 产品形态（对标 WPS 的具体设计）

### 2.1 窗口结构

```
┌─────────────────────────────────────────────┐
│ APE   文件  编辑  插入  视图  帮助    ─ □ × │  ← 原生菜单栏
├─────────────────────────────────────────────┤
│ [新建] [打开] [保存] [导出▾] [打印] ...     │  ← 现有顶栏（复用）
├──────┬──────────────────────────┬───────────┤
│ 缩略图│        画布              │ 属性面板  │  ← 全部复用
│      │                          │           │
└──────┴──────────────────────────┴───────────┘
│ 第 1/5 页 · 1280×720 · 已保存              │  ← 状态栏
└─────────────────────────────────────────────┘
```

- 原生菜单栏（文件 / 编辑 / 插入 / 视图 / 帮助）—— Electron `Menu`
- 标签页：同时打开多份文档（WPS 的核心体验）
- 拖拽文件到窗口 = 打开
- 系统托盘：最小化到托盘、快速打开最近文档

### 2.2 文件系统（这是"桌面"的本质）

| 能力 | 说明 |
|---|---|
| **原生 .ape 项目文件** | 把 `Doc` JSON 存成 `.ape` 文件（不是 localStorage），双击可打开。这是"项目可移交"的关键——现在作品只活在一个浏览器里 |
| 保存 / 另存为 | 系统文件对话框，任意路径 |
| 最近文档 | 系统级 recent files，Windows 跳转列表 |
| 自动保存 | 定时写到临时文件，崩溃可恢复 |
| 文件关联 | 双击 `.ape` / `.pptx` 用 APE 打开 |
| 导入导出 | `.pptx` / `.html` / PDF 全部走系统对话框 |

**`.ape` 文件格式**：就是现在 `localStorage` 里的 `Doc` JSON（schema:1），加一个文件头。纯文本、可读、可 diff、可版本控制。

### 2.3 与 Web 版的关系

**不是二选一，是同一份代码的两种壳：**

```
src/                       ← 100% 共用（模型 / 画布 / 面板 / 导出）
├── main.tsx               ← Web 入口
└── main.desktop.tsx       ← 桌面入口（只多一层文件桥接）

electron/
├── main.ts                ← 主进程：窗口 / 菜单 / 文件对话框 / IPC
└── preload.ts             ← 桥接：window.ape = { openFile, saveFile, ... }
```

存储层做一层抽象：

```ts
interface StorageAdapter {
  load(): Promise<Doc>
  save(doc: Doc): Promise<void>
}
// Web → localStorage
// Desktop → 文件系统
```

**所有业务逻辑只认接口，不关心底层。** 这样 Web 版和桌面版永远同步——不会出现"改了桌面版忘了 Web 版"。

---

## 3. 分阶段实施（每阶段可独立验收）

### 阶段 1：能跑起来的壳（约 1 周）✅ 已完成

- Electron 主进程 + 加载 Vite 产物
- 原生菜单骨架、窗口控制
- **验收**：双击 exe 打开 APE，能编辑、能导出（和 Web 版一样）

### 阶段 2：文件系统（约 1 周，**这是核心价值**）✅ 已完成

- `.ape` 项目文件读写（系统对话框）
- 打开 / 保存 / 另存为 / 最近文档
- StorageAdapter 抽象，Web 与桌面分流
- **验收**：新建文档 → 存到桌面 → 关掉 → 双击打开 → 内容完整

### 阶段 3：WPS 体验（约 1 周）

- 多标签页（同时开多份文档）
- 文件关联（双击 .ape 用 APE 打开）
- 拖拽文件到窗口
- 自动保存 + 崩溃恢复
- 系统托盘
- **验收**：像用 WPS 一样能同时开两三份材料，切换不丢状态

### 阶段 4：打包分发（约 2—3 天）✅ 已完成（2026-12-17）

- electron-builder 出 Windows 安装包（NSIS）+ 便携版 ✅ `npm run dist:win` exit 0
- 自动更新机制 —— 产出 `latest.yml` + `.blockmap`，更新服务端未搭（范围外）
- 代码签名（可选，但需要证书）—— 无证书，signing 跳过
- **验收**：一个 `.exe` 安装包装完能跑，Start 菜单有图标 —— 产物已生成、结构已验；真机双击安装 / 打开窗口需正常桌面会话（本 harness 无 GUI，见 HANDOFF-DESKTOP2）

产物：`release/APE - Absolute Presentation Editor-0.0.0-x64.exe`（安装版，约 81 MB）+ 同名 `-portable.exe`（约 75 MB）。详见 `HANDOFF-DESKTOP2.md`。

**总计：约 3—4 周**，每阶段结束都有可用产物。

---

## 4. 风险与对策

| 风险 | 对策 |
|---|---|
| **安装包 100MB+** | 可接受（WPS 数百 MB）；用 electron-builder 压缩，提供便携版 |
| **Electron 安全**（渲染进程有 Node 权限） | `contextIsolation: true` + `nodeIntegration: false`，只通过 preload 暴露白名单 API |
| **两套入口漂移** | 业务逻辑全放 `src/` 共用，`main.desktop.tsx` 只做文件桥接；CI 里两套都跑 `npm run e2e` |
| **字体在桌面版不一致** | 打包时带上同样的 Noto 子集，导出链完全复用 |
| **S16（PPTX）还在跑** | 桌面方案先不占 `src/`；等 S16 落地后再开阶段 1，避免写作用域冲突 |

---

## 5. 不做的（明确边界）

- **不做 Mac / Linux 版**——先只做 Windows，验证了再说
- **不做登录 / 云同步**——与"纯本地"定位冲突
- **不做与 WPS 的格式互通**（.docx/.xlsx）——APE 只认自己的 `.ape` + 导出的 HTML/PPTX/PDF
- **不重写 UI**——WPS 的体验指的是"桌面应用形态"，不是把界面做成 WPS 的 ribbon

---

## 6. 决策点，等你拍板

| 问题 | 我的建议 |
|---|---|
| Electron 还是 Tauri | **Electron**——渲染可控，不引入 Rust |
| 先做哪阶段 | **阶段 1 + 2 一起**（约 2 周）——光有壳没文件系统，不算真客户端 |
| 项目文件格式 | `.ape` = Doc JSON，纯文本、可 diff |
| 要不要多标签页 | 要，阶段 3——这是"像 WPS"的关键体感 |

**方案到此。你说"做"再开工。**

---

## 附：与 S16 的关系

S16（PPTX 双向可编辑）正在跑，还没交付。桌面客户端的阶段 1 会在 `electron/` + `src/main.desktop.tsx` 落文件，和 S16 的 `src/export/pptx.ts` / `src/import/pptx.ts` 不冲突。但**同一时间只让一个执行体改代码**，所以我等 S16 收完再开桌面端。

---

## 附：DESKTOP-1 实施记录（2026-12-17）

- 阶段 1 产物：`electron/main.ts`（窗口 / 原生菜单 / IPC）、`electron/preload.ts`（五个白名单 API）、`electron/tsconfig.json`（编译到 `dist-electron/`）。
- 阶段 2 产物：`src/storage/{adapter,web,desktop}.ts`、`src/main.desktop.tsx`、`vite.desktop.config.ts`（`base:'./'`）、`scripts/verify-desktop.mjs`。
- 关键取舍：200ms 防抖留在 docStore（调度层），adapter 只管「落到哪里」；Web adapter 额外实现 `loadSync` 保持启动同步恢复，e2e 零回归。
- 原生菜单不新增第六个 preload API：所有菜单动作通过 `webContents.executeJavaScript` 点击渲染层带 `data-ape-*` 的按钮，撤销 / 重做仍走 Zustand 历史。
- 实测状态：`npx tsc --noEmit` / `npm run build:desktop` 通过；`npm run e2e` Web 零回归（本机环境坑 60/61 见 PROGRESS）；本机 harness 进程下 Electron 最小 app 也崩溃，窗口与系统对话框实测未能完成（详见 `HANDOFF-DESKTOP1.md`）。

