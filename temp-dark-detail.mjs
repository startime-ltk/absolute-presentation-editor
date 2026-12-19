import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { connect, sleep } from './tests/e2e/cdp.mjs';

const URL = 'http://127.0.0.1:4180/';
const PORT = 9353;
const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-darkscan3-'));
const edge = spawn(exe, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
  '--window-size=1440,900', URL], { stdio: 'ignore' });

try {
  const c = await connect(PORT, URL);
  await sleep(1200);
  await c.eval(`document.querySelector('[data-toggle-dark-ui]').click()`);
  await sleep(300);
  // 打开版式面板
  await c.eval(`(() => { const el=[...document.querySelectorAll('button')].find(b=>(b.textContent||'').trim().startsWith('版式')); el && el.click(); })()`);
  await sleep(450);
  const detail = await c.eval(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('[data-layout-panel] *, .layout-panel *')) {
      if (el.offsetParent === null) continue;
      const cs = getComputedStyle(el);
      if (cs.backgroundColor === 'rgb(255, 255, 255)') {
        out.push({ tag: el.tagName, cls: typeof el.className === 'string' ? el.className : '', txt: (el.textContent||'').trim().slice(0,20) });
      }
    }
    return out;
  })()`);
  console.log(JSON.stringify(detail, null, 2));
  c.close(); edge.kill();
} catch (e) { console.error(e && e.stack ? e.stack : e); try { edge.kill(); } catch {} }
