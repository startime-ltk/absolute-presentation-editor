/**
 * tests/e2e/cdp.mjs — 公共 CDP 客户端（S15 固化）
 *
 * 来源：把 temp/s5..s14 每个脚本里重复实现的 WebSocket + seq + pending Map
 * 收成一份。只用 Node 内置模块（ws 走全局 WebSocket，Node 22+ 自带）。
 *
 * 血泪约定（来自 TASK-S15 §7 / PROGRESS 坑 7/9/10/19/23）：
 *  - connect() 按 URL 含 4173 找 target，绝不 find(type==='page')（Edge 的
 *    edge://sync-confirmation-dialog/ 会抢标签）。
 *  - 连接后立刻 Emulation.setDeviceMetricsOverride(1440×900)，否则 headless
 *    默认 500×320，画布点落在视口外（坑 9）。
 *  - loadDoc() 只用 beforeunload 钩子（坑 23）：先注册更晚的监听，reload 时由它
 *    把 window.__apeInjectDoc 写进 localStorage，压过 App 自己的 flushSave。
 *  - close() 关 ws + 让调用方 process.exit，避免 ws 挂住事件循环（坑 10）。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const APP_URL = 'http://127.0.0.1:4173/';

/** 轮询 /json/list，按 URL 含 4173 找应用标签（不按 type==='page' 瞎抓）。 */
async function findAppTarget(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let fallback = null;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const app = list.find(
        (t) => t.type === 'page' && typeof t.url === 'string' && t.url.includes('4173') && typeof t.webSocketDebuggerUrl === 'string',
      );
      if (app) return app;
      fallback = list.find((t) => t.type === 'page' && typeof t.webSocketDebuggerUrl === 'string') ?? fallback;
    } catch {
      /* 浏览器还没起来 */
    }
    await sleep(250);
  }
  // 兜底：把一个已存在的 page 标签导航到 APP，再重新找（仅当确实没有 4173 标签时）。
  if (fallback) {
    const tmp = new WebSocket(fallback.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      tmp.onopen = res;
      tmp.onerror = () => rej(new Error('CDP 兜底连接失败'));
    });
    tmp.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: APP_URL } }));
    await sleep(1200);
    tmp.close();
    return findAppTarget(port, 8000);
  }
  throw new Error(`找不到 URL 含 4173 的 CDP target（port=${port}）`);
}

