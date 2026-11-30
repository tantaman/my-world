// Photographs over the farm's surfaces: the building material's photo kinds
// (src/build/surfaces.js), render/coat.ts for the plain vertex-coloured
// material, and what Shapes tells it (which vertices are bark, which way a
// rail's grain runs). No graphics card in Node: the shaders are read as text,
// as three would be handed them.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { photo } from '../src/render/photos.ts';
import { coat } from '../src/render/coat.ts';
import { createBuildingMaterial } from '../src/build/surfaces.js';
import { Shapes } from '../src/farms/shapes.js';
import { treeGeometry } from '../src/farms/crops.js';
import { farmSkins } from '../src/farms/skins.js';

const plain = () => new THREE.MeshStandardMaterial({ vertexColors: true });
// What three hands onBeforeCompile: the includes a material's patches hang on
const shaderOf = () => ({
  uniforms: {},
  vertexShader: '#include <common>\n#include <begin_vertex>\n#include <fog_vertex>\nvoid main() {}',
  fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>\n}',
});
const compiled = (m) => {
  const s = shaderOf();
  m.onBeforeCompile(s);
  return s;
};

test('a coat is a copy of the material with a photograph laid over it, and the plain one is left as it was', () => {
  const base = plain();
  const m = coat(base, { photo: photo('bark_brown_01', 1), along: 'v', grain: true, mask: true });
  assert.notEqual(m, base);
  assert.equal(base.onBeforeCompile.toString(), plain().onBeforeCompile.toString(), 'the original is not patched');
  assert.equal(m.vertexColors, true, 'it is still vertex-coloured');
  assert.equal(m.userData.photos.coat, 'bark_brown_01');
  const s = compiled(m);
  for (const part of ['tCoat', 'tCoatArm', 'tCoatNor']) assert.ok(part in s.uniforms || s.fragmentShader.includes(part), part);
  assert.ok(s.vertexShader.includes('attribute vec3 aGrain;') && s.vertexShader.includes('attribute float aSkin;'), 'it asks for a grain and a skin at every vertex');
  assert.ok(s.fragmentShader.includes('normal = normalize(normal + vCoatX'), 'its lumps tip the normal');
  assert.ok(s.fragmentShader.includes('diffuseColor.rgb *= mix(vec3(1.0), shade, vCoatSkin)'), 'and it multiplies the colour, only where it is skinned');
});

test('a coat asks only for the attributes it is told its geometry has', () => {
  const bare = compiled(coat(plain(), { photo: photo('brown_leather', 0.4), bump: 0 }));
  assert.ok(!bare.vertexShader.includes('attribute vec3 aGrain') && !bare.vertexShader.includes('attribute float aSkin'), 'a hide has neither');
  assert.ok(!bare.fragmentShader.includes('normal = normalize(normal + vCoatX'), 'and, with no bump, does not touch the normal');
  const ground = compiled(coat(plain(), { photo: photo('brown_mud_dry', 1.3), mode: 'ground' }));
  assert.ok(!ground.fragmentShader.includes('pow(abs(N)'), 'laid from above, not all round');
  const round = compiled(coat(plain(), { photo: photo('brown_mud_dry', 1.3) }));
  assert.ok(round.fragmentShader.includes('pow(abs(N)'), 'all round by default');
});

test('what makes a coat different makes it a different program', () => {
  const key = (o) => coat(plain(), { photo: photo('bark_brown_01', 1), ...o }).customProgramCacheKey();
  const keys = new Set([key({}), key({ along: 'v' }), key({ mode: 'ground' }), key({ mask: true }), key({ grain: true }), key({ bump: 0 }), key({ sat: 0.5 }), key({ photo: photo('brown_leather', 0.4) })]);
  assert.equal(keys.size, 8);
});

test('?no=photos leaves the photograph out: a coat gives back the material it was given', () => {
  const base = plain();
  CONFIG.no.add('photos');
  try {
    assert.equal(coat(base, { photo: photo('bark_brown_01', 1) }), base);
    const skins = farmSkins(plain(), plain());
    assert.equal(Object.keys(skins.out.userData.photos).length, 0, 'the building material has none either');
  } finally {
    CONFIG.no.delete('photos');
  }
});

