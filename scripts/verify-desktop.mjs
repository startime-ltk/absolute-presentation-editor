/**
 * DESKTOP-1 真实验证（scripts/verify-desktop.mjs）
 *
 * 不是 adapter 单元测试：本脚本启动真实 Electron 窗口，CDP 连渲染进程，
 * 并用 Windows 系统文件对话框（SendKeys）实测「保存 .ape → 关闭 → 重新打开 → 打开 .ape」。
 *
 * 跑法：npm run verify:desktop（先 npm run build:desktop）
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const MAIN_JS = path.join(ROOT, 'dist-electron', 'electron', 'main.js');
const PORT = 9333;
const APE_PATH = path.join(os.tmpdir(), 'ape-desktop1-verify.ape');
const TEST_TITLE = '桌面验证文档-2026';

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    pass += 1;
    console.log('  PASS ' + name + (detail ? ' · ' + detail : ''));
  } else {
    fail += 1;
    console.log('  FAIL ' + name + (detail ? ' · ' + detail : ''));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** tsc 输出是 CommonJS，根 package.json 是 type:module；dist-electron 必须自带 type:commonjs。 */
function ensureCjsMarker() {
  const p = path.join(ROOT, 'dist-electron', 'package.json');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (!fs.existsSync(p)) fs.writeFileSync(p, '{\n  "type": "commonjs"\n}\n', 'utf8');
}

function startApp() {
  // DSH harness 注入了 ELECTRON_RUN_AS_NODE=1，会让 electron.exe 以纯 Node 模式启动
  // （require('electron') 解析到 npm 包而不是内置模块，app 为 undefined）。必须清掉。
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = spawn(ELECTRON, [MAIN_JS, `--remote-debugging-port=${PORT}`], {
    cwd: ROOT,
    stdio: 'ignore',
    env,
  });
  return proc;
}

async function targets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

async function waitForPage(timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const list = await targets();
      const page = list.find(
        (t) => t.type === 'page' && (t.url.includes('dist-desktop') || t.url.startsWith('file:')),
      );
      if (page && page.webSocketDebuggerUrl) return page;
    } catch {
      // Electron 还没起来。
    }
    await sleep(300);
  }
  throw new Error('Electron 页面 target 未在 30s 内出现');
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    const cb = pending.get(msg.id);
    if (cb) {
      pending.delete(msg.id);
      cb(msg);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (msg) =>
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result),
      );
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  return { ws, send, evalJs };
}

/** Windows SendKeys：把路径敲进当前系统文件对话框。 */
function sendKeys(keys) {
  const ps =
    'Add-Type -AssemblyName System.Windows.Forms; ' +
    '[System.Windows.Forms.SendKeys]::SendWait(' +
    JSON.stringify(keys) +
    ');';
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], {
    cwd: ROOT,
    stdio: 'ignore',
    shell: true,
  });
  return r.status === 0;
}

async function fillNativeDialog(filePath) {
  await sleep(1200); // 等原生对话框真正取得焦点
  sendKeys('^a');
  await sleep(150);
  sendKeys(filePath);
  await sleep(150);
  sendKeys('{ENTER}');
}

async function waitFile(timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (fs.existsSync(APE_PATH) && fs.statSync(APE_PATH).size > 0) return;
    await sleep(300);
  }
  throw new Error('.ape 文件未在 15s 内生成（系统对话框可能没拿到焦点）');
}

