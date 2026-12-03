import {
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

export const SdfOp = {
  // Leaves (primitives)
  SPHERE: 1,
  ELLIPSOID: 2,
  BOX: 3,
  CAPSULE: 4,
  TAPERED_CAPSULE: 5,
  CYLINDER: 6,
  CONE: 7,
  TORUS: 8,
  PRISM: 9,
  RIBBED_CAPSULE: 10,

  // Binary combinators
  UNION: 20,
  SMOOTH_UNION: 21,
  SUBTRACT: 22,
  SMOOTH_SUBTRACT: 23,
  INTERSECT: 24,
  SMOOTH_INTERSECT: 25,

  // Unary distance modifiers
  SHELL: 30,
  THICKEN: 31,
  DISPLACE: 32,

  // Unary domain transforms
  TRANSLATE: 40,
  ROTATE: 41,
  SCALE: 42,
  MIRROR: 43,
  RADIAL: 44,
  ARRAY: 45,
  TWIST: 46,
  BEND: 47,
  TAPER: 48,
} as const;

export type SdfOpCode = (typeof SdfOp)[keyof typeof SdfOp];

export const PatternKind = {
  SOLID: 0,
  STRIPES: 1,
  BANDS: 2,
  DOTS: 3,
  CRACKS: 4,
  SCALES: 5,
  STONE: 6,
  GRID: 7,
  NOISE: 8,
} as const;

export type PatternKindCode = (typeof PatternKind)[keyof typeof PatternKind];

export const NoiseKind = {
  PERLIN: 0,
  FBM: 1,
  RIDGED: 2,
  WORLEY: 3,
} as const;

export interface CompiledMaterial {
  readonly color: readonly [number, number, number];
  readonly ink: readonly [number, number, number];
  readonly shade: readonly [number, number, number];
  readonly emissive: readonly [number, number, number];
  readonly rim: number;
  readonly metallic: number;
  readonly patternKind: PatternKindCode;
  readonly patternScale: number;
  readonly color2: readonly [number, number, number];
  readonly emissive2: number;
}

export interface CompiledSdf {
  readonly root: number;
  readonly nodeCount: number;
  readonly op: Int32Array;
  readonly childA: Int32Array;
  readonly childB: Int32Array;
  readonly paramOffset: Int32Array;
  readonly matIdx: Int32Array;
  /** Per-node conservative AABB: 6 floats per node [minX, minY, minZ, maxX, maxY, maxZ]. */
  readonly bounds: Float32Array;
  readonly params: Float32Array;
  readonly materials: readonly CompiledMaterial[];
}

export interface SdfLimits {
  readonly maxNodes: number;
  readonly maxRepeat: number;
  readonly maxExtent: number;
}

export const DEFAULT_SDF_LIMITS: SdfLimits = Object.freeze({
  maxNodes: 384,
  maxRepeat: 64,
  maxExtent: 64.0,
});

// ── Stylized Cartoon Material Helpers ────────────────────────────────────

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Automatically derives a rich, saturated color-tinted cartoon ink color from sRGB albedo
 * (forest-green for lime, navy for sky-blue, maroon for red, burnt umber for orange, plum for purple).
 */
export function deriveInkColor(c: readonly [number, number, number]): [number, number, number] {
  const maxC = Math.max(c[0], c[1], c[2]);
  const minC = Math.min(c[0], c[1], c[2]);
  // Near-neutral/white gets a crisp cool charcoal-slate ink
  if (maxC - minC < 0.08) {
    const v = clamp01(maxC * 0.28);
    return [v * 0.88, v * 0.90, clamp01(v * 1.08 + 0.04)];
  }
  // Darken strongly while deepening saturation (power curve boosts chromaticity!)
  return [
    clamp01(Math.pow(clamp01(c[0]), 1.7) * 0.34),
    clamp01(Math.pow(clamp01(c[1]), 1.7) * 0.32),
    clamp01(Math.pow(clamp01(c[2]), 1.7) * 0.38),
  ];
}

/**
 * Automatically derives a lively cel-shadow tone from sRGB albedo (deeper & slightly cooler, never muddy gray).
 */
export function deriveShadeColor(c: readonly [number, number, number]): [number, number, number] {
  return [
    clamp01(c[0] * 0.64),
    clamp01(c[1] * 0.61),
    clamp01(c[2] * 0.72 + 0.02),
  ];
}

const DEFAULT_MAT: CompiledMaterial = Object.freeze({
  color: [0.84, 0.87, 0.94] as const,
  ink: deriveInkColor([0.84, 0.87, 0.94]),
  shade: deriveShadeColor([0.84, 0.87, 0.94]),
  emissive: [0, 0, 0] as const,
  rim: 0.35,
  metallic: 0.0,
  patternKind: PatternKind.SOLID,
  patternScale: 2.0,
  color2: [0.84, 0.87, 0.94] as const,
  emissive2: 0.0,
});

function parseAxis(val: Val, path: string[]): 0 | 1 | 2 {
  if (val.tag === 'key') {
    const n = fullName(val);
    if (n === 'x') return 0;
    if (n === 'y') return 1;
    if (n === 'z') return 2;
  }
  throw new SclError({
    code: 'err/domain',
    phase: 'validate',
    message: `Invalid axis ${prStr(val)}`,
    path,
    expected: [':x', ':y', ':z'],
  });
}

function parseColor3(val: Val, path: string[]): [number, number, number] {
  const [r, g, b] = asVec3(val, path.join(' -> '));
  return [clamp01(r), clamp01(g), clamp01(b)];
}

function parsePatternKind(val: Val, path: string[]): PatternKindCode {
  if (val.tag !== 'key') {
    throw new SclError({ code: 'err/type', phase: 'validate', message: `Pattern :kind must be a keyword`, path });
  }
  switch (fullName(val)) {
    case 'solid': return PatternKind.SOLID;
    case 'stripes': return PatternKind.STRIPES;
    case 'bands': return PatternKind.BANDS;
    case 'dots': return PatternKind.DOTS;
    case 'cracks': return PatternKind.CRACKS;
    case 'scales': return PatternKind.SCALES;
    case 'stone': return PatternKind.STONE;
    case 'grid': return PatternKind.GRID;
    case 'noise': return PatternKind.NOISE;
    default:
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `Unknown pattern kind ${prStr(val)}`,
        path,
        expected: [':solid', ':stripes', ':bands', ':dots', ':cracks', ':scales', ':stone', ':grid', ':noise'],
      });
  }
}

