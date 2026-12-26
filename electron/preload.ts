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

  loadPath: (p: string, password?: string): Promise<Doc> => ipcRenderer.invoke('ape:loadPath', p, password),

  /** v3.26.5：设置/清除当前文档密码（null = 清除）。 */
  setPassword: (password: string | null): Promise<{ ok: boolean }> => ipcRenderer.invoke('ape:setPassword', password),

  /** v3.26.12：清主进程当前文件路径（多标签切换防写回旧文件）。 */
  clearCurrentPath: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('ape:clearCurrentPath'),

  getRecent: (): Promise<string[]> => ipcRenderer.invoke('ape:getRecent'),

  getVersion: (): Promise<string> => ipcRenderer.invoke('ape:getVersion'),

  /** v3.12.0：一键 PDF（主进程 printToPDF，不弹打印对话框）。 */
  exportPdf: (html: string): Promise<{ path: string; bytes: number } | null> =>
    ipcRenderer.invoke('ape:exportPdf', html),

  /** v3.24.0：导出图片集（每页 PNG，存到用户选的目录）。 */
  exportImages: (payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null> =>
    ipcRenderer.invoke('ape:exportImages', payload),

  /** v3.26.6：导出长图（全部页竖向拼一张 PNG）。 */
  exportLongImage: (payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; height: number } | null> =>
    ipcRenderer.invoke('ape:exportLongImage', payload),

  /** v3.26.10：导出 GIF（逐页截帧 → gifenc 编码）。 */
  exportGif: (payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null> =>
    ipcRenderer.invoke('ape:exportGif', payload),

  /** v3.26.10：导出视频（WebM，canvas.captureStream + MediaRecorder）。 */
  exportVideo: (payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null> =>
    ipcRenderer.invoke('ape:exportVideo', payload),
};

contextBridge.exposeInMainWorld('ape', api);
