import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, evaluateCutscene } from '../src/sim/index.ts';
import { loadScenePreset, SCENE_PRESETS } from '../src/scenes/index.ts';

function load(source: string): GameWorld {
  const world = new GameWorld({ seed: 3 });
  const base = loadScenePreset(world, SCENE_PRESETS[0]); // for the prelude, the shelf and a cast
  assert.equal(base.ok, true);
  const r = world.evalScript(`(ns test.staging (:require [film :refer :all]))\n${source}`);
  assert.equal(r.ok, true, r.ok ? '' : formatDiagnostic(r.error));
  return world;
}

function refuses(source: string, message: RegExp): void {
  const world = new GameWorld({ seed: 3 });
  assert.equal(loadScenePreset(world, SCENE_PRESETS[0]).ok, true);
  const r = world.evalScript(`(ns test.staging (:require [film :refer :all]))\n${source}`);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error.message, message);
}

/** A walk to a door that the cut, a balloon and a sound all wait for. */
const walk = (speed: number) => `
  (defscene :scene/walk
    {:marks {:bed [0 0 0] :door [6 0 0] :step (mark :door [0 1 0])}
     :journeys {:out {:from :bed :start 1.0 :legs [(go :door ${speed} {:beat :at-door :ease :linear}) (hold 0.5) (go :step 2.0 {:beat :up})]}}
     :cast {:tick {:being :being/tick}}
     :cues [{:at (on :at-door) :sound :sound/tick-ding}]
     :bubbles [(merge (say (on :at-door 0.4) nil :tick 0.5 0.5 "Made it to the door") {:id :phew})]
     :shots [(shot :walking {:until (on :at-door)
                             :camera {:pos (mark :bed [0 2 5]) :look [(kf 0 :bed) (kf (on :at-door) :door)]}
                             :actors {:tick {:travel :out}}})
             (shot :arrived {:until (done :phew 0.2)
                             :actors {:tick {:travel :out}}})]})`;

test('shots, balloons and sounds hang on where a journey arrives, and move with it', () => {
  for (const speed of [3, 1.5]) {
    const scene = load(walk(speed)).blueprints.scenes.get('scene/walk')!;
    const arrive = 1 + 6 / speed;
    assert.ok(Math.abs(scene.beats.get('at-door')! - arrive) < 1e-9);
    assert.ok(Math.abs(scene.beats.get('up')! - (arrive + 1)) < 1e-9, 'half a second held, then 1 unit at 2/s');
    assert.ok(Math.abs(scene.shots[0].to - arrive) < 1e-9);
    assert.equal(scene.shots[1].from, scene.shots[0].to);
    assert.ok(Math.abs(scene.cues[0].at - arrive) < 1e-9);
    assert.ok(Math.abs(scene.bubbles[0].from - (arrive + 0.4)) < 1e-9);
    assert.ok(scene.bubbles[0].to - scene.bubbles[0].from >= 1.4, 'up long enough to read');
    assert.ok(Math.abs(scene.duration - (scene.bubbles[0].to + 0.2)) < 1e-9);
    // The journey runs on across the cut: the second shot finds the actor at the door and then up the step.
    const before = evaluateCutscene(scene, arrive - 1e-4).actors[0].pos;
    const after = evaluateCutscene(scene, arrive + 1e-4).actors[0].pos;
    assert.ok(Math.abs(before[0] - after[0]) < 0.01);
    assert.ok(Math.abs(evaluateCutscene(scene, arrive + 1.01).actors[0].pos[1] - 1) < 1e-6);
    assert.deepEqual(evaluateCutscene(scene, 0).camera.pos, [0, 2, 5]);
  }
});

test('a name that means nothing, goes in a circle, or falls out of order is refused', () => {
  const shots = (body: string) => `(defscene :scene/x {${body}})`;
  refuses(shots(':shots [(shot :a {:until (on :nowhere)})]'), /unknown beat :nowhere/);
  refuses(shots(':beats {:p (on :q) :q (on :p)} :shots [(shot :a {})]'), /circle/);
  refuses(shots(':beats {:a 1.0} :shots [(shot :a {})]'), /named twice/);
  refuses(shots(':shots [(shot :a {:camera {:pos :attic}})]'), /unknown mark :attic/);
  refuses(shots(':beats {:late 2.5} :shots [(shot :a {:camera {:fov [(kf (on :late) 30) (kf 1.0 40)]}})]'), /before the one written ahead/);
});

test('a drawn prop answers afresh each frame, and its mistakes fail the whole scene', () => {
  const scene = load(`
    (defn counter [p]
      [(for [i (range (int (get p :n)))] (psphere {:r 0.1 :at [i (get p :time) 0]}))
       (face [1 1] [64 64] {} (d-text (str "t" (int (get p :time))) 32 32 {:fill "#000000"}))])
    (defscene :scene/count
      {:props {:c {:draw counter :params {:n 3}}}
       :shots [(shot :a {:duration 4 :props {:c {:params {:n [(kf 0 3) (kf 2 5 :step)]}}}})]})
  `).blueprints.scenes.get('scene/count')!;
  const early = evaluateCutscene(scene, 0.5).props[0].nodes!;
  const late = evaluateCutscene(scene, 3.5).props[0].nodes!;
  assert.equal(early.length, 4);
  assert.equal(late.length, 6);
  assert.equal(late[0].type === 'solid' && late[0].at[1], 3.5);
  assert.deepEqual(evaluateCutscene(scene, 0.5).props[0].nodes, early);

  const drawn = (fn: string) => `(defscene :scene/x {:props {:p {:draw ${fn}}} :shots [(shot :a {:props {:p {}}})]})`;
  refuses(drawn('(fn [p] (psphere {:radius 1}))'), /unknown key :radius/);
  refuses(drawn('(fn [p] (face [1 1] [8 8] {} {:op :swirl}))'), /unknown :op :swirl/);
  refuses(drawn('(fn [p] (loop [] (recur)))'), /fuel/);
});
