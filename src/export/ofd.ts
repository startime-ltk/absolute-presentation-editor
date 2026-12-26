/**
 * v3.26.10：导出 OFD（GB/T 33190 版式文档）—— 极简实现，尽力而为。
 * ZIP 结构：OFD.xml → Doc_0/Document.xml → Pages/Page_N/{Page,Content}.xml
 * 每页 = 以文字对象（TextObject）逐个写出该页的文本（位置/字号来自原节点 box）。
 * 用 export/zip.ts 的 buildZip（store 模式）；无字体嵌入 → 阅读器按系统字体回退。
 */
import { buildZip } from './zip';
import type { ZipEntry } from './zip';
import type { Doc, TextNode } from '../model/types';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmlHead = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** px → mm（96dpi）。 */
const mm = (px: number): number => Math.round((px / 96) * 25.4 * 100) / 100;

export const exportDocToOfd = (doc: Doc): Uint8Array => {
  const wmm = mm(doc.page.w);
  const hmm = mm(doc.page.h);
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [];

  // v3.26.12：对象 ID 全文档唯一（原来每页从 10 起 → Page/Layer/TextObject 撞 ID）
  let nextId = 1;
  const pages = doc.slides.map((slide, i) => {
    const pageId = nextId++;
    const layerId = nextId++;
    const texts: string[] = [];
    for (const node of slide.nodes) {
      if (node.type !== 'text') continue;
      const t = node as TextNode;
      const text = t.runs.map((r) => r.t).join('');
      if (!text) continue;
      const bx = mm(t.box.x);
      const by = mm(t.box.y);
      const bw = mm(t.box.w);
      const bh = mm(t.box.h);
      const size = Math.max(1, Math.round((t.style?.size ?? 24) * 0.75 * 100) / 100);
      texts.push(
        `<ofd:TextObject ID="${nextId++}" Boundary="${bx} ${by} ${bw} ${bh}" Font="1" Size="${size}"><ofd:TextCode X="0" Y="0">${esc(text)}</ofd:TextCode></ofd:TextObject>`,
      );
    }
    const contentXml =
      xmlHead +
      `<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016">` +
      `<ofd:Content><ofd:Layer ID="${layerId}">${texts.join('')}</ofd:Layer></ofd:Content></ofd:Page>`;
    const pageXml =
      xmlHead +
      `<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016"><ofd:Area><ofd:PhysicalBox>0 0 ${wmm} ${hmm}</ofd:PhysicalBox></ofd:Area>` +
      `<ofd:Content><ofd:Layer ID="${layerId}" BaseLoc="Content.xml"/></ofd:Content></ofd:Page>`;
    entries.push({ name: `Doc_0/Pages/Page_${i + 1}/Content.xml`, data: enc.encode(contentXml) });
    entries.push({ name: `Doc_0/Pages/Page_${i + 1}/Page.xml`, data: enc.encode(pageXml) });
    return `<ofd:Page ID="${pageId}" BaseLoc="Pages/Page_${i + 1}/Page.xml"/>`;
  });

  const ofdXml =
    xmlHead +
    `<ofd:OFD xmlns:ofd="http://www.ofdspec.org/2016" Version="1.1" DocType="OFD"><ofd:DocBody>` +
    `<ofd:DocInfo><ofd:DocID>ape-ofd-1</ofd:DocID><ofd:Title>${esc(doc.meta.title || '未命名')}</ofd:Title></ofd:DocInfo>` +
    `<ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot></ofd:DocBody></ofd:OFD>`;

  const documentXml =
    xmlHead +
    `<ofd:Document xmlns:ofd="http://www.ofdspec.org/2016">` +
    `<ofd:CommonData><ofd:MaxUnitID>${nextId}</ofd:MaxUnitID><ofd:PageArea><ofd:PhysicalBox>0 0 ${wmm} ${hmm}</ofd:PhysicalBox></ofd:PageArea></ofd:CommonData>` +
    `<ofd:Pages>${pages.join('')}</ofd:Pages></ofd:Document>`;

  entries.push({ name: 'OFD.xml', data: enc.encode(ofdXml) });
  entries.push({ name: 'Doc_0/Document.xml', data: enc.encode(documentXml) });
  return buildZip(entries);
};

export const ofdFileName = (doc: Doc): string => {
  const raw = (doc.meta.title || '未命名').trim() || '未命名';
 const cleaned = raw.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  return `ape-${cleaned}.ofd`;
};
