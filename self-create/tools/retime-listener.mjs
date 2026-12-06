#!/usr/bin/env node
/**
 * Sizes each shot of "The Listener" to its narration: a breath before the line,
 * the line, a breath after, and never shorter than the shot already was. A
 * shot's closing keyframes (the camera's slow drift ends where the shot does)
 * move with it, so the move is stretched, not stopped early. The film's length
 * in its preset follows.
 *
 *   node tools/retime-listener.mjs         rewrites src/scenes/listener-scene.ts and scenes/index.ts
 *   node tools/retime-listener.mjs --dry   only says what would change
 *
 * Run tools/voice-listener.mjs first: it measures the lines.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEAD, SELF_DIR, TAIL } from './listener-load.mjs';

const lines = JSON.parse(readFileSync(join(SELF_DIR, 'audio-src/listener/lines.json'), 'utf8'));
const dry = process.argv.includes('--dry');

const file = join(SELF_DIR, 'src/scenes/listener-scene.ts');
let text = readFileSync(file, 'utf8');
const starts = [...text.matchAll(/^ {4}\(shot :([\w-]+)$/gm)].map((m) => ({ id: m[1], at: m.index }));
const tenth = (x) => Math.ceil(x * 10 - 1e-6) / 10;
const fmt = (x) => x.toFixed(1);

let total = 0;
const out = [];
starts.forEach((s, i) => {
  const end = i + 1 < starts.length ? starts[i + 1].at : text.indexOf('\n`;', s.at);
  let block = text.slice(s.at, end);
  const m = block.match(/:duration ([\d.]+)/);
  if (!m) throw new Error(`shot :${s.id} has no :duration`);
  const old = Number(m[1]);
  const said = lines[s.id]?.seconds;
  const next = said === undefined ? old : Math.max(old, tenth(LEAD + said + TAIL));
  total += next;
  if (Math.abs(next - old) > 1e-9) {
    block = block.replace(`:duration ${m[1]}`, `:duration ${fmt(next)}`).replaceAll(`(kf ${m[1]} `, `(kf ${fmt(next)} `);
    out.push(`${s.id.padEnd(12)} ${m[1]} -> ${fmt(next)}`);
  }
  text = text.slice(0, s.at) + block + text.slice(end);
  // later offsets moved: re-find starts is unnecessary, as every block is cut at the same text just edited
  for (let j = i + 1; j < starts.length; j++) starts[j].at += block.length - (end - s.at);
});
console.log(out.join('\n'));
console.log(`film: ${total.toFixed(1)}s`);
if (!dry) {
  writeFileSync(file, text);
  const idx = join(SELF_DIR, 'src/scenes/index.ts');
  const src = readFileSync(idx, 'utf8');
  const next = src.replace(/(id: 'scene\/the-listener',[\s\S]*?duration: )[\d.]+/, `$1${total.toFixed(1)}`);
  if (next === src && !src.includes(`duration: ${total.toFixed(1)},`)) throw new Error('the preset duration was not found');
  writeFileSync(idx, next);
}
