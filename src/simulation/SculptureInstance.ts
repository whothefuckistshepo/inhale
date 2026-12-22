import * as THREE from 'three';
import { SMOKING_PROFILES } from '../config/archetypes';
import { createFigureRig } from '../models';
import { createParaphernaliaRig } from '../paraphernalia';
import { SmokeParticleSystem } from '../shaders/SmokeParticleSystem';
import type {
  CycleState,
  DensityTier,
  FigureRig,
  ModelId,
  ParaphernaliaId,
  ParaphernaliaRig,
} from '../types';
import { SmokingCycleController } from './SmokingCycleController';

export class SculptureInstance {
  public readonly root = new THREE.Group();
  public readonly modelId: ModelId;
  private paraphernaliaId: ParaphernaliaId;
  private readonly densityTier: DensityTier;
  private readonly figure: FigureRig;
  private prop: ParaphernaliaRig;
  private readonly particles: SmokeParticleSystem;
  private readonly cycle: SmokingCycleController;

  private readonly lungColor = new THREE.Color();
  private readonly wearLungColor = new THREE.Color();
  private readonly euphoriaColor = new THREE.Color();
  private readonly emberColor = new THREE.Color();
  private readonly smokeTint = new THREE.Color();

  private readonly tmpTipLocal = new THREE.Vector3();
  private readonly tmpMouthLocal = new THREE.Vector3();
  private readonly tmpWaterLocal = new THREE.Vector3();
  private readonly tmpWorld = new THREE.Vector3();
  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpTargetEuler = new THREE.Euler();
  private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly invRootMatrix = new THREE.Matrix4();

  private airwayEmitAcc = 0;
  private shimmerEmitAcc = 0;
  private wispEmitAcc = 0;
  private exhaleEmitAcc = 0;
  private bubbleEmitAcc = 0;
  private sootEmitAcc = 0;
  private time = 0;

  constructor(
    modelId: ModelId,
    paraphernaliaId: ParaphernaliaId,
    densityTier: DensityTier,
    initialProgress = 0.08
  ) {
    this.modelId = modelId;
    this.paraphernaliaId = paraphernaliaId;
    this.densityTier = densityTier;

    this.figure = createFigureRig(modelId, densityTier);
    this.root.add(this.figure.root);

    this.prop = createParaphernaliaRig(paraphernaliaId, densityTier);
    this.root.add(this.prop.root);

    const maxParticles = densityTier === 'gallery' ? 380 : 1150;
    this.particles = new SmokeParticleSystem(maxParticles);
    this.particles.setSplines(
      this.figure.airwaySplineLeft,
      this.figure.airwaySplineRight,
      this.figure.shimmerSpline
    );
    this.root.add(this.particles.points);

    this.cycle = new SmokingCycleController(SMOKING_PROFILES[paraphernaliaId]);
    this.cycle.setInitialProgress(initialProgress);
    this.applyProfileColors();
  }

  private applyProfileColors(): void {
    const profile = SMOKING_PROFILES[this.paraphernaliaId];
    this.lungColor.set(profile.lungColor);
    this.wearLungColor.set(profile.wearLungColor);
    this.euphoriaColor.set(profile.euphoriaColor);
    this.emberColor.set(profile.emberColor);
    this.smokeTint.set(profile.smokeTint);

    const pm = this.figure.pointMaterial.uniforms;
    pm.uLungColor.value.copy(this.lungColor);
    pm.uWearLungColor.value.copy(this.wearLungColor);
    pm.uEuphoriaColor.value.copy(this.euphoriaColor);
    pm.uPersistentFog.value = profile.persistentFog;

    const gm = this.figure.glassMaterial.uniforms;
    gm.uLungColor.value.copy(this.lungColor);
    gm.uEuphoriaColor.value.copy(this.euphoriaColor);

    this.figure.chestLight.color.copy(this.lungColor);
    this.figure.headLight.color.copy(this.euphoriaColor);
  }

  public getParaphernaliaId(): ParaphernaliaId {
    return this.paraphernaliaId;
  }

  public getBoundingRadius(): number {
    return this.figure.boundingRadius;
  }

  public getCycleState(): CycleState {
    return this.cycle.getState();
  }

