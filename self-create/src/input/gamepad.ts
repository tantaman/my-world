/**
 * Headless-testable W3C Gamepad API manager supporting 1-2+ local controllers
 * with hot-plug slot tracking, radial analog deadzones, 120Hz-safe rising-edge
 * press latching, menu navigation repeat, and optional dual-rumble haptics.
 *
 * Standard Gamepad button layout (Xbox / PlayStation / Switch Pro / 8BitDo):
 *  - Left Stick / D-pad (12..15) : Move (camera-relative) & menu navigation
 *  - Right Stick X (axis 2)      : Orbit camera yaw
 *  - A / Cross (0)               : Jump / Menu confirm
 *  - X / Square (2) or RT (7)    : Primary ability (Slot 1)
 *  - B / Circle (1) or LT (6)    : Secondary ability (Slot 2)
 *  - RB / R1 (5) or L3 (10)      : Dash (tap) / Sprint (hold) (Slot 3)
 *  - Y / Triangle (3)            : Special / 4th ability (Slot 4)
 *  - LB / L1 (4)                 : Interact (Talk / Befriend / Rest / Revive)
 *  - Back / Select / Share (8)   : Inspect wild creature SCL code
 *  - Start / Options (9)         : Start Fight / Rematch / Respawn
 */

export interface GamepadButtonLike {
  readonly pressed: boolean;
  readonly value: number;
}

export interface GamepadVibrationActuatorLike {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    },
  ) => Promise<unknown>;
}

export interface GamepadLike {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly mapping?: string;
  readonly axes: readonly number[];
  readonly buttons: readonly GamepadButtonLike[];
  readonly vibrationActuator?: GamepadVibrationActuatorLike | null;
}

export type GamepadSlot = 0 | 1;
export type ArenaSelectMode = '1p-ai' | '1p-2p' | 'ai-ai';

/**
 * Resolves which character-select fighter slot (`1` or `2`) a connected gamepad
 * is allowed to choose, ensuring every gamepad user only edits their own slot:
 *  - `ai-ai`: neither fighter is human-controlled -> `null`
 *  - `1p-ai`: Pad 0 owns `1P` only (Pad 1 -> `null`)
 *  - `1p-2p` with 2+ pads: Pad 0 owns `1P`, Pad 1 owns `2P`
 *  - `1p-2p` with 1 pad: keyboard/mouse owns `1P`, Pad 0 owns `2P`
 */
export function resolveSelectSlotForPad(
  padSlot: GamepadSlot,
  connectedCount: number,
  arenaMode: ArenaSelectMode,
): 1 | 2 | null {
  if (connectedCount <= 0 || arenaMode === 'ai-ai') return null;
  if (arenaMode === '1p-ai') return padSlot === 0 ? 1 : null;
  if (connectedCount >= 2) return padSlot === 0 ? 1 : 2;
  return padSlot === 0 ? 2 : null;
}

export interface GamepadTickState {
  readonly connected: boolean;
  /** Left-stick or D-pad X in [-1, 1] (+1 right). Already deadzoned & rescaled. */
  readonly moveX: number;
  /** Left-stick or D-pad forward in [-1, 1] (+1 up/forward, Y inverted from raw axis). */
  readonly moveForward: number;
  /** Right-stick horizontal yaw turn rate in [-1, 1] (+1 right). */
  readonly camYaw: number;
  /** True while holding sprint button (RB / L3). */
  readonly sprint: boolean;
  /** Rising-edge latched one-shot presses (drained on consume). */
  readonly jump: boolean;
  readonly primary: boolean;
  readonly secondary: boolean;
  readonly dash: boolean;
  readonly use: boolean;
  readonly interact: boolean;
  readonly inspect: boolean;
  readonly start: boolean;
}

export interface GamepadMenuEvent {
  readonly slot: GamepadSlot;
  readonly kind: 'left' | 'right' | 'up' | 'down' | 'confirm' | 'back' | 'start';
}

