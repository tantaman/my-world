import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  ShadowNodeMaterial,
  SRGBColorSpace,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { CompiledBeing, CompiledProjectile, CompiledRigPart, CompiledScene, CompiledWorld } from '../ir/index.ts';
import { evaluateCutscene, meshSdfParts } from '../sim/index.ts';
import type { Entity, EvaluatedSceneFrame, GameWorld, ProjectileEntity, WorldEvent } from '../sim/index.ts';
import { buildMeshedGeometry, createCelMaterialRig } from './cel-material.ts';
import type { CelMaterialRig } from './cel-material.ts';
import { buildWorldVisual } from './world-builder.ts';
import type { BuiltWorldVisual } from './world-builder.ts';
import { CutsceneStage } from './cutscene-stage.ts';
import { CutsceneOverlay } from './cutscene-overlay.ts';
import type { ProjectedPing } from './cutscene-overlay.ts';
import { buildChunkVisual, createOpenWorldSharedMaterials } from './terrain-mesh.ts';
import type { BuiltChunkVisual } from './terrain-mesh.ts';
import { sampleSkyColor } from '../world/index.ts';
import type { OpenWorldManager } from '../world/index.ts';

interface CachedPartMesh {
  readonly geometries: readonly BufferGeometry[];
  readonly boundsMinY: number;
}

interface CachedBeingMeshes {
  readonly blueprint: CompiledBeing;
  readonly parts: Map<string, CachedPartMesh>;
  readonly groundOffsetY: number;
  readonly bounds: readonly [number, number, number, number, number, number];
}

interface CachedProjMeshes {
  readonly blueprint: CompiledProjectile;
  readonly geometries: readonly BufferGeometry[];
}

interface EntityVisual {
  readonly root: Group;
  readonly animRoot: Group;
  readonly jointGroups: Map<string, Group>;
  readonly bodyMeshes: Mesh[];
  readonly blueprint: CompiledBeing;
  flashing: boolean;
}

interface TelegraphVisual {
  readonly group: Group;
  readonly fillMesh: Mesh;
  readonly duration: number;
  age: number;
}

interface ShockwaveVisual {
  readonly mesh: Mesh;
  readonly maxRadius: number;
  readonly mat: MeshBasicNodeMaterial;
  age: number;
  readonly duration: number;
}

interface ParticleVisual {
  readonly mesh: Mesh;
  vx: number; vy: number; vz: number;
  readonly gravity: number;
  readonly baseScale: number;
  age: number;
  readonly duration: number;
}

export interface ScreenOverlayItem {
  readonly kind: 'speech' | 'damage' | 'health' | 'player-tag';
  readonly x: number;
  readonly y: number;
  readonly text?: string;
  readonly crit?: boolean;
  readonly hpRatio?: number;
  readonly poiseRatio?: number;
  readonly staggered?: boolean;
  readonly name?: string;
  readonly entityId?: number;
  readonly disposition?: 'friendly' | 'neutral' | 'enemy';
  readonly recruited?: boolean;
  readonly provoked?: boolean;
  readonly isBoss?: boolean;
  readonly title?: string | null;
  readonly playerSlot?: 1 | 2;
  readonly downed?: boolean;
}

export class ArenaRenderer {
  readonly renderer: WebGPURenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly rig: CelMaterialRig;

  private readonly container: HTMLElement;
  private readonly beingCache = new Map<string, CachedBeingMeshes>();
  private readonly projCache = new Map<string, CachedProjMeshes>();
  private readonly entityVisuals = new Map<number, EntityVisual>();
  private readonly projVisuals = new Map<number, Group>();
  private fallbackStageGroup: Group | null = null;
  private keyLight: DirectionalLight | null = null;
  private activeWorldBlueprint: CompiledWorld | null = null;
  private activeWorldVisual: BuiltWorldVisual | null = null;
  private readonly openWorldGroup = new Group();
  private readonly chunkVisuals = new Map<string, BuiltChunkVisual>();
  private openWorldSeed: number | null = null;
  private readonly owMats = createOpenWorldSharedMaterials();
  private readonly currentSkyCol = new Color(0xe6f3fc);
  private readonly targetSkyCol = new Color(0xe6f3fc);
  private readonly cutsceneStage: CutsceneStage;
  private cutsceneActive = false;
  private prevTailCanvas: HTMLCanvasElement | null = null;
  private prevTailKey = '';

  private readonly telegraphs: TelegraphVisual[] = [];
  private readonly shockwaves: ShockwaveVisual[] = [];
  private readonly particles: ParticleVisual[] = [];
  private readonly damageNumbers: { x: number; y: number; z: number; amount: number; crit: boolean; age: number }[] = [];

  private readonly sphereGeo = new IcosahedronGeometry(1, 1);
  private readonly ringGeo = new RingGeometry(0.84, 1.0, 40);
  private readonly discGeo = new CircleGeometry(1.0, 40);

  cameraYaw = 0.25; // slight 3/4 angle
  cameraPitch = 0.44;
  cameraDist = 11.5;
  previewMode = false;
  /** Elevated 3/4 isometric diorama orbit camera used when live-editing the WORLD tab! */
  worldOverviewMode = false;
  worldOrbitYaw = 0.44;
  worldOrbitPitch = 0.56;
  worldOrbitDist = 38.0;
  /** When set in previewMode, focuses & orbits around a single fighter during live code editing. */
  previewFocusEntityId: number | null = null;
  previewOrbitYaw = 0.0;
  previewOrbitPitch = 0.20;
  previewOrbitDist = 6.2;
  /** Subtle extra horizontal distance when sidebar narrows the VS viewport. */
  previewVsDist = 12.6;
  private readonly camTarget = new Vector3(0, 1.0, 0);
  private dynamicDistBonus = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private initialized = false;
  private meshRes: number;

  constructor(opts: { container: HTMLElement; arenaRadius?: number; resolution?: number; forceWebGL?: boolean }) {
    this.container = opts.container;
    this.meshRes = opts.resolution ?? 44;

    this.renderer = new WebGPURenderer({
      antialias: true,
      forceWebGL: opts.forceWebGL ?? false,
    });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.scene = new Scene();
    this.scene.background = new Color(0xedf3fb);

    this.camera = new PerspectiveCamera(40, 1, 0.1, 160);
    this.rig = createCelMaterialRig();
    this.rig.outlineWidth.value = 0.032;
    this.cutsceneStage = new CutsceneStage(this.rig, (bp) => this.getOrBuildBeingCache(bp));
    this.scene.add(this.cutsceneStage.root);

    this.buildArenaStage(opts.arenaRadius ?? 15.0);
  }

