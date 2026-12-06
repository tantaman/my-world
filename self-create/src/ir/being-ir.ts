import {
  EMPTY_MAP,
  NIL,
  SclError,
  asNum,
  asVec3,
  fullName,
  makeKey,
  mapGet,
  mapHas,
  prStr,
  valTypeName,
} from '../lang/index.ts';
import type { MapVal, Val } from '../lang/index.ts';
import { compileFormParts } from './sdf-compiler.ts';
import type { CompiledSdf, SdfLimits } from './sdf-compiler.ts';
import type { CompiledWorld } from './world-dsl.ts';
import type { CompiledScene } from './scene-dsl.ts';

export type RigRole =
  | 'torso'
  | 'pelvis'
  | 'head'
  | 'eye'
  | 'arm-left'
  | 'arm-right'
  | 'arm'
  | 'leg'
  | 'wing'
  | 'wheel'
  | 'tread'
  | 'propeller'
  | 'antenna'
  | 'ear'
  | 'tail'
  | 'grate'
  | 'jaw'
  | 'prop';

const VALID_ROLES: ReadonlySet<string> = new Set<RigRole>([
  'torso', 'pelvis', 'head', 'eye', 'arm-left', 'arm-right', 'arm', 'leg',
  'wing', 'wheel', 'tread', 'propeller', 'antenna', 'ear', 'tail', 'grate', 'jaw', 'prop',
]);

export type ActionVerb =
  | 'melee'
  | 'ranged'
  | 'aoe'
  | 'dash'
  | 'block'
  | 'use'
  | 'tinker'
  | 'summon'
  | 'emote';

const VALID_VERBS: ReadonlySet<string> = new Set<ActionVerb>([
  'melee', 'ranged', 'aoe', 'dash', 'block', 'use', 'tinker', 'summon', 'emote',
]);

export type ActionStyle =
  | 'swing'
  | 'slam'
  | 'thrust'
  | 'spin'
  | 'bite'
  | 'shoot'
  | 'lob'
  | 'volley'
  | 'beam'
  | 'cone'
  | 'shockwave'
  | 'dodge'
  | 'charge'
  | 'guard'
  | 'interact'
  | 'repair'
  | 'roar'
  | 'taunt';

const VALID_STYLES: ReadonlySet<string> = new Set<ActionStyle>([
  'swing', 'slam', 'thrust', 'spin', 'bite', 'shoot', 'lob', 'volley', 'beam',
  'cone', 'shockwave', 'dodge', 'charge', 'guard', 'interact', 'repair', 'roar', 'taunt',
]);

export type MovePolicy = 'free' | 'slow' | 'locked';

export type GaitKind = 'biped' | 'waddle' | 'quadruped' | 'spider' | 'hover' | 'tread' | 'stationary';

const VALID_GAITS: ReadonlySet<string> = new Set<GaitKind>([
  'biped', 'waddle', 'quadruped', 'spider', 'hover', 'tread', 'stationary',
]);

export interface SpringSpec {
  readonly stiffness: number;
  readonly damping: number;
  readonly amp: number;
}

export interface CompiledSocket {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly dir: readonly [number, number, number];
  readonly role: string | null;
  readonly r: number; // how big the thing at this point is (a hand), for telling whether it's inside something
}

export interface CompiledWeakpoint {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly sdfParts: readonly CompiledSdf[];
  readonly hp: number;
  readonly damageMult: number;
  readonly onBreak: string | null;
}

export interface CompiledRigJoint {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly role: RigRole | null;
  readonly side: 'left' | 'right' | 'center';
  readonly phase: number;
  readonly spring: SpringSpec | null;
  /** A hinge about X and how far it goes, in degrees (an elbow, a knee). Limbs reached by target need one. */
  readonly bend: readonly [number, number] | null;
  readonly child: CompiledRigPart;
}

export interface CompiledRigPart {
  readonly id: string;
  readonly role: RigRole | null;
  readonly sdfParts: readonly CompiledSdf[];
  readonly mass: number;
  readonly offset: readonly [number, number, number];
  readonly joints: readonly CompiledRigJoint[];
  readonly sockets: readonly CompiledSocket[];
  readonly weakpoints: readonly CompiledWeakpoint[];
}

export interface CompiledAbilityStage {
  readonly name: string;
  readonly kind: 'telegraph' | 'active' | 'recovery';
  readonly duration: number;
  readonly pose: string | null;
  readonly lockFacing: boolean;
  readonly onStart: Val | null;
}

export interface CompiledAbility {
  readonly id: string;
  readonly name: string;
  readonly verb: ActionVerb;
  readonly style: ActionStyle;
  readonly movePolicy: MovePolicy;
  readonly moveSpeedMult: number;
  readonly cooldown: number;
  readonly range: readonly [number, number];
  readonly interruptible: boolean;
  readonly stages: readonly CompiledAbilityStage[];
}

