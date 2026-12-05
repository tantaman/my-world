#!/usr/bin/env node
/**
 * Builds the "Tick" soundtrack from the scene itself: the footsteps come from
 * where Tick runs, the scribbles and buzzes from the notes ledger, the
 * heartbeat from the stress, and the rest from the scene's cues. So a re-timed
 * shot needs only `pnpm render:tick:audio`, not a second timeline kept by hand.
 * The music is the one part written here, section by section.
 *
 * The voices are the recordings in voice/ (tools/voice-tick.mjs), laid where
 * their balloons are. Everything else is synthesised.
 *
 *   node tools/build-tick-audio.mjs [--wav out/tick.wav] [--out public/audio/tick-soundtrack.m4a]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { SELF_DIR, loadScene } from './tick-scene-load.mjs';
import { FFMPEG, SR, perform, tighten } from './tick-voice-audio.mjs';
import { STRESS_BEND, clipOf, moodOf, roomFor, speakerOf, voiceOf } from './tick-voices.mjs';

const { evaluateCutscene, footfalls, heartbeatTimes } = await import(join(SELF_DIR, 'src/sim/index.ts'));

const PEAK = 0.82; // leaves room for the AAC encoder's overshoot
const DRIVE = 1.5; // into the soft limiter, after peak-normalising
const VOICE_RMS = 0.115; // of a spoken line, against the music and effects peaking at 1
const DUCK = 0.58; // how much of the music and effects goes while someone speaks
const OASIS_DUCK = 0.74; // and while Rindle does: the world hushes round her
const OASIS_LEAD = 0.35; // s the hush comes before her
const OASIS_TRAIL = 0.5; // s it lingers after
const OASIS_EASE = 0.22; // s to fall quiet and to come back
const DUCK_IN = 0.03; // s
const DUCK_OUT = 0.28; // s

// ── The scene ──────────────────────────────────────────────────────────────

const scene = loadScene();
const N = Math.round(scene.duration * SR);
const shotAt = (id) => {
  const s = scene.shots.find((x) => x.id === id);
  if (!s) throw new Error(`the score expects a shot :${id}`);
  return s;
};

// The score's own landmarks, read off the cut.
const T = {
  turn: scene.hud.ledger.find((o) => o.op === 'stale').at, // the first answer goes bad
  ding: shotAt('04').from,
  back: shotAt('05').from,
  every: shotAt('06').from,
  montage: shotAt('07a').from,
  stitch: shotAt('08').from,
  restitch: shotAt('09').from,
  rank: shotAt('10').from,
  clash: shotAt('11').from,
  overload: shotAt('12').from,
  stop: shotAt('13').from,
  clouds: shotAt('14').from,
  rindle: shotAt('15').from,
  boing: shotAt('16').from,
  card: shotAt('17').from,
  calm: shotAt('18').from,
  end: shotAt('19').from,
};

// ── Signal bits ────────────────────────────────────────────────────────────

let seed = 0x71c4;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const TAU = Math.PI * 2;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, u) => a + (b - a) * u;

/** `fn(t)` sampled for `dur` seconds, with short fades so nothing clicks. */
function voice(dur, fn, atk = 0.002, rel = 0.012) {
  const n = Math.max(1, Math.round(dur * SR));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = fn(t, i) * Math.min(1, t / atk, (dur - t) / rel);
  }
  return out;
}

