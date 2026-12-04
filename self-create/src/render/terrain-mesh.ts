import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  ShadowNodeMaterial,
  SRGBColorSpace,
} from 'three/webgpu';
import type { CompiledWorld } from '../ir/index.ts';
import {
  BIOME_PALETTES,
  CHUNK_SIZE,
  WATER_LEVEL,
  sampleTerrainColor,
  sampleTerrainHeight,
  sampleTerrainNormal,
} from '../world/index.ts';
import type { GeneratedChunk } from '../world/index.ts';
import { srgbToLinear } from './cel-material.ts';
import type { CelMaterialRig } from './cel-material.ts';
import { buildWorldVisual } from './world-builder.ts';
import type { BuiltWorldVisual } from './world-builder.ts';

export interface BuiltChunkVisual {
  readonly key: string;
  readonly group: Group;
  dispose(): void;
}

const GRID_SEGS = 14; // 14x14 quads = 392 tris per 28m chunk (fast & crisp rolling hills)

function buildTerrainGeometry(worldSeed: number, cx: number, cz: number, yOffset = 0, includeAttrs = true): BufferGeometry {
  const vertsPerSide = GRID_SEGS + 1;
  const vCount = vertsPerSide * vertsPerSide;
  const positions = new Float32Array(vCount * 3);
  const normals = includeAttrs ? new Float32Array(vCount * 3) : null;
  const colors = includeAttrs ? new Float32Array(vCount * 3) : null;
  const shades = includeAttrs ? new Float32Array(vCount * 3) : null;
  const emissives = includeAttrs ? new Float32Array(vCount * 3) : null;
  const matProps = includeAttrs ? new Float32Array(vCount * 2) : null;

  const startX = cx * CHUNK_SIZE - CHUNK_SIZE * 0.5;
  const startZ = cz * CHUNK_SIZE - CHUNK_SIZE * 0.5;
  const step = CHUNK_SIZE / GRID_SEGS;

  let p = 0;
  let mp = 0;
  for (let iz = 0; iz <= GRID_SEGS; iz++) {
    const wz = startZ + iz * step;
    for (let ix = 0; ix <= GRID_SEGS; ix++) {
      const wx = startX + ix * step;
      const h = sampleTerrainHeight(worldSeed, wx, wz);
      positions[p] = wx;
      positions[p + 1] = h + yOffset;
      positions[p + 2] = wz;

      if (includeAttrs && normals && colors && shades && emissives && matProps) {
        const [nx, ny, nz] = sampleTerrainNormal(worldSeed, wx, wz);
        normals[p] = nx;
        normals[p + 1] = ny;
        normals[p + 2] = nz;

        const tc = sampleTerrainColor(worldSeed, wx, wz, h);
        colors[p] = srgbToLinear(tc.color[0]);
        colors[p + 1] = srgbToLinear(tc.color[1]);
        colors[p + 2] = srgbToLinear(tc.color[2]);

        shades[p] = srgbToLinear(tc.shade[0]);
        shades[p + 1] = srgbToLinear(tc.shade[1]);
        shades[p + 2] = srgbToLinear(tc.shade[2]);

        emissives[p] = 0;
        emissives[p + 1] = 0;
        emissives[p + 2] = 0;

        matProps[mp] = 0.04; // subtle rim lift on hilltops
        matProps[mp + 1] = 0.0;
      }
      p += 3;
      mp += 2;
    }
  }

  const idxCount = GRID_SEGS * GRID_SEGS * 6;
  const indices = new Uint16Array(idxCount);
  let k = 0;
  for (let iz = 0; iz < GRID_SEGS; iz++) {
    for (let ix = 0; ix < GRID_SEGS; ix++) {
      const a = iz * vertsPerSide + ix;
      const b = a + 1;
      const c = a + vertsPerSide;
      const d = c + 1;
      // Outward +Y CCW winding
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  if (includeAttrs && normals && colors && shades && emissives && matProps) {
    geo.setAttribute('normal', new BufferAttribute(normals, 3));
    geo.setAttribute('color', new BufferAttribute(colors, 3));
    geo.setAttribute('aShade', new BufferAttribute(shades, 3));
    geo.setAttribute('aEmissive', new BufferAttribute(emissives, 3));
    geo.setAttribute('aMatProps', new BufferAttribute(matProps, 2));
  }
  geo.setIndex(new BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const sharedWaterGeo = new PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
sharedWaterGeo.rotateX(-Math.PI / 2);

/**
 * Builds the complete batched Three.js WebGPU visual for a single infinite-world
 * chunk: seamless cel-shaded terrain, directional shadow receiver, optional swamp
 * bog water plane, and all batched trees/rocks/POIs/signposts via `buildWorldVisual`.
 */
export function buildChunkVisual(
  worldSeed: number,
  chunk: GeneratedChunk,
  rig: CelMaterialRig,
  sharedTerrainShadowMat: ShadowNodeMaterial,
  sharedWaterMat: MeshBasicNodeMaterial,
): BuiltChunkVisual {
  const group = new Group();
  const ownedGeos: BufferGeometry[] = [];

  // 1. Seamless cel-shaded terrain heightfield sharing our 3-band TSL bodyMaterial
  const terrainGeo = buildTerrainGeometry(worldSeed, chunk.cx, chunk.cz, 0, true);
  ownedGeos.push(terrainGeo);
  const terrainMesh = new Mesh(terrainGeo, rig.bodyMaterial);
  terrainMesh.castShadow = false;
  terrainMesh.receiveShadow = false;
  group.add(terrainMesh);

  // 2. Matching directional soft-shadow receiver draped +0.032m above hills
  const shadowGeo = buildTerrainGeometry(worldSeed, chunk.cx, chunk.cz, 0.032, false);
  ownedGeos.push(shadowGeo);
  const shadowMesh = new Mesh(shadowGeo, sharedTerrainShadowMat);
  shadowMesh.receiveShadow = true;
  group.add(shadowMesh);

  // 3. Flat cel-shaded jade-teal swamp bog water plane when terrain dips below WATER_LEVEL
  if (chunk.hasWater) {
    const waterMesh = new Mesh(sharedWaterGeo, sharedWaterMat);
    waterMesh.position.set(chunk.cx * CHUNK_SIZE, WATER_LEVEL, chunk.cz * CHUNK_SIZE);
    group.add(waterMesh);
  }

  // 4. Batched flora, rocks, shrines, cabins, signposts, kiosks & monoliths with watertight ink hulls!
  let propVisual: BuiltWorldVisual | null = null;
  if (chunk.blocks.length > 0) {
    const bp = BIOME_PALETTES[chunk.dominantBiome];
    const wrapper: CompiledWorld = {
      id: `chunk/${chunk.key}`,
      name: chunk.key,
      sky: bp.sky,
      shadowColor: bp.shadowColor,
      shadowOpacity: bp.shadowOpacity,
      outlineScale: 0.62,
      bounds: [-CHUNK_SIZE, CHUNK_SIZE, -CHUNK_SIZE, CHUNK_SIZE],
      radius: null,
      spawns: {
        p1: { at: [0, 0, 0], yawDeg: 0 },
        p2: { at: [0, 0, 0], yawDeg: 0 },
        ai1: { at: [0, 0, 0], yawDeg: 0 },
        ai2: { at: [0, 0, 0], yawDeg: 0 },
        preview1: { at: [0, 0, 0], yawDeg: 0 },
        preview2: { at: [0, 0, 0], yawDeg: 0 },
        previewSolo: { at: [0, 0, 0], yawDeg: 0 },
      },
      blocks: chunk.blocks,
      colliders: chunk.colliders,
    };
    propVisual = buildWorldVisual(wrapper, rig);
    group.add(propVisual.group);
  }

  return {
    key: chunk.key,
    group,
    dispose() {
      for (const g of ownedGeos) g.dispose();
      propVisual?.dispose();
    },
  };
}

export function createOpenWorldSharedMaterials(): {
  shadowMat: ShadowNodeMaterial;
  waterMat: MeshBasicNodeMaterial;
} {
  const shadowMat = new ShadowNodeMaterial({
    color: new Color().setRGB(0.24, 0.28, 0.24, SRGBColorSpace),
    opacity: 0.20,
    transparent: true,
    depthWrite: false,
  });
  const waterMat = new MeshBasicNodeMaterial({
    color: new Color().setRGB(0.31, 0.72, 0.66, SRGBColorSpace),
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    toneMapped: false,
  });
  return { shadowMat, waterMat };
}
