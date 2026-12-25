/**
 * 文本编辑态：contentEditable + 非受控写入。
 *
 * 为什么非受控：光标位置是浏览器的内部状态，一旦让 React 每次输入都重写 textContent，
 * 光标会跳回行首（中文输入法下更明显）。所以只在挂载时写一次内容，之后完全由浏览器持有，
 * onInput 里把 innerText 回写成 runs。
 *
 * 与画布的分工：
 * - 点自己（正在编辑的节点）不重新 select，由 Canvas 提前 return；
 * - 键盘事件一律 stopPropagation，否则方向键会被画布当成节点位移；
 * - Esc / 失焦退出编辑态，失焦是主流演示程序的习惯行为。
 *
 * v3.15.0：onPaste 拦截 —— 从网页 / Excel 粘贴时解析 text/html，保留粗体 / 斜体 / 颜色。
 */

import { useEffect, useRef } from 'react';
import type { CSSProperties, ClipboardEvent, FormEvent, KeyboardEvent } from 'react';
import type { TextNode, TextRun, Theme } from '../model/types';
import { useDocStore, flushSave } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { runsToText, textBoxStyle, valignToFlex } from './NodeView';

/** 纯文本 → runs：统一换行符后按行切，空行也是一个 {t:''}。 */
export const textToRuns = (text: string): TextRun[] =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((t) => ({ t }));

/** rgb()/rgba() → hex；非 rgb 返回 null（#xxx/#rrggbb 原样规范化）。 */
const colorToHex = (color: string): string | null => {
  let s = (color ?? '').trim();
  if (!s) return null;
  const m = /rgba?\(([^)]*)\)/i.exec(s);
  if (m) {
    const nums = m[1].split(',').map((x) => Number(x.trim()));
    if (nums.length >= 3 && nums.slice(0, 3).every((n) => Number.isFinite(n))) {
      const hex = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
      return `#${hex(nums[0])}${hex(nums[1])}${hex(nums[2])}`;
    }
    return null;
  }
  s = s.toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
};

/**
 * v3.15.0：粘贴的 text/html → 保留粗体 / 斜体 / 颜色的 runs。
 * 按行内样式与标签收集格式上下文；<br> 与块级元素边界补换行；相邻同格式 run 合并。
 */
export const parseHtmlRuns = (html: string): TextRun[] => {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const body = doc.body;
    if (!body) return [];
    const runs: TextRun[] = [];
    const walk = (node: Node, ctx: { bold: boolean; italic: boolean; color: string | null }): void => {
      if (node.nodeType === 3) {
        const t = (node.textContent ?? '').replace(/\s+/g, ' ');
        if (t.length === 0) return;
        const run: TextRun = { t };
        if (ctx.bold) run.b = true;
        if (ctx.italic) run.i = true;
        if (ctx.color) run.color = ctx.color;
        runs.push(run);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === 'br') { runs.push({ t: '\n' }); return; }
      const style = el.getAttribute('style') ?? '';
      const fw = /font-weight\s*:\s*(\d+|[a-z-]+)/i.exec(style);
      const isBold = fw !== null && (fw[1].toLowerCase() === 'bold' || Number(fw[1]) >= 600);
      const bold = ctx.bold || tag === 'b' || tag === 'strong' || isBold;
      const italic = ctx.italic || tag === 'i' || tag === 'em' || /font-style\s*:\s*italic/i.test(style);
      let color = ctx.color;
      if (!color) {
        const cm = /color\s*:\s*([^;]+)/i.exec(style);
        const raw = cm ? cm[1].trim() : el.getAttribute('color');
        if (raw) {
          const h = colorToHex(raw);
          if (h && h !== '#000000') color = h;
        }
      }
      const block = tag === 'p' || tag === 'div' || tag === 'li' || tag === 'ul' || tag === 'ol' ||
        tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'tr' || tag === 'table';
      const prevLen = runs.length;
      for (const c of Array.from(el.childNodes)) walk(c, { bold, italic, color });
      if (block && runs.length > prevLen && runs[runs.length - 1].t !== '\n') {
        runs.push({ t: '\n' });
      }
    };
    for (const c of Array.from(body.childNodes)) walk(c, { bold: false, italic: false, color: null });
    // 合并相邻同格式 run（paste 常见：一个 span 一个文本段，避免碎 run）。
    const merged: TextRun[] = [];
    for (const r of runs) {
      const last = merged[merged.length - 1];
      if (last && last.b === r.b && last.i === r.i && last.color === r.color) last.t += r.t;
      else merged.push({ ...r });
    }
    return merged;
  } catch {
    return [];
  }
};

