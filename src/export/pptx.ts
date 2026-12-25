import type { ChartNode, Doc, ImageNode, LineNode, MediaNode, Node, ShapeNode, Slide, TableNode, TextNode } from '../model/types';
import { resolveColor, SHAPE_NAMES } from '../components/NodeView';
import { tableCellGrid } from '../model/ops';
import { resolveCellFill } from '../model/conditionalFormat';
import { buildZip } from './zip';
import type { ZipEntry } from './zip';

export const PX_TO_EMU = 9525;
const emu = (px: number): number => Math.round(px * PX_TO_EMU);
const fontSz = (px: number): number => Math.round(px * 0.75 * 100);
const linePct = (times: number): number => Math.round(times * 100000);

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const TABLE_URI = 'http://schemas.openxmlformats.org/drawingml/2006/table';
const TABLE_STYLE_GUID = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';

export const META_PREFIX = 'APEX1:';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const bytesToBase64 = (bytes: Uint8Array): string => {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
};

const nodeMeta = (node: Node): string => META_PREFIX + bytesToBase64(new TextEncoder().encode(JSON.stringify(node)));

const colorHex = (value: string, doc: Doc): string => {
  const raw = resolveColor(value, doc.theme);
  const s = raw.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return m[1].toUpperCase();
  m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return `${m[1][0]}${m[1][0]}${m[1][1]}${m[1][1]}${m[1][2]}${m[1][2]}`.toUpperCase();
  m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(s);
  if (m) {
    const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `${hex(+m[1])}${hex(+m[2])}${hex(+m[3])}`.toUpperCase();
  }
  return '000000';
};

interface MediaInfo {
  path: string;
  ext: string;
  bytes: Uint8Array | null;
  url: string | null;
  /** v3.6.8：image / video / audio（决定 content-type 与 XML 引用形态）。 */
  kind: 'image' | 'video' | 'audio';
}

const MIME_EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif',
  'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp',
  // v3.6.8：视频 / 音频
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogv', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
  'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/aac': 'aac',
};

/** v3.6.8：扩展名 → OOXML 的 ContentType（图片沿用旧逻辑，音视频用真实 MIME）。 */
const MEDIA_CONTENT_TYPE: Record<string, string> = {
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac',
};

const dataUrlParts = (src: string): { mime: string; bytes: Uint8Array } | null => {
  const m = /^data:([^;,]+);base64,(.*)$/is.exec(src);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return { mime: m[1].toLowerCase(), bytes: out };
  } catch {
    return null;
  }
};

const TRANSPARENT_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

const collectMedia = (doc: Doc): {
  infos: MediaInfo[];
  indexBySrc: Map<string, number>;
  /** v3.6.8：video/audio 节点的内嵌媒体（与图片分开编号）。 */
  embedded: MediaInfo[];
  /** v3.6.8：媒体节点 id → 其内嵌媒体 part。 */
  embeddedByNode: Map<string, MediaInfo>;
} => {
  const infos: MediaInfo[] = [];
  const indexBySrc = new Map<string, number>();
  const embedded: MediaInfo[] = [];
  const embeddedByNode = new Map<string, MediaInfo>();
  for (const slide of doc.slides) {
    for (const node of slide.nodes) {
      // v3.6.8：video/audio 节点走内嵌媒体收集（空 src 跳过）。
      if (node.type === 'media') {
        const mn = node as MediaNode;
        if (typeof mn.src !== 'string' || mn.src.length === 0) continue;
        const parsed = dataUrlParts(mn.src);
        if (!parsed) continue; // 外链媒体无法内嵌（保持文本摘要降级）
        const kind: MediaInfo['kind'] = mn.media === 'audio' ? 'audio' : 'video';
        const ext = MIME_EXT[parsed.mime] ?? (kind === 'audio' ? 'mp3' : 'mp4');
        const info: MediaInfo = { path: `ppt/media/media${embedded.length + 1}.${ext}`, ext, bytes: parsed.bytes, url: null, kind };
        embedded.push(info);
        embeddedByNode.set(mn.id, info);
        continue;
      }
      if (node.type !== 'image') continue;
      const src = (node as ImageNode).src;
      if (indexBySrc.has(src)) continue;
      const parsed = dataUrlParts(src);
      if (parsed) {
        const ext = MIME_EXT[parsed.mime] ?? 'png';
        const idx = infos.length;
        infos.push({ path: `ppt/media/image${idx + 1}.${ext}`, ext, bytes: parsed.bytes, url: null, kind: 'image' });
        indexBySrc.set(src, idx);
      } else if (/^https?:\/\//i.test(src)) {
        const idx = infos.length;
        infos.push({ path: `ppt/media/image${idx + 1}.png`, ext: 'png', bytes: null, url: src, kind: 'image' });
        indexBySrc.set(src, idx);
      } else {
        const idx = infos.length;
        infos.push({ path: `ppt/media/image${idx + 1}.png`, ext: 'png', bytes: TRANSPARENT_PNG, url: null, kind: 'image' });
        indexBySrc.set(src, idx);
      }
    }
  }
  return { infos, indexBySrc, embedded, embeddedByNode };
};

// ─────────────────────────────────────────────────────────────────────────────
// 节点 → OOXML。cNvPr@descr 带 APE 元数据，shapeId 由调用方统一分配。
// ─────────────────────────────────────────────────────────────────────────────

/** cNvPr：shapeId 是本 slide 内唯一正整数；descr 编码原节点 JSON 供精确导回。 */
const cNvPr = (node: Node, sid: number): string =>
  `<p:cNvPr id="${sid}" name="${esc(node.type + ':' + node.id)}" descr="${esc(nodeMeta(node))}"/>`;

const xfrm = (box: { x: number; y: number; w: number; h: number }): string =>
  `<a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm>`;

const rotXfrm = (box: { x: number; y: number; w: number; h: number }, deg: number): string =>
  `<a:xfrm rot="${Math.round(deg * 60000)}"><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm>`;

const alignCode = (a: 'left' | 'center' | 'right' | undefined): string =>
  a === 'center' ? 'ctr' : a === 'right' ? 'r' : 'l';
const anchorCode = (v: 'top' | 'middle' | 'bottom' | undefined): string =>
  v === 'middle' ? 'ctr' : v === 'bottom' ? 'b' : 't';

