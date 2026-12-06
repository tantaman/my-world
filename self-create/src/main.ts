import '@fontsource/comic-neue/700.css';
import '@fontsource/bangers/400.css';
import { BUBBLE_FONTS } from './render/cutscene-bubbles.ts';
import { formatDiagnostic, prStr } from './lang/index.ts';
import type { Span } from './lang/index.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, SIM_DT, collectAudioCuesInRange, evaluateCutscene, findShotAtTime } from './sim/index.ts';
import type { Entity, PlayerInput } from './sim/index.ts';
import type { CompiledScene } from './ir/index.ts';
import { ArenaRenderer, CutsceneOverlay } from './render/index.ts';
import { ProceduralAudio } from './audio/synth.ts';
import { ROSTER, SHARED_AUDIO_SCL, findRosterEntry } from './roster.ts';
import type { RosterEntry } from './roster.ts';
import { DEFAULT_WORLD_PRESET, WORLD_PRESETS, findWorldPreset } from './world-map.ts';
import type { WorldPreset } from './world-map.ts';
import { createSceneList } from './ui/scene-list.ts';
import { showStartMenu } from './ui/start-menu.ts';
import { DEFAULT_SCENE_PRESET, SCENE_PRESETS, findScenePreset, loadScenePreset } from './scenes/index.ts';
import type { ScenePreset } from './scenes/index.ts';
import { buildFighterReadme, buildStarterFighterSource, buildWorldReadme } from './scl-readme.ts';
import { SclEditor } from './ui/scl-editor.ts';
import { extractPrimaryHexColor } from './ui/scl-highlight.ts';
import { MinimapRenderer } from './ui/minimap.ts';
import { GamepadManager, resolveSelectSlotForPad } from './input/gamepad.ts';
import type { GamepadMenuEvent, GamepadSlot } from './input/gamepad.ts';
import { BIOME_PALETTES, OpenWorldManager, sampleTerrainHeight } from './world/index.ts';
import type { NearbyInteraction } from './world/index.ts';

const params = new URLSearchParams(location.search);
const forceWebGL = params.has('webgl');
const startInFight = params.has('fight');
const startAiVsAi = params.has('ai');
const startTwoPlayer = params.has('2p');
const paramP1 = params.get('p1');
const paramP2 = params.get('p2');
const paramMap = params.get('map');
const paramEdit = params.get('edit'); // 'p1' | 'p2' | 'world' | 'scene' | 'repl'
const paramView = params.get('view'); // 'vs' | 'solo'
const paramSeed = params.get('seed');
const paramScene = params.get('scene');
const paramSceneTime = params.get('t');
const paramClean = params.has('clean') && params.get('clean') !== '0';
const paramCaptionsOff = params.get('captions') === '0' || params.has('no-captions');
// A film opened by its address waits for a click, so that it may have sound.
const paramAutoplay = params.get('autoplay') === '1' && paramSceneTime === null;
const startInArena =
  !paramScene &&
  !params.has('explore') &&
  (params.has('arena') || params.has('map') || paramEdit === 'world' || paramEdit === 'p1' || paramEdit === 'p2');
const simTicksParam = Number(params.get('ticks') ?? '0');
// With nothing in the address that says what to play, the page opens on a menu.
const opensOnMenu =
  !paramScene &&
  !startInFight &&
  !startAiVsAi &&
  !startTwoPlayer &&
  !startInArena &&
  !params.has('explore') &&
  !paramP1 &&
  !paramP2 &&
  !paramEdit &&
  !paramView &&
  !paramSeed &&
  simTicksParam === 0;

const layoutEl = document.getElementById('layout')!;
const stageWrapEl = document.getElementById('stage-wrap')!;
const viewportEl = document.getElementById('viewport')!;
const cutsceneCanvasEl = document.getElementById('cutscene-overlay') as HTMLCanvasElement;
const cutsceneUiEl = document.getElementById('cutscene-ui')!;
const csExitBtn = document.getElementById('cs-exit-btn') as HTMLButtonElement;
const startMenuEl = document.getElementById('start-menu') as HTMLElement;
const csListBtn = document.getElementById('cs-list-btn') as HTMLButtonElement;
const csListEl = document.getElementById('cs-list')!;
const csAllBtn = document.getElementById('cs-all-btn') as HTMLButtonElement;
const csListCloseBtn = document.getElementById('cs-list-close') as HTMLButtonElement;
const csListRowsEl = document.getElementById('cs-list-rows')!;
const csTitleEl = document.getElementById('cs-title')!;
const csShotMetaEl = document.getElementById('cs-shot-meta')!;
const csCcBtn = document.getElementById('cs-cc-btn') as HTMLButtonElement;
const csMuteBtn = document.getElementById('cs-mute-btn') as HTMLButtonElement;
const csEditBtn = document.getElementById('cs-edit-btn') as HTMLButtonElement;
const csRailEl = document.getElementById('cs-rail')!;
const csPlayheadEl = document.getElementById('cs-playhead')!;
const csPlayBtn = document.getElementById('cs-play-btn') as HTMLButtonElement;
const csStartBtn = document.getElementById('cs-start-btn') as HTMLButtonElement;
const csRestartBtn = document.getElementById('cs-restart-btn') as HTMLButtonElement;
const csPrevBtn = document.getElementById('cs-prev-btn') as HTMLButtonElement;
const csNextBtn = document.getElementById('cs-next-btn') as HTMLButtonElement;
const csTimeEl = document.getElementById('cs-time')!;
const csLoopBtn = document.getElementById('cs-loop-btn') as HTMLButtonElement;
const overlayEl = document.getElementById('overlays')!;
const selectTopEl = document.getElementById('select-top')!;
const backExploreBtn = document.getElementById('back-explore-btn') as HTMLButtonElement;
const mapSwitchEl = document.getElementById('map-switch')!;
const selectGpPillEl = document.getElementById('select-gp-pill') as HTMLButtonElement;
const selectSceneBtn = document.getElementById('select-scene-btn') as HTMLButtonElement;
const selectEditBtn = document.getElementById('select-edit-btn') as HTMLButtonElement;
const previewOrbitHintEl = document.getElementById('preview-orbit-hint')!;
const vsBadgeEl = document.getElementById('vs-badge')!;
const selectDeckEl = document.getElementById('select-deck')!;
const slotP1El = document.getElementById('slot-p1')!;
const slotP2El = document.getElementById('slot-p2')!;
const rosterGridEl = document.getElementById('roster-grid')!;
const mode1pBtn = document.getElementById('mode-1p') as HTMLButtonElement;
const mode2pBtn = document.getElementById('mode-2p') as HTMLButtonElement;
const modeAiBtn = document.getElementById('mode-ai') as HTMLButtonElement;
const fightBtn = document.getElementById('fight-btn') as HTMLButtonElement;
const randomBtn = document.getElementById('random-btn') as HTMLButtonElement;
const newFighterBtn = document.getElementById('new-fighter-btn') as HTMLButtonElement;

const hudTopEl = document.getElementById('hud-top')!;
const hudBottomEl = document.getElementById('hud-bottom')!;
const abGroupP1El = document.getElementById('ab-group-p1')!;
const abGroupP2El = document.getElementById('ab-group-p2')!;
const abilityBarEl = document.getElementById('ability-bar')!;
const abilityBarP2El = document.getElementById('ability-bar-p2')!;
const statusEl = document.getElementById('status')!;
const controlsHintEl = document.getElementById('controls-hint')!;
const p1HudAvatarEl = document.getElementById('p1-hud-avatar') as HTMLImageElement;
const p1NameEl = document.getElementById('p1-name')!;
const p1BadgeEl = document.getElementById('p1-badge')!;
const p1HpFill = document.getElementById('p1-hp-fill')!;
const p1PoiseFill = document.getElementById('p1-poise-fill')!;
const p1MiniCdsEl = document.getElementById('p1-mini-cds')!;
const p2CoopCardEl = document.getElementById('p2-coop-card')!;
const p2CoopAvatarEl = document.getElementById('p2-coop-avatar') as HTMLImageElement;
const p2CoopNameEl = document.getElementById('p2-coop-name')!;
const p2CoopBadgeEl = document.getElementById('p2-coop-badge')!;
const p2CoopHpFill = document.getElementById('p2-coop-hp-fill')!;
const p2CoopPoiseFill = document.getElementById('p2-coop-poise-fill')!;
const partyListEl = document.getElementById('party-list')!;
const p2HudCardEl = document.getElementById('p2-hud-card')!;
const p2HudAvatarEl = document.getElementById('p2-hud-avatar') as HTMLImageElement;
const p2NameEl = document.getElementById('p2-name')!;
const p2BadgeEl = document.getElementById('p2-badge')!;
const p2HpFill = document.getElementById('p2-hp-fill')!;
const p2PoiseFill = document.getElementById('p2-poise-fill')!;
const p2MiniCdsEl = document.getElementById('p2-mini-cds')!;

const exploreRadarEl = document.getElementById('explore-radar')!;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const radarBiomeDotEl = document.getElementById('radar-biome-dot')!;
const radarBiomeNameEl = document.getElementById('radar-biome-name')!;
const radarMetaEl = document.getElementById('radar-meta')!;
const discoveryToastEl = document.getElementById('discovery-toast')!;
const heroPickerEl = document.getElementById('hero-picker')!;
const hpSlotSwitchEl = document.getElementById('hp-slot-switch')!;
const hpSlot1Btn = document.getElementById('hp-slot-1') as HTMLButtonElement;
const hpSlot2Btn = document.getElementById('hp-slot-2') as HTMLButtonElement;
const heroPickerCloseBtn = document.getElementById('hero-picker-close') as HTMLButtonElement;
const heroPickerGridEl = document.getElementById('hero-picker-grid')!;
const interactPromptEl = document.getElementById('interact-prompt')!;
const interactPromptP2El = document.getElementById('interact-prompt-p2')!;

const victoryBannerEl = document.getElementById('victory-banner')!;
const victoryAvatarEl = document.getElementById('victory-avatar') as HTMLImageElement;
const victoryTitleEl = document.getElementById('victory-title')!;
const victorySubEl = document.getElementById('victory-sub')!;
const victoryRematchBtn = document.getElementById('victory-rematch') as HTMLButtonElement;
const victoryRosterBtn = document.getElementById('victory-roster') as HTMLButtonElement;

const exploreModeBtn = document.getElementById('explore-mode-btn') as HTMLButtonElement;
const rosterBtn = document.getElementById('roster-btn') as HTMLButtonElement;
const sceneModeBtn = document.getElementById('scene-mode-btn') as HTMLButtonElement;
const heroPickBtn = document.getElementById('hero-pick-btn') as HTMLButtonElement;
const newSeedBtn = document.getElementById('new-seed-btn') as HTMLButtonElement;
const rematchBtn = document.getElementById('rematch-btn') as HTMLButtonElement;
const hudGpPillEl = document.getElementById('hud-gp-pill') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const consoleToggleBtn = document.getElementById('console-toggle-btn') as HTMLButtonElement;

const sidebarEl = document.getElementById('sidebar')!;
const sidebarResizerEl = document.getElementById('sidebar-resizer')!;
const tabP1Btn = document.getElementById('tab-p1') as HTMLButtonElement;
const tabP2Btn = document.getElementById('tab-p2') as HTMLButtonElement;
const tabWildBtn = document.getElementById('tab-wild') as HTMLButtonElement;
const tabWorldBtn = document.getElementById('tab-world') as HTMLButtonElement;
const tabSceneBtn = document.getElementById('tab-scene') as HTMLButtonElement;
const tabConsoleBtn = document.getElementById('tab-console') as HTMLButtonElement;
const sidebarCloseBtn = document.getElementById('sidebar-close') as HTMLButtonElement;
const liveToggleBtn = document.getElementById('live-toggle-btn') as HTMLButtonElement;
const previewViewBtn = document.getElementById('preview-view-btn') as HTMLButtonElement;
const saveWildBtn = document.getElementById('save-wild-btn') as HTMLButtonElement;
const copyReadmeBtn = document.getElementById('copy-readme-btn') as HTMLButtonElement;
const copyReadmeLabelEl = copyReadmeBtn.querySelector('.copy-readme-label') as HTMLSpanElement;
const resetSclBtn = document.getElementById('reset-scl-btn') as HTMLButtonElement;
const runBtn = document.getElementById('run-btn') as HTMLButtonElement;
const editorHostEl = document.getElementById('editor-host')!;
const editorStatusBarEl = document.getElementById('editor-statusbar')!;
const edStatusTextEl = document.getElementById('ed-status-text')!;
const edCursorPosEl = document.getElementById('ed-cursor-pos')!;
const consoleOutEl = document.getElementById('console-out')!;

const audio = new ProceduralAudio();
const world = new GameWorld({ seed: 2026, arenaRadius: 14.5 });
const renderer = new ArenaRenderer({
  container: viewportEl,
  arenaRadius: world.arenaRadius,
  resolution: 40,
  forceWebGL,
});
const cutsceneOverlay = new CutsceneOverlay(cutsceneCanvasEl);
const minimap = new MinimapRenderer(minimapCanvas);
const gamepads = new GamepadManager();

// ── Screen, Roster, Portrait & Live Editor State ─────────────────────────

type ScreenMode = 'explore' | 'select' | 'fight' | 'cutscene';
type ArenaMode = '1p-ai' | '1p-2p' | 'ai-ai';
type EditorTarget = 'p1' | 'p2' | 'wild' | 'world' | 'scene' | 'repl';
type StatusTone = 'ok' | 'pending' | 'warn' | 'err';

const GAMEPAD_CONTROLS_TIP =
  'L-Stick/D-Pad Move • R-Stick Cam • A Jump • X/RT Atk1 • B/LT Atk2 • RB Dash/Sprint • Y Special • LB Talk/Rest/Revive • Back Code • Start Fight/Retry';

const LIVE_DEBOUNCE_MS = 220;
const DEFAULT_REPL_SNIPPET =
  `;; Live SCL REPL — run arbitrary scripts live in the world (⌘↵)\n` +
  `;; Switch to the 1P or WILD tab above to live-edit a character's full blueprint.\n` +
  `(world/spawn :being/shutter-bug {:at [5 0 -2] :faction :enemy :tag :bonus})\n`;

let screenMode: ScreenMode = 'explore';
let arenaMode: ArenaMode = startAiVsAi ? 'ai-ai' : startTwoPlayer ? '1p-2p' : '1p-ai';
let activeSlot: 1 | 2 = 1;
let p1Ready = false;
let p2Ready = false;
let heroPickerSlot: 1 | 2 = 1;
let p1Entry: RosterEntry = (paramP1 ? findRosterEntry(paramP1) : undefined) ?? ROSTER[0];
let p2Entry: RosterEntry = (paramP2 ? findRosterEntry(paramP2) : undefined) ?? ROSTER[1];
let hoveredEntry: RosterEntry | null = null;
let fighter1Id: number | null = null;
let fighter2Id: number | null = null;
let matchEnded = false;

let openWorld: OpenWorldManager | null = null;
let worldSeed =
  paramSeed !== null && paramSeed.trim() !== '' && Number.isFinite(Number(paramSeed))
    ? (Number(paramSeed) | 0)
    : 20261204;
let inspectedWildEntityId: number | null = null;
let currentNearby: NearbyInteraction | null = null;
let currentNearbyP2: NearbyInteraction | null = null;
let lastInteractKey = '';
let lastInteractKeyP2 = '';
let lastPartySig = '';
let toastTimer: number | null = null;
let exploreFallen = false;
let heroPickerOpen = false;

/** Original generated/roster SCL source for inspected wild creatures keyed by blueprint ID. */
const wildBaseSources = new Map<string, string>();
/** Last successfully evaluated live-edited SCL source per wild creature blueprint ID. */
const wildEditedSources = new Map<string, string>();
/** Unsaved draft buffer per wild creature blueprint ID. */
const wildDraftSources = new Map<string, string>();

function isSpectating(): boolean {
  return screenMode === 'fight' && arenaMode === 'ai-ai';
}

function isArenaPvp(): boolean {
  return screenMode === 'fight' && arenaMode === '1p-2p';
}

function isCoopActive(): boolean {
  return screenMode === 'explore' && world.player2Id !== null && world.entities.has(world.player2Id);
}

function isTwoPlayerActive(): boolean {
  return isArenaPvp() || isCoopActive();
}

function isPlayableMode(): boolean {
  return screenMode === 'fight' || screenMode === 'explore';
}

/**
 * Maps Player 1 / Player 2 to connected gamepad slot indices:
 * - 0 pads: keyboard+mouse drives P1
 * - 1 pad : pad 0 (+ keyboard+mouse) drives P1 — EXCEPT in explicit Arena `1P vs 2P`,
 *           where keyboard+mouse drives P1 and pad 0 drives P2!
 * - 2+ pads: pad 0 (+ keyboard+mouse) drives P1, pad 1 drives P2!
 */
function getPadSlotForPlayer(playerSlot: 1 | 2): GamepadSlot | null {
  const count = gamepads.connectedCount;
  if (count >= 2) return playerSlot === 1 ? 0 : 1;
  if (count === 1) {
    if (isArenaPvp()) return playerSlot === 2 ? 0 : null;
    return playerSlot === 1 ? 0 : null;
  }
  return null;
}

function updateGamepadBadges(): void {
  const infos = gamepads.getSlotInfos();
  const count = infos.length;
  const label = count >= 2 ? '🎮 2P' : '🎮 1P';
  const title =
    count === 0
      ? `No gamepads connected — press any button on a controller to pair.\n${GAMEPAD_CONTROLS_TIP}`
      : infos.map((i) => `P${i.slot + 1}: ${i.shortLabel}`).join('\n') + `\n\n${GAMEPAD_CONTROLS_TIP}`;

  for (const el of [selectGpPillEl, hudGpPillEl]) {
    el.hidden = count === 0;
    el.textContent = label;
    el.className = 'gp-pill' + (count >= 2 ? ' two' : '');
    el.title = title;
  }
}

function showToast(msg: string, durationMs = 3200): void {
  discoveryToastEl.textContent = msg;
  discoveryToastEl.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastTimer = null;
    discoveryToastEl.hidden = true;
  }, durationMs);
}

function exposeWindowGlobals(): void {
  const win = window as unknown as {
    __SCL_READY__?: boolean;
    __SCL_WORLD__?: GameWorld;
    __SCL_RENDERER__?: ArenaRenderer;
    __SCL_OPEN_WORLD__?: OpenWorldManager | null;
    __SCL_GAMEPAD__?: GamepadManager;
  };
  win.__SCL_WORLD__ = world;
  win.__SCL_RENDERER__ = renderer;
  win.__SCL_OPEN_WORLD__ = openWorld;
  win.__SCL_GAMEPAD__ = gamepads;
}

let editorOpen = false;
let editorTarget: EditorTarget = 'p1';
let livePreviewEnabled = true;
let editorFocusSolo = paramView !== 'vs';
let liveDebounceTimer: number | null = null;
let lastErrorSpan: Span | null = null;
let replDraft = DEFAULT_REPL_SNIPPET;
let selectedWorld: WorldPreset = findWorldPreset(paramMap) ?? DEFAULT_WORLD_PRESET;
let selectedScene: ScenePreset = findScenePreset(paramScene) ?? DEFAULT_SCENE_PRESET;
let cutsceneReturnMode: 'explore' | 'select' = 'explore';
const cutsceneLoadedIds = new Set<string>();
let cutsceneTime = 0;
let cutscenePrevTime = -1;
let cutscenePlaying = false;
let cutsceneLoop = false;
let cutscenePlayAll = true; // on to the next film when one ends
const SCENE_LIST_BESIDE = 900; // px: narrower than this the scene list lies over the film
let sceneListOpen = window.innerWidth >= SCENE_LIST_BESIDE;
let cutsceneShowCaptions = !paramCaptionsOff;
const cutsceneClean = paramClean;
let cutsceneSegEls: HTMLDivElement[] = [];
let cutsceneSegFillEls: HTMLDivElement[] = [];
let cutsceneScrubbing = false;
let cutsceneExportCanvas: HTMLCanvasElement | null = null;
const editedSceneSources = new Map<string, string>();
const draftSceneSources = new Map<string, string>();

/** Last successfully evaluated custom source per map preset ID. */
const editedWorldSources = new Map<string, string>();
/** Unsaved/in-progress editor buffer per map preset ID. */
const draftWorldSources = new Map<string, string>();

/** User-created custom roster fighters persisted in localStorage. */
const CUSTOM_ROSTER_KEY = 'self-create:custom-fighters:v1';
const CUSTOM_PALETTES = [
  { color: '#2dd4bf', shade: '#0d9488', ink: '#0b3b38', glow: '#fde047' },
  { color: '#a855f7', shade: '#7e22ce', ink: '#3b0764', glow: '#67e8f9' },
  { color: '#fb7185', shade: '#e11d48', ink: '#4c0519', glow: '#fef08a' },
  { color: '#38bdf8', shade: '#0284c7', ink: '#082f49', glow: '#a3e635' },
  { color: '#f97316', shade: '#c2410c', ink: '#431407', glow: '#fde047' },
  { color: '#4ade80', shade: '#16a34a', ink: '#052e16', glow: '#f472b6' },
] as const;

interface StoredCustomFighter {
  readonly id: string;
  readonly source: string;
  readonly baseSource?: string;
}

const customEntries: RosterEntry[] = [];
const customIdSet = new Set<string>();

function allRoster(): readonly RosterEntry[] {
  return customEntries.length > 0 ? [...ROSTER, ...customEntries] : ROSTER;
}

function findAnyRosterEntry(id: string): RosterEntry | undefined {
  return findRosterEntry(id) ?? customEntries.find((e) => e.id === id);
}

function isCustomFighter(entry: RosterEntry): boolean {
  return customIdSet.has(entry.id);
}

