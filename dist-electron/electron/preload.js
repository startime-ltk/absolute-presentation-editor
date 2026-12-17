"use strict";
/**
 * preload：唯一渲染进程 ↔ 主进程通道。
 *
 * 只暴露五个白名单 API；不暴露 ipcRenderer 本体、不暴露 require / fs。
 * sandbox:true 下仍可用 contextBridge + ipcRenderer（Electron 官方注入）。
 */
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    openFile: () => electron_1.ipcRenderer.invoke('ape:openFile'),
    saveFile: (doc, saveAs) => electron_1.ipcRenderer.invoke('ape:saveFile', doc, saveAs === true),
    loadPath: (p) => electron_1.ipcRenderer.invoke('ape:loadPath', p),
    getRecent: () => electron_1.ipcRenderer.invoke('ape:getRecent'),
    getVersion: () => electron_1.ipcRenderer.invoke('ape:getVersion'),
};
electron_1.contextBridge.exposeInMainWorld('ape', api);
