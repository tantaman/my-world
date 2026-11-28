// The sedan's body: a boxy early-eighties American four-door (the Caprice
// and Dynasty shape): a long flat hood, a raked windscreen, an upright
// formal roof with a vinyl top and thick rear pillars, a short trunk;
// chrome round the windows, along the sills, on the bumpers and the
// grille; rectangular headlamps, red tail lamps, whitewall tyres on
// hubcaps. models.js makes cars of it, in their paint and with their
// lamps lit or not.
//
// Built as the abduction study built its sedan (abduction/src/props/
// sedan.js), from which its shape, sizes, parts and paint are ported: one
// lofted skin (loft.js) painted through an atlas (atlas.js), parts on it,
// merged by what each is drawn with (vehicle.js). Two things differ. The
// windows are glass laid on the skin with chrome round them, where the
// study painted them. And the atlas is one for every paint: its colour
// canvas is the shade the paint is multiplied by (white where the paint
// shows as it is; the seams, the black pillar, the vinyl roof's grain and
// the road dirt darker), so a car's paint is only its material's colour.
// What has a colour of its own (lenses, side markers) is a part.
//
// Its geometry is built once, the first time it's asked for; each car
// takes copies (sedanGeometry()), since a car's geometry is let go with it.
import { BoxGeometry, RingGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, NoColorSpace } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { curve, loftBody, fitStations, archBottom, sideAt } from './loft.js';
import { createAtlas, regionUV, surf, fbm, smooth, clamp01 } from './atlas.js';
import { sweep, roundedRect, tyreGeometry, wheelFace, drapedPane, drapedTrim, Parts } from './vehicle.js';

// Sizes, metres, along the car from its middle (nose +X): the study's.
const LEN = 4.95;            // the body, without its bumpers
const REAR = -LEN / 2 + 0.05;
const FRONT = LEN / 2 - 0.06;
const HW = 0.91;
const ROOF = 1.385;
const WAIST = 0.94;          // the belt: bottom of the side windows, top of the hood
const SILL = 0.3;
const AXLE = { rear: -1.225, front: 1.525 };
const TYRE = { r: 0.325, w: 0.205, rim: 0.19 };
const ARCH = 0.405;
const SCREEN = { top: [0.06, ROOF - 0.02], base: [0.78, 0.99] };
const BACKLIGHT = { top: [-1.04, ROOF - 0.02], base: [-1.62, 0.99] };
const B_PILLAR = -0.32;
const C_PILLAR = -1.0;       // where the rear door's window ends and the thick pillar starts
const LEAN = 0.17;           // how far the roof's edge stands in from the shoulder
// The bumpers: how far each stands off the body's end, how far out from
// there its paint comes, and its chrome and rubbing strips (centred that
// far out, that big). In plan each is straight across, rounds its corners
// (`corner` m radius) and runs `back` m along the side, its back `half` m
// out from the middle, so it stands a few centimetres proud of the side.
// (The study's swept on round the corner and stood 14 cm out from it.)
const BUMPER = { gap: 0.02, out: 0.09, chrome: 0.085, rub: 0.07, strip: [0.025, 0.035], corner: 0.16, half: 0.85, back: 0.1 };
const GRILLE_X = FRONT + 0.012;

// How closely the skin follows its outline: rings wherever it would stray
// more than this from straight (m), at least this often (m), and this many
// round each wheel arch.
const SKIN = { tol: 0.002, most: 0.3, arch: 12 };
// How far glass and its chrome stand off the skin (m): enough to stay clear
// of the skin between its rings.
const GLASS_LIFT = 0.006;

// Where the lamps' lenses face out, car-local (traffic.js lights them).
const mm = (v) => Math.round(v * 1000) / 1000;
const OVER = BUMPER.gap + BUMPER.chrome + BUMPER.strip[0] / 2;   // the bumper's chrome, past the body
export const SEDAN = {
  length: mm(FRONT - REAR + 2 * OVER),
  lamps: {
    head: [[mm(GRILLE_X + 0.027), 0.7, -0.6], [mm(GRILLE_X + 0.027), 0.7, 0.6]],
    tail: [[mm(REAR - 0.027), 0.73, -0.6], [mm(REAR - 0.027), 0.73, 0.6]],
    marker: [],
  },
};

