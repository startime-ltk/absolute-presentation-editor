import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { build } from 'esbuild';

/**
 * S16 验收脚本：PPTX 双向可编辑导出 / 导入。
 *
 * 策略：
 *  - 用 esbuild 把 export/pptx.ts 与 import/pptx.ts 打包成浏览器 IIFE（注入全局），
 *    在真实浏览器（DOMParser / btoa / Blob 齐全）里跑 round-trip。
 *  - Node 端负责：构造确定性测试 Doc（六类齐全、3 页）→ 调导出 → 拿回 pptx 字节
 *    → 手写解 ZIP（store + deflate）断言包结构 → 比对导回 Doc 的节点数 / 类型 /
 *    文本 / box 偏差 → 打印真实数字。
 *  - 自检基于 data-* / class，不依赖按钮文案（本脚本直接调模块函数，连按钮都不点，更稳）。
 *
 * 端口用 4174（与 e2e 一致，不与用户 4173 冲突）；跑完只清自己 spawn 的进程。
 */
const ROOT = process.cwd();
const APP_PORT = 4174;
const APP_URL = `http://127.0.0.1:${APP_PORT}/`;
const OUT_DIR = path.join(ROOT, 'scripts', '.pptx-verify');
const RESULT_PPTX = path.join(ROOT, 'scripts', '.pptx-verify', 'sample.pptx');

function log(...a) { console.log('[verify-pptx]', ...a); }

/** 动态空闲 CDP 端口。 */
function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHttp(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not up */ }
    await sleep(200);
  }
  throw new Error('preview 未就绪：' + url);
}

function killTree(proc) {
  if (!proc) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', shell: true });
  else { try { proc.kill(); } catch { /* noop */ } }
}

function findEdge() {
  const fixed = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  if (fs.existsSync(fixed)) return fixed;
  const r = spawnSync('where', ['msedge'], { encoding: 'utf8', shell: true });
  const line = (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
  if (line) return line;
  throw new Error('找不到 msedge.exe');
}

// ── 测试文档（确定性，六类齐全，3 页）───────────────────────────────────────
const NOW = '2026-12-17T00:00:00.000Z';
const THEME = {
  colors: { bg: '#ffffff', text: '#191816', accent: '#a8442a', muted: '#6f6c66' },
  fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  scale: [48, 32, 24, 18, 14],
};
const text = (id, x, y, w, h, str, size = 24, align = 'left', valign = 'top') => ({
  id, type: 'text', box: { x, y, w, h },
  runs: [{ t: str, b: true }, { t: ' 绿色', color: '#00aa00' }],
  style: { size, lineHeight: 1.4, color: '@text', align, valign },
});
const shape = (id, x, y, w, h, kind = 'rect') => ({
  id, type: 'shape', box: { x, y, w, h }, shape: kind, fill: '@accent', stroke: '#333333', strokeWidth: 2,
});
const line = (id, x, y, w, h, arrow = false) => ({
  id, type: 'line', box: { x, y, w, h }, x1: 0, y1: 0, x2: w, y2: h, stroke: '@muted', strokeWidth: 3, arrow,
});
const smallPng = 'data:image/png;base64,' + Buffer.from(
  Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415408d763f8cfc000000301010018dd8db40000000049454e44ae426082', 'hex'),
).toString('base64');
const image = (id, x, y, w, h) => ({ id, type: 'image', box: { x, y, w, h }, src: smallPng, fit: 'cover' });
const table = (id, x, y, w, h) => ({
  id, type: 'table', box: { x, y, w, h }, rows: 3, cols: 3,
  colWidths: [w / 3, w / 3, w / 3], rowHeights: [h / 3, h / 3, h / 3],
  cells: [
    { t: 'A', rowspan: 2 }, { t: 'B' }, { t: 'C' },
    { t: '' }, { t: 'E', align: 'center' }, { t: 'F' },
    { t: 'G', colspan: 2 }, { t: '' }, { t: 'I', bold: true },
  ],
  borderColor: '@muted', borderWidth: 1, fontSize: 14,
});
const group = (id, x, y, w, h, children) => ({ id, type: 'group', box: { x, y, w, h }, children });

function makeDoc() {
  return {
    schema: 1,
    meta: { title: 'S16 双向验收', created: NOW, modified: NOW },
    page: { w: 1280, h: 720 },
    theme: JSON.parse(JSON.stringify(THEME)),
    slides: [
      { id: 's1', bg: null, nodes: [
        text('t1', 60, 40, 400, 80, '标题文本', 32, 'left', 'middle'),
        shape('sh1', 60, 160, 160, 120, 'rect'),
        shape('sh2', 240, 160, 160, 120, 'ellipse'),
        shape('sh3', 420, 160, 160, 120, 'triangle'),
        line('ln1', 60, 340, 300, 20, true),
        line('ln2', 60, 380, 300, 0, false),
      ] },
      { id: 's2', bg: '#fafafa', nodes: [
        image('im1', 60, 40, 320, 240),
        table('tb1', 440, 40, 480, 240),
      ] },
      { id: 's3', bg: null, nodes: [
        group('g1', 60, 40, 400, 200, ['t2', 'sh4']),
        { ...text('t2', 60, 40, 200, 80, '组内文本', 18), parentId: 'g1' },
        { ...shape('sh4', 280, 80, 160, 140, 'rect'), parentId: 'g1' },
        text('t3', 520, 40, 300, 60, '组外文本', 24),
      ] },
    ],
  };
}

// ── esbuild：把两个模块打成浏览器 IIFE ──────────────────────────────────────
async function bundleModules() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cfg = (entry, outfile, name) => ({
    entryPoints: [entry], bundle: true, format: 'iife', globalName: name,
    platform: 'browser', target: 'es2020', outfile, logLevel: 'silent',
  });
  await build(cfg(path.join(ROOT, 'src/export/pptx.ts'), path.join(OUT_DIR, 'exp.js'), 'APEExp'));
  await build(cfg(path.join(ROOT, 'src/import/pptx.ts'), path.join(OUT_DIR, 'imp.js'), 'APIImp'));
  return {
    exp: fs.readFileSync(path.join(OUT_DIR, 'exp.js'), 'utf8'),
    imp: fs.readFileSync(path.join(OUT_DIR, 'imp.js'), 'utf8'),
  };
}

