# 任务书 · v1.1（字体嵌入）

> 签发：Lead
> 日期：2026-12-16
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 执行方式：一次性做完，中途不停、不提问

---

## 0. 开工前必读

1. `PROGRESS.md` —— 已完成 47 项能力 + **六个已踩过的坑**
2. `HANDOFF-S6.md` 第 3 节第 18 条 —— 上一轮发现的「`document.fonts.check()` 单独用无效」
3. `src/export/renderHTML.ts`、`src/export/styleSheet.ts`、`src/export/runtime.ts`
4. `C:\Users\25323\Desktop\项目方案.md` 第 9.3 节（字体策略）

---

## 1. 为什么要做这个

产品卖点是「同一份文件在任何环境下看起来一样」。

现在导出时不嵌字体，只做运行时告警——**在没装 Inter 的机器上，文字照样会换行错位**。这一轮把最后一块补上：把字体塞进文件里。

---

## 2. 环境事实（已由 Lead 确认，不要重复探测）

| 项 | 结果 |
|---|---|
| Python / fonttools | **未安装**，不要走这条路 |
| 网络 | 通。`fonts.googleapis.com`、`cdn.jsdelivr.net` 均返回 200 |
| 本机字体 | 只有微软专有字体（`msyh.ttc` / `Deng.ttf`），**不能用于分发** |
| Node | v24，`npm` 可用 |

---

## 3. 字体供应链（本轮最不确定的部分，按顺序尝试）

### 3.1 目标

拿到 **Noto Sans SC**（OFL-1.1，无 Reserved Font Name）的 Regular 与 Bold，子集化到「常用汉字 + 拉丁 + 标点」，输出两个 woff2。

### 3.2 路线优先级

**路线 A（首选）**：`npm i -D subset-font`（基于 HarfBuzz WASM 的子集化库），写一个 `scripts/build-font.mjs`：
1. 下载 Noto Sans SC 的 OTF/TTF 源文件
2. 用 `subset-font` 子集化到字符集（见 3.3）
3. 输出到 `src/assets/fonts/`

**路线 B（A 失败时）**：找现成的**单文件**子集 woff2（例如 cn-fontsource 系列的单包，注意要单文件而不是 100 个 unicode-range 分片）。下载后直接用，跳过子集化。

**路线 C（都失败时）**：**停下来报告，不要伪造**。在 `HANDOFF-V11.md` 里写清卡在哪一步、试过什么、错误原文。绝不允许把流程写成"已完成"但实际没嵌入。

### 3.3 子集字符集

必须覆盖：

```
U+0020-007E          基本拉丁
U+00A0-00FF          拉丁补充
U+2000-206F          通用标点（含 — “ ” ‘ ’ … 等）
U+3000-303F          CJK 标点（，。、；：「」等）
U+FF00-FFEF          全角字符
U+4E00-9FFF          中日韩统一表意文字（整块收）
```

**不建议**为省体积去做「只保留文档里出现的字」——那会让导出的文件在别人补字时缺字。要的是通用可用。

### 3.4 体积预期

| 字重 | 子集后 woff2 预期 |
|---|---|
| Regular | 1.5—2.5 MB |
| Bold | 1.5—2.5 MB |

如果子集后单个文件超过 4MB，说明子集没生效（很可能拿到的是分片包拼接失败），**停下来报告**。

### 3.5 授权（必须做，不许省）

1. 在 `src/assets/fonts/OFL.txt` 放入字体的 OFL-1.1 全文
2. 确认该字体**没有 Reserved Font Name**（Noto 系列通常没有）。若发现有 RFN，则子集后必须改名，并在交接说明里写明改成了什么名字
3. `README.md` 加一段「第三方字体」声明：字体名、版本、许可、来源 URL

---

## 4. 导出侧改造

### 4.1 字体如何进入产物

**不要**把字体 base64 直接 import 进 JS（那会把 app bundle 撑大 4MB，每次打开编辑器都要下载）。

正确做法：

```ts
import regularUrl from '../assets/fonts/noto-sans-sc-subset-regular.woff2?url';
```

导出时用 `fetch(regularUrl)` → `arrayBuffer` → `FileReader`/`btoa` 转 base64 → 拼进 `@font-face`。**只有点「导出」时才拉这个文件。**

### 4.2 产物里的 `@font-face`

```css
@font-face {
  font-family: "APE Embed";
  src: url(data:font/woff2;base64,...) format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
@font-face { /* 同上，weight: 700 */ }
```

- `font-display: block`：避免首帧用回退字体闪一下
- `font-family` 用**自定义名** `"APE Embed"`，不要复用 `"Noto Sans SC"`——避免和用户机器上已装的原版冲突（版本不同会混用）

### 4.3 字体栈

导出产物的 `font-family` 改成：

```
"APE Embed", {theme.fonts.latin}, {theme.fonts.cjk}, "Microsoft YaHei", system-ui, sans-serif
```

即：**嵌入字体优先**，后面保留原栈作为兜底（万一某个字子集里没有）。

