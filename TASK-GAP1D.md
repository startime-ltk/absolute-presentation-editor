# 任务书 · GAP1D：音视频节点（video / audio）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：v2.6.0 已发（HEAD c807533，e2e 154/154）

---

## 0. 硬约束

- 核心承诺「同一文件任何环境看起来一样」—— 用原生 `<video>` / `<audio>`，不引第三方播放器
- 运行时依赖不增加
- 契约由 Lead 解锁：加 `MediaNode` + 并入 `Node` 联合（§1）

---

## 1. 契约改动（唯一允许的 types.ts 改动）

在 ChartNode 后加：

```ts
export interface MediaNode extends BaseNode {
  type: 'media';
  media: 'video' | 'audio';
  src: string;              // data URL 或 http(s) URL
  poster?: string;          // video 封面（data URL，可选）
  autoplay?: boolean;
  loop?: boolean;
  controls?: boolean;       // 默认 true
}
```

`Node` 联合末尾加 `| MediaNode`。

---

## 2. 任务目标

### 2.1 渲染两套（NodeView.tsx + renderHTML.ts 的 renderMedia）
- video：`<video src=... controls={node.controls !== false} autoplay? loop? poster? style 填满 box（object-fit: contain）>`
- audio：`<audio src=... controls ...>`（高度按 box，宽度 100%）
- 编辑器里也照常用原生标签（不需要「点击才加载」的复杂逻辑）
- 空 src → 占位框（虚线边框 + 「未选择媒体」文字），不崩
- 两套渲染一致（同一套 props 映射）

### 2.2 factory / serialize
- `createMediaNode(box, media='video', src='')`（默认 box 16:9 的 640×360 之类）
- serialize：normalize 加 media 分支（media 枚举校验，布尔/字符串容错）

### 2.3 UI
- **插入**：TopBar 插入组末尾加「媒体」按钮（`data-insert-media`）→ 面板两个选项（`data-media-kind="video|audio"`）→ 点击先插入占位节点（空 src）或直接弹文件选择
  - 文件选择用 FileReader 读成 data URL（参照 `src/utils/image.ts` 的 readAsDataUrl 写法）；也支持直接在 Inspector 输 URL
- **Inspector**：新 `src/components/inspector/MediaSection.tsx`：src 输入框（`data-media-src`）、选择文件、autoplay/loop/controls 开关（`data-media-autoplay` 等）
- **⚠️ 顶栏视口**：之前两次加按钮把 `[data-ape-present]` 挤出 1440 视口（坑 72/74）。这次加按钮后**必须**复验 `document.querySelector('[data-ape-present]').getBoundingClientRect().right <= 1440`，超了就调 `.tb-btn` padding 或按钮文案。

### 2.4 PPTX
- 导出：媒体 → 文本摘要（如「视频: <src 前缀>」）或跳过；**如实标注 limitation**（PPTX 无原生媒体嵌入）
- 导入：不支持

---

## 3. 验收标准

- typecheck exit 0、build:desktop exit 0
- e2e PASS（既有 154 + 新断言）
- verify-shapes 68/68 不回归
- 新断言 `tests/e2e/verify-gap1d.mjs`（groups.mjs 末尾挂）：至少
  - 插入 video → NodeView 有 `<video>` 元素；插入 audio → `<audio>`
  - 改 src（Inspector）→ 元素 src 变
  - 导出 HTML 含 `<video` / `<audio`
  - 空 src 占位不崩
  - 撤销可用

---

## 4. 写作用域

**允许写：** `src/model/types.ts`（§1）、`src/model/factory.ts`、`src/model/serialize.ts`、`src/components/NodeView.tsx`、`src/export/renderHTML.ts`、`src/components/Inspector.tsx`、`src/components/inspector/MediaSection.tsx`（新）、`src/components/TopBar.tsx`、`src/styles.css`、`tests/e2e/verify-gap1d.mjs`（新）、`tests/e2e/groups.mjs`
**不许碰：** `src/model/ops.ts`、`src/store/*`、`src/components/canvas/*`、`src/components/Present.tsx`、`src/export/pptx.ts`、`electron/*`、`package.json`、文档

---

## 5. 交付

写 `HANDOFF-GAP1D.md`（四节），聊天回「已写入 HANDOFF-GAP1D.md」+ e2e 数字。

开始。
