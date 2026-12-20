/**
 * tests/e2e/verify-zoomfit.mjs — v3.4.1 缩放居中 + 适应窗口断言
 *
 * 覆盖：缩小后 canvas-page 布局盒 = page × zoom 且左右留白相等（居中）；
 *       适应窗口按钮把页面缩放到完整可见并居中。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';

const setZoomSlider = (c, value) => c.eval(`(() => {
  const s = document.querySelector('.zoom-slider');
  if (!s) return false;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(s, ${JSON.stringify(String(value))});
  s.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`);

const gaps = (c) => c.eval(`(() => {
  const sc = document.querySelector('.canvas-scroll');
  const pg = document.querySelector('.canvas-page');
  const s = sc.getBoundingClientRect();
  const p = pg.getBoundingClientRect();
  return {
    left: Math.round(p.left - s.left),
    right: Math.round(s.right - p.right),
    pageW: Math.round(p.width),
    containerW: sc.clientWidth,
  };
})()`);

export async function runZoomFit(c) {
  await suite('ZOOMFIT 缩放居中', async () => {
    const hasFit = await c.eval(`!!document.querySelector('[data-zoom-fit]')`);
    check('ZF-1 状态栏有「适应」按钮', hasFit, { hasFit });

    // 缩到 50%：布局盒应变成 ~640，且左右留白相等
    await setZoomSlider(c, 50);
    await sleep(400);
    const g50 = await gaps(c);
    check('ZF-2 缩到 50% → 页面布局盒随缩放变小（约 640）',
      g50.pageW >= 600 && g50.pageW <= 700, g50);
    check('ZF-3 缩到 50% → 页面水平居中（左右留白相等）',
      Math.abs(g50.left - g50.right) <= 2, g50);

    // 适应窗口：页面应完整可见且居中
    await c.eval(`document.querySelector('[data-zoom-fit]').click()`);
    await sleep(500);
    const gFit = await gaps(c);
    check('ZF-4 适应窗口 → 页面完整可见（右留白 ≥ 0）',
      gFit.right >= 0, gFit);
    check('ZF-5 适应窗口 → 页面居中（左右留白相等）',
      Math.abs(gFit.left - gFit.right) <= 2, gFit);

    // 恢复 100%，避免影响后续用例
    await setZoomSlider(c, 100);
    await sleep(300);
  });
}
