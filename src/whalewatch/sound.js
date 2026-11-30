// What whales sound like, made from noise and oscillators like everything else
// (audio/kit.js, audio/calls.js). Each is a call: heard from where it is, in
// 3D, on the wildlife bus, and carried as far as it says below.
//
//   import './sound.js';   // (or `whaleSounds(sound)`) defines them, once
//   sound.call('whale-blow', x, y, z, { size, pitch, delay });
//
// Every call takes the options calls take (audio/calls.js: `delay` seconds
// before it starts, `gain`), and:
//   size    how big the whale is: 1 for a humpback (a blow, a leap or a slap is
//           bigger and slower for a bigger one); about 0.5 for an orca, 1.8
//           for a blue
//   pitch   a multiplier on its voice, 1 for the middle of its kind
//
// The sounds:
//   whale-blow     a breath out through the blowhole and a quick one in
//   whale-breach   a leap coming down: a thump, a crash of water, a long wash
//                  (opts.phase: 'launch' for the rush as it comes out, which is
//                  quieter; the crash is the default)
//   whale-slap     a tail or a flipper brought down flat (opts.what 'flipper' is
//                  lighter)
//   whale-fluke    the soft slosh of a tail going under (or any small splash)
//   whale-song     a humpback's long low moans and rising phrases, with slow
//                  vibrato: 5 to 9 s, far off and low
//   orca-call      a few whistles, a pulsed squeal and a train of clicks
//
// `hearWhale(sound, event, listener)` plays the right one for an event from a
// Whale (see behaviour.js): the sound arrives late over a distance, as sound
// does.

import { defineCall } from '../audio/calls.js';
import { rand } from '../core/geom.js';
import { clamp } from '../noise.js';

const SPEED_OF_SOUND = 340; // m/s

// A blow: the breath out is air forced through a narrow place, a rush that
// starts hard and tails off, with a low push under it; the breath in, a second
// later, is shorter and sucked, rising. Bigger whales are slower, lower and louder.
defineCall('whale-blow', 36, ({ s, t, opts, noise, voice }) => {
  const size = clamp(opts.size ?? 1, 0.25, 2.4);
  const pitch = (opts.pitch ?? 1) / Math.sqrt(size);
  const dur = 0.45 + 0.55 * Math.sqrt(size);
  // the rush out: a hard onset and a long hiss, its middle sweeping down
  noise(s.white, t, dur, [['bandpass', 1900 * pitch, 0.7], ['highpass', 600 * pitch]], 1.9, 0.012, dur * 0.8);
  noise(s.pink, t, dur * 1.1, [['bandpass', 800 * pitch, 0.9]], 1.4, 0.018, dur * 0.85);
  // the push of it, felt more than heard
  noise(s.brown, t, dur * 0.8, [['lowpass', 260 * pitch]], 1.5 * size, 0.01, dur * 0.6);
  voice('sine', t, [[0, 95 * pitch], [dur * 0.5, 60 * pitch]], [[0.01, 0.35 * Math.min(size, 1.5)], [dur * 0.6, 0]]);
  // the breath in: short, sucked, rising
  const at = t + dur * 0.85 + 0.25 + rand(0, 0.15);
  noise(s.white, at, 0.4, [['bandpass', 1300 * pitch, 1.1], ['highpass', 500 * pitch]], 0.8, 0.12, 0.25);
  noise(s.pink, at, 0.45, [['bandpass', 600 * pitch, 1]], 0.5, 0.14, 0.28);
});