// Lens colours, linear: the corner lamps, the reversing lamps, the side
// markers, the panel between the tail lamps.
const AMBER = [0.6, 0.2, 0.012];
const CLEAR = [0.55, 0.54, 0.5];
const RED = [0.1, 0.004, 0.002];
const PANEL = [0.03, 0.002, 0.001];

const arches = [AXLE.rear, AXLE.front].map((xc) => ({ xc, r: ARCH, yc: TYRE.r, bot: SILL }));
const sill = curve([[REAR, 0.4], [REAR + 0.35, SILL], [FRONT - 0.4, SILL], [FRONT, 0.42]], 0.05);
const bot = (() => {
  const arch = archBottom(0, arches);
  return (x) => Math.max(sill(x), arch(x));
})();
const top = curve([[REAR, 0.935], [BACKLIGHT.base[0] - 0.04, 0.99], BACKLIGHT.base, BACKLIGHT.top, [-0.94, ROOF], [-0.02, ROOF], SCREEN.top, SCREEN.base, [1.25, 0.965], [FRONT, 0.905]], 0.025);
const rt = (x) => 0.035 + 0.04 * clamp01((top(x) - WAIST) / (ROOF - WAIST));
const lean = (x) => LEAN * clamp01((top(x) - WAIST - 0.02) / (ROOF - WAIST));
const section = (x) => ({ bot: bot(x), top: top(x), hw: HW, waist: WAIST, tuck: 0.035, lean: lean(x), rb: 0.04, rw: 0.04, rt: rt(x), shoulder: 0.035 });
const lineX = (a, b, y, d = 0) => a[0] + ((a[1] - y) / (a[1] - b[1])) * (b[0] - a[0]) - d * Math.sign(b[0] - a[0]);

// The side windows, in the side's (x, y); the windscreen and backlight seen
// from above, (x, z), between their ends, inside the roof's flat.
const WIN_TOP = ROOF - 0.075;
const WIN_SILL = WAIST + 0.025;
const SIDE_WINDOWS = [
  [[B_PILLAR + 0.04, WIN_SILL], [B_PILLAR + 0.04, WIN_TOP], [lineX(SCREEN.top, SCREEN.base, WIN_TOP, 0.07), WIN_TOP], [lineX(SCREEN.top, SCREEN.base, WIN_SILL, 0.07), WIN_SILL]],
  [[C_PILLAR, WIN_SILL], [C_PILLAR + 0.03, WIN_TOP], [B_PILLAR - 0.04, WIN_TOP], [B_PILLAR - 0.04, WIN_SILL]],
];
const paneHalf = (x) => HW - 0.035 - lean(x) - rt(x) - 0.03;
function paneOutline(x0, x1) {
  const pts = [];
  for (let k = 0; k <= 8; k++) { const x = x0 + ((x1 - x0) * k) / 8; pts.push([x, -paneHalf(x)]); }
  for (let k = 8; k >= 0; k--) { const x = x0 + ((x1 - x0) * k) / 8; pts.push([x, paneHalf(x)]); }
  return pts;
}
const SCREENS = [paneOutline(SCREEN.top[0] + 0.03, SCREEN.base[0] - 0.04), paneOutline(BACKLIGHT.base[0] + 0.05, BACKLIGHT.top[0] - 0.03)];

// The atlas: the skin's regions, in metres, and where each is painted.
const ATLAS_SIZE = [2048, 1024];
const ATLAS = {
  side: { px: [0, 0, 2048, 300], a: [-2.52, 2.52], b: [1.46, 0] },
  sideL: { px: [0, 304, 2048, 300], a: [2.52, -2.52], b: [1.46, 0] },
  top: { px: [0, 608, 1400, 280], a: [-2.52, 2.52], b: [-0.95, 0.95] },
  rear: { px: [1408, 608, 640, 200], a: [-0.95, 0.95], b: [1.05, 0.25] },
  front: { px: [1408, 812, 640, 200], a: [0.95, -0.95], b: [1.0, 0.25] },
  floor: { px: [0, 892, 1400, 132], a: [-2.52, 2.52], b: [-0.95, 0.95] },
};
const uvOf = regionUV(...ATLAS_SIZE, ATLAS);
// A spot of plain paint on the hood, for the painted parts (bumpers, mirrors).
const PLAIN = uvOf('top', 1.8, 0.3);

