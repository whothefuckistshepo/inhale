import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MODEL_VISUAL_PRESETS } from '../config/archetypes';
import { createPrismaticGlassMaterial } from '../shaders/PrismaticGlassMaterial';
import {
  createStarlightLatticeMaterial,
  MAX_SKIN_BONES,
} from '../shaders/StarlightLatticeMaterial';
import type { CycleState, DensityTier, FigureRig, ModelId } from '../types';
import { getDensityScale, isMobileViewport } from './PointCloudRigBuilder';

const REGION_SHELL = 0;
const REGION_XRAY = 1;
const REGION_SPINE = 2;
const REGION_LUNGS = 3;
const REGION_HEAD_CORE = 4;
const REGION_AURA = 5;

interface PartSpec {
  geometry: THREE.BufferGeometry;
  region: number;
  count: number;
  pointWeight: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  accentGlow?: number;
  includeInGlassVeil?: boolean;
  attachToHead?: boolean;
}

interface ProceduralDef {
  scale: number;
  yOffset: number;
  mouthAnchor: THREE.Vector3;
  restAnchor: THREE.Vector3;
  leftLungCenter: THREE.Vector3;
  rightLungCenter: THREE.Vector3;
  neckPivotY: number;
  spineBottomY: number;
  spineTopY: number;
  parts: PartSpec[];
}

