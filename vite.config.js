import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

import { prerender } from './web/prerender.js';

export default defineConfig({
  root: 'web',
  plugins: [prerender()],
  resolve: {
    alias: { 'node:crypto': fileURLToPath(new URL('./web/src/node-crypto.js', import.meta.url)) },
  },
  server: { port: 4187, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4188, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true },
});
