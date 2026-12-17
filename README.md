# APE · Absolute Presentation Editor

用图形界面做演示文稿，**产物是 HTML**——发到哪都不会变形。

---

## 这是什么

一个网页版的演示文稿编辑器：左侧缩略图、中间画布、右侧属性面板，操作习惯接近 PowerPoint。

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

完整规格见 [docs/项目方案.md](docs/项目方案.md)。

---

## 当前进度（v2.2 · 功能项与技术债均已清空）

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
| S15 | 自动化回归：
pm run e2e（57 条断言，零依赖） | 完成 |
| v2.2 | bugfix：导出失败提示说人话、e2e 不再误杀用户服务 | 完成 |

**v2.2 稳定版：功能闭环、字体随文件走、有自动化回归。**

版本历史见 [CHANGELOG.md](CHANGELOG.md)。 详细进度与踩坑记录见 [PROGRESS.md](PROGRESS.md)。

### 导出的文件有多大

| 内容 | 体积 |
|---|---|
| 纯形状 / 图片页（无文本） | 几十 KB（不嵌字体） |
| 含中文文本的 1 页 | **约 3.6 MB**（两个字重的子集字体以 base64 内嵌） |

字体**不参与 app 打包**：编辑器首屏只加载 ~225 KB JS，字体在你点「导出」的那一刻才 `fetch`
（Network 面板能看到 2 个 `.woff2` 请求）。

---

## 桌面版

Windows 桌面版对标 WPS 形态：下载一个 `.exe` → 双击安装 → Start 菜单有图标 → 双击图标打开 APE 编辑器。
`npm run dist:win` 后在 `release/` 找到两个产物（文件名以实际构建为准）：

- **`APE - Absolute Presentation Editor-0.0.0-x64.exe`**（安装版，约 81 MB）：双击安装，可选安装目录，创建桌面 + Start 菜单快捷方式。
- **`APE - Absolute Presentation Editor-0.0.0-x64-portable.exe`**（免安装版，约 75 MB）：双击即用，无需安装、无需 Node、无需浏览器。

在真实 Windows 桌面上：双击安装版完成安装 → 双击桌面图标打开编辑器 → 可用 `npm run verify:desktop` 补验窗口、菜单、`.ape` 项目文件读写。
本仓库的自动化会话无法启动 GUI 窗口（见 `HANDOFF-DESKTOP1.md` / `HANDOFF-DESKTOP2.md`），真机双击安装 / 打开窗口需用户完成。

> 当前使用 Electron 默认图标，正式发布前需替换为 APE 品牌图标（`build/installer.ico`）。

## 产物样本

不想装环境就想看效果？直接打开 [samples/demo.html](samples/demo.html)（放映版）或
[samples/demo-static.html](samples/demo-static.html)（静态版）。

两份都是真实导出的 5 页示例，字体内嵌、零外部请求、`file://` 双击可用。详见 [samples/README.md](samples/README.md)。
## 跑起来

```bash
npm install
npm run dev
```

浏览器打开 `http://localhost:5173`。

Windows 下也可以直接双击项目根目录的 `启动.bat`。

其他命令：

```bash
npm run typecheck   # tsc --noEmit
npm run build       # 类型检查 + 打包到 dist/
npm run preview     # 预览打包产物
npm run e2e         # 一条命令跑完整自动化回归（见下）
node scripts/build-font.mjs   # 重新生成内嵌字体子集（需要联网，见「第三方字体」）
```

---

## 自动化回归

一条命令跑完所有核心回归：

```bash
npm run e2e
```

它会自动完成：`vite build` → 起 `vite preview:4173` → 起**全新 profile** 的 headless Edge
（profile 放系统临时目录，不污染项目）→ 跑 G1—G7 共 **57 条断言** → 清理浏览器与 preview 进程。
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

- 组合只支持单层，不能嵌套，不能双击进组内
- 缩放手柄只画不可拖，改尺寸走属性面板
- 撤销历史不持久化，刷新即清空
- **内嵌字体的汉字覆盖是 GB2312（6,763 字）+ 基本拉丁 + 拉丁补充 + 通用标点 + CJK 标点 + 全角字符**。
  GB2312 以外的生僻字（含 GB18030 扩展区、繁体专有字）会回退到系统字体，那部分字仍然可能因机器不同而变宽。
  要收满 U+4E00-9FFF 整块：`node scripts/build-font.mjs --full-cjk`，代价是产物约 8.8 MB（超出单页 6 MB 预算）
- 只实测过 Chromium（Edge）+ `file://`；Safari / Firefox 未实测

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
| 生成物 | `src/assets/fonts/noto-sans-sc-subset-regular.woff2`（1.34 MB）/ `...-bold.woff2`（1.39 MB） |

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