export interface TextEditorProps {
  node: TextNode;
  theme: Theme;
}

export default function TextEditor({ node, theme }: TextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const updateNode = useDocStore((state) => state.updateNode);
  const pasteCard = useDocStore((state) => state.pasteCard);
  const stopEdit = useUiStore((state) => state.stopEdit);
  const select = useUiStore((state) => state.select);
  const cardPreset = useUiStore((state) => state.cardPreset);

  /* v3.26.6：修订模式 —— 进入编辑时记基线；trackChanges 开着则退出时 diff 出修订记录 */
  const baselineRef = useRef<string[]>([]);
  useEffect(() => {
    baselineRef.current = node.runs.map((r) => r.t);
    const onCommit = () => {
      const st = useDocStore.getState();
      if (!st.doc.trackChanges) return;
      const slide = st.doc.slides.find((s) => s.nodes.some((n) => n.id === node.id));
      const cur = slide?.nodes.find((n) => n.id === node.id);
      if (!slide || !cur || cur.type !== 'text') return;
      const revs = [...(st.doc.revisions ?? [])];
      cur.runs.forEach((r, i) => {
        const before = baselineRef.current[i] ?? '';
        if (before !== r.t && (before.length > 0 || r.t.length > 0)) {
          revs.push({
            id: 'rev' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '-' + i,
            slideId: slide.id,
            nodeId: node.id,
            runIndex: i,
            before,
            after: r.t,
            created: new Date().toISOString(),
          });
        }
      });
      if (revs.length !== (st.doc.revisions ?? []).length) {
        // 记修订不是文档内容变更：不进撤销栈（同 setCurrentSlide 的口径），直接写 + 落盘
        useDocStore.setState({ doc: { ...st.doc, revisions: revs.slice(-200) } });
        flushSave();
      }
    };
    return onCommit;
    // 只在挂载/卸载跑：基线取进入编辑那一刻；卸载即退出编辑。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 只在挂载时写一次内容，并把光标落到末尾。之后 React 不再碰这个节点的文本。
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.textContent = runsToText(node.runs);
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    // 依赖故意为空：node.runs 的变化是本组件自己 onInput 写出去的，回写会导致光标复位。
  }, []);

  const handleInput = (event: FormEvent<HTMLDivElement>) => {
    updateNode(node.id, { runs: textToRuns(event.currentTarget.innerText) });
  };

  /** 光标/内容一致的小工具：把文本写回并让光标落在末尾。 */
  const refill = (text: string): void => {
    const el = editorRef.current;
    if (!el) return;
    el.innerText = text;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };

  /**
   * v3.15.0：粘贴拦截。
   * 剪贴板有 text/html 且含标签 → parseHtmlRuns（保留粗体/斜体/颜色）；
   * 否则按纯文本切行。preventDefault 后手动 refill，保住非受控语义。
   */
  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const plain = event.clipboardData?.getData('text/plain') ?? '';
    const html = event.clipboardData?.getData('text/html') ?? '';
    const runs = html && /<[a-z][\s\S]*>/i.test(html)
      ? parseHtmlRuns(html)
      : textToRuns(plain);
    if (runs.length === 0) return;
    // v3.20.0：Ctrl+Shift+V → 形状底 + 文本框 + 编组，一次粘贴成卡片（一步撤销）。
    // React 的 ClipboardEvent 类型未声明修饰键，运行时由原生事件提供。
    const mod = event.nativeEvent as unknown as { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };
    if ((mod.ctrlKey || mod.metaKey) && mod.shiftKey) {
      const gid = pasteCard(runs, node.box, cardPreset);
      stopEdit();
      if (gid) select(gid);
      return;
    }
    updateNode(node.id, { runs });
    refill(runsToText(runs));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // 拦住所有冒泡：方向键在编辑态就是移动光标，不是移动节点。
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      stopEdit();
    }
  };

  const boxStyle: CSSProperties = {
    ...textBoxStyle(node, theme),
    width: '100%',
    cursor: 'text',
    outline: 'none',
    userSelect: 'text',
    caretColor: theme.colors.text,
  };

  return (
    <div
      data-text-editor="true"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: valignToFlex(node.style.valign),
        overflow: 'hidden',
      }}
    >
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        style={boxStyle}
        onInput={handleInput}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onBlur={() => stopEdit()}
      />
    </div>
  );
}