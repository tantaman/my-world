import type { CompiledWorldBlock, WorldBlockStyle, WorldCollider } from '../ir/index.ts';
import {
  WATER_LEVEL,
  hash2u,
  sampleBiome,
  sampleTerrainHeight,
  sampleTrailFactor,
} from './biomes.ts';
import type { BiomeId, Vec3 } from './biomes.ts';
import type { CreatureDisposition } from './proc-creature.ts';

export const CHUNK_SIZE = 28;

export type PoiKind =
  | 'signpost'
  | 'shrine'
  | 'campfire'
  | 'cabin'
  | 'kiosk'
  | 'ruins'
  | 'gazebo'
  | 'hut'
  | 'monolith';

export interface WorldPoi {
  readonly id: string;
  readonly kind: PoiKind;
  readonly name: string;
  readonly biome: BiomeId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly canHeal: boolean;
  readonly message: string;
}

export interface ChunkCreatureSpawn {
  readonly spawnKey: string;
  readonly seed: number;
  readonly biome: BiomeId;
  readonly disposition: CreatureDisposition;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawDeg: number;
  /** Non-null for rare handcrafted encounters from the built-in roster. */
  readonly rosterId: string | null;
  readonly elite: boolean;
}

export interface GeneratedChunk {
  readonly cx: number;
  readonly cz: number;
  readonly key: string;
  readonly dominantBiome: BiomeId;
  readonly blocks: readonly CompiledWorldBlock[];
  readonly colliders: readonly WorldCollider[];
  readonly pois: readonly WorldPoi[];
  readonly spawns: readonly ChunkCreatureSpawn[];
  readonly hasWater: boolean;
  readonly minHeight: number;
  readonly maxHeight: number;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function worldToChunkCoord(v: number): number {
  return Math.floor((v + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
}

// ── Curated Cel-Shaded Diorama Materials ─────────────────────────────────

function hex(h: string): Vec3 {
  const s = h.replace('#', '');
  return [
    parseInt(s.slice(0, 2), 16) / 255,
    parseInt(s.slice(2, 4), 16) / 255,
    parseInt(s.slice(4, 6), 16) / 255,
  ];
}

const ZERO3: Vec3 = [0, 0, 0];

function mat(
  color: string,
  shade: string,
  ink: string,
  opts: Partial<{
    outline: number;
    rim: number;
    metallic: number;
    castShadow: boolean;
    emissive: string;
    emissiveStrength: number;
  }> = {},
): WorldBlockStyle {
  const em = opts.emissive ? hex(opts.emissive) : ZERO3;
  const es = opts.emissiveStrength ?? (opts.emissive ? 0.55 : 0);
  return {
    color: hex(color),
    shade: hex(shade),
    ink: hex(ink),
    emissive: [em[0] * es, em[1] * es, em[2] * es],
    rim: opts.rim ?? 0.16,
    metallic: opts.metallic ?? 0,
    outline: opts.outline ?? 0.65,
    castShadow: opts.castShadow ?? true,
    receiveShadow: true,
  };
}

const M_TRUNK = mat('#6b462b', '#4a2e1a', '#241309', { outline: 0.6 });
const M_TRUNK_DARK = mat('#473b36', '#2e2522', '#171210', { outline: 0.6 });
const M_WOOD_LIGHT = mat('#c99557', '#9e6f38', '#4a2f12', { outline: 0.55 });
const M_PLANK = mat('#b37c47', '#8a5a2e', '#3d240f', { outline: 0.45, castShadow: false });
const M_CREAM = mat('#fff1da', '#e3cba3', '#59432f', { outline: 0.6 });
const M_WHITE = mat('#fffaf0', '#e3dac8', '#52473a', { outline: 0.55 });
const M_CORAL = mat('#f0947c', '#cf6e57', '#63281b', { outline: 0.6 });
const M_ROOF_TEAL = mat('#3f6e7a', '#294c57', '#132830', { outline: 0.6 });
const M_GLASS_MINT = mat('#95d9ca', '#69b3a2', '#1d4f45', { outline: 0.5, metallic: 0.3, rim: 0.38 });
const M_STONE = mat('#c5cdd9', '#9ea8b8', '#3c4557', { outline: 0.6 });
const M_STONE_MOSS = mat('#8ea68a', '#688065', '#273826', { outline: 0.6 });
const M_OBSIDIAN = mat('#2a2238', '#171121', '#07050c', { outline: 0.72, metallic: 0.35 });
const M_HAY = mat('#f0c851', '#c99f2a', '#5c4308', { outline: 0.55 });
const M_LEAF_FIELD_A = mat('#96b543', '#6e8c26', '#2d3d0b', { outline: 0.65, rim: 0.24 });
const M_LEAF_FIELD_B = mat('#d9a536', '#b07e19', '#4d3305', { outline: 0.65, rim: 0.24 });
const M_LEAF_PINE_A = mat('#3d7a47', '#26542f', '#0d2612', { outline: 0.65, rim: 0.20 });
const M_LEAF_PINE_B = mat('#4f944e', '#336b32', '#123012', { outline: 0.65, rim: 0.22 });
const M_LEAF_MEADOW_A = mat('#7cc957', '#559e34', '#1d420c', { outline: 0.65, rim: 0.26 });
const M_LEAF_BLOSSOM = mat('#ffa1c5', '#de6f9a', '#611936', { outline: 0.65, rim: 0.30 });
const M_LEAF_LEMON = mat('#ffe066', '#d9b532', '#5c4706', { outline: 0.62, rim: 0.26 });
const M_LEAF_SWAMP_A = mat('#4e7a62', '#315442', '#11261c', { outline: 0.65, rim: 0.20 });
const M_LEAF_SWAMP_B = mat('#668c58', '#446338', '#182b12', { outline: 0.62, rim: 0.20 });
const M_LILYPAD = mat('#5ec26e', '#3e944c', '#15421c', { outline: 0.45, castShadow: false });
const M_FIRE = mat('#ff8c24', '#e04f12', '#591604', { outline: 0.45, emissive: '#ff6a00', emissiveStrength: 0.85, castShadow: false });
const M_GLOW_WIN = mat('#fff2a6', '#edd166', '#6b5314', { outline: 0.45, emissive: '#ffe066', emissiveStrength: 0.55 });
const M_GLOW_CYAN = mat('#66f7e8', '#2ac2b3', '#0b4a44', { outline: 0.55, emissive: '#38f2df', emissiveStrength: 0.72 });
const M_GLOW_VIOLET = mat('#d966ff', '#a333cc', '#3b094d', { outline: 0.55, emissive: '#c438ff', emissiveStrength: 0.75 });
const M_MUSH_RED = mat('#f05248', '#bf2c22', '#520c08', { outline: 0.55 });
const M_REED = mat('#6d8c4a', '#4c6630', '#1d2b0d', { outline: 0.35, castShadow: false });

const FLOWER_MATS = [
  mat('#ff6ea8', '#d94580', '#59102d', { outline: 0.35, castShadow: false }),
  mat('#ffd94a', '#d9b020', '#5c4605', { outline: 0.35, castShadow: false }),
  mat('#7ec8ff', '#4b9cdb', '#123a5c', { outline: 0.35, castShadow: false }),
  mat('#c694ff', '#9962db', '#36145e', { outline: 0.35, castShadow: false }),
  mat('#fff8e8', '#dfd4bc', '#524936', { outline: 0.35, castShadow: false }),
];

const BIOME_ROSTER_POOL: Readonly<Record<BiomeId, readonly string[]>> = {
  fields: ['being/dozer-bull', 'being/toaster-knight', 'being/cactus-punk', 'being/shutter-bug', 'being/gumball-mech', 'being/clover-horse', 'being/aero-ace'],
  forest: ['being/clockwork-owl', 'being/bramble-brute', 'being/boombox-ape', 'being/volt-beetle', 'being/sprocket-frog', 'being/christmas-tree'],
  meadow: ['being/sprocket-frog', 'being/bubblegum-slime', 'being/arcade-cab', 'being/pengu-tank', 'being/toaster-knight', 'being/clover-horse', 'being/aero-ace', 'being/christmas-tree'],
  swamp: ['being/anvil-crab', 'being/tesla-cyclops', 'being/magma-kettle', 'being/the-unmaker', 'being/volt-beetle', 'being/poop-monster'],
};

const DEG = Math.PI / 180;

function makeRng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
  return {
    float: next,
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)] as T,
    chance: (p: number) => next() < p,
  };
}

