import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, collectAudioCuesInRange, evaluateCutscene, meshSdfParts } from '../src/sim/index.ts';
import type { CompiledRigPart } from '../src/ir/index.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { TICK_SCENE_PRESET, findScenePreset } from '../src/scenes/index.ts';
import { tokenizeScl } from '../src/ui/scl-highlight.ts';

test('Tick cast, world set, and 52s defscene tokenize without drift, compile, and mesh cleanly', () => {
  for (const [label, src] of [
    ['cast', TICK_SCENE_PRESET.castSource],
    ['world', TICK_SCENE_PRESET.worldSource],
    ['scene', TICK_SCENE_PRESET.sceneSource],
  ] as const) {
    const toks = tokenizeScl(src);
    assert.equal(toks.map((t) => t.text).join(''), src, `${label} tokenizer drift`);
  }

  const world = new GameWorld({ seed: 2026 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL, 'shared-audio.scl').ok, true);
  // Load cameo roster characters referenced by the scene
  for (const cameoId of ['being/sprocket-frog', 'being/magma-kettle', 'being/toaster-knight']) {
    const entry = ROSTER.find((r) => r.id === cameoId)!;
    const r = world.evalScript(entry.source, `${cameoId}.scl`);
    assert.equal(r.ok, true, r.ok ? '' : formatDiagnostic(r.error));
  }

  const cRes = world.evalScript(TICK_SCENE_PRESET.castSource, 'tick-cast.scl');
  assert.equal(cRes.ok, true, cRes.ok ? '' : formatDiagnostic(cRes.error));

  const wRes = world.evalScript(TICK_SCENE_PRESET.worldSource, 'tick-world.scl');
  assert.equal(wRes.ok, true, wRes.ok ? '' : formatDiagnostic(wRes.error));

  const sRes = world.evalScript(TICK_SCENE_PRESET.sceneSource, 'tick-scene.scl');
  assert.equal(sRes.ok, true, sRes.ok ? '' : formatDiagnostic(sRes.error));

  const scene = world.blueprints.scenes.get('scene/tick-rindle');
  assert.ok(scene, 'expected :scene/tick-rindle to register');
  assert.equal(scene.duration, 52.0);
  assert.equal(scene.fps, 24);
  assert.equal(scene.shots.length, 13);
  assert.equal(scene.worldId, 'world/tick-market-plaza');
  assert.ok(world.blueprints.worlds.has('world/tick-market-plaza'));

  // Every cast blueprint must exist & mesh cleanly with substantial triangle count
  const countTris = (part: CompiledRigPart): number => {
    let n = 0;
    if (part.sdfParts.length > 0) {
      for (const m of meshSdfParts(part.sdfParts, { resolution: 20 })) n += m.triangleCount;
    }
    for (const j of part.joints) n += countTris(j.child);
    return n;
  };
  for (const member of scene.cast.values()) {
    const bp = world.blueprints.beings.get(member.beingId);
    assert.ok(bp, `Missing cast blueprint :${member.beingId}`);
    if (member.beingId === 'being/tick' || member.beingId === 'being/teal-bot') {
      const tris = countTris(bp.body);
      assert.ok(tris > 1200, `${member.beingId} expected >1200 tris, got ${tris}`);
    }
  }

  // Every shot boundary is contiguous from 0.00 to 52.00
  assert.equal(scene.shots[0].from, 0);
  for (let i = 1; i < scene.shots.length; i++) {
    assert.ok(
      Math.abs(scene.shots[i].from - scene.shots[i - 1].to) < 1e-6,
      `gap between shot ${scene.shots[i - 1].id} and ${scene.shots[i].id}`,
    );
  }
  assert.equal(scene.shots[scene.shots.length - 1].to, 52.0);

  // Every audio cue references a registered defsound
  for (const cue of scene.cues) {
    assert.ok(world.blueprints.sounds.has(cue.soundId), `Unknown sound cue :${cue.soundId}`);
  }
});