/** 文本 → p:sp + txBody（真文本，演示程序里可选中/搜索/编辑）。 */
const textXml = (node: TextNode, doc: Doc, sid: number): string => {
  const bodyPr = `<a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchorCode(node.style.valign)}"/>`;
  const pPr =
    `<a:pPr algn="${alignCode(node.style.align)}"><a:lnSpc><a:spcPct val="${linePct(node.style.lineHeight)}"/></a:lnSpc></a:pPr>`;
  const runs = node.runs
    .map((run) => {
      const color = run.color ? colorHex(run.color, doc) : colorHex(node.style.color, doc);
      const b = run.b ?? node.style.bold;
      const i = run.i ?? node.style.italic;
      const rPr =
        `<a:rPr lang="zh-CN" sz="${fontSz(node.style.size)}"${b ? ' b="1"' : ''}${i ? ' i="1"' : ''}>` +
        `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` +
        `<a:latin typeface="${esc(doc.theme.fonts.latin)}"/><a:ea typeface="${esc(doc.theme.fonts.cjk)}"/></a:rPr>`;
      const pieces = run.t.split('\n');
      return pieces
        .map((piece, k) => (k > 0 ? '<a:br/>' : '') + (piece.length > 0 ? `<a:r>${rPr}<a:t xml:space="preserve">${esc(piece)}</a:t></a:r>` : ''))
        .join('');
    })
    .join('');
  const txBody = `<p:txBody>${bodyPr}<a:lstStyle/><a:p>${pPr}${runs}</a:p></p:txBody>`;
  const spPr = `${node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box)}` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln>`;
  return `<p:sp><p:nvSpPr>${cNvPr(node, sid)}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${spPr}</p:spPr>${txBody}</p:sp>`;
};

/**
 * GAP1A：APE shape → OOXML `<a:prstGeom prst="...">`。
 * 写成 Record 是为了让 types.ts 新增字面量时编译器逼这里补映射，不会静默退化成 rect。
 * 反向表由它派生，两边永远配对。
 */
export const APE_SHAPE_TO_OOXML: Readonly<Record<ShapeNode['shape'], string>> = {
  rect: 'rect',
  ellipse: 'ellipse',
  triangle: 'triangle',
  diamond: 'diamond',
  hexagon: 'hexagon',
  star5: 'star5',
  arrowRight: 'rightArrow',
  arrowLeft: 'leftArrow',
  arrowUp: 'upArrow',
  arrowDown: 'downArrow',
  chevron: 'chevron',
  callout: 'wedgeRoundRectCallout',
  cross: 'cross',
  trapezoid: 'trapezoid',
  parallelogram: 'parallelogram',
  cylinder: 'cylinder',
  cloud: 'cloud',
  // v3.5：扩展形状映射到最接近的 OOXML prstGeom
  pentagon: 'homePlate',
  heptagon: 'heptagon',
  octagon: 'octagon',
  star4: 'star4',
  star6: 'star6',
  star8: 'star8',
  arrowLeftRight: 'leftRightArrow',
  arrowUpDown: 'upDownArrow',
  chevronRight: 'chevron',
  chevronLeft: 'chevron',
  roundRect: 'roundRect',
  roundTriangle: 'triangle',
  donut: 'donut',
  lightning: 'lightningBolt',
  heart: 'heart',
};

/** OOXML prst → APE shape（无元数据的标准 PPTX 走这条还原）。
 *  只用原 17 种的反向映射：新扩展形状里有多个映射到同一 prst（如 chevronRight/chevronLeft → chevron），
 *  若参与反向会覆盖原 chevron 的导入结果。 */
export const OOXML_TO_APE_SHAPE: Readonly<Record<string, ShapeNode['shape']>> = Object.fromEntries(
  Object.entries(APE_SHAPE_TO_OOXML)
    .filter(([ape]) => SHAPE_NAMES.includes(ape as ShapeNode['shape']))
    .map(([ape, prst]) => [prst, ape as ShapeNode['shape']]),
);

/** 形状 → p:sp + prstGeom（rect / ellipse / triangle / 形状库全部 17 种）。 */
const shapeXml = (node: ShapeNode, doc: Doc, sid: number): string => {
  const prst = APE_SHAPE_TO_OOXML[node.shape] ?? 'rect';
  const fill = `<a:solidFill><a:srgbClr val="${colorHex(node.fill, doc)}"/></a:solidFill>`;
  const line =
    node.stroke && node.stroke.length > 0 && (node.strokeWidth ?? 0) > 0
      ? `<a:ln w="${emu(node.strokeWidth ?? 1)}"><a:solidFill><a:srgbClr val="${colorHex(node.stroke, doc)}"/></a:solidFill></a:ln>`
      : '<a:ln><a:noFill/></a:ln>';
  const xf = node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box);
  return `<p:sp><p:nvSpPr>${cNvPr(node, sid)}<p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${xf}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}${line}</p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>`;
};

/** 图片 → p:pic + a:blip（rid 指向本页 rel）。 */
const imageXml = (node: ImageNode, sid: number, rid: string): string =>
  `<p:pic><p:nvPicPr>${cNvPr(node, sid)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr>${node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

/** 线条 → p:cxnSp + prstGeom="line"（箭头 → a:tailEnd）。 */
const lineXml = (node: LineNode, doc: Doc, sid: number): string => {
  const flipH = node.x2 < node.x1 ? ' flipH="1"' : '';
  const flipV = node.y2 < node.y1 ? ' flipV="1"' : '';
  const arrow = node.arrow ? '<a:tailEnd type="triangle" w="med" len="med"/>' : '';
  const ln = `<a:ln w="${emu(Math.max(1, node.strokeWidth))}"><a:solidFill><a:srgbClr val="${colorHex(node.stroke, doc)}"/></a:solidFill>${arrow}</a:ln>`;
  const xf = `<a:xfrm${flipH}${flipV}><a:off x="${emu(node.box.x)}" y="${emu(node.box.y)}"/><a:ext cx="${emu(node.box.w)}" cy="${emu(node.box.h)}"/></a:xfrm>`;
  return `<p:cxnSp><p:nvCxnSpPr>${cNvPr(node, sid)}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>` +
    `<p:spPr>${xf}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${ln}</p:spPr></p:cxnSp>`;
};

const cellBorders = (node: TableNode, doc: Doc): string => {
  const w = Math.max(0, emu(node.borderWidth));
  if (w === 0) return '<a:lnL><a:noFill/></a:lnL><a:lnR><a:noFill/></a:lnR><a:lnT><a:noFill/></a:lnT><a:lnB><a:noFill/></a:lnB>';
  const fill = `<a:solidFill><a:srgbClr val="${colorHex(node.borderColor, doc)}"/></a:solidFill>`;
  const side = (tag: string) => `<a:${tag} w="${w}">${fill}</a:${tag}>`;
  return side('lnL') + side('lnR') + side('lnT') + side('lnB');
};

/**
 * GAP1B：图表 → 一个文本框摘要（**降级兜底**）。
 *
 * 当图表数据为空或 chart 类型非法时用这条路径；cNvPr@descr 仍带完整节点元数据，导回 APE 不丢。
 * 正常有数据的图表走 chartXml()（原生 c:chart）。
 */
const chartFallbackXml = (node: ChartNode, doc: Doc, sid: number): string => {
  const typeName = node.chart === 'bar' ? '柱状' : node.chart === 'line' ? '折线' : '饼';
  const lines = [`图表：${typeName}`];
  if (Array.isArray(node.data) && node.data.length > 0) {
    for (const d of node.data) {
      const label = d && typeof d.label === 'string' ? d.label : '';
      const value = d && typeof d.value === 'number' && Number.isFinite(d.value) ? d.value : 0;
      lines.push(`${label} ${value}`);
    }
  } else {
    lines.push('（无数据）');
  }
  const fs = node.fontSize !== undefined && node.fontSize > 0 ? node.fontSize : 12;
  const rPr = `<a:rPr lang="zh-CN" sz="${fontSz(fs)}">` +
    `<a:solidFill><a:srgbClr val="${colorHex(doc.theme.colors.text, doc)}"/></a:solidFill></a:rPr>`;
  const body = lines
    .map((line) => `<a:p><a:r>${rPr}<a:t xml:space="preserve">${esc(line)}</a:t></a:r></a:p>`)
    .join('');
  const xf = node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box);
  return `<p:sp><p:nvSpPr>${cNvPr(node, sid)}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${xf}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/><a:lstStyle/>${body}</p:txBody></p:sp>`;
};

/**
 * APE3/#7：媒体节点（video / audio）→ 可编辑文本摘要 + cNvPr@descr 完整元数据。
 * PPTX 没有跨编辑器的原生媒体嵌入等价物（PowerPoint 的 p:video 需要嵌入媒体 blob 与时间轴），
 * 如实降级成文本：类型 + 源（截断）。cNvPr@descr 仍带完整节点（nodeMeta），导回 APE 时媒体不丢。
 */
const mediaXml = (node: MediaNode, doc: Doc, sid: number, ctx: SlideCtx): string => {
  const embedded = ctx.embeddedByNode.get(node.id);
  if (!embedded) {
    // 无内嵌媒体（外链 / 空 src）：保持文本摘要降级，不静默丢。
    const kind = node.media === 'audio' ? '音频' : '视频';
    const src = typeof node.src === 'string' ? node.src : '';
    const lines = [`媒体：${kind}`, src.length > 0 ? `${src.slice(0, 80)}${src.length > 80 ? '…' : ''}` : '（未选择媒体）'];
    const fs = 12;
    const rPr = `<a:rPr lang="zh-CN" sz="${fontSz(fs)}">` +
      `<a:solidFill><a:srgbClr val="${colorHex(doc.theme.colors.text, doc)}"/></a:solidFill></a:rPr>`;
    const body = lines
      .map((line) => `<a:p><a:r>${rPr}<a:t xml:space="preserve">${esc(line)}</a:t></a:r></a:p>`)
      .join('');
    const xf = node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box);
    return `<p:sp><p:nvSpPr>${cNvPr(node, sid)}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xf}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
      `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/><a:lstStyle/>${body}</p:txBody></p:sp>`;
  }
  // v3.6.8：真嵌入 —— 三个 rId（media / 标准 video|audio / poster image），从 200 起避开图片与图表。
  const ridBase = 200 + ctx.mediaRels.length;
  const ridMedia = `rId${ridBase}`;
  const ridStd = `rId${ridBase + 1}`;
  const ridPoster = `rId${ridBase + 2}`;
  const target = `../media/${embedded.path.slice('ppt/media/'.length)}`;
  const isAudio = embedded.kind === 'audio';
  ctx.mediaRels.push(
    { id: ridMedia, type: REL_MEDIA, target },
    { id: ridStd, type: isAudio ? REL_AUDIO : REL_VIDEO, target },
  );
  // poster：用透明 PNG 作封面（音频用小ICON亦可用同一张），作为 image part 写进 zip + rels。
  const posterNo = ++ctx.posterCounter.value;
  const posterName = `ppt/media/poster${posterNo}.png`;
  ctx.mediaRels.push({ id: ridPoster, type: REL_IMAGE, target: `../media/${posterName.slice('ppt/media/'.length)}` });
  ctx.mediaTargets.push({ spid: sid, kind: isAudio ? 'audio' : 'video' });
  ctx.posterParts.push({ name: posterName, data: TRANSPARENT_PNG });
  const xf = node.rotate ? rotXfrm(node.box, node.rotate) : xfrm(node.box);
  const mediaTag = isAudio
    ? `<a:audioFile r:link="${ridStd}" contentType="${embedded.ext === 'mp3' ? 'audio/mpeg' : `audio/${embedded.ext}`}"/>`
    : `<a:videoFile r:link="${ridStd}" contentType="${embedded.ext === 'mp4' ? 'video/mp4' : `video/${embedded.ext}`}"/>`;
  return `<p:pic>` +
    `<p:nvPicPr>${cNvPr(node, sid)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>` +
    `<p:nvPr>${mediaTag}<p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}">` +
    `<p14:media xmlns:p14="${NS_P14}" r:embed="${ridMedia}"/></p:ext></p:extLst></p:nvPr></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${ridPoster}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr>${xf}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `</p:pic>`;
};

/**
 * v3.1.1：原生 OOXML 图表（c:chart）。
 *
 * 数据用 strCache / numCache 内联，**不建 workbook 部件**（避免额外 rels）；
 * 图表作为独立部件 ppt/charts/chartN.xml 写入，幻灯片通过 rId 引用。
 * cNvPr@descr 仍带 APEX1 元数据 → 导回 APE 时图表节点不丢。
 */
const REL_CHART = `${NS_R}/chart`;
const CT_CHART = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';
/** 由图表序号得到部件名（全局编号，1-based）。 */
const chartPartName = (n: number): string => `ppt/charts/chart${n}.xml`;

/** 生成 c:chart 部件的 XML（内联缓存数据）。 */
const buildChartPartXml = (node: ChartNode, doc: Doc): string => {
  const kind = node.chart === 'bar' ? 'barChart' : node.chart === 'line' ? 'lineChart' : 'pieChart';
  const data = (Array.isArray(node.data) ? node.data : []).filter(
    (d) => d && typeof d.value === 'number' && Number.isFinite(d.value),
  );
  const accent = colorHex(doc.theme.colors.accent, doc);
  const catCount = data.length;
  const trendlineXml = node.trendline
    ? `<c:trendline><c:spPr><a:ln w="19050"><a:solidFill><a:srgbClr val="${colorHex(doc.theme.colors.text, doc)}"/></a:solidFill></a:ln></c:spPr>` +
      `<c:trendlineType val="linear"/></c:trendline>`
    : '';
  const secData = (Array.isArray(node.secondaryData) ? node.secondaryData : []).filter(
    (d) => d && typeof d.value === 'number' && Number.isFinite(d.value),
  );
  const combo = kind !== 'pieChart' && secData.length > 0;
  const catBlock = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${catCount + 1}</c:f>` +
    `<c:strCache><c:ptCount val="${catCount}"/>` +
    data.map((d, i) => `<c:pt idx="${i}"><c:v>${esc(typeof d.label === 'string' ? d.label : '')}</c:v></c:pt>`).join('') +
    `</c:strCache></c:strRef></c:cat>`;
  const valBlock = `<c:val><c:numRef><c:f>Sheet1!$B$2:$B$${catCount + 1}</c:f>` +
    `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${catCount}"/>` +
    data.map((d, i) => `<c:pt idx="${i}"><c:v>${d.value}</c:v></c:pt>`).join('') +
    `</c:numCache></c:numRef></c:val>`;
  const ser = `<c:ser><c:idx val="0"/><c:order val="0"/>` +
    `<c:tx><c:strRef><c:f>Sheet1!$B$1</c:f><c:strCache><c:ptCount val="1"/>` +
    `<c:pt idx="0"><c:v>${esc(doc.meta.title || '数据')}</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
    `<c:spPr><a:solidFill><a:srgbClr val="${accent}"/></a:solidFill></c:spPr>` +
    catBlock + valBlock + trendlineXml + `</c:ser>`;
  const secValBlock = `<c:val><c:numRef><c:f>Sheet1!$C$2:$C$${secData.length + 1}</c:f>` +
    `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${secData.length}"/>` +
    secData.map((d, i) => `<c:pt idx="${i}"><c:v>${d.value}</c:v></c:pt>`).join('') +
    `</c:numCache></c:numRef></c:val>`;
  const secSer = `<c:ser><c:idx val="1"/><c:order val="1"/>` +
    `<c:tx><c:strRef><c:f>Sheet1!$C$1</c:f><c:strCache><c:ptCount val="1"/>` +
    `<c:pt idx="0"><c:v>次坐标轴</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
    `<c:spPr><a:ln w="25400"><a:solidFill><a:srgbClr val="B83262"/></a:solidFill></a:ln></c:spPr>` +
    catBlock + secValBlock + `</c:ser>`;
  const secPlot = combo
    ? `<c:lineChart><c:grouping val="standard"/>${secSer}<c:axId val="333333333"/><c:axId val="444444444"/></c:lineChart>`
    : '';
  const plot = kind === 'barChart'
    ? `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${ser}<c:axId val="111111111"/><c:axId val="222222222"/></c:barChart>` + secPlot
    : kind === 'lineChart'
      ? `<c:lineChart><c:grouping val="standard"/>${ser}<c:axId val="111111111"/><c:axId val="222222222"/></c:lineChart>` + secPlot
      : `<c:pieChart><c:varyColors val="0"/>${ser}</c:pieChart>`;
  const axes = kind === 'pieChart' ? '' :
    `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:axPos val="b"/><c:crossAx val="222222222"/></c:catAx>` +
    `<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:axPos val="l"/><c:crossAx val="111111111"/></c:valAx>` +
    (combo
      ? `<c:catAx><c:axId val="333333333"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
        `<c:axPos val="b"/><c:delete val="1"/><c:crossAx val="444444444"/></c:catAx>` +
        `<c:valAx><c:axId val="444444444"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
        `<c:axPos val="r"/><c:crossAx val="333333333"/></c:valAx>`
      : '');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>` +
    `<a:p><a:r><a:rPr lang="zh-CN"/><a:t>${esc(doc.meta.title || '图表')}</a:t></a:r></a:p>` +
    `</c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${axes}</c:plotArea>` +
    `<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
};

/** 原生图表节点 → p:graphicFrame（内部通过 rId 引用 chart 部件）。 */
const chartXml = (node: ChartNode, doc: Doc, sid: number, ctx: SlideCtx): string => {
  const data = Array.isArray(node.data) ? node.data : [];
  const usable = data.length > 0 && data.some((d) => d && typeof d.value === 'number' && Number.isFinite(d.value));
  if (!usable || (node.chart !== 'bar' && node.chart !== 'line' && node.chart !== 'pie')) {
    return chartFallbackXml(node, doc, sid);
  }
  const partNo = ctx.chartCount.value + 1;
  ctx.chartCount.value = partNo;
  // rId 从 100 起，避开图片的 rId2..N 与备注 rId（srcs.length+2）。
  const rid = `rId${99 + partNo}`;
  ctx.chartRels.push({ id: rid, type: REL_CHART, target: `../charts/chart${partNo}.xml` });
  ctx.chartParts.push({ name: chartPartName(partNo), data: new TextEncoder().encode(buildChartPartXml(node, doc)) });
  const b = node.box;
  const xfrmInner = `<a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/>`;
  // p:xfrm 与 a:xfrm 是同名但不同命名空间的元素，直接写 p: 前缀版本。
  const pXfrm = `<p:xfrm${node.rotate ? ` rot="${Math.round(node.rotate * 60000)}"` : ''}>${xfrmInner}</p:xfrm>`;
  return `<p:graphicFrame><p:nvGraphicFramePr>${cNvPr(node, sid)}` +
    `<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    pXfrm +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rid}"/>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`;
};