class ChunkBuilder {
  readonly blocks: CompiledWorldBlock[] = [];
  readonly colliders: WorldCollider[] = [];
  readonly pois: WorldPoi[] = [];
  readonly spawns: ChunkCreatureSpawn[] = [];
  readonly reserved: { x: number; z: number; r: number }[] = [];

  box(
    x: number,
    baseY: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    style: WorldBlockStyle,
    opts: { rotY?: number; rotX?: number; rotZ?: number; solid?: boolean; blocksProj?: boolean; shadowPlane?: boolean; tag?: string } = {},
  ): void {
    const ry = (opts.rotY ?? 0) * DEG;
    const rx = (opts.rotX ?? 0) * DEG;
    const rz = (opts.rotZ ?? 0) * DEG;
    const cy = baseY + sy * 0.5;
    this.blocks.push({
      kind: 'box',
      pos: [x, cy, z],
      rot: [rx, ry, rz],
      size: [sx, sy, sz],
      style,
      shadowPlane: opts.shadowPlane ?? false,
    });
    if (opts.solid) {
      const ca = Math.abs(Math.cos(ry));
      const sa = Math.abs(Math.sin(ry));
      const hx = sx * 0.5 * ca + sz * 0.5 * sa;
      const hz = sx * 0.5 * sa + sz * 0.5 * ca;
      this.colliders.push({
        minX: x - hx,
        minY: baseY,
        minZ: z - hz,
        maxX: x + hx,
        maxY: baseY + sy,
        maxZ: z + hz,
        blocksProj: opts.blocksProj ?? sy > 0.42,
        tag: opts.tag ?? null,
      });
    }
  }

  cyl(
    x: number,
    baseY: number,
    z: number,
    rb: number,
    rt: number,
    h: number,
    sides: number,
    style: WorldBlockStyle,
    opts: { rotX?: number; rotY?: number; rotZ?: number; solid?: boolean; blocksProj?: boolean; shadowPlane?: boolean; tag?: string } = {},
  ): void {
    const cy = baseY + h * 0.5;
    this.blocks.push({
      kind: 'cyl',
      pos: [x, cy, z],
      rot: [(opts.rotX ?? 0) * DEG, (opts.rotY ?? 0) * DEG, (opts.rotZ ?? 0) * DEG],
      radiusBottom: rb,
      radiusTop: rt,
      height: h,
      sides,
      style,
      shadowPlane: opts.shadowPlane ?? false,
    });
    if (opts.solid) {
      const r = Math.max(rb, rt);
      this.colliders.push({
        minX: x - r,
        minY: baseY,
        minZ: z - r,
        maxX: x + r,
        maxY: baseY + h,
        maxZ: z + r,
        blocksProj: opts.blocksProj ?? h > 0.42,
        tag: opts.tag ?? null,
      });
    }
  }

