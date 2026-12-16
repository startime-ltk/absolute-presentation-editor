# HANDOFF · v1.1 字体嵌入

> 执行：本会话（2026-12-16）
> 契约：`TASK-V11.md`
> 结论：**字体已真嵌进产物并在真实浏览器 + `file://` 下验过**；有一处契约偏离（汉字只收 GB2312，没收满 U+4E00-9FFF 整块），原因与代价写在 §3 第 1 条，开关写在 §4 第 1 条。

---

## 1. 文件树（含字体文件体积、字体名、版本、来源）

### 1.1 新增

```
scripts/build-font.mjs                                   字体下载 + 子集化（一次性，不参与构建）
src/assets/fonts/noto-sans-sc-subset-regular.woff2         1,400,404 B = 1.34 MB
src/assets/fonts/noto-sans-sc-subset-bold.woff2            1,454,052 B = 1.39 MB
src/assets/fonts/OFL.txt                                  6,657 B（OFL-1.1 全文 + 本项目字体说明）
src/assets/fonts/fonts.d.ts                                  565 B（`*.woff2?url` 的类型声明，见 §3 第 9 条）
```

### 1.2 修改

```
src/export/renderHTML.ts   + 字体懒加载（?url / fetch / base64 / @font-face 生成）、字体栈接入、runtime cfg 换字段
src/export/styleSheet.ts   + EMBED_FONT_FAMILY 常量、buildStyleSheet(doc, fontFaceCss)、字体栈前置 "APE Embed"
src/export/runtime.ts      - 去掉 theme.fonts 缺字检查；+ 只检查 document.fonts.check('16px "APE Embed"')
src/components/TopBar.tsx  + 导出前 await loadFontFaceCss()、失败写出原因并中止、按钮 title 体积提示、导出后顶栏显示实际体积
README.md                  + 「第三方字体」一节；+ v1.1 进度行与产物体积表；已知限制里的「导出不嵌字体」改成字集覆盖说明
PROGRESS.md                + 第九节（v1.1 能力表 / 字体供应链 / 坑 15—18）；版本号 → v1.1
package.json               + devDependencies: subset-font ^2.10.0（仅构建期用：harfbuzz WASM 版 hb-subset）
package-lock.json          随之更新
```

**没有动**：`src/model/*`、`src/store/*`、`src/components/NodeView.tsx`（只 `import` 它的 `textBoxStyle / resolveColor / valignToFlex / alignToFlex`）、
`src/components/Present.tsx`、`src/App.tsx`、`src/styles.css`。

### 1.3 字体身份（subset 后的 name 表实测）

| 项 | 值 |
|---|---|
| 字体名 | `Noto Sans SC`（nameID 1）/ `NotoSansSC-Regular` · `NotoSansSC-Bold`（nameID 6） |
| 子族 | `Regular` / `Bold`（nameID 2） |
| 版本 | `Version 2.004;hotconv 1.0.118;makeotfexe 2.5.65603`（nameID 5） |
| 版权 | `© 2014-2021 Adobe (http://www.adobe.com/).`（nameID 0） |
| 商标 | `Noto is a trademark of Google Inc.`（nameID 7） |
| 许可 | SIL Open Font License 1.1，`http://scripts.sil.org/OFL`（nameID 13 / 14 已在子集里保留） |
| Reserved Font Name | **无**（nameID 0 只有版权行，没有 RFN 声明）→ 无需改名；产物 CSS family 仍改用自定义的 `"APE Embed"` |
| 上游 | <https://github.com/googlefonts/noto-cjk> · `Sans/SubsetOTF/SC/NotoSansSC-{Regular,Bold}.otf`（8,331,336 / 8,543,168 B） |
| 实际下载 URL | `https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-{Regular,Bold}.otf` |

### 1.4 子集内容

| 段 | 范围 | 码位数 |
|---|---|---|
| 基本拉丁 | U+0020—U+007E | 95 |
| 拉丁补充 | U+00A0—U+00FF | 96 |
| 通用标点 | U+2000—U+206F | 112 |
| CJK 标点 | U+3000—U+303F | 64 |
| 全角字符 | U+FF00—U+FFEF | 240 |
| 汉字 | **GB2312 全部汉字 6,763 字**（非整块 U+4E00-9FFF，理由见 §3.1） | 6,763 |
| 合计 | | **7,370** |

