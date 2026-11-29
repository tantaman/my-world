// What a roadside restroom sounds like, made from noise and oscillators like
// every other sound here (audio/soundscape.js). Nothing is recorded.
//
//   the room     a layer: the strip light's buzz, the fan in the ceiling, a
//                tap that drips; heard inside, and a little at the door
//   one-offs     (sound.sfx) the doors, the stall's latch, sitting down; the
//                business itself: a strain (a grunt, as long as you hold
//                it), a fart (from a squeak to a long ripping rumble, size
//                0..1), a plop into the water (and a splash, for a big one),
//                a sigh of relief; the paper off its roll, the flush (a
//                commercial valve's roar, the gurgle, the refill), the tap,
//                the hand dryer's howl
//   next door    the same, from the next stall: opts.pan (-1 left .. 1
//                right) puts it to one side, through the partition (a little
//                muffled); and his voice, if the browser has none to say his
//                words with: a mumble
//   underfoot    tile, inside: a hard little click
//
// The layer hears what it should from `source`, which index.js fills in
// every frame:
//   source.inside   0..1 how far in you are
//   source.near     0..1 how near the restroom's door you are, outside

import { defineSfx } from '../audio/sfx.js';
import { defineSurface } from '../audio/footsteps.js';
import { SILENT, envelope, filtered } from '../audio/kit.js';
import { rand } from '../core/geom.js';

const BUS = 'roadstops';
const HUM = 0.01; // the strip light, inside
const FAN = 0.05; // the fan in the ceiling
const DRIP_EVERY = [2.5, 7]; // s between drips of the tap
const THROUGH = 2200; // Hz: what's heard through a partition is cut above this

export function restroomSounds(source) {
  return {
    name: 'roadstops',

    build(s) {
      const ctx = s.ctx;
      const { dry, wet } = s.bus(BUS);
      const room = ctx.createGain();
      room.gain.value = SILENT;
      room.connect(dry);
      const send = ctx.createGain();
      send.gain.value = 0.25;
      room.connect(send).connect(wet);
      // the strip light: the mains hum and its buzz
      const hum = ctx.createGain();
      hum.gain.value = HUM;
      for (const [f, a, type] of [
        [120, 1, 'sine'],
        [240, 0.4, 'sine'],
        [360, 0.25, 'sawtooth'],
      ]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = a;
        o.connect(g).connect(hum);
        o.start();
      }
      hum.connect(room);
      // the fan: rushing air through a grille, and its motor
      const air = ctx.createBufferSource();
      air.buffer = s.pink;
      air.loop = true;
      air.start(0, Math.random() * 2);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const fan = ctx.createGain();
      fan.gain.value = FAN;
      air.connect(lp).connect(fan).connect(room);
      const motor = ctx.createOscillator();
      motor.type = 'triangle';
      motor.frequency.value = 58;
      const mg = ctx.createGain();
      mg.gain.value = 0.15;
      motor.connect(mg).connect(fan);
      motor.start();
      this.room = room;
      this.dripIn = 3;
    },

    update(s, t, dt = 1 / 60) {
      const heard = Math.max(source.inside, source.near * 0.3);
      this.room.gain.setTargetAtTime(Math.max(SILENT, heard), t, 0.3);
      if (source.inside < 0.5) return;
      this.dripIn -= dt;
      if (this.dripIn <= 0) {
        this.dripIn = rand(...DRIP_EVERY);
        s.sfx('restroom-drip');
      }
    },
  };
}

