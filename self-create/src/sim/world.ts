import {
  DEFAULT_HANDLER_BUDGET,
  EMPTY_MAP,
  NIL,
  SclError,
  SclRuntime,
  SeededRng,
  asNum,
  asVec3,
  fullName,
  makeBool,
  makeFloat,
  makeHandle,
  makeInt,
  makeKey,
  makeList,
  makeMap,
  makeStr,
  makeVec,
  makeVec3,
  mapAssoc,
  mapGet,
  mapHas,
  prStr,
} from '../lang/index.ts';
import type { EvalResult, MapEntry, MapVal, Val } from '../lang/index.ts';
import {
  BlueprintStore,
  compileWorldNodes,
  installBeingDsl,
  installFormDsl,
  installSceneDsl,
  installWorldDsl,
} from '../ir/index.ts';
import type {
  CompiledAbility,
  CompiledBeing,
  CompiledProjectile,
  CompiledWorld,
  WorldCollider,
} from '../ir/index.ts';
import { createAnimState, stepAnimation, triggerHitFlash, triggerSquash } from './anim.ts';
import type { ActiveActionAnim, AnimState } from './anim.ts';

export const SIM_DT = 1 / 60;
const GRAVITY = -22.0;

export interface ActiveAbilityState {
  readonly ability: CompiledAbility;
  stageIdx: number;
  stageTime: number;
  targetPos: [number, number, number] | null;
  invulnerable: boolean;
}

export type EntityFaction = 'player' | 'enemy' | 'neutral' | 'ally';
export type EntityDisposition = 'friendly' | 'neutral' | 'enemy';

export interface Entity {
  readonly id: number;
  blueprintId: string;
  blueprint: CompiledBeing;
  name: string;
  tags: Set<string>;
  faction: EntityFaction;

  // Open-world exploration metadata
  disposition: EntityDisposition;
  provoked: boolean;
  recruited: boolean;
  greeted: boolean;
  greeting: string | null;
  title: string | null;
  biomeTag: string | null;
  originChunkKey: string | null;
  spawnKey: string | null;
  homePos: [number, number, number];
  /** Pure SCL source code for inspecting/live-editing procedural creatures in-world. */
  creatureSource: string | null;
  editedInWorld: boolean;
  wanderTimer: number;
  wanderTarget: [number, number] | null;

  // Transform & Physics
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; // radians; local +Z is forward
  grounded: boolean;

  // Combat & Stats
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  speedMult: number;
  speedBuffTimer: number;
  alive: boolean;
  deathTime: number;
  staggerTimer: number;
  poiseRegenDelay: number;

  // Locomotion & Action Channels
  moveDirX: number;
  moveDirZ: number;
  moveSpeedFactor: number;
  faceTargetPos: [number, number, number] | null;
  activeAbility: ActiveAbilityState | null;
  cooldowns: Map<string, number>;
  manualPose: string | null;

  // AI Brain State
  blackboard: MapVal;
  fsmState: string;
  fsmStateTime: number;
  aiAccum: number;
  targetId: number | null;

  // Speech & Visual Animation State
  speech: { text: string; timer: number } | null;
  anim: AnimState;
}

export interface ProjectileEntity {
  readonly id: number;
  readonly blueprintId: string;
  readonly blueprint: CompiledProjectile;
  readonly ownerId: number;
  readonly faction: EntityFaction;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number;
  alive: boolean;
}

export interface PlayerInput {
  readonly moveX: number;
  readonly moveZ: number;
  readonly sprint: boolean;
  readonly aimYaw: number | null;
  readonly jump: boolean;
  readonly dash: boolean;
  readonly primary: boolean;
  readonly secondary: boolean;
  readonly use: boolean;
}

export const EMPTY_PLAYER_INPUT: PlayerInput = Object.freeze({
  moveX: 0,
  moveZ: 0,
  sprint: false,
  aimYaw: null,
  jump: false,
  dash: false,
  primary: false,
  secondary: false,
  use: false,
});

export type WorldEvent =
  | {
      readonly kind: 'telegraph-ring';
      readonly x: number; readonly y: number; readonly z: number;
      readonly radius: number; readonly duration: number;
      readonly color: readonly [number, number, number];
    }
  | {
      readonly kind: 'shockwave';
      readonly x: number; readonly y: number; readonly z: number;
      readonly radius: number;
      readonly color: readonly [number, number, number];
    }
  | {
      readonly kind: 'burst';
      readonly x: number; readonly y: number; readonly z: number;
      readonly count: number;
      readonly color: readonly [number, number, number];
    }
  | {
      readonly kind: 'smoke';
      readonly x: number; readonly y: number; readonly z: number;
      readonly count: number;
    }
  | {
      readonly kind: 'shake';
      readonly intensity: number;
      readonly duration: number;
    }
  | {
      readonly kind: 'damage-number';
      readonly x: number; readonly y: number; readonly z: number;
      readonly amount: number;
      readonly crit: boolean;
    }
  | {
      readonly kind: 'sound';
      readonly soundId: string;
      readonly x: number; readonly y: number; readonly z: number;
      readonly pitch: number;
      readonly gain: number;
    }
  | {
      readonly kind: 'blueprint-updated';
      readonly blueprintKind: 'being' | 'ability' | 'projectile' | 'sound' | 'world' | 'scene';
      readonly id: string;
    }
  | {
      readonly kind: 'scene-control';
      readonly action: 'play' | 'stop';
      readonly sceneId: string | null;
      readonly startTime: number;
    };

