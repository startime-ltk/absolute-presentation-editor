/**
 * PPTX 导入器：OOXML 包 → Doc（S16 · 零运行时依赖）。
 *
 * ── 两条还原路径 ────────────────────────────────────────────────────────────
 * 1) 对象 p:cNvPr@descr 带 `APEX1:<base64(JSON(node))>`（本导出器产出的包）：
 *    直接解析还原，几何 / 文本 / 主题引用 / parentId / 合并 span 精确一致 —— 这是
 *    round-trip 硬验收的根基。
 * 2) 标准 PPTX（PowerPoint / APE / LibreOffice 产出，无元数据）：按 OOXML 结构映射：
 *    p:sp(txBox)→text / p:sp(prstGeom)→shape / p:pic→image / p:cxnSp→line /
 *    p:grpSp→group / a:tbl→table。尽力而为，字体一致性不保证（见 HANDOFF）。
 *
 * 无法识别的对象（图表 / SmartArt / ActiveX / 其它 graphicFrame）→ 跳过并计数，
 * 通过 ImportResult.unrecognized 返回给 UI 提示，不静默丢失、不崩溃。
 *
 * 本文件只产出 Doc 数据，不碰 store、不碰 DOM 事件；XML 解析用浏览器内置 DOMParser。
 */
import type { Doc, GroupNode, ID, ImageNode, LineNode, Node, ChartNode, MediaNode, ShapeNode, Slide, TableCell, TableNode, TextNode } from '../model/types';
import { createDoc, createTheme, DEFAULT_PAGE, createShapeNode, createTextNode, createTextStyle, createImageNode } from '../model/factory';
import { unzip, entryByName, entryText } from '../utils/unzip';
import type { UnzippedEntry } from '../utils/unzip';
import { META_PREFIX, OOXML_TO_APE_SHAPE, PX_TO_EMU } from '../export/pptx';

/** XML 命名空间。 */
const NS = {
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
  dgm: 'http://schemas.openxmlformats.org/drawingml/2006/diagram',
};

export interface ImportResult {
  doc: Doc;
  /** 被跳过、无法识别的对象数（图表 / SmartArt / ActiveX 等）。 */
  unrecognized: number;
  /** v3.14.1：跳过对象的具体原因（如 OLE、无缓存图表）。 */
  skipped?: string[];
}

const parser = new DOMParser();

