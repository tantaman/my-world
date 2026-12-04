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
  readonly kind: 'creature' | 'poi' | 'revive';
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

      // Despawn far-away unrecruited/unedited wild entities (preserve players & companions!)
      for (const [id, ent] of [...world.entities.entries()]) {
        if (world.isHumanPlayer(id) || ent.recruited || ent.editedInWorld) continue;
        if (ent.originChunkKey && !keep.has(ent.originChunkKey)) {
          if (ent.spawnKey) this.activeSpawnKeys.delete(ent.spawnKey);
          world.entities.delete(id);
        }
      }

      if (chunksChanged) {
        this.rebuildColliders(world);
      }
    }

    // Track defeated wild spawns & gently clean up corpses after 4 seconds (never remove human players)
    for (const [id, ent] of [...world.entities.entries()]) {
      if (world.isHumanPlayer(id)) continue;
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

  /** Keeps Player 2 comfortably within shared camera & loaded chunk bounds during 2P co-op. */
  enforceCoopTether(world: GameWorld, softDist = 26, warpDist = 36): void {
    const p1 = world.getPlayer(1);
    const p2 = world.getPlayer(2);
    if (!p1 || !p2) return;
    const anchor = p1.alive ? p1 : p2.alive ? p2 : null;
    const other = anchor === p1 ? p2 : p1;
    if (!anchor || !other.alive) return;
    const dx = other.x - anchor.x;
    const dz = other.z - anchor.z;
    const d = Math.hypot(dx, dz);
    if (d > warpDist) {
      const angle = anchor.yaw + Math.PI * 0.65;
      other.x = anchor.x + Math.sin(angle) * 2.4;
      other.z = anchor.z + Math.cos(angle) * 2.4;
      other.y = Math.max(sampleTerrainHeight(this.seed, other.x, other.z), anchor.y);
      other.vx = other.vy = other.vz = 0;
      other.grounded = true;
      other.speech = { text: 'WAIT UP!', timer: 1.6 };
    } else if (d > softDist) {
      const k = softDist / d;
      other.x = anchor.x + dx * k;
      other.z = anchor.z + dz * k;
      const groundY = sampleTerrainHeight(this.seed, other.x, other.z);
      if (other.y < groundY) other.y = groundY;
    }
  }

  /** Returns all living recruited companion entities currently in the player's party. */
  getParty(world: GameWorld): Entity[] {
    const party: Entity[] = [];
    for (const ent of world.entities.values()) {
      if (ent.alive && ent.recruited && !world.isHumanPlayer(ent.id)) party.push(ent);
    }
    return party;
  }

  /** Finds the closest interactable downed partner, friendly/wild creature, or POI near `actor` (default P1). */
  findNearestInteractable(world: GameWorld, maxDist = 5.6, actor?: Entity | null): NearbyInteraction | null {
    const player = actor ?? world.getPlayer(1);
    if (!player || !player.alive) return null;

    let best: NearbyInteraction | null = null;
    let bestScore = Infinity;

    // Highest priority: revive a downed local co-op partner!
    for (const mate of world.getPlayers()) {
      if (mate.id === player.id || mate.alive) continue;
      const d = Math.hypot(mate.x - player.x, mate.z - player.z);
      if (d <= 4.4 && d - 4.0 < bestScore) {
        bestScore = d - 4.0;
        best = { kind: 'revive', dist: d, entity: mate };
      }
    }

    for (const ent of world.entities.values()) {
      if (world.isHumanPlayer(ent.id) || !ent.alive) continue;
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

  /** Finds the closest living non-player creature near `actor` (for `[I] Inspect SCL`). */
  findNearestInspectableCreature(world: GameWorld, maxDist = 14.0, actor?: Entity | null): Entity | null {
    const player = actor ?? world.getPlayer(1);
    if (!player) return null;
    let best: Entity | null = null;
    let bestD = maxDist;
    for (const ent of world.entities.values()) {
      if (world.isHumanPlayer(ent.id) || !ent.alive) continue;
      const d = Math.hypot(ent.x - player.x, ent.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = ent;
      }
    }
    return best;
  }

  /** Revives a downed co-op partner, befriends/dismisses a friendly creature, or rests at a healing POI. */
  interact(world: GameWorld, target: NearbyInteraction, actor?: Entity | null): string | null {
    const player = actor ?? world.getPlayer(1);
    if (!player || !player.alive) return null;

    if (target.kind === 'revive' && target.entity) {
      const partner = target.entity;
      if (partner.alive) return null;
      partner.alive = true;
      partner.deathTime = 0;
      partner.hp = Math.max(1, Math.round(partner.maxHp * 0.6));
      partner.poise = partner.maxPoise;
      partner.staggerTimer = 0;
      partner.activeAbility = null;
      partner.speech = { text: 'BACK IN ACTION!', timer: 2.2 };
      return `${player.name} revived ${partner.name}!`;
    }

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
        // Friendly gift: gentle heal on recruit for all living human explorers!
        for (const p of world.getPlayers()) {
          if (p.alive) {
            p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
          }
        }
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
        for (const p of world.getPlayers()) {
          const wasDown = !p.alive;
          p.alive = true;
          p.deathTime = 0;
          p.hp = p.maxHp;
          p.poise = p.maxPoise;
          p.staggerTimer = 0;
          if (wasDown) {
            p.activeAbility = null;
            p.speech = { text: 'REVIVED!', timer: 2.0 };
          }
        }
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

  /** Restores all defeated human players & party at the last visited shrine/campfire (or spawn crossroads). */
  respawnPlayer(world: GameWorld): void {
    const players = world.getPlayers();
    if (players.length === 0) return;
    const [rx, , rz] = this.respawnPos;
    players.forEach((p, idx) => {
      const px = rx + (idx === 0 ? 0 : 2.1);
      const pz = rz + (idx === 0 ? 0 : 0.4);
      const py = sampleTerrainHeight(this.seed, px, pz);
      p.x = px;
      p.y = py;
      p.z = pz;
      p.vx = p.vy = p.vz = 0;
      p.grounded = true;
      p.alive = true;
      p.deathTime = 0;
      p.hp = p.maxHp;
      p.poise = p.maxPoise;
      p.staggerTimer = 0;
      p.activeAbility = null;
      p.cooldowns.clear();
      p.speech = { text: 'BACK ON THE TRAIL!', timer: 2.2 };
    });
    for (const mate of this.getParty(world)) {
      mate.x = rx - 2.4;
      mate.z = rz + 1.4;
      mate.y = sampleTerrainHeight(this.seed, mate.x, mate.z);
      mate.hp = mate.maxHp;
      mate.alive = true;
      mate.staggerTimer = 0;
    }
  }
}
