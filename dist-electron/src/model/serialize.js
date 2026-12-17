"use strict";
/**
 * 序列化：JSON 存取 + 逐层归一（normalize）。
 *
 * 设计原则：
 * - 读入方向（fromJSON / loadDoc）**永不抛错**：外部数据可能是任何东西，
 *   坏一处只降级一处，不能让整份文档打不开。
 * - 写出方向（toJSON）先归一，保证落盘的东西自己一定是合法的。
 * - 归一顺序：Doc → Slide → Node → Box / TextRun / Theme。
 * - schema 不是 1 时返回 null，交由上层决定是迁移还是丢弃——本文件不猜。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveDoc = exports.loadDoc = exports.fromJSON = exports.toJSON = exports.normalizeDoc = exports.STORAGE_KEY = void 0;
const factory_1 = require("./factory");
const id_1 = require("../utils/id");
/** localStorage 键名。带版本后缀，将来升 schema 时开新键、不覆盖老数据。 */
exports.STORAGE_KEY = 'ape.doc.v1';
// ─────────────────────────────────────────────────────────────────────────────
// 基础取值器：非法值一律回退默认
// ─────────────────────────────────────────────────────────────────────────────
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const asRecord = (v) => (isObj(v) ? v : {});
const str = (v, fallback) => (typeof v === 'string' ? v : fallback);
const finiteNum = (v) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
/** 有限数字，且不低于 min。 */
const numMin = (v, min, fallback) => {
    const n = finiteNum(v);
    if (n === undefined)
        return fallback;
    return n < min ? min : n;
};
/**
 * 必须 > 0 的量（字号、行高、列宽）：非有限或 <= 0 时回退默认，
 * 而不是夹到下限——字号 -1 没有「夹成 1」的合理解释，只能当非法值丢弃。
 */
