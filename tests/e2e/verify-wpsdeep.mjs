/**
 * tests/e2e/verify-wpsdeep.mjs — v3.6 WPS 深度扩展断言
 *
 * 覆盖：富文本（下划线/删除线/上标/段落/缩进/段后/字体族）；
 *       占位符（应用版式保留文本 + layout 字段 + placeholder 标记）；
 *       动画时间参数（时长/延迟/开始方式）；
 *       图层操作（隐藏/锁定/重命名）。
 */
import { suite, check } from './runner.mjs';
import { sleep } from './cdp.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { docOf, docOfSlides, slide, textNode, shape, tableNode } from './fixtures.mjs';

const centerOf = (c, id) => c.eval(`(() => {
  const el = document.querySelector('[data-node-id="${id}"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

/** v3.22.0：最小 stored-ZIP 构造器（供 OLE / 复杂动画时间轴样本共用）。 */
function zipStored(entries) {
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let n = i;
      for (let k = 0; k < 8; k += 1) n = (n & 1) ? (0xedb88320 ^ (n >>> 1)) : (n >>> 1);
      t[i] = n >>> 0;
    }
    return t;
  })();
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nb = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nb.length, 26);
    locals.push(lh, nb, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nb);
    offset += lh.length + nb.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const PPTX_BASE = {
  '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
  '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>',
  'ppt/presentation.xml': '<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
  'ppt/_rels/presentation.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
};
const PPTX_NS = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const PPTX_GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

/** v3.21.0：含 p:oleObj 嵌入对象的最小 PPTX。 */
function makeOlePptx() {
  return zipStored([
    ...Object.entries(PPTX_BASE),
    ['ppt/slides/slide1.xml', `<?xml version="1.0"?><p:sld ${PPTX_NS}><p:cSld><p:spTree>${PPTX_GRP}<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="嵌入工作表"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="914400" y="914400"/><a:ext cx="3657600" cy="1828800"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/presentationml/2006/ole"><p:oleObj name="Worksheet" progId="Excel.Sheet.12" r:id="rId2"/></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>`],
    ['ppt/slides/_rels/slide1.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="../embeddings/oleObject1.bin"/></Relationships>'],
    ['ppt/embeddings/oleObject1.bin', 'OLE-DUMMY'],
  ].map(([n, s]) => [n, Buffer.from(s, 'utf8')]));
}