// ── What a sound is made from, through whatever comes after it ──────────────
// Like sfx.js's own noise() and tone(), but into `dest`: here, a panner and a
// muffle for what comes through the partition.
function chain(k) {
  const { ctx, opts } = k;
  let dest = k.out;
  if (opts.muffle) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = THROUGH;
    lp.connect(dest);
    k.nodes.push(lp);
    dest = lp;
  }
  if (opts.pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    p.connect(dest);
    k.nodes.push(p);
    dest = p;
  }
  const g = opts.gain ?? 1;
  const noise = (buf, at, dur, filters, peak, attack, decay, rate = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * rand(0.92, 1.08);
    const node = filtered(ctx, src, filters, k.nodes);
    const e = ctx.createGain();
    envelope(e.gain, at, attack, peak * g, decay);
    node.connect(e).connect(dest);
    k.nodes.push(e);
    src.start(at, rand(0, 2), dur);
    k.end = Math.max(k.end, at + dur + 0.3);
    return src;
  };
  const tone = (type, at, f0, f1, peak, attack, decay) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + attack + decay);
    const e = ctx.createGain();
    envelope(e.gain, at, attack, peak * g, decay);
    o.connect(e).connect(dest);
    o.start(at);
    o.stop(at + attack + decay + 0.05);
    k.nodes.push(e);
    k.end = Math.max(k.end, at + attack + decay + 0.3);
    return o;
  };
  // a gain held at `level` from `at` for `dur` s, shaped by hand (for what
  // swells and fades over a while), into dest
  const swell = (at, dur, level, attack = 0.05, release = 0.2) => {
    const e = ctx.createGain();
    e.gain.setValueAtTime(SILENT, at);
    e.gain.exponentialRampToValueAtTime(Math.max(SILENT * 2, level * g), at + attack);
    e.gain.setValueAtTime(Math.max(SILENT * 2, level * g), at + Math.max(attack, dur - release));
    e.gain.exponentialRampToValueAtTime(SILENT, at + dur);
    e.connect(dest);
    k.nodes.push(e);
    k.end = Math.max(k.end, at + dur + 0.3);
    return e;
  };
  return { noise, tone, swell, dest };
}

// A voice saying a vowel: a buzz at `pitch` through the formants of 'uh' (or
// whatever's given), for grunts, sighs and mumbles.
function voice(k, c, at, dur, pitch, { level = 0.3, formants = [[600, 6], [1040, 8], [2250, 10]], glide = 1, breath = 0.2, wobble = 0 } = {}) {
  const { ctx } = k;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(pitch, at);
  o.frequency.exponentialRampToValueAtTime(pitch * glide, at + dur);
  if (wobble) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rand(5, 7);
    const lg = ctx.createGain();
    lg.gain.value = pitch * wobble;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(at);
    lfo.stop(at + dur + 0.05);
    k.nodes.push(lg);
  }
  const e = c.swell(at, dur, level, Math.min(0.12, dur * 0.3), Math.min(0.3, dur * 0.4));
  for (const [f, q] of formants) {
    const b = ctx.createBiquadFilter();
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = q;
    o.connect(b).connect(e);
    k.nodes.push(b);
  }
  o.start(at);
  o.stop(at + dur + 0.05);
  // and the breath through it
  if (breath) c.noise(k.s.pink, at, dur, [['bandpass', formants[0][0] * 1.4, 1.2]], level * breath, Math.min(0.1, dur * 0.3), dur * 0.7);
}

// ── The doors ───────────────────────────────────────────────────────────────
// The restroom's: a heavy steel door, its closer hissing it shut, the clunk.
defineSfx('restroom-door', (k) => {
  const c = chain(k);
  const { s, t } = k;
  c.noise(s.brown, t, 0.4, [['lowpass', 400]], 0.5, 0.01, 0.25);
  c.noise(s.pink, t + 0.05, 0.9, [['bandpass', 1800, 1.5]], 0.06, 0.2, 0.6);
  c.tone('sine', t + 0.9, 110, 70, 0.35, 0.003, 0.18);
  c.noise(s.white, t + 0.9, 0.08, [['bandpass', 900, 2]], 0.4, 0.002, 0.06);
});
// A stall's door: a rattle of its hinges, and the bang of it against its stop.
defineSfx('stall-door', (k) => {
  const c = chain(k);
  const { s, t } = k;
  for (let i = 0; i < 3; i++) c.noise(s.white, t + i * 0.04, 0.05, [['bandpass', rand(1800, 2600), 4]], 0.12, 0.002, 0.03);
  c.tone('triangle', t + 0.18, 240, 180, 0.25, 0.002, 0.12);
  c.noise(s.pink, t + 0.18, 0.2, [['bandpass', 700, 2]], 0.35, 0.002, 0.1);
});
// ...and its latch: a slide and a clack.
defineSfx('stall-latch', (k) => {
  const c = chain(k);
  const { s, t } = k;
  c.noise(s.white, t, 0.12, [['bandpass', 3200, 3]], 0.12, 0.02, 0.08);
  c.tone('square', t + 0.12, 1400, 900, 0.06, 0.001, 0.04);
  c.noise(s.white, t + 0.12, 0.04, [['highpass', 2500]], 0.25, 0.001, 0.025);
});
// Sitting down: a belt buckle, jeans, the seat taking your weight.
defineSfx('toilet-sit', (k) => {
  const c = chain(k);
  const { s, t } = k;
  for (let i = 0; i < 4; i++) c.tone('triangle', t + i * 0.05 + rand(0, 0.02), rand(2600, 3400), 2200, 0.05, 0.001, 0.05);
  c.noise(s.pink, t + 0.15, 0.6, [['bandpass', 1200, 0.8]], 0.12, 0.08, 0.4);
  c.noise(s.brown, t + 0.75, 0.2, [['lowpass', 300]], 0.4, 0.004, 0.12);
  c.tone('sine', t + 0.75, 160, 120, 0.15, 0.002, 0.1);
});

