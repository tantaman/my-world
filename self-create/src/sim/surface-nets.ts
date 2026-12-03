import type { CompiledSdf } from '../ir/sdf-compiler.ts';
import { createMaterialSample, evalDistance, evalMaterialSample, evalNormal } from './sdf-eval.ts';

export interface MeshedForm {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array;
  readonly inkColors: Float32Array;
  readonly shadeColors: Float32Array;
  readonly emissives: Float32Array;
  /** Interleaved [rim, metallic] per vertex. */
  readonly matProps: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly bounds: readonly [number, number, number, number, number, number];
  readonly cellSize: number;
}

export interface MeshOptions {
  /** Target voxel count along the longest axis of the SDF bounding box (default 64). */
  readonly resolution?: number;
  /** Number of Newton-Raphson surface projection iterations per vertex (default 1). */
  readonly projectSteps?: number;
}

// 12 cube edges as pairs of corner indices in [0..7] where bit0=x, bit1=y, bit2=z
const CUBE_EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [2, 3], [4, 5], [6, 7], // X edges
  [0, 2], [1, 3], [4, 6], [5, 7], // Y edges
  [0, 4], [1, 5], [2, 6], [3, 7], // Z edges
];

const CORNER_X = [0, 1, 0, 1, 0, 1, 0, 1];
const CORNER_Y = [0, 0, 1, 1, 0, 0, 1, 1];
const CORNER_Z = [0, 0, 0, 0, 1, 1, 1, 1];

/**
 * Extracts a smooth, watertight, outward-wound 3D triangle mesh from a CompiledSdf
 * using Surface Nets with gradient projection and per-vertex blended cel materials.
 */