// ── Node 端 ZIP 读取（本地头 + 中央目录，store / deflate-raw）────────────────
const ZIP_LOCAL = 0x04034b50, ZIP_CENTRAL = 0x02014b50, ZIP_EOCD = 0x06054b50;
function readZip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === ZIP_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('找不到 EOCD');
  const count = dv.getUint16(eocd + 10, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== ZIP_CENTRAL) throw new Error('中央目录签名错误 @' + p);
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOff = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (dv.getUint32(localOff, true) !== ZIP_LOCAL) throw new Error('本地头签名错误: ' + name);
    const lnLen = dv.getUint16(localOff + 26, true);
    const lxLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lnLen + lxLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : (() => { throw new Error('method ' + method); })();
    out.push({ name, data, method, compSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Node 端 ZIP 写入（store），仅验收脚本用：构造带未知对象的 pptx。 */
const CRC = (() => { const t = new Int32Array(256); for (let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c;} return t; })();
const crc32 = (b) => { let c=-1; for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&0xff]^(c>>>8); return (c^-1)>>>0; };
function buildZipNode(files) {
  const enc = new TextEncoder(); const locals = [], centrals = []; let off = 0;
  for (const f of files) {
    const nb = enc.encode(f.name); const data = Buffer.isBuffer(f.data) ? f.data : enc.encode(f.data);
    const crc = crc32(data); const n = data.length;
    const lh = Buffer.alloc(30 + nb.length); lh.writeUInt32LE(0x04034b50,0); lh.writeUInt16LE(20,4);
    lh.writeUInt16LE(0x0800,6); lh.writeUInt16LE(0,8); lh.writeUInt16LE(0,10); lh.writeUInt16LE(0x21,12);
    lh.writeUInt32LE(crc,14); lh.writeUInt32LE(n,18); lh.writeUInt32LE(n,22); lh.writeUInt16LE(nb.length,26); Buffer.from(nb).copy(lh,30);
    locals.push(lh, data);
    const ch = Buffer.alloc(46 + nb.length); ch.writeUInt32LE(0x02014b50,0); ch.writeUInt16LE(20,4);
    ch.writeUInt16LE(20,6); ch.writeUInt16LE(0x0800,8); ch.writeUInt16LE(0,10); ch.writeUInt16LE(0,12);
    ch.writeUInt16LE(0x21,14); ch.writeUInt32LE(crc,16); ch.writeUInt32LE(n,20); ch.writeUInt32LE(n,24);
    ch.writeUInt16LE(nb.length,28); ch.writeUInt32LE(off,42); Buffer.from(nb).copy(ch,46);
    centrals.push(ch); off += lh.length + n;
  }
  const cdOff = off; const cdSize = centrals.reduce((s,c)=>s+c.length,0);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50,0); eocd.writeUInt16LE(files.length,8);
  eocd.writeUInt16LE(files.length,10); eocd.writeUInt32LE(cdSize,12); eocd.writeUInt32LE(cdOff,16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

// ── 断言工具 ─────────────────────────────────────────────────────────────────
let PASS = 0, FAIL = 0;
function check(name, cond, detail = '') {
  if (cond) { PASS++; log('  ✓', name, detail); }
  else { FAIL++; console.error('  ✗', name, detail); }
}
const txt = (entries, name) => {
  const e = entries.find((x) => x.name === name);
  return e ? e.data.toString('utf8') : null;
};

/** 包结构断言（unzip -l 等价 + 内容片段）。 */
function assertPackage(entries, doc) {
  log('包结构（等价 unzip -l）：');
  for (const e of entries) log('   ', String(e.compSize).padStart(7), e.name);
  const names = new Set(entries.map((e) => e.name));
  check('Content_Types 存在', names.has('[Content_Types].xml'));
  check('presentation.xml 存在', names.has('ppt/presentation.xml'));
  check('slideMaster / slideLayout / theme 齐全',
    names.has('ppt/slideMasters/slideMaster1.xml') &&
    names.has('ppt/slideLayouts/slideLayout1.xml') &&
    names.has('ppt/theme/theme1.xml'));
  check('docProps 齐全', names.has('docProps/core.xml') && names.has('docProps/app.xml'));
  check('slide 数 = ' + doc.slides.length,
    doc.slides.every((_, i) => names.has(`ppt/slides/slide${i + 1}.xml`)));
  check('slide rels 齐全',
    doc.slides.every((_, i) => names.has(`ppt/slides/_rels/slide${i + 1}.xml.rels`)));
  check('media 存在', Array.from(names).some((n) => n.startsWith('ppt/media/')));
  check('根 rels 存在', names.has('_rels/.rels'));
  check('presentation rels 存在', names.has('ppt/_rels/presentation.xml.rels'));

  const ct = txt(entries, '[Content_Types].xml') || '';
  check('Content_Types 用 Override 声明 slide', /PartName="\/ppt\/slides\/slide1\.xml"/.test(ct));
  check('Content_Types 用 Default 声明 rels/xml', /Extension="rels"/.test(ct) && /Extension="xml"/.test(ct));
  check('Content_Types 声明 png media', /Extension="png"/.test(ct));

  const pres = txt(entries, 'ppt/presentation.xml') || '';
  check('presentation sldSz = 12192000×6858000', /cx="12192000" cy="6858000"/.test(pres));
  check('presentation sldIdLst 有 3 项', (pres.match(/<p:sldId /g) || []).length === 3);

  const s1 = txt(entries, 'ppt/slides/slide1.xml') || '';
  check('spTree 前两个元素是 nvGrpSpPr / grpSpPr',
    s1.indexOf('<p:spTree>') >= 0 &&
    s1.indexOf('<p:nvGrpSpPr>') < s1.indexOf('<p:grpSpPr/>') &&
    s1.indexOf('<p:grpSpPr/>') < s1.indexOf('<p:sp>'));
  check('文本是真 txBody + a:t', /<p:txBody>/.test(s1) && /<a:t /.test(s1));
  check('形状是 prstGeom', /a:prstGeom prst="(rect|ellipse|triangle)"/.test(s1));
  check('线条是 cxnSp', /<p:cxnSp>/.test(s1));
  const s2 = txt(entries, 'ppt/slides/slide2.xml') || '';
  check('图片是 p:pic + a:blip', /<p:pic>/.test(s2) && /<a:blip /.test(s2));
  check('表格是 a:tbl + gridSpan', /<a:tbl>/.test(s2) && /gridSpan="2"/.test(s2));
  const s3 = txt(entries, 'ppt/slides/slide3.xml') || '';
  check('组合是 p:grpSp + chOff/chExt', /<p:grpSp>/.test(s3) && /<a:chOff/.test(s3) && /<a:chExt/.test(s3));
  check('每页对象 descr 带 APEX1 元数据',
    [s1, s2, s3].every((s) => (s.match(/descr="APEX1:/g) || []).length >= 1),
    [s1, s2, s3].map((s) => (s.match(/descr="APEX1:/g) || []).length).join('/'));

  const s1rels = txt(entries, 'ppt/slides/_rels/slide1.xml.rels') || '';
  check('slide rels 指向 layout 与 media', /slideLayout1\.xml/.test(s1rels) && /image/.test(txt(entries, 'ppt/slides/_rels/slide2.xml.rels') || ''));
}

// ── round-trip 对比 ────────────────────────────────────────────────────────
const flatten = (doc) => doc.slides.flatMap((s) => s.nodes.map((n) => ({ slide: s.id, node: n })));
const textOf = (n) => {
  if (n.type === 'text') return n.runs.map((r) => r.t).join('');
  if (n.type === 'table') return n.cells.map((c) => c.t).join('|');
  return '';
};

function compareDocs(orig, back) {
  const a = flatten(orig), b = flatten(back);
  console.log(`\n  [round-trip] 页数 ${orig.slides.length} → ${back.slides.length}，节点数 ${a.length} → ${b.length}`);
  let maxBoxDelta = 0;
  const typesA = {}, typesB = {};
  for (const x of a) typesA[x.node.type] = (typesA[x.node.type] || 0) + 1;
  for (const x of b) typesB[x.node.type] = (typesB[x.node.type] || 0) + 1;
  log('  类型分布 原:', JSON.stringify(typesA), ' 导回:', JSON.stringify(typesB));
  const byIdA = new Map(a.map((x) => [x.node.id, x]));
  const byIdB = new Map(b.map((x) => [x.node.id, x]));

  let missing = 0, typeMismatch = 0, textMismatch = 0, parentMismatch = 0;
  for (const [id, x] of byIdA) {
    const y = byIdB.get(id);
    if (!y) { missing++; console.log(`    ✗ 丢失节点 ${id}`); continue; }
    if (x.node.type !== y.node.type) { typeMismatch++; console.log(`    ✗ 类型不符 ${id}: ${x.node.type}→${y.node.type}`); continue; }
    if (textOf(x.node) !== textOf(y.node)) {
      textMismatch++;
      console.log(`    ✗ 文本不符 ${id}: "${textOf(x.node)}"→"${textOf(y.node)}"`);
    }
    const pa = x.node.parentId ?? null, pb = y.node.parentId ?? null;
    if (pa !== pb) { parentMismatch++; console.log(`    ✗ parentId 不符 ${id}: ${pa}→${pb}`); }
    for (const k of ['x', 'y', 'w', 'h']) {
      const d = Math.abs(x.node.box[k] - y.node.box[k]);
      if (d > maxBoxDelta) maxBoxDelta = d;
      if (d > 2) console.log(`    ✗ box.${k} 偏差 ${d.toFixed(3)}px > 2px (${id})`);
    }
  }
  // 表格 span 比对
  let spanMismatch = 0;
  for (const x of a.filter((o) => o.node.type === 'table')) {
    const y = byIdB.get(x.node.id);
    if (!y || y.node.type !== 'table') continue;
    const ta = x.node, tb = y.node;
    if (ta.rows !== tb.rows || ta.cols !== tb.cols) spanMismatch++;
    ta.cells.forEach((c, i) => {
      const d = tb.cells[i];
      if (!d) { spanMismatch++; return; }
      if ((c.rowspan || 1) !== (d.rowspan || 1) || (c.colspan || 1) !== (d.colspan || 1)) spanMismatch++;
    });
  }
  console.log(`  [round-trip] 丢失 ${missing}，类型不符 ${typeMismatch}，文本不符 ${textMismatch}，parentId 不符 ${parentMismatch}，表格 span 不符 ${spanMismatch}，最大 box 偏差 ${maxBoxDelta.toFixed(4)}px`);

  check('节点数一致', a.length === b.length, `${a.length} vs ${b.length}`);
  check('无节点丢失', missing === 0);
  check('类型全一致', typeMismatch === 0);
  check('文本全一致', textMismatch === 0);
  check('parentId 全一致（组合导回）', parentMismatch === 0);
  check('表格 span 全一致', spanMismatch === 0);
  check('box 偏差 ≤ 2px', maxBoxDelta <= 2, `max=${maxBoxDelta.toFixed(4)}px`);
  return { a: a.length, b: b.length, maxBoxDelta };
}

// ── 主流程 ──────────────────────────────────────────────────────────────────
let previewProc = null, edgeProc = null, profileDir = null, ws = null;
const cleanup = () => { killTree(edgeProc); edgeProc = null; killTree(previewProc); previewProc = null; if (ws) { try { ws.close(); } catch { /* noop */ } ws = null; } if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* noop */ } profileDir = null; } };

/** 极简 CDP：seq + pending。 */
function makeCdp() {
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('EVAL FAILED: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  return { send, evaluate };
}

async function main() {
  log('0/5 esbuild 打包导出/导入模块…');
  const bundles = await bundleModules();
  const doc = makeDoc();

  log('1/5 启动 vite preview (4174)…');
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  previewProc = spawn(process.execPath, [viteBin, 'preview', '--port', String(APP_PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  await waitHttp(APP_URL);

  log('2/5 启动 headless Edge…');
  const cdpPort = await freePort();
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-pptx-'));
  edgeProc = spawn(findEdge(), [
    '--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profileDir}`,
    '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
    '--window-size=1440,900', APP_URL,
  ], { stdio: 'ignore' });

  log('3/5 连接 CDP，注入模块并跑导出→导入 round-trip…');
  let target = null;
  const end = Date.now() + 30000;
  while (Date.now() < end && !target) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && (t.url || '').includes(String(APP_PORT)) && t.webSocketDebuggerUrl);
    } catch { /* not up */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('找不到 CDP target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws 连接失败')); });
  const cdp = makeCdp();

  // 导航到 about:blank：应用页会因 localStorage/beforeunload  intermittently reload，
  // 冲掉注入的全局（竞态，实测 exp=true/imp=true 交替丢失）。空白页无 App、不 reload，
  // DOMParser / btoa / atob / Blob / DecompressionStream 全部可用，是干净的验证宿主。
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await sleep(400);
  await cdp.evaluate(bundles.exp + '\n;globalThis.APEExp = APEExp;');
  await cdp.evaluate(bundles.imp + '\n;globalThis.APIImp = APIImp;');
  const readyObj = await cdp.evaluate('({exp:!!globalThis.APEExp,imp:!!globalThis.APIImp})');
  const ready = readyObj && readyObj.exp && readyObj.imp;
  if (!ready) throw new Error('模块未注入成功：' + JSON.stringify(readyObj));
  log('  模块注入完成（about:blank 宿主）；APEExp / APIImp 已就位');

  // 在浏览器里：原 Doc → pptx bytes → 导回 Doc。字节以 base64 传回 Node 落盘与结构检查。
  const rt = await cdp.evaluate(`(async () => {
    const doc = ${JSON.stringify(doc)};
    const exp = globalThis.APEExp.exportDocToPptx(doc);
    const bytes = exp.bytes;
    let bin = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH));
    const b64 = btoa(bin);
    const imp = await globalThis.APIImp.importPptx(bytes.slice().buffer);
    return { b64, unrecognized: exp.unrecognized, back: imp.doc, impUnrecognized: imp.unrecognized, bytes: bytes.length };
  })()`);

  log(`4/5 落盘 pptx (${rt.bytes} bytes) 并断言包结构…`);
  const pptxBuf = Buffer.from(rt.b64, 'base64');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(RESULT_PPTX, pptxBuf);
  const entries = readZip(new Uint8Array(pptxBuf));
  log('  样例已存:', RESULT_PPTX);
  assertPackage(entries, doc);

  log('5/5 比对 round-trip…');
  check('导出端未识别对象数 = 0', rt.unrecognized === 0, `实际 ${rt.unrecognized}`);
  const stats = compareDocs(doc, rt.back);
  check('导入端未识别对象数 = 0', rt.impUnrecognized === 0, `实际 ${rt.impUnrecognized}`);

  // 验收 10/11：导出端跳过未知对象并计数；导入端遇 chart（非 a:tbl 的 graphicFrame）不崩溃且计数；损坏文件抛原文错。
  // A. 导出端：未知 type 计数（浏览器里调，已在上面注入 APEExp）。
  const expUnknown = await cdp.evaluate(`(() => {
    const badDoc = { schema:1, meta:{title:'x',created:'',modified:''}, page:{w:1280,h:720},
      theme:${JSON.stringify(THEME)}, slides:[{id:'s1',bg:null,nodes:[
        {id:'x1',type:'chart',box:{x:0,y:0,w:100,h:100}},
        {id:'x2',type:'smartart',box:{x:0,y:0,w:100,h:100}},
      ]}] };
    return globalThis.APEExp.exportDocToPptx(badDoc).unrecognized;
  })()`);

  // B. 导入端：Node 端把 sample.pptx 解包，往 slide1 的 spTree 注入一个 chart graphicFrame，重打包后传入浏览器导回。
  const chartFrame =
    '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="99" name="Chart 1"/>' +
    '<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm>' +
    '<a:off x="0" y="0"/><a:ext cx="952500" cy="952500"/></p:xfrm>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"/></a:graphic></p:graphicFrame>';
  const patchedEntries = entries.map((e) => {
    if (e.name !== 'ppt/slides/slide1.xml') return { name: e.name, data: e.data };
    const s = e.data.toString('utf8').replace('</p:spTree>', chartFrame + '</p:spTree>');
    return { name: e.name, data: Buffer.from(s, 'utf8') };
  });
  const chartPptxB64 = buildZipNode(patchedEntries).toString('base64');
  const b64ToU8Expr = `(b64) => { const bin=atob(b64); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i); return u; }`;
  const edge = await cdp.evaluate(`(async () => {
    const toU8 = ${b64ToU8Expr};
    let impChart = null, chartErr = '';
    try { impChart = await globalThis.APIImp.importPptx(toU8(${JSON.stringify(chartPptxB64)}).buffer); }
    catch (e) { chartErr = String(e && e.message ? e.message : e); }
    const chartCount = impChart ? impChart.unrecognized : -1;
    const nodesAfter = impChart ? impChart.doc.slides[0].nodes.length : -1;
    // C. 损坏文件：随机字节必须抛错。
    let corruptThrew = false, corruptMsg = '';
    try { await globalThis.APIImp.importPptx(new Uint8Array([1,2,3,4,5]).buffer); }
    catch (e) { corruptThrew = true; corruptMsg = String(e && e.message ? e.message : e); }
    return { chartCount, nodesAfter, chartErr, corruptThrew, corruptMsg };
  })()`);
  check('导出端跳过未知对象并计数 = 2', expUnknown === 2, `实际 ${expUnknown}`);
  check('导入端遇 chart 不崩溃', edge.chartErr === '', edge.chartErr.slice(0, 80));
  check('导入端 chart 计为未识别对象 ≥ 1', edge.chartCount >= 1, `实际 ${edge.chartCount}`);
  check('导入 chart 不影响其它节点（slide1 节点数不变）', edge.nodesAfter === 6, `实际 ${edge.nodesAfter}`);
  check('损坏文件导入抛错（不静默替换文档）', edge.corruptThrew === true, edge.corruptMsg.slice(0, 60));

  console.log('\n==================================');
  console.log(`  PASS ${PASS} / FAIL ${FAIL}`);
  console.log(`  Round-trip: 节点 ${stats.a}→${stats.b}，最大 box 偏差 ${stats.maxBoxDelta.toFixed(4)}px`);
  console.log('==================================');
  cleanup();
  process.exit(FAIL === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[verify-pptx] 异常：', err && err.stack ? err.stack : err);
  check('verify 生命周期无异常', false, (err && err.message) || String(err));
  cleanup();
  console.log(`\n  PASS ${PASS} / FAIL ${FAIL}`);
  process.exit(1);
});
