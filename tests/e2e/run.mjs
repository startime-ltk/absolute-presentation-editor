/**
 * tests/e2e/run.mjs — npm run e2e 入口（S15 固化 / BUGFIX-2026-12-17）
 *
 * 一条命令：vite build → preview:4174 → 全新 profile 的 headless Edge →
 * G1—G7 → 清理进程 → 失败 exit 非 0。
 *
 * 遵循 PROGRESS 坑 3/7/10/19：
 *  - profile 放 %TEMP%（不放项目目录，否则 vite 文件监听被浏览器独占的 Cookies 打崩）；
 *  - 每次全新 bundle；结尾显式 exit；看门狗兜底；
 *  - CDP 端口用动态空闲端口，避免与历史会话残留冲突。
 *
 * ── BUGFIX 2026-12-17：e2e 只管理自己启动的进程 ──────────────────────────────
 * 之前 killStale() 会 taskkill 任何占 4173 的进程 —— 那正是用户正在用的服务被杀的原因。
 * 现在：
 *  1. e2e 端口从 4173 换成 **4174**，4173 留给用户自己的常驻服务，e2e 连碰都不碰；
 *  2. 删除 killStale()，不再按端口 / 命令行去杀任何进程；
 *  3. 清理只对自己 spawn 的 previewProc / edgeProc 按 PID 调 killProcTree。
 * 验收口径同步改成：「e2e 自己启动的进程被清理，用户原有的 4173 服务不受影响」。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { connect, sleep } from './cdp.mjs';
import { runGroups } from './groups.mjs';
import { finish } from './runner.mjs';

const ROOT = process.cwd();
/** e2e 专用端口：4173 是给用户常驻服务用的，e2e 永不占用、永不清理它。 */
const APP_PORT = 4174;
const APP = `http://127.0.0.1:${APP_PORT}/`;
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

let cdpPort = 0;
let previewProc = null;
let edgeProc = null;
let profileDir = null;
let client = null;

function log(...a) { console.log('[e2e]', ...a); }

/** 找一个空闲 TCP 端口给 CDP（避免撞历史残留的 9222）。 */
function freePort() {
  return new Promise((res, rej) => {
    const srv = net.createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => res(p));
    });
  });
}

/** 找 Edge：固定路径优先，找不到用 where msedge 兜底。 */
function findEdge() {
  const fixed = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  if (fs.existsSync(fixed)) return fixed;
  const r = spawnSync('where', ['msedge'], { encoding: 'utf8', shell: true });
  const line = (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
  if (line) return line;
  throw new Error('找不到 msedge.exe（固定路径与 where 都失败）');
}

/**
 * 端口是否已被占用（只读探测，绝不清理占用者）。
 *
 * e2e 专用端口 4174 万一被占，就明确失败退出 —— 不会像旧 killStale() 那样去 taskkill
 * 占用者：那可能是别人的服务（4173 事故的根因）。清理由调用方自己决定。
 */
function portInUse(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(true));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(false)));
  });
}

function runNode(scriptArgs, opts = {}) {
  const r = spawnSync(process.execPath, [VITE_BIN, ...scriptArgs], {
    cwd: ROOT,
    stdio: 'inherit',
    ...opts,
  });
  return r.status === null ? 1 : r.status;
}

async function waitHttp(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch { /* preview 还没起来 */ }
    await sleep(250);
  }
  throw new Error(`preview 未在 ${timeoutMs}ms 内就绪：${url}`);
}

function killProcTree(proc) {
  if (!proc) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', shell: true });
  } else {
    try { proc.kill(); } catch { /* noop */ }
  }
}

/** 只清理 e2e 自己 spawn 的进程（CDP 连接 + edgeProc + previewProc），不碰任何外部进程。 */
function cleanup() {
  if (client) { try { client.close(); } catch { /* noop */ } client = null; }
  killProcTree(edgeProc);
  edgeProc = null;
  killProcTree(previewProc);
  previewProc = null;
}

function cleanupProfile() {
  if (profileDir) {
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* noop */ }
    profileDir = null;
  }
}

/** 看门狗：任何一步卡死都别把 npm run e2e 永远挂住（坑 10）。 */
const watchdog = setTimeout(() => {
  console.error('[e2e] 看门狗超时（15 分钟），强制清理并退出 3');
  cleanup();
  cleanupProfile();
  process.exit(3);
}, 15 * 60 * 1000);
watchdog.unref?.();

async function main() {
  // 0) 选空闲 CDP 端口（只做只读探测，不杀任何残留进程）
  cdpPort = await freePort();
  process.env.APE_E2E_CDP_PORT = String(cdpPort);
  log('0/5 选空闲 CDP 端口 ' + cdpPort + '（e2e 只管自己启动的进程，不碰 4173）…');

  // 1) build（v2.5.0 起网页端已移除：e2e 直接测桌面构建产物 dist-desktop）
  log('1/5 vite build --config vite.desktop.config.ts …');
  const buildCode = runNode(['build', '--config', 'vite.desktop.config.ts']);
  if (buildCode !== 0) throw new Error(`vite build 失败，exit=${buildCode}`);

  // 2) preview（e2e 专用端口 4174；启动前只读检查，有人占就明确失败，绝不 taskkill 别人）
  log(`2/5 vite preview --port ${APP_PORT} --strictPort …`);
  if (await portInUse(APP_PORT)) {
    throw new Error(`e2e 专用端口 ${APP_PORT} 已被占用；不会杀掉占用者，请释放后重试（4173 上的用户服务与 e2e 无关）。`);
  }
  previewProc = spawn(
    process.execPath,
    [VITE_BIN, 'preview', '--config', 'vite.desktop.config.ts', '--port', String(APP_PORT), '--strictPort'],
    {
      cwd: ROOT,
      stdio: 'ignore',
    },
  );
  await waitHttp(APP);
  log('preview 已就绪（' + APP + '）');

  // 3) headless Edge（全新 profile 放 %TEMP%，坑 19）
  log('3/5 起全新 profile 的 headless Edge …');
  const edge = findEdge();
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-e2e-'));
  edgeProc = spawn(edge, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    '--disable-sync',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,900',
    APP,
  ], { stdio: 'ignore' });

  // 4) 连 CDP + 跑 G1—G7
  log('4/5 连接 CDP 并跑 G1—G7 …');
  client = await connect(cdpPort, APP);
  await runGroups(client);

  // 5) 清理（只清 e2e 自己启动的进程；4173 上的用户服务绝不触碰）
  log('5/5 清理 e2e 自己启动的浏览器 / preview 进程 …');
  cleanup();
  cleanupProfile();
  clearTimeout(watchdog);
  finish(); // 打印统计并 exit（失败 → 1）
}

main().catch((err) => {
  console.error('[e2e] 异常：', err && err.stack ? err.stack : err);
  import('./runner.mjs').then(({ check }) => {
    check('e2e 生命周期无异常', false, (err && err.message) || String(err));
    cleanup();
    cleanupProfile();
    clearTimeout(watchdog);
    finish();
  });
});