字号映射：Regular → `font-weight: 400`，Bold → `font-weight: 700`，两段 `@font-face`，`font-display: block`，无 `font-synthesis`。

### 1.5 产物里的样子（`temp/v11/export-v11.html` 摘录，base64 已截断）

```css
@font-face {
  font-family: "APE Embed";
  src: url(data:font/woff2;base64,d09GMk9UVE8AFV5UAA8AAAAcdJAAFV33AA…<1.87 MB>) format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: "APE Embed";
  src: url(data:font/woff2;base64,d09GMk9UVE8AFi/kAA8AAAAdARQAFi+JAA…<1.94 MB>) format("woff2");
  font-weight: 700;
  font-style: normal;
  font-display: block;
}
```

```css
font-family: "APE Embed", Inter, "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif;
```

```js
var cfg = {"w":1280,"h":720,"count":1,"embedded":true};
```

---

## 2. 自检输出

### 2.1 `npx tsc --noEmit`

```
=== npx tsc --noEmit ===
stdout: (empty)
exit code: 0
```

### 2.2 `npx vite build`

```
vite v5.4.21 building for production...
transforming...
✓ 67 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                             0.39 kB │ gzip:  0.27 kB
dist/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2  1,400.40 kB
dist/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2     1,454.05 kB
dist/assets/index-ByJ8SVkd.css                             10.36 kB │ gzip:  2.52 kB
dist/assets/index-CBBYLoDw.js                             225.07 kB │ gzip: 72.42 kB
✓ built in 486ms
```

`dist/assets/index-*.js` = 226,889 B = **225.07 kB**（< 240 kB 门限）。字体被 vite 作为**独立资源**发出，没有进 JS。

### 2.3 字体文件

```
noto-sans-sc-subset-regular.woff2   1,400,404 B   1.34 MB
  sha256 27a5fe6ca492b78e307bed65ce2e5900dbaacc09a89d3cfad1ab4e4a0ff57aad
noto-sans-sc-subset-bold.woff2      1,454,052 B   1.39 MB
  sha256 6436a894f0df320649380829948b41bfe1ff46e5f8cd2de73c3486c2e26b61b9
两个文件合计 2.72 MB → 内嵌成 base64 后约 3.63 MB
```

子集化日志（`node scripts/build-font.mjs`）：

```
[charset] 7370 code points (GB2312 hanzi 6763 + 5 base ranges)
[cache] temp\v11\NotoSansSC-Regular.otf (8331336 bytes)
[name] regular: family="Noto Sans SC" style="Regular" version="Version 2.004;hotconv 1.0.118;makeotfexe 2.5.65603" ps="NotoSansSC-Regular"
[subset] regular (default): 8331336 -> 1400404 bytes (1.34 MB) in 6433ms sha256=27a5fe6ca492b78e
[cache] temp\v11\NotoSansSC-Bold.otf (8543168 bytes)
[name] bold: family="Noto Sans SC" style="Bold" version="Version 2.004;hotconv 1.0.118;makeotfexe 2.5.65603" ps="NotoSansSC-Bold"
[subset] bold (default): 8543168 -> 1454052 bytes (1.39 MB) in 5171ms sha256=6436a894f0df3206
two weights: 2.72MB woff2 -> ~3.63MB after base64 data URL
```

### 2.4 真实浏览器验收（Edge headless=new，CDP 真实鼠标，全新 profile）

脚本：`temp/v11/verify2.mjs`（中间产物）；报告：`temp/v11/verify-report.json`；截图：`temp/v11/file-screenshot.png`。