  private buildArenaStage(radius: number): void {
    // Upper-left-front directional light matching our cel shader keyDir
    const keyLight = new DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(-14, 30, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 85;
    const ext = Math.max(26, radius + 6);
    keyLight.shadow.camera.left = -ext;
    keyLight.shadow.camera.right = ext;
    keyLight.shadow.camera.top = ext;
    keyLight.shadow.camera.bottom = -ext;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 2.5;
    this.keyLight = keyLight;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);
    this.scene.add(this.openWorldGroup);

    const stage = new Group();
    this.fallbackStageGroup = stage;
    this.scene.add(stage);

    // Fallback flat circular arena slab (hidden automatically whenever a `defworld` is active)
    const topMat = new MeshBasicNodeMaterial({ color: new Color(0xf7f8fc), toneMapped: false });
    const rimMat = new MeshBasicNodeMaterial({ color: new Color(0x28324a), toneMapped: false });
    const sideMat = new MeshBasicNodeMaterial({ color: new Color(0xdbe3f0), toneMapped: false });

    const slab = new Mesh(new CylinderGeometry(radius, radius + 0.35, 0.9, 64), sideMat);
    slab.position.y = -0.46;
    stage.add(slab);

    const floorTop = new Mesh(new CircleGeometry(radius, 64), topMat);
    floorTop.rotation.x = -Math.PI / 2;
    floorTop.position.y = -0.006;
    stage.add(floorTop);

    const outerInk = new Mesh(new RingGeometry(radius - 0.16, radius + 0.06, 64), rimMat);
    outerInk.rotation.x = -Math.PI / 2;
    outerInk.position.y = 0.004;
    stage.add(outerInk);

    const gridMat = new MeshBasicNodeMaterial({ color: new Color(0xdce5f4), toneMapped: false });
    for (const r of [radius * 0.33, radius * 0.66]) {
      const ring = new Mesh(new RingGeometry(r - 0.05, r + 0.05, 64), gridMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.001;
      stage.add(ring);
    }

    const shadowMat = new ShadowNodeMaterial({
      color: new Color(0x46526b),
      opacity: 0.18,
      transparent: true,
    });
    const shadowPlane = new Mesh(new CircleGeometry(radius, 64), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    shadowPlane.receiveShadow = true;
    stage.add(shadowPlane);

    const postGeo = new BoxGeometry(0.7, 1.0, 0.7);
    const postMat = new MeshBasicNodeMaterial({ color: new Color(0x88b4e8), toneMapped: false });
    const postInkMat = new MeshBasicNodeMaterial({ color: new Color(0x1f365c), side: BackSide, toneMapped: false });
    const capGeo = new BoxGeometry(0.84, 0.24, 0.84);
    const capMat = new MeshBasicNodeMaterial({ color: new Color(0xff9b26), toneMapped: false });

    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * (radius - 0.55);
      const pz = Math.sin(a) * (radius - 0.55);
      const postGroup = new Group();
      postGroup.position.set(px, 0, pz);
      postGroup.rotation.y = -a;

      const post = new Mesh(postGeo, postMat);
      post.position.y = 0.5;
      post.castShadow = true;
      postGroup.add(post);

      const postOutline = new Mesh(postGeo, postInkMat);
      postOutline.position.y = 0.5;
      postOutline.scale.set(1.1, 1.06, 1.1);
      postGroup.add(postOutline);

      const cap = new Mesh(capGeo, capMat);
      cap.position.y = 1.08;
      cap.castShadow = true;
      postGroup.add(cap);

      const capOutline = new Mesh(capGeo, postInkMat);
      capOutline.position.y = 1.08;
      capOutline.scale.set(1.08, 1.24, 1.08);
      postGroup.add(capOutline);

      stage.add(postGroup);
    }
  }

  /** Clears all streamed infinite-wilderness chunk meshes (when switching seed or entering Arena mode). */
  clearOpenWorldVisuals(): void {
    for (const vis of this.chunkVisuals.values()) {
      this.openWorldGroup.remove(vis.group);
      vis.dispose();
    }
    this.chunkVisuals.clear();
    this.openWorldSeed = null;
    this.openWorldGroup.visible = false;
    this.rig.fogStrength.value = 0.0;
    if (this.keyLight) {
      this.keyLight.position.set(-14, 30, 16);
      this.keyLight.target.position.set(0, 0, 0);
      this.keyLight.target.updateMatrixWorld();
    }
  }

  /** Streams cel-shaded terrain & POI chunk meshes for infinite Explore mode. */
  syncOpenWorld(manager: OpenWorldManager | null, maxBuildPerFrame = 6): void {
    if (!manager) {
      if (this.chunkVisuals.size > 0 || this.openWorldSeed !== null) {
        this.clearOpenWorldVisuals();
      }
      return;
    }

    if (this.openWorldSeed !== manager.seed) {
      this.clearOpenWorldVisuals();
      this.openWorldSeed = manager.seed;
      const [sr, sg, sb] = sampleSkyColor(manager.seed, 0, 0);
      this.currentSkyCol.setRGB(sr, sg, sb, SRGBColorSpace);
      this.scene.background = this.currentSkyCol;
      this.rig.fogColor.value.copy(this.currentSkyCol);
    }

    this.openWorldGroup.visible = true;
    if (this.fallbackStageGroup) this.fallbackStageGroup.visible = false;
    if (this.activeWorldVisual) this.activeWorldVisual.group.visible = false;

    // Dispose unloaded chunk visuals immediately
    for (const [key, vis] of [...this.chunkVisuals.entries()]) {
      if (!manager.loadedChunks.has(key)) {
        this.openWorldGroup.remove(vis.group);
        vis.dispose();
        this.chunkVisuals.delete(key);
      }
    }

    // Build newly loaded chunk visuals (amortized during running so there's zero frame hitch)
    let built = 0;
    for (const [key, chunk] of manager.loadedChunks) {
      if (this.chunkVisuals.has(key)) continue;
      const vis = buildChunkVisual(manager.seed, chunk, this.rig, this.owMats.shadowMat, this.owMats.waterMat);
      this.openWorldGroup.add(vis.group);
      this.chunkVisuals.set(key, vis);
      built++;
      if (built >= maxBuildPerFrame) break;
    }
  }

  /** Rebuilds the 3D cel-shaded world scene whenever `world.activeWorld` reference changes. */
  private syncWorldVisual(compiled: CompiledWorld | null, isOpenWorld: boolean): void {
    if (isOpenWorld) {
      if (this.fallbackStageGroup) this.fallbackStageGroup.visible = false;
      if (this.activeWorldVisual) this.activeWorldVisual.group.visible = false;
      this.rig.fogStrength.value = 1.0;
      this.rig.fogNear.value = 40.0;
      this.rig.fogFar.value = 72.0;
      return;
    }
    this.rig.fogStrength.value = 0.0;
    if (this.activeWorldVisual) this.activeWorldVisual.group.visible = true;

    if (compiled === this.activeWorldBlueprint) {
      if (compiled && this.activeWorldVisual) {
        this.scene.background = this.activeWorldVisual.skyColor;
      } else if (!compiled) {
        this.scene.background = new Color(0xedf3fb);
        if (this.fallbackStageGroup) this.fallbackStageGroup.visible = true;
      }
      return;
    }
    this.activeWorldBlueprint = compiled;

    if (this.activeWorldVisual) {
      this.scene.remove(this.activeWorldVisual.group);
      this.activeWorldVisual.dispose();
      this.activeWorldVisual = null;
    }

    if (compiled) {
      const built = buildWorldVisual(compiled, this.rig);
      this.activeWorldVisual = built;
      this.scene.add(built.group);
      this.scene.background = built.skyColor;
      if (this.fallbackStageGroup) this.fallbackStageGroup.visible = false;
    } else {
      this.scene.background = new Color(0xedf3fb);
      if (this.fallbackStageGroup) this.fallbackStageGroup.visible = true;
    }
  }

  async init(): Promise<{ backend: string }> {
    if (this.initialized) return { backend: this.backendLabel() };
    await this.renderer.init();
    this.initialized = true;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);
    this.resize();
    return { backend: this.backendLabel() };
  }