const positiveOr = (v, fallback) => {
    const n = finiteNum(v);
    return n !== undefined && n > 0 ? n : fallback;
};
/** >= min 的整数，向上取整到整数边界。 */
const intMin = (v, min, fallback) => {
    const n = finiteNum(v);
    if (n === undefined)
        return fallback;
    const i = Math.trunc(n);
    return i < min ? min : i;
};
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const oneOf = (v, allowed, fallback) => {
    if (typeof v !== 'string')
        return fallback;
    return allowed.includes(v) ? v : fallback;
};
const ALIGNS = ['left', 'center', 'right'];
const VALIGNS = ['top', 'middle', 'bottom'];
const SHAPES = ['rect', 'ellipse', 'triangle'];
const FITS = ['cover', 'contain'];
const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);
// ─────────────────────────────────────────────────────────────────────────────
// Box
// ─────────────────────────────────────────────────────────────────────────────
/** 盒子归一：x/y 允许负数（对象可以部分出画布），宽高下限 1。 */
const normalizeBox = (raw, fallback) => {
    const src = asRecord(raw);
    return {
        x: finiteNum(src.x) ?? fallback.x,
        y: finiteNum(src.y) ?? fallback.y,
        w: numMin(src.w, 1, fallback.w),
        h: numMin(src.h, 1, fallback.h),
    };
};
// ─────────────────────────────────────────────────────────────────────────────
// TextRun / TableCell / Theme
// ─────────────────────────────────────────────────────────────────────────────
const normalizeRun = (raw) => {
    const src = asRecord(raw);
    const run = { t: str(src.t, '') };
    const b = bool(src.b);
    if (b !== undefined)
        run.b = b;
    const i = bool(src.i);
    if (i !== undefined)
        run.i = i;
    if (typeof src.color === 'string')
        run.color = src.color;
    return run;
};
const normalizeRuns = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0)
        return [{ t: '' }];
    return raw.map(normalizeRun);
};
const normalizeCell = (raw) => {
    const src = asRecord(raw);
    const cell = { t: str(src.t, '') };
    const rowspan = finiteNum(src.rowspan);
    if (rowspan !== undefined && rowspan >= 1)
        cell.rowspan = Math.trunc(rowspan);
    const colspan = finiteNum(src.colspan);
    if (colspan !== undefined && colspan >= 1)
        cell.colspan = Math.trunc(colspan);
    if (typeof src.align === 'string')
        cell.align = oneOf(src.align, ALIGNS, 'left');
    if (typeof src.valign === 'string')
        cell.valign = oneOf(src.valign, VALIGNS, 'top');
    const bold = bool(src.bold);
    if (bold !== undefined)
        cell.bold = bold;
    return cell;
};
/** 主题归一：缺哪个补哪个，scale 固定为 5 个 > 0 的数字。 */
const normalizeTheme = (raw) => {
    const src = asRecord(raw);
    const base = (0, factory_1.createTheme)();
    const colors = asRecord(src.colors);
    const fonts = asRecord(src.fonts);
    const scale = Array.isArray(src.scale) ? src.scale : [];
    return {
        colors: {
            bg: str(colors.bg, base.colors.bg),
            text: str(colors.text, base.colors.text),
            accent: str(colors.accent, base.colors.accent),
            muted: str(colors.muted, base.colors.muted),
        },
        fonts: {
            latin: str(fonts.latin, base.fonts.latin),
            cjk: str(fonts.cjk, base.fonts.cjk),
        },
        scale: [
            numMin(scale[0], 1, base.scale[0]),
            numMin(scale[1], 1, base.scale[1]),
            numMin(scale[2], 1, base.scale[2]),
            numMin(scale[3], 1, base.scale[3]),
            numMin(scale[4], 1, base.scale[4]),
        ],
    };
};
const baseFields = (src, fallbackBox) => {
    const out = {
        id: str(src.id, '') || (0, id_1.uid)('n'),
        box: normalizeBox(src.box, fallbackBox),
    };
    const rotate = finiteNum(src.rotate);
    if (rotate !== undefined)
        out.rotate = rotate;
    if (src.parentId === null)
        out.parentId = null;
    else if (typeof src.parentId === 'string' && src.parentId.length > 0)
        out.parentId = src.parentId;
    const locked = bool(src.locked);
    if (locked !== undefined)
        out.locked = locked;
    const opacity = finiteNum(src.opacity);
    if (opacity !== undefined)
        out.opacity = clamp01(opacity);
    return out;
};
const normalizeTextStyle = (raw) => {
    const src = asRecord(raw);
    const d = (0, factory_1.createTextStyle)();
    const style = {
        size: positiveOr(src.size, d.size),
        lineHeight: positiveOr(src.lineHeight, d.lineHeight),
        color: str(src.color, d.color),
        align: oneOf(src.align, ALIGNS, d.align),
        valign: oneOf(src.valign, VALIGNS, d.valign),
    };
    const bold = bool(src.bold);
    if (bold !== undefined)
        style.bold = bold;
    const italic = bool(src.italic);
    if (italic !== undefined)
        style.italic = italic;
    return style;
};
/** 定长数字数组：长度不足用 fallback 补齐，超长截断。 */
const normalizeSizes = (raw, length, fallback) => {
    const src = Array.isArray(raw) ? raw : [];
    const out = [];
    for (let i = 0; i < length; i += 1) {
        out.push(positiveOr(src[i], fallback));
    }
    return out;
};
/**
 * 单元格定长化。
 * 注意这里是「修复」而不是「拒绝」：读外部数据时 cells 长度不对要补齐/截断，
 * 补完再交给 ops 的不变量校验。真正拒绝非法表格的责任在 ops.ts。
 */