function parseMaterial(m: MapVal, path: string[]): CompiledMaterial {
  const colorKey = makeKey('color');
  const color: [number, number, number] = mapHas(m, colorKey)
    ? parseColor3(mapGet(m, colorKey), [...path, ':color'])
    : [DEFAULT_MAT.color[0], DEFAULT_MAT.color[1], DEFAULT_MAT.color[2]];

  const inkKey = makeKey('ink');
  const ink: [number, number, number] = mapHas(m, inkKey)
    ? parseColor3(mapGet(m, inkKey), [...path, ':ink'])
    : deriveInkColor(color);

  const shadeKey = makeKey('shade');
  const shade: [number, number, number] = mapHas(m, shadeKey)
    ? parseColor3(mapGet(m, shadeKey), [...path, ':shade'])
    : deriveShadeColor(color);

  const emKey = makeKey('emissive');
  const emStrKey = makeKey('emissive-strength');
  const emStrength = mapHas(m, emStrKey) ? clamp01(asNum(mapGet(m, emStrKey), ':emissive-strength') / 10) * 10 : 1.0;
  let emissive: [number, number, number] = [0, 0, 0];
  if (mapHas(m, emKey)) {
    const raw = parseColor3(mapGet(m, emKey), [...path, ':emissive']);
    emissive = [raw[0] * emStrength, raw[1] * emStrength, raw[2] * emStrength];
  }

  const rim = mapHas(m, makeKey('rim')) ? clamp01(asNum(mapGet(m, makeKey('rim')), ':rim')) : DEFAULT_MAT.rim;
  const metallic = mapHas(m, makeKey('metallic')) ? clamp01(asNum(mapGet(m, makeKey('metallic')), ':metallic')) : 0.0;

  let patternKind: PatternKindCode = PatternKind.SOLID;
  let patternScale = 2.0;
  let color2: [number, number, number] = [color[0], color[1], color[2]];
  let emissive2 = 0.0;

  const patKey = makeKey('pattern');
  if (mapHas(m, patKey)) {
    const pVal = mapGet(m, patKey);
    if (pVal.tag !== 'map') {
      throw new SclError({ code: 'err/type', phase: 'validate', message: ':pattern must be a map', path: [...path, ':pattern'] });
    }
    if (mapHas(pVal, makeKey('kind'))) {
      patternKind = parsePatternKind(mapGet(pVal, makeKey('kind')), [...path, ':pattern', ':kind']);
    }
    if (mapHas(pVal, makeKey('scale'))) {
      patternScale = Math.max(0.05, asNum(mapGet(pVal, makeKey('scale')), ':pattern :scale'));
    }
    if (mapHas(pVal, makeKey('color2'))) {
      color2 = parseColor3(mapGet(pVal, makeKey('color2')), [...path, ':pattern', ':color2']);
    }
    if (mapHas(pVal, makeKey('emissive2'))) {
      emissive2 = Math.max(0, Math.min(10, asNum(mapGet(pVal, makeKey('emissive2')), ':pattern :emissive2')));
    }
  }

  return { color, ink, shade, emissive, rim, metallic, patternKind, patternScale, color2, emissive2 };
}

type Aabb = [number, number, number, number, number, number];

function mergeAabb(a: Aabb, b: Aabb, pad = 0): Aabb {
  return [
    Math.min(a[0], b[0]) - pad,
    Math.min(a[1], b[1]) - pad,
    Math.min(a[2], b[2]) - pad,
    Math.max(a[3], b[3]) + pad,
    Math.max(a[4], b[4]) + pad,
    Math.max(a[5], b[5]) + pad,
  ];
}

function padAabb(a: Aabb, pad: number): Aabb {
  return [a[0] - pad, a[1] - pad, a[2] - pad, a[3] + pad, a[4] + pad, a[5] + pad];
}

function eulerToMat3(rxDeg: number, ryDeg: number, rzDeg: number): [number, number, number, number, number, number, number, number, number] {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rz * Ry * Rx (standard XYZ intrinsic / ZYX extrinsic)
  const m00 = cy * cz;
  const m01 = sx * sy * cz - cx * sz;
  const m02 = cx * sy * cz + sx * sz;
  const m10 = cy * sz;
  const m11 = sx * sy * sz + cx * cz;
  const m12 = cx * sy * sz - sx * cz;
  const m20 = -sy;
  const m21 = sx * cy;
  const m22 = cx * cy;
  return [m00, m01, m02, m10, m11, m12, m20, m21, m22];
}

function rotateAabb(b: Aabb, m: readonly number[]): Aabb {
  const xs = [b[0], b[3]];
  const ys = [b[1], b[4]];
  const zs = [b[2], b[5]];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const nx = m[0] * x + m[1] * y + m[2] * z;
        const ny = m[3] * x + m[4] * y + m[5] * z;
        const nz = m[6] * x + m[7] * y + m[8] * z;
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        if (nz < minZ) minZ = nz;
        if (nx > maxX) maxX = nx;
        if (ny > maxY) maxY = ny;
        if (nz > maxZ) maxZ = nz;
      }
    }
  }
  return [minX, minY, minZ, maxX, maxY, maxZ];
}

