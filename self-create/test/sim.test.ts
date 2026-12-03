import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_PLAYER_INPUT, GameWorld, meshSdfParts } from '../src/sim/index.ts';
import { formatDiagnostic } from '../src/lang/index.ts';
import { STARTER_WORLD_SCL } from '../src/world-presets.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import type { CompiledRigPart } from '../src/ir/index.ts';

function bootWorld(seed = 2026): GameWorld {
  const world = new GameWorld({ seed });
  const res = world.evalScript(STARTER_WORLD_SCL, 'workshop-arena.scl');
  if (!res.ok) {
    assert.fail(`Starter world failed:\n${formatDiagnostic(res.error)}`);
  }
  return world;
}

test('starter world loads all rigged beings, abilities, projectiles, and sounds cleanly', () => {
  const world = bootWorld();
  assert.ok(world.blueprints.beings.has('being/tinker-goblin'));
  assert.ok(world.blueprints.beings.has('being/furnace-golem'));
  assert.ok(world.blueprints.beings.has('being/frame-spider'));
  assert.ok(world.blueprints.abilities.has('ability/wrench-swing'));
  assert.ok(world.blueprints.abilities.has('ability/furnace-slam'));
  assert.ok(world.blueprints.projectiles.has('proj/hex-bolt'));
  assert.ok(world.blueprints.sounds.has('sound/furnace-slam'));

  const player = world.getPlayer();
  assert.ok(player !== null);
  assert.equal(player.blueprintId, 'being/tinker-goblin');
  assert.equal(world.entities.size, 2);
});

test('procedural locomotion animates legs in opposing phase and triggers springy ears & jump squash', () => {
  const world = bootWorld();
  const player = world.getPlayer()!;
  const startZ = player.z;

  // Walk forward for 30 ticks
  for (let i = 0; i < 30; i++) {
    world.step({ ...EMPTY_PLAYER_INPUT, moveZ: -1 });
  }
  assert.ok(player.z < startZ - 1.5, 'Player should move forward');
  assert.ok(player.anim.gaitPhase > 1.0, 'Gait phase should advance while walking');

  const legL = player.anim.pose.joints.get('leg-left');
  const legR = player.anim.pose.joints.get('leg-right');
  assert.ok(legL && legR, 'Leg joints must be animated');
  // Opposing leg phases mean opposite signs on pitch when mid-stride
  assert.ok(Math.abs(legL[0] - legR[0]) > 0.15, 'Left and right legs should swing out of phase');

  // Jump -> airborne stretch -> land squash
  world.step({ ...EMPTY_PLAYER_INPUT, jump: true });
  assert.equal(player.grounded, false);
  assert.ok(player.anim.squashY > 1.05, 'Jump should trigger stretch');

  let peakY = 0;
  for (let i = 0; i < 60; i++) {
    world.step(EMPTY_PLAYER_INPUT);
    if (player.y > peakY) peakY = player.y;
  }
  assert.ok(peakY > 1.0, `Expected jump peak > 1m, got ${peakY}`);
  assert.equal(player.grounded, true, 'Player should land cleanly');
  assert.equal(world.warnings.length, 0, `Unexpected warnings: ${world.warnings.join('; ')}`);
});

test('full combat loop: wrench melee hits, poise stagger, phase 2 enrage, boss slam telegraph, and projectiles', () => {
  const world = bootWorld();
  const player = world.getPlayer()!;
  const boss = [...world.entities.values()].find((e) => e.tags.has('boss'))!;
  assert.ok(boss);

  // Move player right in front of the Furnace Golem facing it
  player.x = boss.x;
  player.z = boss.z + 2.5;
  player.yaw = Math.PI; // facing -Z toward boss

  const initialBossHp = boss.hp;
  let sawTelegraph = false;
  let sawStagger = false;
  let sawPhase2 = false;

  // Fight for 360 ticks (~6 seconds): repeatedly swing wrench & toss bolts
  for (let i = 0; i < 360; i++) {
    // Keep player close & facing boss, healthy for test duration
    player.hp = player.maxHp;
    const dx = boss.x - player.x;
    const dz = boss.z - player.z;
    const dist = Math.hypot(dx, dz);
    const yawToBoss = Math.atan2(dx, dz);

    world.step({
      ...EMPTY_PLAYER_INPUT,
      moveX: dist > 2.4 ? dx / dist : 0,
      moveZ: dist > 2.4 ? dz / dist : 0,
      aimYaw: yawToBoss,
      primary: i % 32 === 0,
      secondary: i % 55 === 10,
    });

    for (const ev of world.drainEvents()) {
      if (ev.kind === 'telegraph-ring') sawTelegraph = true;
    }
    if (boss.staggerTimer > 0) sawStagger = true;
    if (boss.speech?.text.includes('STOKED')) sawPhase2 = true;
  }

  assert.ok(boss.hp < initialBossHp * 0.5, `Expected boss HP < 50%, got ${boss.hp}/${initialBossHp}`);
  assert.equal(sawTelegraph, true, 'Boss should cast telegraphed Furnace Smash');
  assert.equal(sawStagger, true, 'Repeated wrench swings should break boss poise into stagger');
  assert.equal(sawPhase2, true, 'Dropping boss below 50% HP should trigger Phase 2 enrage');
  assert.equal(world.warnings.length, 0, `Unexpected handler warnings: ${world.warnings.join('; ')}`);
});