// ---------------------------------------------------------------- the geometry

let built = null;

// The sedan's geometry, one merged geometry for each of what it's drawn
// with: body (the paint), chrome, glass, trim (black), rubber, hub (the
// wheels' faces), lens (coloured by vertex), head and tail (the lamps'
// faces). Copies, the caller's to keep and let go.
export function sedanGeometry() {
  built ??= buildSedan();
  const out = new Map();
  for (const [slot, g] of built) out.set(slot, g.clone());
  return out;
}

function buildSedan() {
  const parts = new Parts({ coloured: ['lens'] });
  parts.add('body', loftBody({
    section,
    stations: fitStations(REAR, FRONT, [top, sill], { tol: SKIN.tol, most: SKIN.most, arches, count: SKIN.arch }),
    rear: { x: REAR, r: 0.06 },
    front: { x: FRONT, r: 0.07 },
    uv: {
      side: (x, y) => uvOf('side', x, y),
      sideL: (x, y) => uvOf('sideL', x, y),
      top: (x, z) => uvOf('top', x, z),
      floor: (x, z) => uvOf('floor', x, z),
      rear: (z, y) => uvOf('rear', z, y),
      front: (z, y) => uvOf('front', z, y),
    },
  }));
  addGlass(parts);
  addParts(parts);
  addWheels(parts);
  return parts.merged();
}

// The skin's side at (x, y), and the roof's top at (x, z), with their outward
// normals: for laying glass and chrome on them.
const drapeSide = (s) => (x, y) => {
  const { z, nz, ny } = sideAt(section(x), y);
  return { p: [x, y, s * z], n: [0, ny, s * nz] };
};
const drapeTop = (x, z) => {
  const slope = (top(x + 0.005) - top(x - 0.005)) / 0.01;
  const l = Math.hypot(slope, 1);
  return { p: [x, top(x), z], n: [-slope / l, 1 / l, 0] };
};

function addGlass(parts) {
  const trim = { lift: GLASS_LIFT + 0.0005, liftOut: 0.0015, crown: 0.003, width: 0.018 };
  for (const s of [-1, 1]) {
    for (const w of SIDE_WINDOWS) {
      parts.add('glass', drapedPane(w, drapeSide(s), { lift: GLASS_LIFT, cuts: 4 }));
      parts.add('chrome', drapedTrim(w, drapeSide(s), { ...trim, cuts: 4 }));
    }
  }
  for (const w of SCREENS) {
    parts.add('glass', drapedPane(w, drapeTop, { lift: GLASS_LIFT, cuts: 1 }));
    parts.add('chrome', drapedTrim(w, drapeTop, { ...trim, cuts: 1 }));
  }
}

// A part's texture coordinates all on the plain paint.
function plain(g) {
  const n = g.attributes.position.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) uv.set(PLAIN, i * 2);
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

