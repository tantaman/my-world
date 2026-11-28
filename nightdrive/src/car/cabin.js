// The inside of the car, from the driver's seat: the dash and its brow over
// the instruments, the cluster (an 85-mile-an-hour speedometer, a tach, fuel
// and temperature, the odometer, and the lamps for cruise, high beam and the
// signals, all lit amber and dimmed for the night), the needles, the wheel
// (which turns as the car steers), the radio's green display, the pillars,
// the headliner, the mirror, the door's top and the long hood out ahead.
//
// At night almost all of this is dark: it reads as silhouette against the
// lit road, edged by the instruments' own glow. Car-local axes: +X ahead,
// +Y up, +Z right; the origin on the ground under the car's middle.
import {
  Group, Mesh, BoxGeometry, PlaneGeometry, TorusGeometry, CylinderGeometry, ExtrudeGeometry, Shape, CanvasTexture,
  MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MeshBasicNodeMaterial, SRGBColorSpace, Color, Vector3, PointLight,
  BufferGeometry, Float32BufferAttribute, DoubleSide,
} from 'three/webgpu';
import { texture, uniform, vec2, vec3, float, uv, color, mix, smoothstep, normalWorld, positionLocal, mx_noise_float } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CAR } from './drive.js';

export const CABIN = {
  glow: 0.55,                 // cd/m^2 of the instruments' brightest marks (dimmed for night)
  needle: 1.1,
  radio: 0.5,
  amber: new Color('#ff8a2e'),
  green: new Color('#7dffb0'),
  paint: '#2a0f12',           // the hood: a deep maroon, black at night
};

const MPH = 2.23694;

// A dark plastic or fabric.
function trim(hex, rough = 0.7, grain = 0.15) {
  const m = new MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  // (the roof hides most of the sky from the inside: little of it to
  // reflect; main.js hands these the sky's cube at this strength)
  m.envMapIntensity = 0.12;
  m.userData.inside = true;
  const n = mx_noise_float(positionLocal.mul(180)).mul(grain).add(1);
  m.colorNode = color(hex).mul(n);
  return m;
}

function extrudeX(points, width, z0, bevel = 0.01) {
  const s = new Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) s.lineTo(x, y);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, z0);
  return g;
}

// A box from one point to another, a w by t section.
function beam(a, b, w, t, material) {
  const A = new Vector3(...a);
  const B = new Vector3(...b);
  const len = A.distanceTo(B);
  const m = new Mesh(new BoxGeometry(len, t, w), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), B.clone().sub(A).normalize());
  return m;
}

// The cluster's face, painted: dials, numerals, the odometer, the lamps.
function drawCluster(ctx, W, H, st) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const dial = (cx, cy, r, max, step, label, sweep = 1.5 * Math.PI) => {
    const a0 = Math.PI * 0.75;
    ctx.strokeStyle = '#ff9a40';
    ctx.fillStyle = '#ff9a40';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a0 + sweep);
    ctx.stroke();
    ctx.font = `${Math.round(r * 0.2)}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let v = 0; v <= max + 1e-6; v += step / 2) {
      const a = a0 + (v / max) * sweep;
      const major = Math.abs((v / step) - Math.round(v / step)) < 1e-6;
      const r0 = r * (major ? 0.82 : 0.9);
      ctx.lineWidth = major ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
      if (major) ctx.fillText(String(v), cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64);
    }
    ctx.font = `${Math.round(r * 0.13)}px Helvetica, Arial, sans-serif`;
    ctx.fillText(label, cx, cy + r * 0.42);
  };
  const r = H * 0.4;
  dial(W * 0.62, H * 0.52, r, 85, 10, 'MPH');
  dial(W * 0.3, H * 0.52, r * 0.82, 6, 1, 'RPM x1000');
  // Fuel and temperature, small, at the ends.
  ctx.font = `${Math.round(H * 0.07)}px Helvetica, Arial, sans-serif`;
  ctx.fillText('E', W * 0.06, H * 0.78); ctx.fillText('F', W * 0.12, H * 0.78);
  ctx.fillText('C', W * 0.88, H * 0.78); ctx.fillText('H', W * 0.94, H * 0.78);
  ctx.fillRect(W * 0.07, H * 0.6, W * 0.04 * st.fuel, H * 0.03);
  ctx.fillRect(W * 0.89, H * 0.6, W * 0.025, H * 0.03);
  // The odometer.
  ctx.fillStyle = '#0c0603';
  ctx.fillRect(W * 0.545, H * 0.7, W * 0.15, H * 0.1);
  ctx.fillStyle = '#ffb070';
  ctx.font = `${Math.round(H * 0.075)}px "Courier New", monospace`;
  ctx.fillText(st.odo, W * 0.62, H * 0.755);
  // Lamps: the signals, high beam (blue) and cruise (green).
  const lamp = (on, x, y, col, text) => {
    ctx.fillStyle = on ? col : '#0a0a0a';
    ctx.font = `bold ${Math.round(H * 0.075)}px Helvetica, Arial, sans-serif`;
    ctx.fillText(text, x, y);
  };
  lamp(st.left, W * 0.45, H * 0.12, '#40ff60', '◀');
  lamp(st.right, W * 0.79, H * 0.12, '#40ff60', '▶');
  lamp(st.high, W * 0.62, H * 0.12, '#4a7dff', '≣D');
  lamp(st.cruise, W * 0.3, H * 0.86, '#50ff70', 'CRUISE');
}

function drawRadio(ctx, W, H, text) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#8affb8';
  ctx.font = `${Math.round(H * 0.5)}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H * 0.52);
}