export class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.onEvent = null;
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(`${m.method ?? ''} ${JSON.stringify(m.error)}`));
        else res(m.result);
        return;
      }
      if (this.onEvent) this.onEvent(m);
    };
  }

  send(method, params = {}) {
    const id = (this.id += 1);
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`EVAL FAILED: ${expression.slice(0, 160)} :: ${JSON.stringify(r.exceptionDetails)}`);
    }
    return r.result.value;
  }

  async mouse(type, x, y, opts = {}) {
    const { buttons, clickCount = 1, modifiers = 0, button = 'left' } = opts;
    await this.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button,
      buttons: buttons === undefined ? (type === 'mousePressed' ? 1 : 0) : buttons,
      clickCount,
      modifiers,
      pointerType: 'mouse',
    });
  }

  async key(key, code, vk, modifiers = 0) {
    const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(110);
  }

  async ctrlZ() { await this.key('z', 'KeyZ', 90, 2); }
  async ctrlShiftZ() { await this.key('z', 'KeyZ', 90, 10); }
  async esc() { await this.key('Escape', 'Escape', 27, 0); }

  async clickAt(x, y, modifiers = 0) {
    await this.mouse('mouseMoved', x, y, { modifiers });
    await this.mouse('mousePressed', x, y, { modifiers });
    await this.mouse('mouseReleased', x, y, { modifiers });
    await sleep(140);
  }

  async dblclickAt(x, y) {
    await this.mouse('mouseMoved', x, y);
    await this.mouse('mousePressed', x, y);
    await this.mouse('mouseReleased', x, y);
    await this.mouse('mousePressed', x, y, { clickCount: 2 });
    await this.mouse('mouseReleased', x, y, { clickCount: 2 });
    await sleep(220);
  }

  /** 按下 → 分步移动 → 松开。from={x,y}，dx/dy 为屏幕像素增量。onStep(i) 采样。 */
  async drag(from, dx, dy, opts = {}) {
    const { modifiers = 0, steps = 5, onStep = null } = opts;
    await this.mouse('mouseMoved', from.x, from.y, { modifiers });
    await this.mouse('mousePressed', from.x, from.y, { modifiers });
    for (let i = 1; i <= steps; i += 1) {
      const x = from.x + (dx * i) / steps;
      const y = from.y + (dy * i) / steps;
      await this.mouse('mouseMoved', x, y, { buttons: 1, modifiers });
      if (onStep) await onStep(i, x, y);
    }
    await this.mouse('mouseReleased', from.x + dx, from.y + dy, { modifiers });
    await sleep(180);
  }

  async centerOf(selector) {
    const p = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!p) throw new Error(`找不到元素 ${selector}`);
    return p;
  }

  async clickSel(selector, modifiers = 0) {
    const p = await this.centerOf(selector);
    await this.clickAt(p.x, p.y, modifiers);
  }

  /** 按 class + 结构序号定位按钮（绝不用按钮文案：文案已改过两次）。 */
  async clickNth(containerSelector, index, modifiers = 0) {
    const p = await this.eval(`(() => {
      const c = document.querySelector(${JSON.stringify(containerSelector)});
      if (!c) return null;
      const el = c.querySelectorAll('button')[${index}];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: el.disabled };
    })()`);
    if (!p) throw new Error(`找不到按钮 ${containerSelector}[${index}]`);
    if (p.disabled) throw new Error(`按钮被禁用 ${containerSelector}[${index}]`);
    await this.clickAt(p.x, p.y, modifiers);
  }

  async type(text) {
    await this.send('Input.insertText', { text });
    await sleep(90);
  }

  /**
   * 文档注入：唯一可靠方式是 beforeunload 钩子。不要 localStorage.clear()+reload，
   * 也不要 Storage.setStorageItem —— 会被 200ms 防抖 / App 自己的 flushSave 盖掉（坑 23）。
   */
  async loadDoc(doc) {
    await this.eval(`(() => {
      window.__apeInjectDoc = ${JSON.stringify(doc)};
      if (!window.__apeInjectHooked) {
        window.__apeInjectHooked = true;
        window.addEventListener('beforeunload', () => {
          try { localStorage.setItem('ape.doc.v1', JSON.stringify(window.__apeInjectDoc)); } catch (e) {}
        });
      }
      return true;
    })()`);
    await this.send('Page.reload', { ignoreCache: true });
    // 与 temp/s14-a/verify.mjs 第 92—107 行一致：headless 里 reload + 落盘需要 ~1.7s（坑 8）。
    await sleep(1700);
  }

  async waitApp(timeoutMs = 15000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const ok = await this.eval(`!!document.querySelector('.canvas-page')`).catch(() => false);
      if (ok) return;
      await sleep(200);
    }
    throw new Error('应用未就绪（找不到 .canvas-page）');
  }

  /** 读落盘文档（等 ≥1200ms 让 200ms 防抖落盘，坑 8）。 */
  async getDoc() {
    return this.eval(`(() => { const s = localStorage.getItem('ape.doc.v1'); return s ? JSON.parse(s) : null; })()`);
  }

  /** 捕获「导出」按钮产出的 HTML 字符串（patch createObjectURL 抓 Blob）。 */
  async exportHtml(buttonSelector, timeoutMs = 20000) {
    await this.eval(`(() => {
      window.__e2eBlob = null;
      if (!window.__e2eBlobPatched) {
        window.__e2eBlobPatched = true;
        const orig = URL.createObjectURL;
        URL.createObjectURL = function (b) { window.__e2eBlob = b; return orig.call(URL, b); };
      }
      return true;
    })()`);
    await this.clickSel(buttonSelector);
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const html = await this.eval(`(async () => {
        if (!window.__e2eBlob) return null;
        try { return await window.__e2eBlob.text(); } catch (e) { return null; }
      })()`).catch(() => null);
      if (typeof html === 'string' && html.length > 0) return html;
      await sleep(200);
    }
    throw new Error(`导出超时（未捕获到 Blob）: ${buttonSelector}`);
  }

  /** 给隐藏的 <input type=file> 设文件（用于图片 / 裁剪）。 */
  async setFileInput(selector, filePath) {
    const { root } = await this.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`找不到文件输入 ${selector}`);
    await this.send('DOM.setFileInputFiles', { files: [filePath], nodeId });
    await sleep(1200);
  }

  async screenshot(savePath) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    if (savePath) {
      await fs.mkdir(path.dirname(savePath), { recursive: true });
      await fs.writeFile(savePath, Buffer.from(r.data, 'base64'));
    }
    return r.data;
  }

  close() {
    try { this.ws.close(); } catch { /* noop */ }
  }
}

/**
 * 新开一个 CDP target 并连接（坑 26：Target.createTarget 后原连接看不到新页）。
 * 静态版禁用 JS 时用 DOM.getDocument / DOM.querySelectorAll 读 DOM，
 * 不调用 Runtime.evaluate（JS 已禁用）。
 */
export async function openTarget(parent, port, url, disableJs = false) {
  const { targetId } = await parent.send('Target.createTarget', { url: 'about:blank' });
  let target = null;
  for (let i = 0; i < 80; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.id === targetId && typeof t.webSocketDebuggerUrl === 'string');
      if (target) break;
    } catch { /* noop */ }
    await sleep(120);
  }
  if (!target) throw new Error('新 target 找不到 webSocketDebuggerUrl');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('新 target ws 连接失败'));
  });
  const client = new CdpClient(ws);
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (disableJs) await client.send('Emulation.setScriptExecutionDisabled', { value: true });
  await client.send('Page.navigate', { url });
  // 等 DOM 就绪（禁用 JS 时用 DOM 域轮询，不用 eval）。
  for (let i = 0; i < 150; i += 1) {
    try {
      const { root } = await client.send('DOM.getDocument', { depth: -1, pierce: true });
      const q = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.ape-slide' });
      if (q.nodeIds.length > 0) break;
    } catch { /* noop */ }
    await sleep(120);
  }
  return { client, targetId };
}

/** 连接应用标签：按 URL 含 4173 过滤，设视口，启用必需 domain。 */
export async function connect(port = 9222, appUrl = APP_URL) {
  const target = await findAppTarget(port);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('CDP WebSocket 连接失败'));
  });
  const client = new CdpClient(ws);
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  await client.send('Log.enable').catch(() => null);
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // 确保落在应用页（connect 可能被调在初次导航前后）。
  const url = await client.eval(`location.href`).catch(() => '');
  if (typeof url !== 'string' || !url.includes('4173')) {
    await client.send('Page.navigate', { url: appUrl });
  }
  await client.waitApp();
  return client;
}
