// What everything under a station's vault is drawn with: its concrete, the
// platforms' tile and granite, steel, bronze, the trackbed.
//
// No daylight gets down there and nothing shines on it from outside: what
// lights a station is its own rows of hidden lamps and what its vault gives
// back (light.js). So this takes none of the scene's light. Each pixel
// works out the light that reaches it from where it is in the room and
// which way it faces, and is drawn its own colour by that; and what is
// smooth mirrors the glowing vault besides, more the more slanting the
// look: the worn tile of a platform seen along it, the polished granite of
// its edge, a steel balustrade.
//
// It is a small shader of its own because a vault fills the picture: the
// building material (build/surfaces.js) is a long one, with every surface a
// cabin or a city has in it.
//
//   const mats = roomMaterials(room)   one room's:
//       shell   looks one way (the vault, seen from inside)
//       solid   both (what's built of boxes)
//       floor   likewise, for a mesh put on the floor's layer with
//               onFloorLayer(mesh): the platforms' tile and granite, which
//               mirror not only the vault but whatever stands on them or
//               beside them, a pylon, a bench, a train with its windows lit
//               (the picture behind them, followed across as the water
//               follows it: render/glsl.js)
//       car     for a train's car in the room, whose geometry says what
//               it's made of as a building's does (stainless steel, and a
//               band of dark glass: trains.js)
//       cars(list)   says which cars of trains are in the room just now:
//               their lit windows spill light on the platform beside them
//   tunnelCar()   the same for a car in a tunnel, where nothing lights it
//
// Geometry is a Mesher's (build/geometry.js): its vertex colour is the
// colour the thing is (darkened where it's shut in, or in the shade of
// something near: stations.js works that out as it builds), and what it's
// made of is `m.surf = MADE.tile` in place of a building's surfaces:
//
//   concrete  the vault and the walls: poured concrete, photographed; here
//             and there water has come through a joint and run down it
//   tile      the platforms' red-brown hexagonal quarry tile, worn smooth
//   granite   pale, speckled, honed: a platform's edge, a parapet's cap
//   domes     the strip of bumps along a platform's edge, for feet and canes
//   steel     brushed stainless
//   satin     anything dark and smooth: bronze, a handrail, a board's case
//   glass     dark glass
//   bed       the trackbed: concrete gone dark with brake dust and oil
//   matte     anything else: its colour, and nothing more
//
// A pixel finds where it is in its room from where it is in the world,
// give or take whole periods (render/glsl.js: worldXZ), so nothing here is
// a place the drawing origin has to slide (render/origin.js).

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { SHARED, BEHIND } from '../render/uniforms.js';
import { NOISE_GLSL, WORLD_GLSL, PERIOD, mirrorGLSL } from '../render/glsl.js';
import { OVER } from '../render/pipeline.js';
import { photo, photosOn, PHOTO_GLSL } from '../render/photos.ts';
import { SURF } from '../build/surfaces.js';
import { LIGHT_GLSL, lightUniforms, LAMPS, STRIPS, CARS } from './light.js';

export const MADE = { concrete: 0, tile: 1, granite: 2, domes: 3, steel: 4, satin: 5, bed: 6, matte: 7, glass: 8 };

