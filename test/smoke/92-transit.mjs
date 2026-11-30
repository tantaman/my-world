// The transit network: the airfield by the start has a spur to a town, and a
// route from the start to the airfield is made of the network's legs.
//
// Needs: nothing of what came before. Leaves: where it found you.

import assert from 'node:assert/strict';

export default async function ({ page, step }) {
  await step('a spur to the airfield, and a route over it', async () => {
    const field = await page.evaluate(() => {
      const s = world.airports.airports.site('home');
      world.roads.want(s.x, s.z, 3500);
      return { id: s.id, x: s.x, z: s.z, name: s.name };
    });
    // roads and spurs are found a little at a time
    await page.waitForFunction((id) => !!world.roads.roads.spurs.get(id), field.id, { timeout: 180000 });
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
}