export interface CompiledProjectile {
  readonly id: string;
  readonly sdfParts: readonly CompiledSdf[];
  readonly radius: number;
  readonly speed: number;
  readonly gravity: number;
  readonly homing: number;
  readonly lifetime: number;
  readonly damage: number;
  readonly poiseDamage: number;
  readonly knockback: number;
  readonly color: readonly [number, number, number];
  readonly onHit: Val | null;
}

export interface CompiledSoundLayer {
  readonly osc: 'sine' | 'saw' | 'square' | 'triangle' | 'noise';
  readonly freqStart: number;
  readonly freqEnd: number;
  readonly curve: 'linear' | 'exp';
  readonly filter: {
    readonly type: 'lowpass' | 'bandpass' | 'highpass';
    readonly freqStart: number;
    readonly freqEnd: number;
  } | null;
  readonly env: { readonly a: number; readonly d: number; readonly s: number };
  readonly gain: number;
}

export interface CompiledSound {
  readonly id: string;
  readonly duration: number;
  readonly layers: readonly CompiledSoundLayer[];
}

export interface CompiledBrainTransition {
  readonly when: Val;
  readonly to: string;
}

export interface CompiledBrainState {
  readonly name: string;
  readonly enter: Val | null;
  readonly tick: Val | null;
  readonly exit: Val | null;
  readonly transitions: readonly CompiledBrainTransition[];
}

export interface CompiledBrain {
  readonly initial: string;
  readonly tickRate: number;
  readonly states: ReadonlyMap<string, CompiledBrainState>;
  readonly on: ReadonlyMap<string, Val>;
}

export interface CompiledBeingStats {
  readonly hp: number;
  readonly poise: number;
  readonly armor: number;
  readonly speed: number;
  readonly runMult: number;
  readonly turnRate: number;
  readonly jumpSpeed: number;
  readonly radius: number;
  readonly mass: number;
  readonly faction: 'player' | 'enemy' | 'neutral';
}

export interface CompiledLocomotion {
  readonly gait: GaitKind;
  readonly stride: number;
  readonly stepHeight: number;
  readonly hoverHeight: number;
  readonly waddle: number;
}

export interface CompiledBeing {
  readonly id: string;
  readonly name: string;
  readonly tags: readonly string[];
  readonly stats: CompiledBeingStats;
  readonly locomotion: CompiledLocomotion;
  readonly senses: { readonly visionRange: number; readonly aggroRadius: number };
  readonly body: CompiledRigPart;
  readonly poses: ReadonlyMap<string, ReadonlyMap<string, readonly [number, number, number]>>;
  readonly abilities: readonly string[];
  readonly initialState: MapVal;
  readonly brain: CompiledBrain | null;
}

export interface BlueprintSnapshot {
  readonly beings: Map<string, CompiledBeing>;
  readonly abilities: Map<string, CompiledAbility>;
  readonly projectiles: Map<string, CompiledProjectile>;
  readonly sounds: Map<string, CompiledSound>;
  readonly worlds: Map<string, CompiledWorld>;
  readonly scenes: Map<string, CompiledScene>;
}

export class BlueprintStore {
  beings = new Map<string, CompiledBeing>();
  abilities = new Map<string, CompiledAbility>();
  projectiles = new Map<string, CompiledProjectile>();
  sounds = new Map<string, CompiledSound>();
  worlds = new Map<string, CompiledWorld>();
  scenes = new Map<string, CompiledScene>();

  snapshot(): BlueprintSnapshot {
    return {
      beings: new Map(this.beings),
      abilities: new Map(this.abilities),
      projectiles: new Map(this.projectiles),
      sounds: new Map(this.sounds),
      worlds: new Map(this.worlds),
      scenes: new Map(this.scenes),
    };
  }

  restore(snap: BlueprintSnapshot): void {
    this.beings = snap.beings;
    this.abilities = snap.abilities;
    this.projectiles = snap.projectiles;
    this.sounds = snap.sounds;
    this.worlds = snap.worlds;
    this.scenes = snap.scenes;
  }
}

// ── Validation & Compilation Helpers ─────────────────────────────────────

function asMapVal(v: Val, path: string[]): MapVal {
  if (v.tag !== 'map') {
    throw new SclError({
      code: 'err/type',
      phase: 'validate',
      message: `Expected map, got ${valTypeName(v)} (${prStr(v)})`,
      path,
    });
  }
  return v;
}

function keyName(v: Val, path: string[]): string {
  if (v.tag === 'key') return fullName(v);
  if (v.tag === 'str') return v.value;
  throw new SclError({
    code: 'err/type',
    phase: 'validate',
    message: `Expected keyword, got ${valTypeName(v)} (${prStr(v)})`,
    path,
  });
}

