/**
 * tests/e2e/verify-gap3b.mjs — GAP3B 双屏演讲者窗口 + 排练计时断言
 *
 * 覆盖：
 * - P1 双屏演讲者窗口：按 W（或按钮 data-open-speaker-window）→ window.open('', 'ape-speaker',
 *   'width=900,height=650')；窗口内容（页号 / 备注 / 下一页预览 / 计时器 / 排练耗时）；
 *   重复按 W 不重开；关闭放映把窗口关掉。
 *   headless Edge 的 popup blocker 可能把 window.open 的返回值变 null —— 所以用
 *   monkeypatch 记录调用（window.__gap3bOpenCalls）来断言「按 W → window.open 被调用」；
 *   若真的开出了窗口（window.__gap3bLastWin 存在），再验窗口 document 的内容。
 * - P2 排练计时：按 R → data-rehearsal="true"；翻页 → 上一页 slide.rehearsalMs 有值；
 *   演讲者视图显示当前页排练耗时；再按 R 退出 → data-rehearsal 回 false + 全程用时；
 *   Esc 正常退出。
 *
 * 由 groups.mjs 在 runGap2C 之后调用（shared CDP client + 同一个 runner）。
 * 定位一律 data-* / class，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOfSlides, slide, textNode } from './fixtures.mjs';

/** 读 .ape-present 根节点上的 GAP3B data-* 属性。 */
const attribs = (c) =>
  c.eval(`(() => {
    const el = document.querySelector('.ape-present');
    if (!el) return null;
    return {
      rehearsal: el.getAttribute('data-rehearsal'),
      winOpen: el.getAttribute('data-speaker-window-open'),
    };
  })()`);

/** 在主窗口的放映 iframe 里派发一次 ArrowRight（runtime 的 keydown 挂在 iframe document 上）。 */
const flipPresentPage = async (c) => {
  await c.eval(`(() => {
    const f = document.querySelector('.ape-present-frame');
    if (!f || !f.contentDocument) return false;
    const EV = f.contentWindow ? f.contentWindow.KeyboardEvent : KeyboardEvent;
    f.contentDocument.dispatchEvent(new EV('keydown', { key: 'ArrowRight', bubbles: true }));
    return true;
  })()`);
  await sleep(500);
};

/** 安装 window.open 记录器（页面 reload 后要重装；headless 的 popup 拦截也不影响记录）。 */
const installOpenRecorder = (c) =>
  c.eval(`(() => {
    window.__gap3bOpenCalls = [];
    window.__gap3bLastWin = null;
    if (!window.__gap3bOpenPatched) {
      window.__gap3bOpenPatched = true;
      const orig = window.open.bind(window);
      window.open = function (...args) {
        window.__gap3bOpenCalls.push(args.map((a) => String(a)));
        let w = null;
        try { w = orig(...args); } catch (e) { w = null; }
        window.__gap3bLastWin = w;
        return w;
      };
    }
    return true;
  })()`);