function detRand(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function createVertebraeParts(
  yStart: number,
  yEnd: number,
  count: number,
  zOffset: number,
  radius: number,
  ptsPer: number
): PartSpec[] {
  const specs: PartSpec[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const y = THREE.MathUtils.lerp(yStart, yEnd, t);
    const curveZ = zOffset + Math.sin(t * Math.PI) * 0.04;
    specs.push({
      geometry: new THREE.CylinderGeometry(radius * (1 - t * 0.14), radius * (1.04 - t * 0.14), 0.06, 10),
      region: REGION_SPINE,
      count: ptsPer,
      pointWeight: 1.24,
      position: [0, y, curveZ],
      attachToHead: y > 1.0,
    });
  }
  return specs;
}

function createBiLobedLungGeometry(side: -1 | 1, width: number, height: number, depth: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const taper = y > 0 ? 1 - y * 0.42 : 1 + y * 0.12;
    x *= width * taper;
    z *= depth * (0.85 + 0.15 * (1 - Math.abs(y)));
    if (y > 0) x -= side * y * 0.055;
    if (y < -0.55) y *= 0.88;
    pos.setXYZ(i, x, y * height, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildModelDef(id: Exclude<ModelId, 'seraph'>): ProceduralDef {
  if (id === 'automaton') {
    // Direct 3D homage to the user's original sketch: boxy head, horizontal green visor,
    // dual neck pistons, twin rectangular red lung chambers, boxy shoulder stubs & angled base slabs.
    return {
      scale: 0.48,
      yOffset: 0.92,
      mouthAnchor: new THREE.Vector3(0.46, 1.18, 0.28),
      restAnchor: new THREE.Vector3(0.76, 0.96, 0.56),
      leftLungCenter: new THREE.Vector3(-0.36, 0.08, 0.06),
      rightLungCenter: new THREE.Vector3(0.36, 0.08, 0.06),
      neckPivotY: 0.78,
      spineBottomY: -0.22,
      spineTopY: 1.5,
      parts: [
        { geometry: new RoundedBoxGeometry(0.92, 0.96, 0.82, 4, 0.085), region: REGION_SHELL, count: 2300, pointWeight: 1.0, position: [0, 1.32, 0], includeInGlassVeil: true, attachToHead: true },
        { geometry: new RoundedBoxGeometry(0.68, 0.68, 0.58, 2, 0.04), region: REGION_XRAY, count: 600, pointWeight: 1.15, position: [0, 1.32, -0.02], attachToHead: true },
        { geometry: new RoundedBoxGeometry(0.62, 0.17, 0.14, 3, 0.03), region: REGION_HEAD_CORE, count: 780, pointWeight: 1.32, position: [0, 1.5, 0.34], attachToHead: true },
        { geometry: new RoundedBoxGeometry(0.32, 0.24, 0.28, 2, 0.04), region: REGION_HEAD_CORE, count: 280, pointWeight: 1.12, position: [0, 1.38, 0], attachToHead: true },
        { geometry: new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12), region: REGION_XRAY, count: 260, pointWeight: 1.28, position: [-0.14, 0.72, 0] },
        { geometry: new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12), region: REGION_XRAY, count: 260, pointWeight: 1.28, position: [0.14, 0.72, 0] },
        ...createVertebraeParts(-0.22, 1.12, 11, -0.02, 0.075, 58),
        { geometry: new RoundedBoxGeometry(1.56, 1.52, 0.94, 4, 0.095), region: REGION_SHELL, count: 3600, pointWeight: 0.98, position: [0, -0.18, 0], includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.46, 0.56, 0.42, 3, 0.05), region: REGION_LUNGS, count: 920, pointWeight: 1.28, position: [-0.36, 0.08, 0.06] },
        { geometry: new RoundedBoxGeometry(0.46, 0.56, 0.42, 3, 0.05), region: REGION_LUNGS, count: 920, pointWeight: 1.28, position: [0.36, 0.08, 0.06] },
        { geometry: new THREE.BoxGeometry(1.18, 0.045, 0.58), region: REGION_XRAY, count: 210, pointWeight: 1.15, position: [0, 0.42, 0.04] },
        { geometry: new THREE.BoxGeometry(1.18, 0.045, 0.58), region: REGION_XRAY, count: 210, pointWeight: 1.15, position: [0, -0.26, 0.04] },
        { geometry: new RoundedBoxGeometry(0.26, 0.62, 0.48, 3, 0.06), region: REGION_SHELL, count: 520, pointWeight: 0.98, position: [-0.94, 0.16, 0], accentGlow: 0.52, includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.26, 0.62, 0.48, 3, 0.06), region: REGION_SHELL, count: 520, pointWeight: 0.98, position: [0.94, 0.16, 0], accentGlow: 0.52, includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.62, 0.72, 0.66, 3, 0.075), region: REGION_SHELL, count: 800, pointWeight: 0.94, position: [-0.39, -1.42, 0], rotation: [0, 0, -0.05], includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.62, 0.72, 0.66, 3, 0.075), region: REGION_SHELL, count: 800, pointWeight: 0.94, position: [0.39, -1.42, 0], rotation: [0, 0, 0.05], includeInGlassVeil: true },
      ],
    };
  }

  if (id === 'android') {
    // Sculpted molten-glass feminine hourglass bust + Saturn-ring orbital neural core
    const torsoProfile = [
      new THREE.Vector2(0.01, -1.68),
      new THREE.Vector2(0.42, -1.62),
      new THREE.Vector2(0.54, -1.25),
      new THREE.Vector2(0.42, -0.78),
      new THREE.Vector2(0.5, -0.35),
      new THREE.Vector2(0.68, 0.08),
      new THREE.Vector2(0.76, 0.36),
      new THREE.Vector2(0.62, 0.56),
      new THREE.Vector2(0.24, 0.68),
      new THREE.Vector2(0.18, 0.88),
      new THREE.Vector2(0.19, 1.02),
      new THREE.Vector2(0.01, 1.05),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 40);
    torsoGeo.scale(1.08, 1.0, 0.64);
    const headGeo = new THREE.SphereGeometry(0.44, 34, 28);
    headGeo.scale(0.84, 1.18, 0.94);
    const shoulder = new THREE.SphereGeometry(0.29, 24, 18);
    shoulder.scale(0.95, 1.38, 0.82);

    return {
      scale: 0.48,
      yOffset: 0.92,
      mouthAnchor: new THREE.Vector3(0.0, 1.14, 0.39),
      restAnchor: new THREE.Vector3(0.76, 0.88, 0.62),
      leftLungCenter: new THREE.Vector3(-0.28, 0.02, 0.04),
      rightLungCenter: new THREE.Vector3(0.28, 0.02, 0.04),
      neckPivotY: 0.78,
      spineBottomY: -0.32,
      spineTopY: 1.48,
      parts: [
        { geometry: torsoGeo, region: REGION_SHELL, count: 4400, pointWeight: 0.98, includeInGlassVeil: true },
        { geometry: headGeo, region: REGION_SHELL, count: 2200, pointWeight: 1.0, position: [0, 1.36, 0.02], includeInGlassVeil: true, attachToHead: true },
        { geometry: shoulder, region: REGION_SHELL, count: 720, pointWeight: 0.95, position: [-0.62, 0.22, -0.02], rotation: [0, 0, -0.32], accentGlow: 0.45, includeInGlassVeil: true },
        { geometry: shoulder.clone(), region: REGION_SHELL, count: 720, pointWeight: 0.95, position: [0.62, 0.22, -0.02], rotation: [0, 0, 0.32], accentGlow: 0.45, includeInGlassVeil: true },
        { geometry: new THREE.TorusGeometry(0.48, 0.022, 8, 28, Math.PI), region: REGION_XRAY, count: 320, pointWeight: 1.22, position: [0, 0.36, 0.12], rotation: [0.22, 0, Math.PI] },
        ...createVertebraeParts(-0.85, 1.18, 16, -0.04, 0.055, 42),
        { geometry: createBiLobedLungGeometry(-1, 0.25, 0.48, 0.21), region: REGION_LUNGS, count: 820, pointWeight: 1.24, position: [-0.28, 0.02, 0.04] },
        { geometry: createBiLobedLungGeometry(1, 0.25, 0.48, 0.21), region: REGION_LUNGS, count: 820, pointWeight: 1.24, position: [0.28, 0.02, 0.04] },
        { geometry: new THREE.SphereGeometry(0.11, 20, 16), region: REGION_HEAD_CORE, count: 480, pointWeight: 1.24, position: [0, 1.44, 0.02], attachToHead: true },
        // Outer floating Saturn-ring orbital brain visible in rose/acid-green
        { geometry: new THREE.TorusGeometry(0.28, 0.026, 12, 42), region: REGION_HEAD_CORE, count: 520, pointWeight: 1.28, position: [0, 1.44, 0.02], rotation: [1.18, 0.25, 0.32], attachToHead: true },
      ],
    };
  }

  if (id === 'construct') {
    // Helmeted clinical X-ray heavy construct with sloped pauldrons & slatted furnace lungs
    const helmetGeo = new THREE.SphereGeometry(0.55, 28, 22);
    helmetGeo.scale(0.95, 1.0, 1.06);
    const furnaceSlats: PartSpec[] = [];
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 4; i++) {
        furnaceSlats.push({
          geometry: new RoundedBoxGeometry(0.52, 0.13, 0.44, 2, 0.03),
          region: REGION_LUNGS,
          count: 250,
          pointWeight: 1.28,
          position: [side * 0.42, -0.22 + i * 0.19, 0.05],
        });
      }
    }

    return {
      scale: 0.48,
      yOffset: 0.92,
      mouthAnchor: new THREE.Vector3(0.0, 1.12, 0.48),
      restAnchor: new THREE.Vector3(1.06, 0.84, 0.68),
      leftLungCenter: new THREE.Vector3(-0.42, 0.06, 0.05),
      rightLungCenter: new THREE.Vector3(0.42, 0.06, 0.05),
      neckPivotY: 0.74,
      spineBottomY: -0.45,
      spineTopY: 1.56,
      parts: [
        { geometry: helmetGeo, region: REGION_SHELL, count: 2100, pointWeight: 1.0, position: [0, 1.36, 0], includeInGlassVeil: true, attachToHead: true },
        { geometry: new THREE.TorusGeometry(0.46, 0.055, 10, 28, Math.PI * 0.92), region: REGION_XRAY, count: 420, pointWeight: 1.32, position: [0, 1.36, 0.08], rotation: [Math.PI * 0.5, 0, Math.PI * 0.04], accentGlow: 0.52, attachToHead: true },
        { geometry: new THREE.SphereGeometry(0.35, 20, 16), region: REGION_XRAY, count: 650, pointWeight: 1.15, position: [0, 1.38, -0.02], scale: [0.88, 1.02, 1.0], attachToHead: true },
        { geometry: new RoundedBoxGeometry(0.54, 0.22, 0.36, 3, 0.06), region: REGION_HEAD_CORE, count: 780, pointWeight: 1.28, position: [0, 1.54, 0.02], attachToHead: true },
        ...createVertebraeParts(-0.88, 1.15, 13, -0.14, 0.095, 52),
        { geometry: new THREE.CylinderGeometry(0.065, 0.075, 0.56, 12), region: REGION_XRAY, count: 220, pointWeight: 1.22, position: [-0.22, 0.72, -0.02], rotation: [0, 0, 0.12] },
        { geometry: new THREE.CylinderGeometry(0.065, 0.075, 0.56, 12), region: REGION_XRAY, count: 220, pointWeight: 1.22, position: [0.22, 0.72, -0.02], rotation: [0, 0, -0.12] },
        { geometry: new RoundedBoxGeometry(1.92, 1.56, 1.04, 4, 0.14), region: REGION_SHELL, count: 3400, pointWeight: 0.96, position: [0, -0.14, 0], includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.56, 0.72, 0.78, 3, 0.1), region: REGION_SHELL, count: 660, pointWeight: 0.98, position: [-1.06, 0.22, 0], rotation: [0, 0, -0.14], accentGlow: 0.56, includeInGlassVeil: true },
        { geometry: new RoundedBoxGeometry(0.56, 0.72, 0.78, 3, 0.1), region: REGION_SHELL, count: 660, pointWeight: 0.98, position: [1.06, 0.22, 0], rotation: [0, 0, 0.14], accentGlow: 0.56, includeInGlassVeil: true },
        { geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06), region: REGION_XRAY, count: 220, pointWeight: 1.24, position: [0, 0.35, 0.44] },
        { geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06), region: REGION_XRAY, count: 220, pointWeight: 1.24, position: [0, -0.02, 0.44] },
        { geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06), region: REGION_XRAY, count: 220, pointWeight: 1.24, position: [0, -0.38, 0.44] },
        { geometry: new RoundedBoxGeometry(1.24, 0.62, 0.78, 3, 0.08), region: REGION_SHELL, count: 920, pointWeight: 0.94, position: [0, -1.24, 0], includeInGlassVeil: true },
        ...furnaceSlats,
      ],
    };
  }

  // prism — Fractured jewel-cut crystal vessel with open lattice cage & diamond plinth
  const skullGeo = new THREE.IcosahedronGeometry(0.44, 1);
  skullGeo.scale(0.88, 1.12, 0.96);
  const torsoShell = new THREE.IcosahedronGeometry(0.88, 1);
  torsoShell.scale(0.95, 1.12, 0.62);
  const lowerShard = new THREE.OctahedronGeometry(0.68, 0);
  lowerShard.scale(0.95, 1.05, 0.62);

  const cageRings: PartSpec[] = [-0.46, -0.1, 0.26, 0.56].map((y, i) => {
    const r = 0.52 + (i === 2 ? 0.16 : i === 1 ? 0.12 : 0.0);
    return {
      geometry: new THREE.TorusGeometry(r, 0.022, 4, 8),
      region: REGION_XRAY,
      count: 320,
      pointWeight: 1.26,
      position: [0, y, 0] as [number, number, number],
      rotation: [Math.PI * 0.5, 0, i * 0.2] as [number, number, number],
      scale: [1.05, 0.68, 1.0] as [number, number, number],
      accentGlow: i === 2 ? 0.45 : 0,
    };
  });

  const lungCrystal = (side: -1 | 1): PartSpec[] => [
    { geometry: new THREE.OctahedronGeometry(0.28, 0), region: REGION_LUNGS, count: 440, pointWeight: 1.28, position: [side * 0.34, 0.16, 0.04], rotation: [0.3, side * 0.4, 0.18], scale: [0.95, 1.35, 0.85] },
    { geometry: new THREE.OctahedronGeometry(0.2, 0), region: REGION_LUNGS, count: 280, pointWeight: 1.24, position: [side * 0.26, -0.22, 0.02], rotation: [-0.2, side * 0.6, 0.35], scale: [1.1, 1.15, 0.9] },
    { geometry: new THREE.OctahedronGeometry(0.14, 0), region: REGION_LUNGS, count: 180, pointWeight: 1.2, position: [side * 0.48, -0.06, -0.04], rotation: [0.5, 0.3, -side * 0.25] },
  ];

  return {
    scale: 0.45,
    yOffset: 0.94,
    mouthAnchor: new THREE.Vector3(0.0, 1.14, 0.42),
    restAnchor: new THREE.Vector3(0.78, 0.85, 0.65),
    leftLungCenter: new THREE.Vector3(-0.34, 0.02, 0.04),
    rightLungCenter: new THREE.Vector3(0.34, 0.02, 0.04),
    neckPivotY: 0.78,
    spineBottomY: -0.45,
    spineTopY: 1.5,
    parts: [
      { geometry: skullGeo, region: REGION_SHELL, count: 2300, pointWeight: 1.02, position: [0, 1.38, 0], includeInGlassVeil: true, attachToHead: true },
      { geometry: new THREE.OctahedronGeometry(0.24, 0), region: REGION_HEAD_CORE, count: 620, pointWeight: 1.28, position: [0, 1.42, 0], rotation: [0.35, 0.78, 0.2], scale: [0.92, 1.18, 0.92], attachToHead: true },
      { geometry: new THREE.TorusGeometry(0.32, 0.018, 4, 6), region: REGION_HEAD_CORE, count: 320, pointWeight: 1.24, position: [0, 1.42, 0], rotation: [1.22, 0.25, 0.1], attachToHead: true },
      { geometry: torsoShell, region: REGION_SHELL, count: 3600, pointWeight: 0.98, position: [0, 0.04, 0], includeInGlassVeil: true },
      ...cageRings,
      ...createVertebraeParts(-0.85, 1.16, 12, -0.1, 0.07, 42),
      ...lungCrystal(-1),
      ...lungCrystal(1),
      { geometry: lowerShard, region: REGION_SHELL, count: 1350, pointWeight: 0.95, position: [0, -1.26, 0], rotation: [0, Math.PI * 0.25, 0], accentGlow: 0.55, includeInGlassVeil: true },
    ],
  };
}