```
=== 1. 打开编辑器 ===
编辑器加载阶段请求 : ["/","/assets/index-CBBYLoDw.js","/assets/index-ByJ8SVkd.css","/favicon.ico"]
  其中 .woff2 请求数 : 0 (应为 0)
导出按钮 title    : "导出单文件 HTML（双击即可放映）· 将内嵌字体，文件约 3.6 MB"
=== 2. 真实鼠标点「导出」 ===
导出阶段请求      : ["/assets/noto-sans-sc-subset-regular-D9DdNc4C.woff2","/assets/noto-sans-sc-subset-bold-BZpfLms4.woff2"]
  其中 .woff2 请求数 : 2 (应为 2)
界面体积提示      : "已导出 3.64 MB（内嵌字体）"
产物              : 3.64 MB, 3820081 bytes
@font-face 块数    : 2 | data:font/woff2 数 : 2 | http(s):// 命中 : 0
=== 3. file:// 打开产物 ===
file:// 自检      : {
  "title": "V11 字体嵌入验收",
  "fontsCheckAPE": true,
  "fontsCheckBoldAPE": true,
  "fontsCheckBogus": true,
  "faces": [
    { "family": "APE Embed", "weight": "400", "status": "loaded" },
    { "family": "APE Embed", "weight": "700", "status": "loaded" }
  ],
  "warnHidden": true,
  "warnDisplay": "none",
  "width400": 505.796875,
  "width700": 510.59375,
  "synthesizedBold": false,
  "bodyFont": "\"APE Embed\", Inter, \"Noto Sans SC\", \"Microsoft YaHei\", system-ui, sans-serif",
  "firstRunFont": "\"APE Embed\", Inter, \"Noto Sans SC\", \"Microsoft YaHei\", system-ui, sans-serif",
  "firstRunWeight": "400",
  "slideCount": 1
}
--- file:// console (共 0 条) ---
(empty)
--- file:// network ---
请求: ["file:///…/temp/v11/export-v11.html","data:...(inline)","data:...(inline)"]
失败: []
```

`file://` Console 原始输出就是**空**：0 条 `console.*`、0 条 `Log.entryAdded`（含 404）、0 条 `Runtime.exceptionThrown`。
Network 只有三样：产物文件本身 + 两个 `data:` 字体（模板里 data URL 字体在 DevTools 里被记成一次 request，属正常）。

### 2.5 放映层回归（S6 第 36 条「srcdoc 与产物逐字相同」）

v1.1 改了 `renderDocHTML` 里字体 CSS 的来源，必须确认没有把 S6 的同源保证弄丢。
脚本 `temp/v11/verify3.mjs`：先真实点一次「导出」（让字体缓存热起来），再按 F5 打开放映层，
读 `iframe.srcdoc` 与导出 Blob 逐字比较。

```
导出 Blob 长度 : 3816250
放映层 : {"present":true,"len":3816250,"hasFontFace":true,"hasDataFont":true}
srcdoc === 导出 Blob : {"equal":true,"srcdocLen":3816250,"blobLen":3816250}
```

即：**导出过一次之后**，放映层与产物仍是同一份字节（含内嵌字体）。
冷启动（本会话还没导出过就按 F5）时放映层不含字体 —— 原因与修法见 §3 第 2 条 / §4 第 3 条。


### 2.6 验收表逐条对照（TASK-V11 第 8 节）

| # | 判据 | 实测 | 结论 |
|---|---|---|---|
| 1 | `src/assets/fonts/` 有 woff2 + `OFL.txt`，单文件 < 4 MB | 1.34 MB / 1.39 MB / OFL.txt 6.6 KB | ✅ |
| 2 | README 有第三方字体声明（名 / 许可 / 来源） | `README.md` §第三方字体 | ✅ |
| 3 | 产物含两段 `@font-face`，src 是 `data:font/woff2;base64,` | `@font-face {` × **2**，`url(data:font/woff2;base64,` × **2** | ✅ |
| 4 | 产物里搜 `http://` / `https://` | **0 / 0** | ✅ |
| 5 | `file://` 打开：中文正常、右下角无缺字提示条 | 截图 `temp/v11/file-screenshot.png`；`#ape-warn` 的 `hidden=true`、`display:none` | ✅ |
| 6 | `document.fonts.check('16px "APE Embed"')` | `true` | ✅ |
| 7 | 产物体积 < 6 MB | **3,820,081 B = 3.64 MB** | ✅ |
| 8 | `dist/assets/*.js` ≤ 240 KB | **225.07 kB**（226,889 B） | ✅ |
| 9 | 导出时 Network 有一次 `.woff2` 请求 | 编辑器加载期 0 次；点导出后 **2 次** | ✅ |
| 10 | 700 用的是真 Bold，不是合成 | 同段文字 400 → 505.796875 px，700 → 510.59375 px（差 4.80 px） | ✅ |
| 11 | `tsc` / `vite build` 双 exit 0 | 见 2.1 / 2.2 | ✅ |
| 12 | `file://` 打开后 Console 零 error、零 404 | 0 条 | ✅ |