function wrapAngle(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

const MAX_ENTITIES = 64;
const MAX_PROJECTILES = 128;
/** Deterministic input buffer window in 60Hz sim ticks (~167ms) so hits during hitstop or dash recovery never get dropped. */
const INPUT_BUFFER_TICKS = 10;

export type PlayerAbilitySlot = 'primary' | 'secondary' | 'dash' | 'use';

export class GameWorld {
  readonly runtime: SclRuntime;
  readonly blueprints: BlueprintStore;
  readonly entities = new Map<number, Entity>();
  readonly projectiles = new Map<number, ProjectileEntity>();
  readonly seed: number;
  readonly arenaRadius: number;

  playerId: number | null = null;
  player2Id: number | null = null;
  activeWorld: CompiledWorld | null = null;
  /** When true, disables arena containment walls and queries external infinite terrain/chunk colliders. */
  openWorldMode = false;
  externalHeightFn: ((x: number, z: number) => number) | null = null;
  externalColliders: readonly WorldCollider[] = [];
  tick = 0;
  hitstopTicks = 0;
  warnings: string[] = [];

  private nextEntityId = 1;
  private nextProjId = 1;
  private pendingEvents: WorldEvent[] = [];
  private readonly rng: SeededRng;
  private readonly inputBuffers = new Map<
    number,
    {
      action: { slot: PlayerAbilitySlot; ticks: number; aimYaw: number | null } | null;
      jumpTicks: number;
    }
  >();

  constructor(opts: { seed?: number; arenaRadius?: number } = {}) {
    this.seed = opts.seed ?? 2026;
    this.arenaRadius = opts.arenaRadius ?? 15.0;
    this.rng = new SeededRng(this.seed);
    this.blueprints = new BlueprintStore();
    this.runtime = new SclRuntime({ seed: this.seed });

    installFormDsl(this.runtime);
    installBeingDsl(this.runtime, {
      store: this.blueprints,
      onDefine: (blueprintKind, id) => {
        this.pendingEvents.push({ kind: 'blueprint-updated', blueprintKind, id });
      },
    });
    installWorldDsl(this.runtime, {
      registerWorld: (compiled) => {
        this.blueprints.worlds.set(compiled.id, compiled);
        if (!this.activeWorld || this.activeWorld.id === compiled.id) {
          this.activeWorld = compiled;
        }
        this.pendingEvents.push({ kind: 'blueprint-updated', blueprintKind: 'world', id: compiled.id });
      },
    });
    installSceneDsl(this.runtime, {
      registerScene: (compiled) => {
        this.blueprints.scenes.set(compiled.id, compiled);
        this.pendingEvents.push({ kind: 'blueprint-updated', blueprintKind: 'scene', id: compiled.id });
      },
    });
    this.installWorldBuiltins();
  }

  get time(): number {
    return this.tick * SIM_DT;
  }

  drainEvents(): WorldEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  /** Evaluates an SCL script transactionally (rolls back namespaces, blueprints, and active world on error). */
  evalScript(source: string, file = '<eval>'): EvalResult {
    const bpSnap = this.blueprints.snapshot();
    const prevWorld = this.activeWorld;
    const res = this.runtime.eval(source, { file, transactional: true });
    if (!res.ok) {
      this.blueprints.restore(bpSnap);
      this.activeWorld = prevWorld;
    }
    return res;
  }

  /** Activates a defined :world/... blueprint by ID. */
  setActiveWorld(worldId: string | null): boolean {
    if (worldId === null) {
      this.activeWorld = null;
      return true;
    }
    const w = this.blueprints.worlds.get(worldId);
    if (!w) return false;
    this.activeWorld = w;
    return true;
  }

  /** Base ground elevation (rolling open-world heightmap or flat y=0 in Arena mode). */
  baseGroundHeightAt(x: number, z: number): number {
    return this.openWorldMode && this.externalHeightFn ? this.externalHeightFn(x, z) : 0;
  }

  /** Active static world colliders (loaded wilderness chunks in openWorldMode, or activeWorld). */
  activeColliders(): readonly WorldCollider[] {
    if (this.openWorldMode) return this.externalColliders;
    return this.activeWorld ? this.activeWorld.colliders : [];
  }

  /** Returns the highest walkable surface Y under (x, z) (optionally capped at maxStepY). */
  terrainHeightAt(x: number, z: number, radius = 0, maxStepY = Infinity): number {
    let best = this.baseGroundHeightAt(x, z);
    const cols = this.activeColliders();
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.maxY > maxStepY || c.maxY <= best) continue;
      if (x + radius >= c.minX && x - radius <= c.maxX && z + radius >= c.minZ && z - radius <= c.maxZ) {
        best = c.maxY;
      }
    }
    return best;
  }

  getPlayer(slot: 1 | 2 = 1): Entity | null {
    const id = slot === 2 ? this.player2Id : this.playerId;
    if (id === null) return null;
    return this.entities.get(id) ?? null;
  }

  /** Returns all active human-controlled player entities in slot order (`[P1?, P2?]`). */
  getPlayers(): Entity[] {
    const out: Entity[] = [];
    const p1 = this.getPlayer(1);
    if (p1) out.push(p1);
    const p2 = this.getPlayer(2);
    if (p2 && p2.id !== p1?.id) out.push(p2);
    return out;
  }

  /** Returns true when `entityId` is controlled by Player 1 or Player 2 (AI brain skipped). */
  isHumanPlayer(entityId: number): boolean {
    return entityId === this.playerId || entityId === this.player2Id;
  }

  spawnBeing(
    blueprintId: string,
    opts: {
      at?: readonly [number, number, number];
      yawDeg?: number;
      tag?: string;
      isPlayer?: boolean;
      playerSlot?: 1 | 2;
      faction?: EntityFaction;
      disposition?: EntityDisposition;
      greeting?: string | null;
      title?: string | null;
      biomeTag?: string | null;
      originChunkKey?: string | null;
      spawnKey?: string | null;
      creatureSource?: string | null;
    } = {},
  ): Entity {
    if (this.entities.size >= MAX_ENTITIES) {
      throw new SclError({
        code: 'err/domain',
        message: `Maximum entity cap (${MAX_ENTITIES}) reached`,
      });
    }
    const bp = this.blueprints.beings.get(blueprintId);
    if (!bp) {
      throw new SclError({
        code: 'err/domain',
        message: `Unknown being blueprint :${blueprintId}`,
        hint: `Define it first with (defbeing :${blueprintId} {...}).`,
      });
    }

    const id = this.nextEntityId++;
    const at = opts.at ?? [0, 0, 0];
    const yaw = ((opts.yawDeg ?? 0) * Math.PI) / 180;
    const tags = new Set<string>(bp.tags);
    if (opts.tag) tags.add(opts.tag);
    const controlledSlot = opts.playerSlot ?? (opts.isPlayer ? 1 : undefined);
    if (controlledSlot !== undefined) tags.add('player');

    const faction: EntityFaction = opts.faction ?? (controlledSlot !== undefined ? 'player' : bp.stats.faction);
    const disposition: EntityDisposition =
      opts.disposition ??
      (faction === 'player' || faction === 'ally'
        ? 'friendly'
        : faction === 'neutral'
          ? 'neutral'
          : 'enemy');
    const baseY = this.baseGroundHeightAt(at[0], at[2]);
    const spawnY = this.openWorldMode ? Math.max(baseY, at[1]) : Math.max(0, at[1]);

    const entity: Entity = {
      id,
      blueprintId,
      blueprint: bp,
      name: bp.name,
      tags,
      faction,
      disposition,
      provoked: false,
      recruited: false,
      greeted: false,
      greeting: opts.greeting ?? null,
      title: opts.title ?? null,
      biomeTag: opts.biomeTag ?? null,
      originChunkKey: opts.originChunkKey ?? null,
      spawnKey: opts.spawnKey ?? null,
      homePos: [at[0], spawnY, at[2]],
      creatureSource: opts.creatureSource ?? null,
      editedInWorld: false,
      wanderTimer: ((id * 7) % 11) * 0.35,
      wanderTarget: null,
      x: at[0], y: spawnY, z: at[2],
      vx: 0, vy: 0, vz: 0,
      yaw,
      grounded: Math.abs(spawnY - baseY) <= 0.05,
      hp: bp.stats.hp,
      maxHp: bp.stats.hp,
      poise: bp.stats.poise,
      maxPoise: bp.stats.poise,
      speedMult: 1.0,
      speedBuffTimer: 0,
      alive: true,
      deathTime: 0,
      staggerTimer: 0,
      poiseRegenDelay: 0,
      moveDirX: 0,
      moveDirZ: 0,
      moveSpeedFactor: 1.0,
      faceTargetPos: null,
      activeAbility: null,
      cooldowns: new Map(),
      manualPose: null,
      blackboard: bp.initialState,
      fsmState: bp.brain?.initial ?? 'idle',
      fsmStateTime: 0,
      aiAccum: 0,
      targetId: null,
      speech: null,
      anim: createAnimState(),
    };

    this.entities.set(id, entity);
    if (controlledSlot === 1) {
      this.playerId = id;
    } else if (controlledSlot === 2) {
      this.player2Id = id;
    }

    // Run :on :spawn and initial state :enter handlers if present
    if (bp.brain) {
      const onSpawn = bp.brain.on.get('spawn');
      if (onSpawn) this.runHandler(entity, onSpawn, { kind: 'spawn' });
      const initSt = bp.brain.states.get(entity.fsmState);
      if (initSt?.enter) this.runHandler(entity, initSt.enter, null);
    }

    return entity;
  }

  hotReloadBlueprint(blueprintId: string): number {
    const bp = this.blueprints.beings.get(blueprintId);
    if (!bp) return 0;
    let updated = 0;
    for (const ent of this.entities.values()) {
      if (ent.blueprintId !== blueprintId) continue;
      const ratio = ent.maxHp > 0 ? ent.hp / ent.maxHp : 1;
      ent.blueprint = bp;
      ent.name = bp.name;
      ent.maxHp = bp.stats.hp;
      ent.hp = Math.max(1, Math.round(bp.stats.hp * ratio));
      ent.maxPoise = bp.stats.poise;
      ent.poise = Math.min(ent.poise, bp.stats.poise);
      updated++;
    }
    return updated;
  }

  /** Advances ONLY idle/breathing/spring animations (no movement, combat, or AI) for the matchup select screen. */
  stepIdlePreview(): void {
    for (const ent of this.entities.values()) {
      let lookYawOffset = 0;
      for (const other of this.entities.values()) {
        if (other.id !== ent.id && other.alive) {
          const desiredYaw = Math.atan2(other.x - ent.x, other.z - ent.z);
          lookYawOffset = wrapAngle(desiredYaw - ent.yaw);
          break;
        }
      }
      stepAnimation(ent.anim, {
        dt: SIM_DT,
        being: ent.blueprint,
        velX: 0,
        velY: 0,
        velZ: 0,
        yaw: ent.yaw,
        grounded: true,
        alive: true,
        deathTime: 0,
        staggered: false,
        lookYawOffset,
        activeAction: null,
        manualPose: null,
      });
    }
  }

  /** Clears any buffered player action/jump inputs (e.g. on rematch or screen switch). */
  clearInputBuffer(entityId?: number): void {
    if (entityId !== undefined) {
      this.inputBuffers.delete(entityId);
    } else {
      this.inputBuffers.clear();
    }
  }

  private getOrCreateBuffer(entityId: number): {
    action: { slot: PlayerAbilitySlot; ticks: number; aimYaw: number | null } | null;
    jumpTicks: number;
  } {
    let buf = this.inputBuffers.get(entityId);
    if (!buf) {
      buf = { action: null, jumpTicks: 0 };
      this.inputBuffers.set(entityId, buf);
    }
    return buf;
  }

  /** Resolves an entity's 4 player-mapped ability slots (shared by simulation input and HUD). */
  resolveAbilitySlots(ent: Entity): { slot: PlayerAbilitySlot; id: string }[] {
    const ids = ent.blueprint.abilities;
    const seen = new Set<string>();
    const findUnseenByVerb = (...verbs: string[]): string | undefined =>
      ids.find((id) => {
        if (seen.has(id)) return false;
        const ab = this.blueprints.abilities.get(id);
        return ab !== undefined && verbs.includes(ab.verb);
      });

    const out: { slot: PlayerAbilitySlot; id: string }[] = [];
    const add = (slot: PlayerAbilitySlot, id: string | undefined) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ slot, id });
    };

    add('primary', ids[0]);
    add('secondary', ids[1]);
    add('dash', findUnseenByVerb('dash') ?? (ids[2] && !seen.has(ids[2]) ? ids[2] : undefined));
    add(
      'use',
      findUnseenByVerb('use', 'emote') ??
        (ids[3] && !seen.has(ids[3]) ? ids[3] : ids.find((id) => !seen.has(id))),
    );
    return out;
  }

  private getSlotAbilityId(ent: Entity, slot: PlayerAbilitySlot): string | null {
    const match = this.resolveAbilitySlots(ent).find((s) => s.slot === slot);
    return match ? match.id : null;
  }

  private collectFreshSlots(input: PlayerInput): PlayerAbilitySlot[] {
    const fresh: PlayerAbilitySlot[] = [];
    if (input.dash) fresh.push('dash');
    if (input.primary) fresh.push('primary');
    if (input.secondary) fresh.push('secondary');
    if (input.use) fresh.push('use');
    return fresh;
  }

  private recordInputBuffer(entityId: number | null, input: PlayerInput): void {
    if (entityId === null) return;
    const buf = this.getOrCreateBuffer(entityId);
    if (input.jump) buf.jumpTicks = INPUT_BUFFER_TICKS;
    const fresh = this.collectFreshSlots(input);
    if (fresh.length > 0) {
      const preferred = fresh.find((s) => s !== 'dash') ?? fresh[0];
      buf.action = { slot: preferred, ticks: INPUT_BUFFER_TICKS, aimYaw: input.aimYaw };
    }
  }

  private tryCastPlayerSlot(player: Entity, slot: PlayerAbilitySlot, aimYaw: number | null): boolean {
    const abId = this.getSlotAbilityId(player, slot);
    if (slot === 'dash' && !abId) {
      return this.triggerDash(player);
    }
    if (!abId) return false;

    const effectiveYaw = aimYaw ?? player.yaw;
    const forwardPos: [number, number, number] = [
      player.x + Math.sin(effectiveYaw) * 6,
      player.y + 0.9,
      player.z + Math.cos(effectiveYaw) * 6,
    ];
    const prevYaw = player.yaw;
    if ((slot === 'primary' || slot === 'secondary') && aimYaw !== null) {
      player.yaw = aimYaw;
    }
    const ok = this.startAbility(player, abId, forwardPos);
    if (!ok) player.yaw = prevYaw;
    return ok;
  }

  /** Applies player controls through the exact same Action Verb / Locomotion pipeline as AI. */
  applyPlayerInput(input: PlayerInput, slot: 1 | 2 = 1): void {
    const player = this.getPlayer(slot);
    if (!player || !player.alive) {
      const id = slot === 2 ? this.player2Id : this.playerId;
      if (id !== null) this.inputBuffers.delete(id);
      return;
    }
    const buf = this.getOrCreateBuffer(player.id);
    if (player.staggerTimer > 0) {
      // Preserve presses made right before stagger ends instead of silently dropping them
      if (buf.jumpTicks > 0) buf.jumpTicks--;
      if (buf.action) {
        buf.action.ticks--;
        if (buf.action.ticks <= 0) buf.action = null;
      }
      this.recordInputBuffer(player.id, input);
      return;
    }

    const len = Math.hypot(input.moveX, input.moveZ);
    if (len > 0.01) {
      const analogMag = Math.min(1.0, len);
      player.moveDirX = input.moveX / len;
      player.moveDirZ = input.moveZ / len;
      player.moveSpeedFactor = (input.sprint ? player.blueprint.stats.runMult : 1.0) * analogMag;
    } else {
      player.moveDirX = 0;
      player.moveDirZ = 0;
      player.moveSpeedFactor = 0;
    }

    if (input.jump) {
      buf.jumpTicks = this.triggerJump(player) ? 0 : INPUT_BUFFER_TICKS;
    } else if (buf.jumpTicks > 0) {
      if (this.triggerJump(player)) buf.jumpTicks = 0;
      else buf.jumpTicks--;
    }

    const fresh = this.collectFreshSlots(input);
    if (fresh.length > 0) {
      let fired = false;
      for (const abSlot of fresh) {
        if (this.tryCastPlayerSlot(player, abSlot, input.aimYaw)) {
          buf.action = null;
          fired = true;
          break;
        }
      }
      if (!fired) {
        const preferred = fresh.find((s) => s !== 'dash') ?? fresh[0];
        buf.action = { slot: preferred, ticks: INPUT_BUFFER_TICKS, aimYaw: input.aimYaw };
      }
    } else if (buf.action !== null) {
      if (this.tryCastPlayerSlot(player, buf.action.slot, buf.action.aimYaw)) {
        buf.action = null;
      } else {
        buf.action.ticks--;
        if (buf.action.ticks <= 0) buf.action = null;
      }
    }
  }

  /** Advances the deterministic world simulation by exactly one 60Hz tick (1P or local 2P). */
  step(playerInput: PlayerInput = EMPTY_PLAYER_INPUT, player2Input: PlayerInput = EMPTY_PLAYER_INPUT): void {
    this.tick++;

    // Brief hitstop freezes physics/actions for tactile impact juice while keeping hit-flash
    // alive and buffering any player button press made during the freeze frame.
    if (this.hitstopTicks > 0) {
      this.recordInputBuffer(this.playerId, playerInput);
      if (this.player2Id !== null) this.recordInputBuffer(this.player2Id, player2Input);
      this.hitstopTicks--;
      for (const ent of this.entities.values()) {
        if (ent.anim.hitFlash > 0) ent.anim.hitFlash = Math.max(0, ent.anim.hitFlash - SIM_DT);
      }
      return;
    }

    this.applyPlayerInput(playerInput, 1);
    if (this.player2Id !== null) {
      this.applyPlayerInput(player2Input, 2);
    }

    // 1. Update timers, cooldowns, AI brains, and active ability stages
    for (const ent of this.entities.values()) {
      this.stepEntityLogic(ent);
    }

    // 2. Integrate physics, gravity, arena containment, and entity separation
    this.stepPhysics();

    // 3. Step projectiles & check collisions
    this.stepProjectiles();

    // 4. Advance 4-layer procedural animation for every entity
    for (const ent of this.entities.values()) {
      let lookYawOffset = 0;
      const target = ent.targetId !== null ? this.entities.get(ent.targetId) : null;
      if (target && target.alive) {
        const desiredYaw = Math.atan2(target.x - ent.x, target.z - ent.z);
        lookYawOffset = wrapAngle(desiredYaw - ent.yaw);
      }
      const activeAction: ActiveActionAnim | null = ent.activeAbility
        ? (() => {
            const st = ent.activeAbility.ability.stages[ent.activeAbility.stageIdx];
            return {
              verb: ent.activeAbility.ability.verb,
              style: ent.activeAbility.ability.style,
              stageKind: st.kind,
              stageProgress: clamp(ent.activeAbility.stageTime / Math.max(0.01, st.duration), 0, 1),
              poseName: st.pose,
            };
          })()
        : null;

      stepAnimation(ent.anim, {
        dt: SIM_DT,
        being: ent.blueprint,
        velX: ent.vx,
        velY: ent.vy,
        velZ: ent.vz,
        yaw: ent.yaw,
        grounded: ent.grounded,
        alive: ent.alive,
        deathTime: ent.deathTime,
        staggered: ent.staggerTimer > 0,
        lookYawOffset,
        activeAction,
        manualPose: ent.manualPose,
      });
    }
  }

  private stepEntityLogic(ent: Entity): void {
    if (ent.speech) {
      ent.speech.timer -= SIM_DT;
      if (ent.speech.timer <= 0) ent.speech = null;
    }

    if (!ent.alive) {
      ent.deathTime += SIM_DT;
      ent.moveDirX = 0;
      ent.moveDirZ = 0;
      return;
    }

    // Cooldowns & buffs
    for (const [k, v] of ent.cooldowns) {
      const next = v - SIM_DT;
      if (next <= 0) ent.cooldowns.delete(k);
      else ent.cooldowns.set(k, next);
    }

    if (ent.speedBuffTimer > 0) {
      ent.speedBuffTimer -= SIM_DT;
      if (ent.speedBuffTimer <= 0) ent.speedMult = 1.0;
    }

    if (ent.poiseRegenDelay > 0) {
      ent.poiseRegenDelay -= SIM_DT;
    } else if (ent.poise < ent.maxPoise && ent.staggerTimer <= 0) {
      ent.poise = Math.min(ent.maxPoise, ent.poise + ent.maxPoise * 0.15 * SIM_DT);
    }

    if (ent.staggerTimer > 0) {
      ent.staggerTimer -= SIM_DT;
      ent.moveDirX = 0;
      ent.moveDirZ = 0;
      ent.activeAbility = null;
      return;
    }

    // Active phased ability execution
    if (ent.activeAbility) {
      const active = ent.activeAbility;
      active.stageTime += SIM_DT;
      const curStage = active.ability.stages[active.stageIdx];
      if (active.stageTime >= curStage.duration) {
        active.stageIdx++;
        active.stageTime = 0;
        if (active.stageIdx >= active.ability.stages.length) {
          ent.activeAbility = null;
        } else {
          this.enterAbilityStage(ent, active);
        }
      }
    }

    // AI Brain (skip for human-controlled entities P1 & P2)
    if (!this.isHumanPlayer(ent.id) && ent.blueprint.brain) {
      const brain = ent.blueprint.brain;
      ent.fsmStateTime += SIM_DT;
      ent.aiAccum += SIM_DT;
      const interval = 1 / brain.tickRate;
      if (ent.aiAccum >= interval) {
        ent.aiAccum -= interval;
        this.stepEntityBrain(ent);
      }
    }
  }

  private isFriendlySide(f: EntityFaction): boolean {
    return f === 'player' || f === 'ally';
  }

  private canDamageFaction(attackerFaction: EntityFaction, target: Entity): boolean {
    if (this.isFriendlySide(attackerFaction) && this.isFriendlySide(target.faction)) return false;
    if (attackerFaction === 'enemy' && target.faction === 'enemy') return false;
    if (attackerFaction === 'enemy' && target.faction === 'neutral' && !target.provoked) return false;
    if (attackerFaction === 'ally' && target.faction === 'neutral' && !target.provoked) return false;
    return true;
  }

  private isHostilePair(seeker: Entity, other: Entity): boolean {
    if (this.isFriendlySide(seeker.faction)) {
      return other.faction === 'enemy' || (other.faction === 'neutral' && other.provoked);
    }
    if (seeker.faction === 'enemy') {
      return this.isFriendlySide(other.faction);
    }
    // Neutral only turns hostile once provoked!
    return seeker.provoked && this.isFriendlySide(other.faction);
  }

  private findNearestHostile(ent: Entity): Entity | null {
    // Unrecruited friendly villagers stay peaceful
    if (ent.faction === 'ally' && !ent.recruited) {
      return null;
    }
    // Soft leash for roaming wild enemies in infinite open world
    if (this.openWorldMode && ent.faction === 'enemy') {
      const hd = Math.hypot(ent.x - ent.homePos[0], ent.z - ent.homePos[2]);
      if (hd > 28) return null;
    }
    const baseRange =
      this.openWorldMode && ent.faction === 'enemy'
        ? Math.min(ent.blueprint.senses.aggroRadius, ent.tags.has('boss') ? 19 : 14.5)
        : this.openWorldMode && ent.recruited
          ? 16
          : ent.blueprint.senses.aggroRadius;
    const rangeSq = baseRange * baseRange;
    let best: Entity | null = null;
    let bestDistSq = rangeSq;
    for (const other of this.entities.values()) {
      if (other.id === ent.id || !other.alive) continue;
      if (!this.isHostilePair(ent, other)) continue;
      const dx = other.x - ent.x;
      const dz = other.z - ent.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = other;
      }
    }
    return best;
  }

  private stepIdleOpenWorldAi(ent: Entity): void {
    const livingPlayers = this.getPlayers().filter((p) => p.alive);
    let nearestPlayer: Entity | null = null;
    let nearestPlayerDist = Infinity;
    for (const p of livingPlayers) {
      const d = Math.hypot(p.x - ent.x, p.z - ent.z);
      if (d < nearestPlayerDist) {
        nearestPlayerDist = d;
        nearestPlayer = p;
      }
    }
    const leadPlayer = livingPlayers[0] ?? null;

    // 1. Recruited ally companion follows nearest living human player in semicircle formation
    const followTarget = nearestPlayer ?? leadPlayer;
    if (ent.recruited && followTarget && followTarget.alive) {
      const slotAngle = followTarget.yaw + Math.PI + ((ent.id % 3) - 1) * 0.95;
      const goalX = followTarget.x + Math.sin(slotAngle) * 3.0;
      const goalZ = followTarget.z + Math.cos(slotAngle) * 3.0;
      const dx = goalX - ent.x;
      const dz = goalZ - ent.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 36) {
        const ty = this.terrainHeightAt(goalX, goalZ, ent.blueprint.stats.radius);
        ent.x = goalX;
        ent.y = ty;
        ent.z = goalZ;
        ent.vx = ent.vy = ent.vz = 0;
        ent.grounded = true;
        this.pendingEvents.push({ kind: 'smoke', x: goalX, y: ty + 0.4, z: goalZ, count: 6 });
        return;
      }
      if (dist > 1.35) {
        ent.moveDirX = dx / dist;
        ent.moveDirZ = dz / dist;
        ent.moveSpeedFactor = dist > 8.5 ? 1.45 : dist > 4.2 ? 1.12 : 0.78;
        ent.faceTargetPos = [goalX, ent.y, goalZ];
      } else {
        ent.moveDirX = 0;
        ent.moveDirZ = 0;
        ent.moveSpeedFactor = 0;
      }
      return;
    }

    // 2. Unrecruited friendly greeting wave when either player approaches
    if (ent.disposition === 'friendly' && nearestPlayer && nearestPlayer.alive) {
      if (nearestPlayerDist < 6.8) {
        ent.moveDirX = 0;
        ent.moveDirZ = 0;
        ent.moveSpeedFactor = 0;
        ent.faceTargetPos = [nearestPlayer.x, nearestPlayer.y, nearestPlayer.z];
        if (!ent.greeted) {
          ent.greeted = true;
          ent.speech = { text: ent.greeting ?? 'HI THERE, FRIEND!', timer: 3.0 };
          triggerSquash(ent.anim, 1.18, 1.6);
        }
        return;
      } else if (nearestPlayerDist > 15) {
        ent.greeted = false;
      }
    }

    // 3. Gentle deterministic wander / patrol around homePos
    const brainStep = ent.blueprint.brain ? 1 / ent.blueprint.brain.tickRate : 0.15;
    const hdx = ent.homePos[0] - ent.x;
    const hdz = ent.homePos[2] - ent.z;
    const hDist = Math.hypot(hdx, hdz);
    if (hDist > 12) {
      ent.moveDirX = hdx / hDist;
      ent.moveDirZ = hdz / hDist;
      ent.moveSpeedFactor = 0.65;
      ent.faceTargetPos = [ent.homePos[0], ent.y, ent.homePos[2]];
      return;
    }

    ent.wanderTimer -= brainStep;
    if (ent.wanderTimer <= 0) {
      const pause = ((this.tick + ent.id * 19) % 5) < 2;
      if (pause) {
        ent.wanderTarget = null;
        ent.wanderTimer = 1.6 + ((ent.id * 13 + this.tick) % 10) * 0.22;
      } else {
        const ang = (((ent.id * 2654435761) ^ Math.imul(this.tick, 97)) >>> 0) % 360;
        const rad = (ang * Math.PI) / 180;
        const dist = 2.4 + ((ent.id + this.tick) % 5) * 0.9;
        ent.wanderTarget = [ent.homePos[0] + Math.cos(rad) * dist, ent.homePos[2] + Math.sin(rad) * dist];
        ent.wanderTimer = 2.4 + ((ent.id * 7 + this.tick) % 7) * 0.3;
      }
    }

    if (ent.wanderTarget) {
      const wx = ent.wanderTarget[0] - ent.x;
      const wz = ent.wanderTarget[1] - ent.z;
      const wd = Math.hypot(wx, wz);
      if (wd > 0.65) {
        ent.moveDirX = wx / wd;
        ent.moveDirZ = wz / wd;
        ent.moveSpeedFactor = 0.42;
        ent.faceTargetPos = [ent.wanderTarget[0], ent.y, ent.wanderTarget[1]];
      } else {
        ent.wanderTarget = null;
        ent.moveDirX = 0;
        ent.moveDirZ = 0;
        ent.moveSpeedFactor = 0;
      }
    } else {
      ent.moveDirX = 0;
      ent.moveDirZ = 0;
      ent.moveSpeedFactor = 0;
    }
  }

  private stepEntityBrain(ent: Entity): void {
    const brain = ent.blueprint.brain;
    if (!brain) return;

    const target = this.findNearestHostile(ent);
    ent.targetId = target ? target.id : null;

    if (!target && this.openWorldMode && !ent.activeAbility) {
      this.stepIdleOpenWorldAi(ent);
      return;
    }

    const state = brain.states.get(ent.fsmState);
    if (!state) return;

    // 1. Evaluate transitions in order
    for (const tr of state.transitions) {
      const res = this.invokeBeingFn(ent, tr.when, null);
      if (res && !(res.tag === 'nil' || (res.tag === 'bool' && !res.value))) {
        this.transitionFsm(ent, tr.to);
        return;
      }
    }

    // 2. Run state's :tick handler if not locked in a non-interruptible ability
    if (state.tick && !ent.activeAbility) {
      this.runHandler(ent, state.tick, null);
    }
  }

  private transitionFsm(ent: Entity, nextStateName: string): void {
    const brain = ent.blueprint.brain;
    if (!brain || ent.fsmState === nextStateName) return;
    const prev = brain.states.get(ent.fsmState);
    if (prev?.exit) this.runHandler(ent, prev.exit, null);
    ent.fsmState = nextStateName;
    ent.fsmStateTime = 0;
    const next = brain.states.get(nextStateName);
    if (next?.enter) this.runHandler(ent, next.enter, null);
  }

  private startAbility(ent: Entity, abilityId: string, targetPos: [number, number, number] | null): boolean {
    if (!ent.alive || ent.staggerTimer > 0) return false;
    if (ent.activeAbility && !ent.activeAbility.ability.interruptible) return false;
    if (ent.activeAbility && ent.activeAbility.ability.id === abilityId) return false;
    if ((ent.cooldowns.get(abilityId) ?? 0) > 0) return false;

    const ability = this.blueprints.abilities.get(abilityId);
    if (!ability) return false;

    ent.cooldowns.set(abilityId, ability.cooldown);
    const active: ActiveAbilityState = {
      ability,
      stageIdx: 0,
      stageTime: 0,
      targetPos,
      invulnerable: ability.verb === 'dash' && ability.style === 'dodge',
    };
    ent.activeAbility = active;
    if (targetPos) {
      ent.faceTargetPos = targetPos;
    }
    this.enterAbilityStage(ent, active);
    return true;
  }

  private enterAbilityStage(ent: Entity, active: ActiveAbilityState): void {
    const stage = active.ability.stages[active.stageIdx];
    if (!stage) return;

    // Built-in cartoon juice on active impact stages
    if (stage.kind === 'active') {
      if (active.ability.verb === 'melee' && active.ability.style === 'slam') {
        triggerSquash(ent.anim, 0.76, -2.5);
      } else if (active.ability.verb === 'dash') {
        const dashSpeed = ent.blueprint.stats.speed * 2.9;
        const dirX = Math.hypot(ent.moveDirX, ent.moveDirZ) > 0.1 ? ent.moveDirX : Math.sin(ent.yaw);
        const dirZ = Math.hypot(ent.moveDirX, ent.moveDirZ) > 0.1 ? ent.moveDirZ : Math.cos(ent.yaw);
        ent.vx = dirX * dashSpeed;
        ent.vz = dirZ * dashSpeed;
        triggerSquash(ent.anim, 1.18, 1.8);
        this.pendingEvents.push({ kind: 'smoke', x: ent.x, y: ent.y + 0.3, z: ent.z, count: 4 });
      } else if (active.ability.verb === 'emote' && active.ability.style === 'roar') {
        triggerSquash(ent.anim, 1.18, 2.0);
      }
    }

    if (stage.onStart) {
      this.runHandler(ent, stage.onStart, { kind: 'stage-start', stage: stage.name });
    }
  }

  private triggerJump(ent: Entity): boolean {
    if (!ent.grounded || !ent.alive) return false;
    ent.vy = ent.blueprint.stats.jumpSpeed;
    ent.grounded = false;
    triggerSquash(ent.anim, 1.24, 2.2);
    this.pendingEvents.push({ kind: 'smoke', x: ent.x, y: ent.y + 0.1, z: ent.z, count: 4 });
    return true;
  }

  private triggerDash(ent: Entity): boolean {
    if (!ent.alive) return false;
    if ((ent.cooldowns.get('_dash') ?? 0) > 0) return false;
    ent.cooldowns.set('_dash', 1.1);
    const dirX = Math.hypot(ent.moveDirX, ent.moveDirZ) > 0.1 ? ent.moveDirX : Math.sin(ent.yaw);
    const dirZ = Math.hypot(ent.moveDirX, ent.moveDirZ) > 0.1 ? ent.moveDirZ : Math.cos(ent.yaw);
    ent.vx = dirX * ent.blueprint.stats.speed * 2.8;
    ent.vz = dirZ * ent.blueprint.stats.speed * 2.8;
    triggerSquash(ent.anim, 1.16, 1.5);
    this.pendingEvents.push({ kind: 'smoke', x: ent.x, y: ent.y + 0.25, z: ent.z, count: 5 });
    return true;
  }

  // ── Pure-Intent Handler Execution ──────────────────────────────────────

  private buildEntitySnapshot(ent: Entity): MapVal {
    const cdPairs: MapEntry[] = [];
    for (const [k, v] of ent.cooldowns) {
      const parts = k.includes('/') ? k.split('/') : [null, k];
      cdPairs.push([makeKey(parts[1] as string, parts[0] as string | null), makeFloat(v)]);
    }
    return makeMap([
      [makeKey('id'), makeHandle('entity', ent.id)],
      [makeKey('name'), makeStr(ent.name)],
      [makeKey('pos'), makeVec3(ent.x, ent.y, ent.z)],
      [makeKey('vel'), makeVec3(ent.vx, ent.vy, ent.vz)],
      [makeKey('yaw'), makeFloat((ent.yaw * 180) / Math.PI)],
      [makeKey('hp'), makeFloat(ent.hp)],
      [makeKey('max-hp'), makeFloat(ent.maxHp)],
      [makeKey('hp-ratio'), makeFloat(ent.maxHp > 0 ? ent.hp / ent.maxHp : 0)],
      [makeKey('poise'), makeFloat(ent.poise)],
      [makeKey('alive?'), makeBool(ent.alive)],
      [makeKey('state-name'), makeKey(ent.fsmState)],
      [makeKey('state-time'), makeFloat(ent.fsmStateTime)],
      [makeKey('casting?'), makeBool(ent.activeAbility !== null)],
      [makeKey('cooldowns'), makeMap(cdPairs)],
    ]);
  }

  private buildHandlerCtx(ent: Entity, eventInfo: Record<string, unknown> | null): MapVal {
    const target = ent.targetId !== null ? this.entities.get(ent.targetId) : null;
    let targetVal: Val = NIL;
    if (target && target.alive) {
      const dx = target.x - ent.x;
      const dy = target.y - ent.y;
      const dz = target.z - ent.z;
      const dist = Math.hypot(dx, dy, dz);
      const ang = (wrapAngle(Math.atan2(dx, dz) - ent.yaw) * 180) / Math.PI;
      targetVal = makeMap([
        [makeKey('id'), makeHandle('entity', target.id)],
        [makeKey('pos'), makeVec3(target.x, target.y, target.z)],
        [makeKey('dist'), makeFloat(dist)],
        [makeKey('angle'), makeFloat(ang)],
        [makeKey('hp-ratio'), makeFloat(target.maxHp > 0 ? target.hp / target.maxHp : 0)],
        [makeKey('visible?'), makeBool(true)],
      ]);
    } else if (ent.activeAbility?.targetPos) {
      const tp = ent.activeAbility.targetPos;
      targetVal = makeMap([
        [makeKey('pos'), makeVec3(tp[0], tp[1], tp[2])],
        [makeKey('dist'), makeFloat(Math.hypot(tp[0] - ent.x, tp[1] - ent.y, tp[2] - ent.z))],
      ]);
    }

    let eventVal: Val = NIL;
    if (eventInfo) {
      const ep: MapEntry[] = [];
      for (const [k, v] of Object.entries(eventInfo)) {
        if (typeof v === 'string') ep.push([makeKey(k), makeKey(v)]);
        else if (typeof v === 'number') ep.push([makeKey(k), makeFloat(v)]);
      }
      eventVal = makeMap(ep);
    }

    return makeMap([
      [makeKey('self'), this.buildEntitySnapshot(ent)],
      [makeKey('state'), ent.blackboard],
      [makeKey('target'), targetVal],
      [makeKey('event'), eventVal],
      [makeKey('tick'), makeInt(this.tick)],
      [makeKey('dt'), makeFloat(SIM_DT)],
    ]);
  }

  private invokeBeingFn(ent: Entity, fn: Val, eventInfo: Record<string, unknown> | null): Val | null {
    const ctxVal = this.buildHandlerCtx(ent, eventInfo);
    const callSeed = (this.seed ^ Math.imul(ent.id, 73856093) ^ Math.imul(this.tick, 19349663)) >>> 0;
    const res = this.runtime.invoke(fn, [ctxVal], {
      budget: DEFAULT_HANDLER_BUDGET,
      rngSeed: callSeed,
    });
    if (!res.ok) {
      this.warnings.push(`Entity ${ent.name}#${ent.id} handler error [${res.error.code}]: ${res.error.message}`);
      return null;
    }
    return res.value;
  }

  private runHandler(ent: Entity, fn: Val, eventInfo: Record<string, unknown> | null): void {
    const result = this.invokeBeingFn(ent, fn, eventInfo);
    if (!result || result.tag === 'nil') return;
    if (result.tag !== 'vec' && result.tag !== 'list') return;
    for (const intent of result.items) {
      if (intent.tag === 'vec' || intent.tag === 'list') {
        this.applyIntent(ent, intent.items);
      }
    }
  }

  private applyIntent(ent: Entity, items: readonly Val[]): void {
    if (items.length === 0 || items[0].tag !== 'key') return;
    const op = fullName(items[0]);

    switch (op) {
      case 'state/assoc': {
        let cur = ent.blackboard;
        for (let i = 1; i + 1 < items.length; i += 2) {
          cur = mapAssoc(cur, items[i], items[i + 1]);
        }
        ent.blackboard = cur;
        return;
      }

      case 'goto': {
        if (items[1]?.tag === 'key') {
          this.transitionFsm(ent, fullName(items[1]));
        }
        return;
      }

      case 'move/toward': {
        if (items[1]?.tag === 'vec') {
          const [tx, , tz] = asVec3(items[1], 'move/toward');
          const dx = tx - ent.x;
          const dz = tz - ent.z;
          const dist = Math.hypot(dx, dz);
          let speed = 1.0;
          let stopDist = 0.5;
          for (let i = 2; i + 1 < items.length; i += 2) {
            if (items[i].tag === 'key') {
              const k = fullName(items[i] as { tag: 'key'; ns: string | null; name: string });
              if (k === 'speed') speed = asNum(items[i + 1], ':speed');
              if (k === 'stop-dist') stopDist = asNum(items[i + 1], ':stop-dist');
            }
          }
          if (dist > stopDist) {
            ent.moveDirX = dx / dist;
            ent.moveDirZ = dz / dist;
            ent.moveSpeedFactor = clamp(speed, 0, 2.0);
            ent.faceTargetPos = [tx, ent.y, tz];
          } else {
            ent.moveDirX = 0;
            ent.moveDirZ = 0;
          }
        }
        return;
      }

      case 'move/strafe': {
        if (items[1]?.tag === 'vec') {
          const [tx, , tz] = asVec3(items[1], 'move/strafe');
          const dx = tx - ent.x;
          const dz = tz - ent.z;
          const dist = Math.max(0.01, Math.hypot(dx, dz));
          let dir = 1;
          let preferred = 6.0;
          for (let i = 2; i + 1 < items.length; i += 2) {
            if (items[i].tag === 'key') {
              const k = fullName(items[i] as { tag: 'key'; ns: string | null; name: string });
              if (k === 'dir' && items[i + 1].tag === 'key' && fullName(items[i + 1] as { tag: 'key'; ns: string | null; name: string }) === 'left') dir = -1;
              if (k === 'dist') preferred = asNum(items[i + 1], ':dist');
            }
          }
          // Tangential + gentle radial correction to orbit at preferred distance
          const rx = dx / dist;
          const rz = dz / dist;
          const txDir = -rz * dir;
          const tzDir = rx * dir;
          const radPull = clamp((dist - preferred) * 0.25, -0.6, 0.6);
          const mx = txDir + rx * radPull;
          const mz = tzDir + rz * radPull;
          const ml = Math.max(0.01, Math.hypot(mx, mz));
          ent.moveDirX = mx / ml;
          ent.moveDirZ = mz / ml;
          ent.moveSpeedFactor = 0.85;
          ent.faceTargetPos = [tx, ent.y, tz];
        }
        return;
      }

      case 'move/stop': {
        ent.moveDirX = 0;
        ent.moveDirZ = 0;
        ent.moveSpeedFactor = 0;
        return;
      }

      case 'face': {
        if (items[1]?.tag === 'vec') {
          ent.faceTargetPos = asVec3(items[1], 'face');
        }
        return;
      }

      case 'impulse': {
        if (items[1]?.tag === 'vec') {
          const [ix, iy, iz] = asVec3(items[1], 'impulse');
          ent.vx += clamp(ix, -25, 25);
          ent.vy += clamp(iy, -20, 20);
          ent.vz += clamp(iz, -25, 25);
          if (iy > 1) ent.grounded = false;
        }
        return;
      }

      case 'pose': {
        ent.manualPose = items[1]?.tag === 'key' ? fullName(items[1]) : null;
        return;
      }

      case 'cast': {
        if (items[1]?.tag === 'key') {
          const abId = fullName(items[1]);
          let targetPos: [number, number, number] | null = null;
          if (items[2]?.tag === 'map' && mapHas(items[2], makeKey('target'))) {
            targetPos = asVec3(mapGet(items[2], makeKey('target')), 'cast :target');
          }
          this.startAbility(ent, abId, targetPos);
        }
        return;
      }

      case 'action': {
        if (items[1]?.tag === 'key') {
          const verb = fullName(items[1]);
          if (verb === 'jump') this.triggerJump(ent);
          else if (verb === 'dash') this.triggerDash(ent);
        }
        return;
      }

      case 'damage/sphere': {
        if (items[1]?.tag === 'map') {
          const m = items[1];
          const at = mapHas(m, makeKey('at')) ? asVec3(mapGet(m, makeKey('at')), 'damage/sphere :at') : [ent.x, ent.y + 0.8, ent.z] as [number, number, number];
          const radius = mapHas(m, makeKey('radius')) ? asNum(mapGet(m, makeKey('radius')), ':radius') : 2.0;
          const amount = mapHas(m, makeKey('amount')) ? asNum(mapGet(m, makeKey('amount')), ':amount') : 15;
          const poiseDmg = mapHas(m, makeKey('poise')) ? asNum(mapGet(m, makeKey('poise')), ':poise') : amount * 0.75;
          const knockback = mapHas(m, makeKey('knockback')) ? asNum(mapGet(m, makeKey('knockback')), ':knockback') : 6;
          this.applySphereDamage(ent, at, radius, amount, poiseDmg, knockback);
        }
        return;
      }

      case 'damage/cone': {
        if (items[1]?.tag === 'map') {
          const m = items[1];
          const range = mapHas(m, makeKey('range')) ? asNum(mapGet(m, makeKey('range')), ':range') : 3.2;
          const angleDeg = mapHas(m, makeKey('angle')) ? asNum(mapGet(m, makeKey('angle')), ':angle') : 95;
          const amount = mapHas(m, makeKey('amount')) ? asNum(mapGet(m, makeKey('amount')), ':amount') : 22;
          const poiseDmg = mapHas(m, makeKey('poise')) ? asNum(mapGet(m, makeKey('poise')), ':poise') : amount * 0.9;
          const knockback = mapHas(m, makeKey('knockback')) ? asNum(mapGet(m, makeKey('knockback')), ':knockback') : 7;
          this.applyConeDamage(ent, range, angleDeg, amount, poiseDmg, knockback);
        }
        return;
      }

      case 'projectile/fire': {
        if (items[1]?.tag === 'key' && items[2]?.tag === 'map') {
          const projId = fullName(items[1]);
          const m = items[2];
          const at = mapHas(m, makeKey('at'))
            ? asVec3(mapGet(m, makeKey('at')), 'projectile/fire :at')
            : [ent.x, ent.y + 1.0, ent.z] as [number, number, number];
          const dir = mapHas(m, makeKey('dir'))
            ? asVec3(mapGet(m, makeKey('dir')), 'projectile/fire :dir')
            : [Math.sin(ent.yaw), 0, Math.cos(ent.yaw)] as [number, number, number];
          this.spawnProjectile(ent, projId, at, dir);
        }
        return;
      }

      case 'fx/emit': {
        if (items[1]?.tag === 'key' && items[2]?.tag === 'map') {
          const kind = fullName(items[1]);
          const m = items[2];
          const at = mapHas(m, makeKey('at')) ? asVec3(mapGet(m, makeKey('at')), 'fx :at') : [ent.x, ent.y, ent.z] as [number, number, number];
          const color = mapHas(m, makeKey('color')) ? asVec3(mapGet(m, makeKey('color')), 'fx :color') : [1.0, 0.55, 0.1] as [number, number, number];
          if (kind === 'telegraph-ring') {
            const gy = this.openWorldMode ? this.terrainHeightAt(at[0], at[2]) + 0.05 : at[1] > 0.2 ? at[1] + 0.03 : 0.03;
            this.pendingEvents.push({
              kind: 'telegraph-ring',
              x: at[0], y: gy, z: at[2],
              radius: mapHas(m, makeKey('radius')) ? asNum(mapGet(m, makeKey('radius')), ':radius') : 3.0,
              duration: mapHas(m, makeKey('duration')) ? asNum(mapGet(m, makeKey('duration')), ':duration') : 0.8,
              color,
            });
          } else if (kind === 'shockwave') {
            const gy = this.openWorldMode ? this.terrainHeightAt(at[0], at[2]) + 0.08 : at[1] > 0.2 ? at[1] + 0.08 : 0.08;
            this.pendingEvents.push({
              kind: 'shockwave',
              x: at[0], y: gy, z: at[2],
              radius: mapHas(m, makeKey('radius')) ? asNum(mapGet(m, makeKey('radius')), ':radius') : 4.0,
              color,
            });
          } else if (kind === 'burst') {
            this.pendingEvents.push({
              kind: 'burst',
              x: at[0], y: at[1], z: at[2],
              count: Math.min(24, Math.max(4, Math.round(mapHas(m, makeKey('count')) ? asNum(mapGet(m, makeKey('count')), ':count') : 10))),
              color,
            });
          } else if (kind === 'smoke') {
            this.pendingEvents.push({
              kind: 'smoke',
              x: at[0], y: at[1], z: at[2],
              count: Math.min(16, Math.max(2, Math.round(mapHas(m, makeKey('count')) ? asNum(mapGet(m, makeKey('count')), ':count') : 6))),
            });
          } else if (kind === 'shake') {
            this.pendingEvents.push({
              kind: 'shake',
              intensity: clamp(mapHas(m, makeKey('intensity')) ? asNum(mapGet(m, makeKey('intensity')), ':intensity') : 0.4, 0, 1.5),
              duration: clamp(mapHas(m, makeKey('duration')) ? asNum(mapGet(m, makeKey('duration')), ':duration') : 0.25, 0.05, 1.0),
            });
          }
        }
        return;
      }

      case 'sound/play': {
        if (items[1]?.tag === 'key') {
          const soundId = fullName(items[1]);
          const m = items[2]?.tag === 'map' ? items[2] : EMPTY_MAP;
          const at = mapHas(m, makeKey('at')) ? asVec3(mapGet(m, makeKey('at')), 'sound :at') : [ent.x, ent.y, ent.z] as [number, number, number];
          const pitch = mapHas(m, makeKey('pitch')) ? asNum(mapGet(m, makeKey('pitch')), ':pitch') : 1.0;
          const gain = mapHas(m, makeKey('gain')) ? asNum(mapGet(m, makeKey('gain')), ':gain') : 1.0;
          this.pendingEvents.push({ kind: 'sound', soundId, x: at[0], y: at[1], z: at[2], pitch, gain });
        }
        return;
      }

      case 'say': {
        if (items[1]?.tag === 'str') {
          let dur = 2.8;
          for (let i = 2; i + 1 < items.length; i += 2) {
            if (items[i].tag === 'key' && fullName(items[i] as { tag: 'key'; ns: string | null; name: string }) === 'duration') {
              dur = asNum(items[i + 1], ':duration');
            }
          }
          ent.speech = { text: items[1].value, timer: clamp(dur, 0.5, 8.0) };
        }
        return;
      }

      case 'buff/apply': {
        if (items[2]?.tag === 'map') {
          const m = items[2];
          const mult = mapHas(m, makeKey('mult')) ? asNum(mapGet(m, makeKey('mult')), ':mult') : 1.25;
          const dur = mapHas(m, makeKey('duration')) ? asNum(mapGet(m, makeKey('duration')), ':duration') : 5.0;
          ent.speedMult = clamp(mult, 0.25, 2.5);
          ent.speedBuffTimer = dur;
        }
        return;
      }

      case 'spawn': {
        if (items[1]?.tag === 'key') {
          const bpId = fullName(items[1]);
          const m = items[2]?.tag === 'map' ? items[2] : EMPTY_MAP;
          const at = mapHas(m, makeKey('at')) ? asVec3(mapGet(m, makeKey('at')), 'spawn :at') : [ent.x + 2, ent.y, ent.z] as [number, number, number];
          const tag = mapHas(m, makeKey('tag')) && mapGet(m, makeKey('tag')).tag === 'key'
            ? fullName(mapGet(m, makeKey('tag')) as { tag: 'key'; ns: string | null; name: string })
            : undefined;
          if (this.entities.size < MAX_ENTITIES && this.blueprints.beings.has(bpId)) {
            this.spawnBeing(bpId, { at, yawDeg: (ent.yaw * 180) / Math.PI, tag });
          }
        }
        return;
      }

      case 'despawn': {
        this.entities.delete(ent.id);
        return;
      }
    }
  }

  // ── Combat & Projectiles ───────────────────────────────────────────────

  private applySphereDamage(
    attacker: Entity,
    center: readonly [number, number, number],
    radius: number,
    amount: number,
    poiseDamage: number,
    knockback: number,
  ): void {
    let anyHit = false;
    for (const target of this.entities.values()) {
      if (target.id === attacker.id || !target.alive) continue;
      if (!this.canDamageFaction(attacker.faction, target)) continue;
      const dx = target.x - center[0];
      const dz = target.z - center[2];
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + target.blueprint.stats.radius) {
        const dirX = dist > 1e-4 ? dx / dist : Math.sin(attacker.yaw);
        const dirZ = dist > 1e-4 ? dz / dist : Math.cos(attacker.yaw);
        this.dealDamage(attacker, target, amount, poiseDamage, dirX * knockback, dirZ * knockback);
        anyHit = true;
      }
    }
    if (anyHit && amount >= 25) {
      this.hitstopTicks = Math.max(this.hitstopTicks, 3);
    }
  }

  private applyConeDamage(
    attacker: Entity,
    range: number,
    angleDeg: number,
    amount: number,
    poiseDamage: number,
    knockback: number,
  ): void {
    const fwdX = Math.sin(attacker.yaw);
    const fwdZ = Math.cos(attacker.yaw);
    const minCos = Math.cos(((angleDeg * 0.5) * Math.PI) / 180);
    let anyHit = false;

    for (const target of this.entities.values()) {
      if (target.id === attacker.id || !target.alive) continue;
      if (!this.canDamageFaction(attacker.faction, target)) continue;
      const dx = target.x - attacker.x;
      const dz = target.z - attacker.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + target.blueprint.stats.radius) continue;
      const dirX = dist > 1e-4 ? dx / dist : fwdX;
      const dirZ = dist > 1e-4 ? dz / dist : fwdZ;
      const dot = dirX * fwdX + dirZ * fwdZ;
      if (dist < target.blueprint.stats.radius + 0.6 || dot >= minCos) {
        this.dealDamage(attacker, target, amount, poiseDamage, dirX * knockback, dirZ * knockback);
        anyHit = true;
      }
    }
    if (anyHit) {
      this.hitstopTicks = Math.max(this.hitstopTicks, amount >= 20 ? 3 : 2);
    }
  }

  private dealDamage(
    attacker: Entity,
    target: Entity,
    rawAmount: number,
    poiseDamage: number,
    kbX: number,
    kbZ: number,
  ): void {
    if (!target.alive) return;
    if (target.activeAbility?.invulnerable) return;

    // Provoke peaceful neutral wildlife when struck by the player or an ally!
    if (target.faction === 'neutral' && !target.provoked && this.isFriendlySide(attacker.faction)) {
      target.provoked = true;
      target.speech = { text: 'HEY! WATCH IT!', timer: 2.2 };
    }

    const staggeredBonus = target.staggerTimer > 0 ? 1.5 : 1.0;
    const armorScale = 100 / (100 + target.blueprint.stats.armor * 2);
    const dmg = Math.max(1, Math.round(rawAmount * armorScale * staggeredBonus));
    target.hp = Math.max(0, target.hp - dmg);

    const massScale = clamp(60 / Math.max(20, target.blueprint.stats.mass), 0.25, 1.5);
    target.vx += kbX * massScale;
    target.vz += kbZ * massScale;

    triggerHitFlash(target.anim, 0.12);
    this.pendingEvents.push({
      kind: 'damage-number',
      x: target.x,
      y: target.y + 1.8,
      z: target.z,
      amount: dmg,
      crit: staggeredBonus > 1,
    });
    this.pendingEvents.push({
      kind: 'burst',
      x: target.x,
      y: target.y + 1.0,
      z: target.z,
      count: 8,
      color: [1.0, 0.9, 0.35],
    });

    // Poise break -> Stagger!
    target.poiseRegenDelay = 3.0;
    if (target.staggerTimer <= 0 && poiseDamage > 0) {
      target.poise -= poiseDamage;
      if (target.poise <= 0 && target.hp > 0) {
        target.poise = target.maxPoise;
        target.staggerTimer = 2.2;
        target.activeAbility = null;
        triggerSquash(target.anim, 0.72, -3.0);
        this.pendingEvents.push({
          kind: 'shockwave',
          x: target.x, y: target.y + 0.15, z: target.z,
          radius: 2.2,
          color: [1.0, 0.85, 0.2],
        });
        const onStagger = target.blueprint.brain?.on.get('stagger');
        if (onStagger) this.runHandler(target, onStagger, { kind: 'stagger', amount: dmg });
      }
    }

    const onDamage = target.blueprint.brain?.on.get('damage');
    if (onDamage && target.hp > 0) {
      this.runHandler(target, onDamage, { kind: 'damage', amount: dmg, source: attacker.id });
    }

    if (target.hp <= 0) {
      target.alive = false;
      target.activeAbility = null;
      target.staggerTimer = 0;
      this.pendingEvents.push({ kind: 'smoke', x: target.x, y: target.y + 1.0, z: target.z, count: 14 });
      const onDeath = target.blueprint.brain?.on.get('death');
      if (onDeath) this.runHandler(target, onDeath, { kind: 'death' });
    }
  }

  private spawnProjectile(
    owner: Entity,
    projId: string,
    at: readonly [number, number, number],
    dir: readonly [number, number, number],
  ): void {
    if (this.projectiles.size >= MAX_PROJECTILES) return;
    const bp = this.blueprints.projectiles.get(projId);
    if (!bp) return;
    const len = Math.max(1e-5, Math.hypot(dir[0], dir[1], dir[2]));
    const id = this.nextProjId++;
    this.projectiles.set(id, {
      id,
      blueprintId: projId,
      blueprint: bp,
      ownerId: owner.id,
      faction: owner.faction,
      x: at[0], y: at[1], z: at[2],
      vx: (dir[0] / len) * bp.speed,
      vy: (dir[1] / len) * bp.speed,
      vz: (dir[2] / len) * bp.speed,
      age: 0,
      alive: true,
    });
  }

  private stepProjectiles(): void {
    for (const p of this.projectiles.values()) {
      if (!p.alive) continue;
      p.age += SIM_DT;
      if (p.age >= p.blueprint.lifetime) {
        p.alive = false;
        this.projectiles.delete(p.id);
        continue;
      }

      // Optional gentle homing toward nearest opposing entity
      if (p.blueprint.homing > 0) {
        let best: Entity | null = null;
        let bestD = 18 * 18;
        for (const e of this.entities.values()) {
          if (!e.alive || e.id === p.ownerId) continue;
          if (!this.canDamageFaction(p.faction, e)) continue;
          if (e.faction === 'neutral' && !e.provoked) continue;
          const dSq = (e.x - p.x) ** 2 + (e.z - p.z) ** 2;
          if (dSq < bestD) { bestD = dSq; best = e; }
        }
        if (best) {
          const desiredX = best.x - p.x;
          const desiredY = best.y + 0.9 - p.y;
          const desiredZ = best.z - p.z;
          const dLen = Math.max(1e-4, Math.hypot(desiredX, desiredY, desiredZ));
          const speed = Math.max(1, Math.hypot(p.vx, p.vy, p.vz));
          const turn = ((p.blueprint.homing * Math.PI) / 180) * SIM_DT;
          const curX = p.vx / speed, curY = p.vy / speed, curZ = p.vz / speed;
          const nx = curX + ((desiredX / dLen) - curX) * clamp(turn, 0, 1);
          const ny = curY + ((desiredY / dLen) - curY) * clamp(turn, 0, 1);
          const nz = curZ + ((desiredZ / dLen) - curZ) * clamp(turn, 0, 1);
          const nl = Math.max(1e-4, Math.hypot(nx, ny, nz));
          p.vx = (nx / nl) * speed;
          p.vy = (ny / nl) * speed;
          p.vz = (nz / nl) * speed;
        }
      }

      p.vy -= p.blueprint.gravity * SIM_DT;
      p.x += p.vx * SIM_DT;
      p.y += p.vy * SIM_DT;
      p.z += p.vz * SIM_DT;

      // Ground hit (respects open-world rolling terrain elevation)
      const groundY = this.baseGroundHeightAt(p.x, p.z);
      if (p.y <= groundY + p.blueprint.radius * 0.5) {
        this.pendingEvents.push({ kind: 'burst', x: p.x, y: groundY + 0.15, z: p.z, count: 6, color: p.blueprint.color });
        p.alive = false;
        this.projectiles.delete(p.id);
        continue;
      }

      // Solid world obstacle cover hit
      const projCols = this.activeColliders();
      if (projCols.length > 0) {
        const pr = p.blueprint.radius;
        let hitWall = false;
        for (let i = 0; i < projCols.length; i++) {
          const c = projCols[i];
          if (!c.blocksProj) continue;
          const cx = clamp(p.x, c.minX, c.maxX);
          const cy = clamp(p.y, c.minY, c.maxY);
          const cz = clamp(p.z, c.minZ, c.maxZ);
          const ddx = p.x - cx, ddy = p.y - cy, ddz = p.z - cz;
          if (ddx * ddx + ddy * ddy + ddz * ddz <= pr * pr) {
            hitWall = true;
            break;
          }
        }
        if (hitWall) {
          this.pendingEvents.push({ kind: 'burst', x: p.x, y: p.y, z: p.z, count: 7, color: p.blueprint.color });
          p.alive = false;
          this.projectiles.delete(p.id);
          continue;
        }
      }

      // Entity hit check
      for (const target of this.entities.values()) {
        if (!target.alive || target.id === p.ownerId) continue;
        if (!this.canDamageFaction(p.faction, target)) continue;
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const dy = Math.max(0, Math.abs((target.y + 0.9) - p.y) - 0.95);
        const hitR = p.blueprint.radius + target.blueprint.stats.radius;
        if (dx * dx + dz * dz + dy * dy <= hitR * hitR) {
          const owner = this.entities.get(p.ownerId) ?? target;
          const len = Math.max(1e-4, Math.hypot(p.vx, p.vz));
          this.dealDamage(
            owner,
            target,
            p.blueprint.damage,
            p.blueprint.poiseDamage,
            (p.vx / len) * p.blueprint.knockback,
            (p.vz / len) * p.blueprint.knockback,
          );
          this.pendingEvents.push({ kind: 'burst', x: p.x, y: p.y, z: p.z, count: 10, color: p.blueprint.color });
          p.alive = false;
          this.projectiles.delete(p.id);
          break;
        }
      }
    }
  }

  // ── Physics & Arena Containment ────────────────────────────────────────

  private stepPhysics(): void {
    const ents = [...this.entities.values()];
    for (const ent of ents) {
      let moveScale = ent.speedMult * ent.moveSpeedFactor;
      let lockFacing = false;
      if (ent.activeAbility) {
        const ab = ent.activeAbility.ability;
        const st = ab.stages[ent.activeAbility.stageIdx];
        moveScale *= ab.moveSpeedMult;
        lockFacing = st?.lockFacing ?? false;
      }
      if (!ent.alive || ent.staggerTimer > 0) {
        moveScale = 0;
        lockFacing = true;
      }

      const targetVx = ent.moveDirX * ent.blueprint.stats.speed * moveScale;
      const targetVz = ent.moveDirZ * ent.blueprint.stats.speed * moveScale;
      const accel = ent.grounded ? 14.0 : 4.5;
      const blend = 1 - Math.exp(-accel * SIM_DT);
      // Don't damp away an active dash impulse
      if (!(ent.activeAbility?.ability.verb === 'dash' && ent.activeAbility.ability.stages[ent.activeAbility.stageIdx]?.kind === 'active')) {
        ent.vx += (targetVx - ent.vx) * blend;
        ent.vz += (targetVz - ent.vz) * blend;
      }

      const prevY = ent.y;
      const STEP_UP = 0.44;
      const entR = ent.blueprint.stats.radius;

      // Gravity & landing squash
      if (!ent.grounded) {
        ent.vy += GRAVITY * SIM_DT;
      }

      ent.x += ent.vx * SIM_DT;
      ent.y += ent.vy * SIM_DT;
      ent.z += ent.vz * SIM_DT;

      // Resolve horizontal collisions against solid world obstacles & buildings
      const physCols = this.activeColliders();
      if (physCols.length > 0) {
        for (let i = 0; i < physCols.length; i++) {
          const c = physCols[i];
          if (c.maxY <= prevY + STEP_UP) continue; // Low curb / stair / platform we are above or can step onto
          if (c.minY >= ent.y + 1.55) continue; // Overhead awning / sign well above head
          const nearX = clamp(ent.x, c.minX, c.maxX);
          const nearZ = clamp(ent.z, c.minZ, c.maxZ);
          const dx = ent.x - nearX;
          const dz = ent.z - nearZ;
          const distSq = dx * dx + dz * dz;
          if (distSq >= entR * entR) continue;

          let nx = 0;
          let nz = 0;
          let push = 0;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            nz = dz / dist;
            push = entR - dist;
          } else {
            // Center penetrated AABB — eject along shallowest axis
            const dLeft = ent.x - c.minX;
            const dRight = c.maxX - ent.x;
            const dBack = ent.z - c.minZ;
            const dFront = c.maxZ - ent.z;
            const m = Math.min(dLeft, dRight, dBack, dFront);
            if (m === dLeft) { nx = -1; push = dLeft + entR; }
            else if (m === dRight) { nx = 1; push = dRight + entR; }
            else if (m === dBack) { nz = -1; push = dBack + entR; }
            else { nz = 1; push = dFront + entR; }
          }
          ent.x += nx * push;
          ent.z += nz * push;

          const vn = ent.vx * nx + ent.vz * nz;
          if (vn < 0) {
            ent.vx -= vn * nx;
            ent.vz -= vn * nz;
          }

          // Smooth deterministic tangent slide so AI fighters wrap naturally around cars & buildings
          if (!this.isHumanPlayer(ent.id) && (ent.moveDirX !== 0 || ent.moveDirZ !== 0)) {
            const into = ent.moveDirX * nx + ent.moveDirZ * nz;
            if (into < -0.45) {
              const tx = -nz;
              const tz = nx;
              const target = ent.targetId !== null ? this.entities.get(ent.targetId) : null;
              let sign = 1;
              if (target) {
                const toT = (target.x - ent.x) * tx + (target.z - ent.z) * tz;
                if (Math.abs(toT) > 0.1) sign = toT >= 0 ? 1 : -1;
                else {
                  const midX = (c.minX + c.maxX) * 0.5;
                  const midZ = (c.minZ + c.maxZ) * 0.5;
                  sign = (ent.x - midX) * tx + (ent.z - midZ) * tz >= 0 ? 1 : -1;
                }
              }
              const slideSpd = ent.blueprint.stats.speed * moveScale * 0.85;
              ent.vx += tx * sign * slideSpd * 0.35;
              ent.vz += tz * sign * slideSpd * 0.35;
            }
          }
        }
      }

      // Compute walkable support height (rolling hills, bridges, sidewalks, stairs, cars, roofs)
      const supportY =
        this.openWorldMode || this.activeWorld
          ? this.terrainHeightAt(ent.x, ent.z, entR * 0.55, Math.max(prevY, ent.y) + STEP_UP)
          : 0;

      if (ent.y <= supportY && ent.vy <= 0) {
        if (!ent.grounded && ent.vy < -3.5) {
          triggerSquash(ent.anim, 0.78, -2.0);
          this.pendingEvents.push({ kind: 'smoke', x: ent.x, y: supportY + 0.08, z: ent.z, count: 4 });
        }
        ent.y = supportY;
        ent.vy = 0;
        ent.grounded = true;
      } else if (ent.grounded && ent.y > supportY + 0.02) {
        if (ent.y - supportY <= STEP_UP) {
          ent.y = supportY;
        } else {
          ent.grounded = false;
        }
      }

      // Smooth yaw turning toward movement or faceTarget
      if (!lockFacing) {
        let desiredYaw: number | null = null;
        if (ent.faceTargetPos) {
          const dx = ent.faceTargetPos[0] - ent.x;
          const dz = ent.faceTargetPos[2] - ent.z;
          if (dx * dx + dz * dz > 0.01) desiredYaw = Math.atan2(dx, dz);
        } else if (Math.hypot(ent.moveDirX, ent.moveDirZ) > 0.05) {
          desiredYaw = Math.atan2(ent.moveDirX, ent.moveDirZ);
        }
        if (desiredYaw !== null) {
          const maxStep = ((ent.blueprint.stats.turnRate * Math.PI) / 180) * SIM_DT;
          const delta = wrapAngle(desiredYaw - ent.yaw);
          ent.yaw = wrapAngle(ent.yaw + clamp(delta, -maxStep, maxStep));
        }
      }
      ent.faceTargetPos = null;

      // Keep inside active arena bounds when not exploring infinite wilderness
      if (!this.openWorldMode) {
        if (this.activeWorld && this.activeWorld.radius === null) {
          const [minX, maxX, minZ, maxZ] = this.activeWorld.bounds;
          ent.x = clamp(ent.x, minX + entR, maxX - entR);
          ent.z = clamp(ent.z, minZ + entR, maxZ - entR);
        } else {
          const boundR = this.activeWorld?.radius ?? this.arenaRadius;
          const maxR = Math.max(1.0, boundR - entR);
          const r = Math.hypot(ent.x, ent.z);
          if (r > maxR) {
            ent.x = (ent.x / r) * maxR;
            ent.z = (ent.z / r) * maxR;
          }
        }
      }
    }

    // Soft circle-circle separation between living beings
    for (let i = 0; i < ents.length; i++) {
      const a = ents[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < ents.length; j++) {
        const b = ents[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = a.blueprint.stats.radius + b.blueprint.stats.radius;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          const overlap = minDist - dist;
          const totalMass = a.blueprint.stats.mass + b.blueprint.stats.mass;
          const wa = b.blueprint.stats.mass / totalMass;
          const wb = a.blueprint.stats.mass / totalMass;
          a.x -= nx * overlap * wa;
          a.z -= nz * overlap * wa;
          b.x += nx * overlap * wb;
          b.z += nz * overlap * wb;
        }
      }
    }
  }

  // ── World Builtins Exposed to SCL ──────────────────────────────────────

  private installWorldBuiltins(): void {
    const reg = (name: string, doc: string, fn: Parameters<SclRuntime['registerBuiltin']>[2]) => {
      this.runtime.registerBuiltin('world', name, fn, doc);
    };

    reg('player', 'Returns snapshot of the current player entity, or nil.', (_args, ctx, span) => {
      ctx.requireCapability('read', 'world/player', span);
      const p = this.getPlayer();
      return p ? this.buildEntitySnapshot(p) : NIL;
    });

    reg('time', 'Returns {:tick N :seconds T}.', (_args, ctx, span) => {
      ctx.requireCapability('read', 'world/time', span);
      return makeMap([
        [makeKey('tick'), makeInt(this.tick)],
        [makeKey('seconds'), makeFloat(this.time)],
      ]);
    });

    reg('terrain-height', '(world/terrain-height [x z]) or (world/terrain-height x z) — Returns walkable surface Y at (x, z).', (args, ctx, span) => {
      ctx.requireCapability('read', 'world/terrain-height', span);
      if (args.length === 1 && args[0].tag === 'vec' && args[0].items.length >= 2) {
        const x = asNum(args[0].items[0], 'terrain-height x', span);
        const z = asNum(args[0].items[args[0].items.length === 3 ? 2 : 1], 'terrain-height z', span);
        return makeFloat(this.terrainHeightAt(x, z));
      }
      if (args.length >= 2) {
        const x = asNum(args[0], 'terrain-height x', span);
        const z = asNum(args[1], 'terrain-height z', span);
        return makeFloat(this.terrainHeightAt(x, z));
      }
      return makeFloat(0);
    });

    reg('entities-near', '(world/entities-near [x y z] radius) — Returns nearby entities sorted nearest-first.', (args, ctx, span) => {
      ctx.requireCapability('read', 'world/entities-near', span);
      const pos = asVec3(args[0], 'world/entities-near pos', span);
      const r = asNum(args[1], 'world/entities-near radius', span);
      const matches: { dist: number; snap: MapVal }[] = [];
      for (const e of this.entities.values()) {
        const d = Math.hypot(e.x - pos[0], e.y - pos[1], e.z - pos[2]);
        if (d <= r) matches.push({ dist: d, snap: this.buildEntitySnapshot(e) });
      }
      matches.sort((a, b) => a.dist - b.dist);
      return makeList(matches.map((m) => m.snap));
    });

    reg('blueprints', 'Lists all registered blueprint keywords.', (_args, ctx, span) => {
      ctx.requireCapability('read', 'world/blueprints', span);
      const toKeys = (m: Map<string, unknown>) =>
        makeVec([...m.keys()].sort().map((k) => {
          const [ns, name] = k.includes('/') ? k.split('/') : [null, k];
          return makeKey(name as string, ns as string | null);
        }));
      return makeMap([
        [makeKey('beings'), toKeys(this.blueprints.beings)],
        [makeKey('abilities'), toKeys(this.blueprints.abilities)],
        [makeKey('projectiles'), toKeys(this.blueprints.projectiles)],
        [makeKey('sounds'), toKeys(this.blueprints.sounds)],
        [makeKey('worlds'), toKeys(this.blueprints.worlds)],
        [makeKey('scenes'), toKeys(this.blueprints.scenes)],
      ]);
    });

    reg('spawn', '(world/spawn :being/id {:at [x y z] :yaw deg :tag :foo :player? false}) — Spawns a being.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/spawn', span);
      if (args.length < 1 || args[0].tag !== 'key') {
        throw new SclError({ code: 'err/type', message: 'world/spawn expects a :being/id keyword', span });
      }
      const bpId = fullName(args[0]);
      const opts = args[1]?.tag === 'map' ? args[1] : EMPTY_MAP;
      const at = mapHas(opts, makeKey('at')) ? asVec3(mapGet(opts, makeKey('at')), 'world/spawn :at', span) : [0, 0, 0] as [number, number, number];
      const yawDeg = mapHas(opts, makeKey('yaw')) ? asNum(mapGet(opts, makeKey('yaw')), 'world/spawn :yaw', span) : 0;
      const tagVal = mapGet(opts, makeKey('tag'), NIL);
      const tag = tagVal.tag === 'key' ? fullName(tagVal) : undefined;
      const playerVal = mapGet(opts, makeKey('player?'), NIL);
      const isPlayer = playerVal.tag === 'bool' && playerVal.value;
      const factionVal = mapGet(opts, makeKey('faction'), NIL);
      let faction: 'player' | 'enemy' | 'neutral' | undefined;
      if (factionVal.tag === 'key') {
        const fn = fullName(factionVal);
        if (fn === 'player' || fn === 'enemy' || fn === 'neutral') faction = fn;
      }
      const ent = this.spawnBeing(bpId, { at, yawDeg, tag, isPlayer, faction });
      return makeHandle('entity', ent.id);
    });

    reg('set-player', '(world/set-player entity-handle) — Assigns player control to an entity.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/set-player', span);
      if (args.length !== 1 || args[0].tag !== 'handle' || args[0].kind !== 'entity') {
        throw new SclError({ code: 'err/type', message: `world/set-player expects an #entity handle, got ${prStr(args[0] ?? NIL)}`, span });
      }
      const ent = this.entities.get(args[0].id);
      if (!ent) return NIL;
      this.playerId = ent.id;
      ent.faction = 'player';
      return args[0];
    });

    reg('despawn', '(world/despawn entity-handle) — Removes an entity from the world.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/despawn', span);
      if (args[0]?.tag === 'handle' && args[0].kind === 'entity') {
        this.entities.delete(args[0].id);
        this.inputBuffers.delete(args[0].id);
        if (this.playerId === args[0].id) this.playerId = null;
        if (this.player2Id === args[0].id) this.player2Id = null;
      }
      return NIL;
    });

    reg('clear-tag', '(world/clear-tag :tag) — Removes all entities carrying :tag.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/clear-tag', span);
      if (args[0]?.tag !== 'key') return makeInt(0);
      const tag = fullName(args[0]);
      let removed = 0;
      for (const [id, ent] of [...this.entities.entries()]) {
        if (ent.tags.has(tag)) {
          this.entities.delete(id);
          this.inputBuffers.delete(id);
          if (this.playerId === id) this.playerId = null;
          if (this.player2Id === id) this.player2Id = null;
          removed++;
        }
      }
      return makeInt(removed);
    });

    reg('hot-reload', '(world/hot-reload :being/id) — Hot-reloads live instances from updated blueprint.', (args, ctx, span) => {
      ctx.requireCapability('define', 'world/hot-reload', span);
      if (args[0]?.tag !== 'key') return makeInt(0);
      return makeInt(this.hotReloadBlueprint(fullName(args[0])));
    });

    reg('set-world', '(world/set-world :world/id) — Activates a defined 3D world blueprint.', (args, ctx, span) => {
      ctx.requireCapability('define', 'world/set-world', span);
      if (args.length !== 1 || args[0].tag !== 'key') {
        throw new SclError({ code: 'err/type', message: 'world/set-world expects a :world/id keyword', span });
      }
      const id = fullName(args[0]);
      if (!this.setActiveWorld(id)) {
        throw new SclError({ code: 'err/domain', message: `Unknown world blueprint :${id}`, span });
      }
      this.pendingEvents.push({ kind: 'blueprint-updated', blueprintKind: 'world', id });
      return args[0];
    });

    reg('add-block', '(world/add-block block) — Appends a wbox/wcyl/wsphere/wsign/wform/wgroup live into the active world.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/add-block', span);
      if (args.length < 1) {
        throw new SclError({ code: 'err/arity', message: 'world/add-block expects at least 1 block', span });
      }
      const added = compileWorldNodes(makeVec(args), undefined, span);
      const cur: CompiledWorld = this.activeWorld ?? {
        id: 'world/custom',
        name: 'Custom World',
        sky: [0.94, 0.91, 0.85],
        shadowColor: [0.28, 0.25, 0.24],
        shadowOpacity: 0.20,
        outlineScale: 0.62,
        bounds: [-this.arenaRadius, this.arenaRadius, -this.arenaRadius, this.arenaRadius],
        radius: null,
        spawns: {
          p1: { at: [0, 0, 5], yawDeg: 180 },
          p2: { at: [0, 0, -4], yawDeg: 0 },
          ai1: { at: [-4.2, 0, 0], yawDeg: 90 },
          ai2: { at: [4.2, 0, 0], yawDeg: -90 },
          preview1: { at: [-2.45, 0, 0.35], yawDeg: 30 },
          preview2: { at: [2.45, 0, 0.35], yawDeg: -30 },
          previewSolo: { at: [0, 0, 0.35], yawDeg: 20 },
        },
        blocks: [],
        colliders: [],
      };
      const next: CompiledWorld = {
        ...cur,
        blocks: [...cur.blocks, ...added.blocks],
        colliders: [...cur.colliders, ...added.colliders],
      };
      this.activeWorld = next;
      this.blueprints.worlds.set(next.id, next);
      this.pendingEvents.push({ kind: 'blueprint-updated', blueprintKind: 'world', id: next.id });
      return makeInt(added.blocks.length);
    });

    reg('play-scene', '(world/play-scene :scene/id) or (world/play-scene :scene/id t) — Starts a registered cutscene.', (args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/play-scene', span);
      if (args.length < 1 || args.length > 2 || args[0].tag !== 'key') {
        throw new SclError({ code: 'err/type', message: 'world/play-scene expects (:scene/id [start-sec])', span });
      }
      const id = fullName(args[0]);
      if (!this.blueprints.scenes.has(id)) {
        throw new SclError({ code: 'err/domain', message: `Unknown cutscene blueprint :${id}`, span });
      }
      const startTime = args.length === 2 ? Math.max(0, asNum(args[1], 'world/play-scene start-sec', span)) : 0;
      this.pendingEvents.push({ kind: 'scene-control', action: 'play', sceneId: id, startTime });
      return args[0];
    });

    reg('stop-scene', '(world/stop-scene) — Stops the active cutscene and returns to gameplay.', (_args, ctx, span) => {
      ctx.requireCapability('spawn', 'world/stop-scene', span);
      this.pendingEvents.push({ kind: 'scene-control', action: 'stop', sceneId: null, startTime: 0 });
      return NIL;
    });

    reg('scenes', '(world/scenes) — Lists registered cutscene keywords.', (_args, ctx, span) => {
      ctx.requireCapability('read', 'world/scenes', span);
      return makeVec(
        [...this.blueprints.scenes.keys()].sort().map((k) => {
          const [ns, name] = k.includes('/') ? k.split('/') : [null, k];
          return makeKey(name as string, ns as string | null);
        }),
      );
    });

    void this.rng;
  }
}
