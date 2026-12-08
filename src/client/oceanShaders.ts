import * as THREE from 'three';
import {
  WORLD_HALF_X,
  WORLD_HALF_Z,
  getSandMask,
  getSeabedHeight,
  type ArtifactKind,
  type CamoSurfaceType,
  type DailyDiveSpec,
  type OceanBiomeId,
} from '../shared/dailyDive';

export type OceanPalette = {
  sigma: [number, number, number];
  kd: [number, number, number];
  waterCol: [number, number, number];
  deepCol: [number, number, number];
  sunCol: [number, number, number];
  deepFog: number;
  surfaceSky: number;
  sandLight: number;
  sandShadow: number;
  rockLow: number;
  rockHigh: number;
  kelpBase: number;
  kelpTip: number;
  coralA: number;
  coralB: number;
  grottoGlow: number;
};

export const OCEAN_PALETTES: Record<OceanBiomeId, OceanPalette> = {
  sunlit_reef: {
    sigma: [0.038, 0.0215, 0.019],
    kd: [0.042, 0.022, 0.017],
    waterCol: [0.14, 0.56, 0.86],
    deepCol: [0.46, 0.58, 0.94],
    sunCol: [1.70, 1.58, 1.40],
    deepFog: 0x073452,
    surfaceSky: 0x3ec8f2,
    sandLight: 0xa4997a,
    sandShadow: 0x3d4e4f,
    rockLow: 0x222b33,
    rockHigh: 0x565b54,
    kelpBase: 0x195e3a,
    kelpTip: 0xb6d64e,
    coralA: 0xf23832,
    coralB: 0xf89626,
    grottoGlow: 0x7c5dfc,
  },
  kelp_cathedral: {
    sigma: [0.042, 0.0215, 0.022],
    kd: [0.045, 0.022, 0.0205],
    waterCol: [0.13, 0.55, 0.74],
    deepCol: [0.34, 0.58, 0.84],
    sunCol: [1.66, 1.58, 1.34],
    deepFog: 0x062f3e,
    surfaceSky: 0x38cbb2,
    sandLight: 0x939472,
    sandShadow: 0x374c45,
    rockLow: 0x1e2c2b,
    rockHigh: 0x48584d,
    kelpBase: 0x165938,
    kelpTip: 0xc2db4c,
    coralA: 0xf45d2a,
    coralB: 0xf2b729,
    grottoGlow: 0x8b5cf6,
  },
  twilight_trench: {
    sigma: [0.044, 0.0245, 0.0185],
    kd: [0.048, 0.024, 0.0175],
    waterCol: [0.14, 0.49, 0.86],
    deepCol: [0.48, 0.56, 0.96],
    sunCol: [1.62, 1.56, 1.50],
    deepFog: 0x061d46,
    surfaceSky: 0x38a8f0,
    sandLight: 0x7c8ea0,
    sandShadow: 0x2f4054,
    rockLow: 0x19253c,
    rockHigh: 0x3c526e,
    kelpBase: 0x15545c,
    kelpTip: 0x5cd0ea,
    coralA: 0xf43a68,
    coralB: 0xf6982e,
    grottoGlow: 0xa855f7,
  },
  biolume_grotto: {
    sigma: [0.039, 0.024, 0.018],
    kd: [0.043, 0.024, 0.017],
    waterCol: [0.18, 0.49, 0.86],
    deepCol: [0.56, 0.56, 0.98],
    sunCol: [1.64, 1.54, 1.48],
    deepFog: 0x0b1a46,
    surfaceSky: 0x5ad8f2,
    sandLight: 0x8284a4,
    sandShadow: 0x343256,
    rockLow: 0x1f1d40,
    rockHigh: 0x453b6b,
    kelpBase: 0x184860,
    kelpTip: 0x62e2c4,
    coralA: 0xf43a6c,
    coralB: 0xd07afc,
    grottoGlow: 0xd946ef,
  },
  sunken_shoal: {
    sigma: [0.036, 0.0215, 0.019],
    kd: [0.040, 0.022, 0.018],
    waterCol: [0.15, 0.55, 0.82],
    deepCol: [0.42, 0.56, 0.90],
    sunCol: [1.72, 1.60, 1.38],
    deepFog: 0x073144,
    surfaceSky: 0x52d6d8,
    sandLight: 0xae9c7c,
    sandShadow: 0x425046,
    rockLow: 0x262d2c,
    rockHigh: 0x57574c,
    kelpBase: 0x1c5d3a,
    kelpTip: 0xbcd84e,
    coralA: 0xf84862,
    coralB: 0xf8ad24,
    grottoGlow: 0x8b5cf6,
  },
  thermal_rift: {
    sigma: [0.044, 0.0245, 0.0195],
    kd: [0.048, 0.024, 0.018],
    waterCol: [0.12, 0.48, 0.78],
    deepCol: [0.38, 0.54, 0.90],
    sunCol: [1.58, 1.52, 1.46],
    deepFog: 0x05182e,
    surfaceSky: 0x22c2e0,
    sandLight: 0x6e7d88,
    sandShadow: 0x283842,
    rockLow: 0x152230,
    rockHigh: 0x354658,
    kelpBase: 0x0e5054,
    kelpTip: 0x4ad4b4,
    coralA: 0xf24a3c,
    coralB: 0xf69834,
    grottoGlow: 0xa855f7,
  },
};

export type SharedOceanUniforms = {
  uTime: { value: number };
  uSigma: { value: THREE.Vector3 };
  uKd: { value: THREE.Vector3 };
  uWaterCol: { value: THREE.Vector3 };
  uDeepCol: { value: THREE.Vector3 };
  uSunDir: { value: THREE.Vector3 };
  uSunCol: { value: THREE.Vector3 };
  uGrottoPos: { value: THREE.Vector3 };
  uGrottoColor: { value: THREE.Color };
  uSonarOrigin: { value: THREE.Vector3 };
  uSonarRadius: { value: number };
  uSonarAlpha: { value: number };
  uDetailTex: { value: THREE.Texture };
  uCausticsTex: { value: THREE.Texture };
  uHeightMapTex: { value: THREE.DataTexture };
  uCamFwd: { value: THREE.Vector3 };
  uPlayerPos: { value: THREE.Vector3 };
  uNightMix: { value: number };
  uTorchOn: { value: number };
};

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches === true ||
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent ?? '')
  );
}

