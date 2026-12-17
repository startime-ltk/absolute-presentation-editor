/**
 * 桌面构建配置。
 *
 * base:'./' 是硬要求：Electron 用 file:// 加载 dist-desktop/index.html，
 * 绝对路径（/assets/...）会指到文件系统根，资源全 404 白屏。
 * 入口仍是根 index.html，通过 transformIndexHtml 把 main.tsx 换成 main.desktop.tsx，
 * 不新增第二份 HTML（Web / 桌面共用同一份壳）。
 */

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'ape-desktop-entry',
      transformIndexHtml(html: string) {
        return html.replace('/src/main.tsx', '/src/main.desktop.tsx');
      },
    },
  ],
  build: {
    outDir: 'dist-desktop',
    emptyOutDir: true,
  },
});
