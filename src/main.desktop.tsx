/**
 * 桌面入口（DESKTOP-1 · 2.4）。
 *
 * 与 main.tsx 共用 App 与全部 src/ 组件，唯一差别是启动时选用 Desktop adapter。
 * 检测 window.ape：不存在则降级 Web adapter（防止把桌面 bundle 误开在浏览器里）。
 *
 * 顺序很重要：必须先 setAdapter，再动态 import App —— App 静态 import docStore，
 * docStore 的 initialDoc 在模块求值那一刻就定死了。
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import type { Doc } from './model/types';
import { isDesktop, setAdapter } from './storage/adapter';
import { desktopAdapter } from './storage/desktop';
import './styles.css';

async function bootstrap(): Promise<void> {
  const desktop = isDesktop();
  if (desktop) setAdapter(desktopAdapter);

  let restored: Doc | null = null;
  if (desktop) {
    try {
      restored = await desktopAdapter.load();
    } catch {
      // 最近文档坏掉不该阻止窗口打开。
      restored = null;
    }
  }

  const [appModule, storeModule] = await Promise.all([
    import('./App'),
    import('./store/docStore'),
  ]);

  if (restored !== null) {
    storeModule.useDocStore.getState().loadDocument(restored);
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <appModule.default />
    </React.StrictMode>,
  );
}

void bootstrap();
