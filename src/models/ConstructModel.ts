import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DensityTier, FigureRig } from '../types';
import {
  buildFigureRig,
  createVertebraeSpecs,
  REGION_HEAD_CORE,
  REGION_LUNGS,
  REGION_SHELL,
  REGION_SPINE,
  REGION_XRAY,
  type RegionMeshSpec,
} from './PointCloudRigBuilder';

/**
 * Stark clinical X-ray heavy construct / helmeted rider inspired by Reference 2:
 * rounded vintage-futuristic glass helmet exposing dense X-ray skull, broad armored
 * carapace, heavy industrial rib-grille, and massive slatted molten furnace lungs.
 */
export function createConstructModel(densityTier: DensityTier): FigureRig {
  const helmetGeo = new THREE.SphereGeometry(0.55, 28, 22);
  helmetGeo.scale(0.95, 1.0, 1.06);

  const goggleBand = new THREE.TorusGeometry(0.46, 0.055, 10, 28, Math.PI * 0.92);

  // Heavy industrial furnace lung slats
  const furnaceSlats: RegionMeshSpec[] = [];
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 4; i++) {
      const y = -0.22 + i * 0.19;
      furnaceSlats.push({
        geometry: new RoundedBoxGeometry(0.52, 0.13, 0.44, 2, 0.03),
        region: REGION_LUNGS,
        count: 580,
        pointWeight: 1.38,
        position: [side * 0.42, y, 0.05],
      });
    }
  }

  const specs: RegionMeshSpec[] = [
    // Rounded translucent helmet shell
    {
      geometry: helmetGeo,
      region: REGION_SHELL,
      count: 3000,
      pointWeight: 0.98,
      position: [0, 1.36, 0.0],
      includeInGlassVeil: true,
    },
    // Goggle visor band (Ref 2 homage)
    {
      geometry: goggleBand,
      region: REGION_XRAY,
      count: 420,
      pointWeight: 1.35,
      position: [0, 1.36, 0.08],
      rotation: [Math.PI * 0.5, 0, Math.PI * 0.04],
    },
    // Dense stark X-ray skull inside helmet
    {
      geometry: new THREE.SphereGeometry(0.35, 20, 16),
      region: REGION_XRAY,
      count: 1150,
      pointWeight: 1.25,
      position: [0, 1.38, -0.02],
      scale: [0.88, 1.02, 1.0],
    },
    // Wide armored crown euphoria core
    {
      geometry: new RoundedBoxGeometry(0.54, 0.22, 0.36, 3, 0.06),
      region: REGION_HEAD_CORE,
      count: 1600,
      pointWeight: 1.5,
      position: [0, 1.54, 0.02],
    },
    // Heavy industrial spine column
    ...createVertebraeSpecs(-0.88, 1.15, 13, -0.14, 0.095, 120, REGION_SPINE),
    // Twin hydraulic neck struts
    {
      geometry: new THREE.CylinderGeometry(0.065, 0.075, 0.56, 12),
      region: REGION_XRAY,
      count: 340,
      pointWeight: 1.28,
      position: [-0.22, 0.72, -0.02],
      rotation: [0, 0, 0.12],
    },
    {
      geometry: new THREE.CylinderGeometry(0.065, 0.075, 0.56, 12),
      region: REGION_XRAY,
      count: 340,
      pointWeight: 1.28,
      position: [0.22, 0.72, -0.02],
      rotation: [0, 0, -0.12],
    },
    // Broad brutalist smoked-crystal carapace
    {
      geometry: new RoundedBoxGeometry(1.92, 1.56, 1.04, 4, 0.14),
      region: REGION_SHELL,
      count: 5400,
      pointWeight: 0.94,
      position: [0, -0.14, 0],
      includeInGlassVeil: true,
    },
    // Massive sloped shoulder pauldrons
    {
      geometry: new RoundedBoxGeometry(0.56, 0.72, 0.78, 3, 0.1),
      region: REGION_SHELL,
      count: 950,
      pointWeight: 0.94,
      position: [-1.06, 0.22, 0],
      rotation: [0, 0, -0.14],
      includeInGlassVeil: true,
    },
    {
      geometry: new RoundedBoxGeometry(0.56, 0.72, 0.78, 3, 0.1),
      region: REGION_SHELL,
      count: 950,
      pointWeight: 0.94,
      position: [1.06, 0.22, 0],
      rotation: [0, 0, 0.14],
      includeInGlassVeil: true,
    },
    // Industrial X-ray chest grille slats
    {
      geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06),
      region: REGION_XRAY,
      count: 260,
      pointWeight: 1.25,
      position: [0, 0.35, 0.44],
    },
    {
      geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06),
      region: REGION_XRAY,
      count: 260,
      pointWeight: 1.25,
      position: [0, -0.02, 0.44],
    },
    {
      geometry: new THREE.BoxGeometry(1.56, 0.05, 0.06),
      region: REGION_XRAY,
      count: 260,
      pointWeight: 1.25,
      position: [0, -0.38, 0.44],
    },
    // Waist / chassis block
    {
      geometry: new RoundedBoxGeometry(1.24, 0.62, 0.78, 3, 0.08),
      region: REGION_SHELL,
      count: 1400,
      pointWeight: 0.88,
      position: [0, -1.24, 0],
      includeInGlassVeil: true,
    },
    ...furnaceSlats,
  ];

  return buildFigureRig({
    id: 'construct',
    specs,
    densityTier,
    prismStrength: 0.16, // stark clinical radiographic vibe
    glassOpacity: 0.13,
    mouthAnchor: new THREE.Vector3(0.0, 1.12, 0.48),
    restAnchor: new THREE.Vector3(1.06, 0.84, 0.68),
    drawAnchor: new THREE.Vector3(0.0, 1.12, 0.48),
    leftLungCenter: new THREE.Vector3(-0.42, 0.06, 0.05),
    rightLungCenter: new THREE.Vector3(0.42, 0.06, 0.05),
    neckPivotY: 0.74,
    chestCenterY: 0.06,
    headCenterY: 1.48,
    spineBottomY: -0.45,
    spineTopY: 1.56,
    boundingRadius: 1.98,
  });
}
