// The other traffic on the road at three in the morning: not much. Now and
// then a pair of headlights comes up out of the dark across the median and
// goes by; a semi grinds along in the right lane until you catch it; once
// in a while someone in more of a hurry comes past on the left.
//
// Each vehicle is a model (traffic/models.js) moving along a lane at its own
// pace: same-way vehicles keep to the right, pass on the left when what is
// ahead is slower and the left lane is clear, and hold back when it is not.
// Their lamps are glints (world/glints.js), seen from miles off; the nearest
// oncoming pair are real spot lights too, lighting their side of the road
// and the wet road between, and every lamp near enough glows in the air.
import { Group, SpotLight, Color, Vector3, Matrix4 } from 'three/webgpu';
import { glints } from '../world/glints.js';
import { sedan, pickup, semi, LAMPS } from './models.js';
import { rng } from '../route/noise.js';

export const TRAFFIC = {
  oncomingEvery: 38,           // s between oncoming vehicles, on average
  trucksEvery: 170,            // s between slow trucks ahead
  passersEvery: 200,           // s between cars coming past
  spawnAhead: 2500,            // m
  dropBehind: 450,             // m
  speeds: { car: [29, 35], truck: [24.5, 27] },
  lightsReal: 2,               // oncoming pairs that are real spot lights
  headCd: 14000,               // their low beams' peak (cd)
  headGlare: 900,              // cd toward an oncoming driver (us), at their lamp
  tailCd: 12,
  brakeCd: 70,
  markerCd: 6,
  air: 0.3,                    // their lamps' glow in the air: candela times this (forward scattering)
  airTail: 0.12,
  changeTime: 3.2,             // s to change lanes
};

const _f = {};
const _v = new Vector3();
const _w = new Vector3();
const _m = new Matrix4();
const HEAD = new Color(1.0, 0.9, 0.78);
const RED = new Color(1, 0.05, 0.02);

