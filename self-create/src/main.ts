import { SclRuntime, formatDiagnostic } from './lang/index.ts';
import { compileFormParts, installFormDsl } from './ir/index.ts';
import { meshSdfParts } from './sim/index.ts';
import { StudioViewport } from './render/index.ts';
import { SCULPT_PRESETS } from './presets.ts';

const params = new URLSearchParams(location.search);
const initialPresetId = params.get('preset') ?? SCULPT_PRESETS[0].id;
const forceWebGL = params.has('webgl');
const hideUi = params.has('clean');
const urlRes = Number(params.get('res'));

const viewportEl = document.getElementById('viewport')!;
const editorEl = document.getElementById('editor') as HTMLTextAreaElement;
const presetsEl = document.getElementById('presets')!;
const statusEl = document.getElementById('status')!;
const errorEl = document.getElementById('error')!;
const runBtn = document.getElementById('run-btn') as HTMLButtonElement;
const resSelect = document.getElementById('res-select') as HTMLSelectElement;
const outlineToggle = document.getElementById('outline-toggle') as HTMLInputElement;
const turntableToggle = document.getElementById('turntable-toggle') as HTMLInputElement;
const panelToggle = document.getElementById('panel-toggle') as HTMLButtonElement;
const sidebarEl = document.getElementById('sidebar')!;

if (hideUi) {
  document.body.classList.add('clean-mode');
}

const viewport = new StudioViewport({ container: viewportEl, forceWebGL });

let activePreset = SCULPT_PRESETS.find((p) => p.id === initialPresetId) ?? SCULPT_PRESETS[0];
let resolution = Number.isFinite(urlRes) && urlRes >= 24 && urlRes <= 112 ? urlRes : activePreset.resolution;
resSelect.value = String(resolution);

function buildPresetButtons(): void {
  presetsEl.innerHTML = '';
  for (const preset of SCULPT_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn' + (preset.id === activePreset.id ? ' active' : '');
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      activePreset = preset;
      editorEl.value = preset.source.trimStart();
      if (!Number.isFinite(urlRes) || urlRes === 0) {
        resolution = preset.resolution;
        resSelect.value = String(resolution);
      }
      buildPresetButtons();
      evaluateAndRender(true);
    });
    presetsEl.appendChild(btn);
  }
}

function evaluateAndRender(autoFrame: boolean): void {
  const t0 = performance.now();
  const rt = new SclRuntime({ seed: 2026 });
  installFormDsl(rt);

  const evalRes = rt.eval(editorEl.value, { file: `${activePreset.id}.scl` });
  if (!evalRes.ok) {
    errorEl.hidden = false;
    errorEl.textContent = formatDiagnostic(evalRes.error);
    statusEl.textContent = `Error (${evalRes.phase}) • ${viewport.backendLabel()}`;
    return;
  }

  let parts;
  try {
    parts = compileFormParts(evalRes.value);
  } catch (err) {
    errorEl.hidden = false;
    const msg = err instanceof Error ? err.message : String(err);
    errorEl.textContent = msg;
    statusEl.textContent = `Validation error • ${viewport.backendLabel()}`;
    return;
  }

  const tMesh0 = performance.now();
  const meshes = meshSdfParts(parts, { resolution });
  const tMesh1 = performance.now();

  const totalTris = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  const totalNodes = parts.reduce((sum, p) => sum + p.nodeCount, 0);

  if (totalTris === 0) {
    errorEl.hidden = false;
    errorEl.textContent = 'Form evaluated to empty geometry (no surface inside bounds).';
    return;
  }

  errorEl.hidden = true;
  viewport.setSculptParts(meshes, autoFrame);
  viewport.renderOnce();

  const totalMs = Math.round(tMesh1 - t0);
  const meshMs = Math.round(tMesh1 - tMesh0);
  statusEl.textContent =
    `${viewport.backendLabel()} • ${parts.length} parts (${totalNodes} ops) • ` +
    `${totalTris.toLocaleString()} tris • ` +
    `fuel ${evalRes.fuelUsed.toLocaleString()} • ${meshMs}ms mesh (${totalMs}ms total)`;
}

runBtn.addEventListener('click', () => evaluateAndRender(false));

editorEl.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    evaluateAndRender(false);
  }
});

resSelect.addEventListener('change', () => {
  resolution = Number(resSelect.value);
  evaluateAndRender(false);
});

outlineToggle.addEventListener('change', () => {
  viewport.setOutlines(outlineToggle.checked);
  viewport.renderOnce();
});

turntableToggle.addEventListener('change', () => {
  viewport.setTurntable(turntableToggle.checked);
});

panelToggle.addEventListener('click', () => {
  sidebarEl.classList.toggle('collapsed');
  panelToggle.textContent = sidebarEl.classList.contains('collapsed') ? 'Show SCL' : 'Hide SCL';
  requestAnimationFrame(() => viewport.resize());
});

window.addEventListener('resize', () => viewport.resize());

async function boot(): Promise<void> {
  await viewport.init();
  buildPresetButtons();
  editorEl.value = activePreset.source.trimStart();
  evaluateAndRender(true);

  // Optional deterministic camera override for screenshots: ?cam=x,y,z,tx,ty,tz
  const camParam = params.get('cam');
  if (camParam) {
    const nums = camParam.split(',').map(Number);
    if (nums.length === 6 && nums.every(Number.isFinite)) {
      viewport.setCamera(nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]);
      viewport.renderOnce();
    }
  }

  (window as unknown as { __SCL_READY__?: boolean }).__SCL_READY__ = true;
}

void boot();
