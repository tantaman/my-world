export { createMaterialSample, evalDistance, evalMaterialSample, evalNormal } from './sdf-eval.ts';
export type { MaterialSample } from './sdf-eval.ts';
export { meshSdf, meshSdfParts } from './surface-nets.ts';
export type { MeshOptions, MeshedForm } from './surface-nets.ts';
export { createAnimState, stepAnimation, triggerHitFlash, triggerSquash } from './anim.ts';
export type { ActiveActionAnim, AnimPose, AnimState, AnimStepInput } from './anim.ts';
export { EMPTY_PLAYER_INPUT, GameWorld, SIM_DT } from './world.ts';
export type { ActiveAbilityState, Entity, PlayerInput, ProjectileEntity, WorldEvent } from './world.ts';
export {
  applyEasing,
  collectAudioCuesInRange,
  evaluateCutscene,
  findShotAtTime,
  sampleNumTrack,
  sampleStrTrack,
  sampleVec2Track,
  sampleVec3Track,
} from './cutscene.ts';
export { evaluateHud, heartbeatTimes } from './hud.ts';
export type { EvaluatedHud, EvaluatedLedgerRow } from './hud.ts';
export { footfalls, runPose } from './motion.ts';
export { describeProblem, directionMistakes, directionProblems } from './check.ts';
export type { Problem } from './check.ts';
export { gaitRotation, rigOf } from './rig.ts';
export type { Beings } from './stage.ts';
export { evaluateBubbles } from './bubbles.ts';
export type { EvaluatedBubble } from './bubbles.ts';
export type {
  EvaluatedActor,
  EvaluatedAtmosphere,
  EvaluatedLook,
  EvaluatedCamera,
  EvaluatedCaption,
  EvaluatedFlash,
  EvaluatedParam,
  EvaluatedPing,
  EvaluatedProp,
  EvaluatedSceneFrame,
  EvaluatedShockLines,
} from './cutscene.ts';
