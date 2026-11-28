// What stands along the road, per stretch (world/stream.js builds one per
// chunk): the raised reflectors between the dashes, the delineators on their
// posts at the shoulder's edge (white on the right, yellow by the median),
// guardrail where the road runs high on an embankment, mileposts counting
// down as you go west, and the signs: the route's shield, the distances to
// the towns ahead, the speed limit.
//
// Everything small and bright is a glint (world/glints.js); the posts, rails
// and sign boards are merged into a few meshes a stretch.
import { Mesh, BoxGeometry, PlaneGeometry, BufferGeometry, Float32BufferAttribute, MeshStandardNodeMaterial, Color, Matrix4, Quaternion, Vector3, DoubleSide } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, positionWorld, mx_noise_float, float } from 'three/tsl';
import { glints } from './glints.js';
import { SECTION, EDGE, LANES_W } from '../route/road.js';
import { MILE, townsAhead } from '../route/places.js';
import { hash } from '../route/noise.js';
import { S_PERIOD } from '../materials/noiseTexture.js';
import { signMaterial, milepostTexture, distanceTexture, routeTexture, speedTexture } from '../materials/sign.js';
import { CHUNK } from './corridor.js';

export const ROADSIDE = {
  rpm: { every: (2 * S_PERIOD) / 168, ra: 2.2, size: 0.1, colour: [1, 0.97, 0.92] },
  rpmRed: { ra: 0.6, colour: [1, 0.08, 0.04] },
  delineator: { straight: 160, curve: 64, height: 1.15, ra: 1.6, size: 0.075 },
  guardrail: { fill: 1.5, post: 1.905, min: 80, extend: 24, reflector: 30 },
  milepostBase: 620,
};

const galvanised = new MeshStandardNodeMaterial({ metalness: 0.6, roughness: 0.5 });
galvanised.colorNode = color('#8d8f8c').mul(mx_noise_float(positionWorld.mul(1.7)).mul(0.25).add(0.85));
const railSteel = new MeshStandardNodeMaterial({ metalness: 0.6, roughness: 0.42, side: DoubleSide });
railSteel.colorNode = galvanised.colorNode;
const postWhite = new MeshStandardNodeMaterial({ color: new Color('#bdbcb6'), roughness: 0.6 });
const signBack = new MeshStandardNodeMaterial({ color: new Color('#6d6e6b'), roughness: 0.55, metalness: 0.4 });

const _f = {};
const _m = new Matrix4();
const _q = new Quaternion();
const _s = new Vector3(1, 1, 1);
const _p = new Vector3();
const UP = new Vector3(0, 1, 0);

export function mileNumber(seed, s) {
  return Math.max(0, ROADSIDE.milepostBase + Math.floor(hash(seed, 7) * 200) - Math.floor(s / MILE));
}

