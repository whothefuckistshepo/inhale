import * as THREE from 'three';

export interface PointCloudMaterialOptions {
  prismStrength: number;
  sizeScale?: number;
  opacityScale?: number;
  neckPivotY: number;
  chestCenterY: number;
  headCenterY: number;
}

const VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute vec3 aNormal;
attribute float aRegion;
attribute float aSpineT;
attribute float aSeed;
attribute float aPointWeight;

uniform float uTime;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform vec3 uDragVelocity;
uniform float uNeckPivotY;
uniform float uChestCenterY;
uniform float uHeadCenterY;
uniform vec2 uHeadTilt;
uniform float uBreath;
uniform float uTremor;
uniform float uLungRed;
uniform float uShimmerProgress;
uniform float uShimmerStrength;
uniform float uHeadGreen;
uniform float uHeadFlicker;

varying float vRegion;
varying float vSpineT;
varying float vSeed;
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;
varying float vFresnel;
varying float vDragMag;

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
  vec3 nrm = normalize(aNormal + vec3(0.0, 0.0001, 0.0));

  // Smooth breathing expansion across ribcage/chest area
  float chestMask = exp(-pow((pos.y - uChestCenterY) * 1.45, 2.0));
  float lungExpand = (aRegion > 2.5 && aRegion < 3.5) ? (uBreath * 0.068 + uLungRed * 0.062) : (uBreath * 0.022 * chestMask);
  pos += nrm * lungExpand;

  // High-frequency tremor / cough rattle concentrated in lungs & upper torso
  float tremorMask = (aRegion > 2.5 && aRegion < 3.5) ? 1.0 : (chestMask * 0.52);
  if (aRegion > 3.5) tremorMask = 0.25;
  vec3 jitter = vec3(
    sin(uTime * 47.0 + aSeed * 91.7 + pos.y * 12.0),
    cos(uTime * 53.0 + aSeed * 63.1 + pos.x * 9.0),
    sin(uTime * 41.0 + aSeed * 37.9 + pos.z * 11.0)
  ) * uTremor * tremorMask;
  pos += jitter;

  // Subtle living ambient drift (Escape the Void breathing stipples)
  float driftAmp = (aRegion < 0.5) ? 0.0065 : (aRegion > 2.5 && aRegion < 3.5 ? 0.0085 : 0.0022);
  pos.x += sin(uTime * 0.9 + aSeed * 31.4 + pos.y * 2.5) * driftAmp;
  pos.y += cos(uTime * 0.72 + aSeed * 19.7 + pos.x * 2.1) * driftAmp;
  pos.z += sin(uTime * 0.81 + aSeed * 43.2 + pos.x * 2.4) * driftAmp;

  // Euphoric upward float & slight bloom expansion on head/brain/visor core
  if (aRegion > 3.5) {
    float headPulse = uHeadGreen * (1.0 - uHeadFlicker * 0.3);
    pos.y += headPulse * 0.028 * sin(uTime * 2.4 + aSeed * 12.0);
    vec3 headRel = pos - vec3(0.0, uHeadCenterY, 0.0);
    pos += headRel * (headPulse * 0.045);
  }

  // Spine shimmer radial pulse ripple travelling up the neck
  if (aRegion > 1.5 && aRegion < 2.5) {
    float distToWave = abs(aSpineT - uShimmerProgress);
    float band = exp(-distToWave * distToWave * 36.0) * uShimmerStrength;
    pos += nrm * (band * 0.024);
  }

  // Seamless GPU head tilt pivoting above neckPivotY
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

  // Compute view-space Fresnel before drag wake so wake favors grazing edges
  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vec3 worldNormal = normalize(mat3(modelMatrix) * nrm);
  vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
  float fresnel = pow(1.0 - clamp(abs(dot(worldNormal, viewDir)), 0.0, 1.0), 1.9);

  // Drag-to-turn trailing particle wake (Escape the Void signature)
  float dragMag = length(uDragVelocity);
  float wakeWeight = (aRegion < 0.5) ? (0.35 + 1.15 * fresnel) : 0.14;
  float wakeScatter = 0.3 + 0.9 * aSeed;
  vec3 wakeOffset = uDragVelocity * wakeWeight * wakeScatter;
  // Slightly fan outward during fast turns
  wakeOffset += worldNormal * min(dragMag, 0.45) * 0.08 * aSeed * (aRegion < 0.5 ? 1.0 : 0.0);
  worldPos.xyz += wakeOffset;

  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;

  // Dynamic point size boost on active shimmer / lung / euphoria dots
  float sizeBoost = 1.0;
  if (aRegion > 1.5 && aRegion < 2.5) {
    float band = exp(-pow(aSpineT - uShimmerProgress, 2.0) * 32.0) * uShimmerStrength;
    sizeBoost += band * 0.72;
  } else if (aRegion > 2.5 && aRegion < 3.5) {
    sizeBoost += uLungRed * 0.36;
  } else if (aRegion > 3.5) {
    sizeBoost += uHeadGreen * 0.48;
  }
  sizeBoost += min(dragMag, 0.4) * 0.38 * aSeed;

  float dist = max(1.1, -mvPosition.z);
  gl_PointSize = clamp(aPointWeight * uSizeScale * sizeBoost * uPixelRatio * (5.2 / dist), 1.15, 16.5);

  vRegion = aRegion;
  vSpineT = aSpineT;
  vSeed = aSeed;
  vWorldNormal = worldNormal;
  vViewDir = viewDir;
  vLocalPos = pos;
  vFresnel = fresnel;
  vDragMag = dragMag;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uPrismStrength;