export function meshSdf(sdf: CompiledSdf, opts: MeshOptions = {}): MeshedForm {
  const resolution = Math.max(12, Math.min(128, Math.round(opts.resolution ?? 64)));
  const projectSteps = opts.projectSteps ?? 1;

  const rbOff = sdf.root * 6;
  const rMinX = sdf.bounds[rbOff];
  const rMinY = sdf.bounds[rbOff + 1];
  const rMinZ = sdf.bounds[rbOff + 2];
  const rMaxX = sdf.bounds[rbOff + 3];
  const rMaxY = sdf.bounds[rbOff + 4];
  const rMaxZ = sdf.bounds[rbOff + 5];

  const spanX = Math.max(0.1, rMaxX - rMinX);
  const spanY = Math.max(0.1, rMaxY - rMinY);
  const spanZ = Math.max(0.1, rMaxZ - rMinZ);
  const maxSpan = Math.max(spanX, spanY, spanZ);

  const cellSize = maxSpan / resolution;
  const pad = cellSize * 2.5;

  const minX = rMinX - pad;
  const minY = rMinY - pad;
  const minZ = rMinZ - pad;
  const nx = Math.max(4, Math.ceil((spanX + pad * 2) / cellSize));
  const ny = Math.max(4, Math.ceil((spanY + pad * 2) / cellSize));
  const nz = Math.max(4, Math.ceil((spanZ + pad * 2) / cellSize));

  const nx1 = nx + 1;
  const ny1 = ny + 1;
  const nz1 = nz + 1;
  const strideY = nx1;
  const strideZ = nx1 * ny1;

  // 1. Evaluate scalar distance field at all grid corners
  const field = new Float32Array(nx1 * ny1 * nz1);
  for (let iz = 0; iz <= nz; iz++) {
    const z = minZ + iz * cellSize;
    const zOff = iz * strideZ;
    for (let iy = 0; iy <= ny; iy++) {
      const y = minY + iy * cellSize;
      const yzOff = zOff + iy * strideY;
      for (let ix = 0; ix <= nx; ix++) {
        const x = minX + ix * cellSize;
        field[yzOff + ix] = evalDistance(sdf, x, y, z);
      }
    }
  }

  // 2. Place one surface vertex inside every sign-changing cell
  const cellVert = new Int32Array(nx * ny * nz);
  cellVert.fill(-1);
  const cStrideY = nx;
  const cStrideZ = nx * ny;

  const posList: number[] = [];
  const corners = new Float32Array(8);

  for (let iz = 0; iz < nz; iz++) {
    const z0 = minZ + iz * cellSize;
    const zOff = iz * strideZ;
    const czOff = iz * cStrideZ;
    for (let iy = 0; iy < ny; iy++) {
      const y0 = minY + iy * cellSize;
      const yzOff = zOff + iy * strideY;
      const cyzOff = czOff + iy * cStrideY;
      for (let ix = 0; ix < nx; ix++) {
        const i000 = yzOff + ix;
        const d0 = field[i000];
        const d1 = field[i000 + 1];
        const d2 = field[i000 + strideY];
        const d3 = field[i000 + strideY + 1];
        const d4 = field[i000 + strideZ];
        const d5 = field[i000 + strideZ + 1];
        const d6 = field[i000 + strideZ + strideY];
        const d7 = field[i000 + strideZ + strideY + 1];

        let mask = 0;
        if (d0 < 0) mask |= 1;
        if (d1 < 0) mask |= 2;
        if (d2 < 0) mask |= 4;
        if (d3 < 0) mask |= 8;
        if (d4 < 0) mask |= 16;
        if (d5 < 0) mask |= 32;
        if (d6 < 0) mask |= 64;
        if (d7 < 0) mask |= 128;

        if (mask === 0 || mask === 255) continue;

        corners[0] = d0; corners[1] = d1; corners[2] = d2; corners[3] = d3;
        corners[4] = d4; corners[5] = d5; corners[6] = d6; corners[7] = d7;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let crossings = 0;
        for (let e = 0; e < 12; e++) {
          const [a, b] = CUBE_EDGES[e];
          const da = corners[a];
          const db = corners[b];
          if ((da < 0) === (db < 0)) continue;
          const denom = da - db;
          const t = Math.abs(denom) > 1e-12 ? da / denom : 0.5;
          sx += CORNER_X[a] + (CORNER_X[b] - CORNER_X[a]) * t;
          sy += CORNER_Y[a] + (CORNER_Y[b] - CORNER_Y[a]) * t;
          sz += CORNER_Z[a] + (CORNER_Z[b] - CORNER_Z[a]) * t;
          crossings++;
        }

        const invC = 1 / crossings;
        const x0 = minX + ix * cellSize;
        const vx = x0 + sx * invC * cellSize;
        const vy = y0 + sy * invC * cellSize;
        const vz = z0 + sz * invC * cellSize;

        const vIdx = posList.length / 3;
        cellVert[cyzOff + ix] = vIdx;
        posList.push(vx, vy, vz);
      }
    }
  }

  const vertexCount = posList.length / 3;
  const positions = new Float32Array(posList);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const inkColors = new Float32Array(vertexCount * 3);
  const shadeColors = new Float32Array(vertexCount * 3);
  const emissives = new Float32Array(vertexCount * 3);
  const matProps = new Float32Array(vertexCount * 2);

  // 3. Project vertices onto exact d=0 surface, compute smooth normals & blended cel materials
  const normEps = cellSize * 0.35;
  const tmpNorm = new Float32Array(3);
  const sample = createMaterialSample();

  let actualMinX = Infinity, actualMinY = Infinity, actualMinZ = Infinity;
  let actualMaxX = -Infinity, actualMaxY = -Infinity, actualMaxZ = -Infinity;

  for (let v = 0; v < vertexCount; v++) {
    const o3 = v * 3;
    let vx = positions[o3];
    let vy = positions[o3 + 1];
    let vz = positions[o3 + 2];

    for (let step = 0; step < projectSteps; step++) {
      const d = evalDistance(sdf, vx, vy, vz);
      if (Math.abs(d) < cellSize * 0.002) break;
      evalNormal(sdf, vx, vy, vz, normEps, tmpNorm, 0);
      const clampedD = Math.max(-cellSize * 0.65, Math.min(cellSize * 0.65, d));
      vx -= clampedD * tmpNorm[0];
      vy -= clampedD * tmpNorm[1];
      vz -= clampedD * tmpNorm[2];
    }

    positions[o3] = vx;
    positions[o3 + 1] = vy;
    positions[o3 + 2] = vz;

    if (vx < actualMinX) actualMinX = vx;
    if (vy < actualMinY) actualMinY = vy;
    if (vz < actualMinZ) actualMinZ = vz;
    if (vx > actualMaxX) actualMaxX = vx;
    if (vy > actualMaxY) actualMaxY = vy;
    if (vz > actualMaxZ) actualMaxZ = vz;

    evalNormal(sdf, vx, vy, vz, normEps, normals, o3);
    evalMaterialSample(sdf, vx, vy, vz, sample);

    colors[o3] = sample.r;
    colors[o3 + 1] = sample.g;
    colors[o3 + 2] = sample.b;

    inkColors[o3] = sample.ir;
    inkColors[o3 + 1] = sample.ig;
    inkColors[o3 + 2] = sample.ib;

    shadeColors[o3] = sample.sr;
    shadeColors[o3 + 1] = sample.sg;
    shadeColors[o3 + 2] = sample.sb;

    emissives[o3] = sample.er;
    emissives[o3 + 1] = sample.eg;
    emissives[o3 + 2] = sample.eb;

    const o2 = v * 2;
    matProps[o2] = sample.rim;
    matProps[o2 + 1] = sample.metallic;
  }

  // 4. Emit outward-wound quads for each interior sign-changing grid edge
  const triIndices: number[] = [];
  const emitQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (!flip) {
      triIndices.push(a, b, c, a, c, d);
    } else {
      triIndices.push(a, d, c, a, c, b);
    }
  };

  for (let iz = 1; iz < nz; iz++) {
    const zOff = iz * strideZ;
    const czOff = iz * cStrideZ;
    for (let iy = 1; iy < ny; iy++) {
      const yzOff = zOff + iy * strideY;
      const cyzOff = czOff + iy * cStrideY;
      for (let ix = 1; ix < nx; ix++) {
        const f0 = field[yzOff + ix];
        const neg0 = f0 < 0;

        // X-edge: (ix, iy, iz) -> (ix+1, iy, iz)
        const negX = field[yzOff + ix + 1] < 0;
        if (neg0 !== negX) {
          const c00 = cellVert[(iz - 1) * cStrideZ + (iy - 1) * cStrideY + ix];
          const c10 = cellVert[(iz - 1) * cStrideZ + iy * cStrideY + ix];
          const c11 = cellVert[cyzOff + ix];
          const c01 = cellVert[czOff + (iy - 1) * cStrideY + ix];
          emitQuad(c00, c10, c11, c01, !neg0);
        }

        // Y-edge: (ix, iy, iz) -> (ix, iy+1, iz)
        const negY = field[yzOff + strideY + ix] < 0;
        if (neg0 !== negY) {
          const c00 = cellVert[(iz - 1) * cStrideZ + iy * cStrideY + (ix - 1)];
          const c01 = cellVert[cyzOff + (ix - 1)];
          const c11 = cellVert[cyzOff + ix];
          const c10 = cellVert[(iz - 1) * cStrideZ + iy * cStrideY + ix];
          emitQuad(c00, c01, c11, c10, !neg0);
        }

        // Z-edge: (ix, iy, iz) -> (ix, iy, iz+1)
        const negZ = field[yzOff + strideZ + ix] < 0;
        if (neg0 !== negZ) {
          const c00 = cellVert[czOff + (iy - 1) * cStrideY + (ix - 1)];
          const c10 = cellVert[czOff + (iy - 1) * cStrideY + ix];
          const c11 = cellVert[cyzOff + ix];
          const c01 = cellVert[cyzOff + (ix - 1)];
          emitQuad(c00, c10, c11, c01, !neg0);
        }
      }
    }
  }

  const indices = new Uint32Array(triIndices);
  const outBounds: [number, number, number, number, number, number] =
    vertexCount > 0
      ? [actualMinX, actualMinY, actualMinZ, actualMaxX, actualMaxY, actualMaxZ]
      : [rMinX, rMinY, rMinZ, rMaxX, rMaxY, rMaxZ];

  return {
    positions,
    normals,
    colors,
    inkColors,
    shadeColors,
    emissives,
    matProps,
    indices,
    vertexCount,
    triangleCount: indices.length / 3,
    bounds: outBounds,
    cellSize,
  };
}

