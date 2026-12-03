import { formatDiagnostic, prStr } from './lang/index.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, SIM_DT } from './sim/index.ts';
import type { PlayerInput } from './sim/index.ts';
import { ArenaRenderer } from './render/index.ts';
import { ProceduralAudio } from './audio/synth.ts';
import { AGENT_SNIPPET_DEFAULT, STARTER_WORLD_SCL } from './world-presets.ts';

const params = new URLSearchParams(location.search);
const forceWebGL = params.has('webgl');
const cleanMode = params.has('clean');
const autoDemo = params.has('demo');

const viewportEl = document.getElementById('viewport')!;
const overlayEl = document.getElementById('overlays')!;
const statusEl = document.getElementById('status')!;
const playerHpFill = document.getElementById('player-hp-fill')!;
const playerHpText = document.getElementById('player-hp-text')!;
const bossBarWrap = document.getElementById('boss-bar-wrap')!;
const bossNameEl = document.getElementById('boss-name')!;
const bossHpFill = document.getElementById('boss-hp-fill')!;
const bossPoiseFill = document.getElementById('boss-poise-fill')!;
const bossBadgeEl = document.getElementById('boss-badge')!;
const sidebarEl = document.getElementById('sidebar')!;
const editorEl = document.getElementById('editor') as HTMLTextAreaElement;
const consoleOutEl = document.getElementById('console-out')!;
const runBtn = document.getElementById('run-btn') as HTMLButtonElement;
const spawnSpiderBtn = document.getElementById('spawn-spider-btn') as HTMLButtonElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;
const consoleToggleBtn = document.getElementById('console-toggle-btn') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;

if (cleanMode) {
  document.body.classList.add('clean-mode');
}

const audio = new ProceduralAudio();
const world = new GameWorld({ seed: 2026, arenaRadius: 14.5 });
const renderer = new ArenaRenderer({
  container: viewportEl,
  arenaRadius: world.arenaRadius,
  resolution: 42,
  forceWebGL,
});

// ── Input State (Player Parity: WASD/Space/Shift/LMB/RMB/E -> World Verbs) ──

const keysDown = new Set<string>();
let queuedJump = false;
let queuedDash = false;
let queuedPrimary = false;
let queuedSecondary = false;
let queuedUse = false;
let draggingCam = false;
let lastPointerX = 0;
let lastPointerY = 0;

function isTyping(): boolean {
  return document.activeElement === editorEl;
}

window.addEventListener('keydown', (e) => {
  if (isTyping()) return;
  audio.unlock();
  const code = e.code;
  if (code === 'Space') { e.preventDefault(); queuedJump = true; }
  if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyL') queuedDash = true;
  if (code === 'KeyJ') queuedPrimary = true;
  if (code === 'KeyK') queuedSecondary = true;
  if (code === 'KeyE') queuedUse = true;
  keysDown.add(code);
});

window.addEventListener('keyup', (e) => {
  keysDown.delete(e.code);
});

viewportEl.addEventListener('mousedown', (e) => {
  audio.unlock();
  if (e.button === 0 && !e.altKey) {
    queuedPrimary = true;
  } else if (e.button === 2) {
    queuedSecondary = true;
  } else if (e.button === 1 || (e.button === 0 && e.altKey)) {
    draggingCam = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
});

viewportEl.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (!draggingCam) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  renderer.cameraYaw -= dx * 0.008;
  renderer.cameraPitch = Math.max(0.18, Math.min(1.15, renderer.cameraPitch + dy * 0.006));
});

window.addEventListener('mouseup', () => { draggingCam = false; });

viewportEl.addEventListener('wheel', (e) => {
  renderer.cameraDist = Math.max(5.5, Math.min(22, renderer.cameraDist + e.deltaY * 0.01));
}, { passive: true });

