/**
 * Puts a drawn prop's nodes on the stage, and keeps them up to date from frame
 * to frame. What hasn't changed shape is moved rather than rebuilt: a particle
 * keeps its mesh, particles alike share a geometry, and a face's canvas is only
 * painted again when what's drawn on it changes.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three/webgpu';
import { deriveInkColor, deriveShadeColor } from '../ir/index.ts';
import type { FaceOp, Paint, PropNode, Vec3Tuple } from '../ir/index.ts';
import { meshSdfParts } from '../sim/index.ts';
import { buildMeshedGeometry, srgbToLinear } from './cel-material.ts';
import type { CelMaterialRig } from './cel-material.ts';
import { computeMiterDirs } from './world-builder.ts';

const DEG2RAD = Math.PI / 180;

export function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Colors a BufferGeometry with linear cel vertex attributes + mitered outline directions. */
export function makeCelGeo(
  src: BufferGeometry,
  color: Vec3Tuple,
  opts: {
    shade?: Vec3Tuple;
    ink?: Vec3Tuple;
    emissive?: Vec3Tuple;
    rim?: number;
    metallic?: number;
    outlineScale?: number;
    isBox?: boolean;
  } = {},
): BufferGeometry {
  const geo = src.clone();
  const count = geo.getAttribute('position').count;
  const shade = opts.shade ?? deriveShadeColor(color);
  const ink = opts.ink ?? deriveInkColor(color);
  const em = opts.emissive ?? [0, 0, 0];
  const rim = opts.rim ?? 0.18;
  const met = opts.metallic ?? 0.0;

  const cols = new Float32Array(count * 3);
  const shds = new Float32Array(count * 3);
  const inks = new Float32Array(count * 3);
  const ems = new Float32Array(count * 3);
  const props = new Float32Array(count * 2);

  const cr = srgbToLinear(color[0]), cg = srgbToLinear(color[1]), cb = srgbToLinear(color[2]);
  const sr = srgbToLinear(shade[0]), sg = srgbToLinear(shade[1]), sb = srgbToLinear(shade[2]);
  const ir = srgbToLinear(ink[0]), ig = srgbToLinear(ink[1]), ib = srgbToLinear(ink[2]);
  const er = em[0] > 0 ? Math.pow(em[0], 2.2) : 0;
  const eg = em[1] > 0 ? Math.pow(em[1], 2.2) : 0;
  const eb = em[2] > 0 ? Math.pow(em[2], 2.2) : 0;

  for (let i = 0; i < count; i++) {
    const o = i * 3;
    cols[o] = cr; cols[o + 1] = cg; cols[o + 2] = cb;
    shds[o] = sr; shds[o + 1] = sg; shds[o + 2] = sb;
    inks[o] = ir; inks[o + 1] = ig; inks[o + 2] = ib;
    ems[o] = er; ems[o + 1] = eg; ems[o + 2] = eb;
    props[i * 2] = rim;
    props[i * 2 + 1] = met;
  }
  geo.setAttribute('color', new BufferAttribute(cols, 3));
  geo.setAttribute('aShade', new BufferAttribute(shds, 3));
  geo.setAttribute('aInk', new BufferAttribute(inks, 3));
  geo.setAttribute('aEmissive', new BufferAttribute(ems, 3));
  geo.setAttribute('aMatProps', new BufferAttribute(props, 2));

  const dirs = computeMiterDirs(geo, opts.isBox ?? false);
  const os = opts.outlineScale ?? 1.0;
  if (os !== 1.0) {
    for (let i = 0; i < dirs.length; i++) dirs[i] *= os;
  }
  geo.setAttribute('aOutlineDir', new BufferAttribute(dirs, 3));
  return geo;
}

// ── Faces ────────────────────────────────────────────────────────────────

function paintStyle(ctx: CanvasRenderingContext2D, p: Paint): string | CanvasGradient {
  if (typeof p === 'string') return p;
  const [a, b, c, d] = p.at;
  // linear: x0 y0 x1 y1. radial: cx cy inner outer.
  const g = p.gradient === 'linear' ? ctx.createLinearGradient(a, b, c, d) : ctx.createRadialGradient(a, b, c, a, b, d);
  for (const [offset, colour] of p.stops) g.addColorStop(Math.max(0, Math.min(1, offset)), colour);
  return g;
}

