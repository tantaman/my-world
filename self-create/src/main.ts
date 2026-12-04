import { formatDiagnostic, prStr } from './lang/index.ts';
import type { Span } from './lang/index.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, SIM_DT } from './sim/index.ts';
import type { Entity, PlayerInput } from './sim/index.ts';
import { ArenaRenderer } from './render/index.ts';
import { ProceduralAudio } from './audio/synth.ts';
import { ROSTER, SHARED_AUDIO_SCL, findRosterEntry } from './roster.ts';
import type { RosterEntry } from './roster.ts';
import { DEFAULT_WORLD_PRESET, WORLD_PRESETS, findWorldPreset } from './world-map.ts';
import type { WorldPreset } from './world-map.ts';
import { buildFighterReadme, buildStarterFighterSource, buildWorldReadme } from './scl-readme.ts';
import { SclEditor } from './ui/scl-editor.ts';
import { extractPrimaryHexColor } from './ui/scl-highlight.ts';
import { MinimapRenderer } from './ui/minimap.ts';
import { BIOME_PALETTES, OpenWorldManager, sampleTerrainHeight } from './world/index.ts';
import type { NearbyInteraction } from './world/index.ts';

const params = new URLSearchParams(location.search);
const forceWebGL = params.has('webgl');
const startInFight = params.has('fight');
const startAiVsAi = params.has('ai');
const paramP1 = params.get('p1');
const paramP2 = params.get('p2');
const paramMap = params.get('map');
const paramEdit = params.get('edit'); // 'p1' | 'p2' | 'world' | 'repl'
const paramView = params.get('view'); // 'vs' | 'solo'
const paramSeed = params.get('seed');
const startInArena =
  !params.has('explore') &&
  (params.has('arena') || params.has('map') || paramEdit === 'world' || paramEdit === 'p1' || paramEdit === 'p2');
const simTicksParam = Number(params.get('ticks') ?? '0');

const layoutEl = document.getElementById('layout')!;
const stageWrapEl = document.getElementById('stage-wrap')!;
const viewportEl = document.getElementById('viewport')!;
const overlayEl = document.getElementById('overlays')!;
const selectTopEl = document.getElementById('select-top')!;
const backExploreBtn = document.getElementById('back-explore-btn') as HTMLButtonElement;
const mapSwitchEl = document.getElementById('map-switch')!;
const selectEditBtn = document.getElementById('select-edit-btn') as HTMLButtonElement;
const previewOrbitHintEl = document.getElementById('preview-orbit-hint')!;
const vsBadgeEl = document.getElementById('vs-badge')!;
const selectDeckEl = document.getElementById('select-deck')!;
const slotP1El = document.getElementById('slot-p1')!;
const slotP2El = document.getElementById('slot-p2')!;
const rosterGridEl = document.getElementById('roster-grid')!;
const mode1pBtn = document.getElementById('mode-1p') as HTMLButtonElement;
const modeAiBtn = document.getElementById('mode-ai') as HTMLButtonElement;
const fightBtn = document.getElementById('fight-btn') as HTMLButtonElement;
const randomBtn = document.getElementById('random-btn') as HTMLButtonElement;
const newFighterBtn = document.getElementById('new-fighter-btn') as HTMLButtonElement;

const hudTopEl = document.getElementById('hud-top')!;
const hudBottomEl = document.getElementById('hud-bottom')!;
const abilityBarEl = document.getElementById('ability-bar')!;
const statusEl = document.getElementById('status')!;
const controlsHintEl = document.getElementById('controls-hint')!;
const p1HudAvatarEl = document.getElementById('p1-hud-avatar') as HTMLImageElement;
const p1NameEl = document.getElementById('p1-name')!;
const p1BadgeEl = document.getElementById('p1-badge')!;
const p1HpFill = document.getElementById('p1-hp-fill')!;
const p1PoiseFill = document.getElementById('p1-poise-fill')!;
const p1MiniCdsEl = document.getElementById('p1-mini-cds')!;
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
const heroPickerCloseBtn = document.getElementById('hero-picker-close') as HTMLButtonElement;
const heroPickerGridEl = document.getElementById('hero-picker-grid')!;
const interactPromptEl = document.getElementById('interact-prompt')!;

