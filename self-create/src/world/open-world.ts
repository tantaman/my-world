import type { WorldCollider } from '../ir/index.ts';
import type { Entity, GameWorld } from '../sim/index.ts';
import { sampleBiome, sampleTerrainHeight } from './biomes.ts';
import type { BiomeId } from './biomes.ts';
import { chunkKey, generateWorldChunk, worldToChunkCoord } from './chunk-gen.ts';
import type { ChunkCreatureSpawn, GeneratedChunk, WorldPoi } from './chunk-gen.ts';
import { generateWildCreatureScl } from './proc-creature.ts';

export const STREAM_RADIUS = 2; // 5x5 chunks = 140m x 140m loaded seamlessly around player
export const MAX_PARTY_SIZE = 3;
const MAX_WILD_ENTITIES = 26;

export interface NearbyInteraction {
  readonly kind: 'creature' | 'poi';
  readonly dist: number;
  readonly entity?: Entity;
  readonly poi?: WorldPoi;
}

export interface OpenWorldUpdateResult {
  readonly chunksChanged: boolean;
  readonly currentBiome: BiomeId;
  readonly newlyDiscovered: readonly WorldPoi[];
}

/**
 * Pure headless infinite-world streaming, encounter, companion, and POI controller.
 * Manages chunk loading/unloading, amortized procedural SCL creature spawning,
 * ally recruitment, shrine/campfire healing, and respawn checkpoints.
 */
export class OpenWorldManager {
  readonly seed: number;
  readonly loadedChunks = new Map<string, GeneratedChunk>();
  readonly discoveredPois = new Map<string, WorldPoi>();
  readonly defeatedSpawns = new Set<string>();
  /** Cache of built procedural creature SCL source strings keyed by blueprint ID. */
  readonly wildSources = new Map<string, string>();
  /** Current respawn anchor (updated automatically whenever you rest at a shrine/campfire!). */
  respawnPos: [number, number, number] = [0, 0, 2.0];

  private readonly pendingSpawns: { chunkKey: string; spawn: ChunkCreatureSpawn }[] = [];
  private readonly activeSpawnKeys = new Set<string>();
  private lastCenterKey = '';
  private colliderRevision = 0;

  constructor(seed: number) {
    this.seed = seed | 0;
  }

  get revision(): number {
    return this.colliderRevision;
  }

  /** Attaches this infinite world's heightmap and open-world mode flag to `GameWorld`. */
  attach(world: GameWorld): void {
    world.openWorldMode = true;
    world.activeWorld = null;
    world.externalHeightFn = (x, z) => sampleTerrainHeight(this.seed, x, z);
    world.externalColliders = [];
    this.lastCenterKey = '';
  }

  /** Cleanly detaches open-world mode when switching back to Arena Fighter mode. */
  detach(world: GameWorld): void {
    world.openWorldMode = false;
    world.externalHeightFn = null;
    world.externalColliders = [];
  }

