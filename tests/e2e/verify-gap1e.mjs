/**
 * tests/e2e/verify-gap1e.mjs — GAP1E 版式模板（母版轻量替代）断言
 *
 * 覆盖：
 * - 顶栏「版式 ▾」按钮 data-layout-trigger → 面板 4 个 data-layout 选项
 * - 4 套版式各自点击 → 当前页 nodes 被替换（旧节点消失）+ 对应标题文案出现
 * - cover 48px 居中大标题 / 24px 副标题 / 装饰线；two-col 左右两栏；end「谢谢」大字
 * - Ctrl+Z 一步回退 / Ctrl+Shift+Z 重做；连续套两套版式再撤销回到上一版式
 * - 导出 HTML 含版式内容
 * - 换页尺寸 1600×900 时坐标按比例放大
 * - 回归：新增「版式」按钮后 [data-ape-present] 仍在 1440 视口内
 *
 * 由 groups.mjs 在 runGap1D 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOf, textNode, near } from './fixtures.mjs';

const LAYOUTS = ['cover', 'title-content', 'two-col', 'end', 'three-col', 'section'];
const T = {
  coverTitle: '在此输入标题',
  coverSubtitle: '副标题：一句话说明这份材料要讲什么',
  content: '在此输入内容',
  left: '左栏内容',
  right: '右栏内容',
  thanks: '谢谢',
  thanksSub: '感谢观看',
};

const textOf = (n) => (n && n.runs ? n.runs.map((r) => r.t).join('') : '');
const textsOf = (nodes) => nodes.filter((n) => n.type === 'text').map(textOf);

/** 打开版式面板并点一个 data-layout 选项。 */
async function pickLayout(c, id) {
  await c.clickSel('[data-layout-trigger="true"]');
  await sleep(200);
  await c.clickSel(`[data-layout="${id}"]`);
  await sleep(650);
}

