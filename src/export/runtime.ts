/**
 * 放映脚本源码（字符串常量）。
 *
 * 三条硬约束：
 * 1. 无依赖、无 import、无网络 —— 它会被原样内联进 `<script>`，且在 `file://` 下执行。
 *    所以只能用经典脚本（不是 module）：`file://` 下 type="module" 会被 CORS 拦死。
 * 2. 只做「放映」这一件事：翻页、缩放、全屏、页码、内嵌字体自检。它不参与任何渲染计算。
 * 3. 键盘语义按 TASK-S6 第 4 节；鼠标点左半 / 右半翻页，双击全屏。
 *    单击翻页与双击全屏会互相打架（双击的第一下就会先翻一页），
 *    所以单击翻页延后 220ms 结算：浏览器判定为双击时（event.detail > 1）撤销这次单击。
 *
 * ── v1.1：字体自检为什么改成「只看内嵌字体」──────────────────────────────────
 * 产物已经把 Noto Sans SC 的子集（"APE Embed"，两个真字重）内嵌进 @font-face，
 * 主题字体只剩「子集里没有的字」的兜底角色 —— 某台机器没装 Inter 不再会改变这份文件的排版，
 * 此时再弹「缺少字体 Inter」就是误报。
 *
 * 为什么 `document.fonts.check()` 现在可信：S6 的时候产物里没有任何 @font-face，
 * FontFaceSet 里不存在那个族，Chromium 对「没声明过的族」一律返回 true
 * （当时实测 NoSuchFontABC -> true），所以必须再叠一条 canvas 字宽探针才管用。
 * v1.1 有 @font-face 了，语义正好对得上：声明了但没加载完 -> false；加载完 -> true。
 * 因此运行时只做一件事：内嵌字体迟迟不就绪（极少数浏览器拒绝 data URL 字体）才告警。
 *
 * 注意（坑 13）：整段脚本是模板字符串，**内部**（含注释、含正则）一律不能用反引号
 * —— 注释里的反引号会提前闭合字符串。下面 script 里的注释因此全部用普通引号或「」。
 */

/** 注入放映脚本的配置。全部来自导出那一刻的文档，不含任何编辑器状态。 */
export interface DeckRuntimeConfig {
  /** 画布逻辑宽度（page.w）。 */
  w: number;
  /** 画布逻辑高度（page.h）。 */
  h: number;
  /** 页数（用于兜底，真正的页数仍以 DOM 为准）。 */
  count: number;
  /** 产物里是否真的内嵌了 "APE Embed" 字体（有文本/表格节点且导出时字体已就绪）。 */
  embedded: boolean;
  /** v3.23.0：循环放映（播完最后一页回第一页）。 */
  loop?: boolean;
  /** v3.23.0：按排练计时自动播放（无排练计时的页用 3 秒）。 */
  auto?: boolean;
  /** v3.25.0：起始页下标（「当页播放」从当前页开始；默认 0）。 */
  startIndex?: number;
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
  for (var n = 0; n < list.length; n += 1) {
    /* v3.17.0：隐藏幻灯片（data-hidden）不参与放映队列 */
    if (list[n].getAttribute('data-hidden') === 'true') continue;
    slides.push(list[n]);
  }

  var hud = document.querySelector('.ape-hud');
  var warn = document.getElementById('ape-warn');
  var warnText = warn ? warn.querySelector('.ape-warn-text') : null;
  var warnClose = warn ? warn.querySelector('.ape-warn-close') : null;

  var index = 0;
  /* v3.25.0：当页播放 —— 起始页下标（越界夹回合法范围） */
  if (typeof cfg.startIndex === 'number' && isFinite(cfg.startIndex)) {
    index = Math.max(0, Math.min(slides.length - 1, Math.floor(cfg.startIndex)));
  }
  var clickTimer = null;
  var autoTimer = 0;

