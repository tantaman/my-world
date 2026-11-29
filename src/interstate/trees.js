// The trees at the edge of the woods: what the headlights catch, and what
// stands black against the sky above the canopy's line (the canopy itself,
// farther back, is the ground's: world/corridor.js). Late November in the
// east: oaks and maples bare but for a few brown leaves, white pines, and
// the narrow dark red cedars that come up along every fence and highway.
//
// Each kind is grown once, in code, as a few variants (a trunk and limbs
// forking down to twigs; whorls of needle clumps; a ragged column), and
// stood along the road as instances, per stretch (world/stream.js), where
// the woods are (route/places.js). Only the stretches near the car are
// drawn; the rest of the woods is the canopy.
import { InstancedMesh, CylinderGeometry, IcosahedronGeometry, ConeGeometry, Matrix4, Quaternion, Vector3, Euler } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from './look.js';
import { rng, hash, fbm1 } from './noise.js';
import { forest, treeline, medianWoods } from './places.js';
import { CHUNK } from './ground.js';

export const TREES = {
  spacing: 4.2,          // m between places a tree might stand
  band: [-5, 16],        // m either side of the treeline (beyond the shoulder's edge) where the edge trees stand
  near: [-350, 950],     // m of road behind and ahead whose trees are drawn
  nearBack: [-160, 520], // on a back road: the woods close in, and hide what is past the next bend
  barkAlbedo: [0.11, 0.095, 0.08],
  needles: [0.022, 0.034, 0.02],
  cedar: [0.02, 0.028, 0.017],
};

const _m = new Matrix4();
const _q = new Quaternion();
const _v = new Vector3();
const _s = new Vector3();
const _e = new Euler();