// ── The business ────────────────────────────────────────────────────────────
// A strain: a grunt through closed lips, as long as it's held (opts.length, s).
defineSfx('restroom-strain', (k) => {
  const c = chain(k);
  const { t, opts } = k;
  const len = Math.max(0.3, Math.min(6, opts.length ?? 1));
  const pitch = opts.pitch ?? 105;
  voice(k, c, t, len, pitch, { level: 0.22, formants: [[350, 5], [900, 7], [2400, 8]], glide: 1.35, breath: 0.35, wobble: 0.03 });
});
// A fart. size 0..1: from a short squeak to a long ripping rumble; opts.wet
// adds the crackle. Its buzz is a pulse train whose rate wanders, through
// the body (a low resonance), flapping open and shut (amplitude).
defineSfx('restroom-fart', (k) => {
  const c = chain(k);
  const { s, ctx, t, opts } = k;
  const size = Math.max(0, Math.min(1, opts.size ?? 0.5));
  const len = 0.18 + size * size * 2.2 + rand(0, 0.15);
  const f0 = 220 - size * 150 + rand(-15, 15);
  const o = ctx.createOscillator();
  o.type = 'square';
  // the wander: up and down as it goes, and down at the end
  o.frequency.setValueAtTime(f0 * rand(0.9, 1.15), t);
  const steps = Math.ceil(len / 0.09);
  for (let i = 1; i <= steps; i++) o.frequency.linearRampToValueAtTime(f0 * rand(0.75, 1.3) * (1 - 0.35 * (i / steps)), t + (len * i) / steps);
  // the flapping
  const flap = ctx.createOscillator();
  flap.type = 'sine';
  flap.frequency.setValueAtTime(rand(14, 22) + size * 8, t);
  flap.frequency.linearRampToValueAtTime(rand(8, 12), t + len);
  const fg = ctx.createGain();
  fg.gain.value = 0.5;
  const am = ctx.createGain();
  am.gain.value = 0.5;
  flap.connect(fg).connect(am.gain);
  const body = ctx.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = 380 + size * 240;
  body.Q.value = 4;
  const res = ctx.createBiquadFilter();
  res.type = 'peaking';
  res.frequency.value = 130 + rand(-20, 30);
  res.gain.value = 9;
  const e = c.swell(t, len, 0.5 + size * 0.4, 0.02, Math.min(0.25, len * 0.35));
  o.connect(am).connect(body).connect(res).connect(e);
  o.start(t);
  flap.start(t);
  o.stop(t + len + 0.05);
  flap.stop(t + len + 0.05);
  k.nodes.push(fg, am, body, res);
  // the air itself, sputtering
  c.noise(s.pink, t, len, [['bandpass', 500 + size * 300, 1.5]], 0.12 + size * 0.1, 0.02, len * 0.8);
  if (opts.wet || size > 0.8) for (let i = 0; i < 6 + size * 10; i++) c.noise(s.white, t + rand(0, len), 0.03, [['bandpass', rand(900, 2600), 3]], rand(0.05, 0.16), 0.001, 0.02);
  // and the bowl ringing with it, a little
  c.tone('sine', t, 95, 80, 0.08 * size, 0.05, len);
  k.end = Math.max(k.end, t + len + 0.4);
});
// A plop: something dropping into the water. size 0..1. The bubble's sharp
// rising blip, the thunk of the water closing, droplets.
defineSfx('toilet-plop', (k) => {
  const c = chain(k);
  const { s, t, opts } = k;
  const size = Math.max(0, Math.min(1, opts.size ?? 0.5));
  const f = 520 - size * 220 + rand(-40, 40);
  // a bubble rings upward as it closes
  c.tone('sine', t, f, f * 2.4, 0.5, 0.002, 0.06 + size * 0.05);
  c.tone('sine', t + 0.01, 140 - size * 50, 70, 0.4 + size * 0.3, 0.002, 0.12);
  c.noise(s.white, t, 0.12, [['bandpass', 1600, 1.2]], 0.15 + size * 0.15, 0.001, 0.05);
  for (let i = 0; i < 3 + size * 4; i++) c.tone('sine', t + 0.05 + rand(0, 0.25), rand(1200, 2600), rand(2600, 4200), rand(0.03, 0.08), 0.001, 0.03);
});
// A splash: a big one going in, water slapping up.
defineSfx('toilet-splash', (k) => {
  const c = chain(k);
  const { s, t } = k;
  c.tone('sine', t, 110, 55, 0.7, 0.002, 0.22);
  c.noise(s.pink, t, 0.5, [['bandpass', 900, 0.8]], 0.5, 0.003, 0.3);
  c.noise(s.white, t + 0.03, 0.4, [['highpass', 2500]], 0.18, 0.01, 0.25);
  for (let i = 0; i < 9; i++) c.tone('sine', t + 0.08 + rand(0, 0.4), rand(900, 2400), rand(2400, 4000), rand(0.03, 0.1), 0.001, 0.04);
});
// Relief: a long breath out, and a satisfied 'ahh'.
defineSfx('restroom-sigh', (k) => {
  const c = chain(k);
  const { s, t, opts } = k;
  const pitch = opts.pitch ?? 120;
  c.noise(s.pink, t, 1.2, [['bandpass', 1100, 0.9]], 0.18, 0.15, 0.9);
  voice(k, c, t + 0.25, 1.1, pitch, { level: 0.14, formants: [[750, 6], [1200, 8], [2600, 10]], glide: 0.7, breath: 0.6 });
});
// The paper: the roll spinning on its spindle in its box, and a sheet torn off.
defineSfx('toilet-paper', (k) => {
  const c = chain(k);
  const { s, t } = k;
  for (let i = 0; i < 14; i++) c.noise(s.white, t + i * 0.035, 0.02, [['bandpass', 1400 + i * 30, 5]], 0.05 + 0.02 * Math.sin(i), 0.001, 0.015);
  c.noise(s.white, t + 0.55, 0.18, [['bandpass', 3600, 1.2]], 0.28, 0.01, 0.12);
  c.noise(s.pink, t + 0.75, 0.5, [['bandpass', 2400, 0.8]], 0.08, 0.05, 0.35);
});
// The flush: a commercial valve. The roar of the water (opening up, then
// closing down as it empties), the bowl's gurgle and the last of it sucked
// away, then the hiss of it filling back up.
defineSfx('toilet-flush', (k) => {
  const c = chain(k);
  const { s, ctx, t } = k;
  c.tone('square', t, 900, 700, 0.05, 0.001, 0.03); // the handle
  const roar = ctx.createBufferSource();
  roar.buffer = s.white;
  roar.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(500, t + 0.05);
  lp.frequency.linearRampToValueAtTime(3800, t + 0.5);
  lp.frequency.linearRampToValueAtTime(1600, t + 3);
  lp.frequency.linearRampToValueAtTime(500, t + 4.4);
  const e = c.swell(t + 0.05, 4.4, 0.5, 0.25, 1.4);
  roar.connect(lp).connect(e);
  roar.start(t + 0.05, rand(0, 1));
  roar.stop(t + 4.6);
  k.nodes.push(lp);
  c.noise(s.brown, t + 0.05, 4, [['lowpass', 220]], 0.6, 0.2, 3.2);
  // the gurgle: bubbles, thicker toward the end
  for (let i = 0; i < 26; i++) {
    const at = t + 1.2 + Math.pow(Math.random(), 0.6) * 3.2;
    const f = rand(160, 420);
    c.tone('sine', at, f, f * rand(1.6, 2.6), rand(0.08, 0.2), 0.003, rand(0.04, 0.09));
  }
  // the last of it, sucked down
  c.noise(s.pink, t + 3.9, 0.7, [['bandpass', 380, 2]], 0.35, 0.05, 0.55);
  // and the refill hissing
  c.noise(s.white, t + 4.4, 3, [['bandpass', 5200, 2]], 0.05, 0.3, 2.4);
});
// The tap: water running into the basin for a while (opts.length, s).
defineSfx('restroom-tap', (k) => {
  const c = chain(k);
  const { s, ctx, t, opts } = k;
  const len = opts.length ?? 3;
  const src = ctx.createBufferSource();
  src.buffer = s.white;
  src.loop = true;
  const b = ctx.createBiquadFilter();
  b.type = 'bandpass';
  b.frequency.value = 2200;
  b.Q.value = 0.7;
  const e = c.swell(t, len, 0.16, 0.08, 0.3);
  src.connect(b).connect(e);
  src.start(t, rand(0, 1));
  src.stop(t + len + 0.1);
  k.nodes.push(b);
  for (let i = 0; i < len * 6; i++) c.tone('sine', t + rand(0, len), rand(700, 1500), rand(1500, 2600), 0.03, 0.001, 0.03);
  c.tone('square', t + len - 0.05, 1200, 900, 0.04, 0.001, 0.03);
});
// The hand dryer: a jet engine on the wall, for as long as it runs.
defineSfx('hand-dryer', (k) => {
  const c = chain(k);
  const { s, ctx, t, opts } = k;
  const len = opts.length ?? 5;
  const src = ctx.createBufferSource();
  src.buffer = s.pink;
  src.loop = true;
  const b = ctx.createBiquadFilter();
  b.type = 'bandpass';
  b.frequency.setValueAtTime(600, t);
  b.frequency.linearRampToValueAtTime(1500, t + 0.6);
  b.Q.value = 0.6;
  const e = c.swell(t, len, 0.55, 0.5, 0.8);
  src.connect(b).connect(e);
  src.start(t, rand(0, 1));
  src.stop(t + len + 0.1);
  k.nodes.push(b);
  const motor = ctx.createOscillator();
  motor.type = 'sawtooth';
  motor.frequency.setValueAtTime(90, t);
  motor.frequency.exponentialRampToValueAtTime(330, t + 0.7);
  motor.frequency.setValueAtTime(330, t + len - 0.6);
  motor.frequency.exponentialRampToValueAtTime(80, t + len);
  const ml = ctx.createBiquadFilter();
  ml.type = 'lowpass';
  ml.frequency.value = 900;
  const me = c.swell(t, len, 0.06, 0.3, 0.6);
  motor.connect(ml).connect(me);
  motor.start(t);
  motor.stop(t + len + 0.05);
  k.nodes.push(ml);
});
// A drip from the tap into the basin.
defineSfx('restroom-drip', (k) => {
  const c = chain(k);
  const { t } = k;
  const f = rand(900, 1400);
  c.tone('sine', t, f, f * 1.8, 0.05, 0.001, 0.05);
});
// Someone mumbling through a partition: syllables of a voice with no words
// in it (his, where the browser has no voice to say them with). opts.length.
defineSfx('stall-mumble', (k) => {
  const c = chain(k);
  const { t, opts } = k;
  const len = opts.length ?? 2;
  const pitch = opts.pitch ?? 115;
  const vowels = [
    [[700, 6], [1100, 8], [2500, 10]],
    [[400, 6], [2000, 8], [2600, 10]],
    [[500, 6], [900, 8], [2400, 10]],
    [[300, 6], [800, 8], [2300, 10]],
  ];
  let at = t;
  while (at < t + len) {
    const d = rand(0.09, 0.22);
    voice(k, c, at, d, pitch * rand(0.9, 1.15), { level: 0.25, formants: vowels[Math.floor(Math.random() * vowels.length)], glide: rand(0.9, 1.1), breath: 0.15 });
    at += d + rand(0.02, 0.09);
    if (Math.random() < 0.12) at += rand(0.15, 0.3);
  }
});
// His grunt, and whatever else comes through the partition, is one of the
// above with opts.pan and opts.muffle.

// ── Underfoot ───────────────────────────────────────────────────────────────
defineSurface('tile', {
  thump: 0.6,
  step({ s, t, sharp, noise }) {
    noise(s.white, t, 0.06, [['bandpass', 2600, 1.4]], 0.5 * sharp, 0.001, 0.03);
    noise(s.pink, t, 0.08, [['bandpass', 900, 1.2]], 0.3 * sharp, 0.002, 0.05);
  },
});