  backendLabel(): string {
    const b = (this.renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend;
    return b?.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  }

  private getOrBuildBeingCache(bp: CompiledBeing): CachedBeingMeshes {
    const existing = this.beingCache.get(bp.id);
    if (existing && existing.blueprint === bp) return existing;
    if (existing) {
      for (const pm of existing.parts.values()) {
        for (const g of pm.geometries) g.dispose();
      }
    }

    const parts = new Map<string, CachedPartMesh>();
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    const effectiveRes = bp.id.startsWith('being/wild-') ? Math.min(this.meshRes, 18) : this.meshRes;
    const walk = (part: CompiledRigPart, accX: number, accY: number, accZ: number) => {
      const px = accX + part.offset[0];
      const py = accY + part.offset[1];
      const pz = accZ + part.offset[2];
      const meshes = part.sdfParts.length > 0 ? meshSdfParts(part.sdfParts, { resolution: effectiveRes }) : [];
      const geos: BufferGeometry[] = [];
      let pMinY = Infinity;
      for (const m of meshes) {
        if (m.vertexCount === 0 || m.triangleCount === 0) continue;
        geos.push(buildMeshedGeometry(m));
        if (m.bounds[0] + px < minX) minX = m.bounds[0] + px;
        if (m.bounds[1] + py < minY) minY = m.bounds[1] + py;
        if (m.bounds[2] + pz < minZ) minZ = m.bounds[2] + pz;
        if (m.bounds[3] + px > maxX) maxX = m.bounds[3] + px;
        if (m.bounds[4] + py > maxY) maxY = m.bounds[4] + py;
        if (m.bounds[5] + pz > maxZ) maxZ = m.bounds[5] + pz;
        if (m.bounds[1] < pMinY) pMinY = m.bounds[1];
      }
      parts.set(part.id, { geometries: geos, boundsMinY: pMinY });

      for (const j of part.joints) {
        walk(j.child, px + j.at[0], py + j.at[1], pz + j.at[2]);
      }
    };

    walk(bp.body, 0, 0, 0);
    if (!Number.isFinite(minY)) {
      minX = minY = minZ = -0.5;
      maxX = maxY = maxZ = 0.5;
    }
    const groundOffsetY = -minY;
    const entry: CachedBeingMeshes = {
      blueprint: bp,
      parts,
      groundOffsetY,
      bounds: [minX, minY, minZ, maxX, maxY, maxZ],
    };
    this.beingCache.set(bp.id, entry);
    return entry;
  }

  private buildEntityVisual(ent: Entity): EntityVisual {
    const cache = this.getOrBuildBeingCache(ent.blueprint);
    const root = new Group();
    const animRoot = new Group();
    animRoot.position.y = cache.groundOffsetY;
    root.add(animRoot);

    const jointGroups = new Map<string, Group>();
    const bodyMeshes: Mesh[] = [];

    const attachPart = (part: CompiledRigPart, parent: Group) => {
      const partGroup = new Group();
      partGroup.position.set(part.offset[0], part.offset[1], part.offset[2]);
      parent.add(partGroup);

      const pm = cache.parts.get(part.id);
      if (pm) {
        for (const geo of pm.geometries) {
          const bodyMesh = new Mesh(geo, this.rig.bodyMaterial);
          bodyMesh.castShadow = true;
          bodyMesh.receiveShadow = false;
          bodyMeshes.push(bodyMesh);
          partGroup.add(bodyMesh);

          const outlineMesh = new Mesh(geo, this.rig.outlineMaterial);
          outlineMesh.castShadow = false;
          outlineMesh.receiveShadow = false;
          partGroup.add(outlineMesh);
        }
      }

      for (const j of part.joints) {
        const jGroup = new Group();
        jGroup.position.set(j.at[0], j.at[1], j.at[2]);
        partGroup.add(jGroup);
        jointGroups.set(j.id, jGroup);
        attachPart(j.child, jGroup);
      }
    };

    attachPart(ent.blueprint.body, animRoot);
    this.scene.add(root);

    return {
      root,
      animRoot,
      jointGroups,
      bodyMeshes,
      blueprint: ent.blueprint,
      flashing: false,
    };
  }

  private getOrBuildProjCache(bp: CompiledProjectile): CachedProjMeshes {
    const existing = this.projCache.get(bp.id);
    if (existing && existing.blueprint === bp) return existing;
    if (existing) {
      for (const g of existing.geometries) g.dispose();
    }
    const meshes = meshSdfParts(bp.sdfParts, { resolution: 22 });
    const geos = meshes.filter((m) => m.triangleCount > 0).map((m) => buildMeshedGeometry(m));
    const entry: CachedProjMeshes = { blueprint: bp, geometries: geos };
    this.projCache.set(bp.id, entry);
    return entry;
  }

  private handleEvent(ev: WorldEvent): void {
    if (ev.kind === 'telegraph-ring') {
      const group = new Group();
      group.position.set(ev.x, ev.y + 0.035, ev.z);
      const col = new Color(ev.color[0], ev.color[1], ev.color[2]);

      const outerMat = new MeshBasicNodeMaterial({ color: col, side: DoubleSide, transparent: true, opacity: 0.9, toneMapped: false });
      const outer = new Mesh(this.ringGeo, outerMat);
      outer.rotation.x = -Math.PI / 2;
      outer.scale.setScalar(ev.radius);
      group.add(outer);

      const fillMat = new MeshBasicNodeMaterial({ color: col, side: DoubleSide, transparent: true, opacity: 0.28, toneMapped: false });
      const fillMesh = new Mesh(this.discGeo, fillMat);
      fillMesh.rotation.x = -Math.PI / 2;
      fillMesh.position.y = -0.005;
      fillMesh.scale.setScalar(0.05);
      group.add(fillMesh);

      this.scene.add(group);
      this.telegraphs.push({ group, fillMesh, duration: ev.duration, age: 0 });
    } else if (ev.kind === 'shockwave') {
      const col = new Color(ev.color[0], ev.color[1], ev.color[2]);
      const mat = new MeshBasicNodeMaterial({ color: col, side: DoubleSide, transparent: true, opacity: 0.9, toneMapped: false });
      const mesh = new Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(ev.x, ev.y + 0.035, ev.z);
      mesh.scale.setScalar(0.2);
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, maxRadius: ev.radius, mat, age: 0, duration: 0.38 });
    } else if (ev.kind === 'burst') {
      const col = new Color(ev.color[0], ev.color[1], ev.color[2]);
      const mat = new MeshBasicNodeMaterial({ color: col, toneMapped: false });
      for (let i = 0; i < ev.count; i++) {
        const a = (i / ev.count) * Math.PI * 2 + (i % 3) * 0.3;
        const spd = 2.8 + (i % 4) * 1.4;
        const mesh = new Mesh(this.sphereGeo, mat);
        const s = 0.10 + (i % 3) * 0.04;
        mesh.position.set(ev.x, ev.y, ev.z);
        mesh.scale.setScalar(s);
        this.scene.add(mesh);
        this.particles.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 2.8 + (i % 3) * 1.6,
          vz: Math.sin(a) * spd,
          gravity: -14,
          baseScale: s,
          age: 0,
          duration: 0.35 + (i % 3) * 0.08,
        });
      }
    } else if (ev.kind === 'smoke') {
      const mat = new MeshBasicNodeMaterial({ color: new Color(0xe6ebf5), toneMapped: false });
      for (let i = 0; i < ev.count; i++) {
        const a = (i / ev.count) * Math.PI * 2;
        const spd = 0.8 + (i % 3) * 0.6;
        const mesh = new Mesh(this.sphereGeo, mat);
        const s = 0.16 + (i % 3) * 0.07;
        mesh.position.set(ev.x + Math.cos(a) * 0.25, ev.y, ev.z + Math.sin(a) * 0.25);
        mesh.scale.setScalar(s);
        this.scene.add(mesh);
        this.particles.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 1.5 + (i % 3) * 0.5,
          vz: Math.sin(a) * spd,
          gravity: 0.4,
          baseScale: s,
          age: 0,
          duration: 0.55 + (i % 3) * 0.12,
        });
      }
    } else if (ev.kind === 'shake') {
      this.shakeTime = Math.max(this.shakeTime, ev.duration);
      this.shakeIntensity = Math.max(this.shakeIntensity, ev.intensity);
    } else if (ev.kind === 'damage-number') {
      this.damageNumbers.push({ x: ev.x, y: ev.y, z: ev.z, amount: ev.amount, crit: ev.crit, age: 0 });
    }
  }

  /** Syncs Three.js scene with GameWorld state, updates VFX, renders frame, and returns screen-space overlays. */
  syncAndRender(world: GameWorld, events: readonly WorldEvent[], dt: number): ScreenOverlayItem[] {
    if (!this.initialized) return [];

    if (this.cutsceneActive) {
      this.exitCutsceneVisuals();
    }

    // 0. Sync cel-shaded 3D diorama world blueprint (rebuilds only on live world edits!)
    this.syncWorldVisual(world.activeWorld, world.openWorldMode);

    for (const ev of events) this.handleEvent(ev);

    // 1. Sync entity visuals (spawn / hot-reload / remove / apply 4-layer procedural anim poses)
    for (const [id, vis] of [...this.entityVisuals.entries()]) {
      const ent = world.entities.get(id);
      if (!ent || vis.blueprint !== ent.blueprint) {
        this.scene.remove(vis.root);
        this.entityVisuals.delete(id);
      }
    }

    for (const ent of world.entities.values()) {
      let vis = this.entityVisuals.get(ent.id);
      if (!vis) {
        vis = this.buildEntityVisual(ent);
        this.entityVisuals.set(ent.id, vis);
      }
      const cache = this.beingCache.get(ent.blueprintId);
      const groundY = cache?.groundOffsetY ?? 0;
      const pose = ent.anim.pose;

      vis.root.position.set(ent.x, ent.y, ent.z);
      vis.root.rotation.y = ent.yaw;

      vis.animRoot.position.set(
        pose.rootOffset[0],
        groundY + pose.rootOffset[1],
        pose.rootOffset[2],
      );
      vis.animRoot.rotation.set(pose.rootRot[0], pose.rootRot[1], pose.rootRot[2]);
      vis.animRoot.scale.set(pose.rootScale[0], pose.rootScale[1], pose.rootScale[2]);

      for (const [jId, angles] of pose.joints) {
        const jg = vis.jointGroups.get(jId);
        if (jg) jg.rotation.set(angles[0], angles[1], angles[2]);
      }

      // Crisp 1-frame white cartoon hit-flash!
      const shouldFlash = ent.anim.hitFlash > 0;
      if (shouldFlash !== vis.flashing) {
        vis.flashing = shouldFlash;
        const mat = shouldFlash ? this.rig.hitFlashMaterial : this.rig.bodyMaterial;
        for (const m of vis.bodyMeshes) m.material = mat;
      }
    }

    // 2. Sync projectiles
    for (const [id, group] of [...this.projVisuals.entries()]) {
      if (!world.projectiles.has(id)) {
        this.scene.remove(group);
        this.projVisuals.delete(id);
      }
    }
    for (const p of world.projectiles.values()) {
      let g = this.projVisuals.get(p.id);
      if (!g) {
        const cache = this.getOrBuildProjCache(p.blueprint);
        g = new Group();
        for (const geo of cache.geometries) {
          g.add(new Mesh(geo, this.rig.bodyMaterial));
          g.add(new Mesh(geo, this.rig.outlineMaterial));
        }
        this.scene.add(g);
        this.projVisuals.set(p.id, g);
      }
      g.position.set(p.x, p.y, p.z);
      g.rotation.y += dt * 11;
      g.rotation.x += dt * 7;
    }

    // 3. Step VFX
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.age += dt;
      if (t.age >= t.duration) {
        this.scene.remove(t.group);
        this.telegraphs.splice(i, 1);
      } else {
        const frac = Math.min(1, t.age / t.duration);
        const outerScale = t.group.children[0].scale.x;
        t.fillMesh.scale.setScalar(Math.max(0.05, outerScale * frac));
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.duration) {
        this.scene.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const t = sw.age / sw.duration;
        sw.mesh.scale.setScalar(0.3 + sw.maxRadius * (1 - (1 - t) * (1 - t)));
        sw.mat.opacity = 0.9 * (1 - t);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.duration) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
      } else {
        pt.vy += pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        const floorY = world.baseGroundHeightAt(pt.mesh.position.x, pt.mesh.position.z) + 0.05;
        pt.mesh.position.y = Math.max(floorY, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        const shrink = 1 - pt.age / pt.duration;
        pt.mesh.scale.setScalar(Math.max(0.01, pt.baseScale * shrink));
      }
    }

    // 4. Smooth camera framing (showcase face-off in previewMode, follow + opponent bias in combat/spectate)
    const desiredTarget = new Vector3(0, 1.1, 0);
    const living = [...world.entities.values()].filter((e) => e.alive);
    const player = world.getPlayer(1);
    const player2 = world.getPlayer(2);
    const players = world.getPlayers();
    const livingPlayers = players.filter((p) => p.alive);
    const focusPlayers = livingPlayers.length > 0 ? livingPlayers : players;
    let targetDistBonus = 0;

    let focusEnt: Entity | undefined;
    if (this.previewMode && this.worldOverviewMode) {
      // Hero elevated 3/4 isometric diorama view shifted comfortably above the 8x2 select deck!
      desiredTarget.set(-0.3, -2.6, -0.2);
    } else if (this.previewMode) {
      focusEnt = this.previewFocusEntityId !== null ? world.entities.get(this.previewFocusEntityId) : undefined;
      if (focusEnt) {
        const cache = this.beingCache.get(focusEnt.blueprintId);
        const h = cache ? Math.max(1.2, cache.bounds[4] - cache.bounds[1]) : 2.2;
        // Shift below vertical center so the fighter stands heroically above the compact 8x2 select deck
        desiredTarget.set(focusEnt.x, focusEnt.y + h * 0.14, focusEnt.z);
      } else {
        // Shift target down so both 3D fighters + Corner Market rooftop sign frame cleanly above the deck
        desiredTarget.set(0, -0.18, 0.2);
      }
    } else if (focusPlayers.length > 0 && world.openWorldMode) {
      // Smooth Tunic / Short Hike elevated 3/4 adventure follow camera (shared dynamic framing in 2P co-op!)
      let sx = 0, sy = 0, sz = 0;
      for (const p of focusPlayers) { sx += p.x; sy += p.y; sz += p.z; }
      desiredTarget.set(sx / focusPlayers.length, sy / focusPlayers.length + 1.05, sz / focusPlayers.length);
      if (player && player2 && player.alive && player2.alive) {
        const sep = Math.hypot(player2.x - player.x, player2.z - player.z);
        targetDistBonus = Math.min(18.0, Math.max(0, sep - 5.5) * 0.90);
      }
    } else if (player && player2) {
      // Balanced 50/50 shared camera for local 1P vs 2P Arena fights
      const a = player.alive ? player : player2;
      const b = player2.alive ? player2 : player;
      desiredTarget.set(
        (a.x + b.x) * 0.5,
        (a.y + b.y) * 0.5 + 1.05,
        (a.z + b.z) * 0.5,
      );
      if (player.alive && player2.alive) {
        const sep = Math.hypot(player2.x - player.x, player2.z - player.z);
        targetDistBonus = Math.min(12.0, Math.max(0, sep - 8.5) * 0.72);
      }
    } else if (player) {
      desiredTarget.set(player.x, player.y + 1.0, player.z);
      const foe = living.find((e) => e.id !== player.id && e.faction !== player.faction);
      if (foe) {
        desiredTarget.x = player.x * 0.66 + foe.x * 0.34;
        desiredTarget.y = player.y * 0.66 + foe.y * 0.34 + 1.0;
        desiredTarget.z = player.z * 0.66 + foe.z * 0.34;
      }
    } else if (living.length > 0) {
      // AI vs AI spectator camera: average all living fighters (including roof elevation!)
      let sx = 0, sy = 0, sz = 0;
      for (const e of living) { sx += e.x; sy += e.y; sz += e.z; }
      desiredTarget.set(sx / living.length, sy / living.length + 1.1, sz / living.length);
    }
    this.camTarget.lerp(desiredTarget, 1 - Math.exp(-8 * Math.max(0, dt)));
    this.dynamicDistBonus += (targetDistBonus - this.dynamicDistBonus) * (1 - Math.exp(-5.5 * Math.max(0, dt)));

    const activeYaw = this.previewMode
      ? (this.worldOverviewMode ? this.worldOrbitYaw : focusEnt ? this.previewOrbitYaw : 0.08)
      : this.cameraYaw;
    const activePitch = this.previewMode
      ? (this.worldOverviewMode ? this.worldOrbitPitch : focusEnt ? this.previewOrbitPitch : 0.28)
      : this.cameraPitch;
    const activeDist = this.previewMode
      ? (this.worldOverviewMode ? this.worldOrbitDist : focusEnt ? this.previewOrbitDist : this.previewVsDist)
      : this.cameraDist + this.dynamicDistBonus;

    const horiz = Math.cos(activePitch) * activeDist;
    const camY = this.camTarget.y + Math.sin(activePitch) * activeDist;
    let shakeX = 0, shakeY = 0;
    if (this.shakeTime > 0 && !this.previewMode) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const s = this.shakeIntensity * (this.shakeTime * 3);
      shakeX = Math.sin(world.tick * 1.9) * s * 0.35;
      shakeY = Math.cos(world.tick * 2.7) * s * 0.35;
    }

    // Move directional shadow frustum & blend sky/horizon fog smoothly around focus midpoint in Explore mode
    if (world.openWorldMode && this.openWorldSeed !== null && focusPlayers.length > 0) {
      const anchorX = desiredTarget.x;
      const anchorY = desiredTarget.y - 1.05;
      const anchorZ = desiredTarget.z;
      if (this.keyLight) {
        // Snap light anchor to 0.5m grid so crisp cel shadows don't shimmer during motion
        const sx = Math.round(anchorX * 2) * 0.5;
        const sz = Math.round(anchorZ * 2) * 0.5;
        this.keyLight.target.position.set(sx, anchorY, sz);
        this.keyLight.position.set(sx - 14, anchorY + 30, sz + 16);
        this.keyLight.target.updateMatrixWorld();
      }
      const [sr, sg, sb] = sampleSkyColor(this.openWorldSeed, anchorX, anchorZ);
      this.targetSkyCol.setRGB(sr, sg, sb, SRGBColorSpace);
      this.currentSkyCol.lerp(this.targetSkyCol, 1 - Math.exp(-2.2 * Math.max(0, dt)));
      this.scene.background = this.currentSkyCol;
      this.rig.fogColor.value.copy(this.currentSkyCol);
    }

    this.camera.position.set(
      this.camTarget.x + Math.sin(activeYaw) * horiz + shakeX,
      Math.max(this.camTarget.y + 1.2, camY + shakeY),
      this.camTarget.z + Math.cos(activeYaw) * horiz,
    );
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();

    // Dynamic ink line thickness proportional to camera distance (subtler on world blocks so fighters pop!)
    const charOutline = Math.max(0.018, activeDist * 0.0029);
    this.rig.outlineWidth.value = charOutline;
    const wScale = this.activeWorldVisual?.outlineScale ?? 0.60;
    this.rig.worldOutlineWidth.value = Math.max(0.010, Math.min(0.055, activeDist * 0.0019 * wScale / 0.60));

    this.renderer.render(this.scene, this.camera);

    // 5. Project floating speech bubbles, damage numbers, and non-player health bars to screen space
    const overlays: ScreenOverlayItem[] = [];
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const proj = new Vector3();

    const toScreen = (wx: number, wy: number, wz: number): [number, number] | null => {
      proj.set(wx, wy, wz).project(this.camera);
      if (proj.z > 1) return null;
      return [(proj.x * 0.5 + 0.5) * w, (-proj.y * 0.5 + 0.5) * h];
    };

    const hasTwoPlayers = player !== null && player2 !== null;
    for (const ent of world.entities.values()) {
      const isHuman = world.isHumanPlayer(ent.id);
      let distToNearest = 0;
      if (focusPlayers.length > 0 && !isHuman) {
        distToNearest = Infinity;
        for (const p of focusPlayers) {
          const d = Math.hypot(ent.x - p.x, ent.z - p.z);
          if (d < distToNearest) distToNearest = d;
        }
      }
      if (world.openWorldMode && distToNearest > 34 && !isHuman) continue;

      if (ent.speech) {
        const pt = toScreen(ent.x, ent.y + 2.85, ent.z);
        if (pt) overlays.push({ kind: 'speech', x: pt[0], y: pt[1], text: ent.speech.text });
      }
      if (hasTwoPlayers && isHuman && !this.previewMode) {
        const slot: 1 | 2 = ent.id === world.player2Id ? 2 : 1;
        const pt = toScreen(ent.x, ent.y + (ent.alive ? 2.48 : 1.55), ent.z);
        if (pt) {
          overlays.push({
            kind: 'player-tag',
            x: pt[0],
            y: pt[1],
            entityId: ent.id,
            playerSlot: slot,
            downed: !ent.alive,
            name: ent.name,
            hpRatio: ent.hp / Math.max(1, ent.maxHp),
          });
        }
      } else if (!isHuman && ent.alive && (world.openWorldMode || !ent.tags.has('boss'))) {
        const pt = toScreen(ent.x, ent.y + 2.55, ent.z);
        if (pt) {
          overlays.push({
            kind: 'health',
            x: pt[0], y: pt[1],
            hpRatio: ent.hp / ent.maxHp,
            poiseRatio: ent.poise / ent.maxPoise,
            staggered: ent.staggerTimer > 0,
            name: ent.name,
            entityId: ent.id,
            disposition: ent.disposition,
            recruited: ent.recruited,
            provoked: ent.provoked,
            isBoss: ent.tags.has('boss'),
            title: ent.title,
          });
        }
      }
    }

    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const dn = this.damageNumbers[i];
      dn.age += dt;
      dn.y += dt * 1.6;
      if (dn.age >= 0.85) {
        this.damageNumbers.splice(i, 1);
      } else {
        const pt = toScreen(dn.x, dn.y, dn.z);
        if (pt) overlays.push({ kind: 'damage', x: pt[0], y: pt[1], text: dn.crit ? `${dn.amount}!` : `${dn.amount}`, crit: dn.crit });
      }
    }

    return overlays;
  }

  clearVfx(): void {
    for (const t of this.telegraphs) this.scene.remove(t.group);
    this.telegraphs.length = 0;
    for (const sw of this.shockwaves) { this.scene.remove(sw.mesh); sw.mat.dispose(); }
    this.shockwaves.length = 0;
    for (const pt of this.particles) this.scene.remove(pt.mesh);
    this.particles.length = 0;
    this.damageNumbers.length = 0;
    this.shakeTime = 0;
  }

  /** Instantly centers the adventure camera on the player(s) (e.g. spawn, respawn, seed change). */
  snapCameraToPlayer(world: GameWorld): void {
    const players = world.getPlayers();
    const living = players.filter((p) => p.alive);
    const list = living.length > 0 ? living : players;
    if (list.length === 0) return;
    let sx = 0, sy = 0, sz = 0;
    for (const p of list) { sx += p.x; sy += p.y; sz += p.z; }
    this.camTarget.set(sx / list.length, sy / list.length + 1.05, sz / list.length);
    this.dynamicDistBonus = 0;
  }

  snapCamera(world?: GameWorld): void {
    if (!this.previewMode) return;
    if (this.worldOverviewMode) {
      this.camTarget.set(-0.3, -2.6, -0.2);
      return;
    }
    const focusEnt =
      world && this.previewFocusEntityId !== null
        ? world.entities.get(this.previewFocusEntityId)
        : undefined;
    if (focusEnt) {
      const cache = this.getOrBuildBeingCache(focusEnt.blueprint);
      const h = Math.max(1.2, cache.bounds[4] - cache.bounds[1]);
      this.camTarget.set(focusEnt.x, focusEnt.y + h * 0.14, focusEnt.z);
    } else {
      this.camTarget.set(0, -0.18, 0.2);
    }
  }

  /** Computes a comfortable studio inspection distance for a fighter's current SDF bounds. */
  recommendedPreviewDist(bp: CompiledBeing): number {
    const cache = this.getOrBuildBeingCache(bp);
    const [minX, minY, minZ, maxX, maxY, maxZ] = cache.bounds;
    const span = Math.max(maxY - minY, (maxX - minX) * 0.82, (maxZ - minZ) * 0.82);
    return Math.max(5.4, Math.min(10.5, span * 2.45 + 1.35));
  }

  /**
   * Renders a crisp Street-Fighter-style 3/4 close-up cel-shaded avatar portrait
   * directly from the being's live 3D SDF rig, composited onto a comic radial backdrop.
   * Reuses the active WebGPURenderer (and caches the fighter's mesh for instant stage swaps).
   */
  renderPortrait(bp: CompiledBeing, accentHex: string, size = 192): string | null {
    if (!this.initialized) return null;
    const cache = this.getOrBuildBeingCache(bp);

    const pScene = new Scene();
    // Bright tinted card background matching the monster's palette
    const bgCol = new Color(accentHex).lerp(new Color(0xffffff), 0.72);
    pScene.background = bgCol;

    const modelRoot = new Group();
    const attach = (part: CompiledRigPart, parent: Group) => {
      const pg = new Group();
      pg.position.set(part.offset[0], part.offset[1], part.offset[2]);
      parent.add(pg);
      const pm = cache.parts.get(part.id);
      if (pm) {
        for (const geo of pm.geometries) {
          pg.add(new Mesh(geo, this.rig.bodyMaterial));
          pg.add(new Mesh(geo, this.rig.outlineMaterial));
        }
      }
      for (const j of part.joints) {
        const jg = new Group();
        jg.position.set(j.at[0], j.at[1], j.at[2]);
        pg.add(jg);
        attach(j.child, jg);
      }
    };
    attach(bp.body, modelRoot);

    const [minX, minY, minZ, maxX, maxY, maxZ] = cache.bounds;
    const w = Math.max(0.4, maxX - minX);
    const h = Math.max(0.4, maxY - minY);
    const d = Math.max(0.4, maxZ - minZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    // Focus on upper bust/face area for bold arcade portrait framing!
    const focusY = minY + h * 0.58;
    modelRoot.position.set(-cx, -focusY, -cz);
    // Slight heroic 3/4 turn facing right (toward center VS for P1; mirrored via CSS for P2)
    modelRoot.rotation.y = 0.36;
    pScene.add(modelRoot);

    const srcCanvas = this.renderer.domElement;
    const cw = Math.max(1, srcCanvas.width);
    const ch = Math.max(1, srcCanvas.height);

    const pCam = new PerspectiveCamera(32, cw / ch, 0.1, 60);
    const frameExtent = Math.max(h * 0.68, Math.max(w, d) * 0.66);
    const vFov = (32 * Math.PI) / 180;
    const dist = Math.max(1.8, (frameExtent * 0.92) / Math.tan(vFov * 0.5));
    // Slight low-angle hero tilt for fighting-game presence
    pCam.position.set(0, frameExtent * 0.10, dist);
    pCam.lookAt(0, 0.02, 0);
    pCam.updateMatrixWorld();

    const prevOutline = this.rig.outlineWidth.value;
    const prevFog = this.rig.fogStrength.value;
    this.rig.outlineWidth.value = Math.max(0.016, dist * 0.0052);
    this.rig.fogStrength.value = 0.0;
    this.renderer.render(pScene, pCam);
    this.rig.outlineWidth.value = prevOutline;
    this.rig.fogStrength.value = prevFog;

    // Crop centered square from rendered frame into a clean portrait canvas
    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    const crop = Math.min(cw, ch);
    const sx = (cw - crop) * 0.5;
    const sy = (ch - crop) * 0.5;
    ctx.drawImage(srcCanvas, sx, sy, crop, crop, 0, 0, size, size);

    // Subtle arcade comic vignette + diagonal speed sheen around the edges
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.44, size * 0.28, size * 0.5, size * 0.5, size * 0.72);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(24,30,46,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return out.toDataURL('image/png');
  }

  /** Restores default gameplay lighting, camera FOV, and entity visibility after leaving cutscene mode. */
  exitCutsceneVisuals(): void {
    this.cutsceneActive = false;
    this.cutsceneStage.hide();
    this.cutsceneStage.resetAtmosphere(this.activeWorldVisual?.signMaterials ?? []);
    if (this.activeWorldVisual) {
      this.activeWorldVisual.shadowMaterial.opacity = this.activeWorldVisual.defaultShadowOpacity;
    }
    for (const vis of this.entityVisuals.values()) vis.root.visible = true;
    for (const g of this.projVisuals.values()) g.visible = true;
    this.camera.fov = 40;
    this.camera.rotation.order = 'XYZ';
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.prevTailKey = '';
  }

  /** Clears the cached crossfade tail snapshot (call when a cutscene script is hot-reloaded or resized). */
  invalidateCutsceneCache(): void {
    this.prevTailKey = '';
  }

  private renderSingleCutscenePass(
    world: GameWorld,
    scene: CompiledScene,
    frame: EvaluatedSceneFrame,
    pixelW: number,
    pixelH: number,
  ): { pings: ProjectedPing[]; speakers: ({ x: number; y: number } | null)[] } {
    const cam = frame.camera;
    const atm = frame.atmosphere;

    const aspect = pixelW / Math.max(1, pixelH);
    if (this.camera.fov !== cam.fov || Math.abs(this.camera.aspect - aspect) > 1e-4) {
      this.camera.fov = cam.fov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    const pos = new Vector3(cam.pos[0] + cam.shakeX, cam.pos[1] + cam.shakeY, cam.pos[2]);
    const look = new Vector3(cam.look[0] + cam.shakeX * 0.35, cam.look[1] + cam.shakeY * 0.35, cam.look[2]);
    const fwd = new Vector3().subVectors(look, pos).normalize();
    // Handle near-vertical upward sky shots cleanly without gimbal collapse
    const baseUp = Math.abs(fwd.y) > 0.96 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
    if (Math.abs(cam.rollDeg) > 0.001) {
      baseUp.applyAxisAngle(fwd, (cam.rollDeg * Math.PI) / 180);
    }
    this.camera.up.copy(baseUp);
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld(true);

    // Sync world visual and dynamic atmosphere / cel lighting
    const targetWorld = scene.worldId ? world.blueprints.worlds.get(scene.worldId) ?? world.activeWorld : world.activeWorld;
    this.syncWorldVisual(targetWorld, false);
    if (this.activeWorldVisual) {
      this.activeWorldVisual.shadowMaterial.opacity = atm.shadowOpacity;
    }
    this.cutsceneStage.applyAtmosphere(atm, pos, this.activeWorldVisual?.signMaterials ?? []);
    this.cutsceneStage.applyLook(frame.look);
    this.rig.look.tanHalfFov.value = Math.tan((cam.fov * Math.PI) / 360);

    if (this.keyLight) {
      const kd = new Vector3(atm.keyDir[0], atm.keyDir[1], atm.keyDir[2]).normalize();
      this.keyLight.target.position.set(look.x, Math.max(0, look.y - 1), look.z);
      this.keyLight.position.set(look.x + kd.x * 32, look.y + Math.max(8, kd.y * 36), look.z + kd.z * 32);
      this.keyLight.target.updateMatrixWorld();
    }

    const skyCol = new Color().setRGB(atm.skyTop[0], atm.skyTop[1], atm.skyTop[2], SRGBColorSpace);
    this.scene.background = skyCol;

    this.cutsceneStage.syncFrame(scene, frame, world.blueprints.beings);

    const dist = cam.outlineDist ?? Math.max(2.0, pos.distanceTo(look));
    this.rig.outlineWidth.value = Math.max(0.011, Math.min(0.045, dist * 0.0028));
    const wScale = this.activeWorldVisual?.outlineScale ?? 0.60;
    this.rig.worldOutlineWidth.value = Math.max(0.008, Math.min(0.052, (dist * 0.0019 * wScale) / 0.60));

    this.renderer.render(this.scene, this.camera);

    // Project 3D world-space ping targets to exact overlay pixel coords
    const pings: ProjectedPing[] = [];
    const proj = new Vector3();
    for (const p of frame.pings) {
      let cx: number | null = null;
      let cy: number | null = null;
      let worldPt: Vector3 | null = null;
      if (p.targetProp) {
        worldPt = this.cutsceneStage.getPropWorldPoint(p.targetProp, p.offset);
      } else if (p.targetPos) {
        worldPt = new Vector3(p.targetPos[0] + p.offset[0], p.targetPos[1] + p.offset[1], p.targetPos[2] + p.offset[2]);
      }
      if (worldPt) {
        proj.copy(worldPt).project(this.camera);
        if (proj.z <= 1) {
          cx = (proj.x * 0.5 + 0.5) * pixelW;
          cy = (-proj.y * 0.5 + 0.5) * pixelH;
        }
      }
      if ((cx === null || cy === null) && p.screenFallback) {
        cx = p.screenFallback[0] * pixelW;
        cy = p.screenFallback[1] * pixelH;
      }
      if (cx !== null && cy !== null) {
        pings.push({
          cx,
          cy,
          progress: p.progress,
          r0: p.r0,
          r1: p.r1,
          width: p.width,
          color: p.color,
          alpha: p.alpha,
          double: p.double,
        });
      }
    }
    // And where each balloon's speaker is, for its tail
    const speakers = frame.bubbles.map(({ bubble }) => {
      const actor = frame.actors.find((a) => a.id === bubble.who);
      let at: Vector3 | null = null;
      if (actor) {
        if (actor.visible) {
          const [ax, ay, az] = bubble.aim;
          at = new Vector3(actor.pos[0] + ax, actor.pos[1] + actor.bobOffsetY + ay * actor.scale, actor.pos[2] + az);
        }
      } else if (bubble.who) at = this.cutsceneStage.getPropWorldPoint(bubble.who, bubble.aim);
      if (!at) return null;
      // Behind the camera it would project back to front.
      if (at.clone().applyMatrix4(this.camera.matrixWorldInverse).z > 0) return null;
      at.project(this.camera);
      return { x: (at.x * 0.5 + 0.5) * pixelW, y: (-at.y * 0.5 + 0.5) * pixelH };
    });
    return { pings, speakers };
  }

  /**
   * Renders a deterministic cutscene frame (3D cel-shaded world + SDF actors + dynamic props +
   * automatic crossfade tail snapshots + 2D compositor overlay).
   */
  renderCutsceneFrame(
    world: GameWorld,
    scene: CompiledScene,
    frame: EvaluatedSceneFrame,
    overlay: CutsceneOverlay,
    opts: { showCaptions?: boolean } = {},
  ): void {
    if (!this.initialized) return;
    this.cutsceneActive = true;

    // Hide live gameplay entities/projectiles/open-world chunks during scripted sequence
    this.openWorldGroup.visible = false;
    for (const vis of this.entityVisuals.values()) vis.root.visible = false;
    for (const g of this.projVisuals.values()) g.visible = false;
    if (this.fallbackStageGroup) this.fallbackStageGroup.visible = false;

    const src = this.renderer.domElement;
    const pw = Math.max(1, src.width);
    const ph = Math.max(1, src.height);
    overlay.resize(pw, ph);

    // Deterministic crossfade tail capture whenever blending from previous shot
    let prevTail: HTMLCanvasElement | null = null;
    if (frame.xfadeAlpha < 0.999 && frame.prevShot) {
      const key = `${scene.id}:${frame.prevShot.id}:${pw}x${ph}`;
      if (!this.prevTailCanvas) {
        this.prevTailCanvas = document.createElement('canvas');
      }
      if (this.prevTailKey !== key) {
        this.prevTailCanvas.width = pw;
        this.prevTailCanvas.height = ph;
        const tCtx = this.prevTailCanvas.getContext('2d')!;
        const tailFrame = evaluateCutscene(scene, Math.max(frame.prevShot.from, frame.prevShot.to - 0.002), world.blueprints.beings);
        const tailPings = tailFrame.endCard ? [] : this.renderSingleCutscenePass(world, scene, tailFrame, pw, ph).pings;
        tCtx.clearRect(0, 0, pw, ph);
        if (!tailFrame.endCard) {
          tCtx.drawImage(src, 0, 0, pw, ph);
        }
        overlay.render(tailFrame, tailPings, {
          showCaptions: false,
          skipGlobalFade: true,
          targetCtx: tCtx,
          width: pw,
          height: ph,
        });
        this.prevTailKey = key;
      }
      prevTail = this.prevTailCanvas;
    }

    const pass = frame.endCard ? null : this.renderSingleCutscenePass(world, scene, frame, pw, ph);
    overlay.render(frame, pass?.pings ?? [], {
      speakers: pass?.speakers,
      showCaptions: opts.showCaptions !== false,
      prevTail,
    });
  }

  /** Composites the active WebGPU canvas + 2D cutscene overlay into a single 2D canvas for export. */
  compositeCutsceneToCanvas(overlay: CutsceneOverlay, dst: HTMLCanvasElement): void {
    const src = this.renderer.domElement;
    const pw = Math.max(1, src.width);
    const ph = Math.max(1, src.height);
    if (dst.width !== pw || dst.height !== ph) {
      dst.width = pw;
      dst.height = ph;
    }
    const ctx = dst.getContext('2d')!;
    ctx.drawImage(src, 0, 0, pw, ph);
    ctx.drawImage(overlay.canvas, 0, 0, pw, ph);
  }

  dispose(): void {
    this.cutsceneStage.dispose();
    if (this.activeWorldVisual) {
      this.activeWorldVisual.dispose();
      this.activeWorldVisual = null;
    }
    this.renderer.dispose();
  }
}
