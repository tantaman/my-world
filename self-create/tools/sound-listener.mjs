#!/usr/bin/env node
/**
 * Makes the music and the sounds of "The Listener" with ElevenLabs, once, and
 * keeps them in audio-src/listener/ (music.mp3, sfx/*.mp3) so that building the
 * soundtrack needs no key and spends nothing.
 *
 *   node tools/sound-listener.mjs               what's missing: the score, then each sound
 *   node tools/sound-listener.mjs --redo wind   make a sound (or "music") again
 *   node tools/sound-listener.mjs --dry         say what would be made
 *
 * The score is composed to the film's own cut: one section for each part of the
 * story, as long as that part is, so it changes where the story does.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SELF_DIR, loadScene } from './listener-load.mjs';
import { post } from './eleven.mjs';

const ROOT = join(SELF_DIR, 'audio-src', 'listener');
const SFX_DIR = join(ROOT, 'sfx');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const redo = args[0] === '--redo' ? args.slice(1) : [];

/** Each part of the story, from the shot it starts at. */
const PARTS = [
  ['the box', 'title', 'A hushed opening: a village at dawn and a small mysterious box. Very sparse, a single plucked koto note now and then, a distant breathy shakuhachi, long silences.'],
  ['a child', 'hear', 'Warm and curious: gentle plucked koto and soft light strings, a child listening to the world. Tender, small, a little playful, slow.'],
  ['a life', 'evening', 'A quiet contentment of work and marriage: soft plucked strings and a warm low drone, steady and unhurried, a faint folk lilt.'],
  ['a doubt', 'eye', 'Night and doubt: the same strings thinning to almost nothing, low sustained shakuhachi, soft dissonance, unease held very quietly. Something has gone missing.'],
  ['keeping faith', 'sweep', 'A slow, stubborn calm: patient repeating figures on koto over a deep soft drone, steadiness in the face of silence, quiet determination.'],
  ['the long evening', 'echo', 'Tender and elegiac: a father teaching a son without words. Slow strings, a warm held cello-like tone, sorrow with acceptance.'],
  ['the end', 'hand', 'Peace: the last year of a life. A few notes of koto, a soft shakuhachi, wide open space, resolving to a gentle, quiet final chord that fades to silence.'],
];

const STYLES = ['sparse minimalist Japanese folk', 'solo koto and shakuhachi', 'soft bowed strings', 'intimate, warm and organic', 'slow, around 60 bpm', 'cinematic fable score, restrained', 'leaves a lot of space for a spoken narrator'];
const AVOID = ['drums', 'percussion beat', 'vocals', 'lyrics', 'electronic', 'synth', 'brass', 'loud', 'dramatic crescendo', 'pop', 'dance'];

/** Sounds: `sound` is the asked-for text, `seconds` how long, `influence` how literally to take it. */
const SFX = {
  wind: { sound: 'Gentle wind moving through a quiet mountain village, soft long gusts through trees and paper screens, calm, no voices, no music', seconds: 10 },
  bell: { sound: 'A single strike on a small bronze temple bowl bell, one clear pure tone, long gentle ring-out, completely isolated, no other sound', seconds: 5 },
  pluck: { sound: 'A single plucked note on a Japanese koto, dry and close, natural short decay, isolated, no other sound', seconds: 2 },
  hollow: { sound: 'A deep, low, hollow resonant tone, like breath across a very large empty clay jar, soft and slightly eerie, slowly swelling and fading', seconds: 5 },
  sweep: { sound: 'One slow stroke of a straw broom sweeping dry dirt, soft and close, isolated', seconds: 1.2 },
  water: { sound: 'A small shallow stream trickling and gurgling over stones, gentle and steady, calm, no other sound', seconds: 12 },
  'bed-dawn': { sound: 'Early morning in a quiet village, soft birdsong, a light breeze, far away and very calm, no voices, no music', seconds: 20 },
  'bed-day': { sound: 'A sunny day in a quiet rural village, gentle insects and distant birds, soft breeze in leaves, peaceful, no voices, no music', seconds: 20 },
  'bed-dusk': { sound: 'Early evening in a quiet village, cicadas and the first crickets, soft breeze, a very faraway dog, peaceful, no voices, no music', seconds: 20 },
  'bed-night': { sound: 'A still night in a village, soft crickets and the faint hush of wind, very quiet and calm, no voices, no music', seconds: 20 },
};

mkdirSync(SFX_DIR, { recursive: true });
const scene = loadScene();
const todo = [];

const musicFile = join(ROOT, 'music.mp3');
if (!existsSync(musicFile) || redo.includes('music')) {
  const start = (id) => scene.shots.find((s) => s.id === id)?.from ?? Number.NaN;
  const sections = PARTS.map(([name, from, local], i) => {
    const to = i + 1 < PARTS.length ? start(PARTS[i + 1][1]) : scene.duration;
    return { section_name: name, positive_local_styles: [local], negative_local_styles: [], duration_ms: Math.round((to - start(from)) * 1000), lines: [] };
  });
  if (sections.some((s) => !(s.duration_ms >= 3000 && s.duration_ms <= 120000))) throw new Error(`a part is the wrong length: ${sections.map((s) => s.duration_ms)}`);
  todo.push({ name: 'music', run: async () => writeFileSync(musicFile, await post('/v1/music?output_format=mp3_44100_128', { composition_plan: { positive_global_styles: STYLES, negative_global_styles: AVOID, sections }, model_id: 'music_v1' }, { bytes: true })), note: `${sections.length} sections, ${(scene.duration).toFixed(0)}s` });
}
for (const [name, s] of Object.entries(SFX)) {
  const file = join(SFX_DIR, `${name}.mp3`);
  if (existsSync(file) && !redo.includes(name)) continue;
  todo.push({ name, note: s.sound.slice(0, 50), run: async () => writeFileSync(file, await post('/v1/sound-generation?output_format=mp3_44100_128', { text: s.sound, duration_seconds: s.seconds, prompt_influence: 0.6 }, { bytes: true })) });
}
console.log(`${todo.length} to make`);
for (const t of todo) {
  console.log(`  ${t.name.padEnd(10)} ${t.note}`);
  if (!dry) await t.run();
}
