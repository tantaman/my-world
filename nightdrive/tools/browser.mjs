// What the tools share: a Vite server for the page, and headless Chromium.
//
// In the cloud container Chromium draws in software (SwiftShader), through
// WebGPURenderer's WebGL 2 backend (?webgl): seconds to minutes a frame, so
// never judge speed from it. On a Mac, ANGLE's Metal backend uses the card.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const GPU_ARGS = process.platform === 'darwin'
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];

export async function startPage({ width = 1280, height = 720 } = {}) {
  const server = await createServer({
    configFile: new URL('../vite.config.js', import.meta.url).pathname,
    root: ROOT,
    // No hot reload: an edit while stills are drawn must not reload the page under them.
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
    logLevel: 'error',
  });
  await server.listen();
  const address = server.httpServer.address();
  const base = `http://127.0.0.1:${address.port}/`;
  const browser = await chromium.launch({ args: GPU_ARGS });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`);
    else if (process.env.VERBOSE) console.log('   page:', m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return {
    base,
    page,
    errors,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
