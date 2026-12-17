"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// ─────────────────────────────────────────────────────────────────────────────
// 以下只是备注，不是代码，也不属于契约。上面的定义一个字都没有改。
//
// 1. 上面 `LineNode` 的 `x1: number; y1: number; x2: number; y2: number;` 写在一行、
//    `Box` 与 `Doc.meta` / `Doc.page` 用内联对象类型，与 6.2 节原文一致，故保留。
// 2. 若要更细的语义，可以在将来引入 `type TextAlign = 'left' | 'center' | 'right'`
//    之类的别名供 `style.align` / `TableCell.align` 共用。但那会改变本文件的导出面，
//    属于契约变更，必须由契约负责人统一改并通知所有会话重读，不能由实现方自行加。
// 3. `TableCell.cells` 长度恒为 rows * cols、`colWidths` 长度恒为 cols，这类约束
//    是运行时不变量，不适合塞进类型层；应在 factory.ts / ops.ts 里用断言守住。
// 4. `BaseNode.type: string` 与各子接口的字面量 `type` 是冗余的，但这是"宽基类 + 窄子类"
//    的常见写法：基类 `type: string` 让 `BaseNode` 可独立使用，子接口再收窄成字面量。
//    不要为"消除冗余"把 `BaseNode.type` 改成联合类型。
// 5. `Doc.schema: 1` 是字面量版本号，不是 `number`。迁移代码里判断版本时必须先窄化类型。
// ─────────────────────────────────────────────────────────────────────────────
