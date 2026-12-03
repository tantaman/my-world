import type { CompiledSound } from '../ir/being-ir.ts';

/**
 * Lightweight zero-asset procedural WebAudio synthesizer for `defsound` blueprints.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Deterministic white noise buffer
    let s = 0x12345678;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      data[i] = ((s >>> 8) / 8388608) - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  play(sound: CompiledSound, pitch = 1.0, masterGain = 1.0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = sound.duration;

    for (const layer of sound.layers) {
      const gainNode = ctx.createGain();
      const peak = Math.max(0.001, layer.gain * masterGain * 0.25);
      const a = Math.min(dur * 0.5, layer.env.a);
      const d = Math.min(dur - a, layer.env.d);
      const sustain = Math.max(0.0001, peak * layer.env.s);

      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(peak, now + a);
      gainNode.gain.exponentialRampToValueAtTime(sustain, now + a + Math.max(0.01, d));
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      let tail: AudioNode = gainNode;
      if (layer.filter) {
        const filter = ctx.createBiquadFilter();
        filter.type = layer.filter.type;
        filter.frequency.setValueAtTime(layer.filter.freqStart, now);
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, layer.filter.freqEnd), now + dur);
        filter.connect(gainNode);
        tail = filter;
      }

      if (layer.osc === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        src.loop = true;
        src.connect(tail);
        src.start(now);
        src.stop(now + dur + 0.02);
      } else {
        const osc = ctx.createOscillator();
        osc.type = layer.osc === 'saw' ? 'sawtooth' : layer.osc;
        const f0 = Math.max(20, layer.freqStart * pitch);
        const f1 = Math.max(20, layer.freqEnd * pitch);
        osc.frequency.setValueAtTime(f0, now);
        if (layer.curve === 'linear') {
          osc.frequency.linearRampToValueAtTime(f1, now + dur);
        } else {
          osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
        }
        osc.connect(tail);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }

      gainNode.connect(ctx.destination);
    }
  }
}