  /**
   * Streams chunks around `(px, pz)`, despawns far unrecruited wild creatures,
   * spawns up to `maxSpawnsPerCall` pending creatures (amortized so frame rate
   * stays smooth!), and checks for newly discovered POIs.
   */
  update(
    world: GameWorld,
    px: number,
    pz: number,
    opts: { maxSpawns?: number; rosterSourceLookup?: (id: string) => string | undefined } = {},
  ): OpenWorldUpdateResult {
    const pcx = worldToChunkCoord(px);
    const pcz = worldToChunkCoord(pz);
    const cKey = chunkKey(pcx, pcz);
    let chunksChanged = false;

    if (cKey !== this.lastCenterKey) {
      this.lastCenterKey = cKey;
      const keep = new Set<string>();
      for (let dx = -STREAM_RADIUS; dx <= STREAM_RADIUS; dx++) {
        for (let dz = -STREAM_RADIUS; dz <= STREAM_RADIUS; dz++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const key = chunkKey(cx, cz);
          keep.add(key);
          if (!this.loadedChunks.has(key)) {
            const chunk = generateWorldChunk(this.seed, cx, cz);
            this.loadedChunks.set(key, chunk);
            chunksChanged = true;
            for (const sp of chunk.spawns) {
              if (!this.defeatedSpawns.has(sp.spawnKey) && !this.activeSpawnKeys.has(sp.spawnKey)) {
                this.pendingSpawns.push({ chunkKey: key, spawn: sp });
              }
            }
          }
        }
      }

      // Unload out-of-range chunks
      for (const key of [...this.loadedChunks.keys()]) {
        if (!keep.has(key)) {
          this.loadedChunks.delete(key);
          chunksChanged = true;
        }
      }

      // Drop stale queued spawns from unloaded chunks
      for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
        if (!keep.has(this.pendingSpawns[i].chunkKey)) {
          this.pendingSpawns.splice(i, 1);
        }
      }

      // Despawn far-away unrecruited/unedited wild entities (preserve companions & player!)
      for (const [id, ent] of [...world.entities.entries()]) {
        if (id === world.playerId || ent.recruited || ent.editedInWorld) continue;
        if (ent.originChunkKey && !keep.has(ent.originChunkKey)) {
          if (ent.spawnKey) this.activeSpawnKeys.delete(ent.spawnKey);
          world.entities.delete(id);
        }
      }

      if (chunksChanged) {
        this.rebuildColliders(world);
      }
    }

    // Track defeated wild spawns & gently clean up corpses after 4 seconds
    for (const [id, ent] of [...world.entities.entries()]) {
      if (id === world.playerId) continue;
      if (!ent.alive) {
        if (ent.spawnKey) {
          this.defeatedSpawns.add(ent.spawnKey);
          this.activeSpawnKeys.delete(ent.spawnKey);
        }
        if (ent.deathTime > 4.0) {
          world.entities.delete(id);
        }
      }
    }

    // Spawn pending creatures prioritized closest to player (amortized for zero frame hitch!)
    const maxSpawns = opts.maxSpawns ?? 1;
    if (this.pendingSpawns.length > 0 && world.entities.size < MAX_WILD_ENTITIES) {
      this.pendingSpawns.sort((a, b) => {
        const da = (a.spawn.x - px) ** 2 + (a.spawn.z - pz) ** 2;
        const db = (b.spawn.x - px) ** 2 + (b.spawn.z - pz) ** 2;
        return da - db;
      });
      let spawned = 0;
      while (spawned < maxSpawns && this.pendingSpawns.length > 0 && world.entities.size < MAX_WILD_ENTITIES) {
        const item = this.pendingSpawns.shift()!;
        if (!this.loadedChunks.has(item.chunkKey)) continue;
        if (this.defeatedSpawns.has(item.spawn.spawnKey) || this.activeSpawnKeys.has(item.spawn.spawnKey)) continue;
        if (this.spawnWildEntry(world, item.chunkKey, item.spawn, opts.rosterSourceLookup)) {
          spawned++;
        }
      }
    }