export function paintFace(ctx: CanvasRenderingContext2D, ops: readonly FaceOp[]): void {
  for (const op of ops) {
    ctx.save();
    ctx.globalAlpha = op.alpha;
    ctx.lineWidth = op.width;
    ctx.lineCap = op.cap;
    ctx.lineJoin = op.cap === 'round' ? 'round' : 'miter';
    ctx.setLineDash([...op.dash]);
    if (op.fill) ctx.fillStyle = paintStyle(ctx, op.fill);
    if (op.stroke) ctx.strokeStyle = paintStyle(ctx, op.stroke);
    if (op.op === 'text') {
      ctx.font = `${op.weight} ${op.size}px ${op.font}`;
      ctx.textAlign = op.align;
      ctx.textBaseline = op.baseline;
      ctx.translate(op.x, op.y);
      ctx.rotate(op.rot * DEG2RAD);
      const max = op.maxWidth ?? undefined;
      if (op.stroke) ctx.strokeText(op.text, 0, 0, max);
      if (op.fill) ctx.fillText(op.text, 0, 0, max);
    } else if (op.op === 'path') {
      const path = new Path2D(op.d);
      if (op.fill) ctx.fill(path);
      if (op.stroke) ctx.stroke(path);
    } else {
      if (op.op === 'rect') {
        if (op.radius > 0) roundedRectPath(ctx, op.x, op.y, op.w, op.h, op.radius);
        else {
          ctx.beginPath();
          ctx.rect(op.x, op.y, op.w, op.h);
        }
      } else if (op.op === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(op.x, op.y, Math.max(0, op.rx), Math.max(0, op.ry), op.rot * DEG2RAD, 0, Math.PI * 2);
      } else {
        ctx.beginPath();
        op.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        if (op.close) ctx.closePath();
      }
      if (op.fill) ctx.fill();
      if (op.stroke) ctx.stroke();
    }
    ctx.restore();
  }
}

// ── The nodes on the stage ───────────────────────────────────────────────

interface Slot {
  sig: string;
  readonly obj: Group;
  readonly kids: Slot[];
  update: (node: PropNode) => void;
  dispose: () => void;
}

interface Shared {
  geo: BufferGeometry;
  users: number;
}

function sourceGeometry(shape: string, dims: readonly number[]): BufferGeometry {
  const [a, b, c, d] = dims;
  if (shape === 'box') return new BoxGeometry(a, b, c);
  if (shape === 'cyl') return new CylinderGeometry(a, b, c, d);
  if (shape === 'sphere') return new SphereGeometry(a, b, c);
  if (shape === 'cone') return new ConeGeometry(a, b, c);
  return new TorusGeometry(a, b, 12, 32, c * DEG2RAD);
}

const formIds = new WeakMap<object, number>();
let nextFormId = 1;

function signature(n: PropNode): string {
  if (n.type === 'group') return 'group';
  if (n.type === 'face') return `face|${n.size}|${n.px}|${n.depthWrite}|${n.order}|${n.anisotropy}`;
  if (n.type === 'form') {
    let id = formIds.get(n.parts);
    if (!id) formIds.set(n.parts, (id = nextFormId++));
    return `form|${id}|${n.resolution}`;
  }
  return `solid|${n.shape}|${n.dims}|${n.color}|${n.shade}|${n.ink}|${n.emissive}|${n.metallic}|${n.rim}|${n.outline}|${n.castShadow}|${n.flat}`;
}

export class DrawnProp {
  private readonly rig: CelMaterialRig;
  private readonly root: Group;
  private readonly slots: Slot[] = [];
  private readonly geos = new Map<string, Shared>();

  constructor(rig: CelMaterialRig, root: Group) {
    this.rig = rig;
    this.root = root;
  }

  sync(nodes: readonly PropNode[]): void {
    this.reconcile(this.root, this.slots, nodes);
  }

  dispose(): void {
    this.reconcile(this.root, this.slots, []);
  }