function makeCustomRosterEntry(id: string, baseSource: string, colorHex?: string): RosterEntry {
  const bp = world.blueprints.beings.get(id);
  const name = bp?.name ?? id.replace(/^being\//, '').replaceAll('-', ' ');
  const color = colorHex ?? extractPrimaryHexColor(baseSource) ?? '#2dd4bf';
  return {
    id,
    name,
    role: 'Custom Fighter',
    gait: bp ? capitalize(bp.locomotion.gait) : 'Biped',
    color,
    ink: '#1e2433',
    blurb: 'Custom SCL fighter — edit code live or click Copy README to build with an LLM.',
    stats: {
      hp: bp?.stats.hp ?? 235,
      speed: bp?.stats.speed ?? 5.8,
      poise: bp?.stats.poise ?? 76,
      power: 7,
    },
    moves: { primary: 'Primary', secondary: 'Secondary', dash: 'Dash' },
    source: baseSource,
  };
}

function saveCustomRoster(): void {
  try {
    const payload: StoredCustomFighter[] = customEntries.map((entry) => ({
      id: entry.id,
      source: editedSources.get(entry.id) ?? entry.source.trimStart(),
      baseSource: entry.source.trimStart(),
    }));
    localStorage.setItem(CUSTOM_ROSTER_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

function loadStoredCustomFighters(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CUSTOM_ROSTER_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<StoredCustomFighter>;
      if (typeof rec.id !== 'string' || typeof rec.source !== 'string') continue;
      if (findAnyRosterEntry(rec.id)) continue;
      const res = world.evalScript(rec.source, `${rec.id}.scl`);
      if (!res.ok) continue;
      const updated = collectUpdatedBeingIds();
      const resolvedId = world.blueprints.beings.has(rec.id) ? rec.id : updated[0];
      if (!resolvedId || findAnyRosterEntry(resolvedId)) continue;
      const baseSrc = typeof rec.baseSource === 'string' ? rec.baseSource.trimStart() : rec.source.trimStart();
      const curSrc = rec.source.trimStart();
      const entry = makeCustomRosterEntry(resolvedId, baseSrc, extractPrimaryHexColor(curSrc) ?? undefined);
      customEntries.push(entry);
      customIdSet.add(entry.id);
      if (curSrc !== baseSrc) {
        editedSources.set(entry.id, curSrc);
        const extracted = extractPrimaryHexColor(curSrc);
        if (extracted) liveColors.set(entry.id, extracted);
      }
    }
  } catch {
    // Ignore malformed localStorage entries
  }
}

function allocateCustomFighterMeta(): { id: string; prefix: string; name: string; num: number } {
  let num = customEntries.length + 1;
  while (findAnyRosterEntry(`being/custom-${num}`) || world.blueprints.beings.has(`being/custom-${num}`)) {
    num++;
  }
  return {
    id: `being/custom-${num}`,
    prefix: `c${num}`,
    name: `Custom ${num}`,
    num,
  };
}

function createNewCustomFighter(): void {
  audio.unlock();
  if (editorOpen) {
    cancelLiveDebounce();
    saveActiveDraft();
  }
  const { id, prefix, name, num } = allocateCustomFighterMeta();
  const pal = CUSTOM_PALETTES[(num - 1) % CUSTOM_PALETTES.length];
  const src = buildStarterFighterSource({
    id,
    prefix,
    name,
    color: pal.color,
    shade: pal.shade,
    ink: pal.ink,
    glow: pal.glow,
  }).trimStart();

  const res = world.evalScript(src, `${id}.scl`);
  world.drainEvents();
  if (!res.ok) {
    console.error(`Failed creating ${id}:`, formatDiagnostic(res.error));
    return;
  }

  const entry = makeCustomRosterEntry(id, src, pal.color);
  customEntries.push(entry);
  customIdSet.add(entry.id);
  capturePortrait(entry, true);
  saveCustomRoster();

  const targetSlot: 1 | 2 = editorOpen && editorTarget === 'p2' ? 2 : editorOpen && editorTarget === 'p1' ? 1 : activeSlot;
  if (targetSlot === 1) p1Entry = entry;
  else p2Entry = entry;
  hoveredEntry = null;

  openEditor(targetSlot === 1 ? 'p1' : 'p2', { focusEditor: false, skipSaveDraft: true });
  setEditorStatus('ok', `Created :${entry.id} — edit code or click Copy README`);
  // Scroll roster grid to reveal the newly added tile
  rosterGridEl.scrollTop = rosterGridEl.scrollHeight;
}

function deleteCustomFighter(entry: RosterEntry): void {
  const idx = customEntries.findIndex((e) => e.id === entry.id);
  if (idx < 0) return;
  if (editorOpen) {
    cancelLiveDebounce();
    saveActiveDraft();
  }
  customEntries.splice(idx, 1);
  customIdSet.delete(entry.id);
  editedSources.delete(entry.id);
  draftSources.delete(entry.id);
  liveColors.delete(entry.id);
  portraitUrls.delete(entry.id);
  dirtyPortraits.delete(entry.id);
  world.blueprints.beings.delete(entry.id);
  if (hoveredEntry?.id === entry.id) hoveredEntry = null;

  const p1Was = p1Entry.id === entry.id;
  const p2Was = p2Entry.id === entry.id;
  if (p1Was) p1Entry = ROSTER[0];
  if (p2Was) p2Entry = ROSTER[1].id === p1Entry.id ? ROSTER[0] : ROSTER[1];
  saveCustomRoster();

  if (editorOpen && ((editorTarget === 'p1' && p1Was) || (editorTarget === 'p2' && p2Was))) {
    resetPreviewOrbit();
    loadEditorForCurrentTarget({ resetScroll: true });
  } else {
    updateSidebarChrome();
  }
  if (screenMode === 'select') {
    renderRosterUi();
    spawnPreviewStage();
  }
}

/** Last successfully evaluated custom source per fighter blueprint ID. */
const editedSources = new Map<string, string>();
/** Unsaved/in-progress editor buffer per fighter blueprint ID (preserves drafts with syntax errors). */
const draftSources = new Map<string, string>();
/** Dynamic accent color extracted from custom edited SCL source per fighter ID. */
const liveColors = new Map<string, string>();

/** Live-rendered 3D cel-shaded portrait data URLs keyed by blueprint ID. */
const portraitUrls = new Map<string, string>();
/** Blueprint IDs whose portrait should be re-rendered right before the next scene draw (zero flicker). */
const dirtyPortraits = new Set<string>();

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function capitalize(str: string): string {
  return str.length > 0 ? str[0].toUpperCase() + str.slice(1) : str;
}

function defaultFighterSource(entry: RosterEntry): string {
  return entry.source.trimStart();
}

function currentSavedSource(entry: RosterEntry): string {
  return editedSources.get(entry.id) ?? defaultFighterSource(entry);
}

function currentEditorSourceFor(entry: RosterEntry): string {
  return draftSources.get(entry.id) ?? currentSavedSource(entry);
}

function isFighterModified(entry: RosterEntry): boolean {
  return editedSources.has(entry.id);
}

function hasAnyChangeFor(entry: RosterEntry): boolean {
  const def = defaultFighterSource(entry);
  return editedSources.has(entry.id) || (draftSources.has(entry.id) && draftSources.get(entry.id) !== def);
}

function activeEditedEntry(): RosterEntry | null {
  if (editorTarget === 'p1') return p1Entry;
  if (editorTarget === 'p2') return p2Entry;
  return null;
}

function rosterSourceLookup(id: string): string | undefined {
  const entry = findAnyRosterEntry(id);
  return entry ? currentSavedSource(entry) : undefined;
}

function activeWildEntity(): Entity | null {
  if (inspectedWildEntityId === null) return null;
  const ent = world.entities.get(inspectedWildEntityId);
  return ent ?? null;
}

function baseWildSourceFor(ent: Entity): string {
  const existing = wildBaseSources.get(ent.blueprintId);
  if (existing !== undefined) return existing;
  const resolved = (
    openWorld?.wildSources.get(ent.blueprintId) ??
    rosterSourceLookup(ent.blueprintId) ??
    ent.creatureSource ??
    `;; ${ent.name} (:${ent.blueprintId})\n`
  ).trimStart();
  wildBaseSources.set(ent.blueprintId, resolved);
  return resolved;
}

function currentSavedWildSource(ent: Entity): string {
  return wildEditedSources.get(ent.blueprintId) ?? baseWildSourceFor(ent);
}

function hasAnyWildChange(ent: Entity): boolean {
  const def = baseWildSourceFor(ent);
  const draft = wildDraftSources.get(ent.blueprintId);
  return wildEditedSources.has(ent.blueprintId) || (draft !== undefined && draft !== def);
}

function inspectWildCreature(ent: Entity): void {
  if (world.isHumanPlayer(ent.id)) return;
  audio.unlock();
  if (heroPickerOpen) toggleHeroPicker(false);
  baseWildSourceFor(ent);
  const switchingEntity = inspectedWildEntityId !== ent.id;
  if (editorOpen && editorTarget === 'wild' && switchingEntity) {
    saveActiveDraft();
  }
  inspectedWildEntityId = ent.id;
  if (editorOpen && editorTarget === 'wild') {
    loadEditorForCurrentTarget({ resetScroll: true });
  } else {
    openEditor('wild', { focusEditor: false, skipSaveDraft: editorTarget === 'wild' });
  }
}

function saveInspectedWildToRoster(): void {
  const ent = activeWildEntity();
  if (!ent) return;
  if (findAnyRosterEntry(ent.blueprintId)) {
    showToast(`${ent.name} is already in your playable roster!`);
    updateSidebarChrome();
    return;
  }
  if (editorOpen && editorTarget === 'wild') {
    const buf = editor.getValue();
    if (buf !== currentSavedWildSource(ent)) {
      cancelLiveDebounce();
      evaluateCurrentBuffer(buf, 'manual');
    }
  }
  const src = currentSavedWildSource(ent).trimStart();
  const baseSrc = baseWildSourceFor(ent).trimStart();
  const colorHex = extractPrimaryHexColor(src) ?? '#a855f7';
  const entry = makeCustomRosterEntry(ent.blueprintId, baseSrc, colorHex);
  customEntries.push(entry);
  customIdSet.add(entry.id);
  if (src !== baseSrc) {
    editedSources.set(entry.id, src);
    liveColors.set(entry.id, colorHex);
  }
  capturePortrait(entry, true);
  saveCustomRoster();
  if (heroPickerOpen) renderHeroPicker();
  updateSidebarChrome();
  setEditorStatus('ok', `Saved :${entry.id} to playable roster!`);
  showToast(`★ Saved ${entry.name} to playable roster!`);
}

function isWorldOverview(): boolean {
  return screenMode === 'select' && editorOpen && editorTarget === 'world';
}

function isSoloPreview(): boolean {
  return screenMode === 'select' && editorOpen && editorFocusSolo && (editorTarget === 'p1' || editorTarget === 'p2');
}

function isPreviewOrbitable(): boolean {
  return isSoloPreview() || isWorldOverview();
}

function defaultWorldSource(preset: WorldPreset = selectedWorld): string {
  return preset.source.trimStart();
}

function currentSavedWorldSource(preset: WorldPreset = selectedWorld): string {
  return editedWorldSources.get(preset.id) ?? defaultWorldSource(preset);
}

function hasAnyWorldChange(preset: WorldPreset = selectedWorld): boolean {
  const def = defaultWorldSource(preset);
  const draft = draftWorldSources.get(preset.id);
  return editedWorldSources.has(preset.id) || (draft !== undefined && draft !== def);
}

function renderMapSwitch(): void {
  mapSwitchEl.innerHTML = WORLD_PRESETS.map((preset) => {
    const active = preset.id === selectedWorld.id;
    const mod = hasAnyWorldChange(preset);
    return (
      `<button class="map-btn${active ? ' active' : ''}" type="button" data-map-id="${escapeHtml(preset.id)}" aria-pressed="${active}">` +
      `<span class="map-dot" style="background:${escapeHtml(preset.swatch)}"></span>` +
      `<span>${escapeHtml(preset.label)}</span>` +
      (mod ? `<span class="map-mod" title="Modified"></span>` : '') +
      `</button>`
    );
  }).join('');
}

function selectWorldMap(preset: WorldPreset): void {
  if (preset.id === selectedWorld.id && world.activeWorld?.id === preset.id) return;
  if (editorOpen) {
    cancelLiveDebounce();
    saveActiveDraft();
  }
  selectedWorld = preset;
  if (!world.setActiveWorld(preset.id)) {
    world.evalScript(currentSavedWorldSource(preset), `${preset.id}.scl`);
    world.setActiveWorld(preset.id);
  }
  world.drainEvents();
  renderMapSwitch();
  if (editorOpen && editorTarget === 'world') {
    loadEditorForCurrentTarget({ resetScroll: true });
  } else {
    updateSidebarChrome();
  }
  if (screenMode === 'select') {
    if (isWorldOverview()) resetPreviewOrbit();
    spawnPreviewStage();
  }
}

interface LiveEntryView {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly gait: string;
  readonly color: string;
  readonly blurb: string;
  readonly modified: boolean;
  readonly stats: {
    readonly hp: number;
    readonly speed: number;
    readonly poise: number;
    readonly power: number;
  };
  readonly moves: {
    readonly primary: string;
    readonly secondary: string;
    readonly dash: string;
  };
}

/** Overlays live compiled blueprint stats, name, gait, moves, and color onto a roster entry. */
function getLiveEntryView(entry: RosterEntry): LiveEntryView {
  const bp = world.blueprints.beings.get(entry.id);
  const modified = isFighterModified(entry);
  if (!bp) {
    return {
      id: entry.id,
      name: entry.name,
      role: entry.role,
      gait: entry.gait,
      color: entry.color,
      blurb: entry.blurb,
      modified,
      stats: entry.stats,
      moves: entry.moves,
    };
  }
  const abName = (idx: number, fallback: string): string => {
    const id = bp.abilities[idx];
    return (id ? world.blueprints.abilities.get(id)?.name : undefined) ?? fallback;
  };
  const liveHp = Math.round(bp.stats.hp);
  const liveSpeed = Math.round(bp.stats.speed * 10) / 10;
  const livePoise = Math.round(bp.stats.poise);
  const scaleFactor = modified
    ? (liveHp / Math.max(1, entry.stats.hp)) * 0.55 + (liveSpeed / Math.max(0.1, entry.stats.speed)) * 0.45
    : 1;
  const livePower = modified
    ? Math.max(1, Math.min(10, Math.round(entry.stats.power * scaleFactor)))
    : entry.stats.power;

  return {
    id: entry.id,
    name: bp.name,
    role: entry.role,
    gait: capitalize(bp.locomotion.gait),
    color: liveColors.get(entry.id) ?? entry.color,
    blurb: entry.blurb,
    modified,
    stats: {
      hp: liveHp,
      speed: liveSpeed,
      poise: livePoise,
      power: livePower,
    },
    moves: {
      primary: abName(0, entry.moves.primary),
      secondary: abName(1, entry.moves.secondary),
      dash: abName(2, entry.moves.dash),
    },
  };
}

function setEditorStatus(tone: StatusTone, text: string, outputText?: string | null, span?: Span | null): void {
  editorStatusBarEl.className = tone;
  edStatusTextEl.textContent = text;
  lastErrorSpan = span ?? null;

  if (outputText && outputText.length > 0) {
    consoleOutEl.hidden = false;
    consoleOutEl.className = tone === 'pending' ? 'ok' : tone;
    consoleOutEl.textContent = outputText;
    consoleOutEl.title = span ? `Click to jump to line ${span.line}, col ${span.col}` : '';
  } else {
    consoleOutEl.hidden = true;
    consoleOutEl.textContent = '';
    consoleOutEl.title = '';
  }
}

const editor = new SclEditor({
  container: editorHostEl,
  onChange: (code) => handleEditorInput(code),
  onEval: (code) => {
    audio.unlock();
    cancelLiveDebounce();
    evaluateCurrentBuffer(code, 'manual');
  },
  onCursor: (line, col) => {
    edCursorPosEl.textContent = `Ln ${line}, Col ${col}`;
  },
});

consoleOutEl.addEventListener('click', () => {
  if (lastErrorSpan) {
    editor.jumpToLine(lastErrorSpan.line, lastErrorSpan.col);
  }
});

// ── Blueprint Loading & Portrait Caching ─────────────────────────────────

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
  world.drainEvents();
  loadStoredCustomFighters();
  if (paramP1) {
    const found = findAnyRosterEntry(paramP1);
    if (found) p1Entry = found;
  }
  if (paramP2) {
    const found = findAnyRosterEntry(paramP2);
    if (found) p2Entry = found;
  }
  for (const preset of WORLD_PRESETS) {
    const wRes = world.evalScript(defaultWorldSource(preset), `${preset.id}.scl`);
    if (!wRes.ok) {
      console.error(`Failed loading ${preset.id}:`, formatDiagnostic(wRes.error));
    }
  }
  world.setActiveWorld(selectedWorld.id);
  world.drainEvents();
  renderMapSwitch();
}

function capturePortrait(entry: RosterEntry, force = false): string | null {
  if (!force) {
    const existing = portraitUrls.get(entry.id);
    if (existing) return existing;
  }
  const bp = world.blueprints.beings.get(entry.id);
  if (!bp) return null;
  const accent = liveColors.get(entry.id) ?? entry.color;
  const url = renderer.renderPortrait(bp, accent, 192);
  if (url) {
    portraitUrls.set(entry.id, url);
  }
  return url;
}

function generateAllPortraitsNow(): void {
  for (const entry of allRoster()) {
    capturePortrait(entry);
  }
  dirtyPortraits.clear();
}

function flushDirtyPortraits(): boolean {
  if (dirtyPortraits.size === 0) return false;
  const ids = [...dirtyPortraits];
  dirtyPortraits.clear();
  for (const id of ids) {
    const entry = findAnyRosterEntry(id);
    if (entry) capturePortrait(entry, true);
  }
  if (screenMode === 'select') {
    renderRosterUi();
  } else {
    syncFightHeaderMeta();
  }
  return true;
}

function syncFightHeaderMeta(): void {
  const v1 = getLiveEntryView(p1Entry);
  const v2 = getLiveEntryView(p2Entry);
  const u1 = portraitUrls.get(p1Entry.id);
  const u2 = portraitUrls.get(p2Entry.id);
  if (u1) p1HudAvatarEl.src = u1;
  if (u2) {
    p2HudAvatarEl.src = u2;
    p2CoopAvatarEl.src = u2;
  }
  p1NameEl.textContent = v1.name;
  p1HpFill.style.background = v1.color;
  p2NameEl.textContent = v2.name;
  p2HpFill.style.background = v2.color;
  p2CoopNameEl.textContent = v2.name;
  p2CoopHpFill.style.background = v2.color;
  p2CoopCardEl.hidden = !isCoopActive();
  const p1UsesPad = getPadSlotForPlayer(1) !== null;
  if (screenMode === 'explore') {
    controlsHintEl.innerHTML = p1UsesPad
      ? `<kbd>L-Stick</kbd> Move &nbsp;•&nbsp; <kbd>A</kbd> Jump &nbsp;•&nbsp; <kbd>LB</kbd> Talk &nbsp;•&nbsp; <kbd>Back</kbd> Code`
      : `<kbd>WASD</kbd> Move &nbsp;•&nbsp; <kbd>F</kbd> Talk/Rest &nbsp;•&nbsp; <kbd>I</kbd> Code &nbsp;•&nbsp; <kbd>Q/R</kbd> Cam`;
  } else if (arenaMode === 'ai-ai') {
    controlsHintEl.innerHTML =
      `<strong>Spectator Mode (AI vs AI)</strong> &nbsp;•&nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Orbit &nbsp; <kbd>Scroll</kbd> Zoom`;
  } else if (arenaMode === '1p-ai') {
    controlsHintEl.innerHTML = p1UsesPad
      ? `<kbd>L-Stick</kbd> Move &nbsp;•&nbsp; <kbd>A</kbd> Jump &nbsp;•&nbsp; <kbd>R-Stick</kbd> Cam`
      : `<kbd>WASD</kbd> Move &nbsp;•&nbsp; <kbd>Space</kbd> Jump &nbsp;•&nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Cam`;
  }
  resetAbilityHudCaches();
}

// ── Live Editor Evaluation & Panel Management ────────────────────────────

function cancelLiveDebounce(): void {
  if (liveDebounceTimer !== null) {
    window.clearTimeout(liveDebounceTimer);
    liveDebounceTimer = null;
  }
}

function saveActiveDraft(): void {
  if (!editorOpen) return;
  const text = editor.getValue();
  if (editorTarget === 'repl') {
    replDraft = text;
    return;
  }
  if (editorTarget === 'world') {
    if (text === currentSavedWorldSource()) draftWorldSources.delete(selectedWorld.id);
    else draftWorldSources.set(selectedWorld.id, text);
    return;
  }
  if (editorTarget === 'scene') {
    if (text === currentSavedSceneSource()) draftSceneSources.delete(selectedScene.id);
    else draftSceneSources.set(selectedScene.id, text);
    return;
  }
  if (editorTarget === 'wild') {
    const wildEnt = activeWildEntity();
    if (!wildEnt) return;
    if (text === currentSavedWildSource(wildEnt)) wildDraftSources.delete(wildEnt.blueprintId);
    else wildDraftSources.set(wildEnt.blueprintId, text);
    return;
  }
  const entry = activeEditedEntry();
  if (!entry) return;
  if (text === currentSavedSource(entry)) {
    draftSources.delete(entry.id);
  } else {
    draftSources.set(entry.id, text);
  }
}

function updateSidebarChrome(): void {
  const v1 = getLiveEntryView(p1Entry);
  const v2 = getLiveEntryView(p2Entry);
  const inExplore = screenMode === 'explore';
  const showAiLabels = screenMode !== 'explore' && arenaMode === 'ai-ai';
  const coop = isCoopActive();
  const p1Label = showAiLabels ? 'AI1' : inExplore && !coop ? 'HERO' : '1P';
  const p2Label = showAiLabels ? 'AI2' : '2P';
  const wildEnt = inExplore ? activeWildEntity() : null;

  tabP1Btn.className = 'ed-tab' + (editorTarget === 'p1' ? ' active-p1' : '');
  tabP1Btn.innerHTML =
    `<span class="ed-tab-chip p1">${p1Label}</span>` +
    `<span class="ed-tab-name">${escapeHtml(v1.name)}</span>` +
    (hasAnyChangeFor(p1Entry) ? `<span class="ed-tab-mod" title="Modified"></span>` : '');

  tabP2Btn.hidden = inExplore && !coop;
  tabP2Btn.className = 'ed-tab' + (editorTarget === 'p2' ? ' active-p2' : '');
  tabP2Btn.innerHTML =
    `<span class="ed-tab-chip p2">${p2Label}</span>` +
    `<span class="ed-tab-name">${escapeHtml(v2.name)}</span>` +
    (hasAnyChangeFor(p2Entry) ? `<span class="ed-tab-mod" title="Modified"></span>` : '');

  tabWildBtn.hidden = !wildEnt;
  if (wildEnt) {
    const bpName = world.blueprints.beings.get(wildEnt.blueprintId)?.name ?? wildEnt.name;
    tabWildBtn.className = 'ed-tab' + (editorTarget === 'wild' ? ' active-wild' : '');
    tabWildBtn.innerHTML =
      `<span class="ed-tab-chip wild">WILD</span>` +
      `<span class="ed-tab-name">${escapeHtml(bpName)}</span>` +
      (hasAnyWildChange(wildEnt) ? `<span class="ed-tab-mod" title="Modified"></span>` : '');
  }

  tabWorldBtn.hidden = inExplore || screenMode === 'cutscene';
  tabWorldBtn.className = 'ed-tab' + (editorTarget === 'world' ? ' active-world' : '');
  tabWorldBtn.innerHTML =
    `<span class="ed-tab-chip world">MAP</span>` +
    `<span class="ed-tab-name">${escapeHtml(selectedWorld.shortName)}</span>` +
    (hasAnyWorldChange() ? `<span class="ed-tab-mod" title="Modified"></span>` : '');
  renderMapSwitch();

  const inCutscene = screenMode === 'cutscene';
  tabSceneBtn.hidden = !inCutscene;
  tabSceneBtn.className = 'ed-tab' + (editorTarget === 'scene' ? ' active-scene' : '');
  tabSceneBtn.innerHTML =
    `<span class="ed-tab-chip scene">FILM</span>` +
    `<span class="ed-tab-name">${escapeHtml(selectedScene.label)}</span>` +
    (hasAnySceneChange() ? `<span class="ed-tab-mod" title="Modified"></span>` : '');

  tabConsoleBtn.hidden = screenMode === 'select';
  tabConsoleBtn.className = 'ed-tab' + (editorTarget === 'repl' ? ' active-repl' : '');

  const isRepl = editorTarget === 'repl';
  const isWorld = editorTarget === 'world';
  const isWild = editorTarget === 'wild';
  const isScene = editorTarget === 'scene';
  liveToggleBtn.hidden = isRepl;
  liveToggleBtn.className = 'sm-btn' + (livePreviewEnabled ? ' on' : '');
  liveToggleBtn.innerHTML = `<span class="live-dot"></span><span>${livePreviewEnabled ? 'Live' : 'Manual'}</span>`;

  previewViewBtn.hidden = screenMode !== 'select' || isRepl || isWorld || isScene;
  previewViewBtn.className = 'sm-btn' + (editorFocusSolo ? '' : ' vs');
  previewViewBtn.textContent = editorFocusSolo ? 'View: Solo' : 'View: VS';

  saveWildBtn.hidden = !(isWild && wildEnt && !findAnyRosterEntry(wildEnt.blueprintId));

  const entry = activeEditedEntry();
  const changed = isScene
    ? hasAnySceneChange()
    : isWorld
      ? hasAnyWorldChange()
      : isWild
        ? (wildEnt ? hasAnyWildChange(wildEnt) : false)
        : entry
          ? hasAnyChangeFor(entry)
          : false;
  copyReadmeBtn.title = isWorld
    ? `Copy LLM-ready SCL 3D world guide targeting :${selectedWorld.id}`
    : isWild && wildEnt
      ? `Copy LLM-ready SCL character guide targeting :${wildEnt.blueprintId}`
      : entry
        ? `Copy LLM-ready SCL character guide targeting :${entry.id}`
        : 'Copy LLM-ready SCL character authoring guide';
  resetSclBtn.hidden = isRepl;
  resetSclBtn.disabled = !changed;
  resetSclBtn.className = 'sm-btn' + (changed ? ' modified' : '');

  runBtn.textContent = isRepl ? 'Eval (⌘↵)' : 'Apply (⌘↵)';

  selectEditBtn.classList.toggle('active', editorOpen);
  consoleToggleBtn.classList.toggle('active', editorOpen);
  layoutEl.classList.toggle('editor-open', editorOpen);

  const solo = isSoloPreview();
  const orbitable = isPreviewOrbitable();
  renderer.worldOverviewMode = isWorldOverview();
  previewOrbitHintEl.hidden = !orbitable;
  vsBadgeEl.hidden = screenMode !== 'select' || solo || isWorldOverview();
  viewportEl.classList.toggle('orbitable', orbitable);
  if (!orbitable) viewportEl.classList.remove('orbiting');
}

function updateDeckNarrowClass(): void {
  stageWrapEl.classList.toggle('deck-narrow', editorOpen && stageWrapEl.clientWidth < 620);
}

function syncStageSize(): void {
  updateDeckNarrowClass();
  renderer.previewVsDist = editorOpen && stageWrapEl.clientWidth < 900 ? 14.2 : 12.6;
  renderer.resize();
  if (screenMode === 'cutscene') {
    renderer.invalidateCutsceneCache();
    renderCurrentCutsceneFrame();
  }
}

function loadEditorForCurrentTarget(opts: { resetScroll?: boolean } = {}): void {
  cancelLiveDebounce();
  editor.setErrorLine(null);

  if (editorTarget === 'repl') {
    editor.setValue(replDraft, opts);
    setEditorStatus('ok', 'REPL ready — press ⌘↵ to evaluate');
    updateSidebarChrome();
    return;
  }

  if (editorTarget === 'scene') {
    const draft = draftSceneSources.get(selectedScene.id);
    const saved = currentSavedSceneSource();
    const code = draft ?? saved;
    editor.setValue(code, opts);
    const sc = world.blueprints.scenes.get(selectedScene.id);
    if (draft !== undefined && draft !== saved) {
      evaluateCurrentBuffer(code, 'live');
    } else if (editedSceneSources.has(selectedScene.id)) {
      setEditorStatus('ok', `Live • ${sc?.name ?? selectedScene.name} (modified)`);
    } else {
      const nShots = sc?.shots.length ?? 0;
      setEditorStatus(
        'ok',
        livePreviewEnabled
          ? `Live • ${selectedScene.name} (${nShots} shots, ${selectedScene.duration.toFixed(1)}s)`
          : 'Manual • press ⌘↵ to apply',
      );
    }
    updateSidebarChrome();
    return;
  }

  if (editorTarget === 'world') {
    const draft = draftWorldSources.get(selectedWorld.id);
    const saved = currentSavedWorldSource();
    const code = draft ?? saved;
    editor.setValue(code, opts);
    if (draft !== undefined && draft !== saved) {
      evaluateCurrentBuffer(code, 'live');
    } else if (editedWorldSources.has(selectedWorld.id)) {
      setEditorStatus('ok', `Live • ${world.activeWorld?.name ?? selectedWorld.name} (modified)`);
    } else {
      const blocks = world.activeWorld?.blocks.length ?? 0;
      setEditorStatus(
        'ok',
        livePreviewEnabled
          ? `Live • ${selectedWorld.name} (${blocks} blocks)`
          : 'Manual • press ⌘↵ to apply',
      );
    }
    updateSidebarChrome();
    return;
  }

  if (editorTarget === 'wild') {
    const wildEnt = activeWildEntity();
    if (!wildEnt) {
      editorTarget = 'p1';
      loadEditorForCurrentTarget(opts);
      return;
    }
    const draft = wildDraftSources.get(wildEnt.blueprintId);
    const saved = currentSavedWildSource(wildEnt);
    const code = draft ?? saved;
    editor.setValue(code, opts);
    if (draft !== undefined && draft !== saved) {
      evaluateCurrentBuffer(code, 'live');
    } else if (wildEditedSources.has(wildEnt.blueprintId)) {
      setEditorStatus('ok', `Live • ${wildEnt.name} (edited in world)`);
    } else {
      const disp = wildEnt.recruited ? 'ally' : wildEnt.disposition;
      setEditorStatus(
        'ok',
        livePreviewEnabled
          ? `Live • :${wildEnt.blueprintId} (${disp}) — edit to mutate live`
          : 'Manual • press ⌘↵ to apply',
      );
    }
    updateSidebarChrome();
    return;
  }

  const entry = activeEditedEntry()!;
  const code = currentEditorSourceFor(entry);
  editor.setValue(code, opts);

  if (draftSources.has(entry.id) && draftSources.get(entry.id) !== currentSavedSource(entry)) {
    // Re-check draft silently so status bar accurately shows pending or diagnostic line
    evaluateCurrentBuffer(code, 'live');
  } else if (isFighterModified(entry)) {
    setEditorStatus('ok', `Live • ${getLiveEntryView(entry).name} (modified)`);
  } else {
    setEditorStatus('ok', livePreviewEnabled ? `Live • edit ${entry.name} to preview` : `Manual • press ⌘↵ to apply`);
  }
  updateSidebarChrome();
}

function openEditor(target?: EditorTarget, opts: { focusEditor?: boolean; skipSaveDraft?: boolean } = {}): void {
  const wasOpen = editorOpen;
  if (wasOpen && !opts.skipSaveDraft) saveActiveDraft();

  if (target) {
    editorTarget = target;
  } else if (screenMode === 'select') {
    editorTarget = activeSlot === 1 ? 'p1' : 'p2';
  }

  if (editorTarget === 'p1') activeSlot = 1;
  else if (editorTarget === 'p2') activeSlot = 2;

  editorOpen = true;
  sidebarEl.classList.remove('collapsed');
  updateSidebarChrome();
  syncStageSize();
  loadEditorForCurrentTarget({ resetScroll: true });

  if (screenMode === 'select') {
    resetPreviewOrbit();
    renderRosterUi();
    spawnPreviewStage();
  }
  if (opts.focusEditor) {
    editor.focus();
  }
}

function closeEditor(): void {
  if (!editorOpen) return;
  cancelLiveDebounce();
  saveActiveDraft();
  editorOpen = false;
  sidebarEl.classList.add('collapsed');
  updateSidebarChrome();
  syncStageSize();
  if (screenMode === 'select') {
    renderRosterUi();
    spawnPreviewStage();
  }
}

function switchEditorTarget(next: EditorTarget): void {
  if (editorTarget === next && editorOpen) return;
  cancelLiveDebounce();
  saveActiveDraft();
  editorTarget = next;
  if (next === 'p1') activeSlot = 1;
  else if (next === 'p2') activeSlot = 2;

  if (!editorOpen) {
    openEditor(next);
    return;
  }
  loadEditorForCurrentTarget({ resetScroll: true });
  if (screenMode === 'select') {
    resetPreviewOrbit();
    renderRosterUi();
    spawnPreviewStage();
  }
}

function handleEditorInput(code: string): void {
  if (editorTarget === 'repl') {
    replDraft = code;
    return;
  }
  if (editorTarget === 'world') {
    if (code === currentSavedWorldSource()) draftWorldSources.delete(selectedWorld.id);
    else draftWorldSources.set(selectedWorld.id, code);
    updateSidebarChrome();
    if (!livePreviewEnabled) {
      setEditorStatus('pending', 'Unsaved world edits — press ⌘↵ to apply');
      return;
    }
    setEditorStatus('pending', 'Typing… live world preview pending');
    cancelLiveDebounce();
    liveDebounceTimer = window.setTimeout(() => {
      liveDebounceTimer = null;
      evaluateCurrentBuffer(editor.getValue(), 'live');
    }, 280);
    return;
  }
  if (editorTarget === 'wild') {
    const wildEnt = activeWildEntity();
    if (!wildEnt) return;
    if (code === currentSavedWildSource(wildEnt)) wildDraftSources.delete(wildEnt.blueprintId);
    else wildDraftSources.set(wildEnt.blueprintId, code);
    updateSidebarChrome();
    if (!livePreviewEnabled) {
      setEditorStatus('pending', 'Unsaved wild edits — press ⌘↵ to apply');
      return;
    }
    setEditorStatus('pending', 'Typing… live creature mutation pending');
    cancelLiveDebounce();
    liveDebounceTimer = window.setTimeout(() => {
      liveDebounceTimer = null;
      evaluateCurrentBuffer(editor.getValue(), 'live');
    }, LIVE_DEBOUNCE_MS);
    return;
  }
  const entry = activeEditedEntry();
  if (!entry) return;

  if (code === currentSavedSource(entry)) {
    draftSources.delete(entry.id);
  } else {
    draftSources.set(entry.id, code);
  }
  updateSidebarChrome();

  if (!livePreviewEnabled) {
    setEditorStatus('pending', 'Unsaved edits — press ⌘↵ to apply');
    return;
  }

  setEditorStatus('pending', 'Typing… live preview pending');
  cancelLiveDebounce();
  liveDebounceTimer = window.setTimeout(() => {
    liveDebounceTimer = null;
    evaluateCurrentBuffer(editor.getValue(), 'live');
  }, LIVE_DEBOUNCE_MS);
}

function evaluateCurrentBuffer(source: string, mode: 'live' | 'manual'): void {
  const t0 = performance.now();

  if (editorTarget === 'repl') {
    const res = world.evalScript(source, 'console.scl');
    const ms = Math.max(1, Math.round(performance.now() - t0));
    if (!res.ok) {
      editor.setErrorLine(res.error.span?.line ?? null);
      const loc = res.error.span ? `Line ${res.error.span.line}:${res.error.span.col}` : res.error.phase;
      setEditorStatus('err', `Error (${loc})`, formatDiagnostic(res.error), res.error.span);
      return;
    }
    editor.setErrorLine(null);
    const updatedBeings = collectUpdatedBeingIds();
    for (const id of updatedBeings) {
      world.hotReloadBlueprint(id);
      dirtyPortraits.add(id);
    }
    const replEvents = world.drainEvents();
    for (const ev of replEvents) {
      if (ev.kind === 'scene-control') {
        if (ev.action === 'play' && ev.sceneId) {
          const preset = findScenePreset(ev.sceneId) ?? selectedScene;
          enterCutsceneMode(preset, { startTime: ev.startTime, autoplay: true });
        } else if (ev.action === 'stop') {
          exitCutsceneMode();
        }
      }
    }
    setEditorStatus(
      'ok',
      `Evaluated in ${ms}ms • ${res.fuelUsed.toLocaleString()} fuel`,
      `=> ${prStr(res.value)}`,
    );
    return;
  }

  if (editorTarget === 'scene') {
    const res = world.evalScript(source, `${selectedScene.id}.scl`);
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    if (!res.ok) {
      editor.setErrorLine(res.error.span?.line ?? null);
      const loc = res.error.span ? `Line ${res.error.span.line}:${res.error.span.col}` : res.error.phase;
      setEditorStatus(
        'err',
        `${loc} — keeping last valid cutscene`,
        formatDiagnostic(res.error),
        res.error.span,
      );
      return;
    }
    editor.setErrorLine(null);
    world.drainEvents();
    const def = defaultSceneSource();
    if (source === def) editedSceneSources.delete(selectedScene.id);
    else editedSceneSources.set(selectedScene.id, source);
    draftSceneSources.delete(selectedScene.id);
    renderer.invalidateCutsceneCache();
    const compiled = world.blueprints.scenes.get(selectedScene.id);
    if (compiled) {
      cutsceneTime = Math.min(cutsceneTime, compiled.duration);
      rebuildCutsceneRail(compiled);
      if (screenMode === 'cutscene') renderCurrentCutsceneFrame();
    }
    updateSidebarChrome();
    const verb = mode === 'live' ? 'Live' : 'Applied';
    setEditorStatus('ok', `${verb} • ${compiled?.shots.length ?? 0} shots (${elapsedMs}ms)`);
    return;
  }

  if (editorTarget === 'world') {
    if (screenMode === 'select') world.drainEvents();
    const res = world.evalScript(source, `${selectedWorld.id}.scl`);
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    if (!res.ok) {
      editor.setErrorLine(res.error.span?.line ?? null);
      const loc = res.error.span ? `Line ${res.error.span.line}:${res.error.span.col}` : res.error.phase;
      setEditorStatus(
        'err',
        `${loc} — keeping last valid world`,
        formatDiagnostic(res.error),
        res.error.span,
      );
      return;
    }
    editor.setErrorLine(null);
    world.drainEvents();
    const def = defaultWorldSource();
    if (source === def) editedWorldSources.delete(selectedWorld.id);
    else editedWorldSources.set(selectedWorld.id, source);
    draftWorldSources.delete(selectedWorld.id);
    updateSidebarChrome();
    const blocks = world.activeWorld?.blocks.length ?? 0;
    const cols = world.activeWorld?.colliders.length ?? 0;
    const verb = mode === 'live' ? 'Live' : 'Applied';
    setEditorStatus('ok', `${verb} • ${blocks} blocks, ${cols} solids • ${elapsedMs}ms`);
    return;
  }

  if (editorTarget === 'wild') {
    const wildEnt = activeWildEntity();
    if (!wildEnt) return;
    const res = world.evalScript(source, `${wildEnt.blueprintId}.scl`);
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    if (!res.ok) {
      editor.setErrorLine(res.error.span?.line ?? null);
      const loc = res.error.span ? `Line ${res.error.span.line}:${res.error.span.col}` : res.error.phase;
      setEditorStatus(
        'err',
        `${loc} — keeping last valid creature`,
        formatDiagnostic(res.error),
        res.error.span,
      );
      return;
    }
    editor.setErrorLine(null);
    const updatedBeings = collectUpdatedBeingIds();
    const def = baseWildSourceFor(wildEnt);
    if (source === def) wildEditedSources.delete(wildEnt.blueprintId);
    else wildEditedSources.set(wildEnt.blueprintId, source);
    wildDraftSources.delete(wildEnt.blueprintId);

    const reloadIds = new Set<string>(updatedBeings);
    reloadIds.add(wildEnt.blueprintId);
    for (const id of reloadIds) {
      world.hotReloadBlueprint(id);
      if (findAnyRosterEntry(id)) dirtyPortraits.add(id);
    }
    wildEnt.editedInWorld = true;
    wildEnt.creatureSource = source;
    const existingCustom = findAnyRosterEntry(wildEnt.blueprintId);
    if (existingCustom && isCustomFighter(existingCustom)) {
      editedSources.set(existingCustom.id, source);
      const col = extractPrimaryHexColor(source);
      if (col) liveColors.set(existingCustom.id, col);
      saveCustomRoster();
    }
    lastPartySig = '';
    lastInteractKey = '';
    updateSidebarChrome();
    const verb = mode === 'live' ? 'Live' : 'Applied';
    setEditorStatus('ok', `${verb} • mutated ${wildEnt.name} in ${elapsedMs}ms`);
    return;
  }

  const entry = activeEditedEntry();
  if (!entry) return;

  // Discard stale pending events in select mode so we accurately detect what this script defines
  if (screenMode === 'select') {
    world.drainEvents();
  }

  const res = world.evalScript(source, `${entry.id}.scl`);
  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

  if (!res.ok) {
    editor.setErrorLine(res.error.span?.line ?? null);
    const loc = res.error.span ? `Line ${res.error.span.line}:${res.error.span.col}` : res.error.phase;
    setEditorStatus(
      'err',
      `${loc} — keeping last valid preview`,
      formatDiagnostic(res.error),
      res.error.span,
    );
    return;
  }

  editor.setErrorLine(null);
  const updatedBeings = collectUpdatedBeingIds();

  // For user-created custom fighters, seamlessly adopt a new `(defbeing :being/...)` ID
  // if the user pastes an LLM-generated script with its own custom keyword!
  let targetEntry = entry;
  let adoptedId: string | null = null;
  if (isCustomFighter(entry) && !updatedBeings.includes(entry.id) && updatedBeings.length > 0) {
    const candidate = updatedBeings.find((id) => !findAnyRosterEntry(id));
    if (candidate) {
      const oldId = entry.id;
      const idx = customEntries.findIndex((e) => e.id === oldId);
      const renamed: RosterEntry = {
        ...entry,
        id: candidate,
        name: world.blueprints.beings.get(candidate)?.name ?? entry.name,
        source: entry.source.replace(`(defbeing :${oldId}`, `(defbeing :${candidate}`),
      };
      if (idx >= 0) customEntries[idx] = renamed;
      customIdSet.delete(oldId);
      customIdSet.add(candidate);
      editedSources.delete(oldId);
      draftSources.delete(oldId);
      liveColors.delete(oldId);
      portraitUrls.delete(oldId);
      dirtyPortraits.delete(oldId);
      world.blueprints.beings.delete(oldId);
      if (p1Entry.id === oldId) p1Entry = renamed;
      if (p2Entry.id === oldId) p2Entry = renamed;
      if (hoveredEntry?.id === oldId) hoveredEntry = renamed;
      targetEntry = renamed;
      adoptedId = candidate;
    }
  }

  const def = defaultFighterSource(targetEntry);
  if (source === def) {
    editedSources.delete(targetEntry.id);
    liveColors.delete(targetEntry.id);
  } else {
    editedSources.set(targetEntry.id, source);
    const extracted = extractPrimaryHexColor(source);
    if (extracted) liveColors.set(targetEntry.id, extracted);
    else liveColors.delete(targetEntry.id);
  }
  draftSources.delete(targetEntry.id);
  if (isCustomFighter(targetEntry)) saveCustomRoster();

  // Hot-reload target fighter (plus any additional beings defined in the script)
  const reloadIds = new Set<string>(updatedBeings);
  reloadIds.add(targetEntry.id);
  for (const id of reloadIds) {
    world.hotReloadBlueprint(id);
    if (findAnyRosterEntry(id)) dirtyPortraits.add(id);
  }

  if (screenMode === 'select') {
    if (adoptedId) spawnPreviewStage();
    else world.stepIdlePreview();
    renderRosterUi();
  } else {
    syncFightHeaderMeta();
  }
  updateSidebarChrome();

  if (adoptedId) {
    const verb = mode === 'live' ? 'Live' : 'Applied';
    setEditorStatus('ok', `${verb} • adopted :${adoptedId} • ${elapsedMs}ms`);
    return;
  }

  if (!updatedBeings.includes(targetEntry.id)) {
    const others = updatedBeings.length > 0 ? ` (updated ${updatedBeings.map((i) => `:${i}`).join(', ')})` : '';
    setEditorStatus(
      'warn',
      `Evaluated (${elapsedMs}ms) — expected (defbeing :${targetEntry.id})`,
      `Note: script ran cleanly${others}, but did not redefine :${targetEntry.id}.`,
    );
    return;
  }

  const verb = mode === 'live' ? 'Live' : 'Applied';
  setEditorStatus('ok', `${verb} • ${elapsedMs}ms • ${res.fuelUsed.toLocaleString()} fuel`);
}

function collectUpdatedBeingIds(): string[] {
  const out: string[] = [];
  const events = world.drainEvents();
  for (const ev of events) {
    if (ev.kind === 'blueprint-updated' && ev.blueprintKind === 'being') {
      out.push(ev.id);
    }
  }
  return out;
}

function resetCurrentFighter(): void {
  if (editorTarget === 'scene') {
    cancelLiveDebounce();
    const def = defaultSceneSource();
    editedSceneSources.delete(selectedScene.id);
    draftSceneSources.delete(selectedScene.id);
    world.evalScript(def, `${selectedScene.id}.scl`);
    world.drainEvents();
    renderer.invalidateCutsceneCache();
    const compiled = world.blueprints.scenes.get(selectedScene.id);
    if (compiled) {
      rebuildCutsceneRail(compiled);
      if (screenMode === 'cutscene') renderCurrentCutsceneFrame();
    }
    editor.setErrorLine(null);
    editor.setValue(def, { resetScroll: false });
    updateSidebarChrome();
    setEditorStatus('ok', `Restored default ${selectedScene.name}`);
    return;
  }
  if (editorTarget === 'world') {
    cancelLiveDebounce();
    const def = defaultWorldSource();
    editedWorldSources.delete(selectedWorld.id);
    draftWorldSources.delete(selectedWorld.id);
    world.evalScript(def, `${selectedWorld.id}.scl`);
    world.setActiveWorld(selectedWorld.id);
    world.drainEvents();
    editor.setErrorLine(null);
    editor.setValue(def, { resetScroll: false });
    updateSidebarChrome();
    setEditorStatus('ok', `Restored default ${selectedWorld.name}`);
    return;
  }
  if (editorTarget === 'wild') {
    const wildEnt = activeWildEntity();
    if (!wildEnt) return;
    cancelLiveDebounce();
    const def = baseWildSourceFor(wildEnt);
    wildEditedSources.delete(wildEnt.blueprintId);
    wildDraftSources.delete(wildEnt.blueprintId);
    const res = world.evalScript(def, `${wildEnt.blueprintId}.scl`);
    world.drainEvents();
    if (res.ok) {
      world.hotReloadBlueprint(wildEnt.blueprintId);
      if (findAnyRosterEntry(wildEnt.blueprintId)) dirtyPortraits.add(wildEnt.blueprintId);
    }
    wildEnt.creatureSource = def;
    editor.setErrorLine(null);
    editor.setValue(def, { resetScroll: false });
    lastPartySig = '';
    lastInteractKey = '';
    updateSidebarChrome();
    setEditorStatus('ok', `Restored original ${wildEnt.name}`);
    return;
  }
  const entry = activeEditedEntry();
  if (!entry) return;
  cancelLiveDebounce();
  const def = defaultFighterSource(entry);
  editedSources.delete(entry.id);
  draftSources.delete(entry.id);
  liveColors.delete(entry.id);

  const res = world.evalScript(def, `${entry.id}.scl`);
  world.drainEvents();
  if (res.ok) {
    world.hotReloadBlueprint(entry.id);
    dirtyPortraits.add(entry.id);
  }
  if (isCustomFighter(entry)) saveCustomRoster();
  editor.setErrorLine(null);
  editor.setValue(def, { resetScroll: false });
  if (screenMode === 'select') {
    world.stepIdlePreview();
    resetPreviewOrbit();
    renderRosterUi();
  } else {
    syncFightHeaderMeta();
  }
  updateSidebarChrome();
  setEditorStatus('ok', `Restored default ${entry.name}`);
}

function resetPreviewOrbit(): void {
  if (isWorldOverview()) {
    renderer.worldOrbitYaw = 0.44;
    renderer.worldOrbitPitch = 0.56;
    renderer.worldOrbitDist = 38.0;
    return;
  }
  renderer.previewOrbitYaw = 0.0;
  renderer.previewOrbitPitch = 0.19;
  const entry = activeEditedEntry();
  const bp = entry ? world.blueprints.beings.get(entry.id) : undefined;
  renderer.previewOrbitDist = bp ? renderer.recommendedPreviewDist(bp) : 6.2;
}

// ── Character Select UI ──────────────────────────────────────────────────

function renderSlotCard(el: HTMLElement, slot: 1 | 2, entry: RosterEntry, isPreviewing: boolean): void {
  const isP1 = slot === 1;
  const isActive = activeSlot === slot;
  const isEditingThis = editorOpen && ((isP1 && editorTarget === 'p1') || (!isP1 && editorTarget === 'p2'));
  const view = getLiveEntryView(entry);

  el.className =
    'slot-card' +
    (!isP1 ? ' p2-layout' : '') +
    (isActive ? (isP1 ? ' active-p1' : ' active-p2') : '');

  const count = gamepads.connectedCount;
  const slotPadOwner =
    resolveSelectSlotForPad(0, count, arenaMode) === slot ||
    resolveSelectSlotForPad(1, count, arenaMode) === slot;
  const isReady = isP1 ? p1Ready : p2Ready;
  const cornerTag = isP1
    ? (arenaMode === 'ai-ai' ? 'AI 1' : '1P')
    : (arenaMode === 'ai-ai' ? 'AI 2' : arenaMode === '1p-2p' ? '2P' : 'CPU');
  const pickHint = isReady
    ? `<span class="slot-pick-hint ready ${isP1 ? 'p1' : 'p2'}">✓ Ready</span>`
    : slotPadOwner
      ? `<span class="slot-pick-hint ${isP1 ? 'p1' : 'p2'}">🎮 ${isPreviewing ? 'Previewing' : 'Picking…'}</span>`
      : isActive
        ? `<span class="slot-pick-hint ${isP1 ? 'p1' : 'p2'}">${isPreviewing ? 'Previewing' : 'Selecting…'}</span>`
        : `<span class="slot-pick-hint idle">Click to Pick</span>`;

  const hpPct = Math.max(4, Math.min(100, Math.round((view.stats.hp / 340) * 100)));
  const spdPct = Math.max(4, Math.min(100, Math.round((view.stats.speed / 6.5) * 100)));
  const pwrPct = Math.max(4, Math.min(100, Math.round((view.stats.power / 10) * 100)));
  const url = portraitUrls.get(entry.id);

  el.innerHTML = `
    <div class="slot-portrait-wrap" style="background:${view.color}33">
      ${url ? `<img src="${url}" alt="${escapeHtml(view.name)}" class="${!isP1 ? 'flipped' : ''}">` : ''}
      <span class="slot-portrait-corner ${isP1 ? 'p1' : 'p2'}">${cornerTag}</span>
    </div>
    <div class="slot-info">
      <div class="slot-head">
        <span class="slot-title-wrap">
          <span class="slot-name">${escapeHtml(view.name)}</span>
          ${view.modified ? '<span class="mod-pill">MOD</span>' : ''}
        </span>
        <span class="slot-head-actions">
          <button type="button" class="slot-edit-btn${isEditingThis ? ' editing' : ''}" data-edit-slot="${slot}" title="Live-edit ${escapeHtml(view.name)} SCL code"><span class="cg">&lt;/&gt;</span>Code</button>
          ${pickHint}
        </span>
      </div>
      <div class="slot-role">${escapeHtml(view.role)} • ${escapeHtml(view.gait)} gait</div>
      <div class="slot-stats">
        <div>HP ${view.stats.hp}<div class="mini-bar"><div style="width:${hpPct}%;background:#22c55e"></div></div></div>
        <div>SPD ${view.stats.speed}<div class="mini-bar"><div style="width:${spdPct}%;background:#3b82f6"></div></div></div>
        <div>PWR ${view.stats.power}/10<div class="mini-bar"><div style="width:${pwrPct}%;background:#f97316"></div></div></div>
      </div>
      <div class="slot-moves">
        <strong>LMB:</strong> ${escapeHtml(view.moves.primary)} &nbsp;•&nbsp;
        <strong>RMB:</strong> ${escapeHtml(view.moves.secondary)} &nbsp;•&nbsp;
        <strong>Shift:</strong> ${escapeHtml(view.moves.dash)}
      </div>
    </div>
  `;

  const editBtn = el.querySelector<HTMLButtonElement>('[data-edit-slot]');
  editBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const target: EditorTarget = isP1 ? 'p1' : 'p2';
    if (editorOpen && editorTarget === target) {
      closeEditor();
    } else {
      openEditor(target, { focusEditor: true });
    }
  });
}

