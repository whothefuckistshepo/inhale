import * as THREE from 'three';

const PARTICLE_VERT = /* glsl */ `
precision highp float;

attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aKind; // 0 = smoke puff, 1 = shimmer spark, 2 = bong bubble

uniform float uPixelRatio;

varying float vAlpha;
varying vec3 vColor;
varying float vKind;

void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vKind = aKind;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (5.8 / dist), 0.0, 64.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision highp float;

varying float vAlpha;
varying vec3 vColor;
varying float vKind;

void main() {
  if (vAlpha <= 0.004) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  float shape = 0.0;
  if (vKind < 0.5) {
    // Soft volumetric smoke puff
    shape = pow(1.0 - r * r, 2.2);
  } else if (vKind < 1.5) {
    // Sharp twinkling shimmer spark / star
    float core = exp(-r * r * 14.0);
    float crossFlare = exp(-abs(uv.x) * 20.0) * exp(-abs(uv.y) * 5.0)
                     + exp(-abs(uv.y) * 20.0) * exp(-abs(uv.x) * 5.0);
    shape = core + crossFlare * 0.28;
  } else {
    // Hollow translucent glass bubble ring (safe x*x — never pow(neg, 2.0)!)
    float rd = (r - 0.72) * 5.5;
    float ring = exp(-(rd * rd));
    vec2 sd = uv - vec2(-0.14, 0.14);
    float spec = exp(-dot(sd, sd) * 38.0);
    shape = ring * 0.8 + spec * 0.9;
  }

  gl_FragColor = vec4(vColor, clamp(shape * vAlpha, 0.0, 1.0));
}
`;

const Role = {
  Free: 0,
  Airway: 1,
  Shimmer: 2,
  Smoke: 3,
  Bubble: 4,
  Soot: 5,
} as const;

export class SmokeParticleSystem {
  public readonly points: THREE.Points;
  private readonly maxCount: number;
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly colors: Float32Array;
  private readonly kinds: Float32Array;
  private readonly material: THREE.ShaderMaterial;

  // Pool state arrays (zero per-frame allocations)
  private readonly role: Uint8Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly velX: Float32Array;
  private readonly velY: Float32Array;
  private readonly velZ: Float32Array;
  private readonly startSize: Float32Array;
  private readonly endSize: Float32Array;
  private readonly peakAlpha: Float32Array;
  private readonly phaseOffset: Float32Array;
  private readonly splineSide: Uint8Array; // 0 left, 1 right
  private readonly baseR: Float32Array;
  private readonly baseG: Float32Array;
  private readonly baseB: Float32Array;
  private readonly endR: Float32Array;
  private readonly endG: Float32Array;
  private readonly endB: Float32Array;
  private cursor = 0;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();

  private airwayLeft: THREE.CatmullRomCurve3 | null = null;
  private airwayRight: THREE.CatmullRomCurve3 | null = null;
  private shimmerSpline: THREE.CatmullRomCurve3 | null = null;

  constructor(maxCount: number) {
    this.maxCount = maxCount;
    this.positions = new Float32Array(maxCount * 3);
    this.sizes = new Float32Array(maxCount);
    this.alphas = new Float32Array(maxCount);
    this.colors = new Float32Array(maxCount * 3);
    this.kinds = new Float32Array(maxCount);

    this.role = new Uint8Array(maxCount);
    this.age = new Float32Array(maxCount);
    this.life = new Float32Array(maxCount);
    this.velX = new Float32Array(maxCount);
    this.velY = new Float32Array(maxCount);
    this.velZ = new Float32Array(maxCount);
    this.startSize = new Float32Array(maxCount);
    this.endSize = new Float32Array(maxCount);
    this.peakAlpha = new Float32Array(maxCount);
    this.phaseOffset = new Float32Array(maxCount);
    this.splineSide = new Uint8Array(maxCount);
    this.baseR = new Float32Array(maxCount);
    this.baseG = new Float32Array(maxCount);
    this.baseB = new Float32Array(maxCount);
    this.endR = new Float32Array(maxCount);
    this.endG = new Float32Array(maxCount);
    this.endB = new Float32Array(maxCount);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aKind', new THREE.BufferAttribute(this.kinds, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
  }

  public setSplines(
    left: THREE.CatmullRomCurve3,
    right: THREE.CatmullRomCurve3,
    shimmer: THREE.CatmullRomCurve3
  ): void {
    this.airwayLeft = left;
    this.airwayRight = right;
    this.shimmerSpline = shimmer;
  }

