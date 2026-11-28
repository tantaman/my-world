// How a station under the street is lit.
//
// Nothing shines down on a Metro platform. The lamps are in rows along the
// station, hidden, and throw their light up onto the vault: a row along each
// wall's foot, in the gap behind a parapet, where the vault comes down past
// it; where two tracks run side by side, a row between them, on a low wall;
// and where the platform is between the tracks instead, the pylons down its
// middle shine upward too. The vault is pale concrete, and what you see by
// is the light it gives back: onto the platform, onto the trains, and onto
// itself, which is why its crown isn't dark.
//
// So that is what is worked out here, across the station (a station is the
// same all the way along, so it's done in its cross-section, and a row of
// lamps is a line of light whose brightness falls off with distance, not
// with its square):
//
//   roomLight(room) -> light
//     lamps    the rows: `kind` ('foot', 'between' or 'pylons'), { c, y }
//              where (m across the level, m up in the world), { ac, ay }
//              which way they throw their light and `beam` how narrowly,
//              and `col`, how much and what colour
//     strips   the vault cut into STRIPS strips round its arch: P, their
//              edges ([c, y] each, one more than there are strips), and B,
//              what each gives back ([r, g, b]) once the light has gone
//              round a few times between the vault and the floor
//     floor    what the floor gives back up, on average
//     vault    what the vault gives back, on average round its arch
//   lit(light, c, y, n, out, seen)
//     the light falling on a spot facing n ([along, across, up]):
//     out = [r, g, b]. `seen(k)`, if given, is how much of lamp row k the
//     spot can see (0..1): for something in the shade of something else.
//   LIGHT_GLSL, lightUniforms(light)
//     the same sum in a shader, for look.js: vec3 roomLit(q, n) at q =
//     (along, across from the room's middle, up from its floor), and what
//     is seen of the vault's glow from q looking along d, roomSeen(q, d),
//     for what mirrors it (a worn tile, a steel car). And the light a
//     train's lit windows spill on what's beside it: uCar, each car in the
//     room as a line of light along it (look.js sets them each frame).
//
// "Light" here is in the picture's own units: a white wall in light of 1
// is drawn as bright as 1. No three.js in here.

import { EDGE } from './network.js';

export const STRIPS = 12;
export const LAMPS = 4;
// The cars of trains standing in or passing through a room that light it
// from their windows, at the most (the nearest the eye: index.ts says which).
export const CARS = 8;
// What a car's windows give: a cool white, as its lamps are (trains.js).
const CAR_LIGHT = [0.2, 0.215, 0.235];

// A lamp row's light: the white of fluorescent tubes, which a camera sees as
// a little green and warm (as every photograph of a Metro station is).
const WARM_WHITE = [0.97, 1.0, 0.85];
// How much each kind of row gives (the light 1 m from it, square on):
// along a wall's foot; between the tracks; the pylons' own, taken as a row
// down the platform. (Set against a photograph of Dupont Circle from its
// mezzanine: the vault is brightest at its crown, straight over the row
// between the tracks, then low on its haunches, over the rows at its feet.)
const POWER = { foot: 1.6, between: 8.5, pylons: 3.4 };
// How narrowly each throws it (1: as wide as a bare tube; more: a beam):
// the row between the tracks is in a trough, and throws its light straight
// up at the crown.
const BEAM = { foot: 1, between: 3, pylons: 1 };
// A row throws its light upward, and not below the lip it's hidden behind:
// none at this much below level (as a sine), all of it by this much above.
const LIP = [-0.02, 0.3];
const NEAREST = 0.35; // m: nothing is lit as if nearer a row than this
// How much of the light that falls on each it gives back, by colour: the
// vault's concrete, the platform's tile, the trackbed.
export const ALBEDO = { vault: [0.5, 0.49, 0.455], tile: [0.25, 0.115, 0.075], bed: [0.06, 0.056, 0.052] };
const PIT = 0.55; // how much of the vault the trackbed sees, down between the platforms' edges
const ROUNDS = 6; // times the light is followed round between the vault and the floor
export const TROUGH = { in: 0.45, up: 0.7 }; // a row at the vault's foot: m in from the wall, m over the platforms' floor
export const BETWEEN = { most: 7, up: 0.75 }; // tracks nearer than this (m) have a row between them, this far over the rail
export const PYLON_UP = 2.85; // m over the platform that its pylons shine from

// The vault's surface θ round from one foot (0) to the other (π): [c, y].
export function vaultPoint(room, th, out = [0, 0]) {
  out[0] = room.mid - room.half * Math.cos(th);
  out[1] = room.spring + (room.crown - room.spring) * Math.sin(th);
  return out;
}
// The strips are narrow at the feet, where the light changes fastest, and
// wide over the crown: their edges are at θ = π/2 (1 - cos(π j / STRIPS)).
const edgeAngle = (j) => (Math.PI / 2) * (1 - Math.cos((Math.PI * j) / STRIPS));

