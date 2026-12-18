# 任务书 · GAP1F：母版（全局母版元素）

> 签发：Lead
> 日期：2026-12-18
> 项目根：`F:\deepseekharne-workspace\absolute-presentation-editor`
> 前置：GAP2D 完成后才派
> ⚠️ 顶栏按钮已挤到极限：**不许往 TopBar 加按钮**（.tb-btn padding 3px）。入口放 Inspector 页面态。

---

## 0. 背景

「母版/版式」在 WPS/PPT 里是全局共享元素（每页都出现）。v2.7 的「版式模板」只做了每页的版式（一次性创建节点）。本轮做**母版轻量版**：**页脚文字 / 页码 / 水印**——文档级设置，所有页自动显示。

## 0. 硬约束

- 运行时依赖不增加；core promise 不变（导出 HTML 必须一致，纯 DOM）
- 契约由 Lead 解锁：`Doc.master?: DocMaster`（可选字段，旧文档照常打开）

---

## 1. 契约改动（唯一允许的 types.ts 改动）

在 `Doc` 接口里加：

```ts
export interface DocMaster {
  footer?: string;        // 页脚文字（每页底部）
  pageNumber?: boolean;   // 显示页码（右下 "n / N"）
  watermark?: string;     // 水印文字（居中斜向、半透明）
}
```
并给 `export interface Doc { ... }` 加 `master?: DocMaster;`（放在 slides 之后）。

`src/model/serialize.ts`：normalizeDoc 保留 master（对象字段：footer/watermark 非空字符串才写、pageNumber 布尔）。

---

## 2. 任务目标

### 2.1 渲染（编辑器 Canvas + 导出 renderHTML 都要，必须一致）
- **页脚**：每页底部居中（或右）小字 `{{master.footer}}`，颜色 `@muted`、10-12px
- **页码**：`pageNumber: true` 时右下角 `n / N`（当前页 / 总页数）
- **水印**：`watermark` 文字，居中大字号（约 36-48px）、旋转 -30deg、透明度 ~0.12、pointer-events:none
- 编辑器 Canvas（`src/components/Canvas.tsx`）也叠一层同样元素（覆盖层、不参与选中）
- 导出 `renderHTML.renderSlide`：同样输出（内联样式或者 styleSheet 里加类）
- **导出 HTML 一致**：同一套 CSS 值（以 Canvas 与 renderHTML 同一份常量为准，最好在工厂/工具函数里定义共享常量）
- 母版元素**不是 Node**：不进入节点数组、不可选中/拖拽、不出现在 selectedIds（Canvas 层可用 pointer-events:none）
- 静态版 `renderStaticHTML` 也会走 renderSlide → 自动带上（可行）

### 2.2 编辑 UI（Inspector 页面态，无选中节点时）
- 「母版」区块：`data-master-footer` 输入框、`data-master-page-number` 复选、`data-master-watermark` 输入框
- 写入走现成的 replaceDoc/applyDoc 一步撤销模式（同 GAP1C transition / GAP2C section 的先例）
- 改完实时反映在 Canvas

### 2.3 其它
- PPTX 导出：不要求做（可原样不改，或把 footer 当文本，量力而行，HANDOFF 说明）
- 新 e2e `tests/e2e/verify-gap1f.mjs` 接 groups.mjs 末尾

---

## 3. 验收标准

- typecheck exit 0、build:desktop exit 0、e2e PASS（既有 + 新断言）、verify-shapes 68/68
- 新断言：设 footer → Canvas 有 footer 文本 + 导出 HTML 有；pageNumber → 每页页码；watermark → 水印元素存在；清空 → 消失；撤销一步

---

## 4. 写作用域

**允许写：** `src/model/types.ts`（§1）、`src/model/serialize.ts`、`src/components/Canvas.tsx`、`src/components/Inspector.tsx`、`src/export/renderHTML.ts`、`src/export/styleSheet.ts`、`src/styles.css`、`tests/e2e/verify-gap1f.mjs`（新）、`tests/e2e/groups.mjs`
**不许碰：** `src/components/TopBar.tsx`、`src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`electron/*`、`package.json`、文档

---

## 5. 交付

写 `HANDOFF-GAP1F.md`（四节），聊天回「已写入 HANDOFF-GAP1F.md」+ e2e 数字。

开始。
