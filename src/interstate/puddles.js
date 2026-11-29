// A motel's lot, and the rain standing on it. Most of what you see at a
// motel at night is its lot, wet, so the lot is drawn the way the abduction
// study draws its forecourt (its set/ground.js), and two things sell the wet:
//
// - the long bright streaks under every lamp are the lamp's own highlight
//   on a surface that's smooth but not flat: real lights (lamps.js), low
//   roughness, a photographed surface's lumps, breaking up where damp
//   asphalt turns to standing water;
// - the upside-down motel in a puddle is a true mirror image: the scene
//   drawn again from under the lot (createPuddleMirror), looked up where
//   the water stands.
//
// The asphalt is a photograph (render/photos.ts) looked up twice, at two
// sizes and turned, the two mixed by slow noise, so it never repeats where
// the eye can catch it; its colour is the code's (LOT.asphalt). Over that,
// in code: patches where it's been dug up and laid again, cracks, oil where
// cars have stood in each stall, the stalls' lines worn by tyres, and where
// water stands: in the lot's hollows, more of them the wetter the night,
// and never none, since it rained earlier (LOT.damp).
//
// It's laid on in the lot's own frame (motel.js): x along the road from the
// lot's middle, z away from it from its front edge, which its paving hands
// over as texture coordinates, with the road's heading (lotAxis) for which
// way its lumps lean.
import * as THREE from 'three';
import { NOISE_GLSL } from '../render/glsl.js';
import { photo, photosOn, PHOTO_GLSL } from '../render/photos.ts';
import { WEATHER_UNIFORMS } from './look.js';

export const LOT = {
  asphalt: [0.068, 0.066, 0.062],   // linear albedo, dry: an old lot, greyed by the sun
  patch: 0.62,                      // a patch's colour against the lot's: newer, blacker
  paint: [0.5, 0.5, 0.47],          // the stalls' lines
  photo: [2.0, 2.9],                // m a repeat, the two lookups (leaf litter a centimetre or two across)
  turn: 0.71,                       // radians between them
  damp: 0.35,                       // the least of the wet: it rained earlier
  darken: { damp: 0.6, pool: 0.42 },
  rough: { dry: 0.86, damp: 0.32, pool: 0.035, oil: 0.18 },
  water: 0.02,                      // water's reflectance, straight on
  mirror: 0.5,                      // the mirror image's size, against the picture's
};

