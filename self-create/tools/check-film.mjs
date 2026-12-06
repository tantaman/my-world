#!/usr/bin/env node
/**
 * Loads a film and says where its direction can't be carried out: names that
 * don't exist, hands that fall short or sink into something, framed views with
 * a wall in the way. Usage: pnpm check:film towards
 */
import { formatDiagnostic } from '../src/lang/index.ts';
import { GameWorld, describeProblem, directionMistakes, directionProblems } from '../src/sim/index.ts';
import { findScenePreset, loadScenePreset } from '../src/scenes/index.ts';

const preset = findScenePreset(process.argv[2]);
if (!preset) {
  console.error('which film? e.g. pnpm check:film towards');
  process.exit(2);
}
const world = new GameWorld({ seed: 7 });
const loaded = loadScenePreset(world, preset);
if (!loaded.ok) {
  console.error(`${loaded.part}\n${formatDiagnostic(loaded.result.error)}`);
  process.exit(1);
}
const scene = world.blueprints.scenes.get(preset.id);
const beings = world.blueprints.beings;
const mistakes = directionMistakes(scene, beings);
const problems = mistakes.length ? [] : directionProblems(scene, beings, world.blueprints.worlds.get(scene.worldId));
for (const line of [...mistakes, ...problems.map(describeProblem)]) console.log(line);
console.log(`${preset.label}: ${mistakes.length} mistakes, ${problems.length} problems`);
process.exit(mistakes.length || problems.length ? 1 : 0);
