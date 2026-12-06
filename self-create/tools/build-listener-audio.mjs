#!/usr/bin/env node
/**
 * Builds the soundtrack of "The Listener" from the film itself and the
 * ElevenLabs sounds kept in audio-src/listener/ (voice-listener.mjs and
 * sound-listener.mjs make those; this needs no key):
 *
 *   narration  each caption, read, a breath after its shot begins
 *   score      the composed music, ducked while someone speaks
 *   cues       the film's own cues, as ElevenLabs sounds: the box's two words are
 *              one bell, the second a hair sharper (as in the film), the song a
 *              plucked note at the pitches it names
 *   beds       the air of the hour: dawn, day, dusk, night, as the shots go
 *
 *   node tools/build-listener-audio.mjs [--wav out/listener.wav] [--out public/audio/listener-soundtrack.m4a]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LEAD, SELF_DIR, loadScene } from './listener-load.mjs';
import { FFMPEG, SR, tighten } from './tick-voice-audio.mjs';

const ROOT = join(SELF_DIR, 'audio-src', 'listener');
const PAUSE = 0.55; // s: the longest silence left inside a line (as voice-listener.mjs)
const VOICE_RMS = 0.12; // of the narration
const SCORE_RMS = 0.075; // of the score, before it ducks
const DUCK_SCORE = 0.5; // how much of the score stays while he speaks
const DUCK_SFX = 0.7; // and of the sounds
const DUCK_BEDS = 0.6;
const DUCK_LEAD = 0.25; // s: the score gives way before the first word
const DUCK_TRAIL = 0.5; // s: and comes back after the last
const DUCK_ATTACK = 0.3; // s
const DUCK_RELEASE = 0.9; // s
const WORD_SHARP = 404 / 392; // the film's two words: red's bell is this much higher than green's
const PEAK = 0.8;
const DRIVE = 1.25; // into the soft limiter

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const wavPath = join(SELF_DIR, arg('--wav', 'out/listener-soundtrack.wav'));
const outPath = join(SELF_DIR, arg('--out', 'public/audio/listener-soundtrack.m4a'));

// ── Stereo buffers ─────────────────────────────────────────────────────────

const scene = loadScene();
const N = Math.round(scene.duration * SR);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Any audio file as [left, right] at the film's rate. */
function decode(file) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-'], { maxBuffer: 1 << 29 });
  if (r.status !== 0) throw new Error(`${file}: ${r.stderr}`);
  const all = new Float32Array(Uint8Array.from(r.stdout).buffer);
  const n = all.length >> 1;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = all[2 * i];
    R[i] = all[2 * i + 1];
  }
  return [L, R];
}
const mono = (m) => [m, m];
const rmsOf = ([L, R]) => {
  let s = 0;
  for (let i = 0; i < L.length; i++) s += L[i] * L[i] + R[i] * R[i];
  return Math.sqrt(s / Math.max(1, L.length * 2));
};
const peakOf = ([L, R]) => {
  let p = 1e-9;
  for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
  return p;
};
const scaled = (s, k) => s.map((c) => c.map((v) => v * k));
const toRms = (s, rms) => scaled(s, rms / Math.max(1e-6, rmsOf(s)));
const toPeak = (s, peak) => scaled(s, peak / peakOf(s));
const trim = (s, seconds) => s.map((c) => c.slice(0, Math.round(seconds * SR)));

/** Fades in and out, in place. */
function fade(s, inSec, outSec) {
  const n = s[0].length;
  const a = Math.round(inSec * SR);
  const b = Math.round(outSec * SR);
  for (const c of s) {
    for (let i = 0; i < Math.min(a, n); i++) c[i] *= i / a;
    for (let i = 0; i < Math.min(b, n); i++) c[n - 1 - i] *= i / b;
  }
  return s;
}

/** Played `ratio` times as fast (and so that much higher). */
function repitch(s, ratio) {
  if (Math.abs(ratio - 1) < 1e-4) return s;
  const n = Math.floor((s[0].length - 1) / ratio);
  return s.map((c) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * ratio;
      const k = Math.floor(x);
      out[i] = c[k] + (c[k + 1] - c[k]) * (x - k);
    }
    return out;
  });
}

