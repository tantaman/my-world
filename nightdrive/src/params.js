// The only place that reads the URL. Everything else asks this module.
//
//   ?road=back           interstate (the default) or back: a two-lane county road
//   ?seed=7              which road: every seed grows its own
//   ?at=12000            start this many metres down it
//   ?speed=31            start at this speed (m/s; 31 is about 70 mph; by default the road's own)
//   ?weather=clear       clear | mist | rain | fog
//   ?moon=0.7            how much moon: 0 none (stars and the Milky Way), 1 full
//   ?hour=2.75           the clock on the dash, and how far the night has gone
//   ?high                high beams on from the start
//   ?view=cabin          cabin | hood | chase
//   ?look=yaw,pitch      turn the driver's head (degrees)
//   ?oncoming=90         put a car this far ahead on the other carriageway (for a still)
//   ?ahead=60            put a truck this far ahead in our lane (for a still)
//   ?behind=40           put a car this far behind, in the left lane, coming past (for a still)
//   ?wipe=0.3            where the wipers are in their sweep at a still (0..1), and drops on the glass
//   ?scale=0.5           draw smaller (software rendering is slow)
//   ?stats               frame time, draw calls, triangles
//   ?mute                no sound, and no title card
//   ?shot                stop after a few frames and set window.__ready (tools/look.mjs)
//   ?webgl               WebGPURenderer's WebGL 2 backend (headless Chromium here
//                        has no WebGPU that can draw to a canvas)
//   ?no=bloom,scatter    leave parts out, to see what each looks like and costs:
//                        bloom scatter shadows trees rain drops grain sky traffic
//                        glints signs cabin
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) && q.get(k) !== '' && Number.isFinite(+q.get(k)) ? +q.get(k) : d);
const list = (k) => (q.get(k) ?? '').split(',').filter(Boolean);

const WEATHERS = ['clear', 'mist', 'rain', 'fog'];
const ROADS = ['interstate', 'back'];
const VIEWS = ['cabin', 'hood', 'chase'];

export const params = {
  road: ROADS.includes(q.get('road')) ? q.get('road') : 'interstate',
  seed: num('seed', 60),
  at: num('at', 4200),
  speed: q.has('speed') ? num('speed', 29) : null,
  weather: WEATHERS.includes(q.get('weather')) ? q.get('weather') : 'clear',
  moon: Math.min(1, Math.max(0, num('moon', 0.62))),
  hour: num('hour', 2.75),
  high: q.has('high'),
  view: VIEWS.includes(q.get('view')) ? q.get('view') : 'cabin',
  look: q.has('look') ? list('look').map(Number) : [0, 0],
  oncoming: q.has('oncoming') ? num('oncoming', 90) : null,
  ahead: q.has('ahead') ? num('ahead', 60) : null,
  behind: q.has('behind') ? num('behind', 40) : null,
  wipe: q.has('wipe') ? num('wipe', 0.3) : null,
  scale: Math.min(2, Math.max(0.1, num('scale', 1))),
  stats: q.has('stats'),
  mute: q.has('mute'),
  shot: q.has('shot'),
  webgl: q.has('webgl'),
  no: new Set(list('no')),
};

export const has = (part) => !params.no.has(part);
