"use strict";
/**
 * APE 桌面主进程（DESKTOP-1 阶段 1+2）。
 *
 * 安全：nodeIntegration:false + contextIsolation:true + sandbox:true。
 *       preload 只通过 contextBridge 暴露五个白名单 API，fs / require 绝不出渲染进程。
 * 文件：.ape = { format:'ape-project', version:1, doc:{...} }，纯文本 UTF-8 可 diff。
 *       加载走 serialize.normalizeDoc 逐层归一；版本不匹配只报错不强行加载。
 *       写盘用「临时文件 + copyFile 覆盖」（F 盘 rename 覆盖会 EIO，见 PROGRESS 坑 16）。
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const serialize_1 = require("../src/model/serialize");
const APE_FORMAT = 'ape-project';
const APE_VERSION = 1;
const PRELOAD_PATH = path.join(__dirname, 'preload.js');
const INDEX_PATH = path.join(__dirname, '..', '..', 'dist-desktop', 'index.html');
let mainWindow = null;
/** 当前项目文件（绝对路径）。loadPath 也会设置它，用于启动恢复最近文档。 */
let currentSavePath = null;
// ─────────────────────────────────────────────────────────────────────────────
// 路径白名单：只允许绝对路径 + .ape 扩展名 + 不含 '..' 段（防目录穿越 / 任意文件读写）
// ─────────────────────────────────────────────────────────────────────────────
function validateApePath(input) {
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
function wrapDoc(doc) {
    const envelope = {
        format: APE_FORMAT,
        version: APE_VERSION,
        doc: (0, serialize_1.normalizeDoc)(doc),
    };
    return JSON.stringify(envelope, null, 2) + '\n';
}
function unwrapDoc(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        throw new Error('文件不是有效的 JSON，未加载');
    }
    if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('不是 APE 项目文件');
    }
    const env = parsed;
    if (env.format !== APE_FORMAT) {
        throw new Error('不是 APE 项目文件（format 不匹配）');
    }
    if (env.version !== APE_VERSION) {
        throw new Error(`项目由更新版本创建（version ${String(env.version)}），当前版本无法打开，未强行加载`);
    }
    // normalizeDoc 是 existing 的逐层归一：坏数据降级而不崩。
    return (0, serialize_1.normalizeDoc)(env.doc);
}
// ─────────────────────────────────────────────────────────────────────────────
// 最近文档（app.getPath('userData')/recent.json，不塞进 .ape）
// ─────────────────────────────────────────────────────────────────────────────
function recentFile() {
    return path.join(electron_1.app.getPath('userData'), 'recent.json');
}
function readRecent() {
    try {
        const raw = fs.readFileSync(recentFile(), 'utf8');
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr))
            return [];
        return arr
            .filter((x) => typeof x === 'string' && path.extname(x).toLowerCase() === '.ape')
            .slice(0, 10);
    }
    catch {
        return [];
    }
}
function addRecent(p) {
    const list = [p, ...readRecent().filter((x) => x !== p)].slice(0, 10);
    try {
        fs.mkdirSync(path.dirname(recentFile()), { recursive: true });
        fs.writeFileSync(recentFile(), JSON.stringify(list, null, 2), 'utf8');
    }
    catch {
        // 最近文档失败不影响项目文件本身。
    }
}
// ─────────────────────────────────────────────────────────────────────────────
// 写盘
// ─────────────────────────────────────────────────────────────────────────────
function atomicWrite(target, text) {
    const tmp = target + '.ape-tmp';
    fs.writeFileSync(tmp, text, 'utf8');
    try {
        // 不用 renameSync 覆盖：F 盘 ReplaceFileW 会 EIO（PROGRESS 坑 16）；
        // copyFileSync 等价于 Copy-Item -Force，原地把目标截断覆盖。
        fs.copyFileSync(tmp, target);
    }
    finally {
        try {
            fs.unlinkSync(tmp);
        }
        catch {
            // 临时文件清理失败不影响已写入的目标。
        }
    }
}
function safeDefaultName(doc) {
    const title = typeof doc.meta?.title === 'string' ? doc.meta.title : '演示文稿';
    const cleaned = title.replace(/[\\/:*?"<>|]/g, '_').trim() || '演示文稿';
    return cleaned + '.ape';
}
// ─────────────────────────────────────────────────────────────────────────────
// IPC：五个白名单 handler，与 preload 一一对应
// ─────────────────────────────────────────────────────────────────────────────
function installIpc() {
    electron_1.ipcMain.handle('ape:openFile', async () => {
        if (mainWindow === null)
            return null;
        const result = await electron_1.dialog.showOpenDialog(mainWindow, {
            title: '打开 APE 项目',
            properties: ['openFile'],
            filters: [
                { name: 'APE 项目', extensions: ['ape'] },
                { name: '所有文件', extensions: ['*'] },
            ],
        });
        if (result.canceled || result.filePaths.length === 0)
            return null;
        const abs = validateApePath(result.filePaths[0]);
        const doc = unwrapDoc(fs.readFileSync(abs, 'utf8'));
        currentSavePath = abs;
        addRecent(abs);
        return { path: abs, doc };
    });
    electron_1.ipcMain.handle('ape:saveFile', async (_event, doc, saveAs) => {
        if (mainWindow === null)
            return null;
        let target = currentSavePath;
        if (saveAs === true || target === null) {
            const result = await electron_1.dialog.showSaveDialog(mainWindow, {
                title: '保存 APE 项目',
                defaultPath: path.join(electron_1.app.getPath('documents'), safeDefaultName(doc)),
                filters: [{ name: 'APE 项目', extensions: ['ape'] }],
            });
            if (result.canceled || !result.filePath)
                return null;
            target = result.filePath;
        }
        const abs = validateApePath(target);
        atomicWrite(abs, wrapDoc(doc));
        currentSavePath = abs;
        addRecent(abs);
        return { path: abs };
    });
    electron_1.ipcMain.handle('ape:loadPath', async (_event, p) => {
        const abs = validateApePath(p);
        const doc = unwrapDoc(fs.readFileSync(abs, 'utf8'));
        // loadPath 即「打开某个路径」：同步当前路径，使恢复后的自动保存覆盖同一文件。
        currentSavePath = abs;
        addRecent(abs);
        return doc;
    });
    electron_1.ipcMain.handle('ape:getRecent', async () => readRecent());
    electron_1.ipcMain.handle('ape:getVersion', async () => electron_1.app.getVersion());
}
// ─────────────────────────────────────────────────────────────────────────────
// 原生菜单
// ─────────────────────────────────────────────────────────────────────────────
/**
 * 菜单动作统一「点渲染层的按钮」，不新增第六个 preload API。
 * 撤销/重做走页面自己的 Zustand 历史（坑：菜单不能在主进程直接改文档）。
 */
function clickRenderer(selector) {
    if (mainWindow === null)
        return;
    const expr = '(()=>{const e=document.querySelector(' +
        JSON.stringify(selector) +
        ');if(e&&typeof e.click==="function")e.click();})()';
    void mainWindow.webContents.executeJavaScript(expr).catch(() => undefined);
}
function installMenu() {
    const template = [
        {
            label: '文件',
            submenu: [
                { label: '新建', accelerator: 'Ctrl+N', click: () => clickRenderer('[data-ape-new]') },
                { label: '打开…', accelerator: 'Ctrl+O', click: () => clickRenderer('[data-ape-open]') },
                { label: '保存', accelerator: 'Ctrl+S', click: () => clickRenderer('[data-ape-save]') },
                { label: '另存为…', accelerator: 'Ctrl+Shift+S', click: () => clickRenderer('[data-ape-save-as]') },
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
                        void electron_1.dialog.showMessageBox(mainWindow, {
                            type: 'info',
                            title: '关于 APE',
                            message: 'APE · 绝对演示编辑器',
                            detail: '桌面版 v2.4\n项目文件：.ape（纯文本、可 diff）',
                            buttons: ['确定'],
                        });
                    },
                },
            ],
        },
    ];
    electron_1.Menu.setApplicationMenu(electron_1.Menu.buildFromTemplate(template));
}
// ─────────────────────────────────────────────────────────────────────────────
// 窗口
// ─────────────────────────────────────────────────────────────────────────────
function createWindow() {
    mainWindow = new electron_1.BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        title: 'APE · 绝对演示编辑器',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            preload: PRELOAD_PATH,
        },
    });
    // 调试时可设 APE_DESKTOP_URL=http://localhost:5173 加载 dev server；
    // 默认加载 base:'./' 构建的 file:// 产物。
    const devUrl = process.env.APE_DESKTOP_URL;
    if (devUrl)
        void mainWindow.loadURL(devUrl);
    else
        void mainWindow.loadFile(INDEX_PATH);
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
electron_1.app.whenReady().then(() => {
    installIpc();
    installMenu();
    createWindow();
    electron_1.app.on('activate', () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0)
            createWindow();
    });
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
        electron_1.app.quit();
});