test('evaluateCutscene is strictly deterministic across random seeks and verifies crossfades, pings, and end card', () => {
  const world = new GameWorld({ seed: 7 });
  assert.equal(world.evalScript(TICK_SCENE_PRESET.castSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.worldSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.sceneSource).ok, true);
  const scene = world.blueprints.scenes.get('scene/tick-rindle')!;

  const sampleTimes = [0, 0.2, 2.0, 4.05, 5.28, 8.8, 12.25, 15.1, 18.0, 22.0, 24.7, 26.5, 28.2, 29.9, 34.2, 38.2, 43.6, 47.0, 49.5, 51.9];
  for (const t of sampleTimes) {
    const a = evaluateCutscene(scene, t);
    const b = evaluateCutscene(scene, t);
    assert.equal(a.shot.id, b.shot.id);
    assert.deepEqual(a.camera, b.camera);
    assert.deepEqual(a.atmosphere, b.atmosphere);
    assert.equal(a.actors.length, b.actors.length);
    assert.equal(a.props.length, b.props.length);
  }

  // Opening fade-in and closing fade-out
  assert.equal(evaluateCutscene(scene, 0).fadeAlpha, 1);
  assert.equal(evaluateCutscene(scene, 1.0).fadeAlpha, 0);
  assert.ok(evaluateCutscene(scene, 51.95).fadeAlpha > 0.9);

  // Shot 08 crossfade starts below 1 and ramps to 1
  const s8Start = evaluateCutscene(scene, 24.65);
  assert.equal(s8Start.shot.id, '08');
  assert.ok(s8Start.xfadeAlpha > 0 && s8Start.xfadeAlpha < 1);
  assert.equal(evaluateCutscene(scene, 25.5).xfadeAlpha, 1);

  // Shot 09 golden bloom decay + ping at +1.70s (= 29.85s)
  const s9Flash = evaluateCutscene(scene, 28.20);
  assert.ok(s9Flash.flashes.length > 0 && s9Flash.flashes[0].alpha > 0.4);
  const s9Ping = evaluateCutscene(scene, 30.10);
  assert.equal(s9Ping.pings.length, 1);
  assert.equal(s9Ping.pings[0].targetProp, 'rindle-tile');

  // Shot 10 hides Tick's head timer (:timer)
  const s10 = evaluateCutscene(scene, 34.0);
  const tick10 = s10.actors.find((a) => a.id === 'tick')!;
  assert.ok(tick10.hideJoints.includes('timer'));

  // Shot 11 live card ping at +1.15s (= 38.10s)
  const s11Ping = evaluateCutscene(scene, 38.30);
  assert.equal(s11Ping.pings.length, 1);
  assert.equal(s11Ping.pings[0].targetProp, 'card-macro');

  // Shot 13 renders the Rindle vector end card
  const s13 = evaluateCutscene(scene, 49.0);
  assert.equal(s13.shot.id, '13');
  assert.ok(s13.endCard !== null);
  assert.equal(s13.endCard.headline, 'Stop polling. Stop stitching.');
  assert.equal(s13.endCard.badge, 'rindle.sh');

  // Audio cue stepping fires every cue exactly once across contiguous slices
  let fired = 0;
  let prev = 0;
  for (let i = 1; i <= 520; i++) {
    const next = i * 0.1;
    fired += collectAudioCuesInRange(scene, prev, next, i === 1).length;
    prev = next;
  }
  assert.equal(fired, scene.cues.length);
});

test('defscene validates unknown actors/props/easings transactionally and exposes world/play-scene builtins', () => {
  const world = new GameWorld({ seed: 11 });
  assert.equal(world.evalScript(TICK_SCENE_PRESET.sceneSource).ok, true);
  const orig = world.blueprints.scenes.get('scene/tick-rindle')!;

  // Unknown cast member inside a shot must roll back
  const badActor = world.evalScript(`
    (defscene :scene/tick-rindle
      {:cast {} :shots [(shot :01 {:from 0 :to 2 :actors {:ghost {:at [0 0 0]}}})]})
  `);
  assert.equal(badActor.ok, false);
  assert.equal(world.blueprints.scenes.get('scene/tick-rindle'), orig);

  // Unknown easing keyword must fail cleanly
  const badEase = world.evalScript(`
    (defscene :scene/bad-ease
      {:shots [(shot :01 {:from 0 :to 2 :camera {:fov [(kf 0 30) (kf 2 40 :warp-speed)]}})]})
  `);
  assert.equal(badEase.ok, false);
  assert.equal(world.blueprints.scenes.has('scene/bad-ease'), false);

  // world/scenes and world/play-scene emit scene-control event
  world.drainEvents();
  const playRes = world.evalScript(`(world/play-scene :scene/tick-rindle 28.15)`);
  assert.equal(playRes.ok, true);
  const evs = world.drainEvents();
  assert.ok(evs.some((e) => e.kind === 'scene-control' && e.action === 'play' && e.sceneId === 'scene/tick-rindle'));

  assert.equal(findScenePreset('tick')?.id, 'scene/tick-rindle');
});
