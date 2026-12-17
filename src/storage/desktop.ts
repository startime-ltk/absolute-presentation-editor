/**
 * Desktop adapter：走 preload 的五个白名单 API，由主进程读写 .ape 文件。
 *
 * 语义：
 * - load()  启动恢复最近文档（getRecent → loadPath）。坏文件/版本不符逐个跳过，不崩窗口。
 *           主进程的 loadPath 会同步设置「当前文件路径」，因此恢复后自动保存直接覆盖它。
 * - save()  自动保存（docStore 的 200ms 防抖调度）：只有已知路径才写回，**绝不在此弹对话框**。
 *           显式「保存 / 另存为」由 TopBar 调 bridge.saveFile(doc, saveAs)。
 * - getLocation() 供状态栏/调试显示。
 */

import type { Doc } from '../model/types';
import { isDesktop } from './adapter';
import type { ApeBridge, StorageAdapter } from './adapter';

let currentPath: string | null = null;

/** TopBar 在 openFile / saveFile 成功后同步渲染层的路径缓存。 */
export function setCurrentPath(p: string | null): void {
  currentPath = p;
}

export function getCurrentPath(): string | null {
  return currentPath;
}

const bridge = (): ApeBridge => {
  if (!isDesktop() || typeof window.ape === 'undefined') {
    throw new Error('当前不是桌面环境：window.ape 不可用');
  }
  return window.ape;
};

export const desktopAdapter: StorageAdapter = {
  async load(): Promise<Doc | null> {
    if (!isDesktop()) return null;
    try {
      const recent = await bridge().getRecent();
      for (const p of recent) {
        try {
          const doc = await bridge().loadPath(p);
          if (doc && Array.isArray(doc.slides) && doc.slides.length > 0) {
            currentPath = p;
            return doc;
          }
        } catch {
          // 单个坏文件跳过，继续试下一个；绝不阻断启动。
        }
      }
    } catch {
      // recent.json 读不到 = 没有最近文档。
    }
    return null;
  },

  async save(doc: Doc): Promise<void> {
    if (currentPath === null || !isDesktop()) return;
    try {
      const result = await bridge().saveFile(doc);
      if (result && typeof result.path === 'string') currentPath = result.path;
    } catch {
      // 自动保存失败留给显式保存按钮向用户报告，不在这里弹窗打断编辑。
    }
  },

  getLocation(): string {
    return currentPath ?? '未保存';
  },
};
