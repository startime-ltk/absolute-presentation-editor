# 任务书 · WPS-UI：操作页面按 WPS 截图重做（基本一致）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.9.0 已发（HEAD 92a39f6，e2e 335/335）
> 用户原话：「不够像，我要基本一致，继续参考我给你的截图，改」
> 参考截图：WPS 365 界面（1920×1080，深蓝封面页 + 浅色界面）

---

## 0. 目标：从「深色工具条 + 平铺文字按钮」改成 **WPS 365 风格的浅色 Ribbon 界面**

### WPS 截图的关键结构（照这个做）
1. **顶部文档标签栏**（浅灰底）：文档图标 + 文件名（如「生涯发展展示_李图康.pptx」）+ 关闭 × + 新建「+」；右上角有分享等
2. **菜单标签行**：文件（汉堡）· 开始 · 插入 · 设计 · 切换 · 动画 · 放映 · 审阅 · 视图 · 工具…（当前选中「开始」为赤陶红文字 + 下划线）
3. **Ribbon 功能区**（浅白底，高约 76-96px）：当前菜单的功能按组平铺，**每个按钮 = 上图标（约 20-24px）+ 下文字（11-12px）**；组之间竖线分隔，组名在底部（小灰字）
   - 「开始」组：粘贴 / 剪切 / 复制 · 新建幻灯片 · 版式 · 重置 · 节 · 字体（加粗/斜体/下划线/字号/颜色）· 段落（对齐/项目符号）· 绘图（形状/图片/文本框）· 编辑（查找/替换）
4. **左侧栏**：顶部「大纲 | 幻灯片」两个 tab（选中赤陶红下划线），缩略图带页码 + 选中赤陶红框，底部「+」
5. **右侧竖排功能栏**（很窄，约 40px）：动画 / 切换 / 美化 / 主题 / 帮助 / 批注——**图标在上、文字在下竖排**
6. **底部状态栏**（浅灰底）：幻灯片 1/17 · Office Theme · 备注区 · 右侧：智能美化/备注/批注/视图切换/缩放滑块+百分比
7. **配色**：界面全部浅色（白/浅灰），强调色赤陶红（#a8442a 系）用于选中/下划线/主按钮；无深色工具条

---

## 1. 硬约束（e2e 335 条一条都不能挂）

- **所有 data-* 属性必须保留在 DOM 里**（e2e 用它们定位）。列一下关键的：
  - 顶栏：`data-ape-open/save/save-as/new`、`data-shape-trigger`、`data-insert-chart`、`data-insert-smartart`、`data-insert-media`、`data-layout-trigger`、`data-ape-undo/redo`、`data-format-painter`、`data-toggle-grid`、`data-toggle-ruler`、`data-find`、`data-toggle-notes`、`data-export/export-static/export-pptx/import-pptx`、`data-print-open`、`data-ape-present`、`data-ape-json`
  - 状态栏：`data-word-count`、`data-spellcheck-btn`、`data-shortcut-help-btn`
  - 左栏：`data-thumb-index`、`data-section-header`、`data-thumbs-view`（缩略图/大纲 tab）
  - 右栏：`data-align*`、`data-layer-*`、`data-theme-preset`、`data-master-*`、`data-slide-transition`、`data-chart-*`、`data-media-*` 等
- **顶栏 `.tb-group` 序号契约**：`groups.mjs` 用 `clickNth('.ape-topbar .tb-group', 0..4)` 找插入按钮（0 文本 1 图形 2 线条 3 图片 4 表格）。所以：
  - 第 1 个 `.tb-group`（`[data-desktop-only]` 那个）必须存在且在 DOM 最前（web 版没有它 → 但 e2e 跑的是 desktop build，所以它在）
  - 第 2 个 `.tb-group` 必须包含插入按钮（文本/图形/线条/图片/表格/形状/图表/关系图/媒体/版式），顺序不变
- **`.tb-zoom` 必须保留**（e2e `clickNth('.tb-zoom', 2)` 找放大按钮）
- **`[data-ape-present]` 必须可见且在 1440 视口内**（right ≤ 1440，bottom ≤ vh）——GAP1C/D/E 三条断言
- **`[data-format-painter]` 必须带 `.tb-btn--on` 类**（GAP2 e2e 检查 `[data-format-painter].tb-btn--on`）——即：**保留 `.tb-btn` 类名体系**（可以加新类，但 `.tb-btn` / `.tb-btn--on` 不能丢）
- **`.ape-topbar` 必须保留**（e2e 查 `.ape-topbar` 的 scrollWidth/clientWidth）
- **`.ape-status` 必须保留**，`data-word-count` / `data-spellcheck-btn` / `data-shortcut-help-btn` 在里面
- **`.tb-sep`** 可留可改样式
- 其余 e2e 依赖的类名：`.insp-btn-grid`、`.insp-btn-grid--2`、`.tb-zoom`、`.ape-status`、`.ape-thumb` 相关
- 不许改 `tests/e2e/*`（除非为了适配非结构性改动，且需说明）
- 不许加运行时依赖；核心承诺「同一文件任何环境一致」不变
- 不许 commit/push

---

## 2. 实现建议（可自行调整，但结果要像 WPS）