  public setPixelRatio(dpr: number): void {
    this.material.uniforms.uPixelRatio.value = dpr;
  }

  private allocSlot(): number {
    for (let k = 0; k < 24; k++) {
      const idx = (this.cursor + k) % this.maxCount;
      if (this.role[idx] === Role.Free) {
        this.cursor = (idx + 1) % this.maxCount;
        return idx;
      }
    }
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    return idx;
  }

  public spawnAirwaySmoke(
    originTipLocal: THREE.Vector3,
    smokeTint: THREE.Color,
    lungColor: THREE.Color,
    lifeSeconds = 0.9
  ): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Airway;
    this.age[idx] = 0;
    this.life[idx] = lifeSeconds * (0.85 + Math.random() * 0.35);
    this.splineSide[idx] = Math.random() < 0.5 ? 0 : 1;
    this.startSize[idx] = 5.5 + Math.random() * 5;
    this.endSize[idx] = 15 + Math.random() * 9;
    this.peakAlpha[idx] = 0.065 + Math.random() * 0.045;
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 0;

    // Store mouth-tip offset in velocity slot briefly as initial wobble seed
    this.velX[idx] = originTipLocal.x * 0.12 + (Math.random() - 0.5) * 0.04;
    this.velY[idx] = (Math.random() - 0.5) * 0.04;
    this.velZ[idx] = (Math.random() - 0.5) * 0.04;

