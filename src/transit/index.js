// The transit network: roads, railways and airways as one network, so a route
// on the map can go by road to a station, by train to another, by plane from
// the airfield beyond, and say so, leg by leg.
//
//   network.js   the graph and the quickest way over it
//   graph.js     the graph, put together from the roads, lines and airfields
//                grown so far
//
// Nothing here is grown or saved: it reads what the roads (and their spurs to
// the stations and airfields), the railway and the airports have found, and
// the map's directions (map/routePanel.js) ask it how to get somewhere.
//
// From the console:
//
//   world.transit.network()                  the graph as it is now
//   world.transit.plan({ x, z }, { x, z })   how to get from one place to another

import { buildNetwork } from './graph.js';
import { route } from './network.js';
import { bearing, planRoute } from '../map/routes.js';

const FAR = 30000; // m: past this a route isn't asked after on the way (the world across the sea has airfields to ask)
const WANT = 3500; // m round each end of a route whose roads and lines are sent for
const FLIGHT_SAVING = 2000; // m of walking saved before it's worth looking at a flight (map/routes.js)

// The features this uses, so it is installed after them (game/features.js).
export const after = ['map', 'roads', 'railway', 'airports', 'cars'];
export function installTransit(game) {
  const { map, roads, railway, airports, cars } = game;

  // ── The network, as far as it's known ─────────────────────────────────────
  let net = null;
  let signature = '';
  function network() {
    const R = roads.roads;
    const lines = [...railway.lines.cells.values(), ...railway.lines.trunks.values()].filter(Boolean);
    const links = [...R.links.values(), ...R.spurs.values()].filter((r) => r && roads.stands(r));
    const fields = airports.airports.known();
    const sig = [links.length, lines.length, fields.length].join(':');
    if (net && sig === signature) return net;
    signature = sig;
    net = buildNetwork({ roads: links, lines, fields });
    return net;
  }

  // Roads, lines and spurs round somewhere, sent for if they haven't been
  // found (a little each frame: map/index.js budget), so that a route to it
  // can use them.
  const asked = new Set();
  function want(p) {
    const k = `${Math.round(p.x / 500)}:${Math.round(p.z / 500)}`;
    if (asked.has(k)) return;
    asked.add(k);
    roads.want(p.x, p.z, WANT);
    railway.lines.prefetch(p.x, p.z, WANT);
  }

  // ── The directions the map asks for ───────────────────────────────────────
  // Legs, as map/routes.js has them: { mode, from, to, distance, bearing,
  // path, … } with the network's own modes besides 'walk' and 'flight'.
  const point = (p) => ({ id: p.id, name: p.name || 'here', x: p.x, z: p.z });
  function plan(from, to, { route: wanted = true, flights = {} } = {}) {
    // a plain pin keeps its direct bearing
    if (!wanted) return planRoute(from, to);
    const direct = Math.hypot(to.x - from.x, to.z - from.z);
    // a flight under way lands where it lands: from there
    if (flights.landing) {
      const land = flights.landing;
      const first = { mode: 'flight', from: point(from), to: land, distance: Math.hypot(land.x - from.x, land.z - from.z), bearing: bearing(from, land), path: null };
      return [first, ...plan(land, to, { route: true, flights: { ...flights, landing: null } })];
    }
    // while airfields are being found, a far trip waits for them
    if (flights.surveying && direct > FLIGHT_SAVING) return planRoute(from, to, flights);
    if (direct < FAR) {
      want(from);
      want(to);
    }
    const r = route(network(), from, to, { car: !!cars.mine });
    if (!r) return planRoute(from, to);
    return r.legs.map((l) => ({ ...l, bearing: bearing(l.from, l.to) }));
  }
  map.routes.plan = plan;

  game.provide('transit', { network, plan });
}
