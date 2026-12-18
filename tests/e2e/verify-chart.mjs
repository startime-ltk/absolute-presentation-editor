/**
 * tests/e2e/verify-chart.mjs — GAP1B 自绘图表断言
 *
 * 覆盖：插入 bar → Inspector 改类型 / 数据 → 导出 HTML 与 NodeView 同构 →
 * 空数据 / 单值容错 → 撤销重做。由 groups.mjs 在末尾调用，共用 CDP client。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, nodeOf } from './fixtures.mjs';

const CHART_BOX = { x: 100, y: 100, w: 480, h: 300 };

const chartNode = (id, chart = 'bar', data = [
  { label: 'A', value: 30 },
  { label: 'B', value: 50 },
  { label: 'C', value: 20 },
], showValues = false) => ({
  id,
  type: 'chart',
  box: { ...CHART_BOX },
  chart,
  data: data.map((d) => ({ label: d.label, value: d.value })),
  color: '@accent',
  showValues,
  fontSize: 12,
});

/**
 * style 字符串 → 排序后的键值对象。
 * 注意 React 会把 #rrggbb 归一化成 rgb(r,g,b)，并把浮点像素裁到 ~6 位有效数字，
 * 而导出器按 JS 原值写字符串；两条路径渲染结果相同，但字符串不逐字相同。
 * 所以这里只做「同键 + 语义等值」比较（颜色统一成 rgb，数字容差 0.01px）。
 */
const normalizeStyleValue = (v) => {
  const s = String(v).trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const n = hex[1];
    return `rgb(${parseInt(n.slice(0, 2), 16)}, ${parseInt(n.slice(2, 4), 16)}, ${parseInt(n.slice(4, 6), 16)})`;
  }
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(s);
  if (m) return `${Math.round(Number(m[1]) * 100) / 100}px`;
  return s;
};

