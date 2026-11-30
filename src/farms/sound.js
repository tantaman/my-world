// What a farm sounds like, made from noise and oscillators like every other
// sound here (audio/soundscape.js). Nothing is recorded.
//
//   one-offs     (sound.sfx) a fruit picked (a rustle, the stem's snap, a soft
//                thud), a berry, a pumpkin cut from its vine; fruit into the
//                basket; a bite of apple; a sip; the stand's bell and its
//                scale; the splash of bobbing for apples; a ring on a bottle;
//                a crowd cheering
//   the animals  (sound.call, placed where each stands) a cow's moo, a goat's
//                bleat, a hen's cluck and a rooster's crow
//   the bonfire  a layer: the roar of it and its pops and crackle, heard from
//                where it burns
//   the festival a layer: a band on the stage, heard from where the stage is
//                (a banjo rolling over a fiddle, and an upright bass walking
//                under them, in G), and the crowd's murmur over the lawn
//
// The layers hear what they should from `source`, which index.js fills in
// every frame:
//   source.fire   null, or { x, y, z, near (0..1) }       the bonfire
//   source.fest   null, or { x, y, z (the stage), lawn: { x, y, z }, crowd (0..1), playing }

import { defineSfx } from '../audio/sfx.js';
import { defineCall } from '../audio/calls.js';
import { SILENT, envelope, setPos } from '../audio/kit.js';