/** RBJ biquad; `freq` may be a function of time for sweeps. */
function filter(x, type, freq, q = 0.8) {
  const out = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const set = (f) => {
    const w = (TAU * clamp(f, 20, SR * 0.45)) / SR;
    const al = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    const a0 = 1 + al;
    if (type === 'low') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
    else if (type === 'high') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    else [b0, b1, b2] = [al, 0, -al];
    b0 /= a0; b1 /= a0; b2 /= a0;
    a1 = (-2 * c) / a0;
    a2 = (1 - al) / a0;
  };
  const sweeps = typeof freq === 'function';
  if (!sweeps) set(freq);
  for (let i = 0; i < x.length; i++) {
    if (sweeps && i % 64 === 0) set(freq(i / SR));
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

const noise = (dur, env, atk, rel) => voice(dur, (t) => (rnd() * 2 - 1) * env(t), atk, rel);
const saw = (phase) => 2 * (phase - Math.floor(phase + 0.5));
const square = (phase) => (phase - Math.floor(phase) < 0.5 ? 1 : -1);

function mix(...parts) {
  const out = new Float32Array(Math.max(...parts.map(([s]) => s.length)));
  for (const [s, g = 1, at = 0] of parts) {
    const off = Math.round(at * SR);
    for (let i = 0; i < s.length && i + off < out.length; i++) out[i + off] += s[i] * g;
  }
  return out;
}

const stereo = () => [new Float32Array(N), new Float32Array(N)];
const dry = stereo();
const room = stereo(); // send to the small reverb
const hall = stereo(); // send to the heavens

function put(sig, at, { gain = 1, pan = 0, send = 0.18, far = 0 } = {}) {
  const i0 = Math.round(at * SR);
  const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  const gl = Math.cos(a) * gain;
  const gr = Math.sin(a) * gain;
  // The crash cuts off whatever was sounding before it, so the quiet after is quiet.
  const stop = at < T.stop - 0.05 ? Math.round(T.stop * SR) : N;
  for (let i = Math.max(0, -i0); i < sig.length && i0 + i < stop; i++) {
    const cut = stop < N ? Math.min(1, (stop - i0 - i) / (0.01 * SR)) : 1;
    const l = sig[i] * gl * cut;
    const r = sig[i] * gr * cut;
    dry[0][i0 + i] += l;
    dry[1][i0 + i] += r;
    room[0][i0 + i] += l * send;
    room[1][i0 + i] += r * send;
    hall[0][i0 + i] += l * far;
    hall[1][i0 + i] += r * far;
  }
}

/** A comb-and-allpass reverb of `bus`, added into `into`. */
function reverb(bus, into, { size, feedback, damp, wet }) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116];
  const passes = [225, 556, 441, 341];
  for (let ch = 0; ch < 2; ch++) {
    const x = bus[ch];
    const sum = new Float32Array(N);
    for (const c of combs) {
      const len = Math.round((c + ch * 31) * size * (SR / 44100));
      const line = new Float32Array(len);
      let k = 0, low = 0;
      for (let i = 0; i < N; i++) {
        const y = line[k];
        low = y * (1 - damp) + low * damp;
        line[k] = x[i] + low * feedback;
        k = (k + 1) % len;
        sum[i] += y;
      }
    }
    for (const p of passes) {
      const len = Math.round((p + ch * 13) * (SR / 44100));
      const line = new Float32Array(len);
      let k = 0;
      for (let i = 0; i < N; i++) {
        const d = line[k];
        const y = d - sum[i];
        line[k] = sum[i] + d * 0.5;
        k = (k + 1) % len;
        sum[i] = y;
      }
    }
    for (let i = 0; i < N; i++) into[ch][i] += sum[i] * wet;
  }
}

// ── Instruments ────────────────────────────────────────────────────────────

const marimba = (f, dur = 0.35) =>
  voice(dur, (t) =>
    Math.sin(TAU * f * t) * Math.exp(-t * 10) +
    0.24 * Math.sin(TAU * f * 3.98 * t) * Math.exp(-t * 36) +
    0.07 * Math.sin(TAU * f * 9.2 * t) * Math.exp(-t * 85));

const pizz = (f, dur = 0.42) =>
  voice(dur, (t) =>
    Math.sin(TAU * f * t) * Math.exp(-t * 6) +
    0.42 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 12) +
    0.15 * Math.sin(TAU * 3 * f * t) * Math.exp(-t * 22), 0.006, 0.03);

const bell = (f, dur = 1.1) =>
  voice(dur, (t) =>
    Math.sin(TAU * f * t) * Math.exp(-t * 3.4) +
    0.4 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t * 7) +
    0.18 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 14), 0.001, 0.1);

const rhodes = (f, dur) =>
  voice(dur, (t) => {
    const index = 1.5 * Math.exp(-t * 3.5) + 0.25;
    const body = Math.sin(TAU * f * t + index * Math.sin(TAU * f * t));
    return body * Math.exp(-t * 0.85) * (1 + 0.12 * Math.sin(TAU * 4.6 * t));
  }, 0.012, 0.35);

const strings = (f, dur, atk = 0.4, bright = 1800) =>
  filter(voice(dur, (t) => {
    const v = 1 + 0.004 * Math.sin(TAU * 5.2 * t);
    return (saw(f * v * t) + saw(f * 1.006 * t + 0.3) + saw(f * 0.994 * t + 0.7)) / 3;
  }, atk, Math.min(0.5, dur / 3)), 'low', bright);

function choir(f, dur, atk = 0.8) {
  const raw = voice(dur, (t) => {
    const v = 1 + 0.006 * Math.sin(TAU * 5 * t);
    return (saw(f * v * t) + saw(f * 1.007 * t + 0.4) + saw(f * 0.993 * t + 0.8)) / 3;
  }, atk, Math.min(0.9, dur / 3));
  return mix([filter(raw, 'band', 720, 3.5), 2.4], [filter(raw, 'band', 1150, 5), 1.7], [filter(raw, 'band', 2700, 7), 0.8]);
}

