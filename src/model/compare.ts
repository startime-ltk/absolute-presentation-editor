/**
 * v3.15.0：两页差异对比（纯函数、零依赖）。
 *
 * 按节点下标对齐：两页同下标节点都存在且文本（TextNode 的 runs 拼接）不同 → changed；
 * 仅 B 有 → added；仅 A 有 → removed。非文本节点只看「存在性」，不比较内容。
 * 输出行带真实页下标（点击差异行 → 跳到对应页）。
 */

import type { Doc, Node, Slide } from './types';

export type CompareKind = 'changed' | 'added' | 'removed';

export interface CompareRow {
  kind: CompareKind;
  /** 跳到这一页（真实 slides 下标）。 */
  slideIndex: number;
  nodeIndex: number;
  nodeType: string;
  /** 变更/新增时是新文本；删除时是旧文本。 */
  text: string | null;
}

const textOf = (n: Node): string => {
  if (n.type === 'text') return (n.runs ?? []).map((r) => r.t).join('');
  return '';
};

export const compareSlides = (
  a: Slide | undefined,
  b: Slide | undefined,
  aIdx: number,
  bIdx: number,
): CompareRow[] => {
  const rows: CompareRow[] = [];
  const an = a?.nodes ?? [];
  const bn = b?.nodes ?? [];
  const max = Math.max(an.length, bn.length);
  for (let i = 0; i < max; i += 1) {
    const na = an[i];
    const nb = bn[i];
    if (na && nb) {
      if (textOf(na) !== textOf(nb)) {
        rows.push({ kind: 'changed', slideIndex: bIdx, nodeIndex: i, nodeType: nb.type, text: textOf(nb) });
      }
    } else if (nb) {
      rows.push({ kind: 'added', slideIndex: bIdx, nodeIndex: i, nodeType: nb.type, text: textOf(nb) });
    } else if (na) {
      rows.push({ kind: 'removed', slideIndex: aIdx, nodeIndex: i, nodeType: na.type, text: textOf(na) });
    }
  }
  return rows;
};

/** v3.16.0：两文档对比 —— 按页下标逐页 compareSlides，汇总成一份差异列表。 */
export const compareDocs = (a: Doc, b: Doc): CompareRow[] => {
  const rows: CompareRow[] = [];
  const max = Math.max(a.slides.length, b.slides.length);
  for (let i = 0; i < max; i += 1) {
    rows.push(...compareSlides(a.slides[i], b.slides[i], i, i));
  }
  return rows;
};
