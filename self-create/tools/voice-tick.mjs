#!/usr/bin/env node
/**
 * Records what's said in "Tick": every balloon, in its speaker's voice, from
 * ElevenLabs. Only lines with no clip yet are asked for (each costs credits).
 * The key is read from .env (ELVEN_LABS=), which git ignores.
 *
 *   node tools/voice-tick.mjs            record what's missing
 *   node tools/voice-tick.mjs --prune    and delete clips no line uses any more
 *   node tools/voice-tick.mjs --dry      only say what would be recorded
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { SELF_DIR, loadScene } from './tick-scene-load.mjs';
import { SR, tighten } from './tick-voice-audio.mjs';
import { MODEL, VOICE_DIR, clipOf, moodOf, roomFor, speakerOf, voiceOf } from './tick-voices.mjs';

const dry = process.argv.includes('--dry');
const scene = loadScene();
mkdirSync(VOICE_DIR, { recursive: true });

const missing = scene.bubbles.filter((b) => !existsSync(clipOf(b)));
const chars = missing.reduce((n, b) => n + b.voice.length, 0);
console.log(`${scene.bubbles.length} lines, ${missing.length} to record (${chars} characters)`);

if (!dry && missing.length) {
  if (!process.env.ELVEN_LABS) process.loadEnvFile(join(SELF_DIR, '.env'));
  const key = process.env.ELVEN_LABS;
  if (!key) throw new Error('no ELVEN_LABS key in .env');
  for (const b of missing) {
    const who = speakerOf(b);
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceOf(b).voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: b.voice, model_id: MODEL, voice_settings: { stability: moodOf(b).stability } }),
    });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status} on "${b.text}": ${(await r.text()).slice(0, 300)}`);
    writeFileSync(clipOf(b), Buffer.from(await r.arrayBuffer()));
    console.log(`  ${who.padEnd(7)} ${b.voice}`);
  }
}

if (process.argv.includes('--prune')) {
  const used = new Set(scene.bubbles.map((b) => basename(clipOf(b))));
  for (const f of readdirSync(VOICE_DIR)) {
    if (f.endsWith('.mp3') && !used.has(f)) {
      rmSync(join(VOICE_DIR, f));
      console.log(`  pruned ${f}`);
    }
  }
}

// How long each line runs, so the tests can tell whether it fits without decoding audio.
if (!dry) {
  const lines = {};
  for (const b of scene.bubbles) {
    const seconds = +(tighten(clipOf(b), moodOf(b).pause).length / SR).toFixed(2);
    lines[basename(clipOf(b))] = { speaker: speakerOf(b), said: b.voice, seconds };
    const over = seconds / moodOf(b).pace[1] - roomFor(b, scene.bubbles);
    if (over > 0) console.log(`too long by ${over.toFixed(2)}s at ${b.from}: "${b.text}" takes ${seconds}s`);
  }
  writeFileSync(join(VOICE_DIR, 'lines.json'), `${JSON.stringify(lines, null, 2)}\n`);
}
