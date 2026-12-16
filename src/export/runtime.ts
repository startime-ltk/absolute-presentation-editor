/**
 * 放映脚本源码（字符串常量）。
 *
 * 三条硬约束：
 * 1. 无依赖、无 import、无网络 —— 它会被原样内联进 `<script>`，且在 `file://` 下执行。
 *    所以只能用经典脚本（不是 module）：`file://` 下 type="module" 会被 CORS 拦死。
 * 2. 只做「放映」这一件事：翻页、缩放、全屏、页码、缺字自检。它不参与任何渲染计算。
 * 3. 键盘语义按 TASK-S6 第 4 节；鼠标点左半 / 右半翻页，双击全屏。
 *    单击翻页与双击全屏会互相打架（双击的第一下就会先翻一页），
 *    所以单击翻页延后 220ms 结算：浏览器判定为双击时（event.detail > 1）撤销这次单击。
 * 4. 缺字自检见下方 checkFonts：单靠 document.fonts.check 是无效的（原因写在注释里），
 *    实际判定用 canvas 字宽探针，二者「都通过才算这个字体可用」。
 */

/** 注入放映脚本的配置。全部来自导出那一刻的文档，不含任何编辑器状态。 */
export interface DeckRuntimeConfig {
  /** 画布逻辑宽度（page.w）。 */
  w: number;
  /** 画布逻辑高度（page.h）。 */
  h: number;
  /** 页数（用于兜底，真正的页数仍以 DOM 为准）。 */
  count: number;
  /** 文档 theme.fonts 里实际用到的字体名，用于运行时自检。 */
  fonts: string[];
}

/**
 * JSON 字面量内联进 `<script>` 的安全写法。
 * `<` 全部转成 `\u003c`：JSON 里出现 `<` 只可能在字符串内部，
 * 因此这个转义既合法（JS 字符串转义）又彻底杜绝 `</script>` 提前闭合。
 */
const inlineJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

