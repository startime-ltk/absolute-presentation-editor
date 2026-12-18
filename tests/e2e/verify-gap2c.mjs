/**
 * tests/e2e/verify-gap2c.mjs — GAP2C 字数统计 + 幻灯片节 断言
 *
 * 覆盖：
 * - P1 字数统计：footer [data-word-count] 存在；文本 = 「字数 N（本页 M）」；
 *   TextNode runs + TableNode cells 的非空白字符数；切页 / 改文本后实时变化；Ctrl+Z / Ctrl+Shift+Z。
 * - P2 幻灯片节：Inspector 页面态 data-slide-section 输入框（受控）；设节名 → 缩略图上方
 *   data-section-header="<name>"；清空 → 消失；撤销 / 重做；相邻同 section 只在组首显示；
 *   隔断后同名重新起节；serialize 非空 section 归一保留、空串不写。
 *
 * 由 groups.mjs 在 runGap1E 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOfSlides, slide, textNode, tableNode, centerOfNode, editorState } from './fixtures.mjs';

/** 与 App.tsx 字数统计同口径：去掉空白后的字符数（中文逐字计）。 */
const NON_WS = (s) => String(s).replace(/\s/g, '').length;

const slideCharCount = (sl) =>
  sl.nodes.reduce((sum, n) => {
    if (n.type === 'text') return sum + NON_WS(n.runs.map((r) => r.t).join(''));
    if (n.type === 'table') return sum + n.cells.reduce((a, c) => a + NON_WS(c.t), 0);
    return sum;
  }, 0);

const docCharCount = (doc) => doc.slides.reduce((sum, sl) => sum + slideCharCount(sl), 0);

/** React 可控 input：走原生 value setter + input 事件（同 verify-gap1d 的写法）。 */
const setInputValue = (c, selector, value) =>
  c.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);

const readWordCount = (c) =>
  c.eval(`(() => {
    const el = document.querySelector('.ape-status [data-word-count]');
    return el ? (el.textContent || '').trim() : null;
  })()`);

const parseWordCount = (text) => {
  const m = /字数\s*(\d+)（本页\s*(\d+)）/.exec(String(text ?? ''));
  return m ? { total: Number(m[1]), page: Number(m[2]) } : null;
};

