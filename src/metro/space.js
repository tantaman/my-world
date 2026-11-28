// The Metro as somewhere you can be (a space: world/spaces.js): the
// platforms of its stations, to walk along, under the coffered vaults of
// those below the street; and its tunnels, for the trains that carry you
// through them, and for the camera to keep inside of.
//
// A platform's edges and ends are its walls: you walk along it, wait, get on
// a train and off again, and leave by the way you came in (the act key at
// its end). The ones above the street, on a viaduct or the ground, are open
// to the sky; you're on them only while your feet are at their height, so
// walking under a viaduct is walking on the street.
//
// From the street, an entrance's escalators go down into a well, open to the
// sky at the top and roofed over further down (where the escalators go in
// under the street): that's walked down into, while the entrance is stood up
// (addWell).
//
// Inside a train's car is somewhere to be too (setCars): its floor, between
// its walls and ends, round its seats; and while it stands at a platform,
// out of its open doors onto the platform and in again. The car you're in
// is put here where it was when you got up (or last stood at a platform),
// which is where you walk about in it: the feature carries you from there
// to where the car is now (player.deck).
//
// A station's vault under the street is a room (roomOf, stationAt), and one
// with no way to see out of it is `sealed`: no track comes up into the open
// within sight down its tunnels.
//
// Under the street no daylight gets in (light: next to none), but all of it
// is lit by its own lamps (lamps): the station by the light washed up its
// vault, a tunnel by the train you're riding through it. So the eye gets
// used to the dark, the stations glow as they really do, and no headlamp
// comes on. Down an entrance's well, the daylight goes as its roof comes
// over.
//
// No three.js in here.

import { TUNNEL, TUBE, onLevel } from './network.js';

const CELL = 64; // m: the squares rooms and tunnels are looked up by
const END = 7; // m a vault runs on past the end of its platforms
const SPRING = 0.5; // m over a platform's floor where its vault springs from
const WIDER = 1.6; // m a vault reaches out past its outermost platform or track
const ABOVE = 1.2; // m under a platform's floor that feet still count as on it
const OPEN_UP = 6; // m over an open platform's floor that still counts as on it
const UNDER = 0.02; // the daylight under the street
const DOOR_OUT = 0.6; // m past a car's side that its open door's floor reaches, over the platform's edge
const DOOR_IN = 0.8; // m in from a car's wall that its open door is taken to start
const SEES = 450; // m: track that comes out into the open this near a station's vault might be seen from it, down its tunnel

const _o = { a: 0, c: 0 };
const _w = { along: 0, c: 0 };

