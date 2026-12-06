import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  ShadowNodeMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three/webgpu';
import type { CompiledWorld, WorldBlockStyle } from '../ir/index.ts';
import { meshSdfParts } from '../sim/index.ts';
import { buildMeshedGeometry, srgbToLinear } from './cel-material.ts';
import type { CelMaterialRig } from './cel-material.ts';
import { printFlat, printShadow } from './linocut.ts';

export interface BuiltWorldVisual {
  readonly group: Group;
  readonly skyColor: Color;
  readonly outlineScale: number;
  readonly shadowMaterial: ShadowNodeMaterial;
  readonly defaultShadowOpacity: number;
  readonly signMaterials: readonly MeshBasicNodeMaterial[];
  dispose(): void;
}

class BodyBatch {
  readonly pos: number[] = [];
  readonly norm: number[] = [];
  readonly col: number[] = [];
  readonly shade: number[] = [];
  readonly ink: number[] = [];
  readonly emis: number[] = [];
  readonly props: number[] = [];
  readonly idx: number[] = [];
  vertCount = 0;

  append(
    src: BufferGeometry,
    mat4: Matrix4,
    normalMat: Matrix3,
    style: WorldBlockStyle,
  ): void {
    const pAttr = src.getAttribute('position');
    const nAttr = src.getAttribute('normal');
    const index = src.getIndex();
    const base = this.vertCount;

    const cr = srgbToLinear(style.color[0]);
    const cg = srgbToLinear(style.color[1]);
    const cb = srgbToLinear(style.color[2]);
    const sr = srgbToLinear(style.shade[0]);
    const sg = srgbToLinear(style.shade[1]);
    const sb = srgbToLinear(style.shade[2]);
    const ir = srgbToLinear(style.ink[0]);
    const ig = srgbToLinear(style.ink[1]);
    const ib = srgbToLinear(style.ink[2]);
    const er = style.emissive[0] > 0 ? Math.pow(style.emissive[0], 2.2) : 0;
    const eg = style.emissive[1] > 0 ? Math.pow(style.emissive[1], 2.2) : 0;
    const eb = style.emissive[2] > 0 ? Math.pow(style.emissive[2], 2.2) : 0;

    const v = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < pAttr.count; i++) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(mat4);
      n.fromBufferAttribute(nAttr, i).applyMatrix3(normalMat).normalize();
      this.pos.push(v.x, v.y, v.z);
      this.norm.push(n.x, n.y, n.z);
      this.col.push(cr, cg, cb);
      this.shade.push(sr, sg, sb);
      this.ink.push(ir, ig, ib);
      this.emis.push(er, eg, eb);
      this.props.push(style.rim, style.metallic);
    }

    if (index) {
      for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pAttr.count; i++) this.idx.push(base + i);
    }
    this.vertCount += pAttr.count;
  }

  toGeometry(): BufferGeometry | null {
    if (this.vertCount === 0 || this.idx.length === 0) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.norm), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    geo.setAttribute('aShade', new BufferAttribute(new Float32Array(this.shade), 3));
    geo.setAttribute('aInk', new BufferAttribute(new Float32Array(this.ink), 3));
    geo.setAttribute('aEmissive', new BufferAttribute(new Float32Array(this.emis), 3));
    geo.setAttribute('aMatProps', new BufferAttribute(new Float32Array(this.props), 2));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    return geo;
  }
}

class OutlineBatch {
  readonly pos: number[] = [];
  readonly dir: number[] = [];
  readonly ink: number[] = [];
  readonly idx: number[] = [];
  vertCount = 0;

