import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_PLAYER_INPUT, GameWorld } from '../src/sim/index.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { OpenWorldManager, sampleTerrainHeight } from '../src/world/index.ts';
import { GamepadManager, applyRadialDeadzone, formatPadShortLabel, resolveSelectSlotForPad } from '../src/input/gamepad.ts';
import type { GamepadButtonLike, GamepadLike } from '../src/input/gamepad.ts';

function makeFakePad(
  index: number,
  opts: {
    id?: string;
    connected?: boolean;
    axes?: number[];
    down?: number[];
    triggers?: { lt?: number; rt?: number };
    rumbleLog?: unknown[];
  } = {},
): GamepadLike {
  const downSet = new Set(opts.down ?? []);
  const buttons: GamepadButtonLike[] = Array.from({ length: 16 }, (_, i) => {
    if (i === 6 && opts.triggers?.lt !== undefined) {
      return { pressed: opts.triggers.lt >= 0.5, value: opts.triggers.lt };
    }
    if (i === 7 && opts.triggers?.rt !== undefined) {
      return { pressed: opts.triggers.rt >= 0.5, value: opts.triggers.rt };
    }
    const p = downSet.has(i);
    return { pressed: p, value: p ? 1 : 0 };
  });
  return {
    id: opts.id ?? `Xbox Wireless Controller (Vendor: 045e Product: 0b13) #${index}`,
    index,
    connected: opts.connected ?? true,
    mapping: 'standard',
    axes: opts.axes ?? [0, 0, 0, 0],
    buttons,
    vibrationActuator: opts.rumbleLog
      ? {
          playEffect: async (type, params) => {
            opts.rumbleLog!.push({ type, ...params });
          },
        }
      : null,
  };
}

test('GamepadManager applies radial deadzone, D-pad override, 120Hz press latching, menu repeat, and rumble', () => {
  assert.deepEqual(applyRadialDeadzone(0.1, -0.1, 0.18), [0, 0]);
  const [rx, ry] = applyRadialDeadzone(1, 0, 0.2);
  assert.ok(Math.abs(rx - 1) < 1e-6 && Math.abs(ry) < 1e-6);
  const [mx] = applyRadialDeadzone(0.6, 0, 0.2);
  assert.ok(Math.abs(mx - 0.5) < 1e-6, `expected 0.5 rescaled, got ${mx}`);
  assert.equal(formatPadShortLabel('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)'), 'DualSense Wireless Contro…');

  const rumbleLog: unknown[] = [];
  let pads: (GamepadLike | null)[] = [makeFakePad(0, { axes: [0.1, -0.05, 0.8, 0], rumbleLog })];
  const mgr = new GamepadManager({ getGamepads: () => pads, eventTarget: null });

  const p0 = mgr.poll(1 / 120);
  assert.equal(p0.connectedCount, 1);
  assert.equal(p0.prevConnectedCount, 0);
  assert.equal(p0.changed, true);

  // Sub-deadzone left stick = 0, active right stick > 0
  let tick = mgr.consumeCombatTick(0);
  assert.equal(tick.moveX, 0);
  assert.equal(tick.moveForward, 0);
  assert.ok(tick.camYaw > 0.7);

  // Simulate 120Hz quick tap (pressed on frame 1, released on frame 2 BEFORE 60Hz sim consume!)
  pads = [makeFakePad(0, { down: [0, 2, 4, 8, 9], triggers: { lt: 0.7 }, axes: [0, -1, 0, 0], rumbleLog })];
  mgr.poll(1 / 120);
  pads = [makeFakePad(0, { down: [], axes: [0, -1, 0, 0], rumbleLog })];
  mgr.poll(1 / 120);

  tick = mgr.consumeCombatTick(0);
  assert.equal(tick.jump, true, '120Hz tap on A must stay latched until sim consume');
  assert.equal(tick.primary, true, '120Hz tap on X must stay latched');
  assert.equal(tick.secondary, true, 'analog LT trigger >= 0.45 must latch secondary');
  assert.ok(tick.moveForward > 0.99, 'raw axis -1 up must invert to +1 forward');

  // Next consume has cleared rising-edge latches
  const tick2 = mgr.consumeCombatTick(0);
  assert.equal(tick2.jump, false);
  assert.equal(tick2.primary, false);
  assert.equal(tick2.secondary, false);

  // Meta latches (LB interact, Back inspect, Start) are independently consumed
  const meta = mgr.consumeMetaActions(0);
  assert.deepEqual(meta, { interact: true, inspect: true, start: true });
  assert.deepEqual(mgr.consumeMetaActions(0), { interact: false, inspect: false, start: false });

  // D-pad overrides stick and triggers menu repeat after initial delay
  pads = [makeFakePad(0, { down: [15], axes: [-0.9, 0, 0, 0], rumbleLog })]; // D-pad Right
  const nav1 = mgr.poll(0.016);
  assert.equal(nav1.menuEvents.some((e) => e.slot === 0 && e.kind === 'right'), true);
  assert.equal(mgr.consumeCombatTick(0).moveX, 1);

  // Hold past MENU_REPEAT_INITIAL_S (0.30s) in small clamped steps
  let repeated = false;
  for (let i = 0; i < 6; i++) {
    const r = mgr.poll(0.08);
    if (r.menuEvents.some((e) => e.kind === 'right')) repeated = true;
  }
  assert.equal(repeated, true, 'holding D-pad right should emit menu repeat event');

  // Safe optional rumble
  mgr.rumble(0, 0.5, 0.3, 120);
  assert.equal(rumbleLog.length, 1);
  mgr.dispose();
});

