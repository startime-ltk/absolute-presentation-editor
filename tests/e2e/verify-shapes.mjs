/**
 * tests/e2e/verify-shapes.mjs — GAP1A 形状库断言（独立于 npm run e2e）
 *
 * 覆盖：17 种 shape 的 clip-path 渲染、下拉面板 data-shape 标记、
 * 逐形状「插入 → 渲染 → clip-path 生效 → 撤销」、PPTX round-trip、
 * 导出 HTML 里 clip-path 随 style 走。
 *
 * 用法：node tests/e2e/verify-shapes.mjs
 * 自启 vite preview(4174) + 全新 profile 的 headless Edge，只清理自己起的进程。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { connect, sleep } from './cdp.mjs';
import { docOf } from './fixtures.mjs';

const ROOT = process.cwd();
const APP = 'http://127.0.0.1:4174/';
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

/** 与 TASK-GAP1A.md §1 的 shape 字面量联合逐字对应。 */
const SHAPES = [
  'rect', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star5',
  'arrowRight', 'arrowLeft', 'arrowUp', 'arrowDown', 'chevron',
  'callout', 'cross', 'trapezoid', 'parallelogram', 'cylinder', 'cloud',
];
/** rect 无 clip-path；ellipse 用 borderRadius:50%。其余 15 种必须是 polygon(...)。 */
const CLIPPED = SHAPES.filter((s) => s !== 'rect' && s !== 'ellipse');
const NEW_SHAPES = SHAPES.slice(3);