/** Added into the film at `at` seconds, times `gain` and a per-sample envelope if given. */
function lay(into, s, at, gain = 1) {
  const start = Math.round(at * SR);
  for (let c = 0; c < 2; c++) {
    const src = s[c];
    const dst = into[c];
    for (let i = Math.max(0, -start); i < src.length && start + i < N; i++) dst[start + i] += src[i] * gain;
  }
}

/** A clip repeated to `seconds` long, each repeat crossfaded into the last. */
function loop(s, seconds, cross = 2) {
  const n = Math.round(seconds * SR);
  const x = Math.round(cross * SR);
  const hop = s[0].length - x;
  const out = [new Float32Array(n), new Float32Array(n)];
  for (let at = 0; at < n; at += hop) {
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < s[c].length && at + i < n; i++) {
        const w = i < x && at > 0 ? i / x : i > s[c].length - x ? (s[c].length - i) / x : 1;
        out[c][at + i] += s[c][i] * (at > 0 || i > s[c].length - x ? w : 1);
      }
    }
  }
  return out;
}

// ── What each cue is, in ElevenLabs sounds ─────────────────────────────────

const sfx = (name) => decode(join(ROOT, 'sfx', `${name}.mp3`));
const SOUNDS = {
  'sound/wind': { make: () => fade(toRms(trim(sfx('wind'), 8), 0.055), 1.8, 3), level: 1 },
  'sound/word-green': { make: () => fade(toPeak(trim(sfx('bell'), 3.4), 0.34), 0.004, 1.2), level: 1 },
  'sound/word-red': { make: () => fade(toPeak(repitch(trim(sfx('bell'), 3.4), WORD_SHARP), 0.34), 0.004, 1.2), level: 1 },
  'sound/pluck': { make: () => fade(toPeak(trim(sfx('pluck'), 1.6), 0.4), 0.002, 0.5), level: 1 },
  'sound/hollow': { make: () => fade(toPeak(sfx('hollow'), 0.26), 0.6, 1.5), level: 1 },
  'sound/sweep': { make: () => fade(toPeak(sfx('sweep'), 0.2), 0.03, 0.15), level: 1 },
  'sound/water': { make: () => fade(toRms(trim(sfx('water'), 10), 0.05), 1.5, 2.5), level: 1 },
};
const made = new Map();
const soundOf = (id) => {
  if (!SOUNDS[id]) return null;
  if (!made.has(id)) made.set(id, SOUNDS[id].make());
  return made.get(id);
};

// ── The mix ────────────────────────────────────────────────────────────────

const score = [new Float32Array(N), new Float32Array(N)];
const cues = [new Float32Array(N), new Float32Array(N)];
const beds = [new Float32Array(N), new Float32Array(N)];
const speech = [new Float32Array(N), new Float32Array(N)];

// Narration
const lines = JSON.parse(readFileSync(join(ROOT, 'lines.json'), 'utf8'));
const spoken = []; // [from, to] s
for (const shot of scene.shots) {
  const line = lines[shot.id];
  if (!line) continue;
  const clip = toRms(mono(tighten(join(ROOT, 'narration', line.file), PAUSE)), VOICE_RMS);
  const at = shot.from + LEAD;
  const end = at + clip[0].length / SR;
  if (end > shot.to + 1e-6) console.warn(`narration of :${shot.id} runs ${(end - shot.to).toFixed(2)}s past its shot: retime-listener.mjs`);
  lay(speech, clip, at);
  spoken.push([at, end]);
}

// Score
{
  const m = toRms(decode(join(ROOT, 'music.mp3')), SCORE_RMS);
  fade(m, 3, 6);
  lay(score, m, 0);
}

// Cues
let laid = 0;
for (const cue of scene.cues) {
  const s = soundOf(cue.soundId);
  if (!s || !(cue.gain > 0)) continue;
  lay(cues, repitch(s, cue.pitch ?? 1), cue.at, cue.gain * SOUNDS[cue.soundId].level);
  laid++;
}
console.log(`${spoken.length} lines of narration, ${laid} cues`);

