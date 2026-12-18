# HANDOFF · UI-POLISH（unslop polish mode）

> 项目：absolute-presentation-editor · 前置 v2.8.0（HEAD 15cfe02）
> 依据：`temp/ape-ui-audit.md`（审计 + 五条方向 + 功能归类）与 `TASK-UI-POLISH.md`（唯一契约）
> 方向：Product「到哪都一样」的演示文稿桌面编辑器 / Character 克制、精确、带一点暖意 / World 排版工作台（纸、墨、尺、色卡）/ Moments 中央真实排版内容 + 唯一赤陶放映主操作 / Signature 4px 网格测量感（刻度 + tabular-nums）
> 完成时间：2026-12-18

## 一、三块交付与审计项落地对照

| 审计 # | 现象 | 本次修法 | 状态 |
|---|---|---|---|
| 1 | 顶栏按钮等权、padding 压到 3px | 放映按钮改为唯一 accent 强调，打破等权；**padding 保持 3px**（红线：加大即挤掉放映，GAP1C/D/E 断言复验）。图标 + 短文案会改 DOM/按钮文案，超出写作用域 | 部分完成 |
| 2 | 分组靠细线、末尾「…」截断 | 保留 `.tb-sep` 分组；溢出菜单需新增 DOM，超出写作用域；改由 title 前缀给语义归类 | 部分完成 |
| 3 | 右栏 220px 太窄、值贴右被截断 | `.ape-rail` 220→240px；`.insp-section` 内边距统一 12px；三个 fixed 浮层（find / notes / spellcheck）right 240/236→252px 保持 12px 间隙。**改宽前已 grep 全部 e2e：无右栏宽度 / 坐标断言**，坐标读数均来自运行时 rect | 完成 |
| 4 | 右栏 7 区块等权 | `.insp-head` 28→32px / weight 500 / padding 12；`.insp-title` 颜色 ink-2→ink、weight 500、下间距 8px，层级化 | 完成 |
| 5 | 空画布死白、无引导 | 新建 `EmptyState.tsx`：内联 SVG 排版工作台俯视（米白纸卡 + 灰排版线 + 赤陶标题块 + 铅笔 + 带刻度直尺），文案「从插入文本开始」+「或拖入图片 · 按 Ctrl+N 新建」（键帽）；在 `Canvas.tsx` 的 `.canvas-page` 内、`canvas-layer` 之前挂载，`pointer-events:none`、无 `data-*`、仅 `nodes.length===0` 渲染 | 完成 |
| 6 | body 13px / line-height 1.45 中文偏挤 | line-height 1.45→1.6，字号保持 | 完成 |
| 7 | accent 只在选中态、放映无强调 | `[data-ape-present]` 成唯一赤陶主操作按钮，hover `#93391f`、active `#7d301a`（纯色，无渐变） | 完成 |
| 8 | 状态栏左挤右空 | 仅 CSS：`gap 7→8` / `padding 0 10→12`；`[data-spellcheck-btn]{margin-left:auto}` 把「检查 / 快捷键」整体右对齐，前面悬空分隔点用 `:has(+ [data-spellcheck-btn])` 收掉，**未动 App.tsx** | 完成 |
| 9 | 顶栏 title 啰嗦、无归类 | 28 处 `title` 加「文件 / 插入 / 编辑 / 视图 / 导出 / 放映」前缀；按钮显示文案、DOM 顺序、`data-*` 一律未动 | 完成 |

额外收口：`.sel-input` / `.tb-title-input` / `.find-input` / `.notes-input` 的 focus 环统一为 `0 0 0 2px rgba(168,68,42,.14)`，与既有 `.num-input` 一致（审计第 6 条 details）。

**未做（如实记录）**：审计 1 的图标化短文案、审计 2 的溢出菜单 —— 两者都要改按钮文本 / 增删 DOM，会触碰 e2e 的结构序号与 `data-*` 红线，本次 polish 不动；如后续要做，需单独评估断言影响。无生图工具（本地模型路径不存在、remote fetch failed），空状态插画按契约用内联 SVG 绘制。

## 二、验收结果

| 项 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 335 / FAIL 0** |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0** |
| 关键回归断言 | 放映按钮 `right=1336 ≤ 1440`、`scrollW=clientW=1440`（GAP1C/D/E 三处视口断言全过） |
| 截图对比 | 原图 `temp/ape-ui-original.png` → 新版 `temp/ape-ui-polished.png`（1440×900）：空画布有引导插画、放映按钮赤陶强调、右栏不再拥挤、状态栏工具入口右对齐 |

## 三、写作用域（未越界）

- `src/styles.css` —— 精确修改 + 追加空状态样式段，未整文件覆写
- `src/components/EmptyState.tsx` —— 新建
- `src/components/Canvas.tsx` —— 仅加 import + 一行挂载，指针逻辑未碰
- `src/components/TopBar.tsx` —— 仅 title 字符串
- `temp-ui-shot.mjs` —— 仅 OUT 路径改为新版截图（按任务书要求）

**未碰**：App.tsx、model/*、store/*、export/*、electron/*、package.json、tests/*、文档；无新增运行时依赖；未 commit / push。

## 四、给接手人的注意事项

1. `.tb-btn` 的 `padding: 0 3px` 是历史坑 72/74/77/78 + GAP1C/D/E 一路挤出来的， anything > 3px 都会把「放映」推出 1440；后续加顶栏按钮前先看 `verify-gap1c/d/e.mjs` 的视口断言。
2. 空状态层刻意不带 `data-*`、`pointer-events:none`，且 `nodes.length>0` 立即卸载；e2e 从空文档插入节点后不会残留遮挡，如要加交互引导必须重新评估命中测试。
3. 右栏 240px 与三个浮层 `right:252px` 是一组配套值，改其中一个要同步另一个；改宽依据是「e2e 无坐标断言 + 坐标运行时自适应」，若以后新增硬编码坐标断言需重新核对。
4. 未完成的审计 1/2（图标短文案、溢出菜单）若要推进，属于结构与文案改动，必须重跑 335 条 e2e 并复核 `clickNth('.tb-group', 0..4)` 的序号契约。
