import * as THREE from 'three';
import type { DensityTier, FigureRig } from '../types';
import {
  buildFigureRig,
  createBiLobedLungGeometry,
  createVertebraeSpecs,
  REGION_HEAD_CORE,
  REGION_LUNGS,
  REGION_SHELL,
  REGION_SPINE,
  REGION_XRAY,
  type RegionMeshSpec,
} from './PointCloudRigBuilder';

/**
 * Molten blown-glass sleek android inspired by Reference 1 (liquid iridescent glass):
 * seamless lathe-sculpted organic bust, smooth featureless ovoid head, high rainbow
 * dispersion sheen, optical-fiber spine, teardrop lungs, and floating orbital neural ring.
 */
export function createAndroidModel(densityTier: DensityTier): FigureRig {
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
  // Gently flatten chest front-to-back for sculptural human elegance
  torsoGeo.scale(1.08, 1.0, 0.64);

  const headGeo = new THREE.SphereGeometry(0.44, 34, 28);
  headGeo.scale(0.84, 1.18, 0.94);

  // Subtle flowing molten shoulders
  const shoulderL = new THREE.SphereGeometry(0.29, 24, 18);
  shoulderL.scale(0.95, 1.38, 0.82);
  const shoulderR = shoulderL.clone();

  // Floating sleek neural halo core + central orb
  const neuralRing = new THREE.TorusGeometry(0.2, 0.032, 14, 36);
  const neuralOrb = new THREE.SphereGeometry(0.11, 20, 16);

  const specs: RegionMeshSpec[] = [
    {
      geometry: torsoGeo,
      region: REGION_SHELL,
      count: 6800,
      pointWeight: 0.96,
      position: [0, 0, 0],
      includeInGlassVeil: true,
    },
    {
      geometry: headGeo,
      region: REGION_SHELL,
      count: 3400,
      pointWeight: 0.98,
      position: [0, 1.36, 0.02],
      includeInGlassVeil: true,
    },
    {
      geometry: shoulderL,
      region: REGION_SHELL,
      count: 1100,
      pointWeight: 0.9,
      position: [-0.62, 0.22, -0.02],
      rotation: [0, 0, -0.32],
      includeInGlassVeil: true,
    },
    {
      geometry: shoulderR,
      region: REGION_SHELL,
      count: 1100,
      pointWeight: 0.9,
      position: [0.62, 0.22, -0.02],
      rotation: [0, 0, 0.32],
      includeInGlassVeil: true,
    },
    // Minimal delicate X-ray clavicle arc
    {
      geometry: new THREE.TorusGeometry(0.48, 0.022, 8, 28, Math.PI),
      region: REGION_XRAY,
      count: 420,
      pointWeight: 1.15,
      position: [0, 0.36, 0.12],
      rotation: [0.22, 0, Math.PI],
    },
    // Sleek optical-fiber vertebrae column
    ...createVertebraeSpecs(-0.85, 1.18, 16, -0.04, 0.055, 85, REGION_SPINE),
    // Twin smooth teardrop lungs
    {
      geometry: createBiLobedLungGeometry(-1, 0.25, 0.48, 0.21),
      region: REGION_LUNGS,
      count: 2150,
      pointWeight: 1.3,
      position: [-0.28, 0.02, 0.04],
    },
    {
      geometry: createBiLobedLungGeometry(1, 0.25, 0.48, 0.21),
      region: REGION_LUNGS,
      count: 2150,
      pointWeight: 1.3,
      position: [0.28, 0.02, 0.04],
    },
    // Orbicular neural core + tilted gyro ring
    {
      geometry: neuralOrb,
      region: REGION_HEAD_CORE,
      count: 950,
      pointWeight: 1.5,
      position: [0, 1.44, 0.02],
    },
    {
      geometry: neuralRing,
      region: REGION_HEAD_CORE,
      count: 950,
      pointWeight: 1.38,
      position: [0, 1.44, 0.02],
      rotation: [1.15, 0.25, 0.32],
    },
  ];

  return buildFigureRig({
    id: 'android',
    specs,
    densityTier,
    prismStrength: 0.52,
    glassOpacity: 0.22,
    mouthAnchor: new THREE.Vector3(0.0, 1.14, 0.39),
    restAnchor: new THREE.Vector3(0.76, 0.88, 0.62),
    drawAnchor: new THREE.Vector3(0.0, 1.14, 0.39),
    leftLungCenter: new THREE.Vector3(-0.28, 0.02, 0.04),
    rightLungCenter: new THREE.Vector3(0.28, 0.02, 0.04),
    neckPivotY: 0.78,
    chestCenterY: 0.02,
    headCenterY: 1.42,
    spineBottomY: -0.32,
    spineTopY: 1.48,
    boundingRadius: 1.8,
  });
}