const BUS = 'farms';
const MUSIC = 'music';
const HEARD_TO = 260; // m: past this, nothing
const BPM = 118;
const AHEAD = 0.5; // s of the tune scheduled ahead of now

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// ── One-offs ────────────────────────────────────────────────────────────────
defineSfx(
  'farm-pick',
  (k) => {
    // leaves, the stem's snap, the fruit settling in your hand
    k.noise(k.s.pink, k.t, 0.14, [['bandpass', 3400, 0.8]], 0.13, 0.012, 0.11);
    k.noise(k.s.white, k.t + 0.07, 0.03, [['bandpass', 1900, 3]], 0.26, 0.001, 0.02);
    k.tone('sine', k.t + 0.1, 230, 150, 0.15, 0.003, 0.08);
  },
  { reverb: 0.3 },
);
defineSfx(
  'farm-berry',
  (k) => {
    k.noise(k.s.white, k.t, 0.02, [['bandpass', 4200, 2]], 0.12, 0.001, 0.015);
    k.tone('sine', k.t + 0.01, 620, 420, 0.07, 0.002, 0.05);
  },
  { reverb: 0.2 },
);
defineSfx(
  'farm-pumpkin',
  (k) => {
    // the vine cut, then a hollow knock
    k.noise(k.s.white, k.t, 0.05, [['bandpass', 1500, 2]], 0.3, 0.001, 0.04);
    k.tone('sine', k.t + 0.06, 150, 85, 0.5, 0.004, 0.18);
    k.noise(k.s.brown, k.t + 0.06, 0.2, [['lowpass', 260]], 0.5, 0.004, 0.14);
  },
  { reverb: 0.25 },
);
defineSfx(
  'farm-basket',
  (k) => {
    k.noise(k.s.brown, k.t, 0.18, [['lowpass', 420]], 0.5, 0.003, 0.12);
    k.noise(k.s.pink, k.t + 0.02, 0.1, [['bandpass', 1100, 1.5]], 0.14, 0.004, 0.08);
    k.tone('triangle', k.t + 0.03, 310, 250, 0.05, 0.01, 0.1);
  },
  { reverb: 0.2 },
);
defineSfx(
  'farm-crunch',
  (k) => {
    // a bite of something crisp: three close crackles, the middle the loudest
    for (const [dt, peak] of [[0, 0.3], [0.045, 0.42], [0.1, 0.22]]) {
      k.noise(k.s.white, k.t + dt, 0.035, [['bandpass', 2400 + dt * 4000, 1.6]], peak, 0.001, 0.03);
      k.noise(k.s.brown, k.t + dt, 0.05, [['lowpass', 500]], peak * 0.8, 0.002, 0.04);
    }
  },
  { reverb: 0.1 },
);
defineSfx(
  'farm-sip',
  (k) => {
    k.noise(k.s.pink, k.t, 0.4, [['bandpass', 900, 3]], 0.08, 0.05, 0.3);
    k.tone('sine', k.t + 0.35, 180, 110, 0.12, 0.01, 0.09);
  },
  { reverb: 0.1 },
);
defineSfx(
  'farm-bell',
  (k) => {
    // a counter bell: two partials, ringing out
    for (const [f, peak, decay] of [[1560, 0.25, 0.9], [2340, 0.14, 0.6], [3900, 0.06, 0.3]]) k.tone('sine', k.t, f, f * 0.998, peak, 0.001, decay);
    k.noise(k.s.white, k.t, 0.01, [['highpass', 5000]], 0.2, 0.0005, 0.008);
  },
  { reverb: 0.35 },
);
defineSfx(
  'farm-scale',
  (k) => {
    // the pan settling on its springs, a ratchet of ticks, and the ding
    k.tone('triangle', k.t, 120, 90, 0.1, 0.003, 0.15);
    for (let i = 0; i < 7; i++) k.tone('square', k.t + 0.12 + i * (0.045 + i * 0.01), 1900, 1800, 0.035, 0.0005, 0.012);
    k.tone('sine', k.t + 0.65, 1900, 1890, 0.16, 0.001, 0.5);
  },
  { reverb: 0.2 },
);
defineSfx(
  'farm-dunk',
  (k) => {
    k.noise(k.s.pink, k.t, 0.5, [['lowpass', 1300], ['highpass', 200]], 0.5, 0.01, 0.35);
    k.noise(k.s.white, k.t + 0.05, 0.3, [['bandpass', 2600, 0.8]], 0.18, 0.02, 0.2);
    k.tone('sine', k.t + 0.08, 260, 120, 0.18, 0.005, 0.15);
  },
  { reverb: 0.25 },
);
defineSfx(
  'farm-clink',
  (k) => {
    for (const [f, peak] of [[2200, 0.14], [3300, 0.09], [5100, 0.04]]) k.tone('sine', k.t, f, f * 0.995, peak, 0.0005, 0.25);
    k.noise(k.s.white, k.t, 0.01, [['highpass', 4000]], 0.15, 0.0005, 0.01);
  },
  { reverb: 0.3 },
);
defineSfx(
  'farm-cheer',
  (k) => {
    // a crowd: many voices, swelling and falling away
    for (const [lo, hi, peak] of [[600, 1500, 0.2], [1200, 2600, 0.12], [350, 700, 0.15]]) {
      k.noise(k.s.pink, k.t, 1.6, [['bandpass', (lo + hi) / 2, 0.7]], peak, 0.25, 1.1);
    }
  },
  { reverb: 0.4 },
);