export function createRoadside({ route }) {
  const seed = route.seed;

  // A world point at (s, d), height above the ground there h, relative to the anchor.
  const at = (s, d, h, anchor, out) => {
    route.frame(s, _f);
    out.x = _f.x + _f.rx * d - anchor.x;
    out.z = _f.z + _f.rz * d - anchor.z;
    out.y = route.height(s, d, _f) + h;
    out.fx = _f.fx;
    out.fz = _f.fz;
    return out;
  };

  // A box placed at a point, turned to the road's heading.
  const box = (w, h, dpt, p, list, yaw = Math.atan2(p.fz, p.fx)) => {
    const g = new BoxGeometry(w, h, dpt);
    _q.setFromAxisAngle(UP, -yaw);
    _m.compose(_p.set(p.x, p.y + h / 2, p.z), _q, _s);
    g.applyMatrix4(_m);
    list.push(g);
  };

  const build = (k, { anchor }) => {
    const s0 = k * CHUNK;
    const s1 = s0 + CHUNK;
    const g = glints(900);
    const steel = [];
    const rails = [];
    const white = [];
    const faces = [];
    const textures = [];
    const P = {};

    // Raised reflectors in the gaps of our lane line, white toward us; on the
    // other carriageway's line, their red backs (they warn the wrong way).
    const E = ROADSIDE.rpm.every;
    const gap = (ROADSIDE.rpm.every / 2) * 0.625;
    for (let s = Math.ceil((s0 - gap) / E) * E + gap; s < s1; s += E) {
      if (s < s0) continue;
      route.frame(s, _f);
      const back = [-_f.fx, 0.08, -_f.fz];
      const pR = at(s, _f.hm + SECTION.lane, 0.012, anchor, P);
      if (hash(seed, Math.round(s), 11) > 0.08) g.add({ ...pR, colour: ROADSIDE.rpm.colour, ra: ROADSIDE.rpm.ra, dir: back, size: ROADSIDE.rpm.size, sharp: 5 });
      const pL = at(s, -(_f.hm + SECTION.lane), 0.012, anchor, P);
      if (hash(seed, Math.round(s), 12) > 0.15) g.add({ ...pL, colour: ROADSIDE.rpmRed.colour, ra: ROADSIDE.rpmRed.ra, dir: back, size: ROADSIDE.rpm.size, sharp: 5 });
    }

    // Delineators: closer together on curves.
    for (let s = s0; s < s1;) {
      route.frame(s, _f);
      const curved = Math.abs(_f.kappa) > 0.00035;
      const step = curved ? ROADSIDE.delineator.curve : ROADSIDE.delineator.straight;
      const sAt = Math.ceil(s / step) * step;
      if (sAt >= s1) break;
      route.frame(sAt, _f);
      const back = [-_f.fx, 0, -_f.fz];
      for (const [u, col] of [[EDGE + 0.6, [1, 1, 1]], [-SECTION.innerShoulder - 0.5, [1, 0.72, 0.15]]]) {
        const d = _f.hm + u;
        const p = at(sAt, d, 0, anchor, P);
        box(0.08, ROADSIDE.delineator.height + 0.1, 0.04, p, white);
        g.add({ x: p.x, y: p.y + ROADSIDE.delineator.height, z: p.z, colour: col, ra: ROADSIDE.delineator.ra, dir: back, size: ROADSIDE.delineator.size, sharp: 3 });
      }
      s = sAt + 0.5;
    }

    // Guardrail where the road stands high on its embankment (fill beyond the shoulder).
    const runs = [];
    let run = null;
    for (let s = s0 - 40; s <= s1 + 40; s += 4) {
      route.frame(s, _f);
      const edgeY = route.height(s, _f.hm + EDGE, _f);
      const below = edgeY - route.height(s, _f.hm + EDGE + 6, _f);
      const high = below > ROADSIDE.guardrail.fill + 1.0;
      if (high && !run) run = { a: s };
      if (!high && run) { run.b = s; runs.push(run); run = null; }
    }
    if (run) { run.b = s1 + 40; runs.push(run); }
    for (const r of runs) {
      if (r.b - r.a < ROADSIDE.guardrail.min - 2 * ROADSIDE.guardrail.extend) continue;
      const a = Math.max(s0, r.a - ROADSIDE.guardrail.extend);
      const b = Math.min(s1, r.b + ROADSIDE.guardrail.extend);
      if (b <= a) continue;
      rails.push(railGeometry(route, a, b, anchor));
      const post = ROADSIDE.guardrail.post;
      for (let s = Math.ceil(a / post) * post; s < b; s += post) {
        route.frame(s, _f);
        const p = at(s, _f.hm + EDGE + 0.72, -0.9, anchor, P);
        box(0.15, 1.65, 0.1, p, steel);
        if (Math.round(s / post) % Math.round(ROADSIDE.guardrail.reflector / post) === 0) {
          const q = at(s, _f.hm + EDGE + 0.52, 0, anchor, P);
          const yEdge = route.height(s, _f.hm + EDGE, _f);
          g.add({ x: q.x, y: yEdge + 0.72, z: q.z, colour: [1, 1, 1], ra: 1.2, dir: [-_f.fx, 0, -_f.fz], size: 0.07, sharp: 3 });
        }
      }
    }

    // Mileposts.
    const firstMile = Math.ceil(s0 / MILE) * MILE;
    for (let s = firstMile; s < s1; s += MILE) {
      route.frame(s, _f);
      const t = milepostTexture(mileNumber(seed, s + 1));
      textures.push(t);
      const p = at(s, _f.hm + EDGE + 1.1, 0, anchor, P);
      box(0.06, 1.95, 0.04, p, steel);
      faces.push(signFace(t, 0.3, 0.6, p, 1.6, _f));
    }

    // The bigger signs, each at its own spacing.
    const big = [
      { every: 7300, off: 650, make: () => ({ t: routeTexture(60, 'WEST'), w: 1.2, h: 1.6, at: 2.4 }) },
      { every: 9700, off: 4100, make: () => ({ t: speedTexture(70), w: 0.9, h: 1.2, at: 2.0 }) },
      {
        every: 12400, off: 8200, make: (s) => {
          const towns = townsAhead(seed, s, 3).map((t) => [t.name, Math.max(1, Math.round((t.s - s) / MILE))]);
          const { texture, aspect } = distanceTexture(towns);
          return { t: texture, w: 2.6 * aspect, h: 2.6, at: 2.3, posts: 2 };
        },
      },
    ];
    for (const sign of big) {
      const sAt = Math.floor((s1 - sign.off) / sign.every) * sign.every + sign.off;
      if (sAt < s0 || sAt >= s1) continue;
      route.frame(sAt, _f);
      const { t, w, h, at: above, posts = 1 } = sign.make(sAt);
      textures.push(t);
      const d = _f.hm + EDGE + 2.6 + w / 2;
      const p = at(sAt, d, 0, anchor, P);
      for (let i = 0; i < posts; i++) {
        const o = posts === 1 ? 0 : (i - 0.5) * w * 0.6;
        const q = at(sAt, d + o, 0, anchor, {});
        box(0.1, above + h * 0.9 + 1.2, 0.1, { ...q, y: q.y - 1.2 }, steel);
      }
      faces.push(signFace(t, w, h, p, above, _f));
    }

    const objects = [g.mesh];
    if (steel.length) objects.push(new Mesh(mergeGeometries(steel), galvanised));
    if (rails.length) objects.push(new Mesh(mergeGeometries(rails), railSteel));
    if (white.length) objects.push(new Mesh(mergeGeometries(white), postWhite));
    for (const f of faces) objects.push(...f);
    for (const o of objects) { o.castShadow = o !== g.mesh; o.receiveShadow = o !== g.mesh; }
    return {
      objects,
      dispose() {
        for (const t of textures) t.dispose();
        for (const f of faces) f[0].material.dispose();
      },
    };
  };

  return { name: 'roadside', build };
}

