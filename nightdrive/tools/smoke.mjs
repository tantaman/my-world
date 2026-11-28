// A short play-through, headless: press Drive, let it run, use every key,
// and check that nothing threw and the car kept going down the road.
//
//   node nightdrive/tools/smoke.mjs            (about a minute or two in software)
//   node nightdrive/tools/smoke.mjs back       on the back roads
import { startPage } from './browser.mjs';

const { base, page, errors, close } = await startPage({ width: 640, height: 360 });
const fail = (msg) => { console.error(`FAIL: ${msg}`); process.exitCode = 1; };
try {
  const road = process.argv[2] === 'back' ? 'back' : 'interstate';
  await page.goto(`${base}?webgl&scale=0.4&weather=rain&road=${road}`, { waitUntil: 'load' });
  await page.waitForSelector('#go', { timeout: 120000 });
  await page.click('#go');
  const info = () => page.evaluate(() => ({ s: window.__drive?.car.s, v: window.__drive?.car.v, failed: window.__failed }));
  await page.waitForFunction(() => window.__drive && document.getElementById('title') === null, null, { timeout: 120000 });
  const a = await info();
  await page.waitForTimeout(8000);
  const b = await info();
  console.log(`after 8 s: s ${a.s?.toFixed(0)} → ${b.s?.toFixed(0)}, ${(b.v * 2.237).toFixed(0)} mph`);
  if (!(b.s > a.s + 5)) fail('the car did not move');
  for (const key of ['KeyR', 'KeyR', 'KeyR', 'KeyR', 'KeyH', 'KeyI', 'KeyQ', 'KeyV', 'KeyV', 'KeyV', 'KeyC', 'KeyM', 'KeyM']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(700);
  }
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyA');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(3000);
  const c = await info();
  console.log(`after the keys: s ${c.s?.toFixed(0)}, ${(c.v * 2.237).toFixed(0)} mph`);
  if (c.failed) fail(c.failed);
  const audio = await page.evaluate(() => (window.AudioContext ? 'yes' : 'no'));
  console.log(`audio: ${audio}`);
  const bad = errors.filter((e) => !/GPU stall|ReadPixels|Multiple instances/.test(e));
  for (const e of bad) console.log('   ', e.slice(0, 400));
  if (bad.some((e) => e.startsWith('pageerror') || e.startsWith('error'))) fail('errors on the page');
  if (!process.exitCode) console.log('ok');
} finally {
  await close();
}