function positiveNum(v: number, label: string, path: string[], allowZero = false): number {
  if (!Number.isFinite(v) || (allowZero ? v < 0 : v <= 0)) {
    throw new SclError({
      code: 'err/domain',
      phase: 'validate',
      message: `${label} must be ${allowZero ? '>= 0' : '> 0'}, got ${v}`,
      path,
    });
  }
  return v;
}

class CompilerBuilder {
  readonly limits: SdfLimits;
  readonly op: number[] = [];
  readonly childA: number[] = [];
  readonly childB: number[] = [];
  readonly paramOffset: number[] = [];
  readonly matIdx: number[] = [];
  readonly bounds: Aabb[] = [];
  readonly params: number[] = [];
  readonly materials: CompiledMaterial[] = [DEFAULT_MAT];

  constructor(limits: SdfLimits) {
    this.limits = limits;
  }

  addMaterial(mat: CompiledMaterial): number {
    this.materials.push(mat);
    return this.materials.length - 1;
  }

  addNode(
    opCode: SdfOpCode,
    a: number,
    b: number,
    p: readonly number[],
    mat: number,
    aabb: Aabb,
    path: string[],
  ): number {
    if (this.op.length >= this.limits.maxNodes) {
      throw new SclError({
        code: 'err/form-too-complex',
        phase: 'validate',
        message: `Form exceeded maximum node limit (${this.limits.maxNodes} SDF ops)`,
        path,
        hint: 'Simplify CSG tree or use mirror/radial/array instead of duplicating geometry.',
      });
    }
    const idx = this.op.length;
    const pOff = this.params.length;
    for (let i = 0; i < p.length; i++) this.params.push(p[i]);
    this.op.push(opCode);
    this.childA.push(a);
    this.childB.push(b);
    this.paramOffset.push(pOff);
    this.matIdx.push(mat);
    this.bounds.push(aabb);
    return idx;
  }

