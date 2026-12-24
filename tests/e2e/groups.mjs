/**
 * tests/e2e/groups.mjs — G1—G7 核心回归断言（S15 固化）
 *
 * 只从 144 个探针里固化「每轮都会重复验」的核心链路，共 54 条断言（40—60 内）。
 * 定位一律 data-* / class / 结构序号，不用按钮文案（文案已改过两次）。
 * 注入一律 loadDoc() 的 beforeunload 钩子（坑 23）。
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { suite, check } from './runner.mjs';
import { runGap2 } from './verify-gap2.mjs';
import { runGap2B } from './verify-gap2b.mjs';
import { runGap1C } from './verify-gap1c.mjs';
import { runGap1D } from './verify-gap1d.mjs';
import { runGap1E } from './verify-gap1e.mjs';
import { runGap2C } from './verify-gap2c.mjs';
import { runGap3 } from './verify-gap3.mjs';
import { runGap3B } from './verify-gap3b.mjs';
import { runGap2D } from './verify-gap2d.mjs';
import { runGap1F } from './verify-gap1f.mjs';
import { runGap3C } from './verify-gap3c.mjs';
import { runDark } from './verify-dark.mjs';
import { runComments } from './verify-comments.mjs';
import { runNesting } from './verify-nesting.mjs';
import { runViewTools } from './verify-viewtools.mjs';
import { runZoomFit } from './verify-zoomfit.mjs';
import { runMinimap } from './verify-minimap.mjs';
import { runDeep } from './verify-deep.mjs';
import { runWpsDeep } from './verify-wpsdeep.mjs';
import { runChart } from './verify-chart.mjs';
import { openTarget, sleep } from './cdp.mjs';
import {
  near, shape, textNode, tableNode, docOf, groupDoc,
  boxOf, centerOfNode, handleCenter, layerInfo, docToScreen, cellsOf,
  selInfo, editorState, kv, nodeOf, tableOf, makeQuadPng, colorNear,
} from './fixtures.mjs';

const APP = 'http://127.0.0.1:4174/';
const BLANK = { x: 300, y: 760 };

/** 全程收集未捕获异常 / console.error / log error。 */
function collectProblems(c) {
  const problems = [];
  c.onEvent = (m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      const desc = d.exception && (d.exception.description || d.exception.value);
      problems.push('exception: ' + String(desc || d.text || '').slice(0, 240));
    }
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error');
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('log: ' + m.params.entry.text);
  };
  return problems;
}

/** 过滤掉无害的 favicon 404（preview 不带 favicon，浏览器必发一次 404）。 */
const realProblems = (problems) => problems.filter((p) => !/404 \(Not Found\)/.test(p));

const textOf = (n) => (n && n.runs ? n.runs.map((r) => r.t).join('') : '');

/** 顶栏插入按钮：第 0 个 .tb-group 内按结构序号（0 文本 1 图形 2 线条 3 图片 4 表格）。 */
const INSERT = { text: 0, shape: 1, image: 3, table: 4 };
const insertBtn = (c, which) => c.clickNth('.ape-topbar .tb-group', INSERT[which]);

const nodeCount = (c) => c.eval('document.querySelectorAll(".canvas-page [data-node-id]").length');

/** 把节点拖到目标文档 x；onStep(i) 在最后一步采样。 */
async function dragNodeToX(c, id, targetDocX, opts = {}) {
  const layer = await layerInfo(c);
  const box = await boxOf(c, id);
  const from = docToScreen(layer, box.x + box.w / 2, box.y + box.h / 2);
  const dx = (targetDocX - box.x) * layer.z;
  let during = null;
  await c.drag(from, dx, 0, { steps: opts.steps ?? 5, modifiers: opts.modifiers ?? 0, onStep: opts.onStep || null });
  await sleep(300);
  return { during, box: await boxOf(c, id) };
}

const guides = (c) => c.eval(`Array.from(document.querySelectorAll('[data-snap-guide]')).map((el) => ({
  axis: el.getAttribute('data-snap-guide'), kind: el.getAttribute('data-snap-kind'),
  left: parseFloat(el.style.left),
}))`);
const gapMarks = (c) => c.eval(`Array.from(document.querySelectorAll('[data-snap-gap]')).map((el) => {
  const r = el.getBoundingClientRect();
  return { axis: el.getAttribute('data-snap-gap'), w: Math.round(r.width * 10) / 10 };
})`);

