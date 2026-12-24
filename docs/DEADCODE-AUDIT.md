# APE 死代码 / 未使用导出审计（v3.24.0，2026-12-24）

方法：扫描 src/**/*.ts(x) 的 `export (const|let|var|function|class|interface|type|enum) NAME`，
在 src 内按词边界统计引用（含声明本身，减去 1）。

## 结果

- 扫描前：导出符号 355，**未使用导出 7** → 已删除：
  - `IconTemplate`（src/components/icons.tsx）
  - `NODE_ANIM_NAMES`（src/components/NodeView.tsx）
  - `isPrinting`（src/export/print.ts）
  - `MASTER_EL_ATTR`（src/export/styleSheet.ts）
  - `getCurrentPath`（src/storage/desktop.ts）
  - `hasOriginalSrc`（src/utils/crop.ts）
  - `idSeqValue`（src/utils/id.ts）
- 扫描后：未使用导出 0

## 备注

- 本审计只看 src 静态引用（不判 dynamic import / 字符串引用）；删除后 tsc 0 + e2e 全绿复核。
- 未做自动 lint/格式化改造，避免与既有风格冲突。