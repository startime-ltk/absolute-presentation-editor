# 任务书 · S16（PPTX 双向可编辑导出 / 导入）

> 签发：Lead
> 日期：2026-12-17
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> **本任务书取代此前「每页一张图片」的版本。用户明确要求：导出的 PPT 在 APE 和其他 PPT 编辑器里都能继续编辑。**

---

## 0. 开工前必读

1. `PROGRESS.md` —— 53 个坑（坑 1、2、19 尤其相关）
2. `src/model/types.ts` —— 冻结契约，**本轮希望不改它**（六类节点已够表达 PPT 对象）
3. `src/export/renderHTML.ts` —— 只 import 它的 `textBoxStyle` / `resolveColor` 等排版函数，**不要改它**
4. `BACKLOG.md` —— 有意偏离规格的记录（本轮会新增一条）

---

## 1. 核心决策（已定，不许推翻）

### 1.1 产物形态：**原生对象，不是图片**

`.pptx` 里每一页必须用 PowerPoint **原生对象**，用户在 PowerPoint / WPS / Keynote 里能直接选中、移动、改文字：

| APE 节点 | PPTX 原生对象 |
|---|---|
| `text` | `p:sp` + `a:txBody`（文本框，`txBox="1"`） |
| `shape`（rect/ellipse/triangle） | `p:sp` + `a:prstGeom`（`rect` / `ellipse` / `triangle`） |
| `image` | `p:pic` + `a:blip` 引用 media |
| `line` | `p:cxnSp`（连接线）或 `p:sp` + 细矩形（后者更稳） |
| `group` | `p:grpSp`（真组合，子节点坐标用 `chOff`/`chExt` 映射） |
| `table` | `p:graphicFrame` + `a:tbl`（含 `a:gridCol` / `a:tr` / `a:tc`，合并用 `gridSpan`/`rowSpan`/`hMerge`/`vMerge`） |

**绝对不许**用「整页截图贴进 PPT」——用户明确要求可编辑。

### 1.2 双向

| 方向 | 要求 |
|---|---|
| **导出** Doc → PPTX | 顶栏按钮，落 `.pptx` |
| **导入** PPTX → Doc | 顶栏按钮，选文件 → 解析成 Doc → 可继续编辑、可撤销 |

**Round-trip 是硬验收**：一份 Doc → 导出 PPTX → 导回 APE，节点数量、类型、文本、几何偏差 ≤ 2px。

### 1.3 字体一致性：尽量做，但有边界

- 导出时把 `src/assets/fonts/` 下的 woff2 子集转成 TTF 嵌进 PPTX（`p:embeddedFontLst`），让 PowerPoint 尽量用同一套字形
- **如实记录限制**：PowerPoint 的嵌入字体只在其支持的编辑器里生效，WPS / Keynote / Google Slides 可能忽略并回退。**不能承诺所有 PPT 编辑器像素级一致**——这是「可编辑」换来的代价，写进交接说明和 README
- 若 woff2→TTF 转换在本轮受阻，**先出不带嵌入字体的版本**，把字体嵌入列进「没做的」，不许假装做了

---

## 2. 实现路线

### 2.1 依赖策略

**首选零新增运行时依赖**：自己用 `zlib.deflateRawSync` + ZIP 结构（本地文件头 + 中央目录 + EOCD）拼 OOXML 包；导入用浏览器内置 `DOMParser` 解析 XML。

**允许**：如果手写 ZIP 卡住，可用 **1 个** devDependency `jszip`（只用于打包/解包，不参与运行时之外的排版）。但必须在交接说明里写清为什么。

**禁止**：`pptxgenjs` 之类会替你决定对象结构的库（它生成的结构不一定能无损导回 APE）。

### 2.2 几何映射

- APE 画布 1280×720 px → PPT slide 尺寸 **13.333 × 7.5 in**（EMU: 12192000 × 6858000）
- 换算：`EMU = px × 9525`（因为 1in = 914400 EMU，96dpi）
- 所有 `box` 按比例换算，保留小数，**不许取整到整数 EMU 之外**

### 2.3 文本

- `runs` 里每个 run 的 `bold`/`italic`/`color` → `a:rPr` 的 `b`/`i`/`a:solidFill`
- `style.size` → `a:rPr sz`（半磅单位：`sz = size/2 * 100`，例如 24px → 18pt → `sz="1800"`）
  - 换算：`pt = px * 0.75`，`sz = pt * 100`
- `style.lineHeight` → `a:lnSpc`（百分比 = lineHeight × 100）
- `align` → `a:pPr algn`（`l`/`ctr`/`r`）
- `valign` → `a:bodyPr anchor`（`t`/`ctr`/`b`）
- **文本仍然是真文本**，PowerPoint 里能选中、能搜、能改

### 2.4 导入映射

解析 PPTX（ZIP → XML）→ 遍历 slide 的 spTree → 按对象类型映射回 APE 节点：

- `p:sp` with `txBox` → `text`
- `p:sp` with `prstGeom` → `shape`
- `p:pic` → `image`（media 转 data URL）
- `p:cxnSp` → `line`
- `p:grpSp` → `group`
- `a:tbl` → `table`

无法识别的对象（图表、SmartArt、ActiveX）→ **跳过并在导入后提示「有 N 个对象未识别」**，不许静默丢失、不许崩溃。

---

## 3. 交互

### 3.1 导出

