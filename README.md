# APE · Absolute Presentation Editor

用图形界面做演示文稿，**产物是 HTML**——发到哪都不会变形。

---

## 这是什么

一个桌面版（Windows）的演示文稿编辑器：左侧缩略图、中间画布、右侧属性面板，一套独立设计的工具条与属性面板布局。

但和 PPT 不同的是，它的产物不是 `.pptx`，而是**一个双击就能放映的单文件 HTML**。

## 为什么做这个

做汇报、给客户发材料时反复遇到同一类问题：

- 同一份 PPT 换台机器，字体缺失 → 自动替换 → 文字变宽 → 断行变 → 文本框溢出 → 版式全乱
- macOS 版和 Windows 版的换行位置不完全一致
- 发给客户，对方打不开（版本不对、没装 Office、手机上看不了）
- 文件里嵌的视频、音频，发过去就丢了

根因有三条：

1. **字体不在文件里**。PPTX 只记字体名，不记字体本身。
2. **布局是隐式的**。文本框默认「由内容撑开」，而内容宽度取决于字体度量。
3. **渲染引擎不统一**。每台机器跑的是各自版本的 PowerPoint。

HTML 能同时解决前两条：字体可以随文件走，坐标可以写死在文件里。

---

## 核心设计（这几条不可推翻）

| # | 决策 | 理由 |
|---|---|---|
| 1 | **全部 TypeScript**，不用 Rust | 一页只有几十个元素，浏览器轻松 60fps，性能优势用不上；学习成本却会立刻用上 |
| 2 | **排版交给浏览器**，只把算出来的位置存下来 | 浏览器排版质量是全世界最好的，不用花 6 个月造轮子 |
| 3 | **绝对定位 DOM**，不用 Canvas | 导出的 HTML 就是这套 DOM，天然一致；文字可选中、输入法免费、DevTools 可直接调 |
| 4 | **引用快照栈做撤销**，不用命令模式 | 模型层全是纯函数，新文档与旧文档共享未改动节点，存引用几乎不占内存；而命令模式漏写反向命令会静默坏掉 |
| 5 | **六种对象**：文本 / 图片 / 形状 / 线条 / 组合 / 表格 | 覆盖简历与汇报场景 |
| 6 | **只做主题，不做母版** | 母版是 PPT 复杂度的主要来源 |
| 7 | **纯本地**，无服务端、无账号 | 零运维、零合规负担、离线可用 |

完整规格见 [docs/项目方案.md](docs/项目方案.md)。当前所有功能按域归类见 [docs/功能地图.md](docs/功能地图.md)。

---

## 当前进度（v3.26.2）

