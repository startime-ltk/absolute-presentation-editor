# HANDOFF · WPS-UI（WPS 365 风格操作页面重做）

> 日期：2026-12-18
> 前置：v2.9.0（HEAD 92a39f6，e2e 335/335）
> 依据：用户 WPS 365 截图 + `temp/wps-reference.md` + `TASK-WPS-UI.md`

## 一、做了什么

把顶栏从「深色工具条 + 平铺文字按钮」改成 **WPS 365 风格浅色三层 Ribbon**：

| 层 | 内容 |
|---|---|
| **文档标签栏** `.wps-tabbar` | 汉堡菜单 + 文档标签（文档图标 + 文件名可点击改名 + ×）+ 「+」新建 |
| **菜单标签行** `.wps-menubar` | 开始 · 插入 · 设计 · 切换 · 动画 · 放映 · 审阅 · 视图（当前「开始」赤陶红文字 + 下划线） |
| **Ribbon 功能区** `.wps-ribbon` | 原有全部按钮（顺序/data-* 原样保留）+ 每个按钮加内联 SVG 图标（图标在上/文字在下）+ 组名小灰字（文件/插入/撤销/编辑/视图/缩放/导出） |

其它：
- **配色**：`--bar` 等变量从深色改为浅色（#f3f3f3 / #fff / #d9d9d9 / #262626 / #6b6b6b），赤陶 #a8442a 保持 accent
- **图标**：新建 `src/components/icons.tsx`（28 个内联 SVG，24×24 viewBox，stroke 1.5，currentColor，零依赖）
- **文档标签**：文件名点击可改（beginTitleEdit），右上角重复的 `.tb-title` 用 CSS 隐藏
- **左栏**：已有「缩略图 | 大纲」tab 保留

## 二、验收

| 项 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 335 / FAIL 0** |
| `node tests/e2e/verify-shapes.mjs` | PASS 68 / FAIL 0 |
| 截图 | `temp/ape-ui-wps.png`（1440×900） |

## 三、踩过的坑（重要）

1. **图标把 Ribbon 撑爆**：图标+文字横排后 ribbonScrollW 1899（> 1440），放映按钮 right=1796 被挤出 → 一票 e2e 挂（GAP3 全组 + 视口断言）。
   修法：改成 WPS 的**图标在上、文字在下**竖排（`flex-direction: column`，height 40，font 10px，padding 0 4px）→ presentRight 1240、ribbonScrollW=1440。**竖排比横排更省宽**。
2. **`.wps-ribbon` 必须 `overflow: hidden` 且内容不溢出**：e2e 查 `.ape-topbar` 的 scrollWidth ≤ clientWidth。
3. 顶栏总高从 44 → 118（32 标签栏 + 28 菜单行 + 58 ribbon）；e2e 全是动态 rect，无固定 y 断言，安全。
4. `.tb-btn` 的 `.tb-btn` / `.tb-btn--on` 类名与 `data-*` 全部保留；`.tb-group` 在 `.ape-topbar` 内的顺序不变（insert 组仍是第 1 个 `.tb-group`、按钮 0 文本 / 1 图形 / 2 线条 / 3 图片 / 4 表格 结构序号不变）。

## 四、边界

- 改：`src/components/TopBar.tsx`、`src/styles.css`、新 `src/components/icons.tsx`
- 未碰：model/*、store/*、export/*、electron/*、package.json、tests/*、Canvas、Inspector
- 未 commit/push（Lead 汇总提交）
