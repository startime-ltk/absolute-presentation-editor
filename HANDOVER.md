# HANDOVER · 接手指南

> 最后更新：2026-12-17（**v2.2.0 稳定版**）
> 用途：**新会话开场只读这一份，就知道项目到哪了、该怎么接着干。**
> 仓库：https://github.com/startime-ltk/absolute-presentation-editor
> 正式版本：tag `v2.2.0`

---

## 一句话现状

APE（Absolute Presentation Editor）已到 **v2.2.0 稳定版**。

**功能项和技术债全部清空。** 六种对象可编辑、撤销重做、吸附对齐、图片裁剪、表格合并、模板齐全；产物有三种形态：放映 HTML、静态 HTML、PDF（走浏览器打印）。字体内嵌，`file://` 双击可用，零外部请求。

**产物链闭环**：做 → 导出 3.8MB 单文件 → 任何人双击 → 字体跟着走 → 不变形。
**工程闭环**：`npm run e2e` 一条命令 57 条断言，零依赖，失败 exit 非 0。

---

## 新会话开场，按这个顺序读

| 顺序 | 文件 | 读它干什么 |
|---|---|---|
| 1 | `README.md` | 项目是什么、核心设计、怎么跑、产物样本入口 |
| 2 | `BACKLOG.md` | **v2 候选**有哪些、有意偏离规格的记录 |
| 3 | `CHANGELOG.md` | 每个版本做了什么 |
| 4 | `PROGRESS.md` | 能力清单 + **53 个已踩过的坑**（动手前必读相关坑） |

需要细节时再按轮次查 `HANDOFF-*.md`（每份都含「我做的假设」表，能看出当时的取舍）。
**不要重读全部 HANDOFF**——那样一个回合会烧掉十万 token 而只有 5% 有用。

---

## 三条不能破的铁律

### 1. `src/model/types.ts` 是冻结契约

**一个字符都不许改。** 它和 `docs/项目方案.md` 第 6.2 节逐字一致，每次验收都会比对。
要改字段 = 规格变更，必须停下来问，不能自行决定。

### 2. `pointerdown` 里不许立即 `setPointerCapture`

会把浏览器的 `dblclick` 重定向到捕获元素 → 双击进不了编辑。
正确做法：**懒捕获**（移动超 3px 才捕获）+ **自己判双击**（350ms 内同节点两次按下）。
见 `PROGRESS.md` 坑 1、2、28。

### 3. 导出必须复用 `NodeView` 的样式函数

`textBoxStyle` / `resolveColor` / `valignToFlex` / `alignToFlex` 是唯一排版来源。
导出器另写一套 = 必然漂移 = 回到"PPT 换机器就变形"的老路。
静态版导出（`renderStaticHTML`）也必须复用 `renderSlide` 等现有渲染，只换外壳。

---

## 下一轮可能做什么

**功能项已清空。** 剩下的是 v2 候选，全部**必须由真实使用反馈驱动，不主动开工**：

| 候选 | 成本 | 风险 |
|---|---|---|
| 图表 | 大 | 自绘是子系统；接第三方库则受制于别人的渲染，与"一致性"目标有张力 |
| 音视频 | 中 | 内嵌会让产物体积失控（30 秒视频 20—40MB） |
| 母版 / 版式 | 大 | PPT 复杂度的主要来源，明确推迟 |
| 复用块 | 中 | 引入引用关系，撤销/复制/删除全变复杂 |
| 多人协作 | 极大 | CRDT，那是另一个项目 |
| 暗色模式 / 网格标尺 | 小 | 优先级低 |

**用户最近的实际反馈**：全部功能可用，无阻塞问题。所以下一轮从哪里开始，等用户说。

---

## 工作方式（已验证有效，照做）

```
Lead（只分发+验收，不直接写产品代码） → 写 TASK-X.md → 开执行体 → 它交付 HANDOFF-X.md → Lead 独立验 → 通过则 commit+push
```

### 分工经验（重要）

- **user 明确要求**：Lead 只负责验收和分发，**不许直接改产品代码**
- teammate 通道存在连续空转失败的前科（s7-polish / s10-print / 最后一次 s8-merge 都 failed 且零改动）。
  连续两次空转就换 `subagent`（独立上下文），任务书里写全契约，不依赖对话历史
- 任务书里**必须写写作用域互斥**（两个并行执行体绝不能改同一个文件）。S14 拆 A/BC 两份就是这么做的
- 契约 / 复杂推理用判断力强的模型；实现用输出容量大的模型；审查跨厂避免共同盲区

### 任务书里必须有的