  public setParaphernalia(id: ParaphernaliaId): void {
    if (id === this.paraphernaliaId) return;
    this.root.remove(this.prop.root);
    this.prop.dispose();

    this.paraphernaliaId = id;
    this.prop = createParaphernaliaRig(id, this.densityTier);
    this.root.add(this.prop.root);
    this.cycle.setProfile(SMOKING_PROFILES[id]);
    this.applyProfileColors();
  }

  public setPixelRatio(dpr: number): void {
    this.figure.pointMaterial.uniforms.uPixelRatio.value = dpr;
    this.particles.setPixelRatio(dpr);
  }

  public setDragVelocity(vx: number, vy: number, vz: number): void {
    this.figure.pointMaterial.uniforms.uDragVelocity.value.set(vx, vy, vz);
  }

  public triggerHit(): void {
    this.cycle.triggerHit();
  }

  public resetWear(): void {
    this.cycle.resetWear();
    this.particles.clear();
  }

  public update(dt: number, elapsed: number): CycleState {
    this.time = elapsed;
    const state = this.cycle.update(dt);
    const profile = SMOKING_PROFILES[this.paraphernaliaId];

    // Update figure shader uniforms
    const pm = this.figure.pointMaterial.uniforms;
    pm.uTime.value = elapsed;
    pm.uBreath.value = state.breath;
    pm.uTremor.value = state.tremor;
    pm.uLungRed.value = state.lungRed;
    pm.uWear.value = state.wear;
    pm.uShimmerProgress.value = state.shimmerProgress;
    pm.uShimmerStrength.value = state.shimmerStrength;
    pm.uHeadGreen.value = state.headGreen;
    pm.uHeadFlicker.value = state.headFlicker;
    pm.uHeadTilt.value.set(state.headTiltX, state.headTiltZ);

    const gm = this.figure.glassMaterial.uniforms;
    gm.uTime.value = elapsed;
    gm.uBreath.value = state.breath;
    gm.uLungRed.value = state.lungRed;
    gm.uWear.value = state.wear;
    gm.uHeadGreen.value = state.headGreen;
    gm.uHeadTilt.value.set(state.headTiltX, state.headTiltZ);

    // Subtle internal organ point lights illuminating crystal ribs & edges
    this.figure.chestLight.intensity = 0.2 + state.lungRed * 2.25 + state.wear * 0.45;
    this.figure.headLight.intensity = state.headGreen * 2.15;

    // Position paraphernalia smoothly between rest & mouth dock (accounting for mouthpieceOffset)
    const dockT = Math.min(1, state.draw * 1.15);
    const drawRot = this.prop.drawRotationEuler;
    const restRot = this.prop.restRotationEuler;

    this.tmpTargetEuler.set(
      THREE.MathUtils.lerp(restRot.x, drawRot.x + state.headTiltX * 0.5, dockT),
      THREE.MathUtils.lerp(restRot.y, drawRot.y, dockT),
      THREE.MathUtils.lerp(restRot.z, drawRot.z + state.headTiltZ * 0.4, dockT)
    );
    this.tmpTargetQuat.setFromEuler(this.tmpTargetEuler);

    // Dock exact mouthpieceOffset onto figure's mouthAnchor for all 25 pairings
    this.tmpTargetPos.copy(this.figure.restAnchor).lerp(this.figure.mouthAnchor, dockT);
    // Slight idle float when resting
    const floatY = (1 - dockT) * Math.sin(elapsed * 1.45) * 0.035;
    this.tmpTargetPos.y += floatY;

    // Subtract rotated mouthpieceOffset so mouthpiece hits mouthAnchor squarely
    this.tmpMouthLocal.copy(this.prop.mouthpieceOffset).applyQuaternion(this.tmpTargetQuat);
    this.tmpTargetPos.sub(this.tmpMouthLocal);

    this.prop.root.position.lerp(this.tmpTargetPos, 1 - Math.exp(-10 * dt));
    this.prop.root.quaternion.slerp(this.tmpTargetQuat, 1 - Math.exp(-10 * dt));
    this.prop.root.updateMatrixWorld(true);
    this.prop.update(state, dt, elapsed);

    // Transform prop world emitter coords into sculpture root-local space for particle pool
    this.root.updateMatrixWorld(true);
    this.invRootMatrix.copy(this.root.matrixWorld).invert();

    this.prop.getWorldEmberTip(this.tmpWorld);
    this.tmpTipLocal.copy(this.tmpWorld).applyMatrix4(this.invRootMatrix);

    // 1. Airway smoke stream travelling from mouthpiece -> throat -> left/right lungs
    if (state.smokeFlow > 0.05) {
      const rate = (this.densityTier === 'gallery' ? 28 : 68) * profile.smokeDensity * state.smokeFlow;
      this.airwayEmitAcc += rate * dt;
      while (this.airwayEmitAcc >= 1) {
        this.airwayEmitAcc -= 1;
        this.particles.spawnAirwaySmoke(
          this.tmpTipLocal,
          this.smokeTint,
          this.lungColor,
          profile.isBong ? 0.62 : 0.85
        );
      }
    }

    // 2. Ascending shimmer sparks spiralling up X-ray neck spine
    if (state.shimmerStrength > 0.12) {
      const rate = (this.densityTier === 'gallery' ? 18 : 42) * state.shimmerStrength;
      this.shimmerEmitAcc += rate * dt;
      while (this.shimmerEmitAcc >= 1) {
        this.shimmerEmitAcc -= 1;
        this.particles.spawnShimmerSpark(
          state.shimmerProgress,
          this.lungColor,
          this.euphoriaColor
        );
      }
    }

    // 3. Ambient wisps off glowing ember tip (suppressed on vape unless drawing)
    const shouldWisp = !profile.isVapeLed || state.draw > 0.25;
    if (shouldWisp) {
      const baseRate = profile.isVapeLed
        ? 4
        : (this.densityTier === 'gallery' ? 4 : 9) * (0.65 + state.draw * 1.45) * Math.min(1.4, profile.smokeDensity);
      this.wispEmitAcc += baseRate * dt;
      while (this.wispEmitAcc >= 1) {
        this.wispEmitAcc -= 1;
        this.particles.spawnEmberWisp(
          this.tmpTipLocal,
          this.smokeTint,
          this.emberColor,
          0.8 + state.draw * 0.9
        );
      }
    }

    // 4. Drifting exhale plume from mouth
    if (state.exhale > 0.08) {
      const rate = (this.densityTier === 'gallery' ? 16 : 44) * profile.smokeDensity * state.exhale;
      this.exhaleEmitAcc += rate * dt;
      while (this.exhaleEmitAcc >= 1) {
        this.exhaleEmitAcc -= 1;
        this.particles.spawnExhalePuff(
          this.figure.mouthAnchor,
          this.smokeTint,
          this.lungColor,
          state.wear,
          profile.smokeDensity
        );
      }
    }

    // 5. Bong water percolation bubbles
    if (state.bongBubbles > 0.05 && this.prop.getWorldWaterCenter) {
      this.prop.getWorldWaterCenter(this.tmpWorld);
      this.tmpWaterLocal.copy(this.tmpWorld).applyMatrix4(this.invRootMatrix);
      const rate = (this.densityTier === 'gallery' ? 18 : 38) * state.bongBubbles;
      this.bubbleEmitAcc += rate * dt;
      while (this.bubbleEmitAcc >= 1) {
        this.bubbleEmitAcc -= 1;
        this.particles.spawnBongBubble(this.tmpWaterLocal);
      }
    }

    // 6. Settling dark soot specks inside chest at higher cumulative wear
    if (state.wear > 0.25 && this.time > 0.1) {
      const rate = (this.densityTier === 'gallery' ? 2.5 : 7) * state.wear;
      this.sootEmitAcc += rate * dt;
      while (this.sootEmitAcc >= 1) {
        this.sootEmitAcc -= 1;
        const side = Math.random() < 0.5 ? this.figure.leftLungCenter : this.figure.rightLungCenter;
        this.particles.spawnChestSoot(side, this.wearLungColor);
      }
    }

    this.particles.update(dt, elapsed);
    return state;
  }

  public dispose(): void {
    this.figure.dispose();
    this.prop.dispose();
    this.particles.dispose();
  }
}
