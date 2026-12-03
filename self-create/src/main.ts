import { formatDiagnostic, prStr } from './lang/index.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, SIM_DT } from './sim/index.ts';
import type { Entity, PlayerInput } from './sim/index.ts';
import { ArenaRenderer } from './render/index.ts';
import { ProceduralAudio } from './audio/synth.ts';
import { ROSTER, SHARED_AUDIO_SCL, findRosterEntry } from './roster.ts';
import type { RosterEntry } from './roster.ts';

const params = new URLSearchParams(location.search);
const forceWebGL = params.has('webgl');
const startInFight = params.has('fight');
const startAiVsAi = params.has('ai');
const paramP1 = params.get('p1');
const paramP2 = params.get('p2');
const simTicksParam = Number(params.get('ticks') ?? '0');

const viewportEl = document.getElementById('viewport')!;
const overlayEl = document.getElementById('overlays')!;
const selectTopEl = document.getElementById('select-top')!;
const vsBadgeEl = document.getElementById('vs-badge')!;
const selectDeckEl = document.getElementById('select-deck')!;
const slotP1El = document.getElementById('slot-p1')!;
const slotP2El = document.getElementById('slot-p2')!;
const rosterGridEl = document.getElementById('roster-grid')!;
const mode1pBtn = document.getElementById('mode-1p') as HTMLButtonElement;
const modeAiBtn = document.getElementById('mode-ai') as HTMLButtonElement;
const fightBtn = document.getElementById('fight-btn') as HTMLButtonElement;
const randomBtn = document.getElementById('random-btn') as HTMLButtonElement;

const hudTopEl = document.getElementById('hud-top')!;
const hudBottomEl = document.getElementById('hud-bottom')!;
const statusEl = document.getElementById('status')!;
const controlsHintEl = document.getElementById('controls-hint')!;
const p1HudAvatarEl = document.getElementById('p1-hud-avatar') as HTMLImageElement;
const p1NameEl = document.getElementById('p1-name')!;
const p1BadgeEl = document.getElementById('p1-badge')!;
const p1HpFill = document.getElementById('p1-hp-fill')!;
const p1PoiseFill = document.getElementById('p1-poise-fill')!;
const p2HudAvatarEl = document.getElementById('p2-hud-avatar') as HTMLImageElement;
const p2NameEl = document.getElementById('p2-name')!;
const p2BadgeEl = document.getElementById('p2-badge')!;
const p2HpFill = document.getElementById('p2-hp-fill')!;
const p2PoiseFill = document.getElementById('p2-poise-fill')!;

const victoryBannerEl = document.getElementById('victory-banner')!;
const victoryAvatarEl = document.getElementById('victory-avatar') as HTMLImageElement;
const victoryTitleEl = document.getElementById('victory-title')!;
const victorySubEl = document.getElementById('victory-sub')!;
const victoryRematchBtn = document.getElementById('victory-rematch') as HTMLButtonElement;
const victoryRosterBtn = document.getElementById('victory-roster') as HTMLButtonElement;

const rosterBtn = document.getElementById('roster-btn') as HTMLButtonElement;
const rematchBtn = document.getElementById('rematch-btn') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const consoleToggleBtn = document.getElementById('console-toggle-btn') as HTMLButtonElement;
const sidebarEl = document.getElementById('sidebar')!;
const editorEl = document.getElementById('editor') as HTMLTextAreaElement;
const consoleOutEl = document.getElementById('console-out')!;
const runBtn = document.getElementById('run-btn') as HTMLButtonElement;
const loadP1SclBtn = document.getElementById('load-p1-scl') as HTMLButtonElement;
const loadP2SclBtn = document.getElementById('load-p2-scl') as HTMLButtonElement;

const audio = new ProceduralAudio();
const world = new GameWorld({ seed: 2026, arenaRadius: 14.5 });
const renderer = new ArenaRenderer({
  container: viewportEl,
  arenaRadius: world.arenaRadius,
  resolution: 40,
  forceWebGL,
});

// ── Screen, Roster & Portrait Cache State ────────────────────────────────

