/**
 * tests/e2e/verify-gap2.mjs — GAP2 编辑效率工具集断言
 *
 * 覆盖：P1 对齐/分布、P2 格式刷、P3 网格、P4 查找替换。
 * 由 groups.mjs 在 G1—G7 之后调用，共用同一个 CDP client 与断言 runner。
 * 定位一律 data-* / class，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, shape, textNode, nodeOf, near } from './fixtures.mjs';

const textOf = (n) => (n && n.runs ? n.runs.map((r) => r.t).join('') : '');

export async function runGap2(c) {
  // ── P1 对齐 / 分布 ────────────────────────────────────────────────────────
  await suite('GAP2-P1 对齐 / 分布', async () => {
    const scene = () =>
      docOf([
        shape('A', 100, 100, 120, 80, '@accent'),
        shape('B', 400, 220, 160, 60, '@muted'),
        shape('C', 700, 80, 100, 100, '@accent'),
      ]);
    await c.loadDoc(scene());

    // 单击 A，再 Shift+单击 B / C 凑够 3 个
    const at = async (id) => {
      const p = await c.eval(`(() => {
        const el = document.querySelector('[data-node-id="${id}"]');
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      return p;
    };
    const pa = await at('A');
    await c.clickAt(pa.x, pa.y);
    const pb = await at('B');
    await c.clickAt(pb.x, pb.y, 8); // Shift
    const pc = await at('C');
    await c.clickAt(pc.x, pc.y, 8); // Shift
    await sleep(200);

    const bar = await c.eval(`({
      present: !!document.querySelector('[data-align-bar]'),
      buttons: document.querySelectorAll('[data-align]').length,
    })`);
    check('GAP2-1 多选 3 个 → Inspector 出现 8 个对齐按钮', bar.present && bar.buttons === 8, bar);

    await c.clickSel('[data-align="left"]');
    await sleep(600);
    let doc = await c.getDoc();
    const xs = ['A', 'B', 'C'].map((id) => nodeOf(doc, id).box.x);
    check('GAP2-2 左对齐 → 3 个 box.x 相等（=包围盒最左 100）', xs.every((x) => near(x, 100)), { xs });

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(600);
    doc = await c.getDoc();
    const undone = ['A', 'B', 'C'].map((id) => nodeOf(doc, id).box.x);
    check('GAP2-3 Ctrl+Z 一步回退对齐（回到 100/400/700）',
      near(undone[0], 100) && near(undone[1], 400) && near(undone[2], 700), { undone });

    await c.clickSel('[data-align="dist-h"]');
    await sleep(600);
    doc = await c.getDoc();
    const centers = ['A', 'B', 'C']
      .map((id) => nodeOf(doc, id).box)
      .map((b) => b.x + b.w / 2)
      .sort((a, b) => a - b);
    check('GAP2-4 水平等距 → 3 个中心点间距相等',
      near(centers[1] - centers[0], centers[2] - centers[1], 0.6), { centers });
  });

  // ── P2 格式刷 ─────────────────────────────────────────────────────────────
  await suite('GAP2-P2 格式刷', async () => {
    const src = {
      ...textNode('SRC', 100, 100, 300, 80, '源文本'),
      style: { size: 40, lineHeight: 1.4, color: '#ff0000', align: 'center', valign: 'middle', bold: true },
    };
    const tgt = textNode('DST', 520, 100, 300, 80, '目标文本');
    await c.loadDoc(docOf([src, tgt]));

    await c.clickSel('[data-format-painter]');
    const on = await c.eval(`!!document.querySelector('[data-format-painter].tb-btn--on')`);
    check('GAP2-P2-0 点按钮进入格式刷模式（按钮高亮）', on);

    const center = async (id) => c.eval(`(() => {
      const el = document.querySelector('[data-node-id="${id}"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    const s = await center('SRC');
    await c.clickAt(s.x, s.y);
    await sleep(150);
    const t = await center('DST');
    await c.clickAt(t.x, t.y);
    await sleep(600);

    const doc = await c.getDoc();
    const target = nodeOf(doc, 'DST');
    check('GAP2-5 格式刷 text→text：样式复制成功',
      target.style.size === 40 && target.style.color === '#ff0000' && target.style.align === 'center' && target.style.bold === true,
      target.style);

    check('GAP2-6 格式刷只改样式：内容与位置不变',
      textOf(target) === '目标文本' && near(target.box.x, 520) && near(target.box.y, 100),
      { text: textOf(target), box: target.box });

    const off = await c.eval(`!document.querySelector('[data-format-painter].tb-btn--on')`);
    check('GAP2-P2-1 刷完自动退出格式刷模式', off);
  });

  // ── P3 网格 ───────────────────────────────────────────────────────────────
  await suite('GAP2-P3 网格', async () => {
    await c.loadDoc(docOf([]));
    await c.clickSel('[data-toggle-grid]');
    await sleep(200);
    const on = await c.eval(`({
      pageClass: document.querySelector('.canvas-page').className,
      grid: !!document.querySelector('.canvas-grid'),
      bg: (document.querySelector('.canvas-grid') || { style: {} }).style.backgroundImage || '',
    })`);
    check('GAP2-7 网格开 → 画布类名切换 + 网格层出现（40px 渐变）',
      on.pageClass.includes('canvas-page--grid') && on.grid && on.bg.includes('repeating-linear-gradient'), on);

    await c.clickSel('[data-toggle-grid]');
    await sleep(200);
    const off = await c.eval(`({
      pageClass: document.querySelector('.canvas-page').className,
      grid: !!document.querySelector('.canvas-grid'),
    })`);
    check('GAP2-8 网格关 → 类名恢复 + 网格层消失', !off.pageClass.includes('canvas-page--grid') && !off.grid, off);
  });

  // ── P4 查找替换 ───────────────────────────────────────────────────────────
  await suite('GAP2-P4 查找替换', async () => {
    await c.loadDoc(docOf([
      textNode('F1', 100, 100, 400, 80, '苹果香蕉苹果'),
      textNode('F2', 100, 220, 400, 80, '苹果梨'),
    ]));
    await c.clickSel('[data-find]');
    await sleep(150);
    await c.clickSel('[data-find-input]');
    await c.type('苹果');
    await c.clickSel('[data-replace-input]');
    await c.type('橙子');
    await sleep(150);

    const statusBefore = await c.eval(`(document.querySelector('[data-find-status]') || {}).textContent || ''`);
    check('GAP2-P4-0 查找命中计数（3 处、大小写不敏感）', statusBefore.includes('3 处命中'), statusBefore);

    await c.clickSel('[data-replace-all]');
    await sleep(600);
    const doc = await c.getDoc();
    const t1 = textOf(nodeOf(doc, 'F1'));
    const t2 = textOf(nodeOf(doc, 'F2'));
    check('GAP2-9 全部替换 → 所有 TextNode 的 run 文本被改写',
      t1 === '橙子香蕉橙子' && t2 === '橙子梨', { t1, t2 });

    const statusAfter = await c.eval(`(document.querySelector('[data-find-status]') || {}).textContent || ''`);
    check('GAP2-10 全部替换回显处数', statusAfter.includes('已替换 3 处'), statusAfter);

    // 大小写不敏感：查询 APPLE 也能命中 apple / Apple
    await c.loadDoc(docOf([textNode('EN', 100, 100, 500, 80, 'Apple apple APPLE')]));
    await c.clickSel('[data-find]');
    await sleep(150);
    await c.clickSel('[data-find-input]');
    await c.type('APPLE');
    await sleep(150);
    const ciStatus = await c.eval(`(document.querySelector('[data-find-status]') || {}).textContent || ''`);
    check('GAP2-11 查找大小写不敏感（APPLE 命中 3 处）', ciStatus.includes('3 处命中'), ciStatus);
  });
}