  append(
    src: BufferGeometry,
    localMiterDirs: Float32Array,
    mat4: Matrix4,
    rotQuat: Quaternion,
    inkRgb: readonly [number, number, number],
    outlineScale: number,
  ): void {
    const pAttr = src.getAttribute('position');
    const index = src.getIndex();
    const base = this.vertCount;

    const ir = srgbToLinear(inkRgb[0]);
    const ig = srgbToLinear(inkRgb[1]);
    const ib = srgbToLinear(inkRgb[2]);

    const v = new Vector3();
    const d = new Vector3();
    for (let i = 0; i < pAttr.count; i++) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(mat4);
      d.set(
        localMiterDirs[i * 3],
        localMiterDirs[i * 3 + 1],
        localMiterDirs[i * 3 + 2],
      ).applyQuaternion(rotQuat).multiplyScalar(outlineScale);
      this.pos.push(v.x, v.y, v.z);
      this.dir.push(d.x, d.y, d.z);
      this.ink.push(ir, ig, ib);
    }

    if (index) {
      for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pAttr.count; i++) this.idx.push(base + i);
    }
    this.vertCount += pAttr.count;
  }

  toGeometry(): BufferGeometry | null {
    if (this.vertCount === 0 || this.idx.length === 0) return null;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('aOutlineDir', new BufferAttribute(new Float32Array(this.dir), 3));
    geo.setAttribute('aInk', new BufferAttribute(new Float32Array(this.ink), 3));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * Computes position-welded mitered extrusion directions for any hard-edged
 * BufferGeometry so inverted-hull comic ink outlines stay 100% watertight at corners.
 */
export function computeMiterDirs(geo: BufferGeometry, isBox = false): Float32Array {
  const pAttr = geo.getAttribute('position');
  const nAttr = geo.getAttribute('normal');
  const out = new Float32Array(pAttr.count * 3);

  if (isBox) {
    // Exact unit-face-distance corner miter for axis-aligned unit BoxGeometry: (±1, ±1, ±1)
    for (let i = 0; i < pAttr.count; i++) {
      out[i * 3] = pAttr.getX(i) >= 0 ? 1 : -1;
      out[i * 3 + 1] = pAttr.getY(i) >= 0 ? 1 : -1;
      out[i * 3 + 2] = pAttr.getZ(i) >= 0 ? 1 : -1;
    }
    return out;
  }

  // Group coincident vertices and sum deduplicated adjacent face normals
  const buckets = new Map<string, { normals: [number, number, number][]; indices: number[] }>();
  const quant = (n: number) => Math.round(n * 2000);
  for (let i = 0; i < pAttr.count; i++) {
    const key = `${quant(pAttr.getX(i))},${quant(pAttr.getY(i))},${quant(pAttr.getZ(i))}`;
    let b = buckets.get(key);
    if (!b) {
      b = { normals: [], indices: [] };
      buckets.set(key, b);
    }
    b.indices.push(i);
    const nx = nAttr.getX(i), ny = nAttr.getY(i), nz = nAttr.getZ(i);
    const dup = b.normals.some((e) => e[0] * nx + e[1] * ny + e[2] * nz > 0.995);
    if (!dup) b.normals.push([nx, ny, nz]);
  }

  for (const b of buckets.values()) {
    let ax = 0, ay = 0, az = 0;
    for (const e of b.normals) { ax += e[0]; ay += e[1]; az += e[2]; }
    const len = Math.hypot(ax, ay, az);
    if (len < 1e-5) continue;
    ax /= len; ay /= len; az /= len;
    const ref = b.normals[0];
    const cosA = Math.max(0.62, ax * ref[0] + ay * ref[1] + az * ref[2]);
    const scale = Math.min(1.5, 1.0 / cosA);
    for (const idx of b.indices) {
      out[idx * 3] = ax * scale;
      out[idx * 3 + 1] = ay * scale;
      out[idx * 3 + 2] = az * scale;
    }
  }
  return out;
}

function rgbToCss(rgb: readonly [number, number, number]): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
  return `rgb(${r},${g},${b})`;
}