| 冲刺 | 内容 | 状态 |
|---|---|---|
| S1 | 工程骨架、文档模型、画布、拖拽 | 完成 |
| S2 | 文本编辑（contenteditable）、属性面板 | 完成 |
| S3 | 图片、形状切换、线条、右键层级 | 完成 |
| S4 | 组合、表格基础编辑 | 完成 |
| S5 | 撤销 / 重做（50 步，连续输入合并） | 完成 |
| S6 | 导出单文件 HTML + 放映 | 完成 |
| S7 | 打磨包：手柄拖拽缩放、多页排序、改文档标题 | 完成 |
| S8 | 重构（Canvas 870→244 / Inspector 655→146）+ 表格合并单元格 | 完成 |
| S9 | 智能吸附 + 参考线、三个内置模板 | 完成 |
| S10 | 打印 / 导出 PDF（产物内置打印样式 + 编辑器入口） | 完成 |
| S11 | 图片裁剪（全屏模态 + canvas 重编码，不改数据类型） | 完成 |
| S12 | 补局限（表格缩放同步列宽、合并提示、手柄按屏幕尺寸、裁剪保留原图）+ UI 收尾 | 完成 |
| S13 | 等距吸附、打印选项（页码 / A4）、5 页完整示例 | 完成 |
| S14 | 组合内双击编辑、静态降级版导出、性能基准测量 | 完成 |
| v1.1 | 字体嵌入：产物里内嵌 Noto Sans SC 子集（400 / 700 两个真字重） | 完成 |
| S15 | 自动化回归：`npm run e2e`（57 条断言，零依赖） | 完成 |
| S16 | PPTX 双向可编辑导出 / 导入 | 完成 |
| v2.3–2.4 | Electron 桌面端（.ape 项目文件 / 原生菜单）+ Windows 打包 | 完成 |
| v2.5 | APE 品牌图标 · 自动更新（GitHub + 镜像）· 关于页作者主页 · 移除网页端 | 完成 |
| v2.6 | 功能对齐主流演示软件：形状库17种 · 自绘图表 · SmartArt · 切换/动画 · 对齐分布/格式刷/查找替换/标尺/图层/批量/主题 · 备注/演讲者视图/画笔/计时 | 完成 |
| v2.7 | 音视频节点 · 版式模板 · 字数统计 · 幻灯片节 · 双屏演讲者窗口 · 排练计时 | 完成 |
| v2.8 | 拼写检查 · 快捷键一览 · 母版（页脚/页码/水印） | 完成 |
| v2.9 | UI 美术完善（空状态引导/界面打磨/大纲视图）· 功能地图 | 完成 |
| v2.10 | 界面重做（工具条 + 图标功能区 + 浅色配色） | 完成 |
| v2.11 | 菜单标签切换功能区（开始/插入/设计/视图/放映…） | 完成 |
| v2.12 | 竖排功能栏 · 缩放滑块 · 设计/切换/动画专属功能区 | 完成 |
| v3.0 | 超链接 · 批注 · 暗色模式 · full-CJK 字体 · PPTX 媒体摘要 | 完成 |
| v3.1 | 生图图标集（30 张 PNG）· 生图 app 图标 · 暗色批注修复 | 完成 |
| v3.2 | 双字体 · PPTX 原生图表 · 嵌套组合 · 暗色全覆盖 | 完成 |
| v3.2.1 | 空状态插画生图化 · 文档修正 | 完成 |
| v3.3 | 窗口位置 / 大小持久化 | 完成 |
| v3.4 | 当页播放 · 浏览/阅读视图 · 节/字体/重置工具 | 完成 |
| v3.4.1 | 修复缩放居中 · 适应窗口按钮 | 完成 |
| v3.4.2 | 鹰眼导航图（放大时整页缩略图 + 视口框） | 完成 |
| v3.5 | 深度扩展：动画 16 / 形状 32 / 切换 10 / 图表 7 种 | 完成 |
| v3.5.1 | e2e 覆盖 388 · 清理 · unslop 审计 | 完成 |
| v3.6 | 深度扩展第一波：动画窗格 · 复制粘贴快捷键 · 缩略图右键 · 图片调整 · 单元格底纹 · PPTX 原生图表导入 | 完成 |
| v3.7 | PPTX 真嵌入视频音频 · 母版占位符编辑 · SmartArt 数据编辑窗格 | 完成 |
| v3.8 | 面板可调 + 自动适应画布 | 完成 |
| v3.9 | 双层工具区 · 品牌去痕迹 · 图标集重画 | 完成 |
| v3.10 | 工具栏去重 + 母版占位符位置 + PPTX 动画时间轴导出 | 完成 |
| v3.11 | 内容完善（主题 8 套 / 版式 6 / SmartArt 6）· 无障碍 · 大文档性能 · SmartArt 原生 OOXML · 占位符画布拖放 | 完成 |
| v3.12 | 一键 PDF · 复用块 · 撤销历史持久化 · 快捷键 23 条 | 完成 |
| v3.13 | 复用块引用实例 · 图标放大 · e2e 提速 · animTrigger 映射 | 完成 |
| v3.14 | 表格公式 · 图表数据表 · 多母版 · 图表趋势线/次轴 · 路径动画 · 动态条件格式 | 完成 |
| v3.15 | Morph 切换 · 审阅对比 · 富文本粘贴 · 撤销历史持久化修复 | 完成 |
| v3.16 | 主题编辑器 · 图表 CSV 导入 · 公式 UI 补全 · 图片滤镜/边框/圆角预设 · 两文档对比 | 完成 |
| v3.17 | 对象阴影预设 · 形状渐变填充 · 隐藏幻灯片 · 文本框自动适应/内边距 + 文档账回填 | 完成 |
| v3.18 | 画布尺寸可编辑（含缩放元素）· 对象 alt 文本 · 版式套用到所有页 | 完成 |
| v3.19 | 批注回复/已解决 · 动画预览 · 文本渐变/文字描边 | 完成 |
| v3.20 | 批注筛选 · 切换效果缩略图预览 · 卡片粘贴（Ctrl+Shift+V） | 完成 |
| v3.21 | OLE 对象导入还原 · 批注导出 Markdown 清单 · 卡片粘贴样式预设 | 完成 |
| v3.22 | 复杂动画时间轴导入还原（animOrder / 多预设 / 路径动画）· 文档账回填 | 完成 |
| v3.23 | 打印讲义 · 放映设置 · 母版视图 · 快捷键自定义 · 批量增强 · 导出备注页 · 无障碍 · 200 页压力 | 完成 |
| v3.24 | 分节管理 · 自定义放映 · 页眉日期 · 导出图片集 · 字体替换 · 文档统计 · 死代码审计 · 无障碍续 | 完成 |
| v3.25 | bug 修复 7 项 · 美术 polish（过渡 / 轻投影 / summary hover） | 完成 |
| v3.25.1 | 备注修复：演讲者视图限高滚动 · 备注页自动缩字号 | 完成 |
| v3.25.2 | 备注修复续：下一页预览页码 · 备注页 A4 尺寸 | 完成 |
| v3.26.0 | 编号设置 · 日期自动 · 文字分栏 · 白屏 · 图片压缩 | 完成 |
| v3.26.1 | 页面背景填充：渐变 / 图片 / 清除 | 完成 |
| v3.26.2 | 动画触发器 · 同对象多动画 · 动画刷 · 激光笔 | 完成 |

