import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import type { CompiledRigPart } from '../src/ir/index.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, meshSdfParts } from '../src/sim/index.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { tokenizeScl } from '../src/ui/scl-highlight.ts';
import {
  ALL_BIOMES,
  CHUNK_SIZE,
  MAX_PARTY_SIZE,
  OpenWorldManager,
  STREAM_RADIUS,
  WATER_LEVEL,
  generateWildCreatureScl,
  generateWorldChunk,
  sampleBiome,
  sampleTerrainColor,
  sampleTerrainHeight,
  sampleTerrainNormal,
  sampleTrailFactor,
} from '../src/world/index.ts';
import type { CreatureDisposition } from '../src/world/index.ts';

function walkRigParts(root: CompiledRigPart): CompiledRigPart[] {
  const out: CompiledRigPart[] = [root];
  for (const j of root.joints) {
    out.push(...walkRigParts(j.child));
  }
  return out;
}

test('biomes and heightfield are deterministic, seamless across chunk borders, and expose all 4 biomes nearby', () => {
  const seed = 20261204;

  // Determinism check
  assert.equal(sampleTerrainHeight(seed, 42.3, -19.7), sampleTerrainHeight(seed, 42.3, -19.7));
  assert.deepEqual(sampleTerrainNormal(seed, -31.5, 64.2), sampleTerrainNormal(seed, -31.5, 64.2));
  const hSample = sampleTerrainHeight(seed, 12.0, 88.0);
  assert.deepEqual(sampleTerrainColor(seed, 12.0, 88.0, hSample), sampleTerrainColor(seed, 12.0, 88.0, hSample));

  // Spawn crossroads should be a flat, welcoming Flower Meadow clearing with intersecting trails
  assert.equal(sampleBiome(seed, 0, 0), 'meadow');
  assert.ok(Math.abs(sampleTerrainHeight(seed, 0, 0)) < 0.25, 'spawn center should be near y=0');
  assert.ok(sampleTrailFactor(seed, 0, 0) > 0.3, 'spawn center should lie on crossroads trail');

  // Seamless continuity across chunk borders (x = CHUNK_SIZE, z = -CHUNK_SIZE)
  const eps = 1e-4;
  for (const border of [-CHUNK_SIZE, 0, CHUNK_SIZE, CHUNK_SIZE * 2]) {
    const hA = sampleTerrainHeight(seed, border - eps, 13.7);
    const hB = sampleTerrainHeight(seed, border + eps, 13.7);
    assert.ok(Math.abs(hA - hB) < 0.01, `height discontinuity at x=${border}: ${hA} vs ${hB}`);
    const nA = sampleTerrainNormal(seed, border - eps, 13.7);
    const nB = sampleTerrainNormal(seed, border + eps, 13.7);
    const dot = nA[0] * nB[0] + nA[1] * nB[1] + nA[2] * nB[2];
    assert.ok(dot > 0.999, `normal discontinuity at x=${border}: dot=${dot}`);
  }

  // All 4 biomes reachable within 180m of origin
  const found = new Set<string>();
  for (let x = -180; x <= 180; x += 20) {
    for (let z = -180; z <= 180; z += 20) {
      found.add(sampleBiome(seed, x, z));
    }
  }
  for (const biome of ALL_BIOMES) {
    assert.ok(found.has(biome), `expected biome '${biome}' within 180m of spawn, found: ${[...found].join(', ')}`);
  }
});

test('chunk generator builds starter crossroads, surrounding POI ring, and swamp water pools', () => {
  const seed = 20261204;
  const origin = generateWorldChunk(seed, 0, 0);
  assert.ok(origin.pois.some((p) => p.kind === 'signpost'), 'starter chunk needs a signpost');
  assert.ok(origin.pois.some((p) => p.kind === 'campfire' && p.canHeal), 'starter chunk needs a healing campfire');
  assert.ok(origin.spawns.some((s) => s.disposition === 'friendly'), 'starter chunk needs a friendly guide');
  assert.ok(origin.spawns.some((s) => s.disposition === 'neutral'), 'starter chunk needs a neutral critter');
  assert.ok(origin.blocks.length > 20, 'starter chunk should have visual blocks');
  assert.ok(origin.colliders.length > 0, 'starter chunk should have solid colliders');

  // Immediate neighbor ring guarantees discoverable POIs around every bend
  for (const [cx, cz] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
    const c = generateWorldChunk(seed, cx, cz);
    assert.ok(c.pois.length >= 1, `neighbor chunk (${cx},${cz}) should have a POI landmark`);
  }

  // Swamp chunks east of origin should expose water pools below WATER_LEVEL
  let sawSwampWater = false;
  for (let cx = 2; cx <= 6; cx++) {
    for (let cz = -2; cz <= 2; cz++) {
      const c = generateWorldChunk(seed, cx, cz);
      if (c.dominantBiome === 'swamp' && c.hasWater) {
        sawSwampWater = true;
      }
    }
  }
  assert.equal(sawSwampWater, true, 'expected at least one swamp chunk with water below WATER_LEVEL');
  assert.ok(WATER_LEVEL < 0, 'WATER_LEVEL should sit below meadow baseline');
});