// ── The animals ─────────────────────────────────────────────────────────────
// A cow: a long low moo, rising a little, then easing off, with a waver in it.
defineCall('moo', 70, ({ t, voice, opts }) => {
  const f = 105 * (opts.pitch ?? 1);
  voice('sawtooth', t, [[0, f * 0.9], [0.25, f * 1.25], [1.2, f * 1.15], [1.9, f * 0.82]], [[0, 0], [0.18, 0.5], [1.3, 0.45], [1.95, 0]], { filter: [['bandpass', 560, 1.4], ['lowpass', 1400]], vib: 4.5, vibDepth: 3 });
  voice('triangle', t, [[0, f * 0.45], [1.9, f * 0.41]], [[0, 0], [0.3, 0.35], [1.4, 0.3], [1.95, 0]], { filter: [['lowpass', 300]] });
});
// A goat: a bleat, wobbling hard, as if through a tremolo.
defineCall('bleat', 45, ({ t, voice, opts }) => {
  const f = 360 * (opts.pitch ?? 1);
  const n = opts.short ? 1 : 2;
  for (let i = 0; i < n; i++) {
    const at = t + i * 0.78;
    voice('sawtooth', at, [[0, f * 0.9], [0.12, f * 1.15], [0.55, f], [0.7, f * 0.8]], [[0, 0], [0.06, 0.45], [0.55, 0.4], [0.72, 0]], { filter: [['bandpass', 1250, 1.8]], vib: 26, vibDepth: f * 0.07, harm: 0.15 });
  }
});
// A hen: a short run of clucks, the last one dropping away.
defineCall('cluck', 22, ({ t, voice, noise, s, opts }) => {
  const n = opts.alarm ? 5 : 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const at = t + i * (opts.alarm ? 0.11 : 0.17);
    const f = (opts.alarm ? 760 : 520) * (0.9 + Math.random() * 0.2);
    voice('square', at, [[0, f], [0.05, f * 0.7]], [[0, 0], [0.01, 0.16], [0.06, 0]], { filter: [['bandpass', 1500, 2]] });
    noise(s.white, at, 0.04, [['bandpass', 2600, 2]], 0.06, 0.002, 0.03);
  }
});
// A rooster: cock-a-doodle-doo, the third syllable held and wavering.
defineCall('crow', 140, ({ t, voice }) => {
  const seg = (at, f0, f1, len, g) => voice('sawtooth', at, [[0, f0], [len, f1]], [[0, 0], [0.03, g], [len * 0.85, g * 0.8], [len, 0]], { filter: [['bandpass', 1500, 1.3], ['lowpass', 3200]], vib: 14, vibDepth: 25, harm: 0.1 });
  seg(t, 520, 760, 0.22, 0.34);
  seg(t + 0.3, 600, 600, 0.13, 0.28);
  seg(t + 0.5, 640, 980, 0.5, 0.38);
  seg(t + 1.08, 900, 540, 0.62, 0.34);
});

// ── The bonfire ─────────────────────────────────────────────────────────────
export function bonfireSounds(source) {
  return {
    name: 'farms-bonfire',

    build(s) {
      const ctx = s.ctx;
      const { dry, wet } = s.bus(BUS);
      const panner = ctx.createPanner();
      panner.panningModel = s.offline ? 'equalpower' : 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4;
      panner.rolloffFactor = 1.4;
      panner.maxDistance = 200;
      panner.connect(dry);
      const send = ctx.createGain();
      send.gain.value = 0.12;
      panner.connect(send).connect(wet);
      const out = ctx.createGain();
      out.gain.value = SILENT;
      out.connect(panner);
      // the roar: brown noise through a lowpass, shaken
      const roar = ctx.createBufferSource();
      roar.buffer = s.brown;
      roar.loop = true;
      roar.start(0, Math.random() * 2);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const g = ctx.createGain();
      g.gain.value = 0.55;
      roar.connect(lp).connect(g).connect(out);
      // and the hiss of it, over the top
      const hiss = ctx.createBufferSource();
      hiss.buffer = s.pink;
      hiss.loop = true;
      hiss.start(0, Math.random() * 2);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 2600;
      hp.Q.value = 0.5;
      const hg = ctx.createGain();
      hg.gain.value = 0.05;
      hiss.connect(hp).connect(hg).connect(out);
      Object.assign(this, { panner, out, lp, g, next: 0 });
    },

    update(s, t, dt) {
      const f = source.fire;
      const l = s.listener;
      const heard = !!f && (!l || Math.hypot(f.x - l.x, f.z - l.z) < 90);
      this.out.gain.setTargetAtTime(heard ? 1 : SILENT, t, heard ? 0.2 : 0.5);
      if (!heard) return;
      setPos(this.panner, f.x, f.y + 0.8, f.z);
      // the roar swells and falls
      this.lp.frequency.setTargetAtTime(300 + Math.random() * 300, t, 0.06);
      this.g.gain.setTargetAtTime(0.4 + Math.random() * 0.3, t, 0.08);
      // pops and cracks
      this.next -= dt;
      if (this.next <= 0) {
        this.next = 0.06 + Math.random() * 0.4;
        const ctx = s.ctx;
        const src = ctx.createBufferSource();
        src.buffer = s.white;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 900 + Math.random() * 3200;
        bp.Q.value = 2;
        const e = ctx.createGain();
        e.gain.value = SILENT;
        src.connect(bp).connect(e).connect(this.out);
        const len = 0.012 + Math.random() * 0.03;
        envelope(e.gain, t + 0.001, 0.0008, 0.25 + Math.random() * 0.5, len);
        src.start(t, Math.random() * 3);
        src.stop(t + len + 0.1);
      }
    },
  };
}