type ScreenMode = 'select' | 'fight';
let screenMode: ScreenMode = 'select';
let aiVsAi = startAiVsAi;
let activeSlot: 1 | 2 = 1;
let p1Entry: RosterEntry = (paramP1 ? findRosterEntry(paramP1) : undefined) ?? ROSTER[0];
let p2Entry: RosterEntry = (paramP2 ? findRosterEntry(paramP2) : undefined) ?? ROSTER[1];
let hoveredEntry: RosterEntry | null = null;
let fighter1Id: number | null = null;
let fighter2Id: number | null = null;
let matchEnded = false;

/** Live-rendered 3D cel-shaded portrait data URLs keyed by blueprint ID. */
const portraitUrls = new Map<string, string>();
const portraitQueue: RosterEntry[] = [];

function loadAllRosterBlueprints(): void {
  const sRes = world.evalScript(SHARED_AUDIO_SCL, 'shared-audio.scl');
  if (!sRes.ok) {
    console.error('Audio prelude failed:', formatDiagnostic(sRes.error));
  }
  for (const entry of ROSTER) {
    const res = world.evalScript(entry.source, `${entry.id}.scl`);
    if (!res.ok) {
      console.error(`Failed loading ${entry.id}:`, formatDiagnostic(res.error));
    }
  }
}

function capturePortrait(entry: RosterEntry): string | null {
  const existing = portraitUrls.get(entry.id);
  if (existing) return existing;
  const bp = world.blueprints.beings.get(entry.id);
  if (!bp) return null;
  const url = renderer.renderPortrait(bp, entry.color, 192);
  if (url) {
    portraitUrls.set(entry.id, url);
  }
  return url;
}

function generateAllPortraitsNow(): void {
  for (const entry of ROSTER) {
    capturePortrait(entry);
  }
  portraitQueue.length = 0;
}

function renderSlotCard(el: HTMLElement, slot: 1 | 2, entry: RosterEntry, isPreviewing: boolean): void {
  const isP1 = slot === 1;
  const isActive = activeSlot === slot;
  el.className =
    'slot-card' +
    (!isP1 ? ' p2-layout' : '') +
    (isActive ? (isP1 ? ' active-p1' : ' active-p2') : '');

  const cornerTag = isP1 ? (aiVsAi ? 'AI 1' : '1P') : '2P';
  const pickHint = isActive
    ? `<span class="slot-pick-hint ${isP1 ? 'p1' : 'p2'}">${isPreviewing ? 'Previewing' : 'Selecting…'}</span>`
    : `<span class="slot-pick-hint idle">Click to Pick</span>`;

  const hpPct = Math.round((entry.stats.hp / 340) * 100);
  const spdPct = Math.round((entry.stats.speed / 6.5) * 100);
  const pwrPct = Math.round((entry.stats.power / 10) * 100);
  const url = portraitUrls.get(entry.id);

  el.innerHTML = `
    <div class="slot-portrait-wrap" style="background:${entry.color}33">
      ${url ? `<img src="${url}" alt="${entry.name}" class="${!isP1 ? 'flipped' : ''}">` : ''}
      <span class="slot-portrait-corner ${isP1 ? 'p1' : 'p2'}">${cornerTag}</span>
    </div>
    <div class="slot-info">
      <div class="slot-head">
        <span class="slot-name">${entry.name}</span>
        ${pickHint}
      </div>
      <div class="slot-role">${entry.role} • ${entry.gait} gait</div>
      <div class="slot-stats">
        <div>HP ${entry.stats.hp}<div class="mini-bar"><div style="width:${hpPct}%;background:#22c55e"></div></div></div>
        <div>SPD ${entry.stats.speed}<div class="mini-bar"><div style="width:${spdPct}%;background:#3b82f6"></div></div></div>
        <div>PWR ${entry.stats.power}/10<div class="mini-bar"><div style="width:${pwrPct}%;background:#f97316"></div></div></div>
      </div>
      <div class="slot-moves">
        <strong>LMB:</strong> ${entry.moves.primary} &nbsp;•&nbsp;
        <strong>RMB:</strong> ${entry.moves.secondary} &nbsp;•&nbsp;
        <strong>Shift:</strong> ${entry.moves.dash}
      </div>
    </div>
  `;
}