    // Discover nearby POIs (within 11m)
    const newlyDiscovered: WorldPoi[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const poi of chunk.pois) {
        if (this.discoveredPois.has(poi.id)) continue;
        const d = Math.hypot(poi.x - px, poi.z - pz);
        if (d <= 11.5) {
          this.discoveredPois.set(poi.id, poi);
          newlyDiscovered.push(poi);
        }
      }
    }

    return {
      chunksChanged,
      currentBiome: sampleBiome(this.seed, px, pz),
      newlyDiscovered,
    };
  }

  private spawnWildEntry(
    world: GameWorld,
    cKey: string,
    sp: ChunkCreatureSpawn,
    rosterSourceLookup?: (id: string) => string | undefined,
  ): boolean {
    const faction =
      sp.disposition === 'friendly' ? 'ally' : sp.disposition === 'neutral' ? 'neutral' : 'enemy';

    if (sp.rosterId && world.blueprints.beings.has(sp.rosterId)) {
      const ent = world.spawnBeing(sp.rosterId, {
        at: [sp.x, sp.y, sp.z],
        yawDeg: sp.yawDeg,
        faction,
        disposition: sp.disposition,
        greeting:
          sp.disposition === 'friendly'
            ? 'OH! FANCY MEETING YOU OUT HERE!'
            : sp.disposition === 'neutral'
              ? 'just taking in the breeze...'
              : 'YOU FOUND MY HIDEOUT!',
        title: sp.elite ? 'Rare Boss' : 'Rare Wanderer',
        biomeTag: sp.biome,
        originChunkKey: cKey,
        spawnKey: sp.spawnKey,
        creatureSource: rosterSourceLookup?.(sp.rosterId) ?? null,
      });
      if (sp.elite) ent.tags.add('boss');
      this.activeSpawnKeys.add(sp.spawnKey);
      return true;
    }

    const gen = generateWildCreatureScl({
      seed: sp.seed,
      biome: sp.biome,
      disposition: sp.disposition,
      elite: sp.elite,
    });
    if (!world.blueprints.beings.has(gen.id)) {
      const res = world.evalScript(gen.source, `${gen.id}.scl`);
      if (!res.ok) {
        world.warnings.push(`Wild creature gen failed (${gen.id}): ${res.error.message}`);
        return false;
      }
    }
    this.wildSources.set(gen.id, gen.source);

    const ent = world.spawnBeing(gen.id, {
      at: [sp.x, sp.y, sp.z],
      yawDeg: sp.yawDeg,
      faction,
      disposition: sp.disposition,
      greeting: gen.greeting,
      title: gen.title,
      biomeTag: sp.biome,
      originChunkKey: cKey,
      spawnKey: sp.spawnKey,
      creatureSource: gen.source,
    });
    if (sp.elite) ent.tags.add('boss');
    this.activeSpawnKeys.add(sp.spawnKey);
    return true;
  }

  private rebuildColliders(world: GameWorld): void {
    const all: WorldCollider[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (let i = 0; i < chunk.colliders.length; i++) {
        all.push(chunk.colliders[i]);
      }
    }
    world.externalColliders = all;
    this.colliderRevision++;
  }

  /** Returns all living recruited companion entities currently in the player's party. */
  getParty(world: GameWorld): Entity[] {
    const party: Entity[] = [];
    for (const ent of world.entities.values()) {
      if (ent.alive && ent.recruited && ent.id !== world.playerId) party.push(ent);
    }
    return party;
  }

  /** Finds the closest interactable friendly/wild creature or POI near the player. */
  findNearestInteractable(world: GameWorld, maxDist = 5.6): NearbyInteraction | null {
    const player = world.getPlayer();
    if (!player || !player.alive) return null;

    let best: NearbyInteraction | null = null;
    let bestScore = Infinity;
    for (const ent of world.entities.values()) {
      if (ent.id === player.id || !ent.alive) continue;
      const d = Math.hypot(ent.x - player.x, ent.z - player.z);
      const limit = ent.disposition === 'friendly' ? maxDist : maxDist + 1.2;
      // Gently de-prioritize already-recruited allies so nearby campfires, shrines, and new friends win [F]!
      const score = d + (ent.recruited ? 3.2 : 0);
      if (d <= limit && score < bestScore) {
        bestScore = score;
        best = { kind: 'creature', dist: d, entity: ent };
      }
    }
    for (const chunk of this.loadedChunks.values()) {
      for (const poi of chunk.pois) {
        const d = Math.hypot(poi.x - player.x, poi.z - player.z);
        const score = d - 0.4;
        if (d <= maxDist + 0.6 && score < bestScore) {
          bestScore = score;
          best = { kind: 'poi', dist: d, poi };
        }
      }
    }
    return best;
  }

  /** Finds the closest living non-player creature (for `[I] Inspect SCL`). */
  findNearestInspectableCreature(world: GameWorld, maxDist = 14.0): Entity | null {
    const player = world.getPlayer();
    if (!player) return null;
    let best: Entity | null = null;
    let bestD = maxDist;
    for (const ent of world.entities.values()) {
      if (ent.id === player.id || !ent.alive) continue;
      const d = Math.hypot(ent.x - player.x, ent.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    return best;
  }

  /** Befriends/dismisses a friendly creature, or rests at a healing POI. Returns a status message. */
  interact(world: GameWorld, target: NearbyInteraction): string | null {
    const player = world.getPlayer();
    if (!player || !player.alive) return null;

    if (target.kind === 'creature' && target.entity) {
      const ent = target.entity;
      if (!ent.alive) return null;
      if (ent.disposition === 'friendly') {
        if (ent.recruited) {
          ent.recruited = false;
          ent.homePos = [ent.x, ent.y, ent.z];
          ent.speech = { text: 'SEE YA AROUND, PAL!', timer: 2.5 };
          return `${ent.name} waved goodbye and stayed to camp here.`;
        }
        const party = this.getParty(world);
        if (party.length >= MAX_PARTY_SIZE) {
          ent.speech = { text: 'YOUR SQUAD IS FULL! (MAX 3)', timer: 2.5 };
          return `Party is full (${MAX_PARTY_SIZE}/${MAX_PARTY_SIZE}). Dismiss a buddy first!`;
        }
        ent.recruited = true;
        ent.faction = 'ally';
        ent.hp = ent.maxHp;
        ent.speech = { text: "I'M WITH YOU! LET'S GO!", timer: 2.6 };
        // Friendly gift: gentle heal on recruit!
        player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.25));
        return `${ent.name} joined your party! (+25% HP)`;
      }
      if (ent.disposition === 'neutral' && !ent.provoked) {
        ent.speech = { text: ent.greeting ?? '*happy chirp*', timer: 2.2 };
        return `${ent.name} seems curious — press I to inspect its SCL code!`;
      }
      return `${ent.name} is hostile! Defeat it or press I to inspect its SCL code.`;
    }

    if (target.kind === 'poi' && target.poi) {
      const poi = target.poi;
      this.discoveredPois.set(poi.id, poi);
      if (poi.canHeal) {
        player.hp = player.maxHp;
        player.poise = player.maxPoise;
        player.staggerTimer = 0;
        for (const mate of this.getParty(world)) {
          mate.hp = mate.maxHp;
          mate.poise = mate.maxPoise;
          mate.staggerTimer = 0;
          mate.speech = { text: 'FEELING FRESH!', timer: 1.9 };
        }
        this.respawnPos = [poi.x, sampleTerrainHeight(this.seed, poi.x, poi.z + 3.2), poi.z + 3.2];
      }
      return poi.message;
    }
    return null;
  }

  /** Restores the defeated player & party at the last visited shrine/campfire (or spawn crossroads). */
  respawnPlayer(world: GameWorld): void {
    const player = world.getPlayer();
    if (!player) return;
    const [rx, , rz] = this.respawnPos;
    const ry = sampleTerrainHeight(this.seed, rx, rz);
    player.x = rx;
    player.y = ry;
    player.z = rz;
    player.vx = player.vy = player.vz = 0;
    player.grounded = true;
    player.alive = true;
    player.deathTime = 0;
    player.hp = player.maxHp;
    player.poise = player.maxPoise;
    player.staggerTimer = 0;
    player.activeAbility = null;
    player.cooldowns.clear();
    player.speech = { text: 'BACK ON THE TRAIL!', timer: 2.2 };
    for (const mate of this.getParty(world)) {
      mate.x = rx + 2.4;
      mate.z = rz + 1.4;
      mate.y = sampleTerrainHeight(this.seed, mate.x, mate.z);
      mate.hp = mate.maxHp;
      mate.alive = true;
      mate.staggerTimer = 0;
    }
  }
}
