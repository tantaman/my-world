// The Metro: from a station's entrance on the street, down the escalators
// onto its platform, under the vault; a train in, on it; up out of your seat
// as it goes, along the car and back into a seat, and up again; along the
// tunnel to the next station, and out of its door onto the platform; up the
// escalators to the street.
//
// Needs: nothing in particular (the stations are on the map from anywhere).
// Leaves: you on the street at an entrance of the station after Dupont Circle.

import assert from 'node:assert/strict';

export default async function ({ page, step, frames, shot }) {
  const here = () => page.evaluate(() => world.act.here()?.word || null);

  await step('to a station, and down the escalators', async () => {
    const st = await page.evaluate(() => world.metro.stations().find((s) => s.id === 'dupont-circle'));
    assert.ok(st && st.lines.includes('red'), 'Dupont Circle, on the Red Line');
    assert.ok(await page.evaluate(() => world.map.places.get('metro:dupont-circle')), 'on the map');
    await page.evaluate(() => world.metro.go('dupont-circle'));
    // at the top of the escalators: walk down them
    const top = await page.evaluate(() => T.until(() => world.act.here()?.word === 'down to the trains', 60000));
    assert.ok(top, 'at the entrance, the way down');
    const was = await page.evaluate(() => world.player.pos.y);
    await page.keyboard.down('KeyW');
    const down = await page.evaluate((y) => T.until(() => world.player.pos.y < y - 8, 30000), was);
    await page.keyboard.up('KeyW');
    if (!down) await page.evaluate(() => world.act.press()); // (or F at the top)
    const on = await page.evaluate(() => T.until(() => world.player.space && world.player.pos.y < world.chunks.heightAt(world.player.pos.x, world.player.pos.z) - 8, 60000));
    assert.ok(on, 'down under the street');
    await frames(30);
    // no daylight down here, but the station's own lamps: no headlamp
    const lamp = await page.evaluate(() => T.until(() => !world.headlamp.on, 5000).then(async (off) => (await T.frames(60), off && !world.headlamp.on)));
    assert.ok(lamp, 'the headlamp stays off in a lit station');
    // and the boards over the platform say when the next trains come
    const board = await page.evaluate(() => world.metro.board());
    assert.ok(board && board.length >= 2 && board.every((r) => r.line === 'red'), 'the boards say when the Red Line trains come');
    await shot('a Metro platform');
    return { depth: await page.evaluate(() => +(world.chunks.heightAt(world.player.pos.x, world.player.pos.z) - world.player.pos.y).toFixed(1)), board };
  });

  await step('a train in, and on it', async () => {
    assert.ok(await page.evaluate(() => world.metro.soon()), 'a train due');
    const came = await page.evaluate(() => T.until(() => world.metro.trains().some((t) => t.standing && t.at === 'dupont-circle'), 60000));
    assert.ok(came, 'it comes in and stands');
    // over to its nearest door (walked there, it might have gone before you got to it)
    assert.ok(await page.evaluate(() => world.metro.toTrain()), 'a door open onto the platform');
    const at = await here();
    assert.equal(at, 'get on', 'beside a car, F gets you on');
    await page.evaluate(() => world.act.press());
    await frames(10);
    const aboard = await page.evaluate(() => world.metro.aboard());
    assert.ok(aboard && aboard.line === 'red', 'aboard a Red Line train');
    // and heard: the play-through is muted, so sound on for a moment, with the train standing by you
    const heard = await page.evaluate(async () => {
      const s = world.sound;
      s.setEnabled(true);
      if (!(await T.until(() => s.running, 5000))) return { running: false };
      s.footstep('platform', 0.5);
      await T.frames(30);
      const out = { running: true, metro: s.buses.has('metro') };
      s.setEnabled(false);
      return out;
    });
    if (heard.running) assert.ok(heard.metro, 'the train heard, on a bus of its own');
    return { ...aboard, heard };
  });

  await step('on your feet as it goes, along the car, and back in a seat', async () => {
    const moving = await page.evaluate(() => T.until(() => !world.metro.trains().some((t) => t.standing && t.at === 'dupont-circle'), 60000));
    assert.ok(moving, 'it pulls out');
    await frames(60);
    assert.ok(await page.evaluate(() => !!world.player.space), 'in the tunnel, under the street');
    await shot('in a Metro train');
    assert.equal(await here(), 'stand up', 'in your seat as it goes, F stands you up');
    await page.evaluate(() => world.act.press());
    await frames(10);
    const up = await page.evaluate(() => world.metro.aboard());
    assert.ok(up && up.standing && Math.abs(up.across) < 0.3, 'on your feet in the aisle');
    // along the aisle, the car carrying you as you go
    await page.evaluate(() => { const p = world.player; p.camYaw = p.yaw + Math.PI; });
    await page.keyboard.down('KeyW');
    await frames(30);
    await page.keyboard.up('KeyW');
    await frames(10);
    const along = await page.evaluate(() => world.metro.aboard());
    assert.ok(along && along.standing && Math.abs(along.along - up.along) > 0.5, 'walked along the car');
    assert.ok(Math.abs(along.across) < 1.5 && Math.abs(along.along) < 11, 'still inside it');
    // back the way you came, to your seat
    await page.keyboard.down('KeyS');
    const by = await page.evaluate(() => T.until(() => world.act.here()?.word === 'sit down', 10000));
    await page.keyboard.up('KeyS');
    await frames(5);
    assert.ok(by && (await here()) === 'sit down', 'by a seat, F sits you down');
    await page.evaluate(() => world.act.press());
    await frames(10);
    assert.equal(await page.evaluate(() => world.metro.aboard()?.standing), false, 'in a seat again');
    await page.evaluate(() => world.act.press());
    await frames(10);
    assert.equal(await page.evaluate(() => world.metro.aboard()?.standing), true, 'and up again');
    return { up: { across: up.across, along: up.along }, walked: { across: along.across, along: along.along } };
  });

  await step('along the tunnel to the next station, and out of its door', async () => {
    const next = await page.evaluate(() => world.metro.aboard().next);
    const arrived = await page.evaluate((id) => T.until(() => world.metro.aboard()?.at === id && world.metro.aboard().doors?.length > 0, 240000), next);
    assert.ok(arrived, `it stands at ${next}, its doors open`);
    // to the aisle in front of the nearest open door, and out of it (walked there)
    const door = await page.evaluate(() => {
      const p = world.player.pos;
      return world.metro.aboard().doors.sort((a, b) => Math.hypot(a.aisle.x - p.x, a.aisle.z - p.z) - Math.hypot(b.aisle.x - p.x, b.aisle.z - p.z))[0];
    });
    await page.evaluate((d) => { world.player.steer = { x: d.aisle.x, z: d.aisle.z }; }, door);
    assert.ok(await page.evaluate((d) => T.until(() => Math.hypot(world.player.pos.x - d.aisle.x, world.player.pos.z - d.aisle.z) < 0.4, 20000), door), 'to the door');
    assert.equal(await here(), 'get off', 'by the door, F would get you off');
    await page.evaluate((d) => { world.player.steer = { x: d.x, z: d.z }; }, door);
    const off = await page.evaluate(() => T.until(() => !world.metro.aboard(), 20000));
    await page.evaluate(() => { world.player.steer = null; });
    assert.ok(off, 'walked off it');
    assert.ok(await page.evaluate(() => !!world.player.space), 'on the platform');
    return { at: next };
  });

  await step('up to the street', async () => {
    // to the foot of the escalators at the end of the platform
    const word = await page.evaluate(() => {
      const spot = world.metro.exits().sort((a, b) => Math.hypot(a.x - world.player.pos.x, a.z - world.player.pos.z) - Math.hypot(b.x - world.player.pos.x, b.z - world.player.pos.z))[0];
      world.player.spawn(spot.x, spot.z, spot.yaw, spot.yaw + Math.PI, spot.y);
      return world.act.here()?.word;
    });
    assert.equal(word, 'up to the street', 'at the end of the platform, the way up');
    await page.evaluate(() => world.act.press());
    await frames(10);
    const out = await page.evaluate(() => ({ space: !!world.player.space, above: world.player.pos.y - world.chunks.heightAt(world.player.pos.x, world.player.pos.z) }));
    assert.ok(Math.abs(out.above) < 1.5, 'on the street');
    return out;
  });
}
