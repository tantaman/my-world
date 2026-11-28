// The night drive's page: renderer, scene, the loop.
//
// The world is grown along the road as the car goes (world/stream.js); the
// scene is drawn round an origin that follows the car (world/origin.js);
// the car drives itself on cruise until you take the wheel (car/drive.js).
import { WebGPURenderer, Scene, PerspectiveCamera, NoToneMapping, PCFShadowMap, Group, Color, DirectionalLight, Vector3, Mesh } from 'three/webgpu';
import { fog } from 'three/tsl';
import { params, has } from './params.js';
import { Route } from './route/road.js';
import { createOrigin } from './world/origin.js';
import { createStream } from './world/stream.js';
import { buildCorridor } from './world/corridor.js';
import { createCorridorMaterial } from './materials/corridor.js';
import { texturesReady } from './materials/textures.js';
import { createDrive, CAR } from './car/drive.js';
import { createInput, KEYS } from './car/input.js';
import { createHeadlights } from './car/headlights.js';
import { createCabin } from './car/cabin.js';
import { setWeather, WEATHERS } from './sky/weather.js';
import { fogUniforms, fogFactor, createScatterLights } from './sky/fog.js';
import { createSky } from './sky/sky.js';
import { createEnvironment } from './sky/environment.js';
import { createPipeline } from './post/pipeline.js';
import { createWipers } from './post/windshield.js';
import { createWorld } from './world/index.js';
import { createMirror, CABIN_LAYER } from './car/mirror.js';

const started = performance.now();
const stage = document.getElementById('stage');
const title = document.getElementById('title');
const statsEl = document.getElementById('stats');
const hint = document.getElementById('hint');
const toastEl = document.getElementById('toast');

