import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  FrontSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  clamp,
  dot,
  float,
  length,
  max,
  mix,
  mx_noise_float,
  normalLocal,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import type { MeshedForm } from '../sim/surface-nets.ts';
import { createLookUniforms, printSurface } from './linocut.ts';
import type { LookUniforms } from './linocut.ts';

export interface CelMaterialRig {
  readonly bodyMaterial: MeshBasicNodeMaterial;
  readonly outlineMaterial: MeshBasicNodeMaterial;
  readonly worldOutlineMaterial: MeshBasicNodeMaterial;
  readonly hitFlashMaterial: MeshBasicNodeMaterial;
  readonly outlineWidth: { value: number };
  readonly worldOutlineWidth: { value: number };
  readonly keyDir: { value: Vector3 };
  readonly lightTint: { value: Color };
  readonly shadeTint: { value: Color };
  readonly ambientLift: { value: number };
  readonly fogColor: { value: Color };
  readonly fogNear: { value: number };
  readonly fogFar: { value: number };
  readonly fogStrength: { value: number };
  /** How the picture is drawn: the cel look, or a share of the linocut laid over it (linocut.ts). */
  readonly look: LookUniforms;
}

/** Exact IEC 61966-2-1 sRGB -> linear transfer so vivid sRGB palettes aren't washed out by SRGBColorSpace output. */
export function srgbToLinear(c: number): number {
  if (c <= 0.04045) return c / 12.92;
  return Math.pow((c + 0.055) / 1.055, 2.4);
}

function toLinearColorBuffer(src: Float32Array, hdr = false): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const v = src[i];
    if (v <= 0) {
      out[i] = 0;
    } else if (hdr && v > 1) {
      out[i] = Math.pow(v, 2.2);
    } else {
      out[i] = srgbToLinear(v);
    }
  }
  return out;
}

/**
 * Creates a pair of Three.js WebGPU TSL materials matching our storybook cel-shaded
 * + color-tinted ink outline art direction:
 * - Body: crisp 3-band cel lighting (vivid lit albedo, rich color-shifted shadow,
 *   subtle top-plane lift, crisp specular gleam for metal/eyes, Fresnel rim, HDR emissive).
 * - Outline: Back-face inverted hull extruded along smooth SDF normals, colored per-vertex
 *   with each part's own deep saturated ink color (forest-green on lime, plum on purple, etc.).
 */