  compileNode(val: Val, inheritedMat: number, path: string[]): number {
    // Convenience for (for [...]) outputs passed directly into transforms/paint
    if (val.tag === 'vec' || val.tag === 'list') {
      if (val.items.length === 0) {
        throw new SclError({
          code: 'err/invalid-form',
          phase: 'validate',
          message: 'Empty sequence cannot be compiled as a 3D form',
          path,
        });
      }
      const compiled = val.items.map((c, i) => this.compileNode(c, inheritedMat, [...path, `[${i}]`]));
      return compiled.length === 1 ? compiled[0] : this.combineNodes(SdfOp.UNION, compiled, 0, path);
    }
    if (val.tag !== 'map') {
      throw new SclError({
        code: 'err/type',
        phase: 'validate',
        message: `Expected a Form DSL node, got ${valTypeName(val)} (${prStr(val)})`,
        path,
        hint: 'Build forms with primitives like (sphere 1), (box [1 1 1]), (smooth-union 0.2 ...).',
      });
    }
    const typeVal = mapGet(val, makeKey('type'), NIL);
    if (typeVal.tag !== 'key' || typeVal.ns !== 'sdf') {
      throw new SclError({
        code: 'err/invalid-form',
        phase: 'validate',
        message: `Expected an :sdf/* form map, got ${prStr(typeVal)}`,
        path,
      });
    }
    const kind = typeVal.name;
    const nodePath = [...path, `:sdf/${kind}`];

    switch (kind) {
      case 'sphere': {
        const r = positiveNum(asNum(mapGet(val, makeKey('r')), 'sphere :r'), 'radius', nodePath);
        return this.addNode(SdfOp.SPHERE, -1, -1, [r], inheritedMat, [-r, -r, -r, r, r, r], nodePath);
      }

      case 'ellipsoid': {
        const [rx, ry, rz] = asVec3(mapGet(val, makeKey('r')), 'ellipsoid :r');
        positiveNum(rx, 'rx', nodePath);
        positiveNum(ry, 'ry', nodePath);
        positiveNum(rz, 'rz', nodePath);
        return this.addNode(SdfOp.ELLIPSOID, -1, -1, [rx, ry, rz], inheritedMat, [-rx, -ry, -rz, rx, ry, rz], nodePath);
      }

      case 'box': {
        const [sx, sy, sz] = asVec3(mapGet(val, makeKey('size')), 'box :size');
        positiveNum(sx, 'sx', nodePath);
        positiveNum(sy, 'sy', nodePath);
        positiveNum(sz, 'sz', nodePath);
        const rawRound = positiveNum(asNum(mapGet(val, makeKey('round')), 'box :round'), 'round', nodePath, true);
        const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
        const round = Math.min(rawRound, Math.min(hx, hy, hz) * 0.99);
        return this.addNode(SdfOp.BOX, -1, -1, [hx, hy, hz, round], inheritedMat, [-hx, -hy, -hz, hx, hy, hz], nodePath);
      }

      case 'capsule': {
        const a = asVec3(mapGet(val, makeKey('from')), 'capsule :from');
        const b = asVec3(mapGet(val, makeKey('to')), 'capsule :to');
        const r = positiveNum(asNum(mapGet(val, makeKey('r')), 'capsule :r'), 'radius', nodePath);
        const box: Aabb = [
          Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r,
          Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r,
        ];
        return this.addNode(SdfOp.CAPSULE, -1, -1, [a[0], a[1], a[2], b[0], b[1], b[2], r], inheritedMat, box, nodePath);
      }

      case 'tapered-capsule': {
        const a = asVec3(mapGet(val, makeKey('from')), 'tapered-capsule :from');
        const b = asVec3(mapGet(val, makeKey('to')), 'tapered-capsule :to');
        const r1 = positiveNum(asNum(mapGet(val, makeKey('r1')), 'tapered-capsule :r1'), 'r1', nodePath);
        const r2 = positiveNum(asNum(mapGet(val, makeKey('r2')), 'tapered-capsule :r2'), 'r2', nodePath);
        const box: Aabb = [
          Math.min(a[0] - r1, b[0] - r2), Math.min(a[1] - r1, b[1] - r2), Math.min(a[2] - r1, b[2] - r2),
          Math.max(a[0] + r1, b[0] + r2), Math.max(a[1] + r1, b[1] + r2), Math.max(a[2] + r1, b[2] + r2),
        ];
        return this.addNode(
          SdfOp.TAPERED_CAPSULE,
          -1,
          -1,
          [a[0], a[1], a[2], b[0], b[1], b[2], r1, r2],
          inheritedMat,
          box,
          nodePath,
        );
      }

      case 'cylinder': {
        const r = positiveNum(asNum(mapGet(val, makeKey('r')), 'cylinder :r'), 'r', nodePath);
        const h = positiveNum(asNum(mapGet(val, makeKey('h')), 'cylinder :h'), 'h', nodePath);
        const rawRound = positiveNum(asNum(mapGet(val, makeKey('round')), 'cylinder :round'), 'round', nodePath, true);
        const hh = h * 0.5;
        const round = Math.min(rawRound, Math.min(r, hh) * 0.95);
        return this.addNode(SdfOp.CYLINDER, -1, -1, [r, hh, round], inheritedMat, [-r, -hh, -r, r, hh, r], nodePath);
      }

      case 'cone': {
        const r = positiveNum(asNum(mapGet(val, makeKey('r')), 'cone :r'), 'r', nodePath);
        const h = positiveNum(asNum(mapGet(val, makeKey('h')), 'cone :h'), 'h', nodePath);
        return this.addNode(SdfOp.CONE, -1, -1, [r, h], inheritedMat, [-r, 0, -r, r, h, r], nodePath);
      }

      case 'torus': {
        const major = positiveNum(asNum(mapGet(val, makeKey('major')), 'torus :major'), 'major', nodePath);
        const minor = positiveNum(asNum(mapGet(val, makeKey('minor')), 'torus :minor'), 'minor', nodePath);
        const ext = major + minor;
        return this.addNode(SdfOp.TORUS, -1, -1, [major, minor], inheritedMat, [-ext, -minor, -ext, ext, minor, ext], nodePath);
      }

      case 'prism': {
        const sides = Math.round(asNum(mapGet(val, makeKey('sides')), 'prism :sides'));
        if (sides < 3 || sides > 32) {
          throw new SclError({ code: 'err/domain', phase: 'validate', message: `prism :sides must be 3..32, got ${sides}`, path: nodePath });
        }
        const r = positiveNum(asNum(mapGet(val, makeKey('r')), 'prism :r'), 'r', nodePath);
        const h = positiveNum(asNum(mapGet(val, makeKey('h')), 'prism :h'), 'h', nodePath);
        const round = positiveNum(asNum(mapGet(val, makeKey('round')), 'prism :round'), 'round', nodePath, true);
        const hh = h * 0.5;
        const outerR = r / Math.cos(Math.PI / sides) + round;
        return this.addNode(SdfOp.PRISM, -1, -1, [sides, r, hh, round], inheritedMat, [-outerR, -hh, -outerR, outerR, hh, outerR], nodePath);
      }

      case 'tube':
      case 'ribbed-tube': {
        const ptsVal = mapGet(val, makeKey('points'), NIL);
        if (ptsVal.tag !== 'vec' || ptsVal.items.length < 2) {
          throw new SclError({ code: 'err/domain', phase: 'validate', message: `${kind} :points requires a vector of at least 2 [x y z] points`, path: nodePath });
        }
        if (ptsVal.items.length > 32) {
          throw new SclError({ code: 'err/form-too-complex', phase: 'validate', message: `${kind} :points max 32 points`, path: nodePath });
        }
        const pts = ptsVal.items.map((p, i) => asVec3(p, `${kind} :points[${i}]`));
        const rVal = mapGet(val, makeKey('r'), NIL);
        const radii: number[] = [];
        if (rVal.tag === 'int' || rVal.tag === 'float') {
          const rv = positiveNum(rVal.value, `${kind} :r`, nodePath);
          for (let i = 0; i < pts.length; i++) radii.push(rv);
        } else if (rVal.tag === 'vec' && rVal.items.length === pts.length) {
          for (let i = 0; i < pts.length; i++) {
            radii.push(positiveNum(asNum(rVal.items[i], `${kind} :r[${i}]`), `${kind} :r`, nodePath));
          }
        } else {
          throw new SclError({ code: 'err/type', phase: 'validate', message: `${kind} :r must be a number or a vector matching :points length`, path: nodePath });
        }

        const isRibbed = kind === 'ribbed-tube';
        const totalRibs = isRibbed ? Math.max(2, Math.min(64, asNum(mapGet(val, makeKey('ribs')), 'ribbed-tube :ribs'))) : 0;
        const ribAmp = isRibbed ? Math.max(0, Math.min(0.45, asNum(mapGet(val, makeKey('amp')), 'ribbed-tube :amp'))) : 0;
        const blend = !isRibbed ? Math.max(0, asNum(mapGet(val, makeKey('blend')), 'tube :blend')) : 0;

        // Compute arc lengths for continuous rib phasing across polyline segments
        const segLens: number[] = [];
        let totalLen = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const dx = pts[i + 1][0] - pts[i][0];
          const dy = pts[i + 1][1] - pts[i][1];
          const dz = pts[i + 1][2] - pts[i][2];
          const len = Math.hypot(dx, dy, dz);
          segLens.push(len);
          totalLen += len;
        }
        const ribFreq = totalLen > 1e-5 ? (totalRibs * Math.PI * 2) / totalLen : 0;

        let accumLen = 0;
        const segNodes: number[] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const r1 = radii[i];
          const r2 = radii[i + 1];
          if (isRibbed) {
            const maxR = Math.max(r1, r2) * (1 + ribAmp);
            const box: Aabb = [
              Math.min(a[0], b[0]) - maxR, Math.min(a[1], b[1]) - maxR, Math.min(a[2], b[2]) - maxR,
              Math.max(a[0], b[0]) + maxR, Math.max(a[1], b[1]) + maxR, Math.max(a[2], b[2]) + maxR,
            ];
            segNodes.push(
              this.addNode(
                SdfOp.RIBBED_CAPSULE,
                -1,
                -1,
                [a[0], a[1], a[2], b[0], b[1], b[2], r1, r2, ribFreq, ribAmp, accumLen],
                inheritedMat,
                box,
                nodePath,
              ),
            );
          } else {
            const box: Aabb = [
              Math.min(a[0] - r1, b[0] - r2), Math.min(a[1] - r1, b[1] - r2), Math.min(a[2] - r1, b[2] - r2),
              Math.max(a[0] + r1, b[0] + r2), Math.max(a[1] + r1, b[1] + r2), Math.max(a[2] + r1, b[2] + r2),
            ];
            segNodes.push(
              this.addNode(
                SdfOp.TAPERED_CAPSULE,
                -1,
                -1,
                [a[0], a[1], a[2], b[0], b[1], b[2], r1, r2],
                inheritedMat,
                box,
                nodePath,
              ),
            );
          }
          accumLen += segLens[i];
        }
        return this.combineNodes(blend > 0 ? SdfOp.SMOOTH_UNION : SdfOp.UNION, segNodes, blend, nodePath);
      }

