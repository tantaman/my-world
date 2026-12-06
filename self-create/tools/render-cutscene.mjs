#!/usr/bin/env node
/**
 * Deterministic headless cutscene still & MP4 exporter for `self-create` `defscene` shorts.
 *
 * Uses Playwright Chromium (from repo root) + Vite static preview server + ffmpeg to render
 * frame-accurate 16:9 Three.js cel-shaded frames via `window.__SCL_CUTSCENE__.renderFrameAt(t)`.
 *
 * Examples:
 *   node tools/render-cutscene.mjs --scene tick --stills out/stills --width 1280 --height 720
 *   node tools/render-cutscene.mjs --scene tick --mp4 out/rindle_tick_3d_1080p.mp4
 *   node tools/render-cutscene.mjs --scene tick --mp4 out/preview.mp4 --width 1280 --height 720 --fps 24
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const SELF_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_DIR = join(SELF_DIR, 'dist');
const FFMPEG = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
};

function parseArgs(argv) {
  const opts = {
    scene: 'tick',
    width: 1920,
    height: 1080,
    fps: 24,
    stillsDir: null,
    at: null,
    sheetPath: null,
    mp4Path: null,
    audioPath: undefined, // the film's own mix in public/audio, if it has one; null for silence
    captions: true,
    crf: 17,
    startSec: null,
    endSec: null,
    useWebGL: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scene') opts.scene = argv[++i];
    else if (a === '--width') opts.width = Number(argv[++i]);
    else if (a === '--height') opts.height = Number(argv[++i]);
    else if (a === '--fps') opts.fps = Number(argv[++i]);
    else if (a === '--stills') opts.stillsDir = resolve(argv[++i]);
    else if (a === '--at') opts.at = argv[++i].split(',').map(Number);
    else if (a === '--sheet') opts.sheetPath = resolve(argv[++i]);
    else if (a === '--mp4') opts.mp4Path = resolve(argv[++i]);
    else if (a === '--audio') opts.audioPath = resolve(argv[++i]);
    else if (a === '--no-audio') opts.audioPath = null;
    else if (a === '--no-captions') opts.captions = false;
    else if (a === '--crf') opts.crf = Number(argv[++i]);
    else if (a === '--start') opts.startSec = Number(argv[++i]);
    else if (a === '--end') opts.endSec = Number(argv[++i]);
    else if (a === '--webgpu') opts.useWebGL = false;
  }
  if (opts.audioPath === undefined) opts.audioPath = join(SELF_DIR, 'public', 'audio', `${opts.scene}-soundtrack.m4a`);
  return opts;
}

function startStaticServer(rootDir) {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      let full = join(rootDir, rel);
      if (!full.startsWith(rootDir) || !existsSync(full) || statSync(full).isDirectory()) {
        full = join(rootDir, 'index.html');
      }
      const ext = extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(readFileSync(full));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveServer({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

const STILL_AT = 0.62; // how far through its shot the default still is taken

/** One still per shot, or one at each of `--at`'s times. */
function stillSamples(shots, at) {
  if (at) return at.map((t) => ({ name: `at_${t.toFixed(2).padStart(6, '0')}`, t }));
  return shots.map((s) => ({
    name: `shot_${s.id}_${s.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    t: s.from + (s.to - s.from) * STILL_AT,
  }));
}

/** The stills tiled three across into one picture, for looking over a whole cut at once. */
async function contactSheet(files, outPath) {
  const cols = 3;
  const rows = Math.ceil(files.length / cols);
  const inputs = files.flatMap((f) => ['-i', f]);
  const scaled = files.map((_, i) => `[${i}:v]scale=640:360,setsar=1[v${i}]`).join(';');
  const layout = files.map((_, i) => `${(i % cols) * 640}_${Math.floor(i / cols) * 360}`).join('|');
  const graph =
    files.length === 1
      ? scaled.replace('[v0]', '[out]')
      : `${scaled};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=black[out]`;
  const ff = spawn(FFMPEG, ['-y', ...inputs, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-q:v', '3', outPath], {
    stdio: 'ignore',
  });
  const rc = await new Promise((r) => ff.on('close', r));
  if (rc !== 0) throw new Error(`ffmpeg could not make the contact sheet (${rows} rows)`);
  console.log(`sheet -> ${outPath}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.stillsDir && !opts.mp4Path) {
    console.error('Specify --stills <dir> and/or --mp4 <path>.');
    process.exit(1);
  }
  if (!existsSync(join(DIST_DIR, 'index.html'))) {
    console.error(`Missing ${DIST_DIR}/index.html — run "pnpm --filter self-create build" first.`);
    process.exit(1);
  }

  const { server, url } = await startStaticServer(DIST_DIR);
  const chromeArgs = [
    '--use-gl=angle',
    '--use-angle=metal',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
  ];
  const launchOpts = {
    headless: true,
    args: chromeArgs,
    ...(existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
      ? { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }
      : {}),
  };

  let browser;
  try {
    browser = await chromium.launch(launchOpts);
    const context = await browser.newContext({
      viewport: { width: opts.width, height: opts.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[console.error]', msg.text());
    });

    const query = new URLSearchParams({
      scene: opts.scene,
      t: '0',
      clean: '1',
      autoplay: '0',
      captions: opts.captions ? '1' : '0',
    });
    if (opts.useWebGL) query.set('webgl', '1');
    await page.goto(`${url}/?${query.toString()}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__SCL_READY__ && window.__SCL_CUTSCENE__), null, {
      timeout: 60000,
    });

    const meta = await page.evaluate(() => ({
      state: window.__SCL_CUTSCENE__.getState(),
      shots: window.__SCL_CUTSCENE__.listShots(),
      backend: window.__SCL_RENDERER__?.backendLabel?.() ?? 'unknown',
    }));
    console.log(
      `Ready: ${meta.state.sceneId} (${meta.state.duration}s, ${meta.state.shotCount} shots, ${opts.width}x${opts.height}, backend=${meta.backend})`,
    );

    const captureFrameBuffer = async (t, mime = 'image/jpeg', quality = 0.94) => {
      const dataUrl = await page.evaluate(
        ({ time, m, q, caps }) => {
          window.__SCL_CUTSCENE__.renderFrameAt(time, { captions: caps });
          return window.__SCL_CUTSCENE__.captureCompositeDataUrl(m, q);
        },
        { time: t, m: mime, q: quality, caps: opts.captions },
      );
      const comma = dataUrl.indexOf(',');
      return Buffer.from(dataUrl.slice(comma + 1), 'base64');
    };

    if (opts.stillsDir) {
      mkdirSync(opts.stillsDir, { recursive: true });
      const t0 = Date.now();
      const samples = stillSamples(meta.shots, opts.at);
      const written = [];
      for (const s of samples) {
        const buf = await captureFrameBuffer(s.t, 'image/jpeg', 0.93);
        const out = join(opts.stillsDir, `${s.name}.jpg`);
        writeFileSync(out, buf);
        written.push(out);
        console.log(`  still -> ${s.name}.jpg (t=${s.t.toFixed(2)}s, ${(buf.length / 1024).toFixed(0)} KB)`);
      }
      console.log(`Captured ${samples.length} stills in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (opts.sheetPath) await contactSheet(written, opts.sheetPath);
    }

    if (opts.mp4Path) {
      mkdirSync(resolve(opts.mp4Path, '..'), { recursive: true });
      const start = opts.startSec ?? 0;
      const end = opts.endSec ?? meta.state.duration;
      const dur = Math.max(0.1, end - start);
      const nFrames = Math.round(dur * opts.fps);
      const hasAudio = opts.audioPath && existsSync(opts.audioPath);

      const ffArgs = [
        '-y',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        '-r', String(opts.fps),
        '-i', '-',
      ];
      if (hasAudio) {
        ffArgs.push('-ss', String(start), '-t', String(dur), '-i', opts.audioPath);
      }
      ffArgs.push(
        '-map', '0:v:0',
        ...(hasAudio ? ['-map', '1:a:0'] : []),
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', String(opts.crf),
        '-pix_fmt', 'yuv420p',
        ...(hasAudio ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []),
        '-movflags', '+faststart',
        opts.mp4Path,
      );

      const ff = spawn(FFMPEG, ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
      let ffErr = '';
      ff.stderr.on('data', (chunk) => { ffErr += chunk.toString(); });

      const tStart = Date.now();
      for (let i = 0; i < nFrames; i++) {
        const t = start + i / opts.fps;
        const buf = await captureFrameBuffer(t, 'image/jpeg', 0.96);
        if (!ff.stdin.write(buf)) {
          await new Promise((r) => ff.stdin.once('drain', r));
        }
        if ((i + 1) % 120 === 0 || i === nFrames - 1) {
          const el = (Date.now() - tStart) / 1000;
          const fpsActual = (i + 1) / Math.max(0.01, el);
          console.log(`  rendered ${i + 1}/${nFrames} frames (${fpsActual.toFixed(1)} fps, elapsed ${el.toFixed(1)}s)`);
        }
      }
      ff.stdin.end();
      const rc = await new Promise((r) => ff.on('close', r));
      if (rc !== 0) {
        throw new Error(`ffmpeg exited ${rc}:\n${ffErr.slice(-1500)}`);
      }
      const mb = (statSync(opts.mp4Path).size / (1024 * 1024)).toFixed(2);
      console.log(`DONE -> ${opts.mp4Path} (${mb} MB, ${nFrames} frames @ ${opts.fps} fps)`);
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
