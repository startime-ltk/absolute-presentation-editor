/**
 * tests/e2e/verify-gap3.mjs — GAP3 放映体验断言
 *
 * 覆盖：P1 备注页（备注面板 + Slide.notes + 切换页 + 不进导出 HTML + PPTX round-trip）、
 * P2 演讲者视图（按 S 切换，.ape-present--speaker 类名）、P3 放映画笔（canvas 画线 / C 清空 / P 退出）、
 * P4 放映计时（时:分:秒，随时间前进）。
 *
 * 由 groups.mjs 在 runGap2 之后调用，共用同一个 CDP client 与断言 runner。
 * 定位一律 data-* / class，不依赖按钮文案。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOfSlides, slide, textNode } from './fixtures.mjs';

/** 「时:分:秒」→ 秒；不合法返回 -1。 */
const clockToSec = (text) => {
  const m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(String(text ?? '').trim());
  if (!m) return -1;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
};

/** 点第 index 个缩略图（data-thumb-index）切页。 */
const clickThumb = async (c, index) => {
  const p = await c.eval(`(() => {
    const el = document.querySelector('[data-thumb-index="${index}"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!p) throw new Error(`找不到缩略图 ${index}`);
  await c.clickAt(p.x, p.y);
  await sleep(300);
};

/** 读 ink canvas 的像素覆盖数 + data-pen-strokes。 */
const penState = (c) =>
  c.eval(`(() => {
    const cv = document.querySelector('[data-pen-canvas]');
    if (!cv) return null;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n += 1;
    return { n, strokes: Number(cv.getAttribute('data-pen-strokes') || 0), w: cv.width, h: cv.height };
  })()`);

export async function runGap3(c) {
  // ── P1 备注面板 ───────────────────────────────────────────────────────────
  await suite('GAP3-P1 备注面板', async () => {
    const NOTES = '第一页的演讲者备注 ABC';
    await c.loadDoc(
      docOfSlides([
        slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]),
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
      ]),
    );

    await c.clickSel('[data-toggle-notes]');
    await sleep(200);
    const opened = await c.eval(
      `!!document.querySelector('[data-notes-panel]') && !!document.querySelector('[data-notes-input]')`,
    );
    check('GAP3-1 点 data-toggle-notes → 备注面板出现（含 textarea）', opened);

    await c.clickSel('[data-notes-input]');
    await c.type(NOTES);
    await sleep(400);
    const domValue = await c.eval(`(document.querySelector('[data-notes-input]') || {}).value || ''`);
    check('GAP3-2 textarea 输入后值 = 输入文本', domValue === NOTES, domValue);

    const saved = await c.getDoc();
    check('GAP3-3 备注已进文档（Slide.notes 落盘）', saved.slides[0].notes === NOTES, saved.slides[0].notes);

    await clickThumb(c, 1);
    const v2 = await c.eval(`(document.querySelector('[data-notes-input]') || {}).value || ''`);
    check('GAP3-4 切换页 → textarea 跟着切（第 2 页无备注 → 空）', v2 === '', v2);

    await clickThumb(c, 0);
    const v1 = await c.eval(`(document.querySelector('[data-notes-input]') || {}).value || ''`);
    check('GAP3-5 切回第 1 页 → 之前输入的文本还在', v1 === NOTES, v1);

    // 备注不进放映 HTML（导出产物极简）
    const html = await c.exportHtml('[data-export="true"]');
    check('GAP3-6 备注不进放映 HTML（导出产物不含备注文本）', typeof html === 'string' && !html.includes(NOTES));

    // 输入走撤销栈：blur 后 Ctrl+Z 一步撤掉整段（连续输入合并成一步）
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    const undone = await c.getDoc();
    const undoneNotes = undone.slides[0].notes || '';
    check('GAP3-7 Ctrl+Z 一步撤销整段备注输入（合并生效）', undoneNotes !== NOTES, undoneNotes);
    await c.ctrlShiftZ();
    await sleep(400);
    const redone = await c.getDoc();
    check('GAP3-8 Ctrl+Shift+Z → 备注回来', redone.slides[0].notes === NOTES, redone.slides[0].notes);
  });

  // ── P1 续：PPTX round-trip 备注不丢 ───────────────────────────────────────
  await suite('GAP3-P1 PPTX 备注 round-trip', async () => {
    await c.loadDoc(
      docOfSlides([
        { ...slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]), notes: '第一页的演讲者备注 ABC' },
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
        { ...slide('s-3', [textNode('T3', 100, 100, 500, 80, '第三页')]), notes: '第三页备注' },
      ]),
    );

    await c.eval(`(() => {
      window.__gap3PptxBlob = null;
      if (!window.__gap3PptxPatch) {
        window.__gap3PptxPatch = true;
        const orig = URL.createObjectURL;
        URL.createObjectURL = function (b) { window.__gap3PptxBlob = b; return orig.call(URL, b); };
      }
      return true;
    })()`);
    await c.clickSel('[data-export-pptx="true"]');

    let b64 = null;
    for (let i = 0; i < 60 && !b64; i += 1) {
      b64 = await c.eval(`(async () => {
        if (!window.__gap3PptxBlob) return null;
        const u = new Uint8Array(await window.__gap3PptxBlob.arrayBuffer());
        let s = '';
        for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]);
        return btoa(s);
      })()`).catch(() => null);
      if (!b64) await sleep(200);
    }
    check('GAP3-P1-PPTX-1 导出 PPTX 捕获到字节流', typeof b64 === 'string' && b64.length > 100, b64 && b64.length);

    if (typeof b64 === 'string') {
      const tmp = path.join(os.tmpdir(), `ape-gap3-${process.pid}.pptx`);
      fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
      await c.setFileInput('[data-pptx-file-input="true"]', tmp);
      await sleep(1200);
      const imported = await c.getDoc();
      check(
        'GAP3-P1-PPTX-2 PPTX 导出再导入：第 1 页备注不丢',
        imported && imported.slides[0] && imported.slides[0].notes === '第一页的演讲者备注 ABC',
        imported && imported.slides[0] && imported.slides[0].notes,
      );
      check(
        'GAP3-P1-PPTX-3 无备注页不凭空有 notes、有备注的第 3 页也在',
        imported && imported.slides[1] && imported.slides[1].notes === undefined && imported.slides[2].notes === '第三页备注',
        imported && imported.slides.map((s) => s.notes),
      );
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* noop */
      }
    }
  });

  // ── P2 演讲者视图 + P4 放映计时 ───────────────────────────────────────────
  await suite('GAP3-P2 演讲者视图 / P4 放映计时', async () => {
    await c.loadDoc(
      docOfSlides([
        { ...slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]), notes: '第一页备注' },
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
      ]),
    );

    await c.clickSel('[data-ape-present="true"]');
    await sleep(500);
    const normal = await c.eval(`({
      present: !!document.querySelector('.ape-present'),
      speaker: !!document.querySelector('.ape-present--speaker'),
      panel: !!document.querySelector('[data-speaker-panel]'),
    })`);
    check(
      'GAP3-P2-1 点放映 → .ape-present 出现，初始非演讲者视图',
      normal.present && !normal.speaker && !normal.panel,
      normal,
    );

    await c.key('s', 'KeyS', 83);
    await sleep(500);
    const sp = await c.eval(`({
      cls: (document.querySelector('.ape-present') || {}).className || '',
      panel: !!document.querySelector('[data-speaker-panel]'),
      timer: (document.querySelector('[data-speaker-timer]') || {}).textContent || '',
      notes: (document.querySelector('[data-speaker-notes]') || {}).textContent || '',
      next: !!document.querySelector('[data-speaker-next]'),
    })`);
    check('GAP3-P2-2 按 S → .ape-present--speaker 类名变化 + speaker panel 出现', sp.cls.includes('ape-present--speaker') && sp.panel, sp.cls);
    check(
      'GAP3-P2-3 演讲者视图：备注（当前页）+ 下一页预览',
      sp.notes.includes('第一页备注') && sp.next,
      { notes: sp.notes, next: sp.next },
    );
    check('GAP3-P2-4 演讲者视图：计时器是 时:分:秒 格式', clockToSec(sp.timer) >= 0, sp.timer);

    const t1 = clockToSec(sp.timer);
    await sleep(1300);
    const timer2 = await c.eval(`(document.querySelector('[data-speaker-timer]') || {}).textContent || ''`);
    check('GAP3-P4-1 计时器随时间前进（从进入放映开始计）', clockToSec(timer2) > t1, { t1, t2: timer2 });

    await c.key('s', 'KeyS', 83);
    await sleep(300);
    const back = await c.eval(`!document.querySelector('.ape-present--speaker') && !document.querySelector('[data-speaker-panel]')`);
    check('GAP3-P2-5 再按 S → 回到普通放映（类名恢复）', back);

    await c.esc();
    await sleep(400);
    check('GAP3-P2-6 Esc 退出放映（.ape-present 消失）', (await c.eval(`!document.querySelector('.ape-present')`)) === true);
  });

  // ── P3 放映画笔 ──────────────────────────────────────────────────────────
  await suite('GAP3-P3 放映画笔', async () => {
    await c.loadDoc(docOfSlides([slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')])]));
    await c.clickSel('[data-ape-present="true"]');
    await sleep(500);

    await c.key('p', 'KeyP', 80);
    await sleep(300);
    const penOn = await c.eval(`(() => {
      const cv = document.querySelector('[data-pen-canvas]');
      return cv ? { w: cv.width, h: cv.height } : null;
    })()`);
    check('GAP3-P3-1 按 P → 出现 [data-pen-canvas] 覆盖层', penOn !== null, penOn);

    await c.drag({ x: 300, y: 300 }, 200, 120, { steps: 6 });
    await sleep(250);
    const painted = await penState(c);
    check(
      'GAP3-P3-2 鼠标拖拽画线 → canvas 有像素内容 + 笔画数 > 0',
      painted !== null && painted.n > 0 && painted.strokes > 0,
      painted,
    );

    await c.key('c', 'KeyC', 67);
    await sleep(250);
    const cleared = await penState(c);
    check(
      'GAP3-P3-3 按 C → 清空画笔（像素 0 + 笔画 0）',
      cleared !== null && cleared.n === 0 && cleared.strokes === 0,
      cleared,
    );

    await c.key('p', 'KeyP', 80);
    await sleep(250);
    const gone = await c.eval(`!document.querySelector('[data-pen-canvas]')`);
    check('GAP3-P3-4 再按 P → 退出画笔（canvas 覆盖层消失）', gone === true);

    await c.esc();
    await sleep(350);
    check('GAP3-P3-5 画笔退出后 Esc 正常关放映', (await c.eval(`!document.querySelector('.ape-present')`)) === true);
  });
}
