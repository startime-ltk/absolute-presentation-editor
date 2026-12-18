/**
 * tests/e2e/verify-gap2d.mjs — GAP2D 拼写检查 + 快捷键一览断言
 *
 * 覆盖：
 * - P1：footer [data-spellcheck-btn] → [data-spellcheck-panel]；三类问题（错别字 /
 *   重复字 / 多余空格）都报出；TextNode runs 与 TableNode cells 都扫；面板头「共 N 项」；
 *   点条目 → 切页 + 选中节点；空文档 → 「未发现问题」；关闭按钮 / Esc 可关。
 * - P2：footer [data-shortcut-help-btn] → [data-shortcut-help] 模态；列出 ≥10 条且键位
 *   与实现一致（Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y / Ctrl+O / Ctrl+S / Ctrl+Shift+S /
 *   Ctrl+N / F5 / Esc / 放映时 S,P,C,R,W）；Esc / 点遮罩关闭；? 可打开。
 *
 * 由 groups.mjs 在 runGap3B 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-* / class，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, docOfSlides, slide, textNode, tableNode, selInfo } from './fixtures.mjs';

/** 含三类问题、跨两页的文档。 */
const badDoc = () => {
  const table = tableNode('SPT', 80, 300, 360, 120);
  table.cells[0] = { t: '兰色  ，网格' };
  return docOfSlides([
    slide('sp-s1', [
      textNode('SP1', 80, 80, 520, 80, '我们按装了以经做业'),
      textNode('SP2', 80, 180, 520, 80, '这是的的  结果'),
      table,
    ]),
    slide('sp-s2', [textNode('SP3', 80, 80, 520, 80, '第二页 在次 文本')]),
  ]);
};

/** 干净文档：无错别字、无相邻重复字、无多余空格。 */
const cleanDoc = () => docOf([textNode('OK', 80, 80, 420, 60, '这是完全正常的文本内容')]);

const panelCount = (c) =>
  c.eval(`(() => {
    const el = document.querySelector('[data-spellcheck-panel]');
    return el ? Number(el.getAttribute('data-spellcheck-count')) : null;
  })()`);

const itemsOf = (c) =>
  c.eval(`Array.from(document.querySelectorAll('[data-spellcheck-item]')).map((el) => ({
    kind: el.getAttribute('data-kind'),
    nodeId: el.getAttribute('data-node-id'),
    slideIndex: Number(el.getAttribute('data-slide-index')),
    text: el.textContent || '',
  }))`);

const shortcutRows = (c) =>
  c.eval(`Array.from(document.querySelectorAll('[data-shortcut-row]')).map((el) => ({
    key: (el.querySelector('.shortcut-key') || {}).textContent || '',
    desc: (el.querySelector('.shortcut-desc') || {}).textContent || '',
  }))`);

