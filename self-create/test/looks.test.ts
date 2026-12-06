import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, evaluateCutscene } from '../src/sim/index.ts';
import { LINOCUT_DEFAULTS, LOOK_NAMES } from '../src/ir/index.ts';
import { findScenePreset, loadScenePreset } from '../src/scenes/index.ts';

/** A film of three shots with nothing in them, to see how each is to be drawn. */
function filmWith(opts: string, shots: string) {
  const world = new GameWorld({ seed: 3 });
  const result = world.evalScript(`(defscene :scene/looks {:name "Looks" :duration 6 ${opts} :shots [${shots}]})`, 'looks.scl');
  return { world, result, scene: world.blueprints.scenes.get('scene/looks') };
}

test('a film that names no look is drawn in the cel look, and says so frame by frame', () => {
  const { result, scene, world } = filmWith('', '(shot :a {:from 0 :to 3}) (shot :b {:from 3 :to 6})');
  assert.equal(result.ok, true, result.ok ? '' : formatDiagnostic(result.error));
  for (const t of [0, 2.9, 3.1, 6]) {
    const look = evaluateCutscene(scene!, t, world.blueprints.beings).look;
    assert.equal(look.name, 'cel');
    assert.equal(look.amount, 0);
  }
});

test('a look given to the film is every shot\'s, and a shot may name its own', () => {
  const { result, scene, world } = filmWith(':look :linocut', '(shot :a {:from 0 :to 2}) (shot :b {:from 2 :to 4 :look :cel}) (shot :c {:from 4 :to 6 :look :linocut})');
  assert.equal(result.ok, true, result.ok ? '' : formatDiagnostic(result.error));
  const at = (t: number) => evaluateCutscene(scene!, t, world.blueprints.beings).look;
  assert.deepEqual([at(1), at(3), at(5)].map((l) => [l.name, l.amount]), [['linocut', 1], ['cel', 0], ['linocut', 1]]);
  // what it isn't told, it takes from the look's own table, which the renderer reads
  assert.equal(at(1).paper, null);
  assert.equal(at(1).ink, null);
  assert.equal(at(1).hatch, 1);
  assert.ok(LINOCUT_DEFAULTS.hatchPerMetre > 0);
});

test('a look given as a map can melt in over a shot, and bring its own paper, ink and hatch', () => {
  const look = '{:is :linocut :amount [(kf 0.0 0.0) (kf 2.0 1.0)] :paper (rgb "#ffffff") :ink (rgb "#000000") :hatch 2.0}';
  const { result, scene, world } = filmWith('', `(shot :a {:from 0 :to 2}) (shot :b {:from 2 :to 6 :look ${look}})`);
  assert.equal(result.ok, true, result.ok ? '' : formatDiagnostic(result.error));
  const at = (t: number) => evaluateCutscene(scene!, t, world.blueprints.beings).look;
  assert.equal(at(1).amount, 0, 'the shot before it is not drawn in it');
  assert.equal(at(2.0).amount, 0, 'it starts from none of it');
  const half = at(3.0).amount;
  assert.ok(half > 0.3 && half < 0.7, `half way through the melt, got ${half}`);
  assert.equal(at(4.0).amount, 1, 'and ends with all of it');
  assert.deepEqual(at(5).paper, [1, 1, 1]);
  assert.deepEqual(at(5).ink, [0, 0, 0]);
  assert.equal(at(5).hatch, 2);
});

test('a look that is not one of ours is refused, and the error says which there are', () => {
  const { result } = filmWith('', '(shot :a {:from 0 :to 2 :look :woodcut})');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'err/unknown-key');
  assert.match(formatDiagnostic(result.error), /woodcut/);
  assert.deepEqual(result.error.expected, LOOK_NAMES.map((l) => `:${l}`));
});

test('a setting a look does not have is refused, and the error says which it has', () => {
  const { result } = filmWith('', '(shot :a {:from 0 :to 2 :look {:is :linocut :hach 2}})');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'err/unknown-key');
  assert.ok(result.error.expected?.includes(':hatch'));
});

test('a look given to the film that is not one of ours is refused too', () => {
  const { result } = filmWith(':look :nope', '(shot :a {:from 0 :to 2})');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'err/unknown-key');
});

test('Towards What? is cel but for the shots that are cut down to a print', () => {
  const preset = findScenePreset('towards')!;
  const world = new GameWorld({ seed: 5 });
  const loaded = loadScenePreset(world, preset);
  assert.equal(loaded.ok, true, loaded.ok ? '' : `${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  const scene = world.blueprints.scenes.get(preset.id)!;
  const printed = new Set(['list', 'near', 'above']);
  for (const shot of scene.shots) {
    const mid = evaluateCutscene(scene, (shot.from + shot.to) / 2, world.blueprints.beings).look;
    assert.equal(mid.name, printed.has(shot.id) ? 'linocut' : 'cel', `shot ${shot.id}`);
  }
  // "Where" melts in: none of it as the shot opens, all of it a couple of seconds on
  const near = scene.shots.find((s) => s.id === 'near')!;
  const amount = (s: number) => evaluateCutscene(scene, near.from + s, world.blueprints.beings).look.amount;
  assert.equal(amount(0.001) < 0.01, true);
  assert.equal(amount(2.3), 1);
  assert.ok(amount(1.1) > 0.2 && amount(1.1) < 0.8);
});

test('a look may ask for a paper margin with a ruled border, which melts in with the look', () => {
  const look = '{:is :linocut :amount [(kf 0.0 0.0) (kf 2.0 1.0)] :frame 1.0}';
  const { result, scene, world } = filmWith('', `(shot :a {:from 0 :to 2}) (shot :b {:from 2 :to 6 :look ${look}}) (shot :c {:from 6 :to 8 :look :linocut})`);
  assert.equal(result.ok, true, result.ok ? '' : formatDiagnostic(result.error));
  const at = (t: number) => evaluateCutscene(scene!, t, world.blueprints.beings).look;
  assert.equal(at(1).frame, 0, 'the cel look has no margin');
  assert.equal(at(5).frame, 1);
  assert.ok(at(3).frame > 0.3 && at(3).frame < 0.7, 'the margin comes in with the look');
  assert.equal(at(7).frame, 0, 'a look that does not ask for a margin has none');
});
