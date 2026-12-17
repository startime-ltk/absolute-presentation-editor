# 任务书 · S15（自动化回归测试）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 背景

v2.0 功能项已清空，但 14 轮验收积累了 **144 个 `.mjs` 脚本**，散在 `temp/s5/` 到 `temp/s14bc/` 共 12 个目录里。绝大部分是一次性探针、诊断脚本，不能全搬。

每轮验收都要重新写一套 CDP 脚本——这是 `BACKLOG.md` 的 T3，最后一条实质技术债。

**本轮把它固化成一条命令：`npm run e2e`。**

---

## 1. 目标

```
npm run e2e
```

一条命令：自动起服务 → 起浏览器 → 跑核心回归断言 → 输出结果 → 清理进程。
**有任一断言失败则 exit 非 0**（能进 CI）。

---

## 2. 范围

### 2.1 要固化的断言（从 144 个脚本里挑，不是全搬）

按「每轮都会重复验」的标准挑，目标 **40—60 条断言**，分组如下：

| 组 | 来自 | 核心断言 |
|---|---|---|
| G1 基础编辑 | s5 | 插入→撤销→重做；连续输入一步撤销；输入框内 Ctrl+Z 不撤文档 |
| G2 指针回归（**最重要**） | s7/s8/s12 | 手柄拖拽改尺寸；**拖完手柄双击文本仍能进编辑**（坑 1）；连续三次双击（坑 2） |
| G3 表格 | s8/s12 | 合并 2×2 生效、撤销回退；加行前拆 span；缩放同步列宽 |
| G4 吸附 | s9/s13 | 边缘吸附；等距吸附；Alt 关闭吸附；参考线出现/消失 |
| G5 导出 | s6/s10/s13 | 放映版零外链、字体内嵌、`file://` 可开；静态版零 script/onclick、禁用 JS 仍显示 |
| G6 组合编辑 | s14-a | 双击组内文本/单元格进编辑；Esc 后选中回组合 |
| G7 裁剪 | s11 | 四色象限图裁左半→像素采样验证；一步撤销 |

**不要**把 144 个脚本里的探针、诊断、字体测量全部搬进来。那些是一次性的。

### 2.2 公共 CDP 客户端

现在每个脚本都自己实现一遍 `WebSocket + seq + pending Map + eval + mouse + key`。抽成一个：

```
tests/e2e/cdp.mjs
```

导出至少：

```js
export async function connect(port) -> CdpClient
client.eval(expr)          // Runtime.evaluate, returnByValue
client.mouse(type, x, y, opts)
client.key(key, code, vk, mods)
client.drag(from, dx, dy)
client.screenshot(path)
client.setFileInput(selector, path)
client.exportHtml(buttonSelector)  // 捕获下载并读回字符串
client.close()
```

**必须处理**：Edge 会弹 `edge://sync-confirmation-dialog/` 抢焦点标签——`connect()` 找 target 时必须按 URL 匹配应用标签，不能 `find(type==='page')`。

**必须处理**：headless 默认视口 500×320——连接后自动 `Emulation.setDeviceMetricsOverride(1440×900)`。

### 2.3 文档注入（关键）

PROGRESS 坑 7：`localStorage.removeItem()` + reload 会与 200ms 防抖竞态，旧文档写回。

**统一用 `beforeunload` 钩子**（`temp/s14-a/verify.mjs` 已验证可行）：

```js
await client.eval(`(()=>{
  window.__injectDoc = ${JSON.stringify(doc)};
  window.addEventListener('beforeunload',()=>localStorage.setItem('ape.doc.v1', window.__injectDoc));
})()`);
await client.send('Page.reload', { ignoreCache: true });
```

把这套封装成 `client.loadDoc(doc)`，所有测试组共用。**不要自己另发明注入方式**——我在 S14 验收时在这上面浪费了 6 轮。

### 2.4 测试框架

**不许加依赖**（不许 playwright / puppeteer / vitest / mocha）。用 Node 内置 `node:assert` + 自己写的极简 runner：

```
tests/e2e/runner.mjs
```

