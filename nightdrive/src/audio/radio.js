// The radio: three stations out of nowhere at three in the morning, all of
// them made up and played here, note by note, plus the static between them.
//
//   KNTE 88.1 FM    slow pads and a few soft piano notes, in D minor
//   WRDL 1030 AM    a lonely waltz on a slide guitar, as thin as AM is
//   KNGT 102.7 FM   a synth arpeggio over a drum machine: night-drive music
//
// A station is always on the air: tune in and you hear it where it has got
// to (its bars are counted from the clock), each bar's notes drawn from the
// station's own seed, so a bar sounds the same whenever it comes round.
// Notes are scheduled a little ahead on the audio clock.
import { noiseBuffer, impulse, softClip, mtof, tone, epiano, pad, kick, snare, hat, loop } from './voices.js';
import { rng } from '../route/noise.js';

const AHEAD = 0.6;   // s of notes scheduled ahead

const knte = {
  text: 'FM  88.1',
  band: 'FM',
  bar: (4 * 60) / 64,
  // Dm9, Bbmaj9, Fmaj7, Cadd9: two bars each.
  chords: [[50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [41, 48, 55, 57, 64], [48, 55, 59, 62, 64]],
  scale: [62, 64, 65, 67, 69, 72, 74, 76, 77],
  play(ctx, out, t, i, noise) {
    const chord = this.chords[Math.floor(i / 2) % this.chords.length];
    const r = rng(88, i);
    if (i % 2 === 0) {
      pad(ctx, out, t, chord.slice(1), this.bar * 2, 0.018, 1100);
      tone(ctx, out, t, { freq: mtof(chord[0] - 12), type: 'sine', len: this.bar * 1.8, attack: 0.8, release: 1.5, gain: 0.09 });
    }
    const beat = this.bar / 4;
    const notes = 1 + Math.floor(r() * 3);
    for (let n = 0; n < notes; n++) {
      const at = t + Math.floor(r() * 8) * beat / 2;
      epiano(ctx, out, at, this.scale[Math.floor(r() * this.scale.length)], 0.07 + r() * 0.04, 2.2);
    }
    void noise;
  },
};

const wrdl = {
  text: 'AM 1030',
  band: 'AM',
  bar: (3 * 60) / 84,
  // A waltz in G, sixteen bars round.
  form: ['G', 'G', 'C', 'G', 'G', 'Em', 'A7', 'D7', 'G', 'G7', 'C', 'Cm', 'G', 'D7', 'G', 'G'],
  chord: {
    G: [43, 55, 59, 62], C: [48, 55, 60, 64], Em: [40, 55, 59, 64], A7: [45, 57, 61, 67], D7: [38, 54, 57, 60],
    G7: [43, 53, 59, 62], Cm: [48, 55, 60, 63],
  },
  last: 67,
  play(ctx, out, t, i, noise) {
    const name = this.form[i % this.form.length];
    const [root, ...upper] = this.chord[name];
    const beat = this.bar / 3;
    const r = rng(1030, i);
    // Oom-pah-pah: the bass on one, the chord on two and three.
    tone(ctx, out, t, { freq: mtof(root), type: 'triangle', len: beat * 0.6, attack: 0.01, release: 0.25, gain: 0.22 });
    for (const b of [1, 2]) for (const m of upper) tone(ctx, out, t + b * beat, { freq: mtof(m), type: 'triangle', len: 0.05, attack: 0.005, release: 0.18, gain: 0.035 });
    // The slide guitar: chord tones held, gliding from the last note.
    const pool = upper.map((m) => m + 12).concat(upper.map((m) => m + 24)).filter((m) => m >= 64 && m <= 81);
    const holds = r() < 0.5 ? [[0, 2], [2, 1]] : [[0, 3]];
    for (const [at, len] of holds) {
      const m = pool[Math.floor(r() * pool.length)] ?? 67;
      tone(ctx, out, t + at * beat, { freq: mtof(this.last), to: mtof(m), type: 'triangle', len: len * beat * 0.9, attack: 0.04, release: 0.5, gain: 0.07, vibrato: 18, vibratoRate: 5.2 });
      this.last = m;
    }
    void noise;
  },
};

const kngt = {
  text: 'FM 102.7',
  band: 'FM',
  bar: (4 * 60) / 92,
  // Am, F, C, G.
  chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
  play(ctx, out, t, i, noise) {
    const chord = this.chords[i % 4];
    const s16 = this.bar / 16;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400 + 900 * Math.sin(i * 0.7);
    lp.Q.value = 3;
    lp.connect(out);
    const arp = [0, 1, 2, 1, 0, 1, 2, 3];
    for (let k = 0; k < 16; k++) {
      const step = arp[k % arp.length];
      const m = chord[step % 3] + 12 * (1 + Math.floor(step / 3));
      tone(ctx, lp, t + k * s16, { freq: mtof(m), type: 'square', len: 0.02, attack: 0.003, release: 0.14, gain: 0.03 });
    }
    for (let k = 0; k < 8; k++) tone(ctx, out, t + k * 2 * s16, { freq: mtof(chord[0] - 24), type: 'sawtooth', len: s16 * 1.4, attack: 0.005, release: 0.08, gain: 0.05 });
    pad(ctx, out, t, chord.map((m) => m + 12), this.bar, 0.008, 1800);
    for (const b of [0, 8]) kick(ctx, out, t + b * s16, 0.32);
    for (const b of [4, 12]) snare(ctx, noise, out, t + b * s16, 0.12);
    for (let k = 2; k < 16; k += 4) hat(ctx, noise, out, t + k * s16, 0.03);
  },
};

export const STATIONS = [knte, wrdl, kngt];

export function createRadio(ctx, master) {
  const noise = noiseBuffer(ctx, 3);
  // The car's speakers: no deep bass, no air on top; AM thinner still.
  const out = ctx.createGain();
  out.gain.value = 0;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 90;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 7500;
  const clip = softClip(ctx, 1.4);
  out.connect(hp).connect(lp).connect(clip).connect(master);
  // A little room for the music.
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 2.6, 2.8);
  const wet = ctx.createGain();
  wet.gain.value = 0.25;
  const music = ctx.createGain();
  music.connect(out);
  music.connect(verb).connect(wet).connect(out);
  // Static: between stations loud, under AM always a little.
  const hiss = loop(ctx, noise);
  const hissBand = ctx.createBiquadFilter();
  hissBand.type = 'bandpass';
  hissBand.frequency.value = 2200;
  hissBand.Q.value = 0.5;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0;
  hiss.connect(hissBand).connect(hissGain).connect(out);

  let on = -1;         // which station, or -1 for off
  let nextT = 0;
  let nextBar = 0;
  const buses = [];
  const radio = {
    text: '',
    get station() { return on; },
    tune(i) {
      on = i;
      const now = ctx.currentTime;
      // What the last station had scheduled stops.
      for (const bus of buses.splice(0)) bus.gain.setTargetAtTime(0, now, 0.02);
      if (i < 0) {
        out.gain.setTargetAtTime(0, now, 0.05);
        radio.text = '';
        return;
      }
      const st = STATIONS[i];
      radio.text = st.text;
      out.gain.setTargetAtTime(st.band === 'AM' ? 0.75 : 0.6, now, 0.05);
      lp.frequency.setValueAtTime(st.band === 'AM' ? 3200 : 7500, now);
      hp.frequency.setValueAtTime(st.band === 'AM' ? 280 : 90, now);
      // A moment of static while it tunes, the station coming up through it.
      hissGain.gain.cancelScheduledValues(now);
      hissGain.gain.setValueAtTime(0.35, now);
      hissGain.gain.setTargetAtTime(st.band === 'AM' ? 0.035 : 0.0, now + 0.35, 0.15);
      music.gain.cancelScheduledValues(now);
      music.gain.setValueAtTime(0, now);
      music.gain.linearRampToValueAtTime(1, now + 0.7);
      nextBar = Math.ceil(now / st.bar);
      nextT = nextBar * st.bar;
    },
    next() { radio.tune(on + 1 >= STATIONS.length ? -1 : on + 1); },
    off() { radio.tune(-1); },
    update() {
      if (on < 0) return;
      const st = STATIONS[on];
      while (nextT < ctx.currentTime + AHEAD) {
        // (each bar's voices go through a gain of their own, so a retune can cut them)
        const bus = ctx.createGain();
        bus.connect(music);
        st.play(ctx, bus, Math.max(nextT, ctx.currentTime + 0.02), nextBar, noise);
        buses.push(bus);
        if (buses.length > 8) buses.shift();
        nextBar++;
        nextT += st.bar;
      }
    },
  };
  return radio;
}