const victoryBannerEl = document.getElementById('victory-banner')!;
const victoryAvatarEl = document.getElementById('victory-avatar') as HTMLImageElement;
const victoryTitleEl = document.getElementById('victory-title')!;
const victorySubEl = document.getElementById('victory-sub')!;
const victoryRematchBtn = document.getElementById('victory-rematch') as HTMLButtonElement;
const victoryRosterBtn = document.getElementById('victory-roster') as HTMLButtonElement;

const exploreModeBtn = document.getElementById('explore-mode-btn') as HTMLButtonElement;
const rosterBtn = document.getElementById('roster-btn') as HTMLButtonElement;
const heroPickBtn = document.getElementById('hero-pick-btn') as HTMLButtonElement;
const newSeedBtn = document.getElementById('new-seed-btn') as HTMLButtonElement;
const rematchBtn = document.getElementById('rematch-btn') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const consoleToggleBtn = document.getElementById('console-toggle-btn') as HTMLButtonElement;

const sidebarEl = document.getElementById('sidebar')!;
const sidebarResizerEl = document.getElementById('sidebar-resizer')!;
const tabP1Btn = document.getElementById('tab-p1') as HTMLButtonElement;
const tabP2Btn = document.getElementById('tab-p2') as HTMLButtonElement;
const tabWildBtn = document.getElementById('tab-wild') as HTMLButtonElement;
const tabWorldBtn = document.getElementById('tab-world') as HTMLButtonElement;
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
const minimap = new MinimapRenderer(minimapCanvas);

// ── Screen, Roster, Portrait & Live Editor State ─────────────────────────

type ScreenMode = 'explore' | 'select' | 'fight';
type EditorTarget = 'p1' | 'p2' | 'wild' | 'world' | 'repl';
type StatusTone = 'ok' | 'pending' | 'warn' | 'err';

const LIVE_DEBOUNCE_MS = 220;
const DEFAULT_REPL_SNIPPET =
  `;; Live SCL REPL — run arbitrary scripts live in the world (⌘↵)\n` +
  `;; Switch to the 1P or WILD tab above to live-edit a character's full blueprint.\n` +
  `(world/spawn :being/shutter-bug {:at [5 0 -2] :faction :enemy :tag :bonus})\n`;

let screenMode: ScreenMode = 'explore';
let aiVsAi = startAiVsAi;
let activeSlot: 1 | 2 = 1;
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
let lastInteractKey = '';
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
  return screenMode === 'fight' && aiVsAi;
}

function isPlayableMode(): boolean {
  return screenMode === 'fight' || screenMode === 'explore';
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
  };
  win.__SCL_WORLD__ = world;
  win.__SCL_RENDERER__ = renderer;
  win.__SCL_OPEN_WORLD__ = openWorld;
}

