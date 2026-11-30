// Light baked into a saloon's vertices, once, when it is made: ambient
// occlusion, how much of each side's windows a point can see (cosine
// weighted, so the windows behave like area lights), and the light of the
// little lamps. What it finds is carried per vertex (`aBake`: occlusion, the
// right side's windows, the lamps, the left side's), and the material
// (build/surfaces.js, `baked`) turns it into light as the hour has it: the sky
// through the windows, the lamps. Occluders are simple boxes.
//
// Ported from The Golden Line (src/train/bake.js), which is MIT licensed:
//
//   Copyright (c) 2026 Prasenjit (StarKnightt)
//   (the licence, in full: https://github.com/StarKnightt/golden-line/blob/master/LICENSE)
//
// What changed in the port: the car it is baked for (its walls, floor,
// roof, windows) is said by `shell`, not read from that train's constants;
// and a bake can be done a little at a time.
//
//   const baker = createBaker({ boxes, lamps, shell });
//     boxes   [x0, y0, z0, x1, y1, z1] (m, in the car's frame)
//     lamps   { x, y, z, power, soft, range, reach, shade?, down? }
//     shell   { half, floor, top, end, windows: { centres, width, sill, head } }
//   baker.sample(x, y, z, nx, ny, nz) -> [occlusion, right windows, lamps, left windows]
//   bakeGeometry(baker, geometry, two)  fills geometry's aBake (see below)
//   bakeSteps(baker, geometry)          the same, a generator: yields every so often

const CELL = 0.055;

