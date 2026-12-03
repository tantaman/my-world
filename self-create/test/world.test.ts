import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_PLAYER_INPUT, GameWorld } from '../src/sim/index.ts';
import { formatDiagnostic } from '../src/lang/index.ts';
import { DEFAULT_WORLD_PRESET, WORLD_PRESETS, WORKSHOP_ARENA_PRESET, findWorldPreset } from '../src/world-map.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { tokenizeScl } from '../src/ui/scl-highlight.ts';

test('Corner Market Plaza SCL world compiles cleanly, tokenizes without drift, and exposes colliders & signs', () => {
  const tokens = tokenizeScl(DEFAULT_WORLD_PRESET.source);
  assert.equal(tokens.map((t) => t.text).join(''), DEFAULT_WORLD_PRESET.source);

  const world = new GameWorld({ seed: 101 });
  const res = world.evalScript(DEFAULT_WORLD_PRESET.source, 'corner-market.scl');
  assert.equal(res.ok, true, res.ok ? '' : formatDiagnostic(res.error));

  const w = world.activeWorld;
  assert.ok(w !== null, 'activeWorld should be set by defworld');
  assert.equal(w.id, 'world/corner-market');
  assert.ok(w.blocks.length > 150, `expected rich diorama (>150 blocks), got ${w.blocks.length}`);
  assert.ok(w.colliders.length >= 20, `expected solid colliders, got ${w.colliders.length}`);
  assert.ok(w.blocks.some((b) => b.kind === 'sign' && b.text === '超级市'), 'expected hero rooftop signboard');
  assert.ok(w.blocks.some((b) => b.kind === 'form'), 'expected embedded Form-DSL SDF prop (wform)');

  // Raised tiled plaza floor height at (0, 0) should be ~0.16; open street at (0, 7) is 0; market roof at (0, -5.5) is ~2.71
  assert.ok(Math.abs(world.terrainHeightAt(0, 0) - 0.16) < 0.01);
  assert.equal(world.terrainHeightAt(0, 7.0), 0);
  assert.ok(world.terrainHeightAt(0, -5.0) > 2.5, 'expected lower market roof terrace > 2.5m');

  // West delivery stairs should step up monotonically (each step <= 0.44m auto step-up) to the ~2.68m landing
  let prevH = 0.16;
  for (let s = 0; s < 6; s++) {
    const z = -8.4 + (0.9 + s * -0.68);
    const h = world.terrainHeightAt(-6.0, z, 0.25, prevH + 0.44);
    assert.ok(h > prevH + 0.35 && h <= prevH + 0.44, `stair ${s} jump invalid: ${prevH} -> ${h}`);
    prevH = h;
  }
});

test('solid world colliders block movement, auto step-up low curbs, support elevated platforms, and stop projectiles', () => {
  const world = new GameWorld({ seed: 7 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[0].source).ok, true); // Sprocket Frog

  const mapRes = world.evalScript(`
    (defworld :world/test-box
      {:name "Test"
       :bounds [-12 12 -12 12]
       :blocks
       [(wbox [6 0.20 6] {:base [0 0 -4] :solid true :blocks-proj false})
        (wbox [2 3.0 1.2] {:base [0 0 3.0] :solid true :blocks-proj true})
        (wbox [3 1.5 3] {:base [6 0 0] :solid true})]})
  `);
  assert.equal(mapRes.ok, true, mapRes.ok ? '' : formatDiagnostic(mapRes.error));

  const frog = world.spawnBeing(ROSTER[0].id, { at: [0, 0, 0], yawDeg: 0, isPlayer: true, faction: 'player' });

  // Walk north onto the 0.20m raised curb -> automatic smooth step-up!
  for (let i = 0; i < 45; i++) {
    world.step({ ...EMPTY_PLAYER_INPUT, moveZ: -1 });
  }
  assert.ok(Math.abs(frog.y - 0.20) < 0.01, `expected step-up to 0.20m, got ${frog.y}`);

  // Walk south into the 3m-tall solid wall at z = [2.4..3.6] -> blocked before z = 2.4 - radius!
  for (let i = 0; i < 120; i++) {
    world.step({ ...EMPTY_PLAYER_INPUT, moveZ: 1 });
  }
  assert.ok(frog.z <= 2.4 - frog.blueprint.stats.radius + 0.05, `expected blocked by wall, got z=${frog.z}`);

  // Fire projectile straight into the wall -> should burst & disappear against solid cover!
  frog.yaw = 0; // +Z toward wall
  world.step({ ...EMPTY_PLAYER_INPUT, secondary: true, aimYaw: 0 });
  let sawBurst = false;
  for (let i = 0; i < 30; i++) {
    world.step(EMPTY_PLAYER_INPUT);
    for (const ev of world.drainEvents()) {
      if (ev.kind === 'burst') sawBurst = true;
    }
  }
  assert.equal(sawBurst, true, 'projectile should burst when hitting solid world wall');
  assert.equal(world.projectiles.size, 0, 'projectile should be consumed on wall hit');

  // Spawn idle ally above the 1.5m platform -> lands on top of it at y = 1.5 without walking off!
  const topBot = world.spawnBeing(ROSTER[0].id, { at: [6, 3.0, 0], faction: 'player' });
  topBot.grounded = false;
  for (let i = 0; i < 60; i++) world.step(EMPTY_PLAYER_INPUT);
  assert.ok(Math.abs(topBot.y - 1.5) < 0.01, `expected landing on 1.5m platform, got ${topBot.y}`);
});

