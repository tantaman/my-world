/**
 * Who sounds like what in "Tick", and where each recorded line lives. The clips
 * are fetched once by tools/voice-tick.mjs and kept in voice/, so building the
 * soundtrack needs no key and spends nothing.
 */
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VOICE_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'voice');
export const MODEL = 'eleven_v3'; // takes [directions] in the text
export const STABILITY = 0.5; // 0 wild, 0.5 natural, 1 steady
export const MAX_TEMPO = 1.28; // a line is hurried at most this much to fit its balloon
export const SPILL = 0.2; // s a line may still be sounding after its balloon goes

/** By speaker: an ElevenLabs stock voice, and semitones to bend it by into a cartoon. */
export const CAST = {
  tick: { voice: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam', pitch: 2.5 },
  frog: { voice: 'FGY2WhTYpPnrIDTdsKH5', name: 'Laura', pitch: 3 },
  kettle: { voice: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum', pitch: -2 },
  rindle: { voice: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', pitch: 0 },
};

/**
 * How long a line may take to say: while its balloon is up and a breath after,
 * but never into the same speaker's next line.
 */
export function roomFor(bubble, all) {
  const next = all.find((b) => b.from > bubble.from && speakerOf(b) === speakerOf(bubble));
  return Math.min(bubble.to - bubble.from + SPILL, next ? next.from - bubble.from : Infinity);
}

/** Balloons whose tail is on a prop of Rindle's are Rindle talking. */
export function speakerOf(bubble) {
  if (CAST[bubble.who]) return bubble.who;
  if (bubble.accent) return 'rindle';
  throw new Error(`no voice is cast for :${bubble.who} ("${bubble.text}")`);
}

/** A line's file: named for who says it and exactly what is asked for, so a changed line is a new clip. */
export function clipOf(bubble) {
  const speaker = speakerOf(bubble);
  const key = [CAST[speaker].voice, MODEL, STABILITY, bubble.voice].join('|');
  return join(VOICE_DIR, `${speaker}-${createHash('sha1').update(key).digest('hex').slice(0, 12)}.mp3`);
}
