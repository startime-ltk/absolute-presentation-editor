/**
 * tests/e2e/verify-dark.mjs — DARK 暗色模式断言
 *
 * 覆盖：状态栏 data-toggle-dark-ui 开关；点击 → html[data-ui-theme="dark"]；
 *       关键 chrome 颜色变暗（body / canvas-scroll）；再点 → 恢复。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';

export async function runDark(c) {
  await suite('DARK 暗色模式', async () => {
    const hasBtn = await c.eval(`!!document.querySelector('.ape-status [data-toggle-dark-ui]')`);
    check('DARK-1 状态栏有 data-toggle-dark-ui 开关', hasBtn, { hasBtn });

    const before = await c.eval(`({
      theme: document.documentElement.getAttribute('data-ui-theme'),
      body: getComputedStyle(document.body).backgroundColor,
      scroll: getComputedStyle(document.querySelector('.canvas-scroll')).backgroundColor,
    })`);

    await c.eval(`document.querySelector('[data-toggle-dark-ui]').click()`);
    await sleep(300);
    const after = await c.eval(`({
      theme: document.documentElement.getAttribute('data-ui-theme'),
      body: getComputedStyle(document.body).backgroundColor,
      scroll: getComputedStyle(document.querySelector('.canvas-scroll')).backgroundColor,
    })`);
    check('DARK-2 点击开关 → html[data-ui-theme="dark"]', after.theme === 'dark', after.theme);
    check('DARK-3 暗色：body 与 canvas-scroll 背景变深（与亮色不同）',
      after.body !== before.body && after.scroll !== before.scroll, { before, after });

    await c.eval(`document.querySelector('[data-toggle-dark-ui]').click()`);
    await sleep(200);
    const back = await c.eval(`document.documentElement.getAttribute('data-ui-theme')`);
    check('DARK-4 再点一次 → 恢复亮色（data-ui-theme 移除）', back === null, back);
  });
}