第 10 条的判据说明：合成粗体不改 advance width，所以「400 与 700 宽度不同」就是真 Bold 的证据；
反过来说，如果哪天有人把 `@font-face` 的 700 段删了，这条会立刻变成 0 差（`synthesizedBold: true`）。

### 2.7 复现方式

```bash
# 1) 重新生成字体（只需在改字集时跑）
node scripts/build-font.mjs

# 2) 静态检查
npx tsc --noEmit
npx vite build

# 3) 起 preview（验收脚本要求 4173 端口）
npx vite preview --port 4173 --strictPort

# 4) 真浏览器验收：加载期 0 个 woff2 / 导出期 2 个 / file:// 自检 / 截图
node temp/v11/verify2.mjs
```

---

## 3. 我做的假设

1. **汉字字集取 GB2312（6,763 字），不取 U+4E00-9FFF 整块。**
   理由是契约内部打架，实测数据如下（同一台机器、同一份上游字体）：

   | 字集 | 码位数 | 单字重 woff2 | 两字重 base64 后（就是产物体积） | 8#7（< 6 MB） |
   |---|---|---|---|---|
   | 契约 3.3 整块 U+4E00-9FFF | 21,599 | 3.32 MB（还必须砍 hinting + 竖排度量表） | ≈ 8.8 MB | ❌ |
   | GB2312 汉字 | 7,370 | 1.34 / 1.39 MB | ≈ 3.6 MB | ✅ |

   整块方案下**产物必然 > 6 MB**，与 8#7 直接冲突；且整块方案在默认参数下必然 OOM（见 `PROGRESS.md` 坑 15）。
   取 GB2312 后：命中 3.4 节的量级、8#1、8#7、8#8，且 GB2312 是现代简体中文的标准字集（日常文本覆盖 99.7%），
   不是契约明令禁止的「只收文档里出现的字」。整块的开关与代价见 §4 第 1 条。

2. **`renderDocHTML` 保持同步**，字体 CSS 来自进程内缓存 `embeddedFontCss()`；「保证带字体」的路径是
   `await loadFontFaceCss()` → `renderDocHTML()`（顶栏导出就这么做）。这样 `Present.tsx` / `App.tsx` 一行都不用改。
   副作用见 §3 第 3 条与 §4 第 3 条。

3. **只有文档里存在 `text` / `table` 节点时才嵌字体**（复用 `fontsUsedBy`）。纯形状 / 纯图片的册子仍然只有几十 KB ——
   没有文字就没有字体依赖，白塞 3.6 MB 没有意义。

4. **`@font-face` 由 `styleSheet.ts` 承载**，字体 CSS 作为 `buildStyleSheet(doc, fontFaceCss)` 的第一个参数，
   拼在整份样式最前面。理由：`@font-face` 是样式，而 `styleSheet.ts` 本来就负责「排版之外的一切样式」。

5. **family 名用 `"APE Embed"`，但 name 表保持 `Noto Sans SC` 原样**（不 remap）。OFL 只约束「预留字体名」，
   本字体无 RFN；CSS 层换名是为了避免和用户机器上同名的旧版本混排，字体文件内部身份保持不变，署名信息完整。

6. **缺字自检从「查 theme.fonts」改成「查内嵌字体是否就绪」**。`runtime.ts` 里不再有 canvas 字宽探针
   —— 探针的用途是判「族根本没声明」，而内嵌字体一定声明过，`check()` 现在语义正确（声明未加载 → false）。
   同时保留了：`!cfg.embedded` 时不告警（纯形状文档 / 冷启动的放映层不会被误报）。