1. **开工必读**（指到具体文件 + 具体坑编号）
2. **文件边界**（只许改哪些、绝对不许动哪些）
3. **可执行的验收标准**（写动作，不写形容词）
4. **交付格式**（写 `HANDOFF-X.md`，**不要贴文件全文**）
5. **失败要报告，不许假装成功**

### 执行体纪律

- 不许自行 `git commit` / `push`（统一由 Lead 提交）。有过执行体越界提交的前科
- 不许加依赖，不许改 `types.ts`
- 验证脚本用 `data-*` / class 定位元素，**绝不用按钮文案**（文案改过三次，Lead 因此误判过三次）

---

## 环境事实

```bash
cd F:\deepseekharne-workspace\absolute-presentation-editor
npm install        # 已装过
npm run build      # tsc --noEmit && vite build
npm run preview    # → http://localhost:4173   ← 用户常驻服务用这个端口
npm run e2e        # 57 条自动化回归（自己用 4174，不碰 4173）
```

- Windows 双击 `启动.bat` 也行，它走 build + preview，**端口 4173**，那个黑窗口不能关
- **不要双击 `index.html`**，ES module 在 `file://` 下会被拦，白屏
- **不要用 `npm run dev`** —— 文件监听在本项目反复导致服务崩溃。一律 build + preview
- **没有 Python / fonttools**，字体子集化走 Node + `subset-font`（`scripts/build-font.mjs`）
- `npm run e2e` 改绑 4174 后，**与用户 4173 服务共存**，跑完不会杀它（v2.2 修好的）

---

## 验收怎么做（Lead 用过的有效手段）

不要只信执行体的自检报告，独立验：

1. **静态**：`tsc --noEmit`、`vite build`、`types.ts` 逐字比对、依赖是否新增、`git diff --name-only HEAD -- src/`（越界检查）
2. **行为**：headless Edge + CDP **真实鼠标键盘事件**（不是 `dispatchEvent`，那会绕过 pointer capture，测不出真 bug）
3. **视觉**：`Page.captureScreenshot` 截图肉眼确认
4. **导出链**：**必须用 `file://` 打开**，用 `localhost` 验会掩盖内联问题
5. **回归**：`npm run e2e` 57 条（这是最省事的一道闸）

### 已经踩过的测试陷阱（动手前扫一眼 PROGRESS 的 53 个坑）

- **清 localStorage 有竞态**：200ms 防抖会把旧文档写回。唯一可靠方式是 **`beforeunload` 钩子**里 `localStorage.setItem(..., JSON.stringify(doc))` 再 reload（见 `tests/e2e/cdp.mjs` 的 `loadDoc`）
- **Edge 会弹 `edge://sync-confirmation-dialog/` 抢标签**：选 target 必须按 URL 含端口过滤，不能 `find(type==='page')`
- **中文不能用字宽判断粗体**：CJK advance 固定 1em，400 和 700 宽度必然相同。用拉丁文比较
- **选中环是子节点上的 `outline: Npx solid`**，不是 className
- **headless 默认视口 500×320**，必须 `Emulation.setDeviceMetricsOverride(1440×900)`，否则坐标全错
- **本机 `Page.printToPDF` 报 `Printing is not available`**（S10 时可用，后漂移）。验打印用「打印媒体模拟 + 几何测量」代替
- **字体 3.6MB 是懒加载**，在点导出那一刻才 fetch。服务停了就失败——v2.2 已把错误提示改成中文，但**要先确认 4173 还活着**

---

## 关键数字（回答"现在到什么程度"）

| 项 | 值 |
|---|---|
| 版本 | **v2.2.0**（tag 已推） |
| 源码 | 约 7,300 行（30 个源文件 + 导出模块 4 个 + e2e 5 个） |
| app bundle | **273 KB**（~gzip 88 KB） |
| 导出产物 | **3.8 MB**（含内嵌字体 2.73MB → base64 后 3.6MB） |
| 撤销 | 50 步，连续输入合并，引用快照栈 |
| 字体子集 | GB2312 6763 字 + 拉丁 + 标点，Regular + Bold 两个真字重 |
| 画布 | 1280×720 逻辑像素 |
| 自动化回归 | 57 条断言，7 组，零依赖 |
| 性能基准 | 100 对象/页拖动 p95=7ms；600 对象首屏 19.7ms |
| 提交 / tag | 18 commits / `v2.2.0` |

---

## 最后一条

这个项目的价值主张是「**同一份文件在任何环境下看起来一样**」。

所有看似繁琐的规矩——冻结契约、复用样式函数、`file://` 验证、字体内嵌、零外部请求——都服务于这一条。
**任何改动如果在削弱它，即使功能加了，也是倒退。**
