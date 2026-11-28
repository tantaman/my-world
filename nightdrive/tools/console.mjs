// Opens the page headless for a while and prints what it says: for finding
// why a page did not draw.   node nightdrive/tools/console.mjs "at=5000" 30
import { startPage } from './browser.mjs';
const [query = '', secs = '20'] = process.argv.slice(2);
const { base, page, errors, close } = await startPage({ width: 640, height: 360 });
page.on('console', (m) => console.log(`[${m.type()}]`, m.text().slice(0, 800)));
page.on('pageerror', (e) => console.log('[pageerror]', e.message, e.stack?.slice(0, 800)));
const q = new URLSearchParams(query);
for (const k of ['mute', 'webgl', 'shot']) q.set(k, '');
await page.goto(`${base}?${q.toString().replace(/=(&|$)/g, '$1')}`, { waitUntil: 'commit' });
const t0 = Date.now();
while (Date.now() - t0 < +secs * 1000) {
  const st = await page.evaluate(() => ({ ready: window.__ready, failed: window.__failed })).catch(() => ({}));
  if (st.ready || st.failed) { console.log('state', st); break; }
  await new Promise((r) => setTimeout(r, 1000));
}
await close();