// The rows of lamps in a room.
function lampsOf(room) {
  const L = room.L;
  const lamps = [];
  const row = (kind, c, y, ac, ay) => {
    const l = Math.hypot(ac, ay) || 1;
    lamps.push({ kind, c, y, ac: ac / l, ay: ay / l, beam: BEAM[kind], col: WARM_WHITE.map((v) => v * POWER[kind]) });
  };
  // at each wall's foot, behind its parapet
  for (const s of [-1, 1]) row('foot', (s < 0 ? room.c0 : room.c1) - s * TROUGH.in, L.floor + TROUGH.up, -s * 0.3, 1);
  // between two tracks with no platform between them
  const tracks = [...L.tracks].sort((a, b) => a - b);
  for (let i = 0; i + 1 < tracks.length; i++) {
    const mid = (tracks[i] + tracks[i + 1]) / 2;
    if (tracks[i + 1] - tracks[i] > BETWEEN.most || L.platforms.some((p) => p.c0 < mid && p.c1 > mid)) continue;
    row('between', mid, L.rail + BETWEEN.up, 0, 1);
  }
  // down the middle of a platform with a track either side of it
  for (const p of L.platforms) {
    const sides = L.tracks.filter((t) => Math.abs(t - p.c0) < EDGE + 0.6 || Math.abs(t - p.c1) < EDGE + 0.6).length;
    if (sides >= 2 && lamps.length < LAMPS) row('pylons', (p.c0 + p.c1) / 2, L.floor + PYLON_UP, 0, 1);
  }
  return lamps.slice(0, LAMPS);
}

// The light one row puts on a spot at (c, y) facing (nc, ny) across the
// station, as a share of the row's own.
function fromLamp(l, c, y, nc, ny) {
  const vc = l.c - c;
  const vy = l.y - y;
  const d = Math.hypot(vc, vy) || 1e-6;
  const facing = (nc * vc + ny * vy) / d;
  if (facing <= 0) return 0;
  // which way the light left the row: up past its lip, and mostly the way it's thrown
  const up = -vy / d;
  const lip = smooth(LIP[0], LIP[1], up);
  const thrown = Math.max(0, (-vc * l.ac - vy * l.ay) / d) ** l.beam;
  return (facing * lip * (0.25 + 0.75 * thrown)) / Math.max(d, NEAREST);
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// The light a strip of the vault from P0 to P1 (round from one foot to the
// other), giving back 1, puts on a spot at (c, y) facing (nc, ny): a strip
// that runs the length of the station lights a spot by the angle it's seen
// through, which is the difference between the two ways to its edges, each
// turned a quarter turn.
function fromStrip(P0, P1, c, y, nc, ny) {
  let ac = P0[0] - c;
  let ay = P0[1] - y;
  let bc = P1[0] - c;
  let by = P1[1] - y;
  const la = Math.hypot(ac, ay) || 1e-6;
  const lb = Math.hypot(bc, by) || 1e-6;
  ac /= la;
  ay /= la;
  bc /= lb;
  by /= lb;
  return Math.max(0, 0.5 * (nc * (ay - by) + ny * (bc - ac)));
}

export function roomLight(room) {
  if (room.light) return room.light;
  const L = room.L;
  const lamps = lampsOf(room);
  const P = [];
  for (let j = 0; j <= STRIPS; j++) P.push(vaultPoint(room, edgeAngle(j)));
  // what gives light back: the vault's strips, then the floor's (each
  // platform, and the trackbed under each track), with what falls on the
  // middle of each straight from the lamps
  const parts = [];
  for (let k = 0; k < STRIPS; k++) {
    const [a, b] = [P[k], P[k + 1]];
    // (looking in: a quarter turn from the way round it)
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = [(b[1] - a[1]) / len, (a[0] - b[0]) / len];
    parts.push({ a, b, n, len, albedo: ALBEDO.vault, vault: true, sees: 1 });
  }
  for (const p of L.platforms) parts.push({ a: [p.c1, L.floor], b: [p.c0, L.floor], n: [0, 1], len: p.c1 - p.c0, albedo: ALBEDO.tile, sees: 1 });
  for (const t of L.tracks) parts.push({ a: [t + EDGE, L.rail - 0.35], b: [t - EDGE, L.rail - 0.35], n: [0, 1], len: EDGE * 2, albedo: ALBEDO.bed, sees: PIT });
  for (const q of parts) {
    q.direct = [0, 0, 0];
    // (at a few spots along it: by a row of lamps the light changes fast)
    const N = q.vault ? 5 : 3;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const c = q.a[0] + (q.b[0] - q.a[0]) * u;
      const y = q.a[1] + (q.b[1] - q.a[1]) * u;
      for (const l of lamps) {
        const k = fromLamp(l, c, y, q.n[0], q.n[1]) / N;
        for (let ch = 0; ch < 3; ch++) q.direct[ch] += l.col[ch] * k;
      }
    }
    q.B = q.direct.map((v, ch) => v * q.albedo[ch]);
  }
  // how much of what one gives off reaches another: by the strings
  // stretched between their ends, crossed less uncrossed (two flat floors
  // see nothing of each other)
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const F = parts.map((i) =>
    parts.map((j) => {
      if (i === j || (!i.vault && !j.vault)) return 0;
      const f = (dist(i.a, j.a) + dist(i.b, j.b) - dist(i.a, j.b) - dist(i.b, j.a)) / (2 * i.len);
      return Math.max(0, Math.abs(f)) * i.sees * j.sees;
    }),
  );
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i];
      for (let ch = 0; ch < 3; ch++) {
        let got = q.direct[ch];
        for (let j = 0; j < parts.length; j++) got += F[i][j] * parts[j].B[ch];
        q.B[ch] = got * q.albedo[ch];
      }
    }
  }
  const floors = parts.filter((q) => !q.vault);
  const width = floors.reduce((s, q) => s + q.len, 0) || 1;
  const floor = [0, 1, 2].map((ch) => floors.reduce((s, q) => s + q.B[ch] * q.len, 0) / width);
  const arch = parts.slice(0, STRIPS);
  const round = arch.reduce((s, q) => s + q.len, 0) || 1;
  const vault = [0, 1, 2].map((ch) => arch.reduce((s, q) => s + q.B[ch] * q.len, 0) / round);
  room.light = { lamps, strips: { P, B: arch.map((q) => q.B) }, floor, vault };
  return room.light;
}