顶栏加「导出 PPTX」按钮，点击后：

1. 取当前 doc（`useDocStore.getState().doc`）
2. 生成 OOXML 包 → Blob → `<a download>`
3. 文件名 `ape-<标题>-<时间戳>.pptx`
4. 成功提示实际体积；失败中止并提示原因

### 3.2 导入

顶栏加「导入 PPTX」按钮：

1. `<input type="file" accept=".pptx">`
2. 读文件 → 解析 → 得到 Doc
3. 用 `replaceDoc` 走 `applyDoc()`，**可撤销**（用户误导入能 Ctrl+Z 回来）
4. 解析失败 → alert 原文 + 不替换文档

---

## 4. 验收标准

| # | 动作 | 期望 |
|---|---|---|
| 1 | 依赖检查 | 零新增运行时依赖；若用 jszip，只在 devDependencies |
| 2 | 做 3 页（文本/形状/图片/表格/组合齐全），点「导出 PPTX」 | 落一个 `.pptx` |
| 3 | 用 `unzip -l` 看包结构 | `[Content_Types].xml`、`ppt/presentation.xml`、3 个 slide、media 齐全、rels 引用正确 |
| 4 | 用 **LibreOffice headless** 转成 PDF 再转图片（本机可能没有 PowerPoint） | 能打开、不报错、不提示"修复" |
| 5 | PPT 里选中一段文字并修改 | 能改（证明是文本对象，不是图片） |
| 6 | 导出后再「导入 PPTX」导回 APE | 节点数量、类型、文本一致 |
| 7 | Round-trip 几何 | 原 Doc vs 导回 Doc，每个节点 box 偏差 ≤ 2px |
| 8 | 组合导回 | 仍是组合，子节点 parentId 正确 |
| 9 | 表格导回 | 行列数、合并格 span 一致 |
| 10 | 导入一个含图表/SmartArt 的 pptx | 不崩溃，提示"有 N 个对象未识别" |
| 11 | 导入失败（损坏文件） | 提示错误，文档不变，`Ctrl+Z` 栈不变 |
| 12 | 回归 `npm run e2e` | PASS 57 / FAIL 0 |
| 13 | `tsc` / `vite build` | 双 exit 0 |
| 14 | `git diff --name-only HEAD -- src/model/` | 为空（types.ts 冻结） |

---

## 5. 文件边界

**允许新建：**

```
src/export/pptx.ts          Doc → OOXML 包（纯函数）
src/import/pptx.ts          OOXML 包 → Doc（纯函数）
src/export/zip.ts           手写 ZIP 写入（若不用 jszip）
src/utils/unzip.ts          ZIP 读取（导入用；若不用 jszip）
scripts/verify-pptx.mjs     验收脚本
```

**允许修改：**

```
src/components/TopBar.tsx   两个按钮
src/store/docStore.ts       如需暴露 replaceDoc（已存在，优先复用）
src/styles.css             如需
package.json                只允许 1 个 devDependency（jszip），且写清理由
README / PROGRESS / BACKLOG
```

**绝对不许动：**

```
src/model/types.ts        冻结契约
src/model/ops.ts / serialize.ts / factory.ts
src/export/renderHTML.ts / styleSheet.ts / runtime.ts
```

---

## 6. 禁止事项

- 不许用「整页截图贴进 PPT」
- 不许用 `pptxgenjs`（结构不可控，导不回来）
- 不许用 `html2canvas` / `dom-to-image`
- 不许静默丢弃无法识别的对象
- 不许静默降级（失败就报错）
- 不许留 TODO / 省略号
- **不许自行 git commit / push**
- **不许改 `src/model/`**

---

## 7. 交付格式

写 `HANDOFF-S16.md`，四节。聊天里只回一句「已写入 HANDOFF-S16.md」。

**特别说明**：
- 第 4 条如果本机没有 PowerPoint / LibreOffice，用 `unzip` + XML 结构断言代替，但**必须写明没做真实软件打开**
- 第 6、7 条的 round-trip 必须有真实数字（节点数、类型、box 偏差），不许只写"看起来对"

---

## 8. 收尾

更新 `PROGRESS.md` 与 `BACKLOG.md`：
- PROGRESS：版本 → v2.3，能力表追加「PPTX 双向导入导出」
- BACKLOG：在「有意的规格偏离」里加一条：「PPT 可编辑 vs 像素一致：选择可编辑，字体一致性降为尽量做」
- 新坑写进「踩过的坑」

---

## 9. 提醒（血泪）

- ZIP 的中央目录里每个 entry 的 local header offset 必须正确，写错 PowerPoint 会说"文件损坏"
- `[Content_Types].xml` 里 slide 用 Override，media 用 Default extension，漏了会触发修复
- `p:cSld/p:spTree` 里第一个元素必须是 `p:nvGrpSpPr`，第二个是 `p:grpSpPr`——顺序错了 PowerPoint 打不开
- 组合的 `chOff`/`chExt` 是子节点坐标系，`off`/`ext` 是父坐标系，两个都要写对
- 表格合并：`a:tc` 上主格写 `gridSpan`/`rowSpan`，被覆盖格写 `hMerge="1"`/`vMerge="1"`
- 测试环境：`vite build` + `vite preview`，**不要 dev server**；e2e 用 4174，别碰用户 4173
- 验证脚本用 `data-*` / class 定位，**不用按钮文案**

---

开始。
