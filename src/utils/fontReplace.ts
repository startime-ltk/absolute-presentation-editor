/**
 * v3.24.0：字体替换（WPS「字体替换」同类）。
 *
 * 把文档里某字体族的所有引用改成另一字体：主题的 latin/cjk + 各文本节点的
 * style.fontFamily 覆盖。纯函数：返回新 Doc，调用方交 replaceDoc 一步撤销。
 */
import type { Doc } from '../model/types';

export interface FontUsage {
  name: string;
  count: number;
}

/** 列出文档用到的字体族（主题 + 文本节点覆盖），并统计引用次数。 */
export const listFontsUsed = (doc: Doc): FontUsage[] => {
  const map = new Map<string, number>();
  const add = (name: string | undefined): void => {
    if (typeof name !== 'string' || name.trim().length === 0) return;
    map.set(name, (map.get(name) ?? 0) + 1);
  };
  add(doc.theme.fonts.latin);
  add(doc.theme.fonts.cjk);
  for (const slide of doc.slides) {
    for (const n of slide.nodes) {
      if (n.type === 'text' && typeof n.style.fontFamily === 'string') add(n.style.fontFamily);
    }
  }
  return Array.from(map, ([name, count]) => ({ name, count }));
};

/** 把 from 字体族的所有引用替换为 to。找不到 from → 原样返回同一引用。 */
export const replaceFontFamily = (doc: Doc, from: string, to: string): Doc => {
  if (!from || !to || from === to) return doc;
  let changed = false;
  const fonts = { ...doc.theme.fonts };
  if (fonts.latin === from) {
    fonts.latin = to;
    changed = true;
  }
  if (fonts.cjk === from) {
    fonts.cjk = to;
    changed = true;
  }
  const slides = doc.slides.map((slide) => {
    let touched = false;
    const nodes = slide.nodes.map((n) => {
      if (n.type === 'text' && n.style.fontFamily === from) {
        touched = true;
        return { ...n, style: { ...n.style, fontFamily: to } };
      }
      return n;
    });
    return touched ? { ...slide, nodes } : slide;
  });
  if (!changed && slides.every((s, i) => s === doc.slides[i])) return doc;
  return { ...doc, theme: { ...doc.theme, fonts }, slides };
};
