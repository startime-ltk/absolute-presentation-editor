"use strict";
/**
 * 模型层工厂：创建文档 / 幻灯片 / 节点。
 *
 * 约束：
 * - 纯 TypeScript，不 import react，不碰 DOM。
 * - 每次调用都返回全新对象（含嵌套对象），调用方拿到后可以安全地当作自己的数据。
 * - 类型全部来自 `./types`，本文件不新增、不修改任何契约字段。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDoc = exports.createTableNode = exports.createGroupNode = exports.evenSplit = exports.DEFAULT_TABLE_COL_W = exports.DEFAULT_TABLE_ROW_H = exports.createLineNode = exports.createImageNode = exports.createShapeNode = exports.createTextNode = exports.createSlide = exports.cloneBox = exports.createTextStyle = exports.createTheme = exports.nowIso = exports.DEFAULT_TITLE = exports.DEFAULT_SHAPE = exports.DEFAULT_TEXT_STYLE = exports.DEFAULT_THEME = exports.DEFAULT_PAGE = exports.DOC_VERSION = void 0;
const id_1 = require("../utils/id");
/** 文档 schema 版本。必须与 `Doc.schema` 的字面量类型 `1` 保持一致。 */
exports.DOC_VERSION = 1;
/** 默认画布尺寸（逻辑像素，见项目方案 6.1 第一条硬规则）。 */
exports.DEFAULT_PAGE = { w: 1280, h: 720 };
/** 默认主题。只读语义：文档里请用 createTheme() 拿副本，别直接引用这个对象。 */
exports.DEFAULT_THEME = {
    colors: {
        bg: '#ffffff',
        text: '#191816',
        accent: '#a8442a',
        muted: '#6f6c66',
    },
    fonts: {
        latin: 'Inter',
        cjk: 'Noto Sans SC',
    },
    scale: [48, 32, 24, 18, 14],
};
/** 默认文本样式。文档里请用 createTextStyle() 拿副本。 */
exports.DEFAULT_TEXT_STYLE = {
    size: 24,
    lineHeight: 1.4,
    color: '@text',
    align: 'left',
    valign: 'top',
};
/** 默认形状外观。 */
exports.DEFAULT_SHAPE = {
    shape: 'rect',
    fill: '@accent',
};
/** 默认文档标题。 */
exports.DEFAULT_TITLE = '未命名演示文稿';
/** 当前时刻的 ISO 字符串。序列化、meta 时间戳统一走这里，便于将来替换时钟。 */
const nowIso = () => new Date().toISOString();
exports.nowIso = nowIso;
/** 深拷贝一份默认主题（theme.scale 是元组，必须复制成新数组）。 */
const createTheme = () => {
    const [s0, s1, s2, s3, s4] = exports.DEFAULT_THEME.scale;
    return {
        colors: { ...exports.DEFAULT_THEME.colors },
        fonts: { ...exports.DEFAULT_THEME.fonts },
        scale: [s0, s1, s2, s3, s4],
    };
};
exports.createTheme = createTheme;
/** 复制一份默认文本样式。 */
const createTextStyle = () => ({ ...exports.DEFAULT_TEXT_STYLE });
exports.createTextStyle = createTextStyle;
/** 复制一份盒子，避免调用方与被调用方共享同一个对象引用。 */
const cloneBox = (box) => ({ x: box.x, y: box.y, w: box.w, h: box.h });
exports.cloneBox = cloneBox;
/** 新建一页：无节点、无自定义背景。 */
const createSlide = () => ({
    id: (0, id_1.uid)('s'),
    nodes: [],
    bg: null,
});
exports.createSlide = createSlide;
/** 新建文本节点。默认 size 24 / lineHeight 1.4 / color '@text' / 左对齐 / 顶对齐。 */
const createTextNode = (box) => ({
    id: (0, id_1.uid)('n'),
    type: 'text',
    box: (0, exports.cloneBox)(box),
    runs: [{ t: '' }],
    style: (0, exports.createTextStyle)(),
});
exports.createTextNode = createTextNode;
/** 新建形状节点。默认 rect + 主题强调色填充。 */
const createShapeNode = (box) => ({
    id: (0, id_1.uid)('n'),
    type: 'shape',
    box: (0, exports.cloneBox)(box),
    shape: exports.DEFAULT_SHAPE.shape,
    fill: exports.DEFAULT_SHAPE.fill,
});
exports.createShapeNode = createShapeNode;
/** 新建图片节点。src 必须是可直接放进 <img src> 的地址（data URL 或 http URL）。 */
const createImageNode = (box, src, fit = 'cover') => ({
    id: (0, id_1.uid)('n'),
    type: 'image',
    box: (0, exports.cloneBox)(box),
    src,
    fit,
});
exports.createImageNode = createImageNode;
/** 新建线条节点。默认从左中点到右中点的水平线，端点坐标相对 box。 */
const createLineNode = (box) => ({
    id: (0, id_1.uid)('n'),
    type: 'line',
    box: (0, exports.cloneBox)(box),
    x1: 0,
    y1: Math.round(box.h / 2),
    x2: Math.round(box.w),
    y2: Math.round(box.h / 2),
    stroke: '@text',
    strokeWidth: 2,
    arrow: false,
});
exports.createLineNode = createLineNode;
// ─────────────────────────────────────────────────────────────────────────────
// S4：组合 / 表格
// ─────────────────────────────────────────────────────────────────────────────
/** 表格新增一行时的行高（像素，与任务书 B1「行高 40」一致）。 */
exports.DEFAULT_TABLE_ROW_H = 40;
/** 表格新增一列时的列宽（像素）。 */
exports.DEFAULT_TABLE_COL_W = 120;
/**
 * 把 `total` 均分成 `count` 份，最后一份吃掉除不尽的余数。
 * 保证 `sum(result) === total`（total 不小于 count 时），这样 colWidths / rowHeights
 * 的和恰好等于 box.w / box.h，渲染时不会出现溢出裁切。
 */
