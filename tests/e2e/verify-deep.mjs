/**
 * tests/e2e/verify-deep.mjs — v3.5 功能深度扩展断言
 *
 * 覆盖：动画扩展 13 个（进入/强调/退出，data-anim-ext）；形状扩展 15 个（data-shape-ext）；
 *       切换扩展 8 个（data-transition-ext）；图表扩展 4 个（data-chart-type-ext）。
 * 全部走折叠面板 + 新 data 名，原 375 条断言零改动。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, textNode, shape } from './fixtures.mjs';

const centerOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

const chartDoc = () => docOf([{
  id: 'CH', type: 'chart', box: { x: 100, y: 100, w: 480, h: 300 },
  chart: 'bar', data: [{ label: 'A', value: 30 }, { label: 'B', value: 50 }],
  color: '@accent', showValues: false, fontSize: 12,
}]);

export async function runDeep(c) {
  await suite('DEEP 功能深度扩展', async () => {
    // ── 动画扩展 ───────────────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('T1', 120, 100, 600, 100, '动画测试')]));
    await sleep(300);
    const t1 = await centerOf(c, 'T1');
    await c.clickAt(t1.x, t1.y);
    await sleep(250);

    const animOptCount = await c.eval(`document.querySelectorAll('[data-anim-ext]').length`);
    check('DEEP-1 选中文本 → 更多动画 15 个（进入7/强调4/退出4）', animOptCount === 15, { animOptCount });
    check('DEEP-2 原进场动画 4 按钮仍在（none/fadeIn/slideUp/zoomIn）',
      (await c.eval(`JSON.stringify(Array.from(document.querySelectorAll('[data-node-anim]')).map(e=>e.getAttribute('data-node-anim')))`))
        === JSON.stringify(['none', 'fadeIn', 'slideUp', 'zoomIn']));

    await c.eval(`(()=>{const d=document.querySelector('[data-anim-ext-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-anim-ext="bounceIn"]');
    await sleep(400);
    const animVal = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0].anim`);
    check('DEEP-3 点 bounceIn → 文档 anim 落盘', animVal === 'bounceIn', animVal);
    check('DEEP-4 节点 DOM 有 data-anim="bounceIn" + keyframes',
      await c.eval(`(()=>{const e=document.querySelector('[data-node-id="T1"]');return !!e && e.getAttribute('data-anim')==='bounceIn' && document.body.innerHTML.includes('@keyframes ape-anim-bounceIn')})()`));

    // ── 切换扩展（页面态）───────────────────────────────────────────────────
    await c.loadDoc(docOf([shape('S1', 120, 220, 300, 200)]));
    await sleep(300);
    const transCount = await c.eval(`document.querySelectorAll('[data-transition-ext]').length`);
    check('DEEP-5 页面态 → 更多切换 9 个（含平滑 morph）', transCount === 9, { transCount });
    check('DEEP-6 原切换 3 按钮仍在',
      (await c.eval(`document.querySelectorAll('[data-slide-transition]').length`)) === 3);
    await c.eval(`(()=>{const d=document.querySelector('[data-transition-ext-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-transition-ext="flip"]');
    await sleep(400);
    const transVal = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].transition`);
    check('DEEP-7 点 flip → 文档 transition 落盘', transVal === 'flip', transVal);

    // ── 形状扩展 ───────────────────────────────────────────────────────────
    await c.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim().startsWith('形状'));b&&b.click();return !!b})()`);
    await sleep(300);
    await c.eval(`(()=>{const d=document.querySelector('.shape-panel-ext');if(d)d.open=true})()`);
    await sleep(200);
    const shapeCount = await c.eval(`document.querySelectorAll('[data-shape-ext]').length`);
    check('DEEP-8 形状面板 → 更多形状 15 个', shapeCount === 15, { shapeCount });
    check('DEEP-9 原形状 17 个仍在',
      (await c.eval(`document.querySelectorAll('[data-shape-panel] [data-shape]').length`)) === 17);
    await c.eval(`(()=>{const d=document.querySelector('.shape-panel-ext');if(d)d.open=true})()`);
    await sleep(150);
    // 心形在面板滚动区外，先滚入视野再点（真实用户也会先滚）
    await c.eval(`(()=>{const b=document.querySelector('[data-shape-ext="heart"]');if(b)b.scrollIntoView({block:'center'});return !!b})()`);
    await sleep(200);
    await c.clickSel('[data-shape-ext="heart"]');
    await sleep(400);
    const hasHeart = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes.some(n=>n.shape==='heart')`);
    check('DEEP-10 点心形 → 插入心形节点', hasHeart, hasHeart);

    // ── 图表扩展 ───────────────────────────────────────────────────────────
    await c.loadDoc(chartDoc());
    await sleep(300);
    const ch = await centerOf(c, 'CH');
    await c.clickAt(ch.x, ch.y);
    await sleep(250);
    check('DEEP-11 原图表类型 3 个仍在',
      (await c.eval(`document.querySelectorAll('[data-chart-type]').length`)) === 3);
    await c.eval(`(()=>{const d=document.querySelector('[data-chart-ext-section]');if(d)d.open=true})()`);
    await sleep(200);
    check('DEEP-12 更多图表类型 4 个',
      (await c.eval(`document.querySelectorAll('[data-chart-type-ext]').length`)) === 4);
    await c.clickSel('[data-chart-type-ext="donut"]');
    await sleep(400);
    check('DEEP-13 点环形 → 文档 chart 落盘 + DOM 有 donut-hole',
      await c.eval(`(()=>{const d=JSON.parse(localStorage.getItem('ape.doc.v1'));return d.slides[0].nodes[0].chart==='donut' && document.body.innerHTML.includes('donut-hole')})()`));
  });
}