**最新：v3.26.2（2026-12-24）· e2e 522/522 全绿。**

版本历史见 [CHANGELOG.md](CHANGELOG.md)。 详细进度与踩坑记录见 [PROGRESS.md](PROGRESS.md)。

### 导出的文件有多大

| 内容 | 体积 |
|---|---|
| 纯形状 / 图片页（无文本） | 几十 KB（不嵌字体） |
| 含中文文本的 1 页 | **约 3.6 MB**（默认 GB2312 子集）；勾「生僻字」约 9.1 MB（full-CJK 全块） |

字体**不参与 app 打包**：编辑器首屏只加载 ~225 KB JS，字体在你点「导出」的那一刻才 `fetch`
（Network 面板能看到 2 个 `.woff2` 请求）。

---

## 桌面版（v2.5.0 起为唯一形态）

Windows 桌面版：下载一个 `.exe` → 双击安装 → Start 菜单有图标 → 双击图标打开 APE 编辑器。
`npm run dist:win` 后在 `release/` 找到产物（文件名以实际构建为准）：

- **`APE-2.5.0-x64-portable.exe`**（免安装版）：双击即用，无需安装、无需 Node、无需浏览器。
- `latest.yml` / `*.blockmap`：自动更新元数据（随 GitHub Release 上传）。

**装在哪里**：把解压/安装目录放在普通目录（例如 `C:\APE`）。**不要**放 `F:\deepseekharne-workspace` 这类带受限 ACL 的目录——实测该目录的 ACL 会导致 Chromium 启动即崩（0xc0000005）。

**品牌图标**：`build/icon.ico`（由 `build/icon-256.png` 生成，蓝紫渐变 + 白色 A + 播放三角）。

**自动更新**：基于 electron-updater，发布源是 GitHub Releases（`electron-builder.yml` 的 `publish`）。
GitHub 不可达时自动回退到 GitHub 加速代理镜像（`electron/main.ts` 的 `UPDATE_MIRROR_URL`，可用环境变量 `APE_UPDATE_MIRROR` 覆盖）。
菜单「帮助 → 检查更新…」可手动检查；启动 3 秒后自动检查（每 4 小时一次）。

**关于**：菜单「帮助 → 关于」显示版本号与作者主页（https://github.com/startime-ltk），可一键在浏览器打开。

**网页端已移除**（v2.5.0）：`src/main.tsx` / `vite.config.ts` / `启动.bat` 已删除；需要网页端代码时在 git 历史里找回（2026-12-18 之前的所有提交）。

## 产物样本

不想装环境就想看效果？直接打开 [samples/demo.html](samples/demo.html)（放映版）或
[samples/demo-static.html](samples/demo-static.html)（静态版）。

两份都是真实导出的 5 页示例，字体内嵌、零外部请求、`file://` 双击可用。详见 [samples/README.md](samples/README.md)。
## 跑起来

```bash
npm install
npm run build:desktop   # 编译主进程 + 构建 dist-desktop
npm run dev:desktop     # 构建并直接启动 Electron 窗口
```

其他命令：

```bash
npm run typecheck       # tsc --noEmit
npm run e2e             # 一条命令跑完整自动化回归（见下）
npm run dist:win        # 出 Windows 安装包（release/）
npm run verify:desktop  # 真机校验窗口/菜单/.ape 读写
node scripts/build-font.mjs   # 重新生成内嵌字体子集（需要联网，见「第三方字体」）
```

