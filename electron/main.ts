/**
 * APE 桌面主进程（DESKTOP-1 阶段 1+2）。
 *
 * 安全：nodeIntegration:false + contextIsolation:true + sandbox:true。
 *       preload 只通过 contextBridge 暴露五个白名单 API，fs / require 绝不出渲染进程。
 * 文件：.ape = { format:'ape-project', version:1, doc:{...} }，纯文本 UTF-8 可 diff。
 *       加载走 serialize.normalizeDoc 逐层归一；版本不匹配只报错不强行加载。
 *       写盘用「临时文件 + copyFile 覆盖」（F 盘 rename 覆盖会 EIO，见 PROGRESS 坑 16）。
 */

import { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, screen, shell } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { autoUpdater } from 'electron-updater';
import { normalizeDoc } from '../src/model/serialize';
import { decryptApeText, encryptApeText, isEncryptedApeText } from '../src/utils/docCrypto';
import { encodeGif } from '../src/export/gif';
import type { Doc } from '../src/model/types';

/** 作者主页（关于对话框里可点击跳转）。 */
const AUTHOR_HOME = 'https://github.com/startime-ltk';
/** 自动更新主源：GitHub Releases（与 electron-builder.yml 的 publish 配置同源）。 */
const UPDATE_GITHUB_OWNER = 'startime-ltk';
const UPDATE_GITHUB_REPO = 'absolute-presentation-editor';
/**
 * 自动更新镜像源（v2.5.0 附带）：GitHub 加速代理前缀式 URL。
 * 走的是 releases/latest/download（永远指向最新 Release 资产，含 latest.yml）。
 * 可用环境变量 APE_UPDATE_MIRROR 覆盖；设为空字符串则禁用镜像回退。
 */
const UPDATE_MIRROR_URL =
  process.env.APE_UPDATE_MIRROR ??
  `https://ghproxy.net/https://github.com/${UPDATE_GITHUB_OWNER}/${UPDATE_GITHUB_REPO}/releases/latest/download`;
/** 检查更新的时间（应用启动 3 秒后开始，之后每 4 小时一次）。 */
const UPDATE_CHECK_START_DELAY_MS = 3000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

const APE_FORMAT = 'ape-project';
const APE_VERSION = 1;
const PRELOAD_PATH = path.join(__dirname, 'preload.js');
const INDEX_PATH = path.join(__dirname, '..', '..', 'dist-desktop', 'index.html');

let mainWindow: BrowserWindow | null = null;
/** 当前项目文件（绝对路径）。loadPath 也会设置它，用于启动恢复最近文档。 */
let currentSavePath: string | null = null;
/** v3.26.5：当前文档密码（null = 未加密；非空 → 保存时用 AES-GCM 加密整个 .ape 文本）。 */
let docPassword: string | null = null;

// ─────────────────────────────────────────────────────────────────────────────
// 路径白名单：只允许绝对路径 + .ape 扩展名 + 不含 '..' 段（防目录穿越 / 任意文件读写）
// ─────────────────────────────────────────────────────────────────────────────

function validateApePath(input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new Error('路径为空');
  }
  const raw = input.trim();
  if (raw.split(/[\\/]/).includes('..')) {
    throw new Error('非法路径：不允许目录穿越（..）');
  }
  if (!path.isAbsolute(raw)) {
    throw new Error('只接受绝对路径');
  }
  const abs = path.resolve(raw);
  if (path.extname(abs).toLowerCase() !== '.ape') {
    throw new Error('只允许 .ape 项目文件');
  }
  return abs;
}

// ─────────────────────────────────────────────────────────────────────────────
// .ape 包装 / 解包
// ─────────────────────────────────────────────────────────────────────────────

function wrapDoc(doc: Doc): string {
  const envelope = {
    format: APE_FORMAT,
    version: APE_VERSION,
    doc: normalizeDoc(doc),
  };
  return JSON.stringify(envelope, null, 2) + '\n';
}

function unwrapDoc(text: string): Doc {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON，未加载');
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('不是 APE 项目文件');
  }
  const env = parsed as Record<string, unknown>;
  if (env.format !== APE_FORMAT) {
    throw new Error('不是 APE 项目文件（format 不匹配）');
  }
  if (env.version !== APE_VERSION) {
    throw new Error(
      `项目由更新版本创建（version ${String(env.version)}），当前版本无法打开，未强行加载`,
    );
  }
  // normalizeDoc 是 existing 的逐层归一：坏数据降级而不崩。
  return normalizeDoc(env.doc);
}

