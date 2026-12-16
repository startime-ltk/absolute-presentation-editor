/**
 * 导出用样式表（纯字符串）。
 *
 * 边界说明（见 TASK-S6 第 2 节）：
 * - 这里**不放**任何字号 / 行高 / 字重 / 对齐的计算 —— 那些全部来自 NodeView.textBoxStyle()，
 *   以 inline style 的形式写进每个节点。本文件只放「排版之外」的东西：
 *   页面底色、放映容器、翻页动画、页码、缺字提示条、线段箭头伪元素。
 * - 线段箭头的规则与 NodeView.tsx 里的 LINE_ARROW_CSS 逐字一致。那段常量没有被
 *   NodeView 导出（唯一 export 的是 textBoxStyle / resolveColor / valignToFlex / alignToFlex /
 *   runsToText），而箭头是 `::after` 伪元素，只能落在样式表里，所以必须在这里复刻一份；
 *   它不参与任何排版计算，颜色与尺寸仍然走节点上的 CSS 变量（--ape-color / --ape-arrow）。
 * - 整份产物零外部请求：没有 @import、没有 @font-face、没有 url()。
 */

import type { Doc } from '../model/types';
import { resolveColor } from '../components/NodeView';

/** 把字体名变成一个安全的 CSS 字符串字面量（去掉可能破坏声明块的字符）。 */
const cssFamily = (name: string): string => `"${name.replace(/["\\;{}<>]/g, '')}"`;

/**
 * 字体栈与编辑器保持一致：编辑器里 body 是 `"Inter", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`，
 * 而 Inter / Noto Sans SC 正是 DEFAULT_THEME.fonts 的两个值，所以这里用 theme 现填，默认主题下与编辑器逐字相同。
 * 文本节点自己不带 font-family（textBoxStyle 里没有这一项），完全靠继承 —— 因此这条必须一字不差。
 */
const fontStack = (doc: Doc): string => {
  const parts: string[] = [];
  const latin = doc.theme.fonts.latin;
  const cjk = doc.theme.fonts.cjk;
  if (typeof latin === 'string' && latin.length > 0) parts.push(cssFamily(latin));
  if (typeof cjk === 'string' && cjk.length > 0) parts.push(cssFamily(cjk));
  parts.push('"Microsoft YaHei"');
  parts.push('system-ui');
  parts.push('sans-serif');
  return parts.join(', ');
};

/**
 * 生成导出产物的全部样式。
 *
 * 结构约定：
 * - body 用 flex 居中 #ape-deck —— 缩放用 transform: scale()（transform 不改变布局盒），
 *   所以布局盒始终居中，视觉盒与它同心，任意窗口比例下都是「等比 + 居中」。
 * - .ape-slide 用 display: none / block 切换（同一时刻只有一个参与布局，不会互相盖住），
 *   淡入交给 CSS 动画（display 无法过渡 opacity，用 200ms 的 keyframes 实现同样的观感）。
 */
export const buildStyleSheet = (doc: Doc): string => {
  const bg = resolveColor(doc.theme.colors.bg, doc.theme);
  const text = resolveColor(doc.theme.colors.text, doc.theme);
  return `*, *::before, *::after { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #14130f;
  color: ${text};
  font-family: ${fontStack(doc)};
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  user-select: text;
  -webkit-user-select: text;
}
[hidden] { display: none !important; }
#ape-deck {
  position: relative;
  flex: 0 0 auto;
  transform-origin: center center;
  background: ${bg};
}
.ape-slide {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: none;
}
.ape-slide.is-active {
  display: block;
  animation: ape-fade-in 200ms ease both;
}
@keyframes ape-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
.ape-hud {
  position: fixed;
  right: 16px;
  bottom: 14px;
  padding: 2px 9px;
  border-radius: 4px;
  background: rgba(20, 19, 15, 0.72);
  color: #ffffff;
  font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}
.ape-warn {
  position: fixed;
  right: 16px;
  bottom: 46px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 8px 30px 8px 12px;
  border-radius: 4px;
  background: #f6e3a0;
  color: #3a2f0c;
  font-family: "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12.5px;
  line-height: 1.5;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  user-select: text;
  -webkit-user-select: text;
}
.ape-warn-close {
  position: absolute;
  top: 50%;
  right: 5px;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: #3a2f0c;
  font-family: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  transform: translateY(-50%);
}
.ape-warn-close:hover { background: rgba(58, 47, 12, 0.14); }
.ape-line-arrow::after {
  content: "";
  position: absolute;
  top: 50%;
  right: calc(var(--ape-arrow) * -0.55);
  width: 0;
  height: 0;
  transform: translateY(-50%);
  border-top: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-bottom: calc(var(--ape-arrow) * 0.5) solid transparent;
  border-left: var(--ape-arrow) solid var(--ape-color);
}
`;
};