function updateSlotCards(): void {
  const showP1 = hoveredEntry && activeSlot === 1 ? hoveredEntry : p1Entry;
  const showP2 = hoveredEntry && activeSlot === 2 ? hoveredEntry : p2Entry;
  renderSlotCard(slotP1El, 1, showP1, Boolean(hoveredEntry && activeSlot === 1 && hoveredEntry.id !== p1Entry.id));
  renderSlotCard(slotP2El, 2, showP2, Boolean(hoveredEntry && activeSlot === 2 && hoveredEntry.id !== p2Entry.id));
}

function renderRosterUi(): void {
  updateSlotCards();
  mode1pBtn.className = 'mode-btn' + (arenaMode === '1p-ai' ? ' active' : '');
  mode2pBtn.className = 'mode-btn' + (arenaMode === '1p-2p' ? ' active pvp' : '');
  modeAiBtn.className = 'mode-btn' + (arenaMode === 'ai-ai' ? ' active' : '');

  rosterGridEl.innerHTML = '';
  for (const entry of allRoster()) {
    const view = getLiveEntryView(entry);
    const isP1 = entry.id === p1Entry.id;
    const isP2 = entry.id === p2Entry.id;
    const custom = isCustomFighter(entry);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'roster-tile' +
      (isP1 && isP2 ? ' sel-both' : isP1 ? ' sel-p1' : isP2 ? ' sel-p2' : '');
    btn.dataset.beingId = entry.id;
    btn.style.background = `${view.color}33`;

    const url = portraitUrls.get(entry.id);
    const p1Tag = isP1 ? `<span class="rt-badge p1">${arenaMode === 'ai-ai' ? 'AI1' : '1P'}</span>` : '';
    const p2Tag = isP2
      ? `<span class="rt-badge p2">${arenaMode === 'ai-ai' ? 'AI2' : arenaMode === '1p-2p' ? '2P' : 'CPU'}</span>`
      : '';
    const modTag = custom
      ? '<span class="rt-mod-dot custom">NEW</span>'
      : view.modified
        ? '<span class="rt-mod-dot">MOD</span>'
        : '';
    const delBtn = custom
      ? `<span class="rt-del-btn" role="button" tabindex="0" title="Remove ${escapeHtml(view.name)}" aria-label="Remove ${escapeHtml(view.name)}">×</span>`
      : '';

    btn.innerHTML = `
      ${url ? `<img class="rt-img" src="${url}" alt="${escapeHtml(view.name)}">` : ''}
      <div class="rt-badges">${p1Tag}${p2Tag}</div>
      ${delBtn}
      ${modTag}
      <div class="rt-namebar">${escapeHtml(view.name)}</div>
      <div class="rt-accent-bar" style="background:${view.color}"></div>
    `;
    btn.title = `${view.name} (${view.role}) — ${view.blurb}`;

    if (custom) {
      const delEl = btn.querySelector('.rt-del-btn') as HTMLElement | null;
      delEl?.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteCustomFighter(entry);
      });
      delEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          deleteCustomFighter(entry);
        }
      });
    }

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
      if (editorOpen && (editorTarget === 'p1' || editorTarget === 'p2')) {
        // When editor is open, assign directly to the slot being edited and load its code!
        saveActiveDraft();
        if (editorTarget === 'p1') p1Entry = entry;
        else p2Entry = entry;
        activeSlot = editorTarget === 'p1' ? 1 : 2;
        resetPreviewOrbit();
        loadEditorForCurrentTarget({ resetScroll: true });
      } else if (activeSlot === 1) {
        p1Entry = entry;
        p1Ready = false;
        // When a gamepad owns 2P in 1P vs 2P, keep mouse left-clicks on 1P so each player picks their own fighter
        if (!(gamepads.connectedCount === 1 && arenaMode === '1p-2p')) {
          activeSlot = 2;
        }
      } else {
        p2Entry = entry;
        p2Ready = false;
      }
      renderRosterUi();
      spawnPreviewStage();
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      audio.unlock();
      hoveredEntry = null;
      if (editorOpen && editorTarget === 'p2') {
        saveActiveDraft();
      }
      p2Entry = entry;
      activeSlot = 2;
      if (editorOpen && editorTarget === 'p2') {
        resetPreviewOrbit();
        loadEditorForCurrentTarget({ resetScroll: true });
      }
      renderRosterUi();
      spawnPreviewStage();
    });
    rosterGridEl.appendChild(btn);
  }

  // Symmetrical 18th slot shortcut tile to create a new custom SCL fighter
  const addTile = document.createElement('button');
  addTile.type = 'button';
  addTile.className = 'roster-add-tile';
  addTile.title = 'Add a brand-new custom SCL fighter';
  addTile.innerHTML = `<span class="add-plus">+</span><span>New</span>`;
  addTile.addEventListener('click', () => createNewCustomFighter());
  rosterGridEl.appendChild(addTile);
}