export async function runGap1E(c) {
  // ── P1 入口 / 视口 / 面板 ────────────────────────────────────────────────
  await suite('GAP1E-P1 版式入口 / 视口', async () => {
    await c.loadDoc(docOf([]));
    await sleep(300);

    const vp = await c.eval(`(() => {
      const btn = document.querySelector('[data-layout-trigger="true"]');
      const el = document.querySelector('[data-ape-present="true"]');
      const bar = document.querySelector('.ape-topbar');
      return {
        hasBtn: !!btn,
        left: el ? Math.round(el.getBoundingClientRect().left) : null,
        right: el ? Math.round(el.getBoundingClientRect().right) : null,
        bottom: el ? Math.round(el.getBoundingClientRect().bottom) : null,
        vw: window.innerWidth, vh: window.innerHeight,
        scrollW: bar ? bar.scrollWidth : null, clientW: bar ? bar.clientWidth : null,
      };
    })()`);
    check('GAP1E-P1-1 顶栏有 data-layout-trigger 按钮', !!vp && vp.hasBtn, vp);
    check(
      'GAP1E-P1-2 回归：新增「版式」按钮后 [data-ape-present] 仍在 1440 视口内（right <= 1440）',
      !!vp && vp.left >= 0 && vp.right <= 1440 && vp.right <= vp.vw && vp.bottom <= vp.vh && vp.scrollW <= vp.clientW,
      vp,
    );

    await c.clickSel('[data-layout-trigger="true"]');
    await sleep(250);
    const panel = await c.eval(`({
      open: !!document.querySelector('[data-layout-panel="true"]'),
      opts: Array.from(document.querySelectorAll('[data-layout-panel] [data-layout]')).map((el) => el.getAttribute('data-layout')),
    })`);
    check(
      'GAP1E-P1-3 点 data-layout-trigger → 面板打开，含 cover / title-content / two-col / end 4 个 data-layout 选项',
      panel.open && JSON.stringify(panel.opts) === JSON.stringify(LAYOUTS),
      panel,
    );

    await c.clickSel('[data-layout="cover"]');
    await sleep(650);
    const doc1 = await c.getDoc();
    const ns1 = doc1.slides[0].nodes;
    check(
      'GAP1E-P1-4 点 data-layout=cover → 当前页 nodes 换掉（2 文本 + 1 形状）',
      ns1.length === 3 && ns1.filter((n) => n.type === 'text').length === 2 && ns1.some((n) => n.type === 'shape'),
      { n: ns1.length, types: ns1.map((n) => n.type) },
    );
    check(
      'GAP1E-P1-5 cover 文案出现（标题 + 副标题）',
      textsOf(ns1).includes(T.coverTitle) && textsOf(ns1).some((t) => t.includes('副标题')),
      textsOf(ns1),
    );
    check(
      'GAP1E-P1-6 点完选项后面板自动关闭',
      (await c.eval(`!!document.querySelector('[data-layout-panel]')`)) === false,
    );
  });

  // ── P2 4 套版式：替换 + 文案 + 结构 ──────────────────────────────────────
  await suite('GAP1E-P2 4 套版式替换 + 文案', async () => {
    // cover
    await c.loadDoc(docOf([textNode('OLD', 120, 120, 300, 80, '旧内容')]));
    await sleep(200);
    await pickLayout(c, 'cover');
    let d = await c.getDoc();
    let ns = d.slides[0].nodes;
    let ts = ns.filter((n) => n.type === 'text');
    const covTitle = ts.find((n) => textOf(n) === T.coverTitle);
    const covSub = ts.find((n) => textOf(n).includes('副标题'));
    const covRule = ns.find((n) => n.type === 'shape');
    check(
      'GAP1E-P2-1 cover：旧节点被换掉（OLD 不在了）+ 2 文本 1 形状',
      ns.length === 3 && !ns.some((n) => n.id === 'OLD') && ts.length === 2 && !!covRule,
      { n: ns.length, ids: ns.map((n) => n.id).slice(0, 4), text: textsOf(ns) },
    );
    check(
      'GAP1E-P2-2 cover：大标题 48px 居中 + 副标题 24px 居中 + @accent 装饰线',
      !!covTitle && covTitle.style.size === 48 && covTitle.style.align === 'center' &&
        !!covSub && covSub.style.size === 24 && covSub.style.align === 'center' &&
        !!covRule && covRule.fill === '@accent' && covRule.box.h <= 8,
      { title: covTitle && covTitle.style, sub: covSub && covSub.style, rule: covRule && covRule.box },
    );

    // title-content
    await c.loadDoc(docOf([textNode('OLD', 120, 120, 300, 80, '旧内容')]));
    await sleep(200);
    await pickLayout(c, 'title-content');
    d = await c.getDoc();
    ns = d.slides[0].nodes;
    ts = ns.filter((n) => n.type === 'text');
    const tcTitle = ts.find((n) => textOf(n) === T.coverTitle);
    const tcContent = ts.find((n) => textOf(n) === T.content);
    check(
      'GAP1E-P2-3 title-content：旧节点被换掉 + 标题与内容占位文本出现',
      ns.length === 3 && !ns.some((n) => n.id === 'OLD') && !!tcTitle && !!tcContent &&
        ts.length === 2 && ns.some((n) => n.type === 'shape'),
      textsOf(ns),
    );
    check(
      'GAP1E-P2-4 title-content：内容框在标题下方（y >= 标题底）',
      !!tcContent && !!tcTitle && tcContent.box.y >= tcTitle.box.y + tcTitle.box.h,
      tcContent && tcTitle ? { cy: tcContent.box.y, ty: tcTitle.box.y, th: tcTitle.box.h } : null,
    );

    // two-col
    await c.loadDoc(docOf([textNode('OLD', 120, 120, 300, 80, '旧内容')]));
    await sleep(200);
    await pickLayout(c, 'two-col');
    d = await c.getDoc();
    ns = d.slides[0].nodes;
    ts = ns.filter((n) => n.type === 'text');
    const colTitle = ts.find((n) => textOf(n) === T.coverTitle);
    const colLeft = ts.find((n) => textOf(n) === T.left);
    const colRight = ts.find((n) => textOf(n) === T.right);
    check(
      'GAP1E-P2-5 two-col：旧节点被换掉 + 标题/左栏/右栏 3 文本出现',
      ns.length === 4 && !ns.some((n) => n.id === 'OLD') && !!colTitle && !!colLeft && !!colRight && ts.length === 3,
      textsOf(ns),
    );
    check(
      'GAP1E-P2-6 two-col：左栏在左、右栏在右（x 左 < x 右，两栏同宽）',
      !!colLeft && !!colRight && colLeft.box.x < colRight.box.x && near(colLeft.box.w, colRight.box.w, 1),
      colLeft && colRight ? { lx: colLeft.box.x, rx: colRight.box.x, lw: colLeft.box.w, rw: colRight.box.w } : null,
    );

    // end
    await c.loadDoc(docOf([textNode('OLD', 120, 120, 300, 80, '旧内容')]));
    await sleep(200);
    await pickLayout(c, 'end');
    d = await c.getDoc();
    ns = d.slides[0].nodes;
    ts = ns.filter((n) => n.type === 'text');
    const thanks = ts.find((n) => textOf(n) === T.thanks);
    const thanksSub = ts.find((n) => textOf(n) === T.thanksSub);
    check(
      'GAP1E-P2-7 end：旧节点被换掉 + 「谢谢」大字出现',
      ns.length === 3 && !ns.some((n) => n.id === 'OLD') && !!thanks && ts.length === 2,
      textsOf(ns),
    );
    check(
      'GAP1E-P2-8 end：「谢谢」字号 >= 48 且居中（box 中心在页中线）+ 副文案 感谢观看',
      !!thanks && thanks.style.size >= 48 && thanks.style.align === 'center' &&
        Math.abs(thanks.box.x + thanks.box.w / 2 - 640) <= 2 && !!thanksSub,
      thanks ? { size: thanks.style.size, align: thanks.style.align, cx: thanks.box.x + thanks.box.w / 2 } : null,
    );
  });

  // ── P3 撤销 / 重做 ────────────────────────────────────────────────────────
  await suite('GAP1E-P3 撤销 / 重做', async () => {
    await c.loadDoc(docOf([textNode('KEEP', 120, 120, 320, 80, '原始内容')]));
    await sleep(200);
    await pickLayout(c, 'cover');
    const after = await c.getDoc();
    check(
      'GAP1E-P3-1 套用后原节点 KEEP 消失（被版式节点整页替换）',
      !after.slides[0].nodes.some((n) => n.id === 'KEEP') && after.slides[0].nodes.length === 3,
      after.slides[0].nodes.map((n) => n.id),
    );

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(700);
    const undone = await c.getDoc();
    const un = undone.slides[0].nodes;
    check(
      'GAP1E-P3-2 一次 Ctrl+Z 一步回退：原节点 KEEP 回来、版式文本消失',
      un.length === 1 && un[0].id === 'KEEP' && textOf(un[0]) === '原始内容',
      { ids: un.map((n) => n.id), text: textsOf(un) },
    );
    await c.ctrlShiftZ();
    await sleep(700);
    const redone = await c.getDoc();
    check(
      'GAP1E-P3-3 Ctrl+Shift+Z 重做：版式节点回来（「谢谢」不适用 → cover 标题出现）',
      textsOf(redone.slides[0].nodes).includes(T.coverTitle) && redone.slides[0].nodes.length === 3,
      textsOf(redone.slides[0].nodes),
    );

    // 连续套两套版式 → 一次 Ctrl+Z 回到上一版式
    await c.loadDoc(docOf([]));
    await sleep(200);
    await pickLayout(c, 'cover');
    const coverDoc = await c.getDoc();
    await pickLayout(c, 'two-col');
    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(700);
    const back = await c.getDoc();
    check(
      'GAP1E-P3-4 连续套两套版式后一次 Ctrl+Z 回到上一版式（cover，不是清空）',
      JSON.stringify(textsOf(back.slides[0].nodes)) === JSON.stringify(textsOf(coverDoc.slides[0].nodes)) &&
        back.slides[0].nodes.length === 3,
      textsOf(back.slides[0].nodes),
    );
    await c.ctrlZ();
    await sleep(700);
    check(
      'GAP1E-P3-5 再 Ctrl+Z 回到空页（0 节点）',
      (await c.getDoc()).slides[0].nodes.length === 0,
    );
  });

  // ── P4 导出 HTML 含版式内容 ───────────────────────────────────────────────
  await suite('GAP1E-P4 导出 HTML 含版式内容', async () => {
    await c.loadDoc(docOf([]));
    await sleep(200);
    await pickLayout(c, 'cover');
    const html = await c.exportHtml('[data-export="true"]');
    check(
      'GAP1E-P4-1 导出 HTML 含 cover 标题 + 副标题',
      html.includes(T.coverTitle) && html.includes(T.coverSubtitle),
      null,
    );
    check(
      'GAP1E-P4-2 导出 HTML 的 cover 标题带 48px 字号 + 居中样式',
      html.includes('font-size:48px') && html.includes('text-align:center'),
      null,
    );

    await c.loadDoc(docOf([]));
    await sleep(200);
    await pickLayout(c, 'end');
    const html2 = await c.exportHtml('[data-export="true"]');
    check('GAP1E-P4-3 导出 HTML 含 end「谢谢」+ 感谢观看', html2.includes(T.thanks) && html2.includes(T.thanksSub), null);

    await c.loadDoc(docOf([]));
    await sleep(200);
    await pickLayout(c, 'two-col');
    const html3 = await c.exportHtml('[data-export="true"]');
    check('GAP1E-P4-4 导出 HTML 含 two-col 左栏 + 右栏文本', html3.includes(T.left) && html3.includes(T.right), null);
  });

  // ── P5 换页尺寸按比例 ─────────────────────────────────────────────────────
  await suite('GAP1E-P5 换页尺寸按比例', async () => {
    await c.loadDoc(docOf([]));
    await sleep(200);
    await pickLayout(c, 'cover');
    const d1280 = await c.getDoc();
    const t1280 = d1280.slides[0].nodes.find((n) => n.type === 'text' && textOf(n) === T.coverTitle);

    const big = docOf([]);
    big.page = { w: 1600, h: 900 };
    await c.loadDoc(big);
    await sleep(200);
    await pickLayout(c, 'cover');
    const d1600 = await c.getDoc();
    const ns1600 = d1600.slides[0].nodes;
    const t1600 = ns1600.find((n) => n.type === 'text' && textOf(n) === T.coverTitle);
    check(
      'GAP1E-P5-1 1600×900 的 cover 标题 box 按比例放大（w 1024 → 1280，x 128 → 160）',
      !!t1280 && !!t1600 && near(t1280.box.w, 1024, 1) && near(t1600.box.w, 1280, 1) && near(t1600.box.x, 160, 1),
      { w1280: t1280 && t1280.box.w, w1600: t1600 && t1600.box.w, x1600: t1600 && t1600.box.x },
    );
    check(
      'GAP1E-P5-2 1600×900 上版式全部节点 box 都在 page 内（不溢出）',
      ns1600.every((n) => n.box.x >= 0 && n.box.y >= 0 && n.box.x + n.box.w <= 1600 && n.box.y + n.box.h <= 900),
      ns1600.map((n) => n.box),
    );
    check('GAP1E-P5-3 换页尺寸后结构不变（仍是 3 节点：2 文本 + 1 形状）', ns1600.length === 3, ns1600.length);
  });
}
