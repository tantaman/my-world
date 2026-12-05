import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, collectAudioCuesInRange, evaluateCutscene, footfalls, heartbeatTimes, meshSdfParts } from '../src/sim/index.ts';
import type { CompiledRigPart } from '../src/ir/index.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { TICK_SCENE_PRESET, findScenePreset } from '../src/scenes/index.ts';
import { tokenizeScl } from '../src/ui/scl-highlight.ts';

test('Tick cast, world set, and 76s defscene tokenize without drift, compile, and mesh cleanly', () => {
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
  assert.equal(scene.duration, 76.0);
  assert.equal(scene.fps, 24);
  assert.equal(scene.shots.length, 24);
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

  // Every shot boundary is contiguous from 0.00 to 76.00
  assert.equal(scene.shots[0].from, 0);
  for (let i = 1; i < scene.shots.length; i++) {
    assert.ok(
      Math.abs(scene.shots[i].from - scene.shots[i - 1].to) < 1e-6,
      `gap between shot ${scene.shots[i - 1].id} and ${scene.shots[i].id}`,
    );
  }
  assert.equal(scene.shots[scene.shots.length - 1].to, 76.0);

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

  const sampleTimes = [0, 0.2, 2.0, 5.0, 9.9, 12.25, 15.1, 20.0, 22.0, 24.0, 26.5, 31.0, 36.0, 43.6, 49.5, 51.0, 53.5, 60.0, 62.4, 68.0, 75.9];
  for (const t of sampleTimes) {
    const a = evaluateCutscene(scene, t);
    evaluateCutscene(scene, (t * 7.3) % scene.duration); // seek elsewhere in between
    const b = evaluateCutscene(scene, t);
    assert.equal(a.shot.id, b.shot.id);
    assert.deepEqual(a.camera, b.camera);
    assert.deepEqual(a.atmosphere, b.atmosphere);
    assert.deepEqual(a.actors, b.actors);
    assert.deepEqual(a.hud, b.hud);
    assert.equal(a.props.length, b.props.length);
  }

  // Opening fade-in and closing fade-out
  assert.equal(evaluateCutscene(scene, 0).fadeAlpha, 1);
  assert.equal(evaluateCutscene(scene, 1.0).fadeAlpha, 0);
  assert.ok(evaluateCutscene(scene, 75.95).fadeAlpha > 0.9);

  // The clouds part (shot 14) out of a crossfade
  const s14Start = evaluateCutscene(scene, 50.45);
  assert.equal(s14Start.shot.id, '14');
  assert.ok(s14Start.xfadeAlpha > 0 && s14Start.xfadeAlpha < 1);
  assert.equal(evaluateCutscene(scene, 51.5).xfadeAlpha, 1);

  // Shot 15 golden bloom decay + ping at +1.70s (= 55.10s)
  const bloom = evaluateCutscene(scene, 53.45);
  assert.ok(bloom.flashes.length > 0 && bloom.flashes[0].alpha > 0.4);
  const tilePing = evaluateCutscene(scene, 55.35);
  assert.equal(tilePing.pings.length, 1);
  assert.equal(tilePing.pings[0].targetProp, 'rindle-tile');

  // Shot 16 hides Tick's head timer (:timer): it has popped off
  const popped = evaluateCutscene(scene, 60.0);
  assert.ok(popped.actors.find((a) => a.id === 'tick')!.hideJoints.includes('timer'));

  // Shot 17 live card ping at +1.15s (= 62.65s)
  const cardPing = evaluateCutscene(scene, 62.85);
  assert.equal(cardPing.pings.length, 1);
  assert.equal(cardPing.pings[0].targetProp, 'card-macro');

  // Shot 19 renders the Rindle vector end card
  const end = evaluateCutscene(scene, 75.0);
  assert.equal(end.shot.id, '19');
  assert.ok(end.endCard !== null);
  assert.equal(end.endCard.headline, 'Stop polling. Stop stitching.');
  assert.equal(end.endCard.badge, 'rindle.sh');

  // Audio cue stepping fires every cue exactly once across contiguous slices
  let fired = 0;
  let prev = 0;
  for (let i = 1; i <= 760; i++) {
    const next = i * 0.1;
    fired += collectAudioCuesInRange(scene, prev, next, i === 1).length;
    prev = next;
  }
  assert.equal(fired, scene.cues.length);
});