    this.baseR[idx] = smokeTint.r * 1.1;
    this.baseG[idx] = smokeTint.g * 1.1;
    this.baseB[idx] = smokeTint.b * 1.15;
    this.endR[idx] = lungColor.r * 1.45;
    this.endG[idx] = lungColor.g * 1.15;
    this.endB[idx] = lungColor.b * 1.15;
  }

  public spawnShimmerSpark(
    progress: number,
    lungColor: THREE.Color,
    euphoriaColor: THREE.Color
  ): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Shimmer;
    this.age[idx] = 0;
    this.life[idx] = 0.45 + Math.random() * 0.45;
    this.startSize[idx] = 14 + Math.random() * 12;
    this.endSize[idx] = 2 + Math.random() * 4;
    this.peakAlpha[idx] = 0.85 + Math.random() * 0.25;
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 1;

    // Record starting progress in velX, swirl radius in velY, vertical speed in velZ
    this.velX[idx] = progress + (Math.random() - 0.5) * 0.12;
    this.velY[idx] = 0.06 + Math.random() * 0.12;
    this.velZ[idx] = 0.25 + Math.random() * 0.35;

    const mixT = Math.min(1, Math.max(0, progress));
    this.baseR[idx] = THREE.MathUtils.lerp(lungColor.r * 1.3, 1.0, Math.min(1, mixT * 2));
    this.baseG[idx] = THREE.MathUtils.lerp(lungColor.g * 1.1, 0.96, Math.min(1, mixT * 2));
    this.baseB[idx] = THREE.MathUtils.lerp(lungColor.b * 1.1, 0.72, Math.min(1, mixT * 2));
    this.endR[idx] = euphoriaColor.r * 1.5;
    this.endG[idx] = euphoriaColor.g * 1.5;
    this.endB[idx] = euphoriaColor.b * 1.4;
  }

  public spawnEmberWisp(
    tipLocal: THREE.Vector3,
    smokeTint: THREE.Color,
    emberColor: THREE.Color,
    intensity = 1.0
  ): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Smoke;
    this.age[idx] = 0;
    this.life[idx] = 1.8 + Math.random() * 1.6;
    this.positions[idx * 3] = tipLocal.x + (Math.random() - 0.5) * 0.025;
    this.positions[idx * 3 + 1] = tipLocal.y + (Math.random() - 0.5) * 0.02;
    this.positions[idx * 3 + 2] = tipLocal.z + (Math.random() - 0.5) * 0.025;

    this.velX[idx] = (Math.random() - 0.42) * 0.14;
    this.velY[idx] = 0.34 + Math.random() * 0.26;
    this.velZ[idx] = (Math.random() - 0.5) * 0.1;
    this.startSize[idx] = 6 + Math.random() * 7;
    this.endSize[idx] = 36 + Math.random() * 24;
    this.peakAlpha[idx] = (0.14 + Math.random() * 0.12) * Math.min(1.5, intensity);
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 0;

    this.baseR[idx] = THREE.MathUtils.lerp(smokeTint.r, emberColor.r, 0.28);
    this.baseG[idx] = THREE.MathUtils.lerp(smokeTint.g, emberColor.g, 0.22);
    this.baseB[idx] = THREE.MathUtils.lerp(smokeTint.b, emberColor.b, 0.18);
    this.endR[idx] = smokeTint.r * 0.65;
    this.endG[idx] = smokeTint.g * 0.72;
    this.endB[idx] = smokeTint.b * 0.85;
  }

  public spawnExhalePuff(
    mouthLocal: THREE.Vector3,
    smokeTint: THREE.Color,
    lungTint: THREE.Color,
    wear: number,
    density = 1.0
  ): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Smoke;
    this.age[idx] = 0;
    this.life[idx] = 1.7 + Math.random() * 1.4;
    this.positions[idx * 3] = mouthLocal.x + (Math.random() - 0.5) * 0.06;
    this.positions[idx * 3 + 1] = mouthLocal.y + (Math.random() - 0.5) * 0.04;
    this.positions[idx * 3 + 2] = mouthLocal.z + 0.08;

    this.velX[idx] = (Math.random() - 0.5) * 0.28;
    this.velY[idx] = 0.28 + Math.random() * 0.28;
    this.velZ[idx] = 0.58 + Math.random() * 0.42;
    this.startSize[idx] = 14 + Math.random() * 10;
    this.endSize[idx] = 48 + Math.random() * 34;
    this.peakAlpha[idx] = Math.min(0.32, (0.14 + Math.random() * 0.1) * density);
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 0;

    // Slight ghostly warm-crimson undertone when lungs carry heavy wear
    const redMix = wear * 0.26;
    this.baseR[idx] = THREE.MathUtils.lerp(smokeTint.r, lungTint.r, redMix);
    this.baseG[idx] = THREE.MathUtils.lerp(smokeTint.g, lungTint.g, redMix);
    this.baseB[idx] = THREE.MathUtils.lerp(smokeTint.b, lungTint.b, redMix);
    this.endR[idx] = smokeTint.r * 0.5;
    this.endG[idx] = smokeTint.g * 0.58;
    this.endB[idx] = smokeTint.b * 0.72;
  }

  public spawnBongBubble(waterOriginLocal: THREE.Vector3): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Bubble;
    this.age[idx] = 0;
    this.life[idx] = 0.35 + Math.random() * 0.32;
    this.positions[idx * 3] = waterOriginLocal.x + (Math.random() - 0.5) * 0.22;
    this.positions[idx * 3 + 1] = waterOriginLocal.y - 0.08 + Math.random() * 0.06;
    this.positions[idx * 3 + 2] = waterOriginLocal.z + (Math.random() - 0.5) * 0.22;

    this.velX[idx] = (Math.random() - 0.5) * 0.18;
    this.velY[idx] = 0.65 + Math.random() * 0.55;
    this.velZ[idx] = (Math.random() - 0.5) * 0.18;
    this.startSize[idx] = 8 + Math.random() * 8;
    this.endSize[idx] = 15 + Math.random() * 10;
    this.peakAlpha[idx] = 0.68 + Math.random() * 0.25;
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 2;

    this.baseR[idx] = 0.75;
    this.baseG[idx] = 0.94;
    this.baseB[idx] = 1.0;
    this.endR[idx] = 1.0;
    this.endG[idx] = 1.0;
    this.endB[idx] = 1.0;
  }

  public spawnChestSoot(lungCenterLocal: THREE.Vector3, wearColor: THREE.Color): void {
    const idx = this.allocSlot();
    this.role[idx] = Role.Soot;
    this.age[idx] = 0;
    this.life[idx] = 1.4 + Math.random() * 1.1;
    this.positions[idx * 3] = lungCenterLocal.x + (Math.random() - 0.5) * 0.34;
    this.positions[idx * 3 + 1] = lungCenterLocal.y + (Math.random() - 0.3) * 0.36;
    this.positions[idx * 3 + 2] = lungCenterLocal.z + (Math.random() - 0.5) * 0.24;

    this.velX[idx] = (Math.random() - 0.5) * 0.04;
    this.velY[idx] = -0.14 - Math.random() * 0.08;
    this.velZ[idx] = (Math.random() - 0.5) * 0.04;
    this.startSize[idx] = 7 + Math.random() * 6;
    this.endSize[idx] = 14 + Math.random() * 10;
    this.peakAlpha[idx] = 0.28 + Math.random() * 0.14;
    this.phaseOffset[idx] = Math.random() * Math.PI * 2;
    this.kinds[idx] = 0;

    this.baseR[idx] = wearColor.r * 1.6;
    this.baseG[idx] = wearColor.g * 1.0;
    this.baseB[idx] = wearColor.b * 0.9;
    this.endR[idx] = wearColor.r * 0.6;
    this.endG[idx] = 0.02;
    this.endB[idx] = 0.02;
  }

  public update(dt: number, time: number): void {
    const n = this.maxCount;
    for (let i = 0; i < n; i++) {
      const r = this.role[i];
      if (r === Role.Free) {
        this.alphas[i] = 0;
        continue;
      }

      const nextAge = this.age[i] + dt;
      if (nextAge >= this.life[i]) {
        this.role[i] = Role.Free;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }

      this.age[i] = nextAge;
      const t = nextAge / this.life[i];
      const invT = 1 - t;
      const i3 = i * 3;

      if (r === Role.Airway && this.airwayLeft && this.airwayRight) {
        const curve = this.splineSide[i] === 0 ? this.airwayLeft : this.airwayRight;
        const u = Math.min(1, Math.max(0, t));
        curve.getPoint(u, this.tmpVec);
        const wobble = (1 - Math.abs(u - 0.5) * 1.6) * 0.032;
        this.positions[i3] = this.tmpVec.x + Math.sin(time * 9 + this.phaseOffset[i]) * wobble;
        this.positions[i3 + 1] = this.tmpVec.y + Math.cos(time * 7 + this.phaseOffset[i]) * wobble * 0.6;
        this.positions[i3 + 2] = this.tmpVec.z + Math.sin(time * 8 + this.phaseOffset[i] * 1.3) * wobble;
      } else if (r === Role.Shimmer && this.shimmerSpline) {
        const prog = Math.min(1, Math.max(0, this.velX[i] + t * this.velZ[i]));
        this.shimmerSpline.getPoint(prog, this.tmpVec);
        const radius = this.velY[i] * (0.4 + 0.8 * Math.sin(t * Math.PI));
        const angle = this.phaseOffset[i] + t * 11.5;
        this.positions[i3] = this.tmpVec.x + Math.cos(angle) * radius;
        this.positions[i3 + 1] = this.tmpVec.y;
        this.positions[i3 + 2] = this.tmpVec.z + Math.sin(angle) * radius;
      } else {
        // Free drifting smoke, ember wisps, bubbles, soot
        const curlX = Math.sin(time * 1.7 + this.phaseOffset[i] + this.positions[i3 + 1] * 2.2) * (r === Role.Bubble ? 0.14 : 0.2);
        const curlZ = Math.cos(time * 1.4 + this.phaseOffset[i] + this.positions[i3] * 2.0) * (r === Role.Bubble ? 0.14 : 0.18);
        this.positions[i3] += (this.velX[i] + curlX) * dt;
        this.positions[i3 + 1] += this.velY[i] * dt;
        this.positions[i3 + 2] += (this.velZ[i] + curlZ) * dt;

        if (r === Role.Smoke) {
          this.velX[i] *= Math.max(0, 1 - dt * 0.65);
          this.velZ[i] *= Math.max(0, 1 - dt * 1.15);
          this.velY[i] = Math.max(0.14, this.velY[i] * (1 - dt * 0.28));
        }
      }

      // Smooth fade-in and fade-out envelope
      const env = r === Role.Shimmer
        ? Math.sin(t * Math.PI)
        : Math.min(1, t / 0.16) * Math.pow(invT, 1.35);

      this.alphas[i] = this.peakAlpha[i] * env;
      this.sizes[i] = THREE.MathUtils.lerp(this.startSize[i], this.endSize[i], t);

      const cMix = r === Role.Airway ? Math.pow(t, 1.55) : t;
      this.colors[i3] = THREE.MathUtils.lerp(this.baseR[i], this.endR[i], cMix);
      this.colors[i3 + 1] = THREE.MathUtils.lerp(this.baseG[i], this.endG[i], cMix);
      this.colors[i3 + 2] = THREE.MathUtils.lerp(this.baseB[i], this.endB[i], cMix);
    }

    const geo = this.points.geometry;
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aKind as THREE.BufferAttribute).needsUpdate = true;

    // Suppress unused field warnings
    this.tmpVec2.setScalar(0);
  }

  public clear(): void {
    this.role.fill(Role.Free);
    this.alphas.fill(0);
    (this.points.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
