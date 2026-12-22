import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import type { DensityTier } from '../types';
import { getDensityScale } from '../models/PointCloudRigBuilder';

const PROP_POINT_VERT = /* glsl */ `
precision highp float;
attribute vec3 aColor;
attribute float aWeight;
uniform float uPixelRatio;
uniform float uSizeScale;
varying vec3 vColor;
varying float vWeight;

void main() {
  vColor = aColor;
  vWeight = aWeight;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aWeight * uSizeScale * uPixelRatio * (5.2 / max(1.0, -mv.z)), 1.1, 8.0);
  gl_Position = projectionMatrix * mv;
}
`;

const PROP_POINT_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vWeight;
uniform float uAlpha;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r2 = dot(uv, uv);
  if (r2 > 0.25) discard;
  float glow = exp(-r2 * 16.0) * 0.78 + exp(-r2 * 5.2) * 0.32;
  gl_FragColor = vec4(vColor, clamp(glow * uAlpha, 0.0, 1.0));
}
`;

export interface PropPartSpec {
  geometry: THREE.BufferGeometry;
  count: number;
  color: string;
  weight?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

export function buildPropPointCloud(
  parts: PropPartSpec[],
  densityTier: DensityTier,
  alpha = 0.42,
  sizeScale = 2.25
): { points: THREE.Points; dispose: () => void } {
  const scaleFactor = getDensityScale(densityTier);
  const counts = parts.map((p) => Math.max(18, Math.round(p.count * scaleFactor)));
  const total = counts.reduce((a, b) => a + b, 0);

  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const weights = new Float32Array(total);

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();

  let offset = 0;
  parts.forEach((part, idx) => {
    const geo = part.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const sampleGeo = geo.index ? geo.toNonIndexed() : geo;
    const sampler = new MeshSurfaceSampler(new THREE.Mesh(sampleGeo)).build();

    p.set(
      part.position ? part.position[0] : 0,
      part.position ? part.position[1] : 0,
      part.position ? part.position[2] : 0
    );
    e.set(
      part.rotation ? part.rotation[0] : 0,
      part.rotation ? part.rotation[1] : 0,
      part.rotation ? part.rotation[2] : 0
    );
    q.setFromEuler(e);
    s.set(
      part.scale ? part.scale[0] : 1,
      part.scale ? part.scale[1] : 1,
      part.scale ? part.scale[2] : 1
    );
    mat.compose(p, q, s);
    c.set(part.color);

    const n = counts[idx];
    const w = part.weight ?? 1.0;
    for (let i = 0; i < n; i++) {
      sampler.sample(tmpPos, tmpNorm);
      tmpPos.applyMatrix4(mat);
      const pIdx = offset + i;
      const p3 = pIdx * 3;
      positions[p3] = tmpPos.x;
      positions[p3 + 1] = tmpPos.y;
      positions[p3 + 2] = tmpPos.z;

      const jitter = 0.85 + Math.random() * 0.3;
      colors[p3] = c.r * jitter;
      colors[p3 + 1] = c.g * jitter;
      colors[p3 + 2] = c.b * jitter;
      weights[pIdx] = w * (0.85 + Math.random() * 0.3);
    }

    if (sampleGeo !== geo) sampleGeo.dispose();
    geo.dispose();
    offset += n;
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: PROP_POINT_VERT,
    fragmentShader: PROP_POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSizeScale: { value: sizeScale * 0.55 },
      uAlpha: { value: alpha * 0.36 },
    },
  });

  const points = new THREE.Points(geo, material);
  points.renderOrder = 4;

  return {
    points,
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
