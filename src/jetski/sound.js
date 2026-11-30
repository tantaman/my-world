// What a jet ski sounds like, made from oscillators and noise like every
// other sound here (audio/soundscape.js), on a bus of its own ('jetski'): a
// small two-stroke engine, a high buzz that climbs with the throttle, and
// the hiss of the hull on the water.
//
// A layer (sound.addLayer) gives it its voice. What it hears comes from
// `source`, which the feature fills in every frame:
//   source.ski   null, or { x, y, z, throttle (0..1), running }

import { setPos, SILENT } from '../audio/kit.js';
import { defineSfx } from '../audio/sfx.js';
import { rand } from '../core/geom.js';

const BUS = 'jetski';
// Hz: the engine's note at idle and flat out
const NOTE = [48, 170];
const HEARD_TO = 700; // m: past this, nothing
const LOUD = 0.34; // its level, flat out, close to

export function jetskiSound(source) {
  return {
    name: 'jetski',
    build() {
      this.voice = null;
    },
    update(s, t) {
      const b = source.ski;
      const l = s.listener;
      const near = b && b.running && (!l || Math.hypot(b.x - l.x, b.z - l.z) < HEARD_TO);
      if (near && !this.voice) this.voice = voice(s, t);
      const v = this.voice;
      if (!v) return;
      if (!near) {
        v.out.gain.setTargetAtTime(SILENT, t, 0.5);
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
      const f = NOTE[0] + (NOTE[1] - NOTE[0]) * k;
      for (const [o, m] of v.oscs) o.frequency.setTargetAtTime(f * m, t, 0.2);
      v.hiss.gain.setTargetAtTime(0.02 + 0.55 * k * k, t, 0.3);
      v.hissFilter.frequency.setTargetAtTime(900 + 2600 * k, t, 0.3);
      v.out.gain.setTargetAtTime(LOUD * (0.3 + 0.7 * k), t, 0.25);
    },
  };
}

function voice(s, t) {
  const ctx = s.ctx;
  const { dry, wet } = s.bus(BUS);
  const pan = ctx.createPanner();
  pan.panningModel = s.offline ? 'equalpower' : 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 10;
  pan.rolloffFactor = 1;
  pan.maxDistance = 10000;
  pan.connect(dry);
  const send = ctx.createGain();
  send.gain.value = 0.25;
  pan.connect(send).connect(wet);
  const out = ctx.createGain();
  out.gain.value = SILENT;
  out.connect(pan);
  // the engine: a buzzy note and its harmonics, ragged with a slow wobble
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  lp.connect(out);
  const oscs = [];
  for (const [type, m, g] of [['sawtooth', 1, 0.5], ['square', 2, 0.22], ['sawtooth', 3.01, 0.12], ['sine', 0.5, 0.4]]) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = NOTE[0] * m;
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og).connect(lp);
    o.start(t);
    oscs.push([o, m]);
  }
  const wob = ctx.createOscillator();
  wob.frequency.value = rand(5, 8);
  const wobDepth = ctx.createGain();
  wobDepth.gain.value = 4;
  wob.connect(wobDepth);
  for (const [o] of oscs) wobDepth.connect(o.detune);
  wob.start(t);
  // the hull on the water: a rushing hiss
  const src = ctx.createBufferSource();
  src.buffer = s.pink;
  src.loop = true;
  const hissFilter = ctx.createBiquadFilter();
  hissFilter.type = 'bandpass';
  hissFilter.frequency.value = 1200;
  hissFilter.Q.value = 0.5;
  const hiss = ctx.createGain();
  hiss.gain.value = 0.02;
  src.connect(hissFilter).connect(hiss).connect(out);
  src.start(t, rand(0, 2));
  const nodes = [pan, send, out, lp, wob, wobDepth, src, hissFilter, hiss, ...oscs.map(([o]) => o)];
  return { pan, out, oscs, hiss, hissFilter, nodes, goneAt: 0 };
}

// The starter: a whirr, and the engine catching and settling to a ragged idle.
defineSfx('jetski-start', ({ s, t, noise, tone }) => {
  for (let i = 0; i < 3; i++) noise(s.white, t + i * 0.12, 0.09, [['bandpass', 1600, 2]], 0.2, 0.01, 0.07);
  noise(s.brown, t + 0.4, 0.4, [['lowpass', 400]], 1, 0.01, 0.3);
  tone('sawtooth', t + 0.4, 70, 50, 0.18, 0.02, 0.45);
});

// Stepping onto the seat of a rental from the dock: a thump and a slosh.
defineSfx('jetski-board', ({ s, t, noise }) => {
  noise(s.brown, t, 0.18, [['lowpass', 320]], 0.8, 0.005, 0.14);
  noise(s.white, t + 0.05, 0.25, [['bandpass', 1100, 0.8]], 0.2, 0.01, 0.2);
});