7. **导出失败就停下报错，不静默降级。** `loadFontFaceCss()` 失败（HTTP 非 2xx / 文件 < 1KB）→ `window.alert`
   说明「没有生成文件」，而不是导出一个不带字体的 HTML。理由：那种文件在别人机器上照样变形，比失败更难排查。

8. **体积提示按契约第 5 节做「title + 导出后提示」**：按钮 title 写死「文件约 3.6 MB」（保守估值，不随文档变化），
   导出成功后顶栏用 `role="status"` 显示实际体积（8 秒后自动消失）。没有二次确认弹窗。

9. **新增 `src/assets/fonts/fonts.d.ts`（565 B）。** 它不在契约 6 节的「允许新建」清单里，但 `?url` 导入必须要有类型声明
   （项目没引 `vite/client`），否则 `tsc` 直接 TS2307。声明只写一条 `declare module '*.woff2?url'`，不引入任何依赖。

10. **子集参数用默认档（保留 hinting 与 OpenType layout 特性）**，只有 `--full-cjk` 才降级到
    `keepFeatures: []` + `noHinting` + 丢 `vhea/vmtx/VORG/MATH`。GB2312 字集用默认参数一次跑通，没必要牺牲渲染质量。

11. **字体请求只发一次**：`fontCssCache` 进程级缓存，失败会清 `pending` 允许重试（成功才落缓存）。

12. **没有为字体加载失败设计「回退到系统字体」分支**（除运行时告警）。契约要的是「带字体的文件」，不是「尽量带」。

---

## 4. 我明确没做的

1. **没收满 U+4E00-9FFF 整块（差 20,992 − 6,763 = 14,229 字）**，代价是 GB2312 以外的生僻字仍会回退。
   开关：`node scripts/build-font.mjs --full-cjk`（脚本会自动切低内存档参数）。
   代价写死在这里，便于决策：单字重 3.32 MB、两字重内嵌后 ≈ 8.8 MB 产物、并且子集里会丢掉 hinting 与竖排度量表。
   若真要两者兼得，需要换掉 harfbuzzjs（65 MB 固定 WASM 堆塞不下 2 万字）或改成「按文档用字子集」——后者被契约 3.3 明确否掉。

2. **没做按文档用字动态子集**（`U+4E00-9FFF` 之外的遗留问题也不用它解决）：契约要求「通用可用」，不是「这一页够用」。

3. **没给放映层加 await**（`App.tsx` / `Present.tsx` 不在允许修改清单）。后果：**本会话第一次导出之前**，
   F5 放映层是不带内嵌字体的（用系统字体栈），导出过一次之后才与产物逐字相同。
   要修只需把 `App.openPresent` 改成 `async` 并先 `await loadFontFaceCss()`——一行 import、两行改动，但越界，留给下一个人。

4. **没实测 Safari / Firefox 的 `file://` 行为**（`document.fonts` 与 data URL 字体的兼容性）。代码里做了降级
   （`check` 不可用 → 视为就绪不误报；`fonts.load` 不可用 → 靠计时器兜底），但**没有证据**，不敢写「已支持」。

5. **没做字的纵向扩展**：CJK 扩展 A（U+3400-4DBF）、兼容区、繁体专用字都没进子集。

6. **没做产物体积的二次确认弹窗**（契约第 5 节明确不要）。

7. **没对 app bundle 做字体相关的体积优化**：字体本来就不进 bundle（225 kB 与 S6 的 225 kB 基本持平），
   所以没加 `preload` / 没改 `vite.config.ts` 的 `assetsInlineLimit`（默认 4 kB，woff2 远大于它，不会被内联成 base64）。

8. **没改编辑器的字体栈**：编辑画布仍然用 `"Inter", "Noto Sans SC", …` 系统栈（装了就一样，没装就回退），
   内嵌字体只在**产物**里生效。也就是说「编辑器里看到的」与「产物里的」在缺字机器上仍可能有细微差别——
   这是「编辑器不下载 3.6 MB 字体」换来的，契约第 4.1 节也是这个取向。

9. **没有把字体 base64 写进任何 TS 常量**（契约 7 节红线）：`?url` 只进口地址，字节在导出时才读。

10. **没有提交 git commit**（未要求；当前改动都还在工作区，`git status` 可见）。
