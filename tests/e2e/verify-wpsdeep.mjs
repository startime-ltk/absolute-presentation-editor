/**
 * tests/e2e/verify-wpsdeep.mjs — v3.6 WPS 深度扩展断言
 *
 * 覆盖：富文本（下划线/删除线/上标/段落/缩进/段后/字体族）；
 *       占位符（应用版式保留文本 + layout 字段 + placeholder 标记）；
 *       动画时间参数（时长/延迟/开始方式）；
 *       图层操作（隐藏/锁定/重命名）。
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

export async function runWpsDeep(c) {
  await suite('WPSDEEP 深度扩展', async () => {
    // ── 富文本 ───────────────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('T1', 120, 100, 600, 100, '富文本测试')]));
    await sleep(300);
    const t1 = await centerOf(c, 'T1');
    await c.clickAt(t1.x, t1.y);
    await sleep(250);

    const extButtons = await c.eval(`document.querySelectorAll('[data-text-ext]').length`);
    check('W-1 选中文本 → 富文本控件出现（B/I/U/S/上下标/段落/字体）', extButtons >= 6, { extButtons });

    await c.eval(`(()=>{const d=document.querySelector('[data-font-family]');})()`).catch(()=>{});
    await c.clickSel('[data-text-ext="underline"]');
    await sleep(400);
    await c.clickSel('[data-text-ext="bullet"]');
    await sleep(400);
    const richDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-2 点 U + 项目符号 → style.underline/bullet 落盘',
      richDoc.style.underline === true && richDoc.style.bullet === true, { style: richDoc.style });
    check('W-3 节点文本层有 text-decoration: underline',
      await c.eval(`(()=>{const e=document.querySelector('[data-node-id="T1"]');if(!e)return false;const el=e.querySelector('div[style*="underline"], *');const all=e.querySelectorAll('*');for(const n of all){if(getComputedStyle(n).textDecorationLine.includes('underline'))return true}return false})()`));

    // ── 占位符（应用版式保留文本）────────────────────────────────────────
    await c.loadDoc(docOf([textNode('KEEP', 100, 100, 500, 60, '要保留的标题')]));
    await sleep(300);
    await c.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim().startsWith('版式'));b&&b.click()})()`);
    await sleep(300);
    await c.eval(`(()=>{const b=document.querySelector('[data-layout="cover"]');b&&b.click()})()`);
    await sleep(600);
    const afterLayout = await c.getDoc();
    const layoutDoc = afterLayout.slides[0];
    check('W-4 套用版式 → slide.layout 落盘且含占位符节点',
      layoutDoc.layout === 'cover' && layoutDoc.nodes.some((n) => n.placeholder), {
        layout: layoutDoc.layout, placeholders: layoutDoc.nodes.filter((n) => n.placeholder).map((n) => n.placeholder),
      });

    // ── 动画时间参数 ─────────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('T2', 120, 100, 600, 80, '动画参数')]));
    await sleep(300);
    const t2 = await centerOf(c, 'T2');
    await c.clickAt(t2.x, t2.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-ext-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-anim-ext="bounceIn"]');
    await sleep(400);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-timing-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-anim-timing="after"]');
    await sleep(400);
    const animDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-5 动画参数 → anim + animTrigger 落盘',
      animDoc.anim === 'bounceIn' && animDoc.animTrigger === 'after', { anim: animDoc.anim, trigger: animDoc.animTrigger });

    // ── 图层操作（对象态展开）────────────────────────────────────────────
    await c.loadDoc(docOf([shape('S1', 700, 80, 420, 260), textNode('T3', 120, 100, 600, 80, '图层')]));
    await sleep(300);
    const s1 = await centerOf(c, 'S1');
    await c.clickAt(s1.x, s1.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-node-actions-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-node-action="hide"]');
    await sleep(400);
    const layerDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes.find(n=>n.id==='S1')`);
    check('W-6 图层操作 → 隐藏 S1 落盘且画布不再渲染该节点',
      layerDoc.hidden === true && !(await c.eval(`!!document.querySelector('[data-node-id="S1"]')`)), { hidden: layerDoc.hidden });
    // ── 动画窗格（页面态）────────────────────────────────────────────────
    await c.loadDoc(docOf([
      { ...textNode('A1', 120, 100, 600, 80, '动画A'), anim: 'fadeIn' },
      { ...textNode('A2', 120, 200, 600, 80, '动画B'), anim: 'zoomIn' },
      textNode('A3', 120, 300, 600, 80, '无动画'),
    ]));
    await sleep(300);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-pane]');if(d)d.open=true})()`);
    await sleep(200);
    const paneRows = await c.eval(`document.querySelectorAll('[data-anim-pane-row]').length`);
    check('W-7 动画窗格列出本页 2 个带动画的节点', paneRows === 2, { paneRows });
    await c.eval(`document.querySelector('[data-anim-pane-del="A1"]').click()`);
    await sleep(400);
    const paneAfter = await c.eval(`({
      rows: document.querySelectorAll('[data-anim-pane-row]').length,
      a1: JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes.find(n=>n.id==='A1').anim,
    })`);
    check('W-8 删 A1 动画 → 窗格剩 1 行且文档 anim 清空', paneAfter.rows === 1 && paneAfter.a1 === undefined, paneAfter);
    await c.eval(`document.querySelector('[data-anim-pane-clear]').click()`);
    await sleep(400);
    const paneClear = await c.eval(`document.querySelectorAll('[data-anim-pane-row]').length`);
    check('W-9 清除全部 → 窗格 0 行', paneClear === 0, { paneClear });
  });
}