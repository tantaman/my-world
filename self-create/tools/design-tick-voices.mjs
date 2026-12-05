#!/usr/bin/env node
/**
 * Makes the voices of "Tick" with ElevenLabs voice design (tick-voice-specs.mjs).
 * It takes two steps, with a listen between them:
 *
 *   node tools/design-tick-voices.mjs                      candidates for every role with no voice yet
 *   node tools/design-tick-voices.mjs --redo rindle        new candidates for a role
 *   node tools/design-tick-voices.mjs --save tick=2 ...    keep candidate 2 as Tick's voice
 *
 * Candidates land in out/voice-auditions/ (open index.html). Saving one adds a
 * voice to the ElevenLabs account, taking a voice slot, and writes its id to
 * voice/cast.json. A remixed role gets candidates once its base is saved.
 * The key needs the voice_generation permission.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SELF_DIR } from './tick-scene-load.mjs';
import { SPECS } from './tick-voice-specs.mjs';
import { CAST_FILE } from './tick-voices.mjs';

const DIR = join(SELF_DIR, 'out', 'voice-auditions');
const MODEL = 'eleven_ttv_v3';
const GUIDANCE = 4; // how closely a design follows its description; high sounds robotic
const REMIX_GUIDANCE = 2.5;

const read = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

async function api(path, body) {
  if (!process.env.ELVEN_LABS) process.loadEnvFile(join(SELF_DIR, '.env'));
  const r = await fetch(`https://api.elevenlabs.io${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELVEN_LABS, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`ElevenLabs ${r.status} on ${path}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

async function audition(role, cast) {
  const spec = SPECS[role];
  const request = { voice_description: spec.description, text: spec.text, loudness: 0.5 };
  const res = spec.from
    ? await api(`/v1/text-to-voice/${cast[spec.from].voice}/remix?output_format=mp3_44100_128`, { ...request, guidance_scale: spec.guidance ?? REMIX_GUIDANCE })
    : await api('/v1/text-to-voice/design?output_format=mp3_44100_128', { ...request, model_id: MODEL, guidance_scale: spec.guidance ?? GUIDANCE });
  const previews = res.previews.map((p, i) => {
    const file = `${role}-${i + 1}.mp3`;
    writeFileSync(join(DIR, file), Buffer.from(p.audio_base_64, 'base64'));
    return { file, id: p.generated_voice_id };
  });
  writeFileSync(join(DIR, `${role}.json`), `${JSON.stringify({ ...spec, previews }, null, 2)}\n`);
  console.log(`${role}: ${previews.map((p) => p.file).join(', ')}`);
}

function writePage(cast) {
  const sections = Object.keys(SPECS).map((role) => {
    const a = read(join(DIR, `${role}.json`), null);
    if (!a) return '';
    const items = a.previews
      .map((p, i) => `<li><b>${i + 1}</b> <audio controls src="${p.file}"></audio>${cast[role]?.preview === p.id ? ' ← in the film' : ''}</li>`)
      .join('\n');
    return `<h2>${a.name} <code>${role}</code></h2><p>${a.description}</p><ul>${items}</ul>`;
  });
  writeFileSync(join(DIR, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Tick voice auditions</title>
<style>body{font:16px/1.45 system-ui;max-width:760px;margin:32px auto;padding:0 16px}li{list-style:none;display:flex;gap:10px;align-items:center;margin:8px 0}</style>
<h1>Tick voice auditions</h1><p>To swap one in: <code>node tools/design-tick-voices.mjs --save role=number</code>, then <code>pnpm voice:tick &amp;&amp; pnpm render:tick:audio</code>.</p>
${sections.join('\n')}\n`);
}

const args = process.argv.slice(2);
mkdirSync(DIR, { recursive: true });
const cast = read(CAST_FILE, {});

if (args[0] === '--save') {
  for (const pair of args.slice(1)) {
    const [role, n] = pair.split('=');
    const spec = SPECS[role];
    const preview = read(join(DIR, `${role}.json`), null)?.previews[Number(n) - 1];
    if (!spec || !preview) throw new Error(`no candidate "${pair}"`);
    const voice = await api('/v1/text-to-voice', { voice_name: spec.name, voice_description: spec.description.slice(0, 1000), generated_voice_id: preview.id });
    cast[role] = { voice: voice.voice_id, name: spec.name, preview: preview.id, ...(spec.pitch && { pitch: spec.pitch }) };
    writeFileSync(CAST_FILE, `${JSON.stringify(cast, null, 2)}\n`);
    console.log(`saved ${pair} as ${voice.voice_id}`);
  }
} else {
  const redo = args[0] === '--redo' ? args.slice(1) : null;
  for (const [role, spec] of Object.entries(SPECS)) {
    if (redo ? !redo.includes(role) : cast[role] || existsSync(join(DIR, `${role}.json`))) continue;
    if (spec.from && !cast[spec.from]) {
      console.log(`${role}: waiting for ${spec.from} to be saved`);
      continue;
    }
    await audition(role, cast);
  }
}
writePage(cast);
console.log(join(DIR, 'index.html'));
