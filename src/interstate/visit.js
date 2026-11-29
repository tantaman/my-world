// Being on the interstate (fetched when you first come near the on-ramp:
// index.ts): its own scene, drawn through the game's pipeline in the
// forest's place; its own camera; and you, in the car or on foot at a motel.
//
// Everything here is in the road's own coordinates (road.js), which run on
// for as long as anyone drives: the scene is drawn round an origin that
// jumps along behind the car (origin.js), and nothing of the forest is
// involved. The hiker waits at the on-ramp in the forest, out of sight, the
// whole time (index.ts).
//
//   const v = openInterstate({ seed, kind, at, weather, lights, renderer })
//   v.update(dt, controls)       each frame: drive, or walk, and all the rest
//   v.draw(pipeline)             in the forest's place
//   v.act(word) / v.word()       what the act key does here, and says
import * as THREE from 'three';
import { Route } from './road.js';
import { createOrigin } from './origin.js';
import { createStream } from './stream.js';
import { buildCorridor, CHUNK } from './ground.js';
import { createGroundMaterial, WEATHER_UNIFORMS } from './look.js';
import { glintMaterial } from './glints.js';
import { createRoadside } from './roadside.js';
import { createTrees } from './trees.js';
import { createOverpasses } from './overpass.js';
import { createFarLights } from './farlights.js';
import { createMotels } from './motel.js';
import { createMotelLights, createReflections } from './lamps.js';
import { createPuddleMirror, PUDDLE_UNIFORMS } from './puddles.js';
import { createDrive, CAR } from './drive.js';
import { createCabin } from './cabin.js';
import { createHeadlights, createMirror, CABIN_LAYER } from './headlights.js';
import { createTraffic } from './traffic.js';
import { sedan } from './models.js';
import { createSky, NIGHT_SKY } from './sky.js';
import { createRain } from './rain.js';
import { signFonts } from './signs.js';
import { SKY, DECK, UNDER } from '../render/uniforms.js';
import './interstate.css';

// The kinds of night, and how often each comes: how wet, how hard it rains,
// how far you can see (m), how much cloud.
export const WEATHERS = {
  clear: { wet: 0, rain: 0, sight: 4200, cloud: 0.05, chance: 0.4 },
  mist: { wet: 0.55, rain: 0, sight: 650, cloud: 0.7, chance: 0.2 },
  rain: { wet: 1, rain: 1, sight: 1100, cloud: 1, chance: 0.3 },
  fog: { wet: 0.4, rain: 0, sight: 160, cloud: 1, chance: 0.1 },
};
export const VIEW = {
  exposure: 0.8,          // the picture's: lower than the forest's night (2.2), as an eye is that headlights and lamps keep from adapting to the dark
  fov: 54,
  pitch: 2.2,             // degrees the driver's eye looks down the road
  walk: 1.45,             // m/s on foot; with shift, 3.4
  run: 3.4,
  eye: 1.62,              // m: your eye on foot
  reach: 0.32,            // m: how near a wall you come
  getOut: 0.6,            // m/s: slower than this, you can get out
  nearCar: 3.2,           // m from the driver's door: near enough to get in
  moon: 0.62,
};
// How near a motel (m, to its lot's middle) its reflections are taken, its
// puddles mirror, and the road's reflections come back.
const MOTEL_NEAR = { reflect: 260, puddles: 180, leave: 500 };
const START_MIN = 600;    // m: the nearest the start of the road you can be set down
const FOG = 0.0021;       // per metre: the forest's air, which the pipeline's haze is counted in
const DIM = 1.15;         // optical depth at the sight distance
const D2R = Math.PI / 180;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _size = new THREE.Vector2();
const _f = {};
const _p = {};

/**
 * @param {{ seed: number, kind?: 'interstate' | 'back', at?: number | null, weather?: string, lights: any, renderer: any, shadows?: boolean, lampShadows?: boolean, doorLamps?: number, puddleMirror?: number, traffic?: boolean }} o
 *   shadows: the headlights'; lampShadows: a motel's lot lamps'; doorLamps: how many
 *   of its door lamps are real lights at once; puddleMirror: the puddles' mirror image's
 *   size against the picture's (0: none)
 */
