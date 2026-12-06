#!/usr/bin/env node
/**
 * The narrator of "The Listener": who he is, and every caption read aloud.
 *
 *   node tools/voice-listener.mjs design      three candidates, to listen to (out/listener-auditions/)
 *   node tools/voice-listener.mjs save 2      keep candidate 2 as the narrator (takes a voice slot)
 *   node tools/voice-listener.mjs             record each caption not yet recorded (costs credits)
 *   node tools/voice-listener.mjs --prune     and delete clips no caption uses any more
 *
 * Clips land in audio-src/listener/narration/, named for the shot and for what
 * was asked, so a changed caption is a new clip. lines.json says how long each
 * runs, which is what tools/retime-listener.mjs sizes the shots by.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SELF_DIR, loadScene } from './listener-load.mjs';
import { SR, tighten } from './tick-voice-audio.mjs';
import { post } from './eleven.mjs';

const ROOT = join(SELF_DIR, 'audio-src', 'listener');
const CLIPS = join(ROOT, 'narration');
const CAST = join(ROOT, 'cast.json');
const AUDITIONS = join(SELF_DIR, 'out', 'listener-auditions');
const MODEL = 'eleven_v3'; // takes [directions] in the text
const STABILITY = 0.55; // v3: 0 wild, 0.5 natural, 1 steady; a narrator wants it level
const PAUSE = 0.55; // s, the longest silence kept inside a line

const NARRATOR = {
  name: 'The Listener narrator',
  description:
    'An older man telling a quiet fable, like a village storyteller by a fire. Warm, low, gently weathered baritone, unhurried and calm, tender and a little wry, with the stillness of someone who has listened for a long time. Neutral, slightly formal English accent. Close microphone, clean studio recording, perfect audio quality.',
  text: 'The box came to the village the year before Haru was born, a gift from a monk, and no one owed it anything. It spoke two words and flashed two lights, to no one who could tell the one from the other. He learned its voice the way other children learn the voice of a stream.',
};

const read = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const [command, arg] = process.argv.slice(2);
mkdirSync(CLIPS, { recursive: true });

if (command === 'design') {
  mkdirSync(AUDITIONS, { recursive: true });
  const res = await post('/v1/text-to-voice/design?output_format=mp3_44100_128', {
    voice_description: NARRATOR.description,
    text: NARRATOR.text,
    model_id: 'eleven_ttv_v3',
    guidance_scale: 4,
    loudness: 0.5,
  });
  const previews = res.previews.map((p, i) => {
    writeFileSync(join(AUDITIONS, `narrator-${i + 1}.mp3`), Buffer.from(p.audio_base_64, 'base64'));
    return { n: i + 1, id: p.generated_voice_id };
  });
  writeFileSync(join(AUDITIONS, 'narrator.json'), `${JSON.stringify(previews, null, 2)}\n`);
  writeFileSync(
    join(AUDITIONS, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>The Listener: narrator</title><h1>Narrator</h1>${previews
      .map((p) => `<p><b>${p.n}</b> <audio controls src="narrator-${p.n}.mp3"></audio></p>`)
      .join('')}<p><code>node tools/voice-listener.mjs save N</code></p>`,
  );
  console.log(`candidates: ${previews.map((p) => p.n).join(', ')} in ${AUDITIONS}`);
} else if (command === 'save') {
  const preview = read(join(AUDITIONS, 'narrator.json'), []).find((p) => p.n === Number(arg));
  if (!preview) throw new Error(`no candidate "${arg}": run design first`);
  const voice = await post('/v1/text-to-voice', {
    voice_name: NARRATOR.name,
    voice_description: NARRATOR.description.slice(0, 1000),
    generated_voice_id: preview.id,
  });
  writeFileSync(CAST, `${JSON.stringify({ narrator: { voice: voice.voice_id, name: NARRATOR.name } }, null, 2)}\n`);
  console.log(`saved candidate ${arg} as ${voice.voice_id}`);
} else {
  const narrator = read(CAST, {}).narrator;
  if (!narrator) throw new Error('no narrator yet: design, listen, save');
  const scene = loadScene();
  // The text of a shot's caption is what's said; the film's title is read too, slowly.
  const lines = scene.shots
    .filter((s) => s.caption?.text)
    .map((s) => ({ shot: s.id, said: s.id === 'title' ? `[slowly] ${s.caption.text}.` : s.caption.text }));
  const clipOf = (l) =>
    join(CLIPS, `${l.shot}-${createHash('sha1').update([narrator.voice, MODEL, STABILITY, l.said].join('|')).digest('hex').slice(0, 10)}.mp3`);
  const missing = lines.filter((l) => !existsSync(clipOf(l)));
  console.log(`${lines.length} lines, ${missing.length} to record (${missing.reduce((n, l) => n + l.said.length, 0)} characters)`);
  for (const l of missing) {
    const audio = await post(
      `/v1/text-to-speech/${narrator.voice}?output_format=mp3_44100_128`,
      { text: l.said, model_id: MODEL, voice_settings: { stability: STABILITY } },
      { bytes: true },
    );
    writeFileSync(clipOf(l), audio);
    console.log(`  ${l.shot.padEnd(12)} ${l.said.slice(0, 60)}`);
  }
  if (command === '--prune') {
    const used = new Set(lines.map((l) => clipOf(l).split('/').pop()));
    for (const f of readdirSync(CLIPS)) if (f.endsWith('.mp3') && !used.has(f)) (rmSync(join(CLIPS, f)), console.log(`  pruned ${f}`));
  }
  const out = {};
  for (const l of lines) {
    const file = clipOf(l);
    out[l.shot] = { file: file.split('/').pop(), said: l.said, seconds: +(tighten(file, PAUSE).length / SR).toFixed(2) };
  }
  writeFileSync(join(ROOT, 'lines.json'), `${JSON.stringify(out, null, 2)}\n`);
  const total = Object.values(out).reduce((n, l) => n + l.seconds, 0);
  console.log(`narration runs ${total.toFixed(1)}s in all; lines.json written`);
}
