// The scene's origin, in the world. The road runs on for as long as anyone
// drives, and the graphics card works in 32-bit floats, which a hundred
// kilometres out are only good to about a centimetre: so the scene is drawn
// round an origin near the car, and that origin jumps along behind it now
// and then (`rebase`). Everything placed in the world is placed at its world
// position minus the origin, and moved when the origin jumps.
//
// Heights (y) are not moved: they stay small.
export const REBASE_AT = 1500;     // metres from the origin before it jumps to the car

export function createOrigin() {
  const listeners = [];
  const origin = {
    x: 0,
    z: 0,
    // Call with the car's world position; returns true if the origin moved.
    follow(x, z) {
      if (Math.hypot(x - origin.x, z - origin.z) < REBASE_AT) return false;
      const dx = Math.round(x) - origin.x;
      const dz = Math.round(z) - origin.z;
      origin.x += dx;
      origin.z += dz;
      for (const f of listeners) f(dx, dz);
      return true;
    },
    // f(dx, dz): the origin moved by this; things in the scene move by minus it.
    onRebase(f) { listeners.push(f); },
    // Place an Object3D at a world position.
    place(object, x, y, z) { object.position.set(x - origin.x, y, z - origin.z); },
  };
  return origin;
}