function createSignTexture(
  text: string,
  sub: string,
  aspect: number,
  bg: readonly [number, number, number],
  fg: readonly [number, number, number],
  border: readonly [number, number, number] | null,
): CanvasTexture {
  const h = 256;
  const w = Math.max(192, Math.min(1024, Math.round(h * Math.max(0.6, aspect))));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte board background with subtle hand-crafted vignette
  ctx.fillStyle = rgbToCss(bg);
  ctx.fillRect(0, 0, w, h);

  if (border) {
    ctx.strokeStyle = rgbToCss(border);
    ctx.lineWidth = Math.max(10, Math.round(h * 0.065));
    ctx.strokeRect(ctx.lineWidth * 0.5, ctx.lineWidth * 0.5, w - ctx.lineWidth, h - ctx.lineWidth);
  }

  ctx.fillStyle = rgbToCss(fg);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const padX = w * (border ? 0.14 : 0.08);
  const maxW = w - padX * 2;
  const fontStack =
    '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Marker Felt", ui-rounded, system-ui, -apple-system, sans-serif';

  let mainSize = Math.round(h * (sub ? 0.48 : 0.62));
  ctx.font = `900 ${mainSize}px ${fontStack}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxW && measured > 0) {
    mainSize = Math.max(24, Math.floor(mainSize * (maxW / measured)));
    ctx.font = `900 ${mainSize}px ${fontStack}`;
  }
  const mainY = sub ? h * 0.41 : h * 0.52;
  ctx.fillText(text, w * 0.5, mainY);

  if (sub) {
    let subSize = Math.round(h * 0.19);
    ctx.font = `800 ${subSize}px ui-sans-serif, system-ui, sans-serif`;
    const sm = ctx.measureText(sub).width;
    if (sm > maxW && sm > 0) {
      subSize = Math.max(14, Math.floor(subSize * (maxW / sm)));
      ctx.font = `800 ${subSize}px ui-sans-serif, system-ui, sans-serif`;
    }
    ctx.globalAlpha = 0.85;
    ctx.fillText(sub, w * 0.5, h * 0.77);
    ctx.globalAlpha = 1;
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const unitBox = new BoxGeometry(1, 1, 1);
const unitBoxMiter = computeMiterDirs(unitBox, true);
const unitSphere = new SphereGeometry(1, 18, 12);
const unitSphereMiter = computeMiterDirs(unitSphere, false);

/**
 * Compiles a pure-data `CompiledWorld` (authored in SCL via `defworld`) into a
 * tiny number of batched cel-shaded Three.js WebGPU meshes with watertight
 * chromatic inverted-hull ink outlines, painted comic signboards, embedded SDF
 * props (`wform`), and crisp directional shadow receivers.
 */
export function buildWorldVisual(world: CompiledWorld, rig: CelMaterialRig): BuiltWorldVisual {
  const group = new Group();
  const ownedGeos: BufferGeometry[] = [];
  const ownedMats: (MeshBasicNodeMaterial | ShadowNodeMaterial)[] = [];
  const signMaterials: MeshBasicNodeMaterial[] = [];
  const ownedTexs: Texture[] = [];

  const bodyCast = new BodyBatch();
  const bodyNoCast = new BodyBatch();
  const outlineBatch = new OutlineBatch();

  const shadowCol = new Color().setRGB(
    world.shadowColor[0],
    world.shadowColor[1],
    world.shadowColor[2],
    SRGBColorSpace,
  );
  const shadowMat = new ShadowNodeMaterial({
    color: shadowCol,
    opacity: world.shadowOpacity,
    transparent: true,
    depthWrite: false,
  });
  ownedMats.push(shadowMat);
  printShadow(shadowMat, rig.look);

  const cylCache = new Map<string, { geo: BufferGeometry; miter: Float32Array }>();
  const getCyl = (rb: number, rt: number, h: number, sides: number) => {
    const key = `${rb.toFixed(3)}:${rt.toFixed(3)}:${h.toFixed(3)}:${sides}`;
    let c = cylCache.get(key);
    if (!c) {
      const geo = new CylinderGeometry(rt, rb, h, sides);
      c = { geo, miter: computeMiterDirs(geo, false) };
      cylCache.set(key, c);
    }
    return c;
  };

  const posV = new Vector3();
  const sclV = new Vector3();
  const euler = new Euler(0, 0, 0, 'XYZ');
  const quat = new Quaternion();
  const mat4 = new Matrix4();
  const normalMat = new Matrix3();

  for (const b of world.blocks) {
    if (b.kind === 'box') {
      posV.set(b.pos[0], b.pos[1], b.pos[2]);
      euler.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');
      quat.setFromEuler(euler);
      sclV.set(b.size[0], b.size[1], b.size[2]);
      mat4.compose(posV, quat, sclV);
      normalMat.getNormalMatrix(mat4);

      (b.style.castShadow ? bodyCast : bodyNoCast).append(unitBox, mat4, normalMat, b.style);
      if (b.style.outline > 0) {
        outlineBatch.append(unitBox, unitBoxMiter, mat4, quat, b.style.ink, b.style.outline);
      }

      if (b.shadowPlane) {
        const spGeo = new PlaneGeometry(b.size[0], b.size[2]);
        ownedGeos.push(spGeo);
        const sp = new Mesh(spGeo, shadowMat);
        sp.rotation.x = -Math.PI / 2;
        sp.position.set(b.pos[0], b.pos[1] + b.size[1] * 0.5 + 0.024, b.pos[2]);
        sp.receiveShadow = true;
        group.add(sp);
      }
      continue;
    }

    if (b.kind === 'cyl') {
      const c = getCyl(b.radiusBottom, b.radiusTop, b.height, b.sides);
      posV.set(b.pos[0], b.pos[1], b.pos[2]);
      euler.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');
      quat.setFromEuler(euler);
      sclV.set(1, 1, 1);
      mat4.compose(posV, quat, sclV);
      normalMat.getNormalMatrix(mat4);

      (b.style.castShadow ? bodyCast : bodyNoCast).append(c.geo, mat4, normalMat, b.style);
      if (b.style.outline > 0) {
        outlineBatch.append(c.geo, c.miter, mat4, quat, b.style.ink, b.style.outline);
      }
      if (b.shadowPlane && b.radiusTop > 0) {
        const spGeo = new CircleGeometry(b.radiusTop, b.sides);
        ownedGeos.push(spGeo);
        const sp = new Mesh(spGeo, shadowMat);
        sp.rotation.x = -Math.PI / 2;
        sp.position.set(b.pos[0], b.pos[1] + b.height * 0.5 + 0.024, b.pos[2]);
        sp.receiveShadow = true;
        group.add(sp);
      }
      continue;
    }

    if (b.kind === 'sphere') {
      posV.set(b.pos[0], b.pos[1], b.pos[2]);
      euler.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');
      quat.setFromEuler(euler);
      sclV.set(b.radius * b.scale[0], b.radius * b.scale[1], b.radius * b.scale[2]);
      mat4.compose(posV, quat, sclV);
      normalMat.getNormalMatrix(mat4);

      (b.style.castShadow ? bodyCast : bodyNoCast).append(unitSphere, mat4, normalMat, b.style);
      if (b.style.outline > 0) {
        outlineBatch.append(unitSphere, unitSphereMiter, mat4, quat, b.style.ink, b.style.outline);
      }
      continue;
    }

    if (b.kind === 'sign') {
      // Backing solid board in batched geometry (gets cel shading + shadows + crisp ink outline!)
      posV.set(b.pos[0], b.pos[1], b.pos[2]);
      euler.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');
      quat.setFromEuler(euler);
      sclV.set(b.size[0], b.size[1], b.size[2]);
      mat4.compose(posV, quat, sclV);
      normalMat.getNormalMatrix(mat4);

      const boardStyle: WorldBlockStyle = {
        color: b.bg,
        shade: [b.bg[0] * 0.78, b.bg[1] * 0.78, b.bg[2] * 0.80],
        ink: b.ink,
        emissive: [0, 0, 0],
        rim: 0.08,
        metallic: 0.0,
        outline: b.outline,
        castShadow: b.castShadow,
        receiveShadow: false,
      };
      (b.castShadow ? bodyCast : bodyNoCast).append(unitBox, mat4, normalMat, boardStyle);
      if (b.outline > 0) {
        outlineBatch.append(unitBox, unitBoxMiter, mat4, quat, b.ink, b.outline);
      }

      // Painted crisp CanvasTexture face(s) hovering slightly proud of +Z (and -Z if doubleSided)
      const tex = createSignTexture(b.text, b.sub, b.size[0] / Math.max(0.1, b.size[1]), b.bg, b.fg, b.border);
      ownedTexs.push(tex);
      const faceMat = new MeshBasicNodeMaterial({ map: tex, toneMapped: false });
      ownedMats.push(faceMat);
      printFlat(faceMat, rig.look);
      signMaterials.push(faceMat);
      const faceGeo = new PlaneGeometry(b.size[0] * 0.99, b.size[1] * 0.99);
      ownedGeos.push(faceGeo);

      const signGroup = new Group();
      signGroup.position.set(b.pos[0], b.pos[1], b.pos[2]);
      signGroup.rotation.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');

      const front = new Mesh(faceGeo, faceMat);
      front.position.z = b.size[2] * 0.5 + 0.008;
      signGroup.add(front);

      if (b.doubleSided) {
        const back = new Mesh(faceGeo, faceMat);
        back.position.z = -(b.size[2] * 0.5 + 0.008);
        back.rotation.y = Math.PI;
        signGroup.add(back);
      }
      group.add(signGroup);
      continue;
    }

    if (b.kind === 'form') {
      const meshed = meshSdfParts(b.sdfParts, { resolution: b.resolution });
      const formGroup = new Group();
      formGroup.position.set(b.pos[0], b.pos[1], b.pos[2]);
      formGroup.rotation.set(b.rot[0], b.rot[1], b.rot[2], 'XYZ');
      formGroup.scale.setScalar(b.scale);
      for (const m of meshed) {
        if (m.vertexCount === 0 || m.triangleCount === 0) continue;
        const geo = buildMeshedGeometry(m);
        ownedGeos.push(geo);
        const body = new Mesh(geo, rig.bodyMaterial);
        body.castShadow = b.castShadow;
        formGroup.add(body);
        if (b.outline > 0) {
          formGroup.add(new Mesh(geo, rig.outlineMaterial));
        }
      }
      group.add(formGroup);
    }
  }

  for (const c of cylCache.values()) c.geo.dispose();

  const castGeo = bodyCast.toGeometry();
  if (castGeo) {
    ownedGeos.push(castGeo);
    const mesh = new Mesh(castGeo, rig.bodyMaterial);
    mesh.castShadow = true;
    group.add(mesh);
  }

  const noCastGeo = bodyNoCast.toGeometry();
  if (noCastGeo) {
    ownedGeos.push(noCastGeo);
    const mesh = new Mesh(noCastGeo, rig.bodyMaterial);
    mesh.castShadow = false;
    group.add(mesh);
  }

  const outGeo = outlineBatch.toGeometry();
  if (outGeo) {
    ownedGeos.push(outGeo);
    const mesh = new Mesh(outGeo, rig.worldOutlineMaterial);
    mesh.castShadow = false;
    group.add(mesh);
  }

  const skyColor = new Color().setRGB(world.sky[0], world.sky[1], world.sky[2], SRGBColorSpace);

  return {
    group,
    skyColor,
    outlineScale: world.outlineScale,
    shadowMaterial: shadowMat,
    defaultShadowOpacity: world.shadowOpacity,
    signMaterials,
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    },
  };
}
