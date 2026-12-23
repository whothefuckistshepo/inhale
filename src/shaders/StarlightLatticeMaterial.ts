import * as THREE from 'three';

export const MAX_SKIN_BONES = 24;

export interface StarlightMaterialOptions {
  prismStrength: number;
  bodyTint: string;
  auraTint: string;
  handTint: string;
  sizeScale?: number;
  opacityScale?: number;
  chestCenterY: number;
  headCenterY: number;
  boneMatricesUniform: Float32Array;
}

const VERTEX_SHADER = /* glsl */ `
precision highp float;

const int MAX_BONES = 24;

attribute vec3 aNormal;
attribute vec4 aSkinIndex;
attribute vec4 aSkinWeight;
attribute vec4 aProps0; // x=region, y=spineT, z=seed, w=pointWeight
attribute float aHandGlow;

uniform mat4 uBoneMatrices[MAX_BONES];
uniform float uTime;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform vec3 uDragVelocity;
uniform float uChestCenterY;
uniform float uBreath;
uniform float uTremor;
uniform float uLungRed;
uniform float uShimmerProgress;
uniform float uShimmerStrength;
uniform float uHeadGreen;

// Packed strictly into 4 varying vectors (<= WebGL min MAX_VARYING_VECTORS = 8!)
varying vec4 vMeta0;       // x=region, y=spineT, z=seed, w=handGlow
varying vec4 vMeta1;       // x=isStar, y=fresnel, z=localY, w=dragMag
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  float aRegion = aProps0.x;
  float aSpineT = aProps0.y;
  float aSeed = aProps0.z;
  float aPointWeight = aProps0.w;

  int i0 = int(clamp(aSkinIndex.x, 0.0, float(MAX_BONES - 1)));
  int i1 = int(clamp(aSkinIndex.y, 0.0, float(MAX_BONES - 1)));
  int i2 = int(clamp(aSkinIndex.z, 0.0, float(MAX_BONES - 1)));
  int i3 = int(clamp(aSkinIndex.w, 0.0, float(MAX_BONES - 1)));

  mat4 skinMat =
      aSkinWeight.x * uBoneMatrices[i0] +
      aSkinWeight.y * uBoneMatrices[i1] +
      aSkinWeight.z * uBoneMatrices[i2] +
      aSkinWeight.w * uBoneMatrices[i3];

  vec3 pos = position;
  vec3 nrm = normalize(aNormal + vec3(0.0, 0.0001, 0.0));

  float chestDy = (position.y - uChestCenterY) * 3.8;
  float chestMask = exp(-(chestDy * chestDy));
  if (aRegion > 2.5 && aRegion < 3.5) {
    pos += nrm * (uBreath * 0.018 + uLungRed * 0.022);
  } else if (aRegion < 0.5) {
    pos += nrm * (uBreath * 0.008 * chestMask);
  }

  float tremorMask = (aRegion > 2.5 && aRegion < 3.5) ? 1.0 : (chestMask * 0.5);
  if (aRegion > 3.5 && aRegion < 4.5) tremorMask = 0.25;
  pos += vec3(
    sin(uTime * 48.0 + aSeed * 91.7),
    cos(uTime * 54.0 + aSeed * 63.1),
    sin(uTime * 42.0 + aSeed * 37.9)
  ) * uTremor * 0.45 * tremorMask;

  if (aRegion > 4.5) {
    float auraFloat = sin(uTime * (0.65 + aSeed * 0.7) + aSeed * 62.83) * 0.024;
    float auraDrift = cos(uTime * (0.5 + aSeed * 0.6) + aSeed * 31.41) * 0.018;
    pos += nrm * auraFloat + vec3(auraDrift, sin(uTime * 0.45 + aSeed * 19.0) * 0.02, auraDrift * 0.6);
  }

  if (aRegion > 3.5 && aRegion < 4.5) {
    pos += nrm * (uHeadGreen * 0.014);
  }

  vec4 worldPos = skinMat * vec4(pos, 1.0);
  vec3 worldNormal = normalize(mat3(skinMat) * nrm);
  vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
  float fresnel = pow(max(0.0001, 1.0 - clamp(abs(dot(worldNormal, viewDir)), 0.0, 1.0)), 1.7);

  float dragMag = length(uDragVelocity);
  float wakeMult = (aRegion > 4.5) ? 1.55 : (aRegion < 0.5 ? (0.16 + 0.8 * fresnel) : 0.05);
  worldPos.xyz += uDragVelocity * wakeMult * (0.35 + 0.8 * aSeed);

  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;

  float isStar = 0.0;
  if (aRegion < 0.5 && aSeed > 0.925) {
    isStar = 1.0;
  } else if (aRegion > 4.5 && aSeed > 0.68) {
    isStar = 0.9;
  }

  float starPulse = 0.5 + 0.5 * pow(max(sin(uTime * (1.8 + aSeed * 3.8) + aSeed * 57.1), 0.0001), 3.0);
  float sizeBoost = 1.0;
  if (isStar > 0.1) {
    sizeBoost = mix(1.0, 2.85 + starPulse * 1.15, isStar);
  } else if (aRegion > 1.5 && aRegion < 2.5) {
    float spineD = aSpineT - uShimmerProgress;
    float band = exp(-(spineD * spineD) * 36.0) * uShimmerStrength;
    sizeBoost = 0.92 + band * 0.85;
  } else if (aRegion > 2.5 && aRegion < 3.5) {
    sizeBoost = 0.9 + uLungRed * 0.34;
  } else if (aRegion > 3.5 && aRegion < 4.5) {
    sizeBoost = 0.84 + uHeadGreen * 0.32;
  } else if (aRegion > 4.5) {
    sizeBoost = 0.95 + 0.55 * aSeed;
  }

  if (aRegion < 0.5) {
    sizeBoost *= (0.88 + 0.32 * fresnel) * mix(1.0, 0.82, aHandGlow);
  }

  float dist = max(0.8, -mvPosition.z);
  gl_PointSize = clamp(aPointWeight * uSizeScale * sizeBoost * uPixelRatio * (4.75 / dist), 1.5, 26.0);

  vMeta0 = vec4(aRegion, aSpineT, aSeed, aHandGlow);
  vMeta1 = vec4(isStar, fresnel, position.y, dragMag);
  vWorldNormal = worldNormal;
  vViewDir = viewDir;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uPrismStrength;
uniform vec3 uBodyTint;
uniform vec3 uAuraTint;
uniform vec3 uHandTint;
uniform float uChestCenterY;
uniform float uHeadCenterY;
uniform float uLungRed;
uniform float uWear;
uniform float uPersistentFog;
uniform float uShimmerProgress;
uniform float uShimmerStrength;
uniform float uHeadGreen;
uniform float uHeadFlicker;
uniform float uInternalVisibility;
uniform vec3 uLungColor;
uniform vec3 uWearLungColor;
uniform vec3 uEuphoriaColor;
uniform float uOpacityScale;

varying vec4 vMeta0;
varying vec4 vMeta1;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

vec3 prismPalette(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r2 = dot(uv, uv);
  if (r2 > 0.25) discard;

  float vRegion = vMeta0.x;
  float vSpineT = vMeta0.y;
  float vSeed = vMeta0.z;
  float vHandGlow = vMeta0.w;
  float vIsStar = vMeta1.x;
  float vFresnel = vMeta1.y;
  float vLocalY = vMeta1.z;
  float vDragMag = vMeta1.w;

  float shape = 0.0;
  if (vIsStar > 0.1) {
    float core = exp(-r2 * 44.0);
    float hStreak = exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 3.4);
    float vStreak = exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 6.5);
    float halo = exp(-r2 * 9.5) * 0.22;
    shape = core * 1.25 + hStreak * 0.95 + vStreak * 0.56 + halo;
  } else {
    float core = exp(-r2 * 32.0);
    float halo = exp(-r2 * 8.5);
    shape = core * 1.0 + halo * 0.18;
  }

  float twinkle = 0.84 + 0.16 * sin(uTime * (2.0 + vSeed * 4.2) + vSeed * 62.83);
  float cDy = (vLocalY - uChestCenterY) * 4.2;
  float hDy = (vLocalY - uHeadCenterY) * 5.2;
  float chestMask = exp(-(cDy * cDy));
  float headMask = exp(-(hDy * hDy));

  vec3 color = vec3(0.0);
  float alpha = 0.0;

  if (vRegion < 0.5) {
    float dispPhase = vFresnel * 1.45 + dot(vWorldNormal, vec3(0.4, 0.72, 0.45)) * 0.65 + uTime * 0.03;
    vec3 rainbow = prismPalette(dispPhase);
    color = mix(uBodyTint, rainbow, uPrismStrength * (0.2 + 0.8 * vFresnel));

    if (vHandGlow > 0.01) {
      color = mix(color, uHandTint * 1.15, vHandGlow * 0.90);
    }

    float spec = pow(max(dot(reflect(-vViewDir, vWorldNormal), normalize(vec3(-0.48, 0.75, 0.52))), 0.0001), 10.0);
    color += mix(vec3(1.0), uBodyTint, 0.32) * spec * (vIsStar > 0.1 ? 0.95 : 0.42);

    // Replace/tint outer dots over active organs rather than piling additive white over red/green!
    float redBleed = uInternalVisibility * clamp(uLungRed * 0.88 + uWear * 0.32 + uPersistentFog * 0.14, 0.0, 0.95);
    color = mix(color, uLungColor * 1.05, clamp(chestMask * redBleed * 0.92, 0.0, 0.92));

    float flick = 1.0 - uHeadFlicker * 0.35 * step(0.6, fract(sin(uTime * 31.0 + vSeed * 19.0) * 43758.5));
    float greenBleed = clamp(headMask * uHeadGreen * uInternalVisibility * flick, 0.0, 1.0);
    color = mix(color, uEuphoriaColor * 1.05, clamp(greenBleed * 0.94, 0.0, 0.94));

    float waveY = mix(uChestCenterY + 0.08, uHeadCenterY - 0.02, uShimmerProgress);
    float wDy = (vLocalY - waveY) * 11.0;
    float neckBand = exp(-(wDy * wDy));
    float neckWave = clamp(neckBand * uShimmerStrength * uInternalVisibility, 0.0, 1.0);
    color = mix(color, mix(vec3(1.0, 0.88, 0.32), uEuphoriaColor, uShimmerProgress) * 1.08, neckWave * 0.72);

    float organMask = max(chestMask * redBleed * 0.48, greenBleed * 0.52);
    float baseAlpha = (0.40 + 0.50 * vFresnel + 0.14 * spec) * (1.0 - organMask);
    if (vHandGlow > 0.01) baseAlpha += vHandGlow * 0.16;
    if (vIsStar > 0.1) baseAlpha *= 1.65;
    alpha = baseAlpha * twinkle;
  } else if (vRegion < 1.5) {
    float vis = mix(0.08, 1.0, uInternalVisibility);
    if (vLocalY > uHeadCenterY + 0.09) vis = 1.0;

    vec3 bone = mix(vec3(0.80, 0.90, 1.0), uBodyTint, 0.35);
    color = mix(bone, uLungColor * 1.05, chestMask * clamp(uLungRed * 0.88, 0.0, 0.92));
    color = mix(color, uEuphoriaColor * 1.05, headMask * clamp(uHeadGreen * 0.88, 0.0, 0.92));
    alpha = (0.28 + 0.38 * vFresnel) * vis * twinkle;
  } else if (vRegion < 2.5) {
    float vis = mix(0.08, 1.0, uInternalVisibility);
    vec3 baseSpine = mix(vec3(0.72, 0.85, 0.98), uBodyTint, 0.28);
    float dWave = abs(vSpineT - uShimmerProgress);
    float band = exp(-dWave * dWave * 28.0) * uShimmerStrength;
    float trail = smoothstep(uShimmerProgress - 0.34, uShimmerProgress, vSpineT) * step(vSpineT, uShimmerProgress + 0.05) * uShimmerStrength * 0.62;
    float pulse = max(band, trail);

    vec3 grad = mix(uLungColor * 1.05, vec3(1.0, 0.86, 0.28), smoothstep(0.05, 0.48, vSpineT));
    grad = mix(grad, uEuphoriaColor * 1.08, smoothstep(0.45, 0.95, vSpineT));
    float spark = 0.65 + 0.65 * pow(max(sin(uTime * 28.0 + vSeed * 62.83), 0.0001), 3.0);

    color = mix(baseSpine, grad * (0.92 + spark * 0.50), clamp(pulse * 1.15, 0.0, 1.0));
    color = mix(color, uLungColor * 0.92, (1.0 - vSpineT) * clamp(uLungRed * 0.58, 0.0, 0.72));
    color = mix(color, uEuphoriaColor * 0.92, vSpineT * clamp(uHeadGreen * 0.68, 0.0, 0.82));
    alpha = (0.18 + pulse * 0.74) * vis * twinkle;
  } else if (vRegion < 3.5) {
    float vis = mix(0.02, 1.0, uInternalVisibility);
    float pulseVein = 0.65 + 0.35 * sin(uTime * 5.0 + vSeed * 31.4 + vLocalY * 18.0);
    float pers = clamp(uWear * 0.68 + uPersistentFog * 0.52, 0.0, 0.92);
    vec3 dormant = mix(vec3(0.55, 0.22, 0.20), uLungColor * 0.55, 0.45);
    vec3 worn = mix(uWearLungColor * 1.55, uLungColor * 0.72, pulseVein);
    vec3 activeCol = uLungColor * (0.92 + pulseVein * 0.44);

    color = mix(dormant, worn, pers * 0.85);
    color = mix(color, activeCol, clamp(uLungRed * 1.18, 0.0, 1.0));
    alpha = (0.20 + pers * 0.30 + uLungRed * 0.52) * vis * twinkle;
  } else if (vRegion < 4.5) {
    float vis = mix(0.04, 1.0, uInternalVisibility);
    float flickNoise = step(0.62, fract(sin(uTime * 37.0 + vSeed * 53.7) * 43758.5453));
    float stab = 1.0 - uHeadFlicker * 0.55 * flickNoise;
    float euph = clamp(uHeadGreen * stab, 0.0, 1.25);

    vec3 dormant = mix(vec3(0.42, 0.76, 0.52), uEuphoriaColor * 0.58, 0.5);
    vec3 activeCol = uEuphoriaColor * 0.96;
    color = mix(dormant, activeCol, clamp(euph * 1.2, 0.0, 1.0));
    alpha = (0.22 + euph * 0.52) * vis * twinkle;
  } else {
    vec3 auraCol = mix(uAuraTint, prismPalette(vSeed * 3.0 + uTime * 0.08), uPrismStrength * 0.55);
    if (vHandGlow > 0.05) auraCol = mix(auraCol, uHandTint * 1.08, vHandGlow * 0.84);
    float fade = 0.30 + 0.70 * pow(max(sin(uTime * (1.2 + vSeed * 2.8) + vSeed * 41.3), 0.0001), 2.0);
    color = auraCol * (vIsStar > 0.1 ? 1.42 : 1.0);
    alpha = (0.34 + 0.38 * vIsStar + min(vDragMag, 0.35) * 0.45) * fade * twinkle;
  }

  gl_FragColor = vec4(color, clamp(alpha * shape * uOpacityScale, 0.0, 1.0));
}
`;

