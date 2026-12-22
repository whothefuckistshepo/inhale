import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { createPointCloudFigureMaterial } from '../shaders/PointCloudFigureMaterial';
import { createPrismaticGlassMaterial } from '../shaders/PrismaticGlassMaterial';
import type { DensityTier, FigureRig, ModelId } from '../types';

export const REGION_SHELL = 0;
export const REGION_XRAY = 1;
export const REGION_SPINE = 2;
export const REGION_LUNGS = 3;
export const REGION_HEAD_CORE = 4;

export interface RegionMeshSpec {
  geometry: THREE.BufferGeometry;
  region: number;
  count: number;
  pointWeight?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  includeInGlassVeil?: boolean;
}

export interface BuildFigureOptions {
  id: ModelId;
  specs: RegionMeshSpec[];
  densityTier: DensityTier;
  prismStrength: number;
  glassOpacity?: number;
  mouthAnchor: THREE.Vector3;
  restAnchor: THREE.Vector3;
  drawAnchor: THREE.Vector3;
  leftLungCenter: THREE.Vector3;
  rightLungCenter: THREE.Vector3;
  neckPivotY: number;
  chestCenterY: number;
  headCenterY: number;
  spineBottomY: number;
  spineTopY: number;
  boundingRadius?: number;
  pointSizeScale?: number;
}

