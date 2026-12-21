/**
 * tests/e2e/fixtures.mjs — 确定性场景（S15 固化）
 *
 * 所有断言用的文档都在这里构造，坐标写死、不靠插入位置的偶然性。
 * 四象限 PNG 用纯 zlib 手写（不联网、不加依赖），落在 os.tmpdir()，不污染工作区。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export const NOW = '2026-12-17T00:00:00.000Z';
export const THEME = {
  colors: { bg: '#ffffff', text: '#161b20', accent: '#0e7490', muted: '#5f6b73' },
  fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  scale: [48, 32, 24, 18, 14],
};

export const near = (a, b, tol = 0.6) => typeof a === 'number' && Math.abs(a - b) <= tol;

export const shape = (id, x, y, w, h, fill = '@muted') => ({
  id, type: 'shape', box: { x, y, w, h }, shape: 'rect', fill,
});
export const textNode = (id, x, y, w, h, t, size = 24) => ({
  id, type: 'text', box: { x, y, w, h }, runs: [{ t }],
  style: { size, lineHeight: 1.4, color: '@text', align: 'left', valign: 'top' },
});
export const lineNode = (id, x, y, w, h) => ({
  id, type: 'line', box: { x, y, w, h }, x1: 0, y1: Math.round(h / 2), x2: w, y2: Math.round(h / 2),
  stroke: '@muted', strokeWidth: 2, arrow: false,
});
export const tableNode = (id, x, y, w, h) => ({
  id, type: 'table', box: { x, y, w, h }, rows: 3, cols: 3,
  colWidths: [120, 120, 120], rowHeights: [40, 40, 40],
  cells: Array.from({ length: 9 }, () => ({ t: '' })),
  borderColor: '@muted', borderWidth: 1, fontSize: 14,
});
export const slide = (id, nodes) => ({ id, bg: null, nodes });

/** 单页文档。 */
export const docOf = (nodes, title = 'S15 E2E') => ({
  schema: 1,
  meta: { title, created: NOW, modified: NOW },
  page: { w: 1280, h: 720 },
  theme: THEME,
  slides: [slide('s-1', nodes)],
});

/** 多页文档。 */
export const docOfSlides = (slides, title = 'S15 E2E') => ({
  schema: 1,
  meta: { title, created: NOW, modified: NOW },
  page: { w: 1280, h: 720 },
  theme: THEME,
  slides,
});

/** 组合场景：组内文本 + 组内表格 + 组外文本（来自 s14-a/verify.mjs）。 */
export const groupDoc = () => docOf([
  {
    id: 'T1', type: 'text', box: { x: 120, y: 120, w: 320, h: 80 }, parentId: 'G1',
    runs: [{ t: '组内文本' }],
    style: { size: 24, lineHeight: 1.4, color: '@text', align: 'left', valign: 'middle' },
  },
  { ...tableNode('TB1', 120, 260, 360, 120), parentId: 'G1' },
  {
    id: 'T2', type: 'text', box: { x: 620, y: 120, w: 300, h: 80 }, parentId: null,
    runs: [{ t: '组外文本' }],
    style: { size: 24, lineHeight: 1.4, color: '@text', align: 'left', valign: 'middle' },
  },
  { id: 'G1', type: 'group', box: { x: 120, y: 120, w: 360, h: 260 }, children: ['T1', 'TB1'] },
]);

// ── DOM 读数工具 ───────────────────────────────────────────────────────────

/** 节点的文档盒（style left/top/width/height，单位 px）。 */
export const boxOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const s = el.style;
  return { x: parseFloat(s.left), y: parseFloat(s.top), w: parseFloat(s.width), h: parseFloat(s.height) };
})()`);

/** 节点屏幕中心。 */
export const centerOfNode = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

/** 手柄屏幕中心。 */
export const handleCenter = (c, id, key) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"] [data-handle="${key}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

/** 缩放层：屏幕左上角 + 缩放比（层宽 = 1280*z）。 */
export const layerInfo = (c) => c.eval(`(() => {
  const el = document.querySelector('.canvas-layer');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, z: r.width / 1280 };
})()`);

/** 文档坐标点 → 屏幕坐标点。 */
export const docToScreen = (layer, dx, dy) => ({ x: layer.x + dx * layer.z, y: layer.y + dy * layer.z });

/** 单元格屏幕矩形。 */
export const cellsOf = (c) => c.eval(`Array.from(document.querySelectorAll('[data-cell-index]')).map((el) => {
  const r = el.getBoundingClientRect();
  return { idx: Number(el.getAttribute('data-cell-index')), cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
})`);

/** 选中环判据（坑 3）：选中环是子节点上的 outline: Npx solid，不是 className。 */
export const selInfo = (c, ids) => c.eval(`(() => {
  const res = {};
  for (const id of ${JSON.stringify(ids)}) {
    const el = document.querySelector('[data-node-id="' + id + '"]');
    if (!el) { res[id] = null; continue; }
    const ring = Array.from(el.children).some((ch) =>
      ch.style && /\\d+px solid/.test(ch.style.outline || '') && ch.style.outline !== 'none');
    res[id] = { ring, handles: el.querySelectorAll('[data-handle]').length };
  }
  return res;
})()`);

export const editorState = (c) => c.eval(`(() => {
  const t = document.querySelector('[data-text-editor="true"]');
  const cell = document.querySelector('[data-cell-editor="true"]');
  const host = t || cell;
  return { text: !!t, cell: !!cell, focused: !!(host && host.contains(document.activeElement)) };
})()`);

export const kv = (c, key) => c.eval(`(() => {
  const row = Array.from(document.querySelectorAll('.kv')).find((el) => {
    const k = el.querySelector('.kv-k');
    return k !== null && (k.textContent || '').trim() === ${JSON.stringify(key)};
  });
  return row === null ? null : (row.querySelector('.kv-v') || { textContent: null }).textContent;
})()`);

export const savedDoc = (c) => c.getDoc();

export const nodeOf = (doc, id) => {
  if (!doc) return null;
  for (const s of doc.slides) for (const n of s.nodes) if (n.id === id) return n;
  return null;
};
export const tableOf = (doc) => {
  if (!doc) return null;
  for (const s of doc.slides) for (const n of s.nodes) if (n.type === 'table') return n;
  return null;
};
export const imageOf = (doc) => {
  if (!doc) return null;
  for (const s of doc.slides) for (const n of s.nodes) if (n.type === 'image') return n;
  return null;
};

// ── 四象限测试图（纯 zlib，无依赖）──────────────────────────────────────────

const QUAD = [
  [214, 48, 44],   // 左上 红
  [38, 176, 78],   // 右上 绿
  [40, 78, 200],   // 左下 蓝
  [240, 200, 60],  // 右下 黄
];
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
};

/** 生成 400×300 四象限 PNG，返回绝对路径（放 os.tmpdir()）。 */
export function makeQuadPng() {
  const W = 400;
  const H = 300;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y += 1) {
    const row = y * (W * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < W; x += 1) {
      const q = (y < H / 2 ? 0 : 2) + (x < W / 2 ? 0 : 1);
      const [r, g, b] = QUAD[q];
      const i = row + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255;
    }
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const file = path.join(os.tmpdir(), 'ape-e2e-quad.png');
  fs.writeFileSync(file, png);
  return file;
}

/** 颜色近似（裁剪像素采样）。 */
export const colorNear = (a, b, tol = 26) => Array.isArray(a) && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= tol);
