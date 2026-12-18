/**
 * 桌面构建配置（v2.5.0 起为唯一构建配置；网页端已移除）。
 *
 * base:'./' 是硬要求：Electron 用 file:// 加载 dist-desktop/index.html，
 * 绝对路径（/assets/...）会指到文件系统根，资源全 404 白屏。
 * 入口是根 index.html（已直接引用 /src/main.desktop.tsx）。
 */

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist-desktop',
    emptyOutDir: true,
  },
});