function samplePlayerInput(dt: number): PlayerInput {
  if (keysDown.has('KeyQ')) renderer.cameraYaw += dt * 1.8;
  if (keysDown.has('KeyR')) renderer.cameraYaw -= dt * 1.8;

  let forward = 0;
  let right = 0;
  if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) forward += 1;
  if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) forward -= 1;
  if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) right += 1;
  if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) right -= 1;

  // Camera-relative world movement vector
  const camFwdX = -Math.sin(renderer.cameraYaw);
  const camFwdZ = -Math.cos(renderer.cameraYaw);
  const camRightX = Math.cos(renderer.cameraYaw);
  const camRightZ = -Math.sin(renderer.cameraYaw);

  const moveX = camFwdX * forward + camRightX * right;
  const moveZ = camFwdZ * forward + camRightZ * right;

  const input: PlayerInput = {
    moveX,
    moveZ,
    sprint: keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
    aimYaw: null,
    jump: queuedJump,
    dash: queuedDash,
    primary: queuedPrimary,
    secondary: queuedSecondary,
    use: queuedUse,
  };

  queuedJump = false;
  queuedDash = false;
  queuedPrimary = false;
  queuedSecondary = false;
  queuedUse = false;
  return input;
}

// ── Live SCL Agent Console & Controls ────────────────────────────────────

function runConsoleScript(source: string, file = 'console.scl'): void {
  const res = world.evalScript(source, file);
  if (!res.ok) {
    consoleOutEl.className = 'err';
    consoleOutEl.textContent = formatDiagnostic(res.error);
  } else {
    consoleOutEl.className = 'ok';
    consoleOutEl.textContent = `=> ${prStr(res.value)}  (fuel: ${res.fuelUsed.toLocaleString()})`;
  }
}

runBtn.addEventListener('click', () => {
  audio.unlock();
  runConsoleScript(editorEl.value);
});

editorEl.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    audio.unlock();
    runConsoleScript(editorEl.value);
  }
});

spawnSpiderBtn.addEventListener('click', () => {
  audio.unlock();
  const a = (world.tick * 1.1) % (Math.PI * 2);
  const x = (Math.cos(a) * 6.5).toFixed(2);
  const z = (Math.sin(a) * 6.5).toFixed(2);
  runConsoleScript(`(world/spawn :being/frame-spider {:at [${x} 0 ${z}] :tag :encounter})`, 'spawn.scl');
});

resetBtn.addEventListener('click', () => {
  audio.unlock();
  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  runConsoleScript(
    `(do
       (world/spawn :being/tinker-goblin {:at [0 0 5.5] :yaw 180 :player? true})
       (world/spawn :being/furnace-golem {:at [0 0 -4.0] :yaw 0 :tag :encounter}))`,
    'reset.scl',
  );
});

consoleToggleBtn.addEventListener('click', () => {
  sidebarEl.classList.toggle('collapsed');
  consoleToggleBtn.textContent = sidebarEl.classList.contains('collapsed') ? 'SCL Console' : 'Hide SCL';
  requestAnimationFrame(() => renderer.resize());
});

muteBtn.addEventListener('click', () => {
  audio.muted = !audio.muted;
  muteBtn.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
});

window.addEventListener('resize', () => renderer.resize());

// ── HUD & Floating Overlays ──────────────────────────────────────────────