/** 表格 → p:graphicFrame + a:tbl（gridCol / tr / tc，合并用 span + hMerge/vMerge）。 */
const tableXml = (node: TableNode, doc: Doc, sid: number): string => {
  const grid = tableCellGrid(node);
  const cols = node.colWidths.slice(0, node.cols).map((w) => `<a:gridCol w="${emu(w)}"/>`).join('');
  const rows: string[] = [];
  for (let r = 0; r < node.rows; r += 1) {
    const tcs: string[] = [];
    for (let c = 0; c < node.cols; c += 1) {
      const index = r * node.cols + c;
      if (grid.covered[index]) {
        const owner = grid.ownerAt[index];
        const orow = Math.floor(owner / node.cols);
        const attr = orow === r ? ' hMerge="1"' : ' vMerge="1"';
        tcs.push(`<a:tc${attr}><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody>${cellBorders(node, doc)}</a:tc>`);
        continue;
      }
      const slot = grid.slots.find((s) => s.index === index);
      const span = slot
        ? `${slot.colspan > 1 ? ` gridSpan="${slot.colspan}"` : ''}${slot.rowspan > 1 ? ` rowSpan="${slot.rowspan}"` : ''}`
        : '';
      const cell = node.cells[index];
      const algn = alignCode(cell && cell.align);
      const anchor = anchorCode(cell && cell.valign);
      const txt = esc(cell ? cell.t : '');
      const rPr = `<a:rPr lang="zh-CN" sz="${fontSz(node.fontSize)}"${cell && cell.bold ? ' b="1"' : ''}>` +
        `<a:solidFill><a:srgbClr val="${colorHex(doc.theme.colors.text, doc)}"/></a:solidFill></a:rPr>`;
      const txBody = `<a:txBody><a:bodyPr anchor="${anchor}"/><a:lstStyle/><a:p><a:pPr algn="${algn}"/>` +
        `<a:r>${rPr}<a:t xml:space="preserve">${txt}</a:t></a:r></a:p></a:txBody>`;
      // v3.14.3：动态条件格式实时算底纹（优先于静态 fill）
      const effFill = resolveCellFill(node.cells, node.condRules, index) ?? '';
      const tcFill = effFill
        ? `<a:tcPr><a:solidFill><a:srgbClr val="${colorHex(effFill, doc)}"/></a:solidFill></a:tcPr>`
        : '';
      tcs.push(`<a:tc${span}>${txBody}${tcFill}${cellBorders(node, doc)}</a:tc>`);
    }
    rows.push(`<a:tr h="${emu(node.rowHeights[r] ?? 0)}">${tcs.join('')}</a:tr>`);
  }
  const tbl = `<a:tbl><a:tblPr firstRow="0" bandRow="0"><a:tableStyleId>${TABLE_STYLE_GUID}</a:tableStyleId></a:tblPr>` +
    `<a:tblGrid>${cols}</a:tblGrid>${rows.join('')}</a:tbl>`;
  return `<p:graphicFrame><p:nvGraphicFramePr>${cNvPr(node, sid)}` +
    `<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `${xfrm(node.box)}<a:graphic><a:graphicData uri="${TABLE_URI}">${tbl}</a:graphicData></a:graphic></p:graphicFrame>`;
};

// ─────────────────────────────────────────────────────────────────────────────
// 节点 → spTree（组合递归；未知类型跳过并计数）
// ─────────────────────────────────────────────────────────────────────────────

interface SlideCtx {
  doc: Doc;
  nodeById: Map<string, Node>;
  mediaIndex: Map<string, number>;
  relBase: number;
  nextId: { value: number };
  unknown: { value: number };
  /** v3.1.1：原生图表的 rels（挂到本页 slide.xml.rels）与部件（写入 zip）。 */
  chartRels: Rel[];
  chartParts: ZipEntry[];
  chartCount: { value: number };
  /** v3.6.8：内嵌媒体的 rels 与 timing 目标。 */
  mediaRels: Rel[];
  embeddedByNode: Map<string, MediaInfo>;
  mediaTargets: Array<{ spid: number; kind: 'video' | 'audio' }>;
  /** v3.6.8：poster 图片部件（mediaXml 生成时 push，循环统一写入 zip）。 */
  posterParts: ZipEntry[];
  /** v3.6.8：全局 poster 编号（跨页唯一，保证 mediaXml 与 zip 写入一致）。 */
  posterCounter: { value: number };
  /** v3.10.2：对象进场动画的时间轴目标（nodeXml 依次 push；slideTimingXml 输出 p:timing）。 */
  animTargets: Array<{ spid: number; anim: string; duration?: number; delay?: number; trigger?: string; order?: number }>;
  /** v3.11.4：SmartArt 原生 OOXML diagram 部件与 rels。 */
  diagramRels: Rel[];
  diagramParts: ZipEntry[];
  diagramCount: { value: number };
}

/** 本页所有图片的 src（含组合内），按首次出现顺序去重。 */
const collectSlideImages = (slide: Slide, nodeById: Map<string, Node>): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (node: Node) => {
    if (node.type === 'image') {
      const src = (node as ImageNode).src;
      if (!seen.has(src)) { seen.add(src); out.push(src); }
    } else if (node.type === 'group') {
      for (const cid of (node as Extract<Node, { type: 'group' }>).children) {
        const child = nodeById.get(cid);
        if (child) visit(child);
      }
    }
  };
  for (const node of slide.nodes) visit(node);
  return out;
};

/** v3.11.4：SmartArt 原生 OOXML diagram 部件（data / layout / quickStyle / colors）。 */
const diagramPartName = (n: number, kind: 'data' | 'layout' | 'quickStyle' | 'colors'): string =>
  `ppt/diagrams/${kind}${n}.xml`;

const diagramHeader = (tag: string, uniqueId: string, name: string): string =>
  `${xmlDecl}<dgm:${tag} xmlns:dgm="${NS_DGM}" xmlns:a="${NS_A}" uniqueId="${esc(uniqueId)}" name="${esc(name)}">` +
  `<dgm:title val="${esc(name)}"/><dgm:desc val="APE SmartArt"/>` +
  `<dgm:catLst><dgm:cat type="process" pri="100"/></dgm:catLst>`;

const buildDiagramDataXml = (texts: string[]): string => {
  const points = texts.map((t, i) => {
    const id = i + 1;
    return `<dgm:pt modelId="${id}"><dgm:prSet/><dgm:spPr/>` +
      `<dgm:t><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN"/><a:t xml:space="preserve">${esc(t)}</a:t></a:r></a:p></dgm:t></dgm:pt>`;
  }).join('');
  const cxns = texts.map((_, i) =>
    `<dgm:cxn modelId="${100 + i}" srcId="0" destId="${i + 1}" srcOrd="${i}" destOrd="0" type="parOf"/>`
  ).join('');
  return `${xmlDecl}<dgm:dataModel xmlns:dgm="${NS_DGM}" xmlns:a="${NS_A}"><dgm:ptLst>` +
    `<dgm:pt modelId="0" type="doc"><dgm:prSet/><dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="zh-CN"/></a:p></dgm:t></dgm:pt>` +
    points + `</dgm:ptLst><dgm:cxnLst>${cxns}</dgm:cxnLst><dgm:bg/><dgm:whole/></dgm:dataModel>`;
};

