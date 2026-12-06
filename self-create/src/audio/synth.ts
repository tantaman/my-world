import type { CompiledSound } from '../ir/being-ir.ts';

const TRACK_START_DRIFT = 0.14; // s: a paused track further than this from the film is sent to it before it plays
const TRACK_JUMP = 1.0; // s: a playing track is only sent elsewhere when the film has jumped this far

/**
 * Lightweight zero-asset procedural WebAudio synthesizer for `defsound` blueprints.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private trackEl: HTMLAudioElement | null = null;
  private trackUrl: string | null = null;
  private trackBlobUrl: string | null = null;
  private trackLoaded = false;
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

  /** Loads an optional mastered soundtrack URL (e.g. from `defscene :audio-track`) for synced cutscene playback. */
  loadTrack(url: string | null): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    if (this.trackUrl === url) return;
    this.stopTrack();
    this.trackUrl = url;
    this.trackLoaded = false;
    if (!url) return;
    const el = new Audio(url);
    el.preload = 'auto';
    el.volume = this.muted ? 0 : 0.92;
    el.addEventListener('canplay', () => {
      if (this.trackEl === el) this.trackLoaded = true;
    });
    el.addEventListener('error', () => {
      if (this.trackEl === el) this.trackLoaded = false;
    });
    this.trackEl = el;
    // Then fetched whole and played from memory. A host that ignores range
    // requests (Cloudflare's static assets do) leaves a streamed track unable to
    // seek, so pausing or scrubbing would send it back to the start. It streams
    // until then, so that a click made early still starts this element.
    void fetch(url)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || this.trackEl !== el) return;
        this.trackBlobUrl = URL.createObjectURL(blob);
        // Changing src stops an element and sends it back to the start: put it where it was.
        const at = el.currentTime;
        const wasPlaying = !el.paused;
        el.addEventListener(
          'loadedmetadata',
          () => {
            if (this.trackEl !== el) return;
            try {
              el.currentTime = at;
            } catch {
              // The sync below puts it right.
            }
            if (wasPlaying) void el.play().catch(() => {});
          },
          { once: true },
        );
        el.src = this.trackBlobUrl;
      })
      .catch(() => {
        // No copy in memory: it goes on streaming.
      });
  }

  /** Returns true when an external mastered audio track is loaded and actively handling cutscene sound. */
  hasActiveTrack(): boolean {
    return this.trackEl !== null && this.trackLoaded;
  }

  /**
   * Where the soundtrack is, in seconds, while it is playing; null if it isn't.
   * Sound can't be hurried or slowed, so the film follows it (see `syncTrack`).
   */
  trackTime(): number | null {
    const el = this.trackEl;
    if (!el || this.muted || el.paused || el.seeking || el.readyState < 3) return null;
    return el.currentTime;
  }

  /**
   * Synchronizes the cutscene soundtrack element to `(timeSec, playing)`. A
   * track that is already playing is only sent somewhere else for a jump (a
   * scrub): a film that has merely fallen behind catches up to the sound
   * instead (`trackTime`), because seeking a playing track is heard as a cut.
   */
  syncTrack(timeSec: number, playing: boolean): void {
    const el = this.trackEl;
    if (!el) return;
    el.muted = this.muted;
    el.volume = this.muted ? 0 : 0.92;
    if (playing && !this.muted) {
      const drift = Math.abs(el.currentTime - timeSec);
      if (drift > (el.paused ? TRACK_START_DRIFT : TRACK_JUMP) && Number.isFinite(timeSec)) {
        try {
          el.currentTime = Math.max(0, timeSec);
        } catch {
          // Ignore seek before metadata is loaded
        }
      }
      if (el.paused) {
        void el.play().catch(() => {
          // Autoplay gesture not unlocked yet; procedural fallback / next user interaction unlocks
        });
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - timeSec) > 0.08 && Number.isFinite(timeSec)) {
        try {
          el.currentTime = Math.max(0, timeSec);
        } catch {
          // Ignore seek before metadata is loaded
        }
      }
    }
  }

  stopTrack(): void {
    if (this.trackEl) {
      this.trackEl.pause();
      this.trackEl.src = '';
      this.trackEl = null;
    }
    if (this.trackBlobUrl) {
      URL.revokeObjectURL(this.trackBlobUrl);
      this.trackBlobUrl = null;
    }
    this.trackUrl = null;
    this.trackLoaded = false;
  }
}
