/**
 * tests/e2e/verify-gap1c.mjs — GAP1C SmartArt 近似 + 基础页切换效果 + 对象进场动画断言
 *
 * 覆盖：
 * - P1 四种关系图模板（process/cycle/hierarchy/list）插入 → group + 子节点 >2 → 撤销
 * - P2 切换效果 fade → doc.slides[0].transition → 导出 HTML section data-transition → runtime 翻页 class 变化
 * - P3 进场动画 zoomIn → NodeView 与导出 HTML 都有 data-anim + keyframes → 放映时 runtime 重播
 * - 回归：顶栏「放映」按钮仍在 1440 视口内（GAP2B 的 padding 不回退）
 *
 * 由 groups.mjs 在 runGap2B 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { suite, check } from './runner.mjs';
import { sleep, openTarget } from './cdp.mjs';
import { docOf, docOfSlides, slide, textNode, nodeOf } from './fixtures.mjs';

/** 顶层 group + 它的子节点（子节点用 parentId 指向 group）。 */
const smartParts = (doc) => {
  const nodes = doc.slides[0].nodes;
  const group = nodes.find((n) => n.type === 'group');
  if (!group) return null;
  const kids = nodes.filter((n) => n.parentId === group.id);
  return { group, kids };
};

/** 点节点中心（选中它）。 */
const centerOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