let editorOpen = false;
let editorTarget: EditorTarget = 'p1';
let livePreviewEnabled = true;
let editorFocusSolo = paramView !== 'vs';
let liveDebounceTimer: number | null = null;
let lastErrorSpan: Span | null = null;
let replDraft = DEFAULT_REPL_SNIPPET;
let selectedWorld: WorldPreset = findWorldPreset(paramMap) ?? DEFAULT_WORLD_PRESET;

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
  if (ent.id === world.playerId) return;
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
  if (u2) p2HudAvatarEl.src = u2;
  p1NameEl.textContent = v1.name;
  p1HpFill.style.background = v1.color;
  p2NameEl.textContent = v2.name;
  p2HpFill.style.background = v2.color;
  if (screenMode === 'explore') {
    controlsHintEl.innerHTML =
      `<kbd>WASD</kbd> Move &nbsp;•&nbsp; <kbd>F</kbd> Talk/Rest &nbsp;•&nbsp; <kbd>I</kbd> Code &nbsp;•&nbsp; <kbd>Q/R</kbd> Cam`;
  } else if (!aiVsAi) {
    controlsHintEl.innerHTML =
      `<kbd>WASD</kbd> Move &nbsp;•&nbsp; <kbd>Space</kbd> Jump &nbsp;•&nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Cam`;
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
  const p1Label = isSpectating() ? 'AI1' : inExplore ? 'HERO' : '1P';
  const p2Label = isSpectating() ? 'AI2' : '2P';
  const wildEnt = inExplore ? activeWildEntity() : null;

  tabP1Btn.className = 'ed-tab' + (editorTarget === 'p1' ? ' active-p1' : '');
  tabP1Btn.innerHTML =
    `<span class="ed-tab-chip p1">${p1Label}</span>` +
    `<span class="ed-tab-name">${escapeHtml(v1.name)}</span>` +
    (hasAnyChangeFor(p1Entry) ? `<span class="ed-tab-mod" title="Modified"></span>` : '');

  tabP2Btn.hidden = inExplore;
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

  tabWorldBtn.hidden = inExplore;
  tabWorldBtn.className = 'ed-tab' + (editorTarget === 'world' ? ' active-world' : '');
  tabWorldBtn.innerHTML =
    `<span class="ed-tab-chip world">MAP</span>` +
    `<span class="ed-tab-name">${escapeHtml(selectedWorld.shortName)}</span>` +
    (hasAnyWorldChange() ? `<span class="ed-tab-mod" title="Modified"></span>` : '');
  renderMapSwitch();

  tabConsoleBtn.hidden = screenMode === 'select';
  tabConsoleBtn.className = 'ed-tab' + (editorTarget === 'repl' ? ' active-repl' : '');

  const isRepl = editorTarget === 'repl';
  const isWorld = editorTarget === 'world';
  const isWild = editorTarget === 'wild';
  liveToggleBtn.hidden = isRepl;
  liveToggleBtn.className = 'sm-btn' + (livePreviewEnabled ? ' on' : '');
  liveToggleBtn.innerHTML = `<span class="live-dot"></span><span>${livePreviewEnabled ? 'Live' : 'Manual'}</span>`;

  previewViewBtn.hidden = screenMode !== 'select' || isRepl || isWorld;
  previewViewBtn.className = 'sm-btn' + (editorFocusSolo ? '' : ' vs');
  previewViewBtn.textContent = editorFocusSolo ? 'View: Solo' : 'View: VS';

  saveWildBtn.hidden = !(isWild && wildEnt && !findAnyRosterEntry(wildEnt.blueprintId));

  const entry = activeEditedEntry();
  const changed = isWorld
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
    setEditorStatus(
      'ok',
      `Evaluated in ${ms}ms • ${res.fuelUsed.toLocaleString()} fuel`,
      `=> ${prStr(res.value)}`,
    );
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

  const cornerTag = isP1 ? (aiVsAi ? 'AI 1' : '1P') : (aiVsAi ? 'AI 2' : '2P');
  const pickHint = isActive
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
  mode1pBtn.className = 'mode-btn' + (!aiVsAi ? ' active' : '');
  modeAiBtn.className = 'mode-btn' + (aiVsAi ? ' active' : '');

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
    const p1Tag = isP1 ? `<span class="rt-badge p1">${aiVsAi ? 'AI1' : '1P'}</span>` : '';
    const p2Tag = isP2 ? `<span class="rt-badge p2">${aiVsAi ? 'AI2' : '2P'}</span>` : '';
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
  heroPickerGridEl.innerHTML = '';
  for (const entry of allRoster()) {
    const view = getLiveEntryView(entry);
    const url = capturePortrait(entry);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hp-card' + (entry.id === p1Entry.id ? ' active' : '');
    btn.style.background = `${view.color}33`;
    btn.title = `${view.name} (${view.role})`;
    btn.innerHTML = `
      ${url ? `<img src="${url}" alt="${escapeHtml(view.name)}">` : ''}
      <span>${escapeHtml(view.name)}</span>
    `;
    btn.addEventListener('click', () => {
      swapExploreHero(entry);
      toggleHeroPicker(false);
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

function swapExploreHero(entry: RosterEntry): void {
  if (screenMode !== 'explore') {
    p1Entry = entry;
    return;
  }
  audio.unlock();
  if (editorOpen && editorTarget === 'p1') saveActiveDraft();
  const prev = world.getPlayer();
  const at: readonly [number, number, number] = prev
    ? [prev.x, prev.y, prev.z]
    : [0, sampleTerrainHeight(worldSeed, 0, 2.0), 2.0];
  const yawDeg = prev ? (prev.yaw * 180) / Math.PI : 180;
  const hpRatio = prev && prev.alive ? Math.max(0.25, prev.hp / Math.max(1, prev.maxHp)) : 1;
  if (prev) world.entities.delete(prev.id);

  p1Entry = entry;
  const next = world.spawnBeing(entry.id, {
    at,
    yawDeg,
    isPlayer: true,
    faction: 'player',
    tag: 'player',
  });
  next.hp = Math.min(next.maxHp, Math.max(1, Math.round(next.maxHp * hpRatio)));
  fighter1Id = next.id;
  exploreFallen = false;
  victoryBannerEl.hidden = true;

  if (dirtyPortraits.has(entry.id)) {
    capturePortrait(entry, true);
    dirtyPortraits.delete(entry.id);
  } else {
    capturePortrait(entry);
  }
  syncFightHeaderMeta();
  if (editorOpen && editorTarget === 'p1') {
    loadEditorForCurrentTarget({ resetScroll: true });
  } else {
    updateSidebarChrome();
  }
  showToast(`Switched explorer to ${getLiveEntryView(entry).name}!`, 2200);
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
  partyListEl.hidden = true;
  partyListEl.innerHTML = '';
  interactPromptEl.hidden = true;
  interactPromptEl.innerHTML = '';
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
  lastInteractKey = '';
  lastPartySig = '';
  exploreFallen = false;
  heroPickerOpen = false;
  if (editorTarget === 'wild') {
    editorTarget = 'p1';
  }
}

function startExplore(newSeed?: number, opts: { announceSeed?: boolean } = {}): void {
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
  lastInteractKey = '';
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
    isPlayer: true,
    faction: 'player',
    tag: 'player',
  });
  fighter1Id = player.id;
  fighter2Id = null;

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

  if (editorTarget === 'p2' || editorTarget === 'world' || editorTarget === 'wild') {
    editorTarget = 'p1';
  }
  syncFightHeaderMeta();
  updateSidebarChrome();
  if (editorOpen) {
    loadEditorForCurrentTarget({ resetScroll: false });
  }
  if (opts.announceSeed) {
    showToast(`🌲 New wilderness seed #${worldSeed >>> 0}`, 2800);
  }
}

function triggerExploreInteract(target?: NearbyInteraction | null): void {
  if (screenMode !== 'explore' || !openWorld) return;
  const t = target ?? currentNearby ?? openWorld.findNearestInteractable(world);
  if (!t) return;
  audio.unlock();
  const msg = openWorld.interact(world, t);
  if (msg) {
    showToast(msg, 3400);
  }
  lastInteractKey = '';
  lastPartySig = '';
}

function enterSelectScreen(): void {
  if (editorOpen) saveActiveDraft();
  clearQueuedInputs();
  leaveExploreMode();
  screenMode = 'select';
  matchEnded = false;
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
  world.hitstopTicks = 0;
  world.drainEvents();
  renderer.clearVfx();
  renderer.previewMode = false;
  renderer.worldOverviewMode = false;
  renderer.previewFocusEntityId = null;
  renderer.cameraYaw = aiVsAi ? 0.28 : 0.26;
  renderer.cameraPitch = aiVsAi ? 0.44 : 0.44;
  renderer.cameraDist = aiVsAi ? 15.6 : 13.8;

  const sp = world.activeWorld?.spawns;
  const f1Sp = aiVsAi
    ? (sp?.ai1 ?? { at: [-4.2, 0, 0] as const, yawDeg: 90 })
    : (sp?.p1 ?? { at: [0, 0, 4.8] as const, yawDeg: 180 });
  const f2Sp = aiVsAi
    ? (sp?.ai2 ?? { at: [4.2, 0, 0] as const, yawDeg: -90 })
    : (sp?.p2 ?? { at: [0, 0, -4.2] as const, yawDeg: 0 });

  const f1 = world.spawnBeing(p1Entry.id, {
    at: f1Sp.at,
    yawDeg: f1Sp.yawDeg,
    isPlayer: !aiVsAi,
    faction: 'player',
    tag: 'fighter-1',
  });
  const f2 = world.spawnBeing(p2Entry.id, {
    at: f2Sp.at,
    yawDeg: f2Sp.yawDeg,
    isPlayer: false,
    faction: 'enemy',
    tag: 'fighter-2',
  });
  fighter1Id = f1.id;
  fighter2Id = f2.id;

  if (aiVsAi) {
    controlsHintEl.innerHTML =
      `<strong>Spectator Mode (AI vs AI)</strong> &nbsp;•&nbsp; <kbd>Q</kbd>/<kbd>R</kbd> Orbit &nbsp; <kbd>Scroll</kbd> Zoom`;
  }
  syncFightHeaderMeta();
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
mode1pBtn.addEventListener('click', () => { aiVsAi = false; updateSidebarChrome(); renderRosterUi(); });
modeAiBtn.addEventListener('click', () => { aiVsAi = true; updateSidebarChrome(); renderRosterUi(); });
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
});

consoleToggleBtn.addEventListener('click', () => {
  if (editorOpen) closeEditor();
  else openEditor('p1', { focusEditor: true });
});

tabP1Btn.addEventListener('click', () => switchEditorTarget('p1'));
tabP2Btn.addEventListener('click', () => switchEditorTarget('p2'));
tabWildBtn.addEventListener('click', () => switchEditorTarget('wild'));
tabWorldBtn.addEventListener('click', () => switchEditorTarget('world'));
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
}

