/**
 * v3.21.0：批注清单导出（纯函数，零依赖）。
 *
 * 汇总整份文档所有页的批注（含回复与已解决状态）为 Markdown 文本，
 * 供状态栏「批注」面板导出为 .md 文件；不修改文档、不进撤销栈。
 */
import type { Doc } from '../model/types';

export const commentsToMarkdown = (doc: Doc): string => {
  const lines: string[] = [`# ${doc.meta.title} · 批注清单`, ''];
  let total = 0;
  doc.slides.forEach((slide, i) => {
    const comments = slide.comments ?? [];
    if (comments.length === 0) return;
    lines.push(`## 第 ${i + 1} 页`, '');
    for (const c of comments) {
      total += 1;
      lines.push(`- ${c.resolved ? '[x]' : '[ ]'} ${c.text}`);
      for (const r of c.replies ?? []) {
        lines.push(`  - ↳ ${r.text}`);
      }
    }
    lines.push('');
  });
  if (total === 0) lines.push('（无批注）');
  return lines.join('\n').trimEnd() + '\n';
};