/**
 * Restores all 4 iconic v1 silhouettes (OG Sketch Automaton, Sculpted Lady Android,
 * Helmeted X-Ray Construct, Fractured Prism Vessel) running through the unified
 * StarlightLatticeMaterial + PrismaticGlassMaterial GPU-skinned pipeline.
 */
export function instantiateProceduralStarlightRig(
  id: Exclude<ModelId, 'seraph'>,
  densityTier: DensityTier
): FigureRig {
  const preset = MODEL_VISUAL_PRESETS[id];
  const def = buildModelDef(id);
  const isGallery = densityTier === 'gallery';
  const mobile = isMobileViewport();
  const dScale = getDensityScale(densityTier);
  const S = def.scale;
  const Y0 = def.yOffset;

  const root = new THREE.Group();
  root.name = `figure-${id}`;

  // Lightweight 2-bone hierarchy: bone 0 = body sway pivot, bone 1 = head euphoria pivot
  const bodyPivot = new THREE.Object3D();
  bodyPivot.position.set(0, 0, 0);
  const headPivot = new THREE.Object3D();
  const neckWorldY = def.neckPivotY * S + Y0;
  headPivot.position.set(0, neckWorldY, 0);
  bodyPivot.add(headPivot);
  root.add(bodyPivot);

  const invBind0 = new THREE.Matrix4();
  const invBind1 = new THREE.Matrix4().makeTranslation(0, -neckWorldY, 0);
  const tmpM = new THREE.Matrix4();

  const boneMatricesUniform = new Float32Array(MAX_SKIN_BONES * 16);
  for (let i = 0; i < MAX_SKIN_BONES; i++) {
    boneMatricesUniform[i * 16] = 1;
    boneMatricesUniform[i * 16 + 5] = 1;
    boneMatricesUniform[i * 16 + 10] = 1;
    boneMatricesUniform[i * 16 + 15] = 1;
  }

  const posList: number[] = [];
  const nrmList: number[] = [];
  const skinIdxList: number[] = [];
  const skinWgtList: number[] = [];
  const regionList: number[] = [];
  const spineTList: number[] = [];
  const seedList: number[] = [];
  const weightList: number[] = [];
  const accentList: number[] = [];
  const veilGeos: THREE.BufferGeometry[] = [];
  const shellSamples: Array<{ x: number; y: number; z: number; nx: number; ny: number; nz: number; bone: number }> = [];

  const spineBottom = def.spineBottomY * S + Y0;
  const spineTop = def.spineTopY * S + Y0;
  const mat = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const q = new THREE.Quaternion();
  const eu = new THREE.Euler();
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpNrm = new THREE.Vector3();

  let seedCounter = 1000 + id.charCodeAt(0) * 97;
  for (const part of def.parts) {
    const geo = part.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;

    vp.set(part.position?.[0] ?? 0, part.position?.[1] ?? 0, part.position?.[2] ?? 0);
    eu.set(part.rotation?.[0] ?? 0, part.rotation?.[1] ?? 0, part.rotation?.[2] ?? 0);
    q.setFromEuler(eu);
    vs.set(part.scale?.[0] ?? 1, part.scale?.[1] ?? 1, part.scale?.[2] ?? 1);
    mat.compose(vp, q, vs);
    nMat.getNormalMatrix(mat);

    const sampler = new MeshSurfaceSampler(new THREE.Mesh(nonIdx)).build();
    const sampleCount = Math.max(24, Math.round(part.count * dScale));
    const boneIdx = part.attachToHead ? 1 : 0;

    for (let i = 0; i < sampleCount; i++) {
      sampler.sample(tmpPos, tmpNrm);
      tmpPos.applyMatrix4(mat);
      tmpNrm.applyMatrix3(nMat).normalize();

      const wx = tmpPos.x * S;
      const wy = tmpPos.y * S + Y0;
      const wz = tmpPos.z * S;

      posList.push(wx, wy, wz);
      nrmList.push(tmpNrm.x, tmpNrm.y, tmpNrm.z);
      skinIdxList.push(boneIdx, 0, 0, 0);
      skinWgtList.push(1, 0, 0, 0);
      regionList.push(part.region);
      spineTList.push(THREE.MathUtils.clamp((wy - spineBottom) / Math.max(0.1, spineTop - spineBottom), 0, 1));
      seedList.push(detRand(seedCounter++));
      weightList.push(part.pointWeight * (0.9 + detRand(seedCounter * 3) * 0.25));
      accentList.push(part.accentGlow ?? 0);

      if (part.region === REGION_SHELL && i % 4 === 0) {
        shellSamples.push({ x: wx, y: wy, z: wz, nx: tmpNrm.x, ny: tmpNrm.y, nz: tmpNrm.z, bone: boneIdx });
      }
    }

    if (part.includeInGlassVeil) {
      const vg = nonIdx.clone();
      vg.applyMatrix4(mat);
      vg.scale(S, S, S);
      vg.translate(0, Y0, 0);
      const count = vg.attributes.position.count;
      const si = new Float32Array(count * 4);
      const sw = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        si[i * 4] = boneIdx;
        sw[i * 4] = 1;
      }
      vg.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      vg.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      // Strip mismatched attributes before merging
      for (const attrName of Object.keys(vg.attributes)) {
        if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(attrName)) {
          vg.deleteAttribute(attrName);
        }
      }
      veilGeos.push(vg);
    }

    if (nonIdx !== geo) nonIdx.dispose();
    geo.dispose();
  }

  // Generate celestial stardust aura around the normalized silhouette
  const auraCount = isGallery ? (mobile ? 180 : 300) : (mobile ? 850 : 1280);
  if (shellSamples.length > 0) {
    for (let i = 0; i < auraCount; i++) {
      const s = shellSamples[Math.floor(detRand(i * 19 + 3) * shellSamples.length) % shellSamples.length];
      const pushOut = 0.032 + Math.pow(detRand(i * 31 + 17), 1.65) * 0.25;
      const wx = s.x + s.nx * pushOut + (detRand(i * 7 + 1) - 0.5) * 0.07;
      const wy = s.y + s.ny * pushOut + (detRand(i * 11 + 2) - 0.5) * 0.09;
      const wz = s.z + s.nz * pushOut + (detRand(i * 13 + 3) - 0.5) * 0.06;
      posList.push(wx, wy, wz);
      nrmList.push(s.nx, s.ny, s.nz);
      skinIdxList.push(s.bone, 0, 0, 0);
      skinWgtList.push(1, 0, 0, 0);
      regionList.push(REGION_AURA);
      spineTList.push(THREE.MathUtils.clamp((wy - spineBottom) / Math.max(0.1, spineTop - spineBottom), 0, 1));
      seedList.push(detRand(seedCounter++));
      weightList.push(0.75 + detRand(i * 41) * 0.78);
      accentList.push(0);
    }
  }

  const props0 = new Float32Array(regionList.length * 4);
  for (let i = 0; i < regionList.length; i++) {
    const o = i * 4;
    props0[o] = regionList[i];
    props0[o + 1] = spineTList[i];
    props0[o + 2] = seedList[i];
    props0[o + 3] = weightList[i];
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
  pointGeo.setAttribute('aNormal', new THREE.Float32BufferAttribute(nrmList, 3));
  pointGeo.setAttribute('aSkinIndex', new THREE.Float32BufferAttribute(skinIdxList, 4));
  pointGeo.setAttribute('aSkinWeight', new THREE.Float32BufferAttribute(skinWgtList, 4));
  pointGeo.setAttribute('aProps0', new THREE.BufferAttribute(props0, 4));
  pointGeo.setAttribute('aHandGlow', new THREE.Float32BufferAttribute(accentList, 1));

  const pointMaterial = createStarlightLatticeMaterial({
    prismStrength: preset.prismStrength,
    bodyTint: preset.bodyTint,
    auraTint: preset.auraTint,
    handTint: preset.handTint,
    sizeScale: preset.pointSizeScale * (isGallery ? 1.08 : 1.0),
    opacityScale: isGallery ? 1.1 : 1.0,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boneMatricesUniform,
  });

  const pointCloud = new THREE.Points(pointGeo, pointMaterial);
  pointCloud.frustumCulled = false;
  pointCloud.renderOrder = 1;
  root.add(pointCloud);

  const mergedVeil = mergeGeometries(veilGeos, false);
  veilGeos.forEach((g) => g.dispose());
  const glassGeo = mergedVeil ?? new THREE.BufferGeometry();
  const glassMaterial = createPrismaticGlassMaterial({
    prismStrength: preset.prismStrength,
    bodyTint: preset.bodyTint,
    baseOpacity: preset.glassOpacity,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boneMatricesUniform,
  });
  const glassVeilMesh = new THREE.Mesh(glassGeo, glassMaterial);
  glassVeilMesh.frustumCulled = false;
  glassVeilMesh.renderOrder = 3;
  root.add(glassVeilMesh);

  const chestLight = new THREE.PointLight(0xff1c0d, 0, 1.8, 2);
  chestLight.position.set(0, preset.chestCenterY, 0.08);
  root.add(chestLight);

  const headLight = new THREE.PointLight(0x76ff24, 0, 1.6, 2);
  headLight.position.set(0, preset.headCenterY, 0.08);
  root.add(headLight);

  const mouthLocal = def.mouthAnchor.clone().multiplyScalar(S);
  mouthLocal.y += Y0;
  const restLocal = def.restAnchor.clone().multiplyScalar(S);
  restLocal.y += Y0;
  const leftLungLocal = def.leftLungCenter.clone().multiplyScalar(S);
  leftLungLocal.y += Y0;
  const rightLungLocal = def.rightLungCenter.clone().multiplyScalar(S);
  rightLungLocal.y += Y0;

  const syncSkinMatrices = () => {
    root.updateMatrixWorld(true);
    tmpM.copy(bodyPivot.matrixWorld).multiply(invBind0);
    tmpM.toArray(boneMatricesUniform, 0);
    tmpM.copy(headPivot.matrixWorld).multiply(invBind1);
    tmpM.toArray(boneMatricesUniform, 16);
  };
  syncSkinMatrices();

  const updatePose = (state: CycleState, _dt: number, elapsed: number) => {
    bodyPivot.position.set(0, Math.sin(elapsed * 0.95) * 0.008 + state.breath * 0.006, 0);
    bodyPivot.rotation.set(
      state.breath * 0.015,
      Math.sin(elapsed * 0.36) * 0.032,
      Math.sin(elapsed * 0.48) * 0.012
    );
    headPivot.rotation.set(
      state.headTiltX * 0.85,
      Math.sin(elapsed * 0.42) * 0.038,
      state.headTiltZ * 0.72
    );
    syncSkinMatrices();
  };

  const getPropPlacement = (
    state: CycleState,
    isBong: boolean,
    outPos: THREE.Vector3,
    outEuler: THREE.Euler
  ) => {
    const t = THREE.MathUtils.clamp(state.armLift, 0, 1);
    outPos.copy(restLocal).lerp(mouthLocal, t);
    outPos.y += Math.sin(performance.now() * 0.0014) * 0.008 * (1 - t);
    if (isBong) {
      // Shift bong down slightly so mouthpiece sits near mouth anchor
      outPos.y -= 0.14 * t + 0.06 * (1 - t);
      outEuler.set(
        THREE.MathUtils.lerp(0.06, 0.02, t),
        THREE.MathUtils.lerp(0.28, 0.18, t),
        THREE.MathUtils.lerp(-0.18, -0.05, t)
      );
      return { scale: 0.28 };
    }
    outEuler.set(
      THREE.MathUtils.lerp(0.14, 0.05, t),
      THREE.MathUtils.lerp(-0.42, -0.25, t),
      THREE.MathUtils.lerp(-0.24, -0.05, t)
    );
    return { scale: 0.25 };
  };

  const getMouthLocal = (out: THREE.Vector3) => out.copy(mouthLocal);

  const dispose = () => {
    pointGeo.dispose();
    pointMaterial.dispose();
    glassGeo.dispose();
    glassMaterial.dispose();
  };

  return {
    id,
    rigKind: 'procedural',
    root,
    pointCloud,
    pointMaterial,
    glassVeilMesh,
    glassMaterial,
    chestLight,
    headLight,
    leftLungLocal,
    rightLungLocal,
    neckPivotY: neckWorldY,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boundingRadius: 1.15,
    syncSkinMatrices,
    updatePose,
    getPropPlacement,
    getMouthLocal,
    dispose,
  };
}