const parseXml = (text: string, what: string): Document => {
  const doc = parser.parseFromString(text, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new Error(`${what} XML 解析失败：${err.textContent ?? '未知错误'}`);
  return doc;
};

/** 直接子节点（按本地名过滤，避开命名空间前缀差异）。 */
const kids = (el: Element, localName: string): Element[] =>
  Array.from(el.children).filter((c) => c.localName === localName);

/** 第一个后代（递归找某本地名）。 */
const desc = (el: Element, localName: string): Element | null => {
  if (el.localName === localName) return el;
  for (const c of Array.from(el.children)) {
    const hit = desc(c, localName);
    if (hit) return hit;
  }
  return null;
};

/**  descendant 直接儿子里第一个。 */
const firstKid = (el: Element, localName: string): Element | null => kids(el, localName)[0] ?? null;

/** attr（带命名空间则用 getAttributeNS）。 */
const attr = (el: Element, name: string): string => el.getAttribute(name) ?? '';
const attrNs = (el: Element, ns: string, name: string): string => el.getAttributeNS(ns, name) ?? '';

/** EMU → px。 */
const fromEmu = (v: number): number => v / PX_TO_EMU;

/** 读一个 xfrm（a:off / a:ext / a:chOff / a:chExt）→ box。 */
const readXfrm = (xfrm: Element): { box: { x: number; y: number; w: number; h: number }; rot: number } => {
  const off = firstKid(xfrm, 'off');
  const ext = firstKid(xfrm, 'ext');
  const x = off ? fromEmu(+attr(off, 'x') || 0) : 0;
  const y = off ? fromEmu(+attr(off, 'y') || 0) : 0;
  const w = ext ? Math.max(1, fromEmu(+attr(ext, 'cx') || 0)) : 1;
  const h = ext ? Math.max(1, fromEmu(+attr(ext, 'cy') || 0)) : 1;
  const rot = +attr(xfrm, 'rot') || 0;
  return { box: { x, y, w, h }, rot: rot / 60000 };
};

/** 把 color element（a:srgbClr / a:schemeClr）转成 APE 颜色字符串。 */
const readColor = (parent: Element | null): string => {
  if (!parent) return '@text';
  const srgb = desc(parent, 'srgbClr');
  if (srgb) {
    const v = attr(srgb, 'val');
    if (/^[0-9a-fA-F]{6}$/.test(v)) return '#' + v.toLowerCase();
  }
  const scheme = desc(parent, 'schemeClr');
  if (scheme) {
    const map: Record<string, string> = {
      tx1: '@text', dk1: '@text', bg1: '@bg', lt1: '@bg',
      accent1: '@accent', accent2: '@muted', accent3: '@accent', accent4: '@muted',
      accent5: '@accent', accent6: '@muted', hlink: '@accent', folHlink: '@muted',
    };
    return map[attr(scheme, 'val')] ?? '@text';
  }
  return '@text';
};

/** 从 a:rPr 读字号 → px。 */
const readSz = (rPr: Element | null, fallback = 14): number => {
  if (!rPr) return fallback;
  const sz = +attr(rPr, 'sz') || 0;
  return sz > 0 ? sz / 100 / 0.75 : fallback;
};

/** 从 a:pPr@algn → APE align。 */
const readAlign = (pPr: Element | null): 'left' | 'center' | 'right' => {
  if (!pPr) return 'left';
  const v = attr(pPr, 'algn');
  return v === 'ctr' ? 'center' : v === 'r' ? 'right' : 'left';
};

/** 从 a:bodyPr@anchor → APE valign。 */
const readVAlign = (bodyPr: Element | null): 'top' | 'middle' | 'bottom' => {
  if (!bodyPr) return 'top';
  const v = attr(bodyPr, 'anchor');
  return v === 'ctr' ? 'middle' : v === 'b' ? 'bottom' : 'top';
};

/** descr 元数据：尝试精确还原一个节点。 */
const fromMeta = (descr: string): Node | null => {
  if (!descr.startsWith(META_PREFIX)) return null;
  try {
    const b64 = descr.slice(META_PREFIX.length);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    // atob 产出 Latin1 字节串，必须按 UTF-8 解码才是原来的中文。
    const json = new TextDecoder('utf-8').decode(bytes);
    const node = JSON.parse(json) as Node;
    return node && typeof node === 'object' && typeof node.type === 'string' && node.type.length > 0 ? node : null;
  } catch {
    return null;
  }
};

/** media 字节 → data URL。 */
const toDataUrl = (mime: string, bytes: Uint8Array): string => {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return `data:${mime};base64,${btoa(binary)}`;
};

/** slide rels: rId → { target, external, type } */
const readRels = (text: string): Map<string, { target: string; external: boolean; type: string }> => {
  const out = new Map<string, { target: string; external: boolean; type: string }>();
  const doc = parseXml(text, 'rels');
  for (const rel of kids(doc.documentElement, 'Relationship')) {
    out.set(attr(rel, 'Id'), {
      target: attr(rel, 'Target'),
      external: attr(rel, 'TargetMode') === 'External',
      type: attr(rel, 'Type'),
    });
  }
  return out;
};

/** GAP3：从 notesSlide XML 里读备注文本（body 占位符 → 各段落以换行连接）。 */
const readNotesText = (doc: Document): string => {
  const out: string[] = [];
  for (const sp of Array.from(doc.getElementsByTagNameNS(NS.p, 'sp'))) {
    const isBody = Array.from(sp.getElementsByTagNameNS(NS.p, 'ph')).some((ph) => attr(ph, 'type') === 'body');
    if (!isBody) continue;
    const txBody = firstKid(sp, 'txBody');
    if (!txBody) continue;
    const paras = Array.from(txBody.getElementsByTagNameNS(NS.a, 'p'));
    out.push(
      paras
        .map((p) => Array.from(p.getElementsByTagNameNS(NS.a, 't')).map((t) => t.textContent ?? '').join(''))
        .join('\n'),
    );
  }
  return out.join('\n');
};

/** normalize 包内相对路径：../media/x → ppt/media/x；ppt/slides/../media/x → ppt/media/x。 */
const resolvePart = (slidePart: string, relTarget: string): string => {
  const base = slidePart.slice(0, slidePart.lastIndexOf('/') + 1); // ppt/slides/
  const raw = `${base}${relTarget}`;
  const parts = raw.split('/');
  const stack: string[] = [];
  for (const seg of parts) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') stack.pop();
    else stack.push(seg);
  }
  return stack.join('/');
};

/** media 扩展名 → mime。 */
const mimeOf = (name: string): string => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const map: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp',
  };
  return map[ext] ?? 'image/png';
};

/** 导入上下文。 */
interface ImportCtx {
  entries: UnzippedEntry[];
  slidePart: string;
  rels: Map<string, { target: string; external: boolean }>;
  mediaCache: Map<string, string>;
  unknown: { value: number };
  /** v3.14.1：cNvPr@id → APE 节点 id（用于 p:timing 动画还原）。 */
  spidToNodeId: Map<string, ID>;
  /** v3.14.1：未识别对象的具体原因（给用户明确提示）。 */
  skipped: string[];
  slideNo: number;
}

const mediaDataUrl = (ctx: ImportCtx, rid: string): string | null => {
  const rel = ctx.rels.get(rid);
  if (!rel) return null;
  if (rel.external) return rel.target; // 外链图片保留 URL
  const name = resolvePart(ctx.slidePart, rel.target);
  if (ctx.mediaCache.has(name)) return ctx.mediaCache.get(name) ?? null;
  const entry = entryByName(ctx.entries, name);
  if (!entry) return null;
  const url = toDataUrl(mimeOf(name), entry.data);
  ctx.mediaCache.set(name, url);
  return url;
};

// ─────────────────────────────────────────────────────────────────────────────
// 无元数据时的结构映射（标准 PPTX）
// ─────────────────────────────────────────────────────────────────────────────

