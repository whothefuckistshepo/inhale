import type { CycleState, SmokingPhase, SmokingProfile } from '../types';

const LOOP_PHASES: SmokingPhase[] = [
  'idle',
  'draw',
  'travel',
  'lungIgnite',
  'shimmerRise',
  'euphoria',
  'exhale',
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Continuous smoking cycle featuring a SHOCK-VALUE OPENING sequence:
 *   0.0s -> 3.4s: Pure serene starlight sculpture — arms relaxed, zero prop, zero red/green.
 *   3.4s+:        Arm rises suddenly to lips, cigarette ignites molten amber-orange,
 *                 smoke floods chest, lungs ignite crimson, shimmer climbs spine, brain blooms green.
 */
export class SmokingCycleController {
  private profile: SmokingProfile;
  private phase: SmokingPhase = 'opening';
  private phaseElapsed = 0;
  private openingDuration = 3.4;
  private clock = 0;
  private wear = 0;
  private hitCount = 0;
  private coughTimer = 0;
  private pendingHit = false;
  private hasRevealed = false;
  private forceDrawFlag = false;
  private forceEuphoriaFlag = false;
  private forceRevealFlag = false;

  // Smoothed envelopes
  private drawSmooth = 0;
  private armLiftSmooth = 0;
  private propRevealSmooth = 0;
  private internalVisSmooth = 0.04;
  private lungRedSmooth = 0;
  private shimmerStrengthSmooth = 0;
  private shimmerProgress = 0;
  private headGreenSmooth = 0;
  private bongMilk = 0;

  private readonly state: CycleState = {
    phase: 'opening',
    phaseProgress: 0,
    openingProgress: 0,
    armLift: 0,
    propReveal: 0,
    internalVisibility: 0.04,
    draw: 0,
    smokeFlow: 0,
    lungRed: 0,
    shimmerProgress: 0,
    shimmerStrength: 0,
    headGreen: 0,
    headFlicker: 0,
    exhale: 0,
    breath: 0,
    tremor: 0,
    headTiltX: 0,
    headTiltZ: 0,
    bongMilk: 0,
    bongBubbles: 0,
    wear: 0,
    hitCount: 0,
    justStartedDraw: false,
    justHitEuphoria: false,
    justEnteredReveal: false,
  };

  constructor(profile: SmokingProfile, openingDuration = 3.4) {
    this.profile = profile;
    this.openingDuration = openingDuration;
    if (openingDuration <= 0.01) {
      this.phase = 'idle';
      this.hasRevealed = true;
      this.propRevealSmooth = 1;
      this.internalVisSmooth = 1;
    }
  }

  public setProfile(profile: SmokingProfile): void {
    this.profile = profile;
  }

  public getProfile(): SmokingProfile {
    return this.profile;
  }

  /**
   * Jump directly into a normalized loop position [0..1] (used by Gallery Mode
   * so all 5 figures smoke asynchronously immediately!).
   */
  public setInitialProgress(norm: number): void {
    this.hasRevealed = true;
    this.propRevealSmooth = 1;
    this.internalVisSmooth = 1;

    const total = this.getTotalLoopDuration();
    let remaining = ((norm % 1) + 1) % 1 * total;
    for (const ph of LOOP_PHASES) {
      const dur = this.getPhaseDuration(ph);
      if (remaining < dur) {
        this.phase = ph;
        this.phaseElapsed = remaining;
        break;
      }
      remaining -= dur;
    }
    if (this.phase === 'draw') {
      this.drawSmooth = 0.85;
      this.armLiftSmooth = 0.92;
      if (this.profile.isBong) this.bongMilk = 0.65;
    } else if (this.phase === 'lungIgnite') {
      this.lungRedSmooth = 0.92;
    } else if (this.phase === 'shimmerRise') {
      this.lungRedSmooth = 0.72;
      this.shimmerProgress = this.phaseElapsed / Math.max(0.01, this.getPhaseDuration('shimmerRise'));
      this.shimmerStrengthSmooth = 0.95;
    } else if (this.phase === 'euphoria') {
      this.lungRedSmooth = 0.42;
      this.headGreenSmooth = 0.95;
      this.shimmerProgress = 1;
    }
  }

  public triggerHit(): void {
    if (this.phase === 'opening') {
      this.enterPhase('draw');
    } else if (this.phase === 'idle' || this.phase === 'exhale') {
      this.enterPhase('draw');
    } else {
      this.pendingHit = true;
    }
  }

  public resetWear(): void {
    this.wear = 0;
    this.hitCount = 0;
    this.coughTimer = 0;
  }

  private getPhaseDuration(ph: SmokingPhase): number {
    if (ph === 'opening') return Math.max(0.01, this.openingDuration);
    const p = this.profile;
    const tol = 1 - this.wear * p.euphoriaToleranceDecay * 0.55;
    switch (ph) {
      case 'idle':
        return Math.max(0.32, p.idleDuration * (1 - this.wear * 0.22));
      case 'draw':
        return p.drawDuration;
      case 'travel':
        return p.travelDuration;
      case 'lungIgnite':
        return p.lungPeakDuration;
      case 'shimmerRise':
        return p.shimmerDuration;
      case 'euphoria':
        return Math.max(0.32, p.euphoriaDuration * tol);
      case 'exhale':
        return p.exhaleDuration;
    }
  }

  private getTotalLoopDuration(): number {
    let sum = 0;
    for (const ph of LOOP_PHASES) sum += this.getPhaseDuration(ph);
    return sum;
  }

  private enterPhase(next: SmokingPhase): void {
    const prev = this.phase;
    this.phase = next;
    this.phaseElapsed = 0;

    if (prev === 'opening' && next === 'draw') {
      this.hasRevealed = true;
      this.forceRevealFlag = true;
    }

    if (next === 'draw') {
      this.hitCount += 1;
      this.forceDrawFlag = true;
    } else if (next === 'lungIgnite') {
      this.wear = Math.min(1, this.wear + this.profile.wearRate * (1 - this.wear * 0.52));
      if (this.wear > 0.34 && Math.random() < this.profile.coughChance) {
        this.coughTimer = 0.55 + Math.random() * 0.4;
      }
    } else if (next === 'shimmerRise') {
      this.shimmerProgress = 0;
    } else if (next === 'euphoria') {
      this.forceEuphoriaFlag = true;
    }
  }

  public update(dt: number): CycleState {
    this.clock += dt;
    this.phaseElapsed += dt;
    this.forceDrawFlag = false;
    this.forceEuphoriaFlag = false;
    this.forceRevealFlag = false;

    const dur = this.getPhaseDuration(this.phase);
    if (this.phaseElapsed >= dur) {
      if (this.phase === 'opening') {
        this.enterPhase('draw');
      } else if (this.pendingHit && (this.phase === 'euphoria' || this.phase === 'exhale')) {
        this.pendingHit = false;
        this.enterPhase('draw');
      } else {
        const idx = LOOP_PHASES.indexOf(this.phase);
        const next = LOOP_PHASES[(idx + 1) % LOOP_PHASES.length];
        this.enterPhase(next);
      }
    }

    const pDur = this.getPhaseDuration(this.phase);
    const p = Math.min(1, this.phaseElapsed / Math.max(0.001, pDur));

    const prof = this.profile;
    const isOpening = this.phase === 'opening';
    const isDrawing = this.phase === 'draw';
    const isTraveling = this.phase === 'travel';
    const isLungPeak = this.phase === 'lungIgnite';
    const isShimmer = this.phase === 'shimmerRise';
    const isEuphoria = this.phase === 'euphoria';
    const isExhale = this.phase === 'exhale';

    const targetPropReveal = isOpening ? 0.0 : 1.0;
    const targetArmLift = isDrawing
      ? smoothstep(0.0, 0.38, p)
      : isTraveling
        ? (1 - smoothstep(0.0, 0.9, p)) * 0.85
        : 0.0;

    // During opening, internal organs stay veiled so the starlight body reads immaculate!
    const targetInternalVis = isOpening
      ? 0.04
      : isDrawing
        ? smoothstep(0.08, 0.85, p) * 0.85 + (this.hasRevealed && this.hitCount > 1 ? 0.15 : 0)
        : 1.0;

    const targetDraw = isOpening
      ? 0
      : isDrawing
        ? smoothstep(0.24, 0.55, p) * (1 - smoothstep(0.88, 1.0, p) * 0.25)
        : isTraveling
          ? (1 - p) * 0.38
          : 0;

    let targetSmokeFlow = 0;
    if (isDrawing) {
      targetSmokeFlow = prof.isBong ? p * 0.28 : smoothstep(0.32, 0.78, p) * 0.95;
    } else if (isTraveling) {
      targetSmokeFlow = 1.0 - Math.pow(p, 2.1) * 0.32;
    } else if (isLungPeak) {
      targetSmokeFlow = (1 - smoothstep(0, 0.5, p)) * 0.45;
    }

    let targetLungRed = isOpening ? 0 : prof.persistentFog * 0.26;
    if (!isOpening) {
      if (isDrawing) {
        targetLungRed = Math.max(targetLungRed, smoothstep(0.42, 1.0, p) * 0.48);
      } else if (isTraveling) {
        targetLungRed = 0.48 + smoothstep(0.0, 0.9, p) * 0.62;
      } else if (isLungPeak) {
        targetLungRed = 1.05 + Math.sin(p * Math.PI) * 0.16;
      } else if (isShimmer) {
        targetLungRed = lerp(1.05, 0.46, p);
      } else if (isEuphoria) {
        targetLungRed = lerp(0.46, 0.24 + this.wear * 0.22, p);
      } else if (isExhale) {
        targetLungRed = lerp(
          0.24 + this.wear * 0.22,
          prof.persistentFog * 0.26 + this.wear * 0.2,
          p
        );
      }
    }

    let targetShimmer = 0;
    if (isShimmer) {
      this.shimmerProgress = p;
      targetShimmer = Math.sin(Math.min(1, p) * Math.PI) * 1.25;
    } else if (isEuphoria && p < 0.28) {
      this.shimmerProgress = 1;
      targetShimmer = (1 - p / 0.28) * 0.58;
    }

    const euphScale = 1 - this.wear * prof.euphoriaToleranceDecay * 0.42;
    let targetGreen = 0;
    if (!isOpening) {
      if (isShimmer && p > 0.6) {
        targetGreen = smoothstep(0.6, 1.0, p) * 0.78 * euphScale;
      } else if (isEuphoria) {
        targetGreen = (0.78 + Math.sin(p * Math.PI) * 0.48) * euphScale;
      } else if (isExhale) {
        targetGreen = (1 - smoothstep(0, 0.62, p)) * 0.58 * euphScale;
      }
    }

    if (prof.isBong && !isOpening) {
      if (isDrawing) {
        this.bongMilk = Math.min(1, this.bongMilk + dt * 0.62);
      } else if (isTraveling) {
        this.bongMilk = Math.max(0, this.bongMilk - dt * 1.85);
      } else {
        this.bongMilk = Math.max(0, this.bongMilk - dt * 1.1);
      }
    } else {
      this.bongMilk = 0;
    }

    const approach = (a: number, b: number, speed: number) => a + (b - a) * (1 - Math.exp(-speed * dt));
    this.propRevealSmooth = approach(this.propRevealSmooth, targetPropReveal, isDrawing ? 9.0 : 10.0);
    this.armLiftSmooth = approach(this.armLiftSmooth, targetArmLift, isDrawing ? 8.2 : 4.8);
    this.internalVisSmooth = approach(this.internalVisSmooth, targetInternalVis, isOpening ? 6.0 : 3.4);
    this.drawSmooth = approach(this.drawSmooth, targetDraw, 9.0);
    this.lungRedSmooth = approach(this.lungRedSmooth, targetLungRed, isLungPeak ? 8.5 : 4.4);
    this.shimmerStrengthSmooth = approach(this.shimmerStrengthSmooth, targetShimmer, 11.0);
    this.headGreenSmooth = approach(this.headGreenSmooth, targetGreen, isEuphoria ? 7.5 : 4.8);

    let breath = Math.sin(this.clock * 1.25) * 0.18;
    if (isDrawing || isTraveling) breath += 0.65 * Math.max(this.drawSmooth, targetSmokeFlow);
    if (isLungPeak) breath += 0.85;
    if (isExhale) breath += (1 - p) * 0.4;

    let tremor = isOpening ? 0 : prof.tremorAmp * (this.wear * 0.85 + (isLungPeak ? 0.65 : 0));
    if (this.coughTimer > 0 && !isOpening) {
      this.coughTimer -= dt;
      tremor += prof.tremorAmp * 2.1 * Math.abs(Math.sin(this.clock * 32.0));
    }
    if (prof.isBong && (isLungPeak || isTraveling)) {
      tremor += prof.tremorAmp * 1.1;
    }

    const tiltTargetX = isOpening
      ? Math.sin(this.clock * 0.45) * 0.025
      : isEuphoria
        ? -prof.headTiltAmp * Math.sin(p * Math.PI)
        : isDrawing
          ? 0.065
          : Math.sin(this.clock * 0.7) * 0.015;
    const tiltTargetZ = isOpening
      ? Math.cos(this.clock * 0.35) * 0.028
      : isEuphoria
        ? prof.headTiltAmp * 0.62 * Math.sin(p * Math.PI * 0.9)
        : Math.cos(this.clock * 0.55) * 0.012;

    const s = this.state;
    s.phase = this.phase;
    s.phaseProgress = p;
    s.openingProgress = isOpening ? p : 1.0;
    s.armLift = this.armLiftSmooth;
    s.propReveal = this.propRevealSmooth;
    s.internalVisibility = this.internalVisSmooth;
    s.draw = this.drawSmooth;
    s.smokeFlow = targetSmokeFlow;
    s.lungRed = this.lungRedSmooth;
    s.shimmerProgress = this.shimmerProgress;
    s.shimmerStrength = this.shimmerStrengthSmooth;
    s.headGreen = this.headGreenSmooth;
    s.headFlicker = (prof.isVapeLed ? 0.55 : 0.0) + this.wear * 0.62;
    s.exhale = isExhale ? Math.sin(p * Math.PI) : 0;
    s.breath = breath;
    s.tremor = tremor;
    s.headTiltX = approach(s.headTiltX, tiltTargetX, 3.6);
    s.headTiltZ = approach(s.headTiltZ, tiltTargetZ, 3.2);
    s.bongMilk = this.bongMilk;
    s.bongBubbles = prof.isBong && isDrawing ? Math.min(1, 0.35 + p * 0.85) : 0;
    s.wear = this.wear;
    s.hitCount = this.hitCount;
    s.justStartedDraw = this.forceDrawFlag;
    s.justHitEuphoria = this.forceEuphoriaFlag;
    s.justEnteredReveal = this.forceRevealFlag;

    return s;
  }

  public getState(): CycleState {
    return this.state;
  }
}
