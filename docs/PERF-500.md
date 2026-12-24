# 500 页大文档压测（v3.26.4，2026-12-25）

## 方法

- 构建 `dist-desktop` → `vite preview --port 4175`
- headless Edge (`--remote-debugging-port=9350`) CDP 驱动
- `docOfSlides(500 页，每页 1 个 textNode)` → `c.loadDoc(doc)` → 等 500ms → 统计

## 结果

| 指标 | 500 页 | 200 页基准（e2e W-101） |
|---|---|---|
| loadMs（loadDoc → 缩略图全部挂载） | **2239** | 2036 |
| `.thumb-frame` 挂载数 | 500 | 200 |
| `[data-thumb-index]` 数 | 500 | 200 |
| usedJSHeapSize | 9 MB | — |
| 点第 500 页缩略图到切页 | 309 ms | — |

结论：500 页 2.2s 可加载，缩略图 500 全挂载，无崩溃，时间近似线性（200→500 页只涨 10%）。