// ── The tune ────────────────────────────────────────────────────────────────
// Eight bars in G, a bar of four beats to a line of eight eighths each: the
// fiddle's melody (midi notes, 0 for a rest), under chords G G C G | G C D G.
const MELODY = [
  [71, 74, 79, 74, 71, 74, 79, 74],
  [71, 74, 79, 74, 76, 74, 71, 69],
  [72, 76, 79, 76, 72, 76, 79, 76],
  [71, 74, 79, 74, 71, 69, 67, 69],
  [71, 74, 79, 74, 71, 74, 79, 81],
  [72, 76, 79, 76, 72, 74, 76, 72],
  [74, 78, 81, 78, 74, 78, 74, 71],
  [74, 71, 69, 72, 71, 67, 67, 0],
];
const CHORDS = [
  { root: 43, tones: [55, 59, 62] }, // G
  { root: 43, tones: [55, 59, 62] },
  { root: 48, tones: [52, 55, 60] }, // C
  { root: 43, tones: [55, 59, 62] },
  { root: 43, tones: [55, 59, 62] },
  { root: 48, tones: [52, 55, 60] },
  { root: 50, tones: [54, 57, 62] }, // D
  { root: 43, tones: [55, 59, 62] },
];
// the banjo's forward roll: which chord tone each eighth plucks (an octave up)
const ROLL = [2, 1, 0, 2, 1, 0, 2, 1];

