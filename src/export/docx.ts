/**
 * v3.26.8：导出 Word（.docx）—— 极简 OOXML（wordprocessingml）。
 * 把每页的文字（text 节点 runs / 表格 cell 文本）按页转成段落，页与页之间插入分页符。
 * 复用 export/zip.ts 的 buildZip（store 模式），零新增运行时依赖。
 */
import { buildZip } from './zip';
import type { ZipEntry } from './zip';
import type { Doc, TableNode, TextNode } from '../model/types';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const para = (text: string, bold = false): string =>
  `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;

export const exportDocToDocx = (doc: Doc): Uint8Array => {
  const body: string[] = [];
  doc.slides.forEach((slide, i) => {
    body.push(para(`第 ${i + 1} 页`, true));
    for (const node of slide.nodes) {
      if (node.type === 'text') {
        for (const run of (node as TextNode).runs) if (run.t.length > 0) body.push(para(run.t));
      } else if (node.type === 'table') {
        const t = node as TableNode;
        for (const cell of t.cells) for (const line of String(cell.t ?? '').split('\n')) if (line.length > 0) body.push(para(line));
      }
    }
    if (i < doc.slides.length - 1) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  });

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`;

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const enc = new TextEncoder();
  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
  ];
  return buildZip(entries);
};

export const docxFileName = (doc: Doc): string => {
  const raw = (doc.meta.title || '未命名').trim() || '未命名';
  const cleaned = raw.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  return `ape-${cleaned}.docx`;
};