function spawnPreviewStage(): void {
  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  world.player2Id = null;
  world.drainEvents();
  renderer.clearVfx();
  renderer.previewMode = true;

  const sp = world.activeWorld?.spawns;
  if (isSoloPreview()) {
    // Clean unobstructed 360° turntable for the fighter being edited on the sunlit market plaza!
    const entry = editorTarget === 'p2' ? p2Entry : p1Entry;
    const soloSp = sp?.previewSolo ?? { at: [0, 0, 0] as const, yawDeg: 22 };
    const f = world.spawnBeing(entry.id, {
      at: soloSp.at,
      yawDeg: soloSp.yawDeg,
      faction: editorTarget === 'p2' ? 'enemy' : 'player',
      tag: 'preview',
    });
    fighter1Id = editorTarget === 'p1' ? f.id : null;
    fighter2Id = editorTarget === 'p2' ? f.id : null;
    renderer.previewFocusEntityId = f.id;
  } else {
    // Position both selected fighters side-by-side in a heroic 3/4 face-off in front of the Corner Market!
    const sp1 = sp?.preview1 ?? { at: [-2.45, 0, 0.35] as const, yawDeg: 30 };
    const sp2 = sp?.preview2 ?? { at: [2.45, 0, 0.35] as const, yawDeg: -30 };
    const f1 = world.spawnBeing(p1Entry.id, {
      at: sp1.at,
      yawDeg: sp1.yawDeg,
      faction: 'player',
      tag: 'preview',
    });
    const f2 = world.spawnBeing(p2Entry.id, {
      at: sp2.at,
      yawDeg: sp2.yawDeg,
      faction: 'enemy',
      tag: 'preview',
    });
    fighter1Id = f1.id;
    fighter2Id = f2.id;
    renderer.previewFocusEntityId = null;
  }

  world.stepIdlePreview();
  renderer.snapCamera(world);
  renderer.syncAndRender(world, [], SIM_DT);
}

function renderHeroPicker(): void {
  const coop = isCoopActive();
  if (!coop) heroPickerSlot = 1;
  hpSlotSwitchEl.hidden = !coop;
  hpSlot1Btn.className = 'hp-slot-btn p1' + (heroPickerSlot === 1 ? ' active' : '');
  hpSlot2Btn.className = 'hp-slot-btn p2' + (heroPickerSlot === 2 ? ' active' : '');
  const activeEntry = heroPickerSlot === 2 ? p2Entry : p1Entry;

  heroPickerGridEl.innerHTML = '';
  for (const entry of allRoster()) {
    const view = getLiveEntryView(entry);
    const url = capturePortrait(entry);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hp-card' + (entry.id === activeEntry.id ? ' active' : '');
    btn.style.background = `${view.color}33`;
    btn.title = `${view.name} (${view.role})`;
    btn.innerHTML = `
      ${url ? `<img src="${url}" alt="${escapeHtml(view.name)}">` : ''}
      <span>${escapeHtml(view.name)}</span>
    `;
    btn.addEventListener('click', () => {
      swapExploreHero(entry, heroPickerSlot);
      if (!coop) toggleHeroPicker(false);
      else renderHeroPicker();
    });
    heroPickerGridEl.appendChild(btn);
  }
}

function toggleHeroPicker(open?: boolean): void {
  const next = open ?? !heroPickerOpen;
  heroPickerOpen = next && screenMode === 'explore';
  heroPickerEl.hidden = !heroPickerOpen;
  heroPickBtn.classList.toggle('active', heroPickerOpen);
  if (heroPickerOpen) {
    renderHeroPicker();
  }
}

function swapExploreHero(entry: RosterEntry, slot: 1 | 2 = 1): void {
  if (screenMode !== 'explore') {
    if (slot === 2) p2Entry = entry;
    else p1Entry = entry;
    return;
  }
  audio.unlock();
  const edKey: EditorTarget = slot === 2 ? 'p2' : 'p1';
  if (editorOpen && editorTarget === edKey) saveActiveDraft();
  const prev = world.getPlayer(slot);
  const p1 = world.getPlayer(1);
  const fallbackX = slot === 2 && p1 ? p1.x + 2.2 : 0;
  const fallbackZ = slot === 2 && p1 ? p1.z + 0.5 : 2.0;
  const at: readonly [number, number, number] = prev
    ? [prev.x, prev.y, prev.z]
    : [fallbackX, sampleTerrainHeight(worldSeed, fallbackX, fallbackZ), fallbackZ];
  const yawDeg = prev ? (prev.yaw * 180) / Math.PI : 180;
  const hpRatio = prev && prev.alive ? Math.max(0.25, prev.hp / Math.max(1, prev.maxHp)) : 1;
  if (prev) world.entities.delete(prev.id);

  if (slot === 2) p2Entry = entry;
  else p1Entry = entry;
  const next = world.spawnBeing(entry.id, {
    at,
    yawDeg,
    playerSlot: slot,
    faction: 'player',
    tag: slot === 2 ? 'player-2' : 'player',
  });
  next.hp = Math.min(next.maxHp, Math.max(1, Math.round(next.maxHp * hpRatio)));
  if (slot === 2) fighter2Id = next.id;
  else fighter1Id = next.id;
  exploreFallen = false;
  victoryBannerEl.hidden = true;

  if (dirtyPortraits.has(entry.id)) {
    capturePortrait(entry, true);
    dirtyPortraits.delete(entry.id);
  } else {
    capturePortrait(entry);
  }
  syncFightHeaderMeta();
  if (editorOpen && editorTarget === edKey) {
    loadEditorForCurrentTarget({ resetScroll: true });
  } else {
    updateSidebarChrome();
  }
  const tag = isCoopActive() ? `${slot}P ` : '';
  showToast(`Switched ${tag}explorer to ${getLiveEntryView(entry).name}!`, 2200);
}

/** Spawns or removes Player 2 seamlessly in Explore mode based on connected gamepad count (2+ = co-op). */
function syncExploreCoopPresence(announce = true): void {
  if (screenMode !== 'explore' || !openWorld) return;
  const wantCoop = gamepads.connectedCount >= 2;
  const existingP2 = world.getPlayer(2);

  if (wantCoop && !existingP2) {
    const p1 = world.getPlayer(1);
    const px = p1 ? p1.x + 2.3 : 2.3;
    const pz = p1 ? p1.z + 0.4 : 2.4;
    const py = sampleTerrainHeight(worldSeed, px, pz);
    if (dirtyPortraits.has(p2Entry.id)) {
      capturePortrait(p2Entry, true);
      dirtyPortraits.delete(p2Entry.id);
    } else {
      capturePortrait(p2Entry);
    }
    const p2 = world.spawnBeing(p2Entry.id, {
      at: [px, py, pz],
      yawDeg: p1 ? (p1.yaw * 180) / Math.PI : 180,
      playerSlot: 2,
      faction: 'player',
      tag: 'player-2',
    });
    p2.speech = { text: 'READY TO EXPLORE!', timer: 2.3 };
    fighter2Id = p2.id;
    exploreFallen = false;
    victoryBannerEl.hidden = true;
    syncFightHeaderMeta();
    updateSidebarChrome();
    if (heroPickerOpen) renderHeroPicker();
    if (announce) {
      showToast(`🎮 Controller 2 joined as ${getLiveEntryView(p2Entry).name} (2P)!`, 3400);
    }
  } else if (!wantCoop && existingP2) {
    world.entities.delete(existingP2.id);
    world.clearInputBuffer(existingP2.id);
    world.player2Id = null;
    fighter2Id = null;
    currentNearbyP2 = null;
    lastInteractKeyP2 = '';
    interactPromptP2El.hidden = true;
    interactPromptP2El.innerHTML = '';
    if (editorOpen && editorTarget === 'p2') {
      editorTarget = 'p1';
      loadEditorForCurrentTarget({ resetScroll: true });
    }
    syncFightHeaderMeta();
    updateSidebarChrome();
    if (heroPickerOpen) renderHeroPicker();
    if (announce) {
      showToast('🎮 Controller 2 disconnected — back to 1P!', 2800);
    }
  }
}