function optNum(m: MapVal, key: string, fallback: number, path: string[]): number {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  return asNum(mapGet(m, k), `${path.join(' -> ')} :${key}`);
}

function optBool(m: MapVal, key: string, fallback: boolean): boolean {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const v = mapGet(m, k);
  return !(v.tag === 'nil' || (v.tag === 'bool' && !v.value));
}

function optFn(m: MapVal, key: string, path: string[]): Val | null {
  const k = makeKey(key);
  if (!mapHas(m, k)) return null;
  const v = mapGet(m, k);
  if (v.tag === 'nil') return null;
  if (v.tag !== 'fn') {
    throw new SclError({
      code: 'err/type',
      phase: 'validate',
      message: `:${key} expected a function, got ${valTypeName(v)}`,
      path: [...path, `:${key}`],
    });
  }
  return v;
}

function parseRole(m: MapVal, path: string[]): RigRole | null {
  const k = makeKey('role');
  if (!mapHas(m, k)) return null;
  const v = mapGet(m, k);
  if (v.tag === 'nil') return null;
  const name = keyName(v, [...path, ':role']);
  if (!VALID_ROLES.has(name)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `Unknown rig :role :${name}`,
      path: [...path, ':role'],
      expected: [...VALID_ROLES].map((r) => `:${r}`),
    });
  }
  return name as RigRole;
}

const MAX_RIG_PARTS = 64;

