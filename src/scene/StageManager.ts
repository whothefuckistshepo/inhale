import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  DEFAULT_PAIRINGS,
  GALLERY_STAGGER_PHASES,
  MODEL_ORDER,
} from '../config/archetypes';
import { isMobileViewport } from '../models/PointCloudRigBuilder';
import { buildStudioEnvMap } from '../shaders/StudioEnvBuilder';
import { SculptureInstance } from '../simulation/SculptureInstance';
import type { CycleState, ModelId, ParaphernaliaId, ViewMode } from '../types';

export interface StageCallbacks {
  onSelectFromGallery?: (modelId: ModelId) => void;
  onUserInteract?: () => void;
  onReady?: () => void;
}

export class StageManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly envMap: THREE.Texture;

  private readonly soloGroup = new THREE.Group();
  private readonly galleryGroup = new THREE.Group();

  private soloInstance: SculptureInstance | null = null;
  private galleryInstances: SculptureInstance[] = [];
  private galleryLoading: Promise<void> | null = null;
  private soloLoadToken = 0;

  private viewMode: ViewMode = 'solo';
  private activeModel: ModelId = 'seraph';
  private activeParaphernalia: ParaphernaliaId = 'cigarette';

  private readonly desiredCamPos = new THREE.Vector3(0.18, 1.08, 3.35);
  private readonly desiredTarget = new THREE.Vector3(0, 0.94, 0);
  private isTransitioningCam = false;

  private readonly prevSpherical = new THREE.Spherical();
  private readonly currSpherical = new THREE.Spherical();
  private readonly offsetVec = new THREE.Vector3();
  private readonly wakeVelocity = new THREE.Vector3();

  private pointerDownPos = { x: 0, y: 0, time: 0 };
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly hitSphere = new THREE.Sphere();

  private elapsed = 0;
  private width = 1;
  private height = 1;
  private readonly callbacks: StageCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: StageCallbacks = {}) {
    this.callbacks = callbacks;
    const isMobile = isMobileViewport();
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.envMap = buildStudioEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.08, 80);
    this.camera.position.copy(this.desiredCamPos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 10.5;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = 2.4;
    this.controls.rotateSpeed = isMobile ? 0.78 : 0.65;
    this.controls.zoomSpeed = 0.85;

    this.controls.addEventListener('start', () => {
      this.isTransitioningCam = false;
      this.callbacks.onUserInteract?.();
    });

    const initW = Math.max(2, canvas.clientWidth || window.innerWidth);
    const initH = Math.max(2, canvas.clientHeight || window.innerHeight);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(initW * 0.5)), Math.max(2, Math.floor(initH * 0.5))),
      0.46,
      0.34,
      0.70
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.scene.add(new THREE.AmbientLight(0x161b26, 0.45));
    this.scene.add(this.soloGroup);
    this.scene.add(this.galleryGroup);
    this.galleryGroup.visible = false;

    this.resize(initW, initH);
    this.applyIdealCamera(true);
    this.bindPointerEvents(canvas);

    void this.initHero();
  }

  private async initHero(): Promise<void> {
    const inst = await SculptureInstance.create(
      this.activeModel,
      this.activeParaphernalia,
      'solo',
      null
    );
    this.soloInstance = inst;
    this.soloGroup.add(inst.root);
    const isMobile = isMobileViewport();
    inst.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
    this.callbacks.onReady?.();
  }

  private bindPointerEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
      this.callbacks.onUserInteract?.();
    });

    canvas.addEventListener('pointerup', (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 9 || performance.now() - this.pointerDownPos.time > 320) return;

      if (this.viewMode === 'solo') {
        this.triggerHit();
        navigator.vibrate?.(12);
      } else {
        this.pickGalleryFigure(e.clientX, e.clientY);
      }
    });
  }

  private pickGalleryFigure(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    let closest: { modelId: ModelId; dist: number } | null = null;
    for (const inst of this.galleryInstances) {
      this.hitSphere.center.copy(inst.root.position);
      this.hitSphere.center.y += 0.92 * inst.root.scale.y;
      this.hitSphere.radius = 0.54;
      const hitPt = this.raycaster.ray.intersectSphere(this.hitSphere, this.offsetVec);
      if (hitPt) {
        const d = this.camera.position.distanceTo(hitPt);
        if (!closest || d < closest.dist) {
          closest = { modelId: inst.modelId, dist: d };
        }
      }
    }

    if (closest) {
      this.setModel(closest.modelId);
      this.setViewMode('solo');
      this.callbacks.onSelectFromGallery?.(closest.modelId);
      navigator.vibrate?.(14);
    }
  }

  private ensureGalleryBuilt(): Promise<void> {
    if (this.galleryInstances.length > 0) return Promise.resolve();
    if (this.galleryLoading) return this.galleryLoading;

    this.galleryLoading = Promise.all(
      MODEL_ORDER.map((modelId, idx) =>
        SculptureInstance.create(
          modelId,
          DEFAULT_PAIRINGS[modelId],
          'gallery',
          GALLERY_STAGGER_PHASES[idx % GALLERY_STAGGER_PHASES.length]
        )
      )
    ).then((instances) => {
      const isMobile = isMobileViewport();
      const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);
      for (const inst of instances) {
        inst.setPixelRatio(dpr);
        this.galleryGroup.add(inst.root);
        this.galleryInstances.push(inst);
      }
      this.layoutGallery();
      this.galleryLoading = null;
    });

    return this.galleryLoading;
  }

  private layoutGallery(): void {
    if (this.galleryInstances.length === 0) return;
    const isPortrait = this.width / Math.max(1, this.height) < 0.95;

    if (isPortrait) {
      // Staggered 2-front / 3-back V-amphitheater sized with clean side margins on 360-430px phones
      const positions: Array<[number, number, number, number]> = [
        [-0.58, -0.60, 0.42, 0.12],   // seraph (front-left)
        [0.58, -0.60, 0.42, -0.12],   // automaton (front-right)
        [-0.92, 0.72, -0.82, 0.18],   // android (back-left)
        [0.0, 0.90, -0.96, 0.0],      // construct (back-center apex)
        [0.92, 0.72, -0.82, -0.18],   // prism (back-right)
      ];
      this.galleryInstances.forEach((inst, i) => {
        const [x, y, z, ry] = positions[i];
        inst.root.position.set(x, y, z);
        inst.root.rotation.set(0, ry, 0);
        inst.root.scale.setScalar(0.72);
      });
    } else {
      // Sweeping desktop crescent arc showcasing all 5 distinct silhouettes side by side
      const xs = [-2.55, -1.28, 0.0, 1.28, 2.55];
      const zs = [0.48, 0.16, 0.0, 0.16, 0.48];
      const rys = [0.24, 0.12, 0.0, -0.12, -0.24];
      this.galleryInstances.forEach((inst, i) => {
        inst.root.position.set(xs[i], 0, zs[i]);
        inst.root.rotation.set(0, rys[i], 0);
        inst.root.scale.setScalar(0.92);
      });
    }
  }

  private applyIdealCamera(immediate = false): void {
    const aspect = this.width / Math.max(1, this.height);
    if (this.viewMode === 'solo') {
      if (aspect < 0.85) {
        const dist = THREE.MathUtils.clamp(3.35 / Math.max(0.45, aspect * 1.6), 3.15, 4.45);
        this.desiredTarget.set(0, 0.86, 0);
        this.desiredCamPos.set(0.18, 1.06, dist);
      } else {
        this.desiredTarget.set(0, 0.94, 0);
        this.desiredCamPos.set(0.32, 1.12, 2.95);
      }
      this.controls.minDistance = 1.35;
      this.controls.maxDistance = 7.2;
    } else {
      if (aspect < 0.95) {
        const dist = THREE.MathUtils.clamp(7.8 / Math.max(0.45, aspect * 1.62), 7.2, 10.6);
        this.desiredTarget.set(0, 0.78, -0.18);
        this.desiredCamPos.set(0, 1.16, dist);
      } else {
        const dist = THREE.MathUtils.clamp(7.9 / Math.max(1.0, aspect * 0.72), 6.2, 9.2);
        this.desiredTarget.set(0, 0.9, 0.05);
        this.desiredCamPos.set(0, 1.12, dist);
      }
      this.controls.minDistance = 2.6;
      this.controls.maxDistance = 13.0;
    }

    if (immediate) {
      this.camera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredTarget);
      this.controls.update();
      this.offsetVec.copy(this.camera.position).sub(this.controls.target);
      this.prevSpherical.setFromVector3(this.offsetVec);
      this.isTransitioningCam = false;
    } else {
      this.isTransitioningCam = true;
    }
  }

  public getViewMode(): ViewMode {
    return this.viewMode;
  }

  public getActiveModel(): ModelId {
    return this.activeModel;
  }

  public getActiveParaphernalia(): ParaphernaliaId {
    return this.activeParaphernalia;
  }

  public setModel(modelId: ModelId): void {
    const defaultProp = DEFAULT_PAIRINGS[modelId];
    if (
      this.activeModel === modelId &&
      this.activeParaphernalia === defaultProp &&
      this.viewMode === 'solo' &&
      this.soloInstance
    ) {
      return;
    }

    this.activeModel = modelId;
    this.activeParaphernalia = defaultProp;
    const token = ++this.soloLoadToken;

    void SculptureInstance.create(modelId, defaultProp, 'solo', null).then((inst) => {
      if (token !== this.soloLoadToken) {
        inst.dispose();
        return;
      }
      if (this.soloInstance) {
        this.soloGroup.remove(this.soloInstance.root);
        this.soloInstance.dispose();
      }
      this.soloInstance = inst;
      this.soloGroup.add(inst.root);
      const isMobile = isMobileViewport();
      inst.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
      if (this.viewMode === 'gallery') {
        this.setViewMode('solo');
      } else {
        this.applyIdealCamera(false);
      }
    });
  }

  public setParaphernalia(id: ParaphernaliaId): void {
    this.activeParaphernalia = id;
    this.soloInstance?.setParaphernalia(id);
    if (this.viewMode === 'gallery') {
      this.setViewMode('solo');
    }
  }

  public setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.viewMode = mode;
    if (mode === 'gallery') {
      void this.ensureGalleryBuilt().then(() => {
        if (this.viewMode !== 'gallery') return;
        this.layoutGallery();
        this.soloGroup.visible = false;
        this.galleryGroup.visible = true;
        this.applyIdealCamera(false);
      });
    } else {
      this.soloGroup.visible = true;
      this.galleryGroup.visible = false;
      this.applyIdealCamera(false);
    }
  }

  public reframe(): void {
    this.applyIdealCamera(false);
  }

  public triggerHit(): void {
    if (this.viewMode === 'solo') {
      this.soloInstance?.triggerHit();
    } else {
      for (const inst of this.galleryInstances) inst.triggerHit();
    }
  }

  public resetWear(): void {
    this.soloInstance?.resetWear();
    for (const inst of this.galleryInstances) inst.resetWear();
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(2, width);
    this.height = Math.max(2, height);
    const isMobile = isMobileViewport();
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.resolution.set(
      Math.max(2, Math.floor(this.width * 0.5)),
      Math.max(2, Math.floor(this.height * 0.5))
    );

    this.soloInstance?.setPixelRatio(dpr);
    for (const inst of this.galleryInstances) inst.setPixelRatio(dpr);
    if (this.viewMode === 'gallery') {
      this.layoutGallery();
    }
  }

  public updateAndRender(dt: number): CycleState | null {
    this.elapsed += dt;

    if (this.isTransitioningCam) {
      const k = 1 - Math.exp(-5.4 * dt);
      this.camera.position.lerp(this.desiredCamPos, k);
      this.controls.target.lerp(this.desiredTarget, k);
      if (this.camera.position.distanceTo(this.desiredCamPos) < 0.02) {
        this.isTransitioningCam = false;
      }
    }

    this.controls.update();

    this.offsetVec.copy(this.camera.position).sub(this.controls.target);
    this.currSpherical.setFromVector3(this.offsetVec);
    let dTheta = this.currSpherical.theta - this.prevSpherical.theta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const dPhi = this.currSpherical.phi - this.prevSpherical.phi;
    this.prevSpherical.copy(this.currSpherical);

    const wakeLerp = 1 - Math.exp(-10 * dt);
    this.wakeVelocity.x = THREE.MathUtils.lerp(
      this.wakeVelocity.x,
      THREE.MathUtils.clamp(-dTheta * 4.8, -0.35, 0.35),
      wakeLerp
    );
    this.wakeVelocity.y = THREE.MathUtils.lerp(
      this.wakeVelocity.y,
      THREE.MathUtils.clamp(dPhi * 4.0, -0.25, 0.25),
      wakeLerp
    );
    this.wakeVelocity.z = THREE.MathUtils.lerp(
      this.wakeVelocity.z,
      Math.abs(dTheta) * 1.4,
      wakeLerp
    );

    let activeState: CycleState | null = null;
    if (this.viewMode === 'solo' && this.soloInstance) {
      this.soloInstance.setDragVelocity(
        this.wakeVelocity.x,
        this.wakeVelocity.y,
        this.wakeVelocity.z
      );
      activeState = this.soloInstance.update(dt, this.elapsed);
    } else if (this.viewMode === 'gallery') {
      for (const inst of this.galleryInstances) {
        inst.setDragVelocity(
          this.wakeVelocity.x * 0.72,
          this.wakeVelocity.y * 0.72,
          this.wakeVelocity.z * 0.55
        );
        const st = inst.update(dt, this.elapsed);
        if (inst.modelId === this.activeModel) activeState = st;
      }
    }

    this.composer.render();
    return activeState;
  }

  public dispose(): void {
    this.soloInstance?.dispose();
    for (const inst of this.galleryInstances) inst.dispose();
    this.envMap.dispose();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
