import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, evaluateCutscene } from '../src/sim/index.ts';
import { findScenePreset, loadScenePreset } from '../src/scenes/index.ts';

function film() {
  const preset = findScenePreset('towards')!;
  const world = new GameWorld({ seed: 5 });
  const loaded = loadScenePreset(world, preset);
  assert.equal(loaded.ok, true, loaded.ok ? '' : `${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  return { preset, world, scene: world.blueprints.scenes.get(preset.id)! };
}

test('Towards What? runs shot to shot with no gaps, and its card says how long it is', () => {
  const { preset, world, scene } = film();
  assert.ok(Math.abs(scene.duration - preset.duration) < 0.5, `duration ${scene.duration}`);
  scene.shots.forEach((s, i) => assert.ok(Math.abs(s.from - (i ? scene.shots[i - 1].to : 0)) < 1e-9, `shot ${s.id}`));
  for (const cue of scene.cues) assert.ok(world.blueprints.sounds.has(cue.soundId), cue.soundId);
  for (const b of scene.bubbles) assert.ok(b.to - b.from >= 0.65 + 0.12 * b.text.split(/\s+/).length, `"${b.text}" is up too briefly`);
  // Every frame can be drawn, drawn props and all.
  for (let t = 0; t <= scene.duration; t += 0.25) evaluateCutscene(scene, t, world.blueprints.beings);
});

test('the student gets from the door to the top of the steps without a jump', () => {
  const { scene, world } = film();
  const from = scene.shots.find((s) => s.id === 'out')!.from;
  let before: readonly number[] | null = null;
  for (let t = from; t <= scene.duration; t += 1 / 24) {
    const frame = evaluateCutscene(scene, t, world.blueprints.beings);
    const him = frame.actors.find((a) => a.id === 'him')!;
    // One journey runs under every shot outside, so not even a cut moves them.
    if (before) assert.ok(Math.hypot(him.pos[0] - before[0], him.pos[2] - before[2]) < 0.6, `leaps at ${t.toFixed(2)}s`);
    before = him.pos;
  }
  const top = scene.beats.get('top')!;
  assert.ok(top < scene.duration - 0.5, 'arrives before the picture is gone');
  const end = evaluateCutscene(scene, top, world.blueprints.beings).actors[0].pos;
  assert.ok(Math.abs(end[1] - 1.32) < 0.01, 'on the landing');
});