test('transactional eval rolls back invalid blueprints and hot-reload updates live instances', () => {
  const world = bootWorld();
  const boss = [...world.entities.values()].find((e) => e.tags.has('boss'))!;
  const origMaxHp = boss.maxHp;

  // Bad blueprint should roll back completely
  const bad = world.evalScript(`
    (defbeing :being/broken-bot {:stats {:hp 100}})
  `);
  assert.equal(bad.ok, false);
  assert.equal(world.blueprints.beings.has('being/broken-bot'), false);

  // Hot-reload updates live boss max HP cleanly while preserving position
  const posX = boss.x;
  const posZ = boss.z;
  const ok = world.evalScript(`
    (defbeing :being/furnace-golem
      {:name "Mega Furnace"
       :tags #{:boss}
       :stats {:hp 999 :poise 200 :speed 4.0 :radius 1.3 :faction :enemy}
       :body (part :torso {:role :torso :form (sphere 1.0)})})
    (world/hot-reload :being/furnace-golem)
  `);
  assert.equal(ok.ok, true);
  assert.equal(boss.maxHp, 999);
  assert.notEqual(boss.maxHp, origMaxHp);
  assert.equal(boss.name, 'Mega Furnace');
  assert.equal(boss.x, posX);
  assert.equal(boss.z, posZ);
});

test('simulation is strictly deterministic across independent GameWorld instances', () => {
  const runSim = () => {
    const w = bootWorld(777);
    w.evalScript('(world/spawn :being/frame-spider {:at [4 0 -2] :tag :encounter})');
    for (let i = 0; i < 200; i++) {
      w.step({
        ...EMPTY_PLAYER_INPUT,
        moveX: i < 80 ? 0.5 : -0.4,
        moveZ: -0.8,
        jump: i === 25 || i === 110,
        dash: i === 60,
        primary: i % 30 === 5,
        secondary: i % 45 === 15,
      });
      w.drainEvents();
    }
    return [...w.entities.values()].map((e) => ({
      id: e.id,
      x: e.x, y: e.y, z: e.z,
      vx: e.vx, vy: e.vy, vz: e.vz,
      yaw: e.yaw, hp: e.hp, poise: e.poise,
      gaitPhase: e.anim.gaitPhase,
      state: e.fsmState,
    }));
  };

  const a = runSim();
  const b = runSim();
  assert.deepEqual(a, b);
});

test('all 16 roster monsters load, expose 4 abilities, and mesh cleanly', () => {
  const world = new GameWorld({ seed: 42 });
  const aRes = world.evalScript(SHARED_AUDIO_SCL, 'audio.scl');
  assert.equal(aRes.ok, true, aRes.ok ? '' : formatDiagnostic(aRes.error));

  assert.equal(ROSTER.length, 16);
  const countPartTris = (part: CompiledRigPart): number => {
    let tris = 0;
    if (part.sdfParts.length > 0) {
      for (const m of meshSdfParts(part.sdfParts, { resolution: 20 })) {
        tris += m.triangleCount;
      }
    }
    for (const j of part.joints) tris += countPartTris(j.child);
    return tris;
  };

  for (const entry of ROSTER) {
    const res = world.evalScript(entry.source, `${entry.id}.scl`);
    assert.equal(res.ok, true, res.ok ? '' : `${entry.id}: ${formatDiagnostic(res.error)}`);
    const bp = world.blueprints.beings.get(entry.id);
    assert.ok(bp, `Missing blueprint ${entry.id}`);
    assert.ok(bp.abilities.length >= 4, `${entry.id} should have 4 abilities`);
    for (const abId of bp.abilities) {
      assert.ok(world.blueprints.abilities.has(abId), `${entry.id} references missing ability ${abId}`);
    }
    assert.ok(bp.brain !== null, `${entry.id} should have an AI brain`);
    const tris = countPartTris(bp.body);
    assert.ok(tris > 500, `${entry.id} produced too few triangles: ${tris}`);
  }
});

test('AI-vs-AI head-to-head matchups (including mirror match) fight cleanly with zero handler warnings', () => {
  const pairs: readonly (readonly [string, string])[] = [
    ['being/bolt-hound', 'being/drafter-bot'],
    ['being/tesla-cyclops', 'being/bramble-brute'],
    ['being/pipe-hauler', 'being/furnace-golem'],
    ['being/frame-spider', 'being/tinker-goblin'],
    ['being/toaster-knight', 'being/bubblegum-slime'],
    ['being/clockwork-owl', 'being/cactus-punk'],
    ['being/anvil-crab', 'being/volt-beetle'],
    ['being/gumball-mech', 'being/boombox-ape'],
    ['being/tinker-goblin', 'being/tinker-goblin'], // mirror match!
  ];

  for (const [id1, id2] of pairs) {
    const world = new GameWorld({ seed: 99 });
    assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
    for (const entry of ROSTER) {
      if (entry.id === id1 || entry.id === id2) {
        assert.equal(world.evalScript(entry.source).ok, true);
      }
    }
    const f1 = world.spawnBeing(id1, { at: [-3.2, 0, 0], yawDeg: 90, faction: 'player' });
    const f2 = world.spawnBeing(id2, { at: [3.2, 0, 0], yawDeg: -90, faction: 'enemy' });
    for (let i = 0; i < 300; i++) {
      world.step(EMPTY_PLAYER_INPUT);
      world.drainEvents();
    }
    assert.equal(world.warnings.length, 0, `${id1} vs ${id2} warnings: ${world.warnings.join('; ')}`);
    assert.ok(
      f1.hp < f1.maxHp || f2.hp < f2.maxHp,
      `${id1} vs ${id2} dealt no damage after 300 ticks (f1=${f1.hp}/${f1.maxHp}, f2=${f2.hp}/${f2.maxHp})`,
    );
  }
});
