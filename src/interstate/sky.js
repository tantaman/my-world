// The night sky over the interstate: a dome round the eye, drawn first and
// never fogged, at about a real rural sky's brightness (cd/m^2, the units
// the lights are in): airglow, darker overhead and paler toward the horizon;
// the glow of towns over the horizon, warm, in a few directions; stars, a
// pixel wide, their brightnesses spread as magnitudes are; the Milky Way
// when the moon is down; the moon with its phase, lighting the air round it
// blue; and cloud, from a few wisps to a low overcast lit from below by the
// towns, hiding the stars.
//
// Stars are laid on a cube's faces (a grid on each, one star at most to a
// cell, kept inside it), so each pixel need look in one cell only; the
// cells' ids are kept under 2^24, where a float still counts every integer.
import * as THREE from 'three';

export const NIGHT_SKY = {
  zenith: [0.00011, 0.00014, 0.00024],
  horizon: [0.0022, 0.0023, 0.0026],     // (airglow, and the haze over the land: the treeline black against it)
  townGlow: [0.009, 0.0054, 0.0024],
  moonSky: [0.007, 0.012, 0.024],
  moonDisc: 1800,
  moonRadius: 0.0068,
  overcast: [0.0011, 0.0009, 0.0008],
  starCells: 900,
  starChance: 0.045,
  starFaint: 0.00025,
  starBright: 1.6,
  milky: 0.00035,
};

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(6)).join(', ')})`;

export function createSky({ seed, moon }) {
  const az = 2.2 + (seed % 7) * 0.4;
  const el = 0.32;
  const moonDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const towns = [0, 1, 2].map((k) => {
    const a = (seed * 0.37 + k * 2.1) % 6.283;
    return new THREE.Vector3(Math.cos(a), [1, 0.45, 0.25][k], Math.sin(a));
  });
  const uniforms = {
    uTime: { value: 0 },
    uMoon: { value: moon },
    uMoonDir: { value: moonDir.clone() },
    uTowns: { value: towns },
    uGalPole: { value: new THREE.Vector3(0.3, 0.55, -0.78).normalize() },
    uCloud: { value: 0 },
    uHaze: { value: new THREE.Color(...NIGHT_SKY.horizon) },
  };
  const S = NIGHT_SKY;
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uMoon, uCloud;
      uniform vec3 uMoonDir, uGalPole, uHaze;
      uniform vec3 uTowns[3];
      varying vec3 vDir;
      float h1(float n) { return fract(sin(n) * 43758.5453123); }
      float vn(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float n = i.x + i.y * 57.0 + i.z * 113.0;
        return mix(mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y),
                   mix(mix(h1(n + 113.0), h1(n + 114.0), f.x), mix(h1(n + 170.0), h1(n + 171.0), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s / 0.9375; }
      vec3 stars(vec3 dir) {
        vec3 a = abs(dir);
        bool fx = a.x > a.y && a.x > a.z;
        bool fy = !fx && a.y > a.z;
        float face = fx ? (dir.x > 0.0 ? 0.0 : 1.0) : fy ? (dir.y > 0.0 ? 2.0 : 3.0) : (dir.z > 0.0 ? 4.0 : 5.0);
        vec2 uv = fx ? dir.yz / a.x : fy ? dir.xz / a.y : dir.xy / a.z;
        vec2 g = (uv * 0.5 + 0.5) * ${S.starCells.toFixed(1)};
        vec2 cell = floor(g);
        float id = cell.x + cell.y * ${S.starCells.toFixed(1)} + face * ${(S.starCells * S.starCells).toFixed(1)};
        if (h1(id * 0.000731 + 0.13) > ${S.starChance}) return vec3(0.0);
        vec2 at = vec2(h1(id * 0.00117 + 0.31), h1(id * 0.00093 + 0.77)) * 0.6 + 0.2;
        vec2 px = max(vec2(fwidth(g.x), fwidth(g.y)), vec2(1e-5));
        vec2 dpx = (fract(g) - at) / px;
        float spot = exp(-dot(dpx, dpx) / 0.55);
        float m = min(1.0, pow(max(h1(id * 0.00137 + 0.53), 1e-4), -0.8) * ${S.starFaint});
        float t = h1(id * 0.00191 + 0.91);
        vec3 tint = mix(vec3(1.0, 0.78, 0.55), vec3(0.75, 0.85, 1.0), smoothstep(0.2, 0.8, t));
        float tw = 1.0 - h1(id + floor(uTime * 12.0)) * 0.35 * (1.0 - smoothstep(0.0, 0.4, dir.y));
        return tint * m * ${S.starBright.toFixed(3)} * spot * tw;
      }
      void main() {
        vec3 dir = normalize(vDir);
        float up = max(dir.y, 0.0);
        float moonUp = smoothstep(-0.05, 0.1, uMoonDir.y) * uMoon;
        vec3 base = mix(${v3(S.horizon)}, ${v3(S.zenith)}, smoothstep(0.0, 0.6, up));
        vec3 towns = vec3(0.0);
        for (int k = 0; k < 3; k++) {
          float along = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uTowns[k].x, 0.0, uTowns[k].z))), 0.0);
          towns += ${v3(S.townGlow)} * uTowns[k].y * pow(along, 6.0) * exp(-up * 9.0);
        }
        float toMoon = dot(dir, uMoonDir);
        vec3 moonAir = ${v3(S.moonSky)} * moonUp * (0.55 + pow(max(toMoon, 0.0), 6.0) * 1.5 + exp((toMoon - 1.0) * 300.0) * 6.0);
        float gal = dot(dir, uGalPole);
        float band = exp(-gal * gal / 0.03);
        float clumps = max(fbm(dir * 5.0) * 1.2 + 0.1, 0.0);
        float lanes = smoothstep(0.55, 0.35, fbm(dir * 9.0 + 3.1)) * exp(-gal * gal / 0.004) * 0.6;
        vec3 milky = vec3(0.85, 0.9, 1.0) * band * clumps * (1.0 - lanes) * ${S.milky.toFixed(6)} * (1.0 - moonUp * 0.85);
        vec3 starfield = (stars(dir) + milky) * smoothstep(0.0, 0.25, up);
        vec2 flat_ = dir.xz / (dir.y + 0.08);
        float cn = fbm(vec3(flat_ * 0.9 + vec2(uTime * 0.004, uTime * 0.0015), 1.7));
        float cover = smoothstep(1.0 - uCloud - 0.1, 1.0 - uCloud + 0.25, cn) * smoothstep(0.0, 0.08, up);
        cover = max(cover, smoothstep(0.75, 1.0, uCloud));
        vec3 cloudLit = ${v3(S.overcast)} * (cn * 0.7 + 0.5) + towns * 2.2 + ${v3(S.moonSky)} * moonUp * cn * 1.2;
        float ang = sqrt(max(2.0 - toMoon * 2.0, 0.0));
        float disc = smoothstep(${S.moonRadius.toFixed(5)}, ${(S.moonRadius * 0.85).toFixed(5)}, ang);
        vec3 local = (dir - uMoonDir) / ${S.moonRadius.toFixed(5)};
        float phaseEdge = 1.0 - uMoon * 2.0;
        float lit = smoothstep(phaseEdge - 0.08, phaseEdge + 0.08, local.x * 0.7 + local.y * 0.7);
        float maria = fbm(local * 2.2 + vec3(5.0, 1.0, 2.0)) * 0.25 + 0.75;
        vec3 moonFace = vec3(1.0, 0.97, 0.9) * ${S.moonDisc.toFixed(1)} * disc * lit * maria * smoothstep(0.0, 0.05, uMoon);
        vec3 clear = base + towns + moonAir + starfield + moonFace;
        // (through thin cloud the moon's disc shows faintly; through overcast, not at all)
        vec3 c = mix(clear, cloudLit + moonFace * 0.002 * (1.0 - smoothstep(0.7, 0.95, uCloud)), cover);
        c = mix(c, uHaze + towns * 0.5, smoothstep(0.08, 0.0, up));
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 64, 32), material);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return {
    object: mesh,
    uniforms,
    moonDir,
    update(t, eye) {
      uniforms.uTime.value = t;
      mesh.position.copy(eye);
    },
  };
}