> v2.5.0 起**网页端已移除**（`src/main.tsx` / `vite.config.ts` / `启动.bat` 已删除，历史在 git 里）。

---

## 自动化回归

一条命令跑完所有核心回归：

```bash
npm run e2e
```

它会自动完成：`vite build --config vite.desktop.config.ts` → 起 `vite preview:4174` → 起**全新 profile** 的 headless Edge
（profile 放系统临时目录，不污染项目）→ 跑 **522 条断言**（G1—G7 核心组 + 各版本增量组）→ 清理浏览器与 preview 进程。
任一断言失败则 `exit 1`，全过 `exit 0`，可直接进 CI。

覆盖的七组核心链路（从历轮 144 个一次性探针里挑「每轮都会重复验」的）：

| 组 | 覆盖 |
|---|---|
| G1 基础编辑 | 插入 / 撤销 / 重做、连续输入一步撤销、输入框内 Ctrl+Z 不撤文档 |
| G2 指针回归 | 手柄拖拽缩放、拖完手柄双击仍进编辑、连续三次双击（最易退化） |
| G3 表格 | 2×2 合并与撤销、加行前拆 span、缩放同步列宽行高 |
| G4 吸附 | 边缘 / 等距吸附、参考线出现与消失、Alt 临时关闭 |
| G5 导出 | 放映版零外链 + 字体内嵌 + `file://` 可开、静态版零脚本、JS 禁用仍显示 |
| G6 组合编辑 | 双击组内文本 / 单元格进编辑、Esc 后选中回到组合 |
| G7 裁剪 | 四象限图裁左半的像素采样验证、一步撤销 |

**零额外依赖**：只用 Node 内置 `node:assert` + 原生 CDP（WebSocket），不装 Playwright / Puppeteer / Vitest。
代码在 `tests/e2e/`（`cdp.mjs` 公共客户端、`runner.mjs` 极简 runner、`groups.mjs` 断言、`run.mjs` 生命周期）。
文档注入统一走 `beforeunload` 钩子，UI 定位一律 `data-*` / class，不依赖按钮文案。

---

## 怎么用

| 操作 | 说明 |
|---|---|
| 插入文本 / 图形 / 线条 / 图片 / 表格 | 顶栏按钮，插入后自动选中（文本会直接进入编辑） |
| 双击文本或单元格 | 进入编辑，`Esc` 退出 |
| 拖动 | 按住对象拖；`Shift` 锁定单轴 |
| 框选 | 空白处拖出选框 |
| 方向键 | 移动 1px，`Shift` + 方向键 10px |
| `Delete` | 删除选中对象 |
| `Ctrl+G` / `Ctrl+Shift+G` | 编组 / 解组 |
| 右键对象 | 置顶 / 上移 / 下移 / 置底 / 删除 |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做（输入框内不拦截，交给浏览器） |
| 导出 | 顶栏「导出」：先读字体（懒加载）再落盘，成功后在顶栏显示实际体积 |

数据存在浏览器 `localStorage`（键 `ape.doc.v1`），刷新不丢，200ms 防抖落盘。

---

## 架构

```
src/
├── model/        纯 TypeScript 纯函数，不 import react
│   ├── types.ts      冻结契约，六种节点的类型定义
│   ├── factory.ts    默认值工厂
│   ├── ops.ts        增删改（不可变，返回新对象）
│   └── serialize.ts  JSON 存取 + 逐层归一（坏数据不崩溃）
├── store/        Zustand：文档状态 + 界面状态
├── components/   视图层，只做渲染与事件绑定
├── export/       导出单文件 HTML（含字体内嵌）
├── assets/fonts/ 内嵌字体子集（woff2）+ OFL 许可全文
└── utils/        几何、ID、图片压缩、键盘判定
```

关键约束：**模型层不依赖 React**。同一份 `Doc` 可以脱离界面被导出器消费、被测试验证。

---

## 已知限制

- 组合支持嵌套（v3.2.0 起，Ctrl+G 编组 / Ctrl+Shift+G 解组；组内文本 / 表格可双击穿透编辑）
- 撤销历史持久化最近 8 步（localStorage，带文档指纹校验；刷新后文档一致即可继续 Ctrl+Z）
- **内嵌字体双模式**（v3.2.0 起）：默认 **GB2312 子集**（6,763 字，导出含中文 1 页约 **3.6 MB**）；导出组勾选「生僻字」后切到 **U+4E00–9FFF 全块**（20,992 字，约 **9.1 MB**）。两种档位都内嵌两个字重、零外部请求。
  重新生成：`node scripts/build-font.mjs`（默认 GB2312）或 `node scripts/build-font.mjs --full-cjk`（全块）；产物在 `src/assets/fonts/`。
