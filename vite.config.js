import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

import { prerender } from './web/prerender.js';

export default defineConfig({
  root: 'web',
  plugins: [prerender(), ownCodeOnly()],
  resolve: {
    alias: { 'node:crypto': fileURLToPath(new URL('./web/src/node-crypto.js', import.meta.url)) },
  },
  server: { port: 4187, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4188, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true, modulePreload: false },
});

// The page ships only what is in this repository. The build fails if a package, or a helper
// that Vite would add by itself, ends up in the bundle.
function ownCodeOnly() {
  const root = fileURLToPath(new URL('.', import.meta.url));
  return {
    name: 'own-code-only',
    generateBundle(_, bundle) {
      const modules = Object.values(bundle).flatMap((chunk) => Object.keys(chunk.modules ?? {}));
      const foreign = modules.filter((id) => !id.startsWith(root) || id.includes('node_modules'));
      if (foreign.length) this.error(`not our code: ${JSON.stringify(foreign)}`);
    },
  };
}
