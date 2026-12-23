import type * as THREE from 'three';

export type ModelId = 'seraph' | 'automaton' | 'android' | 'construct' | 'prism';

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

export interface ModelVisualPreset {
  id: ModelId;
  label: string;
  bodyTint: string;
  auraTint: string;
  handTint: string;
  accentHex: string;
  prismStrength: number;
  starDensity: number;
  pointSizeScale: number;
  glassOpacity: number;
  chestCenterY: number;
  headCenterY: number;
}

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
  armLift: number;
  internalVisibility: number;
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

export interface BoneRigHandles {
  skeleton: THREE.Skeleton;
  boneMap: Map<string, THREE.Bone>;
  restLocalQuats: Map<string, THREE.Quaternion>;
  restLocalPositions: Map<string, THREE.Vector3>;
  armatureRoot: THREE.Object3D;
  propSocket: THREE.Object3D;
  mouthTarget: THREE.Object3D;
  pelvisBone: THREE.Bone;
  upperArmR: THREE.Bone;
  forearmR: THREE.Bone;
  handR: THREE.Bone;
  upperArmL: THREE.Bone;
  forearmL: THREE.Bone;
  headBone: THREE.Bone;
  neckBone: THREE.Bone;
  chestBone: THREE.Bone;
  spineBone: THREE.Bone;
  boneMatricesUniform: Float32Array;
}

export interface FigureRig {
  id: ModelId;
  rigKind: 'skinned' | 'procedural';
  root: THREE.Group;
  pointCloud: THREE.Points;
  pointMaterial: THREE.ShaderMaterial;
  glassVeilMesh: THREE.Mesh;
  glassMaterial: THREE.ShaderMaterial;
  rig?: BoneRigHandles;
  chestLight: THREE.PointLight;
  headLight: THREE.PointLight;
  leftLungLocal: THREE.Vector3;
  rightLungLocal: THREE.Vector3;
  neckPivotY: number;
  chestCenterY: number;
  headCenterY: number;
  boundingRadius: number;
  syncSkinMatrices(): void;
  updatePose(state: CycleState, dt: number, elapsed: number, rootObj: THREE.Object3D): void;
  getPropPlacement(
    state: CycleState,
    isBong: boolean,
    outPos: THREE.Vector3,
    outEuler: THREE.Euler
  ): { scale: number };
  getMouthLocal(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

export interface ParaphernaliaRig {
  id: ParaphernaliaId;
  root: THREE.Group;
  mouthpieceOffset: THREE.Vector3;
  emberTipLocal: THREE.Vector3;
  waterCenterLocal?: THREE.Vector3;
  handGripOffset: THREE.Vector3;
  handGripRotation: THREE.Euler;
  restRotationEuler: THREE.Euler;
  drawRotationEuler: THREE.Euler;
  update(state: CycleState, dt: number, time: number): void;
  getWorldMouthpiece(out: THREE.Vector3): THREE.Vector3;
  getWorldEmberTip(out: THREE.Vector3): THREE.Vector3;
  getWorldWaterCenter?(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}
