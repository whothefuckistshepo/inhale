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
 * Direct 3D optical-crystal homage to the user's original sketch:
 * blocky chamfered head with horizontal green visor slot, dual neck pistons,
 * boxy torso housing twin prominent rectangular crimson lung chambers, and
 * blocky hip/leg base sections.
 */
export function createAutomatonModel(densityTier: DensityTier): FigureRig {
  const specs: RegionMeshSpec[] = [
    // Chamfered blocky head shell
    {
      geometry: new RoundedBoxGeometry(0.92, 0.96, 0.82, 4, 0.085),
      region: REGION_SHELL,
      count: 3400,
      pointWeight: 1.0,
      position: [0, 1.32, 0],
      includeInGlassVeil: true,
    },
    // Inner cubic cranial X-ray frame
    {
      geometry: new RoundedBoxGeometry(0.68, 0.68, 0.58, 2, 0.04),
      region: REGION_XRAY,
      count: 900,
      pointWeight: 1.1,
      position: [0, 1.32, -0.02],
    },
    // Iconic horizontal recessed visor slot (euphoric green core)
    {
      geometry: new RoundedBoxGeometry(0.62, 0.17, 0.14, 3, 0.03),
      region: REGION_HEAD_CORE,
      count: 1450,
      pointWeight: 1.55,
      position: [0, 1.5, 0.34],
    },
    // Secondary faint neural cube deep inside head
    {
      geometry: new RoundedBoxGeometry(0.32, 0.24, 0.28, 2, 0.04),
      region: REGION_HEAD_CORE,
      count: 450,
      pointWeight: 1.2,
      position: [0, 1.38, 0.0],
    },
    // Dual flanking neck pistons (echoing sketch's twin neck lines)
    {
      geometry: new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12),
      region: REGION_XRAY,
      count: 360,
      pointWeight: 1.3,
      position: [-0.14, 0.72, 0.0],
    },
    {
      geometry: new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12),
      region: REGION_XRAY,
      count: 360,
      pointWeight: 1.3,
      position: [0.14, 0.72, 0.0],
    },
    // Central spine / trachea conduit
    ...createVertebraeSpecs(-0.22, 1.12, 11, -0.02, 0.075, 115, REGION_SPINE),
    // Boxy chamfered torso shell
    {
      geometry: new RoundedBoxGeometry(1.56, 1.52, 0.94, 4, 0.095),
      region: REGION_SHELL,
      count: 5800,
      pointWeight: 1.0,
      position: [0, -0.18, 0],
      includeInGlassVeil: true,
    },
    // Twin prominent rectangular lung chambers (direct sketch match!)
    {
      geometry: new RoundedBoxGeometry(0.46, 0.56, 0.42, 3, 0.05),
      region: REGION_LUNGS,
      count: 2300,
      pointWeight: 1.35,
      position: [-0.36, 0.08, 0.06],
    },
    {
      geometry: new RoundedBoxGeometry(0.46, 0.56, 0.42, 3, 0.05),
      region: REGION_LUNGS,
      count: 2300,
      pointWeight: 1.35,
      position: [0.36, 0.08, 0.06],
    },
    // Internal X-ray rib struts framing the lung boxes
    {
      geometry: new THREE.BoxGeometry(1.18, 0.045, 0.58),
      region: REGION_XRAY,
      count: 300,
      pointWeight: 1.1,
      position: [0, 0.42, 0.04],
    },
    {
      geometry: new THREE.BoxGeometry(1.18, 0.045, 0.58),
      region: REGION_XRAY,
      count: 300,
      pointWeight: 1.1,
      position: [0, -0.26, 0.04],
    },
    // Blocky shoulder stubs
    {
      geometry: new RoundedBoxGeometry(0.26, 0.62, 0.48, 3, 0.06),
      region: REGION_SHELL,
      count: 750,
      pointWeight: 0.95,
      position: [-0.94, 0.16, 0],
      includeInGlassVeil: true,
    },
    {
      geometry: new RoundedBoxGeometry(0.26, 0.62, 0.48, 3, 0.06),
      region: REGION_SHELL,
      count: 750,
      pointWeight: 0.95,
      position: [0.94, 0.16, 0],
      includeInGlassVeil: true,
    },
    // Floating blocky angled thigh/base slabs (sketch homage!)
    {
      geometry: new RoundedBoxGeometry(0.62, 0.72, 0.66, 3, 0.075),
      region: REGION_SHELL,
      count: 1150,
      pointWeight: 0.92,
      position: [-0.39, -1.42, 0],
      rotation: [0, 0, -0.05],
      includeInGlassVeil: true,
    },
    {
      geometry: new RoundedBoxGeometry(0.62, 0.72, 0.66, 3, 0.075),
      region: REGION_SHELL,
      count: 1150,
      pointWeight: 0.92,
      position: [0.39, -1.42, 0],
      rotation: [0, 0, 0.05],
      includeInGlassVeil: true,
    },
  ];

  return buildFigureRig({
    id: 'automaton',
    specs,
    densityTier,
    prismStrength: 0.34,
    glassOpacity: 0.17,
    mouthAnchor: new THREE.Vector3(0.46, 1.18, 0.28),
    restAnchor: new THREE.Vector3(0.66, 0.98, 0.58),
    drawAnchor: new THREE.Vector3(0.46, 1.18, 0.28),
    leftLungCenter: new THREE.Vector3(-0.36, 0.08, 0.06),
    rightLungCenter: new THREE.Vector3(0.36, 0.08, 0.06),
    neckPivotY: 0.78,
    chestCenterY: 0.08,
    headCenterY: 1.44,
    spineBottomY: -0.22,
    spineTopY: 1.5,
    boundingRadius: 1.85,
  });
}
