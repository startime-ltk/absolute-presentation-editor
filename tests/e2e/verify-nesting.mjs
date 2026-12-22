/**
 * tests/e2e/verify-nesting.mjs — v3.1.1 嵌套组合断言
 *
 * 覆盖：顶层组合 + 独立形状 → Ctrl+G 生成外层组合（children 含内层组合）；
 *       Ctrl+Shift+G 解组 → 内层组合恢复顶层且其 children 不变。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, shape, textNode } from './fixtures.mjs';

const centerOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

export async function runNesting(c) {
  await suite('NEST 嵌套组合', async () => {
    // 内层组合 G1（含 T1/T2）+ 独立形状 S1
    const d = docOf([
      { id: 'G1', type: 'group', box: { x: 100, y: 100, w: 300, h: 120 }, children: ['T1', 'T2'] },
      textNode('T1', 110, 110, 120, 40, '组内A'),
      textNode('T2', 110, 160, 120, 40, '组内B'),
      shape('S1', 500, 100, 160, 120),
    ]);
    await c.loadDoc(d);
    await sleep(350);

    // 选 G1 与 S1（cmd/shift 多选）
    const g1 = await centerOf(c, 'G1');
    const s1 = await centerOf(c, 'S1');
    if (!g1 || !s1) {
      check('NEST-0 节点都渲染出来', false, { g1, s1 });
      return;
    }
    await c.clickAt(g1.x, g1.y);
    await sleep(150);
    await c.clickAt(s1.x, s1.y, 8); // modifiers=8 shift
    await sleep(200);

    await c.key('g', 'KeyG', 70, 2); // Ctrl+G (modifiers=2)
    await sleep(300);
    let doc = await c.getDoc();
    const groups = doc.slides[0].nodes.filter((n) => n.type === 'group');
    check('NEST-1 嵌套编组成功：出现 2 个组合', groups.length === 2, groups.map((g) => g.id));
    const outer = groups.find((g) => g.id !== 'G1');
    check('NEST-2 外层组合 children 含内层组合 G1 与形状 S1',
      !!outer && outer.children.includes('G1') && outer.children.includes('S1'),
      outer && outer.children);
    check('NEST-3 G1 仍是组合且 children 仍是 T1/T2（内层结构不变）',
      (() => { const g = doc.slides[0].nodes.find((n) => n.id === 'G1'); return !!g && g.type === 'group' && JSON.stringify(g.children) === JSON.stringify(['T1', 'T2']); })(),
      doc.slides[0].nodes.find((n) => n.id === 'G1'));

    // Ctrl+Shift+G 解组外层（刚创建的外层组合是选中态）
    await c.key('g', 'KeyG', 70, 10); // Ctrl+Shift+G (2|8=10)
    await sleep(300);
    doc = await c.getDoc();
    const after = doc.slides[0].nodes;
    const g1n = after.find((n) => n.id === 'G1');
    const s1n = after.find((n) => n.id === 'S1');
    check('NEST-4 解组外层后 G1 恢复顶层（parentId 为空/undefined）',
      !!g1n && (g1n.parentId === undefined || g1n.parentId === null || g1n.parentId === ''), g1n && g1n.parentId);
    check('NEST-5 解组外层后 S1 恢复顶层',
      !!s1n && (s1n.parentId === undefined || s1n.parentId === null || s1n.parentId === ''), s1n && s1n.parentId);
    check('NEST-6 解组不破坏内层组合 G1 的 children',
      !!g1n && g1n.type === 'group' && JSON.stringify(g1n.children) === JSON.stringify(['T1', 'T2']), g1n && g1n.children);
  });
}
