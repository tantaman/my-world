// The take rehearsed once, out of sight behind the title card, so that the
// first time through is as smooth as the second.
//
// Three.js writes a shader the first time something is drawn with it, and
// the browser then compiles it for the graphics card (on a Mac, for Metal),
// one after another. Left to the take itself, that happened in front of the
// viewer: on a first visit the first frame came about 9 s after Play, with
// the sound already going, and the car, the saucer and its beam each froze
// the picture for up to seconds as they first came into view. The browser
// keeps what it has compiled, on disk, which is why a second visit was smooth.
//
// So while the title card is up, the whole frame (shadows, mirror, scene,
// bloom, lens) is asked for at moments a step apart from start to end, and at
// each still's time, which catches the short things (the strikes): small, and
// with nothing actually drawn, so a moment costs the card next to nothing.
// Every pipeline that asks for is compiled side by side with the others, as
// three.js's compileAsync() does, not in turn. Once they are all ready, t = 0
// is drawn once at full size, as it will be shown.
//
// Measured headless on an M5 Pro through WebGPU (120 pipelines): with nothing
// cached by the browser or by macOS, ready to play about 4 s after the page
// opened (22 s with the pipelines compiled in turn); with them cached, about
// 3 s, most of it three.js writing the shaders in script (1.4 s) and the
// world being built (0.5 s). Either way the first frame then came within
// 80 ms of Play, and no frame of the take took over 100 ms.
import { STILLS } from './stills.js';
import { LENGTH } from './timeline.js';

export const REHEARSAL = {
  step: 0.5,      // s of the take between moments drawn (every pipeline came in at 0.25 too)
  scale: 0.25,    // of the picture's size while rehearsing (the canvas has a floor of 64 px)
  budget: 12,     // ms of drawing moments in one animation frame, after the first
};

// The moments drawn small, in order: every `step` seconds and each still's.
export function rehearsalTimes(length = LENGTH, stills = STILLS, step = REHEARSAL.step) {
  const times = new Set();
  for (let t = 0; t < length; t += step) times.add(Math.round(t * 1000) / 1000);
  for (const [, t] of stills) times.add(t);
  return [...times].sort((a, b) => a - b);
}

// renderer: the WebGPURenderer. draw(t, small): the whole frame at t, small or
// at its full size. onProgress(0..1). Call step() once an animation frame
// while it returns true; `ready` resolves when the take can be played.
export function createRehearsal({ renderer, draw, onProgress }) {
  const times = rehearsalTimes();
  let next = 0;
  let shown = 0;
  let done = null;
  const ready = new Promise((resolve) => { done = resolve; });
  const parallel = compileSideBySide(renderer);
  const from = performance.now();
  // starting → drawing → compiling → last → finishing → done
  let state = 'starting';

  const progress = () => {
    // Drawing the moments is quick; most of a first visit is the compiling.
    const p = 0.2 * (next / times.length) + 0.8 * (parallel ? parallel.share() : next / times.length);
    shown = Math.max(shown, Math.min(p, 0.99));
    onProgress(shown);
  };

  return {
    ready,
    step() {
      // (The first moment writes most of the shaders, a second or more of
      // script: the card's 0% is shown before it, not after.)
      if (state === 'starting') state = 'drawing';
      else if (state === 'drawing') {
        const begun = performance.now();
        do draw(times[next++], true);
        while (next < times.length && performance.now() - begun < REHEARSAL.budget && nextFrame(renderer));
        if (next === times.length) {
          state = 'compiling';
          Promise.resolve(parallel?.settled()).then(() => { state = 'last'; });
        }
      } else if (state === 'last') {
        state = 'finishing';
        // Anything still missing is compiled here, in turn; nothing should be.
        draw(0, false);
        cardDone(renderer).then(() => {
          console.info(`rehearsed ${times.length} moments in ${(performance.now() - from).toFixed(0)} ms` +
            (parallel ? `, ${parallel.count()} pipelines compiled side by side` : ''));
          onProgress(1);
          state = 'done';
          done();
        });
      }
      if (state !== 'finishing' && state !== 'done') progress();
      return state !== 'done';
    },
  };
}

// From now until settled(), pipelines are made side by side and nothing is
// drawn: what three.js's compileAsync() does for one scene and camera, here
// for every draw, nested ones (shadows, mirror, the passes after the scene)
// included. Everything else a draw does still happens (textures go to the
// card, targets are made), but with nothing drawn, a moment costs the card
// next to nothing. That is not public API, so where it is not there, null,
// and pipelines are made in turn as each moment is drawn.
function compileSideBySide(renderer) {
  const pipelines = renderer._pipelines;
  if (typeof pipelines?.getForRender !== 'function' || typeof pipelines.updateForRender !== 'function' ||
    typeof pipelines.isReady !== 'function') return null;
  const inTurn = pipelines.updateForRender;
  const isReady = pipelines.isReady;
  const asked = [];
  let made = 0;
  let counted = 0;
  pipelines.updateForRender = (renderObject) => {
    pipelines.getForRender(renderObject, asked);
    for (; counted < asked.length; counted++) asked[counted].then(() => { made++; });
  };
  pipelines.isReady = () => false;
  return {
    share: () => (asked.length ? made / asked.length : 0),
    count: () => asked.length,
    async settled() {
      while (made < asked.length) await Promise.all(asked);
      pipelines.updateForRender = inTurn;
      pipelines.isReady = isReady;
    },
  };
}

// Three.js runs some passes that draw into a target of their own (the
// scene's, the mirror's, the bloom's) once per frame of its animation loop,
// so a second moment drawn in the same frame would only rerun the lens and
// ask for nothing new. Between moments drawn in one frame, its frame is moved
// on by hand. Not public API either: where it is not there, false, and one
// moment is drawn a frame.
function nextFrame(renderer) {
  const frame = renderer._nodes?.nodeFrame;
  if (typeof frame?.update !== 'function') return false;
  frame.update();
  return true;
}

// Resolves once the graphics card has finished everything asked of it so far,
// so that "ready" means ready.
function cardDone(renderer) {
  const backend = renderer.backend;
  if (backend.device) return backend.device.queue.onSubmittedWorkDone();
  const gl = backend.gl;
  if (!gl) return Promise.resolve();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return new Promise((resolve) => {
    const poll = () => {
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(poll, 4); return; }
      gl.deleteSync(sync);
      resolve();
    };
    poll();
  });
}