/** 点第 index 个缩略图（data-thumb-index）切页。 */
const clickThumb = async (c, index) => {
  const p = await c.eval(`(() => {
    const el = document.querySelector('[data-thumb-index="${index}"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!p) throw new Error(`找不到缩略图 ${index}`);
  await c.clickAt(p.x, p.y);
  await sleep(300);
};

/** 所有 data-section-header：名字 / 文本 / 对应缩略图 index / 是否在缩略图上方。 */
const getHeaders = (c) =>
  c.eval(`(() => Array.from(document.querySelectorAll('[data-section-header]')).map((el) => {
    const sib = el.nextElementSibling;
    const frame = sib ? sib.querySelector('[data-thumb-index]') : null;
    const hr = el.getBoundingClientRect();
    const fr = frame ? frame.getBoundingClientRect() : null;
    return {
      name: el.getAttribute('data-section-header'),
      text: (el.textContent || '').trim(),
      thumbIndex: frame ? Number(frame.getAttribute('data-thumb-index')) : null,
      above: !!(fr && hr.bottom <= fr.top + 0.5),
    };
  }))()`);

const getSectionInput = (c) =>
  c.eval(`(() => {
    const el = document.querySelector('[data-slide-section]');
    return el ? { value: el.value, tag: el.tagName } : null;
  })()`);

/** P1 字数统计场景：第 1 页 19 字（WC1=5 + WC2=10 + 表格 4），第 2 页 5 字，总 24。 */
const wcDoc = () => {
  const table = tableNode('WCT', 80, 280, 360, 120);
  table.cells[0] = { t: 'x y' };
  table.cells[1] = { t: '数据' };
  return docOfSlides([
    slide('wc-s1', [
      { ...textNode('WC1', 80, 80, 400, 60, ''), runs: [{ t: '你 好' }, { t: 'ab c' }] },
      textNode('WC2', 80, 180, 400, 60, 'hello world'),
      table,
    ]),
    slide('wc-s2', [textNode('WC3', 80, 80, 400, 60, '第二页 文本')]),
  ]);
};

/** P2 节名输入场景：两页、都没有 section。 */
const secDoc = () =>
  docOfSlides([
    slide('sec-1', [textNode('ST1', 80, 80, 400, 60, '第一节')]),
    slide('sec-2', [textNode('ST2', 80, 80, 400, 60, '第二节')]),
  ]);

/** P2 相邻同 section 分组场景（6 页：甲甲 乙乙 无 甲）。 */
const groupedDoc = () =>
  docOfSlides([
    { ...slide('sg-1', [textNode('GT1', 80, 80, 300, 60, '一')]), section: '第一章' },
    { ...slide('sg-2', [textNode('GT2', 80, 80, 300, 60, '二')]), section: '第一章' },
    { ...slide('sg-3', [textNode('GT3', 80, 80, 300, 60, '三')]), section: '第二章' },
    { ...slide('sg-4', [textNode('GT4', 80, 80, 300, 60, '四')]), section: '第二章' },
    slide('sg-5', [textNode('GT5', 80, 80, 300, 60, '五')]),
    { ...slide('sg-6', [textNode('GT6', 80, 80, 300, 60, '六')]), section: '第一章' },
  ]);

export async function runGap2C(c) {
  // ── P1 字数统计 ────────────────────────────────────────────────────────────
  await suite('GAP2C-P1 字数统计', async () => {
    const d = wcDoc();
    const total0 = docCharCount(d);
    await c.loadDoc(d);
    await sleep(200);

    check(
      'GAP2C-P1-1 footer 有 data-word-count 元素',
      await c.eval(`!!document.querySelector('.ape-status [data-word-count]')`),
    );

    const t0 = await readWordCount(c);
    check('GAP2C-P1-2 初始文案 = 「字数 24（本页 19）」（TextNode runs + TableNode cells，非空白）', t0 === '字数 24（本页 19）', t0);

    const p0 = parseWordCount(t0);
    check(
      'GAP2C-P1-3 数值 = 全文档非空白字符总数 / 当前页非空白字符数（含中文逐字、空白不计）',
      !!p0 && p0.total === total0 && p0.page === slideCharCount(d.slides[0]) && total0 === 24 && slideCharCount(d.slides[0]) === 19,
      { p0, total0, page0: slideCharCount(d.slides[0]) },
    );

    await clickThumb(c, 1);
    const t1 = await readWordCount(c);
    check('GAP2C-P1-4 切到第 2 页 → 本页 5、总仍是 24', t1 === '字数 24（本页 5）', t1);

    await clickThumb(c, 0);
    check('GAP2C-P1-5 切回第 1 页 → 本页 19', (await readWordCount(c)) === '字数 24（本页 19）');

    const center = await centerOfNode(c, 'WC2');
    await c.dblclickAt(center.x, center.y);
    await sleep(250);
    const es = await editorState(c);
    check('GAP2C-P1-6 双击文本进入编辑态', es.text, es);

    await c.type('!');
    await c.type('!');
    await sleep(250);
    const t2 = await readWordCount(c);
    check('GAP2C-P1-7 改文本后字数实时变化：24→26、本页 19→21', t2 === '字数 26（本页 21）', t2);

    await c.esc();
    await sleep(200);
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(400);
    const t3 = await readWordCount(c);
    check('GAP2C-P1-8 Ctrl+Z 撤回文本修改 → 字数回到 24（本页 19）', t3 === '字数 24（本页 19）', t3);

    await c.ctrlShiftZ();
    await sleep(400);
    const t4 = await readWordCount(c);
    check('GAP2C-P1-9 Ctrl+Shift+Z 重做 → 字数回到 26（本页 21）', t4 === '字数 26（本页 21）', t4);
  });

  // ── P2 节名输入框 + data-section-header 显隐 / 撤销 ────────────────────────
  await suite('GAP2C-P2 节名输入框 / 节标题', async () => {
    await c.loadDoc(secDoc());
    await sleep(200);

    const inp0 = await getSectionInput(c);
    check('GAP2C-P2-1 Inspector 页面态（无选中）有 data-slide-section 输入框，初始值空', !!inp0 && inp0.value === '', inp0);
    check('GAP2C-P2-2 初始无 section → 缩略图区没有 data-section-header', (await getHeaders(c)).length === 0);

    await setInputValue(c, '[data-slide-section]', '第一章');
    await sleep(500);
    const sd1 = await c.getDoc();
    check('GAP2C-P2-3 输入节名 → Slide.section 落盘 = 第一章', sd1.slides[0].section === '第一章', sd1.slides[0].section);

    let hs = await getHeaders(c);
    check(
      'GAP2C-P2-4 输入节名 → 该页缩略图上方出现 data-section-header="第一章"',
      hs.length === 1 && hs[0].name === '第一章' && hs[0].text === '第一章' && hs[0].thumbIndex === 0 && hs[0].above === true,
      hs,
    );
    check('GAP2C-P2-5 受控：输入框值 = 第一章', (await getSectionInput(c)).value === '第一章');

    await setInputValue(c, '[data-slide-section]', '');
    await sleep(500);
    const sd2 = await c.getDoc();
    check('GAP2C-P2-6 清空输入 → slide.section 属性消失（空字符串 = 无节）', sd2.slides[0].section === undefined, sd2.slides[0].section);
    check('GAP2C-P2-7 清空 → data-section-header 消失', (await getHeaders(c)).length === 0);

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(500);
    check(
      'GAP2C-P2-8 Ctrl+Z → 回到清空前（section=第一章、header 回来）',
      (await c.getDoc()).slides[0].section === '第一章' && (await getHeaders(c)).length === 1,
    );
    await c.ctrlZ();
    await sleep(500);
    check(
      'GAP2C-P2-9 再 Ctrl+Z → 回到设置前（无 section、无 header）',
      (await c.getDoc()).slides[0].section === undefined && (await getHeaders(c)).length === 0,
    );
    await c.ctrlShiftZ();
    await sleep(500);
    check('GAP2C-P2-10 Ctrl+Shift+Z 重做 → 第一章 回来', (await c.getDoc()).slides[0].section === '第一章' && (await getHeaders(c)).length === 1);
  });

  // ── P2 相邻同 section 只在组首显示（含隔断后同名重新起节）────────────────
  await suite('GAP2C-P2 相邻同 section 只在首张显示', async () => {
    await c.loadDoc(groupedDoc());
    await sleep(200);

    const hs = await getHeaders(c);
    check(
      'GAP2C-P2-11 6 页（甲甲/乙乙/无/甲）→ 3 条 header，只在组首 index [0,2,5]',
      JSON.stringify(hs.map((h) => h.thumbIndex)) === JSON.stringify([0, 2, 5]),
      hs.map((h) => h.thumbIndex),
    );
    check(
      'GAP2C-P2-12 header 文本/属性 = 组名 -> 第一章/第二章/第一章',
      JSON.stringify(hs.map((h) => h.name)) === JSON.stringify(['第一章', '第二章', '第一章']) &&
        hs.every((h) => h.text === h.name),
      hs.map((h) => h.name),
    );
    check('GAP2C-P2-13 三条 header 都在对应缩略图上方（rect.bottom <= frame.top）', hs.every((h) => h.above === true), hs.map((h) => ({ i: h.thumbIndex, above: h.above })));
    check('GAP2C-P2-14 同节后续页不重复：6 页只有 3 条 header（不是 6 条）', hs.length === 3 && hs.length < 6, hs.length);

    await clickThumb(c, 1);
    check('GAP2C-P2-15 切到第 2 页（同节后续）→ 输入框仍显示 第一章', (await getSectionInput(c)).value === '第一章');
    await clickThumb(c, 2);
    check('GAP2C-P2-16 切到第 3 页（新节）→ 输入框显示 第二章', (await getSectionInput(c)).value === '第二章');

    // 在组内改节名：第二页改成 第九章 → 第 1 页独自成为第一章（1条），第 2 页起 第九章（新 header），
    // 原第 3 页起 第二章 不受影响。
    await clickThumb(c, 1);
    await setInputValue(c, '[data-slide-section]', '第九章');
    await sleep(500);
    const hs2 = await getHeaders(c);
    check(
      'GAP2C-P2-17 组内改节名后 header 随相邻关系重算（index [0,1,2,5]：第一章/第九章/第二章/第一章）',
      JSON.stringify(hs2.map((h) => h.thumbIndex)) === JSON.stringify([0, 1, 2, 5]) &&
        JSON.stringify(hs2.map((h) => h.name)) === JSON.stringify(['第一章', '第九章', '第二章', '第一章']),
      hs2.map((h) => `${h.thumbIndex}:${h.name}`),
    );
  });

  // ── P2 serialize 归一：非空 section 保留，空串不写 ────────────────────────
  await suite('GAP2C-P2 serialize 归一', async () => {
    await c.loadDoc(docOfSlides([{ ...slide('es-1', [textNode('ET1', 80, 80, 300, 60, '空节')]), section: '' }]));
    await sleep(200);
    check('GAP2C-P2-18 serialize：section 空字符串归一后不写 → 无 header', (await getHeaders(c)).length === 0);
    check('GAP2C-P2-19 serialize：空串文档的 data-slide-section 输入框值为空', (await getSectionInput(c)).value === '');

    await c.loadDoc(groupedDoc());
    await sleep(200);
    check('GAP2C-P2-20 serialize：带 section 的文档重载后仍生效（归一保留）→ header 仍在', (await getHeaders(c)).length === 3);

    await c.loadDoc(secDoc());
    await sleep(200);
    await setInputValue(c, '[data-slide-section]', '第一章');
    await sleep(500);
    const saved = await c.getDoc();
    check('GAP2C-P2-21 serialize：set slide.section 后落盘 JSON 含 section（toJSON 保留非空 section）', saved.slides[0].section === '第一章', saved.slides[0].section);
  });
}