test('GamepadManager hot-plug transitions 0 -> 1 -> 2 -> 1 -> 0 promote remaining pad to slot 0', () => {
  let pads: (GamepadLike | null)[] = [];
  const mgr = new GamepadManager({ getGamepads: () => pads, eventTarget: null });

  assert.equal(mgr.poll(0.016).connectedCount, 0);

  // Connect pad index 2 -> slot 0
  pads = [null, null, makeFakePad(2, { id: 'Pad Alpha' })];
  const r1 = mgr.poll(0.016);
  assert.equal(r1.connectedCount, 1);
  assert.equal(r1.changed, true);
  assert.equal(mgr.getSlotInfos()[0].padIndex, 2);

  // Connect pad index 0 -> slot 1 (keeps existing pad index 2 pinned in slot 0!)
  pads = [makeFakePad(0, { id: 'Pad Beta' }), null, makeFakePad(2, { id: 'Pad Alpha' })];
  const r2 = mgr.poll(0.016);
  assert.equal(r2.connectedCount, 2);
  assert.equal(r2.prevConnectedCount, 1);
  assert.deepEqual(mgr.getSlotInfos().map((i) => i.padIndex), [2, 0]);

  // Disconnect pad index 2 (slot 0) -> Pad Beta promotes cleanly to slot 0 for solo 1P control!
  pads = [makeFakePad(0, { id: 'Pad Beta' }), null, null];
  const r3 = mgr.poll(0.016);
  assert.equal(r3.connectedCount, 1);
  assert.equal(r3.prevConnectedCount, 2);
  assert.equal(mgr.getSlotInfos()[0].padIndex, 0);
  assert.equal(mgr.isSlotConnected(1), false);

  // Disconnect last pad -> 0
  pads = [];
  const r4 = mgr.poll(0.016);
  assert.equal(r4.connectedCount, 0);
  assert.equal(r4.prevConnectedCount, 1);

  // Character-select ownership: every gamepad strictly edits only its own human slot
  assert.equal(resolveSelectSlotForPad(0, 0, '1p-ai'), null);
  assert.equal(resolveSelectSlotForPad(0, 1, '1p-ai'), 1);
  assert.equal(resolveSelectSlotForPad(1, 1, '1p-ai'), null);
  assert.equal(resolveSelectSlotForPad(0, 1, '1p-2p'), 2); // KB=1P, single pad=2P
  assert.equal(resolveSelectSlotForPad(0, 2, '1p-2p'), 1);
  assert.equal(resolveSelectSlotForPad(1, 2, '1p-2p'), 2);
  assert.equal(resolveSelectSlotForPad(0, 2, '1p-ai'), 1);
  assert.equal(resolveSelectSlotForPad(1, 2, '1p-ai'), null);
  assert.equal(resolveSelectSlotForPad(0, 2, 'ai-ai'), null);
  assert.equal(resolveSelectSlotForPad(1, 2, 'ai-ai'), null);
});

test('GameWorld 1P vs 2P Arena disables AI for both fighters, moves independently, and buffers both during hitstop', () => {
  const world = new GameWorld({ seed: 42 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[0].source).ok, true);
  assert.equal(world.evalScript(ROSTER[1].source).ok, true);

  const p1 = world.spawnBeing(ROSTER[0].id, { at: [-3, 0, 0], yawDeg: 90, playerSlot: 1, faction: 'player' });
  const p2 = world.spawnBeing(ROSTER[1].id, { at: [3, 0, 0], yawDeg: -90, playerSlot: 2, faction: 'enemy' });
  assert.equal(world.isHumanPlayer(p1.id), true);
  assert.equal(world.isHumanPlayer(p2.id), true);
  assert.equal(world.getPlayers().length, 2);

  // With empty inputs, neither human fighter should be moved or triggered by AI brain
  const x1Start = p1.x;
  const x2Start = p2.x;
  for (let i = 0; i < 30; i++) world.step(EMPTY_PLAYER_INPUT, EMPTY_PLAYER_INPUT);
  assert.ok(Math.abs(p1.x - x1Start) < 0.01, 'P1 should remain idle without input');
  assert.ok(Math.abs(p2.x - x2Start) < 0.01, 'P2 should remain idle without input');

  // Move P1 +Z and P2 -Z simultaneously
  for (let i = 0; i < 15; i++) {
    world.step(
      { ...EMPTY_PLAYER_INPUT, moveZ: 1 },
      { ...EMPTY_PLAYER_INPUT, moveZ: -1 },
    );
  }
  assert.ok(p1.z > 0.3, `expected P1 to move +Z, got ${p1.z}`);
  assert.ok(p2.z < -0.3, `expected P2 to move -Z, got ${p2.z}`);

  // Independent 10-tick hitstop input buffering for both P1 and P2
  world.hitstopTicks = 3;
  world.step(
    { ...EMPTY_PLAYER_INPUT, primary: true },
    { ...EMPTY_PLAYER_INPUT, secondary: true },
  );
  for (let i = 0; i < 4; i++) world.step(EMPTY_PLAYER_INPUT, EMPTY_PLAYER_INPUT);
  assert.ok(p1.activeAbility !== null, 'P1 buffered primary should fire after hitstop');
  assert.ok(p2.activeAbility !== null, 'P2 buffered secondary should fire after hitstop');

  // P1 & P2 in opposing Arena factions can damage each other directly
  p1.activeAbility = null;
  p1.cooldowns.clear();
  p1.x = 0; p1.z = 0; p1.yaw = Math.PI / 2;
  p2.x = 1.5; p2.z = 0; p2.hp = p2.maxHp;
  world.step({ ...EMPTY_PLAYER_INPUT, primary: true }, EMPTY_PLAYER_INPUT);
  for (let i = 0; i < 20; i++) world.step(EMPTY_PLAYER_INPUT, EMPTY_PLAYER_INPUT);
  assert.ok(p2.hp < p2.maxHp, 'P1 melee attack should damage human P2 in 1v1 Arena');
});