const evenSplit = (total, count) => {
    const n = Math.max(1, Math.floor(count));
    const base = Math.max(1, Math.floor(total / n));
    const out = [];
    let used = 0;
    for (let i = 0; i < n; i += 1) {
        const v = i === n - 1 ? Math.max(total - used, 1) : base;
        out.push(v);
        used += v;
    }
    return out;
};
exports.evenSplit = evenSplit;
/**
 * 新建组合节点。
 *
 * `box` 只是占位：真正的包围盒必须由 ops.groupNodes() 从子节点现算（任务书 A3），
 * 所以单独用本工厂造出来的 GroupNode 只适合当“待填的壳”。
 */
const createGroupNode = (box = { x: 0, y: 0, w: 1, h: 1 }, children = []) => ({
    id: (0, id_1.uid)('n'),
    type: 'group',
    box: (0, exports.cloneBox)(box),
    children: children.slice(),
});
exports.createGroupNode = createGroupNode;
/** 新建表格节点：默认 3×3，列宽按 box.w 均分，行高按 box.h 均分，单元格全空。 */
const createTableNode = (box, rows = 3, cols = 3) => {
    const r = Math.max(1, Math.floor(rows));
    const c = Math.max(1, Math.floor(cols));
    const cells = [];
    for (let i = 0; i < r * c; i += 1)
        cells.push({ t: '' });
    return {
        id: (0, id_1.uid)('n'),
        type: 'table',
        box: (0, exports.cloneBox)(box),
        rows: r,
        cols: c,
        colWidths: (0, exports.evenSplit)(box.w, c),
        rowHeights: (0, exports.evenSplit)(box.h, r),
        cells,
        borderColor: '@muted',
        borderWidth: 1,
        fontSize: 14,
    };
};
exports.createTableNode = createTableNode;
/** 新建空文档：1 页、页内无节点、默认主题。 */
const createDoc = (title = exports.DEFAULT_TITLE) => {
    const now = (0, exports.nowIso)();
    return {
        schema: exports.DOC_VERSION,
        meta: { title, created: now, modified: now },
        page: { w: exports.DEFAULT_PAGE.w, h: exports.DEFAULT_PAGE.h },
        theme: (0, exports.createTheme)(),
        slides: [(0, exports.createSlide)()],
    };
};
exports.createDoc = createDoc;
