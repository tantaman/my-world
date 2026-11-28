// Keys, a gamepad, and the mouse to look round. Returns what the driver is
// asking for each frame, and fires the one-press actions.
//
//   W / ↑  throttle        S / ↓  brake (and reverse when stopped)
//   A D / ← →  steer       C  cruise and lane keeping, on or off
//   H  high beams          R  the radio's next station; T turns it off
//   I  wipers: off, intermittent, on, fast     Q / E  turn signals
//   V  the view: cabin, hood, chase            M  sound on or off
//   drag with the mouse to look round
//
// Gamepad (standard layout): right trigger throttle, left trigger brake,
// left stick steers, right stick looks; A cruise, Y high beams, X radio,
// B view, bumpers turn signals.
export const KEYS = [
  ['W ↑', 'throttle'], ['S ↓', 'brake'], ['A D', 'steer'], ['C', 'cruise'], ['H', 'high beams'], ['R', 'radio'],
  ['I', 'wipers'], ['Q E', 'signals'], ['V', 'view'], ['M', 'sound'], ['drag', 'look'],
];

export function createInput(target, actions) {
  const down = new Set();
  const look = { yaw: 0, pitch: 0, dragging: false, lastX: 0, lastY: 0 };
  const press = {
    KeyC: 'cruise', KeyH: 'high', KeyR: 'radio', KeyT: 'radioOff', KeyI: 'wipers', KeyQ: 'left', KeyE: 'right',
    KeyV: 'view', KeyM: 'mute',
  };
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    down.add(e.code);
    const a = press[e.code];
    if (a) { actions[a]?.(); e.preventDefault(); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  target.addEventListener('pointerdown', (e) => { look.dragging = true; look.lastX = e.clientX; look.lastY = e.clientY; });
  addEventListener('pointerup', () => { look.dragging = false; });
  addEventListener('pointermove', (e) => {
    if (!look.dragging) return;
    look.yaw += (e.clientX - look.lastX) * 0.18;
    look.pitch -= (e.clientY - look.lastY) * 0.18;
    look.lastX = e.clientX;
    look.lastY = e.clientY;
    look.yaw = Math.max(-100, Math.min(100, look.yaw));
    look.pitch = Math.max(-35, Math.min(30, look.pitch));
  });

  const padWas = [];
  const padMap = { 0: 'cruise', 3: 'high', 2: 'radio', 1: 'view', 4: 'left', 5: 'right' };
  const state = { throttle: 0, brake: 0, steer: 0, analog: false, reverse: false, cruiseSet: false, look };
  return {
    look,
    read() {
      const k = (...codes) => codes.some((c) => down.has(c));
      let throttle = k('KeyW', 'ArrowUp') ? 1 : 0;
      let brake = k('KeyS', 'ArrowDown') ? 1 : 0;
      let steer = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
      let analog = false;
      const pad = navigator.getGamepads?.().find((p) => p && p.connected);
      if (pad) {
        const b = (i) => pad.buttons[i]?.value ?? 0;
        const ax = (i) => { const v = pad.axes[i] ?? 0; return Math.abs(v) < 0.08 ? 0 : v; };
        throttle = Math.max(throttle, b(7));
        brake = Math.max(brake, b(6));
        if (ax(0)) { steer = Math.sign(ax(0)) * ax(0) ** 2; analog = true; }
        for (const [i, a] of Object.entries(padMap)) {
          const p = b(+i) > 0.5;
          if (p && !padWas[i]) actions[a]?.();
          padWas[i] = p;
        }
        if (!look.dragging) {
          look.yaw += (ax(2) * 90 - look.yaw) * 0.1;
          look.pitch += (-ax(3) * 30 - look.pitch) * 0.1;
        }
      } else if (!look.dragging) {
        // Let go, the head drifts back to the road.
        look.yaw *= 0.97;
        look.pitch *= 0.97;
      }
      state.throttle = throttle;
      state.brake = brake;
      state.steer = steer;
      state.analog = analog;
      state.reverse = brake > 0.5 && throttle === 0 && k('KeyS', 'ArrowDown') && false;
      return state;
    },
  };
}