// A tapered limb from a to b: a cylinder with radii r0 at a and r1 at b.
function limb(a, b, r0, r1, sides) {
  const len = a.distanceTo(b);
  const g = new CylinderGeometry(r1, r0, len, sides, 1, true);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(new Vector3(0, 1, 0), _v.copy(b).sub(a).normalize());
  _m.compose(a, _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

// A bare deciduous tree: a trunk that forks, and forks again, to twigs.
function bareTree(seed) {
  const r = rng(seed, 101);
  const parts = [];
  const grow = (from, dir, len, rad, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    // A little bend at the middle.
    const mid = from.clone().lerp(to, 0.5).add(new Vector3((r() - 0.5) * len * 0.12, 0, (r() - 0.5) * len * 0.12));
    const sides = depth === 0 ? 7 : depth < 2 ? 5 : 3;
    parts.push(limb(from, mid, rad, rad * 0.86, sides), limb(mid, to, rad * 0.86, rad * 0.68, sides));
    if (depth >= 4) return;
    const n = depth === 0 ? 3 + Math.floor(r() * 2) : 2 + (r() < 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const spread = depth === 0 ? 0.55 + r() * 0.35 : 0.45 + r() * 0.5;
      const turn = (i / n) * Math.PI * 2 + r() * 1.2;
      // Away from the parent's line, and up toward the light.
      const side = new Vector3(Math.cos(turn), 0, Math.sin(turn));
      const d = dir.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side, Math.sin(spread)).normalize();
      d.y = Math.max(d.y, 0.15 + 0.2 * r());
      d.normalize();
      const start = depth === 0 ? from.clone().lerp(to, 0.8 + r() * 0.2) : to.clone();
      grow(start, d, len * (0.62 + r() * 0.18), rad * 0.6, depth + 1);
    }
  };
  grow(new Vector3(0, -0.4, 0), new Vector3((r() - 0.5) * 0.1, 1, (r() - 0.5) * 0.1).normalize(), 5.2 + r() * 1.5, 0.24, 0);
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

// A white pine: a straight trunk and whorls of needle clumps, sparse and layered.
function pineTree(seed) {
  const r = rng(seed, 202);
  const wood = [];
  const needles = [];
  const H = 15 + r() * 4;
  wood.push(limb(new Vector3(0, -0.4, 0), new Vector3(0, H, 0), 0.26, 0.04, 7));
  for (let y = 4.5 + r(); y < H; y += 1.5 + r() * 0.8) {
    const k = (H - y) / H;
    const reach = 0.8 + k * 3.6;
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const tip = new Vector3(Math.cos(a) * reach, y + (r() - 0.3) * 0.6, Math.sin(a) * reach);
      wood.push(limb(new Vector3(0, y, 0), tip, 0.05, 0.02, 3));
      // A spray of needles: a few small lumps along the branch, shaded as a
      // soft mass (their normals point out from the trunk, not off each facet).
      for (let j = 0; j < 2; j++) {
        const t = 0.55 + j * 0.35;
        const clump = new IcosahedronGeometry((0.55 + k * 0.7 + r() * 0.3) * (1.1 - j * 0.2), 0);
        clump.scale(1.5, 0.5, 1.5);
        jitter(clump, r, 0.28);
        clump.translate(tip.x * t, y + (tip.y - y) * t + 0.1, tip.z * t);
        soften(clump, new Vector3(0, y - 1.5, 0), 0.75);
        needles.push(clump);
      }
    }
  }
  const top = new ConeGeometry(0.9, 2.6, 7, 2);
  jitter(top, r, 0.2);
  top.translate(0, H - 0.6, 0);
  soften(top.toNonIndexed ? top : top, new Vector3(0, H - 2.5, 0), 0.7);
  needles.push(top);
  return {
    wood: mergeGeometries(wood.map((g) => g.toNonIndexed())),
    needles: mergeGeometries(needles.map((g) => (g.index ? g.toNonIndexed() : g))),
  };
}

// An eastern red cedar: a short trunk under a ragged dark column.
function cedarTree(seed) {
  const r = rng(seed, 303);
  const H = 7 + r() * 5;
  const wood = limb(new Vector3(0, -0.3, 0), new Vector3(0, 1.4, 0), 0.16, 0.12, 6).toNonIndexed();
  const body = new ConeGeometry(1.1 + r() * 0.6, H, 10, 6);
  jitter(body, r, 0.35);
  body.translate(0, H / 2 + 0.6, 0);
  const flat = body.toNonIndexed();
  soften(flat, null, 0.8, H * 0.35);
  return { wood, needles: flat };
}

// Bend a foliage mass's normals out from a centre (or from the trunk's axis,
// at height y0, when centre is null) by `amount`: a mass of needles scatters
// light softly all over, not facet by facet.
function soften(g, centre, amount, y0 = 0) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new Vector3();
  const o = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    if (centre) o.copy(v).sub(centre);
    else o.set(v.x, (v.y - y0) * 0.35, v.z);
    o.normalize();
    v.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(o, amount).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

function jitter(g, r, amount) {
  const p = g.attributes.position;
  // (the same point, on more than one face, moves the same way)
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, [(r() - 0.5) * amount, (r() - 0.5) * amount, (r() - 0.5) * amount]);
    const [dx, dy, dz] = seen.get(key);
    p.setXYZ(i, p.getX(i) + dx, p.getY(i) + dy, p.getZ(i) + dz);
  }
  g.computeVertexNormals();
}