/**
 * Meshes multiple split SDF sub-parts with adaptive per-part resolution so
 * small features (eyes, pupils, fangs, furnace slats, antennae) stay silky-smooth
 * while large torso parts stay fast.
 */
export function meshSdfParts(parts: readonly CompiledSdf[], opts: MeshOptions = {}): MeshedForm[] {
  const baseRes = Math.max(16, Math.min(112, Math.round(opts.resolution ?? 64)));
  let globalMaxSpan = 0.1;
  const spans: number[] = [];
  for (const p of parts) {
    const o = p.root * 6;
    const s = Math.max(
      p.bounds[o + 3] - p.bounds[o],
      p.bounds[o + 4] - p.bounds[o + 1],
      p.bounds[o + 5] - p.bounds[o + 2],
      0.05,
    );
    spans.push(s);
    if (s > globalMaxSpan) globalMaxSpan = s;
  }

  const out: MeshedForm[] = [];
  for (let i = 0; i < parts.length; i++) {
    const rel = spans[i] / globalMaxSpan;
    // Small parts get high relative resolution (at least 22 voxels across!), big parts scale up to baseRes
    const partRes = Math.max(22, Math.min(baseRes, Math.round(baseRes * Math.pow(rel, 0.45))));
    const meshed = meshSdf(parts[i], { ...opts, resolution: partRes });
    if (meshed.vertexCount > 0 && meshed.triangleCount > 0) {
      out.push(meshed);
    }
  }
  return out;
}
