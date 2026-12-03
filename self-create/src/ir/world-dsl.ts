import {
  NIL,
  SclError,
  asNum,
  asVec3,
  fullName,
  makeFloat,
  makeKey,
  makeMap,
  makeVec,
  makeVec3,
  mapGet,
  mapHas,
  prStr,
  valTypeName,
} from '../lang/index.ts';
import type { EvalContext, MapEntry, MapVal, SclRuntime, Span, Val } from '../lang/index.ts';
import {
  compileFormParts,
  deriveInkColor,
  deriveShadeColor,
} from './sdf-compiler.ts';
import type { CompiledSdf, SdfLimits } from './sdf-compiler.ts';

export type Vec3Tuple = readonly [number, number, number];

export interface WorldBlockStyle {
  readonly color: Vec3Tuple;
  readonly shade: Vec3Tuple;
  readonly ink: Vec3Tuple;
  readonly emissive: Vec3Tuple;
  readonly rim: number;
  readonly metallic: number;
  readonly outline: number; // 0 = no outline, 1 = standard world outline scale
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

export interface WorldCollider {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly blocksProj: boolean;
  readonly tag: string | null;
}

export type CompiledWorldBlock =
  | {
      readonly kind: 'box';
      readonly pos: Vec3Tuple; // world center
      readonly rot: Vec3Tuple; // radians XYZ
      readonly size: Vec3Tuple;
      readonly style: WorldBlockStyle;
      readonly shadowPlane: boolean;
    }
  | {
      readonly kind: 'cyl';
      readonly pos: Vec3Tuple; // world center
      readonly rot: Vec3Tuple; // radians XYZ
      readonly radiusBottom: number;
      readonly radiusTop: number;
      readonly height: number;
      readonly sides: number;
      readonly style: WorldBlockStyle;
      readonly shadowPlane: boolean;
    }
  | {
      readonly kind: 'sphere';
      readonly pos: Vec3Tuple; // world center
      readonly rot: Vec3Tuple; // radians XYZ
      readonly radius: number;
      readonly scale: Vec3Tuple;
      readonly style: WorldBlockStyle;
    }
  | {
      readonly kind: 'sign';
      readonly pos: Vec3Tuple; // world center
      readonly rot: Vec3Tuple; // radians XYZ
      readonly size: Vec3Tuple;
      readonly text: string;
      readonly sub: string;
      readonly bg: Vec3Tuple;
      readonly fg: Vec3Tuple;
      readonly ink: Vec3Tuple;
      readonly border: Vec3Tuple | null;
      readonly outline: number;
      readonly doubleSided: boolean;
      readonly castShadow: boolean;
    }
  | {
      readonly kind: 'form';
      readonly pos: Vec3Tuple;
      readonly rot: Vec3Tuple;
      readonly scale: number;
      readonly resolution: number;
      readonly sdfParts: readonly CompiledSdf[];
      readonly outline: number;
      readonly castShadow: boolean;
    };

export interface CompiledWorldSpawn {
  readonly at: Vec3Tuple;
  readonly yawDeg: number;
}

export interface CompiledWorld {
  readonly id: string;
  readonly name: string;
  readonly sky: Vec3Tuple;
  readonly shadowColor: Vec3Tuple;
  readonly shadowOpacity: number;
  readonly outlineScale: number;
  /** Playable half-extents [minX, maxX, minZ, maxZ]. */
  readonly bounds: readonly [number, number, number, number];
  /** Optional circular playable boundary radius (overrides rectangular bounds when set). */
  readonly radius: number | null;
  readonly spawns: {
    readonly p1: CompiledWorldSpawn;
    readonly p2: CompiledWorldSpawn;
    readonly ai1: CompiledWorldSpawn;
    readonly ai2: CompiledWorldSpawn;
    readonly preview1: CompiledWorldSpawn;
    readonly preview2: CompiledWorldSpawn;
    readonly previewSolo: CompiledWorldSpawn;
  };
  readonly blocks: readonly CompiledWorldBlock[];
  readonly colliders: readonly WorldCollider[];
}

export interface WorldDslHooks {
  readonly registerWorld: (world: CompiledWorld) => void;
  readonly sdfLimits?: Partial<SdfLimits>;
}

const MAX_WORLD_BLOCKS = 1400;
const MAX_WORLD_FORMS = 32;
const DEG2RAD = Math.PI / 180;

const DEFAULT_COLOR: Vec3Tuple = [0.96, 0.92, 0.84];

interface InheritedMat {
  color?: Vec3Tuple;
  shade?: Vec3Tuple;
  ink?: Vec3Tuple;
  emissive?: Vec3Tuple;
  emissiveStrength?: number;
  rim?: number;
  metallic?: number;
  outline?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

interface Xform {
  readonly px: number;
  readonly py: number;
  readonly pz: number;
  // 3x3 column-major-ish rotation matrix stored row-major [r00..r22]
  readonly m: readonly [
    number, number, number,
    number, number, number,
    number, number, number,
  ];
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
}

const IDENTITY_XFORM: Xform = {
  px: 0, py: 0, pz: 0,
  m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  rx: 0, ry: 0, rz: 0,
};

function eulerXYZToMat(rx: number, ry: number, rz: number): Xform['m'] {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // Matches Three.js Euler('XYZ')
  const ae = cx * cz, af = cx * sz, be = sx * cz, bf = sx * sz;
  return [
    cy * cz, -cy * sz, sy,
    af + be * sy, ae - bf * sy, -sx * cy,
    bf - ae * sy, be + af * sy, cx * cy,
  ];
}

function mulMat3(a: Xform['m'], b: Xform['m']): Xform['m'] {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

function mat3ToEulerXYZ(m: Xform['m']): Vec3Tuple {
  const m11 = m[0], m12 = m[1], m13 = m[2];
  const m22 = m[4], m23 = m[5];
  const m32 = m[7], m33 = m[8];
  const clamped = Math.max(-1, Math.min(1, m13));
  const ry = Math.asin(clamped);
  let rx = 0;
  let rz = 0;
  if (Math.abs(m13) < 0.9999999) {
    rx = Math.atan2(-m23, m33);
    rz = Math.atan2(-m12, m11);
  } else {
    rx = Math.atan2(m32, m22);
    rz = 0;
  }
  return [rx, ry, rz];
}

function applyXformPoint(xf: Xform, x: number, y: number, z: number): Vec3Tuple {
  const m = xf.m;
  return [
    xf.px + m[0] * x + m[1] * y + m[2] * z,
    xf.py + m[3] * x + m[4] * y + m[5] * z,
    xf.pz + m[6] * x + m[7] * y + m[8] * z,
  ];
}

function composeXform(parent: Xform, tx: number, ty: number, tz: number, rx: number, ry: number, rz: number): Xform {
  const [px, py, pz] = applyXformPoint(parent, tx, ty, tz);
  if (rx === 0 && ry === 0 && rz === 0) {
    return { px, py, pz, m: parent.m, rx: parent.rx, ry: parent.ry, rz: parent.rz };
  }
  const localM = eulerXYZToMat(rx, ry, rz);
  const m = mulMat3(parent.m, localM);
  const [erx, ery, erz] = mat3ToEulerXYZ(m);
  return { px, py, pz, m, rx: erx, ry: ery, rz: erz };
}

function optBool(m: MapVal, key: string, fallback: boolean): boolean {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const v = mapGet(m, k);
  return !(v.tag === 'nil' || (v.tag === 'bool' && !v.value));
}

function optNumVal(m: MapVal, key: string, fallback: number, who: string, span?: Span): number {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  return asNum(mapGet(m, k), `${who} :${key}`, span);
}

function optStrVal(m: MapVal, key: string, fallback: string): string {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const v = mapGet(m, k);
  return v.tag === 'str' ? v.value : fallback;
}

function optVec3Val(m: MapVal, key: string, fallback: Vec3Tuple, who: string, span?: Span): Vec3Tuple {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const [x, y, z] = asVec3(mapGet(m, k), `${who} :${key}`, span);
  return [x, y, z];
}

function optOutlineVal(m: MapVal, inherited: number | undefined, who: string, span?: Span): number {
  const k = makeKey('outline');
  if (!mapHas(m, k)) return inherited ?? 1.0;
  const v = mapGet(m, k);
  if (v.tag === 'bool') return v.value ? 1.0 : 0.0;
  if (v.tag === 'nil') return 0.0;
  return Math.max(0, Math.min(3, asNum(v, `${who} :outline`, span)));
}

function mergeMat(base: InheritedMat, m: MapVal, who: string, span?: Span): InheritedMat {
  const next: InheritedMat = { ...base };
  if (mapHas(m, makeKey('color'))) next.color = asVec3(mapGet(m, makeKey('color')), `${who} :color`, span);
  if (mapHas(m, makeKey('shade'))) next.shade = asVec3(mapGet(m, makeKey('shade')), `${who} :shade`, span);
  if (mapHas(m, makeKey('ink'))) next.ink = asVec3(mapGet(m, makeKey('ink')), `${who} :ink`, span);
  if (mapHas(m, makeKey('emissive'))) next.emissive = asVec3(mapGet(m, makeKey('emissive')), `${who} :emissive`, span);
  if (mapHas(m, makeKey('emissive-strength'))) {
    next.emissiveStrength = asNum(mapGet(m, makeKey('emissive-strength')), `${who} :emissive-strength`, span);
  }
  if (mapHas(m, makeKey('rim'))) next.rim = asNum(mapGet(m, makeKey('rim')), `${who} :rim`, span);
  if (mapHas(m, makeKey('metallic'))) next.metallic = asNum(mapGet(m, makeKey('metallic')), `${who} :metallic`, span);
  if (mapHas(m, makeKey('outline'))) next.outline = optOutlineVal(m, base.outline, who, span);
  if (mapHas(m, makeKey('cast-shadow'))) next.castShadow = optBool(m, 'cast-shadow', true);
  if (mapHas(m, makeKey('receive-shadow'))) next.receiveShadow = optBool(m, 'receive-shadow', true);
  return next;
}

function finalizeStyle(opts: MapVal, inherited: InheritedMat, who: string, span?: Span): WorldBlockStyle {
  let merged = inherited;
  if (mapHas(opts, makeKey('mat'))) {
    const mv = mapGet(opts, makeKey('mat'));
    if (mv.tag === 'map') merged = mergeMat(merged, mv, who, span);
  }
  merged = mergeMat(merged, opts, who, span);

  const color = merged.color ?? DEFAULT_COLOR;
  const shade = merged.shade ?? deriveShadeColor(color);
  const ink = merged.ink ?? deriveInkColor(color);
  const emRaw = merged.emissive ?? [0, 0, 0];
  const emStr = merged.emissiveStrength ?? (merged.emissive ? 1.0 : 0.0);
  const emissive: Vec3Tuple = [emRaw[0] * emStr, emRaw[1] * emStr, emRaw[2] * emStr];
  return {
    color,
    shade,
    ink,
    emissive,
    rim: merged.rim ?? 0.14,
    metallic: merged.metallic ?? 0.0,
    outline: merged.outline ?? 1.0,
    castShadow: merged.castShadow ?? true,
    receiveShadow: merged.receiveShadow ?? true,
  };
}

function rotatedBoxAabb(
  xf: Xform,
  hx: number,
  hy: number,
  hz: number,
  blocksProj: boolean,
  tag: string | null,
): WorldCollider {
  const m = xf.m;
  const ex = Math.abs(m[0]) * hx + Math.abs(m[1]) * hy + Math.abs(m[2]) * hz;
  const ey = Math.abs(m[3]) * hx + Math.abs(m[4]) * hy + Math.abs(m[5]) * hz;
  const ez = Math.abs(m[6]) * hx + Math.abs(m[7]) * hy + Math.abs(m[8]) * hz;
  return {
    minX: xf.px - ex,
    minY: xf.py - ey,
    minZ: xf.pz - ez,
    maxX: xf.px + ex,
    maxY: xf.py + ey,
    maxZ: xf.pz + ez,
    blocksProj,
    tag,
  };
}

function localOffsetFromOpts(opts: MapVal, height: number, who: string, span?: Span): Vec3Tuple {
  if (mapHas(opts, makeKey('base'))) {
    const [bx, by, bz] = asVec3(mapGet(opts, makeKey('base')), `${who} :base`, span);
    return [bx, by + height * 0.5, bz];
  }
  if (mapHas(opts, makeKey('at'))) {
    const [ax, ay, az] = asVec3(mapGet(opts, makeKey('at')), `${who} :at`, span);
    return [ax, ay, az];
  }
  return [0, height * 0.5, 0];
}

function localRotRad(opts: MapVal, who: string, span?: Span): Vec3Tuple {
  if (!mapHas(opts, makeKey('rot'))) return [0, 0, 0];
  const [dx, dy, dz] = asVec3(mapGet(opts, makeKey('rot')), `${who} :rot`, span);
  return [dx * DEG2RAD, dy * DEG2RAD, dz * DEG2RAD];
}

export function compileWorldNodes(
  raw: Val,
  sdfLimits?: Partial<SdfLimits>,
  span?: Span,
): { blocks: CompiledWorldBlock[]; colliders: WorldCollider[] } {
  const blocks: CompiledWorldBlock[] = [];
  const colliders: WorldCollider[] = [];
  let formCount = 0;

  const ensureLimit = () => {
    if (blocks.length >= MAX_WORLD_BLOCKS) {
      throw new SclError({
        code: 'err/domain',
        phase: 'validate',
        message: `World exceeded max block limit (${MAX_WORLD_BLOCKS})`,
        span,
      });
    }
  };

  const visit = (node: Val, xf: Xform, mat: InheritedMat, depth: number) => {
    if (depth > 48) {
      throw new SclError({ code: 'err/domain', phase: 'validate', message: 'World group nesting too deep', span });
    }
    if (node.tag === 'nil') return;
    if (node.tag === 'vec' || node.tag === 'list') {
      for (const el of node.items) visit(el, xf, mat, depth + 1);
      return;
    }
    if (node.tag !== 'map') {
      throw new SclError({
        code: 'err/type',
        phase: 'validate',
        message: `World block expected map or collection, got ${valTypeName(node)} (${prStr(node)})`,
        span,
      });
    }

    const typeVal = mapGet(node, makeKey('type'), NIL);
    if (typeVal.tag !== 'key') {
      throw new SclError({
        code: 'err/invalid-form',
        phase: 'validate',
        message: `World block missing :type keyword: ${prStr(node)}`,
        span,
      });
    }
    const kind = fullName(typeVal);

    // Interoperate seamlessly with Form DSL (paint ...), (at ...), (rot ...) wrappers!
    if (kind === 'sdf/paint') {
      const mVal = mapGet(node, makeKey('material'), NIL);
      const nextMat = mVal.tag === 'map' ? mergeMat(mat, mVal, 'paint', span) : mat;
      visit(mapGet(node, makeKey('child'), NIL), xf, nextMat, depth + 1);
      return;
    }
    if (kind === 'sdf/translate') {
      const [dx, dy, dz] = optVec3Val(node, 'offset', [0, 0, 0], 'at', span);
      visit(mapGet(node, makeKey('child'), NIL), composeXform(xf, dx, dy, dz, 0, 0, 0), mat, depth + 1);
      return;
    }
    if (kind === 'sdf/rotate') {
      const [rx, ry, rz] = optVec3Val(node, 'deg', [0, 0, 0], 'rot', span);
      visit(
        mapGet(node, makeKey('child'), NIL),
        composeXform(xf, 0, 0, 0, rx * DEG2RAD, ry * DEG2RAD, rz * DEG2RAD),
        mat,
        depth + 1,
      );
      return;
    }

    if (kind === 'world/group') {
      const opts = mapGet(node, makeKey('opts'), NIL);
      let nextXf = xf;
      let nextMat = mat;
      if (opts.tag === 'map') {
        const [tx, ty, tz] = optVec3Val(opts, 'at', [0, 0, 0], 'wgroup', span);
        const [rx, ry, rz] = localRotRad(opts, 'wgroup', span);
        nextXf = composeXform(xf, tx, ty, tz, rx, ry, rz);
        if (mapHas(opts, makeKey('mat'))) {
          const mv = mapGet(opts, makeKey('mat'));
          if (mv.tag === 'map') nextMat = mergeMat(nextMat, mv, 'wgroup', span);
        }
        nextMat = mergeMat(nextMat, opts, 'wgroup', span);
      }
      visit(mapGet(node, makeKey('children'), NIL), nextXf, nextMat, depth + 1);
      return;
    }

    if (kind === 'world/box') {
      ensureLimit();
      const [sx, sy, sz] = optVec3Val(node, 'size', [1, 1, 1], 'wbox', span);
      if (sx <= 0 || sy <= 0 || sz <= 0) {
        throw new SclError({ code: 'err/domain', phase: 'validate', message: 'wbox dimensions must be > 0', span });
      }
      const optsVal = mapGet(node, makeKey('opts'), NIL);
      const opts = optsVal.tag === 'map' ? optsVal : makeMap([]);
      const [lx, ly, lz] = localOffsetFromOpts(opts, sy, 'wbox', span);
      const [rx, ry, rz] = localRotRad(opts, 'wbox', span);
      const bxf = composeXform(xf, lx, ly, lz, rx, ry, rz);
      const style = finalizeStyle(opts, mat, 'wbox', span);
      const shadowPlane = optBool(opts, 'shadow-plane', false);

      blocks.push({
        kind: 'box',
        pos: [bxf.px, bxf.py, bxf.pz],
        rot: [bxf.rx, bxf.ry, bxf.rz],
        size: [sx, sy, sz],
        style,
        shadowPlane,
      });

      if (optBool(opts, 'solid', false)) {
        const defaultBlocksProj = sy > 0.36;
        const blocksProj = optBool(opts, 'blocks-proj', defaultBlocksProj);
        const tagV = mapGet(opts, makeKey('tag'), NIL);
        const tag = tagV.tag === 'key' ? fullName(tagV) : null;
        colliders.push(rotatedBoxAabb(bxf, sx * 0.5, sy * 0.5, sz * 0.5, blocksProj, tag));
      }
      return;
    }

    if (kind === 'world/cyl') {
      ensureLimit();
      const optsVal = mapGet(node, makeKey('opts'), NIL);
      const opts = optsVal.tag === 'map' ? optsVal : makeMap([]);
      const r = optNumVal(opts, 'r', 0.5, 'wcyl', span);
      const rt = optNumVal(opts, 'rt', r, 'wcyl', span);
      const h = optNumVal(opts, 'h', 1.0, 'wcyl', span);
      const sides = Math.max(6, Math.min(64, Math.round(optNumVal(opts, 'sides', 16, 'wcyl', span))));
      if (r < 0 || rt < 0 || (r === 0 && rt === 0) || h <= 0) {
        throw new SclError({ code: 'err/domain', phase: 'validate', message: 'wcyl radius/height must be positive', span });
      }
      const [lx, ly, lz] = localOffsetFromOpts(opts, h, 'wcyl', span);
      const [rx, ry, rz] = localRotRad(opts, 'wcyl', span);
      const bxf = composeXform(xf, lx, ly, lz, rx, ry, rz);
      const style = finalizeStyle(opts, mat, 'wcyl', span);
      const shadowPlane = optBool(opts, 'shadow-plane', false);

      blocks.push({
        kind: 'cyl',
        pos: [bxf.px, bxf.py, bxf.pz],
        rot: [bxf.rx, bxf.ry, bxf.rz],
        radiusBottom: r,
        radiusTop: rt,
        height: h,
        sides,
        style,
        shadowPlane,
      });

      if (optBool(opts, 'solid', false)) {
        const mr = Math.max(r, rt);
        const blocksProj = optBool(opts, 'blocks-proj', h > 0.36);
        const tagV = mapGet(opts, makeKey('tag'), NIL);
        const tag = tagV.tag === 'key' ? fullName(tagV) : null;
        colliders.push(rotatedBoxAabb(bxf, mr, h * 0.5, mr, blocksProj, tag));
      }
      return;
    }

    if (kind === 'world/sphere') {
      ensureLimit();
      const optsVal = mapGet(node, makeKey('opts'), NIL);
      const opts = optsVal.tag === 'map' ? optsVal : makeMap([]);
      const r = optNumVal(opts, 'r', 0.5, 'wsphere', span);
      const scale = optVec3Val(opts, 'scale', [1, 1, 1], 'wsphere', span);
      if (r <= 0) {
        throw new SclError({ code: 'err/domain', phase: 'validate', message: 'wsphere :r must be > 0', span });
      }
      const [lx, ly, lz] = localOffsetFromOpts(opts, r * 2 * scale[1], 'wsphere', span);
      const [rx, ry, rz] = localRotRad(opts, 'wsphere', span);
      const bxf = composeXform(xf, lx, ly, lz, rx, ry, rz);
      const style = finalizeStyle(opts, mat, 'wsphere', span);

      blocks.push({
        kind: 'sphere',
        pos: [bxf.px, bxf.py, bxf.pz],
        rot: [bxf.rx, bxf.ry, bxf.rz],
        radius: r,
        scale,
        style,
      });

      if (optBool(opts, 'solid', false)) {
        const blocksProj = optBool(opts, 'blocks-proj', r * scale[1] > 0.25);
        colliders.push(rotatedBoxAabb(bxf, r * scale[0], r * scale[1], r * scale[2], blocksProj, null));
      }
      return;
    }

    if (kind === 'world/sign') {
      ensureLimit();
      const optsVal = mapGet(node, makeKey('opts'), NIL);
      const opts = optsVal.tag === 'map' ? optsVal : makeMap([]);
      const [sx, sy, sz] = optVec3Val(opts, 'size', [3.2, 1.4, 0.2], 'wsign', span);
      const [lx, ly, lz] = localOffsetFromOpts(opts, sy, 'wsign', span);
      const [rx, ry, rz] = localRotRad(opts, 'wsign', span);
      const bxf = composeXform(xf, lx, ly, lz, rx, ry, rz);
      const bg = optVec3Val(opts, 'bg', [0.16, 0.18, 0.22], 'wsign', span);
      const fg = optVec3Val(opts, 'fg', [0.98, 0.96, 0.92], 'wsign', span);
      const ink = mapHas(opts, makeKey('ink'))
        ? optVec3Val(opts, 'ink', [0.08, 0.09, 0.12], 'wsign', span)
        : deriveInkColor(bg);
      const border = mapHas(opts, makeKey('border'))
        ? optVec3Val(opts, 'border', fg, 'wsign', span)
        : null;

      blocks.push({
        kind: 'sign',
        pos: [bxf.px, bxf.py, bxf.pz],
        rot: [bxf.rx, bxf.ry, bxf.rz],
        size: [sx, sy, sz],
        text: optStrVal(opts, 'text', 'MARKET'),
        sub: optStrVal(opts, 'sub', ''),
        bg,
        fg,
        ink,
        border,
        outline: optOutlineVal(opts, mat.outline, 'wsign', span),
        doubleSided: optBool(opts, 'double-sided', false),
        castShadow: optBool(opts, 'cast-shadow', true),
      });

      if (optBool(opts, 'solid', false)) {
        colliders.push(rotatedBoxAabb(bxf, sx * 0.5, sy * 0.5, sz * 0.5, true, 'sign'));
      }
      return;
    }

    if (kind === 'world/form') {
      ensureLimit();
      if (++formCount > MAX_WORLD_FORMS) {
        throw new SclError({
          code: 'err/domain',
          phase: 'validate',
          message: `World exceeded max SDF wform count (${MAX_WORLD_FORMS})`,
          span,
        });
      }
      const formVal = mapGet(node, makeKey('form'), NIL);
      const optsVal = mapGet(node, makeKey('opts'), NIL);
      const opts = optsVal.tag === 'map' ? optsVal : makeMap([]);
      const scale = Math.max(0.1, Math.min(8, optNumVal(opts, 'scale', 1.0, 'wform', span)));
      const resolution = Math.max(12, Math.min(48, Math.round(optNumVal(opts, 'res', 24, 'wform', span))));
      const [lx, ly, lz] = optVec3Val(opts, 'at', [0, 0, 0], 'wform', span);
      const [rx, ry, rz] = localRotRad(opts, 'wform', span);
      const bxf = composeXform(xf, lx, ly, lz, rx, ry, rz);
      const sdfParts = compileFormParts(formVal, sdfLimits);

      blocks.push({
        kind: 'form',
        pos: [bxf.px, bxf.py, bxf.pz],
        rot: [bxf.rx, bxf.ry, bxf.rz],
        scale,
        resolution,
        sdfParts,
        outline: optOutlineVal(opts, mat.outline, 'wform', span),
        castShadow: optBool(opts, 'cast-shadow', true),
      });

      if (optBool(opts, 'solid', false)) {
        const [cx, cy, cz] = optVec3Val(opts, 'collider', [1.2 * scale, 1.4 * scale, 1.2 * scale], 'wform', span);
        const cxf = composeXform(bxf, 0, cy * 0.5, 0, 0, 0, 0);
        colliders.push(rotatedBoxAabb(cxf, cx * 0.5, cy * 0.5, cz * 0.5, optBool(opts, 'blocks-proj', true), 'form'));
      }
      return;
    }

    throw new SclError({
      code: 'err/invalid-form',
      phase: 'validate',
      message: `Unknown world block type :${kind}`,
      span,
    });
  };

  visit(raw, IDENTITY_XFORM, {}, 0);
  return { blocks, colliders };
}

function readSpawn(spawnsMap: MapVal | null, key: string, fallback: CompiledWorldSpawn, span?: Span): CompiledWorldSpawn {
  if (!spawnsMap || !mapHas(spawnsMap, makeKey(key))) return fallback;
  const v = mapGet(spawnsMap, makeKey(key));
  if (v.tag !== 'map') return fallback;
  const at = optVec3Val(v, 'at', fallback.at, `spawns :${key}`, span);
  const yawDeg = optNumVal(v, 'yaw', fallback.yawDeg, `spawns :${key}`, span);
  return { at, yawDeg };
}

export function compileWorld(id: string, opts: MapVal, sdfLimits?: Partial<SdfLimits>, span?: Span): CompiledWorld {
  const name = optStrVal(opts, 'name', id);
  const sky = optVec3Val(opts, 'sky', [0.94, 0.91, 0.85], 'defworld', span);
  const shadowColor = optVec3Val(opts, 'shadow-color', [0.28, 0.25, 0.24], 'defworld', span);
  const shadowOpacity = Math.max(0, Math.min(0.65, optNumVal(opts, 'shadow-opacity', 0.20, 'defworld', span)));
  const outlineScale = Math.max(0, Math.min(2.0, optNumVal(opts, 'outline-scale', 0.62, 'defworld', span)));

  let bounds: readonly [number, number, number, number] = [-15, 15, -14, 12];
  if (mapHas(opts, makeKey('bounds'))) {
    const bv = mapGet(opts, makeKey('bounds'));
    if (bv.tag === 'vec' && bv.items.length === 2) {
      const hx = Math.max(4, asNum(bv.items[0], 'defworld :bounds[0]', span));
      const hz = Math.max(4, asNum(bv.items[1], 'defworld :bounds[1]', span));
      bounds = [-hx, hx, -hz, hz];
    } else if (bv.tag === 'vec' && bv.items.length === 4) {
      const minX = asNum(bv.items[0], 'defworld :bounds[0]', span);
      const maxX = asNum(bv.items[1], 'defworld :bounds[1]', span);
      const minZ = asNum(bv.items[2], 'defworld :bounds[2]', span);
      const maxZ = asNum(bv.items[3], 'defworld :bounds[3]', span);
      if (maxX <= minX + 2 || maxZ <= minZ + 2) {
        throw new SclError({ code: 'err/domain', phase: 'validate', message: 'defworld :bounds max must exceed min', span });
      }
      bounds = [minX, maxX, minZ, maxZ];
    } else {
      throw new SclError({
        code: 'err/type',
        phase: 'validate',
        message: 'defworld :bounds expects [hx hz] or [minX maxX minZ maxZ]',
        span,
      });
    }
  }

  let radius: number | null = null;
  if (mapHas(opts, makeKey('radius'))) {
    const rv = asNum(mapGet(opts, makeKey('radius')), 'defworld :radius', span);
    if (rv < 3) {
      throw new SclError({ code: 'err/domain', phase: 'validate', message: 'defworld :radius must be >= 3', span });
    }
    radius = rv;
    if (!mapHas(opts, makeKey('bounds'))) {
      bounds = [-rv, rv, -rv, rv];
    }
  }

  const spVal = mapGet(opts, makeKey('spawns'), NIL);
  const spMap = spVal.tag === 'map' ? spVal : null;
  const spawns = {
    p1: readSpawn(spMap, 'p1', { at: [0, 0, 6.2], yawDeg: 180 }, span),
    p2: readSpawn(spMap, 'p2', { at: [0, 0.16, -0.6], yawDeg: 0 }, span),
    ai1: readSpawn(spMap, 'ai1', { at: [-4.4, 0.16, 0.2], yawDeg: 90 }, span),
    ai2: readSpawn(spMap, 'ai2', { at: [4.4, 0.16, 0.2], yawDeg: -90 }, span),
    preview1: readSpawn(spMap, 'preview1', { at: [-2.55, 0.16, 0.4], yawDeg: 28 }, span),
    preview2: readSpawn(spMap, 'preview2', { at: [2.55, 0.16, 0.4], yawDeg: -28 }, span),
    previewSolo: readSpawn(spMap, 'preview-solo', { at: [0, 0.16, 0.4], yawDeg: 20 }, span),
  };

  const rawBlocks = mapGet(opts, makeKey('blocks'), makeVec([]));
  const { blocks, colliders } = compileWorldNodes(rawBlocks, sdfLimits, span);

  return {
    id,
    name,
    sky,
    shadowColor,
    shadowOpacity,
    outlineScale,
    bounds,
    radius,
    spawns,
    blocks,
    colliders,
  };
}

function taggedWorld(typeName: string, extra: readonly MapEntry[], ctx: EvalContext, span?: Span): MapVal {
  ctx.budget.alloc(extra.length * 2 + 3, span);
  return makeMap([[makeKey('type'), makeKey(typeName, 'world')], ...extra]);
}

/**
 * Installs the pure SCL World DSL (`wbox`, `wcyl`, `wsphere`, `wsign`, `wform`, `wgroup`, `defworld`)
 * so players and AI agents can author entire cel-shaded 3D worlds, buildings, props,
 * signage, and jumpable platforms in the same Lisp language as fighters.
 */
export function installWorldDsl(runtime: SclRuntime, hooks: WorldDslHooks): void {
  const reg = (name: string, doc: string, fn: (args: readonly Val[], ctx: EvalContext, span?: Span) => Val) => {
    runtime.registerBuiltin('core', name, fn, doc);
  };

  reg(
    'wbox',
    '(wbox [sx sy sz] {:base [x y z] :at [x y z] :rot [rx ry rz] :color ... :solid true}) — Architectural cel-shaded box.',
    (args, ctx, span) => {
      if (args.length < 1 || args.length > 2) {
        throw new SclError({ code: 'err/arity', message: `wbox expected 1..2 args, got ${args.length}`, span });
      }
      const [sx, sy, sz] = asVec3(args[0], 'wbox size', span);
      const opts = args[1] ?? makeMap([]);
      if (opts.tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `wbox opts must be a map, got ${valTypeName(opts)}`, span });
      }
      return taggedWorld('box', [[makeKey('size'), makeVec3(sx, sy, sz)], [makeKey('opts'), opts]], ctx, span);
    },
  );

