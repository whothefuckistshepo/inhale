import * as THREE from 'three';
import { createEmberMaterial } from '../shaders/EmberShaderMaterial';
import type { CycleState, DensityTier, ParaphernaliaRig } from '../types';
import { buildPropPointCloud } from './ParaphernaliaRig';

export function createCigaretteProp(densityTier: DensityTier): ParaphernaliaRig {
  const root = new THREE.Group();
  root.name = 'prop-cigarette';

  // Local coordinate convention: mouthpiece sits near (0,0,0), extends along +X / slightly +Z
  const cloud = buildPropPointCloud(
    [
      // Slim filter section
      {
        geometry: new THREE.CylinderGeometry(0.038, 0.038, 0.18, 12),
        count: 340,
        color: '#e8c49a',
        weight: 1.0,
        position: [0.09, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
      // White paper barrel
      {
        geometry: new THREE.CylinderGeometry(0.037, 0.037, 0.56, 12),
        count: 820,
        color: '#dce9ff',
        weight: 0.98,
        position: [0.46, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
      // Ash collar ring
      {
        geometry: new THREE.CylinderGeometry(0.035, 0.039, 0.07, 12),
        count: 160,
        color: '#8f96a3',
        weight: 1.05,
        position: [0.76, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
    ],
    densityTier,
    0.48
  );
  root.add(cloud.points);

  // Glowing molten ember coal
  const emberGeo = new THREE.DodecahedronGeometry(0.046, 1);
  emberGeo.scale(1.15, 0.9, 0.9);
  const emberMat = createEmberMaterial('#ff7216');
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0.81, 0, 0);
  emberMesh.renderOrder = 5;
  root.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff7216, 0.35, 1.9, 2);
  emberLight.position.set(0.84, 0, 0);
  root.add(emberLight);

  const mouthpieceOffset = new THREE.Vector3(0, 0, 0);
  const emberTipLocal = new THREE.Vector3(0.83, 0, 0);

  return {
    id: 'cigarette',
    root,
    mouthpieceOffset,
    emberTipLocal,
    handGripOffset: new THREE.Vector3(0, 0, 0),
    handGripRotation: new THREE.Euler(0, 0, 0),
    restRotationEuler: new THREE.Euler(0.18, -0.45, -0.26),
    drawRotationEuler: new THREE.Euler(0.05, -0.35, -0.06),
    update(state: CycleState, _dt: number, time: number) {
      const heat = 0.14 + state.draw * 0.88 + Math.sin(time * 5.2) * 0.04;
      emberMat.uniforms.uTime.value = time;
      emberMat.uniforms.uHeat.value = THREE.MathUtils.clamp(heat, 0, 1.1);
      emberLight.intensity = 0.25 + state.draw * 1.45;
    },
    getWorldMouthpiece(out: THREE.Vector3) {
      return out.copy(mouthpieceOffset).applyMatrix4(root.matrixWorld);
    },
    getWorldEmberTip(out: THREE.Vector3) {
      return out.copy(emberTipLocal).applyMatrix4(root.matrixWorld);
    },
    dispose() {
      cloud.dispose();
      emberGeo.dispose();
      emberMat.dispose();
    },
  };
}