- 编辑器与导出 HTML 实测过 Chromium（Edge）+ `file://`；Safari / Firefox / 移动端浏览器未实测（见文末「浏览器兼容性」）
- PPTX：图表导出为原生 c:chart（可编辑，v3.2.0 起；空数据/非法类型降级为文本摘要）；v3.6.7 起可导入第三方 PPTX 的原生图表（bar/line/pie/area/doughnut）；v3.7.0 起视频/音频按 OOXML p:video/p:audio 真嵌入（导出 + 导入）；对象带 `cNvPr@descr` 元数据，导回 APE 不丢；含 SmartArt / OLE / 复杂动画时间轴的外部 PPTX 仍只做近似或跳过
- 对象动画的时长 / 延迟已写入 PPTX `p:timing`（v3.10.2 起）；`animTrigger` 映射为 clickEffect / withEffect / afterEffect（v3.13.0 起）

---

## 第三方字体

产物里内嵌的字体是 **Noto Sans SC** 的子集，来源与许可见下（全文在
[`src/assets/fonts/OFL.txt`](src/assets/fonts/OFL.txt)）。

| 项 | 值 |
|---|---|
| 字体名 | Noto Sans SC（CSS 里的 family 名是自定义的 `"APE Embed"`，避免与用户机器上的同名旧版本混排） |
| 字重 | Regular（400）/ Bold（700），各一个 woff2 子集文件 |
| 版本 | `Version 2.004;hotconv 1.0.118;makeotfexe 2.5.65603` |
| 版权 | © 2014-2021 Adobe (http://www.adobe.com/)。"Noto" 是 Google Inc. 的商标 |
| 许可 | **SIL Open Font License 1.1**，无 Reserved Font Name（允许子集化与随产物再分发） |
| 上游来源 | <https://github.com/googlefonts/noto-cjk> · `Sans/SubsetOTF/SC/NotoSansSC-{Regular,Bold}.otf`（构建脚本实际通过 jsDelivr 镜像下载） |
| 子集脚本 | `scripts/build-font.mjs`（依赖 `subset-font`，即 harfbuzz 的 WASM 版 `hb-subset`；仅 devDependency，不参与运行时） |
| 生成物 | `src/assets/fonts/noto-sans-sc-subset-regular.woff2`（3.35 MB）/ `...-bold.woff2`（3.44 MB）—— full-CJK 版本 |

重新生成：

```bash
npm install                 # 装 subset-font
node scripts/build-font.mjs # 下载 → 子集化 → 写 src/assets/fonts/
```

`subset-font` 是**构建期工具**，只在重新生成字体时用到；导出的 HTML 里不含任何运行时代码。

---

## 许可

[MIT](LICENSE)。可自由使用、修改、商用。
内嵌字体的许可是独立的 OFL-1.1，见上。

## 浏览器兼容性

导出的单文件 HTML 在以下浏览器的实测状态（2026-12-24 复核）：

| 浏览器 | 状态 | 说明 |
|---|---|---|
| Microsoft Edge（Chromium，含当前版本） | ✅ 已实测 | 编辑器本体 + 导出的 HTML 均通过；e2e 522 条断言基于此 |
| Google Chrome | ⬜ 未实测 | 本机未安装（2026-12-24 复核：Program Files 两处均无 chrome.exe），无 winget/choco/scoop 且无法联网下载 |
| Mozilla Firefox | ⬜ 未实测 | 本机未安装（2026-12-24 复核：Program Files 两处均无 firefox.exe），同上 |
| Safari / WebKit | ⬜ 未实测 | 本机为 Windows，无 Safari / WebKit 运行环境 |

导出产物只用标准 HTML/CSS/ES2020 + 内联 SVG + 内嵌字体，不依赖 Chromium 专有 API；但跨浏览器字形与动画节奏仍需在上述浏览器上人工确认。

## 真机验收（2026-12-23 · 已确认）

- 文件 → 导出 PDF（一键）：用户在桌面壳确认正常（直接出保存对话框、PDF 内容正确）✅
- 刷新后撤销历史：4180 端口等价验证通过（编辑 → 刷新 → Ctrl+Z 回上步）；修复了指纹 bug（v3.15.1）后按钮/按键双路径 PASS ✅
- 移动端（手机浏览器）只读放映：未实测（本机无环境）；Firefox / Chrome / Safari 未实测