test('24 procedural SCL creatures across all 4 biomes tokenize, compile, mesh, and fight cleanly with zero warnings', () => {
  const world = new GameWorld({ seed: 999 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL, 'shared-audio.scl').ok, true);
  assert.equal(world.evalScript(ROSTER[0].source, 'frog.scl').ok, true);

  const dispositions: readonly CreatureDisposition[] = ['friendly', 'neutral', 'enemy'];
  let verified = 0;

  for (let bi = 0; bi < ALL_BIOMES.length; bi++) {
    const biome = ALL_BIOMES[bi];
    for (let s = 0; s < 6; s++) {
      const disposition = dispositions[s % dispositions.length];
      const elite = s === 5;
      const spec = generateWildCreatureScl({
        seed: 7000 + bi * 1009 + s * 137,
        biome,
        disposition,
        elite,
      });

      // Exact source round-trip through syntax highlighter tokenizer
      const tokens = tokenizeScl(spec.source);
      assert.equal(tokens.map((t) => t.text).join(''), spec.source, `token drift on ${spec.id}`);

      // Clean SCL evaluation
      const res = world.evalScript(spec.source, `${spec.id}.scl`);
      assert.equal(res.ok, true, `${spec.id} eval failed: ${res.ok ? '' : formatDiagnostic(res.error)}`);

      const bp = world.blueprints.beings.get(spec.id);
      assert.ok(bp, `blueprint ${spec.id} registered`);
      assert.equal(bp.abilities.length, 4, `${spec.id} should define 4 abilities`);

      // Verify SDF rig meshes cleanly with triangles on every part containing SDF geometry
      const parts = walkRigParts(bp.body);
      let totalTris = 0;
      for (const part of parts) {
        if (part.sdfParts.length === 0) continue;
        const meshed = meshSdfParts(part.sdfParts, { resolution: 14 });
        const partTris = meshed.reduce((sum, m) => sum + m.triangleCount, 0);
        assert.ok(partTris > 0, `${spec.id} part '${part.id}' produced 0 triangles`);
        totalTris += partTris;
      }
      assert.ok(totalTris > 40, `${spec.id} total triangles too low: ${totalTris}`);

      // Quick combat smoke test on first enemy/elite per biome to ensure zero runtime warnings
      if (s === 2 || s === 5) {
        world.entities.clear();
        world.projectiles.clear();
        world.warnings.length = 0;
        world.spawnBeing(ROSTER[0].id, { at: [-2.2, 0, 0], yawDeg: 90, faction: 'player' });
        world.spawnBeing(spec.id, { at: [2.2, 0, 0], yawDeg: -90, faction: 'enemy' });
        for (let t = 0; t < 40; t++) {
          world.step(EMPTY_PLAYER_INPUT);
        }
        assert.equal(
          world.warnings.length,
          0,
          `${spec.id} emitted runtime warnings: ${world.warnings.join('; ')}`,
        );
      }

      verified++;
    }
  }
  assert.equal(verified, 24);
});

