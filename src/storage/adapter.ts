/**
 * 存储抽象（DESKTOP-1 · 2.3）。
 *
 * docStore 只认 StorageAdapter，不关心底层是 localStorage 还是 IPC 文件。
 * Web 与桌面因此共用同一份 src/，不存在两套业务逻辑。
 *
 * loadSync 是可选快速路径：Web adapter 实现它以保持「启动即恢复」的同步语义
 * （e2e 57 条断言依赖这一点）；桌面 adapter 不实现，启动时由 main.desktop.tsx
 * 异步 load() 后 loadDocument() 注入，坏文件不影响窗口打开。
 */

import type { Doc } from '../model/types';
import { webAdapter } from './web';

/** preload 通过 contextBridge 暴露的五个白名单 API（渲染进程看不到 fs / require）。 */
export interface ApeBridge {
  /** v3.26.5：加密文档返回 { path, encrypted: true }（无 doc），渲染层弹密码框后再 loadPath(path, pw)。 */
  openFile(): Promise<{ path: string; doc?: Doc; encrypted?: boolean } | null>;
  saveFile(doc: Doc, saveAs?: boolean): Promise<{ path: string } | null>;
  loadPath(path: string, password?: string): Promise<Doc>;
  /** v3.26.5：设置/清除当前文档密码（null = 清除 → 保存时不加密）。 */
  setPassword(password: string | null): Promise<{ ok: boolean }>;
  /** v3.26.12：清主进程当前文件路径缓存。 */
  clearCurrentPath?(): Promise<{ ok: boolean }>;
  getRecent(): Promise<string[]>;
  getVersion(): Promise<string>;
  /** v3.12.0：一键 PDF 导出（仅桌面端）。 */
  exportPdf(html: string): Promise<{ path: string; bytes: number } | null>;
  /** v3.24.0：导出图片集（每页 PNG）。 */
  exportImages(payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null>;
  /** v3.26.6：导出长图（全部页竖向拼一张 PNG）。 */
  exportLongImage?(payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; height: number } | null>;
  /** v3.26.10：导出 GIF。 */
  exportGif?(payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null>;
  /** v3.26.10：导出视频（WebM）。 */
  exportVideo?(payload: { htmls: string[]; w: number; h: number }): Promise<{ path: string; count: number } | null>;
}

declare global {
  interface Window {
    ape?: ApeBridge;
  }
}

export interface StorageAdapter {
  load(): Promise<Doc | null>;
  /** 可选同步读：仅供 Web 启动零回归使用。桌面端不实现。 */
  loadSync?(): Doc | null;
  save(doc: Doc): Promise<void>;
  /** Web 返回 "localStorage"；桌面返回当前文件路径（未保存返回 "未保存"）。 */
  getLocation(): string;
}

let active: StorageAdapter = webAdapter;

/** 桌面入口必须在 import App 之前调用，否则 docStore 的 initialDoc 会走 Web adapter。 */
export function setAdapter(adapter: StorageAdapter): void {
  active = adapter;
}

export function getAdapter(): StorageAdapter {
  return active;
}

/** 是否运行在真正的桌面壳里（window.ape 存在）。用于入口降级与 TopBar 按钮显隐。 */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && typeof window.ape !== 'undefined';
}
