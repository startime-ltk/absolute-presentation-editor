/**
 * Web adapter：行为与 DESKTOP-1 之前逐字一致。
 *
 * - 读写仍走 serialize.ts 的 loadDoc / saveDoc（键 ape.doc.v1，逐层归一，坏数据不崩）；
 * - 200ms 防抖留在 docStore 的 scheduleSave（调度层），这里只负责「落到哪里」；
 * - 提供 loadSync 保证启动即恢复，e2e 57 条断言零回归。
 */

import type { Doc } from '../model/types';
import { loadDoc, saveDoc } from '../model/serialize';
import type { StorageAdapter } from './adapter';

export const webAdapter: StorageAdapter = {
  loadSync: () => loadDoc(),
  async load(): Promise<Doc | null> {
    return loadDoc();
  },
  async save(doc: Doc): Promise<void> {
    saveDoc(doc);
  },
  getLocation(): string {
    return 'localStorage';
  },
};
