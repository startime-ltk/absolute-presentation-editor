# HANDOVER · 接手指南

> 最后更新：2026-12-16
> 用途：**新会话开场只读这一份 + 两个文件，就能接着干。**
> 仓库：https://github.com/startime-ltk/absolute-presentation-editor

---

## 一句话现状

APE（Absolute Presentation Editor）已到 **v1.1**：六种对象可编辑、撤销重做、导出单文件 HTML（内嵌字体）。

**产物链已闭环**：做 → 导出 3.64MB 单文件 → 双击放映 → 换机器不变形。

---

## 新会话开场，按这个顺序读

| 顺序 | 文件 | 读它干什么 |
|---|---|---|
| 1 | `README.md` | 项目是什么、六条核心设计、怎么跑 |
| 2 | `PROGRESS.md` | 当前能力清单 + **已踩过的 6 个坑**（必须读，否则会重踩） |
| 3 | `BACKLOG.md` | 剩下什么没做、按什么顺序做 |

需要细节时再按轮次查 `HANDOFF-*.md`（每份都含「我做的假设」表，能看出当时的取舍）。

---

## 三条不能破的铁律

### 1. `src/model/types.ts` 是冻结契约

**一个字符都不许改。** 它和 `docs/项目方案.md` 第 6.2 节逐字一致，每次验收都会比对。

要改字段 = 规格变更，必须停下来问，不能自行决定。

### 2. `pointerdown` 里不许立即 `setPointerCapture`

会把浏览器的 `dblclick` 重定向到捕获元素，节点收不到 → 双击进不了编辑。

正确做法见 `PROGRESS.md` 坑 1、坑 2：**懒捕获**（移动超 3px 才捕获）+ **自己判定双击**（350ms 内同节点两次按下）。

### 3. 导出必须复用 `NodeView` 的样式函数

`textBoxStyle` / `resolveColor` / `valignToFlex` / `alignToFlex` 是唯一排版来源。导出器另写一套 = 必然漂移 = 回到"PPT 换机器就变形"的老路。

---

## 下一轮做什么（已排序）

| 优先级 | 任务 | 成本 | 理由 |
|---|---|---|---|
| **1** | **保存 / 打开项目文件**（`.ape.json`） | 1 天 | **现在作品只活在一个浏览器的 localStorage 里，清缓存就没了。** 导出的 HTML 不能回头编辑，这是真空缺 |
| 2 | 多页排序（缩略图拖拽） | 1—2 天 | 能加能删就是不能调顺序，很别扭 |
| 3 | 改文档标题 | 半天 | 现在每次导出都叫「未命名演示文稿」 |
| 4 | 表格合并单元格 | 5—8 天 | 简历必需。**但动它之前先拆 `Inspector.tsx`（已 655 行）** |
| 5 | UI 小毛病打包修（5 条） | 半天 | 见 `BACKLOG.md` 第一节 |

另外 5 条功能缺口、6 条技术债、7 条 v2 候选都在 `BACKLOG.md`。

---

## 工作方式（已验证有效，照做）

```
Lead（验收+分发） → 写任务书 TASK-X.md → 开执行体 → 它交付 HANDOFF-X.md → Lead 验 → 通过则 commit+push
```

### 分工

| 角色 | 用什么 | 为什么 |
|---|---|---|
| 契约 / 复杂推理 | `claude-opus-4-6` | 输出克制、守契约 |
| 实现 | `auto/deepseek-v4-pro`（Magpie） | 384K 输出，能一次写完一个模块 |
| 审查 | `gpt-5.4` | 跨厂，避免共同盲区 |

> Marvis 网关全系单次输出封顶 32K，写大模块会分很多轮、接口易漂。**写代码去 Magpie，做判断去 Marvis。**

### 任务书里必须有的

1. **文件边界**（只许改哪些、绝对不许动哪些）
2. **可执行的验收标准**（写动作，不写形容词）
3. **交付格式**（写 `HANDOFF-X.md`，**不要贴文件全文**）
4. **失败要报告，不许假装成功**

---

## 环境事实

```bash
cd F:\deepseekharne-workspace\absolute-presentation-editor
npm install        # 已装过
npm run dev        # → http://localhost:5173
```

- Windows 下双击 `启动.bat` 也行。**那个黑窗口不能关**，关了服务就停
- 别双击 `index.html`，ES module 在 `file://` 下会被拦，白屏
- **没有 Python / fonttools**，字体子集化走 Node + `subset-font`（见 `scripts/build-font.mjs`）
- Windows 上没有 `grep`，用 `findstr` 或 `Select-String`
- 开发服务器会自己挂掉，重开即可

---

## 验收怎么做（Lead 用过的有效手段）

不要只信执行体的自检报告，独立验：

1. **静态**：`tsc --noEmit`、`vite build`、`types.ts` 逐字比对、依赖是否新增、禁令扫描
2. **行为**：headless Edge + CDP **真实鼠标键盘事件**（不是 `dispatchEvent`，那会绕过 pointer capture，测不出真 bug）
3. **视觉**：`Page.captureScreenshot` 截图肉眼确认
4. **导出链**：**必须用 `file://` 打开**，用 `localhost` 验会掩盖内联问题

### 两个已经踩过的测试陷阱

- **清 localStorage 有竞态**：200ms 防抖定时器会把旧文档写回去。用全新 `--user-data-dir` 最省事
- **中文不能用字宽判断粗体**：CJK advance 固定 1em，400 和 700 宽度必然相同。要用拉丁文比较

---

## 关键数字（回答"现在到什么程度"）

| 项 | 值 |
|---|---|
| 源码 | 约 7,200 行（19 个文件 + 导出模块 4 个） |
| app bundle | 225 KB / gzip 72 KB |
| 导出产物 | 3.64 MB（含内嵌字体 2.73MB） |
| 撤销 | 50 步，连续输入合并 |
| 字体子集 | GB2312 6763 字 + 拉丁 + 标点，Regular + Bold 两个真字重 |
