// The interstate's sound, all of it made here (on the game's own audio
// context, out through a bus of its mix, so its volume and its being off
// are the game's), driven each frame by the car:
//
//   the engine: a V8 loafing in top gear, a periodic wave on the firing
//     order's harmonics (the eighth of the cam's turn strongest, the uneven
//     fourth giving the burble), opening up with the throttle;
//   the tyres: a roar rising with speed; the thump of each joint on
//     concrete, now and then a seam on asphalt; the rumble strip's buzz
//     (its grooves at speed over their spacing); grass and gravel;
//   the wind round the pillars, rising steeply with speed;
//   rain on the roof and glass, drops ticking; the wipers' motor and thunk;
//   the turn signal's relay; the other traffic going by, panned to its side;
//   and the radio (audio/radio.js).
//
// What is outside the car comes through the cabin: muffled above a few kHz.
import { noiseBuffer, loop, burst, tone } from './voices.js';
import { createRadio } from './radio.js';
import { concrete } from './places.js';
import { PERIOD as S_PERIOD } from '../render/glsl.js';

export const MIX = {
  master: 0.8,
  engine: 0.16,
  tyres: 0.2,
  wind: 0.14,
  rain: 0.1,
  traffic: 0.5,
  joint: S_PERIOD / 896,    // m between the concrete's joints (as the ground draws them)
};

// The V8's cycle (one turn of the cam) and its harmonics' weights.
const ENGINE_PARTIALS = { 1: 0.06, 2: 0.16, 3: 0.04, 4: 0.5, 5: 0.05, 6: 0.12, 8: 1.0, 10: 0.08, 12: 0.24, 16: 0.32, 20: 0.06, 24: 0.1, 32: 0.05 };

