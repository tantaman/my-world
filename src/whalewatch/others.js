// Other people out on a whale watching tour. They say so to everyone here
// (save.say on the 'whaleboat' channel) a few times a second while they're
// out, and once as they come back in; nothing about it is kept. While
// someone's out their boat is drawn where they say it is, going the way they
// say, with its skipper at the wheel: you see it go by out on the water, and
// the people on its deck, since they are where they are.
//
//   { boat, x, z, yaw, v, level }   out on a tour: her name, where she is, her
//                                   heading (rad), her speed (m/s), the water's
//                                   height under her
//   null                            back
//
// Their boat is theirs: your tour is your own (your guide, your whales), and
// so is the boat you ride, which is not the one at the pier.

const FOLLOW = 5; // 1/s: how quickly a boat is drawn nearer where it's said to be
const LOST = 20; // s: not heard from for this long, and it's gone
const MOST_AHEAD = 1.5; // s: how far on a boat is taken to have gone since it was heard from, the most
const JUMP = 120; // m: further off than this and it's put there, not slid

export class Boats {
  // peers: everyone else here (player/peers.js); look: the module look.js
  // (once it's here: asked for with look()); scene
  constructor({ scene, peers, look }) {
    this.scene = scene;
    this.peers = peers;
    this.look = look; // () -> the module, or null
    this.all = new Map(); // peer id -> { boat, wake, crew, said, at, pos }
    this.clock = 0;
    this.materials = null;
  }

  // What someone said about their boat.
  hear(id, body) {
    const was = this.all.get(id);
    if (!body || typeof body.x !== 'number' || !this.peers.get(id)) {
      if (was) this.#drop(id, was);
      return;
    }
    const said = { boat: String(body.boat || 'WHALE WATCHER'), x: body.x, z: body.z, yaw: body.yaw || 0, v: Math.max(0, Number(body.v) || 0), level: Number(body.level) || 0, at: this.clock };
    if (was) {
      was.said = said;
      return;
    }
    this.all.set(id, { boat: null, wake: null, said, pos: { x: said.x, z: said.z, yaw: said.yaw, level: said.level, v: said.v }, bob: Math.random() * 6 });
  }

  // Each frame: their boats where they are, built once the look is here.
  update(dt) {
    this.clock += dt;
    const m = this.look();
    if (!m) return;
    for (const [id, b] of this.all) {
      if (!this.peers.get(id) || this.clock - b.said.at > LOST) {
        this.#drop(id, b);
        continue;
      }
      if (!b.boat) this.#build(b, m);
      const s = b.said;
      const ahead = Math.min(MOST_AHEAD, this.clock - s.at);
      const tx = s.x + Math.sin(s.yaw) * s.v * ahead;
      const tz = s.z + Math.cos(s.yaw) * s.v * ahead;
      const P = b.pos;
      if (Math.hypot(tx - P.x, tz - P.z) > JUMP) {
        P.x = tx;
        P.z = tz;
        b.wake.clear();
      }
      const k = 1 - Math.exp(-dt * FOLLOW);
      P.x += (tx - P.x) * k;
      P.z += (tz - P.z) * k;
      P.yaw += Math.atan2(Math.sin(s.yaw - P.yaw), Math.cos(s.yaw - P.yaw)) * k;
      P.level += (s.level - P.level) * k;
      P.v += (s.v - P.v) * k;
      b.bob += dt;
      const o = b.boat.object;
      o.position.set(P.x, P.level + Math.sin(b.bob * 1.1) * 0.03, P.z);
      o.rotation.set(Math.sin(b.bob * 0.8) * 0.004, P.yaw, Math.sin(b.bob * 0.6) * 0.004, 'YXZ');
      b.wake.update({ x: P.x, z: P.z, yaw: P.yaw, level: P.level, v: P.v, room: 60 }, dt);
      b.boat.parts.plank.visible = false;
      if (b.captain) m.atTheWheel(b.captain, dt, {});
    }
  }

  #build(b, m) {
    this.materials ||= m.boatMaterials();
    b.boat = m.buildBoat({ name: b.said.boat, materials: this.materials });
    b.wake = new m.Wake({ name: 'whale boat wake', wash: { half: 1.8 }, arm: { out: 3.1 }, fastest: 18 });
    b.captain = m.makeCaptain({ name: 'Skipper', her: false }, b.bob * 1000 + 7);
    const c = b.boat.spots.captain;
    b.captain.mesh.position.set(c.x, c.y, c.z);
    b.captain.mesh.rotation.y = c.yaw || 0;
    b.boat.object.add(b.captain.mesh);
    this.scene.add(b.boat.object);
    this.scene.add(b.wake.object);
  }

  #drop(id, b) {
    this.all.delete(id);
    if (!b.boat) return;
    this.scene.remove(b.boat.object);
    this.scene.remove(b.wake.object);
    if (b.captain) b.captain.dispose();
    b.wake.dispose();
    b.boat.dispose();
  }
}