function addParts(parts) {
  // Bumpers: painted, with a chrome strip along the top and a black rubbing
  // strip below, wrapping the corners; their ends closed.
  const bumper = [[0.0, -0.08], [0.06, -0.075], [0.085, -0.03], [BUMPER.out, 0.04], [0.07, 0.075], [0.0, 0.08]];
  const strip = roundedRect(...BUMPER.strip, 0.008, 1);
  // The bumper's line in plan, from the -Z side's end to the +Z side's: [x, z]
  // and which way is out there.
  const line = (x0, dir) => {
    const { corner: rc, half, back } = BUMPER;
    const zc = half - rc;
    const pts = [{ p: [x0 - dir * (rc + back), -half], o: [0, -1] }];
    const ARC = 5;
    for (let k = 0; k <= ARC; k++) {
      const a = (k / ARC) * Math.PI * 0.5;
      pts.push({ p: [x0 - dir * rc * (1 - Math.sin(a)), -zc - rc * Math.cos(a)], o: [dir * Math.sin(a), -Math.cos(a)] });
    }
    for (const z of [-zc / 2, 0, zc / 2]) pts.push({ p: [x0, z], o: [dir, 0] });
    for (let k = ARC; k >= 0; k--) {
      const a = (k / ARC) * Math.PI * 0.5;
      pts.push({ p: [x0 - dir * rc * (1 - Math.sin(a)), zc + rc * Math.cos(a)], o: [dir * Math.sin(a), Math.cos(a)] });
    }
    pts.push({ p: [x0 - dir * (rc + back), half], o: [0, 1] });
    // (run so the profile's second axis is up at either end)
    return dir > 0 ? pts : pts.reverse();
  };
  // At height y, `off` out from the line (so the strips follow it round the corners).
  const path = (pts, y, off = 0) => pts.map(({ p, o }) => [p[0] + o[0] * off, y, p[1] + o[1] * off]);
  for (const [x0, dir] of [[FRONT + BUMPER.gap, 1], [REAR - BUMPER.gap, -1]]) {
    const pts = line(x0, dir);
    const outward = (p, i) => [pts[i].o[0], 0, pts[i].o[1]];
    parts.add('body', plain(sweep(bumper, path(pts, 0.44), outward, { closed: false, caps: true })));
    parts.add('chrome', sweep(strip, path(pts, 0.49, BUMPER.chrome), outward, { caps: true }));
    parts.add('trim', sweep(strip, path(pts, 0.375, BUMPER.rub), outward, { caps: true }));
  }
  // Grille: a chrome frame of fine vertical bars between the lamps.
  const gx = GRILLE_X;
  parts.add('trim', new BoxGeometry(0.04, 0.2, 0.72), { at: [gx - 0.01, 0.7, 0] });
  const bar = new BoxGeometry(0.03, 0.18, 0.012);
  for (let k = -8; k <= 8; k++) parts.add('chrome', bar, { at: [gx + 0.008, 0.7, k * 0.04] });
  const frame = roundedRect(0.74, 0.22, 0.015, 2).map(([a, b]) => [gx + 0.02, 0.7 + b, a]);
  frame.push(frame[0]);
  parts.add('chrome', sweep([[0.012, 0], [0, 0.01], [-0.012, 0], [0, -0.01]], frame, () => [1, 0, 0]));
  parts.add('chrome', new BoxGeometry(0.03, 0.04, 0.12), { at: [gx + 0.03, 0.83, 0] });
  for (const s of [-1, 1]) {
    // Headlamps: two rectangles each side in a chrome bezel; corner lamps wrapping round.
    parts.add('chrome', new RoundedBoxGeometry(0.04, 0.14, 0.4, 1, 0.012), { at: [gx - 0.005, 0.7, s * 0.6] });
    for (const z of [0.5, 0.7]) parts.add('head', new BoxGeometry(0.03, 0.1, 0.17), { at: [gx + 0.012, 0.7, s * z] });
    parts.add('lens', new RoundedBoxGeometry(0.16, 0.1, 0.06, 1, 0.015), { at: [FRONT - 0.07, 0.7, s * (HW - 0.045)], turn: [0, s * 0.35, 0], colour: AMBER });
    // Tail lamps: wide red lenses on the rear face, a clear reversing lamp inboard.
    parts.add('tail', new RoundedBoxGeometry(0.03, 0.15, 0.5, 1, 0.01), { at: [REAR - 0.012, 0.73, s * 0.6] });
    parts.add('lens', new RoundedBoxGeometry(0.03, 0.15, 0.1, 1, 0.01), { at: [REAR - 0.012, 0.73, s * 0.3], colour: CLEAR });
    // Side markers: amber by the front wheel, red by the back.
    for (const [x, y, colour] of [[2.21, 0.625, AMBER], [-2.27, 0.665, RED]]) {
      const { z, nz } = sideAt(section(x), y);
      parts.add('lens', new BoxGeometry(0.12, 0.05, 0.008), { at: [x, y, s * (z + 0.002 * nz)], colour });
    }
    // Mirrors at the windscreen's foot, door handles, the sill's chrome strip.
    const zm = sideAt(section(0.7), 1.0).z;
    parts.add('body', plain(new RoundedBoxGeometry(0.1, 0.09, 0.14, 1, 0.02)), { at: [0.68, 1.05, s * (zm + 0.07)] });
    for (const x of [0.2, -0.85]) parts.add('chrome', new BoxGeometry(0.13, 0.025, 0.02), { at: [x, 0.87, s * (sideAt(section(x), 0.87).z + 0.005)] });
    const sillPath = [];
    for (let x = AXLE.rear + ARCH + 0.04; x <= AXLE.front - ARCH - 0.04 + 1e-6; x += 0.1) sillPath.push([x, 0.43, s * (sideAt(section(x), 0.43).z + 0.004)]);
    if (s > 0) sillPath.reverse();
    parts.add('chrome', sweep(roundedRect(0.012, 0.03, 0.005, 1), sillPath, () => [0, 0, s]));
  }
  // Between the tail lamps, a red panel; under it a chrome strip.
  parts.add('lens', new BoxGeometry(0.01, 0.15, 0.5), { at: [REAR - 0.004, 0.73, 0], colour: PANEL });
  parts.add('chrome', new BoxGeometry(0.008, 0.012, 0.4), { at: [REAR - 0.003, 0.6, 0] });
  // Underneath.
  parts.add('trim', new BoxGeometry(3.9, 0.16, 1.3), { at: [0, 0.28, 0] });
}