export class MetroSpace {
  constructor(net) {
    this.surface = 'platform';
    this.rooms = [];
    this.grid = new Map(); // "i,j" -> { rooms: [], tubes: [] }
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    const cell = (i, j) => {
      const k = `${i},${j}`;
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = { rooms: [], tubes: [] }));
      return c;
    };
    const cover = (bx0, bz0, bx1, bz1, fn) => {
      [x0, z0, x1, z1] = [Math.min(x0, bx0), Math.min(z0, bz0), Math.max(x1, bx1), Math.max(z1, bz1)];
      for (let i = Math.floor(bx0 / CELL); i <= Math.floor(bx1 / CELL); i++) for (let j = Math.floor(bz0 / CELL); j <= Math.floor(bz1 / CELL); j++) fn(cell(i, j));
    };
    for (const L of net.levels) {
      const under = L.what === 'tunnel';
      const cs = [...L.platforms.flatMap((p) => [p.c0, p.c1]), ...L.tracks.flatMap((t) => [t - TUBE.half, t + TUBE.half])];
      const c0 = Math.min(...cs) - (under ? WIDER : 0);
      const c1 = Math.max(...cs) + (under ? WIDER : 0);
      const room = {
        L,
        under,
        a0: L.a0 - (under ? END : 0),
        a1: L.a1 + (under ? END : 0),
        c0,
        c1,
        mid: (c0 + c1) / 2,
        half: (c1 - c0) / 2,
        spring: L.floor + SPRING,
        crown: L.rail + TUBE.vault,
      };
      this.rooms.push(room);
      // (its corners in the world, for the squares it's in)
      const xs = [];
      const zs = [];
      for (const a of [room.a0, room.a1]) {
        for (const c of [room.c0, room.c1]) {
          xs.push(L.x + L.dx * a - L.dz * c);
          zs.push(L.z + L.dz * a + L.dx * c);
        }
      }
      cover(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (c) => c.rooms.push(room));
    }
    for (const t of net.tracks) {
      for (let i = 0; i + 1 < t.n; i++) {
        if (t.kind[i] !== TUNNEL) continue;
        const tube = { ax: t.x[i], az: t.z[i], ay: t.y[i], bx: t.x[i + 1], bz: t.z[i + 1], by: t.y[i + 1] };
        const r = TUBE.half;
        cover(Math.min(tube.ax, tube.bx) - r, Math.min(tube.az, tube.bz) - r, Math.max(tube.ax, tube.bx) + r, Math.max(tube.az, tube.bz) + r, (c) => c.tubes.push(tube));
      }
    }
    // A room under the street with no track coming out into the open within
    // sight of it is sealed: nothing of the land over it can be seen from it
    // (room.sealed, for whoever draws the land: index.ts).
    for (const room of this.rooms) {
      if (!room.under) continue;
      const { x, z } = room.L;
      room.sealed = !net.tracks.some((t) => {
        if (t.box[0] > x + SEES || t.box[2] < x - SEES || t.box[1] > z + SEES || t.box[3] < z - SEES) return false;
        for (let i = 0; i + 1 < t.n; i++) if (t.kind[i] !== TUNNEL && Math.hypot(t.x[i] - x, t.z[i] - z) < SEES) return true;
        return false;
      });
    }
    Object.assign(this, { x0, z0, x1, z1 });
    this._hit = { room: null, tube: null, well: null, car: null, floor: 0, roof: 0, c: 0, a: 0, across: 0, u: 0, lx: 0, lz: 0 };
    this.wells = new Set();
    this.cars = [];
  }

  // The cars that are somewhere to be just now: [{ x, z, yaw (its middle,
  // and the way it faces: its own z is (sin yaw, cos yaw)), rail (how high
  // its rail is there), inside (what's walkable of it, in its own frame:
  // trains.js walkable()), open: [{ z, side }] (the doors open onto a
  // platform: m along, and which side, ±1 across) }].
  setCars(cars) {
    this.cars = cars;
  }

  // The car (x, z) is in, for feet at about y: inside it, or in one of its
  // open doors (out to a little past its side, over the platform's edge).
  // Fills out.lx and out.lz, where in its frame.
  _car(x, z, y, out) {
    for (const car of this.cars) {
      const I = car.inside;
      if (y < car.rail + I.floor - ABOVE || y > car.rail + I.ceiling) continue;
      const c = Math.cos(car.yaw);
      const s = Math.sin(car.yaw);
      const dx = x - car.x;
      const dz = z - car.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      let ok = Math.abs(lx) <= I.wall && lz >= I.z0 && lz <= I.z1;
      for (const d of car.open) if (!ok && d.side * lx > 0 && d.side * lx <= I.outer + DOOR_OUT && Math.abs(lz - d.z) <= I.doorHalf) ok = true;
      if (!ok) continue;
      out.lx = lx;
      out.lz = lz;
      return car;
    }
    return null;
  }

  // On foot in a car: how far to what keeps you in it (out.d, < 0 in it),
  // and the way out of that (out.nx, out.nz). Its walls and ends and the
  // runs of seats; or in an open door, its sides, out to the car's outside
  // (past it, over the platform, nothing).
  _carWalls(car, lx, lz, out) {
    const I = car.inside;
    let d = Infinity;
    let nx = 0;
    let nz = 0;
    const by = (v, ax, az) => {
      if (v < d) [d, nx, nz] = [v, ax, az];
    };
    by(I.wall - lx, -1, 0);
    by(I.wall + lx, 1, 0);
    by(lz - I.z0, 0, 1);
    by(I.z1 - lz, 0, -1);
    for (const [x0, x1, z0, z1] of I.seats) {
      const ox = Math.max(x0 - lx, lx - x1);
      const oz = Math.max(z0 - lz, lz - z1);
      if (ox > 0 && oz > 0) {
        const l = Math.hypot(ox, oz);
        by(l, (lx < x0 ? -ox : ox) / l, (lz < z0 ? -oz : oz) / l);
      } else if (ox > oz) by(ox, lx < (x0 + x1) / 2 ? -1 : 1, 0);
      else by(oz, 0, lz < (z0 + z1) / 2 ? -1 : 1);
    }
    // an open door: its sides, from well inside to the car's outside
    for (const o of car.open) {
      const across = o.side * lx;
      const along = Math.abs(lz - o.z);
      if (across < I.wall - DOOR_IN || along > I.doorHalf) continue;
      let v = across > I.outer ? Infinity : I.doorHalf - along;
      let ax = 0;
      let az = lz < o.z ? 1 : -1;
      if (across - (I.wall - DOOR_IN) < v) [v, ax, az] = [across - (I.wall - DOOR_IN), o.side, 0];
      if (v > d) [d, nx, nz] = [v, ax, az];
    }
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    out.d = d;
    out.nx = nx * c + nz * s;
    out.nz = -nx * s + nz * c;
    return out;
  }

  // An entrance's well: { x, z (the top of its escalators), dx, dz (the way
  // down), half (m across), run (m along), g0 (the street's height at its
  // top), depth (m down to its foot), open (how much of it, from the top,
  // is open to the sky, 0..1) }
  addWell(w) {
    this.wells.add(w);
  }

  removeWell(w) {
    this.wells.delete(w);
  }

  // Where (x, z) is in a well: out.along (m from its top), out.c (across). -> the well, or null
  _well(x, z, out) {
    for (const w of this.wells) {
      const ox = x - w.x;
      const oz = z - w.z;
      const along = ox * w.dx + oz * w.dz;
      if (along < 0 || along > w.run) continue;
      const c = -ox * w.dz + oz * w.dx;
      if (Math.abs(c) > w.half) continue;
      out.along = along;
      out.c = c;
      return w;
    }
    return null;
  }

  // The floor of a well `along` m down it, and its roof.
  wellFloor(w, along) {
    return w.g0 - (w.depth * along) / w.run;
  }

  wellRoof(w, along) {
    return along / w.run < w.open ? Infinity : w.g0 - 0.25;
  }

  _cell(x, z) {
    return this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  }

  // The vault's roof c m across a room (the rail's height under a vault's
  // crown, at its middle; down to where it springs, at its sides).
  roof(room, c) {
    if (!room.under) return Infinity;
    const u = Math.min(1, Math.abs(c - room.mid) / room.half);
    return room.spring + (room.crown - room.spring) * Math.sqrt(1 - u * u);
  }

  // The platform of a room (x, z) is on, if any.
  platformAt(room, a, c) {
    for (const p of room.L.platforms) if (c >= p.c0 && c <= p.c1 && a >= p.a0 && a <= p.a1) return p;
    return null;
  }

  // What's at (x, z) for feet at about y: a room (a station's level), or a
  // tunnel. Fills this._hit.
  _find(x, z, y, cars = true) {
    const h = this._hit;
    const car = cars && this.cars.length ? this._car(x, z, y, h) : null;
    h.car = car;
    if (car) {
      h.room = null;
      h.tube = null;
      h.well = null;
      h.floor = car.rail + car.inside.floor;
      h.roof = car.rail + car.inside.ceiling;
      return h;
    }
    const w = this.wells.size ? this._well(x, z, _w) : null;
    if (w) {
      const floor = this.wellFloor(w, _w.along);
      const roof = this.wellRoof(w, _w.along);
      // (on the street over its roofed end is on the street, not in it)
      if (y >= floor - ABOVE && y <= (roof === Infinity ? w.g0 + OPEN_UP : roof)) {
        h.room = null;
        h.tube = null;
        h.well = w;
        h.floor = floor;
        h.roof = roof;
        h.a = _w.along;
        h.c = _w.c;
        return h;
      }
    }
    h.well = null;
    const cell = this._cell(x, z);
    if (!cell) return null;
    for (const room of cell.rooms) {
      onLevel(room.L, x, z, _o);
      if (_o.a < room.a0 || _o.a > room.a1 || _o.c < room.c0 || _o.c > room.c1) continue;
      const p = this.platformAt(room, _o.a, _o.c);
      if (!room.under && !p) continue;
      const floor = p ? room.L.floor : room.L.rail;
      const roof = this.roof(room, _o.c);
      if (y < floor - ABOVE || y > (room.under ? roof : floor + OPEN_UP)) continue;
      h.room = room;
      h.tube = null;
      h.floor = floor;
      h.roof = roof;
      h.a = _o.a;
      h.c = _o.c;
      return h;
    }
    for (const t of cell.tubes) {
      const ex = t.bx - t.ax;
      const ez = t.bz - t.az;
      const l2 = ex * ex + ez * ez || 1;
      const u = ((x - t.ax) * ex + (z - t.az) * ez) / l2;
      if (u < -0.02 || u > 1.02) continue;
      const k = u < 0 ? 0 : u > 1 ? 1 : u;
      const across = (-(x - t.ax) * ez + (z - t.az) * ex) / Math.sqrt(l2);
      if (Math.abs(across) > TUBE.half) continue;
      const rail = t.ay + (t.by - t.ay) * k;
      if (y < rail - ABOVE || y > rail + TUBE.top) continue;
      h.room = null;
      h.tube = t;
      h.floor = rail;
      h.roof = rail + TUBE.top;
      h.across = across;
      return h;
    }
    return null;
  }

  inside(x, z, y, out) {
    const h = this._find(x, z, y);
    if (!h) return false;
    out.floor = h.floor;
    out.roof = h.roof;
    return true;
  }

  // As inside(), but only the platforms, tunnels and wells, never a car.
  under(x, z, y, out) {
    const h = this._find(x, z, y, false);
    if (!h) return false;
    out.floor = h.floor;
    out.roof = h.roof;
    return true;
  }

  // The car (x, z) is in, for feet at about y, or null.
  carAt(x, z, y) {
    return this.cars.length ? this._car(x, z, y, this._hit) : null;
  }

  // On foot, the platform is all there is: its edges and its ends are walls,
  // and anywhere else (over the track) is in them, the way out towards it.
  walls(x, z, out, y = Infinity) {
    const h = this._find(x, z, Number.isFinite(y) ? y : -Infinity);
    out.d = Infinity;
    out.nx = 0;
    out.nz = 0;
    if (!h) return out;
    if (h.car) return this._carWalls(h.car, h.lx, h.lz, out);
    if (h.well) {
      // its sides, and its far end (the top is open, to the street)
      const w = h.well;
      const side = w.half - 0.15 - Math.abs(h.c);
      const end = w.run - 0.3 - h.a;
      if (side < end) {
        const sign = h.c >= 0 ? -1 : 1;
        out.d = side;
        out.nx = -w.dz * sign;
        out.nz = w.dx * sign;
      } else {
        out.d = end;
        out.nx = -w.dx;
        out.nz = -w.dz;
      }
      return out;
    }
    if (h.tube) {
      const t = h.tube;
      const l = Math.hypot(t.bx - t.ax, t.bz - t.az) || 1;
      const [px, pz] = [-(t.bz - t.az) / l, (t.bx - t.ax) / l];
      const sign = h.across >= 0 ? -1 : 1;
      out.d = TUBE.half - 0.4 - Math.abs(h.across);
      out.nx = px * sign;
      out.nz = pz * sign;
      return out;
    }
    const L = h.room.L;
    let best = -Infinity;
    let na = 0;
    let nc = 0;
    for (const p of L.platforms) {
      // how far inside this platform (< 0: outside it), and the way in
      const ins = [
        [h.c - p.c0, 0, 1],
        [p.c1 - h.c, 0, -1],
        [h.a - p.a0, 1, 0],
        [p.a1 - h.a, -1, 0],
      ];
      let d = Infinity;
      let dir = null;
      for (const e of ins) if (e[0] < d) [d, dir] = [e[0], e];
      if (d < 0) {
        // outside: how far from it, and the way to it
        const ca = Math.max(p.a0 - h.a, 0, h.a - p.a1);
        const cc = Math.max(p.c0 - h.c, 0, h.c - p.c1);
        d = -Math.hypot(ca, cc);
        const l = -d || 1;
        dir = [d, (h.a < p.a0 ? ca : -ca) / l, (h.c < p.c0 ? cc : -cc) / l];
      }
      if (d > best) [best, na, nc] = [d, dir[1], dir[2]];
    }
    out.d = best;
    out.nx = L.dx * na - L.dz * nc;
    out.nz = L.dz * na + L.dx * nc;
    return out;
  }

  // Open air, at least m from the vault, the tube or the floor? (Only under
  // the street: an open platform's air is the sky's.)
  air(x, y, z, m = 0) {
    for (const car of this.cars) {
      const I = car.inside;
      const c = Math.cos(car.yaw);
      const s = Math.sin(car.yaw);
      const lx = (x - car.x) * c - (z - car.z) * s;
      const lz = (x - car.x) * s + (z - car.z) * c;
      if (Math.abs(lx) < I.wall - m && lz > I.z0 + m && lz < I.z1 - m && y > car.rail + I.floor + m && y < car.rail + I.ceiling - m) return true;
    }
    const w = this.wells.size ? this._well(x, z, _w) : null;
    if (w && Math.abs(_w.c) < w.half - m && y > this.wellFloor(w, _w.along) + m && y < this.wellRoof(w, _w.along) - m) return true;
    const cell = this._cell(x, z);
    if (!cell) return false;
    for (const room of cell.rooms) {
      if (!room.under) continue;
      onLevel(room.L, x, z, _o);
      if (_o.a < room.a0 + m || _o.a > room.a1 - m || _o.c < room.c0 + m || _o.c > room.c1 - m) continue;
      const floor = this.platformAt(room, _o.a, _o.c) ? room.L.floor : room.L.rail;
      if (y > floor + m && y < this.roof(room, _o.c) - m) return true;
    }
    for (const t of cell.tubes) {
      const ex = t.bx - t.ax;
      const ez = t.bz - t.az;
      const l2 = ex * ex + ez * ez || 1;
      const u = ((x - t.ax) * ex + (z - t.az) * ez) / l2;
      if (u < -0.02 || u > 1.02) continue;
      const k = u < 0 ? 0 : u > 1 ? 1 : u;
      const across = (-(x - t.ax) * ez + (z - t.az) * ex) / Math.sqrt(l2);
      if (Math.abs(across) > TUBE.half - m) continue;
      const rail = t.ay + (t.by - t.ay) * k;
      if (y > rail + m && y < rail + TUBE.top - m) return true;
    }
    return false;
  }

  light(x, z) {
    const w = this.wells.size ? this._well(x, z, _w) : null;
    if (w) {
      // open to the sky at its top, and less of it the further in under its roof
      const u = (_w.along / w.run - w.open) / (1 - w.open);
      return u <= 0 ? 1 : Math.max(UNDER, 1 - u * 1.6);
    }
    const cell = this._cell(x, z);
    if (!cell) return 1;
    for (const room of cell.rooms) {
      onLevel(room.L, x, z, _o);
      if (_o.a >= room.a0 && _o.a <= room.a1 && _o.c >= room.c0 && _o.c <= room.c1) return room.under ? UNDER : 1;
    }
    return cell.tubes.length ? UNDER : 1;
  }

  // Lit by its own lamps, wherever it is (world/spaces.js).
  lamps() {
    return 1;
  }

  // The vault under the street that (x, z) is in, for a rail at about y, if any.
  stationAt(x, z, y) {
    const cell = this._cell(x, z);
    if (!cell) return null;
    for (const room of cell.rooms) {
      if (!room.under || Math.abs(y - room.L.rail) > 3) continue;
      onLevel(room.L, x, z, _o);
      if (_o.a >= room.a0 && _o.a <= room.a1 && _o.c >= room.c0 && _o.c <= room.c1) return room;
    }
    return null;
  }

  // The room for a level.
  roomOf(L) {
    return this.rooms.find((r) => r.L === L) || null;
  }
}