// What the lot's shader reads besides its own: the mirror image and where
// to look it up, and the stalls' layout (motel.js sets it).
export const PUDDLE_UNIFORMS = {
  uMirror: { value: null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
  uRain: { value: 0 },
  uTime: { value: 0 },
  // Two rows of stalls, nosed in to a kerb: one along x (the back row's),
  // one along z (the wing's). Each: where a stall's edge is along the row,
  // a stall's width, where the kerb is across it; and how far along it runs.
  uStalls: { value: new THREE.Vector4(-31, 4.2, 48.9, 0) },
  uStallSpan: { value: new THREE.Vector2(-31, 19.4) },
  uStallsB: { value: new THREE.Vector4(48.9, 4.2, 23.4, 0) },
  uStallSpanB: { value: new THREE.Vector2(23.7, 44.7) },
};

let lotMat = null;

// The one material all the lots share.
export function lotMaterial() {
  if (lotMat) return lotMat;
  const on = photosOn();
  const a = on ? photo('worn_asphalt', LOT.photo[0]) : null;
  const mat = new THREE.MeshStandardMaterial({ roughness: LOT.rough.dry, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, PUDDLE_UNIFORMS, WEATHER_UNIFORMS, {
      uA: { value: a?.map ?? null },
      uAA: { value: a?.arm ?? null },
      uAN: { value: a?.normal ?? null },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lotAxis;\nvarying vec2 vLot;\nvarying vec2 vLotAxis;\nvarying vec3 vDrawn;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLot = uv;\nvLotAxis = lotAxis;\nvDrawn = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const f = (x) => x.toFixed(5);
    const v3 = (c) => `vec3(${c.map(f).join(', ')})`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vLot;
        varying vec2 vLotAxis;
        varying vec3 vDrawn;
        uniform sampler2D uA, uAA, uAN, uMirror;
        uniform mat4 uMirrorMatrix;
        uniform float uMirrorOn, uWet, uRain, uTime;
        uniform vec4 uStalls, uStallsB;
        uniform vec2 uStallSpan, uStallSpanB;
        ${NOISE_GLSL}
        ${PHOTO_GLSL}
        float gPool, gWet, gOil, gRough;
        vec2 gTilt;
        const mat2 lotTurn = mat2(${f(Math.cos(LOT.turn))}, ${f(Math.sin(LOT.turn))}, ${f(-Math.sin(LOT.turn))}, ${f(Math.cos(LOT.turn))});
        float lotLine(float dist, float w) { float aa = max(fwidth(dist), 1e-4); float h = w * 0.5; return smoothstep(aa + h, max(h - aa, 0.0), dist) * min(w / (aa * 2.0), 1.0); }
        // A row of stalls: \`along\` it, \`toKerb\` m out from its kerb. Gives
        // the oil where engines have stood, the lines between, the aisle's wear.
        vec3 stallRow(float along, float toKerb, vec4 row, vec2 span, vec2 p) {
          float inSpan = step(span.x, along) * step(along, span.y);
          float si = floor((along - row.x) / row.y);
          float mid = row.x + (si + 0.5) * row.y;
          vec2 od = vec2(along - mid, toKerb - 1.4) / vec2(0.75, 1.1);
          float oil = (1.0 - smoothstep(0.4, 1.0, length(od) + (fbm4(p * 2.2) - 0.5) * 0.7)) * inSpan * (0.35 + 0.65 * hash12(vec2(si, row.z)));
          float lx = abs(along - (row.x + floor((along - row.x) / row.y + 0.5) * row.y));
          float inLen = step(0.35, toKerb) * step(toKerb, 5.6);
          float worn = smoothstep(0.25, 0.75, fbm4(p * vec2(1.3, 0.5) + 5.0) + smoothstep(4.0, 5.6, toKerb) * 0.3);
          float paint = lotLine(lx, 0.1) * inLen * step(span.x - 0.05, along) * step(along, span.y + 0.05) * (1.0 - worn * 0.8);
          float aisle = smoothstep(5.0, 7.0, toKerb) * (1.0 - smoothstep(11.0, 14.0, toKerb)) * step(span.x - 2.0, along) * step(along, span.y + 2.0);
          return vec3(oil, paint, aisle);
        }
        // rain landing on standing water: rings spreading from where drops fell
        vec2 ripples(vec2 p, float t) {
          vec2 tilt = vec2(0.0);
          for (int k = 0; k < 2; k++) {
            vec2 q = p * (k == 0 ? 2.3 : 3.1) + float(k) * 7.7;
            vec2 cell = floor(q);
            vec2 at = cell + vec2(hash12(cell), hash12(cell + 3.7)) * 0.8 + 0.1;
            float born = hash12(cell + 9.1);
            float age = fract(t * 1.3 + born);
            vec2 d = q - at;
            float r = length(d);
            float ring = sin((r - age * 0.6) * 60.0) * exp(-abs(r - age * 0.6) * 18.0) * (1.0 - age);
            tilt += d / max(r, 1e-3) * ring * 0.35;
          }
          return tilt;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vLot;
          vec2 uvA = p / ${f(a?.metres ?? LOT.photo[0])};
          vec2 uvB = (lotTurn * p) / ${f(LOT.photo[1])} + vec2(0.37, 0.61);
          vec2 dxA = dFdx(uvA), dyA = dFdy(uvA), dxB = dFdx(uvB), dyB = dFdy(uvB);
          float mixAB = smoothstep(0.3, 0.7, fbm4(p * 0.07));
          vec3 shade = vec3(1.0);
          float armG = 0.0;
          gTilt = vec2(0.0);
          ${on ? `
          shade = mix(photoShade(uA, uAA, uvA, dxA, dyA, 0.25), photoShade(uA, uAA, uvB, dxB, dyB, 0.25), mixAB);
          float armMean = textureLod(uAA, vec2(0.5), PHOTO_MEAN_LEVEL).g;
          armG = mix(textureGrad(uAA, uvA, dxA, dyA).g, textureGrad(uAA, uvB, dxB, dyB).g, mixAB) - armMean;
          vec2 tB = lotTurn * photoTilt(uAN, uvB, dxB, dyB);
          gTilt = mix(photoTilt(uAN, uvA, dxA, dyA), tB, mixAB) * 0.9;` : ''}
          vec3 base = ${v3(LOT.asphalt)} * shade * (1.0 + (fbm4(p * 0.11) - 0.5) * 0.45);
          float rough = ${f(LOT.rough.dry)} + armG;
          // patches: some cells of a rough grid dug up and laid again, blacker, a tar seal round
          vec2 cs = vec2(7.3, 4.6);
          vec2 cell = floor(p / cs);
          vec2 inCell = fract(p / cs) * cs;
          float hp = hash12(cell + 41.0);
          vec2 lo = vec2(hash12(cell + 2.0), hash12(cell + 5.0)) * 1.6 + 0.4;
          vec2 hi = cs - vec2(hash12(cell + 7.0), hash12(cell + 8.0)) * 1.6 - 0.4;
          vec2 e2 = min(inCell - lo, hi - inCell);
          float inPatch = step(0.8, hp) * step(0.0, min(e2.x, e2.y));
          float seal = step(0.8, hp) * (1.0 - smoothstep(0.03, 0.07, abs(min(e2.x, e2.y))));
          base *= mix(1.0, ${f(LOT.patch)}, inPatch);
          base *= 1.0 - seal * 0.45;
          rough -= inPatch * 0.08 + seal * 0.3;
          // cracks: thin dark lines where a ridge of noise passes, in some stretches
          float cn = vnoise(p * 0.55) + 0.5 * vnoise(p * 1.4 + 3.0);
          float crackW = 0.012 + fwidth(cn) * 0.5;
          float crack = (1.0 - smoothstep(0.0, crackW, abs(cn - 0.74))) * smoothstep(0.45, 0.65, fbm4(p * 0.09 + 11.0));
          base *= 1.0 - crack * 0.55;
          // the stalls in front of the rooms: oil under where an engine stands,
          // lines between, the aisle in front worn smoother and darker by tyres
          vec3 sa = stallRow(p.x, uStalls.z - p.y, uStalls, uStallSpan, p);
          vec3 sb = stallRow(p.y, uStallsB.z - p.x, uStallsB, uStallSpanB, p);
          float oil = max(sa.x, sb.x);
          float paint = max(sa.y, sb.y);
          float aisle = max(sa.z, sb.z);
          gOil = oil;
          base *= 1.0 - oil * 0.55;
          base = mix(base, ${v3(LOT.paint)} * shade, paint);
          base *= 1.0 - aisle * 0.12;
          rough -= aisle * 0.06;
          // (by the kerbs, where the roof drips)
          float kerbNear = max((1.0 - smoothstep(0.0, 2.5, abs(uStalls.z - p.y - 0.4))) * step(uStallSpan.x - 6.0, p.x),
                               (1.0 - smoothstep(0.0, 2.5, abs(uStallsB.z - p.x - 0.4))) * step(uStallSpanB.x, p.y));
          // where water stands: the lot's hollows (by the walk, where the roof drips, and down the aisle)
          gWet = max(uWet, ${f(LOT.damp)});
          float hollow = fbm4(p * 0.24 + 3.1) + (fbm4(p * 1.3 + 9.0) - 0.5) * 0.22
            + kerbNear * 0.14 + aisle * 0.06 + inPatch * 0.05;
          float t = 0.79 - gWet * 0.2;
          gPool = smoothstep(t, t + 0.01, hollow);
          // (the water lies flat a little before its edge goes glassy, or the
          // rim catches every lamp in sparkles)
          float calm = smoothstep(t - 0.05, t, hollow);
          base *= mix(mix(1.0, ${f(LOT.darken.damp)}, gWet), ${f(LOT.darken.pool)}, gPool);
          rough = mix(rough, ${f(LOT.rough.damp)} + armG * 0.4, gWet);
          rough = mix(rough, ${f(LOT.rough.oil)}, oil * gWet);
          rough = mix(rough, ${f(LOT.rough.pool)}, gPool);
          gRough = clamp(rough, 0.02, 1.0);
          gTilt *= 1.0 - calm;
          gTilt += ripples(p, uTime) * gPool * uRain;
          diffuseColor.rgb = base;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // (the lot is level: its x runs along the road, its z to the road's right)
          vec2 la = normalize(vLotAxis);
          vec3 ax = normalize((viewMatrix * vec4(la.x, 0.0, la.y, 0.0)).xyz);
          vec3 az = normalize((viewMatrix * vec4(-la.y, 0.0, la.x, 0.0)).xyz);
          normal = normalize(normal + ax * gTilt.x + az * gTilt.y);
        }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef USE_ENVMAP
          // (the mirror image takes over from the blurred reflections at once,
          // or the water's edge rings with the lamps in them)
          radiance *= 1.0 - smoothstep(0.0, 0.3, gPool) * 0.85 * uMirrorOn;
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uMirrorOn > 0.5 && gPool > 0.001) {
          vec4 q = uMirrorMatrix * vec4(vDrawn, 1.0);
          vec2 at = q.xy / q.w + gTilt * 0.035;
          vec3 seen = texture2D(uMirror, clamp(at, vec2(0.001), vec2(0.999))).rgb;
          float cosT = clamp(dot(normal, normalize(-vViewPosition)), 0.0, 1.0);
          float F = ${f(LOT.water)} + ${f(1 - LOT.water)} * pow(1.0 - cosT, 5.0);
          totalEmissiveRadiance += seen * F * gPool;
        }`);
  };
  mat.customProgramCacheKey = () => `interstate-lot-${on}`;
  lotMat = mat;
  return mat;
}

// The scene drawn again from under the lot, for its puddles: a camera
// mirrored in the lot's level, its near plane tilted to that level (so
// nothing under the lot gets in the way), at half the picture's size.
// As three.js's Reflector does it, for a material that is not a mirror.
export function createPuddleMirror({ renderer, scale = LOT.mirror }) {
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true });
  target.texture.generateMipmaps = false;
  const cam = new THREE.PerspectiveCamera();
  cam.layers.set(0);
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const n = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const target3 = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const size = new THREE.Vector2();
  PUDDLE_UNIFORMS.uMirror.value = target.texture;
  return {
    // y: the lot's level, where it's drawn (m)
    draw(scene, camera, y) {
      at.set(0, y, 0);
      eye.setFromMatrixPosition(camera.matrixWorld);
      if (eye.y <= y + 0.05) {
        PUDDLE_UNIFORMS.uMirrorOn.value = 0;
        return;
      }
      at.x = eye.x;
      at.z = eye.z;
      const view = at.clone().sub(eye).reflect(n).negate().add(at);
      rot.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rot).add(eye);
      target3.subVectors(at, look).reflect(n).negate().add(at);
      cam.position.copy(view);
      cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
      cam.lookAt(target3);
      cam.near = camera.near;
      cam.far = camera.far;
      cam.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix);
      // the near plane laid along the lot's level
      plane.setFromNormalAndCoplanarPoint(n, at);
      plane.applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const P = cam.projectionMatrix.elements;
      q.x = (Math.sign(clip.x) + P[8]) / P[0];
      q.y = (Math.sign(clip.y) + P[9]) / P[5];
      q.z = -1;
      q.w = (1 + P[10]) / P[14];
      clip.multiplyScalar(2 / clip.dot(q));
      P[2] = clip.x;
      P[6] = clip.y;
      P[10] = clip.z + 1;
      P[14] = clip.w;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      PUDDLE_UNIFORMS.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      renderer.getDrawingBufferSize(size);
      const w = Math.max(2, Math.round(size.x * scale));
      const h = Math.max(2, Math.round(size.y * scale));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      const was = renderer.getRenderTarget();
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(was);
      renderer.shadowMap.autoUpdate = shadows;
      PUDDLE_UNIFORMS.uMirrorOn.value = 1;
    },
    off() {
      PUDDLE_UNIFORMS.uMirrorOn.value = 0;
    },
    dispose() {
      target.dispose();
    },
  };
}