      case 'arch': {
        const w = positiveNum(asNum(mapGet(val, makeKey('width')), 'arch :width'), 'width', nodePath);
        const h = positiveNum(asNum(mapGet(val, makeKey('height')), 'arch :height'), 'height', nodePath);
        const d = positiveNum(asNum(mapGet(val, makeKey('depth')), 'arch :depth'), 'depth', nodePath);
        const t = positiveNum(asNum(mapGet(val, makeKey('thickness')), 'arch :thickness'), 'thickness', nodePath);
        // Outer rounded box minus inner arch opening (lower box + top cylinder)
        const outer = this.addNode(
          SdfOp.BOX, -1, -1, [w * 0.5, h * 0.5, d * 0.5, Math.min(t * 0.25, d * 0.2)],
          inheritedMat,
          [-w * 0.5, -h * 0.5, -d * 0.5, w * 0.5, h * 0.5, d * 0.5],
          nodePath,
        );
        const innerW = Math.max(0.05, w - t * 2);
        const archR = innerW * 0.5;
        const rectH = Math.max(0.05, h - t - archR);
        const cutRect = this.addNode(
          SdfOp.BOX, -1, -1, [archR, rectH * 0.5 + 0.05, d * 0.7, 0],
          inheritedMat,
          [-archR, -rectH * 0.5 - 0.05, -d * 0.7, archR, rectH * 0.5 + 0.05, d * 0.7],
          nodePath,
        );
        const cutRectAt = this.addNode(
          SdfOp.TRANSLATE, cutRect, -1, [0, -h * 0.5 + rectH * 0.5 - 0.05, 0],
          inheritedMat,
          [-archR, -h * 0.5 - 0.1, -d * 0.7, archR, -h * 0.5 + rectH, d * 0.7],
          nodePath,
        );
        const cutCyl = this.addNode(
          SdfOp.CYLINDER, -1, -1, [archR, d * 0.7, 0],
          inheritedMat,
          [-archR, -d * 0.7, -archR, archR, d * 0.7, archR],
          nodePath,
        );
        const rotMat = eulerToMat3(90, 0, 0);
        const cutCylRot = this.addNode(
          SdfOp.ROTATE, cutCyl, -1, rotMat,
          inheritedMat,
          rotateAabb(this.bounds[cutCyl], rotMat),
          nodePath,
        );
        const cutCylY = -h * 0.5 + rectH;
        const cutCylAt = this.addNode(
          SdfOp.TRANSLATE, cutCylRot, -1, [0, cutCylY, 0],
          inheritedMat,
          [
            this.bounds[cutCylRot][0], this.bounds[cutCylRot][1] + cutCylY, this.bounds[cutCylRot][2],
            this.bounds[cutCylRot][3], this.bounds[cutCylRot][4] + cutCylY, this.bounds[cutCylRot][5],
          ],
          nodePath,
        );
        const hole = this.addNode(
          SdfOp.UNION, cutRectAt, cutCylAt, [], inheritedMat,
          mergeAabb(this.bounds[cutRectAt], this.bounds[cutCylAt]), nodePath,
        );
        return this.addNode(SdfOp.SUBTRACT, outer, hole, [], inheritedMat, this.bounds[outer], nodePath);
      }

      // ── Combinators ────────────────────────────────────────────────────

