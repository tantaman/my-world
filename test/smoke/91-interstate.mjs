// Interstate 60: stand by the car on the on-ramp and press F, and you're on
// the road, in the car, the forest put away and the keys the road's own; W
// drives, C holds the speed and the lane, L the high beams; at a motel F
// gets out, and its lamps are lit; N takes the old road instead; B brings
// you back to the woods by the car.
//
// Needs: nothing in particular (the on-ramp is a walk from where you first
// arrive, and go() takes you there from anywhere).
// Leaves: you on the pull-off beside the car.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  const road = (fn, arg) => page.evaluate(fn, arg);

  await step('onto Interstate 60', async () => {
    await page.evaluate(() => world.interstate.go());
    const site = await page.evaluate(() => world.interstate.site && { id: world.interstate.site.id });
    assert.ok(site, 'there is an on-ramp');
    assert.equal(await page.evaluate((id) => world.map.places.get(id)?.name, site.id), 'Interstate 60 on-ramp', 'on the map');
    await frames(5);
    assert.equal(await page.evaluate(() => world.act.here()?.word), 'drive', 'by the car, F drives');
    await shot('the-on-ramp');
    await key('KeyF');
    await page.evaluate(() => T.until(() => world.interstate.on, 60000));
    await frames(5);
    const there = await road(() => ({
      on: world.interstate.on,
      covered: world.game.covered,
      mode: world.game.commands.mode,
      aboard: !!world.player.aboard,
      inCar: world.interstate.visit.you.inCar,
      cruise: world.interstate.visit.car.cruise,
      kind: world.interstate.visit.kind,
    }));
    assert.deepEqual(there, { on: true, covered: true, mode: 'interstate', aboard: true, inCar: true, cruise: true, kind: 'interstate' }, 'on the road, in the car, on cruise, the forest put away');
    await key('KeyM');
    assert.equal(await page.evaluate(() => world.map.isOpen), false, 'the forest’s keys do nothing here');
    await shot('the-road');
    return { site: site.id };
  });

  await step('driving it', async () => {
    const s0 = await road(() => world.interstate.visit.s);
    await frames(30);
    const s1 = await road(() => world.interstate.visit.s);
    assert.ok(s1 > s0 + 2, `cruise drives on (${(s1 - s0).toFixed(1)} m)`);
    await key('KeyL');
    assert.equal(await road(() => world.interstate.visit.headlights.state.high), true, 'L puts the high beams on');
    await key('KeyL');
    await key('KeyC');
    assert.equal(await road(() => world.interstate.visit.car.cruise), false, 'C lets go of the cruise');
    await key('KeyC');
    assert.equal(await road(() => world.interstate.visit.car.cruise), true, 'and takes it back');
    return { metres: Math.round(s1 - s0) };
  });

  await step('a motel off the road', async () => {
    // set down a little before the next motel, stopped; get out, and walk onto its lot
    const s0 = await road(() => {
      const { route, s } = world.interstate.visit;
      for (let at = s + 1000; at < s + 30000; at += 1000) {
        const m = route.motelSite(at);
        if (m !== null && m > s + 500) return m;
      }
      return null;
    });
    assert.ok(s0 !== null, 'a motel ahead');
    await road(() => world.interstate.leave());
    await road((at) => world.interstate.drive('interstate', at), s0 - 120);
    await page.evaluate(() => T.until(() => world.interstate.on, 60000));
    await road(() => {
      const v = world.interstate.visit;
      v.car.cruise = false;
      v.car.v = 0;
    });
    await frames(3);
    await key('KeyF');
    assert.equal(await road(() => world.interstate.visit.you.inCar), false, 'F gets out, stopped');
    await road((s) => {
      const v = world.interstate.visit;
      const r = v.route;
      const f = r.frame(s, {});
      const d = f.hm + r.lanesW + r.motelShapeOf(s).lot.near + 30;
      Object.assign(v.you, { x: f.x + f.rx * d, z: f.z + f.rz * d, s, y: r.height(s, d, f) });
    }, s0);
    await page.evaluate(() => T.until(() => world.interstate.visit.motelHere(), 30000));
    await frames(5);
    const at = await road(() => {
      const v = world.interstate.visit;
      const m = v.motelHere();
      return { name: m?.name.name ?? null, lamps: v.motelLights.lights.filter((l) => l.intensity > 0).length, reflections: !!v.scene.environment };
    });
    assert.ok(at.name, 'on a motel’s lot');
    assert.ok(at.lamps >= 4, `its lamps lit (${at.lamps})`);
    assert.ok(at.reflections, 'and what it reflects taken');
    await shot('a-motel');
    return at;
  });

  await step('the old road, and back to the woods', async () => {
    await key('KeyN');
    await page.evaluate(() => T.until(() => world.interstate.on && world.interstate.visit.kind === 'back', 60000));
    await frames(5);
    await shot('the-old-road');
    await key('KeyB');
    await page.evaluate(() => T.until(() => !world.interstate.on, 30000));
    await frames(3);
    const back = await road(() => ({ on: world.interstate.on, covered: world.game.covered, mode: world.game.commands.mode, aboard: !!world.player.aboard, kind: world.interstate.record.kind, been: world.interstate.record.been }));
    assert.deepEqual(back, { on: false, covered: false, mode: null, aboard: false, kind: 'back', been: true }, 'back in the woods, by the car, the road remembered');
    return back;
  });
}
