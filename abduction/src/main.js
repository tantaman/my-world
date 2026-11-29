// The remake's page: renderer, scene, the loop.
//
// Everything in the scene is made by a create(ctx) that returns
// { object, update(t) }; update reads t and nothing else it did not make
// itself. See PLAN.md section 6.
import { WebGPURenderer, Scene, PerspectiveCamera, NoToneMapping, PCFShadowMap, MathUtils, Vector3 } from 'three/webgpu';
import { params, has } from './params.js';
import { createClock, LENGTH, T, emi, ramp, clamp } from './timeline.js';
import { cameraAt } from './camera/path.js';
import { handheldAt } from './camera/handheld.js';
import { createPipeline, drawnFov } from './post/pipeline.js';
import { createHud } from './hud/hud.js';
import { createScatterLights, fogUniforms } from './weather/fog.js';
import { buildWorld } from './world.js';
import { texturesReady } from './materials/textures.js';
import { PUBLIC } from './words.js';
import { REHEARSAL, createRehearsal } from './rehearsal.js';

const started = performance.now();
const stage = document.getElementById('stage');
const title = document.getElementById('title');
const statsEl = document.getElementById('stats');
// The title card's line under Play: what the page is getting ready, until it is.
const status = document.getElementById('status');
const say = (text) => { status.textContent = text; };

const renderer = new WebGPURenderer({ antialias: false, trackTimestamp: params.stats, forceWebGL: params.webgl });
await renderer.init();
renderer.toneMapping = NoToneMapping;
// Counted over the whole frame (shadow maps, the mirror, the scene, the passes after it).
renderer.info.autoReset = false;
renderer.shadowMap.enabled = has('shadows');
renderer.shadowMap.type = PCFShadowMap;
stage.prepend(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(95, 4 / 3, 0.1, 3000);
camera.layers.enable(1);   // layer 1: things the mirror in the ground leaves out (rain)
scene.add(camera);

const scatterLights = createScatterLights();
const world = await buildWorld({ scene, camera, renderer, scatterLights, params, has });
// Nothing is drawn half-dressed: every photo texture asked for while building has come.
await texturesReady((done, total) => say(`LOADING ${done}/${total}`));

const post = createPipeline(renderer, scene, camera, {
  raw: params.raw, scatterLights, fogDensity: fogUniforms.density, has,
});

const hud = params.raw ? null : createHud(document.getElementById('hud'), stage);
if (params.raw) document.getElementById('hud').remove();

if (params.ref) {
  const img = document.getElementById('ref');
  img.src = `./reference/stills/${params.ref}.jpg`;
  img.style.display = 'block';
}

// Size: the stage's pixels, times ?scale (or the title card's "lighter").
// Shown to others, the picture is capped at the size it is compared at, so
// a large or dense screen does not ask more of the card than that.
const MAX_WIDTH = PUBLIC && params.scale === 1 ? 1440 : Infinity;
let renderScale = params.scale;
let lastW = 0;
let lastH = 0;
function resize() {
  const w = Math.max(64, Math.min(MAX_WIDTH * renderScale, Math.round(stage.clientWidth * devicePixelRatio * renderScale)));
  const h = Math.round((w * 3) / 4);
  if (w === lastW && h === lastH) return;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  lastW = w;
  lastH = h;
}

const clock = createClock(params.t);
let audio = null;
// The size the take is to be drawn at (the title card's "lighter" makes it smaller).
let playScale = params.scale;
// Resolves when the sound can start the moment Play is pressed.
let soundReady = Promise.resolve();
const playButtons = [document.getElementById('play'), document.getElementById('play-light')];
if (params.t != null || params.mute) {
  title.remove();
  if (params.t == null) clock.start(null);
} else {
  // On the private page, the original's own sound where reference/ has it
  // (audio/original.js), fetched now so that Play need not wait; ours
  // otherwise, and always on the page built to be shown. Vite's mode is
  // written out here rather than PUBLIC so that that build drops the module.
  const recorded = import.meta.env.MODE !== 'publish' && !params.ours
    ? import('./audio/original.js').then((m) => m.loadOriginal())
    : null;
  // The sound's code is fetched now too, and the sound made ready to start
  // (audio/mix.js, prepareMix), for the same reason.
  const mixing = import('./audio/mix.js');
  const prepared = Promise.all([mixing, recorded]).then(([m, take]) => m.prepareMix({ recorded: take }));
  soundReady = prepared.catch((err) => console.warn('the sound could not be made ready before Play:', err));
  let starting = false;
  const play = async (scale) => {
    if (starting) return;
    starting = true;
    renderScale = playScale = scale;
    // (The title card stays up until the take's first frame is drawn.)
    const { createMix } = await mixing;
    audio = await createMix({ recorded, ctx: await prepared.catch(() => undefined) });
    clock.start(audio.ctx, audio.startTime);
  };
  playButtons[0].addEventListener('click', () => play(params.scale));
  playButtons[1].addEventListener('click', () => play(params.scale * 0.6));
}
// At the end, a way to watch it again.
const again = document.getElementById('again');
document.getElementById('replay').addEventListener('click', () => location.reload());



// The camera: path, then the hand holding it, or flown by hand with ?free.
const view = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 95 };
const hand = { up: 0, side: 0, yaw: 0, pitch: 0, roll: 0 };
const _dir = new Vector3();
const _right = new Vector3();
let freeSeeded = false;
const free = params.free ? (await import('./camera/free.js')).createFree(renderer.domElement, view) : null;