function consumePlayerInputForTick(): PlayerInput {
  if (isSpectating()) {
    queuedJump = queuedDash = queuedPrimary = queuedSecondary = queuedUse = false;
    return EMPTY_PLAYER_INPUT;
  }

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

let builtPlayerBarBlueprint: Entity['blueprint'] | null = null;
let builtPlayerBarColor = '';
let playerAbilitySlots: PlayerAbilitySlotDom[] = [];
const miniCdCache = new WeakMap<HTMLElement, { blueprint: Entity['blueprint'] | null; chips: MiniCdChipDom[] }>();

function resetAbilityHudCaches(): void {
  builtPlayerBarBlueprint = null;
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

const SLOT_KEY_LABELS: Record<AbilitySlotAction, string> = {
  primary: 'LMB·J',
  secondary: 'RMB·K',
  dash: 'SHIFT',
  use: 'E',
};

function resolveAbilityBindings(ent: Entity): { id: string; key: string; action: AbilitySlotAction }[] {
  return world.resolveAbilitySlots(ent).map(({ slot, id }) => ({
    id,
    key: SLOT_KEY_LABELS[slot],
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

function updatePlayerAbilityBar(ent: Entity | undefined, accentColor: string): void {
  if (isSpectating() || !ent) {
    abilityBarEl.hidden = true;
    return;
  }
  abilityBarEl.hidden = false;

  if (builtPlayerBarBlueprint !== ent.blueprint || builtPlayerBarColor !== accentColor) {
    builtPlayerBarBlueprint = ent.blueprint;
    builtPlayerBarColor = accentColor;
    playerAbilitySlots = [];
    abilityBarEl.innerHTML = '';

    for (const binding of resolveAbilityBindings(ent)) {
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
      btn.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        triggerSlotAction(binding.action);
      });
      abilityBarEl.appendChild(btn);

      playerAbilitySlots.push({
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
  for (const slot of playerAbilitySlots) {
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
  } else if (ent.hp / ent.maxHp < 0.5 && ent.id !== world.playerId) {
    badgeEl.textContent = 'PHASE 2';
    badgeEl.className = 'fh-badge phase2';
  } else {
    badgeEl.textContent = `${Math.ceil(ent.hp)} / ${ent.maxHp} • ${defaultLabel}`;
    badgeEl.className = 'fh-badge';
  }
}

function updateExploreHud(currentBiomeId: keyof typeof BIOME_PALETTES): void {
  if (!openWorld) return;
  const player = world.getPlayer();
  if (!player) return;

  minimap.render(world, openWorld);

  const pal = BIOME_PALETTES[currentBiomeId];
  radarBiomeDotEl.style.background = pal.badgeColor;
  radarBiomeNameEl.textContent = pal.name;
  radarMetaEl.textContent = `${Math.round(player.x)}, ${Math.round(-player.z)} • ★ ${openWorld.discoveredPois.size}`;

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

  // Contextual [F] / [I] interaction pill (cached by key so clicks never drop mid-frame!)
  currentNearby = openWorld.findNearestInteractable(world);
  const key = !currentNearby
    ? ''
    : currentNearby.kind === 'poi' && currentNearby.poi
      ? `poi:${currentNearby.poi.id}:${currentNearby.poi.canHeal}`
      : currentNearby.entity
        ? `ent:${currentNearby.entity.id}:${currentNearby.entity.name}:${currentNearby.entity.recruited}:${currentNearby.entity.disposition}:${currentNearby.entity.provoked}`
        : '';

  if (key !== lastInteractKey) {
    lastInteractKey = key;
    if (!currentNearby) {
      interactPromptEl.hidden = true;
      interactPromptEl.innerHTML = '';
    } else if (currentNearby.kind === 'poi' && currentNearby.poi) {
      const poi = currentNearby.poi;
      interactPromptEl.hidden = false;
      interactPromptEl.innerHTML =
        `<span class="ip-badge poi">${escapeHtml(poi.kind)}</span>` +
        `<span class="ip-name">${escapeHtml(poi.name)}</span>` +
        `<button type="button" class="ip-btn primary poi" data-ip-act="poi">[F] ${poi.canHeal ? 'Rest & Save' : 'Read'}</button>`;
      interactPromptEl.querySelector('[data-ip-act="poi"]')?.addEventListener('click', () => {
        triggerExploreInteract(currentNearby);
      });
    } else if (currentNearby.entity) {
      const ent = currentNearby.entity;
      const isHostile = ent.faction === 'enemy' || (ent.faction === 'neutral' && ent.provoked);
      const badgeCls = ent.recruited ? 'ally' : isHostile ? 'enemy' : ent.disposition;
      const badgeText = ent.recruited ? 'Ally' : isHostile ? 'Enemy' : ent.disposition;
      const talkBtn =
        ent.disposition === 'friendly'
          ? `<button type="button" class="ip-btn primary" data-ip-act="talk">[F] ${ent.recruited ? 'Dismiss' : 'Befriend'}</button>`
          : !isHostile
            ? `<button type="button" class="ip-btn" data-ip-act="talk">[F] Greet</button>`
            : '';
      interactPromptEl.hidden = false;
      interactPromptEl.innerHTML =
        `<span class="ip-badge ${badgeCls}">${badgeText}</span>` +
        `<span class="ip-name">${escapeHtml(ent.name)}</span>` +
        talkBtn +
        `<button type="button" class="ip-btn inspect" data-ip-act="inspect">[I] Code</button>`;
      interactPromptEl.querySelector('[data-ip-act="talk"]')?.addEventListener('click', () => {
        triggerExploreInteract(currentNearby);
      });
      interactPromptEl.querySelector('[data-ip-act="inspect"]')?.addEventListener('click', () => {
        inspectWildCreature(ent);
      });
    }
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

  // Fallen player checkpoint respawn banner
  if (!exploreFallen && !player.alive) {
    exploreFallen = true;
    victoryBannerEl.hidden = false;
    const url = portraitUrls.get(p1Entry.id);
    if (url) {
      victoryAvatarEl.src = url;
      victoryAvatarEl.hidden = false;
    } else {
      victoryAvatarEl.hidden = true;
    }
    victorySubEl.textContent = 'WILDERNESS KNOCKOUT';
    victoryTitleEl.textContent = 'Fallen on the Trail';
    victoryRematchBtn.textContent = 'Respawn at Camp';
    victoryRosterBtn.textContent = 'Arena Mode';
  }
}

function updateCombatHud(overlays: ReturnType<ArenaRenderer['syncAndRender']>): void {
  const inExplore = screenMode === 'explore';
  const f1 = inExplore ? (world.getPlayer() ?? undefined) : fighter1Id !== null ? world.entities.get(fighter1Id) : undefined;
  const f2 = !inExplore && fighter2Id !== null ? world.entities.get(fighter2Id) : undefined;

  updateFighterHud(f1, p1HpFill, p1PoiseFill, p1BadgeEl, isSpectating() ? 'AI 1' : 'YOU');
  if (!inExplore) {
    updateFighterHud(f2, p2HpFill, p2PoiseFill, p2BadgeEl, 'AI 2');
  }
  updatePlayerAbilityBar(f1, getLiveEntryView(p1Entry).color);
  updateMiniCooldownChips(p1MiniCdsEl, f1);
  if (!inExplore) {
    updateMiniCooldownChips(p2MiniCdsEl, f2);
  }

  if (!inExplore && !matchEnded && f1 && f2 && (!f1.alive || !f2.alive)) {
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
    if (inExplore && item.kind === 'health' && item.entityId !== undefined) {
      if (item.entityId === world.playerId) continue;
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

let accum = 0;
let lastNow = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - lastNow) * 0.001));
  lastNow = now;
  accum += dt;

  // Re-render any edited portraits BEFORE drawing the live scene (zero viewport flicker!)
  flushDirtyPortraits();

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

  updateCombatCameraTurn(dt);
  // Only consume one-shot queued presses when at least one 60Hz sim tick actually runs
  // (prevents dropping ~50% of clicks/keypresses on 120Hz+ high-refresh displays!).
  if (accum >= SIM_DT) {
    const input = consumePlayerInputForTick();
    let consumed = false;
    let steps = 0;
    while (accum >= SIM_DT && steps < 4) {
      world.step(consumed ? { ...input, jump: false, dash: false, primary: false, secondary: false, use: false } : input);
      consumed = true;
      accum -= SIM_DT;
      steps++;
    }
  }

  const events = world.drainEvents();
  for (const ev of events) {
    if (ev.kind === 'sound') {
      const s = world.blueprints.sounds.get(ev.soundId);
      if (s) audio.play(s, ev.pitch, ev.gain);
    }
  }

  let exploreBiome: keyof typeof BIOME_PALETTES | null = null;
  if (screenMode === 'explore' && openWorld) {
    const player = world.getPlayer();
    if (player) {
      const upd = openWorld.update(world, player.x, player.z, {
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
  await renderer.init();
  loadAllRosterBlueprints();

  if (startInFight) {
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
  (window as unknown as { __SCL_READY__?: boolean }).__SCL_READY__ = true;

  lastNow = performance.now();
  if (!(startInFight && simTicksParam > 0)) {
    requestAnimationFrame(frame);
  }
}

void boot();
