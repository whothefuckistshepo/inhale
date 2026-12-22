import * as THREE from 'three';
import type { DensityTier, FigureRig } from '../types';
import {
  buildFigureRig,
  createBiLobedLungGeometry,
  createBrainCoreGeometry,
  createCurvedRibcageSpecs,
  createVertebraeSpecs,
  REGION_HEAD_CORE,
  REGION_LUNGS,
  REGION_SHELL,
  REGION_SPINE,
  REGION_XRAY,
  type RegionMeshSpec,
} from './PointCloudRigBuilder';

/**
 * Classical sculptural crystal humanoid (Ref 3) housing stark clinical X-ray anatomy (Ref 2):
 * sculpted head (brow, nose bridge, jaw, crown), anatomical torso, full 7-pair curved ribcage,
 * segmented spine, bi-lobed lungs, and sculpted dual-hemisphere brain core.
 */
export function createHumanoidModel(densityTier: DensityTier): FigureRig {
  // Anatomical torso bust lathe profile
  const torsoProfile = [
    new THREE.Vector2(0.01, -1.62),
    new THREE.Vector2(0.46, -1.56),
    new THREE.Vector2(0.56, -1.16),
    new THREE.Vector2(0.49, -0.72),
    new THREE.Vector2(0.58, -0.3),
    new THREE.Vector2(0.76, 0.16),
    new THREE.Vector2(0.84, 0.42),
    new THREE.Vector2(0.68, 0.58),
    new THREE.Vector2(0.24, 0.68),
    new THREE.Vector2(0.2, 0.92),
    new THREE.Vector2(0.01, 1.0),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 44);
  torsoGeo.scale(1.06, 1.0, 0.66);

  // Sculpted classical head with gentle jawline & brow
  const headGeo = new THREE.SphereGeometry(0.42, 36, 28);
  const hPos = headGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i);
    let y = hPos.getY(i);
    let z = hPos.getZ(i);
    y *= 1.18;
    x *= 0.86;
    z *= 0.98;
    // Narrow lower jaw toward chin
    if (y < -0.05) {
      const chinT = Math.min(1, (-y - 0.05) / 0.45);
      x *= 1 - chinT * 0.36;
      if (z > 0) z += chinT * 0.06;
    }
    // Slight brow ridge protrusion
    if (y > 0.06 && y < 0.2 && z > 0.24) {
      z += 0.045 * Math.cos((x / 0.35) * Math.PI * 0.5);
    }
    hPos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();

  // Smooth sculpted upper arm / deltoid curves
  const deltoidL = new THREE.CapsuleGeometry(0.19, 0.62, 12, 20);
  deltoidL.scale(0.95, 1.0, 0.78);
  const deltoidR = deltoidL.clone();

  // X-ray cranium & jaw silhouette inside the crystal head
  const skullGeo = new THREE.SphereGeometry(0.31, 22, 18);
  skullGeo.scale(0.86, 1.04, 1.02);
  const jawGeo = new THREE.BoxGeometry(0.24, 0.19, 0.26);

  // Sternum X-ray bar
  const sternumGeo = new THREE.BoxGeometry(0.11, 0.62, 0.045);

  // Subtle nose bridge silhouette dot cluster
  const noseGeo = new THREE.ConeGeometry(0.055, 0.2, 8);

  const specs: RegionMeshSpec[] = [
    {
      geometry: torsoGeo,
      region: REGION_SHELL,
      count: 6100,
      pointWeight: 0.95,
      position: [0, 0, 0],
      includeInGlassVeil: true,
    },
    {
      geometry: headGeo,
      region: REGION_SHELL,
      count: 3100,
      pointWeight: 0.96,
      position: [0, 1.38, 0.02],
      includeInGlassVeil: true,
    },
    {
      geometry: noseGeo,
      region: REGION_SHELL,
      count: 140,
      pointWeight: 0.95,
      position: [0, 1.32, 0.42],
      rotation: [0.35, 0, 0],
    },
    {
      geometry: deltoidL,
      region: REGION_SHELL,
      count: 1000,
      pointWeight: 0.88,
      position: [-0.82, -0.02, -0.04],
      rotation: [0, 0, -0.18],
      includeInGlassVeil: true,
    },
    {
      geometry: deltoidR,
      region: REGION_SHELL,
      count: 1000,
      pointWeight: 0.88,
      position: [0.82, -0.02, -0.04],
      rotation: [0, 0, 0.18],
      includeInGlassVeil: true,
    },
    // Internal X-ray skull & jaw
    {
      geometry: skullGeo,
      region: REGION_XRAY,
      count: 1100,
      pointWeight: 1.15,
      position: [0, 1.44, -0.01],
    },
    {
      geometry: jawGeo,
      region: REGION_XRAY,
      count: 320,
      pointWeight: 1.15,
      position: [0, 1.16, 0.12],
    },
    // Complete 7-pair curved radiographic ribcage
    ...createCurvedRibcageSpecs(-0.42, 0.36, 7, 0.62, 0.34, 0.022, 165),
    {
      geometry: sternumGeo,
      region: REGION_XRAY,
      count: 260,
      pointWeight: 1.25,
      position: [0, 0.06, 0.31],
    },
    // Segmented cervical & thoracic spine
    ...createVertebraeSpecs(-0.78, 1.22, 14, -0.18, 0.062, 85, REGION_SPINE),
    // Anatomical bi-lobed lungs
    {
      geometry: createBiLobedLungGeometry(-1, 0.29, 0.5, 0.23),
      region: REGION_LUNGS,
      count: 2250,
      pointWeight: 1.32,
      position: [-0.3, 0.04, 0.03],
    },
    {
      geometry: createBiLobedLungGeometry(1, 0.29, 0.5, 0.23),
      region: REGION_LUNGS,
      count: 2250,
      pointWeight: 1.32,
      position: [0.3, 0.04, 0.03],
    },
    // Sculpted dual-hemisphere brain core
    {
      geometry: createBrainCoreGeometry(),
      region: REGION_HEAD_CORE,
      count: 1850,
      pointWeight: 1.48,
      position: [0, 1.5, -0.01],
    },
  ];

  return buildFigureRig({
    id: 'humanoid',
    specs,
    densityTier,
    prismStrength: 0.36,
    glassOpacity: 0.19,
    mouthAnchor: new THREE.Vector3(0.0, 1.15, 0.42),
    restAnchor: new THREE.Vector3(0.84, 0.82, 0.65),
    drawAnchor: new THREE.Vector3(0.0, 1.15, 0.42),
    leftLungCenter: new THREE.Vector3(-0.3, 0.04, 0.03),
    rightLungCenter: new THREE.Vector3(0.3, 0.04, 0.03),
    neckPivotY: 0.78,
    chestCenterY: 0.04,
    headCenterY: 1.48,
    spineBottomY: -0.35,
    spineTopY: 1.55,
    boundingRadius: 1.85,
  });
}