// A leap coming down. The crash of a lot of water: a deep thump (the whole
// body on the surface), a burst of white noise as it breaks, and the long wash
// as it settles and runs off, with a few late splashes of what was thrown up.
defineCall('whale-breach', 90, ({ s, t, opts, noise, voice }) => {
  const size = clamp(opts.size ?? 1, 0.2, 2.4);
  const pitch = (opts.pitch ?? 1) / Math.cbrt(size);
  if (opts.phase === 'launch') {
    // the rush of water streaming off as it comes out
    noise(s.pink, t, 1.4, [['bandpass', 700 * pitch, 0.6]], 0.7 * Math.min(size, 1.2), 0.5, 0.9);
    noise(s.white, t + 0.2, 1.0, [['highpass', 1500]], 0.28, 0.4, 0.6);
    return;
  }
  const wash = 1.6 + 2.2 * size;
  // the thump
  voice('sine', t, [[0, 75 * pitch], [0.35, 34 * pitch]], [[0.004, 1.2 * Math.min(size, 1.6)], [0.7, 0]]);
  noise(s.brown, t, 1.1, [['lowpass', 240 * pitch]], 2.2 * size, 0.004, 0.7);
  // the crash
  noise(s.white, t, wash * 0.45, [['bandpass', 2400 * pitch, 0.45], ['highpass', 500]], 1.5, 0.006, wash * 0.3);
  noise(s.pink, t + 0.01, wash, [['bandpass', 900 * pitch, 0.5]], 1.9, 0.02, wash * 0.7);
  // the wash, running off and settling
  noise(s.pink, t + 0.3, wash * 1.5, [['lowpass', 1200 * pitch]], 0.9, 0.5, wash * 1.1);
  noise(s.white, t + 0.4, wash * 1.2, [['highpass', 3000], ['lowpass', 8000]], 0.35, 0.4, wash * 0.9);
  // what was thrown up, coming down in the sea
  for (let i = 0; i < 6 + Math.round(8 * size); i++) {
    noise(s.white, t + 0.3 + rand(0, 1.6 * Math.sqrt(size)), 0.18, [['bandpass', rand(1800, 4200), 1.2]], rand(0.1, 0.35), 0.004, rand(0.04, 0.12));
  }
});

// A tail or a flipper brought down flat on the water: a loud flat clap, a
// slosh and a short hush of spray.
defineCall('whale-slap', 60, ({ s, t, opts, noise, voice }) => {
  const size = clamp(opts.size ?? 0.5, 0.1, 2);
  const pitch = (opts.pitch ?? 1) / Math.cbrt(size + 0.3);
  const light = opts.what === 'flipper' ? 0.65 : 1;
  noise(s.white, t, 0.18, [['bandpass', 1700 * pitch, 0.6], ['highpass', 500]], 1.7 * light * Math.min(1.3, size + 0.5), 0.002, 0.1);
  noise(s.pink, t, 0.6, [['bandpass', 600 * pitch, 0.8]], 1.3 * light, 0.004, 0.4);
  voice('sine', t, [[0, 120 * pitch], [0.2, 52 * pitch]], [[0.003, 0.7 * light], [0.35, 0]]);
  noise(s.white, t + 0.12, 0.9 * Math.sqrt(size + 0.3), [['highpass', 2200], ['lowpass', 7000]], 0.3 * light, 0.1, 0.6);
});

// A tail going under, or any small splash: a slosh, a gurgle, a hush.
defineCall('whale-fluke', 35, ({ s, t, opts, noise }) => {
  const size = clamp(opts.size ?? 0.5, 0.05, 2);
  const pitch = opts.pitch ?? 1;
  noise(s.pink, t, 1.2 + size, [['bandpass', 420 * pitch, 0.7]], 0.7 * Math.min(size + 0.3, 1.2), 0.25, 0.8 + size * 0.5);
  noise(s.white, t + 0.1, 0.9, [['bandpass', 1500 * pitch, 0.8], ['highpass', 500]], 0.22, 0.2, 0.6);
  for (let i = 0; i < 3; i++) noise(s.white, t + rand(0.1, 0.8), 0.1, [['bandpass', rand(800, 1800), 3]], rand(0.05, 0.15), 0.01, 0.07);
});

// A humpback's song: long, low moans that slide up and down, a few squeals
// above them, each note several harmonics with a slow vibrato, with the pauses
// between. It carries a long way through water and is faint and strange from
// above, so it is quiet. A blue's call is the same, lower and slower
// (opts.pitch ~ 0.5).
defineCall('whale-song', 110, ({ t, opts, voice }) => {
  const pitch = (opts.pitch ?? 1) * clamp(Math.pow(opts.size ?? 1, -0.25), 0.7, 1.2);
  const len = rand(5, 9);
  // each phrase: a moan, or a rising sweep, or a squeal; some in the middle of others
  let at = 0;
  const notes = [];
  while (at < len - 0.8) {
    const kind = Math.random();
    const f = rand(70, 150) * pitch;
    if (kind < 0.4) notes.push({ at, dur: rand(1.4, 2.6), f0: f, f1: f * rand(1.3, 2.0), amp: 0.2 }); // a rising moan
    else if (kind < 0.7) notes.push({ at, dur: rand(1.2, 2.2), f0: f * 1.4, f1: f * rand(0.65, 0.9), amp: 0.17 }); // a falling one
    else if (kind < 0.85) notes.push({ at, dur: rand(0.6, 1.1), f0: f * 4, f1: f * rand(6, 9), amp: 0.07 }); // a squeal
    else notes.push({ at, dur: rand(1.8, 3), f0: f * 0.8, f1: f * 0.75, amp: 0.2 }); // a long groan
    at += rand(1.1, 2.4);
  }
  for (const n of notes) {
    // fundamental and its harmonics, each a little off, the higher ones fainter
    for (const [m, g] of [[1, 1], [2, 0.55], [3, 0.3], [4.01, 0.14]]) {
      voice('sine', t + n.at, [[0, n.f0 * m], [n.dur * 0.45, ((n.f0 + n.f1) / 2) * m * 1.01], [n.dur, n.f1 * m]], [[n.dur * 0.25, n.amp * g], [n.dur * 0.75, n.amp * g * 0.8], [n.dur, 0]], {
        vib: rand(0.4, 1.1),
        vibDepth: n.f0 * m * 0.02,
        filter: [['lowpass', 900 * pitch + 300]],
      });
    }
  }
});