function updateSlotCards(): void {
  const showP1 = hoveredEntry && activeSlot === 1 ? hoveredEntry : p1Entry;
  const showP2 = hoveredEntry && activeSlot === 2 ? hoveredEntry : p2Entry;
  renderSlotCard(slotP1El, 1, showP1, Boolean(hoveredEntry && activeSlot === 1 && hoveredEntry.id !== p1Entry.id));
  renderSlotCard(slotP2El, 2, showP2, Boolean(hoveredEntry && activeSlot === 2 && hoveredEntry.id !== p2Entry.id));
}

function renderRosterUi(): void {
  updateSlotCards();
  mode1pBtn.className = 'mode-btn' + (!aiVsAi ? ' active' : '');
  modeAiBtn.className = 'mode-btn' + (aiVsAi ? ' active' : '');

  rosterGridEl.innerHTML = '';
  for (const entry of ROSTER) {
    const isP1 = entry.id === p1Entry.id;
    const isP2 = entry.id === p2Entry.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'roster-tile' +
      (isP1 && isP2 ? ' sel-both' : isP1 ? ' sel-p1' : isP2 ? ' sel-p2' : '');
    btn.style.background = `${entry.color}33`;

    const url = portraitUrls.get(entry.id);
    const p1Tag = isP1 ? `<span class="rt-badge p1">${aiVsAi ? 'AI1' : '1P'}</span>` : '';
    const p2Tag = isP2 ? '<span class="rt-badge p2">2P</span>' : '';

    btn.innerHTML = `
      ${url ? `<img class="rt-img" src="${url}" alt="${entry.name}">` : ''}
      <div class="rt-badges">${p1Tag}${p2Tag}</div>
      <div class="rt-namebar">${entry.name}</div>
      <div class="rt-accent-bar" style="background:${entry.color}"></div>
    `;
    btn.title = `${entry.name} (${entry.role}) — ${entry.blurb}`;

    btn.addEventListener('mouseenter', () => {
      hoveredEntry = entry;
      updateSlotCards();
    });
    btn.addEventListener('mouseleave', () => {
      if (hoveredEntry?.id === entry.id) {
        hoveredEntry = null;
        updateSlotCards();
      }
    });
    btn.addEventListener('click', () => {
      audio.unlock();
      hoveredEntry = null;
      if (activeSlot === 1) {
        p1Entry = entry;
        activeSlot = 2;
      } else {
        p2Entry = entry;
      }
      renderRosterUi();
      spawnPreviewStage();
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      audio.unlock();
      hoveredEntry = null;
      p2Entry = entry;
      activeSlot = 2;
      renderRosterUi();
      spawnPreviewStage();
    });
    rosterGridEl.appendChild(btn);
  }
}

function spawnPreviewStage(): void {
  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  world.drainEvents();
  renderer.clearVfx();
  renderer.previewMode = true;

  // Position both selected fighters side-by-side in a heroic 3/4 face-off above the select deck
  const f1 = world.spawnBeing(p1Entry.id, {
    at: [-2.45, 0, 0.35],
    yawDeg: 30,
    faction: 'player',
    tag: 'preview',
  });
  const f2 = world.spawnBeing(p2Entry.id, {
    at: [2.45, 0, 0.35],
    yawDeg: -30,
    faction: 'enemy',
    tag: 'preview',
  });
  fighter1Id = f1.id;
  fighter2Id = f2.id;
  world.stepIdlePreview();
  renderer.snapCamera();
  renderer.syncAndRender(world, [], SIM_DT);
}

function enterSelectScreen(): void {
  screenMode = 'select';
  matchEnded = false;
  hoveredEntry = null;
  selectTopEl.hidden = false;
  vsBadgeEl.hidden = false;
  selectDeckEl.hidden = false;
  hudTopEl.hidden = true;
  hudBottomEl.hidden = true;
  victoryBannerEl.hidden = true;
  overlayEl.innerHTML = '';
  renderRosterUi();
  spawnPreviewStage();
}