test("Tick's day: the notes pile up and go bad, and the live query answers it", () => {
  const world = new GameWorld({ seed: 3 });
  assert.equal(world.evalScript(TICK_SCENE_PRESET.castSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.worldSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.sceneSource).ok, true);
  const scene = world.blueprints.scenes.get('scene/tick-rindle')!;
  const hudAt = (t: number) => evaluateCutscene(scene, t).hud!;

  // The morning starts empty and calm
  assert.equal(hudAt(1).rows.length, 0);
  assert.equal(hudAt(1).stress, 0);
  assert.equal(hudAt(1).pulse, 0);

  // The first answer goes stale while Tick is off writing down the second
  assert.equal(hudAt(10).stale, 0);
  const turned = hudAt(10.6);
  assert.equal(turned.stale, 1);
  assert.ok(turned.rows.find((r) => r.label.startsWith('ORDER'))!.staleFor !== null);

  // It only gets worse until the collapse
  let notes = 0;
  let polls = 0;
  for (let t = 0; t < 46; t += 0.5) {
    const h = hudAt(t);
    assert.ok(h.notes >= notes && h.polls >= polls, `tally went backwards at ${t}`);
    notes = h.notes;
    polls = h.polls;
  }
  const worst = hudAt(45.9);
  assert.ok(worst.notes > 30 && worst.polls > 4000 && worst.stress > 0.95);
  assert.ok(worst.rows.some((r) => r.conflictFor !== null));

  // Act 3: one live query, no polls, rows kept in order as their values move
  const early = hudAt(65.5);
  const late = hudAt(70.9);
  assert.equal(late.mode, 'live');
  assert.equal(late.rows.length, 4);
  assert.equal(late.stale, 0);
  for (const h of [early, late]) {
    const values = [...h.rows].sort((a, b) => a.rank - b.rank).map((r) => Number(r.value.slice(1)));
    assert.deepEqual(values, [...values].sort((a, b) => b - a));
  }
  assert.notDeepEqual(early.rows.map((r) => r.label), late.rows.map((r) => r.label));

  // The heart races only while things are bad
  const beats = heartbeatTimes(scene);
  assert.ok(beats.length > 20);
  assert.ok(beats.every((t) => t > 9.9 && t < 46));

  // Tick really runs: footfalls in the chase
  const chase = scene.shots.find((s) => s.id === '05')!;
  assert.ok(footfalls(chase.actors.find((a) => a.id === 'tick')!, chase.to - chase.from).length >= 6);
});