// An orca's calls: a couple of whistles, a pulsed squeal, and a run of clicks.
defineCall('orca-call', 80, ({ s, t, opts, noise, voice }) => {
  const pitch = (opts.pitch ?? 1) * clamp(Math.pow(opts.size ?? 0.5, -0.2), 0.85, 1.2);
  // whistles
  const nw = 1 + Math.floor(rand(0, 3));
  for (let i = 0; i < nw; i++) {
    const at = t + i * rand(0.5, 0.9);
    const f = rand(2800, 4600) * pitch;
    const dur = rand(0.3, 0.8);
    voice('sine', at, [[0, f], [dur * 0.5, f * rand(1.2, 1.6)], [dur, f * rand(0.8, 1.2)]], [[0.04, 0.1], [dur * 0.8, 0.08], [dur, 0]], { vib: rand(9, 16), vibDepth: f * 0.015, harm: 0.25 });
  }
  // a pulsed call: a squeal chopped fast
  const sa = t + rand(0.3, 1.1);
  const f = rand(1100, 1900) * pitch;
  voice('sawtooth', sa, [[0, f], [0.3, f * 1.4], [0.7, f * 1.15]], [[0.03, 0.09], [0.6, 0.09], [0.72, 0]], { filter: [['bandpass', f * 1.6, 2.2]], vib: rand(45, 80), vibDepth: f * 0.12 });
  // clicks: a quick train, slowing
  const c0 = t + rand(0.1, 0.8);
  let gap = 0.025;
  let at = c0;
  for (let i = 0; i < 26; i++) {
    noise(s.white, at, 0.012, [['bandpass', rand(4500, 7500), 5]], rand(0.12, 0.3), 0.001, 0.008);
    at += gap;
    gap *= 1.07;
  }
});

// The sound an event from a Whale makes, if any: -> { kind, opts } or null.
export function soundOf(e) {
  const size = e.size;
  switch (e.type) {
    case 'blow':
      return { kind: 'whale-blow', opts: { size: e.size ?? 1 } };
    case 'splash':
      // a leap coming down is a crash; small ones are a slosh
      if ((size ?? 0) >= 0.2) return { kind: 'whale-breach', opts: { size } };
      if ((size ?? 0) >= 0.06) return { kind: 'whale-fluke', opts: { size } };
      return null;
    case 'breach':
      return { kind: 'whale-breach', opts: { size, phase: 'launch' } };
    case 'slap':
      return { kind: 'whale-slap', opts: { size: e.size, what: e.what } };
    case 'fluke':
      return { kind: 'whale-fluke', opts: { size: 0.6 } };
    case 'song':
      return { kind: 'whale-song', opts: { size: e.size ?? 1, pitch: e.kind === 'blue' ? 0.55 : 1, gain: 0.5 } };
    case 'call':
      return { kind: 'orca-call', opts: { size: e.size ?? 0.5, gain: 0.6 } };
    default:
      return null;
  }
}

// Play what an event sounds like, from where it happened, arriving after the
// time sound takes to cross the distance to `listener` ({ x, y, z }, the camera,
// if you have one). `sound` is the Soundscape (game.sound).
/** @param {any} sound @param {any} e @param {{ x: number, y: number, z: number } | null} [listener] */
export function hearWhale(sound, e, listener = null) {
  const s = soundOf(e);
  if (!s) return false;
  let delay = 0;
  if (listener) delay = Math.min(1.5, Math.hypot(e.x - listener.x, e.y - listener.y, e.z - listener.z) / SPEED_OF_SOUND);
  sound.call(s.kind, e.x, e.y, e.z, { ...s.opts, delay });
  return true;
}