const HEX = 0.2; // m: a hexagonal tile, across its flats
const GROUT = 0.012; // m: the joint between two
const DOME = 0.06; // m between the bumps of the strip along a platform's edge
// The vault's concrete, photographed (render/photos.ts): a weathered pale
// wall, its stains and pits, 2.71 m of it.
const concretePhoto = () => photo('concrete_wall_008', 2.71);
// How much of the photo's light and dark shows, and how far its lumps tip
// the light.
const PHOTO = { contrast: 0.85, bump: 0.5 };
// How smooth each is (0 a mirror .. 1 chalk), and how much it mirrors seen
// square on (the rest of the way to all of it, seen edge on).
const GLOSS = {
  tile: { rough: 0.34, square: 0.045 },
  granite: { rough: 0.22, square: 0.05 },
  steel: { rough: 0.3, square: 0.55 },
  satin: { rough: 0.38, square: 0.05 },
  glass: { rough: 0.08, square: 0.06 },
};
// Following a mirrored look across the picture behind a floor (render/
// glsl.js: a mirror): how many steps (?mirror=, config.js: none, and a
// floor mirrors only the vault), the first (m), how far out, and halvings
// to find where it met what it met. FAR_SKY: past this the copy is the sky.
const MIRROR = { steps: Math.max(0, Math.round(CONFIG.mirror)), first: 0.12, far: 90, refine: 4 };
MIRROR.grow = Math.pow(MIRROR.far / MIRROR.first, 1 / Math.max(1, MIRROR.steps - 1));
const FAR_SKY = 5.0e4;
// How far what a floor mirrors is smeared, for how rough it is: the angle
// (rad) at the roughest, and the taps it's smeared over.
const SMEAR = 0.24;
// The air of a long station: per m, how much of what's seen through it is
// lost to the pale haze the dust makes of the vault's light.
const AIR = 0.0014;
const WINDOWS_UP = 2.4; // m over the rail: the middle of a car's windows, where its light comes out

const VERT = /* glsl */ `
attribute float aSurf;
attribute vec2 aUV;
flat varying float vSurf;
varying vec2 vUV;
varying vec3 vTint;
varying vec3 vDrawn;
varying vec3 vFacing;
varying vec3 vSeen;
void main() {
  vSurf = aSurf;
  vUV = aUV;
  vTint = color;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vDrawn = w.xyz;
  vFacing = mat3(modelMatrix) * normal;
  vec4 v = viewMatrix * w;
  vSeen = v.xyz;
  gl_Position = projectionMatrix * v;
}`;

