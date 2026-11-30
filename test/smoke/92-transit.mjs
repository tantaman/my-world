// The transit network: the airfield by the start has a spur to a town, and a
// route from the start to the airfield is made of the network's legs; a trunk
// line's station can be gone to and its express ridden to the next stop.
//
// Needs: nothing of what came before. Leaves: where it found you.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames }) {
  await step('a spur to the airfield, and a route over it', async () => {
    const field = await page.evaluate(() => {
      const s = world.airports.airports.site('home');
      world.roads.want(s.x, s.z, 3500);
      return { id: s.id, x: s.x, z: s.z, name: s.name };
    });
    // roads and spurs are found a little at a time
    await page.waitForFunction((id) => !!world.roads.roads.spurs.get(id), field.id, { timeout: 400000 });
    const legs = await page.evaluate((f) => {
      const net = world.transit.network();
      const edge = [...net.out.get(f.id)].find((e) => e.mode === 'road');
      const plan = world.transit.plan({ x: 0, z: 0, name: 'here' }, { x: f.x, z: f.z, id: f.id, name: f.name }, { route: true, flights: {} });
      return { edge: !!edge, modes: plan.map((l) => l.mode) };
    }, field);
    assert.ok(legs.edge, 'the airfield is on the road network');
    assert.ok(legs.modes.length >= 1);
    return legs;
  });

  await step('ride a trunk line', async () => {
    // (the hub squares round the start: the line between Honeydale and Mossbrook)
    const first = await page.evaluate(() => {
      const line = world.railway.lines.trunk(-1, 1, 'e');
      return line ? { id: line.id, station: line.stations[0].id, name: line.stations[0].name, pace: line.pace.speed } : null;
    });
    assert.ok(first, 'there is a trunk line there');
    assert.ok(first.pace > 11, 'its trains are quicker than the loops’');
    await page.evaluate((id) => world.railway.go(id), first.station);
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 120000 });
    await frames(20);
    await page.evaluate((id) => world.railway.soon(id, 4), first.station);
    await page.waitForFunction((id) => world.railway.list(80).some((s) => s.id === id && s.due === 0), first.station, { timeout: 120000 });
    await frames(5);
    await key('KeyF');
    assert.ok(await page.evaluate(() => world.railway.aboard), 'aboard the express');
    await page.waitForFunction(() => {
      const a = world.railway.aboard;
      const e = a && world.railway.trains.get(`${a.line}#${a.train}`);
      return e && e.w.v > 12;
    }, null, { timeout: 120000 });
    return { from: first.name };
  });
}
