import * as THREE from 'three';
import { SMOKING_PROFILES } from '../config/archetypes';
import { instantiateGlbFigureRig } from '../models/GlbSculptureLoader';
import { instantiateProceduralStarlightRig } from '../models/ProceduralStarlightModels';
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
  private readonly propAnchorGroup = new THREE.Group();
  private prop: ParaphernaliaRig;
  private readonly particles: SmokeParticleSystem;
  private readonly cycle: SmokingCycleController;

  private readonly lungColor = new THREE.Color();
  private readonly wearLungColor = new THREE.Color();
  private readonly euphoriaColor = new THREE.Color();
  private readonly emberColor = new THREE.Color();
  private readonly smokeTint = new THREE.Color();

  private readonly tmpTipWorld = new THREE.Vector3();
  private readonly tmpWaterWorld = new THREE.Vector3();
  private readonly tmpTipLocal = new THREE.Vector3();
  private readonly tmpMouthLocal = new THREE.Vector3();
  private readonly tmpWaterLocal = new THREE.Vector3();
  private readonly tmpPropPos = new THREE.Vector3();
  private readonly tmpPropEuler = new THREE.Euler();
  private readonly invRootMatrix = new THREE.Matrix4();

  private readonly airwayLeftPts: THREE.Vector3[];
  private readonly airwayRightPts: THREE.Vector3[];
  private readonly shimmerPts: THREE.Vector3[];
  private readonly airwaySplineLeft: THREE.CatmullRomCurve3;
  private readonly airwaySplineRight: THREE.CatmullRomCurve3;
  private readonly shimmerSpline: THREE.CatmullRomCurve3;

  private airwayEmitAcc = 0;
  private shimmerEmitAcc = 0;
  private wispEmitAcc = 0;
  private exhaleEmitAcc = 0;
  private bubbleEmitAcc = 0;
  private sootEmitAcc = 0;
  private time = 0;

  private constructor(
    figure: FigureRig,
    paraphernaliaId: ParaphernaliaId,
    densityTier: DensityTier,
    initialProgress: number | null
  ) {
    this.modelId = figure.id;
    this.paraphernaliaId = paraphernaliaId;
    this.densityTier = densityTier;
    this.figure = figure;
    this.root.add(figure.root);

    this.root.add(this.propAnchorGroup);
    this.prop = createParaphernaliaRig(paraphernaliaId, densityTier);
    this.propAnchorGroup.add(this.prop.root);

    this.airwayLeftPts = Array.from({ length: 5 }, () => new THREE.Vector3());
    this.airwayRightPts = Array.from({ length: 5 }, () => new THREE.Vector3());
    this.shimmerPts = Array.from({ length: 4 }, () => new THREE.Vector3());
    this.airwaySplineLeft = new THREE.CatmullRomCurve3(this.airwayLeftPts);
    this.airwaySplineRight = new THREE.CatmullRomCurve3(this.airwayRightPts);
    this.shimmerSpline = new THREE.CatmullRomCurve3(this.shimmerPts);

    const maxParticles = densityTier === 'gallery' ? 320 : 1050;
    this.particles = new SmokeParticleSystem(maxParticles);
    this.particles.setSplines(this.airwaySplineLeft, this.airwaySplineRight, this.shimmerSpline);
    this.root.add(this.particles.points);

    this.cycle = new SmokingCycleController(SMOKING_PROFILES[paraphernaliaId]);
    if (initialProgress !== null) {
      this.cycle.setInitialProgress(initialProgress);
    }

    this.refreshSplines();
    this.applyProfileColors();
  }

  public static async create(
    modelId: ModelId,
    paraphernaliaId: ParaphernaliaId,
    densityTier: DensityTier,
    initialProgress: number | null = null
  ): Promise<SculptureInstance> {
    const figure =
      modelId === 'seraph'
        ? await instantiateGlbFigureRig(densityTier)
        : instantiateProceduralStarlightRig(modelId, densityTier);
    return new SculptureInstance(figure, paraphernaliaId, densityTier, initialProgress);
  }

  private refreshSplines(): void {
    this.root.updateMatrixWorld(true);
    this.invRootMatrix.copy(this.root.matrixWorld).invert();
    this.figure.getMouthLocal(this.tmpMouthLocal);

    const throatX = this.tmpMouthLocal.x;
    const throatY = this.tmpMouthLocal.y - 0.1;
    const carinaY = this.figure.chestCenterY + 0.11;

    this.airwayLeftPts[0].copy(this.tmpMouthLocal);
    this.airwayLeftPts[1].set(throatX, throatY, 0.035);
    this.airwayLeftPts[2].set(0, (throatY + carinaY) * 0.5, 0.02);
    this.airwayLeftPts[3].set(-0.025, carinaY, 0.01);
    this.airwayLeftPts[4].copy(this.figure.leftLungLocal);

    this.airwayRightPts[0].copy(this.tmpMouthLocal);
    this.airwayRightPts[1].set(throatX, throatY, 0.035);
    this.airwayRightPts[2].set(0, (throatY + carinaY) * 0.5, 0.02);
    this.airwayRightPts[3].set(0.025, carinaY, 0.01);
    this.airwayRightPts[4].copy(this.figure.rightLungLocal);

    this.shimmerPts[0].set(0, this.figure.chestCenterY - 0.02, -0.04);
    this.shimmerPts[1].set(0, this.figure.chestCenterY + 0.14, -0.045);
    this.shimmerPts[2].set(0, this.figure.neckPivotY + 0.03, -0.035);
    this.shimmerPts[3].set(0, this.figure.headCenterY + 0.02, 0.0);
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

  public getCycleState(): CycleState {
    return this.cycle.getState();
  }

  public setParaphernalia(id: ParaphernaliaId): void {
    if (id === this.paraphernaliaId) return;
    this.propAnchorGroup.remove(this.prop.root);
    this.prop.dispose();

    this.paraphernaliaId = id;
    this.prop = createParaphernaliaRig(id, this.densityTier);
    this.propAnchorGroup.add(this.prop.root);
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

    // 1. Update skeleton / procedural pivot pose & refresh splines
    this.figure.updatePose(state, dt, elapsed, this.root);
    this.refreshSplines();

    // 2. Push uniforms into GPU-skinned starlight lattice & optical crystal veil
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
    pm.uInternalVisibility.value = 1;

    const gm = this.figure.glassMaterial.uniforms;
    gm.uTime.value = elapsed;
    gm.uBreath.value = state.breath;
    gm.uLungRed.value = state.lungRed;
    gm.uWear.value = state.wear;
    gm.uHeadGreen.value = state.headGreen;
    gm.uInternalVisibility.value = 1;

    // 3. Modulate internal organ lights
    this.figure.chestLight.intensity = state.lungRed * 1.65 + state.wear * 0.25;
    this.figure.headLight.intensity = state.headGreen * 1.5;

    // 4. Dock paraphernalia cleanly to hand socket (Seraph) or floating rest/mouth anchor (v1 originals)
    const { scale } = this.figure.getPropPlacement(
      state,
      Boolean(profile.isBong),
      this.tmpPropPos,
      this.tmpPropEuler
    );
    this.propAnchorGroup.visible = true;
    this.propAnchorGroup.position.copy(this.tmpPropPos);
    this.propAnchorGroup.rotation.copy(this.tmpPropEuler);
    this.prop.root.scale.setScalar(scale);
    this.propAnchorGroup.updateMatrixWorld(true);
    this.prop.update(state, dt, elapsed);

    // 5. Emit live smoking particles from world ember tip / mouth / bong water
    this.prop.getWorldEmberTip(this.tmpTipWorld);
    this.tmpTipLocal.copy(this.tmpTipWorld).applyMatrix4(this.invRootMatrix);

    if (state.smokeFlow > 0.05) {
      const rate = (this.densityTier === 'gallery' ? 16 : 36) * profile.smokeDensity * state.smokeFlow;
      this.airwayEmitAcc += rate * dt;
      while (this.airwayEmitAcc >= 1) {
        this.airwayEmitAcc -= 1;
        this.particles.spawnAirwaySmoke(
          this.tmpTipLocal,
          this.smokeTint,
          this.lungColor,
          profile.isBong ? 0.58 : 0.8
        );
      }
    }

    if (state.shimmerStrength > 0.1) {
      const rate = (this.densityTier === 'gallery' ? 16 : 38) * state.shimmerStrength;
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

    const shouldWisp = !profile.isVapeLed || state.draw > 0.25;
    if (shouldWisp) {
      const baseRate = profile.isVapeLed
        ? 3.5
        : (this.densityTier === 'gallery' ? 3.5 : 8.5) *
          (0.65 + state.draw * 1.45) *
          Math.min(1.4, profile.smokeDensity);
      this.wispEmitAcc += baseRate * dt;
      while (this.wispEmitAcc >= 1) {
        this.wispEmitAcc -= 1;
        this.particles.spawnEmberWisp(
          this.tmpTipLocal,
          this.smokeTint,
          this.emberColor,
          0.75 + state.draw * 0.85
        );
      }
    }

    if (state.exhale > 0.08) {
      const rate = (this.densityTier === 'gallery' ? 14 : 38) * profile.smokeDensity * state.exhale;
      this.exhaleEmitAcc += rate * dt;
      while (this.exhaleEmitAcc >= 1) {
        this.exhaleEmitAcc -= 1;
        this.particles.spawnExhalePuff(
          this.tmpMouthLocal,
          this.smokeTint,
          this.lungColor,
          state.wear,
          profile.smokeDensity
        );
      }
    }

    if (state.bongBubbles > 0.05 && this.prop.getWorldWaterCenter) {
      this.prop.getWorldWaterCenter(this.tmpWaterWorld);
      this.tmpWaterLocal.copy(this.tmpWaterWorld).applyMatrix4(this.invRootMatrix);
      const rate = (this.densityTier === 'gallery' ? 14 : 30) * state.bongBubbles;
      this.bubbleEmitAcc += rate * dt;
      while (this.bubbleEmitAcc >= 1) {
        this.bubbleEmitAcc -= 1;
        this.particles.spawnBongBubble(this.tmpWaterLocal);
      }
    }

    if (state.wear > 0.25 && this.time > 0.1) {
      const rate = (this.densityTier === 'gallery' ? 2.2 : 6.5) * state.wear;
      this.sootEmitAcc += rate * dt;
      while (this.sootEmitAcc >= 1) {
        this.sootEmitAcc -= 1;
        const side = Math.random() < 0.5 ? this.figure.leftLungLocal : this.figure.rightLungLocal;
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