const FRAG = /* glsl */ `
flat varying float vSurf;
varying vec2 vUV;
varying vec3 vTint;
varying vec3 vDrawn;
varying vec3 vFacing;
varying vec3 vSeen;
uniform vec4 uRoomAt;  // where the room's middle line starts from, in the world (wrapped to the period), and the way it runs
uniform vec2 uRoomMid; // m across from that line to the room's middle; its floor's height
${NOISE_GLSL}
${WORLD_GLSL}
${LIGHT_GLSL}
#ifdef PHOTO
uniform sampler2D tConcrete;
uniform sampler2D tConcreteNor;
${PHOTO_GLSL}
#endif
#ifdef MIRROR
uniform sampler2D tBehind;
uniform vec2 uBehindRes;
uniform mat4 uProj;
${mirrorGLSL({ ...MIRROR, farSky: FAR_SKY })}
#endif
${Object.entries(MADE)
  .map(([k, v]) => `const int M_${k.toUpperCase()} = ${v};`)
  .join('\n')}

// Where a drawn position is in the room: (m along, across from its middle, up from its floor).
vec3 inRoom(vec3 drawn) {
  vec2 d = mod(worldXZ(drawn) - uRoomAt.xy + PERIOD * 0.5, PERIOD) - PERIOD * 0.5;
  return vec3(dot(d, uRoomAt.zw), dot(d, vec2(-uRoomAt.w, uRoomAt.z)) - uRoomMid.x, drawn.y - uRoomMid.y);
}
// A direction, likewise; and back.
vec3 roomWay(vec3 v) { return vec3(dot(v.xz, uRoomAt.zw), dot(v.xz, vec2(-uRoomAt.w, uRoomAt.z)), v.y); }
vec3 worldWay(vec3 v) { return vec3(v.x * uRoomAt.z - v.y * uRoomAt.w, v.z, v.x * uRoomAt.w + v.y * uRoomAt.z); }

// How much of a pattern whose features are s m across shows, when a pixel
// covers fw m: all of it at four pixels, none at one and a half.
float shows(float s, float fw) { return smoothstep(1.5, 4.0, s / max(fw, 1e-5)); }

// Hexagonal tiles, flats across x: (the tile's middle, how far in from its edge, in tiles).
vec3 hexTile(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 k = abs(g);
  return vec3(p - g, 0.5 - max(k.x, dot(k, vec2(0.5, 0.8660254))));
}

void main() {
  int made = int(floor(vSurf + 0.001));
  #ifdef CAR
  // (a car says what it's made of as a building does)
  made = made == ${SURF.steel} ? M_STEEL : made == ${SURF.glass} ? M_GLASS : M_MATTE;
  #endif
  vec3 q = inRoom(vDrawn);
  vec3 n = roomWay(normalize(vFacing) * (gl_FrontFacing ? 1.0 : -1.0));
  vec3 col = vTint;
  float rough = 1.0;  // 1: mirrors nothing
  float square = 0.0; // how much it mirrors, seen square on
  float metal = 0.0;
  vec2 floorAt = q.xy; // on a floor: m along and across
  float fw = max(length(dFdx(floorAt)), length(dFdy(floorAt)));

  if (made == M_CONCRETE) {
    #ifdef PHOTO
    // the photograph, laid along the face: lighter and darker round its
    // own average, and its lumps tipping the way it faces
    vec2 uv = vUV / ${photoMetres()};
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec3 c = textureGrad(tConcrete, uv, dx, dy).rgb;
    vec3 mean = max(textureLod(tConcrete, vec2(0.5), 16.0).rgb, vec3(0.002));
    float rel = dot(c, PHOTO_LUMA) / dot(mean, PHOTO_LUMA);
    col *= mix(1.0, rel, ${PHOTO.contrast.toFixed(2)});
    vec2 tip = photoTilt(tConcreteNor, uv, dx, dy) * ${PHOTO.bump.toFixed(2)};
    // (which ways the face's own u and v run in the room)
    vec3 pdx = roomWay(dFdx(vDrawn)), pdy = roomWay(dFdy(vDrawn));
    vec3 c1 = cross(pdy, n), c0 = cross(n, pdx);
    vec3 T = c1 * dx.x + c0 * dy.x;
    vec3 B = c1 * dx.y + c0 * dy.y;
    float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    n = normalize(n + (T * tip.x + B * tip.y) * k);
    #else
    col *= 0.9 + 0.2 * vnoise(vUV * 7.0);
    #endif
    // Where water has come through a joint and run down the vault: a dark
    // streak, and paler at its edges, where it's left its lime. Some bays
    // leak and most don't.
    float th = atan(max(q.z - uVault.y, 0.0) / uVault.z, -q.y / uVault.x);
    float bay = smoothstep(0.55, 0.8, vnoise(vec2(q.x * 0.11, 3.7)));
    float run = vnoise(vec2(q.x * 2.3, th * 1.4 + 9.0));
    float wet = smoothstep(0.6, 0.78, run) * bay * smoothstep(0.15, 0.6, sin(th));
    col *= 1.0 - 0.3 * wet;
    col = mix(col, vec3(dot(col, vec3(0.34))) * vec3(1.12, 1.1, 1.04), smoothstep(0.5, 0.6, run) * (1.0 - smoothstep(0.6, 0.7, run)) * bay * 0.35);
    // and poured a bay at a time, no two quite alike
    col *= 0.94 + 0.12 * vnoise(vec2(q.x * 0.37, th * 2.6));
  } else if (made == M_TILE) {
    vec3 hx = hexTile(floorAt / ${HEX.toFixed(3)});
    float one = hash12(hx.xy * 0.37 + 11.0);
    float show = shows(${HEX.toFixed(3)}, fw);
    // each tile a little its own colour, a few fired darker
    col *= mix(1.0, (0.88 + 0.22 * one) * (one > 0.93 ? 0.84 : 1.0), show);
    // the joints: drawn a pixel wide at the least, and fainter for it, so
    // that they thin out with distance rather than shimmer or drop away
    float px = fw / ${HEX.toFixed(3)};
    float joint = ${(GROUT / HEX / 2).toFixed(4)};
    float grout = (1.0 - smoothstep(joint - px * 0.5, joint + px * 0.5, hx.z)) * min(1.0, (2.0 * joint + 0.25 * px) / max(px, 1e-4)) * shows(${(HEX * 0.35).toFixed(3)}, fw);
    col = mix(col, col * 0.28, grout * 0.85);
    // scuffed where feet go, and dull with it
    float scuff = vnoise(floorAt * vec2(0.45, 1.9)) * 0.6 + vnoise(floorAt * 4.7) * 0.4;
    col *= 0.94 + 0.12 * scuff;
    // worn smooth: each set a hair off level, so each catches the vault's
    // glow a little differently
    rough = mix(${GLOSS.tile.rough.toFixed(2)} + 0.25 * scuff, 1.0, grout);
    square = ${GLOSS.tile.square.toFixed(3)};
    vec2 tilt = (vec2(hash12(hx.xy + 3.1), hash12(hx.xy + 7.7)) - 0.5) * 0.02 * show;
    n = normalize(n + vec3(tilt, 0.0));
  } else if (made == M_GRANITE) {
    // a fine speckle of dark and light grains in the pale stone
    float g = hash12(floor(vUV * 260.0));
    float grains = shows(0.004, max(length(dFdx(vUV)), length(dFdy(vUV))));
    col *= 0.92 + 0.12 * vnoise(vUV * 9.0) + (step(0.9, g) * 0.22 - step(g, 0.12) * 0.3) * grains;
    rough = ${GLOSS.granite.rough.toFixed(2)};
    square = ${GLOSS.granite.square.toFixed(3)};
  } else if (made == M_DOMES) {
    // rows of low round bumps: each lit on the side it turns to the light
    vec2 cell = floorAt / ${DOME.toFixed(3)};
    vec2 g = fract(cell) - 0.5;
    float r = length(g);
    float show = shows(${DOME.toFixed(3)}, fw);
    float dome = (1.0 - smoothstep(0.24, 0.34, r)) * show;
    n = normalize(n + vec3(g * (smoothstep(0.1, 0.3, r) * dome * 1.6), 0.0));
    col *= 1.0 - 0.18 * smoothstep(0.26, 0.4, r) * (1.0 - smoothstep(0.4, 0.5, r)) * show;
    col *= 0.93 + 0.14 * vnoise(floorAt * 3.0);
  } else if (made == M_STEEL) {
    // brushed along the sheet
    float brush = vnoise(vec2(vUV.x * 3.0, vUV.y * 400.0)) * shows(0.003, max(length(dFdx(vUV)), length(dFdy(vUV))));
    col *= 0.94 + 0.1 * brush;
    rough = ${GLOSS.steel.rough.toFixed(2)};
    square = ${GLOSS.steel.square.toFixed(2)};
    metal = 1.0;
  } else if (made == M_SATIN) {
    col *= 0.94 + 0.12 * vnoise(vUV * 5.0);
    rough = ${GLOSS.satin.rough.toFixed(2)};
    square = ${GLOSS.satin.square.toFixed(3)};
  } else if (made == M_GLASS) {
    rough = ${GLOSS.glass.rough.toFixed(2)};
    square = ${GLOSS.glass.square.toFixed(3)};
  } else if (made == M_BED) {
    // brake dust and oil: darkest down the middle of each track, where it
    // drips, and rust-brown by the rails
    float oil = vnoise(vec2(q.x * 0.8, q.y * 3.0)) * 0.6 + vnoise(q.xy * 6.0) * 0.4;
    col *= 0.7 + 0.6 * oil;
    col = mix(col, col * vec3(1.25, 0.95, 0.72), smoothstep(0.55, 0.8, vnoise(q.xy * vec2(0.5, 2.2) + 5.0)) * 0.5);
  } else {
    col *= 0.95 + 0.1 * vnoise(vUV * 6.0);
  }

  vec3 lit = roomLit(q, n, 1.0);
  // (brushed steel scatters a good deal of the light on it, as well as mirroring)
  vec3 outLight = col * lit * (1.0 - 0.6 * metal);
  if (rough < 0.99) {
    // What's smooth mirrors the vault: all the more the more slanting the
    // look, and smeared the rougher it is (seen along a few ways round the
    // mirrored one).
    vec3 v = roomWay(normalize(cameraPosition - vDrawn));
    float slant = pow(1.0 - clamp(dot(v, n), 0.0, 1.0), 5.0);
    float mirror = square + (max(1.0 - rough, square) - square) * slant;
    vec3 r = reflect(-v, n);
    float s = rough * 0.6;
    vec3 seen;
    if (metal > 0.5) {
      // (steel brushed along the sheet smears what it mirrors up and down it)
      seen = roomSeen(q, r) * 0.28
        + (roomSeen(q, normalize(r + vec3(0.0, 0.0, 0.4))) + roomSeen(q, normalize(r - vec3(0.0, 0.0, 0.4)))) * 0.2
        + (roomSeen(q, normalize(r + vec3(0.0, 0.0, 0.9))) + roomSeen(q, normalize(r - vec3(0.0, 0.0, 0.9)))) * 0.16;
    } else {
      seen = roomSeen(q, r) * 0.4
        + roomSeen(q, normalize(r + vec3(0.0, s, s * 0.5))) * 0.2
        + roomSeen(q, normalize(r + vec3(0.0, -s, s * 0.5))) * 0.2
        + roomSeen(q, normalize(r + vec3(s * 0.5, 0.0, -s * 0.6))) * 0.2;
    }
    #ifdef MIRROR
    // A floor mirrors what's in the picture, too: the mirrored look
    // followed across the copy of what's behind it, to whatever it meets,
    // and that smeared the more the rougher the floor and the further off
    // it met it.
    vec3 P = vSeen;
    vec3 Rv = normalize((viewMatrix * vec4(worldWay(r), 0.0)).xyz);
    vec4 hit = mirrored(P, Rv);
    if (hit.z > 0.0) {
      float zh = max(behindZ(hit.xy), 0.1);
      vec2 smear = vec2(uProj[0][0], uProj[1][1]) * (0.5 * ${SMEAR.toFixed(3)} * rough * hit.w / zh);
      // (round a ring of eight, and its middle)
      vec2 d = smear * 0.7071;
      vec3 got = texture2D(tBehind, hit.xy).rgb * 0.2
        + (texture2D(tBehind, hit.xy + vec2(smear.x, 0.0)).rgb + texture2D(tBehind, hit.xy - vec2(smear.x, 0.0)).rgb
          + texture2D(tBehind, hit.xy + vec2(0.0, smear.y)).rgb + texture2D(tBehind, hit.xy - vec2(0.0, smear.y)).rgb
          + texture2D(tBehind, hit.xy + d).rgb + texture2D(tBehind, hit.xy - d).rgb
          + texture2D(tBehind, hit.xy + vec2(d.x, -d.y)).rgb + texture2D(tBehind, hit.xy - vec2(d.x, -d.y)).rgb) * 0.1;
      seen = mix(seen, got, hit.z);
    }
    #endif
    outLight += seen * mirror * mix(vec3(1.0), col * 1.2, metal) * (1.0 - rough * 0.5);
  }
  // the air between: the far end of a station a little paler and flatter than the near
  outLight = mix(outLight, uVaultB * 0.6, 1.0 - exp(-length(vSeen) * ${AIR.toFixed(5)}));
  gl_FragColor = vec4(outLight, 1.0);
}`;