/** p:sp(txBox) → TextNode。 */
const parseTextShape = (sp: Element, xf: Element, uid: () => string): TextNode => {
  const txBody = firstKid(sp, 'txBody');
  const bodyPr = txBody ? firstKid(txBody, 'bodyPr') : null;
  const runs: TextNode['runs'] = [];
  let size = 14;
  let color = '@text';
  let bold = false;
  let italic = false;
  let align: 'left' | 'center' | 'right' = 'left';
  if (txBody) {
    for (const p of kids(txBody, 'p')) {
      const pPr = firstKid(p, 'pPr');
      align = readAlign(pPr);
      for (const child of Array.from(p.children)) {
        if (child.localName === 'r' || child.localName === 'fld') {
          const rPr = firstKid(child, 'rPr');
          const t = firstKid(child, 't');
          const text = t ? (t.textContent ?? '') : '';
          if (rPr) {
            size = readSz(rPr, size);
            color = readColor(rPr);
            bold = attr(rPr, 'b') === '1';
            italic = attr(rPr, 'i') === '1';
          }
          runs.push({ t: text, ...(bold ? { b: true } : {}), ...(italic ? { i: true } : {}), ...(color !== '@text' ? { color } : {}) });
        } else if (child.localName === 'br') {
          runs.push({ t: '\n' });
        }
      }
    }
  }
  const { box, rot } = readXfrm(xf);
  return {
    id: uid(), type: 'text', box, ...(rot ? { rotate: rot } : {}),
    runs: runs.length > 0 ? runs : [{ t: '' }],
    style: { size, lineHeight: 1.4, color, align, valign: readVAlign(bodyPr), bold, italic },
  };
};

/** p:sp(prstGeom) → ShapeNode。 */
const parseShape = (sp: Element, xf: Element, xfrmEl: Element, uid: () => string, fallbackDoc: Doc): ShapeNode => {
  const prst = desc(xfrmEl, 'prstGeom');
  const kind = prst ? attr(prst, 'prst') : 'rect';
  const shape: ShapeNode['shape'] = OOXML_TO_APE_SHAPE[kind] ?? 'rect';
  const spPr = firstKid(sp, 'spPr');
  const fillEl = spPr ? firstKid(spPr, 'solidFill') : null;
  const fill = readColor(fillEl);
  const { box, rot } = readXfrm(xf);
  const node: ShapeNode = { id: uid(), type: 'shape', box, shape, fill, ...(rot ? { rotate: rot } : {}) };
  const ln = spPr ? firstKid(spPr, 'ln') : null;
  if (ln) {
    const stroke = readColor(ln);
    if (stroke !== '@text' || desc(ln, 'srgbClr')) {
      node.stroke = stroke;
      node.strokeWidth = Math.max(1, fromEmu(+attr(ln, 'w') || 9525));
    }
  }
  void fallbackDoc;
  return node;
};

/**
 * v3.6.8：p:pic 内嵌媒体（a:videoFile / a:audioFile）→ MediaNode。
 * 通过 r:link 的关系找到 ppt/media/ 下的媒体二进制，转 data URL 还原。
 */
const parseEmbeddedMedia = (pic: Element, xf: Element, ctx: ImportCtx, uid: () => string): MediaNode | null => {
  const vf = desc(pic, 'videoFile');
  const af = desc(pic, 'audioFile');
  const kind: MediaNode['media'] = vf ? 'video' : af ? 'audio' : 'video';
  const ref = vf ?? af;
  if (!ref) return null;
  const rid = attrNs(ref, NS.r, 'link') || attrNs(ref, NS.r, 'embed');
  if (!rid) return null;
  const rel = ctx.rels.get(rid);
  if (!rel || rel.external) return null;
  const partName = resolvePart(ctx.slidePart, rel.target);
  const entry = entryByName(ctx.entries, partName);
  if (!entry) return null;
  const ext = partName.slice(partName.lastIndexOf('.') + 1).toLowerCase();
  const MIME: Record<string, string> = {
    mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac',
  };
  const mime = MIME[ext] ?? (kind === 'audio' ? 'audio/mpeg' : 'video/mp4');
  const src = toDataUrl(mime, entry.data);
  const { box, rot } = readXfrm(xf);
  return {
    id: uid(), type: 'media', box, ...(rot ? { rotate: rot } : {}),
    media: kind, src, controls: true,
  };
};

/** p:pic → ImageNode。 */
const parsePic = (pic: Element, xf: Element, ctx: ImportCtx, uid: () => string): ImageNode => {
  const blip = desc(pic, 'blip');
  const rid = blip ? (attrNs(blip, NS.r, 'embed') || attrNs(blip, NS.r, 'link')) : '';
  const src = mediaDataUrl(ctx, rid) ?? '';
  const { box, rot } = readXfrm(xf);
  return { id: uid(), type: 'image', box, src, fit: 'cover', ...(rot ? { rotate: rot } : {}) };
};

/** p:cxnSp → LineNode。 */
const parseLine = (cxn: Element, xf: Element, uid: () => string): LineNode => {
  const { box } = readXfrm(xf);
  const ln = desc(cxn, 'ln');
  const stroke = readColor(ln);
  const width = ln ? Math.max(1, fromEmu(+attr(ln, 'w') || 9525)) : 2;
  const arrow = !!ln && !!desc(ln, 'tailEnd');
  const flipH = attr(xf, 'flipH') === '1';
  const flipV = attr(xf, 'flipV') === '1';
  const x1 = flipH ? box.w : 0;
  const y1 = flipV ? box.h : 0;
  const x2 = flipH ? 0 : box.w;
  const y2 = flipV ? 0 : box.h;
  return { id: uid(), type: 'line', box, x1, y1, x2, y2, stroke, strokeWidth: width, arrow };
};

