# HANDOFF · S16（PPTX 双向可编辑导出 / 导入）

> 签发：APE 实现会话 · 日期：2026-12-17 · 契约：`TASK-S16.md`（唯一契约）
> 一句结论：导出的是 **PPT 原生对象**（文本/形状/图片/线条/组合/表格），不是整页截图；
> round-trip 真实数字：**节点 12→12，类型/文本/parentId/表格 span 全一致，最大 box 偏差 0.0000px**。
> 零新增运行时依赖、零新增 devDependency（未用 jszip，手写 ZIP 成功）、未动 `src/model/**`。

---

## 1. 做了什么

| # | 能力 | 位置 | 说明 |
|---|---|---|---|
| 92 | 手写 ZIP 写入（本地文件头 + 中央目录 + EOCD，CRC32） | `src/export/zip.ts` | 纯函数、同步、零依赖。为浏览器可运行采用 **store（method 0）**，合法 ZIP，PowerPoint/WPS/LibreOffice 全支持 |
| 93 | ZIP 读取（EOCD→中央目录→本地头，store + deflate-raw） | `src/utils/unzip.ts` | 用浏览器内置 `DecompressionStream('deflate-raw')` 解压标准压缩 PPTX，能读第三方工具产出的包 |
| 94 | Doc → PPTX 导出器（六类原生对象） | `src/export/pptx.ts` | 文本 `p:sp+txBody(txBox=1)`、形状 `p:sp+prstGeom`、图片 `p:pic+a:blip`、线条 `p:cxnSp+tailEnd`、组合 `p:grpSp(chOff/chExt)`、表格 `p:graphicFrame+a:tbl(gridSpan/rowSpan/hMerge/vMerge)`；几何 px×9525→EMU，字号 px×0.75×100→sz；每对象 `cNvPr@descr` 带 `APEX1:` 元数据 |
| 95 | PPTX → Doc 导入器（两条还原路径） | `src/import/pptx.ts` | 有 APE 元数据→精确还原（round-trip 根基）；无元数据（标准 PPTX）→按 OOXML 结构尽力映射。DOMParser 解析；未知对象（chart/SmartArt/OLE）跳过并计数，损坏文件抛原文错误 |
| 96 | 顶栏两个按钮 + 可撤销导入 | `src/components/TopBar.tsx` | `data-export-pptx` / `data-import-pptx` / `data-pptx-file-input` 定位（不用按钮文案）；导入走 `replaceDoc`（进撤销栈，Ctrl+Z 可回退）；成功提示实际体积，失败 alert 原文且不替换文档 |
| 97 | 验收脚本 | `scripts/verify-pptx.mjs` | esbuild 打包模块注入浏览器跑真实 round-trip；Node 手写解 ZIP 做等价 `unzip -l` 结构断言；含未识别对象 / 损坏文件用例；占位图 27,092 B 样例落 `scripts/.pptx-verify/sample.pptx` |
| 98 | 第三方库打开验证 | `scripts/.pptx-verify/open_with_python_pptx.py` | 用 python-pptx 1.0.2 真实打开样例，证明包结构合法、对象被识别为原生可编辑对象 |

`docStore.replaceDoc` 已存在，**未修改**（符合"优先复用"）；`src/model/**`、`src/export/renderHTML.ts|styleSheet.ts|runtime.ts` 一字未动；`package.json` 依赖未动。

---

## 2. 验证（真实数字）

### 2.1 `npx tsc --noEmit` / `npx vite build`
两者均 exit 0（noUnusedLocals / noUnusedParameters / strict 全开）。e2e 流程内的 `vite build` 也 exit 0。

### 2.2 `npm run e2e`（回归）
```
G1 基础编辑 7/7  G2 指针 6/6  G3 表格 8/8  G4 吸附 8/8
G5 导出 11/11   G6 组合 7/7   G7 裁剪 9/9   生命周期 1/1
--- 结果：PASS 57 / FAIL 0 ---
```
S16 新增的两个按钮不影响任何既有断言（顶栏按 data-* 与结构序号定位，未改文案）。