function photoMetres() {
  return concretePhoto().metres.toFixed(6);
}

// One room's materials. (Each room's are its own for its light's sake; the
// shader is compiled once, for all of them.)
const made = new WeakMap();
export function roomMaterials(room) {
  let m = made.get(room);
  if (m) return m;
  const L = room.L;
  const light = lightUniforms(room);
  const mod = (v) => ((v % PERIOD) + PERIOD) % PERIOD;
  const v2 = (a) => new THREE.Vector2(a[0], a[1]);
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const v4 = (a) => new THREE.Vector4(a[0], a[1], a[2], a[3]);
  const uniforms = {
    uOrigin: SHARED.uOrigin,
    uRoomAt: { value: new THREE.Vector4(mod(L.x), mod(L.z), L.dx, L.dz) },
    uRoomMid: { value: new THREE.Vector2(room.mid, L.floor) },
    uVault: { value: v4(light.vault) },
    uLamp: { value: light.lamp.map(v4) },
    uLampCol: { value: light.lampCol.map(v3) },
    uLampBeam: { value: light.lampBeam },
    uStrip: { value: light.strip.map(v2) },
    uStripB: { value: light.stripB.map(v3) },
    uFloorB: { value: v3(light.floor) },
    uVaultB: { value: v3(light.all) },
    uCar: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) },
    tBehind: BEHIND.tBehind,
    uBehindRes: BEHIND.uBehindRes,
    uProj: BEHIND.uProj,
  };
  const defines = {};
  if (photosOn()) {
    const p = concretePhoto();
    Object.assign(uniforms, { tConcrete: { value: p.map }, tConcreteNor: { value: p.normal } });
    defines.PHOTO = 1;
  }
  const one = (side, more = {}) => {
    const mat = new THREE.ShaderMaterial({ uniforms, defines: { ...defines, ...more }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, side });
    mat.userData.metro = true;
    return mat;
  };
  m = {
    shell: one(THREE.FrontSide),
    solid: one(THREE.DoubleSide),
    floor: one(THREE.DoubleSide, MIRROR.steps > 0 ? { MIRROR: 1 } : {}),
    car: one(THREE.DoubleSide, { CAR: 1 }),
    // The cars of the trains in the room, whose windows light it: [{ x, y
    // (its rail), z (its middle, in the world), half (m: half its windows'
    // run) }], nearest the eye first; the first CARS of them count.
    cars(list) {
      const u = uniforms.uCar.value;
      for (let k = 0; k < CARS; k++) {
        const car = list[k];
        if (!car) {
          u[k].set(0, 0, 0, 0);
          continue;
        }
        const [ox, oz] = [car.x - L.x, car.z - L.z];
        u[k].set(ox * L.dx + oz * L.dz, -ox * L.dz + oz * L.dx - room.mid, car.y + WINDOWS_UP - L.floor, car.half);
      }
    },
  };
  made.set(room, m);
  return m;
}