function handleGamepadConnectionChange(count: number, prev: number): void {
  updateGamepadBadges();

  if (prev < 2 && count >= 2) {
    if (screenMode === 'explore') {
      syncExploreCoopPresence(true);
    } else if (screenMode === 'select') {
      arenaMode = '1p-2p';
      p1Ready = false;
      p2Ready = false;
      renderRosterUi();
      updateSidebarChrome();
      showToast('🎮 2 controllers ready — switched to 1P vs 2P!', 3000);
    } else if (screenMode === 'fight') {
      const f2 = fighter2Id !== null ? world.entities.get(fighter2Id) : null;
      if (arenaMode === '1p-ai' && f2) {
        arenaMode = '1p-2p';
        world.player2Id = f2.id;
        syncFightHeaderMeta();
        updateSidebarChrome();
        showToast(`🎮 Controller 2 took over ${f2.name}!`, 3000);
      } else {
        syncFightHeaderMeta();
      }
    }
  } else if (prev >= 2 && count < 2) {
    if (screenMode === 'explore') {
      syncExploreCoopPresence(true);
    } else if (screenMode === 'select') {
      p1Ready = false;
      p2Ready = false;
      if (arenaMode === '1p-2p') {
        arenaMode = '1p-ai';
        showToast(
          count === 1
            ? '🎮 Controller 2 disconnected — switched to 1P vs AI'
            : '🎮 Controllers disconnected — switched to 1P vs AI',
          2800,
        );
      }
      renderRosterUi();
      updateSidebarChrome();
    } else if (screenMode === 'fight') {
      if (arenaMode === '1p-2p') {
        arenaMode = '1p-ai';
        const f2 = world.getPlayer(2);
        if (f2) world.clearInputBuffer(f2.id);
        world.player2Id = null;
        syncFightHeaderMeta();
        updateSidebarChrome();
        showToast(
          `🎮 Controller 2 disconnected — AI took over ${f2?.name ?? '2P'}`,
          2800,
        );
      } else {
        syncFightHeaderMeta();
      }
    }
  } else if (prev === 0 && count === 1) {
    if (screenMode === 'select') {
      p1Ready = false;
      p2Ready = false;
      renderRosterUi();
    } else if (isPlayableMode()) {
      syncFightHeaderMeta();
    }
    showToast('🎮 Controller 1 connected! (L-Stick Move · A Jump · X/B/RB/Y Moves)', 3200);
  } else if (prev === 1 && count === 0) {
    if (screenMode === 'select') {
      p1Ready = false;
      p2Ready = false;
      renderRosterUi();
    } else if (isPlayableMode()) {
      syncFightHeaderMeta();
    }
    showToast('🎮 Controller disconnected — keyboard & mouse active', 2600);
  }
  resetAbilityHudCaches();
  lastInteractKey = '';
  lastInteractKeyP2 = '';
}

function stepRosterEntryByOffset(current: RosterEntry, delta: number): RosterEntry {
  const pool = allRoster();
  if (pool.length === 0) return current;
  const idx = Math.max(0, pool.findIndex((e) => e.id === current.id));
  const nextIdx = (idx + delta + pool.length * 4) % pool.length;
  return pool[nextIdx];
}

function handleSelectMenuEvents(events: readonly GamepadMenuEvent[]): void {
  if (events.length === 0 || isTyping()) return;
  const cols = window.innerWidth <= 980 ? 4 : 11;
  const count = gamepads.connectedCount;
  let dirtyRoster = false;
  let selectionChanged = false;

  for (const ev of events) {
    if (ev.kind === 'start') {
      startMatch();
      return;
    }
    // Each connected gamepad strictly controls ONLY its own human fighter slot
    const targetSlot = resolveSelectSlotForPad(ev.slot, count, arenaMode);
    if (targetSlot === null) continue;

    if (ev.kind === 'confirm') {
      if (arenaMode === '1p-ai') {
        startMatch();
        return;
      }
      // In 1P vs 2P, pressing A toggles ready on your own slot; start once both pad players lock in
      if (targetSlot === 1) p1Ready = !p1Ready;
      else p2Ready = !p2Ready;
      dirtyRoster = true;
      if (count >= 2 && p1Ready && p2Ready) {
        startMatch();
        return;
      }
      continue;
    }
    if (ev.kind === 'back') {
      if (targetSlot === 1 && p1Ready) {
        p1Ready = false;
        dirtyRoster = true;
      } else if (targetSlot === 2 && p2Ready) {
        p2Ready = false;
        dirtyRoster = true;
      }
      continue;
    }

    // Keep locked-in player's selection safe until they press B/A to unlock
    if ((targetSlot === 1 && p1Ready) || (targetSlot === 2 && p2Ready)) {
      continue;
    }

    const delta =
      ev.kind === 'left'
        ? -1
        : ev.kind === 'right'
          ? 1
          : ev.kind === 'up'
            ? -cols
            : ev.kind === 'down'
              ? cols
              : 0;
    if (delta !== 0) {
      hoveredEntry = null;
      if (targetSlot === 1) p1Entry = stepRosterEntryByOffset(p1Entry, delta);
      else p2Entry = stepRosterEntryByOffset(p2Entry, delta);
      dirtyRoster = true;
      selectionChanged = true;
    }
  }
  if (dirtyRoster) {
    if (selectionChanged && editorOpen && (editorTarget === 'p1' || editorTarget === 'p2')) {
      resetPreviewOrbit();
      loadEditorForCurrentTarget({ resetScroll: true });
    }
    renderRosterUi();
    if (selectionChanged) {
      spawnPreviewStage();
    }
  }
}

function leaveExploreMode(): void {
  if (openWorld) {
    openWorld.detach(world);
    openWorld = null;
  }
  renderer.clearOpenWorldVisuals();
  exposeWindowGlobals();

  if (!world.setActiveWorld(selectedWorld.id)) {
    world.evalScript(currentSavedWorldSource(selectedWorld), `${selectedWorld.id}.scl`);
    world.setActiveWorld(selectedWorld.id);
  }
  world.drainEvents();

  exploreRadarEl.hidden = true;
  p2CoopCardEl.hidden = true;
  partyListEl.hidden = true;
  partyListEl.innerHTML = '';
  interactPromptEl.hidden = true;
  interactPromptEl.innerHTML = '';
  interactPromptP2El.hidden = true;
  interactPromptP2El.innerHTML = '';
  heroPickerEl.hidden = true;
  heroPickBtn.hidden = true;
  heroPickBtn.classList.remove('active');
  newSeedBtn.hidden = true;
  discoveryToastEl.hidden = true;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }

  exploreModeBtn.hidden = false;
  rematchBtn.hidden = false;
  p2HudCardEl.hidden = false;
  rosterBtn.textContent = 'Roster';
  victoryRematchBtn.textContent = 'Rematch';
  victoryRosterBtn.textContent = 'Change Fighters';

  inspectedWildEntityId = null;
  currentNearby = null;
  currentNearbyP2 = null;
  lastInteractKey = '';
  lastInteractKeyP2 = '';
  lastPartySig = '';
  exploreFallen = false;
  heroPickerOpen = false;
  world.player2Id = null;
  if (editorTarget === 'wild') {
    editorTarget = 'p1';
  }
}

function startExplore(newSeed?: number, opts: { announceSeed?: boolean } = {}): void {
  leaveCutsceneMode();
  if (newSeed !== undefined) {
    worldSeed = newSeed | 0;
  }
  if (editorOpen) saveActiveDraft();
  clearQueuedInputs();
  if (document.activeElement instanceof HTMLElement && !editor.hasFocus()) {
    document.activeElement.blur();
  }
  if (openWorld) {
    openWorld.detach(world);
    openWorld = null;
  }
  renderer.clearOpenWorldVisuals();

  screenMode = 'explore';
  matchEnded = false;
  exploreFallen = false;
  heroPickerOpen = false;
  hoveredEntry = null;
  inspectedWildEntityId = null;
  currentNearby = null;
  currentNearbyP2 = null;
  lastInteractKey = '';
  lastInteractKeyP2 = '';
  lastPartySig = '';

  selectTopEl.hidden = true;
  previewOrbitHintEl.hidden = true;
  vsBadgeEl.hidden = true;
  selectDeckEl.hidden = true;
  victoryBannerEl.hidden = true;
  heroPickerEl.hidden = true;
  heroPickBtn.classList.remove('active');
  interactPromptEl.hidden = true;
  interactPromptEl.innerHTML = '';
  interactPromptP2El.hidden = true;
  interactPromptP2El.innerHTML = '';
  overlayEl.innerHTML = '';

  hudTopEl.hidden = false;
  hudBottomEl.hidden = false;
  exploreModeBtn.hidden = true;
  rosterBtn.textContent = 'Arena';
  heroPickBtn.hidden = false;
  newSeedBtn.hidden = false;
  rematchBtn.hidden = true;
  p2HudCardEl.hidden = true;
  p1MiniCdsEl.hidden = true;
  exploreRadarEl.hidden = false;
  partyListEl.hidden = false;
  partyListEl.innerHTML = '';
  victoryRematchBtn.textContent = 'Respawn at Camp';
  victoryRosterBtn.textContent = 'Arena Mode';

  if (dirtyPortraits.has(p1Entry.id)) {
    capturePortrait(p1Entry, true);
    dirtyPortraits.delete(p1Entry.id);
  }
  const p1Url = capturePortrait(p1Entry);
  if (p1Url) p1HudAvatarEl.src = p1Url;

  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  world.player2Id = null;
  world.hitstopTicks = 0;
  world.drainEvents();
  renderer.clearVfx();

  openWorld = new OpenWorldManager(worldSeed);
  openWorld.attach(world);
  exposeWindowGlobals();

  const startY = sampleTerrainHeight(worldSeed, 0, 2.0);
  const player = world.spawnBeing(p1Entry.id, {
    at: [0, startY, 2.0],
    yawDeg: 180,
    playerSlot: 1,
    faction: 'player',
    tag: 'player',
  });
  fighter1Id = player.id;
  fighter2Id = null;

  // If 2+ gamepads are already attached, automatically spawn Player 2 alongside Player 1!
  if (gamepads.connectedCount >= 2) {
    syncExploreCoopPresence(false);
  }

  // Populate initial 5x5 wilderness & starter crossroads encounters synchronously for crisp frame 1
  openWorld.update(world, player.x, player.z, {
    maxSpawns: 12,
    rosterSourceLookup,
  });
  renderer.syncOpenWorld(openWorld, 25);

  renderer.previewMode = false;
  renderer.worldOverviewMode = false;
  renderer.previewFocusEntityId = null;
  renderer.cameraYaw = 0.22;
  renderer.cameraPitch = 0.50;
  renderer.cameraDist = 16.5;
  renderer.snapCameraToPlayer(world);

  if (editorTarget === 'world' || editorTarget === 'wild' || (editorTarget === 'p2' && !isCoopActive())) {
    editorTarget = 'p1';
  }
  syncFightHeaderMeta();
  updateSidebarChrome();
  updateGamepadBadges();
  if (editorOpen) {
    loadEditorForCurrentTarget({ resetScroll: false });
  }
  if (opts.announceSeed) {
    showToast(`🌲 New wilderness seed #${worldSeed >>> 0}`, 2800);
  }
}

function triggerExploreInteract(target?: NearbyInteraction | null, slot: 1 | 2 = 1): void {
  if (screenMode !== 'explore' || !openWorld) return;
  const actor = world.getPlayer(slot);
  if (!actor || !actor.alive) return;
  const fallback = slot === 2 ? currentNearbyP2 : currentNearby;
  const t = target ?? fallback ?? openWorld.findNearestInteractable(world, 5.6, actor);
  if (!t) return;
  audio.unlock();
  const msg = openWorld.interact(world, t, actor);
  if (msg) {
    showToast(msg, 3400);
    const padSlot = getPadSlotForPlayer(slot);
    if (padSlot !== null) gamepads.rumble(padSlot, 0.15, 0.25, 80);
  }
  lastInteractKey = '';
  lastInteractKeyP2 = '';
  lastPartySig = '';
}

function defaultSceneSource(preset: ScenePreset = selectedScene): string {
  return preset.sceneSource.trimStart();
}

function currentSavedSceneSource(preset: ScenePreset = selectedScene): string {
  return editedSceneSources.get(preset.id) ?? defaultSceneSource(preset);
}

function hasAnySceneChange(preset: ScenePreset = selectedScene): boolean {
  const def = defaultSceneSource(preset);
  const draft = draftSceneSources.get(preset.id);
  return editedSceneSources.has(preset.id) || (draft !== undefined && draft !== def);
}

function formatSceneTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped - m * 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function ensureScenePresetLoaded(preset: ScenePreset): CompiledScene | null {
  if (!cutsceneLoadedIds.has(preset.id)) {
    const prevWorld = world.activeWorld;
    const loaded = loadScenePreset(world, preset, currentSavedSceneSource(preset));
    if (!loaded.ok) {
      console.error(`Failed loading ${loaded.part} for ${preset.id}:`, formatDiagnostic(loaded.result.error));
      return null;
    }
    world.activeWorld = prevWorld;
    world.drainEvents();
    cutsceneLoadedIds.add(preset.id);
  }
  return world.blueprints.scenes.get(preset.id) ?? null;
}

function rebuildCutsceneRail(scene: CompiledScene): void {
  csRailEl.innerHTML = '';
  cutsceneSegEls = [];
  cutsceneSegFillEls = [];
  for (const s of scene.shots) {
    const seg = document.createElement('div');
    seg.className = 'cs-seg';
    seg.style.flexGrow = String(Math.max(0.2, s.to - s.from));
    seg.title = `Shot ${s.id}: ${s.title} (${s.from.toFixed(1)}–${s.to.toFixed(1)}s)`;
    const fill = document.createElement('div');
    fill.className = 'cs-seg-fill';
    seg.appendChild(fill);
    csRailEl.appendChild(seg);
    cutsceneSegEls.push(seg);
    cutsceneSegFillEls.push(fill);
  }
  csRailEl.appendChild(csPlayheadEl);
  refreshSceneList();
}

const sceneList = createSceneList(csListRowsEl, (filmId, time) => {
  audio.unlock();
  const preset = findScenePreset(filmId);
  if (!preset) return;
  if (window.innerWidth < SCENE_LIST_BESIDE) toggleSceneList(); // it was lying over what was asked for
  if (preset.id !== selectedScene.id) {
    enterCutsceneMode(preset, { startTime: time, autoplay: true });
    return;
  }
  cutscenePlaying = true;
  cutscenePrevTime = -1;
  seekCutscene(time);
});

function refreshSceneList(): void {
  if (cutsceneClean) return;
  sceneList.show(
    SCENE_PRESETS.map((preset) => {
      const scene = ensureScenePresetLoaded(preset);
      return {
        id: preset.id,
        name: scene?.name ?? preset.name,
        duration: scene?.duration ?? preset.duration,
        shots: scene?.shots.map((s) => ({ title: s.title, from: s.from })) ?? null,
      };
    }),
  );
}

/** Shows or puts away the list, and refits the film to the room that leaves it. */
function applySceneList(): void {
  const open = screenMode === 'cutscene' && !cutsceneClean && sceneListOpen;
  csListEl.hidden = !open;
  stageWrapEl.classList.toggle('cs-list-open', open);
  csListBtn.classList.toggle('active', open);
}

function toggleSceneList(): void {
  sceneListOpen = !sceneListOpen;
  applySceneList();
  renderer.resize();
  renderer.invalidateCutsceneCache();
  renderCurrentCutsceneFrame();
}

const POSTER_TIME = 1.0; // s into a film: what's shown before it starts, as its first frame is faded out

/** The film hasn't been started: it sits at the beginning under the big play button. */
function awaitingStart(): boolean {
  return !cutsceneClean && !cutscenePlaying && cutsceneTime === 0;
}

function updateCutsceneChrome(scene: CompiledScene, shotIdx: number): void {
  csStartBtn.hidden = !awaitingStart();
  const s = scene.shots[shotIdx];
  csTitleEl.textContent = scene.name;
  csShotMetaEl.textContent = `${String(shotIdx + 1).padStart(2, '0')} / ${String(scene.shots.length).padStart(2, '0')} • ${s.title}`;
  csTimeEl.textContent = `${formatSceneTime(cutsceneTime)} / ${formatSceneTime(scene.duration)}`;
  csPlayBtn.textContent = cutscenePlaying ? '⏸ Pause' : cutsceneTime >= scene.duration - 0.01 ? '⟲ Replay' : '▶ Play';
  csPlayBtn.classList.toggle('active', cutscenePlaying);
  csCcBtn.classList.toggle('active', cutsceneShowCaptions);
  csMuteBtn.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
  csEditBtn.classList.toggle('active', editorOpen && editorTarget === 'scene');
  csLoopBtn.textContent = cutsceneLoop ? 'Loop: On' : 'Loop: Off';
  csLoopBtn.classList.toggle('active', cutsceneLoop);
  csAllBtn.textContent = cutscenePlayAll ? 'Play all: On' : 'Play all: Off';
  csAllBtn.classList.toggle('active', cutscenePlayAll);
  sceneList.current(selectedScene.id, shotIdx);
  cutsceneUiEl.classList.toggle('auto-dim', cutscenePlaying && !editorOpen && !cutsceneScrubbing);
  cutsceneUiEl.classList.toggle('pinned', !cutscenePlaying || editorOpen || cutsceneScrubbing);

  const pct = scene.duration > 0 ? Math.max(0, Math.min(1, cutsceneTime / scene.duration)) * 100 : 0;
  csPlayheadEl.style.left = `${pct.toFixed(3)}%`;
  for (let i = 0; i < scene.shots.length; i++) {
    const sh = scene.shots[i];
    const seg = cutsceneSegEls[i];
    const fill = cutsceneSegFillEls[i];
    if (!seg || !fill) continue;
    seg.classList.toggle('current', i === shotIdx);
    const ratio = cutsceneTime <= sh.from ? 0 : cutsceneTime >= sh.to ? 1 : (cutsceneTime - sh.from) / Math.max(1e-4, sh.to - sh.from);
    fill.style.width = `${(ratio * 100).toFixed(2)}%`;
  }
}

function renderCurrentCutsceneFrame(): void {
  const scene = world.blueprints.scenes.get(selectedScene.id);
  if (!scene) return;
  const frame = evaluateCutscene(scene, awaitingStart() ? Math.min(POSTER_TIME, scene.duration) : cutsceneTime, world.blueprints.beings);
  renderer.renderCutsceneFrame(world, scene, frame, cutsceneOverlay, {
    showCaptions: cutsceneShowCaptions,
  });
  if (!cutsceneClean) {
    updateCutsceneChrome(scene, frame.shotIndex);
  }
}

function seekCutscene(timeSec: number): void {
  const scene = world.blueprints.scenes.get(selectedScene.id);
  if (!scene) return;
  cutsceneTime = Math.max(0, Math.min(scene.duration, timeSec));
  cutscenePrevTime = cutsceneTime;
  audio.syncTrack(cutsceneTime, cutscenePlaying);
  if (screenMode === 'cutscene') {
    renderCurrentCutsceneFrame();
  }
}

/** The film after this one in the list, if there is one. */
function nextFilm(): ScenePreset | undefined {
  return SCENE_PRESETS[SCENE_PRESETS.findIndex((p) => p.id === selectedScene.id) + 1];
}

function stepCutsceneShot(delta: -1 | 1): void {
  const scene = world.blueprints.scenes.get(selectedScene.id);
  if (!scene || scene.shots.length === 0) return;
  const cur = findShotAtTime(scene, cutsceneTime).index;
  const curShot = scene.shots[cur];
  let nextIdx = cur + delta;
  if (delta < 0 && cutsceneTime - curShot.from > 0.45) {
    nextIdx = cur;
  }
  nextIdx = Math.max(0, Math.min(scene.shots.length - 1, nextIdx));
  seekCutscene(scene.shots[nextIdx].from + 0.001);
}

function leaveCutsceneMode(): void {
  if (screenMode !== 'cutscene') return;
  cutscenePlaying = false;
  audio.stopTrack();
  renderer.exitCutsceneVisuals();
  cutsceneOverlay.clear();
  cutsceneCanvasEl.hidden = true;
  cutsceneUiEl.hidden = true;
  csStartBtn.hidden = true;
  csListEl.hidden = true;
  stageWrapEl.classList.remove('cutscene-mode', 'cutscene-clean', 'cs-list-open');
  if (editorTarget === 'scene') {
    editorTarget = 'p1';
  }
  renderer.resize();
}

function enterCutsceneMode(
  preset: ScenePreset = selectedScene,
  opts: { startTime?: number; autoplay?: boolean; returnTo?: 'explore' | 'select' } = {},
): void {
  if (editorOpen) saveActiveDraft();
  clearQueuedInputs();
  if (screenMode === 'explore' || screenMode === 'select') {
    cutsceneReturnMode = opts.returnTo ?? screenMode;
  } else if (opts.returnTo) {
    cutsceneReturnMode = opts.returnTo;
  }
  if (openWorld) {
    leaveExploreMode();
  }

  const compiled = ensureScenePresetLoaded(preset);
  if (!compiled) {
    showToast(`Failed to load cutscene :${preset.id}`, 3200);
    return;
  }
  const changedFilm = preset.id !== selectedScene.id;
  if (changedFilm) cancelLiveDebounce(); // what was being typed belongs to the film left behind
  selectedScene = preset;

  screenMode = 'cutscene';
  selectTopEl.hidden = true;
  selectDeckEl.hidden = true;
  previewOrbitHintEl.hidden = true;
  vsBadgeEl.hidden = true;
  hudTopEl.hidden = true;
  hudBottomEl.hidden = true;
  victoryBannerEl.hidden = true;
  overlayEl.innerHTML = '';

  stageWrapEl.classList.add('cutscene-mode');
  stageWrapEl.classList.toggle('cutscene-clean', cutsceneClean);
  cutsceneCanvasEl.hidden = false;
  cutsceneUiEl.hidden = cutsceneClean;

  rebuildCutsceneRail(compiled);
  cutsceneTime = Math.max(0, Math.min(compiled.duration, opts.startTime ?? 0));
  cutscenePrevTime = -1;
  cutscenePlaying = opts.autoplay ?? true;

  if (compiled.audioTrack) {
    audio.loadTrack(compiled.audioTrack);
  } else {
    audio.stopTrack();
  }

  updateSidebarChrome();
  if (editorOpen && editorTarget !== 'repl' && (editorTarget !== 'scene' || changedFilm)) {
    editorTarget = 'scene';
    loadEditorForCurrentTarget({ resetScroll: true });
  }
  applySceneList();
  renderer.resize();
  renderer.invalidateCutsceneCache();
  renderCurrentCutsceneFrame();
  audio.syncTrack(cutsceneTime, cutscenePlaying);
  exposeCutsceneApi();
}