      case 'union':
      case 'smooth-union':
      case 'subtract':
      case 'smooth-subtract':
      case 'intersect':
      case 'smooth-intersect': {
        const childrenVal = mapGet(val, makeKey('children'), NIL);
        if (childrenVal.tag !== 'vec' || childrenVal.items.length === 0) {
          throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `${kind} missing :children`, path: nodePath });
        }
        const k = kind.startsWith('smooth-')
          ? positiveNum(asNum(mapGet(val, makeKey('k')), `${kind} :k`), 'k', nodePath, true)
          : 0;
        const compiled = childrenVal.items.map((c, i) => this.compileNode(c, inheritedMat, [...nodePath, `[${i}]`]));
        const opCode =
          kind === 'union' ? SdfOp.UNION
            : kind === 'smooth-union' ? SdfOp.SMOOTH_UNION
              : kind === 'subtract' ? SdfOp.SUBTRACT
                : kind === 'smooth-subtract' ? SdfOp.SMOOTH_SUBTRACT
                  : kind === 'intersect' ? SdfOp.INTERSECT
                    : SdfOp.SMOOTH_INTERSECT;
        return this.combineNodes(opCode, compiled, k, nodePath);
      }

      case 'shell': {
        const thickness = positiveNum(asNum(mapGet(val, makeKey('thickness')), 'shell :thickness'), 'thickness', nodePath);
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        return this.addNode(SdfOp.SHELL, child, -1, [thickness * 0.5], inheritedMat, padAabb(this.bounds[child], thickness * 0.5), nodePath);
      }

      case 'thicken': {
        const radius = positiveNum(asNum(mapGet(val, makeKey('radius')), 'thicken :radius'), 'radius', nodePath, true);
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        return this.addNode(SdfOp.THICKEN, child, -1, [radius], inheritedMat, padAabb(this.bounds[child], radius), nodePath);
      }

      // ── Transforms & Deformers ─────────────────────────────────────────

      case 'at': {
        const [ox, oy, oz] = asVec3(mapGet(val, makeKey('offset')), 'at :offset');
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const nextBox: Aabb = [cb[0] + ox, cb[1] + oy, cb[2] + oz, cb[3] + ox, cb[4] + oy, cb[5] + oz];
        return this.addNode(SdfOp.TRANSLATE, child, -1, [ox, oy, oz], inheritedMat, nextBox, nodePath);
      }

      case 'rot': {
        const [rx, ry, rz] = asVec3(mapGet(val, makeKey('deg')), 'rot :deg');
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const m = eulerToMat3(rx, ry, rz);
        const nextBox = rotateAabb(this.bounds[child], m);
        // Store forward matrix m; evaluator applies m^T (inverse rotation) to query point p
        return this.addNode(SdfOp.ROTATE, child, -1, m, inheritedMat, nextBox, nodePath);
      }

      case 'scale': {
        const [sx, sy, sz] = asVec3(mapGet(val, makeKey('scale')), 'scale :scale');
        positiveNum(sx, 'sx', nodePath);
        positiveNum(sy, 'sy', nodePath);
        positiveNum(sz, 'sz', nodePath);
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const nextBox: Aabb = [cb[0] * sx, cb[1] * sy, cb[2] * sz, cb[3] * sx, cb[4] * sy, cb[5] * sz];
        return this.addNode(SdfOp.SCALE, child, -1, [sx, sy, sz, Math.min(sx, sy, sz)], inheritedMat, nextBox, nodePath);
      }

      case 'mirror': {
        const axesVal = mapGet(val, makeKey('axes'), NIL);
        if (axesVal.tag !== 'vec' || axesVal.items.length === 0) {
          throw new SclError({ code: 'err/domain', phase: 'validate', message: 'mirror expects :x, :y, :z, or a vector of axes', path: nodePath });
        }
        let mask = 0;
        for (const a of axesVal.items) mask |= 1 << parseAxis(a, nodePath);
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const nextBox: Aabb = [...cb];
        for (let ax = 0; ax < 3; ax++) {
          if (mask & (1 << ax)) {
            const maxAbs = Math.max(Math.abs(cb[ax]), Math.abs(cb[ax + 3]));
            nextBox[ax] = -maxAbs;
            nextBox[ax + 3] = maxAbs;
          }
        }
        return this.addNode(SdfOp.MIRROR, child, -1, [mask], inheritedMat, nextBox, nodePath);
      }

      case 'radial': {
        const count = Math.round(asNum(mapGet(val, makeKey('count')), 'radial :count'));
        if (count < 2 || count > this.limits.maxRepeat) {
          throw new SclError({
            code: 'err/repeat-limit',
            phase: 'validate',
            message: `radial count must be 2..${this.limits.maxRepeat}, got ${count}`,
            path: nodePath,
          });
        }
        const axis = parseAxis(mapGet(val, makeKey('axis'), makeKey('y')), nodePath);
        const offsetRad = (asNum(mapGet(val, makeKey('offset'), NIL), 'radial :offset') * Math.PI) / 180;
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const u = (axis + 1) % 3;
        const v = (axis + 2) % 3;
        const maxU = Math.max(Math.abs(cb[u]), Math.abs(cb[u + 3]));
        const maxV = Math.max(Math.abs(cb[v]), Math.abs(cb[v + 3]));
        const maxR = Math.hypot(maxU, maxV);
        const nextBox: Aabb = [...cb];
        nextBox[u] = -maxR;
        nextBox[u + 3] = maxR;
        nextBox[v] = -maxR;
        nextBox[v + 3] = maxR;
        return this.addNode(SdfOp.RADIAL, child, -1, [count, axis, offsetRad], inheritedMat, nextBox, nodePath);
      }

      case 'array': {
        const [cx, cy, cz] = asVec3(mapGet(val, makeKey('count')), 'array :count').map(Math.round);
        const [sx, sy, sz] = asVec3(mapGet(val, makeKey('step')), 'array :step');
        if (cx < 1 || cy < 1 || cz < 1 || cx * cy * cz > this.limits.maxRepeat) {
          throw new SclError({
            code: 'err/repeat-limit',
            phase: 'validate',
            message: `array total copies (${cx * cy * cz}) must be 1..${this.limits.maxRepeat}`,
            path: nodePath,
          });
        }
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const halfSpanX = ((cx - 1) * Math.abs(sx)) * 0.5;
        const halfSpanY = ((cy - 1) * Math.abs(sy)) * 0.5;
        const halfSpanZ = ((cz - 1) * Math.abs(sz)) * 0.5;
        const nextBox: Aabb = [
          cb[0] - halfSpanX, cb[1] - halfSpanY, cb[2] - halfSpanZ,
          cb[3] + halfSpanX, cb[4] + halfSpanY, cb[5] + halfSpanZ,
        ];
        return this.addNode(SdfOp.ARRAY, child, -1, [cx, cy, cz, sx, sy, sz], inheritedMat, nextBox, nodePath);
      }

      case 'twist': {
        const axis = parseAxis(mapGet(val, makeKey('axis'), makeKey('y')), nodePath);
        const deg = asNum(mapGet(val, makeKey('deg')), 'twist :deg');
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const u = (axis + 1) % 3;
        const v = (axis + 2) % 3;
        const maxR = Math.hypot(
          Math.max(Math.abs(cb[u]), Math.abs(cb[u + 3])),
          Math.max(Math.abs(cb[v]), Math.abs(cb[v + 3])),
        );
        const nextBox: Aabb = [...cb];
        nextBox[u] = -maxR;
        nextBox[u + 3] = maxR;
        nextBox[v] = -maxR;
        nextBox[v + 3] = maxR;
        const spanLen = Math.max(0.1, cb[axis + 3] - cb[axis]);
        const radPerMeter = ((deg * Math.PI) / 180) / spanLen;
        return this.addNode(SdfOp.TWIST, child, -1, [axis, radPerMeter], inheritedMat, nextBox, nodePath);
      }

      case 'bend': {
        const axis = parseAxis(mapGet(val, makeKey('axis'), makeKey('z')), nodePath);
        const deg = asNum(mapGet(val, makeKey('deg')), 'bend :deg');
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const maxR = Math.hypot(
          Math.max(Math.abs(cb[0]), Math.abs(cb[3])),
          Math.max(Math.abs(cb[1]), Math.abs(cb[4])),
          Math.max(Math.abs(cb[2]), Math.abs(cb[5])),
        );
        const nextBox: Aabb = [-maxR, -maxR, -maxR, maxR, maxR, maxR];
        const spanLen = Math.max(0.2, Math.max(cb[3] - cb[0], cb[4] - cb[1], cb[5] - cb[2]));
        const k = ((deg * Math.PI) / 180) / spanLen;
        return this.addNode(SdfOp.BEND, child, -1, [axis, k], inheritedMat, nextBox, nodePath);
      }

      case 'taper': {
        const axis = parseAxis(mapGet(val, makeKey('axis'), makeKey('y')), nodePath);
        const from = positiveNum(asNum(mapGet(val, makeKey('from')), 'taper :from'), 'from', nodePath);
        const to = positiveNum(asNum(mapGet(val, makeKey('to')), 'taper :to'), 'to', nodePath);
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        const cb = this.bounds[child];
        const maxS = Math.max(from, to);
        const nextBox: Aabb = [...cb];
        for (let ax = 0; ax < 3; ax++) {
          if (ax !== axis) {
            nextBox[ax] *= maxS;
            nextBox[ax + 3] *= maxS;
          }
        }
        return this.addNode(
          SdfOp.TAPER,
          child,
          -1,
          [axis, from, to, cb[axis], cb[axis + 3]],
          inheritedMat,
          nextBox,
          nodePath,
        );
      }

      case 'displace': {
        const noiseKey = mapGet(val, makeKey('noise'), makeKey('fbm'));
        let nKind: number = NoiseKind.FBM;
        if (noiseKey.tag === 'key') {
          const n = fullName(noiseKey);
          if (n === 'perlin') nKind = NoiseKind.PERLIN;
          else if (n === 'fbm') nKind = NoiseKind.FBM;
          else if (n === 'ridged') nKind = NoiseKind.RIDGED;
          else if (n === 'worley') nKind = NoiseKind.WORLEY;
          else {
            throw new SclError({
              code: 'err/unknown-key',
              phase: 'validate',
              message: `Unknown displace noise ${prStr(noiseKey)}`,
              path: nodePath,
              expected: [':perlin', ':fbm', ':ridged', ':worley'],
            });
          }
        }
        const freq = positiveNum(asNum(mapGet(val, makeKey('freq')), 'displace :freq'), 'freq', nodePath);
        const amp = positiveNum(asNum(mapGet(val, makeKey('amp')), 'displace :amp'), 'amp', nodePath, true);
        const octaves = Math.max(1, Math.min(6, Math.round(asNum(mapGet(val, makeKey('octaves')), 'displace :octaves'))));
        const seed = Math.round(asNum(mapGet(val, makeKey('seed')), 'displace :seed'));
        const child = this.compileNode(mapGet(val, makeKey('child')), inheritedMat, nodePath);
        return this.addNode(
          SdfOp.DISPLACE,
          child,
          -1,
          [nKind, freq, amp, octaves, seed],
          inheritedMat,
          padAabb(this.bounds[child], amp * 1.2),
          nodePath,
        );
      }

      case 'paint': {
        const matVal = mapGet(val, makeKey('material'), NIL);
        if (matVal.tag !== 'map') {
          throw new SclError({ code: 'err/type', phase: 'validate', message: 'paint requires a material map', path: nodePath });
        }
        const mat = parseMaterial(matVal, [...nodePath, ':material']);
        const matId = this.addMaterial(mat);
        return this.compileNode(mapGet(val, makeKey('child')), matId, nodePath);
      }

      default:
        throw new SclError({
          code: 'err/unknown-key',
          phase: 'validate',
          message: `Unknown SDF node type :sdf/${kind}`,
          path: nodePath,
        });
    }
  }

  private combineNodes(opCode: SdfOpCode, nodes: readonly number[], k: number, path: string[]): number {
    let cur = nodes[0];
    for (let i = 1; i < nodes.length; i++) {
      const next = nodes[i];
      let box: Aabb;
      if (opCode === SdfOp.UNION || opCode === SdfOp.SMOOTH_UNION) {
        box = mergeAabb(this.bounds[cur], this.bounds[next], opCode === SdfOp.SMOOTH_UNION ? k * 0.5 : 0);
      } else if (opCode === SdfOp.SUBTRACT || opCode === SdfOp.SMOOTH_SUBTRACT) {
        box = padAabb(this.bounds[cur], opCode === SdfOp.SMOOTH_SUBTRACT ? k * 0.25 : 0);
      } else {
        // Intersect
        const a = this.bounds[cur];
        const b = this.bounds[next];
        box = [
          Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]),
          Math.min(a[3], b[3]), Math.min(a[4], b[4]), Math.min(a[5], b[5]),
        ];
        if (box[0] > box[3] || box[1] > box[4] || box[2] > box[5]) {
          box = mergeAabb(a, b); // fallback non-degenerate bounds
        }
      }
      const p = k > 0 ? [k] : [];
      cur = this.addNode(opCode, cur, next, p, 0, box, path);
    }
    return cur;
  }

  finish(root: number): CompiledSdf {
    const rb = this.bounds[root];
    const spanX = rb[3] - rb[0];
    const spanY = rb[4] - rb[1];
    const spanZ = rb[5] - rb[2];
    const maxSpan = Math.max(spanX, spanY, spanZ);
    if (maxSpan > this.limits.maxExtent) {
      throw new SclError({
        code: 'err/bounds-exceeded',
        phase: 'validate',
        message: `Form bounding extent (${maxSpan.toFixed(2)} m) exceeds maximum (${this.limits.maxExtent} m)`,
      });
    }

    const n = this.op.length;
    const flatBounds = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const b = this.bounds[i];
      flatBounds[i * 6 + 0] = b[0];
      flatBounds[i * 6 + 1] = b[1];
      flatBounds[i * 6 + 2] = b[2];
      flatBounds[i * 6 + 3] = b[3];
      flatBounds[i * 6 + 4] = b[4];
      flatBounds[i * 6 + 5] = b[5];
    }

    return {
      root,
      nodeCount: n,
      op: Int32Array.from(this.op),
      childA: Int32Array.from(this.childA),
      childB: Int32Array.from(this.childB),
      paramOffset: Int32Array.from(this.paramOffset),
      matIdx: Int32Array.from(this.matIdx),
      bounds: flatBounds,
      params: Float32Array.from(this.params),
      materials: this.materials,
    };
  }
}

