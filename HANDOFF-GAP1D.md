# HANDOFF-GAP1D — 音视频节点（video / audio）交付

## 1. 完成情况（§1 → §2.4，逐项可验收）

- **§1 契约（types.ts 唯一改动）**：`ChartNode` 后新增 `MediaNode { type:'media'; media:'video'|'audio'; src; poster?; autoplay?; loop?; controls? }`；`Node` 联合末尾加 `| MediaNode`。
- **§2.1 两套渲染**：`NodeView.tsx` 新增 `MediaContent`（`<video>` / `<audio>` 原生标签）+ `case 'media'`；`renderHTML.ts` 新增 `renderMedia` + `case 'media'`。两套共用 `NodeView` 导出的同一套映射：`mediaAttrs(node)`（controls 默认 `node.controls !== false`；autoplay/loop 默认 false；poster 仅 video）+ `mediaVideoStyle`（100% 填满 + `object-fit: contain`）/ `mediaAudioStyle`（宽 100%、高按 box）/ `mediaEmptyStyle` + `MEDIA_EMPTY_TEXT='未选择媒体'`。空 src → 虚线边框占位框（`data-media-empty="true"` + `data-media-kind`），不渲染 <video>/<audio>，不崩。两侧都带 `preload="none"`。
- **§2.2 factory / serialize**：`factory.ts` 新增 `createMediaNode(box = {0,0,640,360}, media = 'video', src = '')` + `MEDIA_KINDS`（面板顺序：video / audio），默认 `controls: true`；`serialize.ts` 的 `normalizeNode` 加 `media` 分支：`oneOf(raw.media, ['video','audio'], 'video')` 枚举校验、`str(raw.src,'')`、`poster` 非空字符串才写、布尔字段 `boolFlex` 容错（`true/false` 与字符串 `"true"/"false"` 都认，其余当没写）。
- **§2.3 UI**：
  - **TopBar**：插入组末尾（关系图之后）加「媒体」按钮 `data-insert-media` → 面板 `data-media-panel` 两个选项 `data-media-kind="video|audio"` → `insertMedia(kind)` 先插空 src 占位节点（video 640×360 / audio 640×72，`avoidOverlap` 居中），`replaceDoc` 整文档替换（applyDoc 一步撤销）后 `setCurrentSlide` 恢复当前页并 `select(node.id)`；面板照 shape/smart 的 fixed + 视口坐标 + 外点/Esc 关闭写法。
  - **Inspector**：新建 `src/components/inspector/MediaSection.tsx`：`data-media-src` 输入框（受控，onChange → patch）、`data-media-file` 隐藏 file input + 「选择文件」按钮（FileReader → data URL，同 `utils/image.ts` 的 readAsDataUrl 写法）、`data-media-autoplay` / `data-media-loop` / `data-media-controls` 三个开关、`data-media-poster`（仅 video）、`data-media-type="video|audio"` 类型切换。Inspector 里 `patchMedia` 走「整文档替换 + 恢复当前页」（同 GAP1B 的 patchChart，因为 ops.assertNode 不认 media）。
  - **⚠️ 顶栏视口**：加按钮后 `scrollWidth=1466 > 1440`（此时 `[data-ape-present]` right=1380 尚在视口内）→ 按老坑把 `.tb-btn` padding 5px→4px 后 `scrollW=1440`、present right=1334 ≤ 1440。e2e 有专门断言 GAP1D-P1-2 复验；GAP3 全组无回归。
  - **styles.css**：追加 `.media-panel` / `.media-panel-title` / `.media-menu-item` / `.media-src-input` 等；`.tb-btn` padding 注释同步。
- **§2.4 PPTX（未改 pptx.ts）**：`pptx.ts` 的 `nodeXml` 有 `default` 分支 → `ctx.unknown.value += 1; return ''`，遇 MediaNode **不崩**，只是跳过并让 `unrecognized` 计数 +1（TopBar 的 notice 会显示「N 个对象未导出」）。已用 e2e 的 GAP1D-P3-7 实测：含 3 个 media 的文档导出 PPTX 成功、无 alert、notice「3 个对象未导出」。**limitation：PPTX 无原生媒体嵌入，media 在 PPTX 里是丢失的（计入 unrecognized）**；PPTX 导入同样不支持 media。按契约没有硬改 pptx.ts。
- **§3 新断言**：`tests/e2e/verify-gap1d.mjs`（`runGap1D`，`groups.mjs` 在 `runGap1C(c)` 之后调用）：GAP1D-P1 插入媒体节点 11 条、GAP1D-P2 媒体 src / 属性 14 条、GAP1D-P3 导出 HTML 7 条、GAP1D-P4 serialize 归一容错 5 条，共 **37 条**。覆盖：插入 video→有占位；改 src→`<video>`；改 audio→`<audio>`；导出 HTML 含 `<video`/`<audio`；空 src 占位不崩；撤销/重做；开关/poster/类型切换；serialize 容错；顶栏视口回归。