export function createCabin() {
  const group = new Group();
  group.name = 'cabin';
  const E = CAR.eye;
  const dark = trim('#0b0b0c', 0.62);
  const dash = trim('#0d0c0c', 0.75, 0.25);
  const fabric = trim('#3a3530', 0.95, 0.3);
  const door = trim('#141312', 0.8);

  // The hood: a long, slightly crowned panel out to the front, with a crease down its middle.
  {
    const nx = 24;
    const nz = 16;
    const x0 = 0.92;
    const x1 = 2.42;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= nx; i++) {
      const t = i / nx;
      const x = x0 + (x1 - x0) * t;
      const half = 0.8 - 0.05 * t * t;
      for (let j = 0; j <= nz; j++) {
        const v = (j / nz) * 2 - 1;
        const z = v * half;
        const crown = 0.035 * (1 - v * v) + 0.006 * Math.max(0, 1 - Math.abs(v) * 14);
        const y = 0.985 - 0.11 * t - 0.03 * t * t + crown - 0.05 * Math.max(0, Math.abs(v) - 0.85) / 0.15;
        pos.push(x, y, z);
      }
    }
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const a = i * (nz + 1) + j;
        const b = a + 1;
        const c = a + nz + 1;
        const d = c + 1;
        idx.push(a, b, c, c, b, d);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const paint = new MeshPhysicalNodeMaterial({ color: new Color(CABIN.paint), roughness: 0.32, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 });
    const hood = new Mesh(g, paint);
    hood.name = 'hood';
    group.add(hood);
  }

  // The dash: a slab under the windshield, its top falling toward the glass.
  group.add(new Mesh(extrudeX([[0.95, 0.982], [0.62, 0.968], [0.47, 0.95], [0.43, 0.925], [0.41, 0.72], [0.33, 0.56], [0.32, 0.45], [0.95, 0.45]], 1.5, -0.75), dash));
  // The brow over the instruments.
  group.add(new Mesh(extrudeX([[0.66, 0.968], [0.48, 1.0], [0.41, 0.992], [0.385, 0.965], [0.47, 0.95]], 0.5, E.z - 0.25, 0.012), dash));

  // The cluster's face, under the brow, tilted toward the driver.
  const W = 1024;
  const H = 360;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const face = new CanvasTexture(canvas);
  face.colorSpace = SRGBColorSpace;
  const glow = uniform(CABIN.glow);
  const faceMat = new MeshBasicNodeMaterial({ fog: false });
  faceMat.colorNode = texture(face, uv()).rgb.mul(glow);
  const cw = 0.44;
  const ch = (cw * H) / W;
  const cluster = new Mesh(new PlaneGeometry(cw, ch), faceMat);
  const clusterAt = new Vector3(0.405, 0.884, E.z);
  cluster.position.copy(clusterAt);
  cluster.lookAt(clusterAt.clone().add(new Vector3(-1, 0.42, 0)));
  group.add(cluster);
  // A dark surround behind it.
  const surround = new Mesh(new PlaneGeometry(cw + 0.06, ch + 0.05), dark);
  surround.position.copy(clusterAt).add(new Vector3(0.006, -0.002, 0));
  surround.quaternion.copy(cluster.quaternion);
  group.add(surround);

  // The needles: thin bars from each dial's centre, turning in the face's plane.
  const needleMat = new MeshBasicNodeMaterial({ fog: false });
  needleMat.colorNode = vec3(1.0, 0.32, 0.06).mul(CABIN.needle);
  const needle = (u, v, len) => {
    const pivot = new Group();
    pivot.position.set((u - 0.5) * cw, (0.5 - v) * ch, 0.002);
    const bar = new Mesh(new BoxGeometry(len, 0.0028, 0.001), needleMat);
    bar.position.x = len * 0.42;
    pivot.add(bar);
    cluster.add(pivot);
    return pivot;
  };
  const speedNeedle = needle(0.62, 0.52, ch * 0.4 * 0.95);
  const rpmNeedle = needle(0.3, 0.52, ch * 0.4 * 0.8);

  // The wheel: a rim, a hub and three spokes, on a column tilted toward the driver.
  const wheel = new Group();
  const wheelAt = new Vector3(0.27, 0.8, E.z);
  wheel.position.copy(wheelAt);
  wheel.lookAt(wheelAt.clone().add(new Vector3(-1, 0.58, 0)));
  const spin = new Group();
  wheel.add(spin);
  const rimMat = new MeshPhysicalNodeMaterial({ color: new Color('#0d0b0a'), roughness: 0.45, clearcoat: 0.3 });
  spin.add(new Mesh(new TorusGeometry(0.19, 0.016, 12, 64), rimMat));
  spin.add(new Mesh(new CylinderGeometry(0.06, 0.07, 0.05, 24).rotateX(Math.PI / 2).translate(0, 0, -0.02), dark));
  for (const a of [Math.PI / 2 + 0.0, Math.PI / 2 + 2.2, Math.PI / 2 - 2.2]) {
    const spoke = new Mesh(new BoxGeometry(0.14, 0.03, 0.012), dark);
    spoke.position.set(Math.cos(a + Math.PI) * 0.12, Math.sin(a + Math.PI) * 0.12, -0.01);
    spoke.rotation.z = a;
    spin.add(spoke);
  }
  group.add(wheel);
  group.add(beam([0.27, 0.8, E.z], [0.6, 0.62, E.z], 0.07, 0.07, dark));

  // The radio, in the middle of the dash, its display green.
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 64;
  const rctx = rc.getContext('2d');
  const radioTex = new CanvasTexture(rc);
  radioTex.colorSpace = SRGBColorSpace;
  const radioMat = new MeshBasicNodeMaterial({ fog: false });
  radioMat.colorNode = texture(radioTex, uv()).rgb.mul(CABIN.radio);
  const radioBody = new Mesh(new RoundedBoxGeometry(0.05, 0.06, 0.2, 2, 0.006), dark);
  radioBody.position.set(0.44, 0.79, 0.06);
  radioBody.rotation.z = -0.25;
  group.add(radioBody);
  const radioFace = new Mesh(new PlaneGeometry(0.12, 0.03), radioMat);
  radioFace.position.set(-0.026, 0.006, 0);
  radioFace.rotation.y = -Math.PI / 2;
  radioBody.add(radioFace);

  // The pillars, the windshield's top, the headliner, the visors, the mirror.
  group.add(beam([0.95, 0.985, -0.735], [0.24, 1.37, -0.655], 0.085, 0.05, dark));
  group.add(beam([0.95, 0.985, 0.735], [0.24, 1.37, 0.655], 0.085, 0.05, dark));
  group.add(beam([0.26, 1.37, -0.68], [0.26, 1.37, 0.68], 0.06, 0.05, fabric));
  const liner = new Mesh(new PlaneGeometry(1.7, 1.4), fabric);
  liner.rotation.x = Math.PI / 2;
  liner.rotation.z = Math.PI / 2;
  liner.position.set(-0.45, 1.395, 0);
  group.add(liner);
  for (const z of [-0.36, 0.36]) {
    const visor = new Mesh(new RoundedBoxGeometry(0.17, 0.02, 0.4, 2, 0.008), fabric);
    visor.position.set(0.15, 1.355, z);
    visor.rotation.z = 0.12;
    group.add(visor);
  }
  const mirror = new Group();
  mirror.position.set(0.3, 1.27, -0.04);
  mirror.rotation.y = -0.18;
  mirror.add(new Mesh(new RoundedBoxGeometry(0.05, 0.075, 0.27, 2, 0.015), dark));
  // The glass shows the view out the back (car/mirror.js draws it), turned
  // left for right as a mirror does, dimmed as a mirror flipped to night is.
  const glassMat = new MeshBasicNodeMaterial({ fog: false });
  glassMat.colorNode = vec3(0.004, 0.0045, 0.005);
  const glass = new Mesh(new PlaneGeometry(0.25, 0.058), glassMat);
  glass.position.x = -0.027;
  glass.rotation.y = -Math.PI / 2;
  mirror.add(glass);
  group.add(mirror);
  group.add(beam([0.32, 1.37, -0.04], [0.3, 1.3, -0.04], 0.02, 0.02, dark));

  // The doors' tops and the side mirror out on the left.
  group.add(new Mesh(new BoxGeometry(1.9, 0.08, 0.14).translate(-0.1, 0.96, -0.79), door));
  group.add(new Mesh(new BoxGeometry(1.9, 0.08, 0.14).translate(-0.1, 0.96, 0.79), door));
  const sideMirror = new Mesh(new RoundedBoxGeometry(0.1, 0.12, 0.17, 2, 0.02), dark);
  sideMirror.position.set(0.72, 1.03, -0.98);
  group.add(sideMirror);

  // The instruments' own light on the wheel and the dash round them.
  const spill = new PointLight(CABIN.amber, 0.012, 1.2, 2);
  spill.position.set(0.47, 0.9, E.z);
  group.add(spill);

  // (the roof and pillars shade the dash from the moon: main.js gives the moon a shadow round the car)
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });

  const st = { odo: '', left: false, right: false, high: false, cruise: false, fuel: 0.62 };
  let radioText = '';
  let drawn = '';
  return {
    object: group,
    // Show a view (a texture) in the mirror, at this share of its light.
    mirror(tex, share) {
      // (a render target is sampled with v = 0 at its top, on either backend; and a mirror turns left for right)
      glassMat.colorNode = texture(tex, vec2(float(1).sub(uv().x), float(1).sub(uv().y))).rgb.mul(share).add(vec3(0.0015, 0.0017, 0.002));
      glassMat.needsUpdate = true;
    },
    // car (car/drive.js), and the lamps: { left, right, high }; the radio's text.
    update(car, lamps, radio) {
      spin.rotation.z = -(car.wheel * Math.PI) / 180;
      const mph = Math.max(0, car.v * MPH);
      const a0 = Math.PI * 0.75;
      speedNeedle.rotation.z = -(a0 + (Math.min(mph, 88) / 85) * 1.5 * Math.PI);
      rpmNeedle.rotation.z = -(a0 + (Math.min(car.rpm, 6200) / 6000) * 1.5 * Math.PI);
      st.odo = String(Math.floor(48213 + car.odometer / 1609.344 * 10) / 10).padStart(7, '0');
      st.left = lamps.left;
      st.right = lamps.right;
      st.high = lamps.high;
      st.cruise = car.cruise;
      const key = JSON.stringify(st);
      if (key !== drawn) {
        drawCluster(ctx, W, H, st);
        face.needsUpdate = true;
        drawn = key;
      }
      if (radio !== radioText) {
        drawRadio(rctx, 256, 64, radio);
        radioTex.needsUpdate = true;
        radioText = radio;
      }
    },
  };
}