export function compileForm(val: Val, limits: Partial<SdfLimits> = {}): CompiledSdf {
  const merged: SdfLimits = { ...DEFAULT_SDF_LIMITS, ...limits };
  const builder = new CompilerBuilder(merged);
  const root = builder.compileNode(val, 0, ['form']);
  return builder.finish(root);
}

/**
 * Splits a Form DSL tree across top-level hard `union` boundaries (pushing down
 * enclosing `at`, `rot`, `scale`, `mirror`, and `paint` wrappers) so distinct
 * sub-parts mesh at their own tight AABB resolution and get crisp color-tinted
 * comic ink outlines where parts meet — while `smooth-union`, `subtract`, and
 * deformer subtrees remain continuous single SDF meshes.
 */
function splitHardUnionForms(val: Val, wrappers: readonly ((child: Val) => Val)[]): Val[] {
  if (val.tag === 'vec' || val.tag === 'list') {
    const out: Val[] = [];
    for (const item of val.items) {
      out.push(...splitHardUnionForms(item, wrappers));
    }
    return out;
  }
  if (val.tag !== 'map') {
    return [applyWrappers(val, wrappers)];
  }
  const typeVal = mapGet(val, makeKey('type'), NIL);
  if (typeVal.tag !== 'key' || typeVal.ns !== 'sdf') {
    return [applyWrappers(val, wrappers)];
  }
  const kind = typeVal.name;

  if (kind === 'union') {
    const childrenVal = mapGet(val, makeKey('children'), NIL);
    if (childrenVal.tag === 'vec') {
      const out: Val[] = [];
      for (const child of childrenVal.items) {
        out.push(...splitHardUnionForms(child, wrappers));
      }
      return out;
    }
  }

  // Push linear/rigid/paint wrappers down into hard-unioned children so eyes,
  // limbs, and mirrored sub-parts separate cleanly into crisp outlined parts.
  if (kind === 'at' || kind === 'rot' || kind === 'scale' || kind === 'paint') {
    const child = mapGet(val, makeKey('child'), NIL);
    const wrap = (c: Val): Val => ({
      tag: 'map',
      entries: val.entries.map(([k, v]) => (k.tag === 'key' && k.name === 'child' && k.ns === null ? [k, c] as const : [k, v] as const)),
    });
    return splitHardUnionForms(child, [...wrappers, wrap]);
  }

  if (kind === 'mirror') {
    const child = mapGet(val, makeKey('child'), NIL);
    const wrap = (c: Val): Val => ({
      tag: 'map',
      entries: val.entries.map(([k, v]) => (k.tag === 'key' && k.name === 'child' && k.ns === null ? [k, c] as const : [k, v] as const)),
    });
    return splitHardUnionForms(child, [...wrappers, wrap]);
  }

  return [applyWrappers(val, wrappers)];
}

function applyWrappers(leaf: Val, wrappers: readonly ((child: Val) => Val)[]): Val {
  let cur = leaf;
  for (let i = wrappers.length - 1; i >= 0; i--) {
    cur = wrappers[i](cur);
  }
  return cur;
}

export function compileFormParts(val: Val, limits: Partial<SdfLimits> = {}): CompiledSdf[] {
  const merged: SdfLimits = { ...DEFAULT_SDF_LIMITS, ...limits };
  const subForms = splitHardUnionForms(val, []);
  if (subForms.length <= 1) {
    return [compileForm(val, merged)];
  }
  const compiled: CompiledSdf[] = [];
  let totalNodes = 0;
  for (const sub of subForms) {
    const part = compileForm(sub, merged);
    totalNodes += part.nodeCount;
    if (totalNodes > merged.maxNodes * 2) {
      throw new SclError({
        code: 'err/form-too-complex',
        phase: 'validate',
        message: `Combined form parts exceeded maximum node budget (${merged.maxNodes * 2} ops)`,
      });
    }
    compiled.push(part);
  }
  return compiled;
}