  reg(
    'wcyl',
    '(wcyl {:r 0.5 :rt 0.5 :h 1.0 :sides 16 :base [x y z] :color ... :solid false}) — Cel-shaded cylinder/post.',
    (args, ctx, span) => {
      if (args.length !== 1 || args[0].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: 'wcyl expects an options map {:r :h ...}', span });
      }
      return taggedWorld('cyl', [[makeKey('opts'), args[0]]], ctx, span);
    },
  );

  reg(
    'wsphere',
    '(wsphere {:r 0.5 :scale [1 1 1] :base [x y z] :color ...}) — Cel-shaded diorama sphere/shrub.',
    (args, ctx, span) => {
      if (args.length !== 1 || args[0].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: 'wsphere expects an options map {:r ...}', span });
      }
      return taggedWorld('sphere', [[makeKey('opts'), args[0]]], ctx, span);
    },
  );

  reg(
    'wsign',
    '(wsign {:text "MARKET" :size [4 1.8 0.2] :base [x y z] :bg ... :fg ...}) — Painted comic signboard.',
    (args, ctx, span) => {
      if (args.length !== 1 || args[0].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: 'wsign expects an options map {:text :size ...}', span });
      }
      return taggedWorld('sign', [[makeKey('opts'), args[0]]], ctx, span);
    },
  );

  reg(
    'wform',
    '(wform sdf-form {:at [x y z] :rot [rx ry rz] :scale 1.0 :res 24 :solid false}) — Embed a Form-DSL SDF sculpt in the world.',
    (args, ctx, span) => {
      if (args.length < 1 || args.length > 2) {
        throw new SclError({ code: 'err/arity', message: `wform expected 1..2 args, got ${args.length}`, span });
      }
      const opts = args[1] ?? makeMap([]);
      if (opts.tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `wform opts must be a map, got ${valTypeName(opts)}`, span });
      }
      return taggedWorld('form', [[makeKey('form'), args[0]], [makeKey('opts'), opts]], ctx, span);
    },
  );

  reg(
    'wgroup',
    '(wgroup {:at [x y z] :rot [rx ry rz] :mat {...}} children...) — Transform & style group for world assemblies.',
    (args, ctx, span) => {
      if (args.length < 1) {
        throw new SclError({ code: 'err/arity', message: 'wgroup requires at least 1 argument', span });
      }
      let opts: Val = makeMap([]);
      let startIdx = 0;
      if (args[0].tag === 'map' && !mapHas(args[0], makeKey('type'))) {
        opts = args[0];
        startIdx = 1;
      }
      const children = makeVec(args.slice(startIdx));
      return taggedWorld('group', [[makeKey('opts'), opts], [makeKey('children'), children]], ctx, span);
    },
  );

  reg(
    'defworld',
    '(defworld :world/id {:name "..." :sky (rgb "...") :bounds [minX maxX minZ maxZ] :blocks [...]}) — Defines a 3D world blueprint.',
    (args, ctx, span) => {
      ctx.requireCapability('define', 'defworld', span);
      if (args.length !== 2) {
        throw new SclError({ code: 'err/arity', message: `defworld expected 2 args (:world/id map), got ${args.length}`, span });
      }
      if (args[0].tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `defworld id must be a keyword like :world/market`, span });
      }
      if (args[1].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `defworld spec must be a map`, span });
      }
      const id = fullName(args[0]);
      const compiled = compileWorld(id, args[1], hooks.sdfLimits, span);
      hooks.registerWorld(compiled);
      void makeFloat;
      return args[0];
    },
  );
}