// ─────────────────────────────────────────────────────────────────────────────
// 最近文档（app.getPath('userData')/recent.json，不塞进 .ape）
// ─────────────────────────────────────────────────────────────────────────────

function recentFile(): string {
  return path.join(app.getPath('userData'), 'recent.json');
}

function readRecent(): string[] {
  try {
    const raw: string = fs.readFileSync(recentFile(), 'utf8');
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is string => typeof x === 'string' && path.extname(x).toLowerCase() === '.ape')
      .slice(0, 10);
  } catch {
    return [];
  }
}

function addRecent(p: string): void {
  const list = [p, ...readRecent().filter((x) => x !== p)].slice(0, 10);
  try {
    fs.mkdirSync(path.dirname(recentFile()), { recursive: true });
    fs.writeFileSync(recentFile(), JSON.stringify(list, null, 2), 'utf8');
  } catch {
    // 最近文档失败不影响项目文件本身。
  }
}

/**
 * v2.5.0 功能补强：文件 → 最近打开 子菜单的点击处理。
 * 主进程读 .ape → unwrapDoc → 经 executeJavaScript 交给渲染层的全局钩子加载。
 */
function openRecentByPath(p: string): void {
  try {
    const abs = validateApePath(p);
    const text = fs.readFileSync(abs, 'utf8');
    if (isEncryptedApeText(text)) {
      void dialog.showMessageBox(mainWindow!, {
        type: 'info',
        title: '该文档已加密',
        message: '该文档已加密，无法从「最近打开」直接进入。',
        detail: '请用「文件 → 打开…」选择它，并在弹窗中输入密码。',
        buttons: ['确定'],
      });
      return;
    }
    const doc = unwrapDoc(text);
    docPassword = null; // v3.26.12：明文文件 → 清掉上一份文档的密码，防被旧密码误加密
    currentSavePath = abs;
    addRecent(abs);
    if (mainWindow !== null) {
      const payload = JSON.stringify(doc);
      void mainWindow.webContents
        .executeJavaScript(`window.__apeOpenRecentDoc && window.__apeOpenRecentDoc(${payload})`)
        .catch(() => undefined);
    }
  } catch (err) {
    void dialog.showMessageBox(mainWindow!, {
      type: 'warning',
      title: '打开最近文件失败',
      message: '无法打开该文件。',
      detail: err instanceof Error ? err.message : String(err),
      buttons: ['确定'],
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 写盘
// ─────────────────────────────────────────────────────────────────────────────

function atomicWrite(target: string, text: string): void {
  const tmp = target + '.ape-tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    // 不用 renameSync 覆盖：F 盘 ReplaceFileW 会 EIO（PROGRESS 坑 16）；
    // copyFileSync 等价于 Copy-Item -Force，原地把目标截断覆盖。
    fs.copyFileSync(tmp, target);
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // 临时文件清理失败不影响已写入的目标。
    }
  }
}

function safeDefaultName(doc: Doc): string {
  const title = typeof doc.meta?.title === 'string' ? doc.meta.title : '演示文稿';
  const cleaned = title.replace(/[\\/:*?"<>|]/g, '_').trim() || '演示文稿';
  return cleaned + '.ape';
}

// ─────────────────────────────────────────────────────────────────────────────
// IPC：五个白名单 handler，与 preload 一一对应
// ─────────────────────────────────────────────────────────────────────────────

function installIpc(): void {
  ipcMain.handle('ape:openFile', async () => {
    if (mainWindow === null) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '打开 APE 项目',
      properties: ['openFile'],
      filters: [
        { name: 'APE 项目', extensions: ['ape'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const abs = validateApePath(result.filePaths[0]);
    const text = fs.readFileSync(abs, 'utf8');
    // v3.26.5：加密文档 → 先告诉渲染层要密码（它弹框后再调 ape:loadPath(path, password)）
    if (isEncryptedApeText(text)) return { path: abs, encrypted: true };
    const doc = unwrapDoc(text);
    docPassword = null;
    currentSavePath = abs;
    addRecent(abs);
    installMenu(); // 刷新「文件 → 最近打开」列表
    return { path: abs, doc };
  });

  ipcMain.handle('ape:saveFile', async (_event, doc: Doc, saveAs?: boolean) => {
    if (mainWindow === null) return null;
    let target = currentSavePath;
    if (saveAs === true || target === null) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '保存 APE 项目',
        defaultPath: path.join(app.getPath('documents'), safeDefaultName(doc)),
        filters: [{ name: 'APE 项目', extensions: ['ape'] }],
      });
      if (result.canceled || !result.filePath) return null;
      target = result.filePath;
    }
    const abs = validateApePath(target);
    const plain = wrapDoc(doc);
    // v3.26.5：设了文档密码 → 整份 .ape 文本 AES-GCM 加密后写盘
    atomicWrite(abs, docPassword ? await encryptApeText(plain, docPassword) : plain);
    currentSavePath = abs;
    addRecent(abs);
    installMenu(); // 刷新「文件 → 最近打开」列表
    return { path: abs };
  });

  /** v3.12.0：一键 PDF —— 隐藏窗口加载导出 HTML，printToPDF 后保存到用户选定路径。 */
  ipcMain.handle('ape:exportPdf', async (_event, html: string) => {
    if (mainWindow === null) return null;
    const tmp = path.join(app.getPath('temp'), `ape-pdf-${Date.now()}-${process.pid}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    const printer = new BrowserWindow({
      show: false,
      width: 1280,
      height: 720,
      webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    try {
      await printer.loadFile(tmp);
      // 等字体与布局稳定（导出 HTML 内嵌字体，加载即就绪，但多给一帧更稳）
      await new Promise((resolve) => setTimeout(resolve, 300));
      const bytes = await printer.webContents.printToPDF({
        printBackground: true,
        landscape: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '导出 PDF',
        defaultPath: path.join(app.getPath('documents'), '演示.pdf'),
        filters: [{ name: 'PDF 文件', extensions: ['pdf'] }],
      });
      if (result.canceled || !result.filePath) return null;
      fs.writeFileSync(result.filePath, bytes);
      return { path: result.filePath, bytes: bytes.length };
    } finally {
      printer.destroy();
      try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不影响导出 */ }
    }
  });

  /** v3.24.0：导出图片集 —— 每页 HTML 渲染成 PNG 存到用户选定目录。 */
  ipcMain.handle('ape:exportImages', async (_event, payload: { htmls: string[]; w: number; h: number }) => {
    if (mainWindow === null) return null;
    if (!payload || !Array.isArray(payload.htmls) || payload.htmls.length === 0) return null;
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '导出图片集（选择保存文件夹）',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) return null;
    const dir = picked.filePaths[0];
    const w = Math.max(1, Math.round(payload.w || 1280));
    const h = Math.max(1, Math.round(payload.h || 720));
    let count = 0;
    for (let i = 0; i < payload.htmls.length; i += 1) {
      const tmp = path.join(app.getPath('temp'), `ape-img-${Date.now()}-${i}.html`);
      fs.writeFileSync(tmp, payload.htmls[i], 'utf8');
      const win = new BrowserWindow({
        show: false,
        width: w,
        height: h,
        useContentSize: true,
        webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      try {
        await win.loadFile(tmp);
        await new Promise((resolve) => setTimeout(resolve, 250));
        const image = await win.webContents.capturePage();
        fs.writeFileSync(path.join(dir, `slide-${String(i + 1).padStart(2, '0')}.png`), image.toPNG());
        count += 1;
      } finally {
        win.destroy();
        try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不影响导出 */ }
      }
    }
    return { path: dir, count };
  });

  /** v3.26.6：导出长图 —— 每页渲染 PNG 后竖向拼接（隐藏窗 canvas 合成），存单张 PNG。 */
  ipcMain.handle('ape:exportLongImage', async (_event, payload: { htmls: string[]; w: number; h: number }) => {
    if (mainWindow === null) return null;
    if (!payload || !Array.isArray(payload.htmls) || payload.htmls.length === 0) return null;
    const w = Math.max(1, Math.round(payload.w || 1280));
    const h = Math.max(1, Math.round(payload.h || 720));
    const pngs: string[] = [];
    const stamp = Date.now();
    for (let i = 0; i < payload.htmls.length; i += 1) {
      const tmp = path.join(app.getPath('temp'), `ape-long-${stamp}-${i}.html`);
      fs.writeFileSync(tmp, payload.htmls[i], 'utf8');
      const win = new BrowserWindow({
        show: false,
        width: w,
        height: h,
        useContentSize: true,
        webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      try {
        await win.loadFile(tmp);
        await new Promise((resolve) => setTimeout(resolve, 250));
        const image = await win.webContents.capturePage();
        pngs.push(image.toDataURL());
      } finally {
        win.destroy();
        try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不影响导出 */ }
      }
    }
    // 合成：隐藏窗里用 canvas 把 N 张 dataURL 竖排画到一张，toDataURL 回传。
    const stitcher = new BrowserWindow({
      show: false,
      webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    // v3.26.12：Chromium 画布单边上限 ~32767 → 超了按比例缩到 30000 内（否则 toDataURL 返回空）
    const lScale = Math.min(1, 30000 / Math.max(1, h * pngs.length));
    const ow = Math.max(1, Math.round(w * lScale));
    const oh = Math.max(1, Math.round(h * lScale));
    let dataUrl: string;
    try {
      await stitcher.loadURL('data:text/html,<html><body></body></html>');
      const expr = `(async () => {
        const urls = ${JSON.stringify(pngs)};
        const w = ${ow}, h = ${oh};
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h * urls.length;
        const g = cv.getContext('2d');
        for (let i = 0; i < urls.length; i += 1) {
          const img = new Image();
          img.src = urls[i];
          await img.decode();
          g.drawImage(img, 0, i * h, w, h);
        }
        return cv.toDataURL('image/png');
      })()`;
      dataUrl = (await stitcher.webContents.executeJavaScript(expr, true)) as string;
    } finally {
      stitcher.destroy();
    }
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      throw new Error('导出长图失败：画布过大或渲染失败');
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出长图',
      defaultPath: path.join(app.getPath('documents'), '长图.png'),
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return null;
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    fs.writeFileSync(result.filePath, Buffer.from(b64, 'base64'));
    return { path: result.filePath, height: oh * pngs.length };
  });

  /** v3.26.10：导出 GIF —— 每页 capturePage → nativeImage 位图 → gifenc 编码 → .gif */
  ipcMain.handle('ape:exportGif', async (_event, payload: { htmls: string[]; w: number; h: number; delayMs?: number }) => {
    if (mainWindow === null) return null;
    if (!payload || !Array.isArray(payload.htmls) || payload.htmls.length === 0) return null;
    const w = Math.max(1, Math.round(payload.w || 1280));
    const h = Math.max(1, Math.round(payload.h || 720));
    const frames: Array<{ width: number; height: number; rgba: Uint8Array }> = [];
    const stamp = Date.now();
    for (let i = 0; i < payload.htmls.length; i += 1) {
      const tmp = path.join(app.getPath('temp'), `ape-gif-${stamp}-${i}.html`);
      fs.writeFileSync(tmp, payload.htmls[i], 'utf8');
      const win = new BrowserWindow({
        show: false,
        width: w,
        height: h,
        useContentSize: true,
        webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      try {
        await win.loadFile(tmp);
        await new Promise((resolve) => setTimeout(resolve, 250));
        const shot = await win.webContents.capturePage();
        const ni = nativeImage.createFromBuffer(shot.toPNG());
        const sz = ni.getSize();
        const bmp = ni.toBitmap();
        const rgba = new Uint8Array(sz.width * sz.height * 4);
        for (let p = 0; p < sz.width * sz.height; p += 1) {
          rgba[p * 4] = bmp[p * 4 + 2];
          rgba[p * 4 + 1] = bmp[p * 4 + 1];
          rgba[p * 4 + 2] = bmp[p * 4];
          rgba[p * 4 + 3] = bmp[p * 4 + 3];
        }
        frames.push({ width: sz.width, height: sz.height, rgba });
      } finally {
        win.destroy();
        try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不影响导出 */ }
      }
    }
    const bytes = encodeGif(frames, payload.delayMs ?? 800);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 GIF',
      defaultPath: path.join(app.getPath('documents'), '动图.gif'),
      filters: [{ name: 'GIF 动图', extensions: ['gif'] }],
    });
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, Buffer.from(bytes));
    return { path: result.filePath, count: frames.length };
  });

  /** v3.26.10：导出视频（WebM）—— 截帧后在隐藏窗用 canvas.captureStream + MediaRecorder 录制 */
  ipcMain.handle('ape:exportVideo', async (_event, payload: { htmls: string[]; w: number; h: number; msPerSlide?: number }) => {
    if (mainWindow === null) return null;
    if (!payload || !Array.isArray(payload.htmls) || payload.htmls.length === 0) return null;
    const w = Math.max(1, Math.round(payload.w || 1280));
    const h = Math.max(1, Math.round(payload.h || 720));
    const ms = Math.max(200, Math.round(payload.msPerSlide ?? 1200));
    const urls: string[] = [];
    const stamp = Date.now();
    for (let i = 0; i < payload.htmls.length; i += 1) {
      const tmp = path.join(app.getPath('temp'), `ape-vid-${stamp}-${i}.html`);
      fs.writeFileSync(tmp, payload.htmls[i], 'utf8');
      const win = new BrowserWindow({
        show: false,
        width: w,
        height: h,
        useContentSize: true,
        webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      try {
        await win.loadFile(tmp);
        await new Promise((resolve) => setTimeout(resolve, 250));
        const shot = await win.webContents.capturePage();
        urls.push(shot.toDataURL());
      } finally {
        win.destroy();
        try { fs.unlinkSync(tmp); } catch { /* 临时文件清理失败不影响导出 */ }
      }
    }
    const rec = new BrowserWindow({
      show: false,
      webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    let b64 = '';
    try {
      await rec.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<html><body></body></html>'));
      const expr =
        '(async () => {' +
        '  const urls = ' + JSON.stringify(urls) + ';' +
        '  const w = ' + w + ', h = ' + h + ', ms = ' + ms + ';' +
        '  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;' +
        '  const g = cv.getContext("2d");' +
        '  const stream = cv.captureStream(30);' +
        '  const r = new MediaRecorder(stream, { mimeType: "video/webm" });' +
        '  const chunks = [];' +
        '  r.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };' +
        '  const done = new Promise((res) => { r.onstop = res; });' +
        '  r.start();' +
        '  for (let i = 0; i < urls.length; i += 1) {' +
        '    const img = new Image(); img.src = urls[i]; await img.decode();' +
        '    g.drawImage(img, 0, 0, w, h);' +
        '    await new Promise((rr) => setTimeout(rr, ms));' +
        '  }' +
        '  r.stop(); await done;' +
        '  const blob = new Blob(chunks, { type: "video/webm" });' +
        '  const buf = new Uint8Array(await blob.arrayBuffer());' +
        '  let s = ""; const CH = 0x8000;' +
        '  for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));' +
        '  return btoa(s);' +
        '})()';
      b64 = (await rec.webContents.executeJavaScript(expr, true)) as string;
    } finally {
      rec.destroy();
    }
    if (!b64) return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出视频',
      defaultPath: path.join(app.getPath('documents'), '演示.webm'),
      filters: [{ name: 'WebM 视频', extensions: ['webm'] }],
    });
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, Buffer.from(b64, 'base64'));
    return { path: result.filePath, count: urls.length };
  });

  ipcMain.handle('ape:loadPath', async (_event, p: string, password?: string) => {
    const abs = validateApePath(p);
    const text = fs.readFileSync(abs, 'utf8');
    let doc: Doc;
    if (isEncryptedApeText(text)) {
      if (typeof password !== 'string' || password.length === 0) throw new Error('文档已加密，需要密码');
      doc = unwrapDoc(await decryptApeText(text, password));
      docPassword = password;
    } else {
      doc = unwrapDoc(text);
      docPassword = null;
    }
    // loadPath 即「打开某个路径」：同步当前路径，使恢复后的自动保存覆盖同一文件。
    currentSavePath = abs;
    addRecent(abs);
    installMenu(); // 刷新「文件 → 最近打开」列表
    return doc;
  });

  ipcMain.handle('ape:getRecent', async () => readRecent());

  ipcMain.handle('ape:getVersion', async () => app.getVersion());

  /** v3.26.5：设置/清除当前文档密码（null = 清除 → 保存时不加密）。 */
  ipcMain.handle('ape:setPassword', async (_event, pw: string | null) => {
    docPassword = typeof pw === 'string' && pw.length > 0 ? pw : null;
    return { ok: true };
  });

  /** v3.26.12：清「当前文件路径」缓存 —— 多标签切换/新建时防 saveFile 写回旧文件。 */
  ipcMain.handle('ape:clearCurrentPath', async () => {
    currentSavePath = null;
    return { ok: true };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 原生菜单
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 菜单动作统一「点渲染层的按钮」，不新增第六个 preload API。
 * 撤销/重做走页面自己的 Zustand 历史（坑：菜单不能在主进程直接改文档）。
 */
function clickRenderer(selector: string): void {
  if (mainWindow === null) return;
  const expr =
    '(()=>{const e=document.querySelector(' +
    JSON.stringify(selector) +
    ');if(e&&typeof e.click==="function")e.click();})()';
  void mainWindow.webContents.executeJavaScript(expr).catch(() => undefined);
}

function installMenu(): void {
  const recents = readRecent();
  const recentItems: MenuItemConstructorOptions[] =
    recents.length === 0
      ? [{ label: '（无）', enabled: false }]
      : recents.map((p) => ({ label: p, click: () => openRecentByPath(p) }));
  const template: MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        { label: '新建', accelerator: 'Ctrl+N', click: () => clickRenderer('[data-ape-new]') },
        { label: '打开…', accelerator: 'Ctrl+O', click: () => clickRenderer('[data-ape-open]') },
        { label: '保存', accelerator: 'Ctrl+S', click: () => clickRenderer('[data-ape-save]') },
        { label: '另存为…', accelerator: 'Ctrl+Shift+S', click: () => clickRenderer('[data-ape-save-as]') },
        { type: 'separator' },
        { label: '最近打开', submenu: recentItems },
        { type: 'separator' },
        { label: '退出', role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', accelerator: 'Ctrl+Z', click: () => clickRenderer('[data-ape-undo]') },
        { label: '重做', accelerator: 'Ctrl+Shift+Z', click: () => clickRenderer('[data-ape-redo]') },
        { type: 'separator' },
        { label: '剪切', role: 'cut', accelerator: 'Ctrl+X' },
        { label: '复制', role: 'copy', accelerator: 'Ctrl+C' },
        { label: '粘贴', role: 'paste', accelerator: 'Ctrl+V' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '放映', accelerator: 'F5', click: () => clickRenderer('[data-ape-present]') },
        { label: 'JSON', click: () => clickRenderer('[data-ape-json]') },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于',
          click: () => {
            void dialog
              .showMessageBox(mainWindow!, {
                type: 'info',
                title: '关于 APE',
                message: 'APE · 绝对演示编辑器',
                detail: `桌面版 v${app.getVersion()}\n项目文件：.ape（纯文本、可 diff）\n\n作者主页：${AUTHOR_HOME}\n点击「打开主页」在浏览器中访问。`,
                buttons: ['打开主页', '确定'],
                defaultId: 1,
                cancelId: 1,
                noLink: true,
              })
              .then(({ response }) => {
                if (response === 0) void shell.openExternal(AUTHOR_HOME);
              });
          },
        },
        {
          label: '检查更新…',
          click: () => {
            void autoUpdater
              .checkForUpdates()
              .then((result) => {
                if (result && result.isUpdateAvailable) return; // update-available 弹窗会处理
                void dialog.showMessageBox(mainWindow!, {
                  type: 'info',
                  title: '已是最新版本',
                  message: '当前已是最新版本。',
                  detail: `v${app.getVersion()}`,
                  buttons: ['确定'],
                });
              })
              .catch(() => {
                void dialog.showMessageBox(mainWindow!, {
                  type: 'warning',
                  title: '检查更新失败',
                  message: '无法连接更新服务器。',
                  detail: '请检查网络，或稍后再试。',
                  buttons: ['确定'],
                });
              });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ─────────────────────────────────────────────────────────────────────────────
// 自动更新（electron-updater；v2.5.0 新增）
// ─────────────────────────────────────────────────────────────────────────────

/** 静默检查更新；发现新版本后弹窗询问是否下载。 */
function setupAutoUpdater(): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  let notified = false;
  let mirrorTried = false;

  autoUpdater.on('update-available', (info) => {
    if (notified) return;
    notified = true;
    void dialog
      .showMessageBox(mainWindow!, {
        type: 'info',
        title: '发现新版本',
        message: `APE 有新版本 v${info.version} 可用`,
        detail: '是否现在下载？下载完成后会在退出时自动安装。',
        buttons: ['下载', '稍后'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) void autoUpdater.downloadUpdate();
      });
  });

  autoUpdater.on('update-downloaded', () => {
    void dialog
      .showMessageBox(mainWindow!, {
        type: 'info',
        title: '更新已就绪',
        message: '新版本已下载完成。',
        detail: '退出并安装更新？',
        buttons: ['立即重启', '稍后'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) setImmediate(() => autoUpdater.quitAndInstall());
      });
  });

  autoUpdater.on('error', (err) => {
    // 静默失败：不打扰用户，只写日志。
    console.error('[auto-updater]', err?.message ?? String(err));
    // 镜像源回退（v2.5.0）：GitHub 主源不可达时，切 GitHub 加速代理镜像再试一次。
    if (!mirrorTried && UPDATE_MIRROR_URL) {
      mirrorTried = true;
      try {
        autoUpdater.setFeedURL({ provider: 'generic', url: UPDATE_MIRROR_URL });
        void autoUpdater.checkForUpdates().catch(() => undefined);
      } catch {
        // 镜像也失败就放弃，不打扰用户
      }
    }
  });

  setTimeout(() => {
    void autoUpdater.checkForUpdates().catch(() => undefined);
  }, UPDATE_CHECK_START_DELAY_MS);

  setInterval(() => {
    void autoUpdater.checkForUpdates().catch(() => undefined);
  }, UPDATE_CHECK_INTERVAL_MS);
}

// ─────────────────────────────────────────────────────────────────────────────
// 窗口
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 窗口位置 / 大小持久化（v3.3）。
 *
 * 存到 userData/window-bounds.json（普通 JSON，可手改 / 删除恢复默认）。
 * 只存 bounds + maximized；不引入 electron-window-state 等依赖。
 * 读取时做合法性校验：数字、最小尺寸、且必须落在某块显示器工作区内，
 * 否则回退默认 1280×800 居中（换屏 / 拔显示器 / 分辨率变化都不会开到屏幕外）。
 */
interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}
const WINDOW_BOUNDS_PATH = () => path.join(app.getPath('userData'), 'window-bounds.json');
const WINDOW_MIN_W = 900;
const WINDOW_MIN_H = 600;

const readWindowBounds = (): WindowBounds | null => {
  try {
    const raw = JSON.parse(fs.readFileSync(WINDOW_BOUNDS_PATH(), 'utf8')) as Partial<WindowBounds>;
    const { x, y, width, height } = raw;
    if (![x, y, width, height].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    if ((width as number) < WINDOW_MIN_W || (height as number) < WINDOW_MIN_H) return null;
    // 落在任意显示器的工作区内才算合法（多显示器 / 分辨率变化保护）。
    const workArea = screen.getAllDisplays().find((d) => {
      const a = d.workArea;
      return (x as number) >= a.x - 20 && (y as number) >= a.y - 20 &&
        (x as number) < a.x + a.width && (y as number) < a.y + a.height;
    });
    if (!workArea) return null;
    return {
      x: x as number,
      y: y as number,
      width: width as number,
      height: height as number,
      maximized: raw.maximized === true,
    };
  } catch {
    return null; // 文件不存在 / 损坏 → 默认窗口
  }
};

const writeWindowBounds = (win: BrowserWindow): void => {
  try {
    const bounds = win.getBounds();
    const data: WindowBounds = { ...bounds, maximized: win.isMaximized() };
    fs.mkdirSync(path.dirname(WINDOW_BOUNDS_PATH()), { recursive: true });
    fs.writeFileSync(WINDOW_BOUNDS_PATH(), JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // 写失败（磁盘只读等）静默忽略：窗口功能不受影响，只是这次不记忆。
  }
};

function createWindow(): void {
  const saved = readWindowBounds();
  mainWindow = new BrowserWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 800,
    x: saved?.x,
    y: saved?.y,
    minWidth: WINDOW_MIN_W,
    minHeight: WINDOW_MIN_H,
    title: 'APE · 绝对演示编辑器',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: PRELOAD_PATH,
    },
  });
  if (saved?.maximized) mainWindow.maximize();

  // 调试时可设 APE_DESKTOP_URL=http://localhost:5173 加载 dev server；
  // 默认加载 base:'./' 构建的 file:// 产物。
  const devUrl = process.env.APE_DESKTOP_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(INDEX_PATH);

  // 关窗时记住位置 / 大小 / 最大化状态（下次打开恢复）。
  mainWindow.on('close', () => {
    if (mainWindow !== null) writeWindowBounds(mainWindow);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// GPU 硬件加速在本机/部分显卡上会导致渲染进程崩溃（用户实测闪退，Lead 已定位）。
// 应用内关闭：用户双击 exe 无需任何命令行参数。
app.disableHardwareAcceleration();

app.whenReady().then(() => {
  installIpc();
  installMenu();
  createWindow();
  if (app.isPackaged) setupAutoUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
