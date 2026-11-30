#!/usr/bin/env node
// Fetches the 3D models the game asks for (CC0 scans and models, from Poly
// Haven) into public/models/<id>/, to be committed with the code that uses
// them.
//
//   npm run models              fetch what src/ asks for and is missing
//   npm run models -- --list    only say what it would fetch
//
// What is asked for is found by reading src/ for model('id') calls
// (src/render/models.ts), so there is no list to keep: use a model in code,
// run this, commit public/models/<id>/. For each, at 1k: the glTF and the
// textures it points at, kept at the paths it names them by.
//
// They are CC0: no one's permission is needed and no credit is owed, though
// public/models/README.md says whose they are. Only CC0 goes in: check a
// model's licence before asking for it. Uses curl, so a proxy set in the
// environment is used.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'src');
const OUT = join(ROOT, 'public', 'models');
const RES = '1k';

const files = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(js|ts)$/.test(n) ? [p] : [];
  });

const wanted = new Set();
for (const f of files(SRC)) {
  // (models.ts's own comments show how to call it, with a made-up id or two)
  if (f.endsWith('models.ts')) continue;
  for (const m of readFileSync(f, 'utf8').matchAll(/\bmodel\(\s*'([A-Za-z0-9_]+)'/g)) wanted.add(m[1]);
}

const listOnly = process.argv.includes('--list');
const curl = (args) => execFileSync('curl', ['-fsS', '-m', '300', '-A', 'my-world-models', ...args], { maxBuffer: 1 << 28 });
let fetched = 0;
const credits = [];
for (const id of [...wanted].sort()) {
  const dir = join(OUT, id);
  const main = join(dir, `${id}_${RES}.gltf`);
  if (listOnly) {
    if (!existsSync(main)) console.log('would fetch', id);
    continue;
  }
  const info = JSON.parse(curl([`https://api.polyhaven.com/info/${id}`]).toString());
  if (info.type !== 2) throw new Error(`${id} is not a model on Poly Haven`);
  credits.push({ id, name: info.name, authors: Object.keys(info.authors || {}), tris: info.polycount });
  if (existsSync(main)) continue;
  const g = JSON.parse(curl([`https://api.polyhaven.com/files/${id}`]).toString()).gltf?.[RES]?.gltf;
  if (!g) {
    console.warn(`${id}: no glTF at ${RES}`);
    continue;
  }
  mkdirSync(dir, { recursive: true });
  curl(['-o', main, g.url]);
  for (const [path, f] of Object.entries(g.include || {})) {
    const to = join(dir, path);
    mkdirSync(dirname(to), { recursive: true });
    curl(['-o', to, f.url]);
  }
  fetched++;
  console.log('fetched', id);
}

if (!listOnly) {
  const lines = credits.map((c) => `| \`${c.id}\` | ${c.name} | ${c.authors.join(', ')} | ${c.tris.toLocaleString('en')} | https://polyhaven.com/a/${c.id} |`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, 'README.md'),
    `# 3D models\n\nModels from [Poly Haven](https://polyhaven.com), all CC0 (public domain). Fetched by\n\`npm run models\` (tools/models.mjs) for the model('id') calls in src/; how they\nare used is in src/render/models.ts. This list is written by the same tool.\n\n| id | name | by | triangles | |\n|---|---|---|---|---|\n${lines.join('\n')}\n`,
  );
  console.log(`${wanted.size} models asked for in src/, ${fetched} fetched into ${OUT}`);
}
