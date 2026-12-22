import * as THREE from 'three';

const EMBER_VERT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vViewDir;

void main() {
  vPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EMBER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uHeat;
uniform vec3 uEmberColor;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vViewDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

void main() {
  float n = noise(vPos * 42.0 + vec3(uTime * 1.4, -uTime * 0.9, uTime * 1.1));
  float n2 = noise(vPos * 84.0 - vec3(uTime * 2.1, 0.0, uTime * 1.8));
  float coal = smoothstep(0.22, 0.85, n * 0.65 + n2 * 0.35);

  float glow = mix(0.28, 2.35, uHeat) * (0.55 + coal * 0.85);
  vec3 hotCore = vec3(1.0, 0.88, 0.55);
  vec3 col = mix(uEmberColor * 0.45, uEmberColor * 1.5, glow * 0.55);
  col = mix(col, hotCore * 1.85, smoothstep(0.68, 1.0, uHeat) * coal);

  float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 1.6);
  col += uEmberColor * fresnel * 0.45 * (0.4 + uHeat);
  gl_FragColor = vec4(col, 0.94);
}
`;

export function createEmberMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: EMBER_VERT,
    fragmentShader: EMBER_FRAG,
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uHeat: { value: 0.15 },
      uEmberColor: { value: new THREE.Color(colorHex) },
    },
  });
}

const MILK_VERT = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MILK_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uMilk;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  if (uMilk < 0.01) discard;
  float swirl = noise2(vec2(vUv.x * 6.0 + sin(uTime * 1.1 + vUv.y * 5.0), vUv.y * 5.5 - uTime * 2.4));
  float swirl2 = noise2(vec2(vUv.x * 11.0 - uTime * 0.85, vUv.y * 9.0 - uTime * 3.4));
  float cloud = smoothstep(0.24, 0.88, swirl * 0.62 + swirl2 * 0.38);

  // Soft wispy fill rising from bottom toward mouthpiece
  float fillMask = smoothstep(uMilk * 1.25 + 0.14, uMilk * 1.25 - 0.45, vUv.y);
  float topFade = smoothstep(1.0, 0.72, vUv.y);
  float botFade = smoothstep(0.0, 0.22, vUv.y);
  float centerWeight = pow(abs(dot(vNormal, vViewDir)), 0.65);

  float alpha = uMilk * fillMask * topFade * botFade * (0.08 + cloud * 0.26) * (0.45 + centerWeight * 0.55);
  vec3 col = mix(vec3(0.45, 0.68, 0.88), vec3(0.84, 0.92, 1.0), cloud);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.34));
}
`;

export function createBongMilkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: MILK_VERT,
    fragmentShader: MILK_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uMilk: { value: 0 },
    },
  });
}