export async function runGap2D(c) {
  // ── P1 拼写检查面板 ────────────────────────────────────────────────────────
  await suite('GAP2D-P1 拼写检查面板', async () => {
    await c.loadDoc(badDoc());
    await sleep(200);

    check(
      'GAP2D-P1-1 footer 有 data-spellcheck-btn（放在 data-word-count 之后）',
      await c.eval(`!!document.querySelector('.ape-status [data-spellcheck-btn]')`),
    );
    check('GAP2D-P1-2 初始未打开拼写检查面板', (await c.eval(`!!document.querySelector('[data-spellcheck-panel]')`)) === false);

    await c.clickSel('[data-spellcheck-btn]');
    await sleep(250);
    check('GAP2D-P1-3 点检查按钮 → 面板 [data-spellcheck-panel] 出现', await c.eval(`!!document.querySelector('[data-spellcheck-panel]')`));

    const count = await panelCount(c);
    check('GAP2D-P1-4 面板条目数 > 0', typeof count === 'number' && count > 0, count);

    const head = await c.eval(`(() => {
      const el = document.querySelector('.spellcheck-title');
      return el ? (el.textContent || '').trim() : null;
    })()`);
    check('GAP2D-P1-5 面板头显示「共 N 项」', typeof head === 'string' && head.includes(`共 ${count} 项`), head);

    const items = await itemsOf(c);
    const kinds = new Set(items.map((i) => i.kind));
    check('GAP2D-P1-6 三类问题（typo / repeat / space）都报出',
      kinds.has('typo') && kinds.has('repeat') && kinds.has('space'), [...kinds]);
    check('GAP2D-P1-7 错别字：命中原文 + 建议词（按装 → 安装）',
      items.some((i) => i.text.includes('按装') && i.text.includes('安装')),
      items.filter((i) => i.kind === 'typo').map((i) => i.text));
    check('GAP2D-P1-8 重复字：报出「的的」',
      items.some((i) => i.text.includes('的的')),
      items.filter((i) => i.kind === 'repeat').map((i) => i.text));
    check('GAP2D-P1-9 多余空格：连续空白与标点前空格都能报出',
      items.filter((i) => i.kind === 'space').length >= 2,
      items.filter((i) => i.kind === 'space').map((i) => i.text));
    check('GAP2D-P1-10 TableNode cell 文本也纳入扫描（nodeId = SPT）',
      items.some((i) => i.nodeId === 'SPT'), items.map((i) => i.nodeId));

    // 点第二页的问题条目 → 切页 + 选中节点
    const before = await c.eval(`document.querySelector('.ape-status span').textContent.trim()`);
    check('GAP2D-P1-11 初始停在第 1 页', before.includes('第 1 / 2 页'), before);
    await c.clickSel('[data-spellcheck-item][data-slide-index="1"]');
    await sleep(300);
    const after = await c.eval(`document.querySelector('.ape-status span').textContent.trim()`);
    check('GAP2D-P1-12 点条目 → 切到问题所在页（第 2 页）', after.includes('第 2 / 2 页'), after);
    const sel = await selInfo(c, ['SP3']);
    check('GAP2D-P1-13 点条目 → 选中对应节点 SP3（出现选中环）', sel.SP3 && sel.SP3.ring === true, sel);

    const docAfter = await c.getDoc();
    check('GAP2D-P1-14 只读检查：文档内容未被面板改动',
      JSON.stringify(docAfter.slides[0].nodes[0].runs) === JSON.stringify([{ t: '我们按装了以经做业' }]),
      docAfter.slides[0].nodes[0].runs);

    // 关闭按钮
    await c.clickSel('[data-spellcheck-close]');
    await sleep(200);
    check('GAP2D-P1-15 点关闭按钮 → 面板消失', (await c.eval(`!!document.querySelector('[data-spellcheck-panel]')`)) === false);

    // Esc 关闭
    await c.clickSel('[data-spellcheck-btn]');
    await sleep(200);
    check('GAP2D-P1-16 再次点按钮 → 面板重新打开', await c.eval(`!!document.querySelector('[data-spellcheck-panel]')`));
    await c.esc();
    await sleep(200);
    check('GAP2D-P1-17 Esc → 面板关闭', (await c.eval(`!!document.querySelector('[data-spellcheck-panel]')`)) === false);
  });

  // ── P1 无问题文档 ──────────────────────────────────────────────────────────
  await suite('GAP2D-P1 未发现问题', async () => {
    await c.loadDoc(cleanDoc());
    await sleep(200);
    await c.clickSel('[data-spellcheck-btn]');
    await sleep(250);

    check('GAP2D-P1-18 干净文档 → 面板计数为 0', (await panelCount(c)) === 0, await panelCount(c));
    const empty = await c.eval(`(() => {
      const el = document.querySelector('[data-spellcheck-empty]');
      return el ? (el.textContent || '').trim() : null;
    })()`);
    check('GAP2D-P1-19 干净文档 → 显示「未发现问题」', empty === '未发现问题', empty);
    check('GAP2D-P1-20 干净文档 → 零个 data-spellcheck-item',
      (await c.eval(`document.querySelectorAll('[data-spellcheck-item]').length`)) === 0);

    await c.clickSel('[data-spellcheck-close]');
    await sleep(150);
  });

  // ── P2 快捷键一览 ──────────────────────────────────────────────────────────
  await suite('GAP2D-P2 快捷键一览', async () => {
    await c.loadDoc(cleanDoc());
    await sleep(200);

    check('GAP2D-P2-1 footer 有 data-shortcut-help-btn', await c.eval(`!!document.querySelector('.ape-status [data-shortcut-help-btn]')`));
    check('GAP2D-P2-2 初始未打开对话框', (await c.eval(`!!document.querySelector('[data-shortcut-help]')`)) === false);

    await c.clickSel('[data-shortcut-help-btn]');
    await sleep(250);
    check('GAP2D-P2-3 点按钮 → 模态 [data-shortcut-help] 出现', await c.eval(`!!document.querySelector('[data-shortcut-help]')`));
    check('GAP2D-P2-4 对话框本体 [data-shortcut-dialog] 出现', await c.eval(`!!document.querySelector('[data-shortcut-dialog]')`));

    const rows = await shortcutRows(c);
    check('GAP2D-P2-5 列出 ≥10 条快捷键', rows.length >= 10, rows.length);
    const keys = rows.map((r) => r.key);
    const required = ['Ctrl+N', 'Ctrl+O', 'Ctrl+S', 'Ctrl+Shift+S', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'F5', 'Esc', 'S', 'P', 'C', 'R', 'W'];
    const missing = required.filter((k) => !keys.includes(k));
    check('GAP2D-P2-6 键位与实现一致（文件/编辑/放映关键项齐全）', missing.length === 0, { missing, keys });
    check('GAP2D-P2-7 data-shortcut-count 与实际行数一致',
      Number(await c.eval(`document.querySelector('[data-shortcut-dialog]').getAttribute('data-shortcut-count')`)) === rows.length,
      rows.length);

    // Esc 关闭
    await c.esc();
    await sleep(200);
    check('GAP2D-P2-8 Esc → 对话框关闭', (await c.eval(`!!document.querySelector('[data-shortcut-help]')`)) === false);

    // ? 打开
    await c.key('?', 'Slash', 191, 8); // 8 = Shift
    await sleep(250);
    check('GAP2D-P2-9 按 ? → 对话框打开', await c.eval(`!!document.querySelector('[data-shortcut-help]')`));

    // 点遮罩关闭（左上角在对话框之外）
    await c.clickAt(6, 6);
    await sleep(200);
    check('GAP2D-P2-10 点遮罩 → 对话框关闭', (await c.eval(`!!document.querySelector('[data-shortcut-help]')`)) === false);

    // 点对话框内部不关闭
    await c.clickSel('[data-shortcut-help-btn]');
    await sleep(200);
    await c.clickSel('.shortcut-title');
    await sleep(150);
    check('GAP2D-P2-11 点对话框内部不关闭', await c.eval(`!!document.querySelector('[data-shortcut-help]')`));
    await c.clickSel('[data-shortcut-help-close]');
    await sleep(150);
    check('GAP2D-P2-12 点关闭按钮 → 对话框关闭', (await c.eval(`!!document.querySelector('[data-shortcut-help]')`)) === false);
  });
}