const buildDiagramLayoutXml = (kind: string): string => {
  const uid = `{APE-DIAGRAM-LAYOUT-${kind.toUpperCase()}}`;
  return diagramHeader('layoutDef', uid, `APE ${kind}`) +
    `<dgm:layoutNode name="doc"><dgm:alg type="lin"/><dgm:shape type="rect"/><dgm:presOf axId="0"/>` +
    `<dgm:forEach name="pt"><dgm:layoutNode name="node"><dgm:alg type="tx"/>` +
    `<dgm:shape type="roundRect"/><dgm:presOf axId="0" ptType="node"/></dgm:layoutNode></dgm:forEach>` +
    `</dgm:layoutNode></dgm:layoutDef>`;
};

const buildDiagramQuickStyleXml = (kind: string): string => {
  const uid = `{APE-DIAGRAM-STYLE-${kind.toUpperCase()}}`;
  return diagramHeader('styleDef', uid, `APE ${kind}`) +
    `<dgm:styleLbl name="node">` +
    `<dgm:fillRef idx="1"><a:schemeClr val="accent1"/></dgm:fillRef>` +
    `<dgm:lnRef idx="0"><a:schemeClr val="accent1"/></dgm:lnRef>` +
    `<dgm:effectRef idx="0"><a:schemeClr val="accent1"/></dgm:effectRef>` +
    `<dgm:fontRef idx="minor"><a:schemeClr val="lt1"/></dgm:fontRef>` +
    `<dgm:paragraphRef idx="0"/></dgm:styleLbl></dgm:styleDef>`;
};