function compileRigPart(val: Val, path: string[], counter: { count: number }, limits?: Partial<SdfLimits>): CompiledRigPart {
  const m = asMapVal(val, path);
  const typeVal = mapGet(m, makeKey('type'), NIL);

  // Convenience: if someone passes a raw :sdf/* form directly as :body, wrap it in a single :torso part!
  if (typeVal.tag === 'key' && typeVal.ns === 'sdf') {
    counter.count++;
    return {
      id: 'torso',
      role: 'torso',
      sdfParts: compileFormParts(val, limits),
      mass: 60,
      offset: [0, 0, 0],
      joints: [],
      sockets: [],
      weakpoints: [],
    };
  }

  if (typeVal.tag !== 'key' || fullName(typeVal) !== 'rig/part') {
    throw new SclError({
      code: 'err/invalid-form',
      phase: 'validate',
      message: `Expected (part :id {...}) or an SDF form, got ${prStr(typeVal)}`,
      path,
    });
  }

  counter.count++;
  if (counter.count > MAX_RIG_PARTS) {
    throw new SclError({
      code: 'err/rig-too-complex',
      phase: 'validate',
      message: `Rig exceeded maximum part limit (${MAX_RIG_PARTS})`,
      path,
    });
  }

  const id = keyName(mapGet(m, makeKey('id'), NIL), [...path, ':id']);
  const partPath = [...path, `part:${id}`];
  const opts = asMapVal(mapGet(m, makeKey('opts'), EMPTY_MAP), partPath);
  const role = parseRole(opts, partPath);
  const mass = Math.max(0.1, optNum(opts, 'mass', 20, partPath));
  const offset: [number, number, number] = mapHas(opts, makeKey('offset'))
    ? asVec3(mapGet(opts, makeKey('offset')), `${partPath.join(' -> ')} :offset`)
    : [0, 0, 0];

  const formVal = mapGet(opts, makeKey('form'), NIL);
  const sdfParts = formVal.tag === 'nil' ? [] : compileFormParts(formVal, limits);

  const joints: CompiledRigJoint[] = [];
  const sockets: CompiledSocket[] = [];
  const weakpoints: CompiledWeakpoint[] = [];

  const childrenVal = mapGet(m, makeKey('children'), NIL);
  if (childrenVal.tag === 'vec') {
    for (let i = 0; i < childrenVal.items.length; i++) {
      const child = childrenVal.items[i];
      const cm = asMapVal(child, [...partPath, `[${i}]`]);
      const cType = mapGet(cm, makeKey('type'), NIL);
      if (cType.tag !== 'key') {
        throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `Invalid rig child ${prStr(child)}`, path: partPath });
      }
      const cKind = fullName(cType);
      if (cKind === 'rig/joint') {
        const jId = keyName(mapGet(cm, makeKey('id'), NIL), [...partPath, 'joint']);
        const jPath = [...partPath, `joint:${jId}`];
        const jOpts = asMapVal(mapGet(cm, makeKey('opts'), EMPTY_MAP), jPath);
        const at: [number, number, number] = mapHas(jOpts, makeKey('at'))
          ? asVec3(mapGet(jOpts, makeKey('at')), `${jPath.join(' -> ')} :at`)
          : [0, 0, 0];
        const jRole = parseRole(jOpts, jPath);
        const sideVal = mapGet(jOpts, makeKey('side'), NIL);
        let side: 'left' | 'right' | 'center' = 'center';
        if (sideVal.tag === 'key') {
          const sn = fullName(sideVal);
          if (sn === 'left' || sn === 'right' || sn === 'center') side = sn;
        } else if (jRole === 'arm-left') {
          side = 'left';
        } else if (jRole === 'arm-right') {
          side = 'right';
        } else if (at[0] > 0.05) {
          side = 'left';
        } else if (at[0] < -0.05) {
          side = 'right';
        }
        const defaultPhase = side === 'right' ? 0.5 : 0.0;
        const phase = optNum(jOpts, 'phase', defaultPhase, jPath);

        let spring: SpringSpec | null = null;
        if (mapHas(jOpts, makeKey('spring'))) {
          const sp = mapGet(jOpts, makeKey('spring'));
          if (sp.tag === 'map') {
            spring = {
              stiffness: Math.max(10, optNum(sp, 'stiffness', 140, jPath)),
              damping: Math.max(1, optNum(sp, 'damping', 12, jPath)),
              amp: Math.max(0.05, optNum(sp, 'amp', 1.0, jPath)),
            };
          } else if (sp.tag === 'bool' && sp.value) {
            spring = { stiffness: 140, damping: 12, amp: 1.0 };
          }
        } else if (jRole === 'ear' || jRole === 'antenna' || jRole === 'tail') {
          spring = {
            stiffness: jRole === 'antenna' ? 160 : 120,
            damping: jRole === 'antenna' ? 9 : 11,
            amp: jRole === 'antenna' ? 1.25 : 1.0,
          };
        }

        let bend: [number, number] | null = null;
        if (mapHas(jOpts, makeKey('bend'))) {
          const b = mapGet(jOpts, makeKey('bend'));
          const lo = b.tag === 'vec' && b.items.length === 2 ? b.items[0] : NIL;
          const hi = b.tag === 'vec' && b.items.length === 2 ? b.items[1] : NIL;
          if ((lo.tag !== 'int' && lo.tag !== 'float') || (hi.tag !== 'int' && hi.tag !== 'float') || lo.value >= hi.value) {
            throw new SclError({ code: 'err/type', phase: 'validate', message: `:bend expected [lowest highest] degrees`, path: jPath });
          }
          bend = [lo.value, hi.value];
        }

        const childPart = compileRigPart(mapGet(cm, makeKey('child'), NIL), jPath, counter, limits);
        joints.push({ id: jId, at, role: jRole, side, phase, spring, bend, child: childPart });
      } else if (cKind === 'rig/socket') {
        const sId = keyName(mapGet(cm, makeKey('id'), NIL), [...partPath, 'socket']);
        const sOpts = asMapVal(mapGet(cm, makeKey('opts'), EMPTY_MAP), [...partPath, `socket:${sId}`]);
        const at: [number, number, number] = mapHas(sOpts, makeKey('at'))
          ? asVec3(mapGet(sOpts, makeKey('at')), `socket:${sId} :at`)
          : [0, 0, 0];
        const dir: [number, number, number] = mapHas(sOpts, makeKey('dir'))
          ? asVec3(mapGet(sOpts, makeKey('dir')), `socket:${sId} :dir`)
          : [0, 0, 1];
        const sRole = mapHas(sOpts, makeKey('role')) ? keyName(mapGet(sOpts, makeKey('role')), [...partPath, `socket:${sId}`]) : null;
        const r = Math.max(0, optNum(sOpts, 'r', 0, [...partPath, `socket:${sId}`]));
        sockets.push({ id: sId, at, dir, role: sRole, r });
      } else if (cKind === 'rig/weakpoint') {
        const wId = keyName(mapGet(cm, makeKey('id'), NIL), [...partPath, 'weakpoint']);
        const wPath = [...partPath, `weakpoint:${wId}`];
        const wOpts = asMapVal(mapGet(cm, makeKey('opts'), EMPTY_MAP), wPath);
        const at: [number, number, number] = mapHas(wOpts, makeKey('at'))
          ? asVec3(mapGet(wOpts, makeKey('at')), `${wId} :at`)
          : [0, 0, 0];
        const form = mapGet(wOpts, makeKey('form'), NIL);
        const wSdf = form.tag === 'nil' ? [] : compileFormParts(form, limits);
        const hp = Math.max(1, optNum(wOpts, 'hp', 100, wPath));
        const damageMult = Math.max(1, optNum(wOpts, 'damage-mult', 2.0, wPath));
        const onBreak = mapHas(wOpts, makeKey('on-break')) ? keyName(mapGet(wOpts, makeKey('on-break')), wPath) : null;
        weakpoints.push({ id: wId, at, sdfParts: wSdf, hp, damageMult, onBreak });
      } else {
        throw new SclError({
          code: 'err/invalid-form',
          phase: 'validate',
          message: `Unexpected child type :${cKind} inside (part :${id} ...)`,
          path: partPath,
          expected: ['joint', 'socket', 'weakpoint'],
        });
      }
    }
  }

  return { id, role, sdfParts, mass, offset, joints, sockets, weakpoints };
}

