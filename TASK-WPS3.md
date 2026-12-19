# 任务书 · WPS3：竖排功能栏 + 缩放滑块 + 设计/切换/动画功能区

> 签发：Lead
> 日期：2026-12-19
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.11.0（HEAD c19d6c9，e2e 335/335）

---

## 0. 目标（用户点名的三项）

1. **右侧竖排功能图标栏**（WPS 右侧那窄条：动画/切换/美化/主题/帮助/批注）
2. **底部状态栏缩放滑块**（WPS 右下角那个）
3. **「设计」「切换」「动画」菜单标签有专属功能区**（不混在旧组里）

## 1. 硬约束（e2e 335 一条都不能挂）

- 复用 v2.10/v2.11 已建立的机制：
  - 菜单标签行已是 `activeTab` state + `.wps-ribbon[data-active-tab]` CSS 显隐
  - 「开始」= 全部组显示（默认）；非开始标签隐藏非映射组
- **数据-* 全保留**：`data-slide-transition`、`data-node-anim`、`data-theme-preset`、`data-word-count`、`data-spellcheck-btn`、`data-shortcut-help-btn` 等一律不动
- 右栏 Inspector 结构不动：`.ape-rail` 可以加内容，但 **Inspector 内部 data-* 不能改**
- 顶部常用按钮（插入/撤销/导出…）必须仍在 DOM 且可见（e2e 默认「开始」态点击它们）
- 不许碰 model/*、store/*、export/*、electron/*、package.json、tests/*
- 不许 commit/push

## 2. 实现方案

### P1. 右侧竖排功能栏（App.tsx + styles.css + 新组件）
- 在 `.ape-rail` 的**左边**加一条 40px 竖排栏（`.rail-funcs`），包含：属性 / 动画 / 切换 / 主题 / 帮助（图标在上、文字在下，竖向排）
- 点击后**切换右侧属性面板的显示区域**（或滚动到对应 Inspector 区块）：
  - 属性 → 滚动到 Inspector 顶部（选中对象时）
  - 主题 → 滚动到「主题色板」
  - 切换 → 滚动到「切换效果」
  - 动画 → 滚动到「进场动画」
  - 帮助 → 打开快捷键一览（复用 `data-shortcut-help-btn` 的 state）
- 实现方式：**面板滚动**（`document.querySelector('.ape-rail')` 滚动到对应区块），最稳妥、零数据改动
- 当前选中项高亮（赤陶下划线或背景）
- 图标：复用 `src/components/icons.tsx`（IconPresent 动画、IconLayout 切换、IconShapes 主题…需要时可加 1-2 个新图标）
- **注意**：`.ape-rail` 现有宽度 240px；竖排栏占 40px，Inspector 内容缩到余下 200px。若太挤，竖排栏可以做成浮层/窄条时只显图标（40px 图标+文字竖排可以，参考 WPS 60px）

### P2. 状态栏缩放滑块（App.tsx + styles.css）
- 状态栏右下加 `<input type="range" class="zoom-slider" min="50" max="200" step="10" value={Math.round(zoom*100)}>` + 百分比
- 联动 `useUiStore.setZoom`（现有 action）
- e2e 只查 `[data-word-count]` / `[data-spellcheck-btn]` / `[data-shortcut-help-btn]` 的存在和第一个 span 文本——**滑块加在状态栏末尾**，不碰这些

### P3. 设计 / 切换 / 动画 专属功能区（TopBar.tsx + styles.css）
- 在 `.wps-ribbon` 里加**三个新组**（隐藏的 data-ribbon-group，默认 display:none，只在对应标签时显示）：
  - `data-ribbon-group="设计"`：主题（4 套预设按钮，直接调`setThemePreset`？不行——TopBar 不订阅 doc.theme。用 `useDocStore.getState()` 读/写，按钮标 `data-theme-preset="warm"` 会与 Inspector 重复 → **e2e 会数到 8 个 data-theme-preset，GAP2B-14 断言是 `=== ['default','warm','teal','mono']`（数组相等，不是数量）** → 安全。但仍建议**只加视觉按钮 + 点击调 action**，不加 data-theme-preset 属性（用别的 data 名 `data-design-theme`）
  - `data-ribbon-group="切换"`：三个切换效果按钮（无/淡入/滑入），点击 `setSlideTransition` 逻辑——但该函数在 Inspector 内部。**在 TopBar 里复制一份轻量实现**（replaceDoc 或直接改 slide.transition），不碰 Inspector
  - `data-ribbon-group="动画"`：四个进场动画按钮（无/fadeIn/slideUp/zoomIn），作用于选中节点
- 新组默认隐藏：
  ```css
  .wps-ribbon > [data-ribbon-group='设计'],
  .wps-ribbon > [data-ribbon-group='切换'],
  .wps-ribbon > [data-ribbon-group='动画'] { display: none; }
  .wps-ribbon[data-active-tab='设计'] > [data-ribbon-group='设计'] { display: flex; }
  .wps-ribbon[data-active-tab='切换'] > [data-ribbon-group='切换'] { display: flex; }
  .wps-ribbon[data-active-tab='动画'] > [data-ribbon-group='动画'] { display: flex; }
  ```
  并把原有映射改为：`设计` 只显示设计组，`切换` 只显示切换组，`动画` 只显示动画组（替换现有 CSS 规则里的 设计→版式、切换→视图、动画→视图 映射）
- 新组里的按钮**不参与任何现有 e2e 断言**（用新的 data 名）

---

## 3. 验收

- `npm run typecheck` exit 0
- `npm run build:desktop` exit 0
- `npm run e2e` **335/335**
- `node tests/e2e/verify-shapes.mjs` 68/68
- 截图：默认开始态（含右栏竖排 + 状态滑块）、设计标签态（显示主题组）、切换标签态

---

## 4. 写作用域

**允许写**：`src/App.tsx`、`src/components/TopBar.tsx`、`src/components/icons.tsx`（加图标）、`src/styles.css`、新建 `src/components/RailFuncs.tsx`（竖排栏组件）
**不许碰**：`src/components/Inspector.tsx`、`src/components/Thumbnails.tsx`、`src/components/Canvas.tsx`、model/*、store/*、export/*、electron/*、package.json、tests/*

---

## 5. 交付

写 `HANDOFF-WPS3.md`（四节），聊天回「已写入 HANDOFF-WPS3.md」+ e2e 数字 + 截图路径。