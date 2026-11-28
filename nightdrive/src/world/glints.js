// Small bright things: the reflectors in the road and on the posts, the
// guardrail's buttons, a deer's eyes, a truck's marker lamps, a farmhouse's
// yard light a mile off, a radio mast's red beacon. Each is far smaller
// than a pixel most of the time, and at night they are most of what you
// see, so they are drawn as glints: a billboard never less than about a
// pixel and a half across, with its light spread over whatever it covers
// (its intensity in candela over the area drawn), so a reflector far off is
// a crisp point, not a flicker, and blooms as it nears.
//
// Two kinds:
//   lamps:     give their own light (cd), toward a facing direction (cos^k
//              fall-off), or all round;
//   reflectors: send the headlights back to the driver, by the beam's
//              pattern (car/beam.js) and their coefficient (cd per lux).
//
//   const g = glints(n)  →  g.set(i, { x, y, z, colour: [r,g,b], cd | ra, dir: [x,y,z] | null, size, sharp })
//   g.mesh              one draw, in the parent's frame (a chunk's, or the scene's)
import { Mesh, InstancedBufferGeometry, InstancedBufferAttribute, PlaneGeometry, MeshBasicNodeMaterial, AdditiveBlending } from 'three/webgpu';
import {
  Fn, attribute, vec3, vec4, float, max, dot, normalize, pow, clamp, select, uv, exp, length, varying, positionGeometry,
  modelViewMatrix, cameraProjectionMatrix, screenSize, modelWorldMatrix, cameraPosition, smoothstep, uniform, fract, hash,
} from 'three/tsl';
import { retro } from '../car/beam.js';
import { fogUniforms, FOG } from '../sky/fog.js';

// The clock, for what blinks (radio masts' beacons): set each frame.
export const glintTime = uniform(0);

export const GLINT = {
  minPixels: 1.6,       // the smallest a glint is drawn, across
  fade: [2500, 4000],   // m: lamps far off fade into the haze's floor (beyond the fog's own loss)
};

export function glints(count) {
  const base = new PlaneGeometry(2, 2);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  const pos = new Float32Array(count * 4);   // xyz, size (m)
  const col = new Float32Array(count * 4);   // rgb times strength (cd or cd/lux), kind (0 lamp, 1 reflector)
  const dir = new Float32Array(count * 4);   // facing xyz (0 = all round), sharpness k
  geo.setAttribute('gPos', new InstancedBufferAttribute(pos, 4));
  geo.setAttribute('gCol', new InstancedBufferAttribute(col, 4));
  geo.setAttribute('gDir', new InstancedBufferAttribute(dir, 4));
  geo.instanceCount = 0;

  const P = attribute('gPos', 'vec4');
  const C = attribute('gCol', 'vec4');
  const D = attribute('gDir', 'vec4');
  const energy = varying(vec3(0), 'vGlint');

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  material.vertexNode = Fn(() => {
    const viewC = modelViewMatrix.mul(vec4(P.xyz, 1)).toVar();
    const dist = max(viewC.z.negate(), 0.05);
    // Metres per pixel at that distance, and the size drawn.
    const pxPerM = cameraProjectionMatrix.element(1).y.mul(screenSize.y).div(dist.mul(2));
    const half = max(P.w.mul(0.5), float(GLINT.minPixels * 0.5).div(pxPerM));
    // Where it is in the world, which way it faces, how much it sends this way.
    const world = modelWorldMatrix.mul(vec4(P.xyz, 1)).xyz;
    const toEye = normalize(cameraPosition.sub(world));
    const facing = select(length(D.xyz).lessThan(0.5), float(1), pow(clamp(dot(normalize(D.xyz), toEye), 0, 1), D.w));
    const reflected = retro(world, select(length(D.xyz).lessThan(0.5), toEye, normalize(D.xyz)));
    // Kinds: 0 a lamp, 1 a reflector, 2 a lamp that flashes (a mast's beacon, about 25 a minute).
    const phase = hash(P.x.mul(0.37).add(P.z.mul(1.31)));
    const flash = smoothstep(0.0, 0.04, fract(glintTime.mul(0.42).add(phase))).mul(smoothstep(0.42, 0.36, fract(glintTime.mul(0.42).add(phase))));
    const cd = select(C.w.lessThan(0.5), facing, select(C.w.lessThan(1.5), reflected, flash));
    // Lost in the air on the way (the fog's own density near the ground; glints are not fogged otherwise).
    const air = fogUniforms.density.mul(exp(world.y.sub(fogUniforms.floor).mul(-FOG.falloff * 0.5)));
    const far = float(1).sub(smoothstep(GLINT.fade[0], GLINT.fade[1], dist)).mul(exp(air.mul(max(dist.sub(FOG.start), 0)).negate()));
    // Luminance at its middle: candela over the area drawn (a Gaussian's).
    energy.assign(C.rgb.mul(cd).mul(far).div(half.mul(half).mul(3.1416 / 4)));
    const corner = positionGeometry.xy.mul(half);
    return cameraProjectionMatrix.mul(vec4(viewC.xy.add(corner), viewC.z, 1));
  })();
  const r = length(uv().sub(0.5).mul(2));
  material.colorNode = energy.mul(exp(r.mul(r).mul(-4)));

  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  let n = 0;
  return {
    mesh,
    get count() { return n; },
    clear() { n = 0; geo.instanceCount = 0; },
    // Add one; returns its index (for moving it later with set()).
    add(g) {
      if (n >= count) return -1;
      this.set(n, g);
      n++;
      geo.instanceCount = n;
      return n - 1;
    },
    set(i, { x, y, z, colour = [1, 1, 1], cd, ra, dir: d = null, size = 0.1, sharp = 2, blink = false }) {
      pos.set([x, y, z, size], i * 4);
      const k = ra != null ? ra : cd;
      col.set([colour[0] * k, colour[1] * k, colour[2] * k, ra != null ? 1 : blink ? 2 : 0], i * 4);
      dir.set(d ? [d[0], d[1], d[2], sharp] : [0, 0, 0, 0], i * 4);
      geo.attributes.gPos.needsUpdate = true;
      geo.attributes.gCol.needsUpdate = true;
      geo.attributes.gDir.needsUpdate = true;
    },
    // Move one (lamps on cars) without touching its colour.
    move(i, x, y, z, d) {
      pos[i * 4] = x;
      pos[i * 4 + 1] = y;
      pos[i * 4 + 2] = z;
      if (d) { dir[i * 4] = d[0]; dir[i * 4 + 1] = d[1]; dir[i * 4 + 2] = d[2]; }
      geo.attributes.gPos.needsUpdate = true;
      geo.attributes.gDir.needsUpdate = true;
    },
    // Turn one's strength (brake lamps).
    strength(i, colour, k) {
      col[i * 4] = colour[0] * k;
      col[i * 4 + 1] = colour[1] * k;
      col[i * 4 + 2] = colour[2] * k;
      geo.attributes.gCol.needsUpdate = true;
    },
  };
}
