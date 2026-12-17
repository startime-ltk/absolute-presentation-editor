# HANDOFF-S15 · 自动化回归（`npm run e2e`）

> 签发：工程效率工程（S15）· 日期：2026-12-17 · 版本：v2.1
> 本轮零产品代码改动：`src/**` 一个字节都没动，未加任何依赖，未 git commit / push。

---

## 1. 交付了什么

把 14 轮验收积累的 144 个一次性 CDP 脚本，固化成一条命令：

```
npm run e2e
```

一条命令完成：`vite build` → `vite preview:4173 --strictPort` → 全新 profile 的 headless Edge →
G1—G7 共 **57 条断言** → 清理浏览器 / preview 进程 → 有任一失败 `exit 1`，全过 `exit 0`（可进 CI）。

**新增文件（全在允许范围 `tests/e2e/*.mjs`）：**

| 文件 | 职责 |
|---|---|
| `tests/e2e/cdp.mjs` | 公共 CDP 客户端：`connect` / `eval` / `mouse` / `key` / `drag` / `screenshot` / `setFileInput` / `exportHtml` / `loadDoc` / `close` |
| `tests/e2e/runner.mjs` | 极简 runner：`suite` / `check` / `finish`，基于 `node:assert`，零依赖 |
| `tests/e2e/fixtures.mjs` | 确定性文档构造 + 几何读数 + 纯 zlib 四象限 PNG（不联网、不加依赖） |
| `tests/e2e/groups.mjs` | G1—G7 共 57 条断言 |
| `tests/e2e/run.mjs` | 入口：清理残留 → build → preview → Edge → 跑组 → 清理 → exit |

**修改文件（严格按任务边界）：**
- `package.json`：只加一条 `"e2e": "node tests/e2e/run.mjs"`（dependencies / devDependencies 未动）
- `README.md`：加「自动化回归」一节
- `BACKLOG.md`：T3 标记完成
- `PROGRESS.md`：版本 v2.1、加能力 86—89 与坑 48—51

**G1—G7 覆盖（57 条）：** G1 基础编辑 7 · G2 指针回归 6 · G3 表格 8 · G4 吸附 8 · G5 导出 11 · G6 组合编辑 7 · G7 裁剪 9 · 生命周期 1。

---

## 2. 实测结果（全部真实跑过）

| 判据 | 结果 |
|---|---|
| `npm run e2e` 一条命令从头跑到尾 | 通过，无需人工干预 |
| 断言总数 40—60，G1—G7 齐全 | 57 条，七组齐全 |
| 全过 exit 0 | `PASS 57 / FAIL 0`，exit 0 |
| 故意改坏一条 → exit 非 0，再改回 | 改坏 G1-1 → `PASS 56 / FAIL 1`，exit 1；改回 → 恢复 `57 / 0` exit 0 |
| 跑完无残留 msedge / vite preview | 无 CDP Edge、无 4173 监听、msedge 进程数 0 |
| 跑完工作区干净（除新增文件） | `git status` 仅 4 个文档 M + `tests/` 新增（TASK-S15.md 为契约自带） |
| `src/**` 零改动 | `git diff --name-only HEAD -- src/` 为空 |
| `package.json` 只多一条 e2e script | diff 确认只加 1 行，依赖未动 |
| README 有「自动化回归」一节 | 已加 |
| `npx tsc --noEmit` / `npx vite build` | 双 exit 0 |

**最终验收输出尾部（完整）：**

```
================ e2e 结果 ================
G1 基础编辑：PASS 7 / FAIL 0
G2 指针回归：PASS 6 / FAIL 0
G3 表格：PASS 8 / FAIL 0
G4 吸附：PASS 8 / FAIL 0
G5 导出：PASS 11 / FAIL 0
G6 组合编辑：PASS 7 / FAIL 0
G7 裁剪：PASS 9 / FAIL 0
生命周期：PASS 1 / FAIL 0
--- 结果：PASS 57 / FAIL 0 ---
```

---

## 3. 假设与决策表

| # | 契约未明示处 | 我的决策 |
|---|---|---|
| A1 | G1—G7 具体断言数 | 按「每轮都会重复验」挑 57 条，落在 40—60 中段；一次性探针（字体测量、逐像素基线、性能）未搬 |
| A2 | CDP 端口固定 9222 还是动态 | 动态取空闲端口。历史会话残留的 Edge 会占 9222，固定端口会让测试偷偷跑在旧进程上（坑 49） |
| A3 | 按钮定位方式 | 一律 `data-*` / class / 结构序号，不用文案（「插入矩形→插入图形」「导出 PDF→打印」已改过两次） |
| A4 | 文档注入 | 统一 `loadDoc()` 的 beforeunload 钩子，值必须 `JSON.stringify(doc)`（坑 48） |
| A5 | 静态版禁用 JS 的 DOM 读取 | 用 CDP `DOM.getDocument` / `DOM.querySelectorAll`，不调用 `Runtime.evaluate` |
| A6 | 四象限测试图来源 | 纯 `node:zlib` 手写 PNG 落 `%TEMP%`，不联网、不加依赖、不污染工作区 |
| A7 | 「故意改坏」的落点 | 临时改 G1-1 断言（`n1 === n0`），验证 exit 1 后立即改回并复跑全绿 |
| A8 | 浏览器 profile 位置 | `os.tmpdir()` 下的 `ape-e2e-*`，跑完删除（坑 19） |

---

## 4. 给下一轮 / 维护者

- **日常回归**：改完任何产品代码，直接 `npm run e2e`。57 条覆盖的是最易退化的核心链路（尤其 G2 的拖手柄后双击 / 连续三次双击），全绿即可放心交付。
- **加断言**：在 `tests/e2e/groups.mjs` 对应组里加 `check(label, condition, detail?)`。总数请保持在 60 以内；定位用 `data-*` / class，注入用 `client.loadDoc(doc)`。
- **三条最容易再次踩的坑**（详见 PROGRESS 坑 48—51）：
  1. beforeunload 注入忘记 `JSON.stringify` → localStorage 变 `"[object Object]"` → 节点全丢；
  2. 旧 headless Edge 占住固定 CDP 端口 → 测试跑在旧进程上却看似全过 → 用动态端口 + 启动/结束两次清理；
  3. `.insp-btn-grid` 先命中合并/拆分 grid → 定位「加行」要用 `:not(.insp-btn-grid--2)`。
- **CI 接入**：命令天然 `exit 0/1`，无人工交互；preview 用 `--strictPort`，若 CI 上 4173 被占会明确失败（不会假绿）。
- **未做（有意）**：没有把 144 个一次性探针全搬进来（字体测量 / 逐像素基线 / 性能基准仍留在 `temp/`），它们是诊断脚本不是回归链路。