uniform float uChestCenterY;
uniform float uHeadCenterY;
uniform float uLungRed;
uniform float uWear;
uniform float uPersistentFog;
uniform float uShimmerProgress;
uniform float uShimmerStrength;
uniform float uHeadGreen;
uniform float uHeadFlicker;
uniform vec3 uLungColor;
uniform vec3 uWearLungColor;
uniform vec3 uEuphoriaColor;
uniform float uOpacityScale;

varying float vRegion;
varying float vSpineT;
varying float vSeed;
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;
varying float vFresnel;
varying float vDragMag;

// Smooth cosine spectral palette for thin-film crystal dispersion
vec3 prismPalette(float t) {
  return 0.52 + 0.48 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r2 = dot(uv, uv);
  if (r2 > 0.25) discard;

  // Ultra-fine luminous stipple dot with soft halo
  float core = exp(-r2 * 18.0);
  float halo = exp(-r2 * 5.8);
  float shape = core * 0.72 + halo * 0.36;

  vec3 color = vec3(0.0);
  float alpha = 0.0;

  // Subtle ambient twinkle across dots
  float twinkle = 0.86 + 0.14 * sin(uTime * (2.2 + vSeed * 4.5) + vSeed * 62.83);

  // Shared height proximity masks for internal caustic bleed
  float chestProximity = exp(-pow((vLocalPos.y - uChestCenterY) * 1.65, 2.0));
  float headProximity = exp(-pow((vLocalPos.y - uHeadCenterY) * 2.05, 2.0));

  if (vRegion < 0.5) {
    // -------------------------------------------------------------
    // REGION 0: OUTER TRANSLUCENT CRYSTAL SHELL (Whale + Prism Refs)
    // -------------------------------------------------------------
    vec3 baseWhite = vec3(0.84, 0.91, 1.0);
    float dispPhase = vFresnel * 1.45 + dot(vWorldNormal, vec3(0.45, 0.72, 0.42)) * 0.58 + uTime * 0.035 + vSeed * 0.08;
    vec3 rainbow = prismPalette(dispPhase);
    color = mix(baseWhite, rainbow, uPrismStrength * (0.28 + 0.72 * vFresnel));

    // Specular studio sheen along grazing silhouettes
    float keySpec = pow(max(dot(reflect(-vViewDir, vWorldNormal), normalize(vec3(-0.55, 0.72, 0.45))), 0.0), 10.0);
    color += vec3(0.95, 0.98, 1.0) * keySpec * 0.65;

    // Refracted internal crimson chest bleed & euphoric emerald head bleed
    float residualRed = clamp(uLungRed * 0.58 + uWear * 0.24 + uPersistentFog * 0.16, 0.0, 0.85);
    color += uLungColor * chestProximity * residualRed * (0.28 + 0.62 * vFresnel);

    float flick = 1.0 - uHeadFlicker * 0.42 * step(0.55, fract(sin(uTime * 31.0 + vSeed * 19.0) * 43758.5));
    color += uEuphoriaColor * headProximity * uHeadGreen * flick * (0.24 + 0.58 * vFresnel);

    // Subtle rising neck prism ripple
    float neckBand = exp(-pow((vLocalPos.y - mix(uChestCenterY + 0.22, uHeadCenterY - 0.12, uShimmerProgress)) * 4.8, 2.0));
    color += mix(vec3(1.0, 0.95, 0.75), uEuphoriaColor, uShimmerProgress) * neckBand * uShimmerStrength * 0.42;

    // Subtle smoky wear dulling on chest shell
    float soot = chestProximity * uWear * 0.28;
    color *= (1.0 - soot * 0.35);

    // Keep centers transparent & edges bright pearl-white (never white-blob!)
    alpha = (0.048 + 0.34 * vFresnel + 0.055 * keySpec) * twinkle;
    alpha += min(vDragMag, 0.45) * 0.16 * vFresnel;
    alpha += chestProximity * residualRed * 0.075 + headProximity * uHeadGreen * 0.075;
    alpha += soot * 0.05;
  } else if (vRegion < 1.5) {
    // -------------------------------------------------------------
    // REGION 1: CLINICAL X-RAY SKELETON (Skull / Ribs / Pistons)
    // -------------------------------------------------------------
    vec3 boneColor = vec3(0.82, 0.91, 1.0);
    color = boneColor * (0.78 + 0.38 * vFresnel);

    // Subtle radiographic scatter of red lung light onto ribs & green onto skull
    float redWash = clamp(uLungRed * 0.72 + uWear * 0.22, 0.0, 0.95);
    color = mix(color, uLungColor * 1.45, chestProximity * redWash * 0.52);
    color = mix(color, uEuphoriaColor * 1.55, headProximity * uHeadGreen * 0.55);

    alpha = (0.14 + 0.36 * vFresnel) * twinkle;
  } else if (vRegion < 2.5) {
    // -------------------------------------------------------------
    // REGION 2: SPINE / TRACHEA SHIMMER CONDUIT (Chest -> Head)
    // -------------------------------------------------------------
    vec3 baseSpine = vec3(0.76, 0.88, 1.0);
    float distToWave = abs(vSpineT - uShimmerProgress);
    float waveBand = exp(-distToWave * distToWave * 30.0) * uShimmerStrength;
    // Slight trailing glow behind the travelling pulse
    float trailMask = smoothstep(uShimmerProgress - 0.32, uShimmerProgress, vSpineT) * step(vSpineT, uShimmerProgress + 0.04);
    float pulse = max(waveBand, trailMask * uShimmerStrength * 0.58);

    // Morph red (base) -> prismatic gold-white (mid) -> acid emerald (head)
    vec3 grad = mix(uLungColor * 1.4, vec3(1.0, 0.96, 0.72), smoothstep(0.05, 0.5, vSpineT));
    grad = mix(grad, uEuphoriaColor * 1.75, smoothstep(0.45, 0.95, vSpineT));

    float sparkle = 0.65 + 0.75 * pow(max(sin(uTime * 26.0 + vSeed * 62.83), 0.0), 4.0);
    color = mix(baseSpine, grad * (1.2 + sparkle * 0.8), clamp(pulse * 1.25, 0.0, 1.0));
    color += uLungColor * (1.0 - vSpineT) * uLungRed * 0.5;
    color += uEuphoriaColor * vSpineT * uHeadGreen * 0.65;

    alpha = (0.18 + 0.28 * vFresnel + pulse * 0.72) * twinkle;
  } else if (vRegion < 3.5) {
    // -------------------------------------------------------------
    // REGION 3: LUNG CHAMBERS (Fiery Crimson + Persistent Wear/Tar)
    // -------------------------------------------------------------
    float veins = noise3(vLocalPos * 5.2 + vec3(0.0, -uTime * 0.65, uTime * 0.25));
    float emberVeins = smoothstep(0.28, 0.82, veins);
    float bottomBias = smoothstep(uChestCenterY + 0.42, uChestCenterY - 0.38, vLocalPos.y);

    vec3 dormant = vec3(0.46, 0.66, 0.86);
    float persistentLevel = clamp(uWear * 0.62 + uPersistentFog * 0.55, 0.0, 0.9);
    vec3 wornColor = mix(uWearLungColor * 1.5, uLungColor * 0.75, emberVeins * 0.65 + bottomBias * 0.2);

    vec3 activeCrimson = uLungColor * (1.15 + emberVeins * 1.15);
    // Subtle hot orange-white core sparks at peak burn
    activeCrimson += vec3(1.0, 0.52, 0.22) * smoothstep(0.65, 1.0, emberVeins) * uLungRed * 0.55;

    color = mix(dormant, wornColor, persistentLevel * 0.88);
    color = mix(color, activeCrimson, clamp(uLungRed * 1.15, 0.0, 1.0));

    // Darken lower lung lobes slightly at heavy tar wear while keeping ember rims alive
    color *= 1.0 - bottomBias * uWear * 0.32 * (1.0 - uLungRed * 0.65);

    alpha = (0.11 + persistentLevel * 0.2 + uLungRed * 0.46 + 0.16 * vFresnel) * twinkle;
    alpha *= (0.78 + 0.42 * emberVeins);
  } else {
    // -------------------------------------------------------------
    // REGION 4: HEAD / BRAIN / VISOR CORE (Euphoric Acid-Emerald)
    // -------------------------------------------------------------
    float swirl = noise3(vLocalPos * 6.0 + vec3(uTime * 0.75, -uTime * 0.5, 0.0));
    float flickerNoise = step(0.62, fract(sin(uTime * 37.0 + vSeed * 53.7) * 43758.5453));
    float stability = 1.0 - uHeadFlicker * 0.62 * flickerNoise;
    float euph = clamp(uHeadGreen * stability, 0.0, 1.35);

    vec3 dormantCore = vec3(0.54, 0.76, 0.72);
    vec3 euphoric = uEuphoriaColor * (1.28 + swirl * 0.92);
    // Iridescent bright lime-white crest
    euphoric += vec3(0.85, 1.0, 0.65) * smoothstep(0.6, 1.0, swirl) * euph * 0.48;

    color = mix(dormantCore, euphoric, clamp(euph * 1.1, 0.0, 1.0));
    alpha = (0.14 + 0.18 * vFresnel + euph * 0.62) * twinkle;
  }

  gl_FragColor = vec4(color, clamp(alpha * shape * uOpacityScale, 0.0, 1.0));
}
`;

export function createPointCloudFigureMaterial(
  options: PointCloudMaterialOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSizeScale: { value: options.sizeScale ?? 1.0 },
      uOpacityScale: { value: options.opacityScale ?? 1.0 },
      uPrismStrength: { value: options.prismStrength },
      uDragVelocity: { value: new THREE.Vector3() },
      uNeckPivotY: { value: options.neckPivotY },
      uChestCenterY: { value: options.chestCenterY },
      uHeadCenterY: { value: options.headCenterY },
      uHeadTilt: { value: new THREE.Vector2() },
      uBreath: { value: 0 },
      uTremor: { value: 0 },
      uLungRed: { value: 0 },
      uWear: { value: 0 },
      uPersistentFog: { value: 0.14 },
      uShimmerProgress: { value: 0 },
      uShimmerStrength: { value: 0 },
      uHeadGreen: { value: 0 },
      uHeadFlicker: { value: 0 },
      uLungColor: { value: new THREE.Color('#ff1a0a') },
      uWearLungColor: { value: new THREE.Color('#4a0604') },
      uEuphoriaColor: { value: new THREE.Color('#72ff1a') },
    },
  });
}