// ctx: the game's audio context; out: where it all goes (a bus of the game's mix).
/** @param {{ seed: number, vehicles?: () => any[], ctx: AudioContext, out: AudioNode }} o */
export function createMix({ seed, vehicles = () => [], ctx, out }) {
  const master = ctx.createGain();
  master.gain.value = MIX.master;
  master.connect(out);
  // Outside sounds through the body and glass.
  const cabin = ctx.createBiquadFilter();
  cabin.type = 'lowpass';
  cabin.frequency.value = 2600;
  cabin.Q.value = 0.5;
  cabin.connect(master);

  const white = noiseBuffer(ctx, 4, 'white');
  const pink = noiseBuffer(ctx, 4, 'pink');
  const brown = noiseBuffer(ctx, 4, 'brown');

  // The engine.
  const real = new Float32Array(33);
  const imag = new Float32Array(33);
  for (const [k, a] of Object.entries(ENGINE_PARTIALS)) imag[k] = a;
  const wave = ctx.createPeriodicWave(real, imag);
  const engineLp = ctx.createBiquadFilter();
  engineLp.type = 'lowpass';
  engineLp.Q.value = 0.7;
  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineLp.connect(engineGain).connect(master);
  const cyl = [0, 6].map((det) => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.detune.value = det;
    o.connect(engineLp);
    o.start();
    return o;
  });
  // A little roughness in it: noise shaped at the firing rate.
  const rough = loop(ctx, brown);
  const roughLp = ctx.createBiquadFilter();
  roughLp.type = 'lowpass';
  roughLp.frequency.value = 220;
  const roughGain = ctx.createGain();
  roughGain.gain.value = 0.0;
  rough.connect(roughLp).connect(roughGain).connect(engineLp);

  // The tyres: a roar, a low rumble, and on a wet road the hiss of spray.
  const chain = (buffer, type, freq, q, out = cabin) => {
    const s = loop(ctx, buffer);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(g).connect(out);
    return { source: s, filter: f, gain: g };
  };
  const roar = chain(pink, 'bandpass', 500, 0.6);
  const rumble = chain(brown, 'lowpass', 140, 0.7, master);
  const spray = chain(white, 'highpass', 2500, 0.5);
  const wind = chain(pink, 'bandpass', 900, 0.4);
  const rain = chain(white, 'bandpass', 3200, 0.3, master);
  // The rumble strip: a buzz at its grooves' rate.
  const strip = ctx.createOscillator();
  strip.type = 'sawtooth';
  const stripLp = ctx.createBiquadFilter();
  stripLp.type = 'lowpass';
  stripLp.frequency.value = 500;
  const stripGain = ctx.createGain();
  stripGain.gain.value = 0;
  strip.connect(stripLp).connect(stripGain).connect(master);
  strip.start();

  // The other traffic: a few voices, given to the nearest vehicles.
  const passers = Array.from({ length: 3 }, () => {
    const s = loop(ctx, pink);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 650;
    f.Q.value = 0.5;
    const pan = ctx.createStereoPanner();
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(pan).connect(g).connect(cabin);
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 48;
    const humLp = ctx.createBiquadFilter();
    humLp.type = 'lowpass';
    humLp.frequency.value = 180;
    const humGain = ctx.createGain();
    humGain.gain.value = 0;
    hum.connect(humLp).connect(humGain).connect(pan);
    hum.start();
    return { s, f, pan, g, humGain };
  });

  const radio = createRadio(ctx, master);

  let muted = false;
  let lastJoint = null;
  let nextSeam = 40;
  let nextDrop = 0;
  let blinkWas = false;
  let sweepT = 1.15;
  const set = (param, v, k = 0.08) => param.setTargetAtTime(v, ctx.currentTime, k);

  return {
    ctx,
    radio,
    toggle() {
      muted = !muted;
      set(master.gain, muted ? 0 : MIX.master, 0.05);
    },
    // Fade it all out, and stop what loops (leaving the interstate).
    close() {
      set(master.gain, 0, 0.15);
      radio.off();
      setTimeout(() => master.disconnect(), 800);
    },
    // A sweep of the wipers begins: the motor, a thunk at each end, the blade's squeak.
    wiper() {
      const t = ctx.currentTime + 0.01;
      tone(ctx, cabin, t, { freq: 92, type: 'sawtooth', len: sweepT, attack: 0.05, release: 0.1, gain: 0.012 });
      burst(ctx, brown, master, t, { freq: 160, len: 0.06, gain: 0.25 });
      burst(ctx, brown, master, t + sweepT / 2, { freq: 160, len: 0.05, gain: 0.18 });
      burst(ctx, brown, master, t + sweepT, { freq: 140, len: 0.07, gain: 0.25 });
      burst(ctx, white, cabin, t + sweepT * 0.25, { freq: 1300, q: 3, type: 'bandpass', len: 0.12, gain: 0.025 });
    },
    update(dt, car, { blink = false, rain: raining = 0, wipers = 'off', wet = 0 } = {}) {
      const now = ctx.currentTime;
      const v = Math.abs(car.v);
      const speed = v / 30;
      sweepT = wipers === 'fast' ? 0.78 : 1.15;

      // Engine.
      const f0 = car.rpm / 120;
      for (const o of cyl) set(o.frequency, f0, 0.05);
      set(engineLp.frequency, 260 + 1100 * car.throttle + car.rpm * 0.12);
      set(engineGain.gain, MIX.engine * (0.45 + 0.75 * car.throttle) * Math.min(1.4, 0.5 + car.rpm / 3000));
      set(roughGain.gain, 0.4 + car.throttle * 0.6);

      // Tyres and wind.
      const surface = car.surface;
      const coarse = surface === 'grass' ? 2.2 : surface === 'shoulder' ? 1.25 : 1;
      set(roar.gain.gain, MIX.tyres * Math.min(1.3, speed ** 1.5) * coarse);
      set(roar.filter.frequency, 280 + v * 14);
      set(rumble.gain.gain, MIX.tyres * 0.9 * Math.min(1.2, speed) * coarse);
      set(spray.gain.gain, MIX.tyres * 0.5 * wet * Math.min(1.2, speed ** 1.3));
      set(wind.gain.gain, MIX.wind * Math.min(1.6, speed ** 2.5) * (0.85 + 0.15 * Math.sin(now * 0.7) * Math.sin(now * 0.23)));
      set(wind.filter.frequency, 700 + v * 16);
      set(rain.gain.gain, MIX.rain * raining);
      // The rumble strip.
      const onStrip = surface === 'rumble' && v > 3;
      set(strip.frequency, Math.max(20, v / 0.3), 0.02);
      set(stripGain.gain, onStrip ? 0.11 : 0, 0.03);
      // Joints in concrete, seams in asphalt: a thump as each wheel crosses.
      const conc = concrete(seed, car.s) > 0.5;
      if (conc && v > 2) {
        const j = Math.floor(car.s / MIX.joint);
        if (lastJoint !== null && j !== lastJoint) {
          burst(ctx, brown, master, now + 0.005, { freq: 110, len: 0.05, gain: 0.22 * Math.min(1, speed) });
          burst(ctx, brown, master, now + 0.005 + 2.9 / Math.max(v, 1), { freq: 100, len: 0.05, gain: 0.16 * Math.min(1, speed) });
        }
        lastJoint = j;
      } else if (car.s > nextSeam && v > 2) {
        burst(ctx, brown, master, now + 0.005, { freq: 95, len: 0.06, gain: 0.12 * Math.min(1, speed) });
        nextSeam = car.s + 60 + Math.random() * 260;
      }
      // Rain: drops on the roof.
      if (raining > 0) {
        nextDrop -= dt;
        while (nextDrop < 0) {
          burst(ctx, white, master, now + Math.random() * 0.05, { freq: 1800 + Math.random() * 2500, q: 2, type: 'bandpass', len: 0.02, gain: 0.03 * raining * Math.random() });
          nextDrop += 1 / (28 * raining);
        }
      }
      // The turn signal's relay.
      if (blink !== blinkWas) {
        tone(ctx, master, now + 0.005, { freq: blink ? 2400 : 1700, type: 'square', len: 0.004, attack: 0.001, release: 0.02, gain: 0.05 });
        blinkWas = blink;
      }

      // Traffic going by: the nearest few, by distance, panned to their side.
      const near = vehicles().map((o) => {
        const ds = o.s - car.s;
        const dd = o.d - car.d;
        return { o, ds, dd, dist: Math.hypot(ds, dd) };
      }).filter((x) => x.dist < 260).sort((a, b) => a.dist - b.dist);
      passers.forEach((p, i) => {
        const x = near[i];
        if (!x) { set(p.g.gain, 0, 0.2); set(p.humGain.gain, 0); return; }
        const loud = MIX.traffic * (x.o.v / 30) / (1 + (x.dist / 9) ** 2);
        set(p.g.gain, loud, 0.05);
        set(p.pan.pan, Math.max(-1, Math.min(1, x.dd / Math.max(6, x.dist))), 0.05);
        // Closing makes it higher (a little Doppler on the roar).
        const closing = -Math.sign(x.ds) * (x.o.v * x.o.dir - car.v);
        set(p.f.frequency, 650 * (1 + closing / 340) * (x.o.kind === 'truck' ? 0.7 : 1), 0.05);
        set(p.humGain.gain, x.o.kind === 'truck' ? loud * 0.8 : 0, 0.05);
      });

      radio.update();
    },
  };
}