test('the building material takes photographs of paint, wood, shingles, tin and earth', () => {
  const m = createBuildingMaterial({ photos: { paint: photo('weathered_plank_siding', 1.57), wood: photo('weathered_plank_siding', 1.57), shingle: photo('grey_roof_01', 3.8), tin: photo('corrugated_iron_02', 2.7), earth: photo('rocky_trail', 2), flying: photo('rocky_trail', 2) } });
  assert.deepEqual(Object.keys(m.userData.photos).sort(), ['earth', 'paint', 'shingle', 'tin', 'wood'], 'and not what it has no surface for');
  const f = compiled(m).fragmentShader;
  for (const n of ['PAINT', 'WOOD', 'SHINGLE', 'TIN', 'EARTH']) {
    assert.ok(f.includes(`#define PHOTO_${n}`), `${n} defined`);
    assert.ok(f.includes(`photo_${n.toLowerCase()}(`), `${n} used`);
  }
  assert.ok(m.customProgramCacheKey().includes('corrugated_iron_02'), 'each is part of the program');
  // and a material without them is the code's alone
  const none = compiled(createBuildingMaterial()).fragmentShader;
  assert.ok(!none.includes('#define PHOTO_'), 'nothing is defined that is not there');
  assert.ok(none.includes('float rib = sin('), 'its tin keeps the code\'s ribs');
});

test('Shapes says which vertices are skinned, and which way their grain runs', () => {
  const s = new Shapes();
  s.box(0, 0, 0, 1, 1, 1, new THREE.Color(1, 1, 1));
  assert.equal(s.build().attributes.aSkin, undefined, 'nothing skinned, nothing carried');
  const t = new Shapes();
  t.beam([0, 0, 0], [4, 0, 0], 0.1, new THREE.Color(1, 1, 1)); // not skinned: a leaf, say
  t.skin = 1;
  t.beam([0, 1, 0], [0, 1, 3], 0.1, new THREE.Color(1, 1, 1));
  t.box(2, 0, 2, 2.2, 1.2, 2.2, new THREE.Color(1, 1, 1));
  t.drum(5, 0, 5, 0.2, 0.1, 1, new THREE.Color(1, 1, 1));
  t.skin = 0;
  const g = t.build();
  const skin = g.attributes.aSkin.array;
  const grain = g.attributes.aGrain.array;
  assert.equal(skin.length, g.attributes.position.count);
  const at = (i) => [grain[i * 3], grain[i * 3 + 1], grain[i * 3 + 2]].map((x) => Math.round(x * 1e4) / 1e4);
  const n = g.attributes.position.count;
  assert.deepEqual([skin[0], skin[n - 1]], [0, 1], 'the first beam is not skinned, the drum is');
  assert.deepEqual(at(0), [1, 0, 0], 'a beam\'s grain is its length (here x)');
  const first = skin.indexOf(1);
  assert.deepEqual(at(first), [0, 0, 1], 'and the next, along z');
  const box = 36 + 36; // two beams' worth of vertices, then the box
  assert.deepEqual(at(box), [0, 1, 0], 'a box\'s is up');
  assert.deepEqual(at(n - 1), [0, 0, 0], 'a drum has none: it is laid all round');
});

test('a tree is skinned where it is bark: its trunk and limbs, not its leaves', () => {
  for (const crop of ['apple', 'peach', 'maple']) {
    const g = treeGeometry(crop, 0);
    const skin = g.attributes.aSkin.array;
    const bark = [...skin].filter((x) => x === 1).length;
    assert.ok(bark > 0 && bark < skin.length / 4, `${crop}: ${bark} of ${skin.length} vertices are bark`);
    // the first is the trunk, and the last the leaves
    assert.equal(skin[0], 1);
    assert.equal(skin[skin.length - 1], 0);
  }
});

test('the farm\'s skins are all there', () => {
  const m = farmSkins(plain(), plain());
  assert.deepEqual(Object.keys(m).sort(), ['bark', 'hay', 'hide', 'mud', 'out', 'rail', 'straw']);
  assert.deepEqual(Object.keys(m.out.userData.photos).sort(), ['earth', 'paint', 'shingle', 'tin', 'wood']);
  for (const k of ['bark', 'rail', 'straw', 'mud', 'hay', 'hide']) assert.ok(m[k].userData.photos.coat, k);
});
