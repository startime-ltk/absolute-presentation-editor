import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { connect, sleep } from './tests/e2e/cdp.mjs';

const URL = 'http://127.0.0.1:4180/';
const PORT = 9355;
const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-pptxchart-'));
const edge = spawn(exe, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
  '--window-size=1440,900', URL], { stdio: 'ignore' });

try {
  const c = await connect(PORT, URL);
  await sleep(1200);
  // 注入一个柱状图文档
  const doc = {
    schema: 1,
    meta: { title: '原生图表验证', created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z' },
    page: { w: 1280, h: 720 },
    theme: { colors: { bg: '#ffffff', text: '#191816', muted: '#6f6c66', accent: '#a8442a' }, fonts: { latin: 'Arial', cjk: 'Noto Sans SC' } },
    slides: [{ id: 's1', nodes: [{
      id: 'CH', type: 'chart', box: { x: 100, y: 100, w: 600, h: 400 },
      chart: 'bar', data: [{ label: 'Q1', value: 30 }, { label: 'Q2', value: 55 }, { label: 'Q3', value: 42 }],
      style: { size: 12, lineHeight: 1.4, color: '@text', align: 'left', valign: 'top' },
    }] }],
  };
  await c.loadDoc(doc);
  await sleep(400);

  await c.eval(`(() => {
    window.__blob = null;
    if (!window.__patched) {
      window.__patched = true;
      const orig = URL.createObjectURL;
      URL.createObjectURL = function (b) { window.__blob = b; return orig.call(URL, b); };
    }
    return true;
  })()`);
  await c.clickSel('[data-export-pptx="true"]');

  let b64 = null;
  for (let i = 0; i < 60 && !b64; i += 1) {
    b64 = await c.eval(`(async () => {
      if (!window.__blob) return null;
      const u = new Uint8Array(await window.__blob.arrayBuffer());
      let s = ''; for (let k = 0; k < u.length; k += 1) s += String.fromCharCode(u[k]);
      return btoa(s);
    })()`).catch(() => null);
    if (!b64) await sleep(200);
  }
  if (!b64) throw new Error('未捕获到 PPTX 字节流');
  const tmp = 'F:/deepseekharne-workspace/temp/chart-native.pptx';
  fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
  console.log('pptx bytes =', Buffer.from(b64, 'base64').length);

  // 用 PowerShell Expand-Archive 解压
  const unzip = 'F:/deepseekharne-workspace/temp/chart-native-unzip';
  fs.rmSync(unzip, { recursive: true, force: true });
  const zipCopy = 'F:/deepseekharne-workspace/temp/chart-native.zip';
  fs.copyFileSync(tmp, zipCopy);
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Expand-Archive -Path '${zipCopy}' -DestinationPath '${unzip}' -Force`], { timeout: 60000 });

  const chartPath = path.join(unzip, 'ppt/charts/chart1.xml');
  console.log('chart1.xml exists =', fs.existsSync(chartPath));
  if (fs.existsSync(chartPath)) {
    const xml = fs.readFileSync(chartPath, 'utf8');
    console.log('has <c:barChart> =', xml.includes('<c:barChart>'));
    console.log('has Q1/Q2/Q3 =', xml.includes('Q1') && xml.includes('Q2') && xml.includes('Q3'));
    console.log('has value 55 =', xml.includes('<c:v>55</c:v>'));
  }
  const ct = fs.readFileSync(path.join(unzip, '[Content_Types].xml'), 'utf8');
  console.log('ContentTypes has chart override =', ct.includes('chart+xml'));
  const rels = fs.readFileSync(path.join(unzip, 'ppt/slides/_rels/slide1.xml.rels'), 'utf8');
  console.log('slide rels has chart =', rels.includes('/chart'));
  const slide = fs.readFileSync(path.join(unzip, 'ppt/slides/slide1.xml'), 'utf8');
  console.log('slide has graphicFrame =', slide.includes('<p:graphicFrame>'));
  console.log('slide has APEX1 meta =', slide.includes('APEX1:'));

  c.close(); edge.kill();
  console.log('done');
} catch (e) {
  console.error(e && e.stack ? e.stack : e);
  process.exitCode = 1;
  try { edge.kill(); } catch {}
}
