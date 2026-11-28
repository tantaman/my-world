// The frame after the scene is drawn, as one RenderPipeline, after the
// abduction study's (its post/pipeline.js):
//
//   the scene, HDR and 4x multisampled
//   bloom of it (taken after the exposure, so its threshold is the screen's)
//   then, per pixel, one lens pass: rain on the glass (post/windshield.js)
//   bends where the scene is sampled; the scene and its bloom, with a soft
//   streak through bright lights as old glass gives them; the light the air
//   scatters toward the eye from every lamp on the fog's list; tone mapping
//   and the grade; grain, a slight fringe toward the edges, the vignette.
import { RenderPipeline, Matrix4, Vector3 } from 'three/webgpu';
import {
  Fn, pass, uniform, vec2, vec3, vec4, float, screenUV, screenSize, dot, length, normalize, min, max, mix, smoothstep, pow,
  hash, floor, getViewPosition, clamp,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { grade, GRADE } from './grade.js';
import { scatter, fogUniforms, beamAir } from '../sky/fog.js';
import { beamCandela, beamUniforms } from '../car/beam.js';
import { LAMP } from '../car/headlights.js';
import { createWindshield } from './windshield.js';

export const LENS = {
  fringe: 0.0016,        // colour fringing at the corners, of the radius
  grain: 0.035,          // film grain, on the encoded value, strongest in the darks
  vignette: [0.55, 1.25],// from the middle, in half-heights: where it starts and where it is dark
  vignetteDepth: 0.55,
  streak: 0.16,          // the streak through bright lights, against their bloom
  streakLength: 0.07,    // of the width, either side
  scatterFar: 1500,      // m: the sky counts as this far for the air's glow
};

const BLOOM = { strength: 0.55, radius: 0.3, threshold: 2.6, clamp: 30 };

export function createPipeline(renderer, scene, camera, { scatterLights, has }) {
  const scenePass = pass(scene, camera, { samples: 4 });
  const color = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');

  const u = {
    time: uniform(0),
    exposure: uniform(GRADE.exposure),
    projInv: uniform(new Matrix4()),
    camWorld: uniform(new Matrix4()),
    eye: uniform(new Vector3()),
    black: uniform(0),
  };

  // What blooms: the exposed light, clamped (keeping its hue), so a few
  // pixels of the moon or a lamp's face (thousands of times the road) glow
  // as a bright thing does in a lens and do not wash the whole frame.
  const exposed = Fn(() => {
    const c = color.sample(screenUV).rgb.mul(u.exposure);
    const m = max(max(c.r, c.g), max(c.b, 1e-4));
    return vec4(c.mul(min(float(1), float(BLOOM.clamp).div(m))), 1);
  })();
  const glow = has('bloom') ? bloom(exposed, BLOOM.strength, BLOOM.radius, BLOOM.threshold) : null;
  const glowTex = glow ? glow.getTextureNode() : null;
  // (the scene camera's view depth: what is nearer than the glass is the cabin)
  const glass = has('drops') ? createWindshield({ viewZ: scenePass.getViewZNode(), time: u.time }) : null;

  // The exposed light arriving at a source uv: the scene and its bloom.
  const sceneAt = (uv) => {
    const c = color.sample(uv).rgb.mul(u.exposure);
    return glowTex ? c.add(glowTex.sample(uv).rgb) : c;
  };

  // A horizontal streak through bright lights: the bloom smeared sideways.
  const streak = Fn(([uv]) => {
    const sum = vec3(0).toVar();
    const taps = 10;
    for (let i = 1; i <= taps; i++) {
      const o = (i / taps) * LENS.streakLength;
      const w = Math.exp(-((i / taps) * 3.2));
      sum.addAssign(glowTex.sample(uv.add(vec2(o, 0))).rgb.add(glowTex.sample(uv.sub(vec2(o, 0))).rgb).mul(w));
    }
    return sum.mul(LENS.streak / 4);
  });

  const airGlow = Fn(([uv]) => {
    const d = depth.sample(uv).r;
    const viewPos = getViewPosition(uv, d, u.projInv);
    const dist = min(length(viewPos), LENS.scatterFar);
    const ray = normalize(u.camWorld.mul(vec4(normalize(viewPos), 0)).xyz);
    const lamps = scatter(u.eye, ray, dist, scatterLights.uniforms, u.time, fogUniforms.density, fogUniforms.floor);
    // The car's own beams, marched (only through the glass: the cabin is nearer than 1.2 m).
    const jitter = hash(screenUV.mul(screenSize).dot(vec2(1, 917)).add(u.time.mul(60).floor()));
    const own = has('beamair') ? beamAir(u.eye, ray, dist, fogUniforms.density, fogUniforms.floor, beamCandela, beamUniforms.pos, jitter)
      .mul(vec3(LAMP.colour.r, LAMP.colour.g, LAMP.colour.b)).mul(smoothstep(1.0, 1.4, dist)) : vec3(0);
    return lamps.add(own).mul(u.exposure);
  });

  const lens = Fn(() => {
    const suv = screenUV;
    const pix = suv.mul(screenSize);
    const aspect = screenSize.x.div(screenSize.y);
    const p = suv.sub(0.5).mul(vec2(aspect.mul(2), 2));
    const r2 = dot(p, p);
    // Rain on the glass bends where each pixel looks (and blurs it).
    const drop = glass ? glass.at(suv) : null;
    const uv = drop ? suv.add(drop.offset) : suv;
    const fr = r2.mul(LENS.fringe);
    const dir = suv.sub(0.5);
    const mid = sceneAt(uv).toVar();
    const red = sceneAt(uv.add(dir.mul(fr))).r;
    const blue = sceneAt(uv.sub(dir.mul(fr))).b;
    let hdr = vec3(red, mid.g, blue).toVar();
    if (drop) hdr.assign(mix(hdr, glowTex ? glowTex.sample(uv).rgb.mul(1.6).add(mid.mul(0.3)) : mid, drop.blur));
    if (glowTex && has('streak')) hdr.addAssign(streak(uv));
    if (has('scatter')) hdr.addAssign(airGlow(uv));
    if (drop) hdr.addAssign(drop.glint.mul(glowTex ? glowTex.sample(uv).rgb.add(0.002) : vec3(0)));
    if (drop) hdr.mulAssign(drop.shade);
    let c = grade(hdr).toVar();
    if (has('grain')) {
      // Film grain, changing every frame, strongest in the darks.
      const n = hash(pix.x.add(pix.y.mul(4096.0)).add(floor(u.time.mul(30)).mul(1013.0))).sub(0.5)
        .add(hash(pix.x.mul(1.7).add(pix.y.mul(911.0)).add(floor(u.time.mul(30)).mul(37.0))).sub(0.5));
      // (added to the encoded value, as film's grain is, so the darks are not swamped)
      const enc = pow(max(c, 0), vec3(1 / 2.2)).toVar();
      const y = dot(enc, vec3(0.2126, 0.7152, 0.0722));
      enc.addAssign(n.mul(LENS.grain).mul(float(1).sub(y.mul(0.6))));
      c.assign(pow(max(enc, 0), vec3(2.2)));
    }
    const vig = float(1).sub(smoothstep(LENS.vignette[0], LENS.vignette[1], length(p.div(vec2(aspect.mul(0.75), 1)))).mul(LENS.vignetteDepth));
    c.mulAssign(pow(vig, 2.2));
    c.mulAssign(float(1).sub(u.black));
    return vec4(max(c, 0), 1);
  });

  const pipeline = new RenderPipeline(renderer);
  pipeline.outputNode = lens();

  return {
    pipeline,
    uniforms: u,
    glass,
    update(t) {
      u.time.value = t;
      camera.updateMatrixWorld();
      u.projInv.value.copy(camera.projectionMatrixInverse);
      u.camWorld.value.copy(camera.matrixWorld);
      u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    },
    render() { pipeline.render(); },
  };
}
