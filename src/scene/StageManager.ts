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

  private soloInstance: SculptureInstance;
  private galleryInstances: SculptureInstance[] = [];

  private viewMode: ViewMode = 'solo';
  private activeModel: ModelId = 'automaton';
  private activeParaphernalia: ParaphernaliaId = 'cigarette';

  private readonly desiredCamPos = new THREE.Vector3(0, 0.28, 6.2);
  private readonly desiredTarget = new THREE.Vector3(0, -0.18, 0);
  private isTransitioningCam = false;

  // Spherical tracking for Escape the Void drag-to-turn particle wake
  private readonly prevSpherical = new THREE.Spherical();
  private readonly currSpherical = new THREE.Spherical();
  private readonly offsetVec = new THREE.Vector3();
  private readonly wakeVelocity = new THREE.Vector3();

  // Pointer tap vs orbit detection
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

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(0, 0.28, 6.2);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 16.5;
    this.controls.minPolarAngle = 0.36;
    this.controls.maxPolarAngle = 2.25;
    this.controls.rotateSpeed = isMobile ? 0.78 : 0.65;
    this.controls.zoomSpeed = 0.85;

    this.controls.addEventListener('start', () => {
      this.isTransitioningCam = false;
      this.callbacks.onUserInteract?.();
    });

    // Half-resolution UnrealBloomPass for dreamy halo & crisp mobile GPU speed
    const initW = Math.max(2, canvas.clientWidth || window.innerWidth);
    const initH = Math.max(2, canvas.clientHeight || window.innerHeight);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(initW * 0.5)), Math.max(2, Math.floor(initH * 0.5))),
      0.84,
      0.56,
      0.52
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Build subtle ambient studio rim fill (whisper quiet)
    const ambLight = new THREE.AmbientLight(0x161b26, 0.45);
    this.scene.add(ambLight);

    // Mount Solo & Gallery groups
    this.scene.add(this.soloGroup);
    this.scene.add(this.galleryGroup);
    this.galleryGroup.visible = false;

    // Start Solo right near the end of idle so the first inhale happens immediately!
    this.soloInstance = new SculptureInstance(this.activeModel, this.activeParaphernalia, 'solo', 0.14);
    this.soloGroup.add(this.soloInstance.root);

    this.resize(initW, initH);
    this.applyIdealCamera(true);
    this.bindPointerEvents(canvas);
  }

  private bindPointerEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
      this.callbacks.onUserInteract?.();
    });

    canvas.addEventListener('pointerup', (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      const dist = Math.hypot(dx, dy);
      const dtMs = performance.now() - this.pointerDownPos.time;
      if (dist > 9 || dtMs > 320) return;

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
      this.hitSphere.radius = 1.45;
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

  private ensureGalleryBuilt(): void {
    if (this.galleryInstances.length > 0) return;
    MODEL_ORDER.forEach((modelId, idx) => {
      const propId = DEFAULT_PAIRINGS[modelId];
      const inst = new SculptureInstance(
        modelId,
        propId,
        'gallery',
        GALLERY_STAGGER_PHASES[idx % GALLERY_STAGGER_PHASES.length]
      );
      this.galleryGroup.add(inst.root);
      this.galleryInstances.push(inst);
    });
    this.layoutGallery();
  }

  private layoutGallery(): void {
    if (this.galleryInstances.length === 0) return;
    const isPortrait = this.width / Math.max(1, this.height) < 0.95;

    if (isPortrait) {
      // Staggered 2-front / 3-back V-amphitheater tailored for 360-430px portrait phones with generous edge margins
      const positions: Array<[number, number, number, number]> = [
        [-1.08, -0.82, 0.85, 0.12],  // automaton (front-left)
        [1.08, -0.82, 0.85, -0.12],  // android (front-right)
        [-1.56, 0.92, -1.35, 0.2],   // humanoid (back-left)
        [0.0, 1.12, -1.65, 0.0],     // construct (back-center apex)
        [1.56, 0.92, -1.35, -0.2],   // wireframe (back-right)
      ];
      this.galleryInstances.forEach((inst, i) => {
        const [x, y, z, ry] = positions[i];
        inst.root.position.set(x, y, z);
        inst.root.rotation.set(0, ry, 0);
        inst.root.scale.setScalar(0.68);
      });
    } else {
      // Sweeping desktop crescent arc with clean separation for paraphernalia
      const xs = [-5.2, -2.6, 0.0, 2.6, 5.2];
      const zs = [1.05, 0.34, 0.0, 0.34, 1.05];
      const rys = [0.32, 0.16, 0.0, -0.16, -0.32];
      this.galleryInstances.forEach((inst, i) => {
        inst.root.position.set(xs[i], 0, zs[i]);
        inst.root.rotation.set(0, rys[i], 0);
        inst.root.scale.setScalar(0.8);
      });
    }
  }

  private applyIdealCamera(immediate = false): void {
    const aspect = this.width / Math.max(1, this.height);
    if (this.viewMode === 'solo') {
      // Slightly lift sculpture visually above bottom thumb orb on portrait phones
      if (aspect < 0.85) {
        const dist = THREE.MathUtils.clamp(7.3 / Math.max(0.55, aspect * 1.48), 6.2, 9.2);
        this.desiredTarget.set(0.1, -0.18, 0);
        this.desiredCamPos.set(0.38, 0.24, dist);
      } else {
        this.desiredTarget.set(0, -0.05, 0);
        this.desiredCamPos.set(0.55, 0.26, 5.6);
      }
      this.controls.minDistance = 2.6;
      this.controls.maxDistance = 12.5;
    } else {
      if (aspect < 0.95) {
        const dist = THREE.MathUtils.clamp(11.4 / Math.max(0.45, aspect * 1.42), 10.6, 15.8);
        this.desiredTarget.set(0, 0.0, -0.2);
        this.desiredCamPos.set(0, 0.62, dist);
      } else {
        const dist = THREE.MathUtils.clamp(12.6 / Math.max(1.0, aspect * 0.72), 10.0, 14.8);
        this.desiredTarget.set(0, 0.08, 0.15);
        this.desiredCamPos.set(0, 0.65, dist);
      }
      this.controls.minDistance = 5.2;
      this.controls.maxDistance = 19.0;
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
    if (this.activeModel === modelId && this.activeParaphernalia === defaultProp && this.viewMode === 'solo') {
      return;
    }
    this.activeModel = modelId;
    this.activeParaphernalia = defaultProp;

    this.soloGroup.remove(this.soloInstance.root);
    this.soloInstance.dispose();
    this.soloInstance = new SculptureInstance(modelId, defaultProp, 'solo', 0.14);
    this.soloGroup.add(this.soloInstance.root);

    if (this.viewMode === 'gallery') {
      this.setViewMode('solo');
    } else {
      this.applyIdealCamera(false);
    }
  }

  public setParaphernalia(id: ParaphernaliaId): void {
    this.activeParaphernalia = id;
    this.soloInstance.setParaphernalia(id);
    if (this.viewMode === 'gallery') {
      this.setViewMode('solo');
    }
  }

  public setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.viewMode = mode;
    if (mode === 'gallery') {
      this.ensureGalleryBuilt();
      this.layoutGallery();
      this.soloGroup.visible = false;
      this.galleryGroup.visible = true;
    } else {
      this.soloGroup.visible = true;
      this.galleryGroup.visible = false;
    }
    this.applyIdealCamera(false);
  }

  public reframe(): void {
    this.applyIdealCamera(false);
  }

  public triggerHit(): void {
    if (this.viewMode === 'solo') {
      this.soloInstance.triggerHit();
    } else {
      for (const inst of this.galleryInstances) inst.triggerHit();
    }
  }

  public resetWear(): void {
    this.soloInstance.resetWear();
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

    this.soloInstance.setPixelRatio(dpr);
    for (const inst of this.galleryInstances) inst.setPixelRatio(dpr);
    if (this.viewMode === 'gallery') {
      this.layoutGallery();
    }
  }

  public updateAndRender(dt: number): CycleState {
    this.elapsed += dt;

    if (this.isTransitioningCam) {
      const k = 1 - Math.exp(-5.4 * dt);
      this.camera.position.lerp(this.desiredCamPos, k);
      this.controls.target.lerp(this.desiredTarget, k);
      if (this.camera.position.distanceTo(this.desiredCamPos) < 0.03) {
        this.isTransitioningCam = false;
      }
    }

    this.controls.update();

    // Compute smooth angular drag velocity for Escape the Void particle shedding wake
    this.offsetVec.copy(this.camera.position).sub(this.controls.target);
    this.currSpherical.setFromVector3(this.offsetVec);
    let dTheta = this.currSpherical.theta - this.prevSpherical.theta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const dPhi = this.currSpherical.phi - this.prevSpherical.phi;
    this.prevSpherical.copy(this.currSpherical);

    const targetWakeX = THREE.MathUtils.clamp(-dTheta * 9.5, -0.55, 0.55);
    const targetWakeY = THREE.MathUtils.clamp(dPhi * 7.5, -0.45, 0.45);
    const wakeLerp = 1 - Math.exp(-10 * dt);
    this.wakeVelocity.x = THREE.MathUtils.lerp(this.wakeVelocity.x, targetWakeX, wakeLerp);
    this.wakeVelocity.y = THREE.MathUtils.lerp(this.wakeVelocity.y, targetWakeY, wakeLerp);
    this.wakeVelocity.z = THREE.MathUtils.lerp(this.wakeVelocity.z, Math.abs(dTheta) * 2.2, wakeLerp);

    let activeState: CycleState;
    if (this.viewMode === 'solo') {
      this.soloInstance.setDragVelocity(
        this.wakeVelocity.x,
        this.wakeVelocity.y,
        this.wakeVelocity.z
      );
      activeState = this.soloInstance.update(dt, this.elapsed);
    } else {
      activeState = this.soloInstance.getCycleState();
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
    this.soloInstance.dispose();
    for (const inst of this.galleryInstances) inst.dispose();
    this.envMap.dispose();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