  sphere(
    x: number,
    baseY: number,
    z: number,
    r: number,
    style: WorldBlockStyle,
    opts: { scale?: Vec3; solid?: boolean; blocksProj?: boolean; tag?: string } = {},
  ): void {
    const sc = opts.scale ?? [1, 1, 1];
    const cy = baseY + r * sc[1];
    this.blocks.push({
      kind: 'sphere',
      pos: [x, cy, z],
      rot: [0, 0, 0],
      radius: r,
      scale: sc,
      style,
    });
    if (opts.solid) {
      this.colliders.push({
        minX: x - r * sc[0],
        minY: baseY,
        minZ: z - r * sc[2],
        maxX: x + r * sc[0],
        maxY: baseY + r * sc[1] * 2,
        maxZ: z + r * sc[2],
        blocksProj: opts.blocksProj ?? r * sc[1] * 2 > 0.45,
        tag: opts.tag ?? null,
      });
    }
  }

  sign(
    x: number,
    baseY: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    text: string,
    opts: { sub?: string; rotY?: number; bg?: string; fg?: string; border?: string | null; outline?: number; doubleSided?: boolean } = {},
  ): void {
    this.blocks.push({
      kind: 'sign',
      pos: [x, baseY + sy * 0.5, z],
      rot: [0, (opts.rotY ?? 0) * DEG, 0],
      size: [sx, sy, sz],
      text,
      sub: opts.sub ?? '',
      bg: hex(opts.bg ?? '#262b33'),
      fg: hex(opts.fg ?? '#fffaf0'),
      ink: hex('#14171f'),
      border: opts.border ? hex(opts.border) : null,
      outline: opts.outline ?? 0.65,
      doubleSided: opts.doubleSided ?? true,
      castShadow: true,
    });
  }

  isClear(x: number, z: number, r: number): boolean {
    for (const o of this.reserved) {
      const dx = x - o.x;
      const dz = z - o.z;
      const minD = r + o.r;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return true;
  }

  reserve(x: number, z: number, r: number): void {
    this.reserved.push({ x, z, r });
  }
}

// ── Flora Helpers ────────────────────────────────────────────────────────

function placeTree(b: ChunkBuilder, biome: BiomeId, x: number, y: number, z: number, rng: ReturnType<typeof makeRng>): void {
  // Sink trunk base 0.25m into hills so sloped roots never float!
  const rootY = y - 0.26;
  if (biome === 'forest') {
    if (rng.chance(0.72)) {
      // Crisp tiered diorama pine tree
      const s = rng.range(0.85, 1.38);
      const leaf = rng.chance(0.55) ? M_LEAF_PINE_A : M_LEAF_PINE_B;
      b.cyl(x, rootY, z, 0.26 * s, 0.19 * s, 1.55 * s, 8, M_TRUNK, { solid: true, tag: 'tree' });
      b.cyl(x, y + 1.0 * s, z, 1.42 * s, 0.28 * s, 1.85 * s, 7, leaf, { rotY: rng.range(0, 60) });
      b.cyl(x, y + 2.25 * s, z, 1.12 * s, 0.20 * s, 1.65 * s, 7, leaf, { rotY: rng.range(0, 60) });
      b.cyl(x, y + 3.40 * s, z, 0.78 * s, 0.04, 1.35 * s, 7, leaf, { rotY: rng.range(0, 60) });
    } else {
      // Geometric tall forest oak prism (nod to Corner Market aesthetic!)
      const w = rng.range(1.4, 2.0);
      const h = rng.range(2.9, 4.4);
      b.cyl(x, rootY, z, 0.26, 0.21, 1.65, 9, M_TRUNK, { solid: true, tag: 'tree' });
      b.box(x, y + 1.25, z, w, h, w, rng.chance(0.5) ? M_LEAF_PINE_B : M_LEAF_FIELD_A, { rotY: rng.range(0, 90) });
    }
  } else if (biome === 'fields') {
    const s = rng.range(0.85, 1.28);
    const leaf = rng.chance(0.62) ? M_LEAF_FIELD_A : M_LEAF_FIELD_B;
    b.cyl(x, rootY, z, 0.24 * s, 0.18 * s, 1.55 * s, 9, M_TRUNK, { solid: true, tag: 'tree' });
    if (rng.chance(0.55)) {
      b.box(x, y + 1.15 * s, z, 1.55 * s, 3.1 * s, 1.55 * s, leaf, { rotY: rng.range(0, 45) });
    } else {
      b.sphere(x, y + 1.1 * s, z, 1.15 * s, leaf, { scale: [1.05, 0.92, 1.05] });
      b.sphere(x + 0.55 * s, y + 1.35 * s, z - 0.3 * s, 0.72 * s, leaf);
    }
  } else if (biome === 'meadow') {
    const s = rng.range(0.82, 1.22);
    const leaf = rng.chance(0.38) ? M_LEAF_BLOSSOM : rng.chance(0.25) ? M_LEAF_LEMON : M_LEAF_MEADOW_A;
    b.cyl(x, rootY, z, 0.21 * s, 0.16 * s, 1.45 * s, 9, M_TRUNK, { solid: true, tag: 'tree' });
    b.sphere(x, y + 1.05 * s, z, 1.08 * s, leaf, { scale: [1.08, 0.96, 1.08] });
    b.sphere(x - 0.48 * s, y + 1.45 * s, z + 0.25 * s, 0.68 * s, leaf);
    b.sphere(x + 0.45 * s, y + 1.28 * s, z - 0.22 * s, 0.62 * s, leaf);
  } else {
    // Misty Swamp: dark twisted cypress + drooping moss crown
    const s = rng.range(0.88, 1.35);
    const leaf = rng.chance(0.55) ? M_LEAF_SWAMP_A : M_LEAF_SWAMP_B;
    b.cyl(x, rootY, z, 0.36 * s, 0.18 * s, 2.2 * s, 8, M_TRUNK_DARK, { solid: true, tag: 'tree', rotZ: rng.range(-7, 7) });
    b.sphere(x, y + 1.75 * s, z, 1.22 * s, leaf, { scale: [1.35, 0.62, 1.28] });
    b.cyl(x + 0.72 * s, y + 1.1 * s, z, 0.12 * s, 0.18 * s, 0.95 * s, 6, leaf);
    b.cyl(x - 0.68 * s, y + 1.2 * s, z + 0.28 * s, 0.10 * s, 0.16 * s, 0.85 * s, 6, leaf);
  }
}

function placeGiantMushroom(b: ChunkBuilder, x: number, y: number, z: number, rng: ReturnType<typeof makeRng>, glow: boolean): void {
  const s = rng.range(0.75, 1.45);
  const cap = glow ? (rng.chance(0.5) ? M_GLOW_CYAN : M_GLOW_VIOLET) : M_MUSH_RED;
  b.cyl(x, y - 0.16, z, 0.19 * s, 0.14 * s, 0.85 * s, 9, M_WHITE, { solid: s > 1.05, blocksProj: false });
  b.sphere(x, y + 0.52 * s, z, 0.62 * s, cap, { scale: [1.18, 0.56, 1.18] });
  if (!glow) {
    b.sphere(x + 0.26 * s, y + 0.92 * s, z + 0.12 * s, 0.11 * s, M_WHITE);
    b.sphere(x - 0.22 * s, y + 0.95 * s, z - 0.16 * s, 0.10 * s, M_WHITE);
  }
}

function placeFlowerTuft(b: ChunkBuilder, x: number, y: number, z: number, rng: ReturnType<typeof makeRng>): void {
  const fm = rng.pick(FLOWER_MATS);
  const count = rng.int(2, 4);
  for (let i = 0; i < count; i++) {
    const ox = rng.range(-0.45, 0.45);
    const oz = rng.range(-0.45, 0.45);
    const r = rng.range(0.11, 0.19);
    b.cyl(x + ox, y - 0.04, z + oz, 0.03, 0.03, 0.22, 5, M_LEAF_MEADOW_A);
    b.sphere(x + ox, y + 0.14, z + oz, r, fm, { scale: [1.15, 0.62, 1.15] });
  }
}

function placeCampfire(b: ChunkBuilder, x: number, y: number, z: number): void {
  // Stone ring
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    b.sphere(x + Math.cos(a) * 0.68, y - 0.05, z + Math.sin(a) * 0.68, 0.18, M_STONE, { scale: [1.15, 0.72, 1.15] });
  }
  // Crossed logs + warm glowing flame
  b.box(x, y + 0.02, z, 0.85, 0.14, 0.16, M_TRUNK, { rotY: 32 });
  b.box(x, y + 0.02, z, 0.85, 0.14, 0.16, M_TRUNK, { rotY: -38 });
  b.cyl(x, y + 0.10, z, 0.26, 0.03, 0.56, 6, M_FIRE);
  b.cyl(x + 0.10, y + 0.14, z - 0.06, 0.16, 0.02, 0.42, 6, M_GLOW_WIN);
  // Two cozy log benches nearby
  b.cyl(x - 1.7, y + 0.12, z + 0.6, 0.22, 0.22, 1.45, 8, M_WOOD_LIGHT, { rotX: 90, rotY: 18, solid: true, blocksProj: false });
  b.cyl(x + 1.65, y + 0.12, z - 0.7, 0.22, 0.22, 1.45, 8, M_WOOD_LIGHT, { rotX: 90, rotY: -22, solid: true, blocksProj: false });
}