export interface GamepadPollResult {
  readonly connectedCount: number;
  readonly prevConnectedCount: number;
  readonly changed: boolean;
  readonly menuEvents: readonly GamepadMenuEvent[];
}

export interface GamepadSlotInfo {
  readonly slot: GamepadSlot;
  readonly padIndex: number;
  readonly id: string;
  readonly shortLabel: string;
}

const STICK_DEADZONE = 0.18;
const CAM_DEADZONE = 0.22;
const TRIGGER_THRESHOLD = 0.45;
const MENU_STICK_THRESHOLD = 0.58;
const MENU_REPEAT_INITIAL_S = 0.30;
const MENU_REPEAT_RATE_S = 0.13;

export const EMPTY_GAMEPAD_TICK: GamepadTickState = Object.freeze({
  connected: false,
  moveX: 0,
  moveForward: 0,
  camYaw: 0,
  sprint: false,
  jump: false,
  primary: false,
  secondary: false,
  dash: false,
  use: false,
  interact: false,
  inspect: false,
  start: false,
});

interface LatchedButtons {
  jump: boolean;
  primary: boolean;
  secondary: boolean;
  dash: boolean;
  use: boolean;
  interact: boolean;
  inspect: boolean;
  start: boolean;
}

interface PrevHeldState {
  jump: boolean;
  primary: boolean;
  secondary: boolean;
  dash: boolean;
  use: boolean;
  interact: boolean;
  inspect: boolean;
  start: boolean;
  back: boolean;
}

interface NavRepeatState {
  dir: 'left' | 'right' | 'up' | 'down' | null;
  timer: number;
  repeating: boolean;
}

interface InternalSlotState {
  padIndex: number | null;
  id: string;
  moveX: number;
  moveForward: number;
  camYaw: number;
  sprint: boolean;
  latched: LatchedButtons;
  prev: PrevHeldState;
  nav: NavRepeatState;
}

function emptyLatched(): LatchedButtons {
  return {
    jump: false,
    primary: false,
    secondary: false,
    dash: false,
    use: false,
    interact: false,
    inspect: false,
    start: false,
  };
}

function emptyPrev(): PrevHeldState {
  return {
    jump: false,
    primary: false,
    secondary: false,
    dash: false,
    use: false,
    interact: false,
    inspect: false,
    start: false,
    back: false,
  };
}

function createSlotState(): InternalSlotState {
  return {
    padIndex: null,
    id: '',
    moveX: 0,
    moveForward: 0,
    camYaw: 0,
    sprint: false,
    latched: emptyLatched(),
    prev: emptyPrev(),
    nav: { dir: null, timer: 0, repeating: false },
  };
}

function resetSlotState(st: InternalSlotState): void {
  st.padIndex = null;
  st.id = '';
  st.moveX = 0;
  st.moveForward = 0;
  st.camYaw = 0;
  st.sprint = false;
  st.latched = emptyLatched();
  st.prev = emptyPrev();
  st.nav = { dir: null, timer: 0, repeating: false };
}

function isBtnDown(pad: GamepadLike, idx: number, threshold = 0.5): boolean {
  const b = pad.buttons[idx];
  if (!b) return false;
  return Boolean(b.pressed) || (typeof b.value === 'number' && b.value >= threshold);
}

/** Applies a smooth radial deadzone and rescales magnitude into [0, 1]. */
export function applyRadialDeadzone(rawX: number, rawY: number, deadzone: number): [number, number] {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return [0, 0];
  const clamped = Math.min(1, mag);
  const scaled = (clamped - deadzone) / (1 - deadzone);
  const k = scaled / mag;
  return [x * k, y * k];
}

export function formatPadShortLabel(id: string): string {
  const cleaned = id.replace(/\s*\([^)]*\)/g, '').trim();
  if (!cleaned) return 'Gamepad';
  return cleaned.length > 26 ? `${cleaned.slice(0, 25)}…` : cleaned;
}