### 2.1 顶栏改造（TopBar.tsx）
- 把 `<header className="ape-topbar">` 改成 WPS 风格的三层：
  ```
  <header className="ape-topbar wps-topbar">
    <div className="wps-tabbar">  ← 文档标签栏：文档图标 + 标题（可编辑，保留 tb-title 行为）+ ×
    <div className="wps-menubar">  ← 菜单标签：文件 开始 插入 设计 切换 放映 视图 工具（当前「开始」赤陶下划线）
    <div className="wps-ribbon">   ← Ribbon：现有按钮全部保留，改成图标在上/文字在下（或图标+文字）
       ... 原有 .tb-group 结构不变（DOM 顺序与 data-* 保留）...
  ```
  ⚠️ 关键：**原有 `.tb-group` 必须原样保留在 `.wps-ribbon` 内**，顺序不变，data-* 不变。可以在 `.wps-ribbon` 里给每组加 `<span className="wps-ribbon-group">` 包裹（但 `.tb-group` 仍是 `.ape-topbar .tb-group` 可查到的）。
  ⚠️ 加菜单标签行后**高度变大**，`[data-ape-present]` 的 `bottom` 会变——但断言只要求 `bottom <= vh`，高度增加没问题。
  ⚠️ **宽度**：Ribbon 按钮多了图标+文字上下排，可能更宽 → 必须保证 `.ape-topbar` 的 `scrollWidth <= clientWidth`（GAP1E 断言）以及放映按钮 right ≤ 1440。用紧凑样式（图标 18px + 文字 10-11px，padding 4-6px），必要时把 Ribbon 做成 `overflow-x: auto`（但 e2e 查 scrollW，所以**不要**让它溢出）。
  
- 图标：**用内联 SVG（18-20px，stroke 1.5，currentColor）**，不用外部图标库。写一个 `src/components/icons.tsx` 放 20 个左右的简单线性图标（文本 T / 图形 □ / 线条 ／ / 图片 ▣ / 表格 ▦ / 形状 ◇ / 图表 ▤ / 关系图 ⊞ / 媒体 ▶ / 版式 ▭ / 撤销 ↶ / 重做 ↷ / 格式刷 / 网格 / 标尺 / 查找 / 备注 / 导出 / 放映 / JSON / 保存 / 打开 / 打印 / 导入）。简单路径即可，不用精细。

### 2.2 左栏（Thumbnails.tsx）
- 已有「缩略图 | 大纲」tab（v2.9 加的，data-thumbs-view）→ 改成 WPS 风：选中赤陶红文字 + 下划线
- 缩略图选中框用赤陶红（已有 .thumb-frame--on 用 accent）
- 底部「+」改成 WPS 风格（已有 .thumbs-add）

### 2.3 右栏（Inspector）→ WPS 右侧竖排功能栏？
- ⚠️ **这个改动风险大**：Inspector 的所有 data-* 都在右栏里，e2e 大量断言。**不要**把 Inspector 改成 WPS 的窄图标栏。
- 可行做法：保持 Inspector 现有宽面板，但在**最右侧加一条窄的竖排图标栏**（约 40px）作为「面板切换」——例如：属性 / 图层 / 主题 / 帮助。**或者不做**（保守）。
- 建议：**先做顶栏 + 左栏 + 状态栏的 WPS 化**，右栏保持不动（风险最低、收益最大）。

### 2.4 状态栏（App.tsx）
- 已有：页数 · 尺寸 · 缩放 · 字数 · 检查 · 快捷键（右侧）
- WPS 风：左侧「幻灯片 1/17」+ 主题名（用 doc.theme 的 accent 色当小色块？），右侧保持现状
- ⚠️ e2e `document.querySelector('.ape-status span').textContent` 拿第一个 span → 保持第一个 span 是页数文本

### 2.5 全局配色（styles.css）
- 把 `--bar` / `--bar-2` / `--bar-3` / `--bar-ink` 从深色（#23211f 系）改成**浅色 WPS 风**：
  - `--bar`: #f3f3f3（浅灰顶栏底）
  - `--bar-2`: #ffffff（按钮底）
  - `--bar-3`: #d9d9d9（边框）
  - `--bar-ink`: #262626（文字）
  - `--bar-ink-2`: #6b6b6b
- ⚠️ 这是全局变量，改完所有用 `var(--bar*)` 的样式都变——**要检查 `.ape-topbar` 里的 hover/active/disabled/`.tb-btn--on`/`[data-ape-present]` 等是否有硬编码深色**（如 `background: #3d3936`），一并改成浅色系。
- 主 accent 保持赤陶 #a8442a（WPS 封面就是赤陶红竖条）。

---

## 3. 验收标准

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` **PASS 335 / FAIL 0**（红线）
- `node tests/e2e/verify-shapes.mjs` 68/68
- 截图：改完用 headless 截图（可参考项目根曾用的 temp-ui-shot.mjs 写法，或自己写一次性脚本）确认：
  - 顶栏浅色 WPS 风、有文档标签 + 菜单标签 + 图标 Ribbon
  - 放映按钮在视口内
  - 整体看起来像 WPS 365 而不是深色工具条

---

## 4. 写作用域

**允许写：** `src/components/TopBar.tsx`、`src/components/icons.tsx`（新）、`src/components/Thumbnails.tsx`、`src/styles.css`、`src/App.tsx`（状态栏小改）、`src/components/TopBarTemplates.tsx`（如果图标化需要）
**不许碰：** model/*、store/*、export/*、electron/*、package.json、tests/*（除必要适配）、Canvas.tsx、Inspector.tsx、其他组件

---

## 5. 交付

写 `HANDOFF-WPS-UI.md`（四节），聊天回「已写入 HANDOFF-WPS-UI.md」+ e2e 数字 + 截图路径。

开始。
