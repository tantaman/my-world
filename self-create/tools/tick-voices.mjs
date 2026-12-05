/**
 * Who sounds like what in "Tick", and in which state. A balloon names a mood
 * (calm, stressed, thinking, shouting, coming apart); the mood says how the
 * line is asked for and what is done to the recording. The clips are fetched
 * once by tools/voice-tick.mjs and kept in voice/, so building the soundtrack
 * needs no key and spends nothing.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VOICE_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'voice');
export const CAST_FILE = join(VOICE_DIR, 'cast.json'); // voices made for the film, over the stock ones
export const MODEL = 'eleven_v3'; // takes [directions] in the text
export const MAX_TEMPO = 1.3; // the most any line is hurried to fit its balloon
export const SPILL = 0.2; // s a line may still be sounding after its balloon goes
export const STRESS_BEND = 0.9; // semitones Tick's voice has climbed by at the day's worst

/** ElevenLabs stock voices, and the semitones that bend each into a cartoon. */
const STOCK = {
  tick: { voice: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam', pitch: 2.4 },
  frog: { voice: 'FGY2WhTYpPnrIDTdsKH5', name: 'Laura', pitch: 3 },
  kettle: { voice: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum', pitch: -2 },
  rindle: { voice: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', pitch: -0.6 },
};

/**
 * A voice in cast.json replaces the stock one, unbent: it was made as the
 * character. "tick-frantic" there is used for Tick's worst moments.
 */
const made = existsSync(CAST_FILE) ? JSON.parse(readFileSync(CAST_FILE, 'utf8')) : {};
export const CAST = Object.fromEntries(
  Object.entries(STOCK).map(([role, stock]) => [role, made[role] ? { pitch: 0, name: role, ...made[role] } : stock]),
);

/*
 * stability: v3's three settings, 0 wild, 0.5 natural, 1 steady.
 * bend: semitones on top of the voice's own. pace: [slowest, fastest] tempo.
 * pause: s, the longest silence left inside a line. level: loudness.
 * fx: what's done to the sound (tick-voice-audio.mjs). echo: [s late, gain].
 * room / far: sends to the small reverb and the large one.
 */
const mood = (m) => ({ stability: 0.5, bend: 0, pace: [1, MAX_TEMPO], pause: 0.15, level: 1, fx: null, echo: [], room: 0.06, far: 0, strained: false, stressed: true, ...m });
const HEAD = [[0.095, 0.3], [0.19, 0.12]]; // a thought, ringing inside the skull

export const MOODS = {
  // Talking
  bright: mood({ stressed: false }),
  tense: mood({ bend: 0.6, level: 1.05 }),
  frantic: mood({ stability: 0, bend: 1.1, pace: [1.07, MAX_TEMPO], level: 1.1, fx: 'tremble', strained: true }),
  // Shouting, and past it
  shout: mood({ stability: 0, bend: 0.9, level: 1.3, fx: 'shout', room: 0.15, strained: true }),
  breaking: mood({ stability: 0, bend: 1.5, level: 1.28, fx: 'breaking', room: 0.18, echo: [[0.13, 0.16]], strained: true }),
  // Thinking: close, hushed, inside
  musing: mood({ level: 0.8, fx: 'inner', echo: HEAD, room: 0.22, stressed: false }),
  worry: mood({ bend: 0.3, level: 0.84, fx: 'inner', echo: HEAD, room: 0.22 }),
  racing: mood({ stability: 0, bend: 1, pace: [1.1, MAX_TEMPO], level: 0.96, fx: 'inner', echo: [[0.07, 0.48], [0.15, 0.3], [0.24, 0.16]], room: 0.3, strained: true }),
  spent: mood({ bend: -1.6, pace: [1, 1.15], pause: 0.36, level: 0.78, fx: 'inner', echo: HEAD, room: 0.32, stressed: false }),
  wonder: mood({ bend: -0.4, level: 0.82, fx: 'inner', echo: HEAD, room: 0.25, far: 0.18, stressed: false }),
  // After
  elated: mood({ stability: 0, bend: 0.5, level: 1.18, fx: 'shout', room: 0.12, stressed: false }),
  serene: mood({ stability: 1, bend: -1.8, pace: [0.96, 1.1], pause: 0.36, level: 0.92, fx: 'serene', room: 0.12, far: 0.1, stressed: false }),
  // Rindle: steady, unhurried, from somewhere larger. Never sped up.
  oasis: mood({ stability: 1, pace: [0.95, 1], pause: 0.45, level: 1.18, fx: 'oasis', room: 0.1, far: 0.32, stressed: false }),
  // The neighbours
  taunt: mood({ stability: 0, level: 1.22, fx: 'shout', room: 0.14, stressed: false }),
  bark: mood({ stability: 0, level: 1.32, fx: 'shout', room: 0.16, stressed: false }),
};

/** Balloons whose tail is on a prop of Rindle's are Rindle talking. */
export function speakerOf(bubble) {
  if (CAST[bubble.who]) return bubble.who;
  if (bubble.accent) return 'rindle';
  throw new Error(`no voice is cast for :${bubble.who} ("${bubble.text}")`);
}

export function moodOf(bubble) {
  const m = MOODS[bubble.mood];
  if (!m) throw new Error(`"${bubble.text}" has no mood called :${bubble.mood} (${Object.keys(MOODS).join(', ')})`);
  return m;
}

export function voiceOf(bubble) {
  const who = speakerOf(bubble);
  const strained = moodOf(bubble).strained && made[`${who}-frantic`];
  return strained ? { pitch: 0, name: `${who} (frantic)`, ...strained } : CAST[who];
}

/**
 * How long a line may take to say: while its balloon is up and a breath after,
 * but never into the same speaker's next line.
 */
export function roomFor(bubble, all) {
  const next = all.find((b) => b.from > bubble.from && speakerOf(b) === speakerOf(bubble));
  return Math.min(bubble.to - bubble.from + SPILL, next ? next.from - bubble.from : Infinity);
}

/** A line's file: named for who says it and exactly what is asked for, so a changed line is a new clip. */
export function clipOf(bubble) {
  const key = [voiceOf(bubble).voice, MODEL, moodOf(bubble).stability, bubble.voice].join('|');
  return join(VOICE_DIR, `${speakerOf(bubble)}-${createHash('sha1').update(key).digest('hex').slice(0, 12)}.mp3`);
}
