import {
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  ShadowNodeMaterial,
  SRGBColorSpace,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MeshedForm } from '../sim/surface-nets.ts';
import { buildCelSceneGroup, createCelMaterialRig } from './cel-material.ts';
import type { BuiltSculpt, CelMaterialRig } from './cel-material.ts';

export interface ViewportOptions {
  readonly container: HTMLElement;
  readonly forceWebGL?: boolean;
}

export class StudioViewport {
  readonly renderer: WebGPURenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly rig: CelMaterialRig;

  private readonly container: HTMLElement;
  private readonly stageRoot = new Group();
  private currentSculpt: BuiltSculpt | null = null;
  private baseOutlineRatio = 0.0115;
  private modelRadius = 1.6;
  private showOutlines = true;
  private turntable = false;
  private rafId = 0;
  private lastTime = 0;
  private initialized = false;

  constructor(opts: ViewportOptions) {
    this.container = opts.container;
    this.renderer = new WebGPURenderer({
      antialias: true,
      forceWebGL: opts.forceWebGL ?? false,
    });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.scene = new Scene();
    this.scene.background = new Color(0xf7f9fc);

    this.camera = new PerspectiveCamera(36, 1, 0.05, 200);
    this.camera.position.set(2.4, 2.3, 4.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 1.1, 0);
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 40;

    this.rig = createCelMaterialRig();

    // Soft studio key light (upper-left-front) for grounded contact shadows
    const keyLight = new DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(-4.2, 9.2, 5.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 28.0;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 3;
    this.scene.add(keyLight);

    // Subtle bright studio floor disc + soft cool-gray shadow receiver
    const floorMat = new MeshBasicNodeMaterial({
      color: new Color(0xf0f3f8),
      toneMapped: false,
    });
    const floorDisc = new Mesh(new CircleGeometry(9, 64), floorMat);
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.y = -0.005;
    this.scene.add(floorDisc);

    const shadowMat = new ShadowNodeMaterial({
      color: new Color(0x525d75),
      opacity: 0.16,
      transparent: true,
    });
    const shadowPlane = new Mesh(new CircleGeometry(9, 64), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.001;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    this.scene.add(this.stageRoot);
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
    this.lastTime = performance.now();
    this.loop(this.lastTime);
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

  setSculpt(meshed: MeshedForm, autoFrame = true): void {
    this.setSculptParts([meshed], autoFrame);
  }

  setSculptParts(meshes: readonly MeshedForm[], autoFrame = true): void {
    if (this.currentSculpt) {
      this.stageRoot.remove(this.currentSculpt.group);
      this.currentSculpt.dispose();
      this.currentSculpt = null;
    }

    const built = buildCelSceneGroup(meshes, this.rig);
    for (const m of built.outlineMeshes) m.visible = this.showOutlines;
    this.stageRoot.add(built.group);
    this.stageRoot.rotation.y = 0;
    this.currentSculpt = built;

    const sx = built.bounds[3] - built.bounds[0];
    const sy = built.bounds[4] - built.bounds[1];
    const sz = built.bounds[5] - built.bounds[2];
    const radius = Math.max(0.4, Math.hypot(sx, sy, sz) * 0.5);
    this.modelRadius = radius;
    this.updateOutlineThickness();

    if (autoFrame) {
      this.frameSculpt(sx, sy, sz, radius);
    }
  }

  frameSculpt(width: number, height: number, depth: number, radius: number): void {
    const targetY = Math.max(0.35, height * 0.48);
    this.controls.target.set(0, targetY, 0);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * Math.max(0.5, this.camera.aspect));
    const distV = (height * 0.72) / Math.tan(vFov * 0.5);
    const distH = (Math.max(width, depth) * 0.72) / Math.tan(hFov * 0.5);
    const dist = Math.max(2.4, radius * 2.5, distV, distH);
    // Clean 3/4 showcase angle matching the reference lineup
    const offset = new Vector3(dist * 0.28, dist * 0.20, dist * 0.94);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.updateOutlineThickness();
  }

  setCamera(x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
    this.camera.position.set(x, y, z);
    this.controls.target.set(tx, ty, tz);
    this.controls.update();
    this.updateOutlineThickness();
  }

  setOutlines(enabled: boolean): void {
    this.showOutlines = enabled;
    if (this.currentSculpt) {
      for (const m of this.currentSculpt.outlineMeshes) m.visible = enabled;
    }
  }

  setWireframe(enabled: boolean): void {
    this.rig.bodyMaterial.wireframe = enabled;
  }

  setTurntable(enabled: boolean): void {
    this.turntable = enabled;
  }

  setOutlineScale(scale: number): void {
    this.baseOutlineRatio = scale;
    this.updateOutlineThickness();
  }

  private updateOutlineThickness(): void {
    // Keep outlines visually crisp (~2.5-3.5px comic ink) proportional to viewing distance
    const dist = this.camera.position.distanceTo(this.controls.target);
    const dynamicWidth = Math.max(this.modelRadius * 0.008, dist * this.baseOutlineRatio * 0.45);
    this.rig.outlineWidth.value = dynamicWidth;
  }

  renderOnce(): void {
    if (!this.initialized) return;
    this.controls.update();
    this.updateOutlineThickness();
    this.renderer.render(this.scene, this.camera);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastTime) * 0.001);
    this.lastTime = now;
    if (this.turntable) {
      this.stageRoot.rotation.y += dt * 0.55;
    }
    this.renderOnce();
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.currentSculpt) {
      this.currentSculpt.dispose();
    }
    this.controls.dispose();
    this.renderer.dispose();
  }
}