export function createBaker({ boxes, lamps, shell }) {
  const { half, floor, top, end, windows: W } = shell;
  const bins = new Map();
  const BIN = 0.7;
  boxes.forEach((b) => {
    for (let k = Math.floor(b[2] / BIN); k <= Math.floor(b[5] / BIN); k++) {
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(b);
    }
  });

  /** Does the segment from o to o + d (|d| is its length) hit a box? Returns the entry fraction or 2. */
  function hit(ox, oy, oz, dx, dy, dz) {
    const k0 = Math.floor(Math.min(oz, oz + dz) / BIN), k1 = Math.floor(Math.max(oz, oz + dz) / BIN);
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    let best = 2;
    for (let k = k0; k <= k1; k++) {
      const list = bins.get(k);
      if (!list) continue;
      for (let n = 0; n < list.length; n++) {
        const b = list[n];
        let a = (b[0] - ox) * ix, c = (b[3] - ox) * ix;
        let near = a < c ? a : c, far = a < c ? c : a;
        if (far < 0 || near > best) continue;
        a = (b[1] - oy) * iy; c = (b[4] - oy) * iy;
        let lo = a < c ? a : c, hi = a < c ? c : a;
        if (lo > near) near = lo;
        if (hi < far) far = hi;
        if (near > far) continue;
        a = (b[2] - oz) * iz; c = (b[5] - oz) * iz;
        lo = a < c ? a : c; hi = a < c ? c : a;
        if (lo > near) near = lo;
        if (hi < far) far = hi;
        if (near > far || far < 0 || near > 1) continue;
        const t = near < 0 ? 0 : near;
        if (t < best) best = t;
      }
    }
    return best;
  }

  // cosine-weighted directions on a hemisphere (golden spiral)
  const RAYS = 18;
  const dirs = [];
  for (let i = 0; i < RAYS; i++) {
    const r = Math.sqrt((i + 0.5) / RAYS), a = i * 2.39996;
    dirs.push([Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r)]);
  }

  function occlusion(px, py, pz, nx, ny, nz) {
    // orthonormal basis around the normal
    let tx = Math.abs(ny) < 0.9 ? nz : 0, ty = Math.abs(ny) < 0.9 ? 0 : -nz, tz = Math.abs(ny) < 0.9 ? -nx : ny;
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const reach = 0.42;
    let occ = 0;
    for (const d of dirs) {
      const dx = (tx * d[0] + bx * d[1] + nx * d[2]) * reach;
      const dy = (ty * d[0] + by * d[1] + ny * d[2]) * reach;
      const dz = (tz * d[0] + bz * d[1] + nz * d[2]) * reach;
      let t = hit(px, py, pz, dx, dy, dz);
      // the shell: walls, floor and ceiling
      if (dx > 1e-6) t = Math.min(t, (COACH.innerHalf - px) / dx);
      if (dx < -1e-6) t = Math.min(t, (-COACH.innerHalf - px) / dx);
      if (dy < -1e-6) t = Math.min(t, (COACH.floorY - py) / dy);
      if (dy > 1e-6) t = Math.min(t, (3.8 - py) / dy);
      if (Math.abs(dz) > 1e-6) t = Math.min(t, ((dz > 0 ? 7.55 : -7.55) - pz) / dz);
      if (t >= 0 && t < 1) occ += 1 - t * 0.75;
    }
    return Math.max(0.06, 1 - (occ / RAYS) * 1.12);
  }

  function windowLight(px, py, pz, nx, ny, nz, side) {
    const wx = side * COACH.innerHalf;
    let sum = 0;
    const area = (COACH.windowWidth * (COACH.headY - COACH.sillY)) / 6;
    for (const zk of COACH.windowCentres) {
      if (Math.abs(zk - pz) > 3.3) continue;
      for (let i = -1; i <= 1; i++) {
        for (let j = 0; j < 2; j++) {
          const dx = wx - px, dy = (j ? 2.745 : 2.275) - py, dz = zk + i * 0.5 - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(d2) || 1;
          const cp = (nx * dx + ny * dy + nz * dz) / d;
          const cw = (side * dx) / d;
          if (cp <= 0 || cw <= 0) continue;
          const f = (cp * cw * area) / (Math.PI * d2 + area);
          if (f < 0.002) continue;
          if (hit(px, py, pz, dx * 0.97, dy * 0.97, dz * 0.97) <= 1) continue;
          sum += f;
        }
      }
    }
    return Math.min(0.75, sum);
  }

  function lampLight(px, py, pz, nx, ny, nz) {
    let sum = 0;
    for (const l of lamps) {
      const dx = l.x - px, dy = l.y - py, dz = l.z - pz;
      if (Math.abs(dz) > l.range) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) || 1;
      const cp = Math.max(0, (nx * dx + ny * dy + nz * dz) / d) * 0.82 + 0.18;
      // silk shades throw most of their light up and down
      const shape = l.shade ? 0.38 + 0.62 * Math.abs(dy / d) ** 0.8 : l.down ? 0.35 + 0.65 * Math.max(0, dy / d) : 1;
      const e = (l.power * cp * shape) / (d2 + l.soft);
      if (e < 0.02) continue;
      const stop = Math.max(0, 1 - l.reach / d);
      sum += hit(px, py, pz, dx * stop, dy * stop, dz * stop) <= 1 ? e * 0.16 : e;
    }
    return Math.min(5, sum);
  }


  function occlusion(px, py, pz, nx, ny, nz) {
    // orthonormal basis around the normal
    let tx = Math.abs(ny) < 0.9 ? nz : 0, ty = Math.abs(ny) < 0.9 ? 0 : -nz, tz = Math.abs(ny) < 0.9 ? -nx : ny;
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const reach = 0.42;
    let occ = 0;
    for (const d of dirs) {
      const dx = (tx * d[0] + bx * d[1] + nx * d[2]) * reach;
      const dy = (ty * d[0] + by * d[1] + ny * d[2]) * reach;
      const dz = (tz * d[0] + bz * d[1] + nz * d[2]) * reach;
      let t = hit(px, py, pz, dx, dy, dz);
      // the shell: walls, floor and ceiling
      if (dx > 1e-6) t = Math.min(t, (half - px) / dx);
      if (dx < -1e-6) t = Math.min(t, (-half - px) / dx);
      if (dy < -1e-6) t = Math.min(t, (floor - py) / dy);
      if (dy > 1e-6) t = Math.min(t, (top - py) / dy);
      if (Math.abs(dz) > 1e-6) t = Math.min(t, ((dz > 0 ? end : -end) - pz) / dz);
      if (t >= 0 && t < 1) occ += 1 - t * 0.75;
    }
    return Math.max(0.06, 1 - (occ / RAYS) * 1.12);
  }

  const winArea = (W.width * (W.head - W.sill)) / 6;
  function windowLight(px, py, pz, nx, ny, nz, side) {
    const wx = side * half;
    let sum = 0;
    for (const zk of W.centres) {
      if (Math.abs(zk - pz) > 3.3) continue;
      for (let i = -1; i <= 1; i++) {
        for (let j = 0; j < 2; j++) {
          const dx = wx - px, dy = W.sill + (W.head - W.sill) * (j ? 0.75 : 0.25) - py, dz = zk + i * W.width * 0.31 - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(d2) || 1;
          const cp = (nx * dx + ny * dy + nz * dz) / d;
          const cw = (side * dx) / d;
          if (cp <= 0 || cw <= 0) continue;
          const f = (cp * cw * winArea) / (Math.PI * d2 + winArea);
          if (f < 0.002) continue;
          if (hit(px, py, pz, dx * 0.97, dy * 0.97, dz * 0.97) <= 1) continue;
          sum += f;
        }
      }
    }
    return Math.min(0.75, sum);
  }
  function lampLight(px, py, pz, nx, ny, nz) {
    let sum = 0;
    for (const l of lamps) {
      const dx = l.x - px, dy = l.y - py, dz = l.z - pz;
      if (Math.abs(dz) > l.range) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) || 1;
      const cp = Math.max(0, (nx * dx + ny * dy + nz * dz) / d) * 0.82 + 0.18;
      // silk shades throw most of their light up and down
      const shape = l.shade ? 0.38 + 0.62 * Math.abs(dy / d) ** 0.8 : l.down ? 0.35 + 0.65 * Math.max(0, dy / d) : 1;
      const e = (l.power * cp * shape) / (d2 + l.soft);
      if (e < 0.02) continue;
      const stop = Math.max(0, 1 - l.reach / d);
      sum += hit(px, py, pz, dx * stop, dy * stop, dz * stop) <= 1 ? e * 0.16 : e;
    }
    return Math.min(5, sum);
  }


  const cache = new Map();
  function sample(x, y, z, nx, ny, nz) {
    const mirrored = x < 0;
    const ax = Math.abs(x), mnx = mirrored ? -nx : nx;
    const key = `${Math.round(ax / CELL)},${Math.round(y / CELL)},${Math.round(z / CELL)},${Math.round(mnx * 2.6)},${Math.round(ny * 2.6)},${Math.round(nz * 2.6)}`;
    let v = cache.get(key);
    if (v === undefined) {
      const ox = ax + mnx * 0.028, oy = y + ny * 0.028, oz = z + nz * 0.028;
      v = [
        occlusion(ox, oy, oz, mnx, ny, nz),
        windowLight(ox, oy, oz, mnx, ny, nz, 1),
        lampLight(ox, oy, oz, mnx, ny, nz),
        windowLight(ox, oy, oz, mnx, ny, nz, -1),
      ];
      cache.set(key, v);
    }
    return mirrored ? [v[0], v[3], v[2], v[1]] : v;
  }

  return { sample, cache };
}

/** Fill the `aBake` attribute of a geometry. `two` bakes whichever face of a double-sided sheet is lit better. */
export function bakeGeometry(baker, geometry, two = false) {
  for (const _ of bakeSteps(baker, geometry, two, Infinity)) void _;
}

/** The same, a generator that yields after about `every` vertices, to be run a little at a time. */
export function* bakeSteps(baker, geometry, two = false, every = 1500) {
  const p = geometry.attributes.position.array, n = geometry.attributes.normal.array;
  const out = new Float32Array((p.length / 3) * 4);
  for (let i = 0, j = 0; i < p.length; i += 3, j += 4) {
    let v = baker.sample(p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]);
    if (two) {
      const w = baker.sample(p[i], p[i + 1], p[i + 2], -n[i], -n[i + 1], -n[i + 2]);
      if (w[0] + w[1] + w[2] * 0.2 + w[3] > v[0] + v[1] + v[2] * 0.2 + v[3]) v = w;
    }
    out[j] = v[0]; out[j + 1] = v[1]; out[j + 2] = v[2]; out[j + 3] = v[3];
    if ((j / 4) % every === every - 1) yield;
  }
  geometry.setAttribute('aBake', new (geometry.attributes.position.constructor)(out, 4));
}