test('the film is told in balloons, each up long enough to read, none left to a narrator', () => {
  const world = new GameWorld({ seed: 4 });
  assert.equal(world.evalScript(TICK_SCENE_PRESET.castSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.worldSource).ok, true);
  assert.equal(world.evalScript(TICK_SCENE_PRESET.sceneSource).ok, true);
  const scene = world.blueprints.scenes.get('scene/tick-rindle')!;

  assert.equal(scene.captions.length, 0);
  assert.ok(scene.shots.every((s) => s.caption === null));
  assert.ok(scene.bubbles.filter((b) => b.who === 'tick').length > scene.bubbles.length / 2);

  for (const b of scene.bubbles) {
    const words = b.text.split(' ').length;
    assert.ok(b.to - b.from >= 0.65 + 0.12 * words, `"${b.text}" is gone before it can be read`);
    // Its speaker is in the picture for some of the time it's up
    const seen = [b.from + 0.05, (b.from + b.to) / 2, b.to - 0.05].some((t) => {
      const f = evaluateCutscene(scene, t);
      return b.who === null || f.actors.some((a) => a.id === b.who) || f.props.some((p) => p.id === b.who) || f.shot.id === '14';
    });
    assert.ok(seen, `"${b.text}": :${b.who} is never in the shot`);
    // Never more than a handful at once, and only in the overload more than one
    const mid = (b.from + b.to) / 2;
    const up = evaluateCutscene(scene, mid).bubbles.length;
    assert.ok(mid > 40.8 && mid < 46 ? up <= 4 : up <= 2, `${up} balloons at ${mid}`);
  }

  const pop = evaluateCutscene(scene, scene.bubbles[0].from + 0.02).bubbles[0];
  const held = evaluateCutscene(scene, scene.bubbles[0].from + 1).bubbles[0];
  assert.ok(pop.scale < held.scale && pop.opacity < 1);
  assert.equal(held.scale, 1);

  const bad = world.evalScript(`
    (defscene :scene/ghost {:shots [(shot :01 {:from 0 :to 1})] :bubbles [{:from 0 :to 1 :who :nobody :text "boo"}]})
  `);
  assert.equal(bad.ok, false);
  const odd = world.evalScript(`
    (defscene :scene/odd {:shots [(shot :01 {:from 0 :to 1})] :bubbles [{:from 0 :to 1 :kind :sing :text "la"}]})
  `);
  assert.equal(odd.ok, false);
});

test('a running actor faces where it goes, a follow camera keeps with it, and a spline passes through its keys', () => {
  const world = new GameWorld({ seed: 5 });
  assert.equal(world.evalScript(TICK_SCENE_PRESET.castSource).ok, true);
  const r = world.evalScript(`
    (defscene :scene/jog
      {:duration 4
       :cast {:tick {:being :being/tick}}
       :shots [(shot :01 {:from 0 :to 4
                          :camera {:follow :tick :follow-lag 0.0 :pos [0 2 6] :look [0 1 0]}
                          :actors {:tick {:at [(kf 0 [0 0 0]) (kf 2 [8 0 0] :spline) (kf 4 [8 0 8] :spline)]
                                          :run true :yaw 0}}})]})
  `);
  assert.equal(r.ok, true, r.ok ? '' : formatDiagnostic(r.error));
  const scene = world.blueprints.scenes.get('scene/jog')!;
  const at = (t: number) => evaluateCutscene(scene, t);

  const corner = at(2).actors[0];
  assert.ok(Math.abs(corner.pos[0] - 8) < 1e-6 && Math.abs(corner.pos[2]) < 1e-6);
  assert.ok(Math.abs(at(0.6).actors[0].yawRad - Math.PI / 2) < 0.4, 'heading east');
  assert.ok(Math.abs(at(3.4).actors[0].yawRad) < 0.4, 'heading south');

  for (const t of [0.5, 1.5, 3.0]) {
    const f = at(t);
    assert.ok(Math.abs(f.camera.pos[0] - f.actors[0].pos[0]) < 0.1);
    assert.ok(Math.abs(f.camera.pos[2] - f.actors[0].pos[2] - 6) < 0.1);
  }

  const bad = world.evalScript(`
    (defscene :scene/lost {:shots [(shot :01 {:from 0 :to 1 :camera {:follow :nobody}})]})
  `);
  assert.equal(bad.ok, false);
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

test('every balloon has been recorded, and its line fits while it is up', async () => {
  const { loadScene } = await import('../tools/tick-scene-load.mjs');
  const { clipOf, moodOf, roomFor } = await import('../tools/tick-voices.mjs');
  const scene = loadScene();
  const lines = JSON.parse(readFileSync(new URL('../voice/lines.json', import.meta.url), 'utf8'));
  for (const b of scene.bubbles) {
    const clip = clipOf(b);
    const line = lines[basename(clip)];
    assert.ok(line && existsSync(clip), `"${b.text}" has no recording: pnpm voice:tick`);
    assert.ok(line.seconds / moodOf(b).pace[1] <= roomFor(b, scene.bubbles) + 0.01, `"${b.text}" takes ${line.seconds}s to say: give it longer`);
  }
});
