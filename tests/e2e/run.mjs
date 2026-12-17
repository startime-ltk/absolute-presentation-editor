/**
 * tests/e2e/run.mjs — npm run e2e 入口（S15 固化）
 *
 * 一条命令：vite build → preview:4173 → 全新 profile 的 headless Edge →
 * G1—G7 → 清理进程 → 失败 exit 非 0。
 *
 * 遵循 PROGRESS 坑 3/7/10/19：
 *  - profile 放 %TEMP%（不放项目目录，否则 vite 文件监听被浏览器独占的 Cookies 打崩）；
 *  - 每次全新 bundle；结尾显式 exit；看门狗兜底；
 *  - 启动前清掉占着 4173 的旧 preview 与占着 CDP 端口的旧 headless Edge（否则
 *    --strictPort 会让新 preview 起不来，测试偷偷跑在旧进程上 —— 本轮实测踩到）；
 *  - CDP 端口用动态空闲端口，避免与历史会话残留冲突。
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
const APP = 'http://127.0.0.1:4173/';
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

/** 终止指定 CDP 端口 / 4173 端口上的旧进程，以及所有 headless 测试 Edge。 */
function killStale() {
  if (process.platform !== 'win32') return;
  const ps = spawnSync('powershell', ['-NoProfile', '-Command', `
    $ports = @(4173, ${cdpPort || 9222});
    foreach ($port in $ports) {
      $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue;
      foreach ($c in $conns) {
        $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue;
        if ($p -and $p.Name -in @('node.exe','cmd.exe','msedge.exe')) {
          taskkill /PID $p.ProcessId /T /F 2>$null | Out-Null;
        }
      }
    }
    $edges = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -match '--remote-debugging-port' };
    foreach ($e in $edges) { taskkill /PID $e.ProcessId /T /F 2>$null | Out-Null; }
  `], { stdio: 'ignore' });
  void ps;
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
  killStale();
  cleanupProfile();
  process.exit(3);
}, 15 * 60 * 1000);
watchdog.unref?.();

async function main() {
  // 0) 选空闲 CDP 端口，清掉历史残留（旧 preview / 旧 headless Edge）
  cdpPort = await freePort();
  process.env.APE_E2E_CDP_PORT = String(cdpPort);
  log('0/5 清理历史残留进程（4173 / CDP ' + cdpPort + '）…');
  killStale();
  await sleep(400);

  // 1) build
  log('1/5 vite build …');
  const buildCode = runNode(['build']);
  if (buildCode !== 0) throw new Error(`vite build 失败，exit=${buildCode}`);

  // 2) preview（严格端口，确保测得是刚 build 的产物）
  log('2/5 vite preview --port 4173 --strictPort …');
  previewProc = spawn(process.execPath, [VITE_BIN, 'preview', '--port', '4173', '--strictPort'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  await waitHttp(APP);
  log('preview 已就绪');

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

  // 5) 清理
  log('5/5 清理浏览器 / preview 进程 …');
  cleanup();
  killStale(); // 兜底扫尾：确保没有残留 msedge / vite preview
  cleanupProfile();
  clearTimeout(watchdog);
  finish(); // 打印统计并 exit（失败 → 1）
}

main().catch((err) => {
  console.error('[e2e] 异常：', err && err.stack ? err.stack : err);
  import('./runner.mjs').then(({ check }) => {
    check('e2e 生命周期无异常', false, (err && err.message) || String(err));
    cleanup();
    killStale();
    cleanupProfile();
    clearTimeout(watchdog);
    finish();
  });
});