export function compileBeing(id: string, specVal: Val, limits?: Partial<SdfLimits>): CompiledBeing {
  const path = [`:${id}`];
  const m = asMapVal(specVal, path);

  const nameVal = mapGet(m, makeKey('name'), NIL);
  const name = nameVal.tag === 'str' ? nameVal.value : id;

  const tags: string[] = [];
  const tagsVal = mapGet(m, makeKey('tags'), NIL);
  if (tagsVal.tag === 'set' || tagsVal.tag === 'vec') {
    for (const t of tagsVal.items) tags.push(keyName(t, [...path, ':tags']));
  }

  const statsMap = mapHas(m, makeKey('stats')) ? asMapVal(mapGet(m, makeKey('stats')), [...path, ':stats']) : EMPTY_MAP;
  const factionRaw = mapHas(statsMap, makeKey('faction'))
    ? keyName(mapGet(statsMap, makeKey('faction')), [...path, ':stats', ':faction'])
    : tags.includes('player') ? 'player' : tags.includes('friendly') ? 'neutral' : 'enemy';
  const faction: 'player' | 'enemy' | 'neutral' =
    factionRaw === 'player' || factionRaw === 'enemy' || factionRaw === 'neutral' ? factionRaw : 'enemy';

  const stats: CompiledBeingStats = {
    hp: Math.max(1, optNum(statsMap, 'hp', 100, [...path, ':stats'])),
    poise: Math.max(1, optNum(statsMap, 'poise', 60, [...path, ':stats'])),
    armor: Math.max(0, optNum(statsMap, 'armor', 0, [...path, ':stats'])),
    speed: Math.max(0.5, Math.min(25, optNum(statsMap, 'speed', 4.8, [...path, ':stats']))),
    runMult: Math.max(1.0, Math.min(2.5, optNum(statsMap, 'run-mult', 1.45, [...path, ':stats']))),
    turnRate: Math.max(30, Math.min(1080, optNum(statsMap, 'turn-rate', 320, [...path, ':stats']))),
    jumpSpeed: Math.max(2, Math.min(20, optNum(statsMap, 'jump-speed', 7.5, [...path, ':stats']))),
    radius: Math.max(0.25, Math.min(6, optNum(statsMap, 'radius', 0.75, [...path, ':stats']))),
    mass: Math.max(1, optNum(statsMap, 'mass', 60, [...path, ':stats'])),
    faction,
  };

  const locoMap = mapHas(m, makeKey('locomotion')) ? asMapVal(mapGet(m, makeKey('locomotion')), [...path, ':locomotion']) : EMPTY_MAP;
  const gaitRaw = mapHas(locoMap, makeKey('gait')) ? keyName(mapGet(locoMap, makeKey('gait')), [...path, ':locomotion', ':gait']) : 'biped';
  if (!VALID_GAITS.has(gaitRaw)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `Unknown locomotion :gait :${gaitRaw}`,
      path: [...path, ':locomotion', ':gait'],
      expected: [...VALID_GAITS].map((g) => `:${g}`),
    });
  }
  const locomotion: CompiledLocomotion = {
    gait: gaitRaw as GaitKind,
    stride: Math.max(0.3, optNum(locoMap, 'stride', 1.4, [...path, ':locomotion'])),
    stepHeight: Math.max(0.05, optNum(locoMap, 'step-height', 0.28, [...path, ':locomotion'])),
    hoverHeight: Math.max(0, optNum(locoMap, 'hover-height', 0, [...path, ':locomotion'])),
    waddle: Math.max(0, Math.min(2, optNum(locoMap, 'waddle', gaitRaw === 'waddle' ? 1.0 : 0.25, [...path, ':locomotion']))),
  };

  const sensesMap = mapHas(m, makeKey('senses')) ? asMapVal(mapGet(m, makeKey('senses')), [...path, ':senses']) : EMPTY_MAP;
  const senses = {
    visionRange: Math.max(2, optNum(sensesMap, 'vision-range', 24, [...path, ':senses'])),
    aggroRadius: Math.max(2, optNum(sensesMap, 'aggro-radius', 18, [...path, ':senses'])),
  };

  if (!mapHas(m, makeKey('body'))) {
    throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `defbeing :${id} is missing required :body`, path });
  }
  const body = compileRigPart(mapGet(m, makeKey('body')), [...path, ':body'], { count: 0 }, limits);

  // Named custom poses: {:windup {:arm-right [-140 0 20] :torso [-18 0 0]}}
  const poses = new Map<string, Map<string, readonly [number, number, number]>>();
  if (mapHas(m, makeKey('poses'))) {
    const posesMap = asMapVal(mapGet(m, makeKey('poses')), [...path, ':poses']);
    for (const [pk, pv] of posesMap.entries) {
      const pName = keyName(pk, [...path, ':poses']);
      const jMap = asMapVal(pv, [...path, ':poses', `:${pName}`]);
      const targets = new Map<string, readonly [number, number, number]>();
      for (const [jk, jv] of jMap.entries) {
        const jName = keyName(jk, [...path, ':poses', `:${pName}`]);
        targets.set(jName, asVec3(jv, `pose :${pName} :${jName}`));
      }
      poses.set(pName, targets);
    }
  }

  const abilities: string[] = [];
  if (mapHas(m, makeKey('abilities'))) {
    const abVal = mapGet(m, makeKey('abilities'));
    if (abVal.tag !== 'vec') {
      throw new SclError({ code: 'err/type', phase: 'validate', message: ':abilities must be a vector of ability keywords', path: [...path, ':abilities'] });
    }
    for (const a of abVal.items) abilities.push(keyName(a, [...path, ':abilities']));
  }

  const initialStateVal = mapGet(m, makeKey('state'), EMPTY_MAP);
  const initialState = initialStateVal.tag === 'map' ? initialStateVal : EMPTY_MAP;

  let brain: CompiledBrain | null = null;
  if (mapHas(m, makeKey('brain'))) {
    const bVal = mapGet(m, makeKey('brain'));
    if (bVal.tag !== 'nil') {
      const bm = asMapVal(bVal, [...path, ':brain']);
      const initial = mapHas(bm, makeKey('initial')) ? keyName(mapGet(bm, makeKey('initial')), [...path, ':brain', ':initial']) : 'idle';
      const tickRate = Math.max(1, Math.min(60, optNum(bm, 'tick-rate', 10, [...path, ':brain'])));

      const states = new Map<string, CompiledBrainState>();
      if (mapHas(bm, makeKey('states'))) {
        const sm = asMapVal(mapGet(bm, makeKey('states')), [...path, ':brain', ':states']);
        for (const [sk, sv] of sm.entries) {
          const sName = keyName(sk, [...path, ':brain', ':states']);
          const sPath = [...path, ':brain', ':states', `:${sName}`];
          const sMap = asMapVal(sv, sPath);
          const transitions: CompiledBrainTransition[] = [];
          if (mapHas(sMap, makeKey('transitions'))) {
            const tv = mapGet(sMap, makeKey('transitions'));
            if (tv.tag === 'vec') {
              for (const t of tv.items) {
                const tm = asMapVal(t, [...sPath, ':transitions']);
                const whenFn = optFn(tm, 'when', [...sPath, ':transitions']);
                if (!whenFn) {
                  throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: 'transition requires :when fn', path: sPath });
                }
                const to = keyName(mapGet(tm, makeKey('to'), NIL), [...sPath, ':transitions', ':to']);
                transitions.push({ when: whenFn, to });
              }
            }
          }
          states.set(sName, {
            name: sName,
            enter: optFn(sMap, 'enter', sPath),
            tick: optFn(sMap, 'tick', sPath),
            exit: optFn(sMap, 'exit', sPath),
            transitions,
          });
        }
      }

      const on = new Map<string, Val>();
      if (mapHas(bm, makeKey('on'))) {
        const om = asMapVal(mapGet(bm, makeKey('on')), [...path, ':brain', ':on']);
        for (const [ok, ov] of om.entries) {
          const evName = keyName(ok, [...path, ':brain', ':on']);
          if (ov.tag !== 'fn') {
            throw new SclError({ code: 'err/type', phase: 'validate', message: `:on :${evName} must be a function`, path: [...path, ':brain', ':on'] });
          }
          on.set(evName, ov);
        }
      }

      brain = { initial, tickRate, states, on };
    }
  }

  return { id, name, tags, stats, locomotion, senses, body, poses, abilities, initialState, brain };
}