function startMatch(): void {
  audio.unlock();
  screenMode = 'fight';
  matchEnded = false;
  selectTopEl.hidden = true;
  vsBadgeEl.hidden = true;
  selectDeckEl.hidden = true;
  hudTopEl.hidden = false;
  hudBottomEl.hidden = false;
  victoryBannerEl.hidden = true;
  overlayEl.innerHTML = '';

  // Ensure corner HUD portraits are ready for both fighters
  const p1Url = capturePortrait(p1Entry);
  const p2Url = capturePortrait(p2Entry);
  if (p1Url) p1HudAvatarEl.src = p1Url;
  if (p2Url) p2HudAvatarEl.src = p2Url;

  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  world.hitstopTicks = 0;
  world.drainEvents();
  renderer.clearVfx();
  renderer.previewMode = false;
  renderer.cameraYaw = aiVsAi ? 0.15 : 0.22;
  renderer.cameraPitch = 0.44;
  renderer.cameraDist = aiVsAi ? 12.8 : 11.2;

  const f1 = world.spawnBeing(p1Entry.id, {
    at: aiVsAi ? [-4.2, 0, 0] : [0, 0, 4.8],
    yawDeg: aiVsAi ? 90 : 180,
    isPlayer: !aiVsAi,
    faction: 'player',
    tag: 'fighter-1',
  });
  const f2 = world.spawnBeing(p2Entry.id, {
    at: aiVsAi ? [4.2, 0, 0] : [0, 0, -4.2],
    yawDeg: aiVsAi ? -90 : 0,
    isPlayer: false,
    faction: 'enemy',
    tag: 'fighter-2',
  });
  fighter1Id = f1.id;
  fighter2Id = f2.id;

  p1NameEl.textContent = p1Entry.name;
  p1HpFill.style.background = p1Entry.color;

  p2NameEl.textContent = p2Entry.name;
  p2HpFill.style.background = p2Entry.color;

  if (aiVsAi) {
    controlsHintEl.innerHTML =
      `<strong>Spectator Mode (AI vs AI)</strong> &nbsp;•&nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Orbit &nbsp; <kbd>Scroll</kbd> Zoom`;
  } else {
    controlsHintEl.innerHTML =
      `<kbd>WASD</kbd> Move &nbsp; <kbd>Space</kbd> Jump &nbsp; ` +
      `<kbd>LMB</kbd>/<kbd>J</kbd> ${p1Entry.moves.primary} &nbsp; ` +
      `<kbd>RMB</kbd>/<kbd>K</kbd> ${p1Entry.moves.secondary} &nbsp; ` +
      `<kbd>Shift</kbd> ${p1Entry.moves.dash} &nbsp; ` +
      `<kbd>E</kbd> Taunt &nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Cam`;
  }

  editorEl.value =
    `; Live SCL Console — edit & hot-reload mid-fight (⌘↵)!\n` +
    `; Click "Edit P1" or "Edit P2" above to load a fighter's full source.\n` +
    `(world/spawn :being/frame-spider {:at [5 0 -2] :faction :enemy :tag :bonus})\n`;
}

// ── Event Wiring ─────────────────────────────────────────────────────────

slotP1El.addEventListener('click', () => { activeSlot = 1; renderRosterUi(); });
slotP2El.addEventListener('click', () => { activeSlot = 2; renderRosterUi(); });
mode1pBtn.addEventListener('click', () => { aiVsAi = false; renderRosterUi(); });
modeAiBtn.addEventListener('click', () => { aiVsAi = true; renderRosterUi(); });
fightBtn.addEventListener('click', () => startMatch());
randomBtn.addEventListener('click', () => {
  const i1 = Math.floor(Math.random() * ROSTER.length);
  let i2 = Math.floor(Math.random() * (ROSTER.length - 1));
  if (i2 >= i1) i2++;
  p1Entry = ROSTER[i1];
  p2Entry = ROSTER[i2];
  hoveredEntry = null;
  renderRosterUi();
  spawnPreviewStage();
});

rosterBtn.addEventListener('click', () => enterSelectScreen());
rematchBtn.addEventListener('click', () => startMatch());
victoryRematchBtn.addEventListener('click', () => startMatch());
victoryRosterBtn.addEventListener('click', () => enterSelectScreen());

muteBtn.addEventListener('click', () => {
  audio.muted = !audio.muted;
  muteBtn.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
});

consoleToggleBtn.addEventListener('click', () => {
  sidebarEl.classList.toggle('collapsed');
  requestAnimationFrame(() => renderer.resize());
});

loadP1SclBtn.addEventListener('click', () => {
  editorEl.value = p1Entry.source.trimStart() + `\n(world/hot-reload :${p1Entry.id})\n`;
});
loadP2SclBtn.addEventListener('click', () => {
  editorEl.value = p2Entry.source.trimStart() + `\n(world/hot-reload :${p2Entry.id})\n`;
});