// The light on a spot at (c, y) facing n = [along, across, up]: straight
// from the rows of lamps (as much of each as seen(k) says is in sight), and
// what the vault gives back, and a little from the floor onto what looks
// down. What faces along the station (an end wall, the front of the
// mezzanine) sees no more of a row of lamps or a strip of the vault than
// its edge, by the sums across the station; but it looks down the length of
// the vault, half of what it sees the vault and half the floor.
// -> out, [r, g, b]
export function lit(light, c, y, n, out = [0, 0, 0], seen = null) {
  out[0] = out[1] = out[2] = 0;
  const { lamps, strips, floor } = light;
  for (let k = 0; k < lamps.length; k++) {
    const l = lamps[k];
    const f = fromLamp(l, c, y, n[1], n[2]) * (seen ? seen(k) : 1);
    for (let ch = 0; ch < 3; ch++) out[ch] += l.col[ch] * f;
  }
  for (let k = 0; k < STRIPS; k++) {
    const f = fromStrip(strips.P[k], strips.P[k + 1], c, y, n[1], n[2]);
    for (let ch = 0; ch < 3; ch++) out[ch] += strips.B[k][ch] * f;
  }
  const down = Math.max(0, -n[2]) * 0.5;
  const along = Math.abs(n[0]) * 0.5;
  for (let ch = 0; ch < 3; ch++) out[ch] += floor[ch] * (down + along) + light.vault[ch] * along;
  return out;
}

// ── The same, in a shader ──────────────────────────────────────────────────
// A room's light as uniforms (look.js gives each room's materials its own).
// Places are from the room's own middle and floor, so the numbers are small:
// q = (m along it, m across from its middle, m up from its floor).
export function lightUniforms(room) {
  const light = roomLight(room);
  const L = room.L;
  const lamp = [];
  const lampCol = [];
  const lampBeam = [];
  for (let k = 0; k < LAMPS; k++) {
    const l = light.lamps[k];
    lamp.push(l ? [l.c - room.mid, l.y - L.floor, l.ac, l.ay] : [0, 0, 0, 1]);
    lampCol.push(l ? l.col : [0, 0, 0]);
    lampBeam.push(l ? l.beam : 1);
  }
  return {
    vault: [room.half, room.spring - L.floor, room.crown - room.spring, (room.a1 - room.a0) / 2],
    lamp,
    lampCol,
    lampBeam,
    strip: light.strips.P.map(([c, y]) => [c - room.mid, y - L.floor]),
    stripB: light.strips.B,
    floor: light.floor,
    all: light.vault,
  };
}