/** a:tbl → TableNode。 */
const parseTable = (frame: Element, xf: Element, uid: () => string): TableNode => {
  const tbl = desc(frame, 'tbl');
  const cols = tbl ? kids(firstKid(tbl, 'tblGrid') ?? tbl, 'gridCol').map((g) => Math.max(1, fromEmu(+attr(g, 'w') || 0))) : [];
  const trs = tbl ? kids(tbl, 'tr') : [];
  const rows = trs.length;
  const colCount = cols.length;
  const cells: TableCell[] = [];
  const rowHeights: number[] = [];
  for (const tr of trs) {
    rowHeights.push(Math.max(1, fromEmu(+attr(tr, 'h') || 0)));
    for (const tc of kids(tr, 'tc')) {
      const cell: TableCell = { t: '' };
      const txBody = firstKid(tc, 'txBody');
      if (txBody) {
        const p = firstKid(txBody, 'p');
        const pPr = p ? firstKid(p, 'pPr') : null;
        const algn = readAlign(pPr);
        if (algn !== 'left') cell.align = algn;
        const txt = Array.from(txBody.getElementsByTagNameNS(NS.a, 't')).map((e) => e.textContent ?? '').join('');
        cell.t = txt;
        const rPr = txBody.getElementsByTagNameNS(NS.a, 'rPr')[0] as Element | undefined;
        if (rPr && attr(rPr, 'b') === '1') cell.bold = true;
      }
      const gs = +attr(tc, 'gridSpan') || 1;
      const rs = +attr(tc, 'rowSpan') || 1;
      // APE 用扁平 cells：主格写 span，被覆盖格也占位（后续按 owner 补齐）。
      if (gs > 1) cell.colspan = gs;
      if (rs > 1) cell.rowspan = rs;
      cells.push(cell);
    }
  }
  // 补齐/截断到 rows*cols（合并格在 PPT 里不产出覆盖位，这里补空格占位）。
  const total = Math.max(1, rows) * Math.max(1, colCount);
  while (cells.length < total) cells.push({ t: '' });
  cells.length = total;
  const { box, rot } = readXfrm(xf);
  return {
    id: uid(), type: 'table', box, ...(rot ? { rotate: rot } : {}),
    rows: Math.max(1, rows), cols: Math.max(1, colCount),
    colWidths: cols.length ? cols : [Math.max(1, box.w)],
    rowHeights: rowHeights.length ? rowHeights : [Math.max(1, box.h)],
    cells, borderColor: '@muted', borderWidth: 1, fontSize: 14,
  };
};

/**
 * v3.6.7：标准 PPTX 原生图表（c:chart）→ ChartNode。
 * 从 graphicFrame 的 a:graphicData/c:chart 取 r:id，经 rels 找到 ppt/charts/chartN.xml，
 * 读图表类型（bar/line/pie/area/doughnut + barDir）与首系列的 cat/val 缓存，映射成 APE 数据。
 * 无法解析（无缓存 / 多系列复杂结构）时返回 null，调用方按未识别计数，不静默造错数据。
 */