  private reconcile(parent: Group, slots: Slot[], nodes: readonly PropNode[]): void {
    nodes.forEach((node, i) => {
      const sig = signature(node);
      let slot = slots[i];
      if (!slot || slot.sig !== sig) {
        if (slot) this.drop(parent, slot);
        slot = this.build(node, sig);
        slots[i] = slot;
        parent.add(slot.obj);
      }
      slot.obj.position.set(node.at[0], node.at[1], node.at[2]);
      slot.obj.rotation.set(node.rot[0] * DEG2RAD, node.rot[1] * DEG2RAD, node.rot[2] * DEG2RAD);
      slot.obj.scale.set(node.scale[0], node.scale[1], node.scale[2]);
      slot.update(node);
    });
    for (const spare of slots.splice(nodes.length)) this.drop(parent, spare);
  }

  private drop(parent: Group, slot: Slot): void {
    this.reconcile(slot.obj, slot.kids, []);
    parent.remove(slot.obj);
    slot.dispose();
  }

  private share(key: string, make: () => BufferGeometry): BufferGeometry {
    let s = this.geos.get(key);
    if (!s) this.geos.set(key, (s = { geo: make(), users: 0 }));
    s.users++;
    return s.geo;
  }

  private release(key: string): void {
    const s = this.geos.get(key);
    if (s && --s.users === 0) {
      s.geo.dispose();
      this.geos.delete(key);
    }
  }

  private build(node: PropNode, sig: string): Slot {
    const obj = new Group();
    const slot: Slot = { sig, obj, kids: [], update: () => {}, dispose: () => {} };

    if (node.type === 'group') {
      slot.update = (n) => {
        if (n.type === 'group') this.reconcile(obj, slot.kids, n.children);
      };
    } else if (node.type === 'solid') {
      const outlined = !node.flat && node.outline > 0;
      const geo = this.share(sig, () => {
        const src = sourceGeometry(node.shape, node.dims);
        if (node.flat) return src;
        const cel = makeCelGeo(src, node.color, {
          shade: node.shade ?? undefined,
          ink: node.ink ?? undefined,
          emissive: node.emissive,
          rim: node.rim,
          metallic: node.metallic,
          outlineScale: node.outline,
          isBox: node.shape === 'box',
        });
        src.dispose();
        return cel;
      });
      let flat: MeshBasicNodeMaterial | null = null;
      if (node.flat) {
        flat = new MeshBasicNodeMaterial({
          color: new Color().setRGB(node.color[0], node.color[1], node.color[2], SRGBColorSpace),
          side: DoubleSide,
          toneMapped: false,
        });
      }
      const body = new Mesh(geo, flat ?? this.rig.bodyMaterial);
      body.castShadow = !node.flat && node.castShadow;
      obj.add(body);
      if (outlined) obj.add(new Mesh(geo, this.rig.worldOutlineMaterial));
      slot.dispose = () => {
        flat?.dispose();
        this.release(sig);
      };
    } else if (node.type === 'form') {
      const owned: BufferGeometry[] = [];
      for (const m of meshSdfParts(node.parts, { resolution: node.resolution })) {
        if (m.triangleCount === 0) continue;
        const g = buildMeshedGeometry(m);
        owned.push(g);
        const body = new Mesh(g, this.rig.bodyMaterial);
        body.castShadow = true;
        obj.add(body);
        obj.add(new Mesh(g, this.rig.outlineMaterial));
      }
      slot.dispose = () => owned.forEach((g) => g.dispose());
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = node.px[0];
      canvas.height = node.px[1];
      const ctx = canvas.getContext('2d')!;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = node.anisotropy;
      const geo = new PlaneGeometry(node.size[0], node.size[1]);
      const mat = new MeshBasicNodeMaterial({
        map: tex,
        transparent: true,
        depthWrite: node.depthWrite,
        side: DoubleSide,
        toneMapped: false,
      });
      const mesh = new Mesh(geo, mat);
      mesh.renderOrder = node.order;
      obj.add(mesh);
      let painted = '';
      slot.update = (n) => {
        if (n.type !== 'face') return;
        mat.opacity = n.opacity;
        const key = JSON.stringify(n.ops);
        if (key === painted) return;
        painted = key;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        paintFace(ctx, n.ops);
        tex.needsUpdate = true;
      };
      slot.dispose = () => {
        geo.dispose();
        mat.dispose();
        tex.dispose();
      };
    }
    return slot;
  }
}
