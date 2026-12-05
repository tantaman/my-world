/** Gets a recorded line ready for the soundtrack: tightened, then pitched and paced. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

export const SR = 48000;
const FLOOR = 0.03; // of the line's peak: quieter than this is silence
const LEAD = 0.015; // s kept before the first sound
const TAIL = 0.09; // s kept after the last
const BLOCK = 0.01; // s

export const FFMPEG = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';

function ffmpeg(args, input) {
  const r = spawnSync(FFMPEG, ['-v', 'error', ...args, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { input, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr ?? r.error));
  const bytes = Uint8Array.from(r.stdout);
  return new Float32Array(bytes.buffer, 0, bytes.length >> 2);
}

/** What a mood's `fx` does to the sound, as ffmpeg filters. */
const FX = {
  tremble: 'vibrato=f=7:d=0.16',
  shout: 'equalizer=f=2800:t=q:w=1:g=5,acompressor=threshold=0.08:ratio=4:attack=4:release=80',
  breaking: 'vibrato=f=8.5:d=0.3,tremolo=f=10:d=0.22,equalizer=f=2800:t=q:w=1:g=5,acompressor=threshold=0.08:ratio=4:attack=4:release=80',
  inner: 'highpass=f=170,lowpass=f=4600',
  serene: 'equalizer=f=240:t=q:w=1:g=2,lowpass=f=9500',
  oasis: 'equalizer=f=210:t=q:w=1:g=3.5,equalizer=f=4200:t=q:w=1.2:g=-3,acompressor=threshold=0.1:ratio=2.5:attack=15:release=220',
};
const GRIT = { shout: 1.8, breaking: 2.4 }; // how hard these are driven into distortion

/** The recording with the dead air cut from its ends, and pauses inside it closed up to `pause` seconds. */
export function tighten(file, pause) {
  const x = ffmpeg(['-i', file]);
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const size = Math.round(BLOCK * SR);
  const loud = [];
  for (let i = 0; i < x.length; i += size) loud.push(x.subarray(i, i + size).some((v) => Math.abs(v) > peak * FLOOR));
  const first = loud.indexOf(true);
  const last = loud.lastIndexOf(true);
  const start = Math.max(0, first * size - Math.round(LEAD * SR));
  const end = Math.min(x.length, (last + 1) * size + Math.round(TAIL * SR));
  const keep = [];
  let quiet = 0;
  for (let i = start; i < end; i += size) {
    const b = Math.floor(i / size);
    quiet = loud[b] || b < first || b > last ? 0 : quiet + BLOCK;
    if (quiet <= pause) keep.push(x.subarray(i, Math.min(end, i + size)));
  }
  const out = new Float32Array(keep.reduce((n, k) => n + k.length, 0));
  let at = 0;
  for (const k of keep) {
    out.set(k, at);
    at += k.length;
  }
  return out;
}

/** Bent up or down by `semitones`, said `tempo` times as fast, and given a mood's effect. */
export function perform(samples, semitones, tempo, fx = null) {
  const bend = 2 ** (semitones / 12);
  // Playing it faster raises voice and pace together; atempo then sets the pace on its own.
  const chain = [`asetrate=${Math.round(SR * bend)}`, `aresample=${SR}`, `atempo=${(tempo / bend).toFixed(5)}`, FX[fx]].filter(Boolean).join(',');
  const bytes = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const out = ffmpeg(['-f', 'f32le', '-ac', '1', '-ar', String(SR), '-i', 'pipe:0', '-af', chain], bytes);
  const grit = GRIT[fx];
  if (grit) {
    let peak = 1e-6;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < out.length; i++) out[i] = (Math.tanh((out[i] / peak) * grit) / Math.tanh(grit)) * peak;
  }
  return out;
}