// A car's outside in a tunnel, where nothing lights it: the room's `car`,
// in a room with no lamps.
let dark = null;
export function tunnelCar() {
  if (dark) return dark;
  const none = (n) => Array.from({ length: n }, () => new THREE.Vector3());
  const uniforms = {
    uOrigin: SHARED.uOrigin,
    uRoomAt: { value: new THREE.Vector4(0, 0, 1, 0) },
    uRoomMid: { value: new THREE.Vector2() },
    uVault: { value: new THREE.Vector4(5, 0, 5, 1e6) },
    uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uLampCol: { value: none(LAMPS) },
    uLampBeam: { value: new Array(LAMPS).fill(1) },
    uStrip: { value: Array.from({ length: STRIPS + 1 }, (_, k) => new THREE.Vector2(k - STRIPS / 2, 5)) },
    uStripB: { value: none(STRIPS) },
    uFloorB: { value: new THREE.Vector3() },
    uVaultB: { value: new THREE.Vector3() },
    uCar: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) },
  };
  dark = new THREE.ShaderMaterial({ uniforms, defines: { CAR: 1 }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, side: THREE.DoubleSide });
  dark.userData.metro = true;
  return dark;
}

// A floor's mesh, put where it's drawn over a copy of the rest of the
// picture (render/pipeline.js: OVER), which it mirrors. -> the mesh
export function onFloorLayer(mesh) {
  if (MIRROR.steps > 0) mesh.layers.set(OVER);
  return mesh;
}