export function createCelMaterialRig(): CelMaterialRig {
  const outlineWidth = uniform(0.024);
  const worldOutlineWidth = uniform(0.016);
  // Optional dreamy biome horizon haze (disabled in Arena & Portrait renders via fogStrength = 0)
  const fogColor = uniform(new Color(0xe6f3fc));
  const fogNear = uniform(42.0);
  const fogFar = uniform(76.0);
  const fogStrength = uniform(0.0);
  // Upper-left-front studio key light matching the reference illustration
  const keyDir = uniform(new Vector3(-0.46, 0.76, 0.56));
  const lightTint = uniform(new Color(1, 1, 1));
  const shadeTint = uniform(new Color(1, 1, 1));
  const ambientLift = uniform(0.0);
  const look = createLookUniforms();

  // ── Pass 1: Cel-Shaded Body ────────────────────────────────────────────
  const aColor = attribute('color', 'vec3');
  const aShade = attribute('aShade', 'vec3');
  const aEmissive = attribute('aEmissive', 'vec3');
  const aMatProps = attribute('aMatProps', 'vec2'); // x = rim, y = metallic

  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const L = normalize(keyDir);

  const NdotL = dot(N, L);

  // Crisp primary cel shadow step (rich color-shifted shadow vs bright lit tone)
  const litBand = smoothstep(float(0.08), float(0.15), NdotL);
  const tintedLit = aColor.mul(lightTint);
  const tintedShade = aShade.mul(shadeTint);
  const baseCel = mix(tintedShade, tintedLit, litBand);

  // Deeper shadow step on underside overhangs
  const deepBand = smoothstep(float(-0.52), float(-0.34), NdotL);
  const shadedCel = mix(tintedShade.mul(0.76), baseCel, deepBand);

  // Subtle bright cartoon top-plane highlight
  const topPop = smoothstep(float(0.76), float(0.84), NdotL).mul(0.10);
  const poppedCel = shadedCel.add(tintedLit.mul(topPop)).add(tintedLit.mul(ambientLift));

  // Crisp cel specular glint on metallic/glossy parts (pipes, wrenches, cartoon pupils)
  const H = normalize(L.add(V));
  const NdotH = max(dot(N, H), float(0.0));
  const spec = smoothstep(float(0.88), float(0.92), NdotH).mul(aMatProps.y).mul(0.55);

  // Subtle crisp Fresnel rim highlight along lit silhouettes
  const fresnel = pow(float(1.0).sub(clamp(dot(N, V), float(0.0), float(1.0))), float(3.0));
  const rimMask = smoothstep(float(0.38), float(0.52), fresnel)
    .mul(smoothstep(float(-0.1), float(0.35), NdotL))
    .mul(aMatProps.x);
  const rimLight = mix(tintedLit, vec3(1.0, 0.99, 0.96).mul(lightTint), float(0.55)).mul(rimMask.mul(0.28));

  const camDist = length(cameraPosition.sub(positionWorld));
  const fogFactor = smoothstep(fogNear, fogFar, camDist).mul(fogStrength);
  const bodyColor = mix(
    poppedCel.add(vec3(spec, spec, spec)).add(rimLight).add(aEmissive),
    fogColor,
    fogFactor,
  );

  const bodyMaterial = new MeshBasicNodeMaterial({
    side: FrontSide,
    toneMapped: false,
  });
  // The linocut reads the finished cel colour as a tone, so shade, light, fog and glow all carry over into it.
  bodyMaterial.colorNode = mix(bodyColor, printSurface(bodyColor, positionLocal, normalLocal, look), look.amount);

  // ── Pass 2: Color-Tinted Inverted-Hull Ink Outline ─────────────────────
  const aInk = attribute('aInk', 'vec3');
  const outlineMaterial = new MeshBasicNodeMaterial({
    side: BackSide,
    toneMapped: false,
  });
  // A cut line is heavier than a drawn one, and swells and thins as the gouge goes.
  const cutWidth = mix(float(1.0), float(1.25).add(mx_noise_float(positionLocal.mul(4.0)).mul(0.5)), look.amount);
  outlineMaterial.positionNode = positionLocal.add(normalize(normalLocal).mul(outlineWidth.mul(cutWidth)));
  outlineMaterial.colorNode = mix(mix(aInk, fogColor, fogFactor), mix(look.ink, look.paper, fogFactor.mul(0.8)), look.amount);

  // Watertight architectural ink hull using pre-computed mitered corner directions (aOutlineDir)
  const aOutlineDir = attribute('aOutlineDir', 'vec3');
  const worldOutlineMaterial = new MeshBasicNodeMaterial({
    side: BackSide,
    toneMapped: false,
  });
  worldOutlineMaterial.positionNode = positionLocal.add(aOutlineDir.mul(worldOutlineWidth.mul(cutWidth)));
  worldOutlineMaterial.colorNode = mix(mix(aInk, fogColor, fogFactor), mix(look.ink, look.paper, fogFactor.mul(0.8)), look.amount);

  const hitFlashMaterial = new MeshBasicNodeMaterial({
    color: new Color(0xfffef2),
    side: FrontSide,
    toneMapped: false,
  });

  return {
    bodyMaterial,
    outlineMaterial,
    worldOutlineMaterial,
    hitFlashMaterial,
    outlineWidth,
    worldOutlineWidth,
    keyDir,
    lightTint,
    shadeTint,
    ambientLift,
    fogColor,
    fogNear,
    fogFar,
    fogStrength,
    look,
  };
}

