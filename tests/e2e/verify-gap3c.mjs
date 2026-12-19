/**
 * tests/e2e/verify-gap3c.mjs — GAP3C 超链接（BaseNode.link）断言
 *
 * 覆盖：
 * - Inspector 单选节点有 data-node-link 输入框；输入 → node.link 落盘（updateNode 一步撤销）
 * - 画布出现 .ape-link-badge 链接角标（pointer-events:none，不参与命中）
 * - 导出 HTML 有 <a class="ape-link" href="…"> + data-link 属性
 * - 清空输入 → link 被删（节点恢复无链接）
 * - serialize 归一：loadDoc 带 link 保留
 *
 * 由 groups.mjs 在 runGap1F 之后调用。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import { docOfSlides, slide, textNode } from './fixtures.mjs';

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

const centerOf = (c, id) =>
  c.eval(`(() => {
    const el = document.querySelector('[data-node-id="${id}"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

export async function runGap3C(c) {
  await suite('GAP3C 超链接', async () => {
    await c.loadDoc(docOfSlides([slide('s1', [textNode('T1', 100, 100, 400, 80, '链接文本')])]));
    await sleep(300);

    // 1) 选中节点 → Inspector 出现 data-node-link 输入框
    const t1 = await centerOf(c, 'T1');
    await c.clickAt(t1.x, t1.y);
    await sleep(300);
    const hasInput = await c.eval(`!!document.querySelector('[data-node-link="true"]')`);
    check('GAP3C-1 选中节点 → Inspector 有 data-node-link 超链接输入框', hasInput, { hasInput });

    // 2) 输入链接 → node.link 落盘
    await setInputValue(c, '[data-node-link="true"]', 'https://example.com/ape');
    await sleep(500);
    let doc = await c.getDoc();
    check(
      'GAP3C-2 输入 https 链接 → doc node.link 落盘',
      doc.slides[0].nodes[0].link === 'https://example.com/ape',
      doc.slides[0].nodes[0].link,
    );

    // 3) 画布链接角标
    const badge = await c.eval(`(() => {
      const el = document.querySelector('[data-node-id="T1"] .ape-link-badge');
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { text: el.textContent.trim(), pointer: cs.pointerEvents };
    })()`);
    check('GAP3C-3 画布出现 .ape-link-badge 链接角标（pointer-events:none）', !!badge && badge.pointer === 'none', badge);

    // 4) 导出 HTML 有 <a class="ape-link" href=...> 与 data-link
    const html = await c.exportHtml('[data-export="true"]');
    check('GAP3C-4 导出 HTML 含 <a class="ape-link" href="https://example.com/ape">',
      html.includes('<a class="ape-link" href="https://example.com/ape"'), false);
    check('GAP3C-5 导出节点带 data-link 属性',
      html.includes('data-link="https://example.com/ape"'), false);

    // 5) 清空输入 → link 被删
    await setInputValue(c, '[data-node-link="true"]', '');
    await sleep(500);
    doc = await c.getDoc();
    check('GAP3C-6 清空输入 → node.link 被删除', doc.slides[0].nodes[0].link === undefined, doc.slides[0].nodes[0].link);

    // 6) serialize 归一：loadDoc 带 link 的文档能保留 link
    const linked = docOfSlides([slide('s2', [{ ...textNode('T2', 100, 100, 400, 80, '带链接'), link: 'https://example.com/serialized' }])]);
    await c.loadDoc(linked);
    await sleep(300);
    doc = await c.getDoc();
    check(
      'GAP3C-7 serialize 归一：loadDoc 带 link 的节点保留 link',
      doc.slides[0].nodes[0].link === 'https://example.com/serialized',
      doc.slides[0].nodes[0].link,
    );
  });
}