export function compileAbility(id: string, specVal: Val): CompiledAbility {
  const path = [`:${id}`];
  const m = asMapVal(specVal, path);
  const nameVal = mapGet(m, makeKey('name'), NIL);
  const name = nameVal.tag === 'str' ? nameVal.value : id;

  const verbRaw = mapHas(m, makeKey('verb')) ? keyName(mapGet(m, makeKey('verb')), [...path, ':verb']) : 'melee';
  if (!VALID_VERBS.has(verbRaw)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `Unknown ability :verb :${verbRaw}`,
      path: [...path, ':verb'],
      expected: [...VALID_VERBS].map((v) => `:${v}`),
    });
  }

  const defaultStyle: ActionStyle =
    verbRaw === 'melee' ? 'swing'
      : verbRaw === 'ranged' ? 'shoot'
        : verbRaw === 'aoe' ? 'shockwave'
          : verbRaw === 'dash' ? 'dodge'
            : verbRaw === 'block' ? 'guard'
              : verbRaw === 'use' ? 'interact'
                : verbRaw === 'tinker' ? 'repair'
                  : 'roar';

  const styleRaw = mapHas(m, makeKey('style')) ? keyName(mapGet(m, makeKey('style')), [...path, ':style']) : defaultStyle;
  if (!VALID_STYLES.has(styleRaw)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `Unknown ability :style :${styleRaw}`,
      path: [...path, ':style'],
      expected: [...VALID_STYLES].map((s) => `:${s}`),
    });
  }

  let movePolicy: MovePolicy = 'slow';
  let moveSpeedMult = 0.35;
  if (mapHas(m, makeKey('move-policy'))) {
    const mp = mapGet(m, makeKey('move-policy'));
    const mpName = keyName(mp, [...path, ':move-policy']);
    if (mpName === 'free') { movePolicy = 'free'; moveSpeedMult = 1.0; }
    else if (mpName === 'locked') { movePolicy = 'locked'; moveSpeedMult = 0.0; }
    else { movePolicy = 'slow'; moveSpeedMult = optNum(m, 'move-speed-mult', 0.35, path); }
  }

  const cooldown = Math.max(0.05, optNum(m, 'cooldown', 1.0, path));
  let range: [number, number] = [0, 3.0];
  if (mapHas(m, makeKey('range'))) {
    const rv = mapGet(m, makeKey('range'));
    if (rv.tag === 'vec' && rv.items.length === 2) {
      range = [asNum(rv.items[0], ':range[0]'), asNum(rv.items[1], ':range[1]')];
    }
  }
  const interruptible = optBool(m, 'interruptible', true);

  const stagesVal = mapGet(m, makeKey('stages'), NIL);
  if (stagesVal.tag !== 'vec' || stagesVal.items.length === 0) {
    throw new SclError({
      code: 'err/invalid-form',
      phase: 'validate',
      message: `defability :${id} requires a non-empty :stages vector`,
      path,
    });
  }

  const stages: CompiledAbilityStage[] = stagesVal.items.map((st, idx) => {
    const sp = [...path, ':stages', `[${idx}]`];
    const sm = asMapVal(st, sp);
    const sName = mapHas(sm, makeKey('name')) ? keyName(mapGet(sm, makeKey('name')), sp) : `stage-${idx}`;
    let kind: 'telegraph' | 'active' | 'recovery' =
      idx === 0 && stagesVal.items.length >= 2 ? 'telegraph'
        : idx === stagesVal.items.length - 1 && stagesVal.items.length >= 3 ? 'recovery'
          : 'active';
    if (mapHas(sm, makeKey('kind'))) {
      const kn = keyName(mapGet(sm, makeKey('kind')), [...sp, ':kind']);
      if (kn === 'telegraph' || kn === 'active' || kn === 'recovery') kind = kn;
    } else if (sName === 'windup' || sName === 'telegraph' || sName === 'charge') {
      kind = 'telegraph';
    } else if (sName === 'recover' || sName === 'recovery') {
      kind = 'recovery';
    } else if (sName === 'strike' || sName === 'impact' || sName === 'active' || sName === 'volley' || sName === 'dash') {
      kind = 'active';
    }
    const duration = Math.max(0.02, Math.min(10, optNum(sm, 'duration', 0.25, sp)));
    const pose = mapHas(sm, makeKey('pose')) ? keyName(mapGet(sm, makeKey('pose')), [...sp, ':pose']) : null;
    const lockFacing = optBool(sm, 'lock-facing', kind === 'active');
    const onStart = optFn(sm, 'on-start', sp);
    return { name: sName, kind, duration, pose, lockFacing, onStart };
  });

  return {
    id,
    name,
    verb: verbRaw as ActionVerb,
    style: styleRaw as ActionStyle,
    movePolicy,
    moveSpeedMult,
    cooldown,
    range,
    interruptible,
    stages,
  };
}