function exitCutsceneMode(): void {
  leaveCutsceneMode();
  if (cutsceneReturnMode === 'select') {
    generateAllPortraitsNow();
    enterSelectScreen();
  } else {
    generateAllPortraitsNow();
    startExplore();
  }
}

function exposeCutsceneApi(): void {
  const win = window as unknown as {
    __SCL_CUTSCENE__?: {
      play: () => void;
      pause: () => void;
      seek: (t: number) => void;
      setShot: (id: string) => boolean;
      setCaptions: (on: boolean) => void;
      enter: (id?: string, opts?: { startTime?: number; autoplay?: boolean }) => void;
      exit: () => void;
      listScenes: () => string[];
      listShots: () => { id: string; title: string; from: number; to: number }[];
      getState: () => {
        active: boolean;
        sceneId: string;
        time: number;
        duration: number;
        fps: number;
        playing: boolean;
        shotId: string;
        shotTitle: string;
        shotCount: number;
      };
      renderFrameAt: (t: number, opts?: { captions?: boolean }) => { shotId: string; shotTitle: string; time: number };
      captureCompositeDataUrl: (mime?: string, quality?: number) => string;
    };
  };
  win.__SCL_CUTSCENE__ = {
    play: () => {
      const sc = world.blueprints.scenes.get(selectedScene.id);
      if (sc && cutsceneTime >= sc.duration - 0.01) cutsceneTime = 0;
      cutscenePlaying = true;
      audio.syncTrack(cutsceneTime, true);
      if (sc && !cutsceneClean) updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
    },
    pause: () => {
      cutscenePlaying = false;
      audio.syncTrack(cutsceneTime, false);
      const sc = world.blueprints.scenes.get(selectedScene.id);
      if (sc && !cutsceneClean) updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
    },
    seek: (t: number) => seekCutscene(t),
    setShot: (id: string) => {
      const sc = world.blueprints.scenes.get(selectedScene.id);
      if (!sc) return false;
      const found = sc.shots.find((s) => s.id === id || s.id === id.padStart(2, '0'));
      if (!found) return false;
      seekCutscene(found.from + 0.001);
      return true;
    },
    setCaptions: (on: boolean) => {
      cutsceneShowCaptions = on;
      if (screenMode === 'cutscene') renderCurrentCutsceneFrame();
    },
    enter: (id?: string, opts?: { startTime?: number; autoplay?: boolean }) => {
      const preset = findScenePreset(id) ?? selectedScene;
      enterCutsceneMode(preset, opts);
    },
    exit: () => exitCutsceneMode(),
    listScenes: () => SCENE_PRESETS.map((s) => s.id),
    listShots: () =>
      (world.blueprints.scenes.get(selectedScene.id)?.shots ?? []).map((s) => ({ id: s.id, title: s.title, from: s.from, to: s.to })),
    getState: () => {
      const sc = world.blueprints.scenes.get(selectedScene.id);
      const ev = sc ? evaluateCutscene(sc, cutsceneTime, world.blueprints.beings) : null;
      return {
        active: screenMode === 'cutscene',
        sceneId: selectedScene.id,
        time: cutsceneTime,
        duration: sc?.duration ?? selectedScene.duration,
        fps: sc?.fps ?? 24,
        playing: cutscenePlaying,
        shotId: ev?.shot.id ?? '',
        shotTitle: ev?.shot.title ?? '',
        shotCount: sc?.shots.length ?? 0,
      };
    },
    renderFrameAt: (t: number, opts?: { captions?: boolean }) => {
      if (screenMode !== 'cutscene') {
        enterCutsceneMode(selectedScene, { startTime: t, autoplay: false });
      }
      if (opts?.captions !== undefined) cutsceneShowCaptions = opts.captions;
      cutscenePlaying = false;
      const sc = world.blueprints.scenes.get(selectedScene.id)!;
      cutsceneTime = Math.max(0, Math.min(sc.duration, t));
      cutscenePrevTime = cutsceneTime;
      const ev = evaluateCutscene(sc, cutsceneTime, world.blueprints.beings);
      renderer.renderCutsceneFrame(world, sc, ev, cutsceneOverlay, {
        showCaptions: cutsceneShowCaptions,
      });
      if (!cutsceneClean) updateCutsceneChrome(sc, ev.shotIndex);
      return { shotId: ev.shot.id, shotTitle: ev.shot.title, time: cutsceneTime };
    },
    captureCompositeDataUrl: (mime = 'image/png', quality = 0.94) => {
      if (!cutsceneExportCanvas) cutsceneExportCanvas = document.createElement('canvas');
      renderer.compositeCutsceneToCanvas(cutsceneOverlay, cutsceneExportCanvas);
      return cutsceneExportCanvas.toDataURL(mime, quality);
    },
  };
}

function enterSelectScreen(): void {
  leaveCutsceneMode();
  if (editorOpen) saveActiveDraft();
  clearQueuedInputs();
  leaveExploreMode();
  screenMode = 'select';
  matchEnded = false;
  p1Ready = false;
  p2Ready = false;
  hoveredEntry = null;
  selectTopEl.hidden = false;
  selectDeckEl.hidden = false;
  hudTopEl.hidden = true;
  hudBottomEl.hidden = true;
  victoryBannerEl.hidden = true;
  overlayEl.innerHTML = '';

  if (editorTarget === 'repl' || editorTarget === 'wild') {
    editorTarget = activeSlot === 1 ? 'p1' : 'p2';
  }
  if (gamepads.connectedCount >= 2 && arenaMode === '1p-ai') {
    arenaMode = '1p-2p';
  }
  updateGamepadBadges();
  updateSidebarChrome();
  if (editorOpen) {
    resetPreviewOrbit();
    loadEditorForCurrentTarget({ resetScroll: false });
  }
  flushDirtyPortraits();
  renderRosterUi();
  spawnPreviewStage();
}

function startMatch(): void {
  audio.unlock();
  if (editorOpen) saveActiveDraft();
  clearQueuedInputs();
  leaveExploreMode();
  if (document.activeElement instanceof HTMLElement && !editor.hasFocus()) {
    document.activeElement.blur();
  }
  screenMode = 'fight';
  matchEnded = false;
  selectTopEl.hidden = true;
  previewOrbitHintEl.hidden = true;
  vsBadgeEl.hidden = true;
  selectDeckEl.hidden = true;
  hudTopEl.hidden = false;
  hudBottomEl.hidden = false;
  victoryBannerEl.hidden = true;
  overlayEl.innerHTML = '';

  // Ensure any recently edited portraits are fresh before drawing the combat scene
  if (dirtyPortraits.has(p1Entry.id)) { capturePortrait(p1Entry, true); dirtyPortraits.delete(p1Entry.id); }
  if (dirtyPortraits.has(p2Entry.id)) { capturePortrait(p2Entry, true); dirtyPortraits.delete(p2Entry.id); }
  const p1Url = capturePortrait(p1Entry);
  const p2Url = capturePortrait(p2Entry);
  if (p1Url) p1HudAvatarEl.src = p1Url;
  if (p2Url) p2HudAvatarEl.src = p2Url;

  world.entities.clear();
  world.projectiles.clear();
  world.playerId = null;
  world.player2Id = null;
  world.hitstopTicks = 0;
  world.drainEvents();
  renderer.clearVfx();
  renderer.previewMode = false;
  renderer.worldOverviewMode = false;
  renderer.previewFocusEntityId = null;
  const isAi = arenaMode === 'ai-ai';
  const isPvp = arenaMode === '1p-2p';
  renderer.cameraYaw = isAi || isPvp ? 0.24 : 0.26;
  renderer.cameraPitch = 0.44;
  renderer.cameraDist = isAi || isPvp ? 15.8 : 13.8;

  const sp = world.activeWorld?.spawns;
  const f1Sp = isAi || isPvp
    ? (sp?.ai1 ?? { at: [-4.2, 0, 0] as const, yawDeg: 90 })
    : (sp?.p1 ?? { at: [0, 0, 4.8] as const, yawDeg: 180 });
  const f2Sp = isAi || isPvp
    ? (sp?.ai2 ?? { at: [4.2, 0, 0] as const, yawDeg: -90 })
    : (sp?.p2 ?? { at: [0, 0, -4.2] as const, yawDeg: 0 });

  const f1 = world.spawnBeing(p1Entry.id, {
    at: f1Sp.at,
    yawDeg: f1Sp.yawDeg,
    playerSlot: isAi ? undefined : 1,
    faction: 'player',
    tag: 'fighter-1',
  });
  const f2 = world.spawnBeing(p2Entry.id, {
    at: f2Sp.at,
    yawDeg: f2Sp.yawDeg,
    playerSlot: isPvp ? 2 : undefined,
    faction: 'enemy',
    tag: 'fighter-2',
  });
  fighter1Id = f1.id;
  fighter2Id = f2.id;

  syncFightHeaderMeta();
  updateGamepadBadges();
  updateSidebarChrome();
  if (editorOpen) {
    loadEditorForCurrentTarget({ resetScroll: false });
  }
}

// ── Event Wiring ─────────────────────────────────────────────────────────

slotP1El.addEventListener('click', () => {
  activeSlot = 1;
  if (editorOpen && editorTarget !== 'p1') {
    switchEditorTarget('p1');
    return;
  }
  renderRosterUi();
});
slotP2El.addEventListener('click', () => {
  activeSlot = 2;
  if (editorOpen && editorTarget !== 'p2') {
    switchEditorTarget('p2');
    return;
  }
  renderRosterUi();
});
mode1pBtn.addEventListener('click', () => {
  arenaMode = '1p-ai';
  p1Ready = false;
  p2Ready = false;
  updateSidebarChrome();
  renderRosterUi();
});
mode2pBtn.addEventListener('click', () => {
  arenaMode = '1p-2p';
  p1Ready = false;
  p2Ready = false;
  if (gamepads.connectedCount === 1) activeSlot = 1;
  updateSidebarChrome();
  renderRosterUi();
  if (gamepads.connectedCount === 0) {
    showToast('Tip: Connect 1 or 2 controllers (press any button) for 1P vs 2P!', 3400);
  } else if (gamepads.connectedCount === 1) {
    showToast('1P: Keyboard+Mouse • 2P: Gamepad 1 (connect a 2nd pad for dual controllers!)', 3400);
  }
});
modeAiBtn.addEventListener('click', () => {
  arenaMode = 'ai-ai';
  p1Ready = false;
  p2Ready = false;
  updateSidebarChrome();
  renderRosterUi();
});
hpSlot1Btn.addEventListener('click', () => { heroPickerSlot = 1; renderHeroPicker(); });
hpSlot2Btn.addEventListener('click', () => { heroPickerSlot = 2; renderHeroPicker(); });
for (const gpBtn of [selectGpPillEl, hudGpPillEl]) {
  gpBtn.addEventListener('click', () => {
    showToast(`🎮 ${GAMEPAD_CONTROLS_TIP}`, 4500);
  });
}
mapSwitchEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.map-btn');
  const id = btn?.dataset.mapId;
  const preset = findWorldPreset(id);
  if (preset) selectWorldMap(preset);
});
fightBtn.addEventListener('click', () => startMatch());
randomBtn.addEventListener('click', () => {
  if (editorOpen) saveActiveDraft();
  const pool = allRoster();
  const i1 = Math.floor(Math.random() * pool.length);
  let i2 = Math.floor(Math.random() * (pool.length - 1));
  if (i2 >= i1) i2++;
  p1Entry = pool[i1];
  p2Entry = pool[i2];
  hoveredEntry = null;
  if (editorOpen && (editorTarget === 'p1' || editorTarget === 'p2')) {
    resetPreviewOrbit();
    loadEditorForCurrentTarget({ resetScroll: true });
  }
  renderRosterUi();
  spawnPreviewStage();
});
newFighterBtn.addEventListener('click', () => createNewCustomFighter());

selectEditBtn.addEventListener('click', () => {
  if (editorOpen) closeEditor();
  else openEditor(activeSlot === 1 ? 'p1' : 'p2', { focusEditor: true });
});

backExploreBtn.addEventListener('click', () => {
  audio.unlock();
  startExplore();
});
exploreModeBtn.addEventListener('click', () => {
  audio.unlock();
  startExplore();
});
heroPickBtn.addEventListener('click', () => {
  audio.unlock();
  toggleHeroPicker();
});
heroPickerCloseBtn.addEventListener('click', () => toggleHeroPicker(false));
newSeedBtn.addEventListener('click', () => {
  audio.unlock();
  const nextSeed = ((Math.random() * 0x7fffffff) | 0) ^ ((worldSeed + 1013904223) | 0);
  startExplore(nextSeed, { announceSeed: true });
});

rosterBtn.addEventListener('click', () => enterSelectScreen());
rematchBtn.addEventListener('click', () => startMatch());
victoryRematchBtn.addEventListener('click', () => {
  if (screenMode === 'explore' && openWorld) {
    audio.unlock();
    openWorld.respawnPlayer(world);
    exploreFallen = false;
    victoryBannerEl.hidden = true;
    const p = world.getPlayer();
    if (p) {
      openWorld.update(world, p.x, p.z, { maxSpawns: 6, rosterSourceLookup });
      renderer.syncOpenWorld(openWorld, 16);
      renderer.snapCameraToPlayer(world);
    }
    showToast('Restored at your last camp checkpoint!', 2600);
    return;
  }
  startMatch();
});
victoryRosterBtn.addEventListener('click', () => enterSelectScreen());

muteBtn.addEventListener('click', () => {
  audio.muted = !audio.muted;
  muteBtn.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
  csMuteBtn.textContent = muteBtn.textContent;
});

selectSceneBtn.addEventListener('click', () => {
  audio.unlock();
  enterCutsceneMode(selectedScene, { startTime: 0, autoplay: true, returnTo: 'select' });
});

sceneModeBtn.addEventListener('click', () => {
  audio.unlock();
  enterCutsceneMode(selectedScene, { startTime: 0, autoplay: true, returnTo: screenMode === 'explore' ? 'explore' : 'select' });
});

csExitBtn.addEventListener('click', () => exitCutsceneMode());
// The menu is what the page opens on with a bare address, so going back to it is going there.
for (const id of ['cs-menu-btn', 'select-menu-btn', 'hud-menu-btn']) {
  document.getElementById(id)!.addEventListener('click', () => {
    location.href = location.pathname;
  });
}
csListBtn.addEventListener('click', () => {
  csListBtn.blur();
  toggleSceneList();
});
csListCloseBtn.addEventListener('click', () => {
  csListCloseBtn.blur();
  toggleSceneList();
});
csAllBtn.addEventListener('click', () => {
  csAllBtn.blur();
  cutscenePlayAll = !cutscenePlayAll;
  renderCurrentCutsceneFrame();
});
csPlayBtn.addEventListener('click', () => {
  audio.unlock();
  const sc = world.blueprints.scenes.get(selectedScene.id);
  if (!sc) return;
  if (!cutscenePlaying && cutsceneTime >= sc.duration - 0.01) {
    cutsceneTime = 0;
    cutscenePrevTime = -1;
  }
  cutscenePlaying = !cutscenePlaying;
  audio.syncTrack(cutsceneTime, cutscenePlaying);
  updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
});
csStartBtn.addEventListener('click', () => csRestartBtn.click());
csRestartBtn.addEventListener('click', () => {
  audio.unlock();
  cutsceneTime = 0;
  cutscenePrevTime = -1;
  cutscenePlaying = true;
  audio.syncTrack(0, true);
  renderCurrentCutsceneFrame();
});
csPrevBtn.addEventListener('click', () => {
  audio.unlock();
  stepCutsceneShot(-1);
});
csNextBtn.addEventListener('click', () => {
  audio.unlock();
  stepCutsceneShot(1);
});
csCcBtn.addEventListener('click', () => {
  cutsceneShowCaptions = !cutsceneShowCaptions;
  renderCurrentCutsceneFrame();
});
csMuteBtn.addEventListener('click', () => {
  audio.unlock();
  audio.muted = !audio.muted;
  muteBtn.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
  csMuteBtn.textContent = muteBtn.textContent;
  audio.syncTrack(cutsceneTime, cutscenePlaying);
});
csLoopBtn.addEventListener('click', () => {
  cutsceneLoop = !cutsceneLoop;
  const sc = world.blueprints.scenes.get(selectedScene.id);
  if (sc) updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
});
csEditBtn.addEventListener('click', () => {
  if (editorOpen && editorTarget === 'scene') {
    closeEditor();
  } else {
    cutscenePlaying = false;
    audio.syncTrack(cutsceneTime, false);
    openEditor('scene', { focusEditor: false });
  }
  const sc = world.blueprints.scenes.get(selectedScene.id);
  if (sc) updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
});

const scrubRailFromPointer = (clientX: number) => {
  const sc = world.blueprints.scenes.get(selectedScene.id);
  if (!sc) return;
  const rect = csRailEl.getBoundingClientRect();
  const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  seekCutscene(u * sc.duration);
};
csRailEl.addEventListener('pointerdown', (e) => {
  audio.unlock();
  cutsceneScrubbing = true;
  csRailEl.setPointerCapture(e.pointerId);
  scrubRailFromPointer(e.clientX);
});
csRailEl.addEventListener('pointermove', (e) => {
  if (cutsceneScrubbing) scrubRailFromPointer(e.clientX);
});
const endRailScrub = () => {
  if (!cutsceneScrubbing) return;
  cutsceneScrubbing = false;
  const sc = world.blueprints.scenes.get(selectedScene.id);
  if (sc) updateCutsceneChrome(sc, findShotAtTime(sc, cutsceneTime).index);
};
csRailEl.addEventListener('pointerup', endRailScrub);
csRailEl.addEventListener('pointercancel', endRailScrub);

consoleToggleBtn.addEventListener('click', () => {
  if (editorOpen) closeEditor();
  else openEditor('p1', { focusEditor: true });
});

tabP1Btn.addEventListener('click', () => switchEditorTarget('p1'));
tabP2Btn.addEventListener('click', () => switchEditorTarget('p2'));
tabWildBtn.addEventListener('click', () => switchEditorTarget('wild'));
tabWorldBtn.addEventListener('click', () => switchEditorTarget('world'));
tabSceneBtn.addEventListener('click', () => switchEditorTarget('scene'));
tabConsoleBtn.addEventListener('click', () => switchEditorTarget('repl'));
sidebarCloseBtn.addEventListener('click', () => closeEditor());
saveWildBtn.addEventListener('click', () => {
  audio.unlock();
  saveInspectedWildToRoster();
});

liveToggleBtn.addEventListener('click', () => {
  livePreviewEnabled = !livePreviewEnabled;
  updateSidebarChrome();
  if (livePreviewEnabled && editorTarget !== 'repl') {
    cancelLiveDebounce();
    evaluateCurrentBuffer(editor.getValue(), 'live');
  } else if (!livePreviewEnabled) {
    cancelLiveDebounce();
    setEditorStatus('ok', 'Manual mode — press ⌘↵ to apply');
  }
});

previewViewBtn.addEventListener('click', () => {
  editorFocusSolo = !editorFocusSolo;
  if (editorFocusSolo) resetPreviewOrbit();
  updateSidebarChrome();
  spawnPreviewStage();
});

let copyFeedbackTimer: number | null = null;

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy fallback
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

copyReadmeBtn.addEventListener('click', () => {
  const isWorld = editorTarget === 'world';
  const wildEnt = editorTarget === 'wild' ? activeWildEntity() : null;
  const entry = activeEditedEntry();
  const markdown = isWorld
    ? buildWorldReadme({ targetId: selectedWorld.id, targetName: selectedWorld.name })
    : wildEnt
      ? buildFighterReadme({ targetId: wildEnt.blueprintId, targetName: wildEnt.name })
      : entry
        ? buildFighterReadme({ targetId: entry.id, targetName: getLiveEntryView(entry).name })
        : buildFighterReadme();
  const targetLabel = isWorld
    ? `:${selectedWorld.id}`
    : wildEnt
      ? `:${wildEnt.blueprintId}`
      : entry
        ? `:${entry.id}`
        : 'SCL character';
  const kb = (markdown.length / 1024).toFixed(1);

  void copyTextToClipboard(markdown).then((ok) => {
    if (copyFeedbackTimer !== null) window.clearTimeout(copyFeedbackTimer);
    if (ok) {
      copyReadmeBtn.classList.add('copied');
      copyReadmeLabelEl.textContent = 'Copied!';
      setEditorStatus('ok', `Copied README for ${targetLabel} (${kb} KB)`);
    } else {
      copyReadmeLabelEl.textContent = 'Copy failed';
      setEditorStatus('warn', 'Clipboard blocked by browser — try copying manually');
    }
    copyFeedbackTimer = window.setTimeout(() => {
      copyFeedbackTimer = null;
      copyReadmeBtn.classList.remove('copied');
      copyReadmeLabelEl.textContent = 'Copy README';
    }, 1800);
  });
});

resetSclBtn.addEventListener('click', () => {
  audio.unlock();
  resetCurrentFighter();
});