// ── Points of Interest (POIs) ────────────────────────────────────────────

function placePoi(
  b: ChunkBuilder,
  kind: PoiKind,
  biome: BiomeId,
  cx: number,
  cz: number,
  x: number,
  y: number,
  z: number,
  rng: ReturnType<typeof makeRng>,
): WorldPoi {
  const id = `poi:${cx},${cz}:${kind}`;
  const base = y - 0.28; // anchor into subtle terrain slope

  if (kind === 'signpost') {
    b.cyl(x, base, z, 0.15, 0.12, 2.55, 8, M_TRUNK, { solid: true, tag: 'signpost' });
    b.sign(x + 0.14, y + 1.56, z + 0.18, 1.95, 0.52, 0.12, 'FOREST ←', { bg: '#fff5e0', fg: '#2b241c', border: '#5c4028', rotY: 10 });
    b.sign(x - 0.12, y + 0.98, z + 0.21, 1.95, 0.52, 0.12, 'SWAMP →', { bg: '#fff5e0', fg: '#1d4039', border: '#3f6e7a', rotY: -12 });
    b.reserve(x, z, 2.8);
    return {
      id,
      kind,
      name: 'Crossroads Signpost',
      biome,
      x,
      y,
      z,
      canHeal: false,
      message: 'North: Flower Meadow • West: Emerald Forest • East: Misty Swamp • South: Golden Fields',
    };
  }

  if (kind === 'shrine') {
    b.cyl(x, base, z, 2.35, 2.15, 0.58, 8, M_STONE_MOSS, { solid: true, blocksProj: false, shadowPlane: true });
    b.cyl(x, y + 0.28, z, 1.45, 1.32, 0.34, 8, M_STONE, { solid: true, blocksProj: false });
    b.box(x, y + 0.58, z, 0.92, 2.55, 0.62, M_STONE_MOSS, { solid: true, tag: 'shrine' });
    b.box(x, y + 1.35, z, 0.44, 0.92, 0.72, M_GLOW_CYAN);
    b.cyl(x, y + 3.45, z, 0.34, 0.04, 0.66, 6, M_GLOW_CYAN);
    b.cyl(x, y + 2.95, z, 0.04, 0.34, 0.50, 6, M_GLOW_CYAN);
    // Warm corner lanterns
    for (const [lx, lz] of [[-1.6, 1.3], [1.6, 1.3]]) {
      b.box(x + lx, base, z + lz, 0.34, 0.85, 0.34, M_STONE);
      b.box(x + lx, y + 0.56, z + lz, 0.30, 0.32, 0.30, M_GLOW_WIN);
    }
    b.reserve(x, z, 4.4);
    const title = biome === 'forest' ? 'Mossy Waystone Shrine' : biome === 'swamp' ? 'Jade Bog Shrine' : 'Sunlit Waystone Shrine';
    return {
      id,
      kind,
      name: title,
      biome,
      x,
      y,
      z,
      canHeal: true,
      message: 'A warm breeze restores you and your companions to full health!',
    };
  }

  if (kind === 'campfire') {
    placeCampfire(b, x, y, z);
    // Cute traveler lantern post + crate tucked beside the fire
    b.cyl(x - 1.9, base, z - 1.4, 0.09, 0.07, 2.4, 7, M_TRUNK, { solid: true });
    b.box(x - 1.65, y + 1.85, z - 1.4, 0.34, 0.38, 0.34, M_GLOW_WIN);
    b.box(x - 1.7, base, z + 1.15, 0.72, 0.72, 0.68, M_WOOD_LIGHT, { rotY: 18, solid: true });
    b.reserve(x, z, 3.8);
    return {
      id,
      kind,
      name: "Traveler's Campfire",
      biome,
      x,
      y,
      z,
      canHeal: true,
      message: 'You warm up by the crackling fire — full HP restored!',
    };
  }

  if (kind === 'kiosk') {
    // Adorable miniature callback to Corner Market Plaza!
    b.box(x, base, z, 4.4, 0.44, 3.2, M_STONE, { solid: true, blocksProj: false, shadowPlane: true });
    b.box(x, y + 0.14, z - 0.35, 3.6, 2.25, 2.0, M_CREAM, { solid: true, tag: 'kiosk' });
    b.box(x, y + 2.20, z - 0.35, 3.8, 0.22, 2.2, M_CORAL);
    b.box(x, y + 2.40, z - 0.35, 3.5, 0.12, 1.9, M_ROOF_TEAL, { shadowPlane: true });
    b.box(x, y + 0.90, z + 0.66, 2.5, 0.95, 0.12, M_GLASS_MINT);
    // Coral & cream striped awning
    for (let i = 0; i < 7; i++) {
      const ax = x + (i - 3) * 0.44;
      b.box(ax, y + 1.72, z + 1.15, 0.42, 0.09, 1.15, i % 2 === 0 ? M_CORAL : M_WHITE, { rotX: 28 });
    }
    const label = rng.pick(['FRESH', 'BERRIES', 'CAFE', '市场']);
    b.sign(x, y + 2.65, z + 0.55, 2.45, 0.92, 0.18, label, { bg: '#262b33', fg: '#fffaf0' });
    b.box(x + 2.15, base, z + 0.65, 0.72, 0.78, 0.70, M_WOOD_LIGHT, { rotY: -14, solid: true });
    b.reserve(x, z, 4.8);
    return {
      id,
      kind,
      name: 'Meadow Trail Stand',
      biome,
      x,
      y,
      z,
      canHeal: true,
      message: 'Fresh honey berries & tea! You and your party feel refreshed.',
    };
  }

  if (kind === 'cabin') {
    const isFields = biome === 'fields';
    const wall = isFields ? M_CREAM : M_WOOD_LIGHT;
    const roof = isFields ? M_CORAL : M_ROOF_TEAL;
    b.box(x, base, z, 5.2, 0.44, 4.4, M_STONE, { solid: true, blocksProj: false });
    b.box(x, y + 0.14, z, 4.4, 2.55, 3.6, wall, { solid: true, tag: 'cabin' });
    b.box(x, y + 2.58, z, 4.8, 0.24, 4.0, isFields ? M_CORAL : M_TRUNK);
    b.box(x, y + 2.80, z, 4.2, 0.95, 3.4, roof, { solid: true, shadowPlane: true });
    b.box(x + 1.2, y + 3.45, z - 0.7, 0.62, 1.05, 0.62, M_STONE);
    // Warm glowing door & windows
    b.box(x - 0.8, y + 0.16, z + 1.82, 0.92, 1.62, 0.12, M_GLOW_WIN);
    b.box(x + 0.95, y + 1.05, z + 1.82, 0.92, 0.85, 0.12, M_GLOW_WIN);
    if (isFields) {
      // Cute haybales beside farmhouse
      b.cyl(x - 3.0, base + 0.2, z + 1.0, 0.55, 0.55, 0.92, 10, M_HAY, { rotZ: 90, solid: true });
      b.cyl(x + 3.1, base + 0.2, z + 1.3, 0.52, 0.52, 0.88, 10, M_HAY, { rotX: 90, solid: true });
    }
    b.reserve(x, z, 5.4);
    return {
      id,
      kind,
      name: isFields ? 'Sunlit Farmhouse' : 'Ranger Timber Cabin',
      biome,
      x,
      y,
      z,
      canHeal: true,
      message: 'Cozy lantern glow welcomes you inside — full HP restored!',
    };
  }

  if (kind === 'gazebo') {
    b.cyl(x, base, z, 2.5, 2.4, 0.48, 8, M_WHITE, { solid: true, blocksProj: false, shadowPlane: true });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      b.cyl(x + Math.cos(a) * 1.85, y + 0.18, z + Math.sin(a) * 1.85, 0.14, 0.12, 2.25, 8, M_WHITE, { solid: true });
    }
    b.cyl(x, y + 2.38, z, 2.85, 0.18, 1.25, 8, M_ROOF_TEAL);
    // Cute wishing well / flower fountain center
    b.cyl(x, y + 0.18, z, 0.72, 0.72, 0.68, 10, M_STONE, { solid: true });
    b.cyl(x, y + 0.76, z, 0.56, 0.56, 0.12, 10, M_GLOW_CYAN);
    b.reserve(x, z, 4.4);
    return {
      id,
      kind,
      name: 'Wishing Well Gazebo',
      biome,
      x,
      y,
      z,
      canHeal: true,
      message: 'You toss a lucky pebble into the sparkling well — full HP restored!',
    };
  }

  if (kind === 'ruins') {
    b.box(x, base, z, 5.2, 0.38, 4.2, M_STONE_MOSS, { solid: true, blocksProj: false, shadowPlane: true });
    // Standing stone arch
    b.box(x - 1.55, y + 0.08, z - 0.8, 0.72, 3.25, 0.72, M_STONE, { solid: true });
    b.box(x + 1.55, y + 0.08, z - 0.8, 0.72, 3.25, 0.72, M_STONE, { solid: true });
    b.box(x, y + 3.22, z - 0.8, 4.15, 0.58, 0.86, M_STONE_MOSS);
    // Broken mossy pillars
    b.cyl(x - 1.9, y + 0.08, z + 1.2, 0.34, 0.32, 1.35, 8, M_STONE_MOSS, { solid: true });
    b.cyl(x + 2.0, y + 0.08, z + 1.0, 0.34, 0.30, 0.92, 8, M_STONE, { solid: true });
    b.box(x, y + 0.08, z + 0.2, 0.56, 0.76, 0.56, M_GLOW_CYAN);
    b.reserve(x, z, 4.8);
    return {
      id,
      kind,
      name: 'Ancient Moss Ruins',
      biome,
      x,
      y,
      z,
      canHeal: false,
      message: 'Weathered runes hum faintly with forgotten SCL scripts...',
    };
  }

  if (kind === 'hut') {
    const deckY = Math.max(y, WATER_LEVEL + 0.55);
    // Wooden stilts & raised dock platform
    for (const [sx, sz] of [[-1.9, -1.5], [1.9, -1.5], [-1.9, 1.5], [1.9, 1.5]]) {
      b.cyl(x + sx, y - 0.9, z + sz, 0.16, 0.15, deckY - y + 0.95, 7, M_TRUNK_DARK);
    }
    b.box(x, deckY - 0.18, z, 4.6, 0.22, 3.8, M_PLANK, { solid: true, blocksProj: false, shadowPlane: true });
    b.box(x, deckY + 0.02, z - 0.25, 3.2, 2.2, 2.6, M_WOOD_LIGHT, { solid: true, tag: 'hut' });
    b.cyl(x, deckY + 2.15, z - 0.25, 2.55, 0.22, 1.35, 6, M_LEAF_SWAMP_A);
    b.box(x, deckY + 0.65, z + 1.07, 0.85, 1.05, 0.12, M_GLOW_WIN);
    b.box(x + 1.85, deckY + 0.02, z + 1.35, 0.34, 0.95, 0.34, M_TRUNK_DARK);
    b.box(x + 1.85, deckY + 0.95, z + 1.35, 0.36, 0.36, 0.36, M_GLOW_CYAN);
    b.reserve(x, z, 4.8);
    return {
      id,
      kind,
      name: 'Lantern Stilt Hut',
      biome,
      x,
      y: deckY,
      z,
      canHeal: true,
      message: 'A glowing swamp lantern warms the air — full HP restored!',
    };
  }

  // 'monolith' — dramatic ancient boss obelisk!
  b.cyl(x, base, z, 3.2, 2.9, 0.48, 8, M_OBSIDIAN, { solid: true, blocksProj: false, shadowPlane: true });
  b.box(x, y + 0.18, z, 1.45, 5.2, 1.15, M_OBSIDIAN, { solid: true, tag: 'monolith' });
  b.cyl(x, y + 5.25, z, 0.92, 0.05, 1.35, 4, M_OBSIDIAN, { rotY: 45 });
  b.box(x, y + 2.25, z, 0.48, 1.85, 1.24, M_GLOW_VIOLET);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(x + Math.cos(a) * 2.5, y + 0.12, z + Math.sin(a) * 2.5, 0.48, 1.45, 0.48, M_OBSIDIAN, { solid: true });
    b.sphere(x + Math.cos(a) * 2.5, y + 1.56, z + Math.sin(a) * 2.5, 0.22, M_GLOW_VIOLET);
  }
  b.reserve(x, z, 5.6);
  return {
    id,
    kind: 'monolith',
    name: 'Obsidian Monolith',
    biome,
    x,
    y,
    z,
    canHeal: false,
    message: 'An ancient rift pulses here — tread lightly, explorer!',
  };
}

