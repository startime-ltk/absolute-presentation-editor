/**
 * tests/e2e/verify-gap1d.mjs — GAP1D 音视频节点（video / audio）断言
 *
 * 覆盖：
 * - 顶栏「媒体」按钮 data-insert-media → 面板 data-media-kind=video|audio → 插入占位节点
 * - 空 src 占位框（虚线 + 「未选择媒体」）不崩
 * - Inspector MediaSection：data-media-src 改 src → DOM <video>/<audio> src 跟着变
 * - autoplay / loop / controls 开关、poster、视频/音频切换
 * - 导出 HTML 含 <video / <audio（与 NodeView 同一套 props 映射）
 * - serialize 归一容错（media 枚举 / 字符串布尔）
 * - 撤销 / 重做
 * - 回归：新增「媒体」按钮后 [data-ape-present] 仍在 1440 视口内
 *
 * 由 groups.mjs 在 runGap1C 之后调用，共用 CDP client 与断言 runner。
 * 定位一律 data-*，不依赖按钮文案。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { centerOfNode, docOf, nodeOf } from './fixtures.mjs';

/** 媒体节点 fixture（box 640×360；audio 时只改 box 高）。 */
const mediaNode = (id, media = 'video', src = '', extra = {}) => ({
  id,
  type: 'media',
  box: { x: 100, y: 100, w: 640, h: 360 },
  media,
  src,
  ...extra,
});

/** React 可控 input：走原生 value setter + input 事件。 */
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

/** 媒体节点 DOM 现状（video 或 audio 或空占位）。 */
const mediaDom = (c, id) =>
  c.eval(`(() => {
    const root = document.querySelector('[data-node-id="${id}"]');
    if (!root) return null;
    const v = root.querySelector('video');
    const a = root.querySelector('audio');
    const e = v || a;
    const empty = root.querySelector('[data-media-empty]');
    if (!e) {
      return {
        tag: null,
        empty: !!empty,
        emptyText: empty ? (empty.textContent || '').trim() : null,
        emptyKind: empty ? empty.getAttribute('data-media-kind') : null,
        emptyBorder: empty ? empty.style.border || '' : '',
        emptyCount: root.querySelectorAll('[data-media-empty]').length,
      };
    }
    const cs = getComputedStyle(e);
    return {
      tag: e.tagName.toLowerCase(),
      src: e.getAttribute('src'),
      controls: e.controls,
      autoplay: e.autoplay,
      loop: e.loop,
      poster: e.getAttribute('poster'),
      objectFit: cs.objectFit,
      width: cs.width,
      height: cs.height,
      preload: e.getAttribute('preload'),
    };
  })()`);