/** v3.22.0：含 mainSeq 复杂动画时间轴的最小 PPTX（3 条效果，含同一对象两动画）。 */
function makeTimingPptx() {
  const shape = (id, name, x) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="914400"/><a:ext cx="1828800" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>`;
  const eff = (id, cls, pid, spid, nodeType, dur, delay) =>
    `<p:par><p:cTn id="${id}" presetID="${pid}" presetClass="${cls}" presetSubtype="0" fill="hold" nodeType="${nodeType}">` +
    `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>` +
    `<p:animEffect transition="${cls === 'exit' ? 'out' : 'in'}" filter="fade"><p:cBhvr><p:cTn id="${id + 1}" dur="${dur}"/><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl></p:cBhvr></p:animEffect>` +
    `</p:childTnLst></p:cTn></p:par>`;
  const timing =
    '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>' +
    '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' +
    eff(10, 'entr', '2', '6', 'clickEffect', 500, 100) +
    eff(20, 'exit', '10', '6', 'afterEffect', 300, 200) +
    eff(30, 'emph', '6', '5', 'withEffect', 400, 0) +
    '</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';
  return zipStored([
    ...Object.entries(PPTX_BASE),
    ['ppt/slides/slide1.xml', `<?xml version="1.0"?><p:sld ${PPTX_NS}><p:cSld><p:spTree>${PPTX_GRP}${shape(5, '甲', 914400)}${shape(6, '乙', 3657600)}</p:spTree></p:cSld>${timing}</p:sld>`],
  ].map(([n, s]) => [n, Buffer.from(s, 'utf8')]));
}

export async function runWpsDeep(c) {
  await suite('WPSDEEP 深度扩展', async () => {
    // ── 富文本 ───────────────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('T1', 120, 100, 600, 100, '富文本测试')]));
    await sleep(300);
    const t1 = await centerOf(c, 'T1');
    await c.clickAt(t1.x, t1.y);
    await sleep(250);

    const extButtons = await c.eval(`document.querySelectorAll('[data-text-ext]').length`);
    check('W-1 选中文本 → 富文本控件出现（B/I/U/S/上下标/段落/字体）', extButtons >= 6, { extButtons });

    await c.eval(`(()=>{const d=document.querySelector('[data-font-family]');})()`).catch(()=>{});
    await c.clickSel('[data-text-ext="underline"]');
    await sleep(400);
    await c.clickSel('[data-text-ext="bullet"]');
    await sleep(400);
    const richDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-2 点 U + 项目符号 → style.underline/bullet 落盘',
      richDoc.style.underline === true && richDoc.style.bullet === true, { style: richDoc.style });
    check('W-3 节点文本层有 text-decoration: underline',
      await c.eval(`(()=>{const e=document.querySelector('[data-node-id="T1"]');if(!e)return false;const el=e.querySelector('div[style*="underline"], *');const all=e.querySelectorAll('*');for(const n of all){if(getComputedStyle(n).textDecorationLine.includes('underline'))return true}return false})()`));

    // ── 占位符（应用版式保留文本）────────────────────────────────────────
    await c.loadDoc(docOf([textNode('KEEP', 100, 100, 500, 60, '要保留的标题')]));
    await sleep(300);
    await c.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim().startsWith('版式'));b&&b.click()})()`);
    await sleep(300);
    await c.eval(`(()=>{const b=document.querySelector('[data-layout="cover"]');b&&b.click()})()`);
    await sleep(350);
    const afterLayout = await c.getDoc();
    const layoutDoc = afterLayout.slides[0];
    check('W-4 套用版式 → slide.layout 落盘且含占位符节点',
      layoutDoc.layout === 'cover' && layoutDoc.nodes.some((n) => n.placeholder), {
        layout: layoutDoc.layout, placeholders: layoutDoc.nodes.filter((n) => n.placeholder).map((n) => n.placeholder),
      });

    // ── 动画时间参数 ─────────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('T2', 120, 100, 600, 80, '动画参数')]));
    await sleep(300);
    const t2 = await centerOf(c, 'T2');
    await c.clickAt(t2.x, t2.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-ext-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-anim-ext="bounceIn"]');
    await sleep(400);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-timing-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-anim-timing="after"]');
    await sleep(400);
    const animDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-5 动画参数 → anim + animTrigger 落盘',
      animDoc.anim === 'bounceIn' && animDoc.animTrigger === 'after', { anim: animDoc.anim, trigger: animDoc.animTrigger });

    // ── 图层操作（对象态展开）────────────────────────────────────────────
    await c.loadDoc(docOf([shape('S1', 700, 80, 420, 260), textNode('T3', 120, 100, 600, 80, '图层')]));
    await sleep(300);
    const s1 = await centerOf(c, 'S1');
    await c.clickAt(s1.x, s1.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-node-actions-section]');if(d)d.open=true})()`);
    await sleep(150);
    await c.clickSel('[data-node-action="hide"]');
    await sleep(400);
    const layerDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes.find(n=>n.id==='S1')`);
    check('W-6 图层操作 → 隐藏 S1 落盘且画布不再渲染该节点',
      layerDoc.hidden === true && !(await c.eval(`!!document.querySelector('[data-node-id="S1"]')`)), { hidden: layerDoc.hidden });
    // ── 动画窗格（页面态）────────────────────────────────────────────────
    await c.loadDoc(docOf([
      { ...textNode('A1', 120, 100, 600, 80, '动画A'), anim: 'fadeIn' },
      { ...textNode('A2', 120, 200, 600, 80, '动画B'), anim: 'zoomIn' },
      textNode('A3', 120, 300, 600, 80, '无动画'),
    ]));
    await sleep(300);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-pane]');if(d)d.open=true})()`);
    await sleep(200);
    const paneRows = await c.eval(`document.querySelectorAll('[data-anim-pane-row]').length`);
    check('W-7 动画窗格列出本页 2 个带动画的节点', paneRows === 2, { paneRows });
    await c.eval(`document.querySelector('[data-anim-pane-del="A1"]').click()`);
    await sleep(400);
    const paneAfter = await c.eval(`({
      rows: document.querySelectorAll('[data-anim-pane-row]').length,
      a1: JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes.find(n=>n.id==='A1').anim,
    })`);
    check('W-8 删 A1 动画 → 窗格剩 1 行且文档 anim 清空', paneAfter.rows === 1 && paneAfter.a1 === undefined, paneAfter);
    await c.eval(`document.querySelector('[data-anim-pane-clear]').click()`);
    await sleep(400);
    // ── 复制 / 粘贴 / 直接复制 ─────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('CP', 120, 100, 600, 80, '待复制'), shape('CS', 700, 80, 420, 260)]));
    await sleep(300);
    const cp = await centerOf(c, 'CP');
    await c.clickAt(cp.x, cp.y);
    await sleep(250);
    await c.key('c', 'KeyC', 67, 2); // Ctrl+C
    await sleep(200);
    await c.key('v', 'KeyV', 86, 2); // Ctrl+V
    await sleep(400);
    const cpDoc = await c.getDoc();
    const texts = cpDoc.slides[0].nodes.filter((n) => n.type === 'text');
    check('W-10 Ctrl+C/V → 文本节点从 1 变 2（粘贴偏移 16px）', texts.length === 2, {
      count: texts.length, texts: texts.map((t) => t.t),
    });
    const cpSel = await c.eval(`document.querySelectorAll('.canvas-page [data-node-id]').length`);
    check('W-11 粘贴后画布渲染 3 个节点（原文本 + 原形状 + 粘贴文本）', cpSel === 3, { cpSel });
    // Ctrl+D 直接复制（复制后文本共 3）
    await c.key('d', 'KeyD', 68, 2);
    await sleep(400);
    const cpDoc2 = await c.getDoc();
    const texts2 = cpDoc2.slides[0].nodes.filter((n) => n.type === 'text');
    check('W-12 Ctrl+D → 文本节点 3（原 + 粘贴 + 复制）', texts2.length === 3, { count: texts2.length });

    // ── 缩略图右键菜单 ───────────────────────────────────────────────────
    await c.loadDoc(docOfSlides([
      { id: 'S1', nodes: [textNode('P1', 120, 100, 600, 80, '第一页')] },
      { id: 'S2', nodes: [textNode('P2', 120, 100, 600, 80, '第二页')] },
    ]));
    await sleep(300);
    // 直接派发 contextmenu 到第一个缩略图容器
    await c.eval(`(()=>{const el=document.querySelector('[data-thumb-ctx]');const r=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:r.left+20,clientY:r.top+20}));return true})()`);
    await sleep(200);
    check('W-13 缩略图右键 → 菜单出现（复制页/插入新页/删除页）',
      (await c.eval(`!!document.querySelector('[data-thumbs-ctx-menu]')`)) &&
      (await c.eval(`document.querySelectorAll('[data-thumbs-ctx-menu] button').length`)) >= 3);
    const beforeSlides = (await c.getDoc()).slides.length;
    await c.eval(`(()=>{const b=document.querySelector('[data-ctx-duplicate]');b&&b.click()})()`);
    await sleep(400);
    const afterDup = (await c.getDoc()).slides.length;
    check('W-14 右键「复制页」→ 页数 +1', afterDup === beforeSlides + 1, { beforeSlides, afterDup });

    // ── 图片调整（透明度 / 圆角）───────────────────────────────────────────
    const imgNode = {
      id: 'IMG', type: 'image', box: { x: 100, y: 100, w: 300, h: 200 },
      src: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiLz4=', fit: 'cover',
    };
    await c.loadDoc(docOf([imgNode]));
    await sleep(300);
    const imgPos = await centerOf(c, 'IMG');
    await c.clickAt(imgPos.x, imgPos.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-image-adjust]');if(d)d.open=true})()`);
    await sleep(150);
    check('W-15 选中图片 → 图片调整控件出现',
      (await c.eval(`!!document.querySelector('[data-image-adjust]')`)) &&
      (await c.eval(`document.querySelectorAll('[data-image-adjust] .num-input').length`)) >= 2);
    // 用真实键盘交互：focus → 全选 → 输入 50 → Tab 触发 blur commit
    await c.eval(`(()=>{const el=document.querySelector('[data-image-adjust] .num-input');if(el)el.focus();return true})()`);
    await c.key('a', 'KeyA', 65, 2); // Ctrl+A
    await c.type('50');
    await c.key('Tab', 'Tab', 9);
    await sleep(400);
    const imgDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-16 图片透明度 50% → opacity 落盘', Math.abs((imgDoc.opacity ?? 1) - 0.5) < 0.01, { opacity: imgDoc.opacity });

    // ── 单元格底纹 ───────────────────────────────────────────────────────
    await c.loadDoc(docOf([tableNode('TB', 120, 100, 400, 160)]));
    await sleep(300);
    const tbPos = await centerOf(c, 'TB');
    await c.clickAt(tbPos.x, tbPos.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-table-fill]');if(d)d.open=true})()`);
    await sleep(150);
    check('W-17 选中表格 → 单元格底纹控件出现',
      await c.eval(`!!document.querySelector('[data-table-fill-input]')`));
    // 用原生 setter + input 事件设置颜色输入（React onChange 响应 input 事件）
    await c.eval(`(()=>{const el=document.querySelector('[data-table-fill-input]');const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;setter.call(el,'#ff0000');el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(400);
    const tbDoc = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-18 全表底纹 #ff0000 → 所有 cell.fill 落盘',
      tbDoc.cells.every((cell) => cell.fill === '#ff0000'), { fills: tbDoc.cells.map((c) => c.fill) });
    // 清除底纹
    await c.eval(`document.querySelector('[data-table-fill-clear]').click()`);
    await sleep(400);
    const tbDoc2 = await c.eval(`JSON.parse(localStorage.getItem('ape.doc.v1')).slides[0].nodes[0]`);
    check('W-19 清除底纹 → 所有 cell.fill 为空',
      tbDoc2.cells.every((cell) => cell.fill === undefined), { fills: tbDoc2.cells.map((c) => c.fill) });

    // ── 母版占位符样式 ───────────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('X', 120, 100, 600, 80, '占位')]));
    await sleep(300);
    await c.eval(`(()=>{const d=document.querySelector('[data-master-placeholders]');if(d)d.open=true})()`);
    await sleep(150);
    check('W-20 母版占位符面板出现（标题/副标题/正文）',
      (await c.eval(`document.querySelectorAll('[data-master-ph]').length`)) === 3);
    // 点标题「居中」对齐
    await c.eval(`document.querySelector('[data-master-ph-align="title-center"]').click()`);
    await sleep(400);
    const masterDoc = await c.getDoc();
    check('W-21 母版占位符标题对齐落盘',
      masterDoc.master?.placeholders?.title?.align === 'center', { ph: masterDoc.master?.placeholders });
    // 套用 cover 版式 → 标题节点应用居中（面板异步打开，分两步点）
    await c.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim().startsWith('版式'));b&&b.click();return true})()`);
    await sleep(300);
    const coverClicked = await c.eval(`(()=>{const l=document.querySelector('[data-layout="cover"]');if(l){l.click();return true}return false})()`);
    await sleep(350);
    const applied = await c.getDoc();
    const titleNode = applied.slides[0].nodes.find((n) => n.placeholder === 'title');
    check('W-22 套用版式 → 标题占位符应用母版居中样式',
      coverClicked && !!titleNode && titleNode.style.align === 'center', { coverClicked, align: titleNode?.style.align, nodes: applied.slides[0].nodes.map((n) => n.placeholder) });

    // ── SmartArt 数据编辑窗格 ─────────────────────────────────────────────
    await c.loadDoc(docOf([]));
    await sleep(250);
    await c.clickSel('[data-insert-smartart="true"]');
    await sleep(200);
    await c.clickSel('[data-smartart="process"]');
    await sleep(600);
    const saDoc = await c.getDoc();
    const saGroup = saDoc.slides[0].nodes.find((n) => n.type === 'group' && n.smartArt === 'process');
    check('W-23 插入 SmartArt → group 带 smartArt 标记',
      !!saGroup && saGroup.smartArt === 'process', { smartArt: saGroup?.smartArt });
    // 点画布中 group 中心选中（命中子节点会提升到 group）
    const saPos = await c.eval(`(()=>{const g=document.querySelector('[data-node-type="group"]');if(!g)return null;const r=g.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    if (saPos) { await c.clickAt(saPos.x, saPos.y); await sleep(300); }
    check('W-24 选中 SmartArt → 数据编辑窗格出现',
      (await c.eval(`!!document.querySelector('[data-smartart-data]')`)) &&
      (await c.eval(`document.querySelectorAll('[data-smartart-input]').length`)) >= 1);
    // 编辑第一项文本（真实键盘：focus → Ctrl+A → type → blur）
    const firstInput = await c.eval(`(()=>{const el=document.querySelector('[data-smartart-input]');if(!el)return null;el.focus();return el.getAttribute('data-smartart-input')})()`);
    if (firstInput) {
      await c.key('a', 'KeyA', 65, 2);
      await c.type('新步骤');
      await c.key('Tab', 'Tab', 9);
      await sleep(400);
    }
    const saAfter = await c.getDoc();
    const edited = saAfter.slides[0].nodes.find((n) => n.id === firstInput);
    check('W-25 编辑 SmartArt 数据 → 子节点文本落盘',
      !!edited && edited.runs?.some((r) => r.t === '新步骤'), { text: edited?.runs?.map((r) => r.t) });

    // ── 母版占位符位置（box 覆盖）────────────────────────────────────────
    await c.loadDoc(docOf([textNode('MB', 120, 100, 600, 80, '占位')]));
    await sleep(300);
    await c.eval(`(()=>{const d=document.querySelector('[data-master-placeholders]');if(d)d.open=true})()`);
    await sleep(150);
    const xInput = await c.eval(`(()=>{const el=document.querySelectorAll('[data-master-ph="title"] .num-input')[1]; if(el){el.focus();return true}return false})()`);
    if (xInput) { await c.key('a', 'KeyA', 65, 2); await c.type('111'); await c.key('Tab', 'Tab', 9); await sleep(400); }
    const mdoc = await c.getDoc();
    check('W-26 母版占位符 X 覆盖落盘', mdoc.master?.placeholders?.title?.box?.x === 111, { box: mdoc.master?.placeholders?.title?.box });
    await c.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim().startsWith('版式'));b&&b.click();return true})()`);
    await sleep(300);
    await c.eval(`(()=>{const l=document.querySelector('[data-layout="cover"]');if(l)l.click();return true})()`);
    await sleep(350);
    const applied2 = await c.getDoc();
    const tn2 = applied2.slides[0].nodes.find((n) => n.placeholder === 'title');
    check('W-27 套用版式 → 标题占位符 box 用母版覆盖', !!tn2 && Math.round(tn2.box.x) === 111, { x: tn2?.box.x });

    // ── PPTX 动画时间轴导出 ─────────────────────────────────────────────
    await c.loadDoc(docOf([{ ...textNode('AT', 120, 100, 600, 80, '动画导出'), anim: 'fadeIn', animDuration: 500, animDelay: 200 }]));
    await sleep(300);
    await c.eval(`(() => { window.__wpsdeepPptx = null; if (!window.__wpsdeepPptxPatch) { window.__wpsdeepPptxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__wpsdeepPptx = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-export-pptx="true"]');
    let p64 = null;
    for (let i = 0; i < 60 && !p64; i += 1) {
      p64 = await c.eval(`(async () => { if (!window.__wpsdeepPptx) return null; const u = new Uint8Array(await window.__wpsdeepPptx.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]); return btoa(s); })()`).catch(() => null);
      if (!p64) await sleep(200);
    }
    if (p64) {
      const txt = Buffer.from(p64, 'base64').toString('utf8');
      check('W-28 导出的 PPTX 含 p:timing 与 animEffect', txt.includes('<p:timing>') && txt.includes('animEffect'), { hasTiming: txt.includes('<p:timing>') });
      check('W-29 动画 timing 有 presetClass=entr 与 spTgt spid', /presetClass="entr"/.test(txt) && /p:spTgt spid="\d+"/.test(txt));
      check('W-30 动画时长/延迟写入 p:cTn dur 与 p:cond delay', txt.includes('dur="500"') && txt.includes('delay="200"'));
    } else {
      check('W-28 导出的 PPTX 含 p:timing 与 animEffect', false);
      check('W-29 动画 timing 有 presetClass=entr 与 spTgt spid', false);
      check('W-30 动画时长/延迟写入 p:cTn dur 与 p:cond delay', false);
    }

    // ── 文件菜单（原来是无 onClick 的空壳）─────────────────────────────
    await c.loadDoc(docOf([textNode('FM', 120, 100, 600, 80, '文件菜单')]));
    await sleep(200);
    await c.eval(`document.querySelector('[data-file-menu-trigger="true"]').click()`);
    await sleep(200);
    const fmCount = await c.eval(`document.querySelectorAll('[data-file-menu-item]').length`);
    check('W-31 文件菜单按钮 → 下拉出现 ≥10 项', fmCount >= 10, { fmCount });
    const fmKeys = await c.eval(`Array.from(document.querySelectorAll('[data-file-menu-item]')).map(e=>e.getAttribute('data-file-menu-item')).join(',')`);
    check('W-32 文件菜单含 新建/打开/保存/另存为/导入/导出/打印', /new/.test(fmKeys) && /open/.test(fmKeys) && /save/.test(fmKeys) && /export-pptx/.test(fmKeys) && /print/.test(fmKeys), { fmKeys });
    await c.eval(`document.querySelector('[data-file-menu-item="save"]').click()`);
    await sleep(200);
    check('W-33 点菜单项后菜单关闭', !(await c.eval(`!!document.querySelector('[data-file-menu]')`)));

    // ── 文档标签 × 关闭（原来无 handler）──────────────────────────────
    const beforeClose = (await c.getDoc()).slides[0].nodes.length;
    await c.eval(`document.querySelector('.ape-doctab-close').click()`);
    await sleep(400);
    const afterClose = (await c.getDoc()).slides[0].nodes.length;
    check('W-34 文档标签 × → 清空为新建空白（节点数 0）', beforeClose > 0 && afterClose === 0, { beforeClose, afterClose });

    // ── 无障碍（v3.11.3）──────────────────────────────────────────────
    const a11y = await c.eval(`({
      main: document.querySelector('main')?.getAttribute('aria-label') ?? null,
      fileBtn: document.querySelector('[data-file-menu-trigger="true"]')?.getAttribute('aria-label') ?? null,
      closeBtn: document.querySelector('.ape-doctab-close')?.getAttribute('aria-label') ?? null,
      labels: document.querySelectorAll('[aria-label]').length,
    })`);
    check('W-35 main/文件菜单/关闭按钮有 aria-label', !!a11y.main && a11y.fileBtn === '文件菜单' && a11y.closeBtn === '关闭文档', a11y);
    check('W-36 全页 aria-label 数量 ≥ 10', a11y.labels >= 10, a11y);
    const hasFocusCss = await c.eval(`(() => { for (const s of document.styleSheets) { try { for (const r of s.cssRules) { if (r.cssText && r.cssText.includes(':focus-visible') && r.cssText.includes('outline')) return true; } } catch {} } return false })()`);
    check('W-37 存在全局 :focus-visible 焦点环样式', hasFocusCss);

    // ── SmartArt 原生 OOXML 导出 + 往返（v3.11.4）─────────────────────────
    await c.loadDoc(docOf([]));
    await sleep(200);
    await c.clickSel('[data-insert-smartart="true"]');
    await sleep(200);
    await c.clickSel('[data-smartart="process"]');
    await sleep(400);
    const saRound = await c.getDoc();
    const saTexts = saRound.slides[0].nodes.filter((n) => n.type === 'text').map((n) => (n.runs ?? []).map((r) => r.t).join(''));
    await c.eval(`(() => { window.__saPptx = null; if (!window.__saPptxPatch) { window.__saPptxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__saPptx = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-export-pptx="true"]');
    let sa64 = null;
    for (let i = 0; i < 60 && !sa64; i += 1) {
      sa64 = await c.eval(`(async () => { if (!window.__saPptx) return null; const u = new Uint8Array(await window.__saPptx.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]); return btoa(s); })()`).catch(() => null);
      if (!sa64) await sleep(200);
    }
    const saZip = typeof sa64 === 'string' ? Buffer.from(sa64, 'base64') : null;
    const saTxt = saZip ? saZip.toString('utf8') : '';
    check('W-38 SmartArt 导出含 dgm:relIds / data1.xml 等原生 diagram 部件',
      saTxt.includes('dgm:relIds') && saTxt.includes('diagrams/data1.xml') && saTxt.includes('dgm:dataModel'), null);
    if (saZip) {
      const tmp = path.join(os.tmpdir(), `ape-sa-${process.pid}.pptx`);
      fs.writeFileSync(tmp, saZip);
      await c.setFileInput('[data-pptx-file-input="true"]', tmp);
      await sleep(900);
      const back = await c.getDoc();
      const bg = back.slides[0].nodes.find((n) => n.type === 'group' && n.smartArt === 'process');
      const bTexts = back.slides[0].nodes.filter((n) => n.type === 'text').map((n) => (n.runs ?? []).map((r) => r.t).join(''));
      check('W-39 PPTX 往返保留 SmartArt group', !!bg && bg.smartArt === 'process', { smartArt: bg?.smartArt });
      check('W-40 PPTX 往返保留 SmartArt 子节点文本', bTexts.length >= 3 && saTexts.every((t) => bTexts.includes(t)), { saTexts, bTexts });
    } else {
      check('W-39 PPTX 往返保留 SmartArt group', false);
      check('W-40 PPTX 往返保留 SmartArt 子节点文本', false);
    }

    // ── 大文档性能（v3.11.5）─────────────────────────────────────────────
    const cv = await c.eval(`(() => { const f = document.querySelector('.thumb-frame'); return f ? getComputedStyle(f).contentVisibility : null })()`);
    check('W-41 缩略图启用 content-visibility:auto', cv === 'auto', { cv });
    const big = docOfSlides(Array.from({ length: 60 }, (_, i) =>
      slide(`P${i}`, [textNode(`T${i}`, 120, 120, 600, 80, `第 ${i + 1} 页`)])
    ));
    await c.loadDoc(big);
    await sleep(350);
    const bigState = await c.eval(`({ frames: document.querySelectorAll('.thumb-frame').length, slides: document.querySelectorAll('[data-thumb-index]').length })`);
    check('W-42 60 页大文档：缩略图全部挂载（无虚拟列表丢页）', bigState.frames === 60 && bigState.slides === 60, bigState);

    // ── 占位符画布拖放 + 全页联动（v3.11.6）─────────────────────────────
    const phDoc = docOfSlides([
      slide('PS1', [{ ...textNode('PH1', 120, 120, 600, 80, '首页标题'), placeholder: 'title' }]),
      slide('PS2', [{ ...textNode('PH2', 120, 120, 600, 80, '次页标题'), placeholder: 'title' }]),
    ]);
    await c.loadDoc(phDoc);
    await sleep(300);
    const phCenter = await c.eval(`(() => { const el = document.querySelector('[data-node-id="PH1"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
    if (phCenter) await c.drag(phCenter, 40, 30, { steps: 6 });
    await sleep(350);
    const phAfter = await c.getDoc();
    const p1 = phAfter.slides[0].nodes.find((n) => n.id === 'PH1');
    const p2 = phAfter.slides[1].nodes.find((n) => n.id === 'PH2');
    const mb = phAfter.master?.placeholders?.title?.box;
    check('W-43 占位符画布拖放 → 母版 box 落盘', !!mb && !!p1 && Math.abs(p1.box.x - mb.x) <= 1 && Math.abs(p1.box.y - mb.y) <= 1, { mb, p1: p1?.box });
    check('W-44 全页联动：第 2 页同角色占位符跟上（文字不丢）',
      !!p2 && !!mb && Math.abs(p2.box.x - mb.x) <= 1 && Math.abs(p2.box.y - mb.y) <= 1 &&
      (p2.runs ?? []).some((r) => r.t === '次页标题'), { p2: p2?.box, text: p2?.runs });

    // ── 复用块（v3.12.0）────────────────────────────────────────────────
    await c.loadDoc(docOf([shape('RB', 100, 100, 200, 120, '@accent')]));
    await sleep(250);
    await c.clickSel('[data-node-id="RB"]');
    await sleep(150);
    const nameFocused = await c.eval(`(() => { const d = document.querySelector('[data-reusable-blocks]'); if (d) d.open = true; const i = document.querySelector('[data-block-name]'); if (i) i.focus(); return !!i })()`);
    if (nameFocused) { await c.type('常用块'); }
    await c.clickSel('[data-block-save="true"]');
    await sleep(400);
    const rbDoc = await c.getDoc();
    const rb = rbDoc.blocks?.[0];
    check('W-45 保存选区为复用块（名称+节点快照）', rbDoc.blocks?.length === 1 && rb?.name === '常用块' && rb?.nodes.length >= 1, { blocks: rbDoc.blocks?.length, name: rb?.name, nodes: rb?.nodes.length });
    if (rb) {
      await c.loadDoc({ ...rbDoc, slides: [{ id: 'EMPTY', bg: null, nodes: [] }] });
      await sleep(250);
      await c.eval(`(() => { const d = document.querySelector('[data-reusable-blocks]'); if (d) d.open = true; return true })()`);
      await sleep(150);
      const insBtn = await c.eval(`(() => { const b = document.querySelector('[data-block-insert]'); if (!b) return null; b.click(); return b.getAttribute('data-block-insert') })()`);
      await sleep(400);
      const ins = await c.getDoc();
      check('W-46 插入复用块 → 新页出现节点、块本身还在', ins.slides[0].nodes.length >= 1 && ins.blocks?.length === 1, { insBtn, nodes: ins.slides[0].nodes.length, blocks: ins.blocks?.length });
    } else {
      check('W-46 插入复用块 → 新页出现节点、块本身还在', false);
    }

    // ── 撤销历史持久化隔离（v3.12.1）────────────────────────────────────
    const histIsolated = await c.eval(`localStorage.getItem('ape.history.v1') === null`);
    check('W-47 e2e 端口不写撤销历史持久化（隔离）', histIsolated === true);

    // ── 快捷键一览补全（v3.12.2）─────────────────────────────────────────
    await c.clickSel('[data-shortcut-help-btn]');
    await sleep(200);
    const shortcutKeys = await c.eval(`Array.from(document.querySelectorAll('[data-shortcut-row] .shortcut-key')).map((e) => e.textContent || '')`);
    check('W-48 快捷键一览含 Ctrl+D/G/Shift+G（≥23 条）',
      shortcutKeys.length >= 23 && shortcutKeys.includes('Ctrl+D') && shortcutKeys.includes('Ctrl+G') && shortcutKeys.includes('Ctrl+Shift+G'),
      { count: shortcutKeys.length });
    await c.key('Escape', 'Escape', 27);
    await sleep(150);

    // ── animTrigger 完整映射（v3.13.0）────────────────────────────────────
    await c.loadDoc(docOf([
      { ...textNode('A1', 100, 100, 300, 80, '点击'), anim: 'fadeIn', animTrigger: 'click' },
      { ...textNode('A2', 100, 200, 300, 80, '同时'), anim: 'slideUp', animTrigger: 'with' },
      { ...textNode('A3', 100, 300, 300, 80, '之后'), anim: 'zoomIn', animTrigger: 'after' },
    ]));
    await sleep(250);
    await c.eval(`(() => { window.__trigPptx = null; if (!window.__trigPptxPatch) { window.__trigPptxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__trigPptx = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-export-pptx="true"]');
    let tr64 = null;
    for (let i = 0; i < 60 && !tr64; i += 1) {
      tr64 = await c.eval(`(async () => { if (!window.__trigPptx) return null; const u = new Uint8Array(await window.__trigPptx.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]); return btoa(s); })()`).catch(() => null);
      if (!tr64) await sleep(200);
    }
    const trTxt = typeof tr64 === 'string' ? Buffer.from(tr64, 'base64').toString('utf8') : '';
    check('W-49 animTrigger 映射为 clickEffect/withEffect/afterEffect',
      trTxt.includes('nodeType="clickEffect"') && trTxt.includes('nodeType="withEffect"') && trTxt.includes('nodeType="afterEffect"'), null);

    // ── 复用块引用实例：一处改处处同步（v3.13.1）─────────────────────────
    await c.loadDoc(docOf([textNode('TSRC', 100, 100, 300, 80, '联动块')]));
    await sleep(250);
    await c.clickSel('[data-node-id="TSRC"]');
    await sleep(150);
    const linkFocused = await c.eval(`(() => { const d = document.querySelector('[data-reusable-blocks]'); if (d) d.open = true; const i = document.querySelector('[data-block-name]'); if (i) i.focus(); return !!i })()`);
    if (linkFocused) await c.type('联动块');
    await c.eval(`document.querySelector('[data-block-save]').click()`);
    await sleep(400);
    const linkDoc = await c.getDoc();
    const lb = linkDoc.blocks?.[0];
    if (lb) {
      await c.loadDoc({ ...linkDoc, slides: [{ id: 'L1', bg: null, nodes: [] }, { id: 'L2', bg: null, nodes: [] }] });
      await sleep(250);
      await c.eval(`(() => { const d = document.querySelector('[data-reusable-blocks]'); if (d) d.open = true; document.querySelector('[data-block-insert]').click(); return true })()`);
      await sleep(300);
      await c.clickSel('[data-thumb-index="1"]');
      await sleep(250);
      await c.eval(`(() => { const d = document.querySelector('[data-reusable-blocks]'); if (d) d.open = true; document.querySelector('[data-block-insert]').click(); return true })()`);
      await sleep(300);
      await c.clickSel('[data-thumb-index="0"]');
      await sleep(250);
      const before = await c.getDoc();
      const n1 = before.slides[0].nodes[0];
      const far = before.slides[1].nodes[0];
      const center = await c.eval(`(() => { const el = document.querySelector('[data-node-id="${n1.id}"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
      if (center) await c.drag(center, 30, 20, { steps: 6 });
      await sleep(300);
      const after = await c.getDoc();
      const a1 = after.slides[0].nodes[0];
      const a2 = after.slides[1].nodes[0];
      check('W-50 复用块实例移动 → 另一页同块实例同步位移',
        !!n1 && !!far && !!a1 && !!a2 && a1.blockId === a2.blockId &&
        Math.abs((a1.box.x - n1.box.x) - (a2.box.x - far.box.x)) <= 1 &&
        Math.abs((a1.box.y - n1.box.y) - (a2.box.y - far.box.y)) <= 1 &&
        (a1.box.x - n1.box.x) > 0,
        { d1: a1 && { x: a1.box.x - n1.box.x, y: a1.box.y - n1.box.y }, d2: a2 && { x: a2.box.x - far.box.x, y: a2.box.y - far.box.y } });
      const unlinked = await c.eval(`(() => { const b = document.querySelector('[data-block-unlink]'); if (!b) return false; b.click(); return true })()`);
      await sleep(300);
      const afterUnlink = await c.getDoc();
      check('W-51 断开同步 → 该实例 blockId 消失', unlinked && afterUnlink.slides[0].nodes[0].blockId === undefined, { unlinked, blockId: afterUnlink.slides[0].nodes[0].blockId });
    } else {
      check('W-50 复用块实例移动 → 另一页同块实例同步位移', false);
      check('W-51 断开同步 → 该实例 blockId 消失', false);
    }

    // ── 功能深度：表格公式（v3.14.0）─────────────────────────────────────
    const tb = tableNode('TBL', 100, 100, 360, 120);
    tb.cells[0] = { t: '10' };
    tb.cells[3] = { t: '20' };
    await c.loadDoc(docOf([tb]));
    await sleep(250);
    const c0 = await c.eval(`(() => { const el = document.querySelector('[data-cell-index="2"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
    if (c0) {
      await c.dblclickAt(c0.x, c0.y);
      await sleep(180);
      await c.eval(`(() => { const el = document.querySelector('[data-cell-editor="true"] [contenteditable]'); if (!el) return false; el.focus(); el.innerText = '=SUM(A1:A2)'; el.dispatchEvent(new Event('input', { bubbles: true })); return el.innerText })()`);
      await c.esc();
      await sleep(300);
    }
    const formulaDoc = await c.getDoc();
    const fcell = formulaDoc.slides[0].nodes[0].cells[2];
    check('W-52 表格公式 =SUM(A1:A2) → 显示 30 且保留原式', fcell.t === '30' && fcell.formula === '=SUM(A1:A2)', fcell);

    // ── 功能深度：图表数据表（v3.14.0）───────────────────────────────────
    const ch = { id: 'CH', type: 'chart', box: { x: 100, y: 100, w: 400, h: 260 }, chart: 'bar', data: [{ label: 'A', value: 30 }] };
    await c.loadDoc(docOf([ch]));
    await sleep(250);
    await c.clickSel('[data-node-id="CH"]');
    await sleep(150);
    const chartOpened = await c.eval(`(() => { const d = document.querySelector('[data-chart-table-section]'); if (d) d.open = true; return !!d })()`);
    if (chartOpened) {
      await c.eval(`document.querySelector('[data-chart-add]').click()`);
      await sleep(150);
      await c.eval(`(() => {
        const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
        const l = document.querySelector('[data-chart-label="1"]');
        const v = document.querySelector('[data-chart-value="1"]');
        if (l) set(l, 'B');
        if (v) set(v, '70');
        return !!(l && v);
      })()`);
      await sleep(250);
    }
    const chartDoc = await c.getDoc();
    check('W-53 图表数据表：添加行并改类别/数值落盘',
      chartDoc.slides[0].nodes[0].data.length === 2 &&
      chartDoc.slides[0].nodes[0].data[1].label === 'B' && chartDoc.slides[0].nodes[0].data[1].value === 70,
      chartDoc.slides[0].nodes[0].data);

    // ── 功能深度：多母版与主题继承（v3.14.0）─────────────────────────────
    const mDoc = docOf([textNode('MT', 100, 100, 300, 80, '母版文本')]);
    mDoc.master = { id: 'm1', name: '母版一', footer: 'F1', theme: { ...mDoc.theme, colors: { ...mDoc.theme.colors, accent: '#0e7490' } } };
    mDoc.masters = [
      mDoc.master,
      { id: 'm2', name: '母版二', footer: 'F2', theme: { ...mDoc.theme, colors: { ...mDoc.theme.colors, accent: '#b83262' } } },
    ];
    await c.loadDoc(mDoc);
    await sleep(250);
    await c.eval(`(() => { const d = document.querySelector('[data-masters-panel]'); if (d) d.open = true; return true })()`);
    await sleep(150);
    await c.eval(`document.querySelector('[data-master-switch="m2"]').click()`);
    await sleep(250);
    const switched = await c.getDoc();
    check('W-54 切换母版 → master 与主题一起继承', switched.master?.id === 'm2' && switched.theme.colors.accent === '#b83262', { id: switched.master?.id, accent: switched.theme.colors.accent });
    await c.eval(`document.querySelector('[data-master-add]').click()`);
    await sleep(250);
    const added = await c.getDoc();
    check('W-55 新建母版（继承当前主题）', added.masters?.length === 3 && added.master?.theme?.colors?.accent === '#b83262', { count: added.masters?.length });

    // ── 功能深度：SmartArt 层级升级/降级（v3.14.0）───────────────────────
    await c.loadDoc(docOf([]));
    await sleep(200);
    await c.clickSel('[data-insert-smartart="true"]');
    await sleep(150);
    await c.clickSel('[data-smartart="process"]');
    await sleep(600);
    const saLvlDoc = await c.getDoc();
    const saGrp = saLvlDoc.slides[0].nodes.find((n) => n.type === 'group' && n.smartArt === 'process');
    const firstChild = saLvlDoc.slides[0].nodes.find(
      (n) => saGrp?.children.includes(n.id) && n.type === 'text'
    )?.id;
    if (firstChild) {
      const saPos = await c.eval(`(() => { const g = document.querySelector('[data-node-type="group"]'); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
      if (saPos) { await c.clickAt(saPos.x, saPos.y); await sleep(250); }
      await c.eval(`(() => { const b = document.querySelector('[data-smartart-demote="${firstChild}"]'); if (b) b.click(); return !!b })()`);
      await sleep(250);
    }
    const lvlDoc = await c.getDoc();
    const lvlChild = lvlDoc.slides[0].nodes.find((n) => n.id === firstChild);
    check('W-56 SmartArt 降级 → style.level=1 且字号缩小',
      !!lvlChild && lvlChild.style?.level === 1 && lvlChild.style?.size === 16,
      { firstChild, level: lvlChild?.style?.level, size: lvlChild?.style?.size });

    // ── 第三方 PPTX 导入保真（v3.14.1）───────────────────────────────────
    const capturePptx = async (flag) => {
      await c.eval(`(() => { window.__impPptx = null; if (!window.__impPptxPatch) { window.__impPptxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__impPptx = b; return orig.call(URL, b); }; } return true; })()`);
      await c.clickSel('[data-export-pptx="true"]');
      let b64 = null;
      for (let i = 0; i < 60 && !b64; i += 1) {
        b64 = await c.eval(`(async () => { if (!window.__impPptx) return null; const u = new Uint8Array(await window.__impPptx.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]); return btoa(s); })()`).catch(() => null);
        if (!b64) await sleep(200);
      }
      return typeof b64 === 'string' ? Buffer.from(b64, 'base64') : null;
    };

    // W-57：把 APEX1 元数据前缀抹掉，模拟外部 PPTX 的 dgm:dataModel
    await c.loadDoc(docOf([]));
    await sleep(200);
    await c.clickSel('[data-insert-smartart="true"]');
    await sleep(150);
    await c.clickSel('[data-smartart="process"]');
    await sleep(400);
    const extZip = await capturePptx();
    if (extZip) {
      const extStr = extZip.toString('latin1').replace(/APEX1:/g, 'NONE1:');
      const tmp = path.join(os.tmpdir(), `ape-ext-sa-${process.pid}.pptx`);
      fs.writeFileSync(tmp, Buffer.from(extStr, 'latin1'));
      await c.setFileInput('[data-pptx-file-input="true"]', tmp);
      await sleep(900);
      const extDoc = await c.getDoc();
      const extGrp = extDoc.slides[0].nodes.find((n) => n.type === 'group' && n.smartArt === 'process');
      const extTexts = extDoc.slides[0].nodes.filter((n) => n.type === 'text').map((n) => (n.runs ?? []).map((r) => r.t).join(''));
      check('W-57 外部 SmartArt（无 APE 元数据）→ 还原 SmartArt 组与文本',
        !!extGrp && extTexts.some((t) => t.includes('步骤 1')), { smartArt: extGrp?.smartArt, texts: extTexts });
    } else {
      check('W-57 外部 SmartArt（无 APE 元数据）→ 还原 SmartArt 组与文本', false);
    }

    // W-58：导出含 3 种触发方式的动画 → 导入还原 anim/animTrigger/dur/delay
    await c.loadDoc(docOf([
      { ...textNode('IA1', 100, 100, 300, 80, '点击'), anim: 'fadeIn', animTrigger: 'click', animDuration: 500, animDelay: 0 },
      { ...textNode('IA2', 100, 200, 300, 80, '同时'), anim: 'slideUp', animTrigger: 'with', animDuration: 400, animDelay: 50 },
      { ...textNode('IA3', 100, 300, 300, 80, '之后'), anim: 'zoomIn', animTrigger: 'after', animDuration: 300, animDelay: 100 },
    ]));
    await sleep(250);
    const animZip = await capturePptx();
    if (animZip) {
      const tmp = path.join(os.tmpdir(), `ape-ext-anim-${process.pid}.pptx`);
      fs.writeFileSync(tmp, animZip);
      await c.setFileInput('[data-pptx-file-input="true"]', tmp);
      await sleep(900);
      const animDoc = await c.getDoc();
      const imported = animDoc.slides[0].nodes;
      check('W-58 外部 p:timing → 还原 anim / animTrigger / dur / delay',
        imported.length === 3 &&
        imported[0].anim === 'fadeIn' && imported[0].animTrigger === 'click' && imported[0].animDuration === 500 &&
        imported[1].anim === 'slideUp' && imported[1].animTrigger === 'with' && imported[1].animDelay === 50 &&
        imported[2].anim === 'zoomIn' && imported[2].animTrigger === 'after' && imported[2].animDelay === 100,
        imported.map((n) => ({ anim: n.anim, trigger: n.animTrigger, dur: n.animDuration, delay: n.animDelay })));
    } else {
      check('W-58 外部 p:timing → 还原 anim / animTrigger / dur / delay', false);
    }

    // ── 表格条件格式（v3.14.1）───────────────────────────────────────────
    const cf = tableNode('CF', 100, 100, 360, 120);
    cf.cells[0] = { t: '10' }; cf.cells[1] = { t: '20' }; cf.cells[2] = { t: '30' };
    await c.loadDoc(docOf([cf]));
    await sleep(250);
    await c.clickSel('[data-node-id="CF"]');
    await sleep(150);
    await c.eval(`(() => { const d = document.querySelector('[data-cond-format-section]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`(() => {
      const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('[data-cond-value]'), '15');
      document.querySelector('[data-cond-apply]').click();
      return true;
    })()`);
    await sleep(300);
    const cfDoc = await c.getDoc();
    const cfNode = cfDoc.slides[0].nodes[0];
    const cfCells = cfNode.cells;
    const rule = cfNode.condRules?.[0];
    // v3.14.3：规则存 condRules（不再写死单元格 fill），渲染时实时算底纹
    const renderedFill = await c.eval(`(() => {
      const hit = document.querySelector('[data-cell-index="2"]');
      const miss = document.querySelector('[data-cell-index="0"]');
      return {
        hit: hit ? getComputedStyle(hit).backgroundColor : null,
        miss: miss ? getComputedStyle(miss).backgroundColor : null,
      };
    })()`);
    check('W-59 动态条件格式 → condRules 落盘且命中单元格实时上底纹',
      !!rule && rule.op === 'gt' && rule.value === 15 &&
      cfCells[0].fill === undefined &&
      renderedFill.hit !== null && renderedFill.hit !== 'rgba(0, 0, 0, 0)' && renderedFill.hit !== 'transparent' &&
      (renderedFill.miss === 'rgba(0, 0, 0, 0)' || renderedFill.miss === 'transparent'),
      { rule, renderedFill });

    // ── 功能深度：图表趋势线 / 组合图次轴 / 路径动画（v3.14.2）──────────
    const anChart = {
      id: 'ANCH', type: 'chart', box: { x: 100, y: 100, w: 400, h: 260 }, chart: 'bar',
      data: [{ label: 'A', value: 10 }, { label: 'B', value: 20 }, { label: 'C', value: 30 }],
    };
    await c.loadDoc(docOf([anChart]));
    await sleep(250);
    await c.clickSel('[data-node-id="ANCH"]');
    await sleep(150);
    await c.eval(`(() => { const d = document.querySelector('[data-chart-analysis]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`document.querySelector('[data-chart-trendline]').click()`);
    await sleep(250);
    const trendInfo = await c.eval(`({
      count: document.querySelectorAll('[data-chart-role="trendline"]').length,
      html: document.documentElement.innerHTML.includes('ape-anim'),
    })`);
    const trendDoc = await c.getDoc();
    check('W-60 趋势线开关 → 画布出现 trendline part 且落盘', trendDoc.slides[0].nodes[0].trendline === true && trendInfo.count >= 1, trendInfo);

    await c.eval(`document.querySelector('[data-chart-combo]').click()`);
    await sleep(250);
    const comboInfo = await c.eval(`({
      segs: document.querySelectorAll('[data-chart-role="secondary-segment"]').length,
      axis: document.querySelectorAll('[data-chart-role="secondary-axis"]').length,
    })`);
    const comboDoc = await c.getDoc();
    check('W-61 组合图次轴 → 次折线 + 次轴标签 + 数据落盘',
      !!comboDoc.slides[0].nodes[0].secondaryData && comboDoc.slides[0].nodes[0].secondaryData.length === 3 &&
      comboInfo.segs >= 2 && comboInfo.axis >= 1, comboInfo);

    const comboZip = await capturePptx();
    if (comboZip) {
      const cxml = comboZip.toString('utf8');
      check('W-62 PPTX 导出含 c:trendline 与右侧次坐标轴',
        cxml.includes('<c:trendline>') && cxml.includes('<c:axPos val="r"/>'), null);
    } else {
      check('W-62 PPTX 导出含 c:trendline 与右侧次坐标轴', false);
    }

    await c.loadDoc(docOf([textNode('PN', 100, 100, 300, 80, '路径动画')]));
    await sleep(200);
    await c.clickSel('[data-node-id="PN"]');
    await sleep(150);
    await c.eval(`(() => { const d = document.querySelector('[data-anim-ext-section]'); if (d) d.open = true; return true })()`);
    await sleep(120);
    await c.eval(`document.querySelector('[data-anim-ext="pathLine"]').click()`);
    await sleep(250);
    const pathDoc = await c.getDoc();
    const pathHtml = await c.exportHtml('[data-export="true"]');
    check('W-63 路径动画 pathLine → 落盘且导出 HTML 含 keyframes',
      pathDoc.slides[0].nodes[0].anim === 'pathLine' && pathHtml.includes('ape-anim-pathLine'), null);

    // ── 平滑 Morph 切换（v3.15.0）────────────────────────────────────────
    await c.loadDoc(docOf([textNode('MT1', 100, 100, 300, 80, '第一页')]));
    await sleep(200);
    await c.eval(`(()=>{const d=document.querySelector('[data-transition-ext-section]');if(d)d.open=true})()`);
    await sleep(120);
    const morphBtn = await c.eval(`!!document.querySelector('[data-transition-ext="morph"]')`);
    await c.eval(`document.querySelector('[data-transition-ext="morph"]').click()`);
    await sleep(250);
    const morphDoc = await c.getDoc();
    check('W-64 平滑 Morph 切换 → 按钮存在且 transition 落盘',
      morphBtn && morphDoc.slides[0].transition === 'morph', { morphBtn, transition: morphDoc.slides[0].transition });

    // ── 审阅对比面板（v3.15.0）───────────────────────────────────────────
    await c.loadDoc(docOfSlides([
      slide('CA', [textNode('CA1', 100, 100, 300, 80, '第一页内容 A'), shape('CAS', 400, 100, 100, 100, '@accent')]),
      slide('CB', [textNode('CB1', 100, 100, 300, 80, '第二页内容 B')]),
    ]));
    await sleep(250);
    await c.clickSel('[data-compare-btn="true"]');
    await sleep(250);
    const cmp = await c.eval(`({
      open: !!document.querySelector('[data-compare-panel="true"]'),
      rows: document.querySelectorAll('[data-compare-row]').length,
      kinds: Array.from(document.querySelectorAll('[data-compare-row] [data-kind]')).map((e) => e.getAttribute('data-kind')),
    })`);
    check('W-65 审阅对比 → 面板打开且差异行列出变更/删除',
      cmp.open && cmp.rows >= 2 && cmp.kinds.includes('changed') && cmp.kinds.includes('removed'), cmp);
    await c.key('Escape', 'Escape', 27);
    await sleep(150);

    // ── 富文本粘贴（v3.15.0）─────────────────────────────────────────────
    await c.loadDoc(docOf([textNode('RT', 100, 100, 500, 80, '原有文本')]));
    await sleep(250);
    const rtCenter = await c.eval(`(() => { const el = document.querySelector('[data-node-id="RT"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
    if (rtCenter) await c.dblclickAt(rtCenter.x, rtCenter.y);
    await sleep(250);
    const evt = await c.eval(`(() => {
      const el = document.querySelector('[data-text-editor="true"] [contenteditable]');
      if (!el) return false;
      const ev = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { getData: (fmt) => fmt === 'text/html' ? '<b>粗体</b><i>斜体</i><span style="color:rgb(190,50,98)">彩色</span>' : '粗体斜体彩色' } });
      el.dispatchEvent(ev);
      return true;
    })()`);
    await sleep(300);
    const rtDoc = await c.getDoc();
    const rtRuns = rtDoc.slides[0].nodes.find((n) => n.id === 'RT').runs;
    const joined = rtRuns.map((r) => r.t).join('');
    check('W-66 富文本粘贴 → 保留粗体/斜体/颜色 runs',
      evt && joined === '粗体斜体彩色' &&
      rtRuns.some((r) => r.t === '粗体' && r.b === true) &&
      rtRuns.some((r) => r.t === '斜体' && r.i === true) &&
      rtRuns.some((r) => r.t === '彩色' && r.color === '#be3262'),
      { joined, runs: rtRuns });

    // ── 动态条件格式导出一致性（v3.15.0）─────────────────────────────────
    const cfExp = tableNode('CFX', 100, 100, 360, 120);
    cfExp.cells[0] = { t: '10' };
    cfExp.cells[1] = { t: '20' };
    cfExp.cells[2] = { t: '30' };
    cfExp.condRules = [{ id: 'cr-x', op: 'gt', value: 15, fill: '#e6f4f7' }];
    await c.loadDoc(docOf([cfExp]));
    await sleep(300);
    const cfHtml = await c.exportHtml('[data-export="true"]');
    check('W-67 导出 HTML 含动态条件格式底纹（命中单元格实时上色）',
      (cfHtml || '').toLowerCase().includes('e6f4f7'), null);
    const cfZip = await capturePptx();
    if (cfZip) {
      const cxml = cfZip.toString('utf8');
      check('W-68 导出 PPTX 含动态条件格式 tcPr solidFill',
        cxml.includes('<a:tcPr><a:solidFill>') && cxml.includes('E6F4F7'), null);
    } else {
      check('W-68 导出 PPTX 含动态条件格式 tcPr solidFill', false);
    }

    // ── 主题编辑器（v3.16.0）───────────────────────────────────────────────
    await c.loadDoc(docOf([shape('TS1', 100, 100, 200, 120, '@accent')]));
    await sleep(250);
    await c.eval(`(() => { const d = document.querySelector('[data-theme-editor]'); if (d) d.open = true; return !!d })()`);
    const hadThemeEditor = await c.eval(`!!document.querySelector('[data-theme-color="accent"]')`);
    await c.eval(`(() => { const el = document.querySelector('[data-theme-color="accent"]'); if (!el) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '#b83262'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`);
    await sleep(300);
    const teDoc = await c.getDoc();
    await c.eval(`(() => { const el = document.querySelector('[data-theme-font-latin]'); if (!el) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'Georgia'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`);
    await sleep(300);
    const teDoc2 = await c.getDoc();
    check('W-69 主题编辑器 → 改强调色/西文字体落盘 doc.theme',
      hadThemeEditor && teDoc.theme.colors.accent === '#b83262' && teDoc2.theme.fonts.latin === 'Georgia',
      { hadThemeEditor, accent: teDoc.theme.colors.accent, latin: teDoc2.theme.fonts.latin });

    // ── 图表 CSV 批量导入（v3.16.0）────────────────────────────────────────
    const chCsv = { id: 'CHC', type: 'chart', box: { x: 100, y: 100, w: 400, h: 260 }, chart: 'bar', data: [{ label: 'A', value: 30 }] };
    await c.loadDoc(docOf([chCsv]));
    await sleep(250);
    await c.clickSel('[data-node-id="CHC"]');
    await sleep(200);
    await c.eval(`(() => { const d = document.querySelector('[data-chart-csv-import]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`(() => {
      const el = document.querySelector('[data-chart-csv-input]');
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, '甲\\t10\\n乙\\t20\\n"丙,丁"\\t30');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    await c.eval(`document.querySelector('[data-chart-csv-apply]').click()`);
    await sleep(300);
    const csvDoc = await c.getDoc();
    const csvData = csvDoc.slides[0].nodes[0].data;
    check('W-70 图表 CSV 批量导入 → Tab 分隔 + 引号 CSV 解析 3 行',
      csvData.length === 3 && csvData[0].label === '甲' && csvData[0].value === 10 &&
      csvData[1].label === '乙' && csvData[1].value === 20 &&
      csvData[2].label === '丙,丁' && csvData[2].value === 30, csvData);

    // ── 表格公式 UI 补全（v3.16.0）─────────────────────────────────────────
    const tfm = tableNode('TFM', 100, 100, 360, 120);
    tfm.cells[0] = { t: '10' };
    tfm.cells[1] = { t: '20', formula: '=A1*2' };
    tfm.cells[3] = { t: '15' };
    await c.loadDoc(docOf([tfm]));
    await sleep(250);
    const fcell1 = await c.eval(`(() => { const el = document.querySelector('.canvas-page [data-cell-index="1"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (fcell1) { await c.clickAt(fcell1.x, fcell1.y); await sleep(250); }
    const refCount = await c.eval(`document.querySelectorAll('.canvas-page [data-formula-ref="true"]').length`);
    await c.eval(`(() => { const d = document.querySelector('[data-formula-tools]'); if (d) d.open = true; return !!d })()`);
    const ftext = await c.eval(`document.querySelector('[data-formula-text]') ? document.querySelector('[data-formula-text]').textContent : null`);
    check('W-71 公式引用着色 → 选区焦点格为公式时引用的格被描边',
      refCount === 1 && ftext === '=A1*2', { refCount, ftext });
    await c.eval(`document.querySelector('[data-formula-copy-down]').click()`);
    await sleep(300);
    const tfmDoc = await c.getDoc();
    check('W-72 复制公式到下格 → 引用按位移改写 =A2*2 且值 30',
      tfmDoc.slides[0].nodes[0].cells[4].formula === '=A2*2' && tfmDoc.slides[0].nodes[0].cells[4].t === '30',
      tfmDoc.slides[0].nodes[0].cells[4]);

    const tfe = tableNode('TFE', 100, 100, 360, 120);
    tfe.cells[0] = { t: '10' };
    tfe.cells[1] = { t: '#ERROR', formula: '=A1/0' };
    await c.loadDoc(docOf([tfe]));
    await sleep(250);
    const ecell = await c.eval(`(() => { const el = document.querySelector('.canvas-page [data-cell-index="1"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (ecell) { await c.clickAt(ecell.x, ecell.y); await sleep(250); }
    await c.eval(`(() => { const d = document.querySelector('[data-formula-tools]'); if (d) d.open = true; return !!d })()`);
    const ferr = await c.eval(`document.querySelector('[data-formula-error]') ? document.querySelector('[data-formula-error]').textContent : null`);
    check('W-73 公式错误提示 → #ERROR 时显示错误提示', !!ferr && ferr.includes('#ERROR'), ferr);

    // ── 图片滤镜 / 边框 / 圆角预设（v3.16.0）──────────────────────────────
    const imgFx = { id: 'IFX', type: 'image', box: { x: 100, y: 100, w: 300, h: 200 }, src: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiLz4=', fit: 'cover' };
    await c.loadDoc(docOf([imgFx]));
    await sleep(300);
    const ifxPos = await centerOf(c, 'IFX');
    await c.clickAt(ifxPos.x, ifxPos.y);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-image-effects]');if(d)d.open=true})()`);
    await c.eval(`document.querySelector('[data-image-filter="grayscale"]').click()`);
    await sleep(250);
    await c.eval(`document.querySelector('[data-image-border="3"]').click()`);
    await sleep(250);
    await c.eval(`document.querySelector('[data-image-radius="16"]').click()`);
    await sleep(300);
    const ifxDoc = await c.getDoc();
    const ifxNode = ifxDoc.slides[0].nodes[0];
    const ifxHtml = await c.exportHtml('[data-export="true"]');
    check('W-74 图片滤镜/边框/圆角预设 → 落盘 + 导出含 filter/border',
      ifxNode.filter === 'grayscale' && ifxNode.borderWidth === 3 && ifxNode.radius === 16 &&
      ifxHtml.includes('grayscale(1)') && ifxHtml.includes('border:3px solid'),
      { filter: ifxNode.filter, borderWidth: ifxNode.borderWidth, radius: ifxNode.radius });

    // ── 两文档对比（v3.16.0）───────────────────────────────────────────────
    const cdA = docOfSlides([
      slide('CDA', [textNode('CDA1', 100, 100, 300, 80, '第一页文本 v1')]),
      slide('CDB', [textNode('CDB1', 100, 100, 300, 80, '第二页文本')]),
    ]);
    await c.loadDoc(cdA);
    await sleep(250);
    const otherDoc = docOfSlides([
      slide('CDX', [textNode('CDX1', 100, 100, 300, 80, '第一页文本 v2')]),
      slide('CDY', [textNode('CDY1', 100, 100, 300, 80, '第二页文本'), textNode('CDY2', 400, 100, 200, 60, '新增段落')]),
    ]);
    const apeFile = path.join(os.tmpdir(), 'ape-compare-test.ape');
    fs.writeFileSync(apeFile, JSON.stringify({ format: 'ape-project', version: 1, doc: otherDoc }, null, 2), 'utf8');
    await c.clickSel('[data-compare-btn="true"]');
    await sleep(200);
    await c.setFileInput('[data-compare-file-input]', apeFile);
    await sleep(500);
    const cdv = await c.eval(`({
      rows: document.querySelectorAll('[data-compare-doc-row]').length,
      name: document.querySelector('[data-compare-doc-name]') ? document.querySelector('[data-compare-doc-name]').textContent : null,
    })`);
    check('W-75 两文档对比 → 读 .ape 文件并列出跨文档差异', cdv.rows >= 2 && !!cdv.name, cdv);
    await c.key('Escape', 'Escape', 27);
    await sleep(150);

    // ── 功能深度第五波（v3.17.0）──────────────────────────────────────────
    await c.loadDoc(docOf([shape('SH1', 100, 100, 200, 120, '@accent')]));
    await sleep(250);
    const shPos = await centerOf(c, 'SH1');
    await c.clickAt(shPos.x, shPos.y);
    await sleep(200);
    await c.eval(`(()=>{const d=document.querySelector('[data-node-effects]');if(d)d.open=true})()`);
    await c.eval(`document.querySelector('[data-node-shadow="md"]').click()`);
    await sleep(250);
    const shDoc2 = await c.getDoc();
    const shHtml = await c.exportHtml('[data-export="true"]');
    check('W-76 对象阴影预设 → shadow 落盘 + 导出含 box-shadow',
      shDoc2.slides[0].nodes[0].shadow === 'md' && shHtml.includes('box-shadow'),
      { shadow: shDoc2.slides[0].nodes[0].shadow });

    await c.loadDoc(docOf([shape('GR1', 100, 100, 200, 120, '@accent')]));
    await sleep(250);
    const grPos = await centerOf(c, 'GR1');
    await c.clickAt(grPos.x, grPos.y);
    await sleep(200);
    await c.eval(`(()=>{const d=document.querySelector('[data-shape-gradient]');if(d)d.open=true})()`);
    await c.eval(`document.querySelector('[data-shape-gradient-toggle]').click()`);
    await sleep(250);
    const grDoc = await c.getDoc();
    const grHtml = await c.exportHtml('[data-export="true"]');
    check('W-77 形状渐变填充 → gradient 落盘 + 导出含 linear-gradient',
      !!grDoc.slides[0].nodes[0].gradient && grHtml.includes('linear-gradient(135deg'),
      grDoc.slides[0].nodes[0].gradient);

    await c.loadDoc(docOfSlides([slide('HDA', [textNode('HDA1', 100, 100, 300, 80, '隐藏页')]), slide('HDB', [textNode('HDB1', 100, 100, 300, 80, '正常页')])]));
    await sleep(250);
    await c.eval(`document.querySelector('[data-slide-hidden="true"]').click()`);
    await sleep(250);
    const hdDoc = await c.getDoc();
    const hdHtml = await c.exportHtml('[data-export="true"]');
    check('W-78 隐藏幻灯片 → slide.hidden 落盘 + 导出 data-hidden 且 runtime 过滤',
      hdDoc.slides[0].hidden === true && hdHtml.includes('data-hidden="true"') && hdHtml.includes("getAttribute('data-hidden')"),
      { hidden: hdDoc.slides[0].hidden });

    const afText = '很长的一段文字'.repeat(12);
    await c.loadDoc(docOf([textNode('AF1', 100, 100, 200, 60, afText, 24)]));
    await sleep(250);
    const afPos = await centerOf(c, 'AF1');
    await c.clickAt(afPos.x, afPos.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-text-autofit="true"]').click()`);
    await sleep(300);
    const afDoc = await c.getDoc();
    const afFs = await c.eval(`(() => { const el = Array.from(document.querySelectorAll('[data-node-id="AF1"] div')).find(d => d.style.fontSize); return el ? el.style.fontSize : null; })()`);
    check('W-79 文本框自动适应 → autofit 落盘且字号缩小',
      afDoc.slides[0].nodes[0].style.autofit === true && afFs !== null && parseFloat(afFs) < 24,
      { afFs, autofit: afDoc.slides[0].nodes[0].style.autofit });

    await c.eval(`(() => { const el = document.querySelector('[data-numfield="text-padding"]'); if (!el) return false; el.focus(); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '12'); el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); return true; })()`);
    await sleep(300);
    const padDoc = await c.getDoc();
    const padVal = await c.eval(`(() => { const el = Array.from(document.querySelectorAll('[data-node-id="AF1"] div')).find(d => d.style.padding); return el ? el.style.padding : null; })()`);
    check('W-80 文本框内边距 → padding 落盘 + 样式生效',
      padDoc.slides[0].nodes[0].style.padding === 12 && padVal !== null && padVal.includes('12px'),
      { padding: padDoc.slides[0].nodes[0].style.padding, padVal });

    // ── 功能深度第六波（v3.18.0）──────────────────────────────────────────
    await c.loadDoc(docOf([shape('PS1', 100, 100, 300, 200, '@accent')]));
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-page-size]');if(d)d.open=true;return !!d})()`);
    await c.eval(`document.querySelector('[data-page-size-preset="4:3"]').click()`);
    await sleep(300);
    const pgDoc1 = await c.getDoc();
    check('W-81 画布尺寸预设 → page 1024×768，元素不缩放',
      pgDoc1.page.w === 1024 && pgDoc1.page.h === 768 && pgDoc1.slides[0].nodes[0].box.w === 300,
      { page: pgDoc1.page, w: pgDoc1.slides[0].nodes[0].box.w });
    await c.eval(`(() => { const el = document.querySelector('[data-page-scale-elements]'); if (!el) return false; el.click(); return true })()`);
    await c.eval(`document.querySelector('[data-page-size-preset="16:9"]').click()`);
    await sleep(300);
    const pgDoc2 = await c.getDoc();
    check('W-82 画布尺寸 + 缩放元素 → 1280×720 且节点 box 按比例缩放',
      pgDoc2.page.w === 1280 && pgDoc2.page.h === 720 &&
      pgDoc2.slides[0].nodes[0].box.x === 125 && pgDoc2.slides[0].nodes[0].box.w === 375,
      pgDoc2.slides[0].nodes[0].box);

    await c.loadDoc(docOf([shape('AL1', 100, 100, 200, 120, '@accent')]));
    await sleep(250);
    const alPos = await centerOf(c, 'AL1');
    await c.clickAt(alPos.x, alPos.y);
    await sleep(200);
    await c.eval(`(()=>{const d=document.querySelector('[data-node-actions-section]');if(d)d.open=true;return !!d})()`);
    await c.eval(`(() => { const el = document.querySelector('[data-node-alt]'); if (!el) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '红色方块'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`);
    await sleep(250);
    const alDoc = await c.getDoc();
    const alAria = await c.eval(`document.querySelector('[data-node-id="AL1"]').getAttribute('aria-label')`);
    const alHtml = await c.exportHtml('[data-export="true"]');
    check('W-83 对象 alt 文本 → alt 落盘 + aria-label + 导出含 aria-label',
      alDoc.slides[0].nodes[0].alt === '红色方块' && alAria === '红色方块' && alHtml.includes('aria-label="红色方块"'),
      { alt: alDoc.slides[0].nodes[0].alt, alAria });

    await c.loadDoc(docOfSlides([slide('LA', [textNode('LA1', 100, 100, 300, 80, '页一')]), slide('LB', [textNode('LB1', 100, 100, 300, 80, '页二')])]));
    await sleep(250);
    await c.clickSel('[data-layout-trigger="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-layout-all="true"]').click()`);
    await sleep(100);
    await c.eval(`document.querySelector('[data-layout="cover"]').click()`);
    await sleep(400);
    const allDoc = await c.getDoc();
    check('W-84 版式套用到所有页 → 两页 layout 均为 cover',
      allDoc.slides[0].layout === 'cover' && allDoc.slides[1].layout === 'cover' &&
      allDoc.slides[1].nodes.length === allDoc.slides[0].nodes.length && allDoc.slides[0].nodes.length > 0,
      { a: allDoc.slides[0].layout, b: allDoc.slides[1].layout });

    // ── 功能深度第七波（v3.19.0）──────────────────────────────────────────
    const cmDoc = docOfSlides([slide('CM1', [textNode('CMT', 100, 100, 300, 80, '待审')])]);
    cmDoc.slides[0].comments = [{ id: 'c-1', text: '第一条批注' }];
    await c.loadDoc(cmDoc);
    await sleep(250);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-comment-reply="c-1"]').click()`);
    await sleep(100);
    await c.eval(`(() => { const el = document.querySelector('[data-comment-reply-input]'); if (!el) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '已按意见修改'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`);
    await sleep(100);
    await c.eval(`document.querySelector('[data-comment-reply-add]').click()`);
    await sleep(250);
    await c.eval(`document.querySelector('[data-comment-resolve="c-1"]').click()`);
    await sleep(250);
    const cmDoc2 = await c.getDoc();
    const cm = cmDoc2.slides[0].comments[0];
    check('W-85 批注回复 + 已解决 → replies / resolved 落盘',
      cm.replies?.length === 1 && cm.replies[0].text === '已按意见修改' && cm.resolved === true,
      cm);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(150);

    const pvDoc = docOf([{ ...textNode('PV1', 100, 100, 300, 80, '预览文本'), anim: 'fadeIn', animDuration: 420 }]);
    pvDoc.slides[0].transition = 'morph';
    await c.loadDoc(pvDoc);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-pane]');if(d)d.open=true;return !!d})()`);
    await c.eval(`document.querySelector('[data-anim-preview]').click()`);
    await sleep(100);
    const pv1 = await c.eval(`({
      preview: document.querySelector('.canvas-page').getAttribute('data-anim-preview'),
      anim: !!document.querySelector('[data-node-id="PV1"].ape-anim'),
    })`);
    await c.eval(`document.querySelector('[data-transition-preview]').click()`);
    await sleep(100);
    const pv2 = await c.eval(`({
      t: document.querySelector('.canvas-page').getAttribute('data-transition-preview'),
      trans: document.querySelector('.canvas-page').classList.contains('ape-transit'),
    })`);
    check('W-86 动画预览 → 对象动画与切换即时重播',
      !!pv1.preview && pv1.anim && pv2.t === 'morph' && pv2.trans, { pv1, pv2 });

    await c.loadDoc(docOf([textNode('TG1', 100, 100, 400, 80, '渐变描边文字', 32)]));
    await sleep(250);
    const tgPos = await centerOf(c, 'TG1');
    await c.clickAt(tgPos.x, tgPos.y);
    await sleep(200);
    await c.eval(`(()=>{const d=document.querySelector('[data-text-effects]');if(d)d.open=true;return !!d})()`);
    await c.eval(`document.querySelector('[data-text-gradient-toggle]').click()`);
    await sleep(150);
    await c.eval(`document.querySelector('[data-text-stroke-toggle]').click()`);
    await sleep(250);
    const tgDoc = await c.getDoc();
    const tgHtml = await c.exportHtml('[data-export="true"]');
    const run = tgDoc.slides[0].nodes[0].runs[0];
    check('W-87 文字渐变/描边 → runs 落盘 + 导出含 linear-gradient / -webkit-text-stroke',
      Array.isArray(run.gradient) && !!run.stroke &&
      tgHtml.includes('linear-gradient') && tgHtml.includes('-webkit-text-stroke'), run);

    // ── 功能深度第八波（v3.20.0）──────────────────────────────────────────
    const fltDoc = docOfSlides([slide('FL1', [textNode('FLT', 100, 100, 300, 80, '筛选')])]);
    fltDoc.slides[0].comments = [
      { id: 'f-1', text: '未解决', resolved: false },
      { id: 'f-2', text: '已解决', resolved: true },
    ];
    await c.loadDoc(fltDoc);
    await sleep(250);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(200);
    const fltAll = await c.eval(`document.querySelectorAll('[data-comment-item]').length`);
    await c.eval(`document.querySelector('[data-comment-filter="unresolved"]').click()`);
    await sleep(150);
    const fltUnres = await c.eval(`({
      items: document.querySelectorAll('[data-comment-item]').length,
      count: document.querySelector('[data-comments-count]').textContent,
    })`);
    await c.eval(`document.querySelector('[data-comment-filter="all"]').click()`);
    await sleep(150);
    const fltBack = await c.eval(`document.querySelectorAll('[data-comment-item]').length`);
    check('W-88 批注筛选 → 「仅未解决」只显示未解决项且可切回全部',
      fltAll === 2 && fltUnres.items === 1 && fltUnres.count === '1 / 2 条' && fltBack === 2,
      { fltAll, fltUnres, fltBack });
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(150);

    const mnDoc = docOf([shape('MN1', 100, 100, 300, 200, '@accent')]);
    mnDoc.slides[0].transition = 'morph';
    await c.loadDoc(mnDoc);
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-transition-ext-section]');if(d)d.open=true;return !!d})()`);
    const mn1 = await c.eval(`({
      mini: !!document.querySelector('[data-transition-mini]'),
      play: document.querySelector('[data-transition-mini-play]') ? document.querySelector('[data-transition-mini-play]').getAttribute('data-transition-mini-play') : null,
      nodes: document.querySelectorAll('[data-transition-mini] .trans-mini-node').length,
    })`);
    await c.eval(`document.querySelector('[data-transition-ext="flip"]').click()`);
    await sleep(250);
    const mnDoc2 = await c.getDoc();
    const mn2 = await c.eval(`document.querySelector('[data-transition-mini-play]') ? document.querySelector('[data-transition-mini-play]').getAttribute('data-transition-mini-play') : null`);
    check('W-89 切换效果缩略图预览 → mini 画布展示当前页节点并随切换重播',
      mn1.mini && mn1.play === 'morph' && mn1.nodes >= 1 && mnDoc2.slides[0].transition === 'flip' && mn2 === 'flip',
      { mn1, mn2 });

    await c.loadDoc(docOf([textNode('SRC', 100, 100, 300, 80, '原文')]));
    await sleep(250);
    const srcPos = await centerOf(c, 'SRC');
    await c.dblclickAt(srcPos.x, srcPos.y);
    await sleep(200);
    await c.eval(`(() => {
      const el = document.querySelector('[data-text-editor="true"] [contenteditable]');
      if (!el) return false;
      const dt = new DataTransfer(); dt.setData('text/plain', '卡片内容');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'ctrlKey', { value: true });
      Object.defineProperty(ev, 'shiftKey', { value: true });
      el.dispatchEvent(ev);
      return true;
    })()`);
    await sleep(300);
    const cardDoc = await c.getDoc();
    const cn = cardDoc.slides[0].nodes;
    const grp = cn.find((n) => n.type === 'group');
    const bg = cn.find((n) => n.type === 'shape');
    const tx = cn.find((n) => n.type === 'text' && n.id !== 'SRC');
    check('W-90 卡片粘贴 → 一步生成圆角矩形底 + 文本框 + 编组',
      cn.length === 4 && !!grp && !!bg && !!tx &&
      bg.shape === 'roundRect' && bg.parentId === grp.id &&
      tx.parentId === grp.id && tx.runs[0].t === '卡片内容' &&
      grp.children.length === 2,
      { len: cn.length, grp: grp && grp.children, bg: bg && { shape: bg.shape, fill: bg.fill }, tx: tx && tx.runs });

    // ── 功能深度第九波（v3.21.0）──────────────────────────────────────────
    const oleTmp = path.join(os.tmpdir(), `ape-ole-${process.pid}.pptx`);
    fs.writeFileSync(oleTmp, makeOlePptx());
    await c.loadDoc(docOf([]));
    await sleep(200);
    await c.setFileInput('[data-pptx-file-input="true"]', oleTmp);
    await sleep(900);
    const oleDoc = await c.getDoc();
    const oleGrp = oleDoc.slides[0].nodes.find((n) => n.type === 'group');
    const oleTxt = oleDoc.slides[0].nodes.find((n) => n.type === 'text');
    check('W-91 OLE 导入还原 → 生成可见卡片组合与标签（不再静默跳过）',
      !!oleGrp && oleGrp.children.length === 2 && !!oleTxt &&
      oleTxt.runs[0].t.includes('Worksheet') && oleTxt.runs[0].t.includes('Excel.Sheet.12'),
      { grp: oleGrp && oleGrp.children, label: oleTxt && oleTxt.runs });

    const exDoc = docOfSlides([slide('EX1', [textNode('EXT', 100, 100, 300, 80, '正文')])]);
    exDoc.slides[0].comments = [
      { id: 'e-1', text: '主批注', resolved: true, replies: [{ id: 'e-r', text: '已回复' }] },
      { id: 'e-2', text: '未解决批注', resolved: false },
    ];
    await c.loadDoc(exDoc);
    await sleep(250);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(200);
    await c.eval(`(() => {
      window.__mdBlob = null;
      if (!window.__mdPatched) { window.__mdPatched = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__mdBlob = b; return orig.call(URL, b); }; }
      return true;
    })()`);
    await c.eval(`document.querySelector('[data-comment-export="true"]').click()`);
    await sleep(300);
    const md = await c.eval(`(async () => {
      if (!window.__mdBlob) return null;
      return await window.__mdBlob.text();
    })()`);
    check('W-92 批注导出清单 → Markdown 含已解决标记、回复与全部批注',
      !!md && md.includes('# S15 E2E · 批注清单') && md.includes('- [x] 主批注') &&
      md.includes('↳ 已回复') && md.includes('- [ ] 未解决批注'), md);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(150);

    await c.loadDoc(docOf([textNode('PR', 100, 100, 300, 80, '原文')]));
    await sleep(250);
    await c.eval(`(()=>{const d=document.querySelector('[data-layout-info]');if(d)d.open=true;return !!d})()`);
    await c.eval(`document.querySelector('[data-card-preset="quote"]').click()`);
    await sleep(150);
    const prPos = await centerOf(c, 'PR');
    await c.dblclickAt(prPos.x, prPos.y);
    await sleep(200);
    await c.eval(`(() => {
      const el = document.querySelector('[data-text-editor="true"] [contenteditable]');
      if (!el) return false;
      const dt = new DataTransfer(); dt.setData('text/plain', '引用卡');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'ctrlKey', { value: true });
      Object.defineProperty(ev, 'shiftKey', { value: true });
      el.dispatchEvent(ev);
      return true;
    })()`);
    await sleep(300);
    const prDoc = await c.getDoc();
    const prShape = prDoc.slides[0].nodes.find((n) => n.type === 'shape');
    const prText = prDoc.slides[0].nodes.find((n) => n.type === 'text' && n.id !== 'PR');
    check('W-93 卡片粘贴样式预设 → 引用卡采用专属底色与斜体',
      !!prShape && prShape.fill === '#fff7ed' && !!prText &&
      prText.style.italic === true && prText.runs[0].t === '引用卡',
      { fill: prShape && prShape.fill, style: prText && prText.style });

    // ── 功能深度第十波（v3.22.0）──────────────────────────────────────────
    const timingTmp = path.join(os.tmpdir(), `ape-timing-${process.pid}.pptx`);
    fs.writeFileSync(timingTmp, makeTimingPptx());
    await c.loadDoc(docOf([]));
    await sleep(200);
    await c.setFileInput('[data-pptx-file-input="true"]', timingTmp);
    await sleep(900);
    const timingDoc = await c.getDoc();
    const tShapes = timingDoc.slides[0].nodes
      .filter((n) => n.type === 'shape')
      .sort((a, b) => a.box.x - b.box.x);
    check('W-94 复杂动画时间轴导入 → animOrder / 触发 / 时长 / 延迟还原，同节点多动画保留入场',
      tShapes.length === 2 &&
      tShapes[0].anim === 'pulse' && tShapes[0].animTrigger === 'with' &&
      tShapes[0].animDuration === 400 && tShapes[0].animOrder === 2 &&
      tShapes[1].anim === 'slideUp' && tShapes[1].animTrigger === 'click' &&
      tShapes[1].animDelay === 100 && tShapes[1].animDuration === 500 && tShapes[1].animOrder === 0,
      tShapes.map((n) => ({ anim: n.anim, trigger: n.animTrigger, delay: n.animDelay, dur: n.animDuration, order: n.animOrder })));
    await c.eval(`(()=>{const d=document.querySelector('[data-anim-pane]');if(d)d.open=true;return !!d})()`);
    const paneOrder = await c.eval(`Array.from(document.querySelectorAll('[data-anim-pane-row]')).map((e) => e.getAttribute('data-anim-pane-row'))`);
    check('W-95 动画窗格按导入的 animOrder 排序（乙 order=0 在甲 order=2 前）',
      paneOrder.length === 2 && paneOrder[0] === tShapes[1].id && paneOrder[1] === tShapes[0].id, paneOrder);

    // ── 功能深度第十波（v3.23.0）──────────────────────────────────────────
    await c.loadDoc(docOf([shape('BS1', 100, 100, 200, 100, '@accent'), shape('BS2', 400, 100, 200, 100, '@accent')]));
    await sleep(200);
    const bs1c = await centerOf(c, 'BS1');
    await c.clickAt(bs1c.x, bs1c.y);
    const bs2c = await centerOf(c, 'BS2');
    await c.clickAt(bs2c.x, bs2c.y, 8);
    await sleep(250);
    await c.eval(`(() => { const el = document.querySelector('[data-batch-radius]'); if (!el) return false; el.focus(); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, '12'); el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); return true; })()`);
    await sleep(250);
    await c.eval(`document.querySelector('[data-batch-shadow="md"]').click()`);
    await sleep(250);
    const bsDoc = await c.getDoc();
    const bsN1 = bsDoc.slides[0].nodes.find((n) => n.id === 'BS1');
    const bsN2 = bsDoc.slides[0].nodes.find((n) => n.id === 'BS2');
    check('W-96 批量操作增强 → 统一圆角 12 + 阴影 md 两个形状都落盘',
      bsN1.radius === 12 && bsN2.radius === 12 && bsN1.shadow === 'md' && bsN2.shadow === 'md',
      { r1: bsN1.radius, r2: bsN2.radius, s1: bsN1.shadow, s2: bsN2.shadow });

    const hsDoc = docOfSlides(Array.from({ length: 5 }, (_, i) => slide('HS' + i, [textNode('HT' + i, 100, 100, 300, 80, '讲义页 ' + (i + 1))])));
    hsDoc.slides.forEach((s, i) => { s.notes = '备注' + (i + 1); });
    await c.loadDoc(hsDoc);
    await sleep(250);
    await c.clickSel('[data-print-open="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-print-handout="6"]').click()`);
    await sleep(100);
    await c.eval(`(() => { window.__printFrames = []; if (!window.__printObs) { window.__printObs = new MutationObserver((muts) => { for (const mu of muts) for (const n of mu.addedNodes) { if (n && n.tagName === 'IFRAME' && n.hasAttribute('data-ape-print-frame')) { window.__printFrames.push(n); try { n.contentWindow.print = () => {}; } catch (e) {} } } }); window.__printObs.observe(document.body, { childList: true }); } return true; })()`);
    await c.eval(`document.querySelector('[data-print-start="true"]').click()`);
    let hsf = null;
    for (let i = 0; i < 60 && !hsf; i += 1) {
      await sleep(200);
      hsf = await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (!f || !f.contentDocument) return null; const d = f.contentDocument; return { pages: d.querySelectorAll('.ape-handout-page').length, cells: d.querySelectorAll('.ape-handout-cell').length, title: d.title }; })()`);
    }
    check('W-97 打印讲义 → 5 页按 6 张/页组成 1 张 A4 讲义', !!hsf && hsf.pages === 1 && hsf.cells === 5 && hsf.title.includes('讲义 6 张/页'), hsf);
    await sleep(500); // 等 printHTML 的 afterprint 监听挂好，再手动派发（否则 printing 标志不复位）
    await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (f && f.contentWindow) f.contentWindow.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(300);

    await c.clickSel('[data-print-open="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-print-handout="0"]').click()`);
    await c.eval(`document.querySelector('[data-print-notes="on"]').click()`);
    await c.eval(`window.__printFrames = []`);
    await c.eval(`document.querySelector('[data-print-start="true"]').click()`);
    let nsf = null;
    for (let i = 0; i < 60 && !nsf; i += 1) {
      await sleep(200);
      nsf = await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (!f || !f.contentDocument) return null; const d = f.contentDocument; return { notes: d.querySelectorAll('.ape-notes-page').length, text: d.body ? d.body.textContent.includes('备注1') : false }; })()`);
    }
    check('W-98 打印附备注页 → 每页后备注页出现（5 页 5 张）', !!nsf && nsf.notes === 5 && nsf.text, nsf);
    await sleep(500);
    await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (f && f.contentWindow) f.contentWindow.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(300);

    await c.loadDoc(docOf([textNode('PSX', 100, 100, 300, 80, '放映设置')]));
    await sleep(200);
    await c.eval(`(() => { const d = document.querySelector('[data-present-settings]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`document.querySelector('[data-present-loop="true"]').click()`);
    await c.eval(`document.querySelector('[data-present-auto="true"]').click()`);
    await sleep(150);
    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(700);
    const presInfo = await c.eval(`(() => { const f = document.querySelector('iframe'); if (!f) return null; const s = f.getAttribute('srcdoc') || ''; return { hasLoop: s.includes('"loop":true'), hasAuto: s.includes('"auto":true') }; })()`);
    check('W-99 放映设置 → 循环放映 / 自动播放写入放映 HTML 的 runtime 配置',
      !!presInfo && presInfo.hasLoop && presInfo.hasAuto, presInfo);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(300);
    await c.eval(`document.querySelector('[data-present-loop="true"]').click()`);
    await c.eval(`document.querySelector('[data-present-auto="true"]').click()`);

    await c.eval(`document.querySelector('[data-shortcut-help-btn="true"]').click()`);
    await sleep(300);
    const ft0 = await c.eval(`(() => { const d = document.querySelector('[data-shortcut-dialog="true"]'); const a = document.activeElement; return { dialog: !!d, inDialog: !!(a && a.closest && a.closest('[data-shortcut-dialog]')) }; })()`);
    for (let i = 0; i < 5; i += 1) await c.key('Tab', 'Tab', 9);
    const ft1 = await c.eval(`(() => { const a = document.activeElement; return { inDialog: !!(a && a.closest && a.closest('[data-shortcut-dialog]')) }; })()`);
    check('W-100 无障碍 focus trap → 对话框打开焦点入内、Tab 圈闭不外泄', ft0.dialog && ft0.inDialog && ft1.inDialog, { ft0, ft1 });
    await c.key('Escape', 'Escape', 27);
    await sleep(200);

    const big200 = docOfSlides(Array.from({ length: 200 }, (_, i) => slide('G' + i, [textNode('GT' + i, 120, 120, 500, 60, '第 ' + (i + 1) + ' 页')])));
    const t0 = Date.now();
    await c.loadDoc(big200);
    await sleep(300);
    const loadMs = Date.now() - t0;
    const bigState200 = await c.eval(`({ frames: document.querySelectorAll('.thumb-frame').length, slides: document.querySelectorAll('[data-thumb-index]').length })`);
    check('W-101 大文档压力 200 页 → 全部缩略图挂载不崩', bigState200.frames === 200 && bigState200.slides === 200, { ...bigState200, loadMs });

    await c.loadDoc(docOf([textNode('MV1', 100, 100, 300, 80, '母版视图')]));
    await sleep(200);
    await c.eval(`(() => { const d = document.querySelector('[data-masters-panel]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`document.querySelector('[data-master-view-open="true"]').click()`);
    await sleep(250);
    const mv1 = await c.eval(`({ view: !!document.querySelector('[data-master-view="true"]'), roles: document.querySelectorAll('[data-master-view-role]').length })`);
    await c.eval(`(() => { const el = document.querySelector('[data-master-view-footer="true"]'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '母版页脚'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(200);
    const mvDoc = await c.getDoc();
    await c.eval(`document.querySelector('[data-master-view-close="true"]').click()`);
    await sleep(200);
    const mvClosed = await c.eval(`!document.querySelector('[data-master-view="true"]')`);
    check('W-102 母版编辑视图 → 弹层 3 个占位符角色 + 编辑页脚落盘 + 可关闭',
      mv1.view && mv1.roles === 3 && !!mvDoc.master && mvDoc.master.footer === '母版页脚' && mvClosed,
      { mv1, footer: mvDoc.master && mvDoc.master.footer, mvClosed });

    await c.eval(`localStorage.removeItem('ape.shortcut.prefs.v1')`);
    await c.eval(`document.querySelector('[data-shortcut-help-btn="true"]').click()`);
    await sleep(250);
    const sc1 = await c.eval(`({ custom: !!document.querySelector('[data-shortcut-custom="true"]'), undo: document.querySelector('[data-shortcut-record="undo"]') ? document.querySelector('[data-shortcut-record="undo"]').textContent : '' })`);
    await c.eval(`document.querySelector('[data-shortcut-record="undo"]').click()`);
    await sleep(150);
    await c.key('z', 'KeyZ', 90, 10);
    await sleep(250);
    const sc2 = await c.eval(`({ text: document.querySelector('[data-shortcut-record="undo"]') ? document.querySelector('[data-shortcut-record="undo"]').textContent : '', ls: localStorage.getItem('ape.shortcut.prefs.v1') || '' })`);
    await c.eval(`document.querySelector('[data-shortcut-reset="true"]').click()`);
    await sleep(150);
    const sc3 = await c.eval(`localStorage.getItem('ape.shortcut.prefs.v1')`);
    check('W-103 快捷键自定义 → 录制新组合并持久化，可恢复默认',
      sc1.custom && sc1.undo === 'ctrl+z' && sc2.text === 'ctrl+shift+z' && sc2.ls.includes('ctrl+shift+z') && sc3 === null,
      { sc1, sc2, sc3 });

    // ── 第十一波（v3.24.0）──────────────────────────────────────────────
    const secDoc = docOfSlides([
      slide('SC0', [textNode('SCT0', 100, 100, 200, 60, '一')]),
      slide('SC1', [textNode('SCT1', 100, 100, 200, 60, '二')]),
      slide('SC2', [textNode('SCT2', 100, 100, 200, 60, '三')]),
      slide('SC3', [textNode('SCT3', 100, 100, 200, 60, '四')]),
    ]);
    secDoc.slides[1].section = '甲节';
    secDoc.slides[2].section = '甲节';
    secDoc.slides[3].section = '乙节';
    await c.loadDoc(secDoc);
    await sleep(250);
    const secBefore = await c.eval(`({ h: !!document.querySelector('[data-section-header="甲节"]'), th: document.querySelectorAll('[data-thumb-index]').length })`);
    await c.eval(`document.querySelector('[data-section-collapse="甲节"]').click()`);
    await sleep(200);
    const secCollapsed = await c.eval(`document.querySelectorAll('[data-thumb-index]').length`);
    await c.eval(`window.__origPrompt = window.prompt; window.prompt = () => '丙节'`);
    await c.eval(`document.querySelector('[data-section-rename="甲节"]').click()`);
    await sleep(200);
    const secRenamed = await c.getDoc();
    await c.eval(`window.prompt = window.__origPrompt`);
    await c.eval(`document.querySelector('[data-section-del="丙节"]').click()`);
    await sleep(200);
    const secDel = await c.getDoc();
    check('W-104 分节管理 → 节头存在，可折叠 / 改名 / 删节',
      secBefore.h && secBefore.th === 4 && secCollapsed === 3 &&
      secRenamed.slides[1].section === '丙节' && secRenamed.slides[2].section === '丙节' &&
      secDel.slides[1].section === undefined && secDel.slides[2].section === undefined,
      { secBefore, secCollapsed, r1: secRenamed.slides[1].section, d1: secDel.slides[1].section });

    const cshowDoc = docOfSlides([
      slide('CS0', [textNode('CST0', 100, 100, 200, 60, 'A')]),
      slide('CS1', [textNode('CST1', 100, 100, 200, 60, 'B')]),
      slide('CS2', [textNode('CST2', 100, 100, 200, 60, 'C')]),
    ]);
    await c.loadDoc(cshowDoc);
    await sleep(250);
    await c.eval(`(() => { const d = document.querySelector('[data-custom-shows]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`(() => { const set = (sel, v) => { const el = document.querySelector(sel); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }; set('[data-custom-show-name]', '精华'); set('[data-custom-show-pages]', '1,3'); return true; })()`);
    await sleep(100);
    await c.eval(`document.querySelector('[data-custom-show-add]').click()`);
    await sleep(250);
    const cshow1 = await c.getDoc();
    const cs0 = cshow1.customShows && cshow1.customShows[0];
    check('W-105 自定义放映 → 新建后 customShows 落盘（名称 + 选定页）',
      !!cs0 && cs0.name === '精华' && cs0.slides.length === 2 &&
      cs0.slides[0] === cshow1.slides[0].id && cs0.slides[1] === cshow1.slides[2].id, cs0);
    const csid = cs0 ? cs0.id : '';
    await c.eval(`document.querySelector('[data-custom-show-play="${csid}"]').click()`);
    await sleep(800);
    const cshow2 = await c.eval(`(() => { const f = document.querySelector('iframe'); if (!f) return null; const s = f.getAttribute('srcdoc') || ''; return { n: (s.match(/data-index="/g) || []).length }; })()`);
    check('W-105 自定义放映 → 放映只含选中的 2 页', !!cshow2 && cshow2.n === 2, cshow2);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    const hdDoc2 = docOf([textNode('HDT', 100, 100, 300, 80, '页眉页脚')]);
    hdDoc2.master = { header: '2026 年度报告', dateText: '2026-12-24' };
    await c.loadDoc(hdDoc2);
    await sleep(250);
    const hd1 = await c.eval(`({ h: document.querySelector('[data-master-el="header"]') ? document.querySelector('[data-master-el="header"]').textContent : null, d: document.querySelector('[data-master-el="date"]') ? document.querySelector('[data-master-el="date"]').textContent : null })`);
    const hdHtml2 = await c.exportHtml('[data-export="true"]');
    check('W-106 页眉 + 日期时间 → Canvas 与导出 HTML 都渲染',
      hd1.h === '2026 年度报告' && hd1.d === '2026-12-24' &&
      hdHtml2.includes('data-master-el="header"') && hdHtml2.includes('data-master-el="date"'), { hd1 });
    const stRows = await c.eval(`Array.from(document.querySelectorAll('[data-doc-stats-body] .kv')).map((e) => e.textContent)`);
    check('W-107 文档统计 → 幻灯片 / 节点 / 文本字符 显示正确',
      stRows.join('|').includes('幻灯片1') && stRows.join('|').includes('节点1') && stRows.join('|').includes('文本字符4'),
      stRows);

    const frDoc = docOf([textNode('FR1', 100, 100, 300, 80, '字体替换')]);
    frDoc.theme.fonts.cjk = '宋体';
    frDoc.theme.fonts.latin = 'Arial';
    frDoc.slides[0].nodes[0].style.fontFamily = '宋体';
    await c.loadDoc(frDoc);
    await sleep(250);
    await c.eval(`(() => { const d = document.querySelector('[data-font-replace]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`document.querySelector('[data-font-replace-pick="宋体"]').click()`);
    await sleep(100);
    await c.eval(`(() => { const el = document.querySelector('[data-font-replace-to]'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '黑体'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(100);
    await c.eval(`document.querySelector('[data-font-replace-apply]').click()`);
    await sleep(250);
    const frDone = await c.getDoc();
    check('W-108 字体替换 → 主题字体与文本 fontFamily 一起替换',
      frDone.theme.fonts.cjk === '黑体' && frDone.slides[0].nodes[0].style.fontFamily === '黑体',
      { cjk: frDone.theme.fonts.cjk, ff: frDone.slides[0].nodes[0].style.fontFamily });

    await c.clickSel('[data-find]');
    await sleep(200);
    await c.clickSel('[data-find-input]');
    await sleep(100);
    for (let i = 0; i < 6; i += 1) await c.key('Tab', 'Tab', 9);
    const fd1 = await c.eval(`(() => { const p = document.querySelector('[data-find-panel]'); const a = document.activeElement; return { in: !!(a && a.closest && a.closest('[data-find-panel]')), aria: p ? p.getAttribute('aria-modal') : null }; })()`);
    check('W-109 无障碍续 → 查找替换面板 Tab 圈闭 + aria-modal', fd1.in && fd1.aria === 'true', fd1);
    await c.key('Escape', 'Escape', 27);
    await sleep(200);

    // ── v3.25.0 修复 + 美术 ─────────────────────────────────────────────
    const pstDoc = docOfSlides([
      slide('PST0', [textNode('PSTT0', 100, 100, 200, 60, '1')]),
      slide('PST1', [textNode('PSTT1', 100, 100, 200, 60, '2')]),
      slide('PST2', [textNode('PSTT2', 100, 100, 200, 60, '3')]),
    ]);
    await c.loadDoc(pstDoc);
    await sleep(250);
    await c.clickSel('[data-thumb-index="1"]');
    await sleep(300);
    await c.clickSel('[data-ape-present-current="true"]');
    await sleep(800);
    const pstInfo = await c.eval(`(() => { const f = document.querySelector('iframe'); if (!f) return null; const s = f.getAttribute('srcdoc') || ''; const d = f.contentDocument; const a = d ? d.querySelector('.ape-slide.is-active') : null; return { has: s.includes('"startIndex":1'), idx: a ? a.getAttribute('data-index') : null }; })()`);
    check('W-110 当页播放 → runtime startIndex=1 且活动页 = 第 2 页', !!pstInfo && pstInfo.has && pstInfo.idx === '1', pstInfo);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    const sdDoc = docOfSlides([
      slide('SD0', [textNode('SDT0', 100, 100, 200, 60, 'a')]),
      slide('SD1', [textNode('SDT1', 100, 100, 200, 60, 'b')]),
      slide('SD2', [textNode('SDT2', 100, 100, 200, 60, 'c')]),
      slide('SD3', [textNode('SDT3', 100, 100, 200, 60, 'd')]),
    ]);
    sdDoc.slides[1].section = '折';
    sdDoc.slides[2].section = '折';
    await c.loadDoc(sdDoc);
    await sleep(250);
    await c.eval(`document.querySelector('[data-section-collapse="折"]').click()`);
    await sleep(200);
    const sdRect = await c.eval(`(() => { const f = document.querySelector('[data-thumb-index="0"]').getBoundingClientRect(); const all = document.querySelectorAll('[data-thumb-index]'); const last = all[all.length - 1].getBoundingClientRect(); return { x: f.left + f.width / 2, y: f.top + f.height / 2, dy: last.bottom + 8 - (f.top + f.height / 2) }; })()`);
    await c.drag({ x: sdRect.x, y: sdRect.y }, 0, sdRect.dy, { steps: 8 });
    await sleep(400);
    const sdAfter = await c.getDoc();
    check('W-111 折叠节后拖拽 → 仍按原下标换位（不是可见循环下标）',
      JSON.stringify(sdAfter.slides.map((s) => s.id)) === JSON.stringify(['SD1', 'SD2', 'SD3', 'SD0']),
      sdAfter.slides.map((s) => s.id));

    const chX = { id: 'CHX', type: 'chart', box: { x: 100, y: 100, w: 480, h: 300 }, chart: 'bar', data: [{ label: 'A', value: 30 }, { label: 'B', value: 20 }] };
    await c.loadDoc(docOf([chX]));
    await sleep(300);
    const chXc = await centerOf(c, 'CHX');
    await c.clickAt(chXc.x, chXc.y);
    await sleep(250);
    await c.eval(`(() => { const el = document.querySelector('[data-chart-data]'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; s.call(el, el.value + '\\n'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(250);
    const chXv = await c.eval(`document.querySelector('[data-chart-data]').value`);
    check('W-112 图表数据 textarea 回车可加新行（草稿保留尾部换行）', typeof chXv === 'string' && chXv.endsWith('\n'), chXv);

    await c.loadDoc(docOf([textNode('TFX', 100, 100, 300, 80, '字体族')]));
    await sleep(250);
    const tfxc = await centerOf(c, 'TFX');
    await c.clickAt(tfxc.x, tfxc.y);
    await sleep(250);
    await c.eval(`(() => { const el = document.querySelector('[data-text-ext="font-family"]'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, 'Times '); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(200);
    const ff1 = await c.eval(`document.querySelector('[data-text-ext="font-family"]').value`);
    check('W-113 字体族输入保留空格（可打 Times New Roman）', ff1 === 'Times ', ff1);

    const zr = await c.eval(`(() => { const s = document.querySelector('.zoom-slider'); return s ? { min: s.min, max: s.max } : null; })()`);
    check('W-114 缩放滑块范围与 ZOOM_MIN/MAX 一致（10–400）', !!zr && zr.min === '10' && zr.max === '400', zr);

    await c.loadDoc(docOf([textNode('MVE', 100, 100, 300, 80, '母版')]));
    await sleep(200);
    await c.eval(`(() => { const d = document.querySelector('[data-masters-panel]'); if (d) d.open = true; return !!d })()`);
    await c.eval(`document.querySelector('[data-master-view-open="true"]').click()`);
    await sleep(200);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);
    const mveClosed = await c.eval(`!document.querySelector('[data-master-view="true"]')`);
    check('W-115 母版视图 Esc 可关闭', mveClosed, mveClosed);

    // ── v3.25.1 备注修复（2026-12-24）────────────────────────────────────
    const sndDoc = docOfSlides([
      slide('SN0', [textNode('SNT0', 100, 100, 500, 80, '第一页')]),
      slide('SN1', [textNode('SNT1', 100, 100, 500, 80, '第二页')]),
      slide('SN2', [textNode('SNT2', 100, 100, 500, 80, '第三页')]),
    ]);
    sndDoc.slides[0].notes = '第一页的备注';
    sndDoc.slides[1].notes = Array.from({ length: 24 }, (_, i) => `第 ${i + 1} 条很长的备注文本，用来测试演讲者视图的备注区会不会超出文本框或把下一页预览挤掉。`).join('\n');
    sndDoc.slides[2].notes = '第三页的备注';
    sndDoc.master = { pageNumber: true };
    await c.loadDoc(sndDoc);
    await sleep(250);
    await c.clickSel('[data-thumb-index="1"]');
    await sleep(250);
    await c.clickSel('[data-ape-present-current="true"]');
    await sleep(800);
    await c.key('s', 'KeyS', 83);
    await sleep(400);
    const sn1 = await c.eval(`(() => { const a = document.querySelector('[data-speaker-notes]'); const p = document.querySelector('[data-speaker-pos]'); const nb = document.querySelector('.speaker-next-block'); const r = a ? a.getBoundingClientRect() : null; const nr = nb ? nb.getBoundingClientRect() : null; return { pos: p ? p.textContent.replace(/\\s+/g, ' ').trim() : '', has: a ? a.textContent.includes('第 1 条很长的备注文本') : false, h: r ? Math.round(r.height) : 0, sh: a ? a.scrollHeight : 0, ch: a ? a.clientHeight : 0, nt: nr ? Math.round(nr.top) : 0, vh: window.innerHeight }; })()`);
    check('W-116 演讲者视图备注对页 + 长备注限高滚动（不再挤掉下一页预览）',
      sn1.pos.includes('2 / 3') && sn1.has && sn1.h <= 300 && sn1.sh > sn1.ch && sn1.nt < sn1.vh, sn1);
    const snNext = await c.eval(`(() => { const f = document.querySelector('[data-speaker-next]'); if (!f || !f.contentDocument) return null; const t = f.contentDocument.querySelector('[data-master-el="page-number"]'); return t ? t.textContent.trim() : null; })()`);
    check('W-118 演讲者视图下一页预览的页码 = 3 / 3（不是单页 1 / 1）', snNext === '3 / 3', snNext);
    await c.key('s', 'KeyS', 83);
    await sleep(200);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    await c.clickSel('[data-print-open="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-print-paper="a4l"]').click()`);
    await c.eval(`document.querySelector('[data-print-notes="on"]').click()`);
    await sleep(200);
    await c.eval(`(() => { window.__printFrames = []; window.__printObs = new MutationObserver((muts) => { for (const mu of muts) for (const n of mu.addedNodes) { if (n && n.tagName === 'IFRAME' && n.hasAttribute('data-ape-print-frame')) { window.__printFrames.push(n); try { n.contentWindow.print = () => {}; } catch (e) {} } } }); window.__printObs.observe(document.body, { childList: true }); return true; })()`);
    await c.eval(`document.querySelector('[data-print-start="true"]').click()`);
    let npInfo = null;
    for (let i = 0; i < 60 && !npInfo; i += 1) {
      await sleep(200);
      npInfo = await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (!f || !f.contentDocument) return null; const d = f.contentDocument; const ns = Array.from(d.querySelectorAll('.ape-notes-page')); if (!ns.length) return null; const e = ns[1] || ns[0]; return { n: ns.length, sh: e.scrollHeight, ch: e.clientHeight, fs: parseFloat(getComputedStyle(e).fontSize), w: Math.round(e.getBoundingClientRect().width) }; })()`);
    }
    check('W-117 备注页打印长备注 → 自动缩字号，不再超出页面（scrollHeight === clientHeight）',
      !!npInfo && npInfo.n === 3 && npInfo.sh === npInfo.ch && npInfo.fs < 20 && npInfo.w === 1123, npInfo);
    await sleep(500);
    await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (f && f.contentWindow) f.contentWindow.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(250);

    // ── v3.26.0 功能缺口清欠 第一批 ─────────────────────────────────────
    const pnDoc = docOfSlides([
      slide('PN0', [textNode('PNT0', 100, 100, 300, 80, '一')]),
      slide('PN1', [textNode('PNT1', 100, 100, 300, 80, '二')]),
      slide('PN2', [textNode('PNT2', 100, 100, 300, 80, '三')]),
    ]);
    pnDoc.master = { pageNumber: true, pageNumberStart: 5, pageNumberFormat: 'pageOf' };
    await c.loadDoc(pnDoc);
    await sleep(250);
    const pn1 = await c.eval(`(() => { const e = document.querySelector('[data-master-el="page-number"]'); return e ? e.textContent.trim() : null; })()`);
    check('W-119 幻灯片编号设置 → 起始 5 + pageOf 格式（第 5 页 / 共 3 页）', pn1 === '第 5 页 / 共 3 页', pn1);

    const daDoc = docOf([textNode('DAT', 100, 100, 300, 80, '日期')]);
    daDoc.master = { dateAuto: true };
    await c.loadDoc(daDoc);
    await sleep(250);
    const da1 = await c.eval(`(() => { const e = document.querySelector('[data-master-el="date"]'); return e ? e.textContent.trim() : null; })()`);
    check('W-120 日期时间自动 → 渲染当天日期', !!da1 && /\d{4}/.test(da1) && da1.length >= 8, da1);

    const colDoc = docOf([textNode('COL', 100, 100, 400, 200, '分栏文字分栏文字分栏文字')]);
    colDoc.slides[0].nodes[0].style.columns = 2;
    await c.loadDoc(colDoc);
    await sleep(250);
    const col1 = await c.eval(`(() => { const els = Array.from(document.querySelectorAll('[data-node-id="COL"] *')); const e = els.find((x) => getComputedStyle(x).columnCount === '2'); return e ? getComputedStyle(e).columnCount : null; })()`);
    check('W-121 文字分栏 → columnCount = 2', col1 === '2', col1);

    await c.loadDoc(docOf([textNode('WHT', 100, 100, 300, 80, '白屏')]));
    await sleep(250);
    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(800);
    await c.eval(`(() => { const f = document.querySelector('.ape-present-frame'); const d = f.contentDocument; d.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })); return true; })()`);
    await sleep(200);
    const wht1 = await c.eval(`document.querySelector('.ape-present-frame').contentDocument.body.className`);
    await c.eval(`(() => { const f = document.querySelector('.ape-present-frame'); f.contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })); return true; })()`);
    await sleep(200);
    const wht2 = await c.eval(`document.querySelector('.ape-present-frame').contentDocument.body.className`);
    await c.eval(`(() => { const f = document.querySelector('.ape-present-frame'); f.contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })); return true; })()`);
    await sleep(200);
    const wht3 = await c.eval(`document.querySelector('.ape-present-frame').contentDocument.body.className`);
    check('W-122 放映 B 三态循环 → 黑屏 → 白屏 → 恢复', wht1.includes('ape-blackout') && wht2.includes('ape-whiteout') && !wht3.includes('ape-whiteout') && !wht3.includes('ape-blackout'), { wht1, wht2, wht3 });
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    const bigSrc = await c.eval(`(() => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; const g = cv.getContext('2d'); const id = g.createImageData(400, 300); for (let i = 0; i < id.data.length; i += 4) { id.data[i] = Math.random() * 255; id.data[i + 1] = Math.random() * 255; id.data[i + 2] = Math.random() * 255; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); return cv.toDataURL('image/png'); })()`);
    const imgDoc2 = docOf([{ id: 'IMGC', type: 'image', box: { x: 100, y: 100, w: 400, h: 300 }, src: bigSrc, fit: 'contain' }]);
    await c.loadDoc(imgDoc2);
    await sleep(250);
    const imgc = await centerOf(c, 'IMGC');
    await c.clickAt(imgc.x, imgc.y);
    await sleep(250);
    const szBefore = (await c.getDoc()).slides[0].nodes[0].src.length;
    await c.eval(`document.querySelector('[data-image-compress="true"]').click()`);
    await sleep(800);
    const szAfter = (await c.getDoc()).slides[0].nodes[0].src.length;
    check('W-123 图片压缩 → src 变小（canvas 重编码）', szAfter < szBefore, { szBefore, szAfter });

    const bgDoc = docOf([textNode('BGT', 100, 100, 300, 80, '背景')]);
    bgDoc.slides[0].bgGradient = ['#ff0000', '#0000ff'];
    await c.loadDoc(bgDoc);
    await sleep(250);
    const bgc = await c.eval(`(() => { const el = document.querySelector('.canvas-page'); return el ? getComputedStyle(el).backgroundImage : null; })()`);
    const bgh = await c.exportHtml('[data-export="true"]');
    check('W-124 页面背景渐变 → canvas-page 与导出都用 linear-gradient', !!bgc && bgc.includes('linear-gradient') && bgh.includes('linear-gradient(135deg'), bgc);
    await c.eval(`document.querySelector('[data-bg-grad-apply="true"]').click()`);
    await sleep(250);
    const bgAfter = await c.getDoc();
    check('W-124b 页面背景 UI 应用渐变 → bgGradient 落盘', JSON.stringify(bgAfter.slides[0].bgGradient) === JSON.stringify(['#0e7490', '#e6f4f7']), bgAfter.slides[0].bgGradient);

    const bgImgDoc = docOf([textNode('BGI', 100, 100, 300, 80, '图片背景')]);
    bgImgDoc.slides[0].bgImage = bigSrc;
    await c.loadDoc(bgImgDoc);
    await sleep(250);
    const bgi = await c.eval(`(() => { const el = document.querySelector('.canvas-page'); return el ? getComputedStyle(el).backgroundImage : null; })()`);
    check('W-124c 页面背景图片 → background-image 用 url()', !!bgi && bgi.includes('url('), (bgi || '').slice(0, 60));

    // ── v3.26.2 动画触发器 / 同对象多动画 / 动画刷 / 激光笔 ──────────────
    const atnDoc = docOf([
      textNode('ATN1', 100, 100, 300, 60, '触发器'),
      textNode('ATN2', 100, 200, 300, 60, '被触发'),
    ]);
    atnDoc.slides[0].nodes[1].anim = 'fadeIn';
    atnDoc.slides[0].nodes[1].animTriggerNode = 'ATN1';
    await c.loadDoc(atnDoc);
    await sleep(250);
    const atnHtml = await c.exportHtml('[data-export="true"]');
    const atnNode = await c.eval(`(() => { const el = document.querySelector('[data-node-id="ATN2"]'); return el ? el.getAttribute('data-anim-trigger-node') : null; })()`);
    check('W-125 动画触发器 → data-anim-trigger-node 落盘且导出含 data-node-id',
      atnNode === 'ATN1' && atnHtml.includes('data-anim-trigger-node="ATN1"') && atnHtml.includes('data-node-id="ATN1"'), atnNode);

    const axDoc = docOf([textNode('AX1', 100, 100, 300, 60, '多动画')]);
    axDoc.slides[0].nodes[0].anim = 'fadeIn';
    axDoc.slides[0].nodes[0].animExtra = [{ anim: 'pulse' }, { anim: 'shake', delay: 100 }];
    await c.loadDoc(axDoc);
    await sleep(250);
    const axHtml = await c.exportHtml('[data-export="true"]');
    const axDoc2 = await c.getDoc();
    check('W-126 同对象多动画 → animExtra 落盘并导出 data-anim-extra',
      Array.isArray(axDoc2.slides[0].nodes[0].animExtra) && axDoc2.slides[0].nodes[0].animExtra.length === 2 &&
      axHtml.includes('data-anim-extra='), axDoc2.slides[0].nodes[0].animExtra);

    const abDoc = docOf([
      textNode('ABA', 100, 100, 300, 60, '源动画'),
      textNode('ABB', 100, 220, 300, 60, '目标'),
    ]);
    abDoc.slides[0].nodes[0].anim = 'flyIn';
    abDoc.slides[0].nodes[0].animDuration = 800;
    await c.loadDoc(abDoc);
    await sleep(250);
    const abaC = await centerOf(c, 'ABA');
    await c.clickAt(abaC.x, abaC.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-anim-brush-copy="true"]').click()`);
    await sleep(100);
    const abbC = await centerOf(c, 'ABB');
    await c.clickAt(abbC.x, abbC.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-anim-brush-paste="true"]').click()`);
    await sleep(250);
    const abAfter = await c.getDoc();
    check('W-127 动画刷 → 复制 A 的动画并应用到 B（anim + 时长）',
      abAfter.slides[0].nodes[1].anim === 'flyIn' && abAfter.slides[0].nodes[1].animDuration === 800,
      { a: abAfter.slides[0].nodes[1].anim, d: abAfter.slides[0].nodes[1].animDuration });

    await c.loadDoc(docOf([textNode('LSR', 100, 100, 300, 80, '激光笔')]));
    await sleep(250);
    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(800);
    await c.key('l', 'KeyL', 76);
    await sleep(200);
    const laser1 = await c.eval(`!!document.querySelector('[data-laser-dot="true"]')`);
    await c.eval(`window.dispatchEvent(new MouseEvent('mousemove', { clientX: 300, clientY: 200, bubbles: true }))`);
    await sleep(150);
    const laserStyle = await c.eval(`(() => { const d = document.querySelector('[data-laser-dot="true"]'); return d ? d.getAttribute('style') : ''; })()`);
    await c.key('l', 'KeyL', 76);
    await sleep(200);
    const laser2 = await c.eval(`!!document.querySelector('[data-laser-dot="true"]')`);
    check('W-128 放映激光笔 → L 开/关，红点跟随鼠标', laser1 && !!laserStyle && laserStyle.includes('300px') && !laser2, { laser1, laserStyle: (laserStyle || '').slice(0, 80), laser2 });
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    // ── v3.26.3 简繁转换 / 艺术字 / 放大镜 / @提醒 ──────────────────────
    await c.loadDoc(docOf([textNode('ZHT', 100, 100, 300, 60, '简繁转换测试')]));
    await sleep(250);
    const zhtC = await centerOf(c, 'ZHT');
    await c.clickAt(zhtC.x, zhtC.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-zh-convert="t"]').click()`);
    await sleep(200);
    const zh1 = (await c.getDoc()).slides[0].nodes[0].runs.map((r) => r.t).join('');
    await c.eval(`document.querySelector('[data-zh-convert="s"]').click()`);
    await sleep(200);
    const zh2 = (await c.getDoc()).slides[0].nodes[0].runs.map((r) => r.t).join('');
    check('W-129 简繁转换 → 转繁体 / 转简体 来回可逆', zh1 === '簡繁轉換測試' && zh2 === '简繁转换测试', { zh1, zh2 });

    await c.eval(`document.querySelector('[data-wordart="gradient"]').click()`);
    await sleep(200);
    const wd1 = (await c.getDoc()).slides[0].nodes[0].runs[0].gradient;
    await c.eval(`document.querySelector('[data-wordart="outline"]').click()`);
    await sleep(200);
    const wd2 = (await c.getDoc()).slides[0].nodes[0].runs[0];
    check('W-130 艺术字预设 → 渐变 / 描边一键应用', Array.isArray(wd1) && wd1.length === 2 && wd2.stroke === '@text' && wd2.strokeWidth === 1, { wd1, wd2 });

    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(800);
    await c.key('m', 'KeyM', 77);
    await sleep(200);
    const mg1 = await c.eval(`document.querySelector('.ape-present-frame').style.transform`);
    await c.key('m', 'KeyM', 77);
    await sleep(200);
    const mg2 = await c.eval(`document.querySelector('.ape-present-frame').style.transform`);
    check('W-131 放大镜 → M 开（scale 1.5）/ 再按恢复', mg1.includes('scale(1.5)') && mg2 === '', { mg1, mg2 });
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    const cmtDoc2 = docOf([textNode('CMT2', 100, 100, 300, 60, '评论')]);
    cmtDoc2.slides[0].comments = [{ id: 'c-1', text: '请 @张三 看这里', resolved: false }];
    await c.loadDoc(cmtDoc2);
    await sleep(250);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(200);
    const cm2 = await c.eval(`(() => { const el = document.querySelector('[data-comment-mention]'); return el ? el.textContent : null; })()`);
    check('W-132 @提醒 → 批注中的 @张三 高亮为 data-comment-mention', cm2 === '@张三', cm2);
    await c.eval(`(() => { const p = document.querySelector('[data-comments-panel]'); const b = p && p.querySelector('button'); if (b) b.focus(); return !!b; })()`);
    for (let i = 0; i < 6; i += 1) await c.key('Tab', 'Tab', 9);
    const cmTrap = await c.eval(`(() => { const a = document.activeElement; const p = document.querySelector('[data-comments-panel]'); return { modal: p ? p.getAttribute('aria-modal') : null, inPanel: !!(a && a.closest && a.closest('[data-comments-panel]')) }; })()`);
    check('W-133 批注面板 → aria-modal + Tab 圈闭在面板内', cmTrap.modal === 'true' && cmTrap.inPanel, cmTrap);
    await c.clickSel('[data-toggle-comments="true"]');
    await sleep(150);

    // ── v3.26.5 录制放映旁白 + 文档加密 ─────────────────────────────────
    const narDoc2 = docOf([textNode('NAR1', 100, 100, 300, 60, '旁白页')]);
    narDoc2.slides[0].narration = 'data:audio/webm;base64,AAAA';
    await c.loadDoc(narDoc2);
    await sleep(250);
    const narBack = (await c.getDoc()).slides[0].narration;
    const narHtml = await c.exportHtml('[data-export="true"]');
    check('W-134 旁白 narration → 序列化落盘 + 导出 HTML 含 audio.ape-narration',
      narBack === 'data:audio/webm;base64,AAAA' && narHtml.includes('ape-narration') && narHtml.includes('data-narration-for="0"'), narBack);

    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(800);
    const narIn = await c.eval(`(() => { const f = document.querySelector('.ape-present-frame'); if (!f || !f.contentDocument) return null; const a = f.contentDocument.querySelector('audio.ape-narration'); return { has: !!a, src: a ? (a.getAttribute('src') || '').slice(0, 30) : null, idx: f.contentDocument.body.getAttribute('data-narration-index') }; })()`);
    const narBtn = await c.eval(`!!document.querySelector('[data-narrate-toggle="true"]')`);
    const narHint = await c.eval(`(() => { const e = document.querySelector('[data-present-hint="true"]'); return e ? e.textContent : ''; })()`);
    check('W-134b 放映 → 当前页旁白 audio 存在 + data-narration-index=0 + 录制旁白按钮/hint 有 N',
      !!narIn && narIn.has && narIn.idx === '0' && narBtn && narHint.includes('N 录制旁白'), narIn);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);

    const dcMod = await import(new URL('../../src/utils/docCrypto.ts', import.meta.url).href);
    const encText = await dcMod.encryptApeText('hello世界', 'pw1');
    const decText = await dcMod.decryptApeText(encText, 'pw1');
    let badPwText = '';
    try { await dcMod.decryptApeText(encText, 'wrong'); } catch (e) { badPwText = e && e.message ? e.message : String(e); }
    check('W-135 文档加密 → AES-GCM 加解密往返 + 错密码报错',
      dcMod.isEncryptedApeText(encText) && decText === 'hello世界' && badPwText.includes('密码错误'), { len: encText.length, badPwText });

    // ── v3.26.6 拼音指南 / 修订模式 / 导出长图 ───────────────────────────
    await c.loadDoc(docOf([textNode('PY1', 100, 100, 400, 80, '绝对演示')]));
    await sleep(250);
    const pyC = await centerOf(c, 'PY1');
    await c.clickAt(pyC.x, pyC.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-pinyin-apply="true"]').click()`);
    await sleep(250);
    const pyDoc = await c.getDoc();
    const pyRun = pyDoc.slides[0].nodes[0].runs[0];
    const pyRuby = await c.eval(`(() => { const rubies = document.querySelectorAll('[data-node-id="PY1"] ruby[data-pinyin]'); if (rubies.length === 0) return null; const rts = Array.from(rubies).map((r) => r.querySelector('rt').textContent); return { n: rubies.length, rts }; })()`);
    const pyHtml = await c.exportHtml('[data-export="true"]');
    check('W-136 拼音指南 → pinyin 落盘 + 编辑器 ruby/rt + 导出 HTML 含 ruby',
      JSON.stringify(pyRun.pinyin) === JSON.stringify(['jué', 'duì', 'yǎn', 'shì']) &&
      !!pyRuby && pyRuby.n === 4 && pyRuby.rts.join(',') === 'jué,duì,yǎn,shì' &&
      pyHtml.includes('<ruby data-pinyin="true">'), { py: pyRun.pinyin, pyRuby });

    const revDoc1 = docOf([textNode('REV1', 100, 100, 400, 80, '原文')]);
    revDoc1.trackChanges = true;
    await c.loadDoc(revDoc1);
    await sleep(250);
    const revC = await centerOf(c, 'REV1');
    await c.dblclickAt(revC.x, revC.y);
    await sleep(300);
    await c.eval(`(() => { const el = document.querySelector('[data-text-editor="true"] [contenteditable]'); if (!el) return false; el.innerText = '改后文本'; el.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()`);
    await sleep(300);
    await c.key('Escape', 'Escape', 27);
    await sleep(300);
    const revDoc2 = await c.getDoc();
    const rev1 = (revDoc2.revisions ?? [])[0];
    check('W-137 修订模式 → 编辑退出后记录 before/after',
      !!rev1 && rev1.before === '原文' && rev1.after === '改后文本' && rev1.nodeId === 'REV1', rev1);
    await c.clickSel('[data-revisions-btn="true"]');
    await sleep(250);
    const revPanel = await c.eval(`({ panel: !!document.querySelector('[data-revisions-panel]'), track: !!document.querySelector('[data-track-toggle="true"].seg--on'), items: document.querySelectorAll('[data-rev-item]').length })`);
    await c.eval(`document.querySelector('[data-rev-reject]').click()`);
    await sleep(300);
    const revDoc3 = await c.getDoc();
    const revText = revDoc3.slides[0].nodes[0].runs.map((r) => r.t).join('');
    check('W-137b 修订面板 → 拒绝后文本回滚为原文 + 记录清空',
      revPanel.panel && revPanel.items >= 1 && revText === '原文' && (revDoc3.revisions ?? []).length === 0, { revPanel, revText });
    await c.clickSel('[data-revisions-btn="true"]');
    await sleep(150);

    const longMod = await import(new URL('../../electron/preload.ts', import.meta.url).href).catch(() => null);
    // 长图 IPC 的端到端在桌面壳；Web e2e 验证渲染层入口链存在（FileMenu 项 + bridge 类型）
    const longSrc = fs.readFileSync(new URL('../../electron/main.ts', import.meta.url), 'utf8');
    const longPreload = fs.readFileSync(new URL('../../electron/preload.ts', import.meta.url), 'utf8');
    const longTop = fs.readFileSync(new URL('../../src/components/TopBar.tsx', import.meta.url), 'utf8');
    check('W-138 导出长图 → 主进程 handler + preload 桥 + FileMenu 入口全链在位',
      longSrc.includes("ipcMain.handle('ape:exportLongImage'") && longSrc.includes('cv.height = h * urls.length') &&
      longPreload.includes("invoke('ape:exportLongImage'") && longTop.includes('onExportLongImage'), { longMod: !!longMod });

    // ── v3.26.7 讲义/备注母版 + 多标签窗口 ──────────────────────────────
    const pmDoc = docOfSlides([
      slide('PM0', [textNode('PMT0', 100, 100, 300, 60, '一页')]),
      slide('PM1', [textNode('PMT1', 100, 100, 300, 60, '二页')]),
    ]);
    pmDoc.handoutMaster = { header: '讲义页眉示例', footer: '讲义页脚示例', pageNumber: true };
    pmDoc.notesMaster = { header: '备注页眉示例', footer: '备注页脚示例', pageNumber: true };
    await c.loadDoc(pmDoc);
    await sleep(250);
    const hmInput = await c.eval(`(() => { const el = document.querySelector('[data-handout-master-header-input="true"]'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '讲义页眉示例2'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(250);
    const pmAfter = await c.getDoc();
    check('W-139 讲义/备注母版 UI → 改讲义页眉落盘 handoutMaster.header', hmInput && pmAfter.handoutMaster && pmAfter.handoutMaster.header === '讲义页眉示例2', pmAfter.handoutMaster);

    await c.clickSel('[data-print-open="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-print-handout="6"]').click()`);
    await sleep(120);
    await c.eval(`(() => { window.__printFrames = []; window.__printObs = new MutationObserver((muts) => { for (const mu of muts) for (const n of mu.addedNodes) { if (n && n.tagName === 'IFRAME' && n.hasAttribute('data-ape-print-frame')) { window.__printFrames.push(n); try { n.contentWindow.print = () => {}; } catch (e) {} } } }); window.__printObs.observe(document.body, { childList: true }); return true; })()`);
    await c.eval(`document.querySelector('[data-print-start="true"]').click()`);
    let pmHand = null;
    for (let i = 0; i < 60 && !pmHand; i += 1) {
      await sleep(200);
      pmHand = await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (!f || !f.contentDocument) return null; const t = f.contentDocument.body.innerText || ''; return { hasHead: t.includes('讲义页眉示例2'), hasFoot: t.includes('讲义页脚示例'), hasPage: t.includes('1 / 1'), text: t.slice(0, 80) }; })()`);
    }
    check('W-139b 讲义打印 → 讲义母版 页眉/页脚/页码 出现在 handout 页', !!pmHand && pmHand.hasHead && pmHand.hasFoot && pmHand.hasPage, pmHand);
    await sleep(300);
    await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (f && f.contentWindow) f.contentWindow.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(250);

    await c.clickSel('[data-print-open="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-print-handout="0"]').click()`);
    await sleep(120);
    await c.eval(`document.querySelector('[data-print-notes="on"]').click()`);
    await sleep(120);
    await c.eval(`window.__printFrames = []`);
    await c.eval(`document.querySelector('[data-print-start="true"]').click()`);
    let pmNotes = null;
    for (let i = 0; i < 60 && !pmNotes; i += 1) {
      await sleep(200);
      pmNotes = await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (!f || !f.contentDocument) return null; const ns = f.contentDocument.querySelectorAll('.ape-notes-page'); if (!ns.length) return null; const t = ns[0].innerText || ''; return { hasHead: t.includes('备注页眉示例'), hasFoot: t.includes('备注页脚示例') }; })()`);
    }
    check('W-139c 备注页打印 → 备注母版 页眉/页脚 出现在 notes page', !!pmNotes && pmNotes.hasHead && pmNotes.hasFoot, pmNotes);
    await sleep(300);
    await c.eval(`(() => { const f = (window.__printFrames || [])[0]; if (f && f.contentWindow) f.contentWindow.dispatchEvent(new Event('afterprint')); return true; })()`);
    await sleep(250);

    await c.loadDoc(docOf([textNode('TABC', 100, 100, 300, 60, '标签一内容')]));
    await sleep(400);
    const tab0 = await c.eval(`document.querySelectorAll('[data-doc-tab]').length`);
    await c.clickSel('[data-doc-tab-new="true"]');
    await sleep(400);
    const tab1 = await c.eval(`document.querySelectorAll('[data-doc-tab]').length`);
    const newTabDoc = await c.getDoc();
    await c.eval(`document.querySelectorAll('[data-doc-tab]')[0].click()`);
    await sleep(400);
    const backDoc = await c.getDoc();
    check('W-140 多标签窗口 → 新标签建空白文档，点回旧标签恢复原文档',
      tab0 === 1 && tab1 === 2 && newTabDoc.slides[0].nodes.length === 0 &&
      backDoc.slides[0].nodes.length > 0 && backDoc.slides[0].nodes[0].runs[0].t === '标签一内容',
      { tab0, tab1, newNodes: newTabDoc.slides[0].nodes.length, backText: backDoc.slides[0].nodes[0]?.runs?.[0]?.t });

    // ── v3.26.8 导出 Word + 抠图 ─────────────────────────────────────────
    const wdDoc = docOfSlides([
      slide('WD1', [textNode('WDT1', 100, 100, 400, 60, 'Word 导出测试')]),
      slide('WD2', [textNode('WDT2', 100, 100, 400, 60, '第二页文字')]),
    ]);
    await c.loadDoc(wdDoc);
    await sleep(250);
    await c.eval(`(() => { window.__docxBlob = null; if (!window.__docxPatch) { window.__docxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__docxBlob = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-file-menu-trigger="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-file-menu-item="export-docx"]').click()`);
    let wdInfo = null;
    for (let i = 0; i < 30 && !wdInfo; i += 1) {
      await sleep(200);
      wdInfo = await c.eval(`(async () => { if (!window.__docxBlob) return null; const u = new Uint8Array(await window.__docxBlob.arrayBuffer()); const s = new TextDecoder('utf-8').decode(u); return { len: u.length, hasDoc: s.includes('word/document.xml'), hasText: s.includes('Word 导出测试'), hasPage2: s.includes('第二页文字'), hasBreak: s.includes('w:type="page"') }; })()`);
    }
    check('W-141 导出 Word（.docx）→ ZIP 含 word/document.xml + 两页文字 + 分页符', !!wdInfo && wdInfo.hasDoc && wdInfo.hasText && wdInfo.hasPage2 && wdInfo.hasBreak, wdInfo);

    const cutSrc = await c.eval(`(() => { const cv = document.createElement('canvas'); cv.width = 60; cv.height = 60; const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 60, 60); g.fillStyle = '#e53935'; g.fillRect(20, 20, 20, 20); return cv.toDataURL('image/png'); })()`);
    const cutDoc = docOf([{ id: 'CUT1', type: 'image', box: { x: 100, y: 100, w: 300, h: 300 }, src: cutSrc, fit: 'contain' }]);
    await c.loadDoc(cutDoc);
    await sleep(250);
    const cutC = await centerOf(c, 'CUT1');
    await c.clickAt(cutC.x, cutC.y);
    await sleep(250);
    await c.eval(`document.querySelector('[data-image-cutout="true"]').click()`);
    await sleep(800);
    const cutAfter = await c.getDoc();
    const cutSrc2 = cutAfter.slides[0].nodes[0].src;
    const cutPix = await c.eval(`(async () => { const img = new Image(); img.src = ${JSON.stringify(cutSrc2)}; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const a = g.getImageData(1, 1, 1, 1).data; const b = g.getImageData(30, 30, 1, 1).data; return { corner: [a[0], a[1], a[2], a[3]], center: [b[0], b[1], b[2], b[3]] }; })()`);
    check('W-142 抠图（去背景）→ 四角白底变透明（alpha 0）+ 中心红色保留',
      !!cutPix && cutPix.corner[3] === 0 && cutPix.center[3] === 255 && cutPix.center[0] > 150 && cutPix.center[1] < 100, cutPix);

    // ── v3.26.9 PPTX 兼容补齐 ────────────────────────────────────────────
    const pxDoc = docOfSlides([
      slide('PX1', [textNode('PXT1', 100, 100, 300, 60, '一')]),
      slide('PX2', [textNode('PXT2', 100, 100, 300, 60, '二')]),
      slide('PX3', [textNode('PXT3', 100, 100, 300, 60, '三')]),
    ]);
    pxDoc.slides[0].transition = 'fade';
    pxDoc.slides[0].section = '引言';
    pxDoc.slides[1].transition = 'slide';
    pxDoc.slides[1].section = '引言';
    pxDoc.slides[1].hidden = true;
    pxDoc.slides[2].section = '正文';
    await c.loadDoc(pxDoc);
    await sleep(250);
    await c.eval(`(() => { window.__pxBlob = null; if (!window.__pxPatch) { window.__pxPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__pxBlob = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-export-pptx="true"]');
    let pxInfo = null;
    for (let i = 0; i < 60 && !pxInfo; i += 1) {
      await sleep(200);
      pxInfo = await c.eval(`(async () => { if (!window.__pxBlob) return null; const u = new Uint8Array(await window.__pxBlob.arrayBuffer()); const s = new TextDecoder('utf-8').decode(u); return { len: u.length, fade: s.includes('<p:fade/>'), push: s.includes('<p:push'), hidden: s.includes('show="0"'), section: s.includes('p14:sectionLst'), secName: s.includes('引言') }; })()`);
    }
    check('W-143 PPTX 兼容补齐 → 切换 p:transition / 隐藏 show="0" / 分节 sectionLst 写进 pptx',
      !!pxInfo && pxInfo.fade && pxInfo.push && pxInfo.hidden && pxInfo.section && pxInfo.secName, pxInfo);

    // ── v3.26.10 导出 OFD / GIF / 视频 ───────────────────────────────────
    const ofdDoc = docOf([textNode('OFDT', 100, 100, 400, 80, 'OFD 文字')]);
    await c.loadDoc(ofdDoc);
    await sleep(250);
    await c.eval(`(() => { window.__ofdBlob = null; if (!window.__ofdPatch) { window.__ofdPatch = true; const orig = URL.createObjectURL; URL.createObjectURL = function (b) { window.__ofdBlob = b; return orig.call(URL, b); }; } return true; })()`);
    await c.clickSel('[data-file-menu-trigger="true"]');
    await sleep(200);
    await c.eval(`document.querySelector('[data-file-menu-item="export-ofd"]').click()`);
    let ofdInfo = null;
    for (let i = 0; i < 30 && !ofdInfo; i += 1) {
      await sleep(200);
      ofdInfo = await c.eval(`(async () => { if (!window.__ofdBlob) return null; const u = new Uint8Array(await window.__ofdBlob.arrayBuffer()); const s = new TextDecoder('utf-8').decode(u); return { len: u.length, ofd: s.includes('ofd:OFD'), doc: s.includes('Doc_0/Document.xml'), content: s.includes('OFD 文字') }; })()`);
    }
    check('W-144 导出 OFD → zip 含 OFD.xml/Document.xml/Content 文字', !!ofdInfo && ofdInfo.ofd && ofdInfo.doc && ofdInfo.content, ofdInfo);

    const gifMod = await import(new URL('../../src/export/gif.ts', import.meta.url).href);
    const gifFrames = [
      { width: 4, height: 4, rgba: new Uint8Array(64).fill(255) },
      { width: 4, height: 4, rgba: new Uint8Array(64).fill(128) },
    ];
    const gifBytes = gifMod.encodeGif(gifFrames, 200);
    check('W-145 GIF 编码（gifenc）→ GIF89a 头 + 非空帧',
      gifBytes instanceof Uint8Array && gifBytes.length > 20 && Buffer.from(gifBytes.slice(0, 6)).toString() === 'GIF89a', { len: gifBytes.length });

    const mainSrc = fs.readFileSync(new URL('../../electron/main.ts', import.meta.url), 'utf8');
    const preloadSrc = fs.readFileSync(new URL('../../electron/preload.ts', import.meta.url), 'utf8');
    check('W-146 导出 GIF/视频 → main handler + preload 桥 + 菜单入口在位',
      mainSrc.includes("ipcMain.handle('ape:exportGif'") && mainSrc.includes("ipcMain.handle('ape:exportVideo'") &&
      preloadSrc.includes("invoke('ape:exportGif'") && preloadSrc.includes("invoke('ape:exportVideo'") &&
      mainSrc.includes('MediaRecorder') && mainSrc.includes('encodeGif('), { ok: true });

    // ── v3.26.12 审查修复回归 ─────────────────────────────────────────────
    const daDoc2 = docOf([textNode('DAD2', 100, 100, 300, 60, '日期')]);
    daDoc2.master = { dateText: 'OLD-DATE', dateAuto: true };
    await c.loadDoc(daDoc2);
    await sleep(250);
    const daHtml = await c.exportHtml('[data-export="true"]');
    const daCount = (daHtml.match(/data-master-el="date"/g) || []).length;
    check('W-147 dateAuto 优先 → 只有一个 date 元素（不再和 dateText 叠）',
      daCount === 1 && daHtml.includes('data-date-auto="true"') && !daHtml.includes('OLD-DATE'), { daCount });

    const hidNar = docOfSlides([
      slide('HN1', [textNode('HNT1', 100, 100, 300, 60, '隐藏页')]),
      slide('HN2', [textNode('HNT2', 100, 100, 300, 60, '旁白页')]),
    ]);
    hidNar.slides[0].hidden = true;
    hidNar.slides[1].narration = 'data:audio/webm;base64,AAAA';
    await c.loadDoc(hidNar);
    await sleep(250);
    await c.eval(`document.querySelector('[data-ape-present="true"]').click()`);
    await sleep(800);
    const hnInfo = await c.eval(`(() => { const f = document.querySelector('.ape-present-frame'); if (!f || !f.contentDocument) return null; const d = f.contentDocument; const a = d.querySelector('audio.ape-narration'); return { idx: d.body.getAttribute('data-narration-index'), has: !!a }; })()`);
    check('W-148 隐藏页后旁白：data-narration-index 用 data-index（=1）且 narration-for 对上',
      !!hnInfo && hnInfo.idx === '1' && hnInfo.has, hnInfo);
    await c.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(250);
  });
}