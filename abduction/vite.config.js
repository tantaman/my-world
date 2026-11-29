// The remake's own page, served apart from the game: `npm run abduction`.
// It shares the repository's node_modules (three, vite) and nothing else.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  // Its own public/: the photo-scanned textures tools/assets.mjs fetches (public/tex/).
  publicDir: 'public',
  // Its own cache of prebundled dependencies. Sharing the game's
  // (node_modules/.vite), each overwrote the other's, so the first visit
  // after the other had run bundled them again and reloaded the page,
  // sometimes partway through the take.
  cacheDir: fileURLToPath(new URL('../node_modules/.vite-abduction', import.meta.url)),
  // The page's modules transformed as the server starts, not as the first visit asks for them.
  server: { host: true, port: 5174, fs: { allow: ['..'] }, warmup: { clientFiles: ['./src/main.js'] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
});
