import * as THREE from 'three';
import { createBongMilkMaterial, createEmberMaterial } from '../shaders/EmberShaderMaterial';
import type { CycleState, DensityTier, ParaphernaliaRig } from '../types';
import { buildPropPointCloud } from './ParaphernaliaRig';

export function createBongProp(densityTier: DensityTier): ParaphernaliaRig {
  const root = new THREE.Group();
  root.name = 'prop-bong';

  // Local origin sits at the upper mouthpiece lip (0, 0, 0) so ANY figure docks cleanly!
  // Beaker base hangs down & slightly forward along +X / +Z.
  const beakerProfile = [
    new THREE.Vector2(0.01, -1.28),
    new THREE.Vector2(0.32, -1.26),
    new THREE.Vector2(0.35, -1.16),
    new THREE.Vector2(0.24, -0.82),
    new THREE.Vector2(0.14, -0.58),
    new THREE.Vector2(0.135, -0.02),
    new THREE.Vector2(0.165, 0.01),
  ];
  const beakerGeo = new THREE.LatheGeometry(beakerProfile, 28);

  const cloud = buildPropPointCloud(
    [
      // Crystal beaker & neck tube
      {
        geometry: beakerGeo,
        count: 1950,
        color: '#dceeff',
        weight: 0.98,
        position: [0.22, -0.08, 0.08],
        rotation: [0, 0, 0.34],
      },
      // Angled downstem & bowl stem
      {
        geometry: new THREE.CylinderGeometry(0.028, 0.026, 0.42, 10),
        count: 280,
        color: '#b8e0ff',
        weight: 1.0,
        position: [0.7, -0.92, 0.12],
        rotation: [0, 0, -0.78],
      },
      // Glass bowl piece
      {
        geometry: new THREE.CylinderGeometry(0.095, 0.036, 0.14, 14),
        count: 260,
        color: '#e6f5ff',
        weight: 1.08,
        position: [0.86, -0.76, 0.12],
        rotation: [0, 0, -0.15],
      },
      // Glowing liquid water volume surface in beaker
      {
        geometry: new THREE.CylinderGeometry(0.29, 0.32, 0.24, 22),
        count: 460,
        color: '#6ec8ff',
        weight: 0.96,
        position: [0.56, -1.07, 0.08],
        rotation: [0, 0, 0.34],
      },
    ],
    densityTier,
    0.5
  );
  root.add(cloud.points);

  // Volumetric animated smoke milk chamber filling the neck tube on draws
  const milkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1.0, 20, 1, true);
  const milkMat = createBongMilkMaterial();
  const milkMesh = new THREE.Mesh(milkGeo, milkMat);
  milkMesh.position.set(0.41, -0.6, 0.08);
  milkMesh.rotation.z = 0.34;
  milkMesh.renderOrder = 3;
  root.add(milkMesh);

  // Subtle glowing water disc inside beaker base
  const waterGeo = new THREE.CircleGeometry(0.28, 20);
  const waterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#66c8ff'),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0.54, -0.95, 0.08);
  waterMesh.rotation.set(-Math.PI * 0.5, 0.34, 0);
  waterMesh.renderOrder = 2;
  root.add(waterMesh);

  // Bowl ember coal
  const emberGeo = new THREE.SphereGeometry(0.068, 12, 10);
  emberGeo.scale(1.0, 0.55, 1.0);
  const emberMat = createEmberMaterial('#ff8820');
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0.87, -0.7, 0.12);
  emberMesh.renderOrder = 5;
  root.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff8820, 0.28, 2.1, 2);
  emberLight.position.set(0.89, -0.65, 0.12);
  root.add(emberLight);

  const mouthpieceOffset = new THREE.Vector3(0.18, -0.05, 0.08);
  const emberTipLocal = new THREE.Vector3(0.87, -0.69, 0.12);
  const waterCenterLocal = new THREE.Vector3(0.56, -1.0, 0.08);

  return {
    id: 'bong',
    root,
    mouthpieceOffset,
    emberTipLocal,
    waterCenterLocal,
    handGripOffset: new THREE.Vector3(0, 0, 0),
    handGripRotation: new THREE.Euler(0, 0, 0),
    restRotationEuler: new THREE.Euler(0.08, -0.35, -0.14),
    drawRotationEuler: new THREE.Euler(0.02, -0.26, -0.02),
    update(state: CycleState, _dt: number, time: number) {
      emberMat.uniforms.uTime.value = time;
      emberMat.uniforms.uHeat.value = THREE.MathUtils.clamp(0.1 + state.draw * 1.15, 0, 1.25);
      emberLight.intensity = 0.18 + state.draw * 2.1;

      milkMat.uniforms.uTime.value = time;
      milkMat.uniforms.uMilk.value = state.bongMilk;

      waterMat.opacity = 0.18 + state.bongBubbles * 0.22;
      waterMesh.position.y = -0.99 + Math.sin(time * 28) * 0.015 * state.bongBubbles;
    },
    getWorldMouthpiece(out: THREE.Vector3) {
      return out.copy(mouthpieceOffset).applyMatrix4(root.matrixWorld);
    },
    getWorldEmberTip(out: THREE.Vector3) {
      return out.copy(emberTipLocal).applyMatrix4(root.matrixWorld);
    },
    getWorldWaterCenter(out: THREE.Vector3) {
      return out.copy(waterCenterLocal).applyMatrix4(root.matrixWorld);
    },
    dispose() {
      cloud.dispose();
      milkGeo.dispose();
      milkMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
    },
  };
}