function fail(e) {
  console.error(e);
  window.__failed = String(e?.message ?? e);
}
addEventListener('error', (e) => fail(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

const renderer = new WebGPURenderer({ antialias: false, forceWebGL: params.webgl });
await renderer.init();
renderer.toneMapping = NoToneMapping;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = has('shadows');
renderer.shadowMap.type = PCFShadowMap;
stage.prepend(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0, 0, 0);
const camera = new PerspectiveCamera(54, 16 / 9, 0.05, 6000);

// The road, and the world grown along it.
const route = new Route(params.seed, params.road);
const origin = createOrigin();
const stream = createStream({ scene, origin, route });
const groundMaterial = createCorridorMaterial(route);
stream.add({
  name: 'ground',
  build(k) {
    const { geometry } = buildCorridor(route, k);
    const mesh = new Mesh(geometry, groundMaterial);
    mesh.receiveShadow = true;
    mesh.name = 'ground';
    return { objects: [mesh] };
  },
});

// The weather, the air and the sky.
let weatherKind = params.weather;
let weather = setWeather(weatherKind);
fogUniforms.density.value = weather.fog;
scene.fogNode = fog(fogUniforms.colour, fogFactor());
const scatterLights = createScatterLights();
const sky = has('sky') ? createSky({ seed: params.seed, moon: params.moon }) : null;
if (sky) scene.add(sky.object);
const environment = sky ? createEnvironment({ renderer, scene, sky }) : null;
const moonLight = new DirectionalLight(new Color(0.72, 0.8, 1.0), 0);
scene.add(moonLight, moonLight.target);
// The moon's shadow, only round the car: what keeps its light off the dash
// (the roof is over it) but lets it in through the side windows.
if (has('shadows')) {
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(512, 512);
  const c = moonLight.shadow.camera;
  c.left = c.bottom = -3.5;
  c.right = c.top = 3.5;
  c.near = 90;
  c.far = 110;
  moonLight.shadow.bias = -0.002;
  moonLight.shadow.normalBias = 0.02;
}

// The car.
const drive = createDrive({ route, start: params.at, speed: params.speed ?? route.speed });
const car = drive.car;
const carObject = new Group();
carObject.name = 'car';
scene.add(carObject);
const cabin = has('cabin') ? createCabin() : null;
if (cabin) {
  carObject.add(cabin.object);
  cabin.object.traverse((o) => o.layers.set(CABIN_LAYER));
}
moonLight.shadow.camera.layers.enable(CABIN_LAYER);
camera.layers.enable(CABIN_LAYER);
const mirror = cabin && has('mirror') ? createMirror({ renderer, scene, carObject }) : null;
if (mirror) cabin.mirror(mirror.texture, mirror.share);
// The cabin's own surfaces see little of the sky (the roof is over them).
if (environment && cabin) {
  cabin.object.traverse((o) => {
    if (o.material?.userData.inside) o.material.envMap = scene.environment;
  });
}

camera.rotation.order = 'YXZ';
carObject.add(camera);
const headlights = createHeadlights({ scene, has });
if (params.high) headlights.state.high = true;

// Everything else along the road: trees, roadside, signs, traffic.
const world = await createWorld({ scene, route, origin, stream, scatterLights, has, params, car });

const post = createPipeline(renderer, scene, camera, { scatterLights, has });
const wipers = createWipers(post.glass);
if (weather.rain > 0) wipers.set('on');

// One-press actions.
let view = params.view;
let audio = null;
let signal = null;      // 'left' | 'right' | null
let radioText = '';
function toast(text) {
  toastEl.textContent = text;
  toastEl.style.opacity = 1;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { toastEl.style.opacity = 0; }, 1600);
}
const actions = {
  cruise() { car.cruise ? (car.cruise = false) : (car.cruise = true, car.setSpeed = Math.max(15, car.v)); toast(car.cruise ? `CRUISE ${Math.round(car.setSpeed * 2.237)} MPH` : 'CRUISE OFF'); },
  high() { headlights.toggleHigh(); },
  radio() { audio?.radio.next(); },
  radioOff() { audio?.radio.off(); },
  wipers() { wipers.cycle(); toast(`WIPERS ${wipers.mode.toUpperCase()}`); },
  left() { signal = signal === 'left' ? null : 'left'; },
  right() { signal = signal === 'right' ? null : 'right'; },
  view() { const v = ['cabin', 'hood', 'chase']; view = v[(v.indexOf(view) + 1) % v.length]; toast(view.toUpperCase()); },
  mute() { audio?.toggle(); },
};
const input = createInput(renderer.domElement, actions);
document.getElementById('keys').innerHTML = KEYS.map(([k, what]) => `<div><b>${k}</b> ${what}</div>`).join('');

// Weather on the title card.
const weatherButtons = [...document.querySelectorAll('#weather button')];
function chooseWeather(kind) {
  weatherKind = kind;
  weather = setWeather(kind);
  fogUniforms.density.value = weather.fog;
  environment?.redraw();
  wipers.set(weather.rain > 0 ? 'on' : 'off');
  if (post.glass) post.glass.uniforms.wetSince.value = weather.rain > 0 ? clock : -1000;
  for (const b of weatherButtons) b.setAttribute('aria-pressed', String(b.dataset.w === kind));
}
for (const b of weatherButtons) b.addEventListener('click', () => chooseWeather(b.dataset.w));
// The road: a different road is a different world, so it reloads with it.
for (const b of document.querySelectorAll('#road button')) {
  b.setAttribute('aria-pressed', String(b.dataset.r === route.kind));
  b.addEventListener('click', () => {
    if (b.dataset.r === route.kind) return;
    const q = new URLSearchParams(location.search);
    q.set('road', b.dataset.r);
    q.set('weather', weatherKind);
    location.search = q.toString();
  });
}

// Size: the stage's pixels times ?scale (or "lighter").
let renderScale = params.scale;
let lastW = 0;
let lastH = 0;
function resize() {
  const w = Math.max(64, Math.round(stage.clientWidth * Math.min(devicePixelRatio, 2) * renderScale));
  const h = Math.max(64, Math.round(stage.clientHeight * Math.min(devicePixelRatio, 2) * renderScale));
  if (w === lastW && h === lastH) return;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  lastW = w;
  lastH = h;
}

// Placing the car and the eye.
const _moon = new Vector3();
// The eye looks a little down the road, as a driver's does: the gauges at the frame's foot.
const VIEW_PITCH = (2.2 * Math.PI) / 180;
function placeCar() {
  origin.follow(car.x, car.z);
  carObject.position.set(car.x - origin.x, car.y, car.z - origin.z);
  carObject.rotation.set(car.roll, -car.yaw, car.pitch, 'YZX');
  const look = input.look;
  const yaw = ((params.look[0] ?? 0) + look.yaw) * Math.PI / 180;
  const pitch = ((params.look[1] ?? 0) + look.pitch) * Math.PI / 180;
  if (view === 'cabin') {
    // The head rides the car, but steadies against its roll and the road's buzz.
    const E = CAR.eye;
    camera.position.set(E.x, E.y, E.z);
    camera.rotation.set(pitch - VIEW_PITCH - car.pitch * 0.15, -Math.PI / 2 - yaw, -car.roll * 0.45);
  } else if (view === 'hood') {
    camera.position.set(1.0, 1.22, 0);
    camera.rotation.set(pitch, -Math.PI / 2 - yaw, 0);
  } else {
    camera.position.set(-7.5, 2.6, 0);
    camera.rotation.set(pitch - 0.1, -Math.PI / 2 - yaw, 0);
  }
  if (cabin) cabin.object.visible = view !== 'chase';
  world.carBody?.(view === 'chase', carObject);
  camera.updateMatrixWorld();
  if (post.glass) post.glass.uniforms.look.value.set(view === 'cabin' ? yaw : 0, view === 'cabin' ? pitch - VIEW_PITCH : 0);
  // The moon's light, from its direction, on what is round the car.
  if (sky) {
    _moon.copy(sky.moonDir);
    const strength = params.moon * 0.26 * Math.max(0, Math.min(1, sky.moonDir.y * 5)) * (1 - weather.cloud * 0.85);
    moonLight.intensity = strength;
    moonLight.target.position.copy(carObject.position);
    moonLight.position.copy(carObject.position).addScaledVector(_moon, 100);
  }
}

let clock = 0;
let frames = 0;
const clockText = (h) => {
  const hh = Math.floor(h) % 12 || 12;
  const mm = String(Math.floor((h % 1) * 60)).padStart(2, '0');
  return `${String(hh).padStart(2, ' ')}:${mm}`;
};
let lastMs = performance.now();
let frameMs = 16;
const FIXED = 1 / 120;
let accum = 0;
let lampTimer = 0;

function simulate(dt) {
  const want = input.read();
  accum += Math.min(dt, 0.1);
  while (accum >= FIXED) {
    drive.step(FIXED, want, world.trafficAhead?.(car));
    accum -= FIXED;
  }
}

function frame(dt) {
  renderer.info.reset();
  clock += dt;
  resize();
  if (!params.shot) simulate(dt);
  stream.update(car.s);
  fogUniforms.floor.value = car.y;
  placeCar();
  scatterLights.begin();
  headlights.update(carObject, scatterLights);
  world.update(clock, dt, camera);
  scatterLights.end();
  sky?.update(clock, camera);
  environment?.update();
  wipers.update(clock, () => audio?.wiper());
  if (post.glass) post.glass.uniforms.speed.value = car.v;
  lampTimer += dt;
  const blink = signal && Math.floor(lampTimer * 1.6) % 2 === 0;
  // The radio's display: its station, or the clock when it is off, as a car radio does.
  radioText = audio?.radio.text || clockText(params.hour + clock / 3600);
  cabin?.update(car, { left: signal === 'left' && blink, right: signal === 'right' && blink, high: headlights.state.high }, radioText);
  audio?.update(dt, car, { blink, rain: weather.rain, wipers: wipers.mode, wet: weather.wet });
  if (view === 'cabin') mirror?.draw();
  post.update(clock);
  post.render();
}

// For a still (?shot): drive a few seconds there first, without drawing, so
// everything round it is grown and the car has settled on its springs.
if (params.shot) {
  stream.update(car.s, true);
  for (let i = 0; i < 240; i++) drive.step(FIXED, { throttle: 0, brake: 0, steer: 0 }, null);
  stream.update(car.s, true);
  if (post.glass) {
    post.glass.uniforms.wetSince.value = -1000;
    clock = 40;
    if (params.wipe != null) {
      // Drops that have gathered since the last sweep, the blades part way through the next.
      post.glass.uniforms.sweepA.value = clock - params.wipe * 1.15;
      post.glass.uniforms.sweepB.value = clock - 6;
    }
  }
} else {
  stream.update(car.s, true);
}
await texturesReady();
if (post.glass && weather.rain > 0 && !params.shot) post.glass.uniforms.wetSince.value = -1000;
for (const b of weatherButtons) b.setAttribute('aria-pressed', String(b.dataset.w === weatherKind));

// While the title card is up, the first picture's shaders compile behind it.
let running = false;
const startDriving = async (scale) => {
  if (running) return;
  running = true;
  renderScale = scale;
  title.remove();
  if (!params.mute) {
    try {
      const { createMix } = await import('./audio/mix.js');
      audio = await createMix({ seed: params.seed, vehicles: () => world.traffic?.vehicles ?? [] });
    } catch (e) { console.warn('no sound:', e); }
  }
  hint.hidden = false;
  hint.textContent = 'On cruise. Steer to take the wheel · C cruise · H high beams · R radio · I wipers · V view · drag to look';
  setTimeout(() => { hint.style.opacity = 0; }, 9000);
};
document.getElementById('go').addEventListener('click', () => startDriving(params.scale));
document.getElementById('go-light').addEventListener('click', () => startDriving(params.scale * 0.6));
if (params.shot || params.mute) { title.remove(); running = true; }

placeCar();
headlights.update(carObject, scatterLights);
// While the title card is up: the shaders compile, then one frame of the
// road is drawn behind it, so the card sits over the night it opens onto.
renderer.compileAsync(scene, camera).then(() => {
  if (!running) { resize(); frame(0); }
}).catch(() => {});

function stats() {
  const info = renderer.info;
  statsEl.style.display = 'block';
  statsEl.textContent = `${frameMs.toFixed(1)} ms  ${(1000 / frameMs).toFixed(0)} fps\n` +
    `draws ${info.render.drawCalls}  tris ${(info.render.triangles / 1e6).toFixed(2)}M\n` +
    `${renderer.domElement.width}x${renderer.domElement.height}  ${renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'}\n` +
    `s ${(car.s / 1000).toFixed(2)} km  ${(car.v * 2.237).toFixed(0)} mph  ${car.surface}`;
}

const STILL_FRAMES = 3;
renderer.setAnimationLoop(() => {
  if (!running) return;
  const now = performance.now();
  const dt = params.shot ? 1 / 60 : Math.min(0.1, (now - lastMs) / 1000);
  frameMs = frameMs * 0.9 + (now - lastMs) * 0.1;
  lastMs = now;
  try {
    frame(dt);
  } catch (e) {
    fail(e);
    renderer.setAnimationLoop(null);
    return;
  }
  frames++;
  if (frames === 1) console.info(`first frame drawn ${(performance.now() - started).toFixed(0)} ms after start`);
  if (params.stats && frames % 15 === 0) stats();
  if (params.shot && frames === STILL_FRAMES) {
    window.__ready = true;
    renderer.setAnimationLoop(null);
  }
});

window.__info = () => `s=${car.s.toFixed(0)} v=${car.v.toFixed(1)} draws=${renderer.info.render.drawCalls} tris=${(renderer.info.render.triangles / 1e6).toFixed(2)}M`;
window.__drive = { scene, camera, renderer, route, car, post, world, headlights };