// Wheels: a tyre, its whitewall, and a full wheel cover (a silver dish with
// a ring of slots, a dark centre), facing out on either side.
const WHEEL = { dish: 0.015, disc: TYRE.r, wall: [TYRE.rim + 0.045, TYRE.rim + 0.07] };
function addWheels(parts) {
  const h = TYRE.w / 2, rim = TYRE.rim, dish = WHEEL.dish;
  const tyre = tyreGeometry(TYRE.r, TYRE.w, rim);
  // The face, outside in, so the lathe's faces look out of the wheel.
  const face = wheelFace([
    [0.0005, h * 0.62 - dish + 0.03], [rim * 0.3, h * 0.62 - dish + 0.018], [rim * 0.36, h * 0.62 - dish],
    [rim * 0.7, h * 0.62 - dish * 0.8], [rim * 0.95, h * 0.62], [rim + 0.01, h * 0.8], [rim + 0.018, h * 0.86],
    [rim + 0.008, h * 0.88], [rim - 0.01, h * 0.84], [rim - 0.012, -h * 0.6],
  ].reverse(), WHEEL.disc);
  // The whitewall: a ring on the sidewall, its texture laid as the face's is.
  const wall = new RingGeometry(WHEEL.wall[0], WHEEL.wall[1], 28);
  const p = wall.attributes.position, uv = wall.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * WHEEL.disc), 0.5 + p.getY(i) / (2 * WHEEL.disc));
  wall.translate(0, 0, h + 0.002);
  for (const x of [AXLE.rear, AXLE.front]) {
    for (const s of [-1, 1]) {
      const at = [x, TYRE.r, s * (HW - 0.035 - h)];
      const turn = [0, s < 0 ? Math.PI : 0, 0];
      parts.add('rubber', tyre, { at, turn });
      parts.add('hub', face, { at, turn });
      parts.add('hub', wall, { at, turn });
    }
  }
}

// ---------------------------------------------------------------- the paint

let painted = null;

// The skin's textures, { shade, surface }: the shade the paint is multiplied
// by, and the surface (height in red, roughness in green); and the wheels'
// faces, { hub, hubSurface } (roughness in green, metalness in blue). Made
// the first time they're asked for, shared by every sedan.
export function sedanTextures() {
  if (painted) return painted;
  const at = createAtlas(...ATLAS_SIZE, ATLAS);
  paintSedan(at);
  const { colour, surface } = at.textures();
  painted = { shade: colour, surface, ...paintHub() };
  return painted;
}

const SHADE = {
  floor: '#141414',
  seam: 'rgba(6,6,6,0.9)',
  glass: '#08090a',          // under the panes, so their edges never show paint
  pillar: '#0c0d0d',
  vinyl: '#8c8c88',          // a vinyl top in the paint's own colour, darker
  front: '#0a0a0a',          // round the grille and lamps
};
const PAINT_SURF = surf(0.5, 0.26);
const PANE_SURF = surf(0.5, 0.04);

const strokePath = (ctx, pts, close = false) => {
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  for (const p of pts.slice(1)) ctx.lineTo(...p);
  if (close) ctx.closePath();
};

