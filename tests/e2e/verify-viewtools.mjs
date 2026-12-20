/**
 * tests/e2e/verify-viewtools.mjs — v3.4 视图切换 + 工具断言
 *
 * 覆盖：状态栏三视图按钮（普通/浏览/阅读）；当页播放按钮；浏览视图网格；
 *       工具下拉（节/粗体/斜体/重置）。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';

export async function runViewTools(c) {
  await suite('VIEWTOOLS 视图与工具', async () => {
    // 1) 入口都在
    const entries = await c.eval(`({
      normal: !!document.querySelector('[data-view-normal]'),
      sorter: !!document.querySelector('[data-view-sorter]'),
      reading: !!document.querySelector('[data-view-reading]'),
      presentCurrent: !!document.querySelector('[data-ape-present-current]'),
      tools: !!document.querySelector('[data-tools-menu]'),
    })`);
    check('VT-1 状态栏三视图按钮 + 当页播放 + 工具入口都在',
      entries.normal && entries.sorter && entries.reading && entries.presentCurrent && entries.tools, entries);

    // 2) 浏览视图
    await c.eval(`document.querySelector('[data-view-sorter]').click()`);
    await sleep(350);
    const sorter = await c.eval(`({
      on: !!document.querySelector('[data-sorter]'),
      cards: document.querySelectorAll('[data-sorter-slide]').length,
      back: !!document.querySelector('[data-sorter-back]'),
    })`);
    check('VT-2 点浏览 → 出现 sorter 网格 + 返回按钮', sorter.on && sorter.cards >= 1 && sorter.back, sorter);
    await c.eval(`document.querySelector('[data-sorter-back]').click()`);
    await sleep(300);
    check('VT-3 返回普通视图 → sorter 消失',
      !(await c.eval(`!!document.querySelector('[data-sorter]')`)));

    // 3) 阅读视图
    await c.eval(`document.querySelector('[data-view-reading]').click()`);
    await sleep(350);
    const reading = await c.eval(`({
      on: !!document.querySelector('.ape-canvas-area--reading'),
      noRail: !document.querySelector('.ape-rail'),
    })`);
    check('VT-4 点阅读 → 画布进入阅读态且隐藏属性面板', reading.on && reading.noRail, reading);
    await c.eval(`document.querySelector('[data-view-normal]').click()`);
    await sleep(300);
    check('VT-5 回普通视图 → 属性面板恢复',
      !!(await c.eval(`!!document.querySelector('.ape-rail')`)));

    // 4) 工具下拉
    await c.eval(`document.querySelector('[data-tools-menu]').click()`);
    await sleep(250);
    const toolsOpen = await c.eval(`!!document.querySelector('[data-tools-panel]')`);
    const toolCount = await c.eval(`document.querySelectorAll('[data-tools-panel] .tb-menu-item').length`);
    check('VT-6 工具下拉含 节/粗体/斜体/重置 四项',
      toolsOpen && toolCount === 4, { toolsOpen, toolCount });
    // 关掉菜单，避免影响后续用例
    await c.eval(`document.querySelector('[data-tools-menu]').click()`);
    await sleep(200);
  });
}
