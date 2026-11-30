// The network (network.js) put together from what the world has grown: the
// roads and the spurs to stations and airfields, the lines and their
// stations, the airfields. Whatever is known so far; the rest joins when it
// is found.
//
//   buildNetwork({ roads, lines, fields, extra })
//     roads    [road]     roads.js (a road's ends are where its first and last
//                         samples are; a spur's `to` is a station or an airfield)
//     lines    [line]     railway/lines.js
//     fields   [airfield] airports/airports.js
//     extra    [fn(net)]  anything else that joins places up (ferries, footpaths)
//
// No three.js in here.

import { Network, SPEED, FLIGHT_TIME, rideTime } from './network.js';
import { ahead } from '../railway/lines.js';

const PATH_STEP = 10; // samples between the points a road is drawn by (about 40 m)

const kindOf = (id) => (String(id).startsWith('station:') ? 'station' : String(id).startsWith('airfield:') ? 'airfield' : String(id).startsWith('interchange:') ? 'interchange' : 'town');

// The points of a road, [[x, z], …], for drawing it by.
function roadPath(road) {
  const out = [];
  for (let i = 0; i < road.n; i += PATH_STEP) out.push([road.x[i], road.z[i]]);
  out.push([road.x[road.n - 1], road.z[road.n - 1]]);
  return out;
}

// The points of a line from sample i to sample j, the way the trains go.
function railPath(line, i, j) {
  const out = [];
  for (let k = i; ; k = (k + PATH_STEP) % line.n) {
    const left = (j - k + line.n) % line.n;
    if (left < PATH_STEP) break;
    out.push([line.x[k], line.z[k]]);
  }
  out.push([line.x[j], line.z[j]]);
  return out;
}

export function buildNetwork({ roads = [], lines = [], fields = [], extra = [] }) {
  const net = new Network();
  for (const f of fields) net.node(f.id, 'airfield', f.name, f.x, f.z);
  for (const line of lines) for (const st of line.stations) net.node(st.id, 'station', st.name, st.x, st.z);
  for (const road of roads) {
    const n = road.n - 1;
    net.node(road.from, kindOf(road.from), road.fromName, road.x[0], road.z[0]);
    // (a spur ends at the front of its station, a little way from where the
    // station itself is: a walk of its own, that linkNear finds)
    net.node(road.to, kindOf(road.to), road.toName, road.x[n], road.z[n]);
    net.both({ from: road.from, to: road.to, mode: 'road', length: road.length, time: road.length / SPEED.road, via: 'road', path: roadPath(road), name: road.spur ? 'the spur' : road.highway ? 'the highway' : 'the road', fast: !!road.highway });
  }
  // the trains: from each station to the next the way the line goes
  for (const line of lines) {
    const L = (line.n - 1) * line.ds;
    const sts = line.stations;
    for (let k = 0; k < sts.length; k++) {
      const a = sts[k];
      const b = sts[(k + 1) % sts.length];
      const len = ahead(a.s, b.s, L) || L;
      net.edge({ from: a.id, to: b.id, mode: 'rail', length: len, time: rideTime(len), via: line.id, name: line.name, path: railPath(line, a.i, b.i) });
    }
  }
  // the planes: from every airfield to every other
  for (const a of fields) for (const b of fields) if (a !== b) net.edge({ from: a.id, to: b.id, mode: 'flight', length: Math.hypot(a.x - b.x, a.z - b.z), time: FLIGHT_TIME, via: 'flight', name: 'the plane' });
  for (const fn of extra) fn(net);
  net.linkNear();
  return net;
}
