import test from 'node:test';
import assert from 'node:assert/strict';
import { SclRuntime, formatDiagnostic } from '../src/lang/index.ts';
import { compileForm, compileFormParts, deriveInkColor, installFormDsl } from '../src/ir/index.ts';
import { createMaterialSample, evalDistance, evalMaterialSample, meshSdf, meshSdfParts } from '../src/sim/index.ts';
import { SCULPT_PRESETS } from '../src/presets.ts';

function compileScl(src: string) {
  const rt = new SclRuntime({ seed: 1234 });
  installFormDsl(rt);
  const res = rt.eval(src);
  if (!res.ok) {
    assert.fail(`SCL eval failed:\n${formatDiagnostic(res.error)}`);
  }
  return compileForm(res.value);
}

test('unit sphere SDF compiles and meshes with exact radius and 100% outward CCW winding', () => {
  const sdf = compileScl('(paint {:color (rgb "#8ef043")} (sphere 1.0))');
  assert.ok(Math.abs(evalDistance(sdf, 0, 0, 0) - -1.0) < 1e-6);
  assert.ok(Math.abs(evalDistance(sdf, 1, 0, 0)) < 1e-6);
  assert.ok(Math.abs(evalDistance(sdf, 0, 2, 0) - 1.0) < 1e-6);

  const mesh = meshSdf(sdf, { resolution: 28 });
  assert.ok(mesh.vertexCount > 200);
  assert.ok(mesh.triangleCount > 400);

  // Every vertex lies right on radius 1.0 with outward smooth normal
  for (let v = 0; v < mesh.vertexCount; v++) {
    const o = v * 3;
    const x = mesh.positions[o], y = mesh.positions[o + 1], z = mesh.positions[o + 2];
    const r = Math.hypot(x, y, z);
    assert.ok(Math.abs(r - 1.0) < 0.03, `Vertex radius ${r} deviated from 1.0`);
    const nx = mesh.normals[o], ny = mesh.normals[o + 1], nz = mesh.normals[o + 2];
    const dot = (x * nx + y * ny + z * nz) / r;
    assert.ok(dot > 0.92, `Normal not pointing outward: dot=${dot}`);
  }

  // Every non-degenerate triangle's geometric face normal must point outward (CCW winding!)
  for (let t = 0; t < mesh.triangleCount; t++) {
    const i0 = mesh.indices[t * 3] * 3;
    const i1 = mesh.indices[t * 3 + 1] * 3;
    const i2 = mesh.indices[t * 3 + 2] * 3;
    const ax = mesh.positions[i0], ay = mesh.positions[i0 + 1], az = mesh.positions[i0 + 2];
    const bx = mesh.positions[i1], by = mesh.positions[i1 + 1], bz = mesh.positions[i1 + 2];
    const cx = mesh.positions[i2], cy = mesh.positions[i2 + 1], cz = mesh.positions[i2 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const area2 = Math.hypot(fx, fy, fz);
    if (area2 < 1e-8) continue;
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
    const outward = fx * mx + fy * my + fz * mz;
    assert.ok(outward > 0, `Triangle ${t} is wound inward (dot=${outward})`);
  }
});

test('color-tinted ink derivation produces chromatic dark inks matching each hue', () => {
  const limeInk = deriveInkColor([0.56, 0.94, 0.26]);
  // Forest-green ink: green channel dominates red & blue while staying dark
  assert.ok(limeInk[1] > limeInk[0] && limeInk[1] > limeInk[2]);
  assert.ok(limeInk[1] < 0.45);

  const orangeInk = deriveInkColor([1.0, 0.58, 0.07]);
  // Burnt-umber ink: red > green > blue
  assert.ok(orangeInk[0] > orangeInk[1] && orangeInk[1] > orangeInk[2]);
  assert.ok(orangeInk[0] < 0.45);

  const blueInk = deriveInkColor([0.35, 0.72, 0.98]);
  // Deep navy ink: blue dominates
  assert.ok(blueInk[2] > blueInk[0] && blueInk[2] > blueInk[1]);
});

test('CSG combinators, smooth-union color blending, mirror, radial, and deformers', () => {
  const sdf = compileScl(`
    (smooth-union 0.4
      (paint {:color [1 0 0]} (at [-0.6 0 0] (sphere 0.7)))
      (paint {:color [0 0 1]} (at [ 0.6 0 0] (sphere 0.7))))
  `);
  // Origin is smoothly bridged inside the union
  assert.ok(evalDistance(sdf, 0, 0, 0) < 0);
  const mid = createMaterialSample();
  evalMaterialSample(sdf, 0, 0, 0, mid);
  // Halfway between red and blue -> purple blend (~0.5, 0, 0.5)
  assert.ok(Math.abs(mid.r - 0.5) < 0.05);
  assert.ok(Math.abs(mid.b - 0.5) < 0.05);

  // Mirror across X produces symmetric geometry
  const mirrored = compileScl('(mirror :x (at [1.2 0 0] (sphere 0.4)))');
  assert.ok(evalDistance(mirrored, 1.2, 0, 0) < -0.35);
  assert.ok(evalDistance(mirrored, -1.2, 0, 0) < -0.35);
  assert.ok(evalDistance(mirrored, 0, 0, 0) > 0.5);

  // Subtract carves a hollow interior cleanly
  const hollow = compileScl('(subtract (box [2 2 2] {:round 0.1}) (sphere 0.8))');
  assert.ok(evalDistance(hollow, 0, 0, 0) > 0.7);
  assert.ok(evalDistance(hollow, 0.9, 0.9, 0.9) < 0);

  // Radial symmetry, arch, prism, ribbed-tube, twist, bend, displace all compile & mesh
  const rich = compileScl(`
    (union
      (radial 5 {:axis :y} (at [0.9 0 0] (prism {:sides 6 :r 0.2 :h 0.6})))
      (at [0 0.8 0] (arch {:width 1.4 :height 1.2 :depth 0.4 :thickness 0.2}))
      (ribbed-tube {:points [[0 0 0] [0.6 0.4 0.2] [1.0 0.9 0]] :r 0.12 :ribs 8 :amp 0.22})
      (at [0 -0.6 0] (displace {:noise :fbm :freq 2.0 :amp 0.05 :octaves 2 :seed 1} (torus 0.7 0.2))))
  `);
  const richMesh = meshSdf(rich, { resolution: 24 });
  assert.ok(richMesh.triangleCount > 200);
});

test('SDF compiler enforces node, repeat, and bounds limits with structured errors', () => {
  assert.throws(
    () => compileScl('(radial 200 (at [1 0 0] (sphere 0.2)))'),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'err/repeat-limit',
  );
  assert.throws(
    () => compileScl('(sphere -1)'),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'err/domain',
  );
  assert.throws(
    () => compileScl('(sphere 100)'),
    (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'err/bounds-exceeded',
  );
});

test('all workshop character presets evaluate, compile into parts, and mesh cleanly', () => {
  for (const preset of SCULPT_PRESETS) {
    const rt = new SclRuntime({ seed: 1234 });
    installFormDsl(rt);
    const res = rt.eval(preset.source);
    assert.equal(res.ok, true, `${preset.id} eval failed`);
    const parts = compileFormParts(res.value);
    assert.ok(parts.length >= 4, `${preset.id} expected multiple split parts, got ${parts.length}`);
    const meshes = meshSdfParts(parts, { resolution: 28 });
    const totalTris = meshes.reduce((acc, m) => acc + m.triangleCount, 0);
    assert.ok(totalTris > 800, `${preset.id} produced too few triangles: ${totalTris}`);
  }
});