function seam(c, s, pts, width = 0.005) {
  strokePath(c, pts); c.lineWidth = width; c.strokeStyle = SHADE.seam; c.stroke();
  strokePath(s, pts); s.lineWidth = width * 1.6; s.strokeStyle = surf(0.25, 0.5); s.stroke();
}

function glass(c, s, pts) {
  strokePath(c, pts, true); c.fillStyle = SHADE.glass; c.fill();
  strokePath(s, pts, true); s.fillStyle = PANE_SURF; s.fill();
}

function paintSedan(at) {
  for (const name of Object.keys(ATLAS)) {
    at.paint(name, (c, s) => {
      c.fillStyle = name === 'floor' ? SHADE.floor : '#ffffff';
      s.fillStyle = name === 'floor' ? surf(0.5, 0.9) : PAINT_SURF;
      c.fillRect(-9, -9, 18, 18);
      s.fillRect(-9, -9, 18, 18);
    });
  }
  // A little road dirt low down, duller than the paint.
  for (const name of ['side', 'sideL', 'rear', 'front']) {
    at.pixels(name, 70, (a, y, px) => {
      const n = fbm(a * 3, y * 3, 3);
      const d = clamp01(smooth(0.6, 0.2, y + 0.1 * n) * 0.6);
      px.c = [0.66, 0.62, 0.54, d * 0.8];
      px.s = [0.5, 0.26 + 0.4 * d, 0, d];
    });
  }
  for (const name of ['side', 'sideL']) {
    at.paint(name, (c, s) => {
      // Under the side windows, and the black pillar between.
      for (const w of SIDE_WINDOWS) glass(c, s, w);
      c.fillStyle = SHADE.pillar; c.fillRect(B_PILLAR - 0.03, WIN_SILL, 0.06, WIN_TOP - WIN_SILL);
      // Door seams: the front door's leading edge behind the arch, the shared
      // edge at the pillar, the rear door's edge round the rear arch. (The
      // front door's edge runs under the belt and then straight up to the
      // pillar's foot: painted across the shoulder on a slant, as the study
      // had it, it came out jagged, the side's paint stretched over the step.)
      const foot = lineX(SCREEN.top, SCREEN.base, WAIST + 0.02, -0.03);
      seam(c, s, [[0.97, SILL + 0.03], [0.97, WAIST - 0.02], [foot, WAIST - 0.02], [foot, WAIST + 0.025]]);
      seam(c, s, [[B_PILLAR, SILL + 0.03], [B_PILLAR, WAIST]]);
      const rearEdge = [[C_PILLAR - 0.06, WAIST], [C_PILLAR - 0.1, 0.72]];
      for (let k = 1; k <= 6; k++) {
        const a = Math.PI * 0.62 - (k / 6) * Math.PI * 0.3;
        rearEdge.push([AXLE.rear + (ARCH + 0.04) * Math.cos(a), TYRE.r + (ARCH + 0.04) * Math.sin(a)]);
      }
      rearEdge.push([AXLE.rear + ARCH + 0.06, SILL + 0.03]);
      seam(c, s, rearEdge);
      seam(c, s, [[AXLE.front - ARCH - 0.06, SILL + 0.03], [AXLE.rear + ARCH + 0.06, SILL + 0.03]]);
      // The trunk lid's edge seen from the side.
      seam(c, s, [[BACKLIGHT.base[0] - 0.06, 0.97], [REAR + 0.05, 0.92]]);
      // A crease low along the doors, raised.
      strokePath(s, [[REAR + 0.1, 0.615], [FRONT - 0.1, 0.615]]); s.lineWidth = 0.014; s.strokeStyle = surf(0.62, 0.26); s.stroke();
    });
  }
  at.paint('top', (c, s) => {
    // The vinyl roof, matte and grained.
    const x0 = BACKLIGHT.top[0] - 0.02, x1 = SCREEN.top[0];
    c.fillStyle = SHADE.vinyl; c.fillRect(x0, -0.8, x1 - x0, 1.6);
    s.fillStyle = surf(0.5, 0.62); s.fillRect(x0, -0.8, x1 - x0, 1.6);
    for (const w of SCREENS) glass(c, s, w);
    // Hood and trunk lid seams; the cowl.
    seam(c, s, [[SCREEN.base[0] + 0.04, -0.78], [SCREEN.base[0] + 0.04, 0.78]]);
    seam(c, s, [[BACKLIGHT.base[0] - 0.05, -0.8], [BACKLIGHT.base[0] - 0.05, 0.8]]);
    for (const z of [-0.84, 0.84]) {
      seam(c, s, [[SCREEN.base[0] + 0.04, z], [FRONT, z]]);
      seam(c, s, [[BACKLIGHT.base[0] - 0.05, z], [REAR, z]]);
    }
    c.fillStyle = '#0d0f0e'; c.fillRect(SCREEN.base[0] - 0.02, -0.7, 0.05, 1.4);
  });
  at.pixels('top', 60, (x, z, px) => {
    if (x < BACKLIGHT.top[0] - 0.02 || x > SCREEN.top[0]) return;
    const n = fbm(x * 40, z * 40, 2);
    px.c = [0.5 + 0.08 * n, 0.5 + 0.08 * n, 0.49 + 0.08 * n, 0.5];
    px.s = [0.5 + 0.12 * n, 0.62, 0, 1];
  }, [BACKLIGHT.top[0] - 0.02, SCREEN.top[0], -0.8, 0.8]);
  at.paint('rear', (c, s) => {
    seam(c, s, [[-0.84, 0.86], [0.84, 0.86]]);
  });
  at.paint('front', (c, s) => {
    c.fillStyle = SHADE.front; c.fillRect(-0.9, 0.58, 1.8, 0.26);
    s.fillStyle = surf(0.5, 0.6); s.fillRect(-0.9, 0.58, 1.8, 0.26);
  });
}