function runConsoleScript(source: string): void {
  const res = world.evalScript(source, 'console.scl');
  if (!res.ok) {
    consoleOutEl.className = 'err';
    consoleOutEl.textContent = formatDiagnostic(res.error);
  } else {
    consoleOutEl.className = 'ok';
    consoleOutEl.textContent = `=> ${prStr(res.value)}  (fuel: ${res.fuelUsed.toLocaleString()})`;
    // Refresh portraits if P1 or P2 blueprint was redefined
    portraitUrls.delete(p1Entry.id);
    portraitUrls.delete(p2Entry.id);
    const u1 = capturePortrait(p1Entry);
    const u2 = capturePortrait(p2Entry);
    if (u1) p1HudAvatarEl.src = u1;
    if (u2) p2HudAvatarEl.src = u2;
  }
}

runBtn.addEventListener('click', () => { audio.unlock(); runConsoleScript(editorEl.value); });
editorEl.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    audio.unlock();
    runConsoleScript(editorEl.value);
  }
});

// ── Player Input Handling ────────────────────────────────────────────────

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
  if (screenMode === 'select' && e.code === 'Enter') {
    e.preventDefault();
    startMatch();
    return;
  }
  if (screenMode !== 'fight') return;
  if (e.code === 'Space') { e.preventDefault(); queuedJump = true; }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') queuedDash = true;
  if (e.code === 'KeyJ') queuedPrimary = true;
  if (e.code === 'KeyK') queuedSecondary = true;
  if (e.code === 'KeyE') queuedUse = true;
  keysDown.add(e.code);
});

window.addEventListener('keyup', (e) => { keysDown.delete(e.code); });

viewportEl.addEventListener('mousedown', (e) => {
  if (screenMode !== 'fight') return;
  audio.unlock();
  if (e.button === 0 && !e.altKey && !aiVsAi) {
    queuedPrimary = true;
  } else if (e.button === 2 && !aiVsAi) {
    queuedSecondary = true;
  } else {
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
  if (screenMode !== 'fight') return;
  renderer.cameraDist = Math.max(5.5, Math.min(22, renderer.cameraDist + e.deltaY * 0.01));
}, { passive: true });

window.addEventListener('resize', () => renderer.resize());

function samplePlayerInput(dt: number): PlayerInput {
  if (keysDown.has('KeyQ')) renderer.cameraYaw += dt * 1.8;
  if (keysDown.has('KeyR')) renderer.cameraYaw -= dt * 1.8;
  if (aiVsAi) return EMPTY_PLAYER_INPUT;

  let forward = 0;
  let right = 0;
  if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) forward += 1;
  if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) forward -= 1;
  if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) right += 1;
  if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) right -= 1;

  const camFwdX = -Math.sin(renderer.cameraYaw);
  const camFwdZ = -Math.cos(renderer.cameraYaw);
  const camRightX = Math.cos(renderer.cameraYaw);
  const camRightZ = -Math.sin(renderer.cameraYaw);

  const input: PlayerInput = {
    moveX: camFwdX * forward + camRightX * right,
    moveZ: camFwdZ * forward + camRightZ * right,
    sprint: keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
    aimYaw: null,
    jump: queuedJump,
    dash: queuedDash,
    primary: queuedPrimary,
    secondary: queuedSecondary,
    use: queuedUse,
  };
  queuedJump = queuedDash = queuedPrimary = queuedSecondary = queuedUse = false;
  return input;
}

// ── HUD & Victory Sync ───────────────────────────────────────────────────

function updateFighterHud(
  ent: Entity | undefined,
  hpFill: HTMLElement,
  poiseFill: HTMLElement,
  badgeEl: HTMLElement,
  defaultLabel: string,
): void {
  if (!ent) {
    hpFill.style.width = '0%';
    poiseFill.style.width = '0%';
    badgeEl.textContent = 'KO';
    badgeEl.className = 'fh-badge ko';
    return;
  }
  hpFill.style.width = `${Math.max(0, (ent.hp / ent.maxHp) * 100)}%`;
  poiseFill.style.width = `${Math.max(0, (ent.poise / ent.maxPoise) * 100)}%`;
  if (!ent.alive) {
    badgeEl.textContent = 'KO!';
    badgeEl.className = 'fh-badge ko';
  } else if (ent.staggerTimer > 0) {
    badgeEl.textContent = 'STAGGERED!';
    badgeEl.className = 'fh-badge stagger';
  } else if (ent.hp / ent.maxHp < 0.5 && ent.id !== world.playerId) {
    badgeEl.textContent = 'PHASE 2';
    badgeEl.className = 'fh-badge phase2';
  } else {
    badgeEl.textContent = `${Math.ceil(ent.hp)} / ${ent.maxHp} • ${defaultLabel}`;
    badgeEl.className = 'fh-badge';
  }
}

