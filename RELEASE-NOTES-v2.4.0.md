# APE · Absolute Presentation Editor — v2.4.0

**一个「发到哪都不变形」的演示文稿编辑器，现在有 Windows 桌面版了。**

用图形界面做演示文稿，产物是单文件 HTML / PPTX / PDF——字体随文件走，发给谁打开都一样。

## 本版本亮点

- **Windows 桌面版（Electron）**：双击 `APE.exe` 即可用，无需安装 Node、无需浏览器
- **.ape 项目文件**：原生打开 / 保存 / 另存为，作品不再困在浏览器 localStorage 里
- **PPTX 双向可编辑**：导出的 .pptx 是 PowerPoint 原生对象（文本框/形状/表格/组合），在 PPT 里能改；也能把 .pptx 导回 APE 继续编辑（round-trip 几何偏差 0.0000px）
- **修复桌面启动崩溃**：asar 内 type 冲突（CJS 主进程被当 ESM 解析）+ GPU 硬件加速不稳定 → 真机 90 秒存活实测通过

## 下载

- **APE-Windows-x64.zip（106.6 MB）**：解压后双击 `APE.exe` 即用。未签名，首次运行遇到 SmartScreen 提示请点「更多信息 → 仍要运行」

## 功能

- 六种对象：文本 / 图片 / 形状（矩形/椭圆/三角形）/ 线条 / 组合 / 表格
- 表格合并单元格（rowspan/colspan）、缩放同步列宽
- 智能吸附（边缘/中线/画布/等距）、拖拽手柄缩放
- 图片裁剪（全屏模态、比例预设）
- 撤销/重做 50 步（引用快照栈、连续输入合并）
- 模板：封面 / 要点页 / 两栏 + 5 页完整示例
- 导出：放映 HTML（双击放映）/ 静态 HTML（零 JS）/ PPTX（可编辑）/ 打印为 PDF
- 内嵌 Noto Sans SC 子集（GB2312 6763 字，400/700 两个真字重），零外部请求

## 从源码构建

```bash
npm install
npm run build       # web 版 → dist/
npm run e2e         # 57 条自动化回归
npm run build:desktop  # 桌面 → dist-desktop/ + dist-electron/
```

## 许可

MIT License。字体内嵌使用 Noto Sans SC（SIL OFL 1.1，随包附许可全文）。
## 重要说明（2026-12-18 更新）

- 桌面版已升级到 **Electron 45.8.2**（Chromium 最新），修复 Windows 11 25H2 上的启动崩溃（0xc0000005）。
- **请把 zip 解压到普通目录（例如 `C:\APE`）再运行 `APE.exe`。** 不要放在 `F:\deepseekharne-workspace` 这类带受限 ACL 的目录里——实测该目录的 ACL 会导致 Chromium 启动即崩。