function placeCamera(t) {
  if (!free || !freeSeeded) { cameraAt(t, view); freeSeeded = true; }
  if (free) free.update(view);
  handheldAt(t, hand);
  if (params.cam) {
    const [x, y, z, yaw = view.yaw, pitch = view.pitch, fov = view.fov] = params.cam;
    Object.assign(view, { x, y, z, yaw, pitch, fov });
    for (const k in hand) hand[k] = 0;
  }
  const yaw = MathUtils.degToRad(view.yaw + hand.yaw);
  const pitch = MathUtils.degToRad(view.pitch + hand.pitch);
  _dir.set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
  _right.set(-Math.sin(yaw), 0, Math.cos(yaw));
  camera.position.set(view.x, view.y + hand.up, view.z).addScaledVector(_right, hand.side);
  camera.up.set(0, 1, 0);
  camera.lookAt(camera.position.x + _dir.x, camera.position.y + _dir.y, camera.position.z + _dir.z);
  camera.rotateZ(MathUtils.degToRad(hand.roll));
  camera.fov = params.cam ? view.fov : drawnFov(view.fov);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// While the title card is up, the take is not shown: it is rehearsed behind
// the card (rehearsal.js), and Play waits for that and for the sound.
const waiting = () => params.t == null && !params.capture && !clock.running;
let rehearsal = null;
let rehearsed = false;
if (waiting()) {
  // The sky's light is drawn into its cube once, on the first update: that is
  // done now, before the rehearsal starts leaving out of the picture whatever
  // has not been compiled yet (light/environment.js).
  placeCamera(0);
  world.update(0);
  rehearsal = createRehearsal({
    renderer,
    draw(t, small) {
      renderScale = small ? playScale * REHEARSAL.scale : playScale;
      frame(t);
    },
    onProgress: (p) => say(`GETTING THE PICTURE READY ${Math.floor(p * 100)}%`),
  });
  Promise.all([rehearsal.ready, soundReady]).then(() => {
    console.info(`ready to play ${(performance.now() - started).toFixed(0)} ms after start`);
    rehearsal = null;
    rehearsed = true;
    // (?free starts where the camera's path starts, not where the rehearsal left it.)
    freeSeeded = false;
    // (Hidden, not removed, so the card does not shift under the pointer.)
    status.style.visibility = 'hidden';
    for (const b of playButtons) b.disabled = false;
  });
}

// The picture at time t: the scene and everything after it, not the overlay.
function frame(t) {
  renderer.info.reset();
  resize();
  placeCamera(t);
  world.update(t);
  const g = params.raw ? 0 : clamp((t - T.glitch[0]) / (T.glitch[1] - T.glitch[0]));
  // The picture darkens from early in the glitch (the original's is well down by 71.5 s).
  const black = params.raw ? 0 : ramp(t, T.glitch[0] + 0.1, T.black);
  post.update(t, { emi: params.raw ? 0 : emi(t), glitch: t >= T.glitch[0] && t < LENGTH ? Math.max(g, 0.001) : 0, black });
  post.render();
}

// One frame of the take at time t, with the overlay.
function draw(t) {
  frame(t);
  if (hud) {
    const levels = audio ? audio.levels() : [0.25 + 0.05 * Math.sin(t * 7), 0.22 + 0.05 * Math.sin(t * 5.3)];
    const hudFade = t > T.black ? 1 - ramp(t, LENGTH - 0.2, LENGTH) : 1;
    hud.update(t, renderer.domElement.height, view.fov, levels[0], levels[1], hudFade);
  }
}

// ?stats: frame time on the page's clock, and on the card's where it can say.
let frames = 0;
let lastFrameMs = performance.now();
let frameMs = 16;
let gpuMs = 0;
function stats(t) {
  const now = performance.now();
  frameMs = frameMs * 0.9 + (now - lastFrameMs) * 0.1;
  lastFrameMs = now;
  if (frames % 15 !== 0) return;
  if (renderer.backend.trackTimestamp) {
    renderer.resolveTimestampsAsync('render').then(() => { gpuMs = renderer.info.render.timestamp; }).catch(() => {});
  }
  const info = renderer.info;
  statsEl.style.display = 'block';
  statsEl.textContent = `t ${t.toFixed(2)}  ${frameMs.toFixed(1)} ms  ${(1000 / frameMs).toFixed(0)} fps` +
    `${gpuMs ? `  gpu ${gpuMs.toFixed(1)} ms` : ''}\n` +
    `draws ${info.render.drawCalls}  tris ${(info.render.triangles / 1e6).toFixed(2)}M\n` +
    `${renderer.domElement.width}x${renderer.domElement.height}  ${renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'}`;
}

// Frames drawn at a fixed time before a still is taken.
const STILL_FRAMES = 3;

if (params.capture) {
  // tools/capture.mjs draws each frame itself, and waits for it to be shown.
  window.__drawAt = (t) => new Promise((done) => {
    draw(t);
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  });
  window.__ready = true;
} else {
  renderer.setAnimationLoop(() => {
    if (rehearsal?.step()) return;
    if (waiting()) return;
    const t = clock.now();
    const programs = renderer.info.memory.programs;
    draw(t);
    // A shader written during the take is a stall in it: the rehearsal missed it.
    if (rehearsed && renderer.info.memory.programs > programs) {
      console.warn(`t ${t.toFixed(2)}: ${renderer.info.memory.programs - programs} shaders made during the take (rehearsal.js missed them)`);
    }
    if (params.t == null && t >= LENGTH && again.hidden) again.hidden = false;
    frames++;
    if (frames === 1) {
      // The title card goes as the picture comes, so there is no black between.
      title.remove();
      console.info(`first frame drawn ${(performance.now() - started).toFixed(0)} ms after start`);
    }
    if (params.stats) stats(t);
    if ((params.still || params.shot) && frames === STILL_FRAMES) {
      window.__ready = true;
      renderer.setAnimationLoop(null);
    }
  });
}
window.__frames = () => frames;
// What tools/bench.mjs reads.
window.__bench = () => ({
  frameMs, gpuMs, drawCalls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles,
  size: `${renderer.domElement.width}x${renderer.domElement.height}`, backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
});
// For poking at from the console.
window.__abduction = { scene, camera, renderer, world, post };
