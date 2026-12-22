import * as THREE from 'three';

export interface PrismaticGlassOptions {
  prismStrength: number;
  baseOpacity?: number;
  chestCenterY: number;
  headCenterY: number;
  neckPivotY: number;
  envMap?: THREE.Texture | null;
}

const VERTEX_SHADER = /* glsl */ `
precision highp float;

uniform float uNeckPivotY;
uniform vec2 uHeadTilt;
uniform float uBreath;
uniform float uChestCenterY;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

vec3 rotateX(vec3 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

vec3 rotateZ(vec3 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}

void main() {
  vec3 pos = position;
  vec3 nrm = normal;

  float chestMask = exp(-pow((pos.y - uChestCenterY) * 1.45, 2.0));
  pos += nrm * (uBreath * 0.022 * chestMask);

  float headBlend = smoothstep(uNeckPivotY - 0.14, uNeckPivotY + 0.18, pos.y);
  if (headBlend > 0.001) {
    vec3 pivot = vec3(0.0, uNeckPivotY, 0.0);
    vec3 rel = pos - pivot;
    rel = rotateX(rel, uHeadTilt.x * headBlend);
    rel = rotateZ(rel, uHeadTilt.y * headBlend);
    pos = pivot + rel;
    nrm = rotateX(nrm, uHeadTilt.x * headBlend);
    nrm = rotateZ(nrm, uHeadTilt.y * headBlend);
  }

  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * nrm);
  vLocalPos = pos;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uPrismStrength;
uniform float uBaseOpacity;
uniform float uChestCenterY;
uniform float uHeadCenterY;
uniform float uLungRed;
uniform float uWear;
uniform float uHeadGreen;
uniform vec3 uLungColor;
uniform vec3 uEuphoriaColor;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

vec3 prismPalette(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 3.0);

  // Dual sharp studio softbox specular ribbons (liquid crystal ref look)
  vec3 L1 = normalize(vec3(-0.65, 0.72, 0.48));
  vec3 L2 = normalize(vec3(0.75, 0.25, -0.35));
  float spec1 = pow(max(dot(reflect(-L1, N), V), 0.0), 34.0);
  float spec2 = pow(max(dot(reflect(-L2, N), V), 0.0), 24.0);

  // Triple-channel chromatic dispersion rim flare
  float dispPhase = fresnel * 1.9 + dot(N, vec3(0.32, 0.8, 0.45)) * 0.85 + uTime * 0.04;
  vec3 rainbow = prismPalette(dispPhase);
  vec3 glassColor = mix(vec3(0.84, 0.92, 1.0), rainbow, uPrismStrength);

  // Subtle internal caustic bleed through the outer crystal veil
  float chestMask = exp(-pow((vLocalPos.y - uChestCenterY) * 1.6, 2.0));
  float headMask = exp(-pow((vLocalPos.y - uHeadCenterY) * 1.9, 2.0));
  vec3 caustic = uLungColor * chestMask * (uLungRed * 0.48 + uWear * 0.14);
  caustic += uEuphoriaColor * headMask * uHeadGreen * 0.42;

  vec3 col = glassColor * (fresnel * 0.82) + vec3(1.0) * (spec1 * 0.95 + spec2 * 0.55) + caustic * (0.28 + fresnel);
  float alpha = clamp(uBaseOpacity * (0.08 + fresnel * 1.05 + spec1 * 0.85 + spec2 * 0.48), 0.0, 0.26);

  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Whisper-thin additive optical crystal veil (depthWrite: false) that gives
 * silhouettes liquid blown-glass specular ribbons and prismatic dispersion
 * without ever hiding internal X-ray stipple points.
 */
export function createPrismaticGlassMaterial(
  options: PrismaticGlassOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uPrismStrength: { value: options.prismStrength },
      uBaseOpacity: { value: options.baseOpacity ?? 0.18 },
      uNeckPivotY: { value: options.neckPivotY },
      uChestCenterY: { value: options.chestCenterY },
      uHeadCenterY: { value: options.headCenterY },
      uHeadTilt: { value: new THREE.Vector2() },
      uBreath: { value: 0 },
      uLungRed: { value: 0 },
      uWear: { value: 0 },
      uHeadGreen: { value: 0 },
      uLungColor: { value: new THREE.Color('#ff1a0a') },
      uEuphoriaColor: { value: new THREE.Color('#72ff1a') },
    },
  });
}