  /* v3.23.0：按排练计时自动播放（无排练计时用 3 秒） */
  function scheduleAuto() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = 0; }
    if (!cfg.auto) return;
    var cur = slides[index];
    var ms = cur ? Number(cur.getAttribute('data-rehearsal-ms') || 0) : 0;
    autoTimer = setTimeout(function () { next(); }, ms > 0 ? ms : 3000);
  }

  function paint() {
    for (var k = 0; k < slides.length; k += 1) {
      slides[k].className = k === index ? 'ape-slide is-active' : 'ape-slide';
    }
    var cur = slides[index];
    if (cur) {
      /* GAP1C：页切换效果重播 —— 先移除 .ape-transit 再强制 reflow 再挂回，动画才会重新开始 */
      cur.classList.remove('ape-transit');
      void cur.offsetWidth;
      cur.classList.add('ape-transit');
      /* GAP1C：对象进场动画重播 —— 按节点顺序逐个播放（v3.6：遵守 duration / delay / trigger）。
         规则：第一个立即；'with' 与上一个同时开始；'after' 等上一个播完；
         默认（click/无）在前一个动画结束后延迟一点点再播。 */
      var anims = [];
      var walk = cur.querySelectorAll('[data-anim]');
      for (var a = 0; a < walk.length; a += 1) {
        var el = walk[a];
        if (el.closest('.ape-slide.is-active') === cur) anims.push(el);
      }
      /* v3.26.2：播一次动画 + 依次播 animExtra（同对象多动画） */
      function playAnim(el) {
        el.classList.remove('ape-anim');
        void el.offsetWidth;
        el.classList.add('ape-anim');
        var extra = [];
        try { extra = JSON.parse(el.getAttribute('data-anim-extra') || '[]'); } catch (e) { extra = []; }
        if (extra && extra.length > 0) {
          var mainDur = parseFloat(el.style.animationDuration || '') || 420;
          for (var q = 0; q < extra.length; q += 1) {
            (function (x, qi) {
              setTimeout(function () {
                var old = el.getAttribute('data-anim');
                el.setAttribute('data-anim', x.anim);
                el.classList.remove('ape-anim');
                void el.offsetWidth;
                el.classList.add('ape-anim');
                setTimeout(function () { if (old) el.setAttribute('data-anim', old); }, (x.duration || 420) + 30);
              }, (x.delay || 0) + mainDur + qi * 30);
            })(extra[q], q);
          }
        }
      }
      for (var a = 0; a < anims.length; a += 1) {
        (function (el, a2) {
          /* v3.26.2：有 animTriggerNode 的 → 不自动播，点击触发对象才播 */
          if (el.getAttribute('data-anim-trigger-node')) {
            if (!el.__apeTrigBound) {
              el.__apeTrigBound = true;
              document.addEventListener('click', (function (el2) {
                return function (ev) {
                  var tn = el2.getAttribute('data-anim-trigger-node');
                  var t = ev.target;
                  while (t && t !== document.body) {
                    if (t.getAttribute && t.getAttribute('data-node-id') === tn) {
                      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
                      ev.stopPropagation();
                      ev.preventDefault();
                      playAnim(el2);
                      return;
                    }
                    t = t.parentElement;
                  }
                };
              })(el), true);
            }
            return;
          }
          setTimeout(function () { playAnim(el); }, a2 * 8); // 基础错开：每个动画之间 8ms，视觉上「依次出现」
        })(anims[a], a);
      }
      /* v3.26.5：旁白 —— 当前页有 audio.ape-narration 就从头播，其它页一律暂停 */
      var narrs = deck.querySelectorAll('audio.ape-narration');
      var narrKey = cur.getAttribute('data-index') || String(index);
      for (var nb = 0; nb < narrs.length; nb += 1) {
        if (narrs[nb].getAttribute('data-narration-for') === narrKey) {
          try { narrs[nb].currentTime = 0; var np = narrs[nb].play(); if (np && np.catch) np.catch(function () {}); } catch (e) {}
        } else {
          try { narrs[nb].pause(); } catch (e) {}
        }
      }
      document.body.setAttribute('data-narration-index', narrKey);
    }
    if (hud) hud.textContent = (index + 1) + ' / ' + slides.length;
    scheduleAuto();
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
    } else if (cfg.loop) {
      index = 0;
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
    /* v3.23.0：放映中按 B = 黑屏。v3.26.0：再按 → 白屏 → 再按 → 恢复（三态循环） */
    if (key === 'b' || key === 'B') {
      event.preventDefault();
      if (document.body.classList.contains('ape-blackout')) {
        document.body.classList.remove('ape-blackout');
        document.body.classList.add('ape-whiteout');
      } else if (document.body.classList.contains('ape-whiteout')) {
        document.body.classList.remove('ape-whiteout');
      } else {
        document.body.classList.add('ape-blackout');
      }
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

  /* 提示条与打印按钮都是「产物自带的界面」，点它们不该翻页。 */
  function inControls(target) {
    if (!target || !target.closest) return false;
    return !!(target.closest('.ape-warn') || target.closest('.ape-print-btn'));
  }

  document.addEventListener('click', function (event) {
    if (inControls(event.target)) return;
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
    if (inControls(event.target)) return;
    toggleFull();
  });

  if (warnClose && warn) {
    warnClose.addEventListener('click', function () {
      warn.hidden = true;
    });
  }

  /* 打印 / 存为 PDF 走浏览器打印管线（分页与字体嵌入由它负责，这里不生成 PDF 字节）。 */
  var printBtn = document.querySelector('.ape-print-btn');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      try {
        window.print();
      } catch (err) {
        /* 被策略拒绝时保持页面可用 */
      }
    });
  }

  var fontChecked = false;
  var fontWaitStarted = false;

  function embeddedReady() {
    if (!document.fonts || typeof document.fonts.check !== 'function') return true;
    try {
      return document.fonts.check('16px "APE Embed"');
    } catch (err) {
      return true; /* 查不了就当就绪：宁可漏报，不误报 */
    }
  }

  function warnMissing(message) {
    console.warn('[APE] ' + message);
    if (warn && warnText) {
      warnText.textContent = message;
      warn.hidden = false;
    }
  }

  function checkFonts() {
    if (fontChecked) return;
    if (!cfg.embedded) {
      fontChecked = true;
      return;
    }
    if (embeddedReady()) {
      fontChecked = true;
      return;
    }
    if (fontWaitStarted) return;
    fontWaitStarted = true;

    try {
      if (document.fonts && typeof document.fonts.load === 'function') {
        var kick = document.fonts.load('16px "APE Embed"');
        if (kick && kick.catch) kick.catch(function () {});
      }
    } catch (err) {
      /* 踢不动就靠下面的兜底计时器 */
    }

    var settle = function () {
      if (fontChecked) return;
      if (embeddedReady()) {
        fontChecked = true;
        return;
      }
      fontChecked = true;
      warnMissing('内嵌字体未能加载（浏览器可能拒绝了 data URL 字体），已回退到系统字体，文字可能换行或错位。');
    };

    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(settle).catch(settle);
      window.setTimeout(settle, 2500);
    } else {
      window.setTimeout(settle, 1500);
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