export function createStarlightLatticeMaterial(
  options: StarlightMaterialOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uBoneMatrices: { value: options.boneMatricesUniform },
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSizeScale: { value: options.sizeScale ?? 1.32 },
      uOpacityScale: { value: options.opacityScale ?? 1.0 },
      uPrismStrength: { value: options.prismStrength },
      uBodyTint: { value: new THREE.Color(options.bodyTint) },
      uAuraTint: { value: new THREE.Color(options.auraTint) },
      uHandTint: { value: new THREE.Color(options.handTint) },
      uDragVelocity: { value: new THREE.Vector3() },
      uChestCenterY: { value: options.chestCenterY },
      uHeadCenterY: { value: options.headCenterY },
      uBreath: { value: 0 },
      uTremor: { value: 0 },
      uLungRed: { value: 0 },
      uWear: { value: 0 },
      uPersistentFog: { value: 0.14 },
      uShimmerProgress: { value: 0 },
      uShimmerStrength: { value: 0 },
      uHeadGreen: { value: 0 },
      uHeadFlicker: { value: 0 },
      uInternalVisibility: { value: 1.0 },
      uLungColor: { value: new THREE.Color('#ff1c0d') },
      uWearLungColor: { value: new THREE.Color('#4c0704') },
      uEuphoriaColor: { value: new THREE.Color('#76ff24') },
    },
  });
}