export interface GamepadManagerOptions {
  readonly getGamepads?: () => readonly (GamepadLike | null | undefined)[];
  readonly eventTarget?: {
    addEventListener: (type: string, fn: () => void) => void;
    removeEventListener: (type: string, fn: () => void) => void;
  } | null;
}

export class GamepadManager {
  private readonly getGamepadsFn: () => readonly (GamepadLike | null | undefined)[];
  private readonly eventTarget: GamepadManagerOptions['eventTarget'];
  private readonly slots: [InternalSlotState, InternalSlotState] = [
    createSlotState(),
    createSlotState(),
  ];
  private lastConnectedCount = 0;
  private hasEverConnected = false;
  private lastEventDirty = false;
  private readonly onDeviceEvent = () => {
    this.lastEventDirty = true;
  };

  constructor(opts: GamepadManagerOptions = {}) {
    this.getGamepadsFn =
      opts.getGamepads ??
      (() => {
        if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
          return [];
        }
        try {
          return navigator.getGamepads() as readonly (GamepadLike | null | undefined)[];
        } catch {
          return [];
        }
      });
    this.eventTarget =
      opts.eventTarget !== undefined
        ? opts.eventTarget
        : typeof window !== 'undefined'
          ? window
          : null;

    if (this.eventTarget) {
      this.eventTarget.addEventListener('gamepadconnected', this.onDeviceEvent);
      this.eventTarget.addEventListener('gamepaddisconnected', this.onDeviceEvent);
    }
  }

  dispose(): void {
    if (this.eventTarget) {
      this.eventTarget.removeEventListener('gamepadconnected', this.onDeviceEvent);
      this.eventTarget.removeEventListener('gamepaddisconnected', this.onDeviceEvent);
    }
  }

  /** Number of actively assigned player controllers (0, 1, or 2). */
  get connectedCount(): number {
    return (this.slots[0].padIndex !== null ? 1 : 0) + (this.slots[1].padIndex !== null ? 1 : 0);
  }

  get anyConnected(): boolean {
    return this.connectedCount > 0;
  }

  get usedGamepadBefore(): boolean {
    return this.hasEverConnected;
  }

  isSlotConnected(slot: GamepadSlot): boolean {
    return this.slots[slot].padIndex !== null;
  }

  getSlotInfos(): GamepadSlotInfo[] {
    const out: GamepadSlotInfo[] = [];
    for (const s of [0, 1] as const) {
      const st = this.slots[s];
      if (st.padIndex !== null) {
        out.push({
          slot: s,
          padIndex: st.padIndex,
          id: st.id,
          shortLabel: formatPadShortLabel(st.id),
        });
      }
    }
    return out;
  }

  /** Clears all latched one-shot button presses (e.g., on screen or match switch). */
  clearLatched(): void {
    this.slots[0].latched = emptyLatched();
    this.slots[1].latched = emptyLatched();
  }

  /**
   * Samples all connected controllers once per animation frame (`dt` seconds).
   * One-shot button presses are latched on rising edges until `consumeSlot(slot)`
   * is called on an actual 60Hz simulation tick (prevents 120Hz dropped presses).
   */
  poll(dt: number): GamepadPollResult {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const raw = this.getGamepadsFn();
    const byIndex = new Map<number, GamepadLike>();
    const livePads: GamepadLike[] = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (p && p.connected) {
        byIndex.set(p.index, p);
        livePads.push(p);
      }
    }
    livePads.sort((a, b) => a.index - b.index);

    const prevCount = this.lastConnectedCount;
    let slotChanged = this.lastEventDirty;
    this.lastEventDirty = false;

    // 1. Drop disconnected pads
    for (const s of [0, 1] as const) {
      const st = this.slots[s];
      if (st.padIndex !== null && !byIndex.has(st.padIndex)) {
        resetSlotState(st);
        slotChanged = true;
      }
    }

    // 2. If slot 0 emptied while slot 1 stayed connected, promote slot 1 -> slot 0
    // so a single remaining controller always drives Player 1 cleanly!
    if (this.slots[0].padIndex === null && this.slots[1].padIndex !== null) {
      this.slots[0] = this.slots[1];
      this.slots[1] = createSlotState();
      slotChanged = true;
    }

    // 3. Assign any newly detected controllers to empty slots in ascending pad.index order
    for (const pad of livePads) {
      if (this.slots[0].padIndex === pad.index || this.slots[1].padIndex === pad.index) continue;
      if (this.slots[0].padIndex === null) {
        this.slots[0].padIndex = pad.index;
        this.slots[0].id = pad.id;
        slotChanged = true;
      } else if (this.slots[1].padIndex === null) {
        this.slots[1].padIndex = pad.index;
        this.slots[1].id = pad.id;
        slotChanged = true;
      }
    }

    const menuEvents: GamepadMenuEvent[] = [];

    // 4. Sample analog axes, latch rising-edge combat presses, and compute menu nav events
    for (const s of [0, 1] as const) {
      const st = this.slots[s];
      if (st.padIndex === null) continue;
      const pad = byIndex.get(st.padIndex);
      if (!pad) continue;
      st.id = pad.id;

      // Left stick + D-pad movement
      const [lsx, lsy] = applyRadialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, STICK_DEADZONE);
      const dUp = isBtnDown(pad, 12);
      const dDown = isBtnDown(pad, 13);
      const dLeft = isBtnDown(pad, 14);
      const dRight = isBtnDown(pad, 15);
      const dx = (dRight ? 1 : 0) - (dLeft ? 1 : 0);
      const df = (dUp ? 1 : 0) - (dDown ? 1 : 0);
      if (dx !== 0 || df !== 0) {
        const dlen = Math.hypot(dx, df);
        st.moveX = dx / dlen;
        st.moveForward = df / dlen;
      } else {
        st.moveX = lsx;
        // Raw W3C Y axis is -1 up, +1 down -> invert to +1 forward (normalize -0 to +0)
        st.moveForward = lsy === 0 ? 0 : -lsy;
      }

      // Right stick camera yaw
      const [rsx] = applyRadialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, CAM_DEADZONE);
      st.camYaw = rsx;

      // Held buttons (standard W3C layout)
      const jump = isBtnDown(pad, 0);
      const primary = isBtnDown(pad, 2) || isBtnDown(pad, 7, TRIGGER_THRESHOLD);
      const secondary = isBtnDown(pad, 1) || isBtnDown(pad, 6, TRIGGER_THRESHOLD);
      const dash = isBtnDown(pad, 5) || isBtnDown(pad, 10);
      const use = isBtnDown(pad, 3);
      const interact = isBtnDown(pad, 4);
      const inspect = isBtnDown(pad, 8);
      const start = isBtnDown(pad, 9);
      const back = isBtnDown(pad, 1);

      st.sprint = dash;

      if (jump && !st.prev.jump) {
        st.latched.jump = true;
        menuEvents.push({ slot: s, kind: 'confirm' });
      }
      if (primary && !st.prev.primary) st.latched.primary = true;
      if (secondary && !st.prev.secondary) st.latched.secondary = true;
      if (dash && !st.prev.dash) st.latched.dash = true;
      if (use && !st.prev.use) st.latched.use = true;
      if (interact && !st.prev.interact) st.latched.interact = true;
      if (inspect && !st.prev.inspect) st.latched.inspect = true;
      if (start && !st.prev.start) {
        st.latched.start = true;
        menuEvents.push({ slot: s, kind: 'start' });
      }
      if (back && !st.prev.back) {
        menuEvents.push({ slot: s, kind: 'back' });
      }

      st.prev.jump = jump;
      st.prev.primary = primary;
      st.prev.secondary = secondary;
      st.prev.dash = dash;
      st.prev.use = use;
      st.prev.interact = interact;
      st.prev.inspect = inspect;
      st.prev.start = start;
      st.prev.back = back;

      // Menu navigation discrete repeat (D-pad always takes priority over left stick drift)
      let navDir: NavRepeatState['dir'] = null;
      if (dLeft) navDir = 'left';
      else if (dRight) navDir = 'right';
      else if (dUp) navDir = 'up';
      else if (dDown) navDir = 'down';
      else if (lsx < -MENU_STICK_THRESHOLD) navDir = 'left';
      else if (lsx > MENU_STICK_THRESHOLD) navDir = 'right';
      else if (-lsy > MENU_STICK_THRESHOLD) navDir = 'up';
      else if (-lsy < -MENU_STICK_THRESHOLD) navDir = 'down';

      if (navDir === null) {
        st.nav.dir = null;
        st.nav.timer = 0;
        st.nav.repeating = false;
      } else if (navDir !== st.nav.dir) {
        st.nav.dir = navDir;
        st.nav.timer = 0;
        st.nav.repeating = false;
        menuEvents.push({ slot: s, kind: navDir });
      } else {
        st.nav.timer += safeDt;
        const threshold = st.nav.repeating ? MENU_REPEAT_RATE_S : MENU_REPEAT_INITIAL_S;
        if (st.nav.timer >= threshold) {
          st.nav.timer -= threshold;
          st.nav.repeating = true;
          menuEvents.push({ slot: s, kind: navDir });
        }
      }
    }

    const connectedCount = this.connectedCount;
    if (connectedCount > 0) this.hasEverConnected = true;
    const changed = connectedCount !== prevCount || slotChanged;
    this.lastConnectedCount = connectedCount;

    return {
      connectedCount,
      prevConnectedCount: prevCount,
      changed,
      menuEvents,
    };
  }

  /** Peeks continuous camera yaw turn input for the given slot without consuming combat latches. */
  getCameraYaw(slot: GamepadSlot): number {
    return this.slots[slot].padIndex !== null ? this.slots[slot].camYaw : 0;
  }

  /** Consumes latched one-shot `interact`/`inspect`/`start` actions (outside physics tick loop). */
  consumeMetaActions(slot: GamepadSlot): { interact: boolean; inspect: boolean; start: boolean } {
    const st = this.slots[slot];
    if (st.padIndex === null) return { interact: false, inspect: false, start: false };
    const out = {
      interact: st.latched.interact,
      inspect: st.latched.inspect,
      start: st.latched.start,
    };
    st.latched.interact = false;
    st.latched.inspect = false;
    st.latched.start = false;
    return out;
  }

  /**
   * Returns current continuous stick/sprint values + consumes latched rising-edge
   * combat presses (`jump`, `primary`, `secondary`, `dash`, `use`). Call only when
   * an actual 60Hz sim tick is about to execute!
   */
  consumeCombatTick(slot: GamepadSlot): GamepadTickState {
    const st = this.slots[slot];
    if (st.padIndex === null) return EMPTY_GAMEPAD_TICK;
    const out: GamepadTickState = {
      connected: true,
      moveX: st.moveX,
      moveForward: st.moveForward,
      camYaw: st.camYaw,
      sprint: st.sprint,
      jump: st.latched.jump,
      primary: st.latched.primary,
      secondary: st.latched.secondary,
      dash: st.latched.dash,
      use: st.latched.use,
      interact: st.latched.interact,
      inspect: st.latched.inspect,
      start: st.latched.start,
    };
    st.latched.jump = false;
    st.latched.primary = false;
    st.latched.secondary = false;
    st.latched.dash = false;
    st.latched.use = false;
    return out;
  }

  /** Safe optional dual-rumble haptic pulse (no-ops cleanly if controller doesn't support it). */
  rumble(slot: GamepadSlot, strongMagnitude: number, weakMagnitude: number, durationMs: number): void {
    const padIndex = this.slots[slot].padIndex;
    if (padIndex === null) return;
    const raw = this.getGamepadsFn();
    let pad: GamepadLike | null = null;
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (p && p.connected && p.index === padIndex) {
        pad = p;
        break;
      }
    }
    const actuator = pad?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(10, Math.min(800, durationMs)),
        strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
        weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
      });
    } catch {
      // Ignore browser gesture or unsupported haptic rejections
    }
  }
}