// ── The band, and the crowd ─────────────────────────────────────────────────
export function festivalSounds(source) {
  return {
    name: 'farms-festival',

    build(s) {
      const ctx = s.ctx;
      const { dry, wet } = s.bus(MUSIC);
      const panner = ctx.createPanner();
      panner.panningModel = s.offline ? 'equalpower' : 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 9;
      panner.rolloffFactor = 1.15;
      panner.maxDistance = 400;
      panner.connect(dry);
      const send = ctx.createGain();
      send.gain.value = 0.3;
      panner.connect(send).connect(wet);
      const band = ctx.createGain();
      band.gain.value = SILENT;
      band.connect(panner);
      // the crowd: pink noise, in the voice range, over the lawn
      const cp = ctx.createPanner();
      cp.panningModel = s.offline ? 'equalpower' : 'HRTF';
      cp.distanceModel = 'inverse';
      cp.refDistance = 10;
      cp.rolloffFactor = 1;
      cp.maxDistance = 200;
      cp.connect(dry);
      const crowd = ctx.createGain();
      crowd.gain.value = SILENT;
      crowd.connect(cp);
      const murmur = ctx.createBufferSource();
      murmur.buffer = s.pink;
      murmur.loop = true;
      murmur.start(0, Math.random() * 2);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 650;
      bp.Q.value = 0.6;
      const mg = ctx.createGain();
      mg.gain.value = 0.2;
      murmur.connect(bp).connect(mg).connect(crowd);
      Object.assign(this, { panner, band, cp, crowd, bp, mg, at: 0, step: 0, started: false });
    },

    update(s, t) {
      const f = source.fest;
      const l = s.listener;
      const near = !!f && (!l || Math.hypot(f.x - l.x, f.z - l.z) < HEARD_TO);
      const playing = near && f.playing;
      this.band.gain.setTargetAtTime(playing ? 0.8 : SILENT, t, playing ? 0.5 : 0.8);
      this.crowd.gain.setTargetAtTime(near ? Math.max(SILENT, f.crowd * 0.7) : SILENT, t, 0.8);
      if (near) {
        setPos(this.panner, f.x, f.y + 1.6, f.z);
        setPos(this.cp, f.lawn.x, f.lawn.y + 1.6, f.lawn.z);
        this.bp.frequency.setTargetAtTime(560 + Math.random() * 260, t, 0.4);
        this.mg.gain.setTargetAtTime(0.14 + Math.random() * 0.12, t, 0.3);
      }
      if (!playing) {
        this.started = false;
        return;
      }
      // the tune, a little ahead of itself
      const eighth = 60 / BPM / 2;
      if (!this.started || this.at < t - 0.5) {
        this.started = true;
        this.at = t + 0.05;
        this.step = 0;
      }
      while (this.at < t + AHEAD) {
        this.play(s, this.at, this.step);
        this.at += eighth;
        this.step = (this.step + 1) % (MELODY.length * 8);
      }
    },

    // the notes of one eighth of the tune, at time `at`
    play(s, at, step) {
      const bar = Math.floor(step / 8);
      const i = step % 8;
      const chord = CHORDS[bar];
      const eighth = 60 / BPM / 2;
      // the banjo: a pluck each eighth, rolling over the chord, brighter on the beat
      this.pluck(s, at, midi(chord.tones[ROLL[i]] + 12), i % 2 ? 0.07 : 0.1, 0.3);
      // the bass walks: root on one and three, the fifth on two and four
      if (i % 2 === 0) this.bass(s, at, midi((i % 4 === 0 ? chord.root : chord.root + 7) - 12 + 12), 0.28);
      // the fiddle takes the tune, bowing each note, bending a hair
      const n = MELODY[bar][i];
      if (n) this.bow(s, at, midi(n), eighth * 0.92);
    },

    pluck(s, at, f, peak, len) {
      const ctx = s.ctx;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(4800, f * 3);
      bp.Q.value = 1.2;
      const e = ctx.createGain();
      e.gain.value = SILENT;
      o.connect(bp).connect(e).connect(this.band);
      envelope(e.gain, at, 0.002, peak, len);
      o.start(at);
      o.stop(at + len + 0.1);
      // the thump of the pick on the head
      const n = ctx.createBufferSource();
      n.buffer = s.white;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 2400;
      nf.Q.value = 3;
      const ne = ctx.createGain();
      ne.gain.value = SILENT;
      n.connect(nf).connect(ne).connect(this.band);
      envelope(ne.gain, at, 0.0005, peak * 0.4, 0.015);
      n.start(at, Math.random() * 3);
      n.stop(at + 0.05);
    },

    bass(s, at, f, peak) {
      const ctx = s.ctx;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const e = ctx.createGain();
      e.gain.value = SILENT;
      o.connect(lp).connect(e).connect(this.band);
      envelope(e.gain, at, 0.004, peak, 0.34);
      o.start(at);
      o.stop(at + 0.5);
    },

    bow(s, at, f, len) {
      const ctx = s.ctx;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      // vibrato, a few cents
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.4;
      const depth = ctx.createGain();
      depth.gain.value = f * 0.0045;
      lfo.connect(depth).connect(o.frequency);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      lp.Q.value = 0.9;
      const e = ctx.createGain();
      e.gain.value = SILENT;
      o.connect(lp).connect(e).connect(this.band);
      // a bowed note: a short attack, held, and let go
      e.gain.setValueAtTime(SILENT, at);
      e.gain.linearRampToValueAtTime(0.1, at + 0.03);
      e.gain.setValueAtTime(0.1, at + len * 0.7);
      e.gain.exponentialRampToValueAtTime(SILENT, at + len + 0.06);
      o.start(at);
      lfo.start(at);
      o.stop(at + len + 0.1);
      lfo.stop(at + len + 0.1);
    },
  };
}
