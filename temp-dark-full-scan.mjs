import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { connect, sleep } from './tests/e2e/cdp.mjs';

const URL = 'http://127.0.0.1:4180/';
const PORT = 9351;
const exe = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-darkscan-'));
const edge = spawn(exe, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
  '--window-size=1440,900', URL], { stdio: 'ignore' });

const scan = async (c, label) => {
  const r = await c.eval(`(() => {
    const out = { white: [], darkText: [] };
    for (const el of document.querySelectorAll('body *')) {
      if (el.offsetParent === null && el.tagName !== 'HTML' && el.tagName !== 'BODY') continue;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      const cls = (typeof el.className === 'string' ? el.className : '').split(' ')[0] || el.tagName;
      // 白色或近白背景
      if (bg === 'rgb(255, 255, 255)' || bg === 'rgb(250, 250, 250)') out.white.push(cls);
      // 深色文字在暗底上（不可读）—— 判断 color 亮度低且父级背景也低
      const m = cs.color.match(/rgb\\((\\d+), (\\d+), (\\d+)\\)/);
      if (m) {
        const lum = 0.3 * +m[1] + 0.59 * +m[2] + 0.11 * +m[3];
        if (lum < 60) out.darkText.push(cls);
      }
    }
    return { white: [...new Set(out.white)].slice(0, 30), darkText: [...new Set(out.darkText)].slice(0, 30) };
  })()`);
  console.log('[' + label + '] white:', JSON.stringify(r.white));
  console.log('[' + label + '] darkText:', JSON.stringify(r.darkText));
};

const tryClick = async (c, sel) => {
  const ok = await c.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  await sleep(300);
  return ok;
};

try {
  const c = await connect(PORT, URL);
  await sleep(1200);
  await tryClick(c, '[data-toggle-dark-ui]');
  await sleep(300);
  console.log('theme =', await c.eval(`document.documentElement.getAttribute('data-ui-theme')`));

  await scan(c, 'base');

  // 各个面板逐个开
  const panels = [
    ['[data-toggle-comments]', '.comments-panel', 'comments'],
    ['[data-ape-json]', '.json-panel', 'json'],
    ['[data-shortcut-help-btn]', '.shortcut-dialog', 'shortcut'],
    ['[data-spellcheck-btn]', '.spellcheck-panel', 'spellcheck'],
  ];
  for (const [btn, panel, label] of panels) {
    const opened = await tryClick(c, btn);
    await sleep(400);
    const has = await c.eval(`!!document.querySelector(${JSON.stringify(panel)})`);
    console.log(`${label}: clicked=${opened} panel=${has}`);
    if (has) {
      const bg = await c.eval(`getComputedStyle(document.querySelector(${JSON.stringify(panel)})).backgroundColor`);
      console.log(`  ${label} bg = ${bg}`);
      await scan(c, label);
      await tryClick(c, btn);
      await sleep(250);
    }
  }

  // 形状下拉 / 图表下拉 / 版式 / 媒体 / 查找
  const dropdowns = [
    ['[data-ape-shape-panel]', '.shape-panel', 'shape'],
    ['[data-ape-chart-panel]', '.chart-panel', 'chart'],
    ['[data-ape-layout-panel]', '.layout-panel', 'layout'],
    ['[data-ape-media-panel]', '.media-panel', 'media'],
    ['[data-ape-find]', '.find-panel', 'find'],
  ];
  for (const [btn, panel, label] of dropdowns) {
    const opened = await tryClick(c, btn);
    await sleep(400);
    const has = await c.eval(`!!document.querySelector(${JSON.stringify(panel)})`);
    console.log(`${label}: clicked=${opened} panel=${has}`);
    if (has) {
      const bg = await c.eval(`getComputedStyle(document.querySelector(${JSON.stringify(panel)})).backgroundColor`);
      console.log(`  ${label} bg = ${bg}`);
      await tryClick(c, btn);
      await sleep(250);
    }
  }

  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('F:/deepseekharne-workspace/temp/ape-dark-scan.png', Buffer.from(shot.data, 'base64'));
  c.close(); edge.kill();
  console.log('done');
} catch (e) {
  console.error(e && e.stack ? e.stack : e);
  process.exitCode = 1;
  try { edge.kill(); } catch {}
}