export function createTrees({ route, has }) {
  const seed = route.seed;
  const VARIANTS = 3;
  const bare = Array.from({ length: VARIANTS }, (_, i) => bareTree(seed * 31 + i));
  const pines = Array.from({ length: VARIANTS }, (_, i) => pineTree(seed * 37 + i));
  const cedars = Array.from({ length: VARIANTS }, (_, i) => cedarTree(seed * 41 + i));
  const bark = plain.bark();
  const needleMat = plain.needles();
  const cedarMat = plain.cedar();
  // Each kind: [geometry, material] pairs, one instanced mesh each per stretch.
  const kinds = [
    ...bare.map((g) => [[g, bark]]),
    ...pines.map((p) => [[p.wood, bark], [p.needles, needleMat]]),
    ...cedars.map((c) => [[c.wood, bark], [c.needles, cedarMat]]),
  ];
  const BARE = 0;
  const PINE = VARIANTS;
  const CEDAR = VARIANTS * 2;
  const built = new Map();   // k → meshes

  const f = {};
  const build = (k, { anchor }) => {
    if (!has('trees')) return null;
    const s0 = k * CHUNK;
    const placed = kinds.map(() => []);
    const r = rng(seed, k, 404);
    const put = (kind, s, d, scale) => {
      // (not on a motel's lot or its ramps, nor right beside them)
      const m = d > 0 ? route.motelAt(s) : null;
      if (m) {
        route.frame(s, f);
        if (m.outside(s, d - f.hm - route.lanesW) < 12) return;
      }
      route.frame(s, f);
      const x = f.x + f.rx * d - anchor.x;
      const z = f.z + f.rz * d - anchor.z;
      const y = route.height(s, d, f);
      _e.set((r() - 0.5) * 0.06, r() * Math.PI * 2, (r() - 0.5) * 0.06);
      _q.setFromEuler(_e);
      _m.compose(_v.set(x, y, z), _q, _s.set(scale, scale * (0.9 + r() * 0.2), scale));
      placed[kind].push(_m.clone());
    };
    // Which kind: pines in their own stands, cedars at the woods' edge, oaks and maples elsewhere.
    const pick = (s, side, beyond) => {
      const stand = fbm1(seed + 91 + side, s / 700, 2);
      const v = Math.floor(r() * VARIANTS);
      if (beyond < 2 && r() < 0.55) return CEDAR + v;
      if (stand > 0.15) return r() < 0.8 ? PINE + v : BARE + v;
      return r() < 0.12 ? CEDAR + v : BARE + v;
    };
    const back = route.kind === 'back';
    const spacing = back ? 5 : TREES.spacing;
    const band = back ? [-3, 11] : TREES.band;
    for (let s = s0; s < s0 + CHUNK; s += spacing) {
      for (const side of [1, -1]) {
        const dens = forest(seed, s, side);
        const line = treeline(seed, s, side, route.kind);
        if (dens > 0.05) {
          for (let b = band[0]; b < band[1]; b += spacing) {
            const beyond = line + b + (r() - 0.5) * 3;
            // Thinner at the front of the woods.
            const front = Math.min(1, (b - band[0]) / 6);
            if (r() > dens * (0.35 + 0.55 * front)) continue;
            const sj = s + (r() - 0.5) * TREES.spacing;
            route.frame(sj, f);
            const d = side * (f.hm + route.edge + Math.max(1.5, beyond));
            put(pick(sj, side, b - band[0]), sj, d, 0.75 + r() * 0.5);
          }
        } else if (hash(seed, Math.round(s), side, 5) < 0.012) {
          // A lone tree out in the open.
          route.frame(s, f);
          put(BARE + Math.floor(r() * VARIANTS), s, side * (f.hm + route.edge + 8 + r() * 40), 0.9 + r() * 0.4);
        }
      }
      // Trees in the median, where it is wide and wooded.
      route.frame(s, f);
      const med = medianWoods(seed, s, f.hm);
      if (med > 0.2) {
        const half = f.hm - route.section.innerShoulder - 5;
        for (let d = -half; d < half; d += TREES.spacing) {
          if (r() > med * 0.75) continue;
          put(pick(s, 0, 5), s + (r() - 0.5) * 3, d + (r() - 0.5) * 2, 0.7 + r() * 0.45);
        }
      }
    }
    // Woods close behind a motel, as there always seem to be.
    const site = route.motelSite(s0 + CHUNK / 2);
    if (site !== null) {
      const m = route.motelShapeOf(site);
      const from = Math.max(s0, site - m.lot.half - 25);
      const to = Math.min(s0 + CHUNK, site + m.lot.half + 25);
      for (let s = from; s < to; s += TREES.spacing * 0.8) {
        for (let b = 0; b < 36; b += TREES.spacing) {
          if (r() > 0.72) continue;
          const sj = s + (r() - 0.5) * 4;
          route.frame(sj, f);
          put(pick(sj, 1, b + 3), sj, f.hm + route.lanesW + m.lot.far + 13 + b + (r() - 0.5) * 3, 0.8 + r() * 0.5);
        }
      }
    }
    const meshes = [];
    kinds.forEach((parts, i) => {
      const list = placed[i];
      if (!list.length) return;
      for (const [geometry, material] of parts) {
        const mesh = new InstancedMesh(geometry, material, list.length);
        list.forEach((m, j) => mesh.setMatrixAt(j, m));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.shared = true;   // its geometry is shared: not disposed with the stretch
        meshes.push(mesh);
      }
    });
    built.set(k, meshes);
    return { objects: meshes, dispose() { built.delete(k); for (const m of meshes) m.dispose(); } };
  };

  return {
    part: { name: 'trees', build },
    // Draw only the stretches near the car.
    update(s) {
      for (const [k, meshes] of built) {
        const a = k * CHUNK - s;
        const near = route.kind === 'back' ? TREES.nearBack : TREES.near;
        const show = a + CHUNK > near[0] && a < near[1];
        for (const m of meshes) m.visible = show;
      }
    },
  };
}
