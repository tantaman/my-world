// The railway: Y opens the stations beside the map; pick one and you're on
// its platform; a train comes in, F (the act key) gets you on, it carries you
// to the next station, and F there gets you off onto its platform. As it goes
// F stands you up to walk the car and sit down again; at the next station
// you walk out of an open door, and back in.
//
// Needs: nothing in particular (if no line is within reach of wherever the parts
// before leave you, it walks you to one first).
// Leaves: you on a station's platform, the train you came on pulling out.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  await step('take the train', async () => {
    // a line in reach: the stations of the nearest loop, if there are none by
    const near = await page.evaluate(async () => {
      if (world.railway.list(7000).some((st) => st.dist < 5000)) return null;
      const p = world.player.pos;
      const L = world.railway.lines;
      let best = null;
      for (let r = 1; r <= 6 && !best; r++) {
        for (let dj = -r; dj <= r; dj++) {
          for (let di = -r; di <= r; di++) {
            const line = L.cell(Math.floor(p.x / 3000) + di, Math.floor(p.z / 3000) + dj);
            if (line && (!best || Math.hypot(line.x[0] - p.x, line.z[0] - p.z) < best.d)) best = { d: Math.hypot(line.x[0] - p.x, line.z[0] - p.z), x: line.x[0], z: line.z[0] };
          }
        }
      }
      if (best) await world.teleport(best.x + 40, best.z);
      return best;
    });
    if (near) await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 120000 });
    await key('KeyY');
    assert.ok(await page.evaluate(() => world.map.isOpen && world.map.tab === 'rail'), 'Y opens the map on its stations');
    await page.waitForFunction(() => document.querySelectorAll('#rail-panel button[data-station]').length > 0, null, { timeout: 60000 });
    const id = await page.evaluate(() => document.querySelector('#rail-panel button[data-station]').dataset.station);
    await page.click(`#rail-panel button[data-station="${id}"]`);
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 60000 });
    await frames(20);
    const there = await page.evaluate((id) => {
      const st = world.railway.lines.byId(id);
      const p = world.player.pos;
      return { name: st.name, on: world.player.underfoot && world.player.underfoot.surface, d: +Math.hypot(p.x - st.x, p.z - st.z).toFixed(1), map: world.map.isOpen };
    }, id);
    assert.ok(there.on === 'boards' && there.d < 6 && !there.map, `you are on the platform at ${there.name} (${JSON.stringify(there)})`);
    // a train comes in (the clock is moved on, so the play-through doesn't wait)
    await page.evaluate((id) => world.railway.soon(id, 4), id);
    await page.waitForFunction((id) => world.railway.list(80).some((s) => s.id === id && s.due === 0), id, { timeout: 120000 });
    await frames(5);
    assert.match(await page.evaluate(() => T.prompt()), /get on/, 'beside it, F would get you on');
    await key('KeyF');
    const on = await page.evaluate(() => world.railway.aboard);
    assert.ok(on, 'F and you are aboard');
    await shot('aboard');
    // it pulls out with you on it
    await page.waitForFunction(() => {
      const a = world.railway.aboard;
      const e = a && world.railway.trains.get(`${a.line}#${a.train}`);
      return e && e.w.v > 3;
    }, null, { timeout: 120000 });
    const away = await page.evaluate((id) => {
      const st = world.railway.lines.byId(id);
      return Math.hypot(world.player.pos.x - st.x, world.player.pos.z - st.z);
    }, id);
    assert.ok(away > 10, `it carries you off (${away.toFixed(0)} m)`);
    // on your feet as it goes: F stands you up, you walk the aisle, and sit down again
    assert.match(await page.evaluate(() => T.prompt()), /stand up/, 'in your seat as it goes, F stands you up');
    await key('KeyF');
    await frames(10);
    const up = await page.evaluate(() => ({ aboard: world.railway.aboard, deck: !!world.player.deck }));
    assert.ok(up.aboard && up.aboard.standing && up.deck, `on your feet, carried by the car (${JSON.stringify(up)})`);
    const inCar = () => page.evaluate(() => {
      const a = world.railway.aboard;
      const e = a && world.railway.trains.get(`${a.line}#${a.train}`);
      const g = e.train.cars[a.car].group;
      const p = world.player.pos;
      const c = Math.cos(g.rotation.y);
      const s = Math.sin(g.rotation.y);
      const dx = p.x - g.position.x;
      const dz = p.z - g.position.z;
      return { across: dx * c - dz * s, along: dx * s + dz * c, up: p.y - g.position.y };
    });
    const at0 = await inCar();
    assert.ok(Math.abs(at0.across) < 0.3 && Math.abs(at0.up - 1.05) < 0.2, `in the aisle, on the floor (${JSON.stringify(at0)})`);
    // along the aisle (the camera behind you: W goes the way you look)
    await page.evaluate(() => { const p = world.player; p.camYaw = p.yaw + Math.PI; });
    await page.keyboard.down('KeyW');
    await frames(40);
    await page.keyboard.up('KeyW');
    await frames(10);
    const at1 = await inCar();
    assert.ok(Math.abs(at1.along - at0.along) > 0.5, 'walked along the car');
    assert.ok(Math.abs(at1.across) < 1.15 && Math.abs(at1.along) < 4.9, `and is still inside it (${JSON.stringify(at1)})`);
    await shot('walking the car');
    // back to a seat, and down in it
    await page.keyboard.down('KeyS');
    const by = await page.evaluate(() => T.until(() => world.act.here()?.word === 'sit down', 20000));
    await page.keyboard.up('KeyS');
    await frames(5);
    assert.ok(by, 'by a seat, F sits you down');
    await key('KeyF');
    await frames(5);
    assert.equal(await page.evaluate(() => world.railway.aboard?.standing), false, 'in a seat again');
    await key('KeyF');
    await frames(5);
    assert.equal(await page.evaluate(() => world.railway.aboard?.standing), true, 'and up again');
    // ...to the next station, where you walk out of an open door onto its platform
    const next = await page.evaluate(() => {
      const a = world.railway.aboard;
      const e = world.railway.trains.get(`${a.line}#${a.train}`);
      world.railway.wait(Math.max(0, e.w.due - 3));
      return e.line.stations[e.w.next].id;
    });
    await page.waitForFunction(() => {
      const a = world.railway.aboard;
      const e = a && world.railway.trains.get(`${a.line}#${a.train}`);
      return e && e.w.at >= 0 && e.w.v < 0.2;
    }, null, { timeout: 120000 });
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 60000 });
    await frames(10);
    const door = await page.evaluate(() => world.railway.door());
    assert.ok(door, 'it stands at a station, its doors open on the platform side');
    await page.evaluate((d) => { world.player.steer = { x: d.inside.x, z: d.inside.z }; }, door);
    assert.ok(await page.evaluate((d) => T.until(() => Math.hypot(world.player.pos.x - d.inside.x, world.player.pos.z - d.inside.z) < 0.5, 30000), door), 'walked to the door');
    await page.evaluate((d) => { world.player.steer = { x: d.out.x, z: d.out.z }; }, door);
    const off = await page.evaluate(() => T.until(() => !world.railway.aboard, 30000));
    await page.evaluate(() => { world.player.steer = null; });
    assert.ok(off, 'walked out of the door');
    await frames(10);
    const out = await page.evaluate(() => ({ on: world.player.underfoot && world.player.underfoot.surface, deck: !!world.player.deck }));
    assert.ok(out.on === 'boards' && !out.deck, `on the platform (${JSON.stringify(out)})`);
    // and back in through it
    await page.evaluate((d) => { world.player.steer = { x: d.inside.x, z: d.inside.z }; }, door);
    const back = await page.evaluate(() => T.until(() => world.railway.aboard?.standing === true, 30000));
    await page.evaluate(() => { world.player.steer = null; });
    assert.ok(back, 'walked in through the door: aboard, on your feet');
    // F at a station gets you off onto its platform
    await frames(10);
    assert.match(await page.evaluate(() => T.prompt()), /get off/, 'at a station, F would get you off');
    await key('KeyF');
    await frames(10);
    const done = await page.evaluate((next) => {
      const st = world.railway.lines.byId(next);
      const p = world.player.pos;
      return { aboard: world.railway.aboard, name: st.name, on: world.player.underfoot && world.player.underfoot.surface, d: +Math.hypot(p.x - st.x, p.z - st.z).toFixed(1) };
    }, next);
    assert.ok(!done.aboard && done.on === 'boards' && done.d < 20, `off at ${done.name}, on its platform (${JSON.stringify(done)})`);
    return { from: there.name, to: done.name };
  });
}