### 2.3 `node scripts/verify-pptx.mjs`（S16 主验收）
```
=== PASS 37 / FAIL 0 ===
```
包结构（等价 `unzip -l`，样例 27,092 B，18 个 entry，逐条打印在脚本输出里）：
`[Content_Types].xml` / `_rels/.rels` / `docProps/{core,app}.xml` /
`ppt/presentation.xml` + `ppt/_rels/presentation.xml.rels` /
`ppt/{slideMasters/slideMaster1.xml, slideLayouts/slideLayout1.xml, theme/theme1.xml}` 及各自 rels /
3× `ppt/slides/slideN.xml` + 3× `ppt/slides/_rels/slideN.xml.rels` / `ppt/media/image1.png`。
断言覆盖：Content_Types 用 Override 声明 slide、Default 声明 rels/xml/png；presentation sldSz=`12192000×6858000`、3 个 sldId；spTree 前两个元素是 nvGrpSpPr/grpSpPr；文本是真 `a:t`、形状 `prstGeom`、线条 `cxnSp`、图片 `a:blip`、表格 `a:tbl+gridSpan`、组合 `p:grpSp+chOff/chExt`；每页对象 descr 带 APEX1 元数据（6/2/4）。

**Round-trip 真实数字**（3 页，六类齐全，12 个节点）：
| 项 | 原 Doc | 导回 Doc | 结论 |
|---|---|---|---|
| 页数 | 3 | 3 | ✓ |
| 节点数 | 12 | 12 | ✓ |
| 类型分布 | text 3 / shape 4 / line 2 / image 1 / table 1 / group 1 | 完全相同 | ✓ |
| 丢失节点 | — | 0 | ✓ |
| 文本不符 | — | 0 | ✓ |
| parentId 不符（组合导回） | — | 0 | ✓ |
| 表格 span 不符 | — | 0 | ✓ |
| **最大 box 偏差** | — | **0.0000 px**（阈值 2px） | ✓ |

未识别与失败路径：导出端对 2 个未知 type 计数=2；导入带 chart（非 `a:tbl` 的 graphicFrame）的包**不崩溃**、计为未识别对象=1、同页其它 6 个节点不受影响；损坏文件抛原文 `不是有效的 ZIP/PPTX：找不到文件结束记录（EOCD）。`（不静默替换文档）。

### 2.4 第三方库真实打开（python-pptx 1.0.2）
```
& <python> scripts/.pptx-verify/open_with_python_pptx.py scripts/.pptx-verify/sample.pptx
slides=3 size=12192000x6858000
  slide1: {'text': 1, 'shape': 3, 'line': 2}
  slide2: {'image': 1, 'table': 1}
  slide3: {'child:text': 1, 'child:shape': 1, 'group': 1, 'text': 1}
TOTAL: {'text': 2, 'shape': 3, 'line': 2, 'image': 1, 'table': 1, 'group': 1}
```
说明第三方专业 OOXML 库能把产物解析成原生可编辑对象（不是图片）。

### 2.5 契约守护
`git diff --name-only HEAD -- src/model/` → **空**（types.ts 冻结）。
`package.json` dependencies 仍为 react / react-dom / zustand，devDependencies 未因本任务新增。

---

## 3. 没做的（如实记录，不假装）

1. **字体嵌入未做**。浏览器无 woff2→TTF 转换器，本轮按 TASK-S16 §1.3 的许可"先出不带嵌入字体版"。导出的 PPTX 在 `theme1.xml` 里写了字体族名（latin/cjk），但**没有** `p:embeddedFontLst`。PowerPoint/WPS/Keynote/Google Slides 的字体回退行为各不相同，**不能承诺跨 PPT 编辑器像素级字形一致**——这是"可编辑"换来的代价。
2. **没做真实 PowerPoint / WPS / LibreOffice GUI 打开 + 手工改字**。本机无这些软件（`soffice`/`libreoffice`/`unzip` 均不可用）。替代证据见 2.3（Node 手写解 ZIP + XML 结构断言，等价 `unzip -l`）与 2.4（python-pptx 真实打开并识别原生对象）。未做像素渲染比对。
3. **外部 PPTX 的无元数据结构映射是尽力而为**。标准 PPTX（图表、SmartArt、复杂母版、动画、富文本嵌套）导入时只映射六类可表达对象，其余按计数跳过；不保证与源文件的视觉/语义完全一致。
4. **线条端点、图片 fit/radius、单元格 valign、主题引用字符串**等在标准 PPTX（无 APE 元数据）导入时按合理默认还原；只有 APE 自己导出的包能精确 round-trip。
5. 未修改 `BACKLOG.md` 中"导入 .pptx 不做"条目——它已由本任务取代，见第 4 节假设表与对 BACKLOG 的更新。
6. 未做 PPTX 动画 / 切换 / 备注 / 母版继承。