export function compileProjectile(id: string, specVal: Val, limits?: Partial<SdfLimits>): CompiledProjectile {
  const path = [`:${id}`];
  const m = asMapVal(specVal, path);
  if (!mapHas(m, makeKey('form'))) {
    throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `defprojectile :${id} requires :form`, path });
  }
  const sdfParts = compileFormParts(mapGet(m, makeKey('form')), limits);
  const color: [number, number, number] = mapHas(m, makeKey('color'))
    ? asVec3(mapGet(m, makeKey('color')), `${id} :color`)
    : [1.0, 0.55, 0.15];

  return {
    id,
    sdfParts,
    radius: Math.max(0.08, Math.min(2.5, optNum(m, 'radius', 0.28, path))),
    speed: Math.max(1, Math.min(60, optNum(m, 'speed', 14, path))),
    gravity: optNum(m, 'gravity', 0, path),
    homing: Math.max(0, Math.min(360, optNum(m, 'homing', 0, path))),
    lifetime: Math.max(0.1, Math.min(15, optNum(m, 'lifetime', 3.0, path))),
    damage: Math.max(0, optNum(m, 'damage', 15, path)),
    poiseDamage: Math.max(0, optNum(m, 'poise-damage', 10, path)),
    knockback: Math.max(0, optNum(m, 'knockback', 5, path)),
    color,
    onHit: optFn(m, 'on-hit', path),
  };
}

