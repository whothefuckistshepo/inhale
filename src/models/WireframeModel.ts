import * as THREE from 'three';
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
 * Fractured jewel-cut crystalline vessel with open lattice ribcage, angular
 * prism skull, rotating-look diamond brain core, and fragile crystal lung clusters.
 * Default pairing: Glass Bong — boom-and-bust explosive rips!
 */
export function createWireframeModel(densityTier: DensityTier): FigureRig {
  const skullGeo = new THREE.IcosahedronGeometry(0.44, 1);
  skullGeo.scale(0.88, 1.12, 0.96);

  const torsoShell = new THREE.IcosahedronGeometry(0.88, 1);
  torsoShell.scale(0.95, 1.12, 0.62);

  // Sharp angular lattice struts framing an open crystal cage
  const latticeSpecs: RegionMeshSpec[] = [];
  const cageRings = [-0.46, -0.1, 0.26, 0.56];
  cageRings.forEach((y, i) => {
    const r = 0.52 + (i === 2 ? 0.16 : i === 1 ? 0.12 : 0.0);
    latticeSpecs.push({
      geometry: new THREE.TorusGeometry(r, 0.022, 4, 8),
      region: REGION_XRAY,
      count: 420,
      pointWeight: 1.32,
      position: [0, y, 0],
      rotation: [Math.PI * 0.5, 0, i * 0.2],
      scale: [1.05, 0.68, 1.0],
    });
  });

  // Fragile suspended crystal lung clusters (left & right octahedron triads)
  const lungCrystal = (side: -1 | 1): RegionMeshSpec[] => [
    {
      geometry: new THREE.OctahedronGeometry(0.28, 0),
      region: REGION_LUNGS,
      count: 1150,
      pointWeight: 1.4,
      position: [side * 0.34, 0.16, 0.04],
      rotation: [0.3, side * 0.4, 0.18],
      scale: [0.95, 1.35, 0.85],
    },
    {
      geometry: new THREE.OctahedronGeometry(0.2, 0),
      region: REGION_LUNGS,
      count: 720,
      pointWeight: 1.38,
      position: [side * 0.26, -0.22, 0.02],
      rotation: [-0.2, side * 0.6, 0.35],
      scale: [1.1, 1.15, 0.9],
    },
    {
      geometry: new THREE.OctahedronGeometry(0.14, 0),
      region: REGION_LUNGS,
      count: 420,
      pointWeight: 1.35,
      position: [side * 0.48, -0.06, -0.04],
      rotation: [0.5, 0.3, -side * 0.25],
    },
  ];

  // Pelvis diamond shard
  const lowerShard = new THREE.OctahedronGeometry(0.68, 0);
  lowerShard.scale(0.95, 1.05, 0.62);

  const specs: RegionMeshSpec[] = [
    // Faceted geodesic crystal skull
    {
      geometry: skullGeo,
      region: REGION_SHELL,
      count: 3400,
      pointWeight: 1.02,
      position: [0, 1.38, 0],
      includeInGlassVeil: true,
    },
    // Angular prism brain core
    {
      geometry: new THREE.OctahedronGeometry(0.24, 0),
      region: REGION_HEAD_CORE,
      count: 1350,
      pointWeight: 1.62,
      position: [0, 1.42, 0],
      rotation: [0.35, 0.78, 0.2],
      scale: [0.92, 1.18, 0.92],
    },
    {
      geometry: new THREE.TorusGeometry(0.32, 0.018, 4, 6),
      region: REGION_HEAD_CORE,
      count: 550,
      pointWeight: 1.4,
      position: [0, 1.42, 0],
      rotation: [1.22, 0.25, 0.1],
    },
    // Outer jewel torso veil
    {
      geometry: torsoShell,
      region: REGION_SHELL,
      count: 5200,
      pointWeight: 0.96,
      position: [0, 0.04, 0],
      includeInGlassVeil: true,
    },
    // Open lattice rib-frame rings
    ...latticeSpecs,
    // Angular crystal spine
    ...createVertebraeSpecs(-0.85, 1.16, 12, -0.1, 0.07, 105, REGION_SPINE),
    // Suspended diamond lung clusters
    ...lungCrystal(-1),
    ...lungCrystal(1),
    // Lower inverted diamond base
    {
      geometry: lowerShard,
      region: REGION_SHELL,
      count: 1850,
      pointWeight: 0.92,
      position: [0, -1.26, 0],
      rotation: [0, Math.PI * 0.25, 0],
      includeInGlassVeil: true,
    },
  ];

  return buildFigureRig({
    id: 'wireframe',
    specs,
    densityTier,
    prismStrength: 0.58, // jewel-cut peak dispersion
    glassOpacity: 0.21,
    mouthAnchor: new THREE.Vector3(0.0, 1.14, 0.42),
    restAnchor: new THREE.Vector3(0.78, 0.85, 0.65),
    drawAnchor: new THREE.Vector3(0.0, 1.14, 0.42),
    leftLungCenter: new THREE.Vector3(-0.34, 0.02, 0.04),
    rightLungCenter: new THREE.Vector3(0.34, 0.02, 0.04),
    neckPivotY: 0.78,
    chestCenterY: 0.02,
    headCenterY: 1.42,
    spineBottomY: -0.45,
    spineTopY: 1.5,
    boundingRadius: 1.88,
  });
}