```js
export function suite(name, fn)
export function check(label, condition, detail?)
export function finish()  // 打印分组统计 + 总计，失败则 process.exit(1)
```

输出格式参考现有脚本：

```
=== G2 指针回归 ===
  PASS  手柄拖拽 320x200 -> 400x280
  PASS  拖后双击进编辑
  FAIL  ...
--- 结果：PASS 48 / FAIL 1 ---
```

### 2.5 服务与浏览器生命周期

`tests/e2e/run.mjs`（`npm run e2e` 入口）负责：

1. `npx vite build`（确保测的是最新产物）
2. 起 `vite preview --port 4173 --strictPort`，等 HTTP 200
3. 起 headless Edge，全新 `--user-data-dir`（放 `os.tmpdir()`，不放项目目录——坑 19），带 `--disable-sync --disable-extensions --no-first-run`
4. 依次跑 G1—G7
5. 无论成功失败都清理浏览器进程和 preview 进程
6. `process.exit(failures ? 1 : 0)`

Edge 路径：`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（找不到时用 `where msedge` 兜底）。

---

## 3. 文件边界

**允许新建：**

```
tests/e2e/*.mjs
```

**允许修改：**

```
package.json              只加一条 "e2e": "node tests/e2e/run.mjs"
README.md                 加一节「自动化回归」：怎么跑、覆盖什么
BACKLOG.md                T3 标记完成
PROGRESS.md               版本 v2.1，加一条能力
```

**绝对不许动：**

```
src/**                    本轮零产品代码改动
tsconfig*.json
vite.config.ts
package-lock.json         不许加依赖，lock 不应变化
```

> 本轮是"把已有验收方法固化"，**不是**加功能、不是重构产品代码。`src/` 有一个字节变动都算失败。

---

## 4. 验收标准

| # | 判据 |
|---|---|
| 1 | `npm run e2e` 一条命令从头跑到尾，无需人工干预 |
| 2 | 总断言数 40—60，分组 G1—G7 都有 |
| 3 | 全部 PASS 时 exit 0 |
| 4 | 故意改坏一个断言（临时），验证 exit 非 0，再改回 |
| 5 | 跑完无残留 msedge / vite preview 进程 |
| 6 | 跑完工作区干净（除本轮新增文件） |
| 7 | `src/**` 零改动（`git diff --name-only HEAD -- src/` 必须为空） |
| 8 | `package.json` 只多一条 `e2e` script，dependencies / devDependencies 完全不变 |
| 9 | README 有「自动化回归」一节 |
| 10 | `npx tsc --noEmit` / `npx vite build` 双 exit 0 |

---

## 5. 交付格式

写 `HANDOFF-S15.md`，四节。聊天里只回一句「已写入 HANDOFF-S15.md」，并附上 `npm run e2e` 的完整输出尾部（分组统计 + 总计 + exit code）。

---

## 6. 禁止事项

- 不许加依赖
- 不许改 `src/**`
- 不许改 `package-lock.json`
- 不许把 144 个脚本全搬进来（只固化核心回归链路）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**

---

## 7. 提醒（血泪经验，别踩）

- **标签选择**：Edge 会开 `edge://sync-confirmation-dialog/`，`find(x => x.type==='page')` 会抓错。必须按 URL 包含 `4173` 过滤
- **文档注入**：`beforeunload` 钩子是唯一可靠方式，别再试 `Storage.setStorageItem` / 直接 setItem + reload（S14 我浪费了 6 轮）
- **选中环判据**：选中环是子节点上的 `outline: Npx solid`，不是 className。查法见 `temp/s14-a/verify.mjs` 第 79 行
- **按钮文案会变**（「插入矩形」→「插入图形」、「导出 PDF」→「打印」已发生过两次）。验证脚本一律用 `data-*` 或 class 定位
- **`Page.printToPDF` 本机报 `Printing is not available`**，本轮用不到，别试
- 测静态版禁用 JS 时，用 CDP 的 `DOM.getDocument` / `DOM.querySelectorAll` 读 DOM，**不要**调用 `Runtime.evaluate`（JS 已禁用）

---

开始。
