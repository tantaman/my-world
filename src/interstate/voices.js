// Small pieces of sound the rest is built from: noise of a few colours,
// a reverb's impulse, a soft clipper, and one-shot voices (a thump, a click,
// a plucked or struck note, a drum) scheduled at a time on the context's
// clock. Nothing here knows about the car.

export function noiseBuffer(ctx, seconds = 4, colour = 'white') {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (colour === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      } else if (colour === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w * 0.5;
    }
  }
  return buf;
}

export function loop(ctx, buffer, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.loop = true;
  s.playbackRate.value = rate;
  // Start somewhere random in it, so two loops of one buffer do not line up.
  s.start(0, Math.random() * buffer.duration);
  return s;
}

// A room's tail: noise falling away over `seconds`.
export function impulse(ctx, seconds = 2.4, decay = 2.6) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay;
  }
  return buf;
}

export function softClip(ctx, amount = 2) {
  const ws = ctx.createWaveShaper();
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  ws.curve = c;
  return ws;
}

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// A gain that rises over `a`, holds, and falls over `r`, from time t for `len`.
function envelope(ctx, t, len, a, r, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, len));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, len) + r);
  return g;
}

// A short filtered burst of noise: a thump (low), a click (high), a drop.
export function burst(ctx, noise, out, t, { freq = 120, q = 0.8, type = 'lowpass', len = 0.08, gain = 0.5, attack = 0.003 }) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = envelope(ctx, t, 0, attack, len, gain);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * (noise.duration - 1));
  s.stop(t + len + attack + 0.05);
}

// A tone with an envelope: osc type or a PeriodicWave, frequency (or a glide
// from one to another), vibrato.
export function tone(ctx, out, t, { freq, to = null, type = 'sine', wave = null, len = 0.3, attack = 0.01, release = 0.3, gain = 0.2, vibrato = 0, vibratoRate = 5.5, detune = 0 }) {
  const o = ctx.createOscillator();
  if (wave) o.setPeriodicWave(wave);
  else o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + Math.min(len, 0.25));
  o.detune.value = detune;
  if (vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = vibratoRate;
    depth.gain.value = vibrato;
    lfo.connect(depth).connect(o.detune);
    lfo.start(t);
    lfo.stop(t + len + release + 0.1);
  }
  const g = envelope(ctx, t, len, attack, release, gain);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len + release + 0.1);
  return o;
}

// An electric piano's note: a sine and its octave, struck and dying away.
export function epiano(ctx, out, t, midi, gain = 0.12, len = 1.6) {
  const f = mtof(midi);
  tone(ctx, out, t, { freq: f, len: 0.02, attack: 0.004, release: len, gain });
  tone(ctx, out, t, { freq: f * 2, len: 0.01, attack: 0.002, release: len * 0.35, gain: gain * 0.35 });
  tone(ctx, out, t, { freq: f * 3.01, len: 0.005, attack: 0.001, release: 0.12, gain: gain * 0.25 });
}

// A pad chord: detuned saws through a slow low-pass, swelling in and out.
export function pad(ctx, out, t, notes, len, gain = 0.03, cutoff = 900) {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(cutoff * 0.5, t);
  f.frequency.linearRampToValueAtTime(cutoff, t + len * 0.5);
  f.frequency.linearRampToValueAtTime(cutoff * 0.6, t + len);
  f.Q.value = 0.4;
  f.connect(out);
  for (const m of notes) {
    for (const d of [-7, 7]) tone(ctx, f, t, { freq: mtof(m), type: 'sawtooth', len, attack: len * 0.3, release: len * 0.5, gain, detune: d });
  }
}

export function kick(ctx, out, t, gain = 0.5) {
  tone(ctx, out, t, { freq: 140, to: 42, len: 0.02, attack: 0.002, release: 0.35, gain });
}

export function snare(ctx, noise, out, t, gain = 0.25) {
  burst(ctx, noise, out, t, { freq: 1800, q: 0.7, type: 'bandpass', len: 0.18, gain });
  tone(ctx, out, t, { freq: 190, to: 150, len: 0.01, attack: 0.001, release: 0.1, gain: gain * 0.5 });
}

export function hat(ctx, noise, out, t, gain = 0.06) {
  burst(ctx, noise, out, t, { freq: 8000, q: 1, type: 'highpass', len: 0.04, gain });
}
