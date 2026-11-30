// Farms: out on a country road, a farm with its yard by the road, orchards
// behind. Walk up to a tree and F (the act key) picks the fruit by your
// hand, and held keeps picking; the stand's scale weighs the basket (and
// hands you a donut); eat it from the pack; the hay wagon takes you for a
// ride behind its tractor, down the lane and back, and F hops you off; a
// free tractor can be got on and driven; the hens, goats and cows can be
// petted, fed and called to their feed; and at a farm with a festival, the
// cider stall, the band and the bonfire.
//
// Needs: nothing of what came before (the nearest farm is looked for from
// wherever you are). Leaves: you at a farm that holds a festival, if one's
// near, else at the nearest.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  const state = () => page.evaluate(() => ({ ...world.farms.state, deed: world.farms.deed(), prompt: T.prompt() }));
  const here = () => page.evaluate(() => world.farms.state.at);
  let id = null;

  await step('a farm, found on a road, stood up as you come to it', async () => {
    const s = await page.evaluate(() => world.farms.go());
    assert.ok(s, 'there’s a farm on a road somewhere round about');
    id = s.id;
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 180000 });
    await frames(20);
    assert.equal(await here(), id, 'you’re at it');
    const info = await page.evaluate(() => [...world.farms.shown.values()].map((e) => ({ people: e.people.length, trees: e.built.picks.trees.length, picks: e.built.picks.list.length })));
    assert.ok(info.length >= 1 && info[0].trees > 40 && info[0].picks > 400 && info[0].people >= 4, JSON.stringify(info));
    await shot('farm');
    return { farm: s.name, festival: s.festival, ...info[0] };
  });

  await step('picking: F by a tree picks the apples, held keeps picking, and they’re in your basket', async () => {
    const at = await page.evaluate(() => world.farms.toFruit('apple'));
    assert.ok(at, 'there’s a ripe apple');
    await frames(8);
    assert.ok(await page.evaluate(() => T.until(() => /pick the apples/.test(T.prompt()), 15000)), `F would pick (${(await state()).prompt})`);
    const before = await page.evaluate(() => world.farms.basket.has('apple'));
    await key('KeyF');
    await frames(4);
    assert.equal(await page.evaluate(() => world.farms.basket.has('apple')), before + 1, 'one apple');
    await page.keyboard.down('KeyF');
    await page.waitForTimeout(2200);
    await page.keyboard.up('KeyF');
    await frames(4);
    const after = await page.evaluate(() => world.farms.basket.has('apple'));
    assert.ok(after >= before + 3, `held, it keeps picking (${before} -> ${after})`);
    // a peach, a strawberry and a pumpkin, if the farm has them, by the console
    const got = {};
    for (const kind of ['peach', 'strawberry', 'pumpkin']) {
      if (!(await page.evaluate((k) => world.farms.toFruit(k), kind))) continue;
      await frames(6);
      got[kind] = await page.evaluate((k) => (world.farms.pickOne(), world.farms.basket.has(k)), kind);
    }
    await shot('picked');
    return { apples: after, ...got };
  });

  await step('the stand: weigh your basket, get a donut, and eat it', async () => {
    await page.evaluate((id2) => world.farms.at(id2, -18, 5.5, Math.PI), id);
    await frames(10);
    assert.ok(await page.evaluate(() => T.until(() => /weigh your basket/.test(T.prompt()), 15000)), `F would weigh (${(await state()).prompt})`);
    await key('KeyF');
    await frames(6);
    const donuts = await page.evaluate(() => world.farms.basket.has('donut'));
    assert.equal(donuts, 1, 'a donut for it');
    const had = await page.evaluate(() => world.farms.basket.fruit);
    // eat: the pack's command, the donut first
    assert.ok(await page.evaluate(() => world.game.commands.offers().some((o) => o.id === 'farms-eat' && /donut/.test(o.word))), 'the pack offers it, named for what it would do');
    await page.evaluate(() => world.game.commands.run('farms-eat'));
    await frames(4);
    assert.equal(await page.evaluate(() => world.farms.basket.has('donut')), 0, 'the donut is eaten');
    assert.equal(await page.evaluate(() => world.farms.basket.fruit), had, 'before the fruit');
    return { fruit: had };
  });

  await step('the hay ride: on at the wagon, down the lane, and off', async () => {
    // beside the wagon, which waits behind its tractor, at the start of the lane
    await page.evaluate((id2) => world.farms.at(id2, 3.9, -10, -Math.PI / 2), id);
    await frames(10);
    assert.ok(await page.evaluate(() => T.until(() => /take the hay ride/.test(T.prompt()), 15000)), `F would ride (${(await state()).prompt})`);
    await key('KeyF');
    await frames(6);
    assert.ok(await page.evaluate(() => !!world.farms.riding), 'on the wagon');
    assert.ok(await page.evaluate(() => !world.player.rides.free), 'carried');
    const a = await page.evaluate(() => ({ ...world.player.pos }));
    assert.ok(await page.evaluate(() => T.until(() => world.farms.state.ride.lap > 0.05, 120000)), 'it sets off and goes');
    const b = await page.evaluate(() => ({ ...world.player.pos }));
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 8, `you went with it (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m)`);
    await shot('hay-ride');
    // hop off whenever you like
    await key('KeyF');
    await frames(6);
    assert.ok(await page.evaluate(() => !world.farms.riding && world.player.rides.free), 'hopped off');
    return { lap: (await state()).ride.lap };
  });

  await step('a tractor: get on, drive it, stop, get off', async () => {
    await page.evaluate(() => world.farms.get() && world.farms.get().ride.reset());
    await page.evaluate((id2) => world.farms.at(id2, -9.6, -21, Math.PI / 2), id);
    await frames(10);
    assert.ok(await page.evaluate(() => T.until(() => /drive the tractor/.test(T.prompt()), 15000)), `F would get on (${(await state()).prompt})`);
    await key('KeyF');
    await frames(6);
    assert.ok(await page.evaluate(() => !!world.farms.driving), 'on the tractor');
    const a = await page.evaluate(() => ({ x: world.farms.tractor.x, z: world.farms.tractor.z }));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3500);
    const speed = await page.evaluate(() => world.farms.tractor.speed);
    await page.keyboard.up('KeyW');
    assert.ok(speed > 1, `it goes (${speed.toFixed(1)} m/s)`);
    await page.keyboard.down('KeyS');
    assert.ok(await page.evaluate(() => T.until(() => world.farms.tractor.stopped, 20000)), 'it stops');
    await page.keyboard.up('KeyS');
    const b = await page.evaluate(() => ({ x: world.farms.tractor.x, z: world.farms.tractor.z }));
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 3, 'and it went somewhere');
    await shot('tractor');
    await key('KeyF');
    await frames(6);
    assert.ok(await page.evaluate(() => !world.farms.driving && world.player.rides.free), 'off again');
    return { speed: +speed.toFixed(1) };
  });

  await step('the animals: hens and a rooster, goats, cows; pet a goat, feed a cow an apple, scatter feed for the hens', async () => {
    const all = await page.evaluate(() => world.farms.animals());
    const count = (kind) => all.filter((a) => a.kind === kind).length;
    assert.ok(count('hen') >= 5 && count('goat') >= 3 && count('cow') >= 2, JSON.stringify(all.map((a) => a.kind)));
    const named = all.filter((a) => a.name).map((a) => a.name);
    assert.equal(new Set(named).size, named.length, 'each goat and cow has a name of its own');
    // a goat: F pets it, and it stands there (with nothing to feed it: the fruit you picked is its, if you have any)
    await page.evaluate(() => ['apple', 'peach', 'strawberry', 'pumpkin'].forEach((k) => world.farms.basket.take(k, world.farms.basket.has(k))));
    const goat = await page.evaluate(() => world.farms.toAnimal('goat'));
    assert.ok(goat, 'there’s a goat');
    await frames(8);
    assert.ok(await page.evaluate(() => T.until(() => /pet /.test(T.prompt()), 15000)), `F would pet it (${(await state()).prompt})`);
    await key('KeyF');
    await frames(6);
    const petted = await page.evaluate((name) => world.farms.animals().find((a) => a.name === name), goat.name);
    assert.ok(petted && petted.mode === 'still', `${goat.name} stands to be petted (${petted && petted.mode})`);
    // a cow, and an apple in your basket: F feeds her
    await page.evaluate(() => world.farms.basket.add('apple', 2));
    const cow = await page.evaluate(() => world.farms.toAnimal('cow'));
    assert.ok(cow, 'there’s a cow');
    await frames(8);
    assert.ok(await page.evaluate(() => T.until(() => /feed /.test(T.prompt()), 15000)), `F would feed her (${(await state()).prompt})`);
    const before = await page.evaluate(() => world.farms.basket.has('apple'));
    await key('KeyF');
    await frames(6);
    assert.equal(await page.evaluate(() => world.farms.basket.has('apple')), before - 1, 'the apple is hers');
    await shot('animals');
    // the hens: F scatters feed, and the ones about come to it
    await page.evaluate(() => world.farms.toAnimal('hen'));
    await frames(8);
    assert.ok(await page.evaluate(() => T.until(() => /scatter feed/.test(T.prompt()), 15000)), `F would scatter feed (${(await state()).prompt})`);
    await key('KeyF');
    await frames(10);
    assert.equal(await page.evaluate(() => world.farms.get().lures.length), 1, 'feed is down');
    assert.ok(await page.evaluate(() => T.until(() => world.farms.animals().some((a) => a.kind === 'hen' && a.mode === 'lure'), 30000)), 'a hen goes for it');
    return { hens: count('hen'), goats: count('goat'), cows: count('cow'), cow: cow.name, goat: goat.name };
  });

  await step('a festival: the stalls, the band, and the bonfire', async () => {
    // (the one the golden file pins, if it's there: looking for one outright takes minutes)
    const s = await page.evaluate(async () => (await world.farms.go('farm:road:-3:0:s')) || (await world.farms.go(undefined, { festival: true })));
    if (!s || !s.festival) return { festival: 'none found round about' };
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 180000 });
    await frames(20);
    const st = await state();
    assert.equal(st.at, s.id);
    assert.equal(st.open, true, 'it’s on at this hour');
    // by the cider stall: F gives a cup and a donut
    await page.evaluate(() => {
      const e = world.farms.get();
      const st2 = e.built.fest.spots.stalls.find((x) => x.kind === 'cider');
      const w = (u, v) => ({ u, v });
      void w;
      return world.farms.at(e.site.id, st2.front.x, st2.front.z, 0);
    });
    await frames(10);
    assert.ok(await page.evaluate(() => T.until(() => /cider/.test(T.prompt()), 15000)), `F would ask for cider (${(await state()).prompt})`);
    await key('KeyF');
    await frames(6);
    assert.equal(await page.evaluate(() => world.farms.basket.has('cider') >= 1 && world.farms.basket.has('donut') >= 1), true, 'a cup of cider and a donut');
    // the band is on its stage, and playing: heard from the stage (when there's sound)
    const band = await page.evaluate(() => world.farms.get().band.length);
    assert.equal(band, 3, 'a banjo, a fiddle and a bass');
    await page.evaluate((id2) => world.farms.at(id2, 96, -22, Math.PI / 2), s.id);
    await frames(8);
    const heard = await page.evaluate(async () => {
      const sound = world.sound;
      sound.setEnabled(true);
      if (!(await T.until(() => sound.running, 5000))) return null;
      await T.frames(60);
      const layers = sound.layers.map((l) => l.name);
      for (const kind of ['farm-pick', 'farm-berry', 'farm-pumpkin', 'farm-basket', 'farm-crunch', 'farm-sip', 'farm-bell', 'farm-scale', 'farm-dunk', 'farm-clink', 'farm-cheer']) sound.sfx(kind, { size: 0.5 });
      await T.frames(30);
      sound.setEnabled(false);
      return layers;
    });
    if (heard) for (const name of ['farms-festival', 'farms-bonfire']) assert.ok(heard.includes(name), `its sound is a layer: ${name}`);
    await shot('festival');
    return { farm: s.name, band, sound: !!heard };
  });
}
