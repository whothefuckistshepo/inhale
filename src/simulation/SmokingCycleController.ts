import type { CycleState, SmokingPhase, SmokingProfile } from '../types';

const PHASE_ORDER: SmokingPhase[] = [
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

/**
 * Continuous 6-stage smoking cycle with silent cumulative wear & tolerance decay.
 */
export class SmokingCycleController {
  private profile: SmokingProfile;
  private phase: SmokingPhase = 'idle';
  private phaseElapsed = 0;
  private clock = 0;
  private wear = 0;
  private hitCount = 0;
  private coughTimer = 0;
  private pendingHit = false;
  private forceDrawFlag = false;
  private forceEuphoriaFlag = false;

  // Smoothed continuous envelopes
  private drawSmooth = 0;
  private lungRedSmooth = 0;
  private shimmerStrengthSmooth = 0;
  private shimmerProgress = 0;
  private headGreenSmooth = 0;
  private bongMilk = 0;

  private readonly state: CycleState = {
    phase: 'idle',
    phaseProgress: 0,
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
  };

  constructor(profile: SmokingProfile) {
    this.profile = profile;
  }

  public setProfile(profile: SmokingProfile): void {
    this.profile = profile;
  }

  public getProfile(): SmokingProfile {
    return this.profile;
  }

  /**
   * Jump to a normalized position [0..1] along the full cycle for staggered Gallery displays
   * or to begin Solo mode right as the first inhale starts.
   */
  public setInitialProgress(norm: number): void {
    const total = this.getTotalDuration();
    let remaining = ((norm % 1) + 1) % 1 * total;
    for (const ph of PHASE_ORDER) {
      const dur = this.getPhaseDuration(ph);
      if (remaining < dur) {
        this.phase = ph;
        this.phaseElapsed = remaining;
        break;
      }
      remaining -= dur;
    }
    // Seed gentle realistic envelopes for instantaneous gallery legibility
    if (this.phase === 'lungIgnite') {
      this.lungRedSmooth = 0.85;
    } else if (this.phase === 'shimmerRise') {
      this.lungRedSmooth = 0.72;
      this.shimmerProgress = this.phaseElapsed / Math.max(0.01, this.getPhaseDuration('shimmerRise'));
      this.shimmerStrengthSmooth = 0.9;
    } else if (this.phase === 'euphoria') {
      this.lungRedSmooth = 0.45;
      this.headGreenSmooth = 0.95;
      this.shimmerProgress = 1;
    } else if (this.phase === 'draw') {
      this.drawSmooth = 0.8;
      if (this.profile.isBong) this.bongMilk = 0.65;
    }
  }

  public triggerHit(): void {
    if (this.phase === 'idle' || this.phase === 'exhale') {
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
    const p = this.profile;
    // Tolerance subtly shortens euphoria and slightly speeds restless idle draws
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

  private getTotalDuration(): number {
    let sum = 0;
    for (const ph of PHASE_ORDER) sum += this.getPhaseDuration(ph);
    return sum;
  }

  private enterPhase(next: SmokingPhase): void {
    this.phase = next;
    this.phaseElapsed = 0;

    if (next === 'draw') {
      this.hitCount += 1;
      this.forceDrawFlag = true;
    } else if (next === 'lungIgnite') {
      // Asymptotic wear accumulation — silent visual toll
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

    const dur = this.getPhaseDuration(this.phase);
    if (this.phaseElapsed >= dur) {
      if (this.pendingHit && (this.phase === 'euphoria' || this.phase === 'exhale')) {
        this.pendingHit = false;
        this.enterPhase('draw');
      } else {
        const idx = PHASE_ORDER.indexOf(this.phase);
        const next = PHASE_ORDER[(idx + 1) % PHASE_ORDER.length];
        this.enterPhase(next);
      }
    }

    const pDur = this.getPhaseDuration(this.phase);
    const p = Math.min(1, this.phaseElapsed / Math.max(0.001, pDur));

    const prof = this.profile;
    const isDrawing = this.phase === 'draw';
    const isTraveling = this.phase === 'travel';
    const isLungPeak = this.phase === 'lungIgnite';
    const isShimmer = this.phase === 'shimmerRise';
    const isEuphoria = this.phase === 'euphoria';
    const isExhale = this.phase === 'exhale';

    // Target continuous channels
    const targetDraw = isDrawing
      ? smoothstep(0, 0.25, p) * (1 - smoothstep(0.86, 1.0, p) * 0.3)
      : isTraveling
        ? (1 - p) * 0.4
        : 0;

    let targetSmokeFlow = 0;
    if (isDrawing) {
      targetSmokeFlow = prof.isBong ? p * 0.25 : smoothstep(0.18, 0.72, p) * 0.9;
    } else if (isTraveling) {
      targetSmokeFlow = 1.0 - Math.pow(p, 2.2) * 0.35;
    } else if (isLungPeak) {
      targetSmokeFlow = (1 - smoothstep(0, 0.5, p)) * 0.45;
    }

    let targetLungRed = prof.persistentFog * 0.26;
    if (isDrawing) {
      targetLungRed = Math.max(targetLungRed, smoothstep(0.28, 1.0, p) * 0.42);
    } else if (isTraveling) {
      targetLungRed = 0.42 + smoothstep(0.0, 0.9, p) * 0.62;
    } else if (isLungPeak) {
      targetLungRed = 1.0 + Math.sin(p * Math.PI) * 0.14;
    } else if (isShimmer) {
      targetLungRed = THREE.MathUtilsLerp(1.0, 0.46, p);
    } else if (isEuphoria) {
      targetLungRed = THREE.MathUtilsLerp(0.46, 0.24 + this.wear * 0.22, p);
    } else if (isExhale) {
      targetLungRed = THREE.MathUtilsLerp(
        0.24 + this.wear * 0.22,
        prof.persistentFog * 0.26 + this.wear * 0.2,
        p
      );
    }

    let targetShimmer = 0;
    if (isShimmer) {
      this.shimmerProgress = p;
      targetShimmer = Math.sin(Math.min(1, p) * Math.PI) * 1.15;
    } else if (isEuphoria && p < 0.28) {
      this.shimmerProgress = 1;
      targetShimmer = (1 - p / 0.28) * 0.55;
    } else {
      targetShimmer = 0;
    }

    // Tolerance subtly weakens & destabilizes euphoria over many hits
    const euphScale = 1 - this.wear * prof.euphoriaToleranceDecay * 0.42;
    let targetGreen = 0;
    if (isShimmer && p > 0.62) {
      targetGreen = smoothstep(0.62, 1.0, p) * 0.72 * euphScale;
    } else if (isEuphoria) {
      targetGreen = (0.72 + Math.sin(p * Math.PI) * 0.48) * euphScale;
    } else if (isExhale) {
      targetGreen = (1 - smoothstep(0, 0.62, p)) * 0.58 * euphScale;
    }

    // Bong chamber milk builds intensely during draw, then clears rapidly into airway
    if (prof.isBong) {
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

    // Smooth exponential approach
    const lerp = (a: number, b: number, speed: number) => a + (b - a) * (1 - Math.exp(-speed * dt));
    this.drawSmooth = lerp(this.drawSmooth, targetDraw, 9.0);
    this.lungRedSmooth = lerp(this.lungRedSmooth, targetLungRed, isLungPeak ? 8.5 : 4.2);
    this.shimmerStrengthSmooth = lerp(this.shimmerStrengthSmooth, targetShimmer, 11.0);
    this.headGreenSmooth = lerp(this.headGreenSmooth, targetGreen, isEuphoria ? 7.5 : 4.8);

    // Breathing expansion curve
    let breath = Math.sin(this.clock * 1.35) * 0.16;
    if (isDrawing || isTraveling) breath += 0.65 * Math.max(this.drawSmooth, targetSmokeFlow);
    if (isLungPeak) breath += 0.85;
    if (isExhale) breath += (1 - p) * 0.42;

    // Cough micro-spasm & tremor amplitude
    let tremor = prof.tremorAmp * (this.wear * 0.85 + (isLungPeak ? 0.65 : 0));
    if (this.coughTimer > 0) {
      this.coughTimer -= dt;
      tremor += prof.tremorAmp * 2.1 * Math.abs(Math.sin(this.clock * 32.0));
    }
    if (prof.isBong && (isLungPeak || isTraveling)) {
      tremor += prof.tremorAmp * 1.1;
    }

    // Blissful subtle head tilt on green euphoria; slight forward nod during draw
    const tiltTargetX = isEuphoria
      ? -prof.headTiltAmp * Math.sin(p * Math.PI)
      : isDrawing
        ? 0.055
        : Math.sin(this.clock * 0.7) * 0.015;
    const tiltTargetZ = isEuphoria
      ? prof.headTiltAmp * 0.62 * Math.sin(p * Math.PI * 0.9)
      : Math.cos(this.clock * 0.55) * 0.012;

    const s = this.state;
    s.phase = this.phase;
    s.phaseProgress = p;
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
    s.headTiltX = lerp(s.headTiltX, tiltTargetX, 3.6);
    s.headTiltZ = lerp(s.headTiltZ, tiltTargetZ, 3.2);
    s.bongMilk = this.bongMilk;
    s.bongBubbles = prof.isBong && isDrawing ? Math.min(1, 0.35 + p * 0.85) : 0;
    s.wear = this.wear;
    s.hitCount = this.hitCount;
    s.justStartedDraw = this.forceDrawFlag;
    s.justHitEuphoria = this.forceEuphoriaFlag;

    return s;
  }

  public getState(): CycleState {
    return this.state;
  }
}

// Helper namespace replacement without extra import overhead
const THREE = {
  MathUtilsLerp: (a: number, b: number, t: number) => a + (b - a) * t,
};