test('Explore 2P co-op blocks friendly fire, preserves P2 across chunk unloads, tethers, revives, and heals both', () => {
  const seed = 20261204;
  const world = new GameWorld({ seed });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[0].source).ok, true);
  assert.equal(world.evalScript(ROSTER[1].source).ok, true);

  const mgr = new OpenWorldManager(seed);
  mgr.attach(world);

  const p1 = world.spawnBeing(ROSTER[0].id, {
    at: [0, sampleTerrainHeight(seed, 0, 2.0), 2.0],
    yawDeg: 180,
    playerSlot: 1,
    faction: 'player',
  });
  const p2 = world.spawnBeing(ROSTER[1].id, {
    at: [0, sampleTerrainHeight(seed, 0, 0.5), 0.5],
    yawDeg: 180,
    playerSlot: 2,
    faction: 'player',
  });
  mgr.update(world, 0, 1.2, { maxSpawns: 8 });

  // 1. Zero friendly fire between co-op P1 and P2
  const p2Hp0 = p2.hp;
  world.step({ ...EMPTY_PLAYER_INPUT, primary: true }, EMPTY_PLAYER_INPUT);
  for (let i = 0; i < 20; i++) world.step(EMPTY_PLAYER_INPUT, EMPTY_PLAYER_INPUT);
  assert.equal(p2.hp, p2Hp0, 'co-op P1 must not deal friendly fire to P2');

  // 2. Downed P2 is prioritized as a 'revive' interaction and restored at 60% HP by P1
  p2.alive = false;
  p2.hp = 0;
  p2.deathTime = 6.0; // well past 4s NPC corpse cleanup threshold
  mgr.update(world, p1.x, p1.z, { maxSpawns: 0 });
  assert.equal(world.entities.has(p2.id), true, 'downed human P2 must never be cleaned up as an NPC corpse');

  const revTarget = mgr.findNearestInteractable(world, 5.6, p1);
  assert.equal(revTarget?.kind, 'revive');
  assert.equal(revTarget?.entity?.id, p2.id);
  const revMsg = mgr.interact(world, revTarget!, p1);
  assert.ok(revMsg?.includes('revived'));
  assert.equal(p2.alive, true);
  assert.ok(p2.hp >= Math.round(p2.maxHp * 0.55));

  // 3. Resting at campfire heals & revives BOTH players
  const camp = mgr.loadedChunks.get('0,0')?.pois.find((p) => p.canHeal);
  assert.ok(camp);
  p1.hp = 20;
  p2.alive = false;
  p2.hp = 0;
  mgr.interact(world, { kind: 'poi', dist: 1.5, poi: camp }, p1);
  assert.equal(p1.hp, p1.maxHp);
  assert.equal(p2.alive, true);
  assert.equal(p2.hp, p2.maxHp);

  // 4. Chunk unload & co-op tether warp keep P2 beside P1 when traveling far
  p1.x = 140;
  p1.z = 0;
  p1.y = sampleTerrainHeight(seed, 140, 0);
  mgr.update(world, p1.x, p1.z, { maxSpawns: 0 });
  assert.equal(world.entities.has(p2.id), true, 'P2 must survive chunk unload');
  mgr.enforceCoopTether(world);
  assert.ok(Math.hypot(p2.x - p1.x, p2.z - p1.z) < 5, 'P2 should warp beside P1 beyond warpDist');

  // 5. respawnPlayer restores both players together at checkpoint
  p1.alive = false; p1.hp = 0;
  p2.alive = false; p2.hp = 0;
  mgr.respawnPlayer(world);
  assert.equal(p1.alive && p2.alive, true);
  assert.equal(p1.hp, p1.maxHp);
  assert.equal(p2.hp, p2.maxHp);
});
