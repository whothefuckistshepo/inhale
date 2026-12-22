import * as THREE from 'three';
import { createEmberMaterial } from '../shaders/EmberShaderMaterial';
import type { CycleState, DensityTier, ParaphernaliaRig } from '../types';
import { buildPropPointCloud } from './ParaphernaliaRig';

export function createCigarProp(densityTier: DensityTier): ParaphernaliaRig {
  const root = new THREE.Group();
  root.name = 'prop-cigar';

  const cloud = buildPropPointCloud(
    [
      // Thick imposing cigar barrel
      {
        geometry: new THREE.CylinderGeometry(0.088, 0.084, 0.88, 16),
        count: 1180,
        color: '#a87d56',
        weight: 1.04,
        position: [0.46, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
      // Metallic silver-white band ring
      {
        geometry: new THREE.CylinderGeometry(0.094, 0.094, 0.13, 18),
        count: 320,
        color: '#e8e8f0',
        weight: 1.15,
        position: [0.24, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
      // Rugged sculpted ash crown
      {
        geometry: new THREE.DodecahedronGeometry(0.092, 1),
        count: 320,
        color: '#888b94',
        weight: 1.05,
        position: [0.91, 0, 0],
        scale: [0.92, 0.94, 0.94],
      },
    ],
    densityTier,
    0.5
  );
  root.add(cloud.points);

  const emberGeo = new THREE.CylinderGeometry(0.084, 0.072, 0.08, 14);
  const emberMat = createEmberMaterial('#ff6212');
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.rotation.z = -Math.PI * 0.5;
  emberMesh.position.set(0.95, 0, 0);
  emberMesh.renderOrder = 5;
  root.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff6212, 0.55, 2.4, 2);
  emberLight.position.set(0.98, 0, 0);
  root.add(emberLight);

  const mouthpieceOffset = new THREE.Vector3(0, 0, 0);
  const emberTipLocal = new THREE.Vector3(0.99, 0, 0);

  return {
    id: 'cigar',
    root,
    mouthpieceOffset,
    emberTipLocal,
    handGripOffset: new THREE.Vector3(0, 0, 0),
    handGripRotation: new THREE.Euler(0, 0, 0),
    restRotationEuler: new THREE.Euler(0.16, -0.38, -0.28),
    drawRotationEuler: new THREE.Euler(0.04, -0.28, -0.05),
    update(state: CycleState, _dt: number, time: number) {
      const heat = 0.25 + state.draw * 0.85 + Math.sin(time * 3.1) * 0.05;
      emberMat.uniforms.uTime.value = time;
      emberMat.uniforms.uHeat.value = THREE.MathUtils.clamp(heat, 0, 1.15);
      emberLight.intensity = 0.45 + state.draw * 1.95;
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