test('OpenWorldManager streams 5x5 chunks, preserves recruited allies across chunk unloads, provokes neutrals, heals, and respawns', () => {
  const seed = 20261204;
  const world = new GameWorld({ seed });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  for (const entry of ROSTER) {
    assert.equal(world.evalScript(entry.source, `${entry.id}.scl`).ok, true);
  }

  const mgr = new OpenWorldManager(seed);
  mgr.attach(world);

  const player = world.spawnBeing(ROSTER[0].id, {
    at: [0, sampleTerrainHeight(seed, 0, 2.0), 2.0],
    yawDeg: 180,
    isPlayer: true,
    faction: 'player',
  });

  const first = mgr.update(world, player.x, player.z, { maxSpawns: 12 });
  const expectedChunks = (STREAM_RADIUS * 2 + 1) ** 2;
  assert.equal(mgr.loadedChunks.size, expectedChunks, `expected ${expectedChunks} streamed chunks`);
  assert.equal(first.currentBiome, 'meadow');
  assert.ok(world.externalColliders.length > 0, 'expected streamed external colliders');

  // 1. Recruit starter friendly guide & verify +25% HP gift
  const friend = [...world.entities.values()].find(
    (e) => e.id !== player.id && e.disposition === 'friendly' && e.alive,
  );
  assert.ok(friend, 'expected starter friendly creature at origin');
  player.hp = Math.round(player.maxHp * 0.5);
  const hpBefore = player.hp;
  const recruitMsg = mgr.interact(world, { kind: 'creature', dist: 1.5, entity: friend });
  assert.ok(recruitMsg && recruitMsg.includes('joined your party'), `unexpected recruit msg: ${recruitMsg}`);
  assert.equal(friend.recruited, true);
  assert.equal(friend.faction, 'ally');
  assert.ok(player.hp > hpBefore, 'recruiting a friend should grant +25% HP gift');
  assert.equal(mgr.getParty(world).length, 1);
  assert.ok(MAX_PARTY_SIZE === 3);

  // 2. Neutral creature starts peaceful and flips provoked=true when damaged by player
  const neutral = [...world.entities.values()].find(
    (e) => e.id !== player.id && e.disposition === 'neutral' && e.alive,
  );
  assert.ok(neutral, 'expected starter neutral creature at origin');
  assert.equal(neutral.provoked, false);
  // Friendly fire check: player attacking ally should not hurt ally; player attacking neutral should provoke it
  const friendHp = friend.hp;
  friend.x = player.x;
  friend.z = player.z - 1.4;
  neutral.x = player.x;
  neutral.z = player.z - 1.6;
  player.yaw = Math.PI; // face -Z toward both
  world.step({ ...EMPTY_PLAYER_INPUT, primary: true });
  for (let i = 0; i < 25; i++) world.step(EMPTY_PLAYER_INPUT);
  assert.equal(friend.hp, friendHp, 'recruited ally must not take friendly-fire damage from player');
  assert.equal(neutral.provoked, true, 'hitting a neutral creature must provoke it');

  // 3. Rest at starter healing campfire -> restores player + party HP and updates respawn checkpoint
  const campPoi = mgr.loadedChunks.get('0,0')?.pois.find((p) => p.canHeal);
  assert.ok(campPoi, 'expected healing campfire POI in (0,0)');
  player.hp = 12;
  friend.hp = 10;
  mgr.interact(world, { kind: 'poi', dist: 1.5, poi: campPoi });
  assert.equal(player.hp, player.maxHp);
  assert.equal(friend.hp, friend.maxHp);
  assert.equal(mgr.respawnPos[0], campPoi.x);

  // 4. Mark an entity editedInWorld, travel 160m away so (0,0) unloads -> companion & edited creature survive, other wilds despawn
  const uneditedWildsBefore = [...world.entities.values()].filter(
    (e) => e.id !== player.id && !e.recruited && !e.editedInWorld && e.originChunkKey === '0,0',
  );
  assert.ok(uneditedWildsBefore.length >= 1);
  player.x = 160;
  player.z = 0;
  player.y = sampleTerrainHeight(seed, player.x, player.z);
  mgr.update(world, player.x, player.z, { maxSpawns: 0 });
  assert.equal(mgr.loadedChunks.has('0,0'), false, 'origin chunk (0,0) should unload when 160m away');
  assert.equal(mgr.loadedChunks.size, expectedChunks);
  assert.equal(world.entities.has(friend.id), true, 'recruited companion must NOT despawn when origin chunk unloads');
  for (const gone of uneditedWildsBefore) {
    assert.equal(world.entities.has(gone.id), false, `far unrecruited wild ${gone.name} should despawn`);
  }

  // Stepping across an AI brain tick should warp far-behind companion near player (>36m leash warp)
  for (let i = 0; i < 20; i++) world.step(EMPTY_PLAYER_INPUT);
  assert.ok(Math.hypot(friend.x - player.x, friend.z - player.z) < 20, 'companion should warp to stay near player');

  // 5. Defeat player and verify checkpoint respawn
  player.hp = 0;
  player.alive = false;
  mgr.respawnPlayer(world);
  assert.equal(player.alive, true);
  assert.equal(player.hp, player.maxHp);
  assert.equal(player.x, mgr.respawnPos[0]);
  assert.equal(player.z, mgr.respawnPos[2]);

  // Detach restores arena mode cleanly
  mgr.detach(world);
  assert.equal(world.openWorldMode, false);
  assert.equal(world.externalHeightFn, null);
  assert.equal(world.externalColliders.length, 0);
});