export async function runGroups(c) {
  // ESM 顶层 import 先于 run.mjs 的 main() 执行，故端口必须在使用时读 env。
  const CDP_PORT = Number(process.env.APE_E2E_CDP_PORT || 9222);
  const problems = collectProblems(c);

  // ── G1 基础编辑（来自 s5）─────────────────────────────────────────────────
  await suite('G1 基础编辑', async () => {
    await c.loadDoc(docOf([]));
    const n0 = await nodeCount(c);

    await insertBtn(c, 'shape');
    await sleep(300);
    const n1 = await nodeCount(c);
    check('G1-1 插入图形 → 节点 +1', n1 === n0 + 1, { n1 });

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(200);
    check('G1-2 Ctrl+Z → 图形消失', (await nodeCount(c)) === n0);
    await c.ctrlShiftZ();
    await sleep(200);
    check('G1-3 Ctrl+Shift+Z → 图形回来', (await nodeCount(c)) === n1);

    // 连续输入一步撤销
    await c.loadDoc(docOf([]));
    await insertBtn(c, 'text');
    await sleep(250);
    check('G1-4 插入文本后进入编辑态', (await editorState(c)).text);
    for (const ch of ['一', '二', '三', '四', '五', '六', '七', '八']) await c.type(ch);
    const typed = await c.eval('document.activeElement && document.activeElement.textContent');
    check('G1-5 连续输入 8 字都在编辑器里', typed === '一二三四五六七八', { typed });
    await c.esc();
    await sleep(200);
    await c.clickAt(BLANK.x, BLANK.y);
    await c.ctrlZ();
    await sleep(1500);
    const docUndone = await c.getDoc();
    const undoneText = textOf(nodeOf(docUndone, docUndone.slides[0].nodes[0].id));
    check('G1-7 一次 Ctrl+Z 把连续 8 字全退掉（合并生效）', undoneText === '', { undoneText });

    // 输入框内 Ctrl+Z 不撤文档
    await c.loadDoc(docOf([]));
    await insertBtn(c, 'shape');
    await sleep(200);
    const shapeId = (await c.getDoc()).slides[0].nodes[0].id;
    const sc = await centerOfNode(c, shapeId);
    await c.clickAt(sc.x, sc.y);
    await sleep(150);
    await c.eval(`(() => { const el = document.querySelector('.num-input'); if (el) el.focus(); return true; })()`);
    const nBefore = await nodeCount(c);
    await c.ctrlZ();
    await sleep(200);
    check('G1-9 输入框内 Ctrl+Z 不撤文档（节点数不变）', (await nodeCount(c)) === nBefore, { nBefore, now: await nodeCount(c) });
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
  });

  // ── G2 指针回归（来自 s7/s8/s12，最重要）───────────────────────────────────
  await suite('G2 指针回归', async () => {
    const scene = () => docOf([shape('A', 200, 100, 200, 120, '@accent'), textNode('T', 700, 100, 480, 120, '回归文本')]);
    await c.loadDoc(scene());

    const sc = await centerOfNode(c, 'A');
    await c.clickAt(sc.x, sc.y);
    await sleep(150);
    check('G2-0 选中图形后出现 8 个手柄', (await selInfo(c, ['A'])).A.handles === 8, (await selInfo(c, ['A'])).A);

    const b0 = await boxOf(c, 'A');
    const se = await handleCenter(c, 'A', 'se');
    await c.drag(se, 100, 100);
    const b1 = await boxOf(c, 'A');
    check('G2-2 拖 se +100/+100 → 300×220 左上不动', near(b1.x, 200) && near(b1.y, 100) && near(b1.w, 300) && near(b1.h, 220), b1);

    await c.ctrlZ();
    await sleep(250);
    const b2 = await boxOf(c, 'A');
    check('G2-3 Ctrl+Z 回退缩放（回到 200×120）', near(b2.w, 200) && near(b2.h, 120), b2);
    await c.ctrlShiftZ();
    await sleep(250);
    const b3 = await boxOf(c, 'A');
    check('G2-4 Ctrl+Shift+Z 重做缩放（300×220）', near(b3.w, 300) && near(b3.h, 220), b3);

    // 先拖 3 次手柄，再双击文本（坑 1 的高危路径）
    const ac = await centerOfNode(c, 'A');
    await c.clickAt(ac.x, ac.y);
    await sleep(150);
    for (let i = 0; i < 3; i += 1) {
      const h = await handleCenter(c, 'A', 'se');
      if (!h) break;
      await c.drag(h, 8, 8);
    }
    const tc = await centerOfNode(c, 'T');
    let enteredFirst = false;
    let allThree = true;
    for (let round = 1; round <= 3; round += 1) {
      await c.dblclickAt(tc.x, tc.y);
      await sleep(200);
      const inEdit = (await editorState(c)).text;
      if (round === 1) enteredFirst = inEdit;
      if (!inEdit) allThree = false;
      if (inEdit) { await c.esc(); await sleep(150); await c.clickAt(BLANK.x, BLANK.y); }
    }
    check('G2-5 拖过手柄后双击文本仍能进编辑（坑 1 未复发）', enteredFirst);
    check('G2-6 连续三次双击都能进编辑（坑 2 未复发）', allThree);
    void b0;
  });

  // ── G3 表格（来自 s8/s12）─────────────────────────────────────────────────
  await suite('G3 表格', async () => {
    const savedTable = () => c.eval(`(() => {
      const s = localStorage.getItem('ape.doc.v1'); if (!s) return null;
      const d = JSON.parse(s);
      for (const sl of d.slides) for (const n of sl.nodes) if (n.type === 'table') return n;
      return null;
    })()`);

    await c.loadDoc(docOf([]));
    await insertBtn(c, 'table');
    await sleep(400);
    let cells = await cellsOf(c);
    check('G3-0 插入 3×3 表格 → 9 格', cells.length === 9, { n: cells.length });

    await c.clickAt(cells[0].cx, cells[0].cy);
    await sleep(200);
    await c.clickAt(cells[4].cx, cells[4].cy, 8); // Shift
    await sleep(250);
    check('G3-1 Shift 扩选 2×2 区域（4 格）', (await kv(c, '选区')) === 'R1C1 – R2C2（4 格）', { region: await kv(c, '选区') });

    await c.clickNth('.insp-btn-grid--2', 0); // 合并
    await sleep(1500);
    cells = await cellsOf(c);
    let tbl = await savedTable();
    check('G3-3 合并生效：DOM 只剩 6 格，主格跨 2×2',
      cells.length === 6 && tbl.cells[0].rowspan === 2 && tbl.cells[0].colspan === 2, { n: cells.length, c0: tbl.cells[0] });

    await c.ctrlZ();
    await sleep(1500);
    tbl = await savedTable();
    check('G3-5 Ctrl+Z 一步撤销合并（span 全清、9 格回来）',
      (await cellsOf(c)).length === 9 && tbl.cells.every((x) => x.rowspan === undefined && x.colspan === undefined));

    // 加行前拆 span
    await c.loadDoc(docOf([tableNode('TB', 120, 120, 360, 120)]));
    cells = await cellsOf(c);
    await c.clickAt(cells[0].cx, cells[0].cy);
    await sleep(200);
    await c.clickAt(cells[4].cx, cells[4].cy, 8);
    await sleep(200);
    await c.clickNth('.insp-btn-grid--2', 0);
    await sleep(500);
    await c.eval('window.confirm = () => true'); // headless 原生 confirm 会挂住页面（坑 41）
    await c.clickNth('.insp-btn-grid:not(.insp-btn-grid--2)', 0); // 加行（排除合并/拆分那个 grid）
    await sleep(1500);
    tbl = await savedTable();
    check('G3-7 合并后「加行」：rows=4、cells=12、span 全清',
      tbl && tbl.rows === 4 && tbl.cells.length === 12 && tbl.cells.every((x) => x.rowspan === undefined && x.colspan === undefined), {
        rows: tbl && tbl.rows, len: tbl && tbl.cells.length,
      });

    // 缩放同步列宽行高
    await c.loadDoc(docOf([tableNode('TB', 120, 120, 360, 120)]));
    const tc = await centerOfNode(c, 'TB');
    await c.clickAt(tc.x, tc.y);
    await sleep(200);
    const h = await handleCenter(c, 'TB', 'se');
    if (h) {
      await c.drag(h, 360, 120);
      await sleep(1500);
      tbl = await savedTable();
      const sumCols = (tbl?.colWidths ?? []).reduce((a, b) => a + b, 0);
      check('G3-10 拖 se 放大一倍：box≈720×240', near(tbl?.box.w, 720, 1) && near(tbl?.box.h, 240, 1), tbl?.box);
      check('G3-11 列宽/行高同步翻倍（240/80）',
        tbl.colWidths.every((w) => near(w, 240, 1)) && tbl.rowHeights.every((hh) => near(hh, 80, 1)), {
          cols: tbl.colWidths, rows: tbl.rowHeights,
        });
      check('G3-12 不变量 sum(colWidths)=box.w（无右下空白）', near(sumCols, tbl.box.w, 0.02), { sumCols, w: tbl.box.w });
    }
  });

  // ── G4 吸附（来自 s9/s13）─────────────────────────────────────────────────
  await suite('G4 吸附', async () => {
    // 边缘吸附
    await c.loadDoc(docOf([shape('A', 200, 100, 200, 120, '@accent'), shape('B', 700, 310, 200, 120)]));
    let bc = await centerOfNode(c, 'B');
    await c.clickAt(bc.x, bc.y);
    await sleep(150);
    let during = null;
    let r = await dragNodeToX(c, 'B', 403, { onStep: async (i) => { if (i === 5) during = await guides(c); } });
    check('G4-0 边缘吸附：左边缘吸到 A 的右边缘 400', near(r.box.x, 400), r.box);
    check('G4-1 拖动中出现 1 条 edge 参考线在 400',
      during && during.length === 1 && during[0].kind === 'edge' && near(during[0].left, 400), during);
    check('G4-2 松手后参考线消失', (await guides(c)).length === 0);

    // 等距吸附
    const gapScene = () => docOf([shape('a', 100, 300, 150, 100, '@accent'), shape('m', 300, 300, 150, 100), shape('c2', 610, 300, 150, 100, '@accent')]);
    await c.loadDoc(gapScene());
    bc = await centerOfNode(c, 'm');
    await c.clickAt(bc.x, bc.y);
    await sleep(150);
    during = null;
    r = await dragNodeToX(c, 'm', 358, {
      onStep: async (i) => { if (i === 5) during = { marks: await gapMarks(c), box: await boxOf(c, 'm') }; },
    });
    check('G4-4 等距吸附：左边缘吸到甜点 355（左右间隙各 105）', near(r.box.x, 355), r.box);
    check('G4-5 拖动中出现两条等距虚线（data-snap-gap="x" × 2）',
      during && during.marks.length === 2 && during.marks.every((g) => g.axis === 'x'), during && during.marks);
    check('G4-7 松手后等距虚线消失', (await gapMarks(c)).length === 0);

    // Alt 关闭吸附
    await c.loadDoc(gapScene());
    bc = await centerOfNode(c, 'm');
    await c.clickAt(bc.x, bc.y);
    await sleep(150);
    during = null;
    r = await dragNodeToX(c, 'm', 358, {
      modifiers: 1, // Alt
      onStep: async (i) => { if (i === 5) during = { marks: await gapMarks(c), g: await guides(c) }; },
    });
    check('G4-9 Alt 拖动 → 不吸附（停在 358）', near(r.box.x, 358), r.box);
    check('G4-10 Alt 拖动 → 无任何参考线/等距虚线',
      during && during.marks.length === 0 && during.g.length === 0, during);
  });

  // ── G5 导出（来自 s6/s10/s13 + s14bc 静态版）────────────────────────────────
  await suite('G5 导出', async () => {
    await c.loadDoc(docOf([textNode('T', 100, 100, 480, 120, '字体内嵌自检 abc')]));
    await sleep(300);

    const html = await c.exportHtml('[data-export="true"]');
    check('G5-0 放映版真的产出 HTML 字符串', typeof html === 'string' && html.length > 100000, { len: html.length });
    const faces = (html.match(/@font-face/g) ?? []).length;
    const ext = (html.match(/https?:\/\//g) ?? []).length;
    check('G5-1 放映版内嵌两段 @font-face（两个字重）', faces === 2, { faces });
    check('G5-2 放映版零 http(s) 外链', ext === 0, { ext });

    const tmpDir = path.join(os.tmpdir(), 'ape-e2e-export');
    await fs.mkdir(tmpDir, { recursive: true });
    const showFile = path.join(tmpDir, 'show.html');
    await fs.writeFile(showFile, html, 'utf8');

    const opened = await openTarget(c, CDP_PORT, 'file:///' + showFile.replace(/\\/g, '/'), false);
    const fc = opened.client;
    const requests = [];
    const errors = [];
    fc.onEvent = (m) => {
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error');
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    };
    await fc.send('Network.enable').catch(() => null);
    await sleep(1800);
    const external = requests.filter((u) => /^https?:/i.test(u));
    check('G5-4 file:// 打开放映版 → 零外部请求', external.length === 0, { external, total: requests.length });
    check('G5-5 file:// 打开放映版 → 零异常 / 零 console error', errors.length === 0, { errors: errors.slice(0, 5) });
    await fc.close();
    await c.send('Target.closeTarget', { targetId: opened.targetId }).catch(() => null);

    // 静态版（无脚本、禁用 JS 仍显示）
    const staticHtml = await c.exportHtml('[data-export-static="true"]');
    check('G5-7 静态版产出 HTML（无脚本）', typeof staticHtml === 'string' && staticHtml.length > 1000, { len: staticHtml.length });
    check('G5-8 静态版零 <script', (staticHtml.match(/<script/gi) ?? []).length === 0);
    check('G5-9 静态版零 onclick=', (staticHtml.match(/onclick\s*=/gi) ?? []).length === 0);

    const staticFile = path.join(tmpDir, 'static.html');
    await fs.writeFile(staticFile, staticHtml, 'utf8');
    const opened2 = await openTarget(c, CDP_PORT, 'file:///' + staticFile.replace(/\\/g, '/'), true);
    const sc = opened2.client;
    const { root } = await sc.send('DOM.getDocument', { depth: -1, pierce: true });
    const slideNodes = await sc.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.ape-slide' });
    const scriptNodes = await sc.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'script' });
    check('G5-11 JS 禁用后静态版仍有 1 页 DOM', slideNodes.nodeIds.length === 1, { n: slideNodes.nodeIds.length });
    check('G5-12 JS 禁用后 DOM 层零 script 元素', scriptNodes.nodeIds.length === 0, { n: scriptNodes.nodeIds.length });
    const spanNodes = await sc.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-node-type] span' });
    check('G5-13 JS 禁用后文本仍是真 DOM 文本节点', spanNodes.nodeIds.length >= 1, { n: spanNodes.nodeIds.length });
    await sc.close();
    await c.send('Target.closeTarget', { targetId: opened2.targetId }).catch(() => null);
  });

  // ── G6 组合编辑（来自 s14-a）───────────────────────────────────────────────
  await suite('G6 组合编辑', async () => {
    await c.loadDoc(groupDoc());
    const t1 = await centerOfNode(c, 'T1');
    await c.dblclickAt(t1.x, t1.y);
    await sleep(250);
    let es = await editorState(c);
    check('G6-0 双击组内文本进编辑', es.text);
    await c.type('编辑A');
    await sleep(700);
    let doc = await c.getDoc();
    check('G6-2 组内文字落盘', textOf(nodeOf(doc, 'T1')).includes('编辑A'), textOf(nodeOf(doc, 'T1')));
    await c.esc();
    await sleep(350);
    let sel = await selInfo(c, ['G1', 'T1', 'TB1', 'T2']);
    check('G6-4 Esc 后组合有选中环（子节点 outline 判据）', sel.G1 && sel.G1.ring, sel.G1);
    check('G6-5 Esc 后组内文本节点无选中环', sel.T1 && !sel.T1.ring, sel.T1);
    check('G6-6 组合不渲染手柄', sel.G1 && sel.G1.handles === 0, sel.G1);

    // 组内表格单元格
    await c.loadDoc(groupDoc());
    const cell0 = (await cellsOf(c))[0];
    await c.dblclickAt(cell0.cx, cell0.cy);
    await sleep(300);
    es = await editorState(c);
    check('G6-7 双击组内单元格进编辑', es.cell && es.focused, es);
    await c.esc();
    await sleep(350);
    sel = await selInfo(c, ['G1', 'TB1']);
    check('G6-9 单元格 Esc 后选中回到组合', sel.G1 && sel.G1.ring && !(sel.TB1 && sel.TB1.ring), sel);
  });

  // ── G7 裁剪（来自 s11）─────────────────────────────────────────────────────
  await suite('G7 裁剪', async () => {
    const png = makeQuadPng();

    await c.loadDoc(docOf([]));
    // 页内像素采样工具：必须在 loadDoc 之后注入（loadDoc 会 reload 冲掉之前的 window 状态）
    await c.eval(`(() => {
      window.__sampleImage = async (selector) => {
        const img = document.querySelector(selector);
        if (!img) return null;
        if (!img.complete || img.naturalWidth === 0) await new Promise((r) => { img.onload = r; img.onerror = r; });
        const w = img.naturalWidth, h = img.naturalHeight;
        if (!w || !h) return null;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        const pts = [];
        for (let i = 1; i <= 4; i += 1) for (let j = 1; j <= 4; j += 1) {
          const d = g.getImageData(Math.floor((w * i) / 5), Math.floor((h * j) / 5), 1, 1).data;
          pts.push([d[0], d[1], d[2]]);
        }
        return { w, h, pts };
      };
      return true;
    })()`);
    // 直接给隐藏 input 设文件，绕开原生文件对话框（DOM.setFileInputFiles 触发 React onChange）
    await c.setFileInput('input[type=file]', png);
    await sleep(1300);

    const docImg = () => c.eval(`(() => {
      const s = localStorage.getItem('ape.doc.v1'); if (!s) return null;
      const d = JSON.parse(s);
      for (const sl of d.slides) for (const n of sl.nodes) if (n.type === 'image') return { id: n.id, src: n.src, box: n.box };
      return null;
    })()`);
    const orig = await docImg();
    check('G7-0 图片已插入（data URL）', orig && typeof orig.src === 'string' && orig.src.startsWith('data:image/'), orig && { box: orig.box });

    await c.clickSel('[data-image-crop]');
    await sleep(300);
    check('G7-2 出现全屏裁剪对话框', await c.eval('!!document.querySelector("[data-crop-dialog]")'));
    const geo = () => c.eval(`(() => {
      const cv = document.querySelector('.crop-canvas'), b = document.querySelector('[data-crop-box]'), h = document.querySelector('[data-crop-handle="se"]');
      if (!cv || !b) return null;
      const cr = cv.getBoundingClientRect(), br = b.getBoundingClientRect(), hr = h ? h.getBoundingClientRect() : null;
      return {
        canvas: { x: cr.left, y: cr.top, w: cr.width, h: cr.height },
        box: { x: br.left, y: br.top, w: br.width, h: br.height },
        se: hr ? { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 } : null,
      };
    })()`);
    const g0 = await geo();
    const se = g0.se;
    // 裁左半：把 se 手柄拖到 (canvas.x+200, canvas.y+300)
    await c.drag(se, (g0.canvas.x + 200) - se.x, (g0.canvas.y + 300) - se.y, { steps: 8 });
    const g1 = await geo();
    check('G7-4 裁剪框缩到左半（约 200×300）', near(g1.box.w, 200, 3) && near(g1.box.h, 300, 3), g1.box);
    await c.clickSel('.crop-actions button.seg--primary'); // 确认（class 定位，不用文案）
    await sleep(1300);
    check('G7-5 确认后对话框关闭', (await c.eval('!!document.querySelector("[data-crop-dialog]")')) === false);

    const cropped = await docImg();
    check('G7-6 裁剪后 src 换成新图', cropped && cropped.src !== orig.src);
    const sample = await c.eval('window.__sampleImage("[data-node-type=image] img")');
    check('G7-7 新图尺寸 = 200×300（确实只裁左半）', sample && near(sample.w, 200, 2) && near(sample.h, 300, 2), sample && { w: sample.w, h: sample.h });

    const RED = [214, 48, 44], BLUE = [40, 78, 200], GREEN = [38, 176, 78], YELLOW = [240, 200, 60];
    check('G7-8 像素采样：整图只剩左半两色（红/蓝）',
      sample && sample.pts.every((p) => colorNear(p, RED, 28) || colorNear(p, BLUE, 28)), sample && sample.pts.slice(0, 6));
    check('G7-9 采样确实不含右半色（绿/黄）',
      sample && !sample.pts.some((p) => colorNear(p, GREEN, 30) || colorNear(p, YELLOW, 30)));

    await c.ctrlZ();
    await sleep(1300);
    const undone = await docImg();
    check('G7-10 一步 Ctrl+Z：src 与 box 一起回到裁剪前',
      undone && undone.src === orig.src && near(undone.box.w, orig.box.w, 0.01) && near(undone.box.h, orig.box.h, 0.01), {
        srcSame: undone && undone.src === orig.src, before: orig.box, after: undone && undone.box,
      });
  });

  // ── GAP2：编辑效率工具集（P1 对齐 / P2 格式刷 / P3 网格 / P4 查找替换）──────
  await runGap2(c);

  // ── GAP3：放映体验（P1 备注 / P2 演讲者视图 / P3 画笔 / P4 放映计时）────────
  await runGap3(c);

  // ── GAP1B：自绘图表（bar / line / pie + 导出一致性）──────────────────────
  await runChart(c);

  // ── GAP2B：标尺 / 图层面板 / 批量样式 / 主题预设 ──────────────────────────
  await runGap2B(c);

  // ── GAP1C：SmartArt 近似 / 基础页切换 / 对象进场动画 ──────────────────────
  await runGap1C(c);

  // ── GAP1D：音视频节点（video / audio）─────────────────────────────────────
  await runGap1D(c);

  // ── GAP1E：版式模板（母版轻量替代）─────────────────────────────────────────
  await runGap1E(c);

  // ── GAP2C：字数统计（App 状态栏）+ 幻灯片节（slide.section + 节标题）───────
  await runGap2C(c);

  // ── GAP3B：双屏演讲者窗口（W）+ 排练计时（R）──────────────────────────────
  await runGap3B(c);

  // ── GAP2D：拼写检查面板 + 快捷键一览（状态栏入口）─────────────────────────
  await runGap2D(c);

  // ── GAP1F：文档级母版（页脚文字 / 页码 / 水印，所有页自动显示）────────────
  await runGap1F(c);

  // ── GAP3C：超链接（BaseNode.link）───────────────────────────────────────────
  await runGap3C(c);

  // ── DARK：编辑器 UI 暗色模式 ─────────────────────────────────────────────────
  await runDark(c);

  // ── GAP3D：幻灯片批注 / 评论 ─────────────────────────────────────────────────
  await runComments(c);

  // ── NEST：嵌套组合（v3.1.1）─────────────────────────────────────────────────
  await runNesting(c);

  // ── VIEWTOOLS：视图切换与工具（v3.4）────────────────────────────────────────
  await runViewTools(c);

  // ── ZOOMFIT：缩放居中与适应窗口（v3.4.1）────────────────────────────────────
  await runZoomFit(c);

  // ── MINIMAP：鹰眼导航图（v3.4.2）────────────────────────────────────────────
  await runMinimap(c);

  // ── DEEP：功能深度扩展（v3.5）───────────────────────────────────────────────
  await runDeep(c);

  // ── WPSDEEP：WPS 深度扩展（v3.6）────────────────────────────────────────────
  await runWpsDeep(c);

  check('全程零未捕获异常 / 零 console.error', realProblems(problems).length === 0, { problems: realProblems(problems).slice(0, 6) });
  void tableOf;
  void APP;
}
