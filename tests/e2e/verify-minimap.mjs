/**
 * tests/e2e/verify-minimap.mjs — v3.4.2 鹰眼导航图断言
 *
 * 覆盖：100% 不显示；放大到 200% 显示整页缩略图 + 视口框；
 *       点击/拖动缩略图可跳转视口（scrollLeft 变化）。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, textNode, shape } from './fixtures.mjs';

const setZoom = async (c, value) => {
  await c.eval(`(() => {
    const s = document.querySelector('.zoom-slider');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(s, ${JSON.stringify(String(value))});
    s.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(400);
};

export async function runMinimap(c) {
  await suite('MINIMAP 鹰眼导航', async () => {
    await c.loadDoc(docOf([textNode('T1', 120, 100, 600, 100, '鹰眼测试'), shape('S1', 120, 260, 400, 200)]));
    await sleep(300);

    check('MM-1 100% 时不显示鹰眼图',
      !(await c.eval(`!!document.querySelector('[data-minimap]')`)));

    await setZoom(c, 200);
    const mm = await c.eval(`(() => {
      const m = document.querySelector('[data-minimap]');
      const v = document.querySelector('[data-minimap-viewport]');
      return { on: !!m, viewport: !!v, mapW: m?.querySelector('.minimap-map')?.clientWidth ?? 0 };
    })()`);
    check('MM-2 放大到 200% → 出现鹰眼图 + 视口框', mm.on && mm.viewport && mm.mapW > 0, mm);

    // 视口框尺寸应反映当前可见区域（小于整页）
    const vp = await c.eval(`(() => {
      const v = document.querySelector('[data-minimap-viewport]');
      const m = document.querySelector('.minimap-map');
      return { vw: parseFloat(v.style.width), vh: parseFloat(v.style.height), mw: m.clientWidth, mh: m.clientHeight };
    })()`);
    check('MM-3 视口框小于整页缩略图（表示只看到一部分）',
      vp.vw < vp.mw && vp.vh < vp.mh, vp);

    // 点击缩略图右侧 → 视口应滚动过去
    const before = await c.eval(`document.querySelector('.canvas-scroll').scrollLeft`);
    const rect = await c.eval(`(() => { const r = document.querySelector('.minimap-map').getBoundingClientRect(); return {x:r.left+r.width*0.85,y:r.top+r.height/2}; })()`);
    await c.clickAt(rect.x, rect.y);
    await sleep(400);
    const after = await c.eval(`document.querySelector('.canvas-scroll').scrollLeft`);
    check('MM-4 点击缩略图可跳转视口（scrollLeft 增大）', after > before, { before, after });

    // 缩小回 100% → 鹰眼图消失
    await setZoom(c, 100);
    check('MM-5 缩回 100% → 鹰眼图消失',
      !(await c.eval(`!!document.querySelector('[data-minimap]')`)));
  });
}