const pluck = (f) => voice(1.4, (t) =>
  (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 4)) * Math.exp(-t * 3.6), 0.002, 0.1);

const clockTick = (accent) => {
  const f = accent ? 2250 : 1720;
  return mix(
    [voice(0.055, (t) => Math.sin(TAU * f * t) * Math.exp(-t * 145) + 0.45 * Math.sin(TAU * f * 1.52 * t) * Math.exp(-t * 210)), 0.75],
    [filter(noise(0.04, (t) => Math.exp(-t * 280)), 'band', 3000, 0.7), 0.7],
  );
};

const timerDing = (f = 1520) =>
  mix(
    [voice(1.2, (t) => {
      // The clapper hammers the bell for the first half second, then lets it ring.
      const hammer = t < 0.5 ? 0.55 + 0.45 * Math.abs(Math.sin(TAU * 13 * t)) : 1;
      return hammer * (Math.sin(TAU * f * t) * Math.exp(-t * 2.8) + 0.55 * Math.sin(TAU * f * 1.003 * t) * Math.exp(-t * 3) +
        0.34 * Math.sin(TAU * f * 2.012 * t) * Math.exp(-t * 4.6) + 0.48 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t * 6.2));
    }, 0.001, 0.1), 0.5],
    [filter(noise(0.03, (t) => Math.exp(-t * 320)), 'band', 5000, 0.6), 0.9],
  );

const scribble = () =>
  filter(noise(0.4, (t) => (0.35 + 0.65 * Math.abs(Math.sin(TAU * 8.5 * t + rnd() * 0.3))) * Math.exp(-t * 3.5), 0.01, 0.06),
    'band', (t) => 3400 - 2200 * t, 1.6);

const flap = (pitch = 1) =>
  mix(...Array.from({ length: 6 }, (_, i) => [
    filter(noise(0.028, (t) => Math.exp(-t * 190)), 'band', (1500 + rnd() * 900) * pitch, 1.4),
    1.5 - i * 0.12,
    i * 0.036,
  ]));

const buzz = (pitch = 1) =>
  filter(voice(0.3, (t) => (square(190 * pitch * t * (1 - 0.18 * t)) + 0.7 * saw(203 * pitch * t * (1 - 0.18 * t))) * Math.exp(-t * 7), 0.004, 0.05),
    'low', 1300);

const sting = () =>
  mix(...[74, 75, 80].map((m, i) => [strings(hz(m), 0.5, 0.01, 3500), 0.6, i * 0.008]));

const snap = () =>
  mix([filter(noise(0.08, (t) => Math.exp(-t * 70)), 'high', 2600), 1.2],
    [voice(0.14, (t) => Math.sin(TAU * (880 * Math.exp(-t * 14)) * t) * Math.exp(-t * 20)), 0.8]);

const yarn = (pitch = 1) =>
  voice(0.45, (t) => {
    const f = 150 * pitch * (1 + 0.9 * t) + 8 * Math.sin(TAU * 31 * t);
    return (saw(f * t) * 0.5 + Math.sin(TAU * f * 2 * t) * 0.3) * Math.exp(-t * 4.5);
  }, 0.015, 0.08);

const pin = () =>
  mix([voice(0.12, (t) => Math.sin(TAU * 180 * t) * Math.exp(-t * 45)), 1],
    [filter(noise(0.03, (t) => Math.exp(-t * 200)), 'band', 4200, 1.2), 1]);

const whoosh = (dur = 0.55) =>
  filter(noise(dur, (t) => Math.sin((Math.PI * t) / dur) ** 2), 'band', (t) => 350 + 3200 * Math.sin((Math.PI * t) / dur), 1.3);

const footstep = (hard) =>
  mix([voice(0.12, (t) => Math.sin(TAU * (112 - 220 * t) * t) * Math.exp(-t * 42), 0.002, 0.03), 1],
    [filter(noise(0.07, (t) => Math.exp(-t * 90)), 'band', 900 + rnd() * 700, 0.9), 0.55 + 0.4 * hard]);

const skid = () => filter(noise(0.32, (t) => Math.exp(-t * 6), 0.02, 0.08), 'band', (t) => 2600 - 4200 * t, 3.5);

const thump = () => voice(0.2, (t) => Math.sin(TAU * (64 - 70 * t) * t) * Math.exp(-t * 20), 0.006, 0.05);

const recordStop = () =>
  filter(voice(0.75, (t) => {
    const f = Math.max(25, 420 * (1 - t / 0.72) ** 2);
    return (saw(f * t) + saw(f * 1.5 * t) * 0.6) * 0.6 * (1 - t / 0.75);
  }, 0.002, 0.05), 'low', (t) => 3000 - 3600 * t);