export async function runGap1C(c) {
  // ESM 顶层 import 早于 run.mjs 的 main()（那时还没设 env），端口必须在函数里读。
  const CDP_PORT = Number(process.env.APE_E2E_CDP_PORT || 9222);

  // ── P1 SmartArt 近似 ─────────────────────────────────────────────────────
  await suite('GAP1C-P1 SmartArt 近似', async () => {
    await c.loadDoc(docOf([]));
    await sleep(250);

    await c.clickSel('[data-insert-smartart="true"]');
    await sleep(250);
    const panel = await c.eval(`({
      open: !!document.querySelector('[data-smartart-panel="true"]'),
      kinds: Array.from(document.querySelectorAll('[data-smartart]')).map((el) => el.getAttribute('data-smartart')),
    })`);
    check(
      'GAP1C-P1-1 点 data-insert-smartart → 面板出现且含 4 种模板',
      panel.open && JSON.stringify(panel.kinds) === JSON.stringify(['process', 'cycle', 'hierarchy', 'list', 'pyramid', 'matrix']),
      panel,
    );
    await c.esc();
    await sleep(200);

    const kinds = ['process', 'cycle', 'hierarchy', 'list', 'pyramid', 'matrix'];
    for (let k = 0; k < kinds.length; k += 1) {
      const kind = kinds[k];
      await c.loadDoc(docOf([]));
      await sleep(250);
      await c.clickSel('[data-insert-smartart="true"]');
      await sleep(200);
      await c.clickSel(`[data-smartart="${kind}"]`);
      await sleep(600);
      const doc = await c.getDoc();
      const parts = smartParts(doc);
      const total = doc.slides[0].nodes.length;
      check(
        `GAP1C-P1-2${k} ${kind} 模板 → group 节点 + 子节点 >2`,
        !!parts && parts.kids.length > 2 && total === parts.kids.length + 1,
        parts ? { kids: parts.kids.length, total } : null,
      );
      check(
        `GAP1C-P1-3${k} ${kind}：group.children 与子节点 parentId 闭环，含 shape/text`,
        !!parts &&
          parts.group.children.length === parts.kids.length &&
          parts.kids.every((n) => parts.group.children.includes(n.id)) &&
          parts.kids.some((n) => n.type === 'shape') &&
          parts.kids.some((n) => n.type === 'text'),
        parts ? { children: parts.group.children.length, types: [...new Set(parts.kids.map((n) => n.type))] } : null,
      );
    }

    // 撤销：一次 Ctrl+Z 把整组（group + 子节点）退掉
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    const undone = await c.getDoc();
    check('GAP1C-P1-4 Ctrl+Z 一步撤销 SmartArt 插入（节点回到 0）', undone.slides[0].nodes.length === 0, {
      n: undone.slides[0].nodes.length,
    });
    await c.ctrlShiftZ();
    await sleep(400);
    check('GAP1C-P1-5 Ctrl+Shift+Z 重做（group 回来）', !!smartParts(await c.getDoc()), null);

    // 回归：GAP2B 把 .tb-btn padding 收到 8px 后，新增「关系图」按钮不能把「放映」挤出 1440 视口
    const vp = await c.eval(`(() => {
      const el = document.querySelector('[data-ape-present="true"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const bar = document.querySelector('.ape-topbar');
      return {
        left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom),
        vw: window.innerWidth, vh: window.innerHeight,
        scrollW: bar ? bar.scrollWidth : null, clientW: bar ? bar.clientWidth : null,
      };
    })()`);
    check(
      'GAP1C-P1-6 回归：放映按钮仍在 1440 视口内（新增关系图按钮没挤出去）',
      !!vp && vp.left >= 0 && vp.right <= vp.vw && vp.bottom <= vp.vh,
      vp,
    );
  });

  // ── P2 页切换效果 ─────────────────────────────────────────────────────────
  await suite('GAP1C-P2 页切换效果', async () => {
    const scene = () =>
      docOfSlides([
        slide('s-1', [textNode('T1', 100, 100, 400, 80, '第一页')]),
        slide('s-2', [textNode('T2', 100, 100, 400, 80, '第二页')]),
      ]);
    await c.loadDoc(scene());
    await sleep(300);

    const opts = await c.eval(
      `Array.from(document.querySelectorAll('[data-slide-transition]')).map((el) => el.getAttribute('data-slide-transition'))`,
    );
    check(
      'GAP1C-P2-1 页面态 Inspector 出现 3 个切换效果按钮（none/fade/slide）',
      JSON.stringify(opts) === JSON.stringify(['none', 'fade', 'slide']),
      opts,
    );

    // 切到第 2 页，把切换效果设给它 —— 这样后面放映翻页翻到它才看得到切换动画
    await c.clickSel('[data-thumb-index="1"]');
    await sleep(300);
    await c.clickSel('[data-slide-transition="fade"]');
    await sleep(400);
    let doc = await c.getDoc();
    check('GAP1C-P2-2 切到第 2 页点 fade → doc.slides[1].transition === "fade"', doc.slides[1].transition === 'fade', doc.slides[1].transition);

    const html = await c.exportHtml('[data-export="true"]');
    check(
      'GAP1C-P2-3 导出 HTML 的 section 带 data-transition="fade"',
      /<section[^>]*data-transition="fade"/.test(html),
      null,
    );
    check(
      'GAP1C-P2-4 导出 HTML 含切换 keyframes + 规则',
      html.includes('@keyframes ape-trans-fade') && html.includes('.ape-slide[data-transition="fade"].ape-transit'),
      null,
    );

    const tmpFile = path.join(os.tmpdir(), 'ape-gap1c-transition.html');
    await fs.writeFile(tmpFile, html, 'utf8');
    const opened = await openTarget(c, CDP_PORT, 'file:///' + tmpFile.replace(/\\/g, '/'), false);
    const fc = opened.client;
    await sleep(300);
    const before = await fc.eval(`(() => {
      const el = document.querySelector('.ape-slide.is-active');
      if (!el) return null;
      return { index: el.getAttribute('data-index'), cls: el.className, anim: getComputedStyle(el).animationName };
    })()`);
    check(
      'GAP1C-P2-5 导出 HTML 初始：第 1 页 active 带 ape-transit（切换 class 已挂）',
      !!before && before.index === '0' && before.cls.includes('ape-transit'),
      before,
    );
    await fc.key('ArrowRight', 'ArrowRight', 39);
    await sleep(300);
    const after = await fc.eval(`(() => {
      const el = document.querySelector('.ape-slide.is-active');
      const old = document.querySelector('.ape-slide[data-index="0"]');
      if (!el) return null;
      return {
        index: el.getAttribute('data-index'), cls: el.className, anim: getComputedStyle(el).animationName,
        oldCls: old ? old.className : null,
      };
    })()`);
    check(
      'GAP1C-P2-6 runtime 翻页 → 新 active 页 index=1 且有 ape-transit class（class 变化）',
      !!after && after.index === '1' && after.cls.includes('ape-transit'),
      after,
    );
    check('GAP1C-P2-7 翻页后旧 active 页不再是 is-active、不带 ape-transit', !!after && after.oldCls === 'ape-slide', after && after.oldCls);
    check('GAP1C-P2-8 切换动画真的生效（computed animation-name = ape-trans-fade）', !!after && after.anim === 'ape-trans-fade', after && after.anim);
    await fc.close();
    await c.send('Target.closeTarget', { targetId: opened.targetId }).catch(() => null);

    // 撤销：一步 Ctrl+Z 回退 transition
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(350);
    doc = await c.getDoc();
    check('GAP1C-P2-9 Ctrl+Z 一步撤销切换效果（transition 回到 undefined）', doc.slides[1].transition === undefined, doc.slides[1].transition);

    // slide 也支持：再点 slide 看值
    await c.clickSel('[data-slide-transition="slide"]');
    await sleep(350);
    doc = await c.getDoc();
    check('GAP1C-P2-10 点 slide → doc.slides[1].transition === "slide"', doc.slides[1].transition === 'slide', doc.slides[1].transition);
  });

  // ── P3 对象进场动画 ───────────────────────────────────────────────────────
  await suite('GAP1C-P3 进场动画', async () => {
    await c.loadDoc(
      docOf([
        textNode('TA', 100, 100, 400, 80, '进场文本'),
        textNode('TB', 600, 100, 400, 80, '无动画文本'),
      ]),
    );
    await sleep(300);

    const ta = await centerOf(c, 'TA');
    await c.clickAt(ta.x, ta.y);
    await sleep(300);
    const animOpts = await c.eval(
      `Array.from(document.querySelectorAll('[data-node-anim]')).map((el) => el.getAttribute('data-node-anim'))`,
    );
    check(
      'GAP1C-P3-1 选中节点 → Inspector 出现 4 个进场动画按钮（none/fadeIn/slideUp/zoomIn）',
      JSON.stringify(animOpts) === JSON.stringify(['none', 'fadeIn', 'slideUp', 'zoomIn']),
      animOpts,
    );

    await c.clickSel('[data-node-anim="zoomIn"]');
    await sleep(350);
    let doc = await c.getDoc();
    check('GAP1C-P3-2 点 zoomIn → doc 节点 anim === "zoomIn"', nodeOf(doc, 'TA').anim === 'zoomIn', nodeOf(doc, 'TA').anim);
    check('GAP1C-P3-3 其它节点不受影响（TB.anim undefined）', nodeOf(doc, 'TB').anim === undefined, nodeOf(doc, 'TB').anim);

    const editorDom = await c.eval(`(() => {
      const el = document.querySelector('[data-node-id="TA"]');
      return {
        anim: el ? el.getAttribute('data-anim') : null,
        cls: el ? el.className : null,
        kf: document.body.innerHTML.includes('@keyframes ape-anim-zoomIn'),
        kfRule: document.body.innerHTML.includes('.ape-anim[data-anim="zoomIn"]'),
      };
    })()`);
    check(
      'GAP1C-P3-4 NodeView 节点有 data-anim="zoomIn" + class ape-anim + keyframes 在 DOM 中',
      editorDom.anim === 'zoomIn' && String(editorDom.cls).includes('ape-anim') && editorDom.kf && editorDom.kfRule,
      editorDom,
    );

    const html = await c.exportHtml('[data-export="true"]');
    check(
      'GAP1C-P3-5 导出 HTML 含 data-anim="zoomIn" + 同名 keyframes（与 NodeView 共用常量）',
      html.includes('data-anim="zoomIn"') && html.includes('@keyframes ape-anim-zoomIn') && html.includes('.ape-anim[data-anim="zoomIn"]'),
      null,
    );

    // 撤销：anim 字段回退（要在 reload 之前做，此时 TA 还在文档里）
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(350);
    doc = await c.getDoc();
    check('GAP1C-P3-6 Ctrl+Z 一步撤销进场动画（anim 回 undefined）', nodeOf(doc, 'TA').anim === undefined, nodeOf(doc, 'TA').anim);

    // 放映时 runtime 重播：2 页，第 2 页节点带 anim → 翻到它后 class 里有 ape-anim
    await c.loadDoc(
      docOfSlides([
        slide('s-1', [textNode('A1', 100, 100, 400, 80, '第一页')]),
        slide('s-2', [{ ...textNode('A2', 100, 100, 400, 80, '第二页（有动画）'), anim: 'zoomIn' }]),
      ]),
    );
    await sleep(300);
    const html2 = await c.exportHtml('[data-export="true"]');
    const tmp2 = path.join(os.tmpdir(), 'ape-gap1c-anim.html');
    await fs.writeFile(tmp2, html2, 'utf8');
    const opened = await openTarget(c, CDP_PORT, 'file:///' + tmp2.replace(/\\/g, '/'), false);
    const fc = opened.client;
    await sleep(300);
    await fc.key('ArrowRight', 'ArrowRight', 39);
    await sleep(300);
    const played = await fc.eval(`(() => {
      const el = document.querySelector('.ape-slide.is-active [data-anim="zoomIn"]');
      if (!el) return null;
      return { cls: el.className, anim: el.getAttribute('data-anim') };
    })()`);
    check(
      'GAP1C-P3-7 放映翻到第 2 页 → runtime 给 [data-anim] 节点挂 .ape-anim 重播动画',
      !!played && played.anim === 'zoomIn' && String(played.cls).includes('ape-anim'),
      played,
    );
    await fc.close();
    await c.send('Target.closeTarget', { targetId: opened.targetId }).catch(() => null);
  });
}