const styleObj = (s) => {
  const out = {};
  for (const decl of String(s ?? '').split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    out[decl.slice(0, i).trim()] = normalizeStyleValue(decl.slice(i + 1));
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
};

const chartState = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const roles = (r) => Array.from(el.querySelectorAll('[data-chart-role="' + r + '"]'));
  const bars = roles('bar');
  return {
    root: el.getAttribute('data-node-type'),
    bars: bars.length,
    pie: roles('pie').length,
    points: roles('line-point').length,
    segments: roles('line-segment').length,
    legends: roles('legend-label').length,
    empty: roles('empty').length,
    barHeights: bars.map((b) => parseFloat(b.style.height)),
    firstBarStyle: bars.length ? bars[0].getAttribute('style') : null,
  };
})()`);

export async function runChart(c) {
  await suite('GAP1B 图表', async () => {
    // ── 1. 插入 bar → NodeView 出来 ────────────────────────────────────────
    await c.loadDoc(docOf([]));
    await sleep(300);
    await c.clickSel('[data-insert-chart="true"]');
    await sleep(500);
    let doc = await c.getDoc();
    let node = nodeOf(doc, doc.slides[0].nodes[0].id);
    check('GAP1B-1 插入按钮生成 chart 节点（bar + 3 条示例数据）',
      doc.slides[0].nodes.length === 1 && node.type === 'chart' && node.chart === 'bar' && node.data.length === 3,
      node && { type: node.type, chart: node.chart, n: node.data.length });
    let state = await chartState(c, node.id);
    check('GAP1B-2 NodeView 渲染出 chart 根元素 + 3 根柱子',
      state && state.root === 'chart' && state.bars === 3, state && { root: state.root, bars: state.bars });

    // ── 2. 撤销 / 重做 ─────────────────────────────────────────────────────
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(500);
    check('GAP1B-3 Ctrl+Z 一步撤销插入（图表消失）',
      (await c.eval('document.querySelectorAll(".canvas-page [data-node-type=chart]").length')) === 0);
    await c.ctrlShiftZ();
    await sleep(500);
    check('GAP1B-4 Ctrl+Shift+Z 重做（图表回来）',
      (await c.eval('document.querySelectorAll(".canvas-page [data-node-type=chart]").length')) === 1);

    // ── 3. Inspector 改类型 bar → pie ──────────────────────────────────────
    let center = await c.eval(`(() => {
      const el = document.querySelector('[data-node-type="chart"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await c.clickAt(center.x, center.y);
    await sleep(300);
    check('GAP1B-5 选中图表后 Inspector 出现三种类型按钮',
      (await c.eval('document.querySelectorAll("[data-chart-type]").length')) === 3);
    await c.clickSel('[data-chart-type="pie"]');
    await sleep(600);
    doc = await c.getDoc();
    node = nodeOf(doc, doc.slides[0].nodes[0].id);
    state = await chartState(c, node.id);
    check('GAP1B-6 类型改 pie → 文档更新 + DOM 换成饼图/图例',
      node.chart === 'pie' && state.pie === 1 && state.legends === 3 && state.bars === 0,
      { chart: node.chart, pie: state.pie, legends: state.legends, bars: state.bars });

    // ── 4. 数据：柱数量 / 高度随数值变 ─────────────────────────────────────
    await c.loadDoc(docOf([chartNode('CH', 'bar', [
      { label: 'A', value: 10 },
      { label: 'B', value: 90 },
    ])]));
    await sleep(400);
    state = await chartState(c, 'CH');
    check('GAP1B-7 两条数据 → 两根柱子', state && state.bars === 2, state && { bars: state.bars });
    check('GAP1B-8 柱高按 value 比例（90 约为 10 的 9 倍）',
      state && state.barHeights.length === 2 && state.barHeights[1] > state.barHeights[0] * 8,
      state && state.barHeights);

    // 通过 textarea 改数据（原生 setter + input 事件，React 可控组件认这套）
    center = await c.eval(`(() => {
      const el = document.querySelector('[data-node-id="CH"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await c.clickAt(center.x, center.y);
    await sleep(250);
    await c.eval(`(() => {
      const el = document.querySelector('[data-chart-data]');
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, 'X,20\\nY,40\\nZ,60');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(600);
    doc = await c.getDoc();
    node = nodeOf(doc, 'CH');
    state = await chartState(c, 'CH');
    check('GAP1B-9 textarea 改数据 → 文档 data 变 3 条 + DOM 变 3 根柱',
      node.data.length === 3 && state.bars === 3 && node.data[2].value === 60,
      { data: node.data, bars: state.bars });

    // ── 5. 空数据 / 单值容错 ────────────────────────────────────────────────
    await c.loadDoc(docOf([chartNode('CE', 'bar', [])]));
    await sleep(350);
    state = await chartState(c, 'CE');
    check('GAP1B-10 空数据 → 无数据占位，不崩', state && state.empty === 1 && state.bars === 0, state);

    await c.loadDoc(docOf([chartNode('CS', 'line', [{ label: '单值', value: 5 }])]));
    await sleep(350);
    state = await chartState(c, 'CS');
    check('GAP1B-11 单值折线 → 1 个点、0 条线段，不崩',
      state && state.points === 1 && state.segments === 0, state);

    // ── 6. 导出 HTML 与 NodeView 同构 ───────────────────────────────────────
    await c.loadDoc(docOf([chartNode('CX', 'bar', [
      { label: 'A', value: 30 },
      { label: 'B', value: 50 },
      { label: 'C', value: 20 },
    ])]));
    await sleep(350);
    const domBefore = await chartState(c, 'CX');
    const html = await c.exportHtml('[data-export="true"]');
    const m = /<div data-chart-role="bar" style="([^"]*)"/.exec(html);
    check('GAP1B-12 导出 HTML 含 data-node-type="chart" + 同结构 bar 元素',
      typeof html === 'string' && html.includes('data-node-type="chart"') && html.includes('data-chart-role="bar"'),
      { len: html.length, hasRoot: html.includes('data-node-type="chart"') });
    check('GAP1B-13 导出柱子的 inline style 与 NodeView 逐条一致（逐像素一致性）',
      !!m && JSON.stringify(styleObj(m[1])) === JSON.stringify(styleObj(domBefore.firstBarStyle)),
      { html: m && styleObj(m[1]), dom: styleObj(domBefore.firstBarStyle) });

    // ── 7. 图表撤销仍可用（导出是只读，不改撤销栈）─────────────────────────
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(500);
    check('GAP1B-14 导出是只读操作（Ctrl+Z 不会凭空多出一步，图表仍在）',
      (await c.eval('document.querySelectorAll(".canvas-page [data-node-type=chart]").length')) === 1);
  });
}
