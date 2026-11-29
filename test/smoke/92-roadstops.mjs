// Roadside stops: out on a country road, a gas station or a motel with a
// restroom. In through its door (it swings open), up to a free stall, F (the
// act key) and you're sat down in it, looking at the back of its door; hold
// F and let go, and something comes of it, more the longer it's held; F to
// wipe, F to flush, and you're up and out in front of the stall. The man in
// the next stall is there, his boots under the partition, and before long
// he says something.
//
// Needs: nothing of what came before (the nearest stop is looked for from
// wherever you are). Leaves: you standing in its restroom.

import assert from 'node:assert/strict';

export default async function ({ page, step, key, frames, shot }) {
  const state = () => page.evaluate(() => ({ ...world.roadstops.state, prompt: T.prompt(), toast: document.getElementById('toast').textContent, sight: !!world.player.sight, eye: world.player.fromEye }));

  await step('into the restroom at a roadside stop', async () => {
    const s = await page.evaluate(() => world.roadstops.enter());
    assert.ok(s, 'there’s a stop on a road somewhere round about');
    await page.waitForFunction(() => world.chunks.isFullyLoaded(), null, { timeout: 120000 });
    await frames(20);
    const st = await state();
    assert.ok(st.inside && st.at === s.id, `you’re in its restroom (${JSON.stringify(st)})`);
    await shot('restroom');
    return { stop: s.name, kind: s.kind, neighbour: st.neighbour };
  });

  await step('a stall: sit down, push, wipe, flush', async () => {
    const st0 = await state();
    const k = [0, 1, 2].find((i) => !st0.neighbour || i !== st0.neighbour.stall);
    await page.evaluate((k) => world.roadstops.toStall(k), k);
    await frames(5);
    assert.ok(await page.evaluate(() => T.until(() => /use the stall/.test(T.prompt()), 10000)), `in front of a free stall, F would go in (${(await state()).prompt})`);
    await key('KeyF');
    await frames(10);
    let st = await state();
    assert.ok(st.sat && st.sat.k === k, `sat down in stall ${k} (${JSON.stringify(st.sat)})`);
    assert.ok(st.eye, 'looking out of your own eyes');
    await shot('stall');
    // hold F a good while, and let go: a lot comes of it (unless he asks
    // something first, and F answers him instead: then answer, and push again)
    for (let tries = 0; tries < 6 && st.sat.went < 1; tries++) {
      if (st.neighbour && st.neighbour.asks) {
        await key('KeyF');
        await frames(30);
      } else {
        await page.keyboard.down('KeyF');
        await page.waitForTimeout(2600);
        await page.keyboard.up('KeyF');
        await frames(30);
      }
      st = await state();
    }
    assert.ok(st.sat.went >= 1, `you’ve gone (${st.sat.went})`);
    // he's had something to say by now, or is about to
    const said = await page.evaluate(() => T.until(() => /stall/.test(document.getElementById('toast').textContent) || !world.roadstops.state.neighbour, 25000));
    assert.ok(said, `the man next door says something (${(await state()).toast})`);
    await shot('neighbour');
    // wipe and flush (answering him first, if he's waiting)
    for (const word of ['wipe', 'flush']) {
      for (let i = 0; i < 4 && (await state()).neighbour?.asks; i++) {
        await key('KeyF');
        await frames(20);
      }
      assert.ok(await page.evaluate((w) => T.until(() => new RegExp(w).test(T.prompt()) || !!world.roadstops.state.neighbour?.asks, 10000), word), `F would ${word} (${(await state()).prompt})`);
      if ((await state()).neighbour?.asks) await key('KeyF');
      await key('KeyF');
      await frames(10);
    }
    assert.ok(await page.evaluate(() => T.until(() => !world.roadstops.state.sat, 10000)), 'up and out of the stall after the flush');
    st = await state();
    assert.ok(st.inside && !st.sight, `standing in the restroom, out of your own eyes (${JSON.stringify(st)})`);
    return { stall: k, neighbour: st.neighbour };
  });
}
