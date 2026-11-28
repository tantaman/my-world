// Draws the page at any URL parameters, headless, into out/look/<name>.png.
//
//   node nightdrive/tools/look.mjs road "at=5000"
//   node nightdrive/tools/look.mjs a "at=5000" b "at=5000&high"    several at once
//   node nightdrive/tools/look.mjs --size 960x540 rain "weather=rain&wipe=0.4"
//
// Each still is drawn after the page has driven a few frames there (?shot,
// src/params.js), with the sound off.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startPage, ROOT } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const OUT = join(ROOT, 'out', 'look');
mkdirSync(OUT, { recursive: true });

const shots = [];
for (let i = 0; i + 1 < args.length; i += 2) shots.push([args[i], args[i + 1]]);
if (!shots.length) { console.error('usage: look.mjs [--size WxH] name "query" [name "query" ...]'); process.exit(1); }

const { base, page, errors, close } = await startPage({ width, height });
try {
  for (const [name, query] of shots) {
    const q = new URLSearchParams(query);
    for (const k of ['mute', 'webgl', 'shot']) q.set(k, '');
    const started = Date.now();
    await page.goto(`${base}?${q.toString().replace(/=(&|$)/g, '$1')}`, { waitUntil: 'commit' });
    // Ready, or failed: by the page's own say, or by an error it threw before it could say.
    const t0 = Date.now();
    while (!(await page.evaluate(() => window.__ready === true || !!window.__failed).catch(() => false))) {
      if (errors.some((e) => e.startsWith('pageerror'))) break;
      if (Date.now() - t0 > 900000) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 300));
    }
    const failed = await page.evaluate(() => window.__failed);
    if (failed) console.log(`${name}: failed: ${failed}`);
    const file = join(OUT, `${name}.png`);
    await page.locator('#stage').screenshot({ path: file, timeout: 300000 });
    const info = await page.evaluate(() => window.__info?.() ?? '');
    console.log(`${file}  ${((Date.now() - started) / 1000).toFixed(1)} s  ${info}`);
    if (errors.length) for (const e of errors.splice(0)) console.log('   ', e.slice(0, 600));
  }
} finally {
  await close();
}
