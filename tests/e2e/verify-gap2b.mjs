/**
 * tests/e2e/verify-gap2b.mjs — GAP2B 编辑效率补齐断言
 *
 * 覆盖：P1 标尺（开关 / 刻度 / 随 zoom）、P2 图层面板（选中 / 上移 / 撤销）、
 * P3 批量样式（字号统一改，一步撤销；兼容类型限制）、P4 主题预设（@accent 跟色 / 撤销）。
 * 由 groups.mjs 在 runChart() 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, shape, textNode, nodeOf } from './fixtures.mjs';

const centerOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

export async function runGap2B(c) {
  // ── P1 标尺 ────────────────────────────────────────────────────────────────
  await suite('GAP2B-P1 标尺', async () => {
    await c.loadDoc(docOf([]));
    check('GAP2B-1 初始无标尺（数据不在文档里）',
      (await c.eval('document.querySelectorAll("[data-ruler]").length')) === 0);

    await c.clickSel('[data-toggle-ruler]');
    await sleep(250);
    const on = await c.eval(`(() => {
      const hs = Array.from(document.querySelectorAll('[data-ruler-tick="h"]'));
      return {
        h: !!document.querySelector('[data-ruler="h"]'),
        v: !!document.querySelector('[data-ruler="v"]'),
        count: document.querySelectorAll('[data-ruler-tick]').length,
        hCount: hs.length,
        vCount: document.querySelectorAll('[data-ruler-tick="v"]').length,
        first: hs.slice(0, 3).map((el) => el.getAttribute('data-ruler-value')),
      };
    })()`);
    check('GAP2B-2 开关 → 横向/纵向刻度条出现，每 100px 一格（13 + 8）',
      on.h && on.v && on.hCount === 13 && on.vCount === 8 && on.count === 21 &&
      JSON.stringify(on.first) === JSON.stringify(['0', '100', '200']), on);

    const tickLeft = () => c.eval(`(() => {
      const el = document.querySelector('[data-ruler-tick="h"][data-ruler-value="100"]');
      return el ? parseFloat(el.style.left) : null;
    })()`);
    const z0 = await c.eval(`(() => {
      const el = document.querySelector('.canvas-layer');
      return el ? el.getBoundingClientRect().width / 1280 : null;
    })()`);
    const l0 = await tickLeft();
    await c.clickNth('.tb-zoom', 2); // 放大一档
    await sleep(250);
    const z1 = await c.eval(`(() => {
      const el = document.querySelector('.canvas-layer');
      return el ? el.getBoundingClientRect().width / 1280 : null;
    })()`);
    const l1 = await tickLeft();
    check('GAP2B-3 刻度随 zoom 同步（z 变大 → 100px 刻度的屏幕间距等比变大）',
      z1 > z0 && l1 > l0 && Math.abs(l1 / l0 - z1 / z0) < 0.05, { z0, z1, l0, l1 });

    await c.clickSel('[data-toggle-ruler]');
    await sleep(200);
    check('GAP2B-4 再点开关 → 刻度条消失（纯视图，文档无痕）',
      (await c.eval('document.querySelectorAll("[data-ruler]").length')) === 0 &&
      (await c.getDoc()).slides[0].nodes.length === 0);
  });

  // ── P2 图层面板 ────────────────────────────────────────────────────────────
  await suite('GAP2B-P2 图层面板', async () => {
    const scene = () => docOf([
      shape('A', 100, 100, 200, 100, '@accent'),
      shape('B', 400, 100, 200, 100, '@muted'),
      textNode('T', 700, 100, 200, 80, '图层文本'),
    ]);
    await c.loadDoc(scene());
    await sleep(200);

    const rows = await c.eval(`Array.from(document.querySelectorAll('[data-layer-row]')).map((el) => el.getAttribute('data-layer-row'))`);
    check('GAP2B-5 图层面板列出顶层节点，z 高的在上（倒序）',
      JSON.stringify(rows) === JSON.stringify(['T', 'B', 'A']), { rows });

    await c.clickSel('[data-layer-row="A"]');
    await sleep(200);
    check('GAP2B-6 点击行选中 A',
      (await c.eval(`document.querySelector('[data-layer-row="A"]').getAttribute('data-selected')`)) === 'true');

    await c.clickSel('[data-layer-row="B"]', 2); // Ctrl 加选
    await sleep(200);
    check('GAP2B-7 Ctrl 点击行加选（两行都高亮）',
      (await c.eval(`document.querySelectorAll('[data-layer-row][data-selected="true"]').length`)) === 2);

    await c.clickSel('[data-layer-row="A"] [data-layer-move="up"]');
    await sleep(400);
    let order = (await c.getDoc()).slides[0].nodes.map((n) => n.id);
    check('GAP2B-8 上移 A → nodes 顺序从 A,B,T 变 B,A,T',
      JSON.stringify(order) === JSON.stringify(['B', 'A', 'T']), { order });

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    order = (await c.getDoc()).slides[0].nodes.map((n) => n.id);
    check('GAP2B-9 Ctrl+Z 一步回退层级（回到 A,B,T）',
      JSON.stringify(order) === JSON.stringify(['A', 'B', 'T']), { order });
  });

  // ── P3 批量样式 ────────────────────────────────────────────────────────────
  await suite('GAP2B-P3 批量样式', async () => {
    await c.loadDoc(docOf([
      textNode('TA', 100, 100, 300, 80, '批量文本A', 24),
      textNode('TB', 500, 100, 300, 80, '批量文本B', 24),
      shape('SP', 100, 300, 200, 100, '@accent'),
    ]));
    await sleep(200);

    const pa = await centerOf(c, 'TA');
    await c.clickAt(pa.x, pa.y);
    const pb = await centerOf(c, 'TB');
    await c.clickAt(pb.x, pb.y, 8); // Shift 多选
    await sleep(250);

    const batch = await c.eval(`({
      section: !!document.querySelector('[data-batch-section]'),
      color: !!document.querySelector('[data-batch-color]'),
      size: !!document.querySelector('[data-batch-size]'),
      fill: !!document.querySelector('[data-batch-fill]'),
    })`);
    check('GAP2B-10 多选 ≥2 → 批量样式区出现 color/size/fill 三个控件',
      batch.section && batch.color && batch.size && batch.fill, batch);

    // 原生 setter + input 事件改草稿，再失焦提交（一次提交 = 一步撤销）
    await c.eval(`(() => {
      const el = document.querySelector('[data-batch-size]');
      el.focus(); // 必须先聚焦，否则 blur() 不派发事件、草稿不提交
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, '36');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(120);
    await c.eval('document.querySelector("[data-batch-size]").blur()');
    await sleep(400);

    let doc = await c.getDoc();
    let a = nodeOf(doc, 'TA');
    let b = nodeOf(doc, 'TB');
    const sp = nodeOf(doc, 'SP');
    check('GAP2B-11 批量字号 → 两个 text 的 size 都变 36',
      a.style.size === 36 && b.style.size === 36, { a: a.style.size, b: b.style.size });
    check('GAP2B-12 只改兼容类型：shape 节点未被误写 fontSize',
      sp.type === 'shape' && sp.fontSize === undefined && sp.fill === '@accent', sp);

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    doc = await c.getDoc();
    a = nodeOf(doc, 'TA');
    b = nodeOf(doc, 'TB');
    check('GAP2B-13 一次 Ctrl+Z 把两个字号一起退回 24（一步撤销）',
      a.style.size === 24 && b.style.size === 24, { a: a.style.size, b: b.style.size });
  });

  // ── P4 主题切换 ────────────────────────────────────────────────────────────
  await suite('GAP2B-P4 主题切换', async () => {
    await c.loadDoc(docOf([
      shape('SH', 100, 100, 300, 200, '@accent'),
      textNode('TX', 500, 100, 300, 80, '主题文本'),
    ]));
    await sleep(250);

    const presets = await c.eval(`Array.from(document.querySelectorAll('[data-theme-preset]')).map((el) => el.getAttribute('data-theme-preset'))`);
    check('GAP2B-14 主题色板旁出现 8 套预设（default/warm/teal/mono/indigo/rose/forest/amber）',
      JSON.stringify(presets) === JSON.stringify(['default', 'warm', 'teal', 'mono', 'indigo', 'rose', 'forest', 'amber']), { presets });

    const shapeColor = () => c.eval(`(() => {
      const el = document.querySelector('[data-node-id="SH"] [data-shape]');
      return el ? getComputedStyle(el).backgroundColor : null;
    })()`);
    const beforeColor = await shapeColor();
    const beforeAccent = (await c.getDoc()).theme.colors.accent;

    await c.clickSel('[data-theme-preset="warm"]');
    await sleep(400);
    let doc = await c.getDoc();
    const afterColor = await shapeColor();
    check('GAP2B-15 点暖橙预设 → doc.theme.colors.accent 改变',
      doc.theme.colors.accent === '#d9622b' && doc.theme.colors.accent !== beforeAccent,
      { before: beforeAccent, after: doc.theme.colors.accent });
    check('GAP2B-16 NodeView 用 @accent 的形状颜色跟着变（像素级跟色）',
      afterColor !== beforeColor && /^rgb\(/.test(afterColor), { beforeColor, afterColor });

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    doc = await c.getDoc();
    const undoneColor = await shapeColor();
    check('GAP2B-17 Ctrl+Z 一步回退主题，@accent 形状颜色也回到原位',
      doc.theme.colors.accent === beforeAccent && undoneColor === beforeColor,
      { accent: doc.theme.colors.accent, color: undoneColor });
  });
}
