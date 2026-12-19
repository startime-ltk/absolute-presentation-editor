/**
 * tests/e2e/verify-comments.mjs — GAP3D 幻灯片批注 / 评论断言
 *
 * 覆盖：状态栏 data-toggle-comments 开关 → 面板出现；空态 → 添加一条 → doc.comments 有 1 条；
 *       删除 → 清空；serialize 归一保留 comments。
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

export async function runComments(c) {
  await suite('GAP3D 批注', async () => {
    await c.loadDoc(docOfSlides([slide('s1', [textNode('T1', 100, 100, 400, 80, '批注页')])]));
    await sleep(300);

    const hasBtn = await c.eval(`!!document.querySelector('.ape-status [data-toggle-comments]')`);
    check('GAP3D-1 状态栏有 data-toggle-comments 开关', hasBtn, { hasBtn });

    await c.clickSel('[data-toggle-comments]');
    await sleep(300);
    const opened = await c.eval(`({
      panel: !!document.querySelector('[data-comments-panel]'),
      empty: !!document.querySelector('[data-comments-empty]'),
    })`);
    check('GAP3D-2 点击 → 出现 data-comments-panel 面板（空态提示）', opened.panel && opened.empty, opened);

    await setInputValue(c, '[data-comment-input]', '这一页的标题需要再大一点');
    await sleep(100);
    await c.clickSel('[data-comment-add]');
    await sleep(500);
    let doc = await c.getDoc();
    const cs = doc.slides[0].comments ?? [];
    check('GAP3D-3 添加一条批注 → doc.slides[0].comments 有 1 条且文本正确',
      cs.length === 1 && cs[0].text === '这一页的标题需要再大一点', cs);
    check('GAP3D-4 面板显示 1 条 data-comment-item',
      (await c.eval(`document.querySelectorAll('[data-comment-item]').length`)) === 1);

    // 删除
    const cid = cs[0].id;
    await c.eval(`document.querySelector('[data-comment-del="${cid}"]').click()`);
    await sleep(500);
    doc = await c.getDoc();
    check('GAP3D-5 删除 → comments 清空（undefined）', doc.slides[0].comments === undefined, doc.slides[0].comments);

    // serialize 归一：loadDoc 带 comments 的文档保留
    const withC = docOfSlides([
      slide('s2', [textNode('T2', 100, 100, 400, 80, '带批注')]),
    ]);
    withC.slides[0].comments = [{ id: 'c1', text: '保留的批注' }];
    await c.loadDoc(withC);
    await sleep(300);
    doc = await c.getDoc();
    check('GAP3D-6 serialize 归一：loadDoc 带 comments 的文档保留 comments',
      Array.isArray(doc.slides[0].comments) && doc.slides[0].comments[0].text === '保留的批注',
      doc.slides[0].comments);

    // 关闭面板（loadDoc 的 reload 会把 App 的 showComments 状态重置为关 → 点一次开、再点一次关）
    const beforeToggle = await c.eval(`!!document.querySelector('[data-comments-panel]')`);
    await c.clickSel('[data-toggle-comments]');
    await sleep(200);
    const afterOpen = await c.eval(`!!document.querySelector('[data-comments-panel]')`);
    await c.clickSel('[data-toggle-comments]');
    await sleep(200);
    const afterClose = await c.eval(`!!document.querySelector('[data-comments-panel]')`);
    check('GAP3D-7 开关可开可关（loadDoc 后状态已重置 → 点一次开、再点一次关）',
      !beforeToggle && afterOpen && !afterClose, { beforeToggle, afterOpen, afterClose });
  });
}