### 4.4 字重

`textBoxStyle` 里 `fontWeight` 是 `700` 或 `400`。两个字重各嵌一份，`@font-face` 分 weight 声明。

**不要用 `font-synthesis` 合成粗体**——合成的粗体在不同浏览器上差异明显，违背"一致"这个卖点。

### 4.5 缺字告警的去留

字体嵌入后，`runtime.ts` 里的缺字检测**不应再对 `"APE Embed"` 报警**（它一定存在）。

保留检测能力，但只针对**嵌入字体没覆盖、回退到系统字体**的情况：
- 检测 `document.fonts.check('16px "APE Embed"')` —— 嵌入字体是否就绪
- 若未就绪（极少数浏览器拒绝 data URL 字体），才弹告警

---

## 5. 界面上要加的一件事

点「导出」前，让用户知道代价。导出的产物会从 ~15KB 变成 ~4MB。

最小实现：**导出按钮的 `title` 里写明「将嵌入字体，文件约 +4MB」**，或导出成功后 `alert`/`toast` 显示实际体积。

不要做成弹窗二次确认——那会烦人。用 title + 导出后提示即可。

---

## 6. 文件边界

**允许新建：**

```
scripts/build-font.mjs                     字体下载 + 子集化脚本（一次性，不参与构建）
src/assets/fonts/noto-sans-sc-subset-*.woff2
src/assets/fonts/OFL.txt
```

**允许修改：**

```
src/export/renderHTML.ts     生成 @font-face、字体栈
src/export/styleSheet.ts     如需
src/export/runtime.ts        缺字检测改为针对 "APE Embed"
src/components/TopBar.tsx    导出体积提示
README.md                    第三方字体声明
package.json                 仅允许加 devDependency（subset-font 之类），且必须写清用途
```

**绝对不许动：**

```
src/model/types.ts / ops.ts / serialize.ts
src/store/docStore.ts
src/components/NodeView.tsx   ← 只许 import
```

---

## 7. 禁止事项

- 不许把微软雅黑 / 等线 / 苹方等专有字体打进产物或提交进仓库
- 不许把字体 base64 直接写进 TS 源码常量（会撑大 app bundle）
- 不许用 `font-synthesis` 合成粗体
- 不许跳过分集直接内嵌完整 OTF（那是 10MB+）
- 不许在下载/子集化失败时假装成功——**失败就停下报告**
- 不许留 TODO / 省略号

---

## 8. 验收标准（Lead 会用真实浏览器逐条实测）

| # | 动作 | 期望 |
|---|---|---|
| 1 | 仓库里有 `src/assets/fonts/` 下的 woff2 与 `OFL.txt` | 存在，单文件 < 4MB |
| 2 | `README.md` 有第三方字体声明 | 字体名 / 许可 / 来源齐全 |
| 3 | 做一页含中文的文档，点「导出」 | 产物包含两段 `@font-face`，`src` 是 `data:font/woff2;base64,` |
| 4 | 产物里搜 `http://` / `https://` | **零命中**（字体是内嵌的，不是外链） |
| 5 | 用 `file://` 打开产物 | 中文正常显示，**右下角没有缺字提示条** |
| 6 | 在产物里执行 `document.fonts.check('16px "APE Embed"')` | `true` |
| 7 | 产物文件体积 | 1 页中文 < 6MB |
| 8 | app bundle 体积 | `dist/assets/*.js` **不超过 240KB**（字体不应进 bundle） |
| 9 | 导出时 Network 面板 | 有一次对 `.woff2` 的本地请求（懒加载生效） |
| 10 | 粗体文字渲染 | `font-weight:700` 用的是真 Bold，不是合成（对比字宽，合成粗体字宽与常规相同） |
| 11 | `tsc` / `vite build` | 双 exit 0 |
| 12 | 用 `file://` 打开后 Console | 零 error、零 404 |

---

## 9. 交付格式

写 `HANDOFF-V11.md` 到项目根目录，四节：

```markdown
# HANDOFF · v1.1 字体嵌入
## 1. 文件树（含字体文件体积、字体名、版本、来源）
## 2. 自检输出（tsc / build / 产物体积 / file:// console 原始输出）
## 3. 我做的假设
## 4. 我明确没做的
```

聊天里只回一句「已写入 HANDOFF-V11.md」。

---

## 10. 收尾

更新 `PROGRESS.md`：
- 版本 → `v1.1`
- 已知限制里删掉「导出不嵌字体」
- 加一节「字体供应链」：怎么重新生成子集字体（跑 `node scripts/build-font.mjs`）
- 新坑写进「踩过的坑」

---

## 11. 提醒

- 子集化是**一次性离线操作**，产物（woff2）提交进仓库；`subset-font` 只是 devDependency，不参与运行时
- 下载字体时如果只有分片包（100+ 个 unicode-range 小文件），说明你拿的是 Google Fonts 的 CSS 切片方案，那条路不能直接用于单文件嵌入——换单文件源
- 失败不可怕，**假装成功才可怕**

---

开始。