export function compileSound(id: string, specVal: Val): CompiledSound {
  const path = [`:${id}`];
  const m = asMapVal(specVal, path);
  const duration = Math.max(0.03, Math.min(6.0, optNum(m, 'duration', 0.4, path)));
  const layersVal = mapGet(m, makeKey('layers'), NIL);
  if (layersVal.tag !== 'vec' || layersVal.items.length === 0) {
    throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `defsound :${id} requires :layers`, path });
  }

  const layers: CompiledSoundLayer[] = layersVal.items.map((lv, idx) => {
    const lp = [...path, ':layers', `[${idx}]`];
    const lm = asMapVal(lv, lp);
    const oscRaw = mapHas(lm, makeKey('osc')) ? keyName(mapGet(lm, makeKey('osc')), lp) : 'sine';
    const osc: CompiledSoundLayer['osc'] =
      oscRaw === 'sine' || oscRaw === 'saw' || oscRaw === 'square' || oscRaw === 'triangle' || oscRaw === 'noise'
        ? oscRaw
        : 'sine';

    let freqStart = 220;
    let freqEnd = 220;
    if (mapHas(lm, makeKey('freq'))) {
      const fv = mapGet(lm, makeKey('freq'));
      if (fv.tag === 'vec' && fv.items.length >= 2) {
        freqStart = Math.max(20, asNum(fv.items[0], ':freq[0]'));
        freqEnd = Math.max(20, asNum(fv.items[1], ':freq[1]'));
      } else {
        freqStart = freqEnd = Math.max(20, asNum(fv, ':freq'));
      }
    }

    const curveRaw = mapHas(lm, makeKey('curve')) ? keyName(mapGet(lm, makeKey('curve')), lp) : 'exp';
    const curve: 'linear' | 'exp' = curveRaw === 'linear' ? 'linear' : 'exp';

    let filter: CompiledSoundLayer['filter'] = null;
    if (mapHas(lm, makeKey('filter'))) {
      const fm = asMapVal(mapGet(lm, makeKey('filter')), [...lp, ':filter']);
      const ft = mapHas(fm, makeKey('type')) ? keyName(mapGet(fm, makeKey('type')), [...lp, ':filter']) : 'lowpass';
      const fType: 'lowpass' | 'bandpass' | 'highpass' =
        ft === 'bandpass' || ft === 'highpass' ? ft : 'lowpass';
      let f0 = 1200, f1 = 400;
      if (mapHas(fm, makeKey('freq'))) {
        const ff = mapGet(fm, makeKey('freq'));
        if (ff.tag === 'vec' && ff.items.length >= 2) {
          f0 = Math.max(40, asNum(ff.items[0], ':filter :freq[0]'));
          f1 = Math.max(40, asNum(ff.items[1], ':filter :freq[1]'));
        } else {
          f0 = f1 = Math.max(40, asNum(ff, ':filter :freq'));
        }
      }
      filter = { type: fType, freqStart: f0, freqEnd: f1 };
    }

    const envMap = mapHas(lm, makeKey('env')) ? asMapVal(mapGet(lm, makeKey('env')), [...lp, ':env']) : EMPTY_MAP;
    const env = {
      a: Math.max(0.002, optNum(envMap, 'a', 0.01, lp)),
      d: Math.max(0.01, optNum(envMap, 'd', duration * 0.8, lp)),
      s: Math.max(0, Math.min(1, optNum(envMap, 's', 0.0, lp))),
    };
    const gain = Math.max(0, Math.min(1.5, optNum(lm, 'gain', 0.5, lp)));
    return { osc, freqStart, freqEnd, curve, filter, env, gain };
  });

  return { id, duration, layers };
}