runBtn.addEventListener('click', () => {
  audio.unlock();
  cancelLiveDebounce();
  evaluateCurrentBuffer(editor.getValue(), 'manual');
});

// Drag-resize handle on the left edge of the editor sidebar
let resizingSidebar = false;
sidebarResizerEl.addEventListener('mousedown', (e) => {
  e.preventDefault();
  resizingSidebar = true;
  sidebarResizerEl.classList.add('dragging');
});

// ── Player & Preview Orbit Input Handling ────────────────────────────────

const keysDown = new Set<string>();
let queuedJump = false;
let queuedDash = false;
let queuedPrimary = false;
let queuedSecondary = false;
let queuedUse = false;
let draggingCam = false;
let lastPointerX = 0;
let lastPointerY = 0;

function clearQueuedInputs(): void {
  queuedJump = queuedDash = queuedPrimary = queuedSecondary = queuedUse = false;
  gamepads.clearLatched();
  world.clearInputBuffer();
}

function isTyping(): boolean {
  return editor.hasFocus();
}

window.addEventListener('keydown', (e) => {
  if (isTyping()) return;
  audio.unlock();
  if (e.code === 'Escape' && heroPickerOpen) {
    e.preventDefault();
    toggleHeroPicker(false);
    return;
  }
  if (screenMode === 'cutscene') {
    if (e.code === 'Space') {
      e.preventDefault();
      csPlayBtn.click();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      stepCutsceneShot(-1);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      stepCutsceneShot(1);
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      csRestartBtn.click();
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      toggleSceneList();
    } else if (e.code === 'KeyM') {
      e.preventDefault();
      csMuteBtn.click();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      exitCutsceneMode();
    }
    return;
  }
  if (screenMode === 'select' && e.code === 'Enter') {
    e.preventDefault();
    startMatch();
    return;
  }
  if (!isPlayableMode()) return;
  if (!e.repeat) {
    if (screenMode === 'explore' && openWorld) {
      if (e.code === 'KeyF') {
        e.preventDefault();
        triggerExploreInteract();
        return;
      }
      if (e.code === 'KeyI') {
        e.preventDefault();
        const target =
          (currentNearby?.kind === 'creature' ? currentNearby.entity : null) ??
          openWorld.findNearestInspectableCreature(world);
        if (target) {
          inspectWildCreature(target);
        } else {
          showToast('Walk closer to a wild creature to inspect its SCL code!', 2200);
        }
        return;
      }
    }
    if (e.code === 'Space') { e.preventDefault(); queuedJump = true; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') queuedDash = true;
    if (e.code === 'KeyJ') queuedPrimary = true;
    if (e.code === 'KeyK') queuedSecondary = true;
    if (e.code === 'KeyE') queuedUse = true;
  } else if (e.code === 'Space') {
    e.preventDefault();
  }
  keysDown.add(e.code);
});

window.addEventListener('keyup', (e) => { keysDown.delete(e.code); });
window.addEventListener('blur', () => { keysDown.clear(); });

viewportEl.addEventListener('mousedown', (e) => {
  if (isPreviewOrbitable()) {
    draggingCam = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    viewportEl.classList.add('orbiting');
    return;
  }
  if (!isPlayableMode()) return;
  if (heroPickerOpen) toggleHeroPicker(false);
  audio.unlock();
  const spectating = isSpectating();
  if (e.button === 0 && !e.altKey && !spectating) {
    queuedPrimary = true;
  } else if (e.button === 2 && !spectating) {
    queuedSecondary = true;
  } else {
    draggingCam = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
});
viewportEl.addEventListener('dblclick', () => {
  if (isPreviewOrbitable()) {
    resetPreviewOrbit();
  }
});
viewportEl.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (resizingSidebar) {
    const maxW = Math.floor(window.innerWidth * 0.66);
    const nextW = Math.max(340, Math.min(maxW, window.innerWidth - e.clientX));
    sidebarEl.style.width = `${nextW}px`;
    syncStageSize();
    return;
  }
  if (!draggingCam) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  if (isWorldOverview()) {
    renderer.worldOrbitYaw -= dx * 0.008;
    renderer.worldOrbitPitch = Math.max(0.16, Math.min(1.18, renderer.worldOrbitPitch + dy * 0.006));
  } else if (isSoloPreview()) {
    renderer.previewOrbitYaw -= dx * 0.01;
    renderer.previewOrbitPitch = Math.max(-0.08, Math.min(0.95, renderer.previewOrbitPitch + dy * 0.007));
  } else {
    renderer.cameraYaw -= dx * 0.008;
    renderer.cameraPitch = Math.max(0.18, Math.min(1.15, renderer.cameraPitch + dy * 0.006));
  }
});
window.addEventListener('mouseup', () => {
  draggingCam = false;
  viewportEl.classList.remove('orbiting');
  if (resizingSidebar) {
    resizingSidebar = false;
    sidebarResizerEl.classList.remove('dragging');
  }
});

viewportEl.addEventListener('wheel', (e) => {
  if (isWorldOverview()) {
    renderer.worldOrbitDist = Math.max(10, Math.min(54, renderer.worldOrbitDist + e.deltaY * 0.02));
    return;
  }
  if (isSoloPreview()) {
    renderer.previewOrbitDist = Math.max(3.2, Math.min(15, renderer.previewOrbitDist + e.deltaY * 0.008));
    return;
  }
  if (!isPlayableMode()) return;
  renderer.cameraDist = Math.max(6.5, Math.min(36, renderer.cameraDist + e.deltaY * 0.014));
}, { passive: true });

window.addEventListener('resize', () => syncStageSize());

function updateCombatCameraTurn(dt: number): void {
  if (keysDown.has('KeyQ')) renderer.cameraYaw += dt * 1.8;
  if (keysDown.has('KeyR')) renderer.cameraYaw -= dt * 1.8;
  const rs1 = gamepads.getCameraYaw(0);
  const rs2 = gamepads.getCameraYaw(1);
  const rs = Math.abs(rs1) >= Math.abs(rs2) ? rs1 : rs2;
  if (Math.abs(rs) > 0.01) {
    renderer.cameraYaw -= rs * dt * 2.1;
  }
}

function buildCameraRelativeMove(right: number, forward: number): [number, number] {
  const mag = Math.hypot(right, forward);
  if (mag <= 0.001) return [0, 0];
  const clamped = mag > 1 ? 1 / mag : 1;
  const rx = right * clamped;
  const fw = forward * clamped;
  const camFwdX = -Math.sin(renderer.cameraYaw);
  const camFwdZ = -Math.cos(renderer.cameraYaw);
  const camRightX = Math.cos(renderer.cameraYaw);
  const camRightZ = -Math.sin(renderer.cameraYaw);
  return [camFwdX * fw + camRightX * rx, camFwdZ * fw + camRightZ * rx];
}

function consumePlayerInputsForTick(): [PlayerInput, PlayerInput] {
  if (isSpectating()) {
    queuedJump = queuedDash = queuedPrimary = queuedSecondary = queuedUse = false;
    gamepads.clearLatched();
    return [EMPTY_PLAYER_INPUT, EMPTY_PLAYER_INPUT];
  }

  let kbForward = 0;
  let kbRight = 0;
  if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) kbForward += 1;
  if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) kbForward -= 1;
  if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) kbRight += 1;
  if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) kbRight -= 1;
  const kbMag = Math.hypot(kbRight, kbForward);
  if (kbMag > 1) {
    kbRight /= kbMag;
    kbForward /= kbMag;
  }
  const kbSprint = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');

  const p1PadSlot = getPadSlotForPlayer(1);
  const p2PadSlot = getPadSlotForPlayer(2);
  const p1Pad = p1PadSlot !== null ? gamepads.consumeCombatTick(p1PadSlot) : null;
  const p2Pad = p2PadSlot !== null ? gamepads.consumeCombatTick(p2PadSlot) : null;

  // Player 1 seamlessly merges keyboard+mouse with Pad 1 (when assigned)
  const useKbMove = kbMag > 0.01;
  const [m1x, m1z] = buildCameraRelativeMove(
    useKbMove ? kbRight : (p1Pad?.moveX ?? 0),
    useKbMove ? kbForward : (p1Pad?.moveForward ?? 0),
  );
  const p1Input: PlayerInput = {
    moveX: m1x,
    moveZ: m1z,
    sprint: kbSprint || Boolean(p1Pad?.sprint),
    aimYaw: null,
    jump: queuedJump || Boolean(p1Pad?.jump),
    dash: queuedDash || Boolean(p1Pad?.dash),
    primary: queuedPrimary || Boolean(p1Pad?.primary),
    secondary: queuedSecondary || Boolean(p1Pad?.secondary),
    use: queuedUse || Boolean(p1Pad?.use),
  };
  queuedJump = queuedDash = queuedPrimary = queuedSecondary = queuedUse = false;

  let p2Input: PlayerInput = EMPTY_PLAYER_INPUT;
  if (world.player2Id !== null && p2Pad) {
    const [m2x, m2z] = buildCameraRelativeMove(p2Pad.moveX, p2Pad.moveForward);
    p2Input = {
      moveX: m2x,
      moveZ: m2z,
      sprint: p2Pad.sprint,
      aimYaw: null,
      jump: p2Pad.jump,
      dash: p2Pad.dash,
      primary: p2Pad.primary,
      secondary: p2Pad.secondary,
      use: p2Pad.use,
    };
  }
  return [p1Input, p2Input];
}

// ── HUD, Ability Cooldowns & Victory Sync ────────────────────────────────

type AbilitySlotAction = 'primary' | 'secondary' | 'dash' | 'use';

interface PlayerAbilitySlotDom {
  readonly abilityId: string;
  readonly el: HTMLButtonElement;
  readonly metaEl: HTMLElement;
  readonly nameEl: HTMLElement;
  readonly curtainEl: HTMLElement;
  readonly numEl: HTMLElement;
  readonly fillEl: HTMLElement;
  prevRemaining: number;
}

interface MiniCdChipDom {
  readonly abilityId: string;
  readonly el: HTMLElement;
  readonly fillEl: HTMLElement;
  readonly labelEl: HTMLElement;
  readonly timeEl: HTMLElement;
}

interface AbilityBarDomState {
  readonly groupEl: HTMLElement;
  readonly barEl: HTMLElement;
  readonly clickable: boolean;
  blueprint: Entity['blueprint'] | null;
  color: string;
  usesPad: boolean;
  slots: PlayerAbilitySlotDom[];
}

const p1BarState: AbilityBarDomState = {
  groupEl: abGroupP1El,
  barEl: abilityBarEl,
  clickable: true,
  blueprint: null,
  color: '',
  usesPad: false,
  slots: [],
};
const p2BarState: AbilityBarDomState = {
  groupEl: abGroupP2El,
  barEl: abilityBarP2El,
  clickable: false,
  blueprint: null,
  color: '',
  usesPad: true,
  slots: [],
};
const miniCdCache = new WeakMap<HTMLElement, { blueprint: Entity['blueprint'] | null; chips: MiniCdChipDom[] }>();

function resetAbilityHudCaches(): void {
  p1BarState.blueprint = null;
  p2BarState.blueprint = null;
  miniCdCache.delete(p1MiniCdsEl);
  miniCdCache.delete(p2MiniCdsEl);
}

function formatCdSeconds(sec: number): string {
  if (sec >= 10) return `${Math.ceil(sec)}s`;
  const rounded = Math.max(0.1, Math.ceil(sec * 10) / 10);
  return `${rounded.toFixed(1)}s`;
}

function formatBaseCd(sec: number): string {
  if (sec <= 0) return '0s';
  if (sec >= 10) return `${Math.round(sec)}s`;
  const rounded = Math.round((sec + 1e-9) * 10) / 10;
  return `${rounded}s`;
}

const SLOT_KEY_LABELS_KB: Record<AbilitySlotAction, string> = {
  primary: 'LMB·J',
  secondary: 'RMB·K',
  dash: 'SHIFT',
  use: 'E',
};

const SLOT_KEY_LABELS_PAD: Record<AbilitySlotAction, string> = {
  primary: 'X·RT',
  secondary: 'B·LT',
  dash: 'RB',
  use: 'Y',
};

function resolveAbilityBindings(ent: Entity, usesPad: boolean): { id: string; key: string; action: AbilitySlotAction }[] {
  const labels = usesPad ? SLOT_KEY_LABELS_PAD : SLOT_KEY_LABELS_KB;
  return world.resolveAbilitySlots(ent).map(({ slot, id }) => ({
    id,
    key: labels[slot],
    action: slot,
  }));
}

function triggerSlotAction(action: AbilitySlotAction): void {
  if (!isPlayableMode() || isSpectating()) return;
  audio.unlock();
  if (action === 'primary') queuedPrimary = true;
  else if (action === 'secondary') queuedSecondary = true;
  else if (action === 'dash') queuedDash = true;
  else queuedUse = true;
}

function updateAbilityBarInstance(
  state: AbilityBarDomState,
  ent: Entity | undefined,
  accentColor: string,
  usesPad: boolean,
): void {
  if (isSpectating() || !ent) {
    state.groupEl.hidden = true;
    return;
  }
  state.groupEl.hidden = false;

  if (state.blueprint !== ent.blueprint || state.color !== accentColor || state.usesPad !== usesPad) {
    state.blueprint = ent.blueprint;
    state.color = accentColor;
    state.usesPad = usesPad;
    state.slots = [];
    state.barEl.innerHTML = '';

    for (const binding of resolveAbilityBindings(ent, usesPad)) {
      const ab = world.blueprints.abilities.get(binding.id);
      const label = ab?.name ?? binding.id;
      const baseCd = ab ? formatBaseCd(ab.cooldown) : '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ab-slot';
      btn.dataset.abilityId = binding.id;
      btn.title = `${label}${baseCd ? ` (${baseCd} cooldown)` : ''}`;
      btn.innerHTML = `
        <div class="ab-top">
          <span class="ab-key">${binding.key}</span>
          <span class="ab-meta">${baseCd}</span>
        </div>
        <div class="ab-name">${escapeHtml(label)}</div>
        <div class="ab-cd-curtain" hidden></div>
        <div class="ab-cd-num" hidden></div>
        <div class="ab-bar-track"><div class="ab-bar-fill" style="background:${accentColor}"></div></div>
      `;
      if (state.clickable) {
        btn.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          triggerSlotAction(binding.action);
        });
      }
      state.barEl.appendChild(btn);

      state.slots.push({
        abilityId: binding.id,
        el: btn,
        metaEl: btn.querySelector('.ab-meta') as HTMLElement,
        nameEl: btn.querySelector('.ab-name') as HTMLElement,
        curtainEl: btn.querySelector('.ab-cd-curtain') as HTMLElement,
        numEl: btn.querySelector('.ab-cd-num') as HTMLElement,
        fillEl: btn.querySelector('.ab-bar-fill') as HTMLElement,
        prevRemaining: 0,
      });
    }
  }

  const locked = !ent.alive || ent.staggerTimer > 0;
  const uninterruptibleBusy = ent.activeAbility !== null && !ent.activeAbility.ability.interruptible;
  for (const slot of state.slots) {
    const ab = world.blueprints.abilities.get(slot.abilityId);
    const total = ab?.cooldown ?? 0;
    const rem = Math.max(0, ent.cooldowns.get(slot.abilityId) ?? 0);
    const onCd = rem > 0;
    const isCasting = ent.activeAbility?.ability.id === slot.abilityId;
    const stageKind = isCasting ? ent.activeAbility!.ability.stages[ent.activeAbility!.stageIdx]?.kind : null;

    if (ab && slot.nameEl.textContent !== ab.name) {
      slot.nameEl.textContent = ab.name;
    }

    slot.el.classList.toggle('on-cd', onCd);
    slot.el.classList.toggle('casting', isCasting);
    slot.el.classList.toggle('locked', locked);
    slot.el.classList.toggle('busy', !locked && uninterruptibleBusy && !isCasting);

    if (slot.prevRemaining > 0 && !onCd && ent.alive) {
      slot.el.classList.remove('just-ready');
      void slot.el.offsetWidth;
      slot.el.classList.add('just-ready');
    }
    slot.prevRemaining = rem;

    if (isCasting) {
      slot.metaEl.textContent = stageKind === 'telegraph' ? 'WINDUP' : stageKind === 'active' ? 'ACTIVE' : 'RECOV';
    } else if (locked) {
      slot.metaEl.textContent = !ent.alive ? 'KO' : 'STUN';
    } else {
      slot.metaEl.textContent = formatBaseCd(total);
    }

    if (onCd) {
      const ratio = total > 0 ? Math.min(1, rem / total) : 1;
      slot.curtainEl.hidden = false;
      slot.curtainEl.style.height = `calc((100% - 5px) * ${ratio.toFixed(4)})`;
      slot.numEl.hidden = false;
      slot.numEl.textContent = formatCdSeconds(rem);
      slot.fillEl.style.width = `${((1 - ratio) * 100).toFixed(2)}%`;
    } else {
      slot.curtainEl.hidden = true;
      slot.curtainEl.style.height = '0%';
      slot.numEl.hidden = true;
      slot.fillEl.style.width = '100%';
    }
  }
}

function updateMiniCooldownChips(container: HTMLElement, ent: Entity | undefined): void {
  if (!isSpectating() || !ent) {
    container.hidden = true;
    return;
  }
  container.hidden = false;

  let cached = miniCdCache.get(container);
  if (!cached || cached.blueprint !== ent.blueprint) {
    container.innerHTML = '';
    const chips: MiniCdChipDom[] = [];
    for (const id of ent.blueprint.abilities.slice(0, 4)) {
      const ab = world.blueprints.abilities.get(id);
      const name = ab?.name ?? id;
      const shortName = name.split(' ')[0] ?? name;
      const chip = document.createElement('div');
      chip.className = 'mini-cd';
      chip.title = `${name}${ab ? ` (${formatBaseCd(ab.cooldown)} cd)` : ''}`;
      chip.innerHTML = `
        <div class="mini-cd-fill"></div>
        <span class="mini-cd-label">${escapeHtml(shortName)}</span>
        <span class="mini-cd-time"></span>
      `;
      container.appendChild(chip);
      chips.push({
        abilityId: id,
        el: chip,
        fillEl: chip.querySelector('.mini-cd-fill') as HTMLElement,
        labelEl: chip.querySelector('.mini-cd-label') as HTMLElement,
        timeEl: chip.querySelector('.mini-cd-time') as HTMLElement,
      });
    }
    cached = { blueprint: ent.blueprint, chips };
    miniCdCache.set(container, cached);
  }

  for (const chip of cached.chips) {
    const ab = world.blueprints.abilities.get(chip.abilityId);
    const total = ab?.cooldown ?? 0;
    const rem = Math.max(0, ent.cooldowns.get(chip.abilityId) ?? 0);
    const onCd = rem > 0.001;
    const isCasting = ent.activeAbility?.ability.id === chip.abilityId;
    if (ab) {
      const shortName = ab.name.split(' ')[0] ?? ab.name;
      if (chip.labelEl.textContent !== shortName) chip.labelEl.textContent = shortName;
    }
    chip.el.classList.toggle('on-cd', onCd);
    chip.el.classList.toggle('casting', isCasting);
    if (onCd) {
      const ratio = total > 0 ? Math.min(1, rem / total) : 1;
      chip.fillEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      chip.timeEl.textContent = formatCdSeconds(rem);
    } else {
      chip.fillEl.style.width = '0%';
      chip.timeEl.textContent = '';
    }
  }
}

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
  } else if (ent.hp / ent.maxHp < 0.5 && !world.isHumanPlayer(ent.id)) {
    badgeEl.textContent = 'PHASE 2';
    badgeEl.className = 'fh-badge phase2';
  } else {
    badgeEl.textContent = `${Math.ceil(ent.hp)} / ${ent.maxHp} • ${defaultLabel}`;
    badgeEl.className = 'fh-badge';
  }
}

function renderInteractPromptBox(
  el: HTMLElement,
  nearby: NearbyInteraction | null,
  slot: 1 | 2,
  showSlotPrefix: boolean,
): void {
  if (!nearby) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const hasPad = getPadSlotForPlayer(slot) !== null;
  const actKey = slot === 2 ? 'LB' : hasPad ? 'F·LB' : 'F';
  const codeKey = slot === 2 ? 'Back' : hasPad ? 'I·Back' : 'I';
  const pfx = showSlotPrefix ? `<span class="ip-badge" style="background:${slot === 2 ? 'var(--p2)' : 'var(--p1)'}">${slot}P</span>` : '';

  if (nearby.kind === 'revive' && nearby.entity) {
    const partner = nearby.entity;
    el.hidden = false;
    el.innerHTML =
      `${pfx}<span class="ip-badge revive">DOWN</span>` +
      `<span class="ip-name">${escapeHtml(partner.name)}</span>` +
      `<button type="button" class="ip-btn primary revive" data-ip-act="revive">[${actKey}] Revive</button>`;
    el.querySelector('[data-ip-act="revive"]')?.addEventListener('click', () => {
      triggerExploreInteract(nearby, slot);
    });
    return;
  }

  if (nearby.kind === 'poi' && nearby.poi) {
    const poi = nearby.poi;
    el.hidden = false;
    el.innerHTML =
      `${pfx}<span class="ip-badge poi">${escapeHtml(poi.kind)}</span>` +
      `<span class="ip-name">${escapeHtml(poi.name)}</span>` +
      `<button type="button" class="ip-btn primary poi" data-ip-act="poi">[${actKey}] ${poi.canHeal ? 'Rest & Save' : 'Read'}</button>`;
    el.querySelector('[data-ip-act="poi"]')?.addEventListener('click', () => {
      triggerExploreInteract(nearby, slot);
    });
    return;
  }

  if (nearby.entity) {
    const ent = nearby.entity;
    const isHostile = ent.faction === 'enemy' || (ent.faction === 'neutral' && ent.provoked);
    const badgeCls = ent.recruited ? 'ally' : isHostile ? 'enemy' : ent.disposition;
    const badgeText = ent.recruited ? 'Ally' : isHostile ? 'Enemy' : ent.disposition;
    const talkBtn =
      ent.disposition === 'friendly'
        ? `<button type="button" class="ip-btn primary" data-ip-act="talk">[${actKey}] ${ent.recruited ? 'Dismiss' : 'Befriend'}</button>`
        : !isHostile
          ? `<button type="button" class="ip-btn" data-ip-act="talk">[${actKey}] Greet</button>`
          : '';
    el.hidden = false;
    el.innerHTML =
      `${pfx}<span class="ip-badge ${badgeCls}">${badgeText}</span>` +
      `<span class="ip-name">${escapeHtml(ent.name)}</span>` +
      talkBtn +
      `<button type="button" class="ip-btn inspect" data-ip-act="inspect">[${codeKey}] Code</button>`;
    el.querySelector('[data-ip-act="talk"]')?.addEventListener('click', () => {
      triggerExploreInteract(nearby, slot);
    });
    el.querySelector('[data-ip-act="inspect"]')?.addEventListener('click', () => {
      inspectWildCreature(ent);
    });
  }
}