// ── Public Chunk Generator ───────────────────────────────────────────────

/**
 * Deterministically builds a single `CHUNK_SIZE × CHUNK_SIZE` wilderness chunk
 * centered at `(cx * CHUNK_SIZE, cz * CHUNK_SIZE)`.
 */
export function generateWorldChunk(worldSeed: number, cx: number, cz: number): GeneratedChunk {
  const key = chunkKey(cx, cz);
  const centerX = cx * CHUNK_SIZE;
  const centerZ = cz * CHUNK_SIZE;
  const half = CHUNK_SIZE * 0.5;
  const cSeed = hash2u(worldSeed + 4447, cx, cz);
  const rng = makeRng(cSeed);
  const dominantBiome = sampleBiome(worldSeed, centerX, centerZ);
  const b = new ChunkBuilder();

  // Sample terrain bounds & detect swamp water pools
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  let hasWater = false;
  const step = 4;
  for (let gx = -half; gx <= half; gx += step) {
    for (let gz = -half; gz <= half; gz += step) {
      const h = sampleTerrainHeight(worldSeed, centerX + gx, centerZ + gz);
      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
      if (h < WATER_LEVEL - 0.02) hasWater = true;
    }
  }

  const isSpawnChunk = cx === 0 && cz === 0;
  const distChunks = Math.hypot(cx, cz);

  // ── 1. Points of Interest ──
  if (isSpawnChunk) {
    // Keep exact player spawn (0, 0, 2) wide open
    b.reserve(0, 2.0, 3.6);
    // Iconic starter Crossroads Signpost + welcoming Campfire + nearby Sunlit Shrine!
    const sp = placePoi(b, 'signpost', 'meadow', cx, cz, 4.4, sampleTerrainHeight(worldSeed, 4.4, -3.6), -3.6, rng);
    b.pois.push(sp);
    const cf = placePoi(b, 'campfire', 'meadow', cx, cz, -4.8, sampleTerrainHeight(worldSeed, -4.8, -3.2), -3.2, rng);
    b.pois.push(cf);
    // Guaranteed friendly starter buddy right by the campfire + peaceful neutral critter!
    const fy = sampleTerrainHeight(worldSeed, -2.2, -1.6);
    b.spawns.push({
      spawnKey: `spawn:0,0:guide`,
      seed: hash2u(worldSeed + 77, 1, 2),
      biome: 'meadow',
      disposition: 'friendly',
      x: -2.2,
      y: fy,
      z: -1.6,
      yawDeg: 35,
      rosterId: null,
      elite: false,
    });
    const ny = sampleTerrainHeight(worldSeed, 6.2, -5.8);
    b.spawns.push({
      spawnKey: `spawn:0,0:grazer`,
      seed: hash2u(worldSeed + 91, 3, 4),
      biome: 'meadow',
      disposition: 'neutral',
      x: 6.2,
      y: ny,
      z: -5.8,
      yawDeg: -140,
      rosterId: null,
      elite: false,
    });
  } else if (
    // Guaranteed charming sightline landmarks in the immediate ring around spawn,
    // plus rich ~38% POI density across infinite distance!
    (cx === 0 && cz === -1) ||
    (cx === -1 && cz === 0) ||
    (cx === 1 && cz === 0) ||
    (cx === 0 && cz === 1) ||
    rng.chance(0.40)
  ) {
    let px = centerX + rng.range(-6.5, 6.5);
    let pz = centerZ + rng.range(-6.5, 6.5);
    // Push slightly off the exact center of dirt trails so POIs sit right alongside the path
    if (sampleTrailFactor(worldSeed, px, pz) > 0.55) {
      px += rng.chance(0.5) ? 4.2 : -4.2;
    }
    const py = sampleTerrainHeight(worldSeed, px, pz);
    const pBiome = sampleBiome(worldSeed, px, pz);

    let kind: PoiKind;
    if (cx === 0 && cz === -1) kind = 'kiosk';
    else if (cx === -1 && cz === 0) kind = 'shrine';
    else if (cx === 1 && cz === 0) kind = py < WATER_LEVEL + 0.08 ? 'hut' : 'campfire';
    else if (cx === 0 && cz === 1) kind = 'cabin';
    else if (distChunks >= 2.2 && rng.chance(0.14)) kind = 'monolith';
    else if (pBiome === 'fields') kind = rng.pick(['cabin', 'campfire', 'shrine', 'signpost']);
    else if (pBiome === 'forest') kind = rng.pick(['shrine', 'ruins', 'cabin', 'campfire']);
    else if (pBiome === 'meadow') kind = rng.pick(['gazebo', 'kiosk', 'shrine', 'campfire']);
    else kind = rng.pick(['hut', 'shrine', 'ruins', 'monolith']);

    if (py < WATER_LEVEL + 0.05 && pBiome === 'swamp') {
      kind = 'hut';
    }

    if (py >= WATER_LEVEL + 0.05 || kind === 'hut') {
      const poi = placePoi(b, kind, pBiome, cx, cz, px, py, pz, rng);
      b.pois.push(poi);

      // Give Monoliths a dramatic boss/elite guardian, or shrines/kiosks a friendly keeper!
      if (kind === 'monolith') {
        const isUnmaker = rng.chance(0.28);
        const rosterPick = isUnmaker ? 'being/the-unmaker' : rng.chance(0.35) ? rng.pick(BIOME_ROSTER_POOL[pBiome]) : null;
        b.spawns.push({
          spawnKey: `spawn:${cx},${cz}:boss`,
          seed: hash2u(cSeed + 901, cx, cz),
          biome: pBiome,
          disposition: 'enemy',
          x: px + 0.5,
          y: sampleTerrainHeight(worldSeed, px + 0.5, pz + 4.4),
          z: pz + 4.4,
          yawDeg: 0,
          rosterId: rosterPick,
          elite: true,
        });
      } else if (kind === 'kiosk' || kind === 'campfire' || kind === 'gazebo') {
        b.spawns.push({
          spawnKey: `spawn:${cx},${cz}:keeper`,
          seed: hash2u(cSeed + 313, cx, cz),
          biome: pBiome,
          disposition: 'friendly',
          x: px - 2.6,
          y: sampleTerrainHeight(worldSeed, px - 2.6, pz + 2.8),
          z: pz + 2.8,
          yawDeg: 25,
          rosterId: rng.chance(0.22) ? rng.pick(BIOME_ROSTER_POOL[pBiome]) : null,
          elite: false,
        });
      }
    }
  }

  // ── 2. Trees, Rocks, Mushrooms, Flowers & Swamp Lily Pads ──
  const treeTarget =
    isSpawnChunk
      ? 7
      : dominantBiome === 'forest'
        ? rng.int(10, 14)
        : dominantBiome === 'swamp'
          ? rng.int(6, 10)
          : dominantBiome === 'meadow'
            ? rng.int(5, 8)
            : rng.int(4, 7);

  for (let t = 0; t < treeTarget * 2 && t < 36; t++) {
    if (b.reserved.length >= treeTarget + 3 && !isSpawnChunk) break;
    const x = centerX + rng.range(-half + 2.0, half - 2.0);
    const z = centerZ + rng.range(-half + 2.0, half - 2.0);
    if (sampleTrailFactor(worldSeed, x, z) > 0.22) continue;
    const y = sampleTerrainHeight(worldSeed, x, z);
    if (y < WATER_LEVEL + 0.14) continue;
    if (!b.isClear(x, z, 2.75)) continue;
    const localBiome = sampleBiome(worldSeed, x, z);
    placeTree(b, localBiome, x, y, z, rng);
    b.reserve(x, z, 2.55);
  }

  // Boulders, haybales, bushes, giant mushrooms
  const propCount = dominantBiome === 'forest' ? 9 : dominantBiome === 'swamp' ? 11 : 7;
  for (let i = 0; i < propCount; i++) {
    const x = centerX + rng.range(-half + 1.6, half - 1.6);
    const z = centerZ + rng.range(-half + 1.6, half - 1.6);
    if (sampleTrailFactor(worldSeed, x, z) > 0.25) continue;
    const y = sampleTerrainHeight(worldSeed, x, z);
    const localBiome = sampleBiome(worldSeed, x, z);

    if (y < WATER_LEVEL - 0.04) {
      // Walkable bright cel-shaded lily pads floating on swamp water pools!
      if (!b.isClear(x, z, 1.3)) continue;
      const lr = rng.range(0.65, 1.12);
      b.cyl(x, WATER_LEVEL - 0.03, z, lr, lr, 0.08, 12, M_LILYPAD, { solid: true, blocksProj: false });
      if (rng.chance(0.45)) {
        b.sphere(x + lr * 0.25, WATER_LEVEL + 0.04, z, 0.16, FLOWER_MATS[0], { scale: [1.1, 0.7, 1.1] });
      }
      b.reserve(x, z, lr + 0.35);
      continue;
    }

    if (!b.isClear(x, z, 1.5)) continue;
    if (localBiome === 'swamp' && rng.chance(0.58)) {
      placeGiantMushroom(b, x, y, z, rng, true);
    } else if (localBiome === 'forest' && rng.chance(0.32)) {
      placeGiantMushroom(b, x, y, z, rng, false);
    } else if (localBiome === 'fields' && rng.chance(0.35)) {
      b.cyl(x, y - 0.06, z, 0.48, 0.48, 0.85, 10, M_HAY, { rotY: rng.range(0, 180), rotX: 90, solid: true, blocksProj: false });
    } else if (rng.chance(0.5)) {
      // Chunky mossy boulder
      const br = rng.range(0.42, 0.88);
      b.sphere(x, y - br * 0.35, z, br, localBiome === 'forest' || localBiome === 'swamp' ? M_STONE_MOSS : M_STONE, {
        scale: [rng.range(0.95, 1.35), rng.range(0.62, 0.92), rng.range(0.9, 1.25)],
        solid: br > 0.55,
      });
    } else {
      // Plump round cel-shaded bush
      const sr = rng.range(0.42, 0.72);
      const sm =
        localBiome === 'meadow'
          ? M_LEAF_MEADOW_A
          : localBiome === 'swamp'
            ? M_LEAF_SWAMP_B
            : localBiome === 'fields'
              ? M_LEAF_FIELD_A
              : M_LEAF_PINE_B;
      b.sphere(x, y - 0.12, z, sr, sm, { scale: [1.12, rng.range(0.85, 1.25), 1.05] });
    }
    b.reserve(x, z, 1.25);
  }

  // Cheerful wildflower tufts / swamp reeds (non-colliding eye candy!)
  const tuftCount = dominantBiome === 'meadow' ? 14 : dominantBiome === 'fields' ? 9 : dominantBiome === 'swamp' ? 8 : 5;
  for (let i = 0; i < tuftCount; i++) {
    const x = centerX + rng.range(-half + 1.2, half - 1.2);
    const z = centerZ + rng.range(-half + 1.2, half - 1.2);
    if (sampleTrailFactor(worldSeed, x, z) > 0.35) continue;
    const y = sampleTerrainHeight(worldSeed, x, z);
    if (y < WATER_LEVEL + 0.02) continue;
    if (dominantBiome === 'swamp' && rng.chance(0.65)) {
      for (let k = 0; k < 3; k++) {
        b.cyl(x + rng.range(-0.25, 0.25), y - 0.08, z + rng.range(-0.25, 0.25), 0.04, 0.02, rng.range(0.65, 1.15), 5, M_REED);
      }
    } else {
      placeFlowerTuft(b, x, y, z, rng);
    }
  }

  // ── 3. Wild Creature Encounters (Procedural SCL + Rare Roster Finds!) ──
  if (!isSpawnChunk) {
    const want = rng.chance(0.65) ? 2 : 1;
    for (let s = 0; s < want; s++) {
      if (b.spawns.length >= 2) break;
      const x = centerX + rng.range(-half + 4.0, half - 4.0);
      const z = centerZ + rng.range(-half + 4.0, half - 4.0);
      const y = sampleTerrainHeight(worldSeed, x, z);
      if (y < WATER_LEVEL + 0.14) continue;
      if (!b.isClear(x, z, 1.4)) continue;

      const localBiome = sampleBiome(worldSeed, x, z);
      const roll = rng.float();
      // Gently friendlier right around spawn, more enemies as you venture deeper!
      const enemyChance = distChunks < 1.5 ? 0.32 : localBiome === 'swamp' ? 0.48 : 0.38;
      const friendChance = 0.30;
      const disposition: CreatureDisposition =
        roll < friendChance ? 'friendly' : roll < friendChance + enemyChance ? 'enemy' : 'neutral';

      const rareRoster = rng.chance(0.18) ? rng.pick(BIOME_ROSTER_POOL[localBiome]) : null;
      b.spawns.push({
        spawnKey: `spawn:${cx},${cz}:${s}`,
        seed: hash2u(cSeed + s * 1973 + 17, cx, cz),
        biome: localBiome,
        disposition,
        x,
        y,
        z,
        yawDeg: rng.range(0, 360),
        rosterId: rareRoster,
        elite: false,
      });
      b.reserve(x, z, 1.8);
    }
  }

  return {
    cx,
    cz,
    key,
    dominantBiome,
    blocks: b.blocks,
    colliders: b.colliders,
    pois: b.pois,
    spawns: b.spawns,
    hasWater,
    minHeight,
    maxHeight,
  };
}