## 2. 变更文件清单

允许写范围内，9 改 + 2 新（另交付文档 1 新）：

- 改：`src/model/types.ts`（仅 §1 的 MediaNode + Node 联合）、`src/model/factory.ts`、`src/model/serialize.ts`、`src/components/NodeView.tsx`、`src/export/renderHTML.ts`、`src/components/Inspector.tsx`、`src/components/TopBar.tsx`、`src/styles.css`、`tests/e2e/groups.mjs`
- 新：`src/components/inspector/MediaSection.tsx`、`tests/e2e/verify-gap1d.mjs`
- 新（交付文档）：`HANDOFF-GAP1D.md`
- 未碰：`src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`src/export/pptx.ts`、`electron/*`、`package.json`、既有文档；未 commit / push。

## 3. 验收结果（全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 191 / FAIL 0**（既有 154 全过 + 新增 GAP1D 37 全过） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| 全程未捕获异常 / console.error | 0 |

GAP1D 新增分组：GAP1D-P1 11/11、GAP1D-P2 14/14、GAP1D-P3 7/7、GAP1D-P4 5/5。
顶栏实测：加按钮后 scrollW 1466 → `.tb-btn` padding 4px 后 scrollW=1440 / clientW=1440，`[data-ape-present]` right=1334 ≤ 1440（GAP1D-P1-2），GAP3 组 23/23 全过。

## 4. 交接说明 / 已知约束

- **media 写入必须走 replaceDoc**：`ops.assertNode` 的 switch 没有 `media` 分支（ops.ts 本轮禁改，会 `未知节点类型 media` 抛错）。所以插入（TopBar.insertMedia）和所有 Inspector 修改（Inspector.patchMedia）都走「整文档替换 + `setCurrentSlide(current.id)` 恢复当前页」——同 GAP1B 的 chart 做法，由 applyDoc 记历史、一步撤销。**不要**对 media 节点调 `updateNode`/`setBox`（会抛）。
- **serialize 必须归一**：`saveDoc→toJSON→normalizeDoc` 会丢没写归一分支的节点；`normalizeNode` 的 `case 'media'` 已加（media 非法回落 video、src 非字符串回落 ''、poster 空串不写、布尔字符串容错）。旧文档无 media 分支无影响。
- **渲染 props 映射单一源**：`mediaAttrs` 在 NodeView.tsx 导出，renderHTML 的 renderMedia 直接 import 使用（不另写一份）；样式常量同。修改默认值只改 mediaAttrs 一处。`controls !== false` 才是 true（factory 默认写 controls:true）；autoplay/loop 只认 true。
- **`preload="none"`** 两套都写（编辑器不主动拉媒体；e2e 用 `data:video/mp4;base64,AAAA` 占位 URL，全程零 console.error）。
- **PPTX limitation**：不改 `pptx.ts`，`nodeXml` default 分支不崩（unknown 计数）：`exportDocToPptx` 的 `unrecognized` +1 每节点，TopBar 提示「N 个对象未导出」；**PPTX 无原生媒体嵌入 → media 在 PPTX 导出里丢失**；PPTX 导入不支持 media。详见 GAP1D-P3-7 实测。
- **顶栏 padding**：GAP1C 的 5px 不够容纳「媒体」按钮 → 本次 `.tb-btn` 收到 `0 4px`（styles.css 注释有记录）；如再添按钮先跑 GAP1D-P1-2 / GAP1C-P1-6 看 right 是否仍 ≤1440。
- **e2e 顺序**：`runGap1D(c)` 挂在 groups.mjs 的 `await runGap1C(c);` 之后、全程异常检查之前。它改用了 `c.loadDoc` 后均有 sleep；`[data-media-*]` 都是 data-* 定位不依赖文案。
- 与 `TASK-GAP1E.md` 无关（工作区另出现的未跟踪文件，非本单改动）。
