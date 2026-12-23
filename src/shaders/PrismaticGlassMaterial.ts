import * as THREE from 'three';

export interface PrismaticGlassOptions {
  prismStrength: number;
  bodyTint?: string;
  baseOpacity?: number;
  chestCenterY: number;
  headCenterY: number;
  boneMatricesUniform: Float32Array;
}

const VERTEX_SHADER = /* glsl */ `
precision highp float;

const int MAX_BONES = 24;

attribute vec4 skinIndex;
attribute vec4 skinWeight;

uniform mat4 uBoneMatrices[MAX_BONES];
uniform float uBreath;
uniform float uChestCenterY;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vLocalY;

void main() {
  int i0 = int(clamp(skinIndex.x, 0.0, float(MAX_BONES - 1)));
  int i1 = int(clamp(skinIndex.y, 0.0, float(MAX_BONES - 1)));
  int i2 = int(clamp(skinIndex.z, 0.0, float(MAX_BONES - 1)));
  int i3 = int(clamp(skinIndex.w, 0.0, float(MAX_BONES - 1)));

  mat4 skinMat =
      skinWeight.x * uBoneMatrices[i0] +
      skinWeight.y * uBoneMatrices[i1] +
      skinWeight.z * uBoneMatrices[i2] +
      skinWeight.w * uBoneMatrices[i3];

  vec3 pos = position;
  float cMaskD = (position.y - uChestCenterY) * 3.8;
  float chestMask = exp(-(cMaskD * cMaskD));
  pos += normal * (uBreath * 0.009 * chestMask);

  vec4 wp = skinMat * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(skinMat) * normal);
  vLocalY = position.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uPrismStrength;
uniform vec3 uBodyTint;
uniform float uBaseOpacity;
uniform float uChestCenterY;
uniform float uHeadCenterY;
uniform float uLungRed;
uniform float uWear;
uniform float uHeadGreen;
uniform float uInternalVisibility;
uniform vec3 uLungColor;
uniform vec3 uEuphoriaColor;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vLocalY;

vec3 prismPalette(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(max(0.0001, 1.0 - ndv), 3.4);

  vec3 L1 = normalize(vec3(-0.65, 0.72, 0.48));
  vec3 L2 = normalize(vec3(0.75, 0.25, -0.35));
  float spec1 = pow(max(dot(reflect(-L1, N), V), 0.0001), 36.0);
  float spec2 = pow(max(dot(reflect(-L2, N), V), 0.0001), 26.0);

  float dispPhase = fresnel * 1.9 + dot(N, vec3(0.32, 0.8, 0.45)) * 0.85 + uTime * 0.04;
  vec3 rainbow = prismPalette(dispPhase);
  vec3 glassColor = mix(uBodyTint, rainbow, uPrismStrength);

  float cDy = (vLocalY - uChestCenterY) * 4.0;
  float hDy = (vLocalY - uHeadCenterY) * 4.8;
  float chestMask = exp(-(cDy * cDy));
  float headMask = exp(-(hDy * hDy));
  vec3 caustic = uLungColor * chestMask * (uLungRed * 0.45 + uWear * 0.14) * uInternalVisibility;
  caustic += uEuphoriaColor * headMask * uHeadGreen * 0.42 * uInternalVisibility;

  vec3 col = glassColor * (fresnel * 0.65) + vec3(1.0) * (spec1 * 0.65 + spec2 * 0.38) + caustic * (0.25 + fresnel);
  float alpha = clamp(uBaseOpacity * (0.03 + fresnel * 0.95 + spec1 * 0.6 + spec2 * 0.32), 0.0, 0.14);

  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * GPU-skinned whisper-thin optical crystal Fresnel veil that moves seamlessly
 * with either the rigged Blender armature or procedural 2-bone pivot rig.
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
      uBoneMatrices: { value: options.boneMatricesUniform },
      uTime: { value: 0 },
      uPrismStrength: { value: options.prismStrength },
      uBodyTint: { value: new THREE.Color(options.bodyTint ?? '#d6ebff') },
      uBaseOpacity: { value: options.baseOpacity ?? 0.09 },
      uChestCenterY: { value: options.chestCenterY },
      uHeadCenterY: { value: options.headCenterY },
      uBreath: { value: 0 },
      uLungRed: { value: 0 },
      uWear: { value: 0 },
      uHeadGreen: { value: 0 },
      uInternalVisibility: { value: 1.0 },
      uLungColor: { value: new THREE.Color('#ff1c0d') },
      uEuphoriaColor: { value: new THREE.Color('#76ff24') },
    },
  });
}
