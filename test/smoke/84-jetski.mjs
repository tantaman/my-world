// Jet ski rentals: find the nearest, go to its dock, climb onto a moored ski,
// open the throttle, and get off again.
//
// Needs: nothing from the parts before it. Leaves: you in the water off a
// rental's dock, the ski back on its mooring.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  await step('find a rental and walk out on its dock', async () => {
    const at = await page.evaluate(async () => {
      const s = await world.jetski.find();
      if (!s) return null;
      const d = await world.jetski.go(s.id);
      return { id: s.id, name: s.name, water: s.water, open: s.open, went: d, x: s.x, z: s.z, yaw: s.yaw, mooring: s.slots[0].z };
    });
    assert.ok(at, 'a rental is found');
    assert.ok(at.went, `and stood up (${at.name})`);
    assert.match(at.name, / Jet Ski Rentals$/);
    // out along the dock to its first ski (the dock is as long as the beach needs)
    await page.evaluate(async (s) => {
      const lx = 0;
      const lz = s.mooring;
      await world.teleport(s.x + lx * Math.cos(s.yaw) + lz * Math.sin(s.yaw), s.z - lx * Math.sin(s.yaw) + lz * Math.cos(s.yaw), s.yaw);
      await T.frames(20);
    }, at);
    const dock = await page.evaluate(() => ({ prompt: T.prompt(), standing: !world.player.swimming, y: world.player.pos.y }));
    assert.ok(dock.standing, 'standing on the dock');
    assert.match(dock.prompt, /F get on the jet ski/, `the prompt offers the ski (${dock.prompt})`);
    await shot('dock');
    // and back over the shoulder at the shack
    await page.evaluate((s) => {
      // (the shack stands behind the bank, to the left of the dock)
      const c = Math.cos(s.yaw);
      const n = Math.sin(s.yaw);
      const x = s.x - 6.2 * c - 6 * n;
      const z = s.z + 6.2 * n - 6 * c;
      world.look(Math.atan2(x - world.player.pos.x, z - world.player.pos.z) + Math.PI, 0.1); // (the camera's yaw is the way it looks, turned round)
    }, at);
    await frames(10);
    await shot('shack');
    await page.evaluate((s) => world.look(s.yaw + Math.PI, 0.1), at);
    await frames(5);
    return { id: at.id, water: at.water, open: at.open };
  });

  await step('ride it flat out, and get off', async () => {
    await key('KeyF');
    const on = await page.evaluate(() => ({ ride: world.jetski.ride, idle: world.builder.idle, toast: document.getElementById('toast').textContent, by: world.player.rides.by, carrier: !!world.player.carrier }));
    assert.ok(on.ride, `on a jet ski (${JSON.stringify(on)})`);
    assert.equal(on.idle, true, 'tools put away while you ride');
    // out over the water, bow first, the way the ski is pointing
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    const fast = await page.evaluate(async () => {
      let most = 0;
      for (let i = 0; i < 150; i++) {
        await T.frames(1);
        most = Math.max(most, Math.hypot(world.player.vel.x, world.player.vel.z));
      }
      return { most, swimming: world.player.swimming };
    });
    await shot('riding');
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    assert.ok(fast.swimming, 'afloat');
    assert.ok(fast.most > 15, `fast (${fast.most.toFixed(1)} m/s)`);
    // out in open water: F says there's nothing to step onto, and F again slips you over the side
    await key('KeyF');
    const said = await page.evaluate(() => ({ toast: document.getElementById('toast').textContent, ride: !!world.jetski.ride }));
    const steppedOff = !said.ride;
    if (!steppedOff) {
      assert.match(said.toast, /F again to slip over the side/, `told how to get off (${said.toast})`);
      await key('KeyF');
    }
    await frames(5);
    const off = await page.evaluate(() => ({ ride: world.jetski.ride, rec: world.jetski.record, riding: world.player.rides.free }));
    assert.equal(off.ride, null, 'off it');
    assert.equal(off.riding, true, 'and nothing has you any more');
    assert.ok(off.rec.rides >= 1 && off.rec.fastest > 15, `the ride is kept (${JSON.stringify(off.rec)})`);
    // it's a rental: the ski is back on its mooring
    const back = await page.evaluate(() => world.jetski.list().length > 0);
    assert.ok(back);
    return { top: Math.round(fast.most * 10) / 10, rides: off.rec.rides };
  });
}
