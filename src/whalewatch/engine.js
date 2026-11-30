// What the tour boat sounds like, made from oscillators and noise like every
// other sound here (audio/soundscape.js), on a bus of its own ('tourboat'):
// a diesel, its low throb and the thrash of its screws, the water rushing
// along her sides and slapping under her bow, heard from wherever you are on
// her (in the open, on her deck) and, less, from a long way off over the
// water. The whale's own sounds are sound.js's.
//
//   - the diesel: a sawtooth throb at the firing rate (about 12 Hz at idle,
//     three times that flat out) with a few harmonics, chopped at the rate
//   - the screws: a hiss that comes up with speed, and a bubbling under it
//   - the hull: a broad rush of water along her, loud once she's planing
//   - her horn, a long low two-tone blast, when she casts off and comes in;
//     the engine starting
//
// A layer (sound.addLayer) gives the boat her voice. What it hears comes
// from `source`, which the tour fills in every frame:
//   source.boat   null, or { x, y, z (her middle), throttle (0..1), speed (m/s) }

import { setPos, SILENT } from '../audio/kit.js';
import { defineSfx } from '../audio/sfx.js';
import { rand } from '../core/geom.js';

const BUS = 'tourboat';
// Hz: the diesel's rate at idle and flat out
const FIRING = [12, 38];
const HEARD_TO = 700; // m: past this, nothing
const LOUD = 0.5; // her level, flat out, close to
const PLANING = 11; // m/s: the speed the hull rushes loudest at

export function tourBoatSound(source) {
  return {
    name: 'tour boat',
    build() {
      this.voice = null;
    },
    update(s, t) {
      const b = source.boat;
      const l = s.listener;
      const near = b && (!l || Math.hypot(b.x - l.x, b.z - l.z) < HEARD_TO);
      if (near && !this.voice) this.voice = voice(s, t);
      const v = this.voice;
      if (!v) return;
      if (!near) {
        v.out.gain.setTargetAtTime(SILENT, t, 0.6);
        if (!v.goneAt) v.goneAt = t;
        if (t - v.goneAt > 3) {
          s.cleanup(t + 0.5, v.nodes, 0.2);
          this.voice = null;
        }
        return;
      }
      v.goneAt = 0;
      setPos(v.pan, b.x, b.y, b.z);
      const k = b.throttle;
      const f = FIRING[0] + (FIRING[1] - FIRING[0]) * k;
      for (const [o, m] of v.oscs) o.frequency.setTargetAtTime(f * m, t, 0.4);
      v.chop.frequency.setTargetAtTime(f, t, 0.4);
      const fast = Math.min(1, b.speed / PLANING);
      v.screw.gain.setTargetAtTime(0.03 + 0.4 * k * k, t, 0.4);
      v.screwFilter.frequency.setTargetAtTime(700 + 2200 * k, t, 0.4);
      v.hull.gain.setTargetAtTime(0.02 + 0.55 * fast * fast, t, 0.5);
      v.hullFilter.frequency.setTargetAtTime(350 + 1100 * fast, t, 0.5);
      v.out.gain.setTargetAtTime(LOUD * (0.3 + 0.7 * k), t, 0.35);
    },
  };
}

function voice(s, t) {
  const ctx = s.ctx;
  const { dry, wet } = s.bus(BUS);
  const pan = ctx.createPanner();
  pan.panningModel = s.offline ? 'equalpower' : 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 16;
  pan.rolloffFactor = 1;
  pan.maxDistance = 10000;
  pan.connect(dry);
  const send = ctx.createGain();
  send.gain.value = 0.25;
  pan.connect(send).connect(wet);
  const out = ctx.createGain();
  out.gain.value = SILENT;
  out.connect(pan);
  // the diesel: the firing rate and its harmonics, chopped at the rate
  const chopGain = ctx.createGain();
  chopGain.gain.value = 0.6;
  const chop = ctx.createOscillator();
  chop.type = 'sine';
  chop.frequency.value = FIRING[0];
  const depth = ctx.createGain();
  depth.gain.value = 0.4;
  chop.connect(depth).connect(chopGain.gain);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 700;
  chopGain.connect(lp).connect(out);
  const oscs = [];
  for (const [type, m, g] of [['sawtooth', 1, 0.55], ['sine', 2, 0.5], ['sawtooth', 3, 0.16], ['square', 4.01, 0.05]]) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = FIRING[0] * m;
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og).connect(chopGain);
    o.start(t);
    oscs.push([o, m]);
  }
  chop.start(t);
  // the screws: water churned, a hiss
  const screwSrc = ctx.createBufferSource();
  screwSrc.buffer = s.pink;
  screwSrc.loop = true;
  const screwFilter = ctx.createBiquadFilter();
  screwFilter.type = 'bandpass';
  screwFilter.frequency.value = 800;
  screwFilter.Q.value = 0.9;
  const screw = ctx.createGain();
  screw.gain.value = 0.03;
  screwSrc.connect(screwFilter).connect(screw).connect(out);
  screwSrc.start(t, rand(0, 2));
  // the hull: water rushing along her, broad and low
  const hullSrc = ctx.createBufferSource();
  hullSrc.buffer = s.brown;
  hullSrc.loop = true;
  const hullFilter = ctx.createBiquadFilter();
  hullFilter.type = 'lowpass';
  hullFilter.frequency.value = 400;
  const hull = ctx.createGain();
  hull.gain.value = 0.02;
  hullSrc.connect(hullFilter).connect(hull).connect(out);
  hullSrc.start(t, rand(0, 2));
  const nodes = [pan, send, out, chopGain, chop, depth, lp, screwSrc, screwFilter, screw, hullSrc, hullFilter, hull, ...oscs.map(([o]) => o)];
  return { pan, out, oscs, chop, screw, screwFilter, hull, hullFilter, nodes, goneAt: 0 };
}

// The engine starting: the starter turning over, catching, settling to a
// throb.
defineSfx('tourboat-start', ({ s, t, noise, tone }) => {
  for (let i = 0; i < 6; i++) noise(s.white, t + i * 0.16, 0.12, [['bandpass', 900, 2]], 0.18, 0.01, 0.1);
  noise(s.brown, t + 0.95, 0.9, [['lowpass', 220]], 1.1, 0.02, 0.7);
  tone('sawtooth', t + 0.95, 40, 18, 0.22, 0.03, 0.9);
});

// Her horn: a long low blast and a shorter one a fourth above, the two
// together, from a stack on her roof. The length is the size (0..1): a
// short toot to a long blast.
defineSfx(
  'tourboat-horn',
  ({ s, t, tone, noise, size }) => {
    const len = 0.7 + 1.8 * size;
    for (const [f, g] of [[130, 0.3], [173, 0.24], [260, 0.1], [347, 0.07]]) tone('sawtooth', t, f, f * 0.995, g, 0.05, len);
    noise(s.pink, t, len, [['bandpass', 520, 1.2]], 0.12, 0.05, len * 0.8);
  },
  { reverb: 0.6 },
);