/** Builds a BufferGeometry with linear cel vertex attributes from a MeshedForm. */
export function buildMeshedGeometry(meshed: MeshedForm): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(meshed.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(meshed.normals, 3));
  geometry.setAttribute('color', new BufferAttribute(toLinearColorBuffer(meshed.colors), 3));
  geometry.setAttribute('aInk', new BufferAttribute(toLinearColorBuffer(meshed.inkColors), 3));
  geometry.setAttribute('aShade', new BufferAttribute(toLinearColorBuffer(meshed.shadeColors), 3));
  geometry.setAttribute('aEmissive', new BufferAttribute(toLinearColorBuffer(meshed.emissives, true), 3));
  geometry.setAttribute('aMatProps', new BufferAttribute(meshed.matProps, 2));
  geometry.setIndex(new BufferAttribute(meshed.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface BuiltSculpt {
  readonly group: Group;
  readonly geometries: readonly BufferGeometry[];
  readonly bodyMeshes: readonly Mesh[];
  readonly outlineMeshes: readonly Mesh[];
  readonly bounds: readonly [number, number, number, number, number, number];
  dispose(): void;
}

export function buildCelSceneGroup(meshes: readonly MeshedForm[], rig: CelMaterialRig): BuiltSculpt {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const bodyMeshes: Mesh[] = [];
  const outlineMeshes: Mesh[] = [];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const meshed of meshes) {
    if (meshed.vertexCount === 0 || meshed.triangleCount === 0) continue;

    if (meshed.bounds[0] < minX) minX = meshed.bounds[0];
    if (meshed.bounds[1] < minY) minY = meshed.bounds[1];
    if (meshed.bounds[2] < minZ) minZ = meshed.bounds[2];
    if (meshed.bounds[3] > maxX) maxX = meshed.bounds[3];
    if (meshed.bounds[4] > maxY) maxY = meshed.bounds[4];
    if (meshed.bounds[5] > maxZ) maxZ = meshed.bounds[5];

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(meshed.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(meshed.normals, 3));
    geometry.setAttribute('color', new BufferAttribute(toLinearColorBuffer(meshed.colors), 3));
    geometry.setAttribute('aInk', new BufferAttribute(toLinearColorBuffer(meshed.inkColors), 3));
    geometry.setAttribute('aShade', new BufferAttribute(toLinearColorBuffer(meshed.shadeColors), 3));
    geometry.setAttribute('aEmissive', new BufferAttribute(toLinearColorBuffer(meshed.emissives, true), 3));
    geometry.setAttribute('aMatProps', new BufferAttribute(meshed.matProps, 2));
    geometry.setIndex(new BufferAttribute(meshed.indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometries.push(geometry);

    const bodyMesh = new Mesh(geometry, rig.bodyMaterial);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = false;
    bodyMeshes.push(bodyMesh);
    group.add(bodyMesh);

    const outlineMesh = new Mesh(geometry, rig.outlineMaterial);
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    outlineMeshes.push(outlineMesh);
    group.add(outlineMesh);
  }

  if (!Number.isFinite(minY)) {
    minX = minY = minZ = -0.5;
    maxX = maxY = maxZ = 0.5;
  }

  // Ground the combined sculpt cleanly so its lowest point rests at y = 0
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  group.position.set(-cx, -minY, -cz);

  return {
    group,
    geometries,
    bodyMeshes,
    outlineMeshes,
    bounds: [minX, minY, minZ, maxX, maxY, maxZ],
    dispose() {
      for (const g of geometries) g.dispose();
    },
  };
}

export function buildCelMeshGroup(meshed: MeshedForm, rig: CelMaterialRig): BuiltSculpt {
  return buildCelSceneGroup([meshed], rig);
}