export function isMobileViewport(): boolean {
  return window.innerWidth <= 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

export function getDensityScale(tier: DensityTier): number {
  const mobile = isMobileViewport();
  if (tier === 'gallery') {
    return mobile ? 0.28 : 0.36;
  }
  return mobile ? 0.78 : 1.0;
}

function deterministicSeed(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createVertebraeSpecs(
  yBottom: number,
  yTop: number,
  count: number,
  zOffset: number,
  radius: number,
  pointsPerVertebra: number,
  region = REGION_SPINE
): RegionMeshSpec[] {
  const out: RegionMeshSpec[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const y = THREE.MathUtils.lerp(yBottom, yTop, t);
    // Gentle cervical/thoracic S-curve
    const zCurve = Math.sin(t * Math.PI * 1.45) * 0.045;
    const r = radius * (1.08 - t * 0.26);
    const geo = new THREE.CylinderGeometry(r, r * 0.94, 0.068, 12);
    out.push({
      geometry: geo,
      region,
      count: pointsPerVertebra,
      pointWeight: 1.55,
      position: [0, y, zOffset + zCurve],
      rotation: [Math.cos(t * Math.PI) * 0.08, 0, 0],
    });
  }
  return out;
}

export function createCurvedRibcageSpecs(
  yBottom: number,
  yTop: number,
  pairs: number,
  widthX: number,
  depthZ: number,
  tubeRadius: number,
  pointsPerRib: number
): RegionMeshSpec[] {
  const out: RegionMeshSpec[] = [];
  for (let i = 0; i < pairs; i++) {
    const t = pairs > 1 ? i / (pairs - 1) : 0.5;
    const y = THREE.MathUtils.lerp(yBottom, yTop, t);
    // Barrel taper: narrower at top & bottom ribs
    const widthScale = 0.72 + Math.sin(t * Math.PI * 0.85 + 0.25) * 0.34;
    const rx = widthX * widthScale;
    const rz = depthZ * widthScale;

    for (const side of [-1, 1] as const) {
      const pts: THREE.Vector3[] = [];
      const steps = 9;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const angle = -Math.PI * 0.45 + u * Math.PI * 0.92;
        const px = side * Math.sin(u * Math.PI * 0.94) * rx;
        const pz = -Math.cos(angle) * rz - 0.04;
        const py = y + Math.sin(u * Math.PI) * -0.045 - u * 0.09;
        pts.push(new THREE.Vector3(px, py, pz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 16, tubeRadius, 6, false);
      out.push({
        geometry: geo,
        region: REGION_XRAY,
        count: pointsPerRib,
        pointWeight: 1.25,
      });
    }
  }
  return out;
}

export function createBiLobedLungGeometry(side: -1 | 1, width = 0.28, height = 0.52, depth = 0.24): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 20, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Taper apex upward, broaden base downward, slight medial concave notch for heart
    const yNorm = (y + 1) * 0.5; // 0 bottom, 1 top
    const widthTaper = THREE.MathUtils.lerp(1.12, 0.58, Math.pow(yNorm, 1.3));
    x *= width * widthTaper;
    y *= height;
    z *= depth * THREE.MathUtils.lerp(1.08, 0.72, yNorm);

    // Slight medial slant inward toward trachea at top
    x -= side * yNorm * 0.06;
    // Slight concave carve facing center
    if (x * side < 0 && y < 0.08) {
      x += side * 0.055 * (1 - Math.abs(y) / Math.max(0.1, height));
    }
    // Diagonal lobe crease
    const crease = Math.exp(-Math.pow((y - x * side * 0.45) * 7.0, 2.0)) * 0.025;
    z *= 1 - crease;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createBrainCoreGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.18, 22, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Subtle cerebral elongation and longitudinal fissure between hemispheres
    z *= 1.24;
    y *= 0.88;
    const fissure = Math.exp(-Math.pow(x * 16.0, 2.0)) * 0.032 * (y > -0.02 ? 1.0 : 0.2);
    y -= fissure;
    // Organic gyri ripples
    const fold =
      (Math.sin(x * 38.0 + z * 22.0) * Math.cos(y * 34.0 + z * 18.0)) * 0.014;
    const len = Math.max(0.001, Math.hypot(x, y, z));
    x += (x / len) * fold;
    y += (y / len) * fold;
    z += (z / len) * fold;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildFigureRig(opts: BuildFigureOptions): FigureRig {
  const root = new THREE.Group();
  root.name = `figure-${opts.id}`;

  const scaleFactor = getDensityScale(opts.densityTier);
  const isGallery = opts.densityTier === 'gallery';

  let totalPoints = 0;
  const specCounts = opts.specs.map((spec) => {
    const c = Math.max(24, Math.round(spec.count * scaleFactor));
    totalPoints += c;
    return c;
  });

  const positions = new Float32Array(totalPoints * 3);
  const normals = new Float32Array(totalPoints * 3);
  const regions = new Float32Array(totalPoints);
  const spineTs = new Float32Array(totalPoints);
  const seeds = new Float32Array(totalPoints);
  const weights = new Float32Array(totalPoints);

  const glassVeilMeshes: THREE.Mesh[] = [];
  const glassMaterial = createPrismaticGlassMaterial({
    prismStrength: opts.prismStrength,
    baseOpacity: opts.glassOpacity ?? 0.16,
    neckPivotY: opts.neckPivotY,
    chestCenterY: opts.chestCenterY,
    headCenterY: opts.headCenterY,
  });

  const tempPos = new THREE.Vector3();
  const tempNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posVec = new THREE.Vector3();
  const sclVec = new THREE.Vector3();

  let offset = 0;
  const disposableGeos: THREE.BufferGeometry[] = [];

  opts.specs.forEach((spec, sIdx) => {
    const geo = spec.geometry;
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    disposableGeos.push(geo);

    posVec.set(
      spec.position ? spec.position[0] : 0,
      spec.position ? spec.position[1] : 0,
      spec.position ? spec.position[2] : 0
    );
    euler.set(
      spec.rotation ? spec.rotation[0] : 0,
      spec.rotation ? spec.rotation[1] : 0,
      spec.rotation ? spec.rotation[2] : 0
    );
    quat.setFromEuler(euler);
    sclVec.set(
      spec.scale ? spec.scale[0] : 1,
      spec.scale ? spec.scale[1] : 1,
      spec.scale ? spec.scale[2] : 1
    );
    matrix.compose(posVec, quat, sclVec);
    normalMat.getNormalMatrix(matrix);

    // Optional whisper-thin glass veil mesh (outer shell only)
    if (spec.includeInGlassVeil) {
      const veilMesh = new THREE.Mesh(geo, glassMaterial);
      veilMesh.matrixAutoUpdate = true;
      veilMesh.position.copy(posVec);
      veilMesh.rotation.copy(euler);
      veilMesh.scale.copy(sclVec);
      veilMesh.renderOrder = 3;
      root.add(veilMesh);
      glassVeilMeshes.push(veilMesh);
    }

    // MeshSurfaceSampler requires a non-indexed geometry or works seamlessly on both
    const sampleGeo = geo.index ? geo.toNonIndexed() : geo;
    const dummyMesh = new THREE.Mesh(sampleGeo);
    const sampler = new MeshSurfaceSampler(dummyMesh).build();

    const count = specCounts[sIdx];
    const weight = spec.pointWeight ?? 1.0;

    for (let i = 0; i < count; i++) {
      sampler.sample(tempPos, tempNorm);
      tempPos.applyMatrix4(matrix);
      tempNorm.applyMatrix3(normalMat).normalize();

      const pIdx = offset + i;
      const p3 = pIdx * 3;
      positions[p3] = tempPos.x;
      positions[p3 + 1] = tempPos.y;
      positions[p3 + 2] = tempPos.z;

      normals[p3] = tempNorm.x;
      normals[p3 + 1] = tempNorm.y;
      normals[p3 + 2] = tempNorm.z;

      regions[pIdx] = spec.region;
      spineTs[pIdx] = THREE.MathUtils.clamp(
        (tempPos.y - opts.spineBottomY) / Math.max(0.1, opts.spineTopY - opts.spineBottomY),
        0,
        1
      );
      seeds[pIdx] = deterministicSeed(pIdx + sIdx * 997);
      weights[pIdx] = weight * (0.82 + deterministicSeed(pIdx * 3 + 17) * 0.45);
    }

    if (sampleGeo !== geo) {
      sampleGeo.dispose();
    }
    offset += count;
  });

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointGeo.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3));
  pointGeo.setAttribute('aRegion', new THREE.BufferAttribute(regions, 1));
  pointGeo.setAttribute('aSpineT', new THREE.BufferAttribute(spineTs, 1));
  pointGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  pointGeo.setAttribute('aPointWeight', new THREE.BufferAttribute(weights, 1));

  const pointMaterial = createPointCloudFigureMaterial({
    prismStrength: opts.prismStrength,
    sizeScale: (opts.pointSizeScale ?? 2.35) * (isGallery ? 1.18 : 1.0),
    opacityScale: isGallery ? 1.12 : 1.0,
    neckPivotY: opts.neckPivotY,
    chestCenterY: opts.chestCenterY,
    headCenterY: opts.headCenterY,
  });

  const pointCloud = new THREE.Points(pointGeo, pointMaterial);
  pointCloud.frustumCulled = false;
  pointCloud.renderOrder = 1;
  root.add(pointCloud);

  // Subtle internal dynamic point lights illuminating adjacent glass curves
  const chestLight = new THREE.PointLight(0xff1a0a, 0, 3.2, 2);
  chestLight.position.set(0, opts.chestCenterY, 0.1);
  root.add(chestLight);

  const headLight = new THREE.PointLight(0x72ff1a, 0, 2.8, 2);
  headLight.position.set(0, opts.headCenterY, 0.12);
  root.add(headLight);

  // Build standardized bifurcated airway splines + chest->head shimmer spline
  const throatTop = new THREE.Vector3(0, opts.mouthAnchor.y - 0.14, 0.12);
  const tracheaMid = new THREE.Vector3(0, (opts.mouthAnchor.y + opts.chestCenterY) * 0.52, 0.05);
  const carinaSplit = new THREE.Vector3(0, opts.chestCenterY + 0.34, 0.02);

  const airwaySplineLeft = new THREE.CatmullRomCurve3([
    opts.mouthAnchor.clone(),
    throatTop.clone(),
    tracheaMid.clone(),
    carinaSplit.clone(),
    opts.leftLungCenter.clone().add(new THREE.Vector3(0, 0.12, 0.04)),
    opts.leftLungCenter.clone().add(new THREE.Vector3(-0.04, -0.06, 0.0)),
  ]);

  const airwaySplineRight = new THREE.CatmullRomCurve3([
    opts.mouthAnchor.clone(),
    throatTop.clone(),
    tracheaMid.clone(),
    carinaSplit.clone(),
    opts.rightLungCenter.clone().add(new THREE.Vector3(0, 0.12, 0.04)),
    opts.rightLungCenter.clone().add(new THREE.Vector3(0.04, -0.06, 0.0)),
  ]);

  const shimmerSpline = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, opts.chestCenterY - 0.04, -0.02),
    new THREE.Vector3(0, opts.chestCenterY + 0.32, -0.05),
    new THREE.Vector3(0, opts.neckPivotY, -0.04),
    new THREE.Vector3(0, opts.headCenterY - 0.12, -0.01),
    new THREE.Vector3(0, opts.headCenterY + 0.04, 0.04),
  ]);

  // Keep non-veil geometries clean; veil meshes share references with disposableGeos
  const dispose = () => {
    pointGeo.dispose();
    pointMaterial.dispose();
    glassMaterial.dispose();
    for (const geo of disposableGeos) {
      geo.dispose();
    }
  };

  return {
    id: opts.id,
    root,
    pointCloud,
    pointMaterial,
    glassVeilMeshes,
    glassMaterial,
    chestLight,
    headLight,
    mouthAnchor: opts.mouthAnchor.clone(),
    restAnchor: opts.restAnchor.clone(),
    drawAnchor: opts.drawAnchor.clone(),
    airwaySplineLeft,
    airwaySplineRight,
    shimmerSpline,
    leftLungCenter: opts.leftLungCenter.clone(),
    rightLungCenter: opts.rightLungCenter.clone(),
    neckPivotY: opts.neckPivotY,
    chestCenterY: opts.chestCenterY,
    headCenterY: opts.headCenterY,
    boundingRadius: opts.boundingRadius ?? 1.7,
    dispose,
  };
}