export function createTraffic({ scene, route, origin, scatterLights, params, car }) {
  const root = new Group();
  root.name = 'traffic';
  scene.add(root);
  const lamps = glints(600);
  root.add(lamps.mesh);
  const r = rng(params.seed, 909);
  const vehicles = [];
  let clock = 0;
  const next = { oncoming: 2 + r() * 8, truck: 20 + r() * 60, passer: 60 + r() * 100 };

  // The real lights: a pool, given to the nearest oncoming vehicles.
  const real = Array.from({ length: TRAFFIC.lightsReal }, () => {
    const s = new SpotLight(HEAD, 0, 260, 0.5, 0.6, 2);
    scene.add(s, s.target);
    return s;
  });

  // d of a lane's middle at s: dir +1 our way, -1 oncoming; lane 0 next to the median, 1 outside it.
  const S = route.section;
  const twoLanes = S.lanes > 1;
  const outer = S.lanes - 1;
  const laneD = (s, dir, lane) => route.laneD(s, dir, lane);
  // A back road is quieter still.
  const rate = twoLanes ? 1 : 1.8;

  function spawn(kind, dir, s, lane, v) {
    const make = kind === 'truck' ? semi : r() < 0.3 ? pickup : sedan;
    const m = make(Math.floor(r() * 9));
    root.add(m.model);
    const veh = { ...m, dir, s, lane, laneFrom: lane, change: 1, v, want: v, d: laneD(s, dir, lane), brake: false };
    vehicles.push(veh);
    return veh;
  }

  // For a still: put vehicles where asked (on the first frame, once the car has settled there).
  let asked = params.oncoming != null || params.ahead != null || params.behind != null;

  // The nearest vehicle ahead of s in a lane (our way), and its gap.
  function ahead(s, dir, lane, self) {
    let best = null;
    let gap = Infinity;
    for (const o of vehicles) {
      if (o === self || o.dir !== dir) continue;
      if (o.lane !== lane && o.change >= 1) continue;
      const g = (o.s - s) * dir - (o.length + (self?.length ?? 5)) / 2;
      if (g > -2 && g < gap) { gap = g; best = o; }
    }
    return { gap, other: best };
  }
  function clear(s, lane, back, front, self) {
    for (const o of vehicles) {
      if (o === self || o.dir !== 1) continue;
      if (o.lane !== lane && o.change >= 1) continue;
      const g = o.s - s;
      if (g > -back && g < front) return false;
    }
    // (and the player's car)
    if (self && Math.abs(car.s - s) < (back + front) / 2 && Math.abs(Math.abs(car.d) - Math.abs(laneD(car.s, 1, lane))) < 2) return false;
    return true;
  }

  function step(dt) {
    if (asked) {
      asked = false;
      if (params.oncoming != null) spawn('car', -1, car.s + params.oncoming, outer, twoLanes ? 31 : 24);
      if (params.ahead != null) spawn('truck', 1, car.s + params.ahead, outer, twoLanes ? 26 : 20);
      if (params.behind != null) spawn('car', 1, car.s - params.behind, 0, car.v + 5);
    }
    clock += dt;
    if (clock > next.oncoming) {
      spawn(r() < 0.22 ? 'truck' : 'car', -1, car.s + TRAFFIC.spawnAhead, r() < 0.8 ? outer : 0, 0);
      const v = vehicles[vehicles.length - 1];
      v.v = v.want = (v.kind === 'truck' ? 26 + r() * 2 : 29 + r() * 6) * (twoLanes ? 1 : 0.82);
      next.oncoming = clock - Math.log(1 - r()) * TRAFFIC.oncomingEvery * rate;
    }
    if (clock > next.truck) {
      const v = 24.5 + r() * 2.5;
      if (clear(car.s + 900, outer, 60, 60)) spawn('truck', 1, car.s + 900, outer, v * (twoLanes ? 1 : 0.8));
      next.truck = clock - Math.log(1 - r()) * TRAFFIC.trucksEvery * rate;
    }
    if (twoLanes && clock > next.passer) {
      const v = Math.max(car.v, 25) + 4 + r() * 4;
      if (clear(car.s - 300, 0, 60, 60)) spawn('car', 1, car.s - 300, 0, v);
      next.passer = clock - Math.log(1 - r()) * TRAFFIC.passersEvery;
    }

    for (let i = vehicles.length - 1; i >= 0; i--) {
      const o = vehicles[i];
      // Same way: keep right, pass the slow, hold back when boxed in.
      if (o.dir === 1) {
        const { gap, other } = ahead(o.s, 1, o.lane, o);
        // The player's car counts as something ahead.
        const playerLane = Math.min(outer, Math.abs(car.d) - (laneD(car.s, 1, 0) - S.lane / 2) > S.lane ? 1 : 0);
        const pg = playerLane === o.lane ? car.s - o.s - (o.length + 5) / 2 : Infinity;
        const g = Math.min(gap, pg > -2 ? pg : Infinity);
        const slower = (pg === g ? car.v : other?.v ?? 99) < o.want - 1;
        let target = o.want;
        if (twoLanes && g < 90 && slower && o.lane === 1 && o.kind !== 'truck' && o.change >= 1 && clear(o.s, 0, 25, 60, o)) {
          o.laneFrom = 1; o.lane = 0; o.change = 0;
        } else if (twoLanes && o.lane === 0 && o.change >= 1 && o.kind !== 'truck' && clear(o.s, 1, 30, 70, o)) {
          o.laneFrom = 0; o.lane = 1; o.change = 0;
        }
        if (g < 80) target = Math.min(target, (pg === g ? car.v : other?.v ?? target) + (g - Math.max(12, o.v * 1.8)) * 0.3);
        o.brake = target < o.v - 0.5;
        o.v += Math.max(-4, Math.min(1.2, target - o.v)) * dt;
      }
      // Everyone eases off for a tight curve ahead (on the back roads).
      const k = Math.abs(route.frame(o.s + o.dir * 40, _f).kappa);
      if (k > 1e-4) o.v = Math.min(o.v, Math.max(o.v - 3 * dt, Math.sqrt(2.8 / k)));
      else if (o.dir < 0) o.v = Math.min(o.want, o.v + 1.0 * dt);
      o.v = Math.max(0, o.v);
      o.s += o.v * o.dir * dt;
      o.change = Math.min(1, o.change + dt / TRAFFIC.changeTime);
      const t = o.change * o.change * (3 - 2 * o.change);
      o.d = laneD(o.s, o.dir, o.laneFrom) * (1 - t) + laneD(o.s, o.dir, o.lane) * t;
      if ((o.s - car.s) * o.dir < -TRAFFIC.dropBehind || Math.abs(o.s - car.s) > TRAFFIC.spawnAhead + 400) {
        root.remove(o.model);
        o.model.traverse((x) => { if (x.isMesh) { x.geometry.dispose(); } });
        vehicles.splice(i, 1);
      }
    }
  }

  const _l = [0, 0, 0];
  function place(camera) {
    lamps.clear();
    for (const o of vehicles) {
      route.frame(o.s, _f);
      const x = _f.x + _f.rx * o.d;
      const z = _f.z + _f.rz * o.d;
      const y = route.height(o.s, o.d, _f);
      const yaw = _f.theta + (o.dir < 0 ? Math.PI : 0);
      const pitch = Math.atan(_f.grade) * o.dir;
      o.model.position.set(x - origin.x, y, z - origin.z);
      o.model.rotation.set(0, -yaw, pitch, 'YZX');
      o.model.updateMatrixWorld();
      const fx = Math.cos(yaw);
      const fz = Math.sin(yaw);
      const m = o.model.matrixWorld;
      const lamp = (p) => { _v.set(p[0], p[1], p[2]).applyMatrix4(m); return _v; };
      for (const p of o.lamps.head) {
        const q = lamp(p);
        lamps.add({ x: q.x, y: q.y, z: q.z, colour: LAMPS.head.colour, cd: TRAFFIC.headGlare, dir: [fx, -0.02, fz], size: 0.18, sharp: 3 });
      }
      for (const p of o.lamps.tail) {
        const q = lamp(p);
        lamps.add({ x: q.x, y: q.y, z: q.z, colour: LAMPS.tail.colour, cd: o.brake ? TRAFFIC.brakeCd : TRAFFIC.tailCd, dir: [-fx, 0, -fz], size: 0.16, sharp: 1.5 });
      }
      for (const p of o.lamps.marker) {
        const q = lamp(p);
        lamps.add({ x: q.x, y: q.y, z: q.z, colour: LAMPS.marker.colour, cd: TRAFFIC.markerCd, dir: null, size: 0.08 });
      }
    }
    // The nearest oncoming vehicles' headlights, for real, and every near lamp in the air.
    const eye = camera.getWorldPosition(_w);
    const near = vehicles.filter((o) => o.dir < 0 && (o.s - car.s) > -20 && o.s - car.s < 500)
      .sort((a, b) => Math.abs(a.s - car.s) - Math.abs(b.s - car.s));
    real.forEach((L, i) => {
      const o = near[i];
      if (!o) { L.intensity = 0; return; }
      const m = o.model.matrixWorld;
      L.position.set(o.lamps.head[0][0], o.lamps.head[0][1], 0).applyMatrix4(m);
      L.target.position.set(o.lamps.head[0][0] + 20, -0.6, 0.8).applyMatrix4(m);
      L.intensity = TRAFFIC.headCd;
    });
    for (const o of vehicles) {
      const dist = Math.abs(o.s - car.s);
      if (dist > 900) continue;
      const m = o.model.matrixWorld;
      const yaw = _f.theta;
      if (o.dir < 0) {
        for (const p of o.lamps.head) {
          _v.set(p[0], p[1], p[2]).applyMatrix4(m);
          const aim = _w.set(1, -0.03, 0).transformDirection(m);
          scatterLights.add(_v, HEAD, TRAFFIC.headGlare * TRAFFIC.air, aim, 0.7, 0.9, 0.12);
        }
      } else {
        for (const p of o.lamps.tail.slice(0, 2)) {
          _v.set(p[0], p[1], p[2]).applyMatrix4(m);
          scatterLights.add(_v, RED, (o.brake ? TRAFFIC.brakeCd : TRAFFIC.tailCd) * TRAFFIC.airTail, null, Math.PI, 0.3, 1);
        }
      }
    }
    void eye;
  }

  return {
    vehicles,
    update(t, dt, camera) {
      step(dt);
      place(camera);
    },
    // For the cruise control: what is ahead in the car's lane, and whether the lanes beside are clear.
    ahead(c) {
      const lane = c.lane;
      let gap = Infinity;
      let speed = 99;
      for (const o of vehicles) {
        if (o.dir !== 1) continue;
        const inLane = Math.abs(o.d - laneD(o.s, 1, lane)) < 2.2;
        if (!inLane) continue;
        const g = o.s - c.s - (o.length + 5) / 2;
        if (g > -1 && g < gap) { gap = g; speed = o.v; }
      }
      return { gap, speed, leftClear: clear(c.s, 0, 35, 70), rightClear: clear(c.s, 1, 20, 50) };
    },
  };
}
