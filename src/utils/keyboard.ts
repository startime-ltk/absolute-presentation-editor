/**
 * 键盘事件的通用判定。
 *
 * 与 Canvas.tsx 内部的 isTypingTarget() 行为完全一致（见任务书 3.4：
 * 「参考 Canvas.tsx 里已有的 isTypingTarget()，可以抽到 utils/ 复用，但不要改它的行为」）。
 *
 * 这里保留一份同实现而不是让 Canvas 反过来 import：Canvas.tsx 不在本次允许改动的文件
 * 范围内（任务书第 4 节），先复用同一段逻辑，等后续会话把 Canvas 的本地副本删掉即可。
 */

/**
 * 事件源是否属于「正在输入」的控件。
 *
 * 命中时，快捷键必须让路：Ctrl+Z 交给浏览器做原生文本撤销，
 * 否则用户在属性面板输入框里按 Ctrl+Z 会把整个画布的状态撤掉。
 */
export const isTypingTarget = (el: HTMLElement | null): boolean => {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return el.closest('[contenteditable="true"]') !== null;
};