export const LIGHT_GLSL = /* glsl */ `
uniform vec4 uVault;                  // half its width, its spring over the floor, its rise, half its length (m)
uniform vec4 uLamp[${LAMPS}];         // each row of lamps: where (across, up), and which way it throws its light
uniform vec3 uLampCol[${LAMPS}];      // ...how much, and what colour (none: no row)
uniform float uLampBeam[${LAMPS}];    // ...and how narrowly
uniform vec2 uStrip[${STRIPS + 1}];   // the edges of the vault's strips (across, up)
uniform vec3 uStripB[${STRIPS}];      // what each strip gives back
uniform vec3 uFloorB;                 // what the floor gives back
uniform vec3 uVaultB;                 // what the vault gives back, on average
uniform vec4 uCar[${CARS}];           // each lit car in the room: its middle (along, across, up) and half its windows' length (0: no more)

// The light on a spot at q facing n (both in the room's frame: along,
// across, up): from the rows of lamps (\`direct\` of it: 1, or less in the
// shade of something), from the vault, and a little from the floor; on
// what faces along the station, what it sees down the vault's length. Past
// the room's ends (a train half out into its tunnel), none.
vec3 roomLit(vec3 q, vec3 n, float direct) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < ${LAMPS}; k++) {
    vec2 v = uLamp[k].xy - q.yz;
    float d = max(length(v), 1e-4);
    float facing = dot(n.yz, v) / d;
    float lip = smoothstep(${LIP[0].toFixed(3)}, ${LIP[1].toFixed(3)}, -v.y / d);
    float thrown = pow(max(0.0, -dot(v, uLamp[k].zw) / d), uLampBeam[k]);
    sum += uLampCol[k] * (max(facing, 0.0) * lip * (0.25 + 0.75 * thrown) / max(d, ${NEAREST.toFixed(3)}));
  }
  sum *= direct;
  vec2 a = normalize(uStrip[0] - q.yz);
  for (int k = 0; k < ${STRIPS}; k++) {
    vec2 b = normalize(uStrip[k + 1] - q.yz);
    sum += uStripB[k] * max(0.0, 0.5 * (n.y * (a.y - b.y) + n.z * (b.x - a.x)));
    a = b;
  }
  float along = abs(n.x) * 0.5;
  sum += uFloorB * (max(0.0, -n.z) * 0.5 + along) + uVaultB * along;
  // A train's lit windows: each car a line of light along it, shining out
  // sideways (not up through its roof or down through its floor).
  for (int k = 0; k < ${CARS}; k++) {
    float h = uCar[k].w;
    if (h <= 0.0) break;
    vec2 v = uCar[k].yz - q.yz;
    float D2 = max(dot(v, v), 0.3);
    float s1 = uCar[k].x - h - q.x;
    float s2 = uCar[k].x + h - q.x;
    float r1 = sqrt(D2 + s1 * s1);
    float r2 = sqrt(D2 + s2 * s2);
    vec3 F = vec3(1.0 / r1 - 1.0 / r2, v * ((s2 / r2 - s1 / r1) / D2));
    float sideways = smoothstep(0.3, 0.75, abs(v.x) * inversesqrt(D2));
    sum += vec3(${CAR_LIGHT.map((v) => v.toFixed(3)).join(', ')}) * (max(dot(n, F), 0.0) * sideways);
  }
  return sum * (1.0 - smoothstep(uVault.w - 0.5, uVault.w + 4.0, abs(q.x)));
}

// What the vault gives back θ round it (0 at one foot .. π at the other).
vec3 vaultGlow(float th) {
  // (the strips' edges are at θ = π/2 (1 - cos(π j / STRIPS)): which strip, and how far across it)
  float u = acos(clamp(1.0 - th * ${(2 / Math.PI).toFixed(6)}, -1.0, 1.0)) * ${(STRIPS / Math.PI).toFixed(6)} - 0.5;
  float i = clamp(floor(u), 0.0, ${(STRIPS - 2).toFixed(1)});
  return mix(uStripB[int(i)], uStripB[int(i) + 1], clamp(u - i, 0.0, 1.0));
}

// What is seen from q looking along d (a unit vector): the vault's glow
// where the look meets it; the floor's, looking down; the dark of an end
// wall and its tunnels, past the room's end.
vec3 roomSeen(vec3 q, vec3 d) {
  vec2 o = vec2(q.y / uVault.x, (q.z - uVault.y) / uVault.z);
  vec2 v = vec2(d.y / uVault.x, d.z / uVault.z);
  float A = dot(v, v);
  float B = dot(o, v);
  float C = dot(o, o) - 1.0;
  float t = (-B + sqrt(max(B * B - A * C, 0.0))) / max(A, 1e-6);
  vec3 h = q + d * t;
  float end = smoothstep(uVault.w - 4.0, uVault.w + 4.0, abs(h.x));
  if (h.z < uVault.y) return mix(uFloorB, uFloorB * 0.3, end);
  float th = atan((h.z - uVault.y) / uVault.z, -h.y / uVault.x);
  return mix(vaultGlow(th), uFloorB * 0.3, end);
}
`;
