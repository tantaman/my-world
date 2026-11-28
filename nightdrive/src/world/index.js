// Everything along the road besides the ground: what each part builds per
// stretch is added to the stream (world/stream.js); what moves on its own
// (traffic) is updated each frame.
import { createRoadside } from './roadside.js';
import { createTrees } from './trees.js';
import { createOverpasses } from './overpass.js';
import { createFarLights } from './farlights.js';
import { glintTime } from './glints.js';
import { signFonts } from '../materials/sign.js';
import { createTraffic } from '../traffic/traffic.js';
import { sedan } from '../traffic/models.js';

export async function createWorld(ctx) {
  const { stream, route, has, car, scene } = ctx;
  await signFonts();
  if (has('signs')) stream.add(createRoadside({ route }));
  const trees = createTrees({ route, has });
  stream.add(trees.part);
  stream.add(createOverpasses({ route }));
  if (has('glints')) stream.add(createFarLights({ route }));
  const traffic = has('traffic') ? createTraffic(ctx) : null;

  // The car seen from outside (the chase view): a sedan in the hood's maroon.
  let body = null;
  return {
    update(t, dt, camera) {
      glintTime.value = t;
      trees.update(car.s);
      traffic?.update(t, dt, camera);
    },
    trafficAhead: traffic ? (c) => traffic.ahead(c) : null,
    carBody(show, carObject) {
      if (show && !body) {
        body = sedan(1).model;
        body.position.set(0, 0, 0);
        carObject.add(body);
      }
      if (body) body.visible = show;
    },
    traffic,
  };
}
