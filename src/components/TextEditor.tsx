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
 * - Esc / 失焦退出编辑态，失焦是 PowerPoint 的习惯行为。
 */

import { useEffect, useRef } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react';
import type { TextNode, TextRun, Theme } from '../model/types';
import { useDocStore } from '../store/docStore';
import { useUiStore } from '../store/uiStore';
import { runsToText, textBoxStyle, valignToFlex } from './NodeView';

/** 纯文本 → runs：统一换行符后按行切，空行也是一个 {t:''}。 */
export const textToRuns = (text: string): TextRun[] =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((t) => ({ t }));

export interface TextEditorProps {
  node: TextNode;
  theme: Theme;
}

export default function TextEditor({ node, theme }: TextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const updateNode = useDocStore((state) => state.updateNode);
  const stopEdit = useUiStore((state) => state.stopEdit);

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
        onKeyDown={handleKeyDown}
        onBlur={() => stopEdit()}
      />
    </div>
  );
}