const normalizeCells = (raw, total) => {
    const src = Array.isArray(raw) ? raw : [];
    const out = [];
    for (let i = 0; i < total; i += 1) {
        out.push(normalizeCell(src[i]));
    }
    return out;
};
const normalizeNode = (raw) => {
    if (!isObj(raw))
        return null;
    const type = str(raw.type, '');
    switch (type) {
        case 'text': {
            const f = baseFields(raw, { x: 0, y: 0, w: 240, h: 48 });
            const node = {
                ...f,
                type: 'text',
                runs: normalizeRuns(raw.runs),
                style: normalizeTextStyle(raw.style),
            };
            return node;
        }
        case 'image': {
            const f = baseFields(raw, { x: 0, y: 0, w: 320, h: 180 });
            const node = {
                ...f,
                type: 'image',
                src: str(raw.src, ''),
                fit: oneOf(raw.fit, FITS, 'cover'),
            };
            const radius = finiteNum(raw.radius);
            if (radius !== undefined)
                node.radius = Math.max(0, radius);
            return node;
        }
        case 'shape': {
            const f = baseFields(raw, { x: 0, y: 0, w: 160, h: 160 });
            const node = {
                ...f,
                type: 'shape',
                shape: oneOf(raw.shape, SHAPES, 'rect'),
                fill: str(raw.fill, '@accent'),
            };
            if (typeof raw.stroke === 'string')
                node.stroke = raw.stroke;
            const strokeWidth = finiteNum(raw.strokeWidth);
            if (strokeWidth !== undefined)
                node.strokeWidth = Math.max(0, strokeWidth);
            const radius = finiteNum(raw.radius);
            if (radius !== undefined)
                node.radius = Math.max(0, radius);
            return node;
        }
        case 'line': {
            const f = baseFields(raw, { x: 0, y: 0, w: 200, h: 2 });
            const node = {
                ...f,
                type: 'line',
                x1: finiteNum(raw.x1) ?? 0,
                y1: finiteNum(raw.y1) ?? 0,
                x2: finiteNum(raw.x2) ?? f.box.w,
                y2: finiteNum(raw.y2) ?? 0,
                stroke: str(raw.stroke, '@text'),
                strokeWidth: numMin(raw.strokeWidth, 0, 1),
                arrow: bool(raw.arrow) ?? false,
            };
            return node;
        }
        case 'group': {
            const f = baseFields(raw, { x: 0, y: 0, w: 320, h: 200 });
            const node = {
                ...f,
                type: 'group',
                children: Array.isArray(raw.children)
                    ? raw.children.filter((c) => typeof c === 'string' && c.length > 0)
                    : [],
            };
            return node;
        }
        case 'table': {
            const f = baseFields(raw, { x: 0, y: 0, w: 400, h: 200 });
            const rows = intMin(raw.rows, 1, 1);
            const cols = intMin(raw.cols, 1, 1);
            const node = {
                ...f,
                type: 'table',
                rows,
                cols,
                colWidths: normalizeSizes(raw.colWidths, cols, Math.max(f.box.w / cols, 0.1)),
                rowHeights: normalizeSizes(raw.rowHeights, rows, Math.max(f.box.h / rows, 0.1)),
                cells: normalizeCells(raw.cells, rows * cols),
                borderColor: str(raw.borderColor, '@muted'),
                borderWidth: numMin(raw.borderWidth, 0, 1),
                fontSize: positiveOr(raw.fontSize, 14),
            };
            return node;
        }
        default:
            return null;
    }
};
// ─────────────────────────────────────────────────────────────────────────────
// Slide / Doc
// ─────────────────────────────────────────────────────────────────────────────
/**
 * 幻灯片归一：
 * - 节点逐个归一，无法识别的整块丢弃（不污染整份文档）；
 * - 节点 id 去重，撞车的那一个重新发号；
 * - parentId 指向不存在的节点时提升为顶层（parentId = null），不丢内容；
 * - group.children 里已不存在的 id 摘掉。
 */