const sigh = () =>
  filter(noise(1.1, (t) => Math.sin(Math.PI * Math.min(1, t / 1.1) ** 0.6) ** 2), 'band', (t) => 1200 - 650 * t, 1.8);

const errBeep = () =>
  mix(...[0, 0.2].map((at, i) => [voice(0.16, (t) => square((330 - i * 70) * t) * 0.35), 1, at]));

const boing = () =>
  voice(0.9, (t) => {
    const f = 190 + 330 * t + 140 * Math.exp(-t * 3) * Math.sin(TAU * 11 * t);
    return Math.sin(TAU * f * t) * Math.exp(-t * 3.2);
  }, 0.004, 0.1);

const kettleWhistle = () =>
  voice(0.55, (t) => (Math.sin(TAU * (1850 + 900 * t) * t) + 0.25 * (rnd() * 2 - 1)) * Math.sin((Math.PI * t) / 0.55), 0.03, 0.08);

/** A balloon springing up: a little upward pop, with a crack to it for a shout. */
const popUp = (pitch) =>
  voice(0.11, (t) => Math.sin(TAU * (380 * pitch + 2600 * pitch * t) * t) * Math.exp(-t * 34), 0.003, 0.03);

// ── The scene's cues and ledger ────────────────────────────────────────────

const CUES = {
  'tick-flap': (p) => [flap(p), 0.34],
  'tick-ding': (p) => [timerDing(1520 * p), 0.56],
  'tick-stop': () => [recordStop(), 0.34],
  'tick-stale': (p) => [buzz(p), 0.2],
  'tick-whoosh': () => [whoosh(), 0.5],
  'tick-snap': () => [snap(), 0.45],
  'tick-pin': () => [pin(), 0.4],
  'tick-yarn': (p) => [yarn(p), 0.32],
  'tick-sigh': () => [sigh(), 0.34],
  'tick-err': () => [errBeep(), 0.22],
  'tick-ping': (p) => [bell(1318.5 * p), 0.22, 0.5],
  'tick-boing': () => [boing(), 0.6],
  'tick-choir': (p) => [choir(hz(65) * p, 2.4, 0.6), 0.2, 0.7],
  'tick-chord': (p) => [mix(...[72, 76, 79, 83].map((m, i) => [bell(hz(m) * p, 1.8), 0.5, i * 0.035])), 0.3, 0.45],
  'tick-scribble': () => [scribble(), 0.4],
  'kettle-whistle': () => [kettleWhistle(), 0.17],
};

