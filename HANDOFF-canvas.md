# HANDOFF-canvas

会话：APE 画布实现（Canvas / NodeView / TextEditor）

## 1. 文件树

```
absolute-presentation-editor/src/components/Canvas.tsx      397 行
absolute-presentation-editor/src/components/NodeView.tsx    454 行
absolute-presentation-editor/src/components/TextEditor.tsx  102 行
```

未被本会话修改（只读参考）：`src/model/types.ts`、`src/model/ops.ts`、`src/model/factory.ts`、`src/model/serialize.ts`、`src/store/docStore.ts`、`src/store/uiStore.ts`。

## 2. 自检输出

```
=== line counts ===
Canvas.tsx 397
NodeView.tsx 454
TextEditor.tsx 102
=== tsc ===
exit=0
```

```
> findstr /N /C:"from 'react'" src\model\types.ts src\model\ops.ts
OK 无匹配
```

```
> findstr /N /C:"react" src\model\types.ts src\model\ops.ts
src\model\ops.ts:6: * - 不 import react，不碰 DOM（见项目方案 5.2「模型层是纯函数」）。
```

（首轮写盘时用 PowerShell `Get-Content | -replace | Set-Content` 改过 NodeView.tsx 一行，把中文注释编码写坏（GBK 误解码成乱码）；已整文件重写为 UTF-8 无 BOM，并复检 `锛|鈹|鐨|閫夋|鑺傜偣` 无残留。）

## 3. 我做的假设

| 位置 | 我的假设 | 猜错会怎样 |
|---|---|---|
| `Canvas.tsx` 默认导出不接受 props | App.tsx 现状是 `<Canvas />` 无参，画布所需 doc / slide / zoom / 选区 / 编辑态全部从 docStore + uiStore 自行订阅 | 若上级改成 `<Canvas slideId={...}/>`，tsc 立即报参数不匹配；订阅逻辑无需改，只加参数即可 |
| `toModel` 用 `.canvas-layer` 的 `getBoundingClientRect()`，而不是 `.canvas-page` | styles.css（他人文件）给 `.canvas-page` 加了 `border: 1px solid`，用 page 的 rect 会让文档坐标整体偏 1px | 若日后给 layer 加 padding / 偏移，映射会再次偏移，需改回测量 page 的 padding box |
| `textBoxStyle(node, theme = DEFAULT_THEME)` 加了可选第二参数 | 契约要求单参签名，但函数体必须输出已解析的 `color`（支持 `@text`），单参调用仍合法 | 若判定签名不符，去掉默认值、两处调用方都显式传 theme 即可（当前恰好都已显式传） |
| 线段箭头 `::after` 样式用组件内 `<style>` 注入，颜色/尺寸走 `--ape-color`/`--ape-arrow` 变量 | 不能改 styles.css，但要求用 `::after` 画三角 | 若 styles.css 日后也定义 `.ape-line-arrow`，同名规则叠加、后写者胜，箭头颜色或尺寸可能被覆盖（不影响功能） |
| 拖拽组合时按「选中集 → 递归补 parentId 子节点」展开；`locked` 节点可选中、不参与位移 | 原文只要求把子节点一并放进 moves；types.ts 未定义 locked 语义，按 PowerPoint 习惯取「锁定=不可移动、可选中」 | 若产品定义锁定=完全不可选，锁定节点上会出现选中环，需改 `movableIds` 与 pointerdown 分支 |
| 空白按下：无 Shift 清空选区并框选，有 Shift 保留原选区并加选 | 与 PowerPoint / Figma 一致 | 若要求 Shift 框选为减选，结果会多选中本不该选的节点 |
| 编辑态由 Canvas 在 layer 末尾叠加 `TextEditor`，`NodeView` 只负责隐藏文字 | 避开 `NodeView ↔ TextEditor` 循环 import | 若某处直接渲染 NodeView 而不经 Canvas，编辑态只会看到空盒、没有输入框 |
| 双击仅 `type === 'text'` 进编辑，其他类型无动作 | 原文只写「双击文本节点」 | 若要求双击形状也能编辑内部文字，需补分支 |
| 表格是基础网格，`colspan`/`rowspan` 不合并 | 原文只要求按 colWidths/rowHeights 出网格 + cell.t + 边框 | 带合并的表格会渲染成多个独立格、内容重复占位 |

### 需要特别看的一处（10–20 行）

`toModel` 故意测量缩放层而不是画布页面，这是全文件唯一「不按字面要求写」的地方：

```tsx
  const toModel = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = layerRef.current ?? pageRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return { x: (clientX - rect.left) / z, y: (clientY - rect.top) / z };
    },
    [z],
  );
```

`.canvas-layer` 带 `transform: scale(zoom)`，其 `rect.width` 已是 `page.w * zoom`，除以 zoom 正是文档坐标，且左上角就是文档原点，不受 `.canvas-page` 上 1px 边框影响。公式仍是要求里的 `(clientX - rect.left) / zoom`。

## 4. 我明确没做的

1. 缩放手柄 / 旋转点不可拖动：只画出来（`pointerEvents: 'none'`），pointerdown 接管留 S3。
2. 没做节点创建入口：未调用 `addText` / `addShape`（因此也没有「插入后立刻 select(id)」这条路径需要验证）。
3. 没做组合 / 解组、层级调整（上移下移、置顶置底）、复制粘贴、对齐吸附、参考线与标尺。
4. 没改 App.tsx / TopBar / Inspector / Thumbnails / JsonPanel / styles.css，也没写 README 与测试。
5. 没做行内富文本编辑（runs 的 b/i/color）：编辑态只按行切片回写纯文本 `{t}`，进入编辑后再退出会丢掉 run 级样式。