test('transactional rollback preserves activeWorld on invalid defworld and world/add-block appends live', () => {
  const world = new GameWorld({ seed: 9 });
  assert.equal(world.evalScript(DEFAULT_WORLD_PRESET.source).ok, true);
  const orig = world.activeWorld!;
  const origCount = orig.blocks.length;

  const bad = world.evalScript(`
    (defworld :world/corner-market {:blocks [(wbox [-2 1 1] {:base [0 0 0]})]})
  `);
  assert.equal(bad.ok, false);
  assert.equal(world.activeWorld, orig, 'failed defworld must roll back activeWorld');

  const addRes = world.evalScript(`
    (world/add-block (wbox [2 1 2] {:base [0 0 5] :solid true}))
  `);
  assert.equal(addRes.ok, true, addRes.ok ? '' : formatDiagnostic(addRes.error));
  assert.equal(world.activeWorld!.blocks.length, origCount + 1);

  const thRes = world.evalScript(`(world/terrain-height [0 5])`);
  assert.equal(thRes.ok, true);
  if (thRes.ok && thRes.value.tag === 'float') {
    assert.ok(Math.abs(thRes.value.value - 1.0) < 0.01);
  }
});

test('AI-vs-AI battle runs cleanly inside Corner Market Plaza with zero warnings', () => {
  const world = new GameWorld({ seed: 2026 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[0].source).ok, true);
  assert.equal(world.evalScript(ROSTER[1].source).ok, true);
  assert.equal(world.evalScript(DEFAULT_WORLD_PRESET.source).ok, true);

  const sp = world.activeWorld!.spawns;
  const f1 = world.spawnBeing(ROSTER[0].id, { at: sp.ai1.at, yawDeg: sp.ai1.yawDeg, faction: 'player' });
  const f2 = world.spawnBeing(ROSTER[1].id, { at: sp.ai2.at, yawDeg: sp.ai2.yawDeg, faction: 'enemy' });

  for (let i = 0; i < 300; i++) {
    world.step(EMPTY_PLAYER_INPUT);
    world.drainEvents();
  }
  assert.equal(world.warnings.length, 0, `warnings: ${world.warnings.join('; ')}`);
  assert.ok(f1.hp < f1.maxHp || f2.hp < f2.maxHp, 'expected fighters to deal damage inside Corner Market Plaza');
});

test('Classic Arena SCL preset compiles with circular bounds and switches cleanly with Corner Market Plaza', () => {
  const tokens = tokenizeScl(WORKSHOP_ARENA_PRESET.source);
  assert.equal(tokens.map((t) => t.text).join(''), WORKSHOP_ARENA_PRESET.source);
  assert.equal(findWorldPreset('arena')?.id, 'world/workshop-arena');
  assert.equal(findWorldPreset('market')?.id, 'world/corner-market');

  const world = new GameWorld({ seed: 42 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[0].source).ok, true);

  for (const preset of WORLD_PRESETS) {
    const res = world.evalScript(preset.source, `${preset.id}.scl`);
    assert.equal(res.ok, true, res.ok ? '' : formatDiagnostic(res.error));
  }
  assert.equal(world.setActiveWorld(WORKSHOP_ARENA_PRESET.id), true);
  assert.equal(world.activeWorld?.id, 'world/workshop-arena');
  assert.equal(world.activeWorld?.radius, 15);
  assert.equal(world.activeWorld?.colliders.length, 8);
  assert.equal(world.terrainHeightAt(0, 0), 0);

  // Verify true circular ring containment (diagonal corner (15, 15) must clamp to radius - entR!)
  const frog = world.spawnBeing(ROSTER[0].id, { at: [14, 0, 14], yawDeg: 0, isPlayer: true, faction: 'player' });
  world.step(EMPTY_PLAYER_INPUT);
  const distFromCenter = Math.hypot(frog.x, frog.z);
  assert.ok(distFromCenter <= 15 - frog.blueprint.stats.radius + 0.01, `expected circular clamp, got r=${distFromCenter}`);

  // Switch cleanly back to Corner Market Plaza
  assert.equal(world.setActiveWorld(DEFAULT_WORLD_PRESET.id), true);
  assert.equal(world.activeWorld?.id, 'world/corner-market');
  assert.equal(world.activeWorld?.radius, null);
});