const parseChart = (frame: Element, xf: Element, ctx: ImportCtx, uid: () => string): ChartNode | null => {
  const chartEl = desc(frame, 'chart');
  if (!chartEl) return null;
  const rid = attrNs(chartEl, NS.r, 'id') || attr(chartEl, 'r:id');
  let root: Element;
  if (rid) {
    // 标准 PPTX：chart 通过 rId 引用 ppt/charts/chartN.xml 部件。
    const rel = ctx.rels.get(rid);
    if (!rel || rel.external) return null;
    const partName = resolvePart(ctx.slidePart, rel.target);
    const entry = entryByName(ctx.entries, partName);
    if (!entry) return null;
    let chartDoc: Document;
    try {
      chartDoc = parseXml(new TextDecoder().decode(entry.data), '图表部件');
    } catch {
      return null;
    }
    root = chartDoc.documentElement;
  } else {
    // APE 导出：chart 内联在 graphicData 里（无 rId），直接用该元素。
    root = chartEl;
  }
  // 图表类型：按 OOXML 元素名判；barDir=bar 映射横向条形 barH，col 映射 column。
  let chart: ChartNode['chart'] | null = null;
  let plotEl: Element | null = null;
  for (const kind of ['barChart', 'lineChart', 'pieChart', 'areaChart', 'doughnutChart'] as const) {
    const hit = desc(root, kind);
    if (hit) {
      plotEl = hit;
      if (kind === 'barChart') {
        const barDir = desc(hit, 'barDir');
        chart = barDir && attr(barDir, 'val') === 'bar' ? 'barH' : 'column';
      } else if (kind === 'lineChart') chart = 'line';
      else if (kind === 'pieChart') chart = 'pie';
      else if (kind === 'areaChart') chart = 'area';
      else chart = 'donut';
      break;
    }
  }
  if (!chart || !plotEl) return null;
  const ser = firstKid(plotEl, 'ser');
  if (!ser) return null;
  // 分类缓存（c:cat）与数值缓存（c:val）：优先 strCache / numCache 的 c:pt/c:v。
  const readCache = (parent: Element | null): string[] => {
    if (!parent) return [];
    const cache = desc(parent, 'strCache') ?? desc(parent, 'numCache');
    if (!cache) return [];
    return kids(cache, 'pt')
      .sort((a, b) => (+attr(a, 'idx') || 0) - (+attr(b, 'idx') || 0))
      .map((pt) => firstKid(pt, 'v')?.textContent ?? '');
  };
  const cat = readCache(firstKid(ser, 'cat'));
  const val = readCache(firstKid(ser, 'val'));
  if (cat.length === 0 || val.length === 0) return null;
  const data = cat.map((label, i) => ({ label, value: Number(val[i]) || 0 }));
  const { box, rot } = readXfrm(xf);
  return {
    id: uid(), type: 'chart', box, ...(rot ? { rotate: rot } : {}),
    chart, data, color: '@accent', showValues: false, fontSize: 12,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// spTree → 节点列表（含组合递归）
/** v3.11.4：从 p:graphicFrame 的 dgm:relIds → data1.xml 还原 SmartArt 子节点文本。 */
const parseDiagramChildren = (frame: Element, exact: GroupNode, ctx: ImportCtx, uid: () => string): Node[] => {
  const relIds = desc(frame, 'relIds');
  const rid = relIds ? attrNs(relIds, NS.r, 'dm') : '';
  const rel = rid ? ctx.rels.get(rid) : undefined;
  if (!rel || rel.external) return [];
  const entry = entryByName(ctx.entries, resolvePart(ctx.slidePart, rel.target));
  if (!entry) return [];
  let doc: Document;
  try { doc = parseXml(new TextDecoder().decode(entry.data), '关系图部件'); } catch { return []; }
  const texts: string[] = [];
  for (const pt of Array.from(doc.getElementsByTagNameNS(NS.dgm, 'pt'))) {
    if (attr(pt, 'type') === 'doc') continue;
    const t = Array.from(pt.getElementsByTagNameNS(NS.a, 't')).map((e) => e.textContent ?? '').join('');
    if (t.length > 0) texts.push(t);
  }
  if (texts.length === 0) return [];
  const b = exact.box;
  const rowH = Math.max(24, Math.round(b.h / texts.length));
  const ids = exact.children ?? [];
  return texts.map((t, i): TextNode => ({
    id: ids[i] ?? uid(),
    type: 'text',
    box: { x: b.x, y: b.y + i * rowH, w: b.w, h: rowH },
    runs: [{ t }],
    style: { size: 18, lineHeight: 1.2, color: '@text', align: 'left', valign: 'top' },
    parentId: exact.id,
  }));
};

// ─────────────────────────────────────────────────────────────────────────────

/** v3.14.1：外部 PPTX 的 dgm:dataModel → SmartArt 组合 + 文本子节点。 */
const parseDiagram = (
  frame: Element, xf: Element, ctx: ImportCtx, uid: () => string
): Node[] | null => {
  const relIds = desc(frame, 'relIds');
  const dm = relIds ? attrNs(relIds, NS.r, 'dm') : '';
  const lo = relIds ? attrNs(relIds, NS.r, 'lo') : '';
  if (!dm) return null;
  const rel = ctx.rels.get(dm);
  if (!rel || rel.external) return null;
  const entry = entryByName(ctx.entries, resolvePart(ctx.slidePart, rel.target));
  if (!entry) return null;
  let dataDoc: Document;
  try { dataDoc = parseXml(new TextDecoder().decode(entry.data), '关系图数据'); } catch { return null; }
  const texts: string[] = [];
  for (const pt of Array.from(dataDoc.getElementsByTagNameNS(NS.dgm, 'pt'))) {
    if (attr(pt, 'type') === 'doc') continue;
    const t = Array.from(pt.getElementsByTagNameNS(NS.a, 't')).map((e) => e.textContent ?? '').join('');
    if (t.length > 0) texts.push(t);
  }
  if (texts.length === 0) return null;
  // 从 layout1.xml 的 dgm:cat@type 推断 SmartArt 种类
  let kind: string = 'process';
  const loRel = lo ? ctx.rels.get(lo) : undefined;
  if (loRel && !loRel.external) {
    const loEntry = entryByName(ctx.entries, resolvePart(ctx.slidePart, loRel.target));
    if (loEntry) {
      try {
        const loDoc = parseXml(new TextDecoder().decode(loEntry.data), '关系图布局');
        const cat = loDoc.getElementsByTagNameNS(NS.dgm, 'cat')[0];
        if (cat) kind = attr(cat, 'type') || 'process';
      } catch { /* 布局部件坏 → 默认 process */ }
    }
  }
  const saKind: string = ['process', 'cycle', 'hierarchy', 'list', 'pyramid', 'matrix'].includes(kind)
    ? kind : 'process';
  const box = readXfrm(xf).box;
  const gid = uid();
  const rowH = Math.max(24, Math.round(box.h / texts.length));
  const children: TextNode[] = texts.map((t, i) => ({
    id: uid(),
    type: 'text',
    box: { x: box.x, y: box.y + i * rowH, w: box.w, h: rowH },
    runs: [{ t }],
    style: { size: 18, lineHeight: 1.2, color: '@text', align: 'left', valign: 'top' },
    parentId: gid,
  }));
  const group: GroupNode = {
    id: gid,
    type: 'group',
    box,
    children: children.map((n) => n.id),
    smartArt: saKind as GroupNode['smartArt'],
  };
  const spid = attr(desc(frame, 'cNvPr') ?? frame, 'id');
  if (spid) ctx.spidToNodeId.set(spid, gid);
  return [group, ...children];
};

interface IdGen { value: number }
const makeUid = (g: IdGen) => () => `imp-n-${g.value++}`;

/**
 * v3.21.0：OLE 嵌入对象（p:oleObj）还原。
 * 不做二进制格式解析（OLE / Excel / Word 各有私有格式），而是还原成可见的
 * 「卡片组合」：优先用 p:pic/a:blip 的预览图作底，否则用圆角矩形；
 * 叠加一行标签「name · progId」。原来只跳过并计数，现在内容可见、可选中、可编辑。
 */
const parseOle = (frame: Element, xf: Element, ctx: ImportCtx, uid: () => string): Node[] | null => {
  const ole = desc(frame, 'oleObj');
  if (!ole) return null;
  const box = readXfrm(xf).box;
  const name = attr(ole, 'name') || 'OLE 嵌入对象';
  const progId = attr(ole, 'progId');
  const rid = attrNs(ole, NS.r, 'id');
  const blip = desc(ole, 'blip');
  const preview = blip ? mediaDataUrl(ctx, attrNs(blip, NS.r, 'embed')) : null;
  const gid = uid();
  const bg: Node = preview
    ? { ...createImageNode(box, preview, 'contain'), id: uid(), parentId: gid }
    : { ...createShapeNode(box, 'roundRect'), id: uid(), parentId: gid, fill: '#e6f4f7', radius: 8 };
  const label = progId ? `${name} · ${progId}` : name;
  const text: TextNode = {
    ...createTextNode({ x: box.x + 6, y: box.y + Math.max(4, box.h - 28), w: Math.max(1, box.w - 12), h: 24 }),
    id: uid(),
    parentId: gid,
    runs: [{ t: label }],
    style: { ...createTextStyle(), size: 12, bold: true, valign: 'bottom' },
  };
  const group: GroupNode = { id: gid, type: 'group', box, children: [bg.id, text.id] };
  void rid;
  return [bg, text, group];
};

const parseTree = (spTree: Element, ctx: ImportCtx, uid: () => string, parentId: string | null): Node[] => {
  const out: Node[] = [];
  const top = firstKid(spTree, 'grpSpPr');
  void top;
  for (const child of Array.from(spTree.children)) {
    // 结构元素先过滤：它们的 cNvPr 属于“父对象”，深挖会造成重复解析（坑：组合自检）。
    if (child.localName === 'nvGrpSpPr' || child.localName === 'grpSpPr') continue;
    // 元数据只从对象专属 nv 容器的直接子 cNvPr 取，不能对整个对象 desc 全局搜。
    const nvName: Record<string, string> = {
      sp: 'nvSpPr', pic: 'nvPicPr', cxnSp: 'nvCxnSpPr',
      grpSp: 'nvGrpSpPr', graphicFrame: 'nvGraphicFramePr',
    };
    const nv = nvName[child.localName] ? firstKid(child, nvName[child.localName]) : null;
    const cnv = nv ? firstKid(nv, 'cNvPr') : null;
    const metaStr = cnv ? attr(cnv, 'descr') : '';
    // v3.14.1：登记 cNvPr@id → 节点 id，供 p:timing 动画还原
    const push = (node: Node): void => {
      const spid = cnv ? attr(cnv, 'id') : '';
      if (spid) ctx.spidToNodeId.set(spid, node.id);
      out.push(node);
    };
    const exact = fromMeta(metaStr);
    if (exact) {
      if (exact.type === 'group') {
        // 组合即使带元数据，也必须递归解析 PPTX 里的子节点（grpSp 内嵌 spTree），
        // 否则组内子节点会在 round-trip 中丢失。children 用元数据里的原始顺序。
        let children = parseTree(child, ctx, uid, exact.id);
        // v3.11.4：SmartArt 走 graphicFrame + diagram 部件，子节点不在 spTree 里，
        // 需要从 dgm:dataModel 还原文本子节点（保留元数据里的 id 顺序）。
        if (children.length === 0 && child.localName === 'graphicFrame') {
          children = parseDiagramChildren(child, exact as GroupNode, ctx, uid);
        }
        const gnode: GroupNode = {
          ...exact,
          children: children.length ? children.map((n) => n.id) : (exact as GroupNode).children,
          parentId: parentId ?? (exact as GroupNode).parentId ?? null,
        };
        // 子节点已由递归收集（parentId 在递归里已设为 exact.id），这里整批并入一次。
        out.push(gnode, ...children);
        if (cnv) { const spid = attr(cnv, 'id'); if (spid) ctx.spidToNodeId.set(spid, gnode.id); }
      } else {
        const n = { ...exact, parentId: parentId ?? exact.parentId ?? null };
        out.push(n);
        if (cnv) { const spid = attr(cnv, 'id'); if (spid) ctx.spidToNodeId.set(spid, n.id); }
      }
      continue;
    }
    const xfEl = firstKid(child, 'spPr') ? firstKid(firstKid(child, 'spPr')!, 'xfrm') : firstKid(child, 'xfrm');
    const xf = xfEl ?? firstKid(child, 'grpSpPr')?.firstElementChild ?? null;
    const local = child.localName;
    if (local === 'sp') {
      const spPr = firstKid(child, 'spPr');
      const prst = spPr ? desc(spPr, 'prstGeom') : null;
      const txBox = desc(child, 'cNvSpPr');
      const isText = txBox ? attr(txBox, 'txBox') === '1' : !!firstKid(child, 'txBody');
      if ((!prst && isText) || (txBox && attr(txBox, 'txBox') === '1')) {
        if (xf) push(parseTextShape(child, xf, uid));
      } else if (xf && xfEl) {
        push(parseShape(child, xf, xfEl, uid, createDoc()));
      } else {
        ctx.unknown.value += 1;
      }
    } else if (local === 'pic') {
      // v3.6.8：内嵌媒体 p:pic（a:videoFile/a:audioFile）优先还原为 MediaNode。
      const media = xf ? parseEmbeddedMedia(child, xf, ctx, uid) : null;
      if (media) push(media);
      else if (xf) push(parsePic(child, xf, ctx, uid));
      else ctx.unknown.value += 1;
    } else if (local === 'cxnSp') {
      if (xf) push(parseLine(child, xf, uid));
      else ctx.unknown.value += 1;
    } else if (local === 'graphicFrame') {
      const tbl = desc(child, 'tbl');
      const gfXf = firstKid(child, 'xfrm');
      if (tbl && gfXf) push(parseTable(child, gfXf, uid));
      else if (gfXf) {
        // v3.14.1：外部 SmartArt（dgm:relIds）优先于图表解析
        const diagram = parseDiagram(child, gfXf, ctx, uid);
        if (diagram) {
          for (const d of diagram) {
            if (d.type === 'group') push(d);
            else out.push(d);
          }
        }
        else {
          const chart = parseChart(child, gfXf, ctx, uid);
          if (chart) push(chart);
          else {
            // v3.21.0：OLE 还原为可见卡片组合（不再静默跳过）
            const ole = parseOle(child, gfXf, ctx, uid);
            if (ole) {
              for (const n of ole) push(n);
            } else {
              const reason = desc(child, 'oleObj') ? 'OLE 嵌入对象'
                : desc(child, 'relIds') ? '外部 SmartArt（数据缺失）'
                : desc(child, 'chart') ? '无缓存图表'
                : '复杂嵌入对象';
              ctx.unknown.value += 1;
              ctx.skipped.push(`第 ${ctx.slideNo} 页 ${reason}`);
            }
          }
        }
      } else ctx.unknown.value += 1;
    } else if (local === 'grpSp') {
      const grpSpPr = firstKid(child, 'grpSpPr');
      const grpXf = grpSpPr ? firstKid(grpSpPr, 'xfrm') : null;
      const groupBox = grpXf ? readXfrm(grpXf).box : { x: 0, y: 0, w: DEFAULT_PAGE.w, h: DEFAULT_PAGE.h };
      const id = uid();
      const innerTree: Element = child;
      const children = parseTree(innerTree, ctx, uid, id);
      const group: GroupNode = {
        id, type: 'group', box: groupBox, children: children.map((n) => n.id),
        ...(parentId ? { parentId } : {}),
      };
      out.push(group);
      for (const c of children) out.push({ ...c, parentId: id });
    } else if (local !== 'nvGrpSpPr' && local !== 'grpSpPr') {
      ctx.unknown.value += 1;
    }
  }
  return out;
};

/** v3.14.1：从 p:timing 还原对象动画（presetClass/presetID + nodeType + dur/delay）。
 *  v3.22.0：补全预设映射与路径动画。 */
const ANIM_FROM_PRESET: Record<string, string> = {
  'entr:10': 'fadeIn', 'entr:1': 'fadeIn', 'entr:2': 'slideUp', 'entr:23': 'zoomIn', 'entr:22': 'wipeIn',
  'entr:26': 'bounceIn', 'entr:18': 'spinIn', 'entr:47': 'dropIn', 'entr:3': 'flyIn', 'entr:5': 'wipeIn',
  'entr:13': 'slideUp', 'entr:15': 'flyIn', 'entr:24': 'zoomIn', 'entr:34': 'fadeIn',
  'emph:6': 'pulse', 'emph:5': 'shake', 'emph:9': 'grow', 'emph:26': 'bounce',
  'emph:1': 'pulse', 'emph:2': 'grow', 'emph:8': 'pulse',
  'exit:10': 'fadeOut', 'exit:1': 'fadeOut', 'exit:2': 'flyOut', 'exit:23': 'shrinkOut', 'exit:22': 'wipeOut',
  'exit:24': 'shrinkOut', 'exit:34': 'fadeOut',
};

/** v3.22.0：从 p:timing 还原复杂动画时间轴。
 *  - 定位 mainSeq 的 cTn，按效果出现顺序写 animOrder（点击序列序号）；
 *  - 保留 with / after 触发、dur / delay，识别 p:animMotion 路径动画；
 *  - 同一节点多条动画按「入场 > 强调 > 退出」保留首条，不再让后出现的覆盖入场动画。
 */
const parseTiming = (slideDoc: Document, ctx: ImportCtx, nodes: Node[]): Node[] => {
  const timing = desc(slideDoc.documentElement, 'timing');
  if (!timing) return nodes;
  const seq = Array.from(timing.getElementsByTagNameNS(NS.p, 'cTn'))
    .find((c) => attr(c, 'nodeType') === 'mainSeq');
  const root = seq ?? timing;
  interface Patch {
    anim: string;
    animTrigger: 'click' | 'with' | 'after';
    animDelay: number;
    animDuration?: number;
    animOrder: number;
    priority: number;
  }
  const patches = new Map<ID, Patch>();
  const priorityOf = (cls: string): number => (cls === 'entr' ? 3 : cls === 'emph' ? 2 : 1);
  const effects = Array.from(root.getElementsByTagNameNS(NS.p, 'cTn'))
    .filter((c) => attr(c, 'presetClass').length > 0);
  effects.forEach((ctn, order) => {
    const cls = attr(ctn, 'presetClass');
    const tgt = desc(ctn, 'spTgt');
    const spid = tgt ? attr(tgt, 'spid') : '';
    const id = ctx.spidToNodeId.get(spid);
    if (!id) return;
    const pid = attr(ctn, 'presetID');
    const motion = desc(ctn, 'animMotion');
    const anim = motion
      ? /arc|curve/i.test(attr(motion, 'path')) ? 'pathArc' : 'pathLine'
      : ANIM_FROM_PRESET[`${cls}:${pid}`] ?? (cls === 'exit' ? 'fadeOut' : cls === 'emph' ? 'pulse' : 'fadeIn');
    const nt = attr(ctn, 'nodeType');
    let trigger: 'click' | 'with' | 'after' = nt === 'withEffect' ? 'with' : nt === 'afterEffect' ? 'after' : 'click';
    const conds = firstKid(ctn, 'stCondLst');
    const cond = conds ? firstKid(conds, 'cond') : null;
    const delay = cond && /^\d+$/.test(attr(cond, 'delay')) ? Number(attr(cond, 'delay')) : 0;
    if (cond && attr(cond, 'evt') === 'onEnd') trigger = 'after';
    const eff = desc(ctn, 'animEffect') ?? motion;
    const bhvr = eff ? desc(eff, 'cBhvr') : null;
    const dCtn = bhvr ? firstKid(bhvr, 'cTn') : null;
    const durRaw = dCtn ? attr(dCtn, 'dur') : '';
    const duration = /^\d+$/.test(durRaw) ? Number(durRaw) : undefined;
    const next: Patch = {
      anim,
      animTrigger: trigger,
      animDelay: delay,
      ...(duration !== undefined ? { animDuration: duration } : {}),
      animOrder: order,
      priority: priorityOf(cls),
    };
    const prev = patches.get(id);
    if (!prev || next.priority > prev.priority) patches.set(id, next);
  });
  if (patches.size === 0) return nodes;
  return nodes.map((n) => {
    const p = patches.get(n.id);
    if (!p) return n;
    const { priority: _priority, ...rest } = p;
    return { ...n, ...rest } as Node;
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// 导入入口
// ─────────────────────────────────────────────────────────────────────────────

/** 从文件名排序取 slideN.xml（自然序）。 */
const slidePartNames = (entries: UnzippedEntry[]): string[] =>
  entries
    .map((e) => e.name)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => {
      const na = +/slide(\d+)\.xml$/.exec(a)![1];
      const nb = +/slide(\d+)\.xml$/.exec(b)![1];
      return na - nb;
    });

/** PPTX ArrayBuffer → ImportResult。解析失败抛错（原文展示、不替换文档）。 */
export const importPptx = async (buffer: ArrayBuffer): Promise<ImportResult> => {
  const entries = await unzip(buffer);
  const unknown = { value: 0 };
  const idg: IdGen = { value: 1 };
  const uid = makeUid(idg);

  // 文档级：标题（core.xml）、页面尺寸（presentation.xml）。
  let title = '导入的演示文稿';
  const core = entryByName(entries, 'docProps/core.xml');
  if (core) {
    const coreDoc = parseXml(entryText(core), 'core.xml');
    const t = coreDoc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')[0];
    if (t && t.textContent && t.textContent.trim().length > 0) title = t.textContent.trim();
  }
  const base = createDoc(title);
  const pres = entryByName(entries, 'ppt/presentation.xml');
  if (pres) {
    const presDoc = parseXml(entryText(pres), 'presentation.xml');
    const sldSz = desc(presDoc.documentElement, 'sldSz');
    if (sldSz) {
      const w = fromEmu(+attr(sldSz, 'cx') || 0);
      const h = fromEmu(+attr(sldSz, 'cy') || 0);
      if (w >= 1 && h >= 1) base.page = { w: Math.round(w), h: Math.round(h) };
    }
  }

  const parts = slidePartNames(entries);
  const slides: Slide[] = [];
  const skipped: string[] = [];
  for (const part of parts) {
    const slideEntry = entryByName(entries, part)!;
    const slideDoc = parseXml(entryText(slideEntry), part);
    const relPart = part.replace('/slides/', '/slides/_rels/') + '.rels';
    const relEntry = entryByName(entries, relPart);
    const rels = relEntry ? readRels(entryText(relEntry)) : new Map();
    const ctx: ImportCtx = {
      entries, slidePart: part, rels, mediaCache: new Map(), unknown,
      spidToNodeId: new Map(), skipped, slideNo: slides.length + 1,
    };

    const cSld = desc(slideDoc.documentElement, 'cSld');
    const spTree = cSld ? firstKid(cSld, 'spTree') : desc(slideDoc.documentElement, 'spTree');
    const parsed = spTree ? parseTree(spTree, ctx, uid, null) : [];
    const nodes = parseTiming(slideDoc, ctx, parsed);

    // 背景：p:bg/p:bgPr/a:solidFill。
    const bgEl = cSld ? firstKid(cSld, 'bg') : null;
    let bg: string | null = null;
    if (bgEl) bg = readColor(bgEl);

    slideDoc.documentElement.getAttribute('name');

    // GAP3：notesSlide 关系 → 读回备注文本（导出写的 notesSlide 有这个关系）。
    let notes: string | undefined;
    for (const rel of rels.values()) {
      if (typeof rel.type === 'string' && rel.type.endsWith('/notesSlide')) {
        const notesPart = resolvePart(part, rel.target);
        const notesEntry = entryByName(entries, notesPart);
        if (notesEntry) {
          const notesDoc = parseXml(entryText(notesEntry), notesPart);
          const text = readNotesText(notesDoc);
          if (text.length > 0) notes = text;
        }
      }
    }

    const slide: Slide = { id: `imp-s-${slides.length + 1}`, nodes, bg };
    if (notes !== undefined) slide.notes = notes;
    slides.push(slide);
  }

  if (slides.length === 0) throw new Error('PPTX 里没有可识别的幻灯片（slide）。');
  base.slides = slides;
  base.theme = createTheme();
  return { doc: base, unrecognized: unknown.value, skipped };
};