export async function openInterstate({ seed, kind = 'interstate', at = null, weather = 'clear', lights, renderer, shadows = true, lampShadows = true, doorLamps = 8, puddleMirror = 0.5, traffic: wantTraffic = true }) {
  await signFonts();
  const route = new Route(seed, kind);
  // Where you come onto it: some way before a motel, the first time.
  // (the road begins at s = 0, and isn't grown behind that)
  const start = at !== null && Number.isFinite(at) ? Math.max(START_MIN, at) : Math.max(1200, (route.motelSite(9000) ?? 9000) - 3200);
  const W = WEATHERS[weather] ?? WEATHERS.clear;
  WEATHER_UNIFORMS.uWet.value = W.wet;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, 16 / 9, 0.05, 6000);
  camera.layers.enable(CABIN_LAYER);
  camera.rotation.order = 'YXZ';
  const origin = createOrigin();
  const stream = createStream({ scene, origin, route });

  // The ground, and everything else along the road.
  const groundMat = createGroundMaterial(route);
  stream.add({
    name: 'ground',
    build(k) {
      const { geometry } = buildCorridor(route, k);
      const mesh = new THREE.Mesh(geometry, groundMat);
      mesh.receiveShadow = true;
      return { objects: [mesh] };
    },
  });
  stream.add(createRoadside({ route }));
  const trees = createTrees({ route, has: () => true });
  stream.add(trees.part);
  stream.add(createOverpasses({ route }));
  stream.add(createFarLights({ route }));
  // The motels: and what of them stands, for walking round, and their lights.
  const motels = new Map();   // stretch → { motel, lights, lamps, group }
  const motelPart = createMotels({ route });
  stream.add({
    name: 'motels',
    build(k, ctx) {
      const out = motelPart.build(k, ctx);
      if (!out) return null;
      motels.set(k, out);
      const done = out.dispose;
      return { objects: out.objects, dispose: () => { motels.delete(k); done?.(); } };
    },
  });

  // The sky, the moon's light, the air's own.
  const sky = createSky({ seed, moon: VIEW.moon });
  sky.uniforms.uCloud.value = W.cloud;
  scene.add(sky.object);
  const moonLight = new THREE.DirectionalLight(new THREE.Color(0.72, 0.8, 1.0), VIEW.moon * 0.26 * (1 - W.cloud * 0.85));
  moonLight.layers.enableAll();
  scene.add(moonLight, moonLight.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.0012, 0.0014, 0.002), new THREE.Color(0.0003, 0.0003, 0.0003), 1);
  hemi.layers.enableAll();
  scene.add(hemi);
  const rain = W.rain > 0 ? createRain({ rate: W.rain }) : null;
  if (rain) scene.add(rain.object);

  // The car: how it drives, what you see of it from inside, its lamps.
  const drive = createDrive({ route, start, speed: route.speed });
  const car = drive.car;
  const carObject = new THREE.Group();
  scene.add(carObject);
  const cabin = createCabin();
  carObject.add(cabin.object);
  cabin.object.traverse((o) => o.layers.set(CABIN_LAYER));
  const body = sedan(1).model;
  body.visible = false;
  carObject.add(body);
  const headlights = createHeadlights({ scene, shadows });
  const mirror = createMirror({ carObject });
  cabin.mirror(mirror.texture, mirror.share);

  // The traffic, and its lamps glowing in the air (the game's lights).
  const glows = [];
  const traffic = wantTraffic
    ? createTraffic({
        scene,
        route,
        origin,
        car,
        params: { seed, oncoming: null, ahead: null, behind: null },
        scatterLights: { add: (p, colour, strength) => glows.push({ x: p.x, y: p.y, z: p.z, color: [colour.r, colour.g, colour.b], power: strength * 0.25, range: 30, shadow: false }) },
      })
    : null;
  // The motels' own lamps, what reflects them, the puddles that mirror them.
  const motelLights = createMotelLights({ scene, shadows: lampShadows, points: doorLamps });
  const reflections = createReflections({ renderer, scene });
  const puddles = createPuddleMirror({ renderer, scale: puddleMirror });
  const lampList = [];
  let near = null;            // the motel nearest the eye, if one is near: { motel, group, d }

  // What gives light, for the game's lights to choose from: the motels', and the traffic's.
  lights.addSource(scene, (eye, out) => {
    for (const { lights: ls, group } of motels.values()) {
      if (!group) continue;
      for (const l of ls) {
        l.x = group.position.x + l.lx;
        l.y = l.ly;
        l.z = group.position.z + l.lz;
        out.push(l);
      }
    }
    for (const g of glows) out.push(g);
  });

  // You: in the car, or out of it on foot.
  const you = { inCar: true, view: 'cabin', yaw: 0, pitch: 0, x: 0, z: 0, y: 0, s: start, look: { yaw: 0, pitch: 0 } };
  let clock = 0;
  let signal = null;
  let lamp = 0;

  // Where a stretch's group is, once stood up (for the motels' lights).
  const groupOf = (k) => stream.chunks.get(k)?.group ?? null;

  function placeCar() {
    origin.follow(car.x, car.z);
    carObject.position.set(car.x - origin.x, car.y, car.z - origin.z);
    carObject.rotation.set(car.roll, -car.yaw, car.pitch, 'YZX');
    carObject.updateMatrixWorld();
  }

  // The eye: the driver's, the hood's, behind the car, or yours on foot.
  function placeCamera() {
    if (you.inCar) {
      const look = you.look;
      if (you.view === 'cabin') {
        camera.position.set(CAR.eye.x, CAR.eye.y, CAR.eye.z);
        camera.rotation.set(look.pitch - VIEW.pitch * D2R - car.pitch * 0.15, -Math.PI / 2 - look.yaw, -car.roll * 0.45);
      } else if (you.view === 'hood') {
        camera.position.set(1.0, 1.22, 0);
        camera.rotation.set(look.pitch, -Math.PI / 2 - look.yaw, 0);
      } else {
        camera.position.set(-7.5, 2.6, 0);
        camera.rotation.set(look.pitch - 0.1, -Math.PI / 2 - look.yaw, 0);
      }
      if (camera.parent !== carObject) carObject.add(camera);
      cabin.object.visible = you.view !== 'chase';
      body.visible = you.view === 'chase';
    } else {
      if (camera.parent !== scene) scene.add(camera);
      camera.position.set(you.x - origin.x, you.y + VIEW.eye, you.z - origin.z);
      camera.rotation.set(you.pitch, you.yaw, 0);
      cabin.object.visible = false;
      body.visible = true;
    }
    camera.updateMatrixWorld();
  }

  // On foot: the ground under you, and what stands at the motels.
  function groundAt(x, z, sGuess) {
    route.locate(x, z, sGuess, _p);
    route.frame(_p.s, _f);
    return { y: route.height(_p.s, _p.d, _f), s: _p.s };
  }
  function blocked(x, z, y) {
    // the motels' walls, posts, machines, parked cars: boxes in each lot's frame
    for (const { motel, group } of motels.values()) {
      if (!motel || !group) continue;
      const fr = motel.frame;
      const ox = group.position.x + origin.x + fr.position.x;
      const oz = group.position.z + origin.z + fr.position.z;
      const c = Math.cos(fr.rotation.y);
      const sn = Math.sin(fr.rotation.y);
      const dx = x - ox;
      const dz = z - oz;
      // (the frame is turned by rotation.y: into its own axes)
      const lx = dx * c - dz * sn;
      const lz = dx * sn + dz * c;
      for (const b of motel.solids) {
        if (lx > b.x0 - VIEW.reach && lx < b.x1 + VIEW.reach && lz > b.z0 - VIEW.reach && lz < b.z1 + VIEW.reach && y < motel.level + b.h) return true;
      }
    }
    // the car
    const ca = Math.cos(car.yaw);
    const sa = Math.sin(car.yaw);
    const rx = x - car.x;
    const rz = z - car.z;
    const along = rx * ca + rz * sa;
    const across = -rx * sa + rz * ca;
    return Math.abs(along) < 2.5 + VIEW.reach && Math.abs(across) < 0.95 + VIEW.reach;
  }
  function walk(dt, c) {
    you.yaw -= c.turn.yaw;
    you.pitch = Math.max(-1.3, Math.min(1.3, you.pitch - c.turn.pitch));
    const speed = c.run ? VIEW.run : VIEW.walk;
    const fx = -Math.sin(you.yaw);
    const fz = -Math.cos(you.yaw);
    const step = speed * dt;
    const mx = (fx * c.move.y - fz * c.move.x) * step;
    const mz = (fz * c.move.y + fx * c.move.x) * step;
    // each way on its own, so you slide along a wall
    for (const [ddx, ddz] of [[mx, 0], [0, mz]]) {
      const nx = you.x + ddx;
      const nz = you.z + ddz;
      const g = groundAt(nx, nz, you.s);
      if (Math.abs(g.y - you.y) < 0.6 && !blocked(nx, nz, g.y + 0.5)) {
        you.x = nx;
        you.z = nz;
        you.y = g.y;
        you.s = g.s;
      }
    }
  }

  function getOut() {
    if (!you.inCar || Math.abs(car.v) > VIEW.getOut) return false;
    car.v = 0;
    car.cruise = false;
    you.inCar = false;
    // out by the driver's door, facing the way the car faces
    const ca = Math.cos(car.yaw);
    const sa = Math.sin(car.yaw);
    you.x = car.x + ca * 0.2 + sa * 1.45;
    you.z = car.z + sa * 0.2 - ca * 1.45;
    const g = groundAt(you.x, you.z, car.s);
    you.y = g.y;
    you.s = g.s;
    you.yaw = -car.yaw - Math.PI / 2;
    you.pitch = 0;
    return true;
  }
  function nearCar() {
    const ca = Math.cos(car.yaw);
    const sa = Math.sin(car.yaw);
    const dx = car.x + sa * 1.2 - you.x;
    const dz = car.z - ca * 1.2 - you.z;
    return Math.hypot(dx, dz) < VIEW.nearCar;
  }
  function getIn() {
    if (you.inCar || !nearCar()) return false;
    you.inCar = true;
    you.look.yaw = 0;
    you.look.pitch = 0;
    return true;
  }

  // The motel you're at, if you're on its lot (for the HUD).
  function motelHere() {
    for (const { motel, group } of motels.values()) {
      if (!motel || !group) continue;
      const p = you.inCar ? car : you;
      const m = route.motelShapeOf(motel.site);
      route.locate(p.x, p.z, p.s ?? car.s, _p);
      route.frame(_p.s, _f);
      if (m.outside(_p.s, _p.d - _f.hm - route.lanesW) < 6) return motel;
    }
    return null;
  }

  // Settle where you start: grown round it, the car on its springs.
  stream.update(car.s, true);
  for (let i = 0; i < 240; i++) drive.step(1 / 120, { throttle: 0, brake: 0, steer: 0 }, null);
  stream.update(car.s, true);
  placeCar();

  const api = {
    scene,
    camera,
    route,
    car,
    you,
    weather: W,
    headlights,
    motels,
    motelLights,
    traffic,
    get kind() { return route.kind; },
    get s() { return you.inCar ? car.s : you.s; },
    get signal() { return signal; },
    // The act key here: get in, or get out (stopped).
    word() {
      if (you.inCar) return Math.abs(car.v) <= VIEW.getOut ? 'get out' : '';
      return nearCar() ? 'get in' : '';
    },
    act() {
      return you.inCar ? getOut() : getIn();
    },
    toggleHigh: () => headlights.toggleHigh(),
    cruise() {
      if (!you.inCar) return null;
      car.cruise = !car.cruise;
      if (car.cruise) car.setSpeed = Math.max(15, car.v);
      return car.cruise;
    },
    signalTo(side) { signal = signal === side ? null : side; },
    view() {
      const v = ['cabin', 'hood', 'chase'];
      you.view = v[(v.indexOf(you.view) + 1) % v.length];
      return you.view;
    },
    wipers: rain?.wipers ?? null,
    motelHere,
    // controls: { move: { x, y }, turn: { yaw, pitch }, run }
    update(dt, c) {
      clock += dt;
      if (you.inCar) {
        you.look.yaw = Math.max(-1.7, Math.min(1.7, you.look.yaw + c.turn.yaw));
        you.look.pitch = Math.max(-0.6, Math.min(0.5, you.look.pitch + c.turn.pitch));
        // let go, the head comes back to the road
        if (!c.turn.yaw && !c.turn.pitch) {
          you.look.yaw *= Math.exp(-dt * 1.5);
          you.look.pitch *= Math.exp(-dt * 1.5);
        }
        const want = { throttle: Math.max(0, c.move.y), brake: Math.max(0, -c.move.y), steer: c.move.x };
        let left = Math.min(dt, 0.1);
        while (left > 1e-6) {
          const h = Math.min(left, 1 / 120);
          drive.step(h, want, traffic ? traffic.ahead(car) : null);
          left -= h;
        }
      } else {
        walk(dt, c);
        car.v = 0;
      }
      stream.update(you.inCar ? car.s : you.s);
      placeCar();
      placeCamera();
      headlights.update(carObject);
      glows.length = 0;
      traffic?.update(clock, dt, camera);
      trees.update(you.inCar ? car.s : you.s);
      // the motels: each lot's stretch, its lamps, its flickering letter
      camera.getWorldPosition(_v);
      lampList.length = 0;
      near = null;
      for (const [k, m] of motels) {
        m.group = groupOf(k);
        if (m.group) {
          for (const l of m.lamps) {
            l.x = m.group.position.x + l.lx;
            l.y = l.ly;
            l.z = m.group.position.z + l.lz;
            lampList.push(l);
          }
          if (m.motel) {
            const c = _w.copy(m.motel.centre).applyMatrix4(m.motel.frame.matrix).add(m.group.position);
            const d = Math.hypot(c.x - _v.x, c.z - _v.z);
            if (!near || d < near.d) near = { motel: m.motel, group: m.group, d, at: c.clone() };
          }
        }
        const fl = m.motel?.flick;
        if (fl && clock > fl.next) {
          fl.state = !fl.state;
          fl.mat.map = fl.state ? fl.off : fl.on;
          fl.mat.needsUpdate = true;
          fl.next = clock + (fl.state ? 0.05 + Math.random() * 0.25 : 0.3 + Math.random() * 6);
        }
      }
      motelLights.update(_v, lampList);
      // what shiny things reflect: the motel you're at, or the road
      if (near && near.d < MOTEL_NEAR.reflect) {
        if (reflections.take(near.at, near.motel.site)) motelLights.reshadow();
      } else if (!near || near.d > MOTEL_NEAR.leave) {
        reflections.take(_w.copy(_v), 'road');
      }
      PUDDLE_UNIFORMS.uRain.value = W.rain;
      PUDDLE_UNIFORMS.uTime.value = clock;
      sky.update(clock, _v);
      moonLight.target.position.copy(_v);
      moonLight.position.copy(_v).addScaledVector(sky.moonDir, 100);
      rain?.update(clock, dt, _v, car.v, you.inCar, motelLights.lights, renderer.getDrawingBufferSize(_size).y);
      lamp += dt;
      const blink = !!signal && Math.floor(lamp * 1.6) % 2 === 0;
      cabin.update(car, { left: signal === 'left' && blink, right: signal === 'right' && blink, high: headlights.state.high }, api.radioText ?? '');
      api.blink = blink;
      glintMaterial().uniforms.uAir.value = DIM / W.sight;
    },
    radioText: '',
    blink: false,
    // Drawn in the forest's place, with its sky and air lent for the frame.
    draw(pipeline, aspect) {
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      if (you.inCar && you.view === 'cabin') mirror.draw(renderer, scene);
      // the lot's puddles: the scene again, from under the lot
      if (puddleMirror > 0 && near && near.d < MOTEL_NEAR.puddles) puddles.draw(scene, camera, near.motel.level + 0.045);
      else puddles.off();
      const kept = {
        zen: SKY.uZenith.value.clone(), hor: SKY.uHorizon.value.clone(), col: SKY.uSunColor.value.clone(), sun: SKY.uSunDir.value.clone(),
        night: SKY.uNight.value, haze: pipeline.haze, fogFar: pipeline.fogFar, fogFloor: pipeline.fogFloor, fogThin: pipeline.fogThin,
        mist: pipeline.groundMist, deck: DECK.uDeckCover.value, under: UNDER.uUnder.value,
      };
      SKY.uZenith.value.setRGB(...NIGHT_SKY.zenith);
      SKY.uHorizon.value.setRGB(...NIGHT_SKY.horizon);
      SKY.uSunColor.value.setRGB(0, 0, 0);
      SKY.uSunDir.value.copy(sky.moonDir);
      SKY.uNight.value = 1;
      pipeline.haze = DIM / W.sight / FOG;
      pipeline.fogFar = 1e7;
      pipeline.fogFloor = car.y;
      pipeline.fogThin = 0.012;
      pipeline.groundMist = null;
      DECK.uDeckCover.value = 0;
      UNDER.uUnder.value = 0;
      try {
        pipeline.render(scene, camera, VIEW.exposure, 1);
      } finally {
        SKY.uZenith.value.copy(kept.zen);
        SKY.uHorizon.value.copy(kept.hor);
        SKY.uSunColor.value.copy(kept.col);
        SKY.uSunDir.value.copy(kept.sun);
        SKY.uNight.value = kept.night;
        pipeline.haze = kept.haze;
        pipeline.fogFar = kept.fogFar;
        pipeline.fogFloor = kept.fogFloor;
        pipeline.fogThin = kept.fogThin;
        pipeline.groundMist = kept.mist;
        DECK.uDeckCover.value = kept.deck;
        UNDER.uUnder.value = kept.under;
      }
    },
    // Put everything away.
    close() {
      reflections.dispose();
      puddles.dispose();
      scene.traverse((o) => {
        if (o.isMesh && !o.userData.shared) o.geometry?.dispose();
      });
    },
  };
  // (stand where you start before the first frame is drawn)
  placeCamera();
  void CHUNK;
  return api;
}