const buildDiagramColorsXml = (kind: string): string => {
  const uid = `{APE-DIAGRAM-COLORS-${kind.toUpperCase()}}`;
  const c = (el: string, scheme: string): string => `<dgm:${el}><a:schemeClr val="${scheme}"/></dgm:${el}>`;
  return diagramHeader('colorsDef', uid, `APE ${kind}`) +
    `<dgm:styleLbl name="node">` + c('fillClr', 'accent1') + c('linClr', 'accent1') +
    c('effectClr', 'accent1') + c('textClr', 'lt1') + c('lineClr', 'lt1') +
    `</dgm:styleLbl></dgm:colorsDef>`;
};

/** SmartArt 组合 → p:graphicFrame（dgm:relIds 引四个 diagram 部件）。 */
const smartArtXml = (g: Extract<Node, { type: 'group' }>, sid: number, ctx: SlideCtx): string => {
  const kind = g.smartArt ?? 'process';
  const partNo = ctx.diagramCount.value + 1;
  ctx.diagramCount.value = partNo;
  const baseRid = 500 + (partNo - 1) * 4;
  const rids = [`rId${baseRid}`, `rId${baseRid + 1}`, `rId${baseRid + 2}`, `rId${baseRid + 3}`];
  const targets = ['data', 'layout', 'quickStyle', 'colors'].map((k) => `../diagrams/${k}${partNo}.xml`);
  const types = [REL_DM, REL_LO, REL_QS, REL_CS];
  rids.forEach((id, i) => ctx.diagramRels.push({ id, type: types[i], target: targets[i] }));
  const texts = g.children
    .map((cid) => ctx.nodeById.get(cid))
    .filter((n): n is Node => !!n && n.type === 'text')
    .map((n) => (n as TextNode).runs?.map((r) => r.t).join('') ?? '');
  const encPart = (kind2: 'data' | 'layout' | 'quickStyle' | 'colors', xml: string) =>
    ctx.diagramParts.push({ name: diagramPartName(partNo, kind2), data: new TextEncoder().encode(xml) });
  encPart('data', buildDiagramDataXml(texts));
  encPart('layout', buildDiagramLayoutXml(kind));
  encPart('quickStyle', buildDiagramQuickStyleXml(kind));
  encPart('colors', buildDiagramColorsXml(kind));
  const b = g.box;
  return `<p:graphicFrame><p:nvGraphicFramePr>${cNvPr(g, sid)}` +
    `<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `<p:xfrm><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></p:xfrm>` +
    `<a:graphic><a:graphicData uri="${NS_DGM}"><dgm:relIds xmlns:dgm="${NS_DGM}" ` +
    `r:dm="${rids[0]}" r:lo="${rids[1]}" r:qs="${rids[2]}" r:cs="${rids[3]}"/>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`;
};

const nodeXml = (node: Node, ctx: SlideCtx): string => {
  const sid = ctx.nextId.value++;
  // v3.10.2：对象动画 → 时间轴目标（spid 与 cNvPr@id 同值）
  if (node.anim) ctx.animTargets.push({ spid: sid, anim: node.anim, duration: node.animDuration, delay: node.animDelay, trigger: node.animTrigger, order: (node as { animOrder?: number }).animOrder });
  switch (node.type) {
    case 'text': return textXml(node as TextNode, ctx.doc, sid);
    case 'shape': return shapeXml(node as ShapeNode, ctx.doc, sid);
    case 'image': {
      const idx = ctx.mediaIndex.get((node as ImageNode).src) ?? 0;
      return imageXml(node as ImageNode, sid, `rId${ctx.relBase + idx + 1}`);
    }
    case 'line': return lineXml(node as LineNode, ctx.doc, sid);
    case 'table': return tableXml(node as TableNode, ctx.doc, sid);
    case 'chart': return chartXml(node as ChartNode, ctx.doc, sid, ctx);
    case 'media': return mediaXml(node as MediaNode, ctx.doc, sid, ctx);
    case 'group': {
      const g = node as Extract<Node, { type: 'group' }>;
      // v3.11.4：SmartArt 组合 → 原生 OOXML diagram（graphicFrame + 四个 diagram 部件）
      if (g.smartArt) return smartArtXml(g, sid, ctx);
      // off/ext = 父坐标；chOff/chExt = 子坐标系（APE 子节点用绝对画布坐标，二者同系）。
      const xf = `<a:xfrm><a:off x="${emu(g.box.x)}" y="${emu(g.box.y)}"/><a:ext cx="${emu(g.box.w)}" cy="${emu(g.box.h)}"/>` +
        `<a:chOff x="${emu(g.box.x)}" y="${emu(g.box.y)}"/><a:chExt cx="${emu(g.box.w)}" cy="${emu(g.box.h)}"/></a:xfrm>`;
      const children = g.children
        .map((cid) => ctx.nodeById.get(cid))
        .filter((n): n is Node => !!n)
        .map((n) => nodeXml(n, ctx))
        .join('');
      return `<p:grpSp><p:nvGrpSpPr>${cNvPr(g, sid)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr>${xf}</p:grpSpPr>${children}</p:grpSp>`;
    }
    default:
      ctx.unknown.value += 1;
      return '';
  }
};

/** 一页的 spTree：前两个元素必须依次是 p:nvGrpSpPr、p:grpSpPr。 */
const slideSpTree = (slide: Slide, ctx: SlideCtx): string => {
  const tops = slide.nodes.filter((n) => !n.parentId);
  const body = tops.map((n) => nodeXml(n, ctx)).join('');
  return '<p:spTree>' +
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr/>' + body + '</p:spTree>';
};

// ─────────────────────────────────────────────────────────────────────────────
// 包内各 XML part
// ─────────────────────────────────────────────────────────────────────────────

const xmlDecl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

interface Rel { id: string; type: string; target: string; external?: boolean }
const relsXml = (rels: Rel[]): string =>
  xmlDecl + `<Relationships xmlns="${REL_NS}">` +
  rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('') +
  '</Relationships>';

const contentTypesXml = (slides: number, media: MediaInfo[], noteSlides: number[] = [], chartCount = 0, embedded: MediaInfo[] = [], diagramCount = 0): string => {
  const defaults = new Map<string, string>([
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
  ]);
  for (const m of [...media, ...embedded]) {
    const ct = m.kind === 'image'
      ? (m.ext === 'svg' ? 'image/svg+xml' : m.ext === 'jpg' ? 'image/jpeg' : `image/${m.ext}`)
      : (MEDIA_CONTENT_TYPE[m.ext] ?? (m.kind === 'video' ? 'video/mp4' : 'audio/mpeg'));
    defaults.set(m.ext, ct);
  }
  const overrides: Array<[string, string]> = [
    ['/ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
    ['/ppt/slideMasters/slideMaster1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml'],
    ['/ppt/slideLayouts/slideLayout1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml'],
    ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'],
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ];
  for (let i = 1; i <= slides; i += 1) {
    overrides.push([`/ppt/slides/slide${i}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml']);
  }
  // GAP3：有备注的页才写 notesSlide；有任何一页有备注就配一个 notesMaster。
  for (const i of noteSlides) {
    overrides.push([`/ppt/notesSlides/notesSlide${i}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml']);
  }
  for (let i = 1; i <= chartCount; i += 1) {
    overrides.push([`/${chartPartName(i)}`, CT_CHART]);
  }
  for (let i = 1; i <= diagramCount; i += 1) {
    overrides.push([`/${diagramPartName(i, 'data')}`, CT_DM]);
    overrides.push([`/${diagramPartName(i, 'layout')}`, CT_LO]);
    overrides.push([`/${diagramPartName(i, 'quickStyle')}`, CT_QS]);
    overrides.push([`/${diagramPartName(i, 'colors')}`, CT_CS]);
  }
  if (noteSlides.length > 0) {
    overrides.push(['/ppt/notesMasters/notesMaster1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml']);
  }
  return xmlDecl + `<Types xmlns="${CT_NS}">` +
    Array.from(defaults, ([ext, ct]) => `<Default Extension="${ext}" ContentType="${ct}"/>`).join('') +
    overrides.map(([part, ct]) => `<Override PartName="${part}" ContentType="${ct}"/>`).join('') + '</Types>';
};

/** 主题：写 doc.theme 的字体与颜色（字体嵌入本轮未做，见 HANDOFF）。 */
const themeXml = (doc: Doc): string => {
  const c = (hex: string) => `<a:srgbClr val="${hex}"/>`;
  const accent = colorHex(doc.theme.colors.accent, doc);
  const muted = colorHex(doc.theme.colors.muted, doc);
  const text = colorHex(doc.theme.colors.text, doc);
  const bg = colorHex(doc.theme.colors.bg, doc);
  const latin = esc(doc.theme.fonts.latin);
  const ea = esc(doc.theme.fonts.cjk);
  return xmlDecl + `<a:theme xmlns="${NS_A}" name="APE Theme"><a:themeElements>` +
    `<a:clrScheme name="APE"><a:dk1>${c(text)}</a:dk1><a:lt1>${c(bg)}</a:lt1>` +
    `<a:dk2>${c(muted)}</a:dk2><a:lt2>${c(bg)}</a:lt2>` +
    `<a:accent1>${c(accent)}</a:accent1><a:accent2>${c(muted)}</a:accent2>` +
    `<a:accent3>${c(accent)}</a:accent3><a:accent4>${c(muted)}</a:accent4>` +
    `<a:accent5>${c(accent)}</a:accent5><a:accent6>${c(muted)}</a:accent6>` +
    `<a:hlink>${c(accent)}</a:hlink><a:folHlink>${c(muted)}</a:folHlink></a:clrScheme>` +
    `<a:fontScheme name="APE"><a:majorFont><a:latin typeface="${latin}"/><a:ea typeface="${ea}"/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="${latin}"/><a:ea typeface="${ea}"/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
    `<a:fmtScheme name="APE">` +
    `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
    `<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
    `</a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
};

const slideMasterXml = (): string =>
  xmlDecl + `<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree>` +
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
  '</p:spTree></p:cSld>' +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>';

const slideLayoutXml = (): string =>
  xmlDecl + `<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>` +
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
  '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

const REL_OFFICE_DOC = `${NS_R}/officeDocument`;
const REL_SLIDE = `${NS_R}/slide`;
const REL_SLIDE_MASTER = `${NS_R}/slideMaster`;
const REL_SLIDE_LAYOUT = `${NS_R}/slideLayout`;
const REL_THEME = `${NS_R}/theme`;
const REL_IMAGE = `${NS_R}/image`;
const REL_NOTES_SLIDE = `${NS_R}/notesSlide`;
const REL_NOTES_MASTER = `${NS_R}/notesMaster`;
const REL_VIDEO = `${NS_R}/video`;
const REL_AUDIO = `${NS_R}/audio`;
const REL_MEDIA = 'http://schemas.microsoft.com/office/2007/relationships/media';
const NS_P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
const NS_DGM = 'http://schemas.openxmlformats.org/drawingml/2006/diagram';
const REL_DM = `${NS_R}/diagramData`;
const REL_LO = `${NS_R}/diagramLayout`;
const REL_QS = `${NS_R}/diagramQuickStyle`;
const REL_CS = `${NS_R}/diagramColors`;
const CT_DM = 'application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml';
const CT_LO = 'application/vnd.openxmlformats-officedocument.drawingml.diagramLayout+xml';
const CT_QS = 'application/vnd.openxmlformats-officedocument.drawingml.diagramQuickStyle+xml';
const CT_CS = 'application/vnd.openxmlformats-officedocument.drawingml.diagramColors+xml';
const REL_CORE = 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties';
const REL_APP = `${NS_R}/extended-properties`;

/** v3.6.8：媒体播放控制（p:timing），让 主流演示程序 显示播放控件并点击播放。 */
/** v3.10.2：slide 级 p:timing —— 对象进场动画（mainSeq 序列）+ 媒体播放节点。 */
const ANIM_PRESET: Record<string, number> = {
  fadeIn: 10, slideUp: 2, zoomIn: 23, flyIn: 2, wipeIn: 22, bounceIn: 26, spinIn: 18, dropIn: 47,
  pulse: 6, shake: 5, grow: 9, bounce: 26,
  fadeOut: 10, flyOut: 2, shrinkOut: 23, wipeOut: 22,
  pathLine: 2, pathArc: 26,
};
const ANIM_CLASS: Record<string, 'entr' | 'emph' | 'exit'> = {
  fadeIn: 'entr', slideUp: 'entr', zoomIn: 'entr', flyIn: 'entr', wipeIn: 'entr', bounceIn: 'entr', spinIn: 'entr', dropIn: 'entr',
  pulse: 'emph', shake: 'emph', grow: 'emph', bounce: 'emph',
  fadeOut: 'exit', flyOut: 'exit', shrinkOut: 'exit', wipeOut: 'exit',
  pathLine: 'entr', pathArc: 'entr',
};

const slideTimingXml = (ctx: SlideCtx): string => {
  const anims = ctx.animTargets.slice().sort((a, b) => {
    if (a.order !== undefined && b.order !== undefined) return a.order - b.order || a.spid - b.spid;
    if (a.order !== undefined) return -1;
    if (b.order !== undefined) return 1;
    return 0;
  });
  const media = ctx.mediaTargets;
  if (anims.length === 0 && media.length === 0) return '';
  const parts: string[] = [];
  if (anims.length > 0) {
    // v3.13.0：按 animTrigger 分点击组；click 开新组，with/after 并入当前组。
    const groups: Array<typeof anims> = [];
    for (const t of anims) {
      if ((t.trigger === 'with' || t.trigger === 'after') && groups.length > 0) {
        groups[groups.length - 1].push(t);
      } else {
        groups.push([t]);
      }
    }
    let id = 10;
    const groupXml = groups.map((items) => {
      const g = id; id += 2;
      const effects = items.map((t) => {
        const preset = ANIM_PRESET[t.anim] ?? 10;
        const cls = ANIM_CLASS[t.anim] ?? 'entr';
        const dur = t.duration ?? 420;
        const delay = t.delay ?? 0;
        const a = id; id += 3;
        const trans = cls === 'exit' ? 'out' : 'in';
        const trigger = t.trigger === 'with' ? 'withEffect' : t.trigger === 'after' ? 'afterEffect' : 'clickEffect';
        const cond = trigger === 'afterEffect'
          ? `<p:cond evt="onEnd" delay="${delay}"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`
          : `<p:cond delay="${delay}"/>`;
        return `<p:par><p:cTn id="${a}" presetID="${preset}" presetClass="${cls}" presetSubtype="0" fill="hold" nodeType="${trigger}">` +
          `<p:stCondLst>${cond}</p:stCondLst><p:childTnLst>` +
          `<p:animEffect transition="${trans}" filter="fade"><p:cBhvr><p:cTn id="${a + 1}" dur="${dur}"/>` +
          `<p:tgtEl><p:spTgt spid="${t.spid}"/></p:tgtEl></p:cBhvr></p:animEffect>` +
          `</p:childTnLst></p:cTn></p:par>`;
      }).join('');
      return `<p:par><p:cTn id="${g}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>` +
        `<p:par><p:cTn id="${g + 1}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
        effects + `</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
    }).join('');
    parts.push(`<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${groupXml}</p:childTnLst></p:cTn>` +
      `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
      `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>`);
  }
  const mediaNodes = media.map((t, i) => {
    const tag = t.kind === 'audio' ? 'audio' : 'video';
    return `<p:${tag}${t.kind === 'audio' ? ' isNarration="0"' : ''}><p:cMediaNode vol="80000">` +
      `<p:cTn id="${500 + i * 2}" fill="hold" display="0">` +
      `<p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>` +
      `<p:tgtEl><p:spTgt spid="${t.spid}"/></p:tgtEl></p:cMediaNode></p:${tag}>`;
  }).join('');
  if (mediaNodes) parts.push(mediaNodes);
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">` +
    `<p:childTnLst>${parts.join('')}</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
};

/** v3.26.9：PPTX 兼容补齐 —— 切换效果映射到 p:transition / p:push / p:wipe 等原生节点。 */
const transitionXml = (slide: Slide): string => {
  const t = slide.transition;
  if (!t) return '';
  let inner = '<p:fade/>';
  if (t === 'slide') inner = '<p:push dir="l"/>';
  else if (t === 'wipe') inner = '<p:wipe dir="l"/>';
  else if (t === 'zoom') inner = '<p:zoom/>';
  else if (t === 'dissolve') inner = '<p:dissolve/>';
  else if (t === 'split') inner = '<p:split orient="vert" dir="out"/>';
  return `<p:transition spd="med">${inner}</p:transition>`;
};

const slideXml = (slide: Slide, doc: Doc, ctx: SlideCtx): string => {
  const bg = slide.bg
    ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${colorHex(slide.bg, doc)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`
    : '';
  // v3.26.9：隐藏幻灯片 → show="0"；切换效果 → p:transition
  const showAttr = slide.hidden === true ? ' show="0"' : '';
  return xmlDecl + `<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" xmlns:p14="${NS_P14}"${showAttr}>` +
    `<p:cSld name="${esc('APESLIDE:' + slide.id)}">${bg}${slideSpTree(slide, ctx)}</p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' +
    transitionXml(slide) +
    slideTimingXml(ctx) + '</p:sld>';
};

// ─────────────────────────────────────────────────────────────────────────────
// GAP3：备注（原生 notesSlide）
// ─────────────────────────────────────────────────────────────────────────────

/** 一页的 notesSlide：body 占位符里放备注文本，多行拆成多个 <a:p>。 */
const notesSlideXml = (slide: Slide): string => {
  const paragraphs = (slide.notes ?? '').split('\n');
  const pXml = paragraphs
    .map((line) => `<a:p><a:r><a:rPr lang="zh-CN"/><a:t xml:space="preserve">${esc(line)}</a:t></a:r></a:p>`)
    .join('');
  return (
    xmlDecl +
    `<p:notesSlide xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">` +
    '<p:cSld><p:spTree>' +
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5486400" cy="3017520"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
    '<p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="685800" y="3429000"/><a:ext cx="5486400" cy="5308600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
    `<p:txBody><a:bodyPr/><a:lstStyle/>${pXml}</p:txBody></p:sp>` +
    '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notesSlide>'
  );
};

/** 最小 notesMaster：空 spTree + clrMap + notesStyle，能被演示程序识别。 */
const notesMasterXml = (): string =>
  xmlDecl +
  `<p:notesMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">` +
  '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>' +
  '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
  '<p:notesStyle/></p:notesMaster>';

const coreXml = (doc: Doc): string =>
  xmlDecl + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
  'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
  `<dc:title>${esc(doc.meta.title)}</dc:title><dc:creator>APE</dc:creator>` +
  `<dcterms:created xsi:type="dcterms:W3CDTF">${esc(doc.meta.created)}</dcterms:created>` +
  `<dcterms:modified xsi:type="dcterms:W3CDTF">${esc(doc.meta.modified)}</dcterms:modified></cp:coreProperties>`;

const appXml = (slideCount: number): string =>
  xmlDecl + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ' +
  'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>APE</Application><Slides>' +
  slideCount + '</Slides></Properties>';

const presentationXml = (doc: Doc): string => {
  const sldIds = doc.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
  const hasNotes = doc.slides.some((s) => (s.notes ?? '').length > 0);
  const notesMasterIdLst = hasNotes
    ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${doc.slides.length + 3}"/></p:notesMasterIdLst>`
    : '';
  // v3.26.9：分节 → p14:sectionLst（按 section 名连续分组；无节则不写）
  let sectionLst = '';
  if (doc.slides.some((s) => typeof s.section === 'string' && s.section.length > 0)) {
    const groups: Array<{ name: string; ids: number[] }> = [];
    doc.slides.forEach((s, i) => {
      const name = typeof s.section === 'string' && s.section.length > 0 ? s.section : '默认节';
      const last = groups[groups.length - 1];
      if (last && last.name === name) last.ids.push(256 + i);
      else groups.push({ name, ids: [256 + i] });
    });
    const xml = groups
      .map((g, gi) =>
        `<p14:section name="${esc(g.name)}" id="{${String(10000000 + gi).padStart(8, '0')}-0000-0000-0000-000000000000}"><p14:sldIdLst>` +
        g.ids.map((id) => `<p14:sldId id="${id}"/>`).join('') +
        '</p14:sldIdLst></p14:section>')
      .join('');
    sectionLst = `<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="${NS_P14}">${xml}</p14:sectionLst></p:ext></p:extLst>`;
  }
  return xmlDecl + `<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" saveSubsetFonts="1">` +
    '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
    notesMasterIdLst +
    `<p:sldIdLst>${sldIds}</p:sldIdLst>` +
    `<p:sldSz cx="${emu(doc.page.w)}" cy="${emu(doc.page.h)}"/>` +
    '<p:notesSz cx="6858000" cy="9144000"/>' +
    sectionLst + '</p:presentation>';
};

// ─────────────────────────────────────────────────────────────────────────────
// 导出入口
// ─────────────────────────────────────────────────────────────────────────────

export interface PptxExportResult {
  bytes: Uint8Array;
  /** 导出时被跳过/无法表达的对象数（正常六类文档为 0）。 */
  unrecognized: number;
}

/** 预扫描：会走原生 c:chart 的图表节点数（用于 [Content_Types].xml 声明）。 */
const countNativeCharts = (doc: Doc): number => {
  let n = 0;
  for (const slide of doc.slides) {
    for (const node of slide.nodes) {
      if (node.type !== 'chart') continue;
      const c = node as ChartNode;
      const usable = Array.isArray(c.data) && c.data.length > 0 &&
        c.data.some((d) => d && typeof d.value === 'number' && Number.isFinite(d.value));
      if (usable && (c.chart === 'bar' || c.chart === 'line' || c.chart === 'pie')) n += 1;
    }
  }
  return n;
};

/** v3.11.4：整份文档里 SmartArt 组合数（决定 diagram 部件数量）。 */
const countSmartArts = (doc: Doc): number => {
  let n = 0;
  for (const slide of doc.slides) {
    for (const node of slide.nodes) {
      if (node.type === 'group' && (node as Extract<Node, { type: 'group' }>).smartArt) n += 1;
    }
  }
  return n;
};

/** Doc → PPTX 字节。纯函数，不碰 DOM / store。 */
export const exportDocToPptx = (doc: Doc): PptxExportResult => {
  const { infos: media, indexBySrc, embedded, embeddedByNode } = collectMedia(doc);
  const entries: ZipEntry[] = [];
  const enc = (name: string, text: string) => entries.push({ name, data: new TextEncoder().encode(text) });
  const unknown = { value: 0 };
  const chartCount = { value: 0 };
  const posterCounter = { value: 0 };
  const allChartParts: ZipEntry[] = [];
  const allDiagramParts: ZipEntry[] = [];

  const presRels: Rel[] = [
    { id: 'rId1', type: REL_SLIDE_MASTER, target: 'slideMasters/slideMaster1.xml' },
  ];
  doc.slides.forEach((_, i) => presRels.push({ id: `rId${i + 2}`, type: REL_SLIDE, target: `slides/slide${i + 1}.xml` }));
  presRels.push({ id: `rId${doc.slides.length + 2}`, type: REL_THEME, target: 'theme/theme1.xml' });
  // GAP3：有备注的页列出下标（1-based），并挂上 notesMaster。
  const noteSlides: number[] = [];
  doc.slides.forEach((s, i) => {
    if ((s.notes ?? '').length > 0) noteSlides.push(i + 1);
  });
  if (noteSlides.length > 0) {
    presRels.push({ id: `rId${doc.slides.length + 3}`, type: REL_NOTES_MASTER, target: 'notesMasters/notesMaster1.xml' });
  }

  enc('[Content_Types].xml', contentTypesXml(doc.slides.length, media, noteSlides, countNativeCharts(doc), embedded, countSmartArts(doc)));
  enc('_rels/.rels', relsXml([
    { id: 'rId1', type: REL_OFFICE_DOC, target: 'ppt/presentation.xml' },
    { id: 'rId2', type: REL_CORE, target: 'docProps/core.xml' },
    { id: 'rId3', type: REL_APP, target: 'docProps/app.xml' },
  ]));
  enc('docProps/core.xml', coreXml(doc));
  enc('docProps/app.xml', appXml(doc.slides.length));
  enc('ppt/presentation.xml', presentationXml(doc));
  enc('ppt/_rels/presentation.xml.rels', relsXml(presRels));
  enc('ppt/theme/theme1.xml', themeXml(doc));
  enc('ppt/slideMasters/slideMaster1.xml', slideMasterXml());
  enc('ppt/slideMasters/_rels/slideMaster1.xml.rels', relsXml([
    { id: 'rId1', type: REL_SLIDE_LAYOUT, target: '../slideLayouts/slideLayout1.xml' },
    { id: 'rId2', type: REL_THEME, target: '../theme/theme1.xml' },
  ]));
  enc('ppt/slideLayouts/slideLayout1.xml', slideLayoutXml());
  enc('ppt/slideLayouts/_rels/slideLayout1.xml.rels', relsXml([
    { id: 'rId1', type: REL_SLIDE_MASTER, target: '../slideMasters/slideMaster1.xml' },
  ]));
  if (noteSlides.length > 0) {
    enc('ppt/notesMasters/notesMaster1.xml', notesMasterXml());
    enc('ppt/notesMasters/_rels/notesMaster1.xml.rels', relsXml([
      { id: 'rId1', type: REL_THEME, target: '../theme/theme1.xml' },
    ]));
  }

  doc.slides.forEach((slide, si) => {
    const nodeById = new Map<string, Node>();
    for (const n of slide.nodes) nodeById.set(n.id, n);
    const srcs = collectSlideImages(slide, nodeById);
    const globalIdxOf = (src: string) => indexBySrc.get(src) ?? 0;
    const mediaIndex = new Map<string, number>();
    srcs.forEach((src, k) => mediaIndex.set(src, k));
    const ctx: SlideCtx = {
      doc, nodeById, mediaIndex, relBase: 1, nextId: { value: 2 }, unknown,
      chartRels: [], chartParts: [], chartCount,
      mediaRels: [], embeddedByNode, mediaTargets: [], posterParts: [], posterCounter,
      animTargets: [],
      diagramRels: [], diagramParts: [], diagramCount: { value: 0 },
    };
    enc(`ppt/slides/slide${si + 1}.xml`, slideXml(slide, doc, ctx));

    const slideRels: Rel[] = [{ id: 'rId1', type: REL_SLIDE_LAYOUT, target: '../slideLayouts/slideLayout1.xml' }];
    srcs.forEach((src, k) => {
      const m = media[globalIdxOf(src)];
      if (m.bytes === null && m.url) {
        slideRels.push({ id: `rId${k + 2}`, type: REL_IMAGE, target: m.url, external: true });
      } else {
        slideRels.push({ id: `rId${k + 2}`, type: REL_IMAGE, target: `../media/${m.path.slice('ppt/media/'.length)}` });
      }
    });
    if ((slide.notes ?? '').length > 0) {
      slideRels.push({
        id: `rId${srcs.length + 2}`,
        type: REL_NOTES_SLIDE,
        target: `../notesSlides/notesSlide${si + 1}.xml`,
      });
      enc(`ppt/notesSlides/notesSlide${si + 1}.xml`, notesSlideXml(slide));
      enc(`ppt/notesSlides/_rels/notesSlide${si + 1}.xml.rels`, relsXml([
        { id: 'rId1', type: REL_SLIDE, target: `../slides/slide${si + 1}.xml` },
        { id: 'rId2', type: REL_NOTES_MASTER, target: '../notesMasters/notesMaster1.xml' },
      ]));
    }
    for (const part of ctx.chartParts) allChartParts.push(part);
    for (const part of ctx.diagramParts) allDiagramParts.push(part);
    for (const part of ctx.posterParts) entries.push(part);
    enc(`ppt/slides/_rels/slide${si + 1}.xml.rels`, relsXml([...slideRels, ...ctx.chartRels, ...ctx.mediaRels, ...ctx.diagramRels]));
  });

  for (const part of allChartParts) entries.push(part);
  for (const part of allDiagramParts) entries.push(part);

  for (const m of media) {
    if (m.bytes !== null) entries.push({ name: m.path, data: m.bytes });
  }
  // v3.6.8：内嵌视频/音频二进制写入 ppt/media/。
  for (const m of embedded) {
    if (m.bytes !== null) entries.push({ name: m.path, data: m.bytes });
  }

  return { bytes: buildZip(entries), unrecognized: unknown.value };
};

/** 导出文件名：ape-<标题>-<时间戳>.pptx。 */
export const pptxFileName = (doc: Doc): string => {
  const raw = doc.meta.title.trim();
  const safe = raw.replace(/[\\/:*?"<>|]/g, '_').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').slice(0, 60) || '未命名';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ape-${safe}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.pptx`;
};