function interactionKeyFor(nearby: NearbyInteraction | null, hasPad: boolean, coop: boolean): string {
  if (!nearby) return '';
  const tail = `:${hasPad ? 1 : 0}:${coop ? 1 : 0}`;
  if (nearby.kind === 'revive' && nearby.entity) {
    return `rev:${nearby.entity.id}:${nearby.entity.alive}${tail}`;
  }
  if (nearby.kind === 'poi' && nearby.poi) {
    return `poi:${nearby.poi.id}:${nearby.poi.canHeal}${tail}`;
  }
  if (nearby.entity) {
    return `ent:${nearby.entity.id}:${nearby.entity.name}:${nearby.entity.recruited}:${nearby.entity.disposition}:${nearby.entity.provoked}${tail}`;
  }
  return '';
}

function updateExploreHud(currentBiomeId: keyof typeof BIOME_PALETTES): void {
  if (!openWorld) return;
  const players = world.getPlayers();
  if (players.length === 0) return;
  const living = players.filter((p) => p.alive);
  const focus = living.length > 0 ? living : players;
  let ax = 0;
  let az = 0;
  for (const p of focus) { ax += p.x; az += p.z; }
  ax /= focus.length;
  az /= focus.length;

  minimap.render(world, openWorld);

  const pal = BIOME_PALETTES[currentBiomeId];
  radarBiomeDotEl.style.background = pal.badgeColor;
  radarBiomeNameEl.textContent = pal.name;
  radarMetaEl.textContent = `${Math.round(ax)}, ${Math.round(-az)} • ★ ${openWorld.discoveredPois.size}`;

  // Party companion chips (rebuilt only when party list or HP changes)
  const party = openWorld.getParty(world);
  const sig = party.map((m) => `${m.id}:${m.name}:${Math.round(m.hp)}/${m.maxHp}`).join('|');
  if (sig !== lastPartySig) {
    lastPartySig = sig;
    partyListEl.innerHTML = '';
    for (const mate of party) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'party-chip';
      chip.title = `Inspect ${mate.name}'s SCL code`;
      const pct = Math.max(0, Math.min(100, (mate.hp / Math.max(1, mate.maxHp)) * 100));
      chip.innerHTML =
        `<span class="party-chip-dot"></span>` +
        `<span>${escapeHtml(mate.name)}</span>` +
        `<span class="party-chip-bar"><span class="party-chip-fill" style="width:${pct.toFixed(0)}%"></span></span>`;
      chip.addEventListener('click', () => inspectWildCreature(mate));
      partyListEl.appendChild(chip);
    }
  }

  // Contextual [F/LB] & [I/Back] interaction pills for P1 (and distinct P2 prompt during 2P co-op!)
  const p1 = world.getPlayer(1);
  const p2 = world.getPlayer(2);
  const coop = p2 !== null;

  currentNearby = p1 && p1.alive ? openWorld.findNearestInteractable(world, 5.6, p1) : null;
  const key1 = interactionKeyFor(currentNearby, getPadSlotForPlayer(1) !== null, coop);
  if (key1 !== lastInteractKey) {
    lastInteractKey = key1;
    renderInteractPromptBox(interactPromptEl, currentNearby, 1, coop);
  }

  currentNearbyP2 = p2 && p2.alive ? openWorld.findNearestInteractable(world, 5.6, p2) : null;
  const sameAsP1 =
    currentNearby !== null &&
    currentNearbyP2 !== null &&
    currentNearby.kind === currentNearbyP2.kind &&
    ((currentNearby.poi && currentNearby.poi.id === currentNearbyP2.poi?.id) ||
      (currentNearby.entity && currentNearby.entity.id === currentNearbyP2.entity?.id));
  const showP2Prompt = sameAsP1 ? null : currentNearbyP2;
  const key2 = interactionKeyFor(showP2Prompt, getPadSlotForPlayer(2) !== null, true);
  if (key2 !== lastInteractKeyP2) {
    lastInteractKeyP2 = key2;
    renderInteractPromptBox(interactPromptP2El, showP2Prompt, 2, true);
  }

  // If the inspected wild creature despawned or vanished, fall back gracefully to HERO tab
  if (inspectedWildEntityId !== null && !world.entities.has(inspectedWildEntityId)) {
    inspectedWildEntityId = null;
    if (editorOpen && editorTarget === 'wild') {
      editorTarget = 'p1';
      loadEditorForCurrentTarget({ resetScroll: true });
    } else {
      updateSidebarChrome();
    }
  }

  // Fallen checkpoint respawn banner triggers only once ALL human explorers are KO'd
  const allDown = players.every((p) => !p.alive);
  if (!exploreFallen && allDown) {
    exploreFallen = true;
    victoryBannerEl.hidden = false;
    const url = portraitUrls.get(p1Entry.id);
    if (url) {
      victoryAvatarEl.src = url;
      victoryAvatarEl.hidden = false;
    } else {
      victoryAvatarEl.hidden = true;
    }
    victorySubEl.textContent = coop ? 'BOTH EXPLORERS DOWN' : 'WILDERNESS KNOCKOUT';
    victoryTitleEl.textContent = 'Fallen on the Trail';
    victoryRematchBtn.textContent = 'Respawn at Camp';
    victoryRosterBtn.textContent = 'Arena Mode';
  }
}

function updateCombatHud(overlays: ReturnType<ArenaRenderer['syncAndRender']>): void {
  const inExplore = screenMode === 'explore';
  const f1 = inExplore ? (world.getPlayer(1) ?? undefined) : fighter1Id !== null ? world.entities.get(fighter1Id) : undefined;
  const f2 = inExplore ? (world.getPlayer(2) ?? undefined) : fighter2Id !== null ? world.entities.get(fighter2Id) : undefined;
  const twoPlayer = isTwoPlayerActive();

  updateFighterHud(
    f1,
    p1HpFill,
    p1PoiseFill,
    p1BadgeEl,
    isSpectating() ? 'AI 1' : twoPlayer ? '1P' : 'YOU',
  );
  if (inExplore) {
    p2CoopCardEl.hidden = !f2;
    if (f2) {
      updateFighterHud(f2, p2CoopHpFill, p2CoopPoiseFill, p2CoopBadgeEl, '2P');
    }
  } else {
    updateFighterHud(
      f2,
      p2HpFill,
      p2PoiseFill,
      p2BadgeEl,
      arenaMode === 'ai-ai' ? 'AI 2' : arenaMode === '1p-2p' ? '2P' : 'CPU',
    );
  }

  hudBottomEl.classList.toggle('two-player', twoPlayer);
  updateAbilityBarInstance(p1BarState, f1, getLiveEntryView(p1Entry).color, getPadSlotForPlayer(1) !== null);
  updateAbilityBarInstance(
    p2BarState,
    twoPlayer ? f2 : undefined,
    getLiveEntryView(p2Entry).color,
    getPadSlotForPlayer(2) !== null,
  );
  updateMiniCooldownChips(p1MiniCdsEl, f1);
  if (!inExplore) {
    updateMiniCooldownChips(p2MiniCdsEl, f2);
  }

  if (!inExplore && !matchEnded && f1 && f2 && (!f1.alive || !f2.alive)) {
    matchEnded = true;
    const p1Pad = getPadSlotForPlayer(1);
    const p2Pad = getPadSlotForPlayer(2);
    if (p1Pad !== null) gamepads.rumble(p1Pad, 0.7, 0.5, 240);
    if (p2Pad !== null) gamepads.rumble(p2Pad, 0.7, 0.5, 240);

    const winnerToast =
      !f1.alive && !f2.alive
        ? '⚔️ Double Knockout — Draw!'
        : f1.alive
          ? `🏆 ${f1.name} Wins! (${arenaMode === 'ai-ai' ? 'AI 1' : '1P'})`
          : `🏆 ${f2.name} Wins! (${arenaMode === 'ai-ai' ? 'AI 2' : arenaMode === '1p-2p' ? '2P' : 'CPU'})`;

    enterSelectScreen();
    showToast(winnerToast, 3200);
    return;
  }

  overlayEl.innerHTML = '';
  for (const item of overlays) {
    if (item.kind === 'player-tag' && item.playerSlot) {
      const el = document.createElement('div');
      el.className = `player-marker p${item.playerSlot}` + (item.downed ? ' downed' : '');
      el.textContent = item.downed && inExplore ? `✚ REVIVE ${item.playerSlot}P` : `${item.playerSlot}P`;
      el.style.left = `${item.x}px`;
      el.style.top = `${item.y}px`;
      overlayEl.appendChild(el);
      continue;
    }

    if (inExplore && item.kind === 'health' && item.entityId !== undefined) {
      if (world.isHumanPlayer(item.entityId)) continue;
      const ent = world.entities.get(item.entityId);
      if (!ent || !ent.alive) continue;
      const isHostile = item.disposition === 'enemy' || (item.disposition === 'neutral' && item.provoked);
      const cls = item.recruited ? 'ally' : isHostile ? 'enemy' : (item.disposition ?? 'neutral');
      const tag = document.createElement('div');
      tag.className = 'wild-tag' + (item.isBoss ? ' boss' : '');
      tag.title = `Click to inspect ${ent.name}'s SCL code`;
      const star = item.recruited ? '★ ' : item.isBoss ? '☠ ' : '';
      const showHp = isHostile || item.recruited || (item.hpRatio ?? 1) < 0.99;
      tag.innerHTML =
        `<div class="wild-tag-pill"><span class="wild-dot ${cls}"></span><span>${star}${escapeHtml(item.name ?? ent.name)}</span></div>` +
        (showHp
          ? `<div class="wild-hp"><div class="wild-hp-fill ${cls}" style="width:${Math.max(0, (item.hpRatio ?? 1) * 100).toFixed(1)}%"></div></div>`
          : '');
      tag.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        inspectWildCreature(ent);
      });
      tag.style.left = `${item.x}px`;
      tag.style.top = `${item.y}px`;
      overlayEl.appendChild(tag);
      continue;
    }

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

  statusEl.textContent = inExplore && openWorld
    ? `${renderer.backendLabel()} • ${openWorld.loadedChunks.size} chunks • ${world.entities.size} beings • seed ${worldSeed >>> 0}`
    : `${renderer.backendLabel()} • ${world.entities.size} beings • ` +
      `${world.projectiles.size} proj • tick ${world.tick}`;
}

// ── Main Loop ────────────────────────────────────────────────────────────

const TRACK_SLACK = 0.1; // s the film may differ from its soundtrack before it follows it
let accum = 0;
let lastNow = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - lastNow) * 0.001));
  lastNow = now;
  accum += dt;

  // Poll W3C Gamepad API once per frame (latches rising-edge presses so 120Hz displays never drop inputs!)
  const gpPoll = gamepads.poll(dt);
  if (gpPoll.changed) {
    handleGamepadConnectionChange(gpPoll.connectedCount, gpPoll.prevConnectedCount);
  }

  // Re-render any edited portraits BEFORE drawing the live scene (zero viewport flicker!)
  flushDirtyPortraits();

  if (screenMode === 'cutscene') {
    const sc = world.blueprints.scenes.get(selectedScene.id);
    if (sc && cutscenePlaying && !cutsceneScrubbing) {
      const prev = cutsceneTime;
      const includeStart = cutscenePrevTime < 0;
      cutsceneTime += dt;
      // The soundtrack keeps its own time. A slow frame (dt is capped) lets the film fall behind it,
      // and the film catches up to the sound rather than the sound being sent back, which is heard as a cut.
      const heard = audio.trackTime();
      if (heard !== null && Math.abs(heard - cutsceneTime) > TRACK_SLACK) cutsceneTime = heard;
      if (cutsceneTime >= sc.duration) {
        if (cutsceneLoop) {
          cutsceneTime = 0;
          cutscenePrevTime = -1;
          audio.syncTrack(0, true);
        } else if (cutscenePlayAll && !cutsceneClean && !editorOpen && nextFilm()) {
          enterCutsceneMode(nextFilm()!, { startTime: 0, autoplay: true });
          return;
        } else {
          cutsceneTime = sc.duration;
          cutscenePlaying = false;
          audio.syncTrack(cutsceneTime, false);
        }
      } else {
        if (!audio.hasActiveTrack()) {
          const cues = collectAudioCuesInRange(sc, prev, cutsceneTime, includeStart);
          for (const c of cues) {
            const snd = world.blueprints.sounds.get(c.soundId);
            if (snd) audio.play(snd, c.pitch, c.gain);
          }
        }
        audio.syncTrack(cutsceneTime, true);
        cutscenePrevTime = cutsceneTime;
      }
      renderCurrentCutsceneFrame();
    }
    return;
  }

  if (screenMode === 'select') {
    handleSelectMenuEvents(gpPoll.menuEvents);
    // Clear combat latches while browsing the roster so pressing A doesn't auto-jump on fight frame 1
    gamepads.clearLatched();
    let steps = 0;
    while (accum >= SIM_DT && steps < 4) {
      world.stepIdlePreview();
      accum -= SIM_DT;
      steps++;
    }
    renderer.syncAndRender(world, [], dt);
    return;
  }

  // Handle gamepad meta buttons (LB interact, Back inspect SCL, Start retry/respawn)
  if (!isTyping()) {
    for (const playerSlot of [1, 2] as const) {
      const padSlot = getPadSlotForPlayer(playerSlot);
      if (padSlot === null) continue;
      const meta = gamepads.consumeMetaActions(padSlot);
      if (meta.start && !victoryBannerEl.hidden) {
        victoryRematchBtn.click();
        continue;
      }
      if (screenMode === 'explore' && openWorld) {
        if (meta.interact) {
          triggerExploreInteract(undefined, playerSlot);
        }
        if (meta.inspect) {
          const actor = world.getPlayer(playerSlot);
          const near = playerSlot === 2 ? currentNearbyP2 : currentNearby;
          const target =
            (near?.kind === 'creature' ? near.entity : null) ??
            openWorld.findNearestInspectableCreature(world, 14.0, actor);
          if (target) inspectWildCreature(target);
          else showToast('Walk closer to a wild creature to inspect its SCL code!', 2200);
        }
      }
    }
  }

  updateCombatCameraTurn(dt);
  // Only consume one-shot queued presses when at least one 60Hz sim tick actually runs
  // (prevents dropping ~50% of clicks/keypresses/controller taps on 120Hz+ displays!).
  if (accum >= SIM_DT) {
    const [in1, in2] = consumePlayerInputsForTick();
    let consumed = false;
    let steps = 0;
    while (accum >= SIM_DT && steps < 4) {
      const s1 = consumed ? { ...in1, jump: false, dash: false, primary: false, secondary: false, use: false } : in1;
      const s2 = consumed ? { ...in2, jump: false, dash: false, primary: false, secondary: false, use: false } : in2;
      world.step(s1, s2);
      consumed = true;
      accum -= SIM_DT;
      steps++;
    }
  }

  const events = world.drainEvents();
  const p1Ent = world.getPlayer(1);
  const p2Ent = world.getPlayer(2);
  const p1PadSlot = getPadSlotForPlayer(1);
  const p2PadSlot = getPadSlotForPlayer(2);
  for (const ev of events) {
    if (ev.kind === 'sound') {
      const s = world.blueprints.sounds.get(ev.soundId);
      if (s) audio.play(s, ev.pitch, ev.gain);
    } else if (ev.kind === 'damage-number') {
      const strong = ev.crit ? 0.55 : 0.18;
      const weak = ev.crit ? 0.65 : 0.26;
      const dur = ev.crit ? 145 : 70;
      if (p1PadSlot !== null && p1Ent && Math.hypot(ev.x - p1Ent.x, ev.z - p1Ent.z) < 3.4) {
        gamepads.rumble(p1PadSlot, strong, weak, dur);
      }
      if (p2PadSlot !== null && p2Ent && Math.hypot(ev.x - p2Ent.x, ev.z - p2Ent.z) < 3.4) {
        gamepads.rumble(p2PadSlot, strong, weak, dur);
      }
    } else if (ev.kind === 'scene-control') {
      if (ev.action === 'play' && ev.sceneId) {
        const preset = findScenePreset(ev.sceneId) ?? selectedScene;
        enterCutsceneMode(preset, { startTime: ev.startTime, autoplay: true });
        return;
      } else if (ev.action === 'stop') {
        exitCutsceneMode();
        return;
      }
    } else if (ev.kind === 'shake' && ev.intensity >= 0.45) {
      const s = Math.min(0.65, ev.intensity * 0.6);
      if (p1PadSlot !== null) gamepads.rumble(p1PadSlot, s, s * 0.8, 120);
      if (p2PadSlot !== null) gamepads.rumble(p2PadSlot, s, s * 0.8, 120);
    }
  }

  let exploreBiome: keyof typeof BIOME_PALETTES | null = null;
  if (screenMode === 'explore' && openWorld) {
    openWorld.enforceCoopTether(world);
    const players = world.getPlayers();
    const living = players.filter((p) => p.alive);
    const focus = living.length > 0 ? living : players;
    if (focus.length > 0) {
      let ax = 0;
      let az = 0;
      for (const p of focus) { ax += p.x; az += p.z; }
      ax /= focus.length;
      az /= focus.length;
      const upd = openWorld.update(world, ax, az, {
        maxSpawns: 1,
        rosterSourceLookup,
      });
      exploreBiome = upd.currentBiome;
      if (upd.newlyDiscovered.length > 0) {
        const poi = upd.newlyDiscovered[0];
        showToast(`★ Discovered: ${poi.name}`, 3200);
      }
      renderer.syncOpenWorld(openWorld, 3);
    }
  }

  const overlays = renderer.syncAndRender(world, events, dt);
  if (exploreBiome) {
    updateExploreHud(exploreBiome);
  }
  updateCombatHud(overlays);
}

async function boot(): Promise<void> {
  // The menu is up while the renderer starts, so the page answers at once.
  const picking = opensOnMenu
    ? showStartMenu(startMenuEl, SCENE_PRESETS, () => audio.unlock())
    : null;
  await renderer.init();
  loadAllRosterBlueprints();

  // Detect any already-plugged-in gamepads on launch so 2-pad setups boot straight into 2P!
  const initPoll = gamepads.poll(0);
  if (initPoll.connectedCount >= 2 && !startAiVsAi) {
    arenaMode = '1p-2p';
  }
  updateGamepadBadges();

  // The balloons are lettered on a canvas, which doesn't wait for a font by itself.
  await Promise.all(BUBBLE_FONTS.map((f) => document.fonts.load(f))).catch(() => {});

  const picked = picking ? await picking : null;
  startMenuEl.hidden = true;
  const pickedFilm = picked?.kind === 'film' ? findScenePreset(picked.id) : undefined;
  if (pickedFilm) {
    enterCutsceneMode(pickedFilm, { startTime: 0, autoplay: true, returnTo: 'explore' });
  } else if (picked?.kind === 'arena') {
    generateAllPortraitsNow();
    enterSelectScreen();
  } else if (paramScene) {
    const startSec =
      paramSceneTime !== null && Number.isFinite(Number(paramSceneTime))
        ? Math.max(0, Number(paramSceneTime))
        : 0;
    enterCutsceneMode(selectedScene, {
      startTime: startSec,
      autoplay: paramAutoplay,
      returnTo: 'explore',
    });
    if (paramEdit === 'scene' || paramEdit === 'repl') {
      openEditor(paramEdit);
    }
  } else if (startInFight) {
    startMatch();
    if (paramEdit === 'p1' || paramEdit === 'p2' || paramEdit === 'world' || paramEdit === 'repl') {
      openEditor(paramEdit);
    }
    if (simTicksParam > 0) {
      for (let i = 0; i < simTicksParam; i++) world.step(EMPTY_PLAYER_INPUT);
    }
    const events = world.drainEvents();
    const overlays = renderer.syncAndRender(world, events, SIM_DT);
    updateCombatHud(overlays);
  } else if (startInArena) {
    generateAllPortraitsNow();
    enterSelectScreen();
    if (paramEdit === 'p1' || paramEdit === 'p2' || paramEdit === 'world') {
      openEditor(paramEdit);
    }
  } else {
    // Pre-warm cel-shaded avatar portraits & roster meshes for instant Hero swaps and rare wild encounters
    generateAllPortraitsNow();
    startExplore();
    if (paramEdit === 'p1' || paramEdit === 'repl') {
      openEditor(paramEdit);
    }
    const player = world.getPlayer();
    const overlays = renderer.syncAndRender(world, [], SIM_DT);
    if (openWorld && player) {
      const upd = openWorld.update(world, player.x, player.z, { maxSpawns: 0, rosterSourceLookup });
      updateExploreHud(upd.currentBiome);
    }
    updateCombatHud(overlays);
  }

  exposeWindowGlobals();
  exposeCutsceneApi();
  (window as unknown as { __SCL_READY__?: boolean }).__SCL_READY__ = true;

  lastNow = performance.now();
  if (!(startInFight && simTicksParam > 0)) {
    requestAnimationFrame(frame);
  }
}

void boot();