const normalizeSlide = (raw) => {
    if (!isObj(raw))
        return null;
    const rawNodes = Array.isArray(raw.nodes) ? raw.nodes : [];
    const alive = new Set();
    const nodes = [];
    for (const item of rawNodes) {
        const node = normalizeNode(item);
        if (!node)
            continue;
        if (alive.has(node.id))
            node.id = (0, id_1.uid)('n');
        alive.add(node.id);
        nodes.push(node);
    }
    const repaired = nodes.map((n) => {
        const parent = n.parentId;
        if (typeof parent === 'string' && !alive.has(parent)) {
            return { ...n, parentId: null };
        }
        return n;
    });
    const cleaned = repaired.map((n) => {
        if (n.type !== 'group')
            return n;
        const children = n.children.filter((c) => alive.has(c));
        return children.length === n.children.length ? n : { ...n, children };
    });
    const slide = {
        id: str(raw.id, '') || (0, id_1.uid)('s'),
        nodes: cleaned,
    };
    if (typeof raw.bg === 'string')
        slide.bg = raw.bg;
    else if (raw.bg === null)
        slide.bg = null;
    return slide;
};
/**
 * 文档归一（对外可见的 normalizeDoc，toJSON 也走它）。
 * slides 非数组或归一后为空 → 整体回退为空白文档。
 */
const normalizeDoc = (raw) => {
    const src = asRecord(raw);
    const rawSlides = src.slides;
    if (!Array.isArray(rawSlides) || rawSlides.length === 0)
        return (0, factory_1.createDoc)();
    const seenSlides = new Set();
    const slides = [];
    for (const item of rawSlides) {
        const slide = normalizeSlide(item);
        if (!slide)
            continue;
        if (seenSlides.has(slide.id))
            continue;
        seenSlides.add(slide.id);
        slides.push(slide);
    }
    if (slides.length === 0)
        return (0, factory_1.createDoc)();
    const meta = asRecord(src.meta);
    const page = asRecord(src.page);
    const now = (0, factory_1.nowIso)();
    return {
        schema: factory_1.DOC_VERSION,
        meta: {
            title: str(meta.title, factory_1.DEFAULT_TITLE),
            created: str(meta.created, now),
            modified: str(meta.modified, now),
        },
        page: {
            w: numMin(page.w, 1, factory_1.DEFAULT_PAGE.w),
            h: numMin(page.h, 1, factory_1.DEFAULT_PAGE.h),
        },
        theme: normalizeTheme(src.theme),
        slides,
    };
};
exports.normalizeDoc = normalizeDoc;
// ─────────────────────────────────────────────────────────────────────────────
// 读写入口
// ─────────────────────────────────────────────────────────────────────────────
/** 序列化：先归一再输出，缩进 2 空格，便于 JsonPanel 直接展示与 diff。 */
const toJSON = (doc) => JSON.stringify((0, exports.normalizeDoc)(doc), null, 2);
exports.toJSON = toJSON;
/**
 * 反序列化。
 * 解析失败、顶层不是对象、schema 不等于 1 → 一律返回 null（不猜、不迁移）。
 */
const fromJSON = (str0) => {
    if (typeof str0 !== 'string' || str0.length === 0)
        return null;
    let parsed;
    try {
        parsed = JSON.parse(str0);
    }
    catch {
        return null;
    }
    if (!isObj(parsed))
        return null;
    if (parsed.schema !== factory_1.DOC_VERSION)
        return null;
    return (0, exports.normalizeDoc)(parsed);
};
exports.fromJSON = fromJSON;
/** 从 localStorage 读。任何异常（隐私模式、配额、坏 JSON）都返回 null。 */
const loadDoc = () => {
    if (typeof localStorage === 'undefined')
        return null;
    let raw = null;
    try {
        raw = localStorage.getItem(exports.STORAGE_KEY);
    }
    catch {
        return null;
    }
    if (raw === null || raw.length === 0)
        return null;
    return (0, exports.fromJSON)(raw);
};
exports.loadDoc = loadDoc;
/** 写 localStorage。返回是否写成功，调用方可以据此提示「本地保存不可用」。 */
const saveDoc = (doc) => {
    if (typeof localStorage === 'undefined')
        return false;
    try {
        localStorage.setItem(exports.STORAGE_KEY, (0, exports.toJSON)(doc));
        return true;
    }
    catch {
        return false;
    }
};
exports.saveDoc = saveDoc;
