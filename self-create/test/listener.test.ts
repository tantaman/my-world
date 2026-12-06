import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, evaluateCutscene } from '../src/sim/index.ts';
import { LISTENER_SCENE_PRESET, findScenePreset, loadScenePreset } from '../src/scenes/index.ts';
import { tokenizeScl } from '../src/ui/scl-highlight.ts';

function load() {
  const world = new GameWorld({ seed: 11 });
  const loaded = loadScenePreset(world, LISTENER_SCENE_PRESET);
  assert.equal(loaded.ok, true, loaded.ok ? '' : `${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  const scene = world.blueprints.scenes.get(LISTENER_SCENE_PRESET.id)!;
  assert.ok(scene, 'expected the film to register');
  return { world, scene };
}

test('?scene=listener finds The Listener', () => {
  assert.equal(findScenePreset('listener'), LISTENER_SCENE_PRESET);
});

test('The Listener\'s cast, world and film tokenize without drift, and load', () => {
  for (const [label, src] of [
    ['cast', LISTENER_SCENE_PRESET.castSource],
    ['world', LISTENER_SCENE_PRESET.worldSource],
    ['scene', LISTENER_SCENE_PRESET.sceneSource],
  ] as const) {
    assert.equal(tokenizeScl(src).map((t) => t.text).join(''), src, `${label} tokenizer drift`);
  }
  load();
});

test('The Listener runs as long as its preset says, shot after shot with no gap, every cue a sound it has', () => {
  const { world, scene } = load();
  assert.ok(Math.abs(scene.duration - LISTENER_SCENE_PRESET.duration) < 0.05, `duration ${scene.duration}`);
  scene.shots.forEach((s, i) => assert.ok(Math.abs(s.from - (i ? scene.shots[i - 1].to : 0)) < 1e-9, `shot ${s.id}`));
  assert.ok(Math.abs(scene.shots[scene.shots.length - 1].to - scene.duration) < 1e-9);
  for (const cue of scene.cues) assert.ok(world.blueprints.sounds.has(cue.soundId), cue.soundId);
});

test('every shot of The Listener is a print, in the film\'s paper and ink, with the border on', () => {
  const { world, scene } = load();
  for (const shot of scene.shots) {
    const look = evaluateCutscene(scene, (shot.from + shot.to) / 2, world.blueprints.beings).look;
    assert.equal(look.name, 'linocut', `shot ${shot.id}`);
    assert.equal(look.amount, 1, `shot ${shot.id}`);
    assert.ok(look.frame > 0.9, `shot ${shot.id} frame ${look.frame}`);
    assert.ok(look.paper && look.ink, `shot ${shot.id} paper and ink`);
  }
});

test('The Listener tells its story in type, and every frame of it evaluates', () => {
  const { world, scene } = load();
  // a few cut-ins are left to the box to say; the story is told in type
  const silent = scene.shots.filter((s) => !s.caption || s.caption.text.length === 0).map((s) => s.id);
  assert.ok(silent.length <= 3, `shots with nothing printed: ${silent.join(', ')}`);
  for (let t = 0.25; t < scene.duration; t += 0.9) {
    const frame = evaluateCutscene(scene, t, world.blueprints.beings);
    const [x, y, z] = frame.camera.pos;
    assert.ok(Number.isFinite(x + y + z), `camera at ${t}`);
  }
});

test('The Listener has a soundtrack, and every shot is as long as the line read in it', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const { scene } = load();
  assert.equal(scene.audioTrack, './audio/listener-soundtrack.m4a');
  assert.ok(existsSync(new URL('../public/audio/listener-soundtrack.m4a', import.meta.url)), 'the soundtrack is built');
  const lines = JSON.parse(readFileSync(new URL('../audio-src/listener/lines.json', import.meta.url), 'utf8'));
  for (const shot of scene.shots) {
    const line = lines[shot.id];
    if (line) assert.ok(shot.to - shot.from >= 0.5 + line.seconds - 1e-6, `:${shot.id} is ${(shot.to - shot.from).toFixed(1)}s, its line ${line.seconds}s`);
  }
});
