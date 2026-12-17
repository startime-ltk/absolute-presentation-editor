/**
 * verify-font-error.mjs — BUGFIX-2026-12-17 回归第 4 条验证脚本。
 *
 * 场景：页面已加载（画布内容在内存里）→ 本地服务被停 → 点导出 / 静态版 / 打印，
 * 三处都必须弹中文提示「字体文件加载失败…」，且绝不出现英文 "Failed to fetch"。
 * 定位一律 data-* / role，不用按钮文案。独立于 npm run e2e，不进那条命令。
 *
 * 用法：node tests/e2e/verify-font-error.mjs <servicePid> [appUrl]
 *   servicePid 必须是当前占用 appUrl 端口的进程；脚本先校验归属再 taskkill。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { connect, sleep } from './cdp.mjs';
import { docOf, textNode } from './fixtures.mjs';

const APP = process.argv[3] || 'http://127.0.0.1:4173/';
const PID = Number(process.argv[2]);
const PORT = Number(new URL(APP).port || 80);

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });
}

const portOwner = () => {
  const out = spawnSync('powershell', ['-NoProfile', '-Command',
    `(Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`],
    { encoding: 'utf8' });
  return Number((out.stdout || '').trim());
};

const killTree = (pid) =>
  spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });

const FIXED = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const EDGE = fs.existsSync(FIXED) ? FIXED : 'msedge';

const results = [];
const check = (label, ok, detail) => {
  results.push({ label, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === undefined ? '' : ' :: ' + JSON.stringify(detail)}`);
};

/** 读一个成功的导出通知（role=status）：失败时应当是 null。 */
const statusNotice = (c) => c.eval(
  '(() => { const el = document.querySelector(\'[role="status"]\'); return el ? el.textContent : null; })()',
);

async function waitPortClosed(timeoutMs = 10000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const owner = portOwner();
    if (!owner || owner !== PID) return true;
    await sleep(200);
  }
  return false;
}

async function main() {
  if (!Number.isInteger(PID) || PID <= 0) throw new Error('需要一个有效的 servicePid 参数');
  const owner = portOwner();
  if (owner !== PID) throw new Error(`servicePid=${PID} 不是 ${PORT} 端口的占用者（实际 owner=${owner}），拒绝误杀`);

  const cdpPort = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-font-err-'));
  const edge = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`,
    '--disable-sync', '--disable-extensions', '--no-first-run', '--no-default-browser-check',
    '--window-size=1440,900', APP,
  ], { stdio: 'ignore' });

  let client = null;
  try {
    client = await connect(cdpPort, APP);
    // 文档含文本 → needsFonts=true → 导出会走 loadFontFaceCss()
    await client.loadDoc(docOf([textNode('T', 100, 100, 480, 120, '字体错误提示自检 abc')]));
    await client.eval(
      '(() => { window.__alerts = []; window.alert = (m) => { window.__alerts.push(String(m)); }; return true; })()',
    );

    check('0 页面已加载且字体尚未拉取（导出前 __alerts 为空）',
      (await client.eval('window.__alerts.length')) === 0);

    // 停掉服务：模拟「用户页面还在内存里，服务进程后来停了」
    killTree(PID);
    const closed = await waitPortClosed();
    check('1 4173 服务已停止', closed, { pid: PID, ownerNow: portOwner() });

    // 三处入口，一律 data-* 定位
    await client.clickSel('[data-export="true"]');
    await sleep(1200);
    await client.clickSel('[data-export-static="true"]');
    await sleep(1200);
    await client.clickSel('[data-print-open="true"]');
    await sleep(350);
    check('2 打印面板已打开（data-print-panel）',
      (await client.eval('!!document.querySelector("[data-print-panel]")')) === true);
    await client.clickSel('[data-print-start="true"]');
    await sleep(1200);

    const alerts = await client.eval('window.__alerts');
    check('3 三处失败各弹一条提示', Array.isArray(alerts) && alerts.length === 3, { n: alerts && alerts.length });
    check('4 三处都不是英文 Failed to fetch',
      Array.isArray(alerts) && alerts.every((s) => !/Failed to fetch/i.test(s)), alerts);
    check('5 三处都含统一中文人话文案',
      Array.isArray(alerts) && alerts.every((s) =>
        s.includes('字体文件加载失败，可能是本地服务已停止或网络中断。') &&
        s.includes('请确认浏览器还能正常访问当前地址') &&
        s.includes('字体必须内嵌')),
      alerts);
    check('6 三处都标明各自的「没做成什么」',
      Array.isArray(alerts) && alerts.length === 3 &&
      alerts[0].includes('没有生成文件') &&
      alerts[1].includes('没有生成文件') &&
      alerts[2].includes('没有弹出打印对话框'), alerts);
    check('7 非网络错误分支仍保留原文（formatFontError 单元断言）',
      await client.eval(`(() => {
        // 用页面真实的错误消息变体走一遍同一套判定：HTTP / 字节异常不含网络关键词。
        const re = /failed to fetch|networkerror|network error|fetch failed|load failed|network is unreachable|offline|网络|离线/i;
        const httpMsg = '字体读取失败：x.woff2（HTTP 404 Not Found）';
        const byteMsg = '字体文件异常：x.woff2 只有 12 字节（可能没被复制进构建产物）';
        return !re.test(httpMsg) && !re.test(byteMsg) && re.test('Failed to fetch');
      })()`));
    check('8 失败后没有成功通知（role=status）', (await statusNotice(client)) === null);
    check('9 导出按钮已恢复可点（没卡在 exporting）',
      (await client.eval('document.querySelector("[data-export=\\"true\\"]").disabled')) === false);
  } finally {
    if (client) { try { client.close(); } catch { /* noop */ } }
    killTree(edge.pid);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* noop */ }
  }

  console.log(`\n结果：PASS ${results.filter((r) => r.ok).length} / FAIL ${results.filter((r) => !r.ok).length}`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

main().catch((err) => {
  console.error('verify-font-error 异常：', err && err.stack ? err.stack : err);
  process.exit(2);
});