export function generateDetailTexture(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const size = 256;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;

      float h31(vec3 p) {
        vec3 q = fract(p * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float tileNoise(vec2 p, float per) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        vec2 i00 = mod(i, per);
        vec2 i10 = mod(i + vec2(1.0, 0.0), per);
        vec2 i01 = mod(i + vec2(0.0, 1.0), per);
        vec2 i11 = mod(i + vec2(1.0, 1.0), per);
        float a = h31(vec3(i00, per));
        float b = h31(vec3(i10, per));
        float c = h31(vec3(i01, per));
        float d = h31(vec3(i11, per));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float tileFbm(vec2 uv, float per, int oct) {
        float amp = 0.5;
        float sum = 0.0;
        float norm = 0.0;
        float pr = per;
        for (int i = 0; i < 5; i++) {
          if (i >= oct) break;
          sum += amp * tileNoise(uv * pr + float(i) * 7.3, pr);
          norm += amp;
          pr *= 2.0;
          amp *= 0.5;
        }
        return sum / max(norm, 1e-4);
      }

      float sampleH(vec2 uv) {
        float f = tileFbm(uv, 4.0, 4);
        float r1 = 1.0 - abs(tileFbm(uv + 1.7, 6.0, 4) * 2.0 - 1.0);
        float cr = min(abs(tileFbm(uv + 4.1, 5.0, 3) * 2.0 - 1.0) * 6.5, 1.0);
        return f * 0.54 + r1 * r1 * 0.25 + cr * 0.21;
      }

      void main() {
        float eps = 1.0 / 256.0;
        float h = sampleH(vUv);
        float gx = sampleH(vUv + vec2(eps, 0.0)) - sampleH(vUv - vec2(eps, 0.0));
        float gy = sampleH(vUv + vec2(0.0, eps)) - sampleH(vUv - vec2(0.0, eps));
        vec2 slope = clamp(vec2(gx, gy) * 256.0 * 0.5 * 0.075, vec2(-1.0), vec2(1.0));
        float macro = tileFbm(vUv + 3.7, 3.0, 3);
        gl_FragColor = vec4(-slope * 0.5 + 0.5, clamp(h, 0.0, 1.0), clamp(macro, 0.0, 1.0));
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevTarget);

  quad.geometry.dispose();
  mat.dispose();
  return rt;
}

export type CausticsGenerator = {
  target: THREE.WebGLRenderTarget;
  update: (elapsed: number) => void;
  dispose: () => void;
};

export function createCausticsGenerator(renderer: THREE.WebGLRenderer): CausticsGenerator {
  const size = isMobileViewport() ? 160 : 208;
  const target = new THREE.WebGLRenderTarget(size, size, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const timeUniform = { value: 0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;

      float causWeb(vec2 uv, float t) {
        vec2 p = uv * 6.2831853;
        vec2 i = p;
        float c = 0.0;
        for (int n = 1; n <= 4; n++) {
          float tt = t * (1.0 - 3.5 / float(n));
          i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
          float s = sin(i.x + tt);
          float k = cos(i.y + tt);
          c += abs(s * k) / (1.25 * sqrt(s * s + k * k) + 1e-4);
        }
        c = 1.17 - pow(max(c / 4.0, 1e-4), 1.4);
        return pow(max(abs(c), 1e-4), 7.2);
      }

      void main() {
        float t = uTime;
        float c = clamp(causWeb(vUv, t * 0.45 + 23.0), 0.0, 1.0);
        vec2 wu = vUv + 0.02 * vec2(
          sin(6.2831853 * (vUv.y * 2.0 + 0.1 * t)),
          cos(6.2831853 * (vUv.x * 3.0 - 0.07 * t))
        );

        vec2 slope = vec2(0.0);
        vec3 wk[5];
        wk[0] = vec3(1.0, 2.0, 1.0);
        wk[1] = vec3(-2.0, 1.0, 0.9);
        wk[2] = vec3(3.0, 1.0, 0.6);
        wk[3] = vec3(1.0, -4.0, 0.5);
        wk[4] = vec3(-3.0, 5.0, 0.35);

        for (int idx = 0; idx < 5; idx++) {
          vec3 k = wk[idx];
          float dirSign = mod(float(idx), 2.0) < 0.5 ? 1.0 : -1.0;
          float phase = dot(k.xy, wu) * 6.2831853 + t * (0.5 + 0.35 * sqrt(length(k.xy))) * dirSign + float(idx) * 1.7;
          slope += k.xy * k.z * cos(phase);
        }

        vec2 packedSlope = clamp(slope * 0.065 * 0.5 + 0.5, 0.0, 1.0);
        gl_FragColor = vec4(c, c, packedSlope.x, packedSlope.y);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  const update = (elapsed: number): void => {
    timeUniform.value = elapsed;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
  };

  const dispose = (): void => {
    target.dispose();
    quad.geometry.dispose();
    mat.dispose();
  };

  return { target, update, dispose };
}

export function createTerrainHeightMap(
  dive: DailyDiveSpec,
  sampleShadowHeightFn?: (x: number, z: number) => number,
  sizeOverride?: number
): THREE.DataTexture {
  const size = sizeOverride ?? (isMobileViewport() ? 192 : 256);
  const data = new Uint8Array(size * size * 4);

  const grottoLm = dive.landmarks.find((l) => l.kind === 'grotto');
  const gx = grottoLm?.x ?? 0;
  const gz = grottoLm?.z ?? 0;
  const queryH = sampleShadowHeightFn ?? ((x: number, z: number) => getSeabedHeight(x, z, dive));

  for (let iz = 0; iz < size; iz++) {
    const vz = iz / (size - 1);
    const wz = -WORLD_HALF_Z + vz * (WORLD_HALF_Z * 2);
    for (let ix = 0; ix < size; ix++) {
      const vx = ix / (size - 1);
      const wx = -WORLD_HALF_X + vx * (WORLD_HALF_X * 2);
      const h = queryH(wx, wz);
      const sand = getSandMask(wx, wz, dive);

      let occ = 0;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const;
      for (const sampleR of [11, 24]) {
        for (const [dx, dz] of dirs) {
          const nh = queryH(wx + dx * sampleR, wz + dz * sampleR);
          occ += Math.max(0, (nh - h) / 28);
        }
      }
      const openness = Math.max(0.18, Math.min(1, 1 - occ * 0.14));

      const gDist = Math.hypot(wx - gx, wz - gz);
      const zoneMix = Math.exp(-gDist * 0.025);

      const hNorm = Math.max(0, Math.min(1, (h + 56) / 62));
      const idx = (iz * size + ix) * 4;
      data[idx] = Math.round(hNorm * 255);
      data[idx + 1] = Math.round(sand * 255);
      data[idx + 2] = Math.round(openness * 255);
      data[idx + 3] = Math.round(zoneMix * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export function createSharedOceanUniforms(
  palette: OceanPalette,
  detailTex: THREE.Texture,
  causticsTex: THREE.Texture,
  heightMapTex: THREE.DataTexture,
  grottoPos: THREE.Vector3
): SharedOceanUniforms {
  // Sun shines forward & downward (-Z) ahead of the diver for radiant god rays & kelp translucency
  const sunDir = new THREE.Vector3(0.27, 1.0, -0.24).normalize();
  return {
    uTime: { value: 0 },
    uSigma: { value: new THREE.Vector3(...palette.sigma) },
    uKd: { value: new THREE.Vector3(...palette.kd) },
    uWaterCol: { value: new THREE.Vector3(...palette.waterCol) },
    uDeepCol: { value: new THREE.Vector3(...palette.deepCol) },
    uSunDir: { value: sunDir },
    uSunCol: { value: new THREE.Vector3(...palette.sunCol) },
    uGrottoPos: { value: grottoPos.clone() },
    uGrottoColor: { value: new THREE.Color(palette.grottoGlow) },
    uSonarOrigin: { value: new THREE.Vector3() },
    uSonarRadius: { value: 0 },
    uSonarAlpha: { value: 0 },
    uDetailTex: { value: detailTex },
    uCausticsTex: { value: causticsTex },
    uHeightMapTex: { value: heightMapTex },
    uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
    uPlayerPos: { value: new THREE.Vector3(0, -24, 184) },
    uNightMix: { value: 0 },
    uTorchOn: { value: 0 },
  };
}

function sharedUniformBindings(shared: SharedOceanUniforms) {
  return {
    uTime: shared.uTime,
    uSigma: shared.uSigma,
    uKd: shared.uKd,
    uWaterCol: shared.uWaterCol,
    uDeepCol: shared.uDeepCol,
    uSunDir: shared.uSunDir,
    uSunCol: shared.uSunCol,
    uGrottoPos: shared.uGrottoPos,
    uGrottoColor: shared.uGrottoColor,
    uSonarOrigin: shared.uSonarOrigin,
    uSonarRadius: shared.uSonarRadius,
    uSonarAlpha: shared.uSonarAlpha,
    uDetailTex: shared.uDetailTex,
    uCausticsTex: shared.uCausticsTex,
    uHeightMapTex: shared.uHeightMapTex,
    uCamFwd: shared.uCamFwd,
    uPlayerPos: shared.uPlayerPos,
    uNightMix: shared.uNightMix,
    uTorchOn: shared.uTorchOn,
  };
}

const OCEAN_COMMON_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSigma;
  uniform vec3 uKd;
  uniform vec3 uWaterCol;
  uniform vec3 uDeepCol;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uGrottoPos;
  uniform vec3 uGrottoColor;
  uniform vec3 uSonarOrigin;
  uniform float uSonarRadius;
  uniform float uSonarAlpha;
  uniform sampler2D uDetailTex;
  uniform sampler2D uCausticsTex;
  uniform sampler2D uHeightMapTex;
  uniform vec3 uCamFwd;
  uniform float uNightMix;
  uniform float uTorchOn;

  float sat(float x) {
    return clamp(x, 0.0, 1.0);
  }

  float hash1(float x) {
    return fract(sin(x * 127.1) * 43758.5453);
  }

  vec4 sampleTerrainData(vec2 xz) {
    vec2 uv = clamp(vec2(xz.x / ${WORLD_HALF_X * 2}.0 + 0.5, xz.y / ${WORLD_HALF_Z * 2}.0 + 0.5), 0.002, 0.998);
    return texture2D(uHeightMapTex, uv);
  }

  float sampleTerrainH(vec2 xz) {
    return sampleTerrainData(xz).r * 62.0 - 56.0;
  }

  // Drifting surface wave/cloud shadow areas moving over canyon terrain & flora
  float cloudShadow(vec3 wp) {
    vec2 p = wp.xz - uSunDir.xz * (wp.y / max(uSunDir.y, 0.25));
    float c1 = texture2D(uCausticsTex, p / 76.0 + vec2(uTime * 0.013, uTime * 0.007)).r;
    float c2 = texture2D(uCausticsTex, p / 38.0 - vec2(uTime * 0.018, -uTime * 0.010)).g;
    float sweep = 0.5 + 0.5 * sin(p.x * 0.032 + p.y * 0.022 + uTime * 0.16);
    float mask = smoothstep(0.24, 0.76, c1 * 0.55 + c2 * 0.30 + sweep * 0.15);
    return mix(1.0, mix(0.22, 1.04, mask), 1.0 - uNightMix * 0.82);
  }

  float terrainShadow(vec3 wp) {
    float vis = 1.0;
    for (int i = 1; i <= 3; i++) {
      float t = float(i) * 10.5;
      vec3 p = wp + uSunDir * t;
      if (p.y > 0.0) break;
      float th = sampleTerrainH(p.xz);
      vis = min(vis, smoothstep(-1.0, 2.8, p.y - th));
    }
    return vis * cloudShadow(wp);
  }

  vec3 waterTint(float z) {
    return mix(uWaterCol, uDeepCol, z * 0.55);
  }

  vec3 kdAt(float z) {
    return mix(uKd, vec3(0.036, 0.023, 0.018), z * 0.5);
  }

  vec3 sigAt(float z) {
    return mix(uSigma, vec3(0.036, 0.026, 0.022), z * 0.45);
  }

  vec3 sunEnergy(float y, float z) {
    return uSunCol * exp(kdAt(z) * (min(y, 0.0) / max(uSunDir.y, 0.25))) * (0.48 + 0.52 * sat(-y / 32.0));
  }

  vec3 sampleCausticsRGB(vec3 wp, float dist) {
    vec2 q = wp.xz - uSunDir.xz * (wp.y / max(uSunDir.y, 0.25));
    vec2 o = vec2(0.004, 0.0025);
    vec3 a = vec3(
      texture2D(uCausticsTex, q / 3.3 + o).r,
      texture2D(uCausticsTex, q / 3.3).r,
      texture2D(uCausticsTex, q / 3.3 - o).r
    );
    float b = texture2D(uCausticsTex, q.yx / 6.9 + 0.37).r;
    vec3 c = min(pow(max(a, vec3(1e-4)), vec3(2.2)) * 5.0 * (0.45 + b * 1.3), vec3(4.0));
    c *= mix(1.0, 0.36, uNightMix);
    return mix(c, vec3(0.32 * (1.0 - uNightMix * 0.55)), smoothstep(38.0, 105.0, dist));
  }

  vec3 fogInScatter(vec3 ro, vec3 rd, float d, float z) {
    vec3 k = mix(kdAt(z), vec3(0.043, 0.044, 0.041), z * 0.45);
    vec3 a = max(sigAt(z) - k * rd.y, vec3(0.004));
    vec3 integ = (1.0 - exp(-a * d)) / a;
    float mu = max(dot(rd, uSunDir), 0.0);
    float m2 = mu * mu;
    vec3 dayFog = waterTint(z) * sigAt(z) * exp(k * min(ro.y, 0.0)) * integ * (1.14 + 0.30 * m2 * m2);
    vec3 nightTint = mix(vec3(0.022, 0.056, 0.125), vec3(0.050, 0.115, 0.225), sat(rd.y * 0.5 + 0.5));
    return mix(dayFog, nightTint * (1.0 - exp(-d * 0.022)) * 0.78, uNightMix * 0.88);
  }

  vec3 ambientWater(vec3 wp, vec3 n, float skyOpen, float z) {
    float up = n.y * 0.5 + 0.5;
    vec3 baseAmb = mix(vec3(0.16, 0.46, 0.72), vec3(0.28, 0.44, 0.78), z);
    vec3 dayAmb = baseAmb * exp(kdAt(z) * min(wp.y, 0.0) * 1.2) * (0.16 + 0.84 * skyOpen) * (0.22 + 0.78 * up * up) * 1.18 * (0.48 + 0.52 * sat(-wp.y / 32.0)) + vec3(0.003, 0.009, 0.015);
    vec3 nightAmb = mix(vec3(0.036, 0.082, 0.165), vec3(0.082, 0.175, 0.31), skyOpen * up) * (0.58 + 0.42 * sat(wp.y / -40.0 + 1.0));
    return mix(dayAmb, nightAmb, uNightMix);
  }

  vec3 sideWater(vec3 wp, vec3 n, float open, float z) {
    vec3 daySide = waterTint(z) * exp(kdAt(z) * min(wp.y, 0.0)) * open * (1.0 - abs(n.y)) * 0.65;
    return daySide * mix(1.0, 0.34, uNightMix);
  }

  vec3 computeTorchOrigin() {
    vec3 rightApprox = abs(uCamFwd.y) < 0.98
      ? normalize(cross(uCamFwd, vec3(0.0, 1.0, 0.0)))
      : vec3(1.0, 0.0, 0.0);
    return cameraPosition + rightApprox * 0.24 - vec3(0.0, 0.18, 0.0);
  }

  vec3 applyDiveTorch(vec3 wp, vec3 n, vec3 alb, vec3 V) {
    if (uTorchOn < 0.01) return vec3(0.0);
    vec3 torchPos = computeTorchOrigin();
    vec3 aimPt = cameraPosition + uCamFwd * 18.0;
    vec3 beamAxis = normalize(aimPt - torchPos);
    vec3 toFrag = wp - torchPos;
    float d = length(toFrag);
    vec3 L = toFrag / max(d, 1e-4);

    float cosAng = dot(L, beamAxis);
    float innerSpot = smoothstep(0.885, 0.968, cosAng) * 0.72;
    float outerHalo = smoothstep(0.74, 0.91, cosAng) * 0.22;
    float cone = innerSpot + outerHalo;
    if (cone <= 0.001) return vec3(0.0);

    float atten = exp(-d * 0.036) / (1.0 + 0.009 * d * d);
    float ndl = sat(dot(n, -L)) * 0.85 + 0.15;
    vec3 H = normalize(V - L);
    float spec = pow(max(sat(dot(n, H)), 1e-4), 22.0) * 0.20 * sat(dot(n, -L));
    vec3 beamCol = vec3(0.95, 1.18, 1.28) * uTorchOn;
    float nightBoost = mix(0.72, 1.15, uNightMix);
    return (alb * ndl + vec3(spec)) * beamCol * cone * atten * 0.88 * nightBoost;
  }

  vec3 applyOceanFogAndSonar(vec3 color, vec3 wp, float z) {
    vec3 v = wp - cameraPosition;
    float d = length(v);
    vec3 rd = v / max(d, 1e-4);
    float farFade = smoothstep(220.0, 175.0, d);
    float torchCut = uTorchOn > 0.01
      ? smoothstep(0.84, 0.975, dot(rd, uCamFwd)) * smoothstep(56.0, 5.0, d) * uTorchOn
      : 0.0;
    vec3 effSig = sigAt(z) * (1.0 - torchCut * 0.24);
    vec3 trans = exp(-effSig * d) * mix(farFade, 1.0, torchCut * 0.22);
    vec3 midPt = cameraPosition + rd * min(d, 95.0);
    float skyOpen = sampleTerrainData(midPt.xz).b;
    color = color * trans + fogInScatter(cameraPosition, rd, d, z) * (0.48 + 0.52 * skyOpen);

    if (uSonarAlpha > 0.01) {
      float sDist = abs(length(wp - uSonarOrigin) - uSonarRadius);
      float ring = smoothstep(5.5, 0.0, sDist) * uSonarAlpha;
      color += vec3(0.2, 0.96, 1.0) * ring * 1.1;
    }
    return min(max(color, vec3(0.0)), vec3(36.0));
  }
`;

export function createOceanBackdropMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}
      varying vec3 vWorldPos;

      void main() {
        vec3 rd = normalize(vWorldPos - cameraPosition);
        vec3 farPt = cameraPosition + rd * 220.0;
        vec3 midPt = cameraPosition + rd * 80.0;
        float z = sampleTerrainData(farPt.xz).a * 0.4;
        float skyOpen = sampleTerrainData(midPt.xz).b;
        vec3 col = fogInScatter(cameraPosition, rd, 220.0, z) * (0.52 + 0.48 * skyOpen);
        gl_FragColor = vec4(min(col, vec3(24.0)), 1.0);
      }
    `,
  });
}

export function createWorldMaterial(
  palette: OceanPalette,
  shared: SharedOceanUniforms,
  matType: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uMatType: { value: matType },
      uSandLight: { value: new THREE.Color(palette.sandLight) },
      uSandShadow: { value: new THREE.Color(palette.sandShadow) },
      uRockLow: { value: new THREE.Color(palette.rockLow) },
      uRockHigh: { value: new THREE.Color(palette.rockHigh) },
      uCoralA: { value: new THREE.Color(palette.coralA) },
      uCoralB: { value: new THREE.Color(palette.coralB) },
    },
    vertexShader: /* glsl */ `
      uniform vec3 uCamFwd;
      #if ${matType === 0 ? 1 : 0}
        attribute float aSandMask;
      #endif
      #if ${matType !== 0 ? 1 : 0}
        attribute float aAo;
      #endif

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying float vSandMask;
      varying float vAo;
      varying float vSeed;

      void main() {
        vec4 localPos = vec4(position, 1.0);
        vec3 localN = normal;

        #ifdef USE_INSTANCING
          vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float distCam = distance(instOrigin, cameraPosition);
          float maxDist = ${matType >= 6 ? '76.0' : matType === 1 ? '115.0' : matType >= 4 ? '95.0' : '165.0'};
          if (distCam > maxDist || dot(instOrigin - cameraPosition, uCamFwd) < -12.0) {
            gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
            return;
          }
          float scFade = ${matType === 1 ? '1.0 - smoothstep(maxDist * 0.72, maxDist, distCam)' : '1.0 - smoothstep(maxDist * 0.78, maxDist, distCam)'};
          localPos.xyz *= scFade;
          vec4 wp = modelMatrix * instanceMatrix * localPos;
          mat3 instRot = mat3(instanceMatrix);
          vec3 wn = normalize(mat3(modelMatrix) * (instRot * localN));
          vSeed = fract(sin(instOrigin.x * 12.9898 + instOrigin.z * 78.233 + instOrigin.y * 37.7) * 43758.5453);
          vObjPos = position * length(instRot[0]) + vSeed * 19.0;
        #else
          vec4 wp = modelMatrix * localPos;
          vec3 wn = normalize(mat3(modelMatrix) * localN);
          vSeed = 0.37;
          vObjPos = position;
        #endif

        vWorldPos = wp.xyz;
        vWorldNormal = wn;
        vObjNormal = normalize(localN);

        #if ${matType === 0 ? 1 : 0}
          vSandMask = aSandMask;
          vAo = 1.0;
        #else
          vSandMask = 0.0;
          vAo = aAo;
        #endif

        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      uniform int uMatType;
      uniform vec3 uSandLight;
      uniform vec3 uSandShadow;
      uniform vec3 uRockLow;
      uniform vec3 uRockHigh;
      uniform vec3 uCoralA;
      uniform vec3 uCoralB;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying float vSandMask;
      varying float vAo;
      varying float vSeed;

      struct TriSample {
        float h;
        float macro;
        vec3 n;
      };

      TriSample triplanarDetail(vec3 p, vec3 n, float scale) {
        vec3 w = pow(max(abs(n), vec3(1e-4)), vec3(4.0));
        w /= max(w.x + w.y + w.z, 1e-4);
        vec4 x = texture2D(uDetailTex, p.zy * scale);
        vec4 y = texture2D(uDetailTex, p.xz * scale);
        vec4 z = texture2D(uDetailTex, p.xy * scale);
        TriSample o;
        o.h = x.b * w.x + y.b * w.y + z.b * w.z;
        o.macro = x.a * w.x + y.a * w.y + z.a * w.z;
        vec2 a = x.rg * 2.0 - 1.0;
        vec2 b = y.rg * 2.0 - 1.0;
        vec2 c = z.rg * 2.0 - 1.0;
        o.n = vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z;
        return o;
      }

      void main() {
        vec3 n0 = normalize(vWorldNormal);
        vec3 on = normalize(vObjNormal);
        float dist = length(vWorldPos - cameraPosition);

        TriSample A = triplanarDetail(vObjPos, on, 0.10);
        TriSample B = triplanarDetail(vObjPos, on, 0.43);
        TriSample C;
        if (dist < 26.0) {
          C = triplanarDetail(vObjPos, on, 1.9);
        } else {
          C.h = B.h;
          C.macro = B.macro;
          C.n = vec3(0.0);
        }
        float hgt = A.h * 0.5 + B.h * 0.35 + C.h * 0.15;

        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float skyOpen = tData.b;
        float z = tData.a * 0.42;

        vec3 alb = vec3(0.25);
        float gloss = 0.12;
        float bump = 1.55;
        float flu = 0.0;
        float vao = vAo;
        float strataGroove = 0.0;
        float rip = 0.0;

        if (uMatType <= 1) {
          float st = vWorldPos.y * 0.55 + A.h * 1.6 + B.macro * 4.8;
          float bed = hash1(floor(st));
          float sf = fract(st);

          vec3 rockBase = mix(vec3(0.10, 0.11, 0.12), vec3(0.30, 0.27, 0.23), sat(A.macro * 1.45 - 0.25));
          rockBase = mix(rockBase, uRockHigh * 0.62, 0.28);
          rockBase = mix(rockBase, mix(vec3(0.24, 0.18, 0.09), vec3(0.18, 0.20, 0.13), bed), smoothstep(0.42, 0.66, B.macro) * 0.68);
          rockBase *= mix(0.72, 1.15, bed) * (1.0 - 0.45 * smoothstep(0.12, 0.0, sf) * (1.0 - abs(n0.y)));

          float enc = smoothstep(0.42, 0.58, B.macro * 0.6 + B.h * 0.4) * smoothstep(0.26, 0.58, hgt);
          vec3 encTint = mix(vec3(0.46, 0.09, 0.14), vec3(0.56, 0.34, 0.08), smoothstep(0.42, 0.62, A.macro));
          encTint = mix(encTint, vec3(0.44, 0.14, 0.42), smoothstep(0.66, 0.85, B.macro));
          rockBase = mix(rockBase, encTint * (0.55 + 0.82 * B.h), enc * 0.82);
          float alg = smoothstep(-0.1, 0.6, n0.y) * smoothstep(0.30, 0.52, B.macro * 0.55 + A.macro * 0.45);
          rockBase = mix(rockBase, vec3(0.055, 0.18, 0.075), alg * 0.72);
          rockBase *= (0.28 + 1.24 * hgt);
          strataGroove = -smoothstep(0.14, 0.0, sf) * (1.0 - abs(n0.y)) * 1.25;

          if (uMatType == 0) {
            float flt = smoothstep(0.60, 0.88, n0.y);
            float sandBlend = sat(vSandMask * flt);
            vec3 sandTone = mix(uSandShadow, uSandLight, 0.55 + 0.45 * B.h) * 0.38;
            alb = mix(rockBase, sandTone * (0.64 + 0.58 * B.h), sandBlend);
            // Warm rose-coral and amber sand blush along reef edges
            float reefGlow = flt * sat(tData.g * 0.9 - 0.24 + (B.macro - 0.5) * 1.4) * smoothstep(0.28, 0.58, A.h);
            vec3 blush = mix(vec3(0.32, 0.05, 0.16), vec3(0.38, 0.22, 0.06), smoothstep(0.45, 0.75, A.macro));
            alb = mix(alb, blush * (0.5 + 0.85 * B.h), reefGlow * 0.76);
            flu = reefGlow * 0.34;
            rip = sandBlend * cos((vWorldPos.x * 0.8 + vWorldPos.z * 0.35) * 5.0 + A.macro * 8.5) * 0.65;
          } else {
            alb = rockBase;
          }
        } else if (uMatType == 2) {
          vec4 sk = texture2D(uDetailTex, vec2((vObjPos.x + vObjPos.z) * 0.33, vObjPos.y * 0.035));
          vec4 sk2 = texture2D(uDetailTex, vec2((vObjPos.x - vObjPos.z) * 1.1, vObjPos.y * 0.11));
          alb = mix(vec3(0.42, 0.47, 0.48), vec3(0.10, 0.13, 0.15), smoothstep(0.40, 0.62, sk.a * 0.6 + sk2.b * 0.5)) * (0.75 + 0.3 * B.h);
          gloss = 0.85;
          bump = 0.32;
        } else if (uMatType == 3) {
          vec4 wd = texture2D(uDetailTex, vec2(vObjPos.x * 0.06, (vObjPos.y + vObjPos.z) * 0.7));
          alb = mix(vec3(0.13, 0.085, 0.05), vec3(0.36, 0.25, 0.14), wd.b) * (0.62 + 0.48 * B.h);
          float plank = fract(atan(vObjPos.z, 2.0 - vObjPos.y) * 7.0);
          alb *= 0.36 + 0.64 * smoothstep(0.0, 0.12, min(plank, 1.0 - plank));
          alb = mix(alb, vec3(0.07, 0.21, 0.15), smoothstep(0.5, 0.7, A.macro) * 0.58);
          gloss = 0.2;
          bump = 0.7;
        } else if (uMatType == 4) {
          float hue = fract(vSeed * 7.31);
          alb = mix(vec3(0.76, 0.22, 0.09), vec3(0.84, 0.54, 0.10), fract(hue * 3.0));
          if (hue > 0.64) alb = vec3(0.62, 0.18, 0.56);
          if (hue > 0.84) alb = vec3(0.92, 0.70, 0.14);
          alb = mix(alb, uCoralB * 0.78, 0.22);
          alb *= (0.48 + 0.74 * B.h) * (0.7 + 0.3 * C.h);
          vao = vAo * vAo;
          gloss = 0.24;
          bump = 1.4;
          flu = 0.46;
        } else if (uMatType == 5) {
          float hue = fract(vSeed * 5.73);
          alb = mix(vec3(0.92, 0.10, 0.14), vec3(0.95, 0.24, 0.48), fract(hue * 4.0));
          if (hue > 0.52) alb = vec3(0.96, 0.46, 0.08);
          if (hue > 0.74) alb = vec3(0.94, 0.74, 0.12);
          if (hue > 0.88) alb = vec3(0.58, 0.22, 0.88);
          alb = mix(alb, mix(uCoralA, uCoralB, fract(hue * 2.0)), 0.28);
          alb *= (0.45 + 0.78 * B.h) * (0.50 + 0.85 * vAo * vAo);
          alb = mix(alb, vec3(1.0, 0.84, 0.62), smoothstep(0.82, 1.0, vAo) * 0.34);
          flu = 0.68;
          gloss = 0.28;
          bump = 1.48;
        } else if (uMatType == 6) {
          // Spiky Sea Urchins: rich violet-purple, ruby-crimson, saffron-amber & dark slate spines
          float hue = fract(vSeed * 7.13);
          vec3 bodyCol = vec3(0.32, 0.06, 0.52);
          vec3 tipCol = vec3(0.76, 0.28, 0.96);
          if (hue > 0.42 && hue <= 0.74) {
            bodyCol = vec3(0.68, 0.08, 0.16);
            tipCol = vec3(0.98, 0.46, 0.22);
          } else if (hue > 0.74 && hue <= 0.88) {
            bodyCol = vec3(0.76, 0.46, 0.06);
            tipCol = vec3(0.99, 0.86, 0.24);
          } else if (hue > 0.88) {
            bodyCol = vec3(0.08, 0.20, 0.28);
            tipCol = vec3(0.88, 0.90, 0.96);
          }
          float spineTip = smoothstep(0.38, 0.98, vAo);
          alb = mix(bodyCol, tipCol, spineTip);
          vao = 0.45 + 0.55 * vAo;
          flu = 0.28;
          gloss = 0.42;
          bump = 0.35;
        } else {
          // Seabed Fan Scallop Shells: pearlescent coral-pink, apricot-gold, cream ivory & lavender
          float hue = fract(vSeed * 9.37);
          vec3 baseCol = vec3(0.94, 0.88, 0.74);
          vec3 stripeCol = vec3(0.86, 0.34, 0.38);
          if (hue > 0.28 && hue <= 0.56) {
            baseCol = vec3(0.96, 0.52, 0.42);
            stripeCol = vec3(0.99, 0.84, 0.76);
          } else if (hue > 0.56 && hue <= 0.80) {
            baseCol = vec3(0.95, 0.64, 0.18);
            stripeCol = vec3(0.99, 0.92, 0.68);
          } else if (hue > 0.80) {
            baseCol = vec3(0.68, 0.46, 0.86);
            stripeCol = vec3(0.94, 0.86, 0.98);
          }
          float band = 0.5 + 0.5 * cos(length(vObjPos.xz) * 28.0 + B.h * 3.0);
          alb = mix(baseCol, stripeCol, band * 0.62) * (0.72 + 0.34 * vAo);
          flu = 0.16;
          gloss = 0.72;
          bump = 0.45;
        }

        vec3 detailPerturb = (A.n * 0.82 + B.n * 0.62 + C.n * 0.42 * smoothstep(55.0, 12.0, dist)) * bump;
        vec3 N = normalize(n0 + detailPerturb + vec3(0.78 * rip, strataGroove, 0.35 * rip));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        float shad = mix(0.32, 1.0, terrainShadow(vWorldPos + n0 * 0.35));
        vec3 E = sunEnergy(vWorldPos.y, z) * shad;
        vec3 ca = sampleCausticsRGB(vWorldPos, dist);
        float ndl = sat(dot(N, L));
        float rockOcc = smoothstep(0.14, 0.62, hgt);

        vec3 am = (ambientWater(vWorldPos, N, skyOpen, z) + sideWater(vWorldPos, N, skyOpen, z)) * vao * mix(0.45, 1.0, rockOcc);
        vec3 dl = E * ndl * (0.10 + mix(vec3(0.33), ca, smoothstep(0.1, 0.45, dot(n0, L))) * 2.4);
        vec3 color = alb * (dl + am) + alb * flu * (dot(dl + am, vec3(0.12, 0.45, 0.45)) + uNightMix * 0.11 * (0.55 + 0.45 * sin(uTime * 1.1 + vSeed * 25.0)));

        vec3 H = normalize(V + L);
        color += E * (0.28 + ca) * pow(max(sat(dot(N, H)), 1e-4), mix(10.0, 68.0, gloss)) * gloss * ndl * 1.5;
        color += ambientWater(vWorldPos, reflect(-V, N), skyOpen, z) * vao * (0.08 + gloss) * 0.55 * pow(max(1.0 - sat(dot(N, V)), 1e-4), 2.5);
        color += applyDiveTorch(vWorldPos, N, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createWaterSurfaceMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWaveOffset;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float t = uTime;
        // 4 non-orthogonal travelling ocean swells (zero cartesian checkerboard squares)
        float w1 = sin(dot(wp.xz, vec2(0.085, 0.038)) + t * 1.05) * 0.56;
        float w2 = sin(dot(wp.xz, vec2(-0.046, 0.098)) - t * 1.28 + 1.4) * 0.42;
        float w3 = sin(dot(wp.xz, vec2(0.034, -0.135)) + t * 1.62 + 2.7) * 0.24;
        float w4 = sin(dot(wp.xz, vec2(-0.155, -0.092)) - t * 1.95 + 0.6) * 0.14;
        float h = w1 + w2 + w3 + w4;
        wp.y += h;
        vWorldPos = wp.xyz;
        vWaveOffset = h;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}
      varying vec3 vWorldPos;
      varying float vWaveOffset;

      // Analytic domain-warped multi-directional fluid wave gradient (silky curves, zero square grid!)
      vec2 fluidWaveSlope(vec2 p, float t) {
        vec2 warp = vec2(
          sin(dot(p, vec2(0.09, 0.06)) + t * 0.52) + 0.5 * cos(dot(p, vec2(-0.07, 0.11)) - t * 0.41),
          cos(dot(p, vec2(0.08, -0.09)) - t * 0.47) + 0.5 * sin(dot(p, vec2(-0.11, -0.05)) + t * 0.39)
        );
        vec2 q = p + warp * 1.35;

        vec2 grad = vec2(0.0);
        // 6 golden-angle rotated wave trains from broad swells to fine capillary ripples
        vec2 d0 = vec2(0.924, 0.382);
        vec2 d1 = vec2(-0.423, 0.906);
        vec2 d2 = vec2(0.259, -0.966);
        vec2 d3 = vec2(-0.848, -0.530);
        vec2 d4 = vec2(0.669, 0.743);
        vec2 d5 = vec2(-0.755, 0.656);

        grad += d0 * cos(dot(q, d0) * 0.22 + t * 1.12) * 0.22;
        grad += d1 * cos(dot(q, d1) * 0.37 - t * 1.48 + 1.3) * 0.19;
        grad += d2 * cos(dot(q, d2) * 0.63 + t * 1.85 + 2.6) * 0.16;
        grad += d3 * cos(dot(q, d3) * 1.08 - t * 2.35 + 4.1) * 0.13;
        grad += d4 * cos(dot(q, d4) * 1.75 + t * 2.85 + 0.9) * 0.09;
        grad += d5 * cos(dot(q, d5) * 2.85 - t * 3.40 + 3.2) * 0.055;
        return grad;
      }

      void main() {
        vec3 v = vWorldPos - cameraPosition;
        float d = length(v);
        vec3 V = v / max(d, 1e-4);
        float fl = smoothstep(260.0, 48.0, d);
        float t = uTime;

        vec2 s = fluidWaveSlope(vWorldPos.xz, t) * fl;
        vec3 n = normalize(vec3(-s.x * 0.72, -1.0, -s.y * 0.72));
        float ci = sat(dot(V, -n));
        float k = 1.0 - 1.769 * (1.0 - ci * ci);
        float win = smoothstep(0.0, 0.22, k);
        vec3 rr = refract(V, n, 1.33);
        float sd = max(dot(rr, uSunDir), 0.0);
        float fr = pow(max(1.0 - sqrt(max(k, 0.0)), 1e-4), 5.0);

        float rippleShad = mix(1.0, cloudShadow(vWorldPos), 0.65);
        float waveSheen = clamp(1.0 + 1.65 * (s.x * 0.62 - s.y * 0.78), 0.42, 2.15);
        vec3 daySky = (
          vec3(0.30, 0.80, 1.02) * 1.24 * waveSheen * rippleShad +
          uSunCol * 0.90 * (pow(max(sd, 1e-4), 52.0) * 1.25 + pow(max(sd, 1e-4), 360.0) * 9.5)
        );
        vec3 nightSky = (
          vec3(0.075, 0.16, 0.30) * clamp(1.0 + 1.45 * (s.x * 0.62 - s.y * 0.78), 0.50, 1.85) +
          vec3(0.55, 0.76, 1.0) * (pow(max(sd, 1e-4), 38.0) * 0.80 + pow(max(sd, 1e-4), 260.0) * 3.8) +
          vec3(0.06, 0.24, 0.32) * smoothstep(0.28, 0.92, vWaveOffset + 0.5) * 0.20
        );
        vec3 sky = mix(daySky, nightSky, uNightMix) * (1.0 - fr);

        float z = sampleTerrainData(vWorldPos.xz).a * 0.4;
        vec3 R = reflect(V, n);
        vec3 refl = fogInScatter(vWorldPos, R, 280.0, z) * mix(1.12, 0.82, uNightMix);
        vec3 c = mix(refl, sky, win);
        c += applyDiveTorch(vWorldPos, n, vec3(0.18, 0.34, 0.45), V) * 0.45;

        gl_FragColor = vec4(applyOceanFogAndSonar(c, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createKelpAndFloraMaterial(
  palette: OceanPalette,
  shared: SharedOceanUniforms
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uKelpBase: { value: new THREE.Color(palette.kelpBase) },
      uKelpTip: { value: new THREE.Color(palette.kelpTip) },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCamFwd;

      attribute vec4 aCurve; // x: yaw, y: tilt, z: width, w: baseHeight
      attribute vec4 aProps; // x: type (0..7), y: seed1, z: seed2, w: archK

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec4 vMatProps; // x: sparkle, y: translucency, z: irid, w: glow
      varying vec2 vSeeds;

      vec2 swayOffset(vec2 xz, float h, float t) {
        float ph = dot(xz, vec2(0.031, 0.017));
        float amp = 0.024 * pow(max(h, 1e-4), 1.25);
        return amp * (
          vec2(sin(t * 0.5 + ph + h * 0.09), cos(t * 0.37 + ph * 1.3 + h * 0.07)) +
          0.35 * vec2(sin(t * 1.3 + ph * 3.0 + h * 0.3), cos(t * 1.1 + ph * 2.0 + h * 0.23))
        );
      }

      void main() {
        #ifdef USE_INSTANCING
          vec3 origin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float len = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        #else
          vec3 origin = vec3(0.0);
          float len = 1.0;
        #endif

        float ty = floor(aProps.x + 0.5);
        float maxRange = (ty > 4.5 && ty < 5.5 || ty > 6.5) ? 105.0 : 155.0;
        float cd = distance(origin, cameraPosition);
        if (cd > maxRange || dot(origin - cameraPosition, uCamFwd) < -10.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        float u = uv.x;
        float v = uv.y;
        float t = uTime;
        float s1 = aProps.y;
        float s2 = aProps.z;
        float baseH = aCurve.w;

        float cy = cos(aCurve.x);
        float sy = sin(aCurve.x);
        float ct = cos(aCurve.y);
        float st = sin(aCurve.y);

        vec3 d = vec3(st * cy, ct, st * sy);
        vec3 pe = vec3(ct * cy, -st, ct * sy);
        vec3 sd = vec3(-sy, 0.0, cy);

        vec3 col = vec3(0.11, 0.14, 0.025);
        vec4 pr = vec4(0.24, 0.90, 0.0, 0.0);
        vec2 shp = vec2(0.55, 0.34);
        float wav = 1.8;
        float fls = 1.0;

        if (ty < 0.5) {
          // Sunlit golden-emerald & bronze kelp blades
          col = mix(vec3(0.11, 0.15, 0.024), vec3(0.05, 0.12, 0.04), s1);
          col = mix(col, vec3(0.36, 0.24, 0.03), step(0.60, s2));
          col = mix(col, vec3(0.38, 0.14, 0.06), step(0.86, s1));
          pr = vec4(0.28, 0.92, 0.0, 0.0);
          shp = vec2(0.5, 0.32);
          wav = 1.9;
        } else if (ty < 1.5) {
          // Braided kelp stalks
          col = vec3(0.12, 0.11, 0.03);
          pr = vec4(0.0, 0.2, 0.0, 0.0);
          shp = vec2(0.05, 0.1);
          wav = 0.28;
          fls = 0.3;
        } else if (ty < 2.5) {
          // Colorful coral-rose, teal & sunny-gold ribbon seaweeds
          col = mix(vec3(0.06, 0.24, 0.18), vec3(0.46, 0.14, 0.22), smoothstep(0.35, 0.72, s1));
          col = mix(col, vec3(0.54, 0.38, 0.06), step(0.74, s2));
          pr = vec4(0.10, 1.0, 0.28, 0.0);
          shp = vec2(0.45, 0.35);
          wav = 2.2;
        } else if (ty < 3.5) {
          // Iridescent violet-gold-ruby kelp leaves
          col = mix(vec3(0.04, 0.08, 0.11), vec3(0.14, 0.05, 0.20), s1);
          col = mix(col, vec3(0.32, 0.10, 0.26), step(0.68, s2));
          pr = vec4(0.26, 0.88, 0.70, 0.04);
          shp = vec2(0.68, 0.55);
          wav = 2.4;
        } else if (ty < 4.5) {
          // Golden-amber & scarlet sea fan blades
          col = mix(vec3(0.42, 0.20, 0.02), vec3(0.64, 0.38, 0.05), s1);
          col = mix(col, vec3(0.66, 0.12, 0.14), step(0.66, s2));
          pr = vec4(0.22, 1.0, 0.14, 0.0);
          shp = vec2(0.5, 0.4);
          wav = 1.8;
        } else if (ty < 5.5) {
          // Glowing magenta, violet & ruby reef moss carpet
          col = mix(vec3(0.88, 0.07, 0.42), vec3(0.62, 0.12, 0.86), step(0.62, s1));
          col = mix(col, vec3(0.96, 0.24, 0.26), step(0.76, s2));
          pr = vec4(0.26, 0.85, 0.0, 0.34);
          shp = vec2(0.6, 0.58);
          fls = 2.0;
        } else if (ty < 6.5) {
          // Hanging crimson & coral-orange cliff kelp
          col = mix(vec3(0.86, 0.15, 0.14), vec3(0.96, 0.42, 0.24), s1);
          pr = vec4(0.10, 1.0, 0.0, 0.14);
          shp = vec2(0.4, 0.3);
          wav = 2.0;
        } else {
          // Lush emerald, golden-chartreuse & rose seagrass meadows
          col = mix(vec3(0.08, 0.42, 0.26), vec3(0.42, 0.48, 0.08), s1);
          col = mix(col, vec3(0.48, 0.16, 0.26), step(0.82, s2));
          pr = vec4(0.14, 0.92, 0.24, 0.06);
          shp = vec2(0.6, 0.5);
        }

        pr.x = step(fract(sin(s1 * 91.7 + s2 * 37.1 + aCurve.x) * 43758.5), pr.x);

        float k = (aProps.w - 0.3) * 2.0 + sin(t * (0.8 + s1) * fls + s2 * 40.0 + baseH * 0.25) * 0.10 * fls;
        float wph = v * (3.0 + 5.0 * s2) + s1 * 30.0 + t * 1.1;
        float wv = sin(wph) * 0.12 * wav;
        float kq = k * 1.7;
        float ka = abs(kq) < 0.06 ? 0.06 : kq;
        float sK = sin(ka * v);
        float cK = cos(ka * v);
        vec3 c = origin + len * (d * (sK / ka) + pe * ((1.0 - cK) / ka + wv * v));
        float sl = sK + wv + cos(wph) * 0.10 * wav * v * (3.0 + 5.0 * s2);
        vec3 N = normalize(pe * cK - d * sl);
        vec3 T0 = normalize(d * cK + pe * sl);

        float tw = (s1 - 0.5) * 2.4 * v + sin(t * 0.9 + s2 * 20.0) * 0.25 * v;
        vec3 S = sd * cos(tw) + N * sin(tw);
        vec3 N2 = N * cos(tw) - sd * sin(tw);

        float shape = pow(max(sin(3.14159 * pow(max(v, 1e-4), shp.x)), 1e-4), shp.y);
        float nearK = 1.0 - smoothstep(26.0, 42.0, cd);
        float farK = (1.0 - smoothstep(maxRange * 0.8, maxRange, cd)) * smoothstep(0.55, 2.0, distance(c, cameraPosition));

        float ruff = sin(v * 10.0 + s2 * 30.0 + t * 0.6) * aCurve.z * 0.36 * u * sin(3.14159 * clamp(v, 0.0, 1.0)) * nearK;
        vec3 wp = c + S * (u * farK * aCurve.z * 0.5 * shape) + N2 * ruff;
        vec2 sw = swayOffset(origin.xz, baseH + (wp.y - origin.y), t);
        wp.x += sw.x;
        wp.z += sw.y;

        vWorldPos = wp;
        vNormal = normalize(N2 + S * u * 0.55 - T0 * cos(v * 10.0 + s2 * 30.0 + t * 0.6) * u * 0.65 * nearK);
        vUv = vec2(u, v);
        vColor = col;
        vMatProps = pr;
        vSeeds = vec2(s1, s2);

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      uniform vec3 uKelpBase;
      uniform vec3 uKelpTip;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec4 vMatProps;
      varying vec2 vSeeds;

      vec3 bladeSparkPal(float h) {
        if (h < 0.3) return vec3(1.0, 0.65, 0.10);
        if (h < 0.6) return vec3(0.16, 1.0, 0.25);
        if (h < 0.82) return vec3(0.22, 0.86, 1.0);
        return vec3(1.0, 0.32, 0.82);
      }

      void main() {
        float dist = length(vWorldPos - cameraPosition);
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        vec3 ca = sampleCausticsRGB(vWorldPos, dist);
        vec4 lt = texture2D(uDetailTex, vec2(vUv.x * 0.14 + vSeeds.x * 3.7, vUv.y * 0.8 + vSeeds.y * 5.3));

        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float skyOpen = tData.b;
        float z = tData.a * 0.42;

        vec3 alb = vColor * (0.72 + 0.28 * smoothstep(0.0, 0.25, abs(vUv.x))) * mix(0.5, 1.12, vUv.y);
        alb *= (0.58 + 0.42 * smoothstep(0.0, 0.13, abs(vUv.x))) * (0.52 + 0.98 * lt.b) * (0.65 + 0.68 * lt.a);

        float ndv = sat(dot(n, V));
        vec3 ir = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + ndv * 1.1 + vSeeds.x * 0.22 + vUv.y * 0.5 + 0.55));
        alb = mix(alb, alb * 0.5 + ir * vec3(0.18, 0.15, 0.36), vMatProps.z * (1.0 - ndv) * 0.82);

        float shad = mix(0.45, 1.0, terrainShadow(vWorldPos + L * 0.3));
        vec3 E = sunEnergy(vWorldPos.y, z) * shad;
        float ndl = dot(n, L);

        float tr = (max(-ndl, 0.0) * 0.85 + 0.15) * vMatProps.y;
        vec3 trc = alb * mix(vec3(1.0), vec3(1.5, 1.4, 0.76), sat(vMatProps.y) * (1.0 - vMatProps.z));
        vec3 am = (ambientWater(vWorldPos, n, skyOpen, z) + ambientWater(vWorldPos, -n, skyOpen, z) * vMatProps.y * 0.55 * vec3(1.1, 1.15, 0.7) + sideWater(vWorldPos, n, skyOpen, z) * 0.6) * mix(0.5, 1.0, vUv.y);

        vec3 color = E * (0.06 + ca * 1.5) * (alb * max(ndl, 0.0) + trc * tr) + alb * am;
        vec3 H = normalize(V + L);
        color += E * pow(max(sat(dot(n, H)), 1e-4), 38.0) * (0.45 + ir * vMatProps.z * 2.0);
        color += am * ir * vMatProps.z * pow(max(1.0 - ndv, 1e-4), 3.0) * 1.45;
        color += E * trc * vMatProps.y * pow(max(sat(dot(-V, L)), 1e-4), 3.0) * 1.2;
        color += alb * vMatProps.w * (0.5 + 2.8 * dot(am + E * 0.3, vec3(0.1, 0.5, 0.5)));

        // Soft ambient bioluminescent glow from kelp fronds + sparse gentle pearl nodes (minimal glitter)
        float tw = pow(max(0.5 + 0.5 * sin(uTime * (0.4 + vSeeds.y * 0.9) + vSeeds.x * 70.0), 1e-4), 3.0);
        float spMask = smoothstep(0.18, 0.0, abs(vUv.y - (0.35 + 0.45 * vSeeds.y))) * (1.0 - vUv.x * vUv.x);
        vec3 spCol = bladeSparkPal(hash1(vSeeds.x * 13.7 + vSeeds.y * 71.3));

        float pearlGridY = fract(vUv.y * 3.6 + vSeeds.x * 3.1) - 0.5;
        float pearlEdgeX = abs(abs(vUv.x) - (0.34 + 0.12 * sin(vUv.y * 10.0 + vSeeds.y * 8.0)));
        float pearlDist = length(vec2(pearlEdgeX * 2.5, pearlGridY * 1.1));
        float bladeZone = smoothstep(0.18, 0.30, vUv.y) * smoothstep(0.95, 0.82, vUv.y);
        float pearlMask = smoothstep(0.28, 0.06, pearlDist) * bladeZone * step(0.70, fract(vSeeds.x * 4.3 + floor(vUv.y * 3.6) * 0.29));
        vec3 pearlHue = mix(
          vec3(0.22, 0.82, 0.88),
          mix(vec3(0.32, 0.86, 0.58), vec3(0.68, 0.42, 0.78), fract(vSeeds.y * 5.1)),
          fract(vSeeds.x * 3.1)
        );
        float pearlPulse = 0.76 + 0.24 * sin(uTime * 1.3 + vUv.y * 6.0 + vSeeds.x * 20.0);
        float kelpAmbGlow = 0.04 + 0.15 * uNightMix + (1.0 - skyOpen) * 0.045;

        color += alb * vMatProps.x * kelpAmbGlow * mix(0.45, 1.0, vUv.y);
        color += pearlHue * pearlMask * pearlPulse * (0.12 + 0.26 * uNightMix);
        color += spCol * vMatProps.x * (0.04 + tw * 0.28) * spMask * (0.18 + 0.22 * uNightMix);
        color += alb * vMatProps.w * (0.12 + uNightMix * 0.14);
        color += applyDiveTorch(vWorldPos, n, alb + pearlHue * pearlMask * 0.4, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createSporeGlintMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightMix;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec3 uCamFwd;

      attribute vec4 aOrigin; // xyz: pos, w: baseHeight
      attribute vec4 aMeta;   // x: seed, y: hue, z: size, w: unused

      varying vec2 vUv;
      varying vec3 vColor;

      vec3 sporePal(float h) {
        if (h < 0.3) return vec3(0.82, 0.56, 0.18);
        if (h < 0.6) return vec3(0.18, 0.85, 0.46);
        if (h < 0.82) return vec3(0.24, 0.78, 0.92);
        return vec3(0.84, 0.38, 0.74);
      }

      void main() {
        float t = uTime;
        float ph = dot(aOrigin.xz, vec2(0.031, 0.017));
        float h = max(aOrigin.w, 0.0);
        vec2 sw = 0.024 * pow(max(h, 1e-4), 1.25) * vec2(sin(t * 0.5 + ph + h * 0.09), cos(t * 0.37 + ph * 1.3 + h * 0.07));
        vec3 p = aOrigin.xyz + vec3(sw.x, 0.0, sw.y) + 0.12 * vec3(sin(t * 0.7 + aMeta.x * 50.0), sin(t * 0.9 + aMeta.x * 70.0), cos(t * 0.8 + aMeta.x * 90.0));

        float d = length(p - cameraPosition);
        if (d > 85.0 || dot(p - cameraPosition, uCamFwd) < -2.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        float tw = pow(max(0.5 + 0.5 * sin(t * (0.35 + 0.55 * fract(sin(aMeta.x * 127.1) * 43758.5)) + aMeta.x * 100.0), 1e-4), 3.0);
        float nightScale = mix(0.85, 1.05, uNightMix);
        float sz = min(max(aMeta.z * nightScale, d * 0.0020), d * 0.0038);
        vec3 wp = p + (uCamRight * position.x + uCamUp * position.y) * sz;

        float e = aMeta.z / max(sz, 1e-4);
        vUv = position.xy;
        float bioBoost = mix(0.50, 1.05, uNightMix);
        vColor = sporePal(aMeta.y) * (0.28 + tw * 0.45) * e * e * exp(-0.028 * d) * smoothstep(0.5, 1.8, d) * 3.2 * bioBoost;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float r = dot(vUv, vUv);
        if (r > 1.0) discard;
        gl_FragColor = vec4(min(vColor * exp(-r * 6.5) * (1.0 - smoothstep(0.68, 1.0, r)), vec3(8.0)), 1.0);
      }
    `,
  });
}

export function createBubbleMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec3 uCamFwd;

      attribute vec4 aVentPos;  // xyz: anchor, w: radius
      attribute vec4 aVentMeta; // x: phase, y: riseSpeed, z: riseHeight, w: wobble

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vSize;

      void main() {
        float t = uTime;
        float life = fract(t * aVentMeta.y / max(aVentMeta.z, 1.0) + aVentMeta.x);
        float h = life * aVentMeta.z;
        vec3 p = aVentPos.xyz + vec3(0.0, h, 0.0);
        float wob = aVentMeta.w * (0.3 + h * 0.035);
        p.x += sin(t * 1.7 + aVentMeta.x * 50.0 + h * 0.6) * wob + sin(h * 0.13 + aVentMeta.x * 9.0) * aVentMeta.w * 2.0;
        p.z += cos(t * 1.3 + aVentMeta.x * 33.0 + h * 0.5) * wob + cos(h * 0.11 + aVentMeta.x * 7.0) * aVentMeta.w * 2.0;

        if (distance(p, cameraPosition) > 135.0 || dot(p - cameraPosition, uCamFwd) < -2.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        float sz = aVentPos.w * (0.55 + 0.7 * life) * smoothstep(0.0, 0.03, life) * smoothstep(0.0, -1.2, p.y);
        vec3 wp = p + (uCamRight * position.x + uCamUp * position.y) * sz;

        vUv = position.xy;
        vWorldPos = p;
        vPhase = aVentMeta.x;
        vSize = sz;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vSize;

      void main() {
        float an = atan(vUv.y, vUv.x + 1e-4);
        float big = smoothstep(0.04, 0.22, vSize);
        float r = length(vUv) / (0.9 + big * 0.05 * sin(an * 3.0 + uTime * 5.0 + vPhase * 40.0) + big * 0.02 * sin(an * 5.0 - uTime * 7.0));
        if (r > 1.0) discard;

        float rim = smoothstep(0.55, 0.98, r);
        float hl = smoothstep(0.34, 0.0, length(vUv - vec2(-0.36, 0.42))) + 0.5 * smoothstep(0.2, 0.0, length(vUv - vec2(0.4, -0.42)));
        vec3 hi = fogInScatter(vWorldPos, vec3(0.0, 1.0, 0.0), 80.0, 0.0) * 1.5;
        vec3 lo = fogInScatter(vWorldPos, vec3(0.0, -1.0, 0.0), 80.0, 0.0);
        vec3 E = sunEnergy(vWorldPos.y, 0.0);

        vec3 c = mix(lo, hi, smoothstep(-0.5, 0.8, vUv.y + rim * 0.4)) * (0.5 + 1.2 * rim) + E * hl * 1.7;
        float al = sat(0.08 + rim * rim * rim * 0.88 + hl);
        vec3 v = vWorldPos - cameraPosition;
        float d = length(v);
        float T = exp(-uSigma.g * d) * smoothstep(1.0, 2.8, d);
        c = c * T + fogInScatter(cameraPosition, v / max(d, 1e-4), d, 0.0) * (1.0 - T);
        gl_FragColor = vec4(min(c, vec3(8.0)), al * mix(0.35, 1.0, T));
      }
    `,
  });
}

export function createMantaMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    vertexShader: /* glsl */ `
      uniform float uTime;

      attribute float aSpan;
      attribute vec4 aOrbit;
      attribute vec4 aParam;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float t = uTime;
        float R = aOrbit.w;
        float sz = aParam.z;
        float ta = t * aParam.y + aParam.x;

        vec3 P = aOrbit.xyz + vec3(R * cos(ta), 2.4 * sin(2.0 * ta + aParam.w), R * 0.72 * sin(ta));
        vec3 T = normalize(vec3(-R * sin(ta), 4.8 * cos(2.0 * ta + aParam.w), R * 0.72 * cos(ta))) * sign(aParam.y);
        vec3 S = normalize(cross(vec3(0.0, 1.0, 0.0), T));
        vec3 Up = cross(T, S);

        float bank = -0.26 * sign(aParam.y);
        vec3 S2 = S * cos(bank) + Up * sin(bank);
        Up = Up * cos(bank) - S * sin(bank);
        S = S2;

        float u = aSpan;
        float au = abs(u);
        float fp = t * 1.35 + aParam.w * 5.0 - au * 1.25;
        float amp = 0.36 * pow(max(au, 1e-4), 1.55);

        vec3 l = position;
        l.y += amp * sin(fp) - 0.1 * sin(t * 1.35 + aParam.w * 5.0);
        float tail = smoothstep(-0.5, -1.9, l.z) * step(au, 0.002);
        l.x += tail * sin(t * 0.85 + l.z * 2.0) * 0.12;

        float sl = (0.56 * pow(max(au, 0.001), 0.6) * sin(fp) - 0.45 * pow(max(au, 1e-4), 1.55) * cos(fp)) * sign(u);
        vec3 ln = normalize(vec3(normal.x - sl * normal.y, normal.y + sl * normal.x, normal.z));

        vec3 wp = P + (S * l.x + Up * l.y + T * l.z) * sz;
        vWorldPos = wp;
        vWorldNormal = normalize(S * ln.x + Up * ln.y + T * ln.z);
        vObjPos = position;
        vSeed = aParam.w;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float dist = length(vWorldPos - cameraPosition);
        vec3 ca = sampleCausticsRGB(vWorldPos, dist);
        vec4 tx = texture2D(uDetailTex, vObjPos.xz * 0.9 + vSeed);
        vec3 n = normalize(vWorldNormal + vec3(tx.r - 0.5, 0.0, tx.g - 0.5) * 0.45);
        vec3 L = uSunDir;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float z = sampleTerrainData(vWorldPos.xz).a * 0.4;

        float top = smoothstep(-0.2, 0.25, normalize(vWorldNormal).y);
        float au = abs(vObjPos.x);
        float gill = smoothstep(0.25, 0.0, abs(au - 0.13) * 8.0) *
          smoothstep(0.04, 0.12, vObjPos.z) *
          smoothstep(0.34, 0.26, vObjPos.z) *
          smoothstep(0.2, 0.8, sin(vObjPos.z * 110.0));

        vec3 belly = vec3(0.22, 0.28, 0.34) * (0.65 + 0.55 * tx.b) * (1.0 - 0.68 * gill);
        belly = mix(belly, vec3(0.06, 0.09, 0.13), sat(smoothstep(0.45, 0.9, au + tx.a * 0.35) + smoothstep(-0.1, -0.4, vObjPos.z + tx.b * 0.2) * 0.7));
        vec3 back = vec3(0.05, 0.08, 0.12) + vec3(0.11, 0.17, 0.22) * smoothstep(0.5, 0.75, tx.a);
        back = mix(back, vec3(0.38, 0.48, 0.54), smoothstep(0.25, 0.0, abs(au - 0.26) * 3.5 + abs(vObjPos.z - 0.12) * 5.0) * 0.8);
        vec3 alb = mix(belly, back, top);

        vec3 E = sunEnergy(vWorldPos.y, z) * mix(0.55, 1.0, terrainShadow(vWorldPos + n * 0.4));
        float ndv = sat(dot(n, V));
        vec3 ir = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + ndv * 1.1 + tx.a * 1.5 + 0.55));
        vec3 fillN = vec3(n.x, abs(n.y) * 0.55 + 0.25, n.z);

        vec3 color = alb * (E * sat(dot(n, L)) * (0.3 + ca) + ambientWater(vWorldPos, fillN, 1.0, z) * 1.1 + sideWater(vWorldPos, n, 1.0, z) * 0.8);
        color += ir * vec3(0.35, 0.16, 0.6) * (0.07 + 0.22 * tx.b) * (0.4 + E.g * 0.2 * ca.g) * (1.0 - top * 0.3);
        color += E * pow(max(sat(dot(n, normalize(V + L))), 1e-4), 30.0) * 0.5 * (0.3 + ca);
        color += applyDiveTorch(vWorldPos, n, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createDolphinMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;

      attribute float aFlex;
      attribute vec4 aOrbit;
      attribute vec4 aParam;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float t = uTime;
        float R = aOrbit.w;
        float sz = aParam.z;
        float ta = t * aParam.y + aParam.x;

        // Playful porpoising dive trajectory along canyon corridor
        vec3 P = aOrbit.xyz + vec3(R * cos(ta), 3.4 * sin(2.0 * ta + aParam.w), R * 0.68 * sin(ta));
        vec3 T = normalize(vec3(-R * sin(ta), 6.8 * cos(2.0 * ta + aParam.w), R * 0.68 * cos(ta))) * sign(aParam.y);
        vec3 S = normalize(cross(vec3(0.0, 1.0, 0.0), T));
        vec3 Up = cross(T, S);

        float bank = -0.34 * sign(aParam.y);
        vec3 S2 = S * cos(bank) + Up * sin(bank);
        Up = Up * cos(bank) - S * sin(bank);
        S = S2;

        // Dorsoventral vertical tailbeat undulation along flexible posterior body
        float fl = clamp(aFlex, 0.0, 1.15);
        float fp = t * 4.8 + aParam.w * 7.0 - fl * 3.4;
        float amp = 0.24 * pow(max(fl, 1e-4), 1.45);
        float dy = amp * sin(fp);
        float dDyDz = -0.24 * 3.4 * pow(max(fl, 1e-4), 1.45) * cos(fp);

        vec3 l = position;
        l.y += dy;
        vec3 ln = normalize(vec3(normal.x, normal.y, normal.z - dDyDz * normal.y * 0.45));

        vec3 wp = P + (S * l.x + Up * l.y + T * l.z) * sz;
        vWorldPos = wp;
        vWorldNormal = normalize(S * ln.x + Up * ln.y + T * ln.z);
        vObjPos = position;
        vSeed = aParam.w;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float dist = length(vWorldPos - cameraPosition);
        vec3 ca = sampleCausticsRGB(vWorldPos, dist);
        vec3 n = normalize(vWorldNormal);
        if (!gl_FrontFacing) n = -n;

        vec3 L = uSunDir;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float z = tData.a * 0.4;
        float skyOpen = tData.b;

        // Realistic oceanic bottlenose/spinner dolphin countershading
        float flankSplit = smoothstep(-0.08 + 0.05 * sin(vObjPos.z * 3.0), 0.10, vObjPos.y);
        vec3 bellyCol = vec3(0.58, 0.68, 0.76);
        vec3 dorsalCol = vec3(0.08, 0.16, 0.28);
        vec3 capeStripe = vec3(0.24, 0.38, 0.52);
        vec3 alb = mix(bellyCol, dorsalCol, flankSplit);
        alb = mix(alb, capeStripe, smoothstep(0.18, 0.0, abs(vObjPos.y - 0.02)) * 0.65);

        vec3 E = sunEnergy(vWorldPos.y, z) * mix(0.45, 1.0, terrainShadow(vWorldPos + n * 0.4));
        float ndl = sat(dot(n, L));
        vec3 color = alb * (E * ndl * (0.28 + ca * 1.4) + ambientWater(vWorldPos, n, skyOpen, z) * 1.25 + sideWater(vWorldPos, n, skyOpen, z) * 0.7);
        color += E * pow(max(sat(dot(n, normalize(V + L))), 1e-4), 48.0) * 1.2 * (0.3 + ca);
        color += applyDiveTorch(vWorldPos, n, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createFishMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;

      attribute vec4 aOrbit;
      attribute vec4 aParam;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float s = aParam.x;
        vec3 h = vec3(
          fract(sin(s * 127.1) * 43758.5),
          fract(sin((s + 0.37) * 127.1) * 43758.5),
          fract(sin((s + 0.71) * 127.1) * 43758.5)
        );
        float R = aOrbit.w;
        float t = uTime;
        float ta = t * aParam.y + aParam.w * 6.3 + (h.x - 0.5) * (24.0 / max(R, 4.0));
        float ph = aParam.w * 17.0;

        vec3 P = aOrbit.xyz + vec3(R * cos(ta), 2.2 * sin(3.0 * ta + ph), R * 0.62 * sin(ta));
        vec3 T = normalize(vec3(-R * sin(ta), 6.6 * cos(3.0 * ta + ph), R * 0.62 * cos(ta))) * sign(aParam.y);
        vec3 S = normalize(cross(vec3(0.0, 1.0, 0.0), T));
        vec3 Up = cross(T, S);

        vec3 off = S * ((h.y - 0.5) * 5.8 + sin(t * 0.6 + s * 40.0) * 0.55) +
                   Up * ((h.z - 0.5) * 3.4 + cos(t * 0.5 + s * 31.0) * 0.45);

        // Scatter smoothly away from diver so fish dart around mask instead of passing through camera
        vec3 centerPos = P + off;
        vec3 fromPlayer = centerPos - uPlayerPos;
        float distP = length(fromPlayer);
        if (distP < 6.0) {
          vec3 pushDir = distP > 0.05 ? fromPlayer / distP : S;
          float avoid = (1.0 - smoothstep(1.2, 6.0, distP)) * 4.6;
          centerPos += pushDir * avoid;
        }

        vec3 l = position * aParam.z * (0.75 + 0.5 * h.z);
        l.z += sin(t * 9.5 + s * 50.0 + l.x * 5.0) * 0.22 * (0.25 * aParam.z - l.x);

        vec3 wp = centerPos + T * l.x + Up * l.y + S * l.z;
        vWorldPos = wp;
        vWorldNormal = normalize(T * normal.x + Up * normal.y + S * normal.z);
        vObjPos = position;
        vSeed = s;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        vec3 n = normalize(vWorldNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 L = uSunDir;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float z = tData.a * 0.4;
        float skyOpen = tData.b;

        vec3 alb;
        float species = fract(vSeed * 1.13);
        float backGrad = smoothstep(-0.05, 0.2, vObjPos.y);
        if (species < 0.28) {
          // Regular Ocean Mackerel / Sardine: bright silver flank & steel-blue dorsal back
          alb = mix(vec3(0.70, 0.78, 0.84), vec3(0.14, 0.28, 0.42), backGrad);
        } else if (species < 0.52) {
          // Regular Reef Snapper / Chromis: natural silvery olive & soft sand countershading
          alb = mix(vec3(0.66, 0.70, 0.64), vec3(0.22, 0.32, 0.24), backGrad);
        } else if (species < 0.70) {
          // Regular Coastal Damselfish: pearl-silver belly & slate-teal dorsal hue
          alb = mix(vec3(0.76, 0.83, 0.86), vec3(0.15, 0.38, 0.48), backGrad);
        } else if (species < 0.80) {
          // Accent Sunflower Yellow Tang
          alb = mix(vec3(0.96, 0.84, 0.14), vec3(0.90, 0.62, 0.05), backGrad);
        } else if (species < 0.89) {
          // Accent Flame Vermilion Anthias
          alb = mix(vec3(0.95, 0.34, 0.12), vec3(0.88, 0.12, 0.14), backGrad);
          alb = mix(alb, vec3(0.96, 0.64, 0.16), smoothstep(0.08, -0.22, vObjPos.x));
        } else if (species < 0.95) {
          // Accent Striped Coral Clownfish
          float stripe = smoothstep(0.32, 0.58, cos(vObjPos.x * 16.0));
          alb = mix(vec3(0.95, 0.38, 0.08), vec3(0.94, 0.94, 0.92), stripe * 0.85);
        } else {
          // Accent Cobalt Blue & Yellow Tail Tang
          alb = mix(vec3(0.16, 0.46, 0.92), vec3(0.10, 0.24, 0.64), backGrad);
          alb = mix(alb, vec3(0.96, 0.82, 0.12), smoothstep(0.04, -0.20, vObjPos.x));
        }

        vec3 E = sunEnergy(vWorldPos.y, z) * mix(0.45, 1.0, terrainShadow(vWorldPos));
        float camDist = length(vWorldPos - cameraPosition);
        vec3 color = alb * (E * (0.28 + 0.72 * sat(dot(n, L))) + ambientWater(vWorldPos, n, skyOpen, z) * 1.25);
        color += alb * 0.16 * (1.0 - smoothstep(4.0, 26.0, camDist));
        color += E * pow(max(sat(dot(n, normalize(V + L))), 1e-4), 24.0) * 1.5;

        // Subtle nocturnal bioluminescence on ~22% of deep reef fish
        float fishBioType = fract(vSeed * 4.71);
        float pulse = 0.70 + 0.30 * sin(uTime * (1.8 + fract(vSeed * 8.3) * 1.6) + vSeed * 44.0);
        float photophores = smoothstep(0.050, 0.014, abs(vObjPos.y + 0.008)) *
          pow(max(sin(vObjPos.x * 46.0), 0.0), 5.0) *
          smoothstep(0.13, 0.05, abs(vObjPos.x + 0.01));
        float finRim = smoothstep(0.02, -0.20, vObjPos.x) * smoothstep(0.03, 0.13, abs(vObjPos.y));
        vec3 bioCol = mix(vec3(0.20, 0.88, 0.94), vec3(0.45, 0.92, 0.62), step(0.88, fishBioType));
        float bioLevel = mix(0.08, 0.62, uNightMix) + (1.0 - skyOpen) * 0.18;
        float hasBio = step(0.78, fishBioType);
        color += bioCol * (photophores * 0.85 + finRim * 0.32) * pulse * bioLevel * hasBio * (1.0 - smoothstep(16.0, 52.0, camDist));
        color += applyDiveTorch(vWorldPos, n, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createShrimpMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPlayerPos;

      attribute vec4 aOrbit; // xyz: swarm anchor, w: swarm radius
      attribute vec4 aParam; // x: seed, y: speed, z: scale, w: phase

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        float s = aParam.x;
        vec3 h = vec3(
          fract(sin(s * 127.1) * 43758.5),
          fract(sin((s + 0.37) * 127.1) * 43758.5),
          fract(sin((s + 0.71) * 127.1) * 43758.5)
        );
        float t = uTime;
        float R = aOrbit.w;
        float ta = t * aParam.y + aParam.w * 6.3 + (h.x - 0.5) * 3.8;
        float ph = aParam.w * 11.0;

        vec3 P = aOrbit.xyz + vec3(
          R * cos(ta),
          0.95 * sin(2.0 * ta + ph) + 0.45 * sin(t * 2.1 + s * 35.0),
          R * 0.75 * sin(ta)
        );
        vec3 T = normalize(vec3(-R * sin(ta), 1.9 * cos(2.0 * ta + ph), R * 0.75 * cos(ta))) * sign(aParam.y);
        vec3 S = normalize(cross(vec3(0.0, 1.0, 0.0), T));
        vec3 Up = cross(T, S);

        vec3 off = S * ((h.y - 0.5) * 2.4 + sin(t * 1.4 + s * 42.0) * 0.28) +
                   Up * ((h.z - 0.5) * 1.4 + cos(t * 1.2 + s * 31.0) * 0.22);
        vec3 centerPos = P + off;

        vec3 fromPlayer = centerPos - uPlayerPos;
        float distP = length(fromPlayer);
        if (distP < 3.6) {
          vec3 pushDir = distP > 0.05 ? fromPlayer / distP : S;
          centerPos += pushDir * (1.0 - smoothstep(0.8, 3.6, distP)) * 2.5;
        }

        vec3 l = position * aParam.z;
        float tailBend = smoothstep(0.04, -0.22, position.x);
        l.y += sin(t * 15.0 + s * 58.0 + position.x * 9.0) * 0.042 * tailBend * aParam.z;

        vec3 wp = centerPos + T * l.x + Up * l.y + S * l.z;
        vWorldPos = wp;
        vWorldNormal = normalize(T * normal.x + Up * normal.y + S * normal.z);
        vObjPos = position;
        vSeed = s;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying float vSeed;

      void main() {
        vec3 n = normalize(vWorldNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float z = tData.a * 0.4;
        float skyOpen = tData.b;
        float camDist = length(vWorldPos - cameraPosition);

        float hue = fract(vSeed * 6.73);
        vec3 baseTint = mix(vec3(0.98, 0.42, 0.32), vec3(0.96, 0.68, 0.24), hue);
        vec3 bioCol = vec3(0.20, 0.95, 1.0);
        if (hue > 0.36 && hue <= 0.70) {
          bioCol = vec3(0.98, 0.36, 0.88);
        } else if (hue > 0.70) {
          bioCol = vec3(0.42, 1.0, 0.62);
        }

        float segs = 0.45 + 0.55 * pow(max(sin(vObjPos.x * 34.0), 0.0), 2.5);
        float coreMask = smoothstep(0.32, -0.18, vObjPos.x);
        float pulse = 0.65 + 0.35 * sin(uTime * (3.2 + hue * 2.4) + vSeed * 52.0);

        vec3 E = sunEnergy(vWorldPos.y, z) * mix(0.45, 1.0, terrainShadow(vWorldPos));
        vec3 color = baseTint * (E * 0.6 + ambientWater(vWorldPos, n, skyOpen, z) * 1.15);
        float bioLevel = mix(0.24, 0.95, uNightMix) + (1.0 - skyOpen) * 0.25;
        color += bioCol * segs * coreMask * pulse * bioLevel * 0.58 * (1.0 - smoothstep(20.0, 56.0, camDist));
        color += bioCol * pow(max(1.0 - abs(dot(n, V)), 1e-4), 2.4) * 0.22 * bioLevel;
        color += applyDiveTorch(vWorldPos, n, baseTint, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, z), 1.0);
      }
    `,
  });
}

export function createMarineSnowMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;

      attribute vec4 aSeed;

      varying vec2 vUv;
      varying float vFade;
      varying float vTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        float t = uTime;
        float box = 44.0;
        vec3 p = aSeed.xyz * box + vec3(t * 0.22, t * 0.05, t * 0.13) +
          0.5 * vec3(sin(t * 0.3 + aSeed.x * 60.0), sin(t * 0.23 + aSeed.y * 50.0), cos(t * 0.27 + aSeed.z * 70.0));
        p = cameraPosition + (fract((p - cameraPosition) / box + 0.5) - 0.5) * box;

        float d = length(p - cameraPosition);
        float sz = 0.014 + 0.045 * aSeed.w * aSeed.w * aSeed.w;
        float quadSz = max(sz, d * 0.0011);
        vec3 wp = p + (uCamRight * position.x + uCamUp * position.y) * quadSz;

        float fade = smoothstep(box * 0.5, box * 0.32, d) * smoothstep(0.6, 2.5, d) * min(1.0, sz / max(d * 0.0011, 1e-4)) * smoothstep(-0.2, -1.5, p.y);
        float tw = 0.6 + 0.4 * sin(t * (1.0 + aSeed.w * 2.0) + aSeed.x * 100.0);

        vUv = position.xy;
        vFade = fade * tw;
        vTint = aSeed.w;
        vWorldPos = p;
        vDist = d;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec2 vUv;
      varying float vFade;
      varying float vTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float m = smoothstep(1.0, 0.2, r);
        vec3 baseTint = mix(vec3(1.0), vec3(0.45, 0.98, 0.92), vTint);
        vec3 c = (sunEnergy(vWorldPos.y, 0.0) * 0.8 + ambientWater(vWorldPos, vec3(0.0, 1.0, 0.0), 1.0, 0.0) * 0.35) * baseTint;
        float bioPlankton = uNightMix * smoothstep(0.72, 0.99, vTint) * 0.15;
        c += vec3(0.18, 0.88, 0.92) * bioPlankton;
        vec3 outCol = c * m * m * vFade * exp(-uSigma.g * vDist);
        gl_FragColor = vec4(min(outCol, vec3(4.0)), 1.0);
      }
    `,
  });
}

export type OceanPostProcessor = {
  render: (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    shared: SharedOceanUniforms,
    sunStrength: number
  ) => void;
  setSize: (width: number, height: number) => void;
  dispose: () => void;
};

export function createOceanPostProcessor(renderer: THREE.WebGLRenderer): OceanPostProcessor {
  const mobile = isMobileViewport();
  const hasColorFloat =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const hasLinearFloat =
    renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_texture_half_float_linear');
  const bufType = !mobile && hasColorFloat && hasLinearFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const rayScale = mobile ? 0.34 : 0.42;

  let width = Math.max(1, Math.floor(window.innerWidth * renderer.getPixelRatio()));
  let height = Math.max(1, Math.floor(window.innerHeight * renderer.getPixelRatio()));
  let directFallback = false;
  let fboChecked = false;

  const depthTex = new THREE.DepthTexture(width, height);
  depthTex.type = THREE.UnsignedIntType;

  const sceneRT = new THREE.WebGLRenderTarget(width, height, {
    type: bufType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthTexture: depthTex,
  });

  const halfW = Math.max(1, Math.floor(width * rayScale));
  const halfH = Math.max(1, Math.floor(height * rayScale));
  const rayRT = new THREE.WebGLRenderTarget(halfW, halfH, {
    type: bufType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const blurRayRT = new THREE.WebGLRenderTarget(halfW, halfH, {
    type: bufType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });

  const bloomW = Math.max(1, Math.floor(width * 0.22));
  const bloomH = Math.max(1, Math.floor(height * 0.22));
  const bloomRT = new THREE.WebGLRenderTarget(bloomW, bloomH, {
    type: bufType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });

  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  // Volumetric sunbeam raymarcher against terrain height shadow, shifting wave shadows & dive torch beam
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uDepthTex: { value: depthTex },
      uCausticsTex: { value: null },
      uHeightMapTex: { value: null },
      uCamPos: { value: new THREE.Vector3() },
      uCamFwd: { value: new THREE.Vector3() },
      uCamRight: { value: new THREE.Vector3() },
      uCamUp: { value: new THREE.Vector3() },
      uTanHalf: { value: new THREE.Vector2(1, 1) },
      uNearFar: { value: new THREE.Vector2(0.3, 550) },
      uSunDir: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3() },
      uWaterCol: { value: new THREE.Vector3() },
      uSigma: { value: new THREE.Vector3() },
      uKd: { value: new THREE.Vector3() },
      uSunStrength: { value: 1.0 },
      uTime: { value: 0.0 },
      uNightMix: { value: 0.0 },
      uTorchOn: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDepthTex;
      uniform sampler2D uCausticsTex;
      uniform sampler2D uHeightMapTex;
      uniform vec3 uCamPos;
      uniform vec3 uCamFwd;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec2 uTanHalf;
      uniform vec2 uNearFar;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uWaterCol;
      uniform vec3 uSigma;
      uniform vec3 uKd;
      uniform float uSunStrength;
      uniform float uTime;
      uniform float uNightMix;
      uniform float uTorchOn;

      varying vec2 vUv;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      float sampleH(vec2 xz) {
        vec2 uv = clamp(vec2(xz.x / ${WORLD_HALF_X * 2}.0 + 0.5, xz.y / ${WORLD_HALF_Z * 2}.0 + 0.5), 0.002, 0.998);
        return texture2D(uHeightMapTex, uv).r * 62.0 - 56.0;
      }

      float sampleOpen(vec2 xz) {
        vec2 uv = clamp(vec2(xz.x / ${WORLD_HALF_X * 2}.0 + 0.5, xz.y / ${WORLD_HALF_Z * 2}.0 + 0.5), 0.002, 0.998);
        return texture2D(uHeightMapTex, uv).b;
      }

      void main() {
        float dp = texture2D(uDepthTex, vUv).r;
        float zNdc = dp * 2.0 - 1.0;
        float zEye = (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - zNdc * (uNearFar.y - uNearFar.x), 1e-4);

        vec2 nd = vUv * 2.0 - 1.0;
        vec3 rv = uCamFwd + uCamRight * (nd.x * uTanHalf.x) + uCamUp * (nd.y * uTanHalf.y);
        float rl = length(rv);
        vec3 rd = rv / rl;

        float maxDist = dp >= 0.99995 ? 115.0 : min(zEye * rl, 115.0);
        if (rd.y > 0.001) {
          maxDist = min(maxDist, max(0.0, -uCamPos.y / rd.y));
        }

        const int STEPS = 11;
        float dt = maxDist / float(STEPS);
        float jitter = ign(gl_FragCoord.xy);
        vec3 acc = vec3(0.0);
        float torchAcc = 0.0;

        vec3 torchOrigin = uCamPos + uCamRight * 0.24 - uCamUp * 0.18;
        vec3 torchAxis = normalize((uCamPos + uCamFwd * 18.0) - torchOrigin);

        for (int i = 0; i < STEPS; i++) {
          float t = (float(i) + jitter) * dt;
          vec3 p = uCamPos + rd * t;

          float h1 = sampleH(p.xz + uSunDir.xz * 5.0);
          float h2 = sampleH(p.xz + uSunDir.xz * 18.0);
          float vis = smoothstep(-0.6, 2.2, (p.y + uSunDir.y * 5.0) - h1) *
                      smoothstep(-0.9, 2.8, (p.y + uSunDir.y * 18.0) - h2);

          float mist = clamp(1.0 - (sampleOpen(p.xz) - 0.5) * 1.4, 0.25, 1.35);

          vec2 q = p.xz - uSunDir.xz * (p.y / max(uSunDir.y, 0.25));
          float c1 = texture2D(uCausticsTex, q / 24.0 + vec2(uTime * 0.015, 0.0)).r;
          float c2 = texture2D(uCausticsTex, q / 64.0 - vec2(uTime * 0.011, uTime * 0.009)).r;
          float sweepBand = 0.55 + 0.45 * sin(q.x * 0.042 + q.y * 0.028 + uTime * 0.18);
          float pat = smoothstep(0.24, 0.72, c1) * smoothstep(0.22, 0.78, c2 * 0.75 + sweepBand * 0.25);

          acc += exp(-uSigma * t + uKd * (p.y / max(uSunDir.y, 0.25))) * vis * (0.014 + pat * 4.4) * mist;

          if (uTorchOn > 0.01 && t > 0.8 && t < 50.0) {
            vec3 tp = p - torchOrigin;
            float td = length(tp);
            float cosB = dot(tp / max(td, 1e-4), torchAxis);
            float cone = smoothstep(0.895, 0.978, cosB) * exp(-td * 0.062) * smoothstep(0.8, 2.8, td);
            torchAcc += cone;
          }
        }

        float mu = max(dot(rd, uSunDir), 0.0);
        float phase = 0.20 + 2.0 * mu * mu * mu;
        vec3 rays = acc * dt * uSigma * (uWaterCol + vec3(0.04, 0.07, 0.05)) * uSunCol * phase * 0.40 * uSunStrength * (1.0 - uNightMix * 0.52);
        rays += vec3(0.18, 0.44, 0.58) * torchAcc * dt * 0.038 * uTorchOn * mix(0.55, 1.0, uNightMix);
        gl_FragColor = vec4(min(rays, vec3(16.0)), clamp(zEye / 180.0, 0.0, 1.0));
      }
    `,
  });
  const rayQuad = new THREE.Mesh(quadGeo, rayMat);
  const rayScene = new THREE.Scene();
  rayScene.add(rayQuad);

  // Bilateral Blur
  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      uRayTex: { value: rayRT.texture },
      uTexel: { value: new THREE.Vector2(1 / halfW, 1 / halfH) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRayTex;
      uniform vec2 uTexel;
      varying vec2 vUv;

      void main() {
        vec4 center = texture2D(uRayTex, vUv);
        vec3 acc = vec3(0.0);
        float ws = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec4 s = texture2D(uRayTex, vUv + vec2(float(x), float(y)) * uTexel);
            float w = 1.0 / (0.03 + abs(s.a - center.a) / max(center.a, 0.01));
            acc += s.rgb * w;
            ws += w;
          }
        }
        gl_FragColor = vec4(acc / max(ws, 1e-4), center.a);
      }
    `,
  });
  const blurQuad = new THREE.Mesh(quadGeo, blurMat);
  const blurScene = new THREE.Scene();
  blurScene.add(blurQuad);

  // Soft Bloom
  const bloomMat = new THREE.ShaderMaterial({
    uniforms: {
      uSceneTex: { value: sceneRT.texture },
      uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSceneTex;
      uniform vec2 uTexel;
      varying vec2 vUv;

      vec3 kar(vec3 c) {
        c = min(c, vec3(20.0));
        float lum = max(c.r, max(c.g, c.b));
        return c * max(lum - 0.85, 0.0) / max((1.0 + lum) * max(lum, 1e-4), 1e-4);
      }

      void main() {
        vec2 o = uTexel * 2.4;
        vec3 s = kar(texture2D(uSceneTex, vUv + vec2(-o.x, -o.y)).rgb) +
                 kar(texture2D(uSceneTex, vUv + vec2(o.x, -o.y)).rgb) +
                 kar(texture2D(uSceneTex, vUv + vec2(-o.x, o.y)).rgb) +
                 kar(texture2D(uSceneTex, vUv + vec2(o.x, o.y)).rgb);
        gl_FragColor = vec4(s * 0.25, 1.0);
      }
    `,
  });
  const bloomQuad = new THREE.Mesh(quadGeo, bloomMat);
  const bloomScene = new THREE.Scene();
  bloomScene.add(bloomQuad);

  // Final ACES Filmic Composite
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      uSceneTex: { value: sceneRT.texture },
      uRayTex: { value: blurRayRT.texture },
      uBloomTex: { value: bloomRT.texture },
      uExposure: { value: 0.78 },
      uFisheye: { value: 0.015 },
      uNightMix: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSceneTex;
      uniform sampler2D uRayTex;
      uniform sampler2D uBloomTex;
      uniform float uExposure;
      uniform float uFisheye;
      uniform float uNightMix;
      varying vec2 vUv;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
      }

      void main() {
        vec2 q = vUv - 0.5;
        vec2 p = q * 2.0;
        float r2 = dot(p, p);
        float denom = 1.0 + uFisheye * 2.0;
        vec2 fUv = clamp(0.5 + 0.5 * p * ((1.0 + uFisheye * r2) / denom), vec2(0.001), vec2(0.999));

        vec3 base = texture2D(uSceneTex, fUv).rgb;
        vec3 rays = texture2D(uRayTex, fUv).rgb;
        vec3 bl = texture2D(uBloomTex, fUv).rgb;

        vec3 c = mix(base + rays, bl, 0.05) + bl * mix(0.032, 0.055, uNightMix);
        c *= uExposure * mix(1.0, 1.24, uNightMix);

        c *= 1.0 - dot(q, q) * 0.46;

        c = aces(c);
        float l0 = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float l = mix(l0, l0 * l0 * (3.0 - 2.0 * l0), 0.55);
        c *= l / max(l0, 1e-4);
        c = mix(c, vec3(l), smoothstep(0.55, 1.0, l) * 0.10);
        c = mix(vec3(l), c, 0.93) + vec3(0.008, 0.002, 0.0);
        c = pow(max(c, vec3(1e-4)), vec3(1.0 / 2.2));
        float dither = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 37.0) - 1.0;
        gl_FragColor = vec4(c + dither / 255.0, 1.0);
      }
    `,
  });
  const compQuad = new THREE.Mesh(quadGeo, compMat);
  const compScene = new THREE.Scene();
  compScene.add(compQuad);

  const camFwd = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();

  const render = (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    shared: SharedOceanUniforms,
    sunStrength: number
  ): void => {
    camera.getWorldDirection(camFwd);
    shared.uCamFwd.value.copy(camFwd);

    if (directFallback) {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(scene, camera);
      return;
    }

    renderer.setRenderTarget(sceneRT);
    if (!fboChecked) {
      fboChecked = true;
      const gl = renderer.getContext();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        directFallback = true;
        renderer.setRenderTarget(null);
        renderer.clear();
        renderer.render(scene, camera);
        return;
      }
    }
    renderer.clear();
    renderer.render(scene, camera);

    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const tanHalfY = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const tanHalfX = tanHalfY * camera.aspect;

    rayMat.uniforms.uCausticsTex!.value = shared.uCausticsTex.value;
    rayMat.uniforms.uHeightMapTex!.value = shared.uHeightMapTex.value;
    (rayMat.uniforms.uCamPos!.value as THREE.Vector3).copy(camera.position);
    (rayMat.uniforms.uCamFwd!.value as THREE.Vector3).copy(camFwd);
    (rayMat.uniforms.uCamRight!.value as THREE.Vector3).copy(camRight);
    (rayMat.uniforms.uCamUp!.value as THREE.Vector3).copy(camUp);
    (rayMat.uniforms.uTanHalf!.value as THREE.Vector2).set(tanHalfX, tanHalfY);
    (rayMat.uniforms.uNearFar!.value as THREE.Vector2).set(camera.near, camera.far);
    (rayMat.uniforms.uSunDir!.value as THREE.Vector3).copy(shared.uSunDir.value);
    (rayMat.uniforms.uSunCol!.value as THREE.Vector3).copy(shared.uSunCol.value);
    (rayMat.uniforms.uWaterCol!.value as THREE.Vector3).copy(shared.uWaterCol.value);
    (rayMat.uniforms.uSigma!.value as THREE.Vector3).copy(shared.uSigma.value);
    (rayMat.uniforms.uKd!.value as THREE.Vector3).copy(shared.uKd.value);
    rayMat.uniforms.uSunStrength!.value = sunStrength;
    rayMat.uniforms.uTime!.value = shared.uTime.value;
    rayMat.uniforms.uNightMix!.value = shared.uNightMix.value;
    rayMat.uniforms.uTorchOn!.value = shared.uTorchOn.value;

    // Rich balanced exposure matching deep canyon mood vs shallow sunlit surface
    const depthFrac = Math.max(0, Math.min(1, (-camera.position.y - 8) / 28));
    compMat.uniforms.uExposure!.value = 0.46 + 0.19 * depthFrac;
    compMat.uniforms.uNightMix!.value = shared.uNightMix.value;
    const camAspect = Math.max(0.4, camera.aspect || 1.6);
    const portraitCurve =
      camAspect < 1.1 ? Math.max(0, Math.min(1, (1.1 - camAspect) / 0.65)) : 0;
    compMat.uniforms.uFisheye!.value = 0.015 + portraitCurve * 0.045;

    renderer.setRenderTarget(rayRT);
    renderer.render(rayScene, fsCam);

    renderer.setRenderTarget(blurRayRT);
    renderer.render(blurScene, fsCam);

    renderer.setRenderTarget(bloomRT);
    renderer.render(bloomScene, fsCam);

    renderer.setRenderTarget(null);
    renderer.render(compScene, fsCam);
  };

  const setSize = (cssW: number, cssH: number): void => {
    const pr = renderer.getPixelRatio();
    width = Math.max(1, Math.floor(cssW * pr));
    height = Math.max(1, Math.floor(cssH * pr));
    if (directFallback) return;
    sceneRT.setSize(width, height);
    const hw = Math.max(1, Math.floor(width * rayScale));
    const hh = Math.max(1, Math.floor(height * rayScale));
    rayRT.setSize(hw, hh);
    blurRayRT.setSize(hw, hh);
    (blurMat.uniforms.uTexel!.value as THREE.Vector2).set(1 / hw, 1 / hh);
    const bw = Math.max(1, Math.floor(width * 0.22));
    const bh = Math.max(1, Math.floor(height * 0.22));
    bloomRT.setSize(bw, bh);
    (bloomMat.uniforms.uTexel!.value as THREE.Vector2).set(1 / width, 1 / height);
  };

  const dispose = (): void => {
    sceneRT.dispose();
    rayRT.dispose();
    blurRayRT.dispose();
    bloomRT.dispose();
    depthTex.dispose();
    quadGeo.dispose();
    rayMat.dispose();
    blurMat.dispose();
    bloomMat.dispose();
    compMat.dispose();
  };

  return { render, setSize, dispose };
}

function surfaceTypeToInt(s: CamoSurfaceType): number {
  if (s === 'sand') return 0;
  if (s === 'coral') return 2;
  if (s === 'wood') return 3;
  return 1;
}

function getArtifactSubtleTint(kind: ArtifactKind): THREE.Color {
  if (kind === 'flower_pot') return new THREE.Color(0xb86643);
  if (kind === 'seashell') return new THREE.Color(0xdcc9b4);
  if (kind === 'statue') return new THREE.Color(0x8eb0bc);
  return new THREE.Color(0x9a6234);
}

/**
 * Multi-tone weathered underwater artifact shader:
 * blends organically with seabed lighting from afar while preserving clear sculpted
 * part colors (oak planks, cream sail, terracotta clay, ivory conch, antique gold crown)
 * up close so relics never vanish invisibly against stone surfaces.
 */
export function createCamoArtifactMaterial(
  palette: OceanPalette,
  shared: SharedOceanUniforms,
  surfaceType: CamoSurfaceType,
  kind: ArtifactKind,
  seed: number
): THREE.ShaderMaterial {
  const matInt = surfaceTypeToInt(surfaceType);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniformBindings(shared),
      uMatInt: { value: matInt },
      uSeed: { value: seed },
      uSubtleTint: { value: getArtifactSubtleTint(kind) },
      uSandLight: { value: new THREE.Color(palette.sandLight) },
      uSandShadow: { value: new THREE.Color(palette.sandShadow) },
      uRockLow: { value: new THREE.Color(palette.rockLow) },
      uRockHigh: { value: new THREE.Color(palette.rockHigh) },
      uCoralA: { value: new THREE.Color(palette.coralA) },
      uCoralB: { value: new THREE.Color(palette.coralB) },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aPartColor;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vPartColor;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vObjPos = position;
        vObjNormal = normalize(normal);
        vPartColor = aPartColor;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      uniform int uMatInt;
      uniform float uSeed;
      uniform vec3 uSubtleTint;
      uniform vec3 uSandLight;
      uniform vec3 uSandShadow;
      uniform vec3 uRockLow;
      uniform vec3 uRockHigh;
      uniform vec3 uCoralA;
      uniform vec3 uCoralB;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vPartColor;

      vec3 triplanarColor(vec3 p, vec3 n, float scale) {
        vec3 w = pow(max(abs(n), vec3(1e-4)), vec3(4.0));
        w /= max(w.x + w.y + w.z, 1e-4);
        vec4 x = texture2D(uDetailTex, p.zy * scale);
        vec4 y = texture2D(uDetailTex, p.xz * scale);
        vec4 z = texture2D(uDetailTex, p.xy * scale);
        return vec3(
          x.b * w.x + y.b * w.y + z.b * w.z,
          x.a * w.x + y.a * w.y + z.a * w.z,
          (x.r * w.x + y.r * w.y + z.r * w.z)
        );
      }

      void main() {
        float faceSign = gl_FrontFacing ? 1.0 : -1.0;
        vec3 N = normalize(vWorldNormal) * faceSign;
        vec3 on = normalize(vObjNormal) * faceSign;
        float dist = length(vWorldPos - cameraPosition);

        vec3 detA = triplanarColor(vWorldPos + vec3(uSeed), N, 0.28);
        vec3 detObj = triplanarColor(vObjPos, on, 1.65);
        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float skyOpen = tData.b;
        float zDist = tData.a * 0.42;

        // Synthesize local seabed/cliff/coral/wood palette directly around the placement
        vec3 rockTone = mix(vec3(0.11, 0.12, 0.13), uRockHigh * 0.52, detA.y);
        rockTone = mix(rockTone, mix(vec3(0.24, 0.18, 0.09), vec3(0.05, 0.15, 0.08), detA.x), 0.42);
        vec3 sandTone = mix(uSandShadow, uSandLight, 0.5 + 0.45 * detA.x) * 0.28 * (0.68 + 0.5 * detObj.x);
        vec3 coralTone = mix(uCoralA, uCoralB, fract(uSeed * 0.618 + detA.y)) * (0.36 + 0.42 * detObj.x);
        coralTone = mix(rockTone, coralTone, 0.58);
        vec3 woodTone = mix(vec3(0.14, 0.09, 0.05), vec3(0.31, 0.21, 0.12), detObj.x) * (0.68 + 0.42 * detA.x);
        woodTone = mix(woodTone, vec3(0.06, 0.17, 0.12), smoothstep(0.45, 0.72, detA.y) * 0.45);

        vec3 envAlb = rockTone;
        if (uMatInt == 0) {
          envAlb = mix(sandTone, rockTone, smoothstep(0.55, 0.85, detA.y) * 0.22);
        } else if (uMatInt == 2) {
          envAlb = coralTone;
        } else if (uMatInt == 3) {
          envAlb = woodTone;
        }

        // Light marine silt on upward faces without muddying carved details
        float topCoat = smoothstep(0.35, 0.92, N.y) * 0.18;
        envAlb = mix(envAlb, mix(sandTone, rockTone, 0.5), topCoat);

        // Distance-adaptive intrinsic readability: natural camo at distance, unmistakable craft up close
        vec3 partBase = dot(vPartColor, vPartColor) > 0.001 ? vPartColor : uSubtleTint;
        vec3 intrinsicAlb = partBase * (0.72 + 0.36 * detObj.x);
        float nearRead = 1.0 - smoothstep(10.0, 28.0, dist);
        vec3 alb = mix(envAlb, intrinsicAlb, mix(0.45, 0.76, nearRead));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        float shad = mix(0.46, 1.0, terrainShadow(vWorldPos + N * 0.25));
        vec3 E = sunEnergy(vWorldPos.y, zDist) * shad;
        vec3 ca = sampleCausticsRGB(vWorldPos, dist);
        float ndl = sat(dot(N, L));
        float objAo = 0.68 + 0.32 * clamp(on.y * 0.5 + 0.5, 0.0, 1.0);

        vec3 am = (ambientWater(vWorldPos, N, skyOpen, zDist) + sideWater(vWorldPos, N, skyOpen, zDist)) * objAo;
        vec3 dl = E * ndl * (0.16 + mix(vec3(0.36), ca, smoothstep(0.1, 0.45, dot(N, L))) * 2.15);
        vec3 color = alb * (dl + am * 1.18);

        // Wet sculpted sheen + subtle water-lit grazing rim separation up close (zero neon glow)
        vec3 H = normalize(V + L);
        color += E * (0.22 + ca * 0.7) * pow(max(sat(dot(N, H)), 1e-4), 20.0) * 0.22 * ndl;
        float rimEdge = pow(1.0 - sat(dot(N, V)), 2.8) * nearRead;
        color += (E * 0.35 + am * 0.95) * mix(alb, vec3(0.85, 0.92, 0.95), 0.35) * rimEdge * 0.36;
        color += applyDiveTorch(vWorldPos, N, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, zDist), 1.0);
      }
    `,
  });
}

export function createHidePreviewMaterial(shared: SharedOceanUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uValid: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uValid;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float rim = pow(1.0 - max(0.0, abs(dot(N, V))), 1.8);
        vec3 col = mix(vec3(0.95, 0.32, 0.28), vec3(0.35, 0.92, 0.88), step(0.5, uValid));
        float pulse = 0.78 + 0.22 * sin(uTime * 4.5);
        gl_FragColor = vec4(col * (0.65 + rim * 0.55) * pulse, 0.34 + rim * 0.32);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
