import * as THREE from 'three';
import { createEmberMaterial } from '../shaders/EmberShaderMaterial';
import type { CycleState, DensityTier, ParaphernaliaRig } from '../types';
import { buildPropPointCloud } from './ParaphernaliaRig';

export function createJointProp(densityTier: DensityTier): ParaphernaliaRig {
  const root = new THREE.Group();
  root.name = 'prop-joint';

  // Slightly organic twisted hand-rolled cone geometry
  const coneGeo = new THREE.CylinderGeometry(0.068, 0.032, 0.72, 14, 10);
  const pos = coneGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const wave = Math.sin(y * 9.0) * 0.006;
    pos.setX(i, pos.getX(i) + wave);
    pos.setZ(i, pos.getZ(i) + Math.cos(y * 7.5) * 0.005);
  }
  coneGeo.computeVertexNormals();

  const cloud = buildPropPointCloud(
    [
      // Rolled crutch mouthpiece
      {
        geometry: new THREE.CylinderGeometry(0.035, 0.032, 0.16, 12),
        count: 260,
        color: '#d4c3a6',
        weight: 1.0,
        position: [0.08, 0, 0],
        rotation: [0, 0, Math.PI * 0.5],
      },
      // Tapered organic paper cone
      {
        geometry: coneGeo,
        count: 980,
        color: '#e8e6da',
        weight: 1.0,
        position: [0.49, 0, 0],
        rotation: [0, 0, -Math.PI * 0.5],
      },
      // Darkened charred tip edge
      {
        geometry: new THREE.CylinderGeometry(0.062, 0.069, 0.06, 12),
        count: 170,
        color: '#736d68',
        weight: 1.08,
        position: [0.85, 0, 0],
        rotation: [0, 0, -Math.PI * 0.5],
      },
    ],
    densityTier,
    0.48
  );
  root.add(cloud.points);

  const emberGeo = new THREE.SphereGeometry(0.064, 12, 10);
  emberGeo.scale(0.95, 0.88, 0.92);
  const emberMat = createEmberMaterial('#ff4f14');
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0.89, 0, 0);
  emberMesh.renderOrder = 5;
  root.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff4f14, 0.4, 2.0, 2);
  emberLight.position.set(0.92, 0, 0);
  root.add(emberLight);

  const mouthpieceOffset = new THREE.Vector3(0, 0, 0);
  const emberTipLocal = new THREE.Vector3(0.92, 0, 0);

  return {
    id: 'joint',
    root,
    mouthpieceOffset,
    emberTipLocal,
    handGripOffset: new THREE.Vector3(0, 0, 0),
    handGripRotation: new THREE.Euler(0, 0, 0),
    restRotationEuler: new THREE.Euler(0.2, -0.42, -0.34),
    drawRotationEuler: new THREE.Euler(0.06, -0.32, -0.08),
    update(state: CycleState, _dt: number, time: number) {
      const heat = 0.22 + state.draw * 0.82 + Math.sin(time * 3.8) * 0.06;
      emberMat.uniforms.uTime.value = time;
      emberMat.uniforms.uHeat.value = THREE.MathUtils.clamp(heat, 0, 1.1);
      emberLight.intensity = 0.35 + state.draw * 1.4;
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
