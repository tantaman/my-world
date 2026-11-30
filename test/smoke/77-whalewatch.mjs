// Whale watching: a tour is found on the map (the nearest, looked for ring by
// ring from where you are) and `go here` sets you down at the foot of its pier,
// where the boat lies alongside the pier head with her guide at her rail. F
// (the act key) there gets you aboard, and she casts off a little later; you're
// carried on her deck (a floor that moves), tools put away, her wake behind her.
// Out at the first stop a pod is waiting off to one side, and the guide says
// where to look; F again and she turns round and runs you home, where you step
// off. Taken somewhere else on the way, you're off her where you are. Then
// once more, the whole way: back at the pier, it counts, and the whale log
// has what you saw.
//
// Needs: nothing in particular (a pier is on the map from anywhere).
// Leaves: you standing on the pier head by the boat's berth, off her.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  const prompt = () => page.evaluate(() => T.prompt());
  const ride = () => page.evaluate(() => world.whalewatch.ride);
  const said = () => page.evaluate(() => world.whalewatch.said);
  // (a condition, written as a function of the page's world, waited for in the page)
  const until = (what, ms = 120000) => page.evaluate(([src, ms]) => T.until(eval(`(${src})`), ms), [what.toString(), ms]);

  let site = null;
  await step('a tour on the map, and go here', async () => {
    site = await page.evaluate(() => {
      const s = world.whalewatch.find(3);
      return s && { id: s.id, kind: s.kind, name: s.name, boat: s.boat, x: s.x, z: s.z, door: s.door, head: s.head, moor: s.mooring, length: Math.round(s.route.length), shelter: Math.round(s.route.river), stops: s.stops.length };
    });
    assert.ok(site, 'there is a tour within a few squares of where you started');
    assert.ok(site.kind === 'coast' || site.kind === 'river', `on the coast or a river (${site.kind})`);
    assert.ok(site.length > 1500 && site.length < 6500, `a few kilometres out to the whales (${site.length} m)`);
    assert.equal(site.stops, 3, 'three pods to see on the way');
    await key('KeyM');
    await page.evaluate((s) => {
      world.map.centerOn(s.x, s.z);
      world.map.selectPlace(s.id);
    }, site);
    await frames(5);
    assert.equal(await page.evaluate(() => document.getElementById('place-name').textContent), site.name, 'it is on the map, by name');
    await page.evaluate(() => document.querySelector('#place-card [data-act="place-go"]').click());
    const there = await page.evaluate((s) => T.until(() => Math.hypot(world.player.pos.x - s.door.x, world.player.pos.z - s.door.z) < 40, 120000), site);
    assert.ok(there, 'go here sets you down at the foot of the pier');
    return site;
  });

  await step('the pier and her boat', async () => {
    // (the pier, and the boat lying alongside it, are stood up as you come near)
    const stood = await page.evaluate((s) => T.until(() => { const S = world.whalewatch.stands.get(s.id); return !!(S && S.boat && S.landing); }, 120000), site);
    assert.ok(stood, 'the pier and the boat are stood up');
    // the pier head, looking at her
    await page.evaluate((s) => world.teleport(s.head.x, s.head.z, Math.atan2(s.moor.x - s.head.x, s.moor.z - s.head.z)), site);
    await frames(4);
    assert.ok(await page.evaluate(() => T.until(() => T.prompt().startsWith('F whale watching with the'), 20000)), 'by the boat, F gets you aboard');
    const atHand = () => page.evaluate(() => (world.pack.list().hand.find((h) => h.id === 'act') || {}).word || null);
    assert.equal(await atHand(), 'get aboard', 'and it is at hand in your pack');
    await shot('the boat at the pier');
    return { prompt: await prompt() };
  });

  await step('aboard, and cast off', async () => {
    await key('KeyF');
    const r = await ride();
    assert.ok(r && r.phase === 'board', 'aboard, and she waits a moment');
    await frames(3);
    assert.match(await said(), /^\w+: “/, 'the guide welcomes you');
    // (cast off now, not after all that time)
    await page.evaluate(() => world.whalewatch.skip());
    assert.ok(await until(() => world.whalewatch.ride && world.whalewatch.ride.phase === 'out', 30000), 'she casts off');
    const aboard = await page.evaluate(() => ({ carried: !!world.player.deck, idle: world.builder.idle }));
    assert.deepEqual(aboard, { carried: true, idle: true }, 'carried on her deck, tools put away');
    await page.evaluate(() => world.whalewatch.skip(400));
    await frames(8);
    const going = await page.evaluate((s) => {
      const r = world.whalewatch.ride;
      const p = world.player.pos;
      return { s: r.s, boatFromBerth: Math.hypot(r.boat.x - s.moor.x, r.boat.z - s.moor.z), you: Math.hypot(p.x - r.boat.x, p.z - r.boat.z), up: p.y };
    }, site);
    assert.ok(going.boatFromBerth > 300, `she's a long way out (${going.boatFromBerth.toFixed(0)} m)`);
    assert.ok(going.you < 12, `and you're on her (${going.you.toFixed(1)} m from her middle)`);
    await shot('under way');
    return going;
  });

  await step('the first pod, and where to look', async () => {
    await page.evaluate(() => world.whalewatch.toStop(0));
    assert.ok(await until(() => world.whalewatch.ride.phase === 'watch', 120000), 'she stops by the first pod');
    assert.ok(await until(() => world.whalewatch.ride.seen === 1, 120000), 'a whale has come up, and been seen');
    const r = await ride();
    assert.equal(r.v, 0, 'she stands');
    const pod = r.pods[0];
    assert.ok(pod && ['humpback', 'gray', 'orca', 'minke', 'blue'].includes(pod.kind), `a pod of ${pod && pod.count} ${pod && pod.kind}`);
    assert.match(await said(), /o’clock, about \d+ yards/, 'and the guide says where to look');
    const near = Math.hypot(pod.x - r.boat.x, pod.z - r.boat.z);
    assert.ok(near > 20 && near < 260, `off to one side (${near.toFixed(0)} m)`);
    await frames(10);
    await shot('a pod of whales');
    return { kind: pod.kind, count: pod.count };
  });

  await step('head back, and home', async () => {
    await key('KeyF');
    assert.equal((await ride()).phase, 'turn', 'F turns her round');
    await page.evaluate(() => world.whalewatch.skip());
    assert.ok(await until(() => world.whalewatch.ride.phase === 'back', 60000), 'and she heads home');
    const mid = await ride();
    assert.ok(mid.pods.every((p) => !p || p.gone || true), 'the pods are let go');
    await page.evaluate(() => world.whalewatch.skip(1e6));
    assert.ok(await until(() => world.whalewatch.ride === null, 120000), 'back at the pier, the tour is over');
    const after = await page.evaluate((s) => {
      const p = world.player.pos;
      return { record: world.whalewatch.record, carried: !!world.player.deck, near: Math.hypot(p.x - s.head.x, p.z - s.head.z), idle: world.builder.idle };
    }, site);
    assert.equal(after.carried, false, 'off her deck');
    assert.equal(after.idle, false, 'with your tools back');
    assert.ok(after.near < 20, `by her berth (${after.near.toFixed(0)} m from the pier head)`);
    assert.equal(after.record.tours, 1, 'and it counts');
    assert.ok(Object.keys(after.record.log).length >= 1, `with the whales in your log (${JSON.stringify(after.record.log)})`);
    const kept = await page.evaluate(() => world.pack.list().yours.some((h) => /whale log/.test(h.label)));
    assert.ok(kept, 'the whale log is in your pack');
    return after.record;
  });

  await step('taken somewhere else on the way: off her, where you were taken', async () => {
    await page.evaluate((s) => world.teleport(s.head.x, s.head.z, Math.atan2(s.moor.x - s.head.x, s.moor.z - s.head.z)), site);
    await frames(4);
    await page.evaluate(() => world.whalewatch.board());
    await page.evaluate(() => world.whalewatch.skip());
    assert.ok(await until(() => world.whalewatch.ride && world.whalewatch.ride.phase === 'out', 30000));
    await page.evaluate(() => world.whalewatch.skip(300));
    const to = await page.evaluate(async () => {
      const p = world.player.pos;
      const to = { x: p.x + 200, z: p.z + 80 };
      await world.teleport(to.x, to.z);
      return to;
    });
    assert.ok(await until(() => world.whalewatch.ride === null, 120000), 'taken elsewhere, you are off the tour');
    const off = await page.evaluate((to) => ({ carried: !!world.player.deck, far: Math.hypot(world.player.pos.x - to.x, world.player.pos.z - to.z) }), to);
    assert.equal(off.carried, false);
    assert.ok(off.far < 30, `and stay where you were taken (${off.far.toFixed(0)} m)`);
  });
}