const results = [];
const check = (label, ok, detail) => {
  results.push({ label, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === undefined ? '' : ' :: ' + JSON.stringify(detail)}`);
};

function log(...a) { console.log('[verify-shapes]', ...a); }

function freePort() {
  return new Promise((res, rej) => {
    const srv = net.createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => res(p));
    });
  });
}

function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(true));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(false)));
  });
}

function findEdge() {
  const fixed = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  if (fs.existsSync(fixed)) return fixed;
  const r = spawnSync('where', ['msedge'], { encoding: 'utf8', shell: true });
  const line = (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
  if (line) return line;
  throw new Error('找不到 msedge.exe');
}

async function waitHttp(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch { /* preview 未就绪 */ }
    await sleep(250);
  }
  throw new Error(`preview 未在 ${timeoutMs}ms 内就绪：${url}`);
}

const killProcTree = (proc) => {
  if (!proc) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', shell: true });
  } else {
    try { proc.kill(); } catch { /* noop */ }
  }
};

const shapeNode = (id, shape, x, y) => ({
  id, type: 'shape', box: { x, y, w: 140, h: 110 }, shape, fill: '@accent',
});

/** 读画布上全部 shape 渲染元素的 data-shape / clipPath / borderRadius。 */
const renderedShapes = (c) => c.eval(`(() => {
  const out = {};
  for (const el of document.querySelectorAll('.canvas-page [data-shape]')) {
    out[el.getAttribute('data-shape')] = {
      clip: el.style.clipPath || '',
      radius: el.style.borderRadius || '',
    };
  }
  return out;
})()`);

async function runShapeChecks(c) {
  // ── 1. 17 种形状一次性渲染，clip-path 全部生效 ──────────────────────────
  await c.loadDoc(docOf(SHAPES.map((s, i) => shapeNode(`SH${i}`, s, (i % 6) * 180, Math.floor(i / 6) * 150))));
  await sleep(400);
  const all = await renderedShapes(c);
  check('1 17 种 shape 全部渲染出 data-shape 元素',
    all && Object.keys(all).length === SHAPES.length, { n: all && Object.keys(all).length });
  const missingClip = CLIPPED.filter((s) => !all || !/^polygon\(/.test(all[s]?.clip || ''));
  check('2 15 种非矩形/椭圆的 clip-path 都是 polygon(...)', missingClip.length === 0, { missingClip });
  check('3 rect 不加 clip-path', all && all.rect && all.rect.clip === '', all && all.rect);
  check('4 ellipse 用 borderRadius:50%', all && all.ellipse && all.ellipse.radius.includes('50%'), all && all.ellipse);

  // ── 2. 下拉面板：17 项、data-shape 与契约字面量一一对应 ──────────────────
  await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
  await c.clickSel('[data-shape-trigger]');
  await sleep(250);
  const panel = await c.eval(`(() => {
    const p = document.querySelector('[data-shape-panel]');
    if (!p) return null;
    return {
      count: p.querySelectorAll('button[data-shape]').length,
      names: Array.from(p.querySelectorAll('button[data-shape]')).map((b) => b.getAttribute('data-shape')),
    };
  })()`);
  check('5 点「形状」出现下拉面板 [data-shape-panel]', panel !== null);
  check('6 面板列出 17 种形状', panel && panel.count === SHAPES.length, panel && { count: panel.count });
  check('7 data-shape 标记与契约字面量一一对应',
    panel && SHAPES.every((s) => panel.names.includes(s)), panel && panel.names);
  await c.esc();
  await sleep(150);
  check('8 Esc 关闭形状面板', (await c.eval('!!document.querySelector("[data-shape-panel]")')) === false);

  // ── 3. 每个新形状：插入 → 渲染 → clip-path → 撤销 ────────────────────────
  for (const kind of NEW_SHAPES) {
    await c.loadDoc(docOf([]));
    await c.clickSel('[data-shape-trigger]');
    await sleep(180);
    await c.clickSel(`[data-shape-panel] button[data-shape="${kind}"]`);
    await sleep(450);

    const doc = await c.getDoc();
    const nodes = doc && doc.slides && doc.slides[0] ? doc.slides[0].nodes : [];
    check(`9-${kind} 插入 → model.shape=${kind}`,
      nodes.length === 1 && nodes[0].shape === kind, nodes.map((n) => n.shape));

    const el = await c.eval(`(() => {
      const e = document.querySelector('.canvas-page [data-node-id] [data-shape]');
      return e ? { shape: e.getAttribute('data-shape'), clip: e.style.clipPath || '' } : null;
    })()`);
    check(`10-${kind} 渲染 → CSS clip-path 生效`,
      el && el.shape === kind && /^polygon\(/.test(el.clip), el);

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(200);
    const mid = await c.getDoc();
    check(`11-${kind} 第一次 Ctrl+Z → 退回矩形`,
      mid && mid.slides[0].nodes.length === 1 && mid.slides[0].nodes[0].shape === 'rect',
      mid && mid.slides[0].nodes.map((n) => n.shape));
    await c.ctrlZ();
    await sleep(300);
    const after = await c.getDoc();
    check(`12-${kind} 第二次 Ctrl+Z → 节点删除`,
      after && after.slides[0].nodes.length === 0, after && after.slides[0].nodes.length);
  }

  // ── 4. PPTX round-trip：至少 diamond/hexagon/star5/arrow 四种 ────────────
  const rt = ['diamond', 'hexagon', 'star5', 'arrowRight', 'arrowUp'];
  await c.loadDoc(docOf(rt.map((s, i) => shapeNode(`RT${i}`, s, 100 + i * 200, 200))));
  await c.eval(`(() => {
    window.__shapePptxBlob = null;
    if (!window.__shapePptxPatch) {
      window.__shapePptxPatch = true;
      const orig = URL.createObjectURL;
      URL.createObjectURL = function (b) { window.__shapePptxBlob = b; return orig.call(URL, b); };
    }
    return true;
  })()`);
  await c.clickSel('[data-export-pptx="true"]');
  let b64 = null;
  for (let i = 0; i < 60 && !b64; i += 1) {
    b64 = await c.eval(`(async () => {
      if (!window.__shapePptxBlob) return null;
      const u = new Uint8Array(await window.__shapePptxBlob.arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 1) s += String.fromCharCode(u[i]);
      return btoa(s);
    })()`).catch(() => null);
    if (!b64) await sleep(200);
  }
  check('13 导出 PPTX 捕获到字节流', typeof b64 === 'string' && b64.length > 100, b64 && b64.length);
  if (typeof b64 === 'string') {
    const tmp = path.join(os.tmpdir(), `ape-gap1a-${process.pid}.pptx`);
    fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
    await c.setFileInput('[data-pptx-file-input="true"]', tmp);
    await sleep(600);
    const imported = await c.getDoc();
    const got = imported && imported.slides[0] ? imported.slides[0].nodes.map((n) => n.shape) : [];
    check('14 PPTX round-trip：diamond/hexagon/star5/arrow 形状类型保持',
      rt.length === got.length && rt.every((s, i) => got[i] === s), { want: rt, got });
    try { fs.rmSync(tmp, { force: true }); } catch { /* noop */ }
  }

  // ── 5. 导出 HTML：clip-path 跟着 inline style 走 ────────────────────────
  await c.loadDoc(docOf([
    shapeNode('H1', 'diamond', 100, 100),
    shapeNode('H2', 'star5', 400, 100),
    shapeNode('H3', 'arrowRight', 700, 100),
  ]));
  await sleep(300);
  const html = await c.exportHtml('[data-export="true"]');
  check('15 导出 HTML 含 diamond 的 clip-path',
    typeof html === 'string' && html.includes('polygon(50% 0, 100% 50%, 50% 100%, 0 50%)'));
  check('16 导出 HTML 含 star5 / arrowRight 的 clip-path',
    typeof html === 'string' && /polygon\(50% 0%, 61% 35%/.test(html) &&
    /polygon\(0 20%, 60% 20%/.test(html));
}

async function main() {
  if (await portInUse(4174)) throw new Error('4174 端口被占用；先停掉占用者再跑 verify-shapes');

  log('1/4 构建 dist-desktop …');
  const build = spawnSync(process.execPath, [VITE_BIN, 'build', '--config', 'vite.desktop.config.ts'], {
    cwd: ROOT, stdio: 'inherit',
  });
  if (build.status !== 0) throw new Error(`vite build 失败，exit=${build.status}`);

  log('2/4 起 preview + 全新 profile 的 headless Edge …');
  const previewProc = spawn(process.execPath,
    [VITE_BIN, 'preview', '--config', 'vite.desktop.config.ts', '--port', '4174', '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' });
  let edgeProc = null;
  let client = null;
  let profile = null;
  try {
    await waitHttp(APP);
    const cdpPort = await freePort();
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-shapes-'));
    edgeProc = spawn(findEdge(), [
      '--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`,
      '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
      '--window-size=1440,900', APP,
    ], { stdio: 'ignore' });
    log('3/4 连 CDP 并跑形状断言 …');
    client = await connect(cdpPort, APP);
    await runShapeChecks(client);
  } finally {
    log('4/4 清理自己起的进程 …');
    if (client) { try { client.close(); } catch { /* noop */ } }
    killProcTree(edgeProc);
    killProcTree(previewProc);
    if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* noop */ } }
  }

  const pass = results.filter((r) => r.ok).length;
  const fail = results.length - pass;
  console.log(`\n结果：PASS ${pass} / FAIL ${fail}（共 ${results.length} 条）`);
  if (fail > 0) {
    console.log('失败项：\n  - ' + results.filter((r) => !r.ok).map((r) => r.label).join('\n  - '));
  }
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('verify-shapes 异常：', err && err.stack ? err.stack : err);
  process.exit(2);
});