const ledger = scene.hud.ledger;
for (const cue of scene.cues) {
  const name = cue.soundId.replace(/^sound\//, '');
  // The ledger writes these two itself, further down.
  if (name === 'tick-scribble') continue;
  if (name === 'tick-stale' && ledger.some((o) => o.op === 'stale' && Math.abs(o.at - cue.at) < 0.15)) continue;
  const make = CUES[name];
  if (!make) throw new Error(`no voice for the cue :${cue.soundId}`);
  const [sig, gain, far = 0] = make(cue.pitch ?? 1);
  put(sig, cue.at, { gain: gain * (cue.gain ?? 1), far, pan: (rnd() - 0.5) * 0.3 });
}

const lastOf = new Map();
const spaced = (kind, at, gap) => {
  if (at - (lastOf.get(kind) ?? -9) < gap) return false;
  lastOf.set(kind, at);
  return true;
};
const liveValues = new Map();
for (const op of ledger) {
  if (op.op === 'note' && spaced('note', op.at, 0.3)) {
    put(scribble(), op.at, { gain: op.at < T.overload ? 0.42 : 0.22, pan: 0.3 });
  } else if (op.op === 'stale' && spaced('stale', op.at, 0.19)) {
    const high = 1 + 0.5 * clamp((op.at - T.turn) / (T.stop - T.turn), 0, 1);
    put(buzz(high), op.at, { gain: op.at < T.overload ? 0.26 : 0.15, pan: 0.45 });
  } else if (op.op === 'conflict' && spaced('conflict', op.at, 0.55)) {
    put(sting(), op.at, { gain: op.at < T.overload ? 0.22 : 0.12, pan: 0.35 });
  } else if (op.op === 'set') {
    // A live row moving: one clear note, higher the higher the value.
    const moved = liveValues.has(op.key) && liveValues.get(op.key) !== op.score;
    liveValues.set(op.key, op.score);
    if (moved) put(marimba(hz(72 + [0, 2, 4, 7, 9, 12][Math.min(5, Math.floor(op.score / 35))]), 0.6), op.at + 0.04, { gain: 0.2, pan: 0.45, send: 0.5 });
  }
}

// Who's talking sets the pitch of their balloon. The voices say it; this just marks the spring.
const PITCH = { tick: 1, frog: 0.72, kettle: 0.6 };
for (const b of scene.bubbles) {
  const pitch = PITCH[b.who] ?? 1.3;
  const pan = clamp((b.at[0] - 0.5) * 1.2, -0.7, 0.7);
  // Rindle arrives on a soft chime instead.
  if (b.accent) put(bell(1318.5, 1.4), b.from - 0.06, { gain: 0.07, pan, send: 0.2, far: 0.5 });
  else if (b.kind === 'think') {
    for (const [k, at] of [[0.8, 0], [1.0, 0.07], [1.25, 0.14]]) put(popUp(pitch * k), b.from + at, { gain: 0.07, pan, send: 0.3 });
  } else {
    put(popUp(pitch), b.from, { gain: b.kind === 'shout' ? 0.16 : 0.11, pan });
    if (b.kind === 'shout') put(filter(noise(0.07, (t) => Math.exp(-t * 60)), 'band', 2400, 0.8), b.from, { gain: 0.16, pan });
  }
}

// ── The voices ─────────────────────────────────────────────────────────────

/** Speech goes on a bus of its own, over everything, and the rest makes way for it. */
const speech = stereo();
const hush = new Float32Array(N); // 1 where Rindle has the floor
const unrecorded = [];
let hurried = 0;
for (const b of scene.bubbles) {
  const file = clipOf(b);
  if (!existsSync(file)) {
    unrecorded.push(b.text);
    continue;
  }
  const who = speakerOf(b);
  const m = moodOf(b);
  const take = tighten(file, m.pause);
  const tempo = clamp(take.length / SR / roomFor(b, scene.bubbles), m.pace[0], m.pace[1]);
  if (tempo > 1.15) hurried++;
  // Tick's voice climbs as the day wears on him.
  const strain = who === 'tick' && m.stressed ? STRESS_BEND * evaluateCutscene(scene, b.from + 0.05).hud.stress : 0;
  const said = filter(perform(take, voiceOf(b).pitch + m.bend + strain, tempo, m.fx), 'high', 90);
  let sum = 0;
  let count = 0;
  for (const v of said) {
    if (Math.abs(v) < 0.01) continue;
    sum += v * v;
    count++;
  }
  const level = (VOICE_RMS * m.level) / Math.sqrt(sum / Math.max(1, count));
  // Racing thoughts come at him from all sides; Rindle holds the middle.
  const spread = b.mood === 'racing' ? 1.8 : m.fx === 'oasis' ? 0.2 : 0.7;
  const pan = clamp((b.at[0] - 0.5) * spread, -0.65, 0.65);
  const angle = ((pan + 1) * Math.PI) / 4;
  const gains = [Math.cos(angle) * Math.SQRT2 * level, Math.sin(angle) * Math.SQRT2 * level];
  for (const [late, g] of [[0, 1], ...m.echo]) {
    const i0 = Math.round((b.from + late) * SR);
    for (let i = 0; i < said.length && i0 + i < N; i++) {
      for (let ch = 0; ch < 2; ch++) {
        const v = said[i] * gains[ch] * g;
        speech[ch][i0 + i] += v;
        room[ch][i0 + i] += v * m.room;
        hall[ch][i0 + i] += v * m.far;
      }
    }
  }
  if (m.fx === 'oasis') {
    const from = Math.max(0, Math.round((b.from - OASIS_LEAD) * SR));
    hush.fill(1, from, Math.min(N, Math.round((b.from + said.length / SR + OASIS_TRAIL) * SR)));
  }
}
if (unrecorded.length) console.warn(`no recording for: ${unrecorded.join(' | ')}\n  (pnpm voice:tick)`);

// ── Feet and heart ─────────────────────────────────────────────────────────

let steps = 0;
for (const shot of scene.shots) {
  for (const actor of shot.actors) {
    if (!actor.run) continue;
    let wasFast = 0;
    for (const f of footfalls(actor, shot.to - shot.from)) {
      const at = shot.from + f.t;
      const frame = evaluateCutscene(scene, at);
      const body = frame.actors.find((a) => a.id === actor.id);
      const cam = frame.camera;
      const fx = cam.look[0] - cam.pos[0];
      const fz = cam.look[2] - cam.pos[2];
      const dx = body.pos[0] - cam.pos[0];
      const dz = body.pos[2] - cam.pos[2];
      const dist = Math.hypot(dx, dz) || 1;
      const side = (dx * -fz + dz * fx) / ((Math.hypot(fx, fz) || 1) * dist);
      const hard = clamp(f.speed / 8, 0, 1);
      put(footstep(hard), at, { gain: (0.16 + 0.3 * hard) * clamp(6 / dist, 0.4, 1.4), pan: side * 0.9 + (steps++ % 2 ? 0.06 : -0.06), send: 0.12 });
      // Pulling up hard from a sprint scrapes.
      if (wasFast > 6 && f.speed < 3.5) put(skid(), at, { gain: 0.14, pan: side * 0.8 });
      wasFast = f.speed;
    }
  }
}

for (const at of heartbeatTimes(scene)) {
  const k = evaluateCutscene(scene, at).hud.stress;
  const gain = 0.12 + 0.62 * k * k;
  put(thump(), at, { gain, send: 0.04 });
  put(thump(), at + 0.15, { gain: gain * 0.65, send: 0.04 });
}

// ── The score ──────────────────────────────────────────────────────────────

/** Morning: an easy marimba stroll in C, cut off the moment something turns out wrong. */
{
  const beat = 60 / 108;
  const tune = [72, 76, 79, 76, 81, 79, 76, 74, 72, 76, 79, 84, 83, 79, 76, 74, 72, 76];
  tune.forEach((m, i) => {
    const at = 0.2 + i * beat;
    if (at > T.turn - 0.2) return;
    put(marimba(hz(m), 0.5), at, { gain: 0.2, pan: 0.15, send: 0.35 });
    if (i % 2 === 0) put(pizz(hz([48, 53, 45, 43][Math.floor(i / 4) % 4])), at, { gain: 0.26, pan: -0.1 });
    if (i % 2 === 1) put(marimba(hz(m - 12), 0.3), at + beat * 0.5, { gain: 0.07, pan: -0.2 });
  });
}

/** The day: one ostinato that only gets quicker, higher and fuller until it breaks. */
{
  const sections = [
    // [from, root (midi), loudness]
    [T.turn + 0.75, 50, 0.6],
    [T.back, 52, 0.8],
    [T.every, 53, 0.88],
    [T.montage, 54, 1.0],
    [T.stitch, 55, 0.78],
    [T.restitch, 56, 0.84],
    [T.rank, 57, 0.8],
  ];
  const shape = [0, 3, 7, 3, 0, 7, 8, 7];
  const bpmAt = (t) => lerp(108, 168, clamp((t - T.turn) / (T.clash - T.turn), 0, 1));
  let at = T.turn + 0.75;
  let i = 0;
  while (at < T.clash - 0.05) {
    // The ding gets the room to itself.
    if (at < T.ding - 0.05 || at >= T.back - 0.02) {
      const [, root, loud] = sections.filter(([from]) => from <= at + 0.01).pop();
      const m = root + 12 + shape[i % shape.length];
      put(marimba(hz(m), 0.24), at, { gain: 0.2 * loud, pan: i % 2 ? 0.25 : -0.25, send: 0.2 });
      if (i % 2 === 0) put(pizz(hz(root - 12 + (i % 8 >= 4 ? 7 : 0)), 0.3), at, { gain: 0.26 * loud });
      if (at > T.montage && at < T.stitch) put(marimba(hz(m + 12), 0.14), at + 15 / bpmAt(at), { gain: 0.09, pan: 0.4 });
    }
    at += 30 / bpmAt(at); // eighth notes
    i++;
  }
  for (let t = 4.6, k = 0; t < T.clash; k++) {
    const u = clamp((t - T.turn) / (T.clash - T.turn), 0, 1);
    put(clockTick(k % 4 === 0), t, { gain: t < T.turn ? 0.06 : 0.09 + 0.09 * u, pan: k % 2 ? -0.2 : 0.2, send: 0.1 });
    t += t < T.turn ? 0.5 : lerp(0.36, 0.14, u);
  }
  // A low unease under it, creeping up by semitones.
  const drone = [[T.back, T.montage, 38], [T.montage, T.stitch, 39], [T.stitch, T.rank, 40], [T.rank, T.clash, 41]];
  for (const [from, to, m] of drone) put(strings(hz(m), to - from + 0.25, 0.5, 700), from, { gain: 0.17 });
  // The re-rank winds up.
  for (let k = 0; k < 4; k++) {
    put(strings(hz(69 + k), 1.3, 0.7, 2600), T.rank + k * 1.25, { gain: 0.07 + 0.025 * k, pan: k % 2 ? 0.4 : -0.4 });
  }
}

/** Two polls never agree: everything stops but a held cluster. */
for (const [m, pan] of [[62, -0.3], [63, 0.3], [68, 0]]) {
  put(strings(hz(m), T.overload - T.clash, 0.9, 1500), T.clash, { gain: 0.14, pan, send: 0.4 });
}

/** Overload, then nothing. */
{
  const dur = T.stop - T.overload;
  let at = T.overload;
  for (let i = 0; at < T.stop - 0.06; i++) {
    const u = (at - T.overload) / dur;
    const climb = Math.floor(u * 9);
    const m = 70 + climb + [0, 1, 6, 7][i % 4];
    put(marimba(hz(m), 0.16), at, { gain: 0.15 + 0.1 * u, pan: Math.sin(i * 1.7) * 0.7 });
    put(clockTick(i % 2 === 0), at, { gain: 0.14 + 0.14 * u, pan: -Math.sin(i * 1.7) * 0.6 });
    if (i % 2 === 0) put(pizz(hz(30 + climb), 0.2), at, { gain: 0.3 });
    at += lerp(0.135, 0.075, u);
  }
  for (const [from, to, pan] of [[220, 880, -0.5], [233, 990, 0.5], [110, 440, 0]]) {
    let phase = 0;
    const rise = voice(dur, (t) => {
      const u = t / dur;
      phase += (from * (to / from) ** (u * u)) / SR;
      return saw(phase) * u * u;
    }, 0.1, 0.015);
    put(filter(rise, 'low', (t) => 500 + 5000 * (t / dur) ** 2), T.overload, { gain: 0.15, pan });
  }
  put(filter(noise(dur, (t) => (t / dur) ** 3, 0.1, 0.015), 'high', (t) => 200 + 5000 * (t / dur)), T.overload, { gain: 0.16 });
}

/** The curb: wind, and two tired notes. */
put(filter(noise(T.clouds - T.stop, (t) => 0.7 + 0.3 * Math.sin(t * 2.1), 0.5, 0.8), 'band', (t) => 380 + 120 * Math.sin(t * 1.3), 1.2), T.stop, { gain: 0.12 });
for (const [at, m] of [[T.stop + 0.9, 57], [T.stop + 2.0, 53], [T.stop + 3.2, 52]]) {
  put(rhodes(hz(m), 1.6), at, { gain: 0.13, send: 0.5 });
}

/** The clouds part and Rindle comes down. */
for (const [m, at, pan] of [[53, 0, -0.4], [60, 0.4, 0.4], [65, 0.9, -0.2], [69, 1.5, 0.2]]) {
  put(choir(hz(m), T.rindle - T.clouds - at + 0.4, 1.4), T.clouds + at, { gain: 0.16, pan, send: 0.1, far: 0.9 });
}
put(whoosh(1.4), T.rindle - 1.3, { gain: 0.35, far: 0.5 });
for (const [m, pan] of [[48, 0], [60, -0.5], [64, 0.5], [67, -0.25], [72, 0.25]]) {
  put(choir(hz(m), T.boing - T.rindle + 0.2, 0.12), T.rindle, { gain: 0.2, pan, send: 0.1, far: 0.7 });
}
put(pizz(hz(36), 1.6), T.rindle, { gain: 0.5 });
[60, 64, 67, 72, 76, 79, 84, 88, 91].forEach((m, i) => put(pluck(hz(m)), T.rindle + 0.2 + i * 0.13, { gain: 0.13, pan: -0.6 + i * 0.15, far: 0.4 }));
// Free of the timer: a skip upward.
[72, 76, 79, 84, 79, 84, 88, 91].forEach((m, i) => put(marimba(hz(m), 0.45), T.boing + 0.55 + i * 0.29, { gain: 0.27, pan: i % 2 ? 0.3 : -0.3, send: 0.4 }));

/** Calm: four slow chords on an electric piano, one live note at a time over them. */
{
  const chords = [
    [41, [57, 60, 64, 67]], // Fmaj9
    [40, [55, 59, 62, 64]], // Em7
    [38, [53, 57, 60, 64]], // Dm9
    [43, [53, 57, 59, 62]], // G13
  ];
  const span = (T.end - T.card) / chords.length;
  chords.forEach(([bass, notes], i) => {
    const at = T.card + i * span;
    notes.forEach((m, k) => put(rhodes(hz(m), span + 0.5), at + k * 0.03, { gain: 0.095, pan: -0.3 + k * 0.2, send: 0.35 }));
    put(pizz(hz(bass), 0.9), at, { gain: 0.3 });
    put(pizz(hz(bass + 7), 0.6), at + span * 0.62, { gain: 0.17 });
    for (let b = 0.5; b < span; b += 0.83) {
      put(filter(noise(0.16, (t) => Math.exp(-t * 22), 0.02, 0.05), 'high', 5200), at + b, { gain: 0.05, pan: 0.2 });
    }
  });
  // Elsewhere in the street, someone is still running.
  for (let t = T.calm + 0.4; t < T.end - 0.3; t += 0.19) put(footstep(0.4), t, { gain: 0.05, pan: 0.2 + 0.5 * Math.sin(t * 0.9), send: 0.6 });
}

/** The end card: home. */
[48, 55, 60, 64, 67, 71, 74].forEach((m, k) => put(rhodes(hz(m), scene.duration - T.end - k * 0.05), T.end + k * 0.05, { gain: 0.085, pan: -0.4 + k * 0.13, send: 0.5 }));
put(pizz(hz(36), 1.8), T.end, { gain: 0.42 });

// ── Master ─────────────────────────────────────────────────────────────────

const out = stereo();
for (let ch = 0; ch < 2; ch++) out[ch].set(dry[ch]);
// The reverbs would ring across the crash, so their return is ducked for a moment there.
const wet = stereo();
reverb(room, wet, { size: 0.8, feedback: 0.76, damp: 0.35, wet: 0.09 });
reverb(hall, wet, { size: 1.5, feedback: 0.86, damp: 0.25, wet: 0.07 });
const stopAt = Math.round(T.stop * SR);
for (let ch = 0; ch < 2; ch++) {
  for (let i = 0; i < N; i++) {
    const since = (i - stopAt) / SR;
    const duck = since >= 0 && since < 0.9 ? 0.08 + 0.92 * (since / 0.9) ** 2 : 1;
    out[ch][i] += wet[ch][i] * duck;
  }
}

let peak = 0;
for (let ch = 0; ch < 2; ch++) {
  out[ch] = filter(out[ch], 'high', 32);
  for (const v of out[ch]) peak = Math.max(peak, Math.abs(v));
}
// Level the music and effects, dip them under the talking (starting a moment early), and lay the talking on top.
const ahead = Math.round(0.04 * SR);
const rise = 1 - Math.exp(-1 / (DUCK_IN * SR));
const fall = 1 - Math.exp(-1 / (DUCK_OUT * SR));
let talking = 0;
let heard = 0; // the speech's own envelope
let calm = 0;
const ease = 1 - Math.exp(-1 / (OASIS_EASE * SR));
for (let i = 0; i < N; i++) {
  const j = Math.min(N - 1, i + ahead);
  heard = Math.max(Math.abs(speech[0][j]) + Math.abs(speech[1][j]), heard * 0.9995);
  const want = clamp(heard / (VOICE_RMS * 2), 0, 1);
  talking += (want - talking) * (want > talking ? rise : fall);
  calm += (hush[i] - calm) * ease;
  // Under Rindle the hush holds between her words too.
  const dip = (DUCK + (OASIS_DUCK - DUCK) * calm) * Math.max(talking, calm * 0.85);
  for (let ch = 0; ch < 2; ch++) out[ch][i] = (out[ch][i] / peak) * (1 - dip) + speech[ch][i];
}
const fadeIn = 0.05 * SR;
const fadeOut = 0.9 * SR;
const pcm = Buffer.alloc(44 + N * 4);
for (let i = 0; i < N; i++) {
  const fade = Math.min(1, i / fadeIn, (N - 1 - i) / fadeOut);
  for (let ch = 0; ch < 2; ch++) {
    const v = (Math.tanh(out[ch][i] * DRIVE) / Math.tanh(DRIVE)) * PEAK * fade;
    pcm.writeInt16LE(Math.round(clamp(v, -1, 1) * 32767), 44 + i * 4 + ch * 2);
  }
}
pcm.write('RIFF', 0);
pcm.writeUInt32LE(36 + N * 4, 4);
pcm.write('WAVEfmt ', 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24);
pcm.writeUInt32LE(SR * 4, 28);
pcm.writeUInt16LE(4, 32);
pcm.writeUInt16LE(16, 34);
pcm.write('data', 36);
pcm.writeUInt32LE(N * 4, 40);

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return resolve(i > 0 ? process.argv[i + 1] : join(SELF_DIR, fallback));
};
const wavPath = arg('--wav', 'out/tick-soundtrack.wav');
const outPath = arg('--out', 'public/audio/tick-soundtrack.m4a');
mkdirSync(dirname(wavPath), { recursive: true });
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(wavPath, pcm);

const enc = spawnSync(FFMPEG, ['-y', '-i', wavPath, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outPath], { encoding: 'utf8' });
if (enc.status !== 0) throw new Error(enc.stderr ?? String(enc.error));
console.log(`${scene.duration}s, ${steps} footsteps, ${scene.bubbles.length - unrecorded.length} lines spoken (${hurried} hurried over 15%) -> ${outPath}`);

// Loudness through the film, to check the shape of it without ears.
const rows = [];
for (const shot of scene.shots) {
  let sum = 0;
  const a = Math.round(shot.from * SR);
  const b = Math.round(shot.to * SR);
  for (let i = a; i < b; i++) sum += (pcm.readInt16LE(44 + i * 4) / 32767) ** 2;
  rows.push(`${shot.id.padEnd(4)}${(10 * Math.log10(sum / (b - a) + 1e-12)).toFixed(1)} dB`);
}
console.log(rows.join('\n'));
