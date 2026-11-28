// The night drive's own page, served apart from the game: `npm run nightdrive`.
// It shares the repository's node_modules (three, vite) and nothing else.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  // Its own public/: the photo-scanned surfaces tools/assets.mjs fetches (public/tex/).
  publicDir: 'public',
  // three's addons import 'three'; the page uses 'three/webgpu', which has all of it: one copy, not two.
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  server: { host: true, port: 5175 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
});