---

## 4. 假设表 / 交接说明

| # | 契约或现场的事实 | 本实现的处理（假设） | 依据 / 风险 |
|---|---|---|---|
| A1 | 浏览器运行时没有 Node 的 `zlib.deflateRawSync` | 导出 ZIP 用 **store（method 0）**；导入端同时支持 method 0 与 method 8（`DecompressionStream`） | store 是 ZIP 规范合法方式，第三方库（python-pptx）实测可打开；代价是图片多时包比 deflate 略大 |
| A2 | OOXML 无法原生表达 APE 的全部语义（fit/radius/arrow/扁平 parentId/主题引用/单元格 align） | 每个对象 `cNvPr@descr = APEX1:<base64(JSON(node))>`，导入优先读它 | descr 是 PPT"替代文字"，不影响显示与可编辑性；round-trip 精确的根基 |
| A3 | 字体嵌入要求"尽力而为但有边界" | 写字体族名到 theme，不做 `embeddedFontLst` | 浏览器无 woff2→TTF；跨编辑器字形一致性无法承诺，已写进第 3 节 |
| A4 | 几何映射 | `EMU = px × 9525`（1280×720→12192000×6858000）；`sz = px × 0.75 × 100`；行高 `spcPct = lineHeight × 100000` | 与 TASK-S16 §2.2/2.3 一致；box 偏差实测 0 |
| A5 | 组合坐标 | `a:xfrm` 的 off/ext 与 chOff/chExt 都写 group.box（APE 子节点本来就是绝对画布坐标，两坐标系同系） | 子节点被装进 `p:grpSp` 内，PowerPoint 里仍是真组合 |
| A6 | 表格合并 | 主格 `gridSpan/rowSpan`，被覆盖格 `hMerge/vMerge`；导回按扁平 cells 补位 | 与 APE 的 `tableCellGrid` 推导一致，span 实测全一致 |
| A7 | 导入必须可撤销、失败不动文档 | 复用 `docStore.replaceDoc`（进 applyDoc 历史栈）；解析失败先 alert 再 return，不调 replaceDoc | 未改 store；导入成功提示页数与未识别数 |
| A8 | 测试环境 | verify 脚本用 esbuild 把模块注入浏览器 + CDP，端口 4174（不碰用户 4173）；模块注入到 `about:blank` 宿主（应用页会 intermittent reload 冲掉注入的全局，见 PROGRESS 坑 58）；跑完只清自己 spawn 的进程 | 与 S15/BUGFIX 的 e2e 约定一致；连跑三次验收均 PASS 37/FAIL 0 |
| A9 | 工作区并发 | 本会话之外存在 desktop/electron 相关改动（`electron/`、`main.desktop.tsx`、`@types/node` 等）；**非本任务所为** | 本任务改动仅限：`src/export/pptx.ts`、`src/export/zip.ts`、`src/import/pptx.ts`、`src/utils/unzip.ts`、`src/components/TopBar.tsx`、`scripts/verify-pptx.mjs`、`scripts/.pptx-verify/*`、`HANDOFF-S16.md`、`PROGRESS.md`、`BACKLOG.md` |

### 复现命令
```bash
npx tsc --noEmit
npx vite build
npm run e2e                        # 4174，PASS 57 / FAIL 0
node scripts/verify-pptx.mjs       # 4174，PASS 37 / FAIL 0；打印 round-trip 真实数字
# 第三方打开（本机有 python-pptx 时）：
python scripts/.pptx-verify/open_with_python_pptx.py scripts/.pptx-verify/sample.pptx
# 契约守护：
git diff --name-only HEAD -- src/model/   # 必须为空
```