async function setTitle(client, title) {
  await client.evalJs(`document.querySelector('.tb-title').click()`);
  await sleep(200);
  await client.evalJs(`
    (() => {
      const el = document.querySelector('.tb-title-input');
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(title)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `);
  await client.evalJs(`document.querySelector('.tb-title-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
  await sleep(300);
}

async function currentTitle(client) {
  return client.evalJs(`document.querySelector('.tb-title') ? document.querySelector('.tb-title').textContent.trim() : null`);
}

async function main() {
  ensureCjsMarker();
  if (!fs.existsSync(ELECTRON)) throw new Error('找不到 electron.exe：' + ELECTRON);
  if (!fs.existsSync(MAIN_JS)) throw new Error('找不到主进程产物：' + MAIN_JS + '（先跑 npm run build:desktop）');

  try {
    fs.unlinkSync(APE_PATH);
  } catch {
    // noop
  }

  console.log('[verify] 1/4 启动真实 Electron 窗口 …');
  let proc = startApp();
  let page = await waitForPage();
  let client = await connect(page.webSocketDebuggerUrl);
  await sleep(1200);

  console.log('[verify] 2/4 安全配置 / 白名单 API / 路径校验 …');
  const apiKeys = await client.evalJs(`Object.keys(window.ape || {}).sort().join(',')`);
  check(
    'preload 只暴露五个白名单 API',
    apiKeys === 'getRecent,getVersion,loadPath,openFile,saveFile',
    apiKeys,
  );
  const noNode = await client.evalJs(
    `JSON.stringify({require:typeof require,process:typeof process,fs:typeof fs})`,
  );
  check('渲染进程无 Node 能力', noNode === '{"require":"undefined","process":"undefined","fs":"undefined"}', noNode);

  const traverse = await client.evalJs(
    `(async()=>{try{await window.ape.loadPath('../evil.txt');return 'ACCEPTED'}catch(e){return 'REJECTED:'+String(e.message||e)}})()`,
  );
  check('IPC 拒绝 ../evil.txt 路径穿越', String(traverse).startsWith('REJECTED:'), String(traverse).slice(0, 120));

  const size = await client.evalJs(`JSON.stringify({w:innerWidth,h:innerHeight})`);
  check('窗口可用尺寸 ≥ 900×600', JSON.parse(size).w >= 900 && JSON.parse(size).h >= 600, size);

  console.log('[verify] 3/4 系统对话框保存 .ape …');
  await setTitle(client, TEST_TITLE);
  check('标题改动进入文档', (await currentTitle(client)) === TEST_TITLE);
  await client.evalJs(`document.querySelector('[data-ape-save]').click()`);
  await fillNativeDialog(APE_PATH);
  await waitFile();
  const saved = JSON.parse(fs.readFileSync(APE_PATH, 'utf8'));
  check('.ape format 头', saved.format === 'ape-project', String(saved.format));
  check('.ape version=1', saved.version === 1, String(saved.version));
  check('.ape 含完整 Doc', saved.doc && Array.isArray(saved.doc.slides) && saved.doc.slides.length > 0);
  check('.ape 标题与编辑一致', saved.doc && saved.doc.meta && saved.doc.meta.title === TEST_TITLE, saved.doc?.meta?.title);

  console.log('[verify] 4/4 关掉 → 重开 → 系统对话框打开 .ape …');
  try { client.ws.close(); } catch { /* noop */ }
  proc.kill();
  await sleep(1200);

  proc = startApp();
  page = await waitForPage();
  client = await connect(page.webSocketDebuggerUrl);
  await sleep(1500);

  // 先新建，确认当前标题被清掉，证明后面的恢复来自「打开」而不是自动恢复缓存。
  await client.evalJs(`document.querySelector('[data-ape-new]').click()`);
  await sleep(400);
  const freshTitle = await currentTitle(client);
  check('新建后标题已重置', freshTitle !== TEST_TITLE, String(freshTitle));

  await client.evalJs(`document.querySelector('[data-ape-open]').click()`);
  await fillNativeDialog(APE_PATH);
  await sleep(1800);
  const reopened = await currentTitle(client);
  check('重新打开后标题完整恢复', reopened === TEST_TITLE, String(reopened));
  const reopenedSlides = await client.evalJs(
    `(()=>{const t=document.querySelector('.tb-title');return t?t.textContent.trim():null})()`,
  );
  check('重新打开后页面可用', reopenedSlides !== null);

  try { client.ws.close(); } catch { /* noop */ }
  proc.kill();
  await sleep(600);

  console.log(`\n[verify] 结果：PASS ${pass} / FAIL ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

const watchdog = setTimeout(() => {
  console.error('[verify] 看门狗超时（120s），强制退出');
  process.exit(2);
}, 120000);
watchdog.unref?.();

main().catch((err) => {
  console.error('[verify] 异常：' + (err && err.stack ? err.stack : err));
  process.exit(3);
});
