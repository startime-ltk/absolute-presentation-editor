# HANDOFF-WPS3 · 竖排功能栏 + 缩放滑块 + 设计/切换/动画专属功能区

> 日期：2026-12-19
> 前置：v2.11.0（HEAD c19d6c9，e2e 335/335）
> 说明：执行体中途中断，Lead 接手完成验收与收尾。

## 一、完成的情况

| 项 | 交付 | 关键文件 |
|---|---|---|
| P1 右侧竖排功能栏 | `.ape-rail` 左侧 40px 窄条（`data-rail-funcs`）：属性 / 动画 / 切换 / 主题 / 帮助（`data-rail-func`）。点击 = 让 `.inspector` 滚到对应区块（属性回顶）；帮助 = 开快捷键一览。| 新 `src/components/RailFuncs.tsx`、`App.tsx`、`styles.css` |
| P2 状态栏缩放滑块 | footer 末尾 `<input type=range class=zoom-slider min=50 max=200 step=10>` + 百分比；`onChange → setZoom(v/100)`，与顶栏缩放同步 | `App.tsx`、`styles.css` |
| P3 设计 / 切换 / 动画 专属功能区 | `.wps-ribbon` 内 3 个新组：`data-ribbon-group="设计"`(4 主题预设: `data-design-theme`)、`"切换"`(无/淡入/滑入 `data-rb-transition`)、`"动画"`(无/淡入/上滑/缩放 `data-rb-anim`)；只在对应 activeTab 显示（默认「开始」全员隐藏） | `TopBar.tsx`、`styles.css` |
| 图标 | 新增 `IconSliders` / `IconHelp` | `icons.tsx` |

要点：
- 设计组点主题 → `setThemePreset`（走现有 action），实测 accent → #d9622b OK
- 切换组点淡入 → 轻量复制的 `setRibbonTransition`（replaceDoc + 恢复当前页），实测 `slide.transition = fade` OK
- 动画组 → `updateNode(selectedId, {anim})`（单选节点时有效）
- 竖排栏点「主题」→ inspector 滚动（页面态内容刚好铺满 scrollHeight==clientHeight，无需滚动时 scrollTop 保持 0 属正常）
- 新 data 名未复用旧的 `data-theme-preset` / `data-slide-transition` / `data-node-anim`（避免 e2e 的 `=== ['default','warm','teal','mono']` 数组断言冲突）
- 缩放滑块在 status 末尾（e2e 首个 span 仍是页数文本，不影响）
- `.ape-rail` 由 column 改为 row（`rail-funcs 40px + ape-rail-main` 200px）

## 二、验收结果

| 项 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 335 / FAIL 0** |
| `node tests/e2e/verify-shapes.mjs` | PASS 68 / FAIL 0 |
| 探测 | rail funcs 5 个、zoom slider 存在（100→150% 同步）、设计→accent 变 #d9622b、切换→fade 落盘 |
| 截图 | `temp/ape-ui-wps3-start.png`（含竖排栏+滑块）、`...-design.png`（4 主题预设）、`...-transition.png`（3 切换） |

## 三、踩坑 / 注意

- 中段前一次 900s 命令被中断（`outcome unknown`），重跑 build+e2e 得 335/335。
- 探测脚本初次用错选择器（把 `data-rb-transition` 写成 data-ribbon-transition）→ 误报 transition=null；改对后 OK。
- e2e 红线照旧：.wps-ribbon 内容不溢出（scrollW≤clientW）、[data-ape-present] right≤1440。

## 四、写作用域

改：`src/App.tsx`、`src/components/TopBar.tsx`、`src/components/icons.tsx`、`src/styles.css`；新：`src/components/RailFuncs.tsx`、`tests` 未动。
未碰：Inspector / Thumbnails / Canvas / model / store / export / electron / package.json。