function updateCombatHud(overlays: ReturnType<ArenaRenderer['syncAndRender']>): void {
  const f1 = fighter1Id !== null ? world.entities.get(fighter1Id) : undefined;
  const f2 = fighter2Id !== null ? world.entities.get(fighter2Id) : undefined;

  updateFighterHud(f1, p1HpFill, p1PoiseFill, p1BadgeEl, aiVsAi ? 'AI 1' : 'YOU');
  updateFighterHud(f2, p2HpFill, p2PoiseFill, p2BadgeEl, 'AI 2');

  if (!matchEnded && f1 && f2 && (!f1.alive || !f2.alive)) {
    matchEnded = true;
    victoryBannerEl.hidden = false;
    if (!f1.alive && !f2.alive) {
      victoryAvatarEl.hidden = true;
      victorySubEl.textContent = 'DOUBLE KNOCKOUT!';
      victoryTitleEl.textContent = "IT'S A DRAW!";
    } else if (f1.alive) {
      const url = portraitUrls.get(p1Entry.id);
      if (url) { victoryAvatarEl.src = url; victoryAvatarEl.hidden = false; }
      victorySubEl.textContent = aiVsAi ? 'FIGHTER 1 VICTORY!' : 'VICTORY!';
      victoryTitleEl.textContent = `${f1.name} Wins!`;
    } else {
      const url = portraitUrls.get(p2Entry.id);
      if (url) { victoryAvatarEl.src = url; victoryAvatarEl.hidden = false; }
      victorySubEl.textContent = aiVsAi ? 'FIGHTER 2 VICTORY!' : 'DEFEAT!';
      victoryTitleEl.textContent = `${f2.name} Wins!`;
    }
  }

  overlayEl.innerHTML = '';
  for (const item of overlays) {
    if (item.kind === 'health' && (item.name === f1?.name || item.name === f2?.name) && world.entities.size <= 2) {
      continue;
    }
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

// ── Main Loop ────────────────────────────────────────────────────────────

let accum = 0;
let lastNow = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  accum += dt;

  // Render any queued background portraits cleanly BEFORE the main scene draw (zero flicker!)
  if (portraitQueue.length > 0 && screenMode === 'select') {
    const next = portraitQueue.shift()!;
    capturePortrait(next);
    renderRosterUi();
  }

  if (screenMode === 'select') {
    let steps = 0;
    while (accum >= SIM_DT && steps < 4) {
      world.stepIdlePreview();
      accum -= SIM_DT;
      steps++;
    }
    renderer.syncAndRender(world, [], dt);
    return;
  }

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
  updateCombatHud(overlays);
}

async function boot(): Promise<void> {
  await renderer.init();
  loadAllRosterBlueprints();

  if (startInFight) {
    startMatch();
    if (simTicksParam > 0) {
      for (let i = 0; i < simTicksParam; i++) world.step(EMPTY_PLAYER_INPUT);
    }
    const events = world.drainEvents();
    const overlays = renderer.syncAndRender(world, events, SIM_DT);
    updateCombatHud(overlays);
  } else {
    // Render all 8 crisp 3D cel-shaded avatar portraits into cache (also pre-warms meshes for instant stage swaps!)
    generateAllPortraitsNow();
    enterSelectScreen();
  }

  (window as unknown as { __SCL_READY__?: boolean; __SCL_WORLD__?: GameWorld }).__SCL_READY__ = true;
  (window as unknown as { __SCL_WORLD__?: GameWorld }).__SCL_WORLD__ = world;

  lastNow = performance.now();
  if (!(startInFight && simTicksParam > 0)) {
    requestAnimationFrame(frame);
  }
}

void boot();