export async function runGap1D(c) {
  // ── P1 插入 / 视口 / 占位 ────────────────────────────────────────────────
  await suite('GAP1D-P1 插入媒体节点', async () => {
    await c.loadDoc(docOf([]));
    await sleep(300);

    const vp = await c.eval(`(() => {
      const btn = document.querySelector('[data-insert-media="true"]');
      const el = document.querySelector('[data-ape-present="true"]');
      const bar = document.querySelector('.ape-topbar');
      return {
        hasBtn: !!btn,
        right: el ? Math.round(el.getBoundingClientRect().right) : null,
        left: el ? Math.round(el.getBoundingClientRect().left) : null,
        bottom: el ? Math.round(el.getBoundingClientRect().bottom) : null,
        vw: window.innerWidth, vh: window.innerHeight,
        scrollW: bar ? bar.scrollWidth : null, clientW: bar ? bar.clientWidth : null,
      };
    })()`);
    check('GAP1D-P1-1 顶栏有 data-insert-media 按钮', !!vp && vp.hasBtn, vp);
    check(
      'GAP1D-P1-2 回归：新增「媒体」按钮后 [data-ape-present] 仍在 1440 视口内（right <= 1440）',
      !!vp && vp.left >= 0 && vp.right <= 1440 && vp.right <= vp.vw && vp.bottom <= vp.vh,
      vp,
    );

    await c.clickSel('[data-insert-media="true"]');
    await sleep(250);
    const panel = await c.eval(`({
      open: !!document.querySelector('[data-media-panel="true"]'),
      kinds: Array.from(document.querySelectorAll('[data-media-panel] [data-media-kind]')).map((el) => el.getAttribute('data-media-kind')),
    })`);
    check(
      'GAP1D-P1-3 点 data-insert-media → 面板打开，含 video / audio 两个 data-media-kind 选项',
      panel.open && JSON.stringify(panel.kinds) === JSON.stringify(['video', 'audio']),
      panel,
    );

    await c.clickSel('[data-media-kind="video"]');
    await sleep(700);
    const doc1 = await c.getDoc();
    const node1 = doc1.slides[0].nodes[0];
    check(
      'GAP1D-P1-4 点 data-media-kind=video → 插入 media 节点（media=video，src 空）',
      doc1.slides[0].nodes.length === 1 && node1.type === 'media' && node1.media === 'video' && node1.src === '',
      node1 && { type: node1.type, media: node1.media, src: node1.src, box: node1.box },
    );
    check(
      'GAP1D-P1-5 插入的 video 占位框 16:9 默认 640×360',
      !!node1 && node1.box.w === 640 && node1.box.h === 360,
      node1 && node1.box,
    );

    const dom1 = await mediaDom(c, node1.id);
    check(
      'GAP1D-P1-6 空 src → 占位框「未选择媒体」+ 虚线边框，无 <video> 元素，不崩',
      !!dom1 && dom1.tag === null && dom1.empty === true && dom1.emptyText === '未选择媒体' &&
        dom1.emptyBorder.includes('dashed') && dom1.emptyKind === 'video',
      dom1,
    );

    const insp = await c.eval(`({
      section: !!document.querySelector('[data-media-section="true"]'),
      src: document.querySelectorAll('[data-media-src]').length,
      autoplay: document.querySelectorAll('[data-media-autoplay]').length,
      loop: document.querySelectorAll('[data-media-loop]').length,
      controls: document.querySelectorAll('[data-media-controls]').length,
    })`);
    check(
      'GAP1D-P1-7 插入后自动选中 → Inspector 出现 MediaSection（data-media-src / autoplay / loop / controls）',
      insp.section && insp.src === 1 && insp.autoplay === 1 && insp.loop === 1 && insp.controls === 1,
      insp,
    );

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(600);
    check(
      'GAP1D-P1-8 Ctrl+Z 一步撤销插入（节点回 0）',
      (await c.eval('document.querySelectorAll(".canvas-page [data-node-id]").length')) === 0,
    );
    await c.ctrlShiftZ();
    await sleep(600);
    check(
      'GAP1D-P1-9 Ctrl+Shift+Z 重做（media 节点回来）',
      (await c.eval('document.querySelectorAll(".canvas-page [data-node-type=media]").length')) === 1,
    );

    // audio 分支
    await c.loadDoc(docOf([]));
    await sleep(300);
    await c.clickSel('[data-insert-media="true"]');
    await sleep(200);
    await c.clickSel('[data-media-kind="audio"]');
    await sleep(700);
    const doc2 = await c.getDoc();
    const node2 = doc2.slides[0].nodes[0];
    check(
      'GAP1D-P1-10 点 data-media-kind=audio → 插入 media 节点（media=audio，box 高 72）',
      !!node2 && node2.type === 'media' && node2.media === 'audio' && node2.box.h === 72,
      node2 && { type: node2.type, media: node2.media, box: node2.box },
    );
    const dom2 = await mediaDom(c, node2.id);
    check(
      'GAP1D-P1-11 audio 空 src → data-media-empty 占位（data-media-kind=audio）',
      !!dom2 && dom2.tag === null && dom2.empty === true && dom2.emptyKind === 'audio',
      dom2,
    );
  });

  // ── P2 src + 属性 ────────────────────────────────────────────────────────
  await suite('GAP1D-P2 媒体 src / 属性', async () => {
    await c.loadDoc(docOf([mediaNode('MV', 'video', '')]));
    await sleep(300);
    const ct = await centerOfNode(c, 'MV');
    await c.clickAt(ct.x, ct.y);
    await sleep(250);

    check(
      'GAP1D-P2-1 选中媒体节点 → Inspector 有 data-media-src 输入框',
      (await c.eval('document.querySelectorAll("[data-media-src]").length')) === 1,
    );

    const SRC1 = 'data:video/mp4;base64,AAAA';
    await setInputValue(c, '[data-media-src]', SRC1);
    await sleep(700);
    let doc = await c.getDoc();
    let nd = nodeOf(doc, 'MV');
    check('GAP1D-P2-2 改 data-media-src → doc.src 变', nd.src === SRC1, { src: nd.src });
    let dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-3 改 src 后 NodeView 出现 <video> 且 src 相等',
      !!dom && dom.tag === 'video' && dom.src === SRC1,
      dom,
    );
    check(
      'GAP1D-P2-4 video 样式 object-fit: contain 填满 box + preload none',
      !!dom && dom.objectFit === 'contain' && dom.preload === 'none',
      dom && { objectFit: dom.objectFit, preload: dom.preload },
    );
    check('GAP1D-P2-5 video controls 默认 true', !!dom && dom.controls === true, dom && dom.controls);

    const SRC2 = 'data:video/mp4;base64,BBBB';
    await setInputValue(c, '[data-media-src]', SRC2);
    await sleep(700);
    dom = await mediaDom(c, 'MV');
    check('GAP1D-P2-6 再改一次 src → 元素 src 跟着变', !!dom && dom.src === SRC2, dom && dom.src);

    await c.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await c.ctrlZ();
    await sleep(600);
    doc = await c.getDoc();
    check('GAP1D-P2-7 Ctrl+Z 撤销 src 修改（回上一值）', nodeOf(doc, 'MV').src === SRC1, nodeOf(doc, 'MV').src);
    await c.ctrlShiftZ();
    await sleep(600);

    // 开关
    await c.clickSel('[data-media-autoplay]');
    await sleep(500);
    doc = await c.getDoc();
    dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-8 data-media-autoplay 开关 → doc.autoplay=true + DOM autoplay',
      nodeOf(doc, 'MV').autoplay === true && !!dom && dom.autoplay === true,
      { doc: nodeOf(doc, 'MV').autoplay, dom: dom && dom.autoplay },
    );
    await c.clickSel('[data-media-loop]');
    await sleep(500);
    doc = await c.getDoc();
    dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-9 data-media-loop 开关 → doc.loop=true + DOM loop',
      nodeOf(doc, 'MV').loop === true && !!dom && dom.loop === true,
      { doc: nodeOf(doc, 'MV').loop, dom: dom && dom.loop },
    );
    await c.clickSel('[data-media-controls]');
    await sleep(500);
    doc = await c.getDoc();
    dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-10 data-media-controls 开关 → controls=false + DOM controls=false',
      nodeOf(doc, 'MV').controls === false && !!dom && dom.controls === false,
      { doc: nodeOf(doc, 'MV').controls, dom: dom && dom.controls },
    );
    await c.clickSel('[data-media-controls]');
    await sleep(500);

    // poster（仅 video）
    const POSTER = 'data:image/png;base64,AAAA';
    await setInputValue(c, '[data-media-poster]', POSTER);
    await sleep(600);
    doc = await c.getDoc();
    dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-11 data-media-poster 输入 → doc.poster + video poster 属性',
      nodeOf(doc, 'MV').poster === POSTER && !!dom && dom.poster === POSTER,
      { doc: nodeOf(doc, 'MV').poster, dom: dom && dom.poster },
    );

    // 类型切 audio → <audio> 出现 <video> 消失
    await c.clickSel('[data-media-type="audio"]');
    await sleep(600);
    doc = await c.getDoc();
    dom = await mediaDom(c, 'MV');
    check(
      'GAP1D-P2-12 data-media-type=audio → media 变 audio，DOM 换成 <audio>（<video> 消失）',
      nodeOf(doc, 'MV').media === 'audio' && !!dom && dom.tag === 'audio',
      dom && { tag: dom.tag },
    );
    check(
      'GAP1D-P2-13 audio 宽度 100% / 高度按 box（style 100%）',
      !!dom && dom.width === '640px' && dom.height === '360px',
      dom && { width: dom.width, height: dom.height },
    );
    await c.clickSel('[data-media-type="video"]');
    await sleep(600);
    dom = await mediaDom(c, 'MV');
    check('GAP1D-P2-14 切回 video → DOM 回到 <video>', !!dom && dom.tag === 'video', dom && dom.tag);
  });

  // ── P3 导出 HTML ─────────────────────────────────────────────────────────
  await suite('GAP1D-P3 导出 HTML', async () => {
    await c.loadDoc(
      docOf([
        mediaNode('MV', 'video', 'data:video/mp4;base64,AAAA', {
          autoplay: true,
          loop: true,
          poster: 'data:image/png;base64,AAAA',
        }),
        mediaNode('MA', 'audio', 'data:audio/mpeg;base64,AAAA', { controls: false }),
        mediaNode('ME', 'video', ''),
      ]),
    );
    await sleep(300);
    const html = await c.exportHtml('[data-export="true"]');
    check('GAP1D-P3-1 导出 HTML 含 <video', typeof html === 'string' && html.includes('<video '), null);
    check('GAP1D-P3-2 导出 HTML 含 <audio', typeof html === 'string' && html.includes('<audio '), null);

    const vtag = /<video [^>]*>/i.exec(html)?.[0] ?? '';
    check(
      'GAP1D-P3-3 导出 video 属性齐全（src / controls / autoplay / loop / poster）',
      vtag.includes('src="data:video/mp4;base64,AAAA"') && vtag.includes('controls') &&
        vtag.includes('autoplay') && vtag.includes('loop') && vtag.includes('poster="data:image/png;base64,AAAA"'),
      vtag.slice(0, 240),
    );
    const atag = /<audio [^>]*>/i.exec(html)?.[0] ?? '';
    check(
      'GAP1D-P3-4 导出 audio 按 node.controls=false 不带 controls 属性',
      atag.includes('src="data:audio/mpeg;base64,AAAA"') && !/\scontrols[\s>]/.test(atag),
      atag.slice(0, 240),
    );
    check(
      'GAP1D-P3-5 导出空 src 占位（data-media-empty + 未选择媒体）',
      html.includes('data-media-empty="true"') && html.includes('未选择媒体'),
      null,
    );
    check(
      'GAP1D-P3-6 导出 video style 含 object-fit:contain（与 NodeView 同款）',
      /<video [^>]*style="[^"]*object-fit:contain/.test(html),
      null,
    );

    // PPTX 不许改（契约）：nodeXml 的 default 分支跳过未知类型并计数 → 不崩，只记 unrecognized
    await c.eval(`(() => { window.__gap1dAlerts = []; window.alert = (m) => window.__gap1dAlerts.push(String(m)); return true; })()`);
    await c.clickSel('[data-export-pptx="true"]');
    await sleep(800);
    const pptxEv = await c.eval(`({
      alerts: window.__gap1dAlerts,
      notice: (document.querySelector('[role="status"]') || {}).textContent || '',
    })`);
    check(
      'GAP1D-P3-7 PPTX 导出遇 MediaNode 不崩（default 分支跳过并计入 unrecognized）',
      pptxEv.alerts.length === 0 && pptxEv.notice.includes('未导出'),
      pptxEv,
    );
  });

  // ── P4 serialize 归一容错 ─────────────────────────────────────────────────
  await suite('GAP1D-P4 serialize 归一容错', async () => {
    // 非法 media 枚举 → 回落 video（占位 data-media-kind 为 video）
    await c.loadDoc(docOf([mediaNode('MX', 'bogus', '')]));
    await sleep(300);
    const d1 = await mediaDom(c, 'MX');
    check(
      'GAP1D-P4-1 非法 media 枚举 → 归一回落 video（data-media-kind=video）',
      !!d1 && d1.empty === true && d1.emptyKind === 'video',
      d1,
    );

    // 字符串布尔容错：autoplay:'true' / controls:'false'
    await c.loadDoc(
      docOf([mediaNode('MS', 'video', 'data:video/mp4;base64,AAAA', { autoplay: 'true', controls: 'false' })]),
    );
    await sleep(300);
    const d2 = await mediaDom(c, 'MS');
    check(
      'GAP1D-P4-2 字符串布尔容错：autoplay:"true" → DOM autoplay=true',
      !!d2 && d2.tag === 'video' && d2.autoplay === true,
      d2,
    );
    check(
      'GAP1D-P4-3 字符串布尔容错：controls:"false" → DOM controls=false',
      !!d2 && d2.controls === false,
      d2 && d2.controls,
    );

    // 非法布尔 → 当没写（autoplay 默认 false）
    await c.loadDoc(
      docOf([mediaNode('MB', 'video', 'data:video/mp4;base64,AAAA', { autoplay: 'yes' })]),
    );
    await sleep(300);
    const d3 = await mediaDom(c, 'MB');
    check('GAP1D-P4-4 非法布尔值 → 当没写（autoplay 仍 false）', !!d3 && d3.autoplay === false, d3 && d3.autoplay);

    // 非字符串 src → 空 src 占位
    await c.loadDoc(docOf([mediaNode('MN', 'video', 12345)]));
    await sleep(300);
    const d4 = await mediaDom(c, 'MN');
    check('GAP1D-P4-5 非字符串 src → 归一为 "" 占位不崩', !!d4 && d4.empty === true, d4);
  });
}
