/**
 * preload：唯一渲染进程 ↔ 主进程通道。
 *
 * 只暴露六个白名单 API；不暴露 ipcRenderer 本体、不暴露 require / fs。
 * sandbox:true 下仍可用 contextBridge + ipcRenderer（Electron 官方注入）。
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { Doc } from '../src/model/types';

const api = {
  openFile: (): Promise<{ path: string; doc: Doc } | null> =>
    ipcRenderer.invoke('ape:openFile'),

  saveFile: (doc: Doc, saveAs?: boolean): Promise<{ path: string } | null> =>
    ipcRenderer.invoke('ape:saveFile', doc, saveAs === true),

  loadPath: (p: string): Promise<Doc> => ipcRenderer.invoke('ape:loadPath', p),

  getRecent: (): Promise<string[]> => ipcRenderer.invoke('ape:getRecent'),

  getVersion: (): Promise<string> => ipcRenderer.invoke('ape:getVersion'),

  /** v3.12.0：一键 PDF（主进程 printToPDF，不弹打印对话框）。 */
  exportPdf: (html: string): Promise<{ path: string; bytes: number } | null> =>
    ipcRenderer.invoke('ape:exportPdf', html),
};

contextBridge.exposeInMainWorld('ape', api);