// The wheels' faces: a painted disc as wide as the wheel (WHEEL.disc), the
// hubcap in its middle and the whitewall's ring where it sits.
const HUB_PX = 256;
const HUB = { cap: TYRE.rim + 0.02, wall: '#c9c4b7', capRough: 0.3, capMetal: 0.6, wallRough: 0.8 };
function paintHub() {
  const make = (draw, srgb) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = HUB_PX;
    draw(canvas.getContext('2d'));
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const c = HUB_PX / 2;
  const k = HUB_PX / 2 / WHEEL.disc;   // px a metre
  const ring = (ctx, style, r0, r1) => {
    ctx.fillStyle = style;
    ctx.beginPath(); ctx.arc(c, c, r1 * k, 0, Math.PI * 2); ctx.arc(c, c, r0 * k, 0, Math.PI * 2, true); ctx.fill();
  };
  const hub = make((ctx) => {
    ctx.fillStyle = '#8e8f8c'; ctx.fillRect(0, 0, HUB_PX, HUB_PX);
    const dish = ctx.createRadialGradient(c - 0.03 * k, c - 0.04 * k, 0, c, c, TYRE.rim * k);
    dish.addColorStop(0, '#d4d4d0'); dish.addColorStop(0.7, '#9a9b98'); dish.addColorStop(1, '#5c5d5a');
    ctx.fillStyle = dish; ctx.beginPath(); ctx.arc(c, c, TYRE.rim * k, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a2b2a'; ctx.lineWidth = 0.012 * k; ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 0.1 * k, c + Math.sin(a) * 0.1 * k);
      ctx.lineTo(c + Math.cos(a) * 0.165 * k, c + Math.sin(a) * 0.165 * k);
      ctx.stroke();
    }
    ctx.fillStyle = '#262726'; ctx.beginPath(); ctx.arc(c, c, 0.055 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a9aaa6'; ctx.beginPath(); ctx.arc(c, c, 0.03 * k, 0, Math.PI * 2); ctx.fill();
    ring(ctx, HUB.wall, WHEEL.wall[0], WHEEL.wall[1]);
  }, true);
  const hubSurface = make((ctx) => {
    const rgb = (rough, metal) => `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`;
    ctx.fillStyle = rgb(HUB.capRough, HUB.capMetal); ctx.fillRect(0, 0, HUB_PX, HUB_PX);
    ring(ctx, rgb(HUB.wallRough, 0), WHEEL.wall[0] - 0.005, WHEEL.wall[1] + 0.005);
  }, false);
  return { hub, hubSurface };
}
