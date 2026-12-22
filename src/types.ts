import type * as THREE from 'three';

export type ModelId = 'automaton' | 'android' | 'humanoid' | 'construct' | 'wireframe';

export type ParaphernaliaId = 'cigarette' | 'vape' | 'joint' | 'cigar' | 'bong';

export type ViewMode = 'solo' | 'gallery';

export type DensityTier = 'solo' | 'gallery';

export type SmokingPhase =
  | 'idle'
  | 'draw'
  | 'travel'
  | 'lungIgnite'
  | 'shimmerRise'
  | 'euphoria'
  | 'exhale';

export interface SmokingProfile {
  id: ParaphernaliaId;
  idleDuration: number;
  drawDuration: number;
  travelDuration: number;
  lungPeakDuration: number;
  shimmerDuration: number;
  euphoriaDuration: number;
  exhaleDuration: number;
  lungColor: string;
  wearLungColor: string;
  euphoriaColor: string;
  emberColor: string;
  smokeTint: string;
  wearRate: number;
  tremorAmp: number;
  coughChance: number;
  smokeDensity: number;
  headTiltAmp: number;
  euphoriaToleranceDecay: number;
  persistentFog: number;
  isVapeLed?: boolean;
  isBong?: boolean;
}

export interface CycleState {
  phase: SmokingPhase;
  phaseProgress: number;
  draw: number;
  smokeFlow: number;
  lungRed: number;
  shimmerProgress: number;
  shimmerStrength: number;
  headGreen: number;
  headFlicker: number;
  exhale: number;
  breath: number;
  tremor: number;
  headTiltX: number;
  headTiltZ: number;
  bongMilk: number;
  bongBubbles: number;
  wear: number;
  hitCount: number;
  justStartedDraw: boolean;
  justHitEuphoria: boolean;
}

export interface FigureRig {
  id: ModelId;
  root: THREE.Group;
  pointCloud: THREE.Points;
  pointMaterial: THREE.ShaderMaterial;
  glassVeilMeshes: THREE.Mesh[];
  glassMaterial: THREE.ShaderMaterial;
  chestLight: THREE.PointLight;
  headLight: THREE.PointLight;
  mouthAnchor: THREE.Vector3;
  restAnchor: THREE.Vector3;
  drawAnchor: THREE.Vector3;
  airwaySplineLeft: THREE.CatmullRomCurve3;
  airwaySplineRight: THREE.CatmullRomCurve3;
  shimmerSpline: THREE.CatmullRomCurve3;
  leftLungCenter: THREE.Vector3;
  rightLungCenter: THREE.Vector3;
  neckPivotY: number;
  chestCenterY: number;
  headCenterY: number;
  boundingRadius: number;
  dispose(): void;
}

export interface ParaphernaliaRig {
  id: ParaphernaliaId;
  root: THREE.Group;
  mouthpieceOffset: THREE.Vector3;
  emberTipLocal: THREE.Vector3;
  waterCenterLocal?: THREE.Vector3;
  restRotationEuler: THREE.Euler;
  drawRotationEuler: THREE.Euler;
  update(state: CycleState, dt: number, time: number): void;
  getWorldMouthpiece(out: THREE.Vector3): THREE.Vector3;
  getWorldEmberTip(out: THREE.Vector3): THREE.Vector3;
  getWorldWaterCenter?(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}
