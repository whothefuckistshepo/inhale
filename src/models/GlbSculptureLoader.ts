import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MODEL_ORDER, MODEL_VISUAL_PRESETS } from '../config/archetypes';
import { isMobileViewport } from './PointCloudRigBuilder';
import { createPrismaticGlassMaterial } from '../shaders/PrismaticGlassMaterial';
import {
  createStarlightLatticeMaterial,
  MAX_SKIN_BONES,
} from '../shaders/StarlightLatticeMaterial';
import type { BoneRigHandles, DensityTier, FigureRig, ModelId } from '../types';

const loader = new GLTFLoader();
const gltfCache = new Map<ModelId, Promise<GLTF>>();

function getModelUrl(id: ModelId): string {
  return `./models/${id}.glb`;
}

export function loadModelGltf(id: ModelId): Promise<GLTF> {
  const existing = gltfCache.get(id);
  if (existing) return existing;
  const promise = loader.loadAsync(getModelUrl(id));
  gltfCache.set(id, promise);
  return promise;
}

export function prefetchAllModelsExcept(firstId: ModelId): void {
  window.setTimeout(() => {
    for (const id of MODEL_ORDER) {
      if (id !== firstId) {
        void loadModelGltf(id);
      }
    }
  }, 1400);
}

function detRand(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Extracts ordered QuadriFlow OuterBody vertices + internal X-ray anatomy
 * vertices + skin-weighted floating stardust aura into a single GPU-skinned
 * THREE.Points geometry driven by the rigged Blender 14-bone Skeleton.
 */
export async function instantiateGlbFigureRig(
  id: ModelId,
  densityTier: DensityTier
): Promise<FigureRig> {
  const gltf = await loadModelGltf(id);
  const preset = MODEL_VISUAL_PRESETS[id];
  const isGallery = densityTier === 'gallery';
  const mobile = isMobileViewport();

  const clonedRoot = cloneSkinned(gltf.scene);
  const root = new THREE.Group();
  root.name = `figure-${id}`;
  root.add(clonedRoot);

  // Locate skinned meshes and skeleton inside the cloned hierarchy
  const meshes = new Map<string, THREE.SkinnedMesh>();
  let skeleton: THREE.Skeleton | null = null;
  let armatureRoot: THREE.Object3D = clonedRoot;

  clonedRoot.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      const meshName = obj.name || obj.geometry.name || '';
      if (meshName.includes('OuterBody')) meshes.set('OuterBody', obj);
      else if (meshName.includes('Spine')) meshes.set('Spine', obj);
      else if (meshName.includes('Ribcage')) meshes.set('Ribcage', obj);
      else if (meshName.includes('Lungs')) meshes.set('Lungs', obj);
      else if (meshName.includes('Brain')) meshes.set('Brain', obj);
      if (!skeleton && obj.skeleton) {
        skeleton = obj.skeleton;
      }
    }
    if (obj.name === 'Armature') {
      armatureRoot = obj;
    }
  });

  const outerMesh = meshes.get('OuterBody');
  if (!outerMesh || !skeleton) {
    throw new Error(`GLB '${id}' missing OuterBody SkinnedMesh or Skeleton`);
  }

  const skel = skeleton as THREE.Skeleton;
  const boneMap = new Map<string, THREE.Bone>();
  const restLocalQuats = new Map<string, THREE.Quaternion>();
  const restLocalPositions = new Map<string, THREE.Vector3>();
  for (const b of skel.bones) {
    boneMap.set(b.name, b);
    restLocalQuats.set(b.name, b.quaternion.clone());
    restLocalPositions.set(b.name, b.position.clone());
  }

  const getBone = (name: string): THREE.Bone => {
    const b = boneMap.get(name);
    if (!b) throw new Error(`Missing required bone '${name}' in ${id}.glb`);
    return b;
  };

  // Build world-space bone matrix array uniform (MAX_SKIN_BONES * 16)
  const boneMatricesUniform = new Float32Array(MAX_SKIN_BONES * 16);
  for (let i = 0; i < MAX_SKIN_BONES; i++) {
    boneMatricesUniform[i * 16] = 1;
    boneMatricesUniform[i * 16 + 5] = 1;
    boneMatricesUniform[i * 16 + 10] = 1;
    boneMatricesUniform[i * 16 + 15] = 1;
  }

  // Hide raw solid SkinnedMeshes (we render OuterBody as our whisper-thin glass veil only!)
  meshes.forEach((m, key) => {
    if (key === 'OuterBody') {
      m.visible = false;
    } else {
      m.visible = false;
    }
  });

  // Pack all sub-meshes into ONE merged GPU-skinned THREE.Points geometry!
  // Stride OuterBody gracefully in Gallery Mode for buttery mobile FPS.
  const outerStride = isGallery ? (mobile ? 3 : 2) : 1;
  const auraCount = isGallery ? (mobile ? 180 : 320) : (mobile ? 950 : 1450);

  const regionOrder: Array<{ key: string; region: number; stride: number; weight: number }> = [
    { key: 'OuterBody', region: 0, stride: outerStride, weight: 1.0 },
    { key: 'Ribcage', region: 1, stride: isGallery ? 2 : 1, weight: 1.1 },
    { key: 'Spine', region: 2, stride: 1, weight: 1.25 },
    { key: 'Lungs', region: 3, stride: 1, weight: 1.35 },
    { key: 'Brain', region: 4, stride: 1, weight: 1.45 },
  ];

  // Collect buffers in arrays first, then pack into typed arrays
  const posList: number[] = [];
  const nrmList: number[] = [];
  const skinIdxList: number[] = [];
  const skinWgtList: number[] = [];
  const regionList: number[] = [];
  const spineTList: number[] = [];
  const seedList: number[] = [];
  const weightList: number[] = [];
  const handGlowList: number[] = [];

  // Keep references to OuterBody vertices for generating lush floating stardust aura
  const outerSrcCount = (outerMesh.geometry.attributes.position as THREE.BufferAttribute).count;
  const outerPosAttr = outerMesh.geometry.attributes.position as THREE.BufferAttribute;
  const outerNrmAttr = outerMesh.geometry.attributes.normal as THREE.BufferAttribute | undefined;
  const outerSiAttr = outerMesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
  const outerSwAttr = outerMesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
  const outerHgAttr =
    (outerMesh.geometry.attributes._hand_glow as THREE.BufferAttribute | undefined) ||
    (outerMesh.geometry.attributes._HAND_GLOW as THREE.BufferAttribute | undefined) ||
    (outerMesh.geometry.attributes.HAND_GLOW as THREE.BufferAttribute | undefined);

  const spineBottomY = 0.94;
  const spineTopY = 1.72;

  const pushVertex = (
    px: number, py: number, pz: number,
    nx: number, ny: number, nz: number,
    si0: number, si1: number, si2: number, si3: number,
    sw0: number, sw1: number, sw2: number, sw3: number,
    region: number, seed: number, weight: number, handGlow: number
  ) => {
    posList.push(px, py, pz);
    nrmList.push(nx, ny, nz);
    skinIdxList.push(si0, si1, si2, si3);
    skinWgtList.push(sw0, sw1, sw2, sw3);
    regionList.push(region);
    spineTList.push(THREE.MathUtils.clamp((py - spineBottomY) / (spineTopY - spineBottomY), 0, 1));
    seedList.push(seed);
    weightList.push(weight);
    handGlowList.push(handGlow);
  };

  const handRIdx = skel.bones.findIndex((b) => b.name === 'Hand_R');
  const handLIdx = skel.bones.findIndex((b) => b.name === 'Hand_L');

  const computeHandGlow = (
    si0: number, si1: number, si2: number, si3: number,
    sw0: number, sw1: number, sw2: number, sw3: number
  ): number => {
    let handSum = 0;
    if (si0 === handRIdx || si0 === handLIdx) handSum += sw0;
    if (si1 === handRIdx || si1 === handLIdx) handSum += sw1;
    if (si2 === handRIdx || si2 === handLIdx) handSum += sw2;
    if (si3 === handRIdx || si3 === handLIdx) handSum += sw3;
    if (handSum <= 0.001) return 0;
    return Math.pow(THREE.MathUtils.clamp(handSum, 0, 1), 0.72);
  };

  let runningSeedIdx = 1;
  for (const entry of regionOrder) {
    const mesh = meshes.get(entry.key);
    if (!mesh) continue;
    const geo = mesh.geometry;
    const posA = geo.attributes.position as THREE.BufferAttribute;
    const nrmA = geo.attributes.normal as THREE.BufferAttribute | undefined;
    const siA = geo.attributes.skinIndex as THREE.BufferAttribute;
    const swA = geo.attributes.skinWeight as THREE.BufferAttribute;
    const hgA =
      entry.key === 'OuterBody'
        ? ((geo.attributes._hand_glow as THREE.BufferAttribute | undefined) ||
           (geo.attributes._HAND_GLOW as THREE.BufferAttribute | undefined) ||
           (geo.attributes.HAND_GLOW as THREE.BufferAttribute | undefined))
        : undefined;

    for (let i = 0; i < posA.count; i += entry.stride) {
      const px = posA.getX(i);
      const py = posA.getY(i);
      const pz = posA.getZ(i);
      const nx = nrmA ? nrmA.getX(i) : 0;
      const ny = nrmA ? nrmA.getY(i) : 1;
      const nz = nrmA ? nrmA.getZ(i) : 0;
      const si0 = siA.getX(i);
      const si1 = siA.getY(i);
      const si2 = siA.getZ(i);
      const si3 = siA.getW(i);
      const sw0 = swA.getX(i);
      const sw1 = swA.getY(i);
      const sw2 = swA.getZ(i);
      const sw3 = swA.getW(i);
      const seed = detRand(runningSeedIdx++);

      let handGlow = hgA ? hgA.getX(i) : 0;
      if (entry.key === 'OuterBody' && !hgA) {
        handGlow = computeHandGlow(si0, si1, si2, si3, sw0, sw1, sw2, sw3);
      }

      pushVertex(
        px, py, pz,
        nx, ny, nz,
        si0, si1, si2, si3,
        sw0, sw1, sw2, sw3,
        entry.region, seed, entry.weight * (0.9 + detRand(runningSeedIdx * 7) * 0.25),
        handGlow
      );
    }

    // Add gentle internal glow fill points inside Lungs & Brain without 4x additive blowout!
    if (entry.key === 'Lungs' || entry.key === 'Brain') {
      const extraMult = isGallery ? 0 : 1;
      const boneIdx = entry.key === 'Lungs' ? skel.bones.findIndex((b) => b.name === 'Chest') : skel.bones.findIndex((b) => b.name === 'Head');
      const bi = Math.max(0, boneIdx);
      for (let k = 0; k < posA.count * extraMult; k++) {
        const src = k % posA.count;
        const jitter = entry.key === 'Lungs' ? 0.018 : 0.012;
        const s1 = detRand(k * 13 + 5) - 0.5;
        const s2 = detRand(k * 29 + 7) - 0.5;
        const s3 = detRand(k * 43 + 11) - 0.5;
        pushVertex(
          posA.getX(src) + s1 * jitter,
          posA.getY(src) + s2 * jitter,
          posA.getZ(src) + s3 * jitter,
          nrmA ? nrmA.getX(src) : 0,
          nrmA ? nrmA.getY(src) : 1,
          nrmA ? nrmA.getZ(src) : 0,
          bi, 0, 0, 0,
          1, 0, 0, 0,
          entry.region,
          detRand(runningSeedIdx++),
          entry.weight * 0.85,
          0
        );
      }
    }
  }

  // Generate celestial floating stardust aura hovering gracefully around OuterBody!
  for (let i = 0; i < auraCount; i++) {
    const src = Math.floor(detRand(i * 19 + 3) * outerSrcCount) % outerSrcCount;
    const nx = outerNrmAttr ? outerNrmAttr.getX(src) : 0;
    const ny = outerNrmAttr ? outerNrmAttr.getY(src) : 1;
    const nz = outerNrmAttr ? outerNrmAttr.getZ(src) : 0;
    const pushOut = 0.035 + Math.pow(detRand(i * 31 + 17), 1.65) * 0.28;
    const px = outerPosAttr.getX(src) + nx * pushOut + (detRand(i * 7 + 1) - 0.5) * 0.08;
    const py = outerPosAttr.getY(src) + ny * pushOut + (detRand(i * 11 + 2) - 0.5) * 0.1;
    const pz = outerPosAttr.getZ(src) + nz * pushOut + (detRand(i * 13 + 3) - 0.5) * 0.06;
    const si0 = outerSiAttr.getX(src);
    const si1 = outerSiAttr.getY(src);
    const si2 = outerSiAttr.getZ(src);
    const si3 = outerSiAttr.getW(src);
    const sw0 = outerSwAttr.getX(src);
    const sw1 = outerSwAttr.getY(src);
    const sw2 = outerSwAttr.getZ(src);
    const sw3 = outerSwAttr.getW(src);
    let hg = outerHgAttr ? outerHgAttr.getX(src) : 0;
    if (!outerHgAttr) {
      hg = computeHandGlow(si0, si1, si2, si3, sw0, sw1, sw2, sw3);
    }
    pushVertex(
      px, py, pz, nx, ny, nz,
      si0, si1, si2, si3,
      sw0, sw1, sw2, sw3,
      5, detRand(runningSeedIdx++), 0.75 + detRand(i * 41) * 0.8, hg
    );
  }

  const props0 = new Float32Array(regionList.length * 4);
  for (let i = 0; i < regionList.length; i++) {
    const o = i * 4;
    props0[o] = regionList[i];
    props0[o + 1] = spineTList[i];
    props0[o + 2] = seedList[i];
    props0[o + 3] = weightList[i];
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
  pointGeo.setAttribute('aNormal', new THREE.Float32BufferAttribute(nrmList, 3));
  pointGeo.setAttribute('aSkinIndex', new THREE.Float32BufferAttribute(skinIdxList, 4));
  pointGeo.setAttribute('aSkinWeight', new THREE.Float32BufferAttribute(skinWgtList, 4));
  pointGeo.setAttribute('aProps0', new THREE.BufferAttribute(props0, 4));
  pointGeo.setAttribute('aHandGlow', new THREE.Float32BufferAttribute(handGlowList, 1));

  const pointMaterial = createStarlightLatticeMaterial({
    prismStrength: preset.prismStrength,
    handTint: preset.handTint,
    sizeScale: preset.pointSizeScale * (isGallery ? 1.08 : 1.0),
    opacityScale: isGallery ? 1.1 : 1.0,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boneMatricesUniform,
  });

  const pointCloud = new THREE.Points(pointGeo, pointMaterial);
  pointCloud.frustumCulled = false;
  pointCloud.renderOrder = 1;
  root.add(pointCloud);

  // Subtle GPU-skinned whisper-thin optical crystal veil wrapping OuterBody
  const glassMaterial = createPrismaticGlassMaterial({
    prismStrength: preset.prismStrength,
    baseOpacity: preset.glassOpacity,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boneMatricesUniform,
  });
  const glassVeilMesh = new THREE.Mesh(outerMesh.geometry, glassMaterial);
  glassVeilMesh.frustumCulled = false;
  glassVeilMesh.renderOrder = 3;
  root.add(glassVeilMesh);

  // Dynamic internal lights illuminating adjacent glass curves
  const chestLight = new THREE.PointLight(0xff1c0d, 0, 1.8, 2);
  chestLight.position.set(0, preset.chestCenterY, 0.08);
  root.add(chestLight);

  const headLight = new THREE.PointLight(0x76ff24, 0, 1.6, 2);
  headLight.position.set(0, preset.headCenterY, 0.08);
  root.add(headLight);

  const propSocket = getBone('PropSocket');
  const mouthTarget = getBone('MouthTarget');

  const rig: BoneRigHandles = {
    skeleton: skel,
    boneMap,
    restLocalQuats,
    restLocalPositions,
    armatureRoot,
    propSocket,
    mouthTarget,
    upperArmR: getBone('UpperArm_R'),
    forearmR: getBone('Forearm_R'),
    handR: getBone('Hand_R'),
    upperArmL: getBone('UpperArm_L'),
    forearmL: getBone('Forearm_L'),
    headBone: getBone('Head'),
    neckBone: getBone('Neck'),
    chestBone: getBone('Chest'),
    spineBone: getBone('Spine'),
    boneMatricesUniform,
  };

  const syncSkinMatrices = () => {
    root.updateMatrixWorld(true);
    skel.update();
    const src = skel.boneMatrices;
    if (!src) return;
    const count = Math.min(MAX_SKIN_BONES, skel.bones.length);
    for (let i = 0; i < count * 16; i++) {
      boneMatricesUniform[i] = src[i];
    }
  };
  syncSkinMatrices();

  const dispose = () => {
    pointGeo.dispose();
    pointMaterial.dispose();
    glassMaterial.dispose();
  };

  return {
    id,
    root,
    pointCloud,
    pointMaterial,
    glassVeilMesh,
    glassMaterial,
    rig,
    chestLight,
    headLight,
    leftLungLocal: new THREE.Vector3(-0.064, preset.chestCenterY, -0.01),
    rightLungLocal: new THREE.Vector3(0.064, preset.chestCenterY, -0.01),
    neckPivotY: 1.5,
    chestCenterY: preset.chestCenterY,
    headCenterY: preset.headCenterY,
    boundingRadius: 1.15,
    syncSkinMatrices,
    dispose,
  };
}