function updateHud(overlays: ReturnType<ArenaRenderer['syncAndRender']>): void {
  const player = world.getPlayer();
  if (player) {
    const pct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    playerHpFill.style.width = `${pct}%`;
    playerHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  }

  let boss = null;
  for (const e of world.entities.values()) {
    if (e.tags.has('boss')) { boss = e; break; }
  }
  if (boss) {
    bossBarWrap.hidden = false;
    bossNameEl.textContent = boss.name;
    bossHpFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    bossPoiseFill.style.width = `${Math.max(0, (boss.poise / boss.maxPoise) * 100)}%`;
    if (!boss.alive) {
      bossBadgeEl.textContent = 'DEFEATED';
      bossBadgeEl.className = 'boss-badge defeated';
    } else if (boss.staggerTimer > 0) {
      bossBadgeEl.textContent = 'STAGGERED!';
      bossBadgeEl.className = 'boss-badge stagger';
    } else if (boss.hp / boss.maxHp < 0.5) {
      bossBadgeEl.textContent = 'PHASE 2';
      bossBadgeEl.className = 'boss-badge phase2';
    } else {
      bossBadgeEl.textContent = 'PHASE 1';
      bossBadgeEl.className = 'boss-badge';
    }
  } else {
    bossBarWrap.hidden = true;
  }

  // Render floating speech bubbles, damage pops, and enemy mini-bars
  overlayEl.innerHTML = '';
  for (const item of overlays) {
    const el = document.createElement('div');
    if (item.kind === 'speech') {
      el.className = 'speech-bubble';
      el.textContent = item.text ?? '';
    } else if (item.kind === 'damage') {
      el.className = 'dmg-pop' + (item.crit ? ' crit' : '');
      el.textContent = item.text ?? '';
    } else if (item.kind === 'health') {
      el.className = 'mini-hp';
      const fill = document.createElement('div');
      fill.className = 'mini-hp-fill';
      fill.style.width = `${Math.max(0, (item.hpRatio ?? 0) * 100)}%`;
      el.appendChild(fill);
    }
    el.style.left = `${item.x}px`;
    el.style.top = `${item.y}px`;
    overlayEl.appendChild(el);
  }

  statusEl.textContent =
    `${renderer.backendLabel()} • ${world.entities.size} beings • ` +
    `${world.projectiles.size} proj • tick ${world.tick}`;
}

// ── Boot & Fixed-Timestep 60Hz Loop ──────────────────────────────────────

let accum = 0;
let lastNow = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  accum += dt;

  const input = samplePlayerInput(dt);
  let consumed = false;
  let steps = 0;
  while (accum >= SIM_DT && steps < 4) {
    world.step(consumed ? { ...input, jump: false, dash: false, primary: false, secondary: false, use: false } : input);
    consumed = true;
    accum -= SIM_DT;
    steps++;
  }

  const events = world.drainEvents();
  for (const ev of events) {
    if (ev.kind === 'sound') {
      const s = world.blueprints.sounds.get(ev.soundId);
      if (s) audio.play(s, ev.pitch, ev.gain);
    }
  }

  const overlays = renderer.syncAndRender(world, events, dt);
  updateHud(overlays);
}

async function boot(): Promise<void> {
  await renderer.init();
  editorEl.value = AGENT_SNIPPET_DEFAULT.trimStart();

  const initRes = world.evalScript(STARTER_WORLD_SCL, 'workshop-arena.scl');
  if (!initRes.ok) {
    consoleOutEl.className = 'err';
    consoleOutEl.textContent = formatDiagnostic(initRes.error);
  } else {
    consoleOutEl.className = 'ok';
    consoleOutEl.textContent = `Loaded workshop.arena (fuel: ${initRes.fuelUsed.toLocaleString()})`;
  }

  // Optional automated combat demo frames for visual inspection (?demo)
  if (autoDemo) {
    world.evalScript(`(world/spawn :being/frame-spider {:at [4.2 0 -1.2] :yaw -35 :tag :encounter})`, 'demo.scl');
    // Walk goblin forward & trigger combat + boss telegraph for lively action capture!
    for (let i = 0; i < 65; i++) {
      world.step({
        ...EMPTY_PLAYER_INPUT,
        moveZ: i < 48 ? -1 : 0,
        primary: i === 54,
        secondary: i === 38,
      });
    }
    const events = world.drainEvents();
    const overlays = renderer.syncAndRender(world, events, SIM_DT);
    updateHud(overlays);
  } else {
    const events = world.drainEvents();
    const overlays = renderer.syncAndRender(world, events, SIM_DT);
    updateHud(overlays);
  }

  // Expose debug handle for automated inspection & external agent hooks
  (window as unknown as {
    __SCL_READY__?: boolean;
    __SCL_WORLD__?: GameWorld;
    __SCL_RENDERER__?: ArenaRenderer;
  }).__SCL_READY__ = true;
  (window as unknown as { __SCL_WORLD__?: GameWorld }).__SCL_WORLD__ = world;
  (window as unknown as { __SCL_RENDERER__?: ArenaRenderer }).__SCL_RENDERER__ = renderer;

  lastNow = performance.now();
  if (!autoDemo) {
    requestAnimationFrame(frame);
  }
}

void boot();
