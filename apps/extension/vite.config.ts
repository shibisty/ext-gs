// Сборка страниц расширения. Пакеты @gsrjs/* — из npm.
import { resolve } from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config';

export default defineConfig(({ mode }) => mergeConfig(base, {
  root: __dirname,
  base: './',
  publicDir: 'public',
  build: {
    outDir: process.env.GSV_OUT_DIR ?? 'dist/.build',
    emptyOutDir: true,
    target: ['chrome116', 'firefox115'],
    sourcemap: mode === 'development',
    minify: mode !== 'development',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { viewer: resolve(__dirname, 'viewer.html'), background: resolve(__dirname, 'src/background.ts') },
      output: {
        entryFileNames: (c: { name: string }) => (c.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}));
