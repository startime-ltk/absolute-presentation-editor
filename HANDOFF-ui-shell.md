# HANDOFF-ui-shell

会话：界面骨架实现（App / TopBar / Inspector / Thumbnails / JsonPanel / styles.css）
时间：2026-12-16

## 1. 文件树

| 路径 | 行数 |
|---|---|
| src/App.tsx | 53 |
| src/components/TopBar.tsx | 117 |
| src/components/Inspector.tsx | 301 |
| src/components/Thumbnails.tsx | 208 |
| src/components/JsonPanel.tsx | 98 |
| src/styles.css | 402 |

附带改动（本会话写了，但不在 6 文件清单内）：`index.html` +1 行 `<link rel="stylesheet" href="/src/styles.css" />`。

## 2. 自检输出

最终一次：

```
$ npx tsc --noEmit
（无输出）
exit=0
```

滑窗记录（并行期，原样）：

```
$ npx tsc --noEmit          # 第 1 次：Canvas.tsx 尚未落盘
src/App.tsx(4,20): error TS2307: Cannot find module './components/Canvas' or its corresponding type declarations.
src/components/Inspector.tsx(289,74): error TS2322: Type 'Partial<{ size: number; lineHeight: number; color: string; align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom"; bold?: boolean | undefined; italic?: boolean | undefined; }>' is not assignable to type '{ size: number; lineHeight: number; color: string; align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom"; bold?: boolean | undefined; italic?: boolean | undefined; }'.
  Types of property 'size' are incompatible.
    Type 'number | undefined' is not assignable to type 'number'.
      Type 'undefined' is not assignable to type 'number'.
```

```
$ npx tsc --noEmit          # 第 2 次：TextEditor.tsx 尚未落盘
src/components/Canvas.tsx(17,24): error TS2307: Cannot find module './TextEditor' or its corresponding type declarations.
exit=1
```

```
$ npx vite build            # 验证样式接线（产物已删）
vite v5.4.21 building for production...
✓ 57 modules transformed.
dist/index.html                   0.39 kB │ gzip:  0.27 kB
dist/assets/index-BOFg9mC-.css    8.92 kB │ gzip:  2.22 kB
dist/assets/index-C8mgyGQB.js   184.21 kB │ gzip: 60.02 kB
✓ built in 405ms
```

浏览器扩展未连接（`EXTENSION_DISCONNECTED`），未做像素级视觉复核；`dist/` 与临时 dev 日志已清理。

关键片段（唯一一处偏离“只传改动的键”的地方，因为 `NodePatch.style` 在类型层要求完整 style）：

```tsx
      {textNode ? (
        <TextSection
          node={textNode}
          theme={theme}
          onStyle={(p) => patch({ style: { ...textNode.style, ...p } })}
        />
      ) : null}
```

## 3. 我做的假设

| 位置 | 我的假设 | 猜错会怎样 |
|---|---|---|
| index.html | CSS 走 `<link rel="stylesheet" href="/src/styles.css">`，不在 App.tsx 里 `import './styles.css'`：tsconfig 无 `allowArbitraryExtensions`、src 下无 `vite-env.d.ts`，CSS 的 TS import 会变成我自己的 TS2307，而补声明文件会超出 6 文件限制 | 若必须由 `main.tsx`/`App.tsx` 以 import 方式加载，需要谁补一个 `src/vite-env.d.ts`，我再删掉 link；当前 dev 与 build 均已验证 |
| Inspector 样式提交 | `{ ...node.style, ...改动键 }` 语义等价于“只改一个键”，store 侧再浅合并一次 | 若契约方要求字面只传单键，需改 `ops.ts` 的 `NodePatch.style` 为 Partial；若改成 Partial，这段展开也照样编译通过 |
| Thumbnails 缩略图 | “真实节点容器”= 从同一份 `Node` 数据渲染绝对定位 DOM，外层 `transform: scale` 缩小；不 import 对方会话的 `NodeView`，避免把我的文件挂在一个正在并行写的模块上；内容区宽 100px（112 − 两侧 6px 内边距） | 若验收要求复用 `NodeView` 做像素级一致，需改 import 并确认它对外暴露的 `zoom` 契约；对方文件未就绪时会把 tsc 拖红 |
| 右侧栏 JSON 面板 | 同栏上下分割：`.json-panel` 固定 260px，`.inspector` 占余高各自滚动；`showJson=false` 时卸载 | 若要求底部通栏抽屉，需要把 `<JsonPanel />` 从 `aside` 移到第三个 flex 行并改 `.json-panel` 为横向通栏，属结构性小改 |
| TopBar 缩放 | 按 `ZOOM_STEPS` 跳档（10/25/50/75/100/125/150/200/300/400%），`−/+` 走相邻档，中间按钮重置 100%，到档位两端按钮置灰 | 若要求连续 10% 步进，改成 `zoom ± 0.1` 交给 `setZoom` clamp，只动 TopBar 一个文件 |
| Inspector 未选中/多选 | 单选显示属性；0 选显示页面尺寸 + 主题色板 + 元素数；≥2 选沿用同一面板并加一行“已选中 N 个对象” | 若多选要批量改几何/样式，需新增面板；store 的 `setBox`/`updateNode` 都是单 id 语义，得走 `moveMany` 或循环调用 |
| 颜色输入 | 模型里的 `@text/@accent/@bg/@muted` 只做显示解析（回退到主题对应色），一进面板不回写；只有用户主动改色才写入 hex | 若要求面板里就把 `@` 引用归一成 hex，会造成“没动过的文档也变脏”，落盘 diff 全红 |

## 4. 我明确没做的

1. 没有碰 `src/model/*`、`src/store/*`、`src/components/Canvas.tsx`、`NodeView.tsx`、`TextEditor.tsx`，也没有为 CSS import 补 `vite-env.d.ts`。
2. 撤销按钮只是 `disabled` 占位（`title="S5 实现"`），没有接历史栈；也没有做删除节点/复制粘贴/键盘快捷键（Delete 已在 Canvas 侧）。
3. 没有给 Inspector 做多选批量编辑、等比缩放锁、图层顺序、对齐分布面板；缩略图也没有拖拽排序。
4. 没有做视觉回归：浏览器扩展未连接，只验证了 tsc 与 vite build，未截图比对间距与配色。
5. 没有写 README、测试、注释式 TODO；也没有新增任何依赖或 UI 组件库。