// Beds: the air of each hour, by how light the shot's sky is
const hourOf = (shot) => {
  const sky = shot.atmosphere.skyTop.value?.[0] ?? 0.7;
  return sky > 0.7 ? 'day' : sky > 0.5 ? 'dawn' : sky > 0.2 ? 'dusk' : 'night';
};
const BED_RMS = { dawn: 0.04, day: 0.035, dusk: 0.04, night: 0.035 }; // loud enough that the air never goes dead between phrases
const runs = [];
for (const shot of scene.shots) {
  const hour = hourOf(shot);
  if (runs.length && runs[runs.length - 1].hour === hour) runs[runs.length - 1].to = shot.to;
  else runs.push({ hour, from: shot.from, to: shot.to });
}
const BED_EASE = 1.6; // s each bed rises before its hour and lingers after
for (const run of runs) {
  const from = Math.max(0, run.from - BED_EASE);
  const to = Math.min(scene.duration, run.to + BED_EASE);
  const bed = fade(loop(toRms(sfx(`bed-${run.hour}`), BED_RMS[run.hour]), to - from), BED_EASE * 2, BED_EASE * 2);
  lay(beds, bed, from);
}
console.log(`beds: ${runs.map((r) => `${r.hour} ${r.from.toFixed(0)}-${r.to.toFixed(0)}`).join(', ')}`);

// Ducking: what's under the voice gives way while he speaks
const BLOCK = Math.round(0.01 * SR);
const blocks = Math.ceil(N / BLOCK);
const target = new Float32Array(blocks).fill(0);
for (const [a, b] of spoken) {
  for (let k = Math.floor((a - DUCK_LEAD) * 100); k <= Math.ceil((b + DUCK_TRAIL) * 100); k++) if (k >= 0 && k < blocks) target[k] = 1;
}
const duck = new Float32Array(blocks);
{
  let v = 0;
  for (let k = 0; k < blocks; k++) {
    const rate = target[k] > v ? 1 / (DUCK_ATTACK * 100) : 1 / (DUCK_RELEASE * 100);
    v += clamp(target[k] - v, -rate, rate);
    duck[k] = v;
  }
}
const under = (k) => {
  // k in blocks, fractional, for linear interpolation
  const i = Math.floor(k);
  return duck[i] + ((duck[Math.min(blocks - 1, i + 1)] - duck[i]) * (k - i));
};

const mix = [new Float32Array(N), new Float32Array(N)];
for (let i = 0; i < N; i++) {
  const d = under(i / BLOCK);
  const gScore = 1 - (1 - DUCK_SCORE) * d;
  const gSfx = 1 - (1 - DUCK_SFX) * d;
  const gBeds = 1 - (1 - DUCK_BEDS) * d;
  for (let c = 0; c < 2; c++) mix[c][i] = score[c][i] * gScore + cues[c][i] * gSfx + beds[c][i] * gBeds + speech[c][i];
}

// A soft limiter, then to a peak that leaves the encoder room
{
  const drive = (v) => Math.tanh(v * DRIVE) / Math.tanh(DRIVE);
  for (const c of mix) for (let i = 0; i < N; i++) c[i] = drive(c[i]);
  const k = PEAK / peakOf(mix);
  for (const c of mix) for (let i = 0; i < N; i++) c[i] *= k;
  fade(mix, 0.05, 2.5);
}

const inter = new Float32Array(N * 2);
for (let i = 0; i < N; i++) {
  inter[2 * i] = mix[0][i];
  inter[2 * i + 1] = mix[1][i];
}
const bytes = Buffer.from(inter.buffer);
mkdirSync(dirname(wavPath), { recursive: true });
mkdirSync(dirname(outPath), { recursive: true });
for (const [out, extra] of [[wavPath, ['-c:a', 'pcm_s16le']], [outPath, ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart']]]) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', 'pipe:0', ...extra, out], { input: bytes, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr));
}
const loud = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', outPath, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
console.log(`${outPath} (${(scene.duration).toFixed(1)}s)\n${(loud.match(/I:\s+-?[\d.]+ LUFS/g) ?? []).pop() ?? ''}`);