export async function runGap3B(c) {
  // ── P2 排练计时 ──────────────────────────────────────────────────────────
  await suite('GAP3B-P2 排练计时', async () => {
    await c.loadDoc(
      docOfSlides([
        { ...slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]), notes: '第一页备注' },
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
        slide('s-3', [textNode('T3', 100, 100, 500, 80, '第三页')]),
      ]),
    );
    await c.clickSel('[data-ape-present="true"]');
    await sleep(500);

    const a0 = await attribs(c);
    check('GAP3B-P2-1 初始放映 data-rehearsal="false"', a0 !== null && a0.rehearsal === 'false', a0);

    await c.key('r', 'KeyR', 82);
    await sleep(300);
    const a1 = await attribs(c);
    check('GAP3B-P2-2 按 R → data-rehearsal="true"（排练态）', a1 !== null && a1.rehearsal === 'true', a1);
    check(
      'GAP3B-P2-3 排练态出现 [data-rehearsal-bar] 状态条',
      await c.eval(`!!document.querySelector('[data-rehearsal-bar]')`),
    );

    await sleep(700);
    await flipPresentPage(c);

    const doc1 = await c.getDoc();
    const r0 = doc1 && doc1.slides[0] ? doc1.slides[0].rehearsalMs : undefined;
    check('GAP3B-P2-4 翻页后上一页 slide.rehearsalMs 有值（正数）', typeof r0 === 'number' && r0 > 0, r0);
    check(
      'GAP3B-P2-5 新页没停留过、不预写 rehearsalMs（保持 undefined）',
      doc1 && doc1.slides[1] && doc1.slides[1].rehearsalMs === undefined,
      doc1 && doc1.slides[1] && doc1.slides[1].rehearsalMs,
    );

    // 演讲者视图里显示当前页排练耗时
    await c.key('s', 'KeyS', 83);
    await sleep(300);
    const sr = await c.eval(`(() => {
      const el = document.querySelector('[data-speaker-rehearsal]');
      return el ? el.textContent : null;
    })()`);
    check(
      'GAP3B-P2-6 演讲者视图显示当前页排练耗时（本页排练耗时 HH:MM:SS）',
      typeof sr === 'string' && /本页排练耗时\s*\d{2}:\d{2}:\d{2}/.test(sr),
      sr,
    );
    await c.key('s', 'KeyS', 83);
    await sleep(200);

    // 再按 R → 退出排练：data-rehearsal 回 false + 全程用时
    await c.key('r', 'KeyR', 82);
    await sleep(300);
    const a2 = await attribs(c);
    check('GAP3B-P2-7 再按 R → 退出排练（data-rehearsal 回 false）', a2 !== null && a2.rehearsal === 'false', a2);
    const totalText = await c.eval(`(() => {
      const el = document.querySelector('[data-rehearsal-total]');
      return el ? el.textContent : null;
    })()`);
    check(
      'GAP3B-P2-8 退出排练显示全程用时 [data-rehearsal-total]',
      typeof totalText === 'string' && /排练全程用时\s*\d{2}:\d{2}:\d{2}/.test(totalText),
      totalText,
    );
    const doc2 = await c.getDoc();
    const r1 = doc2 && doc2.slides[1] ? doc2.slides[1].rehearsalMs : undefined;
    check('GAP3B-P2-9 退出时当前页最后一段也记上（第 2 页 rehearsalMs > 0）', typeof r1 === 'number' && r1 > 0, r1);

    await c.esc();
    await sleep(400);
    check('GAP3B-P2-10 Esc 正常退出放映', (await c.eval(`!document.querySelector('.ape-present')`)) === true);
  });

  // ── P1 双屏演讲者窗口（按 W）──────────────────────────────────────────────
  await suite('GAP3B-P1 双屏演讲者窗口', async () => {
    await c.loadDoc(
      docOfSlides([
        { ...slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]), notes: '第一页的演讲者备注' },
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
        slide('s-3', [textNode('T3', 100, 100, 500, 80, '第三页')]),
      ]),
    );
    await installOpenRecorder(c);
    await c.clickSel('[data-ape-present="true"]');
    await sleep(500);

    await c.key('w', 'KeyW', 87);
    await sleep(500);

    const calls = await c.eval(`window.__gap3bOpenCalls || []`);
    check('GAP3B-P1-1 按 W → window.open 被调用一次', Array.isArray(calls) && calls.length === 1, calls && calls.length);
    const args = calls && calls[0] ? calls[0] : [];
    check(
      'GAP3B-P1-2 window.open 参数：空 url + ape-speaker + width=900,height=650',
      args[0] === '' && args[1] === 'ape-speaker' && /width=900/.test(args[2] || '') && /height=650/.test(args[2] || ''),
      args,
    );

    const winState = await c.eval(`(() => {
      const w = window.__gap3bLastWin;
      if (!w) return { exists: false };
      return { exists: true, closed: !!w.closed };
    })()`);
    check('GAP3B-P1-3 新窗口引用存在且未关闭', winState !== null && winState.exists === true && winState.closed === false, winState);

    if (winState !== null && winState.exists === true) {
      await sleep(300);
      const content = await c.eval(`(() => {
        const w = window.__gap3bLastWin;
        const d = w && w.document;
        if (!d) return null;
        const q = (s) => { const el = d.querySelector(s); return el ? el.textContent : null; };
        return {
          root: !!d.querySelector('[data-speaker-window="true"]'),
          pos: q('[data-speaker-window-pos]'),
          notes: q('[data-speaker-window-notes]'),
          timer: q('[data-speaker-window-timer]'),
          next: !!d.querySelector('iframe[data-speaker-window-next]'),
          rehearsal: q('[data-speaker-window-rehearsal]'),
        };
      })()`);
      check(
        'GAP3B-P1-4 演讲者窗口内容：页号 / 备注 / 计时器 / 下一页预览',
        content !== null &&
          content.root === true &&
          /第 1 \/ 3 页/.test(content.pos || '') &&
          (content.notes || '').includes('第一页的演讲者备注') &&
          /\d{2}:\d{2}:\d{2}/.test(content.timer || '') &&
          content.next === true,
        content,
      );
      check(
        'GAP3B-P1-5 演讲者窗口显示排练耗时',
        content !== null && typeof content.rehearsal === 'string' && content.rehearsal.includes('本页排练耗时'),
        content && content.rehearsal,
      );

      await flipPresentPage(c);
      const pos2 = await c.eval(`(() => {
        const d = window.__gap3bLastWin.document;
        const e = d.querySelector('[data-speaker-window-pos]');
        return e ? e.textContent : null;
      })()`);
      check('GAP3B-P1-6 主窗口翻页 → 演讲者窗口页号同步', /第 2 \/ 3 页/.test(pos2 || ''), pos2);
    }

    await c.key('w', 'KeyW', 87);
    await sleep(300);
    const callCount2 = await c.eval(`window.__gap3bOpenCalls.length`);
    check('GAP3B-P1-7 重复按 W 不重开（window.open 仍只 1 次）', callCount2 === 1, callCount2);

    const aWin = await attribs(c);
    check('GAP3B-P1-8 根节点 data-speaker-window-open 反映窗口已开', aWin !== null && aWin.winOpen === 'true', aWin);

    await c.esc();
    await sleep(500);
    const afterEsc = await c.eval(`({
      present: !!document.querySelector('.ape-present'),
      closed: window.__gap3bLastWin ? !!window.__gap3bLastWin.closed : null,
    })`);
    check(
      'GAP3B-P1-9 Esc 退出放映并关掉演讲者窗口',
      afterEsc.present === false && (afterEsc.closed === true || winState === null || winState.exists !== true),
      afterEsc,
    );
  });

  // ── P1 按钮入口：data-open-speaker-window ─────────────────────────────────
  await suite('GAP3B-P1 按钮 data-open-speaker-window', async () => {
    await c.loadDoc(
      docOfSlides([
        { ...slide('s-1', [textNode('T1', 100, 100, 500, 80, '第一页')]), notes: '按钮入口备注' },
        slide('s-2', [textNode('T2', 100, 100, 500, 80, '第二页')]),
      ]),
    );
    await installOpenRecorder(c);
    await c.clickSel('[data-ape-present="true"]');
    await sleep(500);

    check(
      'GAP3B-P1-10 放映层有 [data-open-speaker-window] 按钮',
      await c.eval(`!!document.querySelector('[data-open-speaker-window]')`),
    );
    await c.clickSel('[data-open-speaker-window]');
    await sleep(500);
    const calls = await c.eval(`window.__gap3bOpenCalls || []`);
    check(
      'GAP3B-P1-11 点按钮 → window.open 被调用（ape-speaker）',
      Array.isArray(calls) && calls.length === 1 && calls[0][1] === 'ape-speaker',
      calls && calls[0],
    );

    await c.esc();
    await sleep(400);
    check('GAP3B-P1-12 按钮入口 Esc 正常退出', (await c.eval(`!document.querySelector('.ape-present')`)) === true);
  });
}