/** 生成整段 `<script>` 的内容（不含 script 标签本身）。 */
export const buildRuntimeScript = (cfg: DeckRuntimeConfig): string => `(function () {
  'use strict';
  var cfg = ${inlineJson(cfg)};
  var deck = document.getElementById('ape-deck');
  if (!deck) return;

  var list = deck.querySelectorAll('.ape-slide');
  var slides = [];
  for (var n = 0; n < list.length; n += 1) slides.push(list[n]);

  var hud = document.querySelector('.ape-hud');
  var warn = document.getElementById('ape-warn');
  var warnText = warn ? warn.querySelector('.ape-warn-text') : null;
  var warnClose = warn ? warn.querySelector('.ape-warn-close') : null;

  var index = 0;
  var clickTimer = null;

  function paint() {
    for (var k = 0; k < slides.length; k += 1) {
      slides[k].className = k === index ? 'ape-slide is-active' : 'ape-slide';
    }
    if (hud) hud.textContent = (index + 1) + ' / ' + slides.length;
  }

  function clamp(i) {
    if (i < 0) return 0;
    if (i > slides.length - 1) return slides.length - 1;
    return i;
  }

  function show(i) {
    var target = clamp(i);
    if (target === index) return;
    index = target;
    paint();
  }

  function next() {
    if (index < slides.length - 1) {
      index += 1;
      paint();
    }
  }

  function prev() {
    if (index > 0) {
      index -= 1;
      paint();
    }
  }

  function fit() {
    var bw = parseFloat(deck.getAttribute('data-w'));
    var bh = parseFloat(deck.getAttribute('data-h'));
    if (!isFinite(bw) || !isFinite(bh) || bw <= 0 || bh <= 0) return;
    var vw = window.innerWidth || document.documentElement.clientWidth || bw;
    var vh = window.innerHeight || document.documentElement.clientHeight || bh;
    var scale = Math.min(vw / bw, vh / bh);
    if (!isFinite(scale) || scale <= 0) scale = 1;
    deck.style.transform = 'scale(' + scale + ')';
  }

  function fullElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function toggleFull() {
    try {
      if (fullElement()) {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          var p1 = exit.call(document);
          if (p1 && p1.catch) p1.catch(function () {});
        }
        return;
      }
      var el = document.documentElement;
      var request = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!request) return;
      var p2 = request.call(el);
      if (p2 && p2.catch) p2.catch(function () {});
    } catch (err) {
      /* 全屏被浏览器策略拒绝时保持窗口态，不影响翻页 */
    }
  }

  /* 在编辑器放映层（iframe srcdoc）里按 Esc：通知宿主收起放映层 */
  function exitToHost() {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage('ape-exit', '*');
      } catch (err) {
        /* 跨源时由宿主的 Esc 兜底 */
      }
    }
  }

  document.addEventListener('keydown', function (event) {
    var key = event.key;
    if (key === 'ArrowRight' || key === 'ArrowDown' || key === ' ' || key === 'Spacebar' || key === 'PageDown') {
      event.preventDefault();
      next();
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') {
      event.preventDefault();
      prev();
      return;
    }
    if (key === 'Home') {
      event.preventDefault();
      show(0);
      return;
    }
    if (key === 'End') {
      event.preventDefault();
      show(slides.length - 1);
      return;
    }
    if (key === 'f' || key === 'F') {
      event.preventDefault();
      toggleFull();
      return;
    }
    if (key === 'Escape') {
      if (fullElement()) {
        toggleFull();
        return;
      }
      exitToHost();
    }
  });

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (target && target.closest && target.closest('.ape-warn')) return;
    if (event.detail > 1) {
      if (clickTimer) {
        clearTimeout(clickTimer);
        clickTimer = null;
      }
      return;
    }
    var forward = event.clientX >= (window.innerWidth || 0) / 2;
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
    }
    clickTimer = setTimeout(function () {
      clickTimer = null;
      if (forward) next();
      else prev();
    }, 220);
  });

  document.addEventListener('dblclick', function (event) {
    var target = event.target;
    if (target && target.closest && target.closest('.ape-warn')) return;
    toggleFull();
  });

  if (warnClose && warn) {
    warnClose.addEventListener('click', function () {
      warn.hidden = true;
    });
  }

  var fontChecked = false;

  /*
   * 为什么不是只用 document.fonts.check()：
   * 它检查的是「FontFaceSet 里声明过的字体是否已就绪」。产物里没有任何 @font-face，
   * 于是 FontFaceSet 里根本不存在这个族，没有待加载项 —— Chromium 对
   * check('16px "随便一个不存在的名字"') 一律返回 true（本机实测：NoSuchFontABC → true）。
   * 也就是说单靠它，缺字永远不会被发现。
   *
   * 所以改成两条一起判：
   *   declaredReady(family) —— 保留 check()：将来 v1.1 嵌入 @font-face 字体后，
   *                            「已声明但没加载完」会在这里返回 false，机制天然接上；
   *   familyPresent(family) —— canvas 度量探针：拿 "family", 通用族 与 通用族 比字宽，
   *                            与本机所有通用族都逐像素同宽 ⇒ 这个族不存在（回退了）。
   *                            伪字体名实测 15 组比对全部为 0 差异，不会误报。
   */
  function declaredReady(family) {
    if (!document.fonts || typeof document.fonts.check !== 'function') return true;
    try {
      return document.fonts.check('16px "' + family + '"');
    } catch (err) {
      return true;
    }
  }

  function familyPresent(family) {
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx || typeof ctx.measureText !== 'function') return true; // 量不了就当存在，宁可漏报不误报
    var samples = ['mmmmmmmmmmlliWQg', '中文字体测试'];
    var generics = ['monospace', 'serif', 'sans-serif'];
    for (var s = 0; s < samples.length; s += 1) {
      for (var g = 0; g < generics.length; g += 1) {
        ctx.font = '72px ' + generics[g];
        var base = ctx.measureText(samples[s]).width;
        ctx.font = '72px "' + family + '", ' + generics[g];
        var withFamily = ctx.measureText(samples[s]).width;
        if (Math.abs(base - withFamily) > 0.1) return true;
      }
    }
    return false;
  }

  function checkFonts() {
    if (fontChecked) return;
    if (!cfg.fonts || !cfg.fonts.length) return;
    var missing = [];
    for (var i = 0; i < cfg.fonts.length; i += 1) {
      var family = cfg.fonts[i];
      if (!declaredReady(family) || !familyPresent(family)) missing.push(family);
    }
    if (!missing.length) return;
    fontChecked = true;
    var message = '缺少字体：' + missing.join('、') + '。文字可能换行或错位。建议改用系统自带字体后重新导出。';
    console.warn('[APE] ' + message);
    if (warn && warnText) {
      warnText.textContent = message;
      warn.hidden = false;
    }
  }

  window.addEventListener('resize', fit);
  document.addEventListener('fullscreenchange', fit);
  document.addEventListener('webkitfullscreenchange', fit);

  fit();
  paint();
  checkFonts();
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(checkFonts).catch(function () {});
  }
})();`;
