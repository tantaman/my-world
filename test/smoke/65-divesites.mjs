// Dive spots: out at the nearest one there's a buoy on the water and it is on
// the map; go down over it and you've dived it.
//
// Needs: a world new to this browser, grown on the newest land, with the
// real Earth's sea a long walk from the start.
// Leaves: you where it found you, out of the water.

import assert from 'node:assert/strict';

export default async function ({ page, step, frames, shot }) {
  await step('a dive spot: its buoy, its place on the map, and diving it', async () => {
    const back = await page.evaluate(() => ({ x: world.player.pos.x, z: world.player.pos.z, yaw: world.player.yaw }));
    // the nearest square with one, looking outward from the start a ring of squares at a time
    const spot = await page.evaluate(() => {
      const sites = world.divesites.sites;
      const [ci, cj] = sites.constructor.square(world.player.start.x, world.player.start.z);
      let best = null;
      for (let r = 0; r <= 24 && !best; r++) {
        for (let j = cj - r; j <= cj + r; j++) {
          for (let i = ci - r; i <= ci + r; i++) {
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
            let s;
            try {
              s = sites.cell(i, j);
            } catch {
              continue; // (its land hasn't come yet)
            }
            if (s && (!best || Math.hypot(s.x - world.player.start.x, s.z - world.player.start.z) < Math.hypot(best.x - world.player.start.x, best.z - world.player.start.z))) best = s;
          }
        }
      }
      return best && { id: best.id, x: best.x, z: best.z, name: best.name, kind: best.kind, depth: best.depth };
    });
    assert.ok(spot, 'there is a dive spot within reach of the start');
    await page.evaluate(async (s) => world.teleport(s.x + 4, s.z), spot);
    await frames(10);

    const there = await page.evaluate(
      (id) => T.until(() => world.divesites.shown.has(id), 90000).then((shown) => {
        const place = world.marks.findPlace(id);
        return { shown, place: place && { kind: place.kind, name: place.name, note: place.note } };
      }),
      spot.id,
    );
    assert.ok(there.shown, 'its buoy and what is on the bed are stood up as you come near');
    assert.equal(there.place?.kind, 'dive spot', 'it is a place on the map');
    assert.equal(there.place.name, spot.name);
    assert.match(there.place.note, /m down/, 'and says what is down there');

    // shift takes you under, over it
    await page.keyboard.down('ShiftLeft');
    const went = await page.evaluate(() => T.until(() => world.underwater.under && world.player.under > 2, 90000));
    await page.keyboard.up('ShiftLeft');
    assert.ok(went, 'holding shift takes you under');
    const dived = await page.evaluate((id) => T.until(() => world.divesites.visited.has(id), 30000), spot.id);
    assert.ok(dived, 'under the buoy, you have dived it');
    await shot('a-dive-spot');

    await page.keyboard.down('Space');
    await page.evaluate(() => T.until(() => !world.underwater.under, 90000));
    await page.keyboard.up('Space');
    await page.evaluate(async (b) => world.teleport(b.x, b.z, b.yaw), back);
    return spot;
  });
}
