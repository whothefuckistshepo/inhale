import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CycleState, DensityTier, ParaphernaliaRig } from '../types';
import { buildPropPointCloud } from './ParaphernaliaRig';

export function createVapeProp(densityTier: DensityTier): ParaphernaliaRig {
  const root = new THREE.Group();
  root.name = 'prop-vape';

  const cloud = buildPropPointCloud(
    [
      // Tapered frosted mouthpiece
      {
        geometry: new RoundedBoxGeometry(0.14, 0.068, 0.13, 2, 0.02),
        count: 340,
        color: '#e6f4ff',
        weight: 1.0,
        position: [0.06, 0, 0],
      },
      // Sleek beveled pod body
      {
        geometry: new RoundedBoxGeometry(0.46, 0.092, 0.18, 3, 0.028),
        count: 980,
        color: '#b8d7f5',
        weight: 0.96,
        position: [0.35, 0, 0],
      },
      // Internal translucent e-liquid tank window
      {
        geometry: new RoundedBoxGeometry(0.16, 0.048, 0.11, 2, 0.01),
        count: 260,
        color: '#88dfff',
        weight: 1.08,
        position: [0.22, 0, 0],
      },
    ],
    densityTier,
    0.46
  );
  root.add(cloud.points);

  // Crisp electric ice-cyan LED indicator strip
  const ledGeo = new RoundedBoxGeometry(0.12, 0.024, 0.045, 2, 0.008);
  const ledMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#3df5ff').multiplyScalar(0.35),
    transparent: true,
    opacity: 0.9,
  });
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.position.set(0.47, 0.042, 0.088);
  ledMesh.renderOrder = 5;
  root.add(ledMesh);

  const ledLight = new THREE.PointLight(0x3df5ff, 0.15, 1.5, 2);
  ledLight.position.set(0.5, 0.04, 0.16);
  root.add(ledLight);

  const mouthpieceOffset = new THREE.Vector3(0, 0, 0);
  const emberTipLocal = new THREE.Vector3(0.57, 0, 0);

  return {
    id: 'vape',
    root,
    mouthpieceOffset,
    emberTipLocal,
    handGripOffset: new THREE.Vector3(0, 0, 0),
    handGripRotation: new THREE.Euler(0, 0, 0),
    restRotationEuler: new THREE.Euler(0.12, -0.4, -0.42),
    drawRotationEuler: new THREE.Euler(0.04, -0.42, -0.14),
    update(state: CycleState, _dt: number, _time: number) {
      const flare = 0.22 + state.draw * 2.55;
      ledMat.color.set('#3df5ff').multiplyScalar(flare);
      ledLight.intensity = state.draw * 1.35;
    },
    getWorldMouthpiece(out: THREE.Vector3) {
      return out.copy(mouthpieceOffset).applyMatrix4(root.matrixWorld);
    },
    getWorldEmberTip(out: THREE.Vector3) {
      return out.copy(emberTipLocal).applyMatrix4(root.matrixWorld);
    },
    dispose() {
      cloud.dispose();
      ledGeo.dispose();
      ledMat.dispose();
    },
  };
}
