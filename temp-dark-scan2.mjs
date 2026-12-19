import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { connect, sleep } from './tests/e2e/cdp.mjs';

const URL = 'http://127.0.0.1:4180/';
const PORT = 9352;
const exe = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-darkscan2-'));
const edge = spawn(exe, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
  '--window-size=1440,900', URL], { stdio: 'ignore' });

const scan = async (c, label) => {
  const r = await c.eval(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.offsetParent === null) continue;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      const cls = (typeof el.className === 'string' ? el.className : '').split(' ')[0] || el.tagName;
      if (bg === 'rgb(255, 255, 255)' || bg === 'rgb(250, 250, 250)' || bg === 'rgb(251, 250, 248)') out.push(cls);
    }
    return [...new Set(out)].slice(0, 25);
  })()`);
  if (r.length) console.log('[' + label + '] WHITE:', JSON.stringify(r));
  else console.log('[' + label + '] clean');
};

const clickText = async (c, text) => {
  return await c.eval(`(() => {
    const el = [...document.querySelectorAll('button')].find(b => (b.textContent||'').trim().startsWith(${JSON.stringify(text)}));
    if (!el) return false; el.click(); return true;
  })()`);
};

try {
  const c = await connect(PORT, URL);
  await sleep(1200);
  await c.eval(`document.querySelector('[data-toggle-dark-ui]').click()`);
  await sleep(300);
  console.log('theme =', await c.eval(`document.documentElement.getAttribute('data-ui-theme')`));
  await scan(c, 'base');

  // 逐个面板：按钮文字 → 面板选择器
  const panels = [
    ['批注', '.comments-panel', 'comments', true],
    ['JSON', '.json-panel', 'json', true],
    ['快捷键', '.shortcut-dialog', 'shortcut', false],
    ['检查', '.spellcheck-panel', 'spellcheck', false],
    ['形状', '[data-shape-panel]', 'shape', false],
    ['图表', '.chart-panel', 'chart', false],
    ['版式', '[data-layout-panel]', 'layout', false],
    ['媒体', '[data-media-panel]', 'media', false],
    ['打印', '[data-print-panel]', 'print', false],
  ];
  for (const [btn, panel, label] of panels) {
    const ok = await clickText(c, btn);
    await sleep(450);
    const has = await c.eval(`!!document.querySelector(${JSON.stringify(panel)})`);
    if (!has) { console.log(`${label}: trigger=${ok} panel=absent (skip)`); continue; }
    const bg = await c.eval(`getComputedStyle(document.querySelector(${JSON.stringify(panel)})).backgroundColor`);
    console.log(`${label}: bg=${bg}`);
    await scan(c, label);
    await clickText(c, btn);
    await sleep(250);
  }

  // 查找面板：Ctrl+F
  await c.key('f', 'KeyF', 70, 2);
  await sleep(500);
  if (await c.eval(`!!document.querySelector('[data-find-panel]')`)) {
    console.log('find bg=', await c.eval(`getComputedStyle(document.querySelector('[data-find-panel]')).backgroundColor`));
    await scan(c, 'find');
    await c.key('Escape', 'Escape', 27);
    await sleep(300);
  }

  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('F:/deepseekharne-workspace/temp/ape-dark-scan2.png', Buffer.from(shot.data, 'base64'));
  c.close(); edge.kill();
  console.log('done');
} catch (e) {
  console.error(e && e.stack ? e.stack : e);
  process.exitCode = 1;
  try { edge.kill(); } catch {}
}
