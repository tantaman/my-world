import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Group, PerspectiveCamera, Vector3 } from 'three';
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, describeProblem, directionMistakes, directionProblems, evaluateCutscene, rigOf } from '../src/sim/index.ts';
import { jointFrames } from '../src/sim/rig.ts';
import { bonePoint } from '../src/sim/posing.ts';
import { Stage } from '../src/sim/stage.ts';
import { findScenePreset, loadScenePreset } from '../src/scenes/index.ts';
import type { ScenePreset } from '../src/scenes/index.ts';

const DEG = Math.PI / 180;
const towards = findScenePreset('towards')!;

function load(change: Partial<ScenePreset> = {}) {
  const preset = { ...towards, ...change };
  const world = new GameWorld({ seed: 5 });
  const loaded = loadScenePreset(world, preset);
  assert.equal(loaded.ok, true, loaded.ok ? '' : `${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  const scene = world.blueprints.scenes.get(preset.id)!;
  const beings = world.blueprints.beings;
  return { world, scene, beings, stage: world.blueprints.worlds.get(scene.worldId!)! };
}

const swap = (source: string, from: string, to: string) => {
  assert.ok(source.includes(from), `the film no longer says ${from}`);
  return source.replaceAll(from, to);
};

/** A one-shot film of the student: whatever pose and camera a test wants to try. */
function oneShot(pose: string, camera = '{:pos [0 2 6] :look [0 1 0]}') {
  const preset: ScenePreset = {
    ...towards,
    id: 'scene/try',
    sceneSource: `(ns test.try (:require [film :refer :all] [towards.cast :refer :all]))
      (defscene :scene/try
        {:world :world/towards-campus
         :cast {:him {:being :being/student}}
         :shots [(shot :a {:duration 2.0 :camera ${camera} :actors {:him {:at [0 0 0] :pose ${pose}}}})]})`,
  };
  const world = new GameWorld({ seed: 5 });
  const loaded = loadScenePreset(world, preset);
  return { world, loaded, scene: world.blueprints.scenes.get('scene/try')!, beings: world.blueprints.beings };
}

function problemsOf(pose: string): string {
  const t = oneShot(pose);
  assert.equal(t.loaded.ok, true, t.loaded.ok ? '' : formatDiagnostic(t.loaded.result.error));
  return directionProblems(t.scene, t.beings).map(describeProblem).join('\n');
}

test('every hand and foot in the film reaches, and no framed view is blocked', () => {
  const { scene, beings, stage } = load();
  assert.deepEqual(directionMistakes(scene, beings), []);
  assert.deepEqual(directionProblems(scene, beings, stage).map(describeProblem), []);
});

test('poses said by target still hold when the body or the seat changes', () => {
  const arm = (k: number): [string, string][] => [
    ['[0 -0.31 0]', `[0 ${-0.31 - k} 0]`],
    ['-0.42', `${-0.42 - k}`],
  ];
  for (const k of [0.06, -0.06]) {
    const castSource = arm(k).reduce((s, [a, b]) => swap(s, a, b), towards.castSource);
    const { scene, beings, stage } = load({ castSource });
    assert.deepEqual(directionProblems(scene, beings, stage).map(describeProblem), [], `forearm ${k}`);
  }
  for (const y of [0.53, 0.29]) {
    const { scene, beings, stage } = load({ sceneSource: swap(towards.sceneSource, ':seat     [-0.95 0.41 58.30]', `:seat     [-0.95 ${y} 58.30]`) });
    assert.deepEqual(directionProblems(scene, beings, stage).map(describeProblem), [], `seat at ${y}`);
  }
});

test('what cannot be done is reported, not drawn quietly wrong', () => {
  assert.match(problemsOf('{:hand-left (reach [3 1 0])}'), /hand-left falls short of its target \(1\.9/);
  assert.match(problemsOf('{:hand-left (reach (my :chest [0 0.25 0]))}'), /hand-left is inside :sam-chest/);
  const blocked = load({ sceneSource: swap(towards.sceneSource, ':of :him :angle 15 :elevation 6', ':of :him :angle 80 :elevation 4') });
  assert.match(directionProblems(blocked.scene, blocked.beings, blocked.stage).map(describeProblem).join('\n'), /view of :him is blocked/);
});

test('a pose or framing that names nothing stops the film loading', () => {
  for (const [pose, message] of [
    ['{:hand-middle (reach [0 1 0])}', /there is no socket :hand-middle/],
    ['{:hand-left (reach (my :tail))}', /\(my :tail\) is no joint or socket/],
    ['{:look (of :her :face)}', /:her .* isn't in this shot/],
    [':crouch', /no pose :crouch/],
  ] as const) {
    const t = oneShot(`[(kf 0 ${pose})]`);
    assert.equal(t.loaded.ok, false, pose);
    if (!t.loaded.ok) assert.match(t.loaded.result.error.message, message);
  }
  for (const subject of [':nobody', '(my :face)', '(here [0 1 0])']) {
    assert.equal(oneShot(':stand', `{:frame {:of ${subject}}}`).loaded.ok, false, subject);
  }
});

test('elbows and knees only ever bend the way they hinge', () => {
  const { scene, beings } = load();
  for (let t = 0; t <= scene.duration; t += 1 / 12) {
    for (const actor of evaluateCutscene(scene, t, beings).actors) {
      for (const r of actor.reached) {
        const side = r.socket.split('-')[1];
        const [joint, lo, hi] = r.socket.startsWith('hand') ? [`elbow-${side}`, -150, 0] : [`knee-${side}`, 0, 150];
        const bent = actor.jointsRad.get(joint as string)![0] / DEG;
        assert.ok(bent >= (lo as number) - 1e-6 && bent <= (hi as number) + 1e-6, `${joint} ${bent.toFixed(1)}° at ${t.toFixed(2)}s`);
      }
    }
  }
});

test('where the solver puts a hand is where three.js would draw it', () => {
  const { scene, beings } = load();
  const shot = scene.shots.find((s) => s.id === 'close')!;
  const frame = evaluateCutscene(scene, shot.from + 2.6, beings);
  const act = frame.actors[0];
  const rig = rigOf(beings.get('being/student')!);
  // The same chain of groups the stage builds for an actor.
  const root = new Group();
  const body = new Group();
  root.add(body);
  root.position.set(...(act.pos as [number, number, number]));
  root.rotation.set(0, act.yawRad, 0);
  body.position.set(0, rig.groundOffset + act.bobOffsetY, 0);
  body.rotation.set(act.rotRad[0], act.rotRad[1], act.rotRad[2] + act.waddleRollRad);
  const groups = new Map<string, Group>([['', body]]);
  for (const j of rig.joints.values()) {
    const g = new Group();
    g.position.set(...(j.offset as [number, number, number]));
    g.setRotationFromEuler(new Euler(...(act.jointsRad.get(j.id) as [number, number, number])));
    groups.get(j.parent)!.add(g);
    groups.set(j.id, g);
  }
  root.updateMatrixWorld(true);
  const solved = new Stage(scene, shot, beings).body(act);
  for (const name of ['hand-left', 'hand-right', 'foot-left', 'face']) {
    const socket = rig.sockets.get(name)!;
    const drawn = new Vector3(...(socket.at as [number, number, number])).applyMatrix4(groups.get(socket.joint)!.matrixWorld);
    assert.ok(drawn.distanceTo(new Vector3(...(bonePoint(solved, name, [0, 0, 0]) as [number, number, number]))) < 1e-6, name);
  }
  assert.ok(jointFrames(rig, act.jointsRad).has('head'));
});

test('a framed camera holds its subject in the picture, where it was asked to be', () => {
  for (const [place, wantX] of [[':center', 0], [':left', -0.32], [':right', 0.32]] as const) {
    for (const size of [':close', ':medium', ':full', ':wide']) {
      const t = oneShot(':stand', `{:frame {:of :him :size ${size} :angle 25 :elevation 10 :place ${place}}}`);
      assert.equal(t.loaded.ok, true);
      const frame = evaluateCutscene(t.scene, 1, t.beings);
      const camera = new PerspectiveCamera(frame.camera.fov, 16 / 9, 0.05, 200);
      camera.position.set(...(frame.camera.pos as [number, number, number]));
      camera.lookAt(...(frame.camera.look as [number, number, number]));
      camera.updateMatrixWorld(true);
      const stage = new Stage(t.scene, t.scene.shots[0], t.beings);
      const shape = stage.actorShape(frame.actors[0]);
      const seen = (size === ':close' ? shape.head! : shape.points).map((p) => new Vector3(...(p as [number, number, number])).project(camera));
      const xs = seen.map((p) => p.x);
      const ys = seen.map((p) => p.y);
      const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
      assert.ok(Math.abs(middle - wantX) < 0.12, `${size} ${place}: middle at ${middle.toFixed(2)}`);
      if (size !== ':medium') assert.ok(Math.max(...ys) < 1 && Math.min(...ys) > -1, `${size} ${place} cropped`);
      else assert.ok(Math.max(...ys) < 1 && Math.min(...ys) < -1, 'a medium shot cuts the legs off');
    }
  }
});

test('a framed camera that follows keeps its distance as the rider goes', () => {
  const { scene, beings } = load();
  const shot = scene.shots.find((s) => s.id === 'abreast')!;
  const apart = (t: number) => {
    const f = evaluateCutscene(scene, shot.from + t, beings);
    return f.camera.pos[0] - f.actors[0].pos[0];
  };
  assert.ok(Math.abs(apart(0.5) - apart(3.5)) < 0.6, `${apart(0.5).toFixed(2)} then ${apart(3.5).toFixed(2)}`);
});

test('a head turned to something behind goes only so far, and stays level', () => {
  const t = oneShot('{:look [-2 1.6 -5]}');
  assert.equal(t.loaded.ok, true);
  const frame = evaluateCutscene(t.scene, 1, t.beings);
  const body = new Stage(t.scene, t.scene.shots[0], t.beings).body(frame.actors[0]);
  const from = bonePoint(body, 'head', [0, 0, 0]);
  const forward = bonePoint(body, 'head', [0, 0, 1]).map((v, i) => v - from[i]);
  const side = bonePoint(body, 'head', [1, 0, 0]).map((v, i) => v - from[i]);
  assert.ok(Math.abs(Math.atan2(forward[0], forward[2]) / DEG + 75) < 1, 'turned as far as a neck goes, toward it');
  assert.ok(Math.abs(side[1]) < 0.02, 'not cocked to one side');
});

test('a posed frame comes out the same however it is arrived at', () => {
  const { scene, beings } = load();
  const t = scene.shots.find((s) => s.id === 'slump')!.from + 1.7;
  const first = evaluateCutscene(scene, t, beings);
  evaluateCutscene(scene, 3, beings);
  const again = evaluateCutscene(scene, t, load().beings);
  assert.deepEqual([...again.actors[0].jointsRad], [...first.actors[0].jointsRad]);
  assert.deepEqual(again.camera, first.camera);
});