// A sign's face (and its plain back) square to the road, facing the driver,
// its bottom `above` metres over the ground at p.
function signFace(texture, w, h, p, above, f) {
  const yaw = Math.atan2(f.fz, f.fx);
  const face = new Mesh(new PlaneGeometry(w, h), signMaterial(texture));
  // A plane faces +Z; turn it to face back down the road, toward us, a few degrees off square.
  face.rotation.y = -yaw - Math.PI / 2 + 0.05;
  face.position.set(p.x, p.y + above + h / 2, p.z);
  const back = new Mesh(new PlaneGeometry(w, h), signBack);
  back.rotation.y = face.rotation.y + Math.PI;
  back.position.copy(face.position).add(new Vector3(f.fx * 0.02, 0, f.fz * 0.02));
  return [face, back];
}

// The W-beam rail from s = a to b, along the outer edge of the shoulder: a
// strip folded into the beam's two humps, facing the road.
function railGeometry(route, a, b, anchor) {
  const prof = [[0.0, 0.5], [-0.07, 0.55], [-0.07, 0.6], [0.0, 0.645], [-0.07, 0.69], [-0.07, 0.74], [0.0, 0.79]];
  const f = {};
  const pos = [];
  const idx = [];
  const n = Math.max(2, Math.ceil((b - a) / 2) + 1);
  for (let i = 0; i < n; i++) {
    const s = a + ((b - a) * i) / (n - 1);
    route.frame(s, f);
    const base = route.height(s, f.hm + EDGE, f);
    for (const [o, h] of prof) {
      const d = f.hm + EDGE + 0.55 + o;
      pos.push(f.x + f.rx * d - anchor.x, base + h, f.z + f.rz * d - anchor.z);
    }
  }
  const m = prof.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const p0 = i * m + j;
      const p1 = p0 + 1;
      const p2 = p0 + m;
      const p3 = p2 + 1;
      idx.push(p0, p2, p1, p1, p2, p3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
