// The road, in Node: grown from a seed, the same every time, with no gaps,
// no kinks and no NaN however it is asked for.   node --test nightdrive/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Route, PLAN, SECTION } from '../src/route/road.js';

test('the same seed grows the same road, asked for in any order', () => {
  const a = new Route(7);
  const b = new Route(7);
  a.ensure(40000);
  const fa = {};
  const fb = {};
  for (let s = 39000; s > 0; s -= 997) {
    b.frame(s, fb);
    a.frame(s, fa);
    assert.ok(Math.abs(fa.x - fb.x) < 1e-6 && Math.abs(fa.z - fb.z) < 1e-6 && Math.abs(fa.y - fb.y) < 1e-6, `differs at ${s}`);
  }
});

test('the road is smooth and finite, and no curve is tighter than planned', () => {
  const r = new Route(60);
  r.ensure(60000);
  const f = {};
  const g = {};
  let lastTheta = null;
  for (let s = 0; s < 60000; s += 1.7) {
    r.frame(s, f);
    for (const k of ['x', 'y', 'z', 'theta', 'hm', 'bank', 'grade']) assert.ok(Number.isFinite(f[k]), `${k} at ${s}`);
    assert.ok(Math.abs(f.kappa) <= PLAN.kappaMax * 1.0001, `curvature at ${s}`);
    assert.ok(f.hm >= SECTION.medianHalf[0] - 1e-9 && f.hm <= SECTION.medianHalf[1] + 1e-9, `median at ${s}`);
    if (lastTheta !== null) assert.ok(Math.abs(f.theta - lastTheta) < 0.01, `heading jumps at ${s}`);
    lastTheta = f.theta;
    // A metre on, the centreline is a metre on.
    r.frame(s + 1, g);
    const step = Math.hypot(g.x - f.x, g.z - f.z);
    assert.ok(Math.abs(step - 1) < 0.01, `step ${step} at ${s}`);
  }
});

test('the ground is finite everywhere across the road, and the lanes are where the cross-section says', () => {
  const r = new Route(3);
  const f = {};
  for (let s = 100; s < 30000; s += 37) {
    r.frame(s, f);
    for (let d = -760; d <= 760; d += 3.3) assert.ok(Number.isFinite(r.height(s, d, f)), `height at ${s}, ${d}`);
    // The lanes are paved at the road's own height (within the crown and bank).
    const mid = r.height(s, f.hm + SECTION.lane, f);
    assert.ok(Math.abs(mid - f.y) < 0.6, `lane height at ${s}`);
  }
});

test('locate finds a point again', () => {
  const r = new Route(11);
  const f = {};
  const out = {};
  for (let s = 500; s < 20000; s += 413) {
    for (const d of [-40, -12, 0, 6, 30]) {
      r.frame(s, f);
      const x = f.x + f.rx * d;
      const z = f.z + f.rz * d;
      r.locate(x, z, s + 7, out);
      assert.ok(Math.abs(out.s - s) < 0.05 && Math.abs(out.d - d) < 0.05, `locate ${s}, ${d}: ${out.s}, ${out.d}`);
    }
  }
});

test('the back road: finite, within its own curvature, one lane each way, no median', async () => {
  const { ROADS } = await import('../src/route/road.js');
  const r = new Route(5, 'back');
  const f = {};
  for (let s = 0; s < 30000; s += 3.1) {
    r.frame(s, f);
    assert.ok(Math.abs(f.kappa) <= ROADS.back.plan.kappaMax * 1.0001, `curvature at ${s}`);
    assert.equal(f.hm, 0);
    for (let d = -ROADS.back.land.reach; d <= ROADS.back.land.reach; d += 7.3) assert.ok(Number.isFinite(r.height(s, d, f)), `height at ${s}, ${d}`);
    // Our lane and theirs are either side of the centre line.
    assert.ok(Math.abs(r.laneD(s, 1, 1, f) - ROADS.back.section.lane / 2) < 1e-9);
    assert.ok(Math.abs(r.laneD(s, -1, 0, f) + ROADS.back.section.lane / 2) < 1e-9);
  }
});
