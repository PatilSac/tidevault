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
    sigma: [0.044, 0.0235, 0.0175],
    kd: [0.044, 0.0225, 0.0155],
    waterCol: [0.08, 0.46, 0.90],
    deepCol: [0.22, 0.44, 0.94],
    sunCol: [1.82, 1.71, 1.50],
    deepFog: 0x052854,
    surfaceSky: 0x2ec4ff,
    sandLight: 0xb0a486,
    sandShadow: 0x364d5e,
    rockLow: 0x1d293a,
    rockHigh: 0x4f5c66,
    kelpBase: 0x155d42,
    kelpTip: 0xaed852,
    coralA: 0xf43844,
    coralB: 0xf99628,
    grottoGlow: 0x7c5dfc,
  },
  kelp_cathedral: {
    sigma: [0.045, 0.023, 0.0185],
    kd: [0.046, 0.023, 0.0165],
    waterCol: [0.09, 0.47, 0.84],
    deepCol: [0.22, 0.46, 0.90],
    sunCol: [1.78, 1.68, 1.46],
    deepFog: 0x052a4c,
    surfaceSky: 0x2cc8f4,
    sandLight: 0x9fa082,
    sandShadow: 0x324b56,
    rockLow: 0x1b2b38,
    rockHigh: 0x445960,
    kelpBase: 0x155c3e,
    kelpTip: 0xbcdc4e,
    coralA: 0xf45a32,
    coralB: 0xf4b62c,
    grottoGlow: 0x8b5cf6,
  },
  twilight_trench: {
    sigma: [0.048, 0.026, 0.017],
    kd: [0.048, 0.0245, 0.0155],
    waterCol: [0.08, 0.41, 0.88],
    deepCol: [0.28, 0.42, 0.94],
    sunCol: [1.74, 1.66, 1.54],
    deepFog: 0x051a4e,
    surfaceSky: 0x30a4ff,
    sandLight: 0x8296ae,
    sandShadow: 0x2c3f5a,
    rockLow: 0x172440,
    rockHigh: 0x395172,
    kelpBase: 0x145464,
    kelpTip: 0x56d2f2,
    coralA: 0xf63c6e,
    coralB: 0xf89a30,
    grottoGlow: 0xa855f7,
  },
  biolume_grotto: {
    sigma: [0.043, 0.0255, 0.0165],
    kd: [0.044, 0.024, 0.0155],
    waterCol: [0.12, 0.42, 0.90],
    deepCol: [0.36, 0.44, 0.96],
    sunCol: [1.76, 1.66, 1.52],
    deepFog: 0x091952,
    surfaceSky: 0x4cd0ff,
    sandLight: 0x888eb0,
    sandShadow: 0x32345e,
    rockLow: 0x1c1e44,
    rockHigh: 0x423e72,
    kelpBase: 0x164a6a,
    kelpTip: 0x5ce2d2,
    coralA: 0xf63c72,
    coralB: 0xd07afc,
    grottoGlow: 0xd946ef,
  },
  sunken_shoal: {
    sigma: [0.040, 0.023, 0.0175],
    kd: [0.042, 0.0225, 0.016],
    waterCol: [0.10, 0.47, 0.88],
    deepCol: [0.25, 0.46, 0.92],
    sunCol: [1.82, 1.70, 1.48],
    deepFog: 0x062a50,
    surfaceSky: 0x40cef4,
    sandLight: 0xb6a484,
    sandShadow: 0x3c4f56,
    rockLow: 0x222c38,
    rockHigh: 0x51595e,
    kelpBase: 0x1a5e42,
    kelpTip: 0xb8dc52,
    coralA: 0xf84866,
    coralB: 0xf8ad26,
    grottoGlow: 0x8b5cf6,
  },
  thermal_rift: {
    sigma: [0.048, 0.0255, 0.0175],
    kd: [0.048, 0.024, 0.016],
    waterCol: [0.08, 0.42, 0.86],
    deepCol: [0.23, 0.42, 0.92],
    sunCol: [1.70, 1.62, 1.50],
    deepFog: 0x04183a,
    surfaceSky: 0x24b8f4,
    sandLight: 0x748698,
    sandShadow: 0x26384c,
    rockLow: 0x142236,
    rockHigh: 0x334760,
    kelpBase: 0x0e5060,
    kelpTip: 0x48d6c4,
    coralA: 0xf44a3e,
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

      // Clean periodic lattice hash (Weyl-sequence irrational multipliers)
      float periodicHash(vec2 cell, float period) {
        vec2 c = mod(cell, period);
        vec2 k = fract(c * vec2(0.3183099, 0.3678794) + vec2(0.11, 0.17));
        k += dot(k, k.yx + 19.19);
        return fract((k.x + k.y) * k.x * 13.7 + period * 0.071);
      }

      float periodicValue(vec2 uv, float period) {
        vec2 p = uv * period;
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float a = periodicHash(i, period);
        float b = periodicHash(i + vec2(1.0, 0.0), period);
        float c = periodicHash(i + vec2(0.0, 1.0), period);
        float d = periodicHash(i + vec2(1.0, 1.0), period);
        return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
      }

      float periodicFbm(vec2 uv, float basePeriod) {
        float val = 0.0;
        float amp = 0.52;
        float norm = 0.0;
        float per = basePeriod;
        for (int oct = 0; oct < 4; oct++) {
          val += amp * periodicValue(uv + vec2(float(oct) * 0.19, float(oct) * 0.31), per);
          norm += amp;
          per *= 2.0;
          amp *= 0.48;
        }
        return val / max(norm, 1e-4);
      }

      // Natural fractured limestone heightfield (warped multi-scale FBM + organic crack fissures, zero circular spots)
      float detailHeight(vec2 uv) {
        vec2 warp = 0.06 * vec2(
          periodicFbm(uv + vec2(0.17, 0.43), 3.0) - 0.5,
          periodicFbm(uv + vec2(0.61, 0.29), 3.0) - 0.5
        );
        vec2 p = uv + warp;
        float broad = periodicFbm(p, 4.0);
        float ridged = 1.0 - abs(periodicFbm(p + vec2(0.37, 0.61), 6.0) * 2.0 - 1.0);
        float fissureA = clamp(abs(periodicFbm(p + vec2(0.71, 0.19), 5.0) * 2.0 - 1.0) * 5.5, 0.0, 1.0);
        float fissureB = clamp(abs(periodicFbm(p.yx + vec2(0.23, 0.83), 9.0) * 2.0 - 1.0) * 6.5, 0.0, 1.0);
        return clamp(broad * 0.52 + ridged * ridged * 0.26 + fissureA * fissureB * 0.22, 0.0, 1.0);
      }

      void main() {
        float texel = 1.0 / 256.0;
        float hC = detailHeight(vUv);
        // 3x3 Sobel gradient for clean isotropic tangent-space perturbation
        float hTL = detailHeight(vUv + vec2(-texel,  texel));
        float hTC = detailHeight(vUv + vec2( 0.0,    texel));
        float hTR = detailHeight(vUv + vec2( texel,  texel));
        float hML = detailHeight(vUv + vec2(-texel,  0.0));
        float hMR = detailHeight(vUv + vec2( texel,  0.0));
        float hBL = detailHeight(vUv + vec2(-texel, -texel));
        float hBC = detailHeight(vUv + vec2( 0.0,   -texel));
        float hBR = detailHeight(vUv + vec2( texel, -texel));

        float dX = (hTR + 2.0 * hMR + hBR) - (hTL + 2.0 * hML + hBL);
        float dY = (hTL + 2.0 * hTC + hTR) - (hBL + 2.0 * hBC + hBR);
        vec2 slope = clamp(vec2(-dX, -dY) * 2.6, vec2(-1.0), vec2(1.0));
        float macro = periodicFbm(vUv + vec2(0.53, 0.29), 3.0);
        gl_FragColor = vec4(slope * 0.5 + 0.5, hC, clamp(macro, 0.0, 1.0));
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

  // Physical Wave-Hessian Optical Caustic Generator
  // Computes refracted sunlight flux density via the 2x2 Jacobian determinant of a seamless
  // 6-wave periodic ocean surface heightfield (silky flowing light ribbons — zero Voronoi spots!)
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

      void main() {
        const float TWO_PI = 6.2831853;
        float t = uTime;

        // 6 integer-harmonic non-orthogonal traveling swells (100% seamless periodic tiling)
        vec4 w0 = vec4( 2.0,  1.0, 0.140,  0.85);
        vec4 w1 = vec4(-1.0,  3.0, 0.110, -1.12);
        vec4 w2 = vec4( 3.0, -2.0, 0.085,  1.45);
        vec4 w3 = vec4(-3.0, -1.0, 0.072, -1.32);
        vec4 w4 = vec4( 1.0,  4.0, 0.052,  1.78);
        vec4 w5 = vec4(-4.0,  2.0, 0.044, -1.96);

        // Domain-warp UV slightly with low-frequency surface swell for fluid organic curvature
        vec2 warp = 0.032 * vec2(
          sin(TWO_PI * (vUv.x + vUv.y * 2.0) + t * 0.55),
          cos(TWO_PI * (vUv.x * 2.0 - vUv.y) - t * 0.48)
        );
        vec2 p = vUv + warp;

        // Accumulate analytic 2nd derivatives (Hessian of wave surface) & 1st derivatives (slope)
        float hxx = 0.0;
        float hyy = 0.0;
        float hxy = 0.0;
        vec2 slope = vec2(0.0);

        vec4 waves[6];
        waves[0] = w0;
        waves[1] = w1;
        waves[2] = w2;
        waves[3] = w3;
        waves[4] = w4;
        waves[5] = w5;

        for (int i = 0; i < 6; i++) {
          vec2 k = waves[i].xy;
          float amp = waves[i].z;
          float spd = waves[i].w;
          float ph = TWO_PI * dot(k, p) + t * spd + float(i) * 1.37;
          float c = cos(ph);
          float s = sin(ph);
          float cur = -amp * c;
          hxx += cur * k.x * k.x;
          hyy += cur * k.y * k.y;
          hxy += cur * k.x * k.y;
          slope += -amp * s * k;
        }

        // Optical ray-focusing density: positive wave convergence + inverse Jacobian determinant
        float lap = -(hxx + hyy);
        const float FOCUS = 0.28;
        float detJ = (1.0 + FOCUS * hxx) * (1.0 + FOCUS * hyy) - (FOCUS * hxy) * (FOCUS * hxy);
        float invJ = min(3.5, 1.0 / max(abs(detJ), 0.25));
        float raw = max(0.0, (invJ - 0.85) * 0.52 + max(0.0, lap) * 0.10);
        // Full [0..1] silky shimmering light ribbons (zero circular spots!)
        float web = pow(clamp(raw, 0.0, 1.0), 1.35);

        // Rolling broad surface wave-shadow field in .g for crisp shifting sun/shadow bands
        float bandA = sin(TWO_PI * (vUv.x + vUv.y) + t * 0.36) * cos(TWO_PI * (vUv.x - vUv.y * 2.0) - t * 0.28);
        float bandB = sin(TWO_PI * (vUv.x * 2.0 - vUv.y) - t * 0.42) * 0.55 + cos(TWO_PI * (vUv.y * 2.0) + t * 0.31) * 0.45;
        float lightPatch = clamp(0.52 + 0.34 * bandA + 0.24 * bandB, 0.0, 1.0);

        gl_FragColor = vec4(web, lightPatch, clamp(slope.x * 0.45 + 0.5, 0.0, 1.0), clamp(slope.y * 0.45 + 0.5, 0.0, 1.0));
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
  const size = sizeOverride ?? (isMobileViewport() ? 160 : 224);
  const data = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  const grottoLm = dive.landmarks.find((l) => l.kind === 'grotto');
  const gx = grottoLm?.x ?? 0;
  const gz = grottoLm?.z ?? 0;
  const queryH = sampleShadowHeightFn ?? ((x: number, z: number) => getSeabedHeight(x, z, dive));

  // Pass 1: Sample height once per texel (9x fewer queries than sampling neighbors per texel)
  const spanX = WORLD_HALF_X * 2;
  const spanZ = WORLD_HALF_Z * 2;
  const invSpan = 1 / (size - 1);
  for (let iz = 0; iz < size; iz++) {
    const wz = -WORLD_HALF_Z + iz * invSpan * spanZ;
    const row = iz * size;
    for (let ix = 0; ix < size; ix++) {
      const wx = -WORLD_HALF_X + ix * invSpan * spanX;
      heights[row + ix] = queryH(wx, wz);
    }
  }

  // Pass 2: Horizon openness & sand/zone packing directly from cached height grid
  const r1X = Math.max(1, Math.round((11 / spanX) * (size - 1)));
  const r1Z = Math.max(1, Math.round((11 / spanZ) * (size - 1)));
  const r2X = Math.max(2, Math.round((24 / spanX) * (size - 1)));
  const r2Z = Math.max(2, Math.round((24 / spanZ) * (size - 1)));
  const maxIdx = size - 1;

  for (let iz = 0; iz < size; iz++) {
    const wz = -WORLD_HALF_Z + iz * invSpan * spanZ;
    const row = iz * size;
    const iz1m = Math.max(0, iz - r1Z) * size;
    const iz1p = Math.min(maxIdx, iz + r1Z) * size;
    const iz2m = Math.max(0, iz - r2Z) * size;
    const iz2p = Math.min(maxIdx, iz + r2Z) * size;

    for (let ix = 0; ix < size; ix++) {
      const wx = -WORLD_HALF_X + ix * invSpan * spanX;
      const h = heights[row + ix]!;
      const sand = getSandMask(wx, wz, dive);

      const ix1m = Math.max(0, ix - r1X);
      const ix1p = Math.min(maxIdx, ix + r1X);
      const ix2m = Math.max(0, ix - r2X);
      const ix2p = Math.min(maxIdx, ix + r2X);

      let occ = 0;
      occ += Math.max(0, (heights[row + ix1p]! - h) / 28);
      occ += Math.max(0, (heights[row + ix1m]! - h) / 28);
      occ += Math.max(0, (heights[iz1p + ix]! - h) / 28);
      occ += Math.max(0, (heights[iz1m + ix]! - h) / 28);
      occ += Math.max(0, (heights[row + ix2p]! - h) / 28);
      occ += Math.max(0, (heights[row + ix2m]! - h) / 28);
      occ += Math.max(0, (heights[iz2p + ix]! - h) / 28);
      occ += Math.max(0, (heights[iz2m + ix]! - h) / 28);
      const openness = Math.max(0.18, Math.min(1, 1 - occ * 0.14));

      const gDist = Math.hypot(wx - gx, wz - gz);
      const zoneMix = Math.exp(-gDist * 0.025);

      const hNorm = Math.max(0, Math.min(1, (h + 56) / 62));
      const idx = (row + ix) * 4;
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
  // Forward-angled overhead sunbeam direction for vivid canyon shadow shafts & flora glow
  const sunDir = new THREE.Vector3(0.31, 0.92, -0.25).normalize();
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
    float p = fract(x * 0.1618034);
    p *= p + 29.43;
    return fract(p * (p + 11.7));
  }

  vec4 sampleTerrainData(vec2 xz) {
    vec2 uv = clamp(vec2(xz.x / ${WORLD_HALF_X * 2}.0 + 0.5, xz.y / ${WORLD_HALF_Z * 2}.0 + 0.5), 0.002, 0.998);
    return texture2D(uHeightMapTex, uv);
  }

  float sampleTerrainH(vec2 xz) {
    return sampleTerrainData(xz).r * 62.0 - 56.0;
  }

  // Drifting surface wave/cloud shadow areas (strongest near sunlit upper water, softens deep down, off at night)
  float cloudShadow(vec3 wp) {
    float dayMask = 1.0 - smoothstep(0.16, 0.72, uNightMix);
    float depthSoften = 1.0 - smoothstep(14.0, 34.0, max(-wp.y, 0.0)) * 0.58;
    vec2 p = wp.xz - uSunDir.xz * (wp.y / max(uSunDir.y, 0.25));
    float c1 = texture2D(uCausticsTex, p / 72.0 + vec2(uTime * 0.013, uTime * 0.007)).g;
    float c2 = texture2D(uCausticsTex, p / 38.0 - vec2(uTime * 0.017, -uTime * 0.010)).g;
    float sweep = 0.5 + 0.5 * sin(p.x * 0.032 + p.y * 0.022 + uTime * 0.16);
    float mask = smoothstep(0.28, 0.74, c1 * 0.52 + c2 * 0.30 + sweep * 0.18);
    return mix(1.0, mix(0.28, 1.04, mask), dayMask * depthSoften);
  }

  float terrainShadow(vec3 wp) {
    float vis = 1.0;
    for (int i = 1; i <= 3; i++) {
      float t = float(i) * 10.5;
      vec3 p = wp + uSunDir * t;
      if (p.y > 0.0) break;
      float th = sampleTerrainH(p.xz);
      vis = min(vis, smoothstep(-1.0, 2.6, p.y - th));
    }
    return vis * cloudShadow(wp);
  }

  vec3 waterTint(float zoneBlend) {
    return mix(uWaterCol, uDeepCol, clamp(zoneBlend * 0.62, 0.0, 1.0));
  }

  vec3 kdAt(float zoneBlend) {
    // Pure pelagic ocean optics: red & green absorb faster so luminous azure blue penetrates deepest
    vec3 deepKd = uKd * vec3(1.06, 1.04, 0.84);
    return mix(uKd, deepKd, clamp(zoneBlend * 0.55, 0.0, 1.0));
  }

  vec3 sigAt(float zoneBlend) {
    vec3 deepSig = uSigma * vec3(1.05, 1.03, 0.86);
    return mix(uSigma, deepSig, clamp(zoneBlend * 0.50, 0.0, 1.0));
  }

  // Beer-Lambert sunlight attenuation through water column
  vec3 sunEnergy(float y, float zoneBlend) {
    float depth = max(-y, 0.0);
    float pathLen = depth / max(uSunDir.y, 0.28);
    float columnBoost = mix(0.54, 1.0, smoothstep(0.0, 28.0, depth));
    return uSunCol * exp(-kdAt(zoneBlend) * pathLen) * columnBoost;
  }

  // Shallow-water refracted wave-Hessian caustics:
  // Silky shimmering ribbons near the surface, smoothly dissipating before deep bottom, zero at night!
  vec3 sampleCausticsRGB(vec3 wp, float dist) {
    float dayMask = 1.0 - smoothstep(0.10, 0.62, uNightMix);
    float depth = max(-wp.y, 0.0);
    float shallowFade = 1.0 - smoothstep(7.0, 27.0, depth);
    float distFade = 1.0 - smoothstep(28.0, 76.0, dist);
    float causticWeight = dayMask * shallowFade * distFade;
    if (causticWeight <= 0.002) return vec3(0.0);

    vec2 proj = wp.xz - uSunDir.xz * (wp.y / max(uSunDir.y, 0.28));
    vec2 uvA = proj / 8.0;
    vec2 uvB = vec2(proj.x * 0.74 - proj.y * 0.67, proj.x * 0.67 + proj.y * 0.74) / 13.5;
    vec2 disp = vec2(0.0055, -0.0032);

    vec3 rgbMain = vec3(
      texture2D(uCausticsTex, uvA + disp).r,
      texture2D(uCausticsTex, uvA).r,
      texture2D(uCausticsTex, uvA - disp).r
    );
    float softSwell = texture2D(uCausticsTex, uvB).r;
    vec3 ribbons = min((rgbMain * 0.76 + vec3(softSwell * 0.36)) * 1.95, vec3(2.6));
    return ribbons * causticWeight;
  }

  // Analytical exponential water-column in-scattering with Henyey-Greenstein sun forward glow
  vec3 fogInScatter(vec3 ro, vec3 rd, float d, float zoneBlend) {
    vec3 ext = sigAt(zoneBlend);
    vec3 kdCol = kdAt(zoneBlend);
    float roDepth = max(-ro.y, 0.0);
    vec3 rate = max(ext - kdCol * rd.y, vec3(0.006));
    vec3 opticalInt = (1.0 - exp(-rate * d)) / rate;

    float cosSun = clamp(dot(rd, uSunDir), -1.0, 1.0);
    const float HG_G = 0.44;
    float hgPhase = (1.0 - HG_G * HG_G) / pow(max(1.0 + HG_G * HG_G - 2.0 * HG_G * cosSun, 0.08), 1.5);
    float phaseGain = 0.94 + 0.26 * hgPhase;

    vec3 dayScatter = waterTint(zoneBlend) * ext * exp(-kdCol * roDepth) * opticalInt * phaseGain;
    vec3 nightScatter = mix(vec3(0.011, 0.032, 0.092), vec3(0.028, 0.074, 0.182), sat(rd.y * 0.5 + 0.5));
    return mix(dayScatter, nightScatter * (1.0 - exp(-d * 0.024)) * 0.78, uNightMix * 0.90);
  }

  // Hemispheric underwater sky-to-seabed diffuse fill (vibrant azure zenith, deep sapphire shadow bounce)
  vec3 ambientWater(vec3 wp, vec3 n, float skyOpen, float zoneBlend) {
    float depth = max(-wp.y, 0.0);
    float hemi = smoothstep(-0.75, 0.95, n.y);
    vec3 zenithCol = mix(vec3(0.13, 0.46, 0.88), vec3(0.24, 0.44, 0.92), zoneBlend);
    vec3 nadirCol = zenithCol * vec3(0.22, 0.30, 0.46);
    vec3 depthFade = exp(-kdAt(zoneBlend) * depth * 1.10);
    float openTerm = mix(0.20, 1.0, skyOpen);
    vec3 dayAmb = mix(nadirCol, zenithCol, hemi) * depthFade * openTerm * (0.58 + 0.42 * sat(depth / 30.0)) + vec3(0.003, 0.010, 0.022);
    vec3 nightAmb = mix(vec3(0.019, 0.048, 0.118), vec3(0.048, 0.114, 0.240), skyOpen * hemi) * (0.55 + 0.45 * sat(1.0 - depth / 40.0));
    return mix(dayAmb, nightAmb, uNightMix);
  }

  vec3 sideWater(vec3 wp, vec3 n, float open, float zoneBlend) {
    float horizMask = sqrt(max(1.0 - n.y * n.y, 0.0));
    float depth = max(-wp.y, 0.0);
    vec3 lateral = waterTint(zoneBlend) * exp(-kdAt(zoneBlend) * depth) * open * horizMask * 0.52;
    return lateral * mix(1.0, 0.24, uNightMix);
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

  vec3 applyOceanFogAndSonar(vec3 color, vec3 wp, float zoneBlend) {
    vec3 v = wp - cameraPosition;
    float d = length(v);
    vec3 rd = v / max(d, 1e-4);
    float farFade = smoothstep(225.0, 170.0, d);
    float torchCut = uTorchOn > 0.01
      ? smoothstep(0.84, 0.975, dot(rd, uCamFwd)) * smoothstep(56.0, 5.0, d) * uTorchOn
      : 0.0;
    vec3 effSig = sigAt(zoneBlend) * (1.0 - torchCut * 0.24);
    vec3 trans = exp(-effSig * d) * mix(farFade, 1.0, torchCut * 0.22);
    vec3 midPt = cameraPosition + rd * min(d, 90.0);
    float skyOpen = sampleTerrainData(midPt.xz).b;
    color = color * trans + fogInScatter(cameraPosition, rd, d, zoneBlend) * (0.50 + 0.50 * skyOpen);

    if (uSonarAlpha > 0.01) {
      float sDist = abs(length(wp - uSonarOrigin) - uSonarRadius);
      float ring = smoothstep(5.5, 0.0, sDist) * uSonarAlpha;
      color += vec3(0.2, 0.96, 1.0) * ring * 1.1;
    }
    return min(max(color, vec3(0.0)), vec3(32.0));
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
      uniform float uTime;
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
          float maxDist = ${matType >= 6 ? '82.0' : matType === 1 ? '120.0' : matType >= 4 ? '104.0' : '165.0'};
          if (distCam > maxDist || dot(instOrigin - cameraPosition, uCamFwd) < -12.0) {
            gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
            return;
          }
          float scFade = ${matType === 1 ? '1.0 - smoothstep(maxDist * 0.72, maxDist, distCam)' : '1.0 - smoothstep(maxDist * 0.78, maxDist, distCam)'};
          localPos.xyz *= scFade;
          #if ${matType === 4 || matType === 5 ? 1 : 0}
            // Short, gentle height-anchored underwater surge sway on living corals, sea fans & sponges
            float swayFlex = smoothstep(0.06, 1.05, position.y);
            float wavePhase = dot(instOrigin.xz, vec2(0.16, 0.11)) + instOrigin.y * 0.14;
            float swayGain = ${matType === 5 ? '0.056' : '0.030'} * swayFlex * swayFlex * scFade;
            localPos.x += sin(uTime * 1.15 + wavePhase) * swayGain;
            localPos.z += cos(uTime * 0.92 + wavePhase * 1.25) * swayGain * 0.82;
          #endif
          vec4 wp = modelMatrix * instanceMatrix * localPos;
          mat3 instRot = mat3(instanceMatrix);
          vec3 wn = normalize(mat3(modelMatrix) * (instRot * localN));
          vSeed = fract(dot(instOrigin, vec3(0.0731, 0.1943, 0.1187)) * 17.3);
          vObjPos = position * length(instRot[0]) + vSeed * 15.0;
        #else
          vec4 wp = modelMatrix * localPos;
          vec3 wn = normalize(mat3(modelMatrix) * localN);
          vSeed = 0.41;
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

      struct SurfaceGrain {
        float relief;
        float patchVar;
        vec3 tangentN;
      };

      SurfaceGrain sampleTriplanarGrain(vec3 pos, vec3 nrm, float freq) {
        vec3 blend = abs(nrm);
        blend = blend * blend * blend;
        blend /= max(blend.x + blend.y + blend.z, 1e-4);

        vec4 sX = texture2D(uDetailTex, pos.zy * freq);
        vec4 sY = texture2D(uDetailTex, pos.xz * freq);
        vec4 sZ = texture2D(uDetailTex, pos.xy * freq);

        SurfaceGrain g;
        g.relief = sX.b * blend.x + sY.b * blend.y + sZ.b * blend.z;
        g.patchVar = sX.a * blend.x + sY.a * blend.y + sZ.a * blend.z;
        vec2 nX = sX.rg * 2.0 - 1.0;
        vec2 nY = sY.rg * 2.0 - 1.0;
        vec2 nZ = sZ.rg * 2.0 - 1.0;
        g.tangentN = vec3(0.0, nX.y, nX.x) * blend.x + vec3(nY.x, 0.0, nY.y) * blend.y + vec3(nZ.x, nZ.y, 0.0) * blend.z;
        return g;
      }

      void main() {
        vec3 n0 = normalize(vWorldNormal);
        vec3 on = normalize(vObjNormal);
        float dist = length(vWorldPos - cameraPosition);

        SurfaceGrain coarse = sampleTriplanarGrain(vObjPos, on, 0.085);
        SurfaceGrain medium = sampleTriplanarGrain(vObjPos, on, 0.36);
        SurfaceGrain fine;
        if (dist < 28.0) {
          fine = sampleTriplanarGrain(vObjPos, on, 1.55);
        } else {
          fine.relief = medium.relief;
          fine.patchVar = medium.patchVar;
          fine.tangentN = vec3(0.0);
        }
        float reliefVal = coarse.relief * 0.46 + medium.relief * 0.36 + fine.relief * 0.18;

        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float skyOpen = tData.b;
        float zoneBlend = tData.a * 0.45;

        vec3 alb = vec3(0.24);
        float specStrength = 0.14;
        float bumpScale = 1.35;
        float bioFlu = 0.0;
        float vertAo = vAo;
        float ledgeNotch = 0.0;
        float sandRipple = 0.0;

        if (uMatType <= 1) {
          // Layered coastal limestone & volcanic reef bedrock
          float strataCoord = vWorldPos.y * 0.48 + coarse.relief * 1.35 + medium.patchVar * 3.4;
          float layerTone = hash1(floor(strataCoord));
          float seamFrac = fract(strataCoord);
          float wallMask = 1.0 - abs(n0.y);

          vec3 stone = mix(uRockLow * 0.85, uRockHigh * 0.92, sat(coarse.patchVar * 1.25 - 0.15));
          vec3 ochreVeins = mix(vec3(0.29, 0.21, 0.11), vec3(0.18, 0.23, 0.17), layerTone);
          stone = mix(stone, ochreVeins, smoothstep(0.40, 0.68, medium.patchVar) * 0.56);
          float beddingCut = smoothstep(0.14, 0.0, seamFrac) * wallMask;
          stone *= mix(0.76, 1.14, layerTone) * (1.0 - 0.38 * beddingCut);

          // Calcified coralline algae & mineral crusting along sunlit faces & vertical cliff walls
          float crustMask = smoothstep(0.40, 0.62, medium.patchVar * 0.55 + coarse.relief * 0.45) * smoothstep(0.25, 0.60, reliefVal);
          vec3 crustCol = mix(vec3(0.52, 0.14, 0.19), vec3(0.60, 0.38, 0.11), smoothstep(0.34, 0.70, coarse.patchVar));
          crustCol = mix(crustCol, vec3(0.48, 0.18, 0.46), smoothstep(0.66, 0.88, medium.patchVar));
          stone = mix(stone, crustCol * (0.64 + 0.72 * medium.relief), crustMask * (0.72 + 0.16 * wallMask));

          // Lush emerald & sea-jade algae moss clinging to BOTH upward ledges AND vertical cliff faces
          float ledgeMoss = smoothstep(0.05, 0.72, n0.y) * smoothstep(0.32, 0.56, medium.patchVar * 0.6 + coarse.patchVar * 0.4);
          float cliffMoss = wallMask * smoothstep(0.36, 0.64, medium.patchVar * 0.55 + coarse.patchVar * 0.45) * smoothstep(-44.0, -6.0, vWorldPos.y);
          vec3 mossHue = mix(vec3(0.06, 0.22, 0.10), vec3(0.05, 0.24, 0.18), coarse.patchVar);
          stone = mix(stone, mossHue, sat(ledgeMoss * 0.72 + cliffMoss * 0.56));
          stone *= 0.34 + 1.12 * reliefVal;
          ledgeNotch = -beddingCut * 1.05;

          if (uMatType == 0) {
            float flatFactor = smoothstep(0.56, 0.86, n0.y);
            float sandCoverage = sat(vSandMask * flatFactor);
            vec3 sandCol = mix(uSandShadow, uSandLight, 0.52 + 0.48 * medium.relief) * 0.42;
            // Natural seagrass-silt & coral-gravel mottling across wide seabed flats so open sand never looks barren
            float seabedMeadow = smoothstep(0.42, 0.74, coarse.patchVar * 0.65 + medium.patchVar * 0.35);
            vec3 siltTint = mix(vec3(0.08, 0.22, 0.14), vec3(0.30, 0.20, 0.14), smoothstep(0.35, 0.75, medium.relief));
            sandCol = mix(sandCol, siltTint * (0.55 + 0.65 * medium.relief), seabedMeadow * 0.38);
            alb = mix(stone, sandCol * (0.68 + 0.52 * medium.relief), sandCoverage);

            // Soft coral-pink & warm amber reef detritus lining canyon margins & reef islands
            float reefMargin = flatFactor * sat(tData.g * 0.85 - 0.15 + (medium.patchVar - 0.5) * 1.25) * smoothstep(0.24, 0.54, coarse.relief);
            vec3 marginTint = mix(vec3(0.38, 0.09, 0.20), vec3(0.44, 0.25, 0.09), smoothstep(0.42, 0.76, coarse.patchVar));
            alb = mix(alb, marginTint * (0.55 + 0.75 * medium.relief), reefMargin * 0.68);
            bioFlu = reefMargin * 0.30;

            // Current-sculpted curved sand dunes (distance-faded to prevent distant mobile moire)
            float rippleWave = sin((vWorldPos.x * 2.9 + vWorldPos.z * 1.6) + coarse.patchVar * 6.4);
            sandRipple = sandCoverage * rippleWave * 0.58 * smoothstep(42.0, 14.0, dist);
          } else {
            alb = stone;
          }
        } else if (uMatType == 2) {
          // Carved sunken monument basalt & weathered temple limestone
          vec4 blockTex = texture2D(uDetailTex, vec2((vObjPos.x + vObjPos.z) * 0.24, vObjPos.y * 0.16));
          vec4 chiselTex = texture2D(uDetailTex, vec2((vObjPos.x - vObjPos.z) * 0.85, vObjPos.y * 0.42));
          alb = mix(vec3(0.38, 0.44, 0.46), vec3(0.12, 0.16, 0.19), smoothstep(0.38, 0.64, blockTex.a * 0.55 + chiselTex.b * 0.45));
          alb *= 0.72 + 0.38 * medium.relief;
          specStrength = 0.72;
          bumpScale = 0.42;
        } else if (uMatType == 3) {
          // Waterlogged galleon oak planks & iron-stained ship timbers
          vec4 grain = texture2D(uDetailTex, vec2(vObjPos.x * 0.09, (vObjPos.y + vObjPos.z) * 0.58));
          vec3 darkOak = vec3(0.14, 0.09, 0.055);
          vec3 paleDriftwood = vec3(0.35, 0.24, 0.14);
          alb = mix(darkOak, paleDriftwood, grain.b) * (0.66 + 0.44 * medium.relief);
          float plankBand = fract(vObjPos.y * 1.55 + vObjPos.z * 0.35);
          float caulkSeam = smoothstep(0.0, 0.09, min(plankBand, 1.0 - plankBand));
          alb *= 0.46 + 0.54 * caulkSeam;
          // Green marine algae patina on waterlogged deck & rails
          alb = mix(alb, vec3(0.07, 0.22, 0.15), smoothstep(0.48, 0.74, coarse.patchVar) * 0.54);
          specStrength = 0.22;
          bumpScale = 0.68;
        } else if (uMatType == 4) {
          // Reef sponges: warm tangerine, ochre-gold, magenta-plum & crimson chimney palettes
          float palIdx = fract(vSeed * 4.93);
          vec3 sCol = mix(vec3(0.80, 0.26, 0.10), vec3(0.88, 0.58, 0.12), fract(palIdx * 2.8));
          if (palIdx > 0.60) sCol = vec3(0.66, 0.18, 0.58);
          if (palIdx > 0.82) sCol = vec3(0.94, 0.72, 0.16);
          alb = mix(sCol, uCoralB * 0.82, 0.24) * (0.52 + 0.68 * medium.relief) * (0.72 + 0.28 * fine.relief);
          vertAo = vAo * vAo;
          specStrength = 0.22;
          bumpScale = 1.25;
          bioFlu = 0.42;
        } else if (uMatType == 5) {
          // Staghorn corals & sea fans: ruby, vermilion, amber-sunburst, fuchsia & lavender
          float palIdx = fract(vSeed * 6.19);
          vec3 cCol = mix(vec3(0.92, 0.14, 0.18), vec3(0.96, 0.28, 0.50), fract(palIdx * 3.6));
          if (palIdx > 0.48) cCol = vec3(0.96, 0.48, 0.10);
          if (palIdx > 0.72) cCol = vec3(0.95, 0.74, 0.14);
          if (palIdx > 0.86) cCol = vec3(0.60, 0.24, 0.88);
          alb = mix(cCol, mix(uCoralA, uCoralB, fract(palIdx * 2.2)), 0.30);
          alb *= (0.48 + 0.74 * medium.relief) * (0.52 + 0.82 * vAo * vAo);
          alb = mix(alb, vec3(1.0, 0.88, 0.68), smoothstep(0.80, 1.0, vAo) * 0.36);
          bioFlu = 0.62;
          specStrength = 0.26;
          bumpScale = 1.32;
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
          vertAo = 0.45 + 0.55 * vAo;
          bioFlu = 0.28;
          specStrength = 0.42;
          bumpScale = 0.35;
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
          float band = 0.5 + 0.5 * cos(length(vObjPos.xz) * 28.0 + medium.relief * 3.0);
          alb = mix(baseCol, stripeCol, band * 0.62) * (0.72 + 0.34 * vAo);
          bioFlu = 0.16;
          specStrength = 0.72;
          bumpScale = 0.45;
        }

        // Attenuate high-frequency tangent normal bumps with distance to stop distant pixel shimmer on phones
        float distBumpFade = mix(1.0, 0.24, smoothstep(22.0, 78.0, dist));
        vec3 microNormal = (coarse.tangentN * 0.74 + medium.tangentN * 0.58 + fine.tangentN * 0.38 * smoothstep(42.0, 12.0, dist)) * bumpScale * distBumpFade;
        vec3 N = normalize(n0 + microNormal + vec3(0.72 * sandRipple, ledgeNotch, 0.40 * sandRipple));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        float sunVis = mix(0.24, 1.0, terrainShadow(vWorldPos + n0 * 0.38));
        vec3 irradiance = sunEnergy(vWorldPos.y, zoneBlend) * sunVis;
        vec3 causticRGB = sampleCausticsRGB(vWorldPos, dist);
        float ndl = sat(dot(N, L));
        float creviceAo = smoothstep(0.16, 0.66, reliefVal);

        vec3 indirect = (ambientWater(vWorldPos, N, skyOpen, zoneBlend) + sideWater(vWorldPos, N, skyOpen, zoneBlend)) * vertAo * mix(0.46, 1.0, creviceAo);
        // Full sunlit daylight across all depths + silky shallow-only caustic shimmer on upward stones & ledges
        float topCausticMask = smoothstep(0.30, 0.78, n0.y) * smoothstep(0.16, 0.55, dot(n0, L));
        vec3 causticHit = causticRGB * topCausticMask;
        vec3 direct = irradiance * ndl * (2.20 + causticHit * 2.15);
        float fluExcite = dot(direct + indirect, vec3(0.15, 0.46, 0.42)) + uNightMix * 0.12 * (0.55 + 0.45 * sin(uTime * 1.15 + vSeed * 21.0));
        vec3 color = alb * (direct + indirect) + alb * bioFlu * fluExcite;

        // Wet underwater specular highlight & grazing sky-water Fresnel sheen
        vec3 halfVec = normalize(V + L);
        float shininess = mix(12.0, 64.0, specStrength);
        color += irradiance * (0.48 + causticHit * 0.85) * pow(max(sat(dot(N, halfVec)), 1e-4), shininess) * specStrength * ndl * 1.35;
        float fresnel = pow(max(1.0 - sat(dot(N, V)), 1e-4), 3.0);
        color += ambientWater(vWorldPos, reflect(-V, N), skyOpen, zoneBlend) * vertAo * (0.10 + specStrength * 0.8) * 0.52 * fresnel;
        color += applyDiveTorch(vWorldPos, N, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, zoneBlend), 1.0);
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

      // Analytic domain-warped multi-directional fluid wave gradient (silky curves, zero distant capillary shimmer)
      vec2 fluidWaveSlope(vec2 p, float t, float capFade) {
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
        grad += d3 * cos(dot(q, d3) * 1.08 - t * 2.35 + 4.1) * 0.13 * mix(0.25, 1.0, capFade);
        grad += d4 * cos(dot(q, d4) * 1.75 + t * 2.85 + 0.9) * 0.09 * capFade;
        grad += d5 * cos(dot(q, d5) * 2.85 - t * 3.40 + 3.2) * 0.055 * capFade * capFade;
        return grad;
      }

      void main() {
        vec3 toSurf = vWorldPos - cameraPosition;
        float dist = length(toSurf);
        vec3 rayDir = toSurf / max(dist, 1e-4);
        float detailFade = smoothstep(195.0, 36.0, dist);
        float capFade = smoothstep(92.0, 28.0, dist);

        vec2 slope = fluidWaveSlope(vWorldPos.xz, uTime, capFade) * detailFade;
        vec3 surfN = normalize(vec3(-slope.x * 0.72, -1.0, -slope.y * 0.72));

        // Snell's window & total internal reflection across water-to-air boundary (n_water / n_air = 1.333)
        const float IOR_RATIO = 1.333;
        float cosThetaI = sat(dot(rayDir, -surfN));
        float cos2ThetaT = 1.0 - (IOR_RATIO * IOR_RATIO) * (1.0 - cosThetaI * cosThetaI);
        float snellAperture = smoothstep(0.0, 0.25, cos2ThetaT);
        vec3 refracted = refract(rayDir, surfN, IOR_RATIO);
        float sunAlign = max(dot(refracted, uSunDir), 0.0);
        float schlick = pow(max(1.0 - sqrt(max(cos2ThetaT, 0.0)), 1e-4), 5.0);

        float rippleShad = mix(1.0, cloudShadow(vWorldPos), 0.65);
        float waveSheen = clamp(1.0 + 1.65 * (slope.x * 0.62 - slope.y * 0.78), 0.42, 2.15);
        vec3 daySky = (
          vec3(0.16, 0.66, 0.98) * 1.16 * waveSheen * rippleShad +
          uSunCol * 0.86 * (pow(max(sunAlign, 1e-4), 50.0) * 1.15 + pow(max(sunAlign, 1e-4), 310.0) * 8.8)
        );
        vec3 nightSky = (
          vec3(0.075, 0.16, 0.30) * clamp(1.0 + 1.45 * (slope.x * 0.62 - slope.y * 0.78), 0.50, 1.85) +
          vec3(0.55, 0.76, 1.0) * (pow(max(sunAlign, 1e-4), 38.0) * 0.80 + pow(max(sunAlign, 1e-4), 260.0) * 3.8) +
          vec3(0.06, 0.24, 0.32) * smoothstep(0.28, 0.92, vWaveOffset + 0.5) * 0.20
        );
        vec3 transmittedSky = mix(daySky, nightSky, uNightMix) * (1.0 - schlick);

        float zoneBlend = sampleTerrainData(vWorldPos.xz).a * 0.42;
        vec3 tirRay = reflect(rayDir, surfN);
        vec3 totalInternalRefl = fogInScatter(vWorldPos, tirRay, 270.0, zoneBlend) * mix(1.10, 0.82, uNightMix);
        vec3 outColor = mix(totalInternalRefl, transmittedSky, snellAperture);
        outColor += applyDiveTorch(vWorldPos, surfN, vec3(0.18, 0.34, 0.45), rayDir) * 0.45;

        gl_FragColor = vec4(applyOceanFogAndSonar(outColor, vWorldPos, zoneBlend), 1.0);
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

      attribute vec4 aCurve; // x: yaw, y: tilt, z: width, w: elevation
      attribute vec4 aProps; // x: speciesId (0..7), y: varA, z: varB, w: droopBias

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec4 vBotanical; // x: glimmerFlag, y: translucency, z: sheenMix, w: bioEmit
      varying vec2 vSeeds;

      // Dual non-orthogonal tidal current field for organic kelp & seaweed drift
      vec2 currentDrift(vec2 xz, float elev, float t) {
        float phaseA = dot(xz, vec2(0.042, -0.024)) + elev * 0.11;
        float phaseB = dot(xz, vec2(-0.029, 0.037)) + elev * 0.085;
        float flex = 0.021 * pow(max(elev, 0.01), 1.22);
        vec2 swell = vec2(sin(t * 0.58 + phaseA), cos(t * 0.44 + phaseB));
        vec2 eddy = vec2(cos(t * 1.18 + phaseB * 2.1), sin(t * 0.96 - phaseA * 1.8));
        return flex * (swell + 0.32 * eddy);
      }

      void main() {
        #ifdef USE_INSTANCING
          vec3 origin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float len = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        #else
          vec3 origin = vec3(0.0);
          float len = 1.0;
        #endif

        float sp = floor(aProps.x + 0.5);
        float maxRange = (sp > 4.5 && sp < 5.5 || sp > 6.5) ? 102.0 : 152.0;
        float camDist = distance(origin, cameraPosition);
        if (camDist > maxRange || dot(origin - cameraPosition, uCamFwd) < -10.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        float u = uv.x;
        float v = uv.y;
        float t = uTime;
        float sA = aProps.y;
        float sB = aProps.z;
        float elev = aCurve.w;

        // Orthonormal local frond basis oriented along yaw + zenith tilt
        float cosYaw = cos(aCurve.x);
        float sinYaw = sin(aCurve.x);
        float cosTilt = cos(aCurve.y);
        float sinTilt = sin(aCurve.y);

        vec3 growDir = vec3(sinTilt * cosYaw, cosTilt, sinTilt * sinYaw);
        vec3 archAxis = vec3(cosTilt * cosYaw, -sinTilt, cosTilt * sinYaw);
        vec3 latAxis = vec3(-sinYaw, 0.0, cosYaw);

        // Distinct botanical palettes & silhouette curves per underwater flora class
        vec3 baseTint = vec3(0.10, 0.16, 0.035);
        vec4 bot = vec4(0.24, 0.88, 0.0, 0.0);
        float tipTaper = 0.52;
        float bladeFullness = 0.42;
        float waveAmp = 1.1;
        float pulseRate = 1.0;

        if (sp < 0.5) {
          // Giant sunlit golden-olive & amber kelp fronds
          baseTint = mix(vec3(0.11, 0.17, 0.032), vec3(0.06, 0.13, 0.052), sA);
          baseTint = mix(baseTint, vec3(0.38, 0.26, 0.04), step(0.58, sB));
          baseTint = mix(baseTint, vec3(0.40, 0.15, 0.07), step(0.85, sA));
          bot = vec4(0.26, 0.90, 0.0, 0.0);
          tipTaper = 0.48;
          bladeFullness = 0.36;
          waveAmp = 1.25;
        } else if (sp < 1.5) {
          // Fibrous braided kelp stipe stalks
          baseTint = vec3(0.13, 0.12, 0.042);
          bot = vec4(0.0, 0.22, 0.0, 0.0);
          tipTaper = 0.08;
          bladeFullness = 0.14;
          waveAmp = 0.22;
          pulseRate = 0.35;
        } else if (sp < 2.5) {
          // Coral-rose, sea-jade & sunlit ochre ribbon seaweeds
          baseTint = mix(vec3(0.06, 0.25, 0.19), vec3(0.48, 0.15, 0.24), smoothstep(0.32, 0.74, sA));
          baseTint = mix(baseTint, vec3(0.56, 0.40, 0.07), step(0.72, sB));
          bot = vec4(0.12, 0.96, 0.30, 0.0);
          tipTaper = 0.44;
          bladeFullness = 0.38;
          waveAmp = 1.40;
        } else if (sp < 3.5) {
          // Iridescent twilight-plum & oceanic-teal broad fronds
          baseTint = mix(vec3(0.05, 0.10, 0.14), vec3(0.16, 0.06, 0.22), sA);
          baseTint = mix(baseTint, vec3(0.34, 0.12, 0.28), step(0.66, sB));
          bot = vec4(0.28, 0.86, 0.72, 0.05);
          tipTaper = 0.62;
          bladeFullness = 0.56;
          waveAmp = 1.48;
        } else if (sp < 4.5) {
          // Flame-amber & scarlet gorgonian frond fans
          baseTint = mix(vec3(0.44, 0.22, 0.03), vec3(0.66, 0.40, 0.06), sA);
          baseTint = mix(baseTint, vec3(0.68, 0.14, 0.16), step(0.64, sB));
          bot = vec4(0.20, 0.95, 0.16, 0.0);
          tipTaper = 0.50;
          bladeFullness = 0.44;
          waveAmp = 1.15;
        } else if (sp < 5.5) {
          // Luminous fuchsia & amethyst reef carpet turf
          baseTint = mix(vec3(0.86, 0.09, 0.44), vec3(0.60, 0.14, 0.84), step(0.60, sA));
          baseTint = mix(baseTint, vec3(0.95, 0.26, 0.28), step(0.75, sB));
          bot = vec4(0.24, 0.84, 0.0, 0.32);
          tipTaper = 0.58;
          bladeFullness = 0.54;
          pulseRate = 1.8;
        } else if (sp < 6.5) {
          // Trailing crimson & vermilion cliff drapes
          baseTint = mix(vec3(0.84, 0.17, 0.15), vec3(0.95, 0.44, 0.25), sA);
          bot = vec4(0.12, 0.98, 0.0, 0.15);
          tipTaper = 0.42;
          bladeFullness = 0.34;
          waveAmp = 1.32;
        } else {
          // Sunlit emerald, lime-gold & rose seagrass blades
          baseTint = mix(vec3(0.09, 0.44, 0.27), vec3(0.44, 0.50, 0.09), sA);
          baseTint = mix(baseTint, vec3(0.50, 0.18, 0.28), step(0.80, sB));
          bot = vec4(0.16, 0.90, 0.22, 0.06);
          tipTaper = 0.56;
          bladeFullness = 0.48;
        }

        float seedMix = fract(sA * 47.31 + sB * 19.83 + aCurve.x * 0.71);
        bot.x = step(seedMix, bot.x);

        // Smooth quadratic cantilever bend + traveling ribbon undulation along length v
        float droop = (aProps.w - 0.34) * 1.15 + 0.12 * sin(t * (0.75 + sA * 0.9) * pulseRate + sB * 31.4 + elev * 0.22);
        float ripplePhase = v * (3.6 + 4.4 * sB) + sA * 24.0 + t * 1.25;
        float lateralWave = sin(ripplePhase) * 0.10 * waveAmp * v;
        float lateralSlope = cos(ripplePhase) * 0.10 * waveAmp * v * (3.6 + 4.4 * sB) + sin(ripplePhase) * 0.10 * waveAmp;

        vec3 spinePt = origin + len * (growDir * (v - 0.16 * droop * droop * v * v * v) + archAxis * (0.48 * droop * v * v + lateralWave));
        vec3 tang = normalize(growDir * (1.0 - 0.48 * droop * droop * v * v) + archAxis * (0.96 * droop * v + lateralSlope));
        vec3 faceN = normalize(cross(latAxis, tang));
        vec3 sideVec = normalize(cross(tang, faceN));

        // Gentle helical twist along frond stem
        float twistAng = (sA - 0.5) * 2.1 * v + 0.22 * v * sin(t * 0.85 + sB * 16.0);
        float ct = cos(twistAng);
        float st = sin(twistAng);
        vec3 bladeRight = sideVec * ct + faceN * st;
        vec3 bladeNormal = faceN * ct - sideVec * st;

        // Botanical leaf-profile width envelope (broad near mid-base, tapering gracefully to tip)
        float vSafe = clamp(v, 0.001, 0.999);
        float leafProfile = pow(max(sin(3.14159 * pow(vSafe, tipTaper)), 1e-4), bladeFullness);
        float nearDetail = 1.0 - smoothstep(24.0, 44.0, camDist);
        float lodFade = (1.0 - smoothstep(maxRange * 0.78, maxRange, camDist)) * smoothstep(0.5, 1.9, distance(spinePt, cameraPosition));

        // Scalloped marginal ruffle on close-up kelp edges
        float edgeRuffle = sin(v * 11.5 + sB * 27.0 + t * 0.72) * aCurve.z * 0.30 * u * sin(3.14159 * vSafe) * nearDetail;
        vec3 wp = spinePt + bladeRight * (u * lodFade * aCurve.z * 0.52 * leafProfile) + bladeNormal * edgeRuffle;

        // Include distance from anchor root so wall moss & cliff drapes also sway gently in current
        vec2 drift = currentDrift(origin.xz, elev + length(wp - origin) * 0.95, t);
        wp.x += drift.x;
        wp.z += drift.y;

        vWorldPos = wp;
        vNormal = normalize(bladeNormal + bladeRight * u * 0.48 - tang * cos(v * 11.5 + sB * 27.0 + t * 0.72) * u * 0.55 * nearDetail);
        vUv = vec2(u, v);
        vColor = baseTint;
        vBotanical = bot;
        vSeeds = vec2(sA, sB);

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
      varying vec4 vBotanical;
      varying vec2 vSeeds;

      vec3 biolumeAccent(float t) {
        if (t < 0.28) return vec3(0.98, 0.68, 0.14);
        if (t < 0.58) return vec3(0.18, 0.96, 0.34);
        if (t < 0.82) return vec3(0.24, 0.86, 0.98);
        return vec3(0.96, 0.36, 0.82);
      }

      void main() {
        float dist = length(vWorldPos - cameraPosition);
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = uSunDir;
        vec3 causticRGB = sampleCausticsRGB(vWorldPos, dist);
        vec4 veinTex = texture2D(uDetailTex, vec2(vUv.x * 0.16 + vSeeds.x * 2.9, vUv.y * 0.72 + vSeeds.y * 4.3));

        vec4 tData = sampleTerrainData(vWorldPos.xz);
        float skyOpen = tData.b;
        float zoneBlend = tData.a * 0.45;

        // Midrib spine brightening + subtle transverse kelp corrugation
        float ribShade = 0.68 + 0.32 * smoothstep(0.0, 0.22, abs(vUv.x));
        float tipGrad = mix(0.54, 1.14, vUv.y);
        float corrug = 1.0 - 0.32 * smoothstep(28.0, 7.0, dist) * smoothstep(0.55, 1.0, sin(vUv.y * 34.0 - abs(vUv.x) * 6.0 + vSeeds.x * 31.0));
        vec3 alb = vColor * ribShade * tipGrad * corrug * (0.58 + 0.84 * veinTex.b) * (0.70 + 0.58 * veinTex.a);

        // Opalescent thin-film sheen on iridescent fronds
        float ndv = sat(dot(n, V));
        vec3 opal = 0.5 + 0.5 * cos(6.28318 * (vec3(0.05, 0.38, 0.72) + ndv * 0.95 + vSeeds.x * 0.28 + vUv.y * 0.45));
        alb = mix(alb, alb * 0.55 + opal * vec3(0.20, 0.18, 0.38), vBotanical.z * (1.0 - ndv) * 0.78);

        float sunVis = mix(0.46, 1.0, terrainShadow(vWorldPos + L * 0.32));
        vec3 irradiance = sunEnergy(vWorldPos.y, zoneBlend) * sunVis;
        float ndl = dot(n, L);

        // Subsurface sunlit leaf transmission when looking toward the sun
        float backScatter = (max(-ndl, 0.0) * 0.82 + 0.18) * vBotanical.y;
        vec3 subTint = alb * mix(vec3(1.0), vec3(1.44, 1.36, 0.72), sat(vBotanical.y) * (1.0 - vBotanical.z));
        vec3 ambFill = (
          ambientWater(vWorldPos, n, skyOpen, zoneBlend) +
          ambientWater(vWorldPos, -n, skyOpen, zoneBlend) * vBotanical.y * 0.50 * vec3(1.08, 1.14, 0.74) +
          sideWater(vWorldPos, n, skyOpen, zoneBlend) * 0.55
        ) * mix(0.52, 1.0, vUv.y);

        vec3 color = irradiance * (1.28 + causticRGB * 1.25) * (alb * max(ndl, 0.0) + subTint * backScatter) + alb * ambFill;
        vec3 H = normalize(V + L);
        color += irradiance * pow(max(sat(dot(n, H)), 1e-4), 34.0) * (0.40 + opal * vBotanical.z * 1.8);
        color += ambFill * opal * vBotanical.z * pow(max(1.0 - ndv, 1e-4), 2.8) * 1.35;
        color += irradiance * subTint * vBotanical.y * pow(max(sat(dot(-V, L)), 1e-4), 3.4) * 1.12;
        color += alb * vBotanical.w * (0.48 + 2.4 * dot(ambFill + irradiance * 0.28, vec3(0.14, 0.46, 0.44)));

        // Soft ambient bioluminescent kelp pearls & nocturnal frond glow
        float twinkle = pow(max(0.5 + 0.5 * sin(uTime * (0.45 + vSeeds.y * 0.85) + vSeeds.x * 58.0), 1e-4), 3.0);
        float moteBand = smoothstep(0.20, 0.0, abs(vUv.y - (0.32 + 0.48 * vSeeds.y))) * (1.0 - vUv.x * vUv.x);
        vec3 accentCol = biolumeAccent(hash1(vSeeds.x * 17.3 + vSeeds.y * 53.1));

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

        color += alb * vBotanical.x * kelpAmbGlow * mix(0.45, 1.0, vUv.y);
        color += pearlHue * pearlMask * pearlPulse * (0.12 + 0.26 * uNightMix);
        color += accentCol * vBotanical.x * (0.04 + twinkle * 0.26) * moteBand * (0.18 + 0.22 * uNightMix);
        color += alb * vBotanical.w * (0.12 + uNightMix * 0.14);
        color += applyDiveTorch(vWorldPos, n, alb + pearlHue * pearlMask * 0.4, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, zoneBlend), 1.0);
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

      attribute vec4 aOrigin; // xyz: anchor, w: heightAboveBed
      attribute vec4 aMeta;   // x: seed, y: hue, z: size, w: unused

      varying vec2 vUv;
      varying vec3 vColor;

      vec3 planktonPalette(float h) {
        vec3 warmAmber = vec3(0.86, 0.62, 0.20);
        vec3 seaMint = vec3(0.20, 0.88, 0.52);
        vec3 cyanGlow = vec3(0.24, 0.80, 0.96);
        vec3 orchid = vec3(0.86, 0.40, 0.78);
        if (h < 0.33) return mix(warmAmber, seaMint, h * 3.0);
        if (h < 0.66) return mix(seaMint, cyanGlow, (h - 0.33) * 3.0);
        return mix(cyanGlow, orchid, (h - 0.66) * 3.0);
      }

      void main() {
        float t = uTime;
        float elev = max(aOrigin.w, 0.01);
        float swayPhase = dot(aOrigin.xz, vec2(0.042, -0.024)) + elev * 0.11;
        float swayAmp = 0.021 * pow(elev, 1.22);
        vec3 pos = aOrigin.xyz + vec3(
          swayAmp * sin(t * 0.58 + swayPhase) + 0.14 * cos(t * 0.65 + aMeta.x * 37.0),
          0.11 * sin(t * 0.82 + aMeta.x * 53.0),
          swayAmp * cos(t * 0.44 + swayPhase) + 0.14 * sin(t * 0.72 + aMeta.x * 61.0)
        );

        float dist = length(pos - cameraPosition);
        if (dist > 82.0 || dot(pos - cameraPosition, uCamFwd) < -2.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        float shimmer = pow(0.5 + 0.5 * sin(t * (0.42 + 0.52 * fract(aMeta.x * 13.7)) + aMeta.x * 84.0), 2.5);
        float baseR = aMeta.z * mix(0.86, 1.08, uNightMix);
        float pxRadius = clamp(baseR, dist * 0.0019, dist * 0.0036);
        vec3 wp = pos + (uCamRight * position.x + uCamUp * position.y) * pxRadius;

        float areaComp = aMeta.z / max(pxRadius, 1e-4);
        vUv = position.xy;
        float nightGain = mix(0.48, 1.08, uNightMix);
        vColor = planktonPalette(aMeta.y) * (0.26 + shimmer * 0.48) * areaComp * areaComp * exp(-0.029 * dist) * smoothstep(0.6, 2.0, dist) * 3.0 * nightGain;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 > 1.0) discard;
        float glow = exp(-r2 * 5.8) * (1.0 - smoothstep(0.64, 1.0, r2));
        gl_FragColor = vec4(min(vColor * glow, vec3(7.0)), 1.0);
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

      attribute vec4 aVentPos;  // xyz: vent anchor, w: radius
      attribute vec4 aVentMeta; // x: phase01, y: riseSpeed, z: columnHeight, w: swayAmp

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vRadius;

      void main() {
        float t = uTime;
        float cycle = fract(t * aVentMeta.y / max(aVentMeta.z, 1.0) + aVentMeta.x);
        float riseY = cycle * aVentMeta.z;
        float spiralR = aVentMeta.w * (0.35 + riseY * 0.04);
        float spiralAng = t * 1.55 + aVentMeta.x * 42.0 + riseY * 0.52;

        vec3 p = aVentPos.xyz + vec3(
          cos(spiralAng) * spiralR + sin(riseY * 0.17 + aVentMeta.x * 11.0) * aVentMeta.w * 1.6,
          riseY,
          sin(spiralAng * 0.85) * spiralR + cos(riseY * 0.14 + aVentMeta.x * 8.0) * aVentMeta.w * 1.6
        );

        if (distance(p, cameraPosition) > 132.0 || dot(p - cameraPosition, uCamFwd) < -2.0) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          return;
        }

        // Boyle's law slight expansion as hydrostatic pressure drops near the surface
        float expand = 0.62 + 0.58 * cycle;
        float appearFade = smoothstep(0.0, 0.04, cycle) * smoothstep(0.0, -1.4, p.y);
        float rad = aVentPos.w * expand * appearFade;
        vec3 wp = p + (uCamRight * position.x + uCamUp * position.y) * rad;

        vUv = position.xy;
        vWorldPos = p;
        vPhase = aVentMeta.x;
        vRadius = rad;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vPhase;
      varying float vRadius;

      void main() {
        // Larger bubbles gently flatten & oscillate as they ascend through water
        float deformWeight = smoothstep(0.045, 0.20, vRadius);
        float squash = 1.0 + deformWeight * 0.075 * sin(uTime * 4.4 + vPhase * 36.0);
        vec2 p = vec2(vUv.x / squash, vUv.y * squash);
        float radial = length(p);
        if (radial > 0.96) discard;

        // Reconstruct spherical normal on bubble meniscus for physical Fresnel & specular glints
        float nz = sqrt(max(0.0, 0.9216 - radial * radial));
        vec3 bNorm = normalize(vec3(p.x, p.y, nz));
        float fresnel = pow(max(1.0 - bNorm.z, 0.0), 2.6);

        vec3 skyRefl = fogInScatter(vWorldPos, vec3(0.0, 1.0, 0.0), 75.0, 0.0) * 1.45;
        vec3 bedRefl = fogInScatter(vWorldPos, vec3(0.0, -1.0, 0.0), 75.0, 0.0);
        vec3 sunIrr = sunEnergy(vWorldPos.y, 0.0);

        float keyGlint = pow(max(dot(bNorm, normalize(vec3(-0.42, 0.54, 0.72))), 0.0), 26.0);
        float fillGlint = pow(max(dot(bNorm, normalize(vec3(0.48, -0.46, 0.74))), 0.0), 18.0) * 0.45;
        float glint = keyGlint + fillGlint;

        // Subtle soap-bubble thin-film iridescence around outer Fresnel ring
        vec3 thinFilm = vec3(0.75, 0.94, 1.0) + 0.16 * cos(6.28318 * (fresnel * 1.4 + vec3(0.0, 0.33, 0.67)));
        vec3 shellCol = mix(bedRefl, skyRefl, smoothstep(-0.45, 0.75, bNorm.y)) * (0.48 + 1.25 * fresnel) * thinFilm + sunIrr * glint * 1.65;

        float edgeSoft = 1.0 - smoothstep(0.86, 0.96, radial);
        float alpha = edgeSoft * sat(0.09 + fresnel * 0.86 + glint * 0.85);

        vec3 toCam = vWorldPos - cameraPosition;
        float d = length(toCam);
        float vis = exp(-uSigma.g * d) * smoothstep(0.9, 2.6, d);
        shellCol = shellCol * vis + fogInScatter(cameraPosition, toCam / max(d, 1e-4), d, 0.0) * (1.0 - vis);
        gl_FragColor = vec4(min(shellCol, vec3(8.0)), alpha * mix(0.32, 1.0, vis));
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
        float scale = aParam.z;
        float ang = t * aParam.y + aParam.x;

        // Smooth figure-8 gliding ellipse synchronized with world creature collision bounds
        vec3 center = aOrbit.xyz + vec3(R * cos(ang), 2.4 * sin(2.0 * ang + aParam.w), R * 0.72 * sin(ang));
        vec3 fwd = normalize(vec3(-R * sin(ang), 4.8 * cos(2.0 * ang + aParam.w), R * 0.72 * cos(ang))) * sign(aParam.y);
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
        vec3 up = cross(fwd, right);

        // Graceful hydrodynamic banking into the turn
        float roll = -0.24 * sign(aParam.y);
        float cr = cos(roll);
        float sr = sin(roll);
        vec3 bankedR = right * cr + up * sr;
        vec3 bankedU = up * cr - right * sr;

        // Traveling sinusoidal pectoral hydrofoil wingbeat from shoulder to tip
        float span = aSpan;
        float absSpan = abs(span);
        float wavePhase = t * 1.42 + aParam.w * 4.7 - absSpan * 1.45;
        float wingAmp = 0.34 * pow(max(absSpan, 1e-4), 1.48);
        float bodyHeave = -0.08 * sin(t * 1.42 + aParam.w * 4.7);

        vec3 localP = position;
        localP.y += wingAmp * sin(wavePhase) + bodyHeave;

        // Whip tail gentle lateral oscillation behind body
        float tailWeight = smoothstep(-0.45, -1.85, localP.z) * (1.0 - smoothstep(0.0, 0.04, absSpan));
        localP.x += tailWeight * sin(t * 1.05 + localP.z * 2.4 + aParam.w) * 0.14;

        // Analytic partial derivative dY/dX to rotate local normal cleanly with flapping wing
        float dYdSpan = (
          0.34 * 1.48 * pow(max(absSpan, 0.002), 0.48) * sin(wavePhase) -
          wingAmp * 1.45 * cos(wavePhase)
        ) * sign(span);
        vec3 localN = normalize(vec3(normal.x - dYdSpan * normal.y, normal.y + dYdSpan * normal.x, normal.z));

        vec3 wp = center + (bankedR * localP.x + bankedU * localP.y + fwd * localP.z) * scale;
        vWorldPos = wp;
        vWorldNormal = normalize(bankedR * localN.x + bankedU * localN.y + fwd * localN.z);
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
        vec3 causticRGB = sampleCausticsRGB(vWorldPos, dist);
        vec4 skinTex = texture2D(uDetailTex, vObjPos.xz * 0.85 + vec2(vSeed * 0.37, vSeed * 0.61));
        vec3 n = normalize(vWorldNormal + vec3(skinTex.r - 0.5, 0.0, skinTex.g - 0.5) * 0.36);

        vec3 L = uSunDir;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float zoneBlend = sampleTerrainData(vWorldPos.xz).a * 0.42;

        // Natural oceanic manta ray dorsal/ventral coloration & chevron shoulder markings
        float dorsalMask = smoothstep(-0.14, 0.18, normalize(vWorldNormal).y);
        float absX = abs(vObjPos.x);

        // Five ventral gill slits paired along thoracic underside
        float gillBand = smoothstep(0.075, 0.015, abs(absX - 0.14)) *
          smoothstep(0.02, 0.10, vObjPos.z) *
          smoothstep(0.32, 0.24, vObjPos.z) *
          smoothstep(0.15, 0.85, sin(vObjPos.z * 96.0));

        vec3 ventral = vec3(0.34, 0.42, 0.48) * (0.72 + 0.42 * skinTex.b) * (1.0 - 0.62 * gillBand);
        float darkWingBorder = smoothstep(0.48, 0.88, absX + skinTex.a * 0.25) + smoothstep(-0.12, -0.38, vObjPos.z) * 0.65;
        ventral = mix(ventral, vec3(0.07, 0.11, 0.16), sat(darkWingBorder));

        vec3 dorsal = vec3(0.055, 0.095, 0.145) + vec3(0.09, 0.15, 0.20) * smoothstep(0.48, 0.78, skinTex.a);
        // Distinct silver-white chevron shoulder blazes characteristic of Mobula birostris
        float chevronDist = abs((absX - 0.24) * 3.2 - (vObjPos.z - 0.08) * 1.8) + abs(vObjPos.z - 0.12) * 3.8;
        float chevron = smoothstep(0.45, 0.12, chevronDist) * smoothstep(0.06, 0.14, absX);
        dorsal = mix(dorsal, vec3(0.44, 0.56, 0.64), chevron * 0.78);

        vec3 alb = mix(ventral, dorsal, dorsalMask);

        vec3 irradiance = sunEnergy(vWorldPos.y, zoneBlend) * mix(0.55, 1.0, terrainShadow(vWorldPos + n * 0.4));
        float ndv = sat(dot(n, V));
        vec3 sheenCol = mix(vec3(0.16, 0.42, 0.68), vec3(0.38, 0.26, 0.62), smoothstep(0.2, 0.85, skinTex.a));
        vec3 bounceN = vec3(n.x, abs(n.y) * 0.52 + 0.28, n.z);

        vec3 color = alb * (
          irradiance * sat(dot(n, L)) * (1.32 + causticRGB * 1.10) +
          ambientWater(vWorldPos, bounceN, 1.0, zoneBlend) * 1.12 +
          sideWater(vWorldPos, n, 1.0, zoneBlend) * 0.75
        );
        color += sheenCol * pow(1.0 - ndv, 2.4) * (0.14 + 0.20 * skinTex.b) * (1.0 - dorsalMask * 0.25);
        color += irradiance * pow(max(sat(dot(n, normalize(V + L))), 1e-4), 32.0) * 0.48 * (0.45 + causticRGB * 0.75);
        color += applyDiveTorch(vWorldPos, n, alb, V);

        gl_FragColor = vec4(applyOceanFogAndSonar(color, vWorldPos, zoneBlend), 1.0);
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
        float rad = aOrbit.w;
        float scale = aParam.z;
        float ang = t * aParam.y + aParam.x;

        // Playful porpoising dive trajectory along canyon corridor (synced with creature collision bounds)
        vec3 pathPos = aOrbit.xyz + vec3(rad * cos(ang), 3.4 * sin(2.0 * ang + aParam.w), rad * 0.68 * sin(ang));
        vec3 fwd = normalize(vec3(-rad * sin(ang), 6.8 * cos(2.0 * ang + aParam.w), rad * 0.68 * cos(ang))) * sign(aParam.y);
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
        vec3 dorsal = cross(fwd, side);

        float rollAng = -0.34 * sign(aParam.y);
        float cRoll = cos(rollAng);
        float sRoll = sin(rollAng);
        vec3 bankedSide = side * cRoll + dorsal * sRoll;
        vec3 bankedUp = dorsal * cRoll - side * sRoll;

        // Dorsoventral vertical tailbeat undulation along flexible posterior body
        float fl = clamp(aFlex, 0.0, 1.15);
        float fp = t * 4.8 + aParam.w * 7.0 - fl * 3.4;
        float amp = 0.24 * pow(max(fl, 1e-4), 1.45);
        float dy = amp * sin(fp);
        float dDyDz = -0.24 * 3.4 * pow(max(fl, 1e-4), 1.45) * cos(fp);

        vec3 localP = position;
        localP.y += dy;
        vec3 localN = normalize(vec3(normal.x, normal.y, normal.z - dDyDz * normal.y * 0.45));

        vec3 wp = pathPos + (bankedSide * localP.x + bankedUp * localP.y + fwd * localP.z) * scale;
        vWorldPos = wp;
        vWorldNormal = normalize(bankedSide * localN.x + bankedUp * localN.y + fwd * localN.z);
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
        vec3 color = alb * (E * ndl * (1.32 + ca * 1.10) + ambientWater(vWorldPos, n, skyOpen, z) * 1.25 + sideWater(vWorldPos, n, skyOpen, z) * 0.7);
        color += E * pow(max(sat(dot(n, normalize(V + L))), 1e-4), 48.0) * 1.1 * (0.45 + ca * 0.7);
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
        float seed = aParam.x;
        // Deterministic quasi-random offsets per fish within its school
        vec3 jitter = fract(vec3(seed * 0.75487, seed * 0.56984, seed * 0.43016) * 29.3 + vec3(0.13, 0.41, 0.77));
        float rad = aOrbit.w;
        float t = uTime;
        float orbitAng = t * aParam.y + aParam.w * 6.28318 + (jitter.x - 0.5) * (20.0 / max(rad, 4.0));
        float divePhase = aParam.w * 13.0;

        vec3 pathPos = aOrbit.xyz + vec3(rad * cos(orbitAng), 1.95 * sin(2.0 * orbitAng + divePhase), rad * 0.65 * sin(orbitAng));
        vec3 heading = normalize(vec3(-rad * sin(orbitAng), 3.9 * cos(2.0 * orbitAng + divePhase), rad * 0.65 * cos(orbitAng))) * sign(aParam.y);
        vec3 flank = normalize(cross(vec3(0.0, 1.0, 0.0), heading));
        vec3 dorsal = cross(heading, flank);

        vec3 flockOffset =
          flank * ((jitter.y - 0.5) * 5.2 + 0.48 * sin(t * 0.72 + seed * 31.0)) +
          dorsal * ((jitter.z - 0.5) * 3.0 + 0.38 * cos(t * 0.64 + seed * 23.0));

        // Scatter smoothly away from diver so fish dart around mask instead of passing through camera
        vec3 centerPos = pathPos + flockOffset;
        vec3 fromPlayer = centerPos - uPlayerPos;
        float distP = length(fromPlayer);
        if (distP < 6.0) {
          vec3 pushDir = distP > 0.05 ? fromPlayer / distP : flank;
          float avoid = (1.0 - smoothstep(1.2, 6.0, distP)) * 4.6;
          centerPos += pushDir * avoid;
        }

        // Carangiform swimming propulsion: rigid head, increasing lateral tail-beat posteriorly
        float fishScale = aParam.z * (0.78 + 0.44 * jitter.z);
        vec3 localP = position * fishScale;
        float tailFlex = clamp((0.28 - position.x) / 0.85, 0.0, 1.0);
        localP.z += sin(t * 10.2 + seed * 43.0 - position.x * 6.2) * 0.14 * tailFlex * tailFlex * fishScale;

        vec3 wp = centerPos + heading * localP.x + dorsal * localP.y + flank * localP.z;
        vWorldPos = wp;
        vWorldNormal = normalize(heading * normal.x + dorsal * normal.y + flank * normal.z);
        vObjPos = position;
        vSeed = seed;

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
        float seed = aParam.x;
        vec3 jitter = fract(vec3(seed * 0.75487, seed * 0.56984, seed * 0.43016) * 29.3 + vec3(0.19, 0.47, 0.83));
        float t = uTime;
        float rad = aOrbit.w;
        float ang = t * aParam.y + aParam.w * 6.28318 + (jitter.x - 0.5) * 3.8;
        float ph = aParam.w * 11.0;

        vec3 pathPos = aOrbit.xyz + vec3(
          rad * cos(ang),
          0.95 * sin(2.0 * ang + ph) + 0.45 * sin(t * 2.1 + seed * 35.0),
          rad * 0.75 * sin(ang)
        );
        vec3 fwd = normalize(vec3(-rad * sin(ang), 1.9 * cos(2.0 * ang + ph), rad * 0.75 * cos(ang))) * sign(aParam.y);
        vec3 flank = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
        vec3 dorsal = cross(fwd, flank);

        vec3 swarmOff =
          flank * ((jitter.y - 0.5) * 2.4 + sin(t * 1.4 + seed * 42.0) * 0.28) +
          dorsal * ((jitter.z - 0.5) * 1.4 + cos(t * 1.2 + seed * 31.0) * 0.22);
        vec3 centerPos = pathPos + swarmOff;

        vec3 fromPlayer = centerPos - uPlayerPos;
        float distP = length(fromPlayer);
        if (distP < 3.6) {
          vec3 pushDir = distP > 0.05 ? fromPlayer / distP : flank;
          centerPos += pushDir * (1.0 - smoothstep(0.8, 3.6, distP)) * 2.5;
        }

        vec3 localP = position * aParam.z;
        float tailBend = smoothstep(0.04, -0.22, position.x);
        localP.y += sin(t * 15.0 + seed * 58.0 + position.x * 9.0) * 0.042 * tailBend * aParam.z;

        vec3 wp = centerPos + fwd * localP.x + dorsal * localP.y + flank * localP.z;
        vWorldPos = wp;
        vWorldNormal = normalize(fwd * normal.x + dorsal * normal.y + flank * normal.z);
        vObjPos = position;
        vSeed = seed;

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
      varying float vOpacity;
      varying float vTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        float t = uTime;
        const float CELL_SPAN = 38.0;
        vec3 drift = vec3(t * 0.18, -t * 0.06, t * 0.11);
        vec3 swirl = 0.42 * vec3(
          sin(t * 0.34 + aSeed.x * 48.0),
          cos(t * 0.26 + aSeed.y * 41.0),
          sin(t * 0.29 + aSeed.z * 55.0)
        );
        vec3 worldBase = aSeed.xyz * CELL_SPAN + drift + swirl;
        vec3 wrapped = cameraPosition + (fract((worldBase - cameraPosition) / CELL_SPAN + 0.5) - 0.5) * CELL_SPAN;

        float dist = length(wrapped - cameraPosition);
        float speckRad = 0.013 + 0.042 * aSeed.w * aSeed.w;
        float minPxRad = dist * 0.0012;
        float quadRad = max(speckRad, minPxRad);
        vec3 wp = wrapped + (uCamRight * position.x + uCamUp * position.y) * quadRad;

        float rangeFade = smoothstep(CELL_SPAN * 0.48, CELL_SPAN * 0.28, dist) * smoothstep(0.7, 2.4, dist);
        float surfFade = smoothstep(-0.25, -1.6, wrapped.y);
        float subPxFade = min(1.0, speckRad / max(minPxRad, 1e-4));
        float pulse = 0.65 + 0.35 * sin(t * (0.9 + aSeed.w * 1.7) + aSeed.x * 78.0);

        vUv = position.xy;
        vOpacity = rangeFade * surfFade * subPxFade * pulse;
        vTint = aSeed.w;
        vWorldPos = wrapped;
        vDist = dist;

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${OCEAN_COMMON_GLSL}

      varying vec2 vUv;
      varying float vOpacity;
      varying float vTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 > 1.0) discard;
        float disc = pow(1.0 - r2, 1.6);
        vec3 baseTint = mix(vec3(0.95, 0.98, 1.0), vec3(0.46, 0.96, 0.90), vTint);
        vec3 lit = (sunEnergy(vWorldPos.y, 0.0) * 0.72 + ambientWater(vWorldPos, vec3(0.0, 1.0, 0.0), 1.0, 0.0) * 0.40) * baseTint;
        float bioPlankton = uNightMix * smoothstep(0.72, 0.99, vTint) * 0.16;
        lit += vec3(0.18, 0.88, 0.92) * bioPlankton;
        vec3 outCol = lit * disc * vOpacity * exp(-uSigma.g * vDist);
        gl_FragColor = vec4(min(outCol, vec3(3.6)), 1.0);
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
  const rayScale = mobile ? 0.42 : 0.46;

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

      // Interleaved Gradient Noise (blue-noise spatial distribution — melts cleanly under blur with zero mobile grain)
      float pixelJitter(vec2 coord) {
        return fract(52.9829189 * fract(dot(coord, vec2(0.06711056, 0.00583715))));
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

        float maxDist = dp >= 0.99995 ? 112.0 : min(zEye * rl, 112.0);
        if (rd.y > 0.001) {
          maxDist = min(maxDist, max(0.0, -uCamPos.y / rd.y));
        }

        const int STEPS = 16;
        float dt = maxDist / float(STEPS);
        float jitter = pixelJitter(gl_FragCoord.xy);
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

          float mist = clamp(1.0 - (sampleOpen(p.xz) - 0.5) * 1.4, 0.28, 1.42);

          // Band-limit shaft texture frequencies by march distance so distant shafts stay silky (zero animated grain!)
          vec2 q = p.xz - uSunDir.xz * (p.y / max(uSunDir.y, 0.25));
          float nearDetail = 1.0 - smoothstep(14.0, 44.0, t);
          float midDetail = 1.0 - smoothstep(28.0, 74.0, t);
          float bandB = texture2D(uCausticsTex, q / 58.0 - vec2(uTime * 0.009, uTime * 0.007)).g;
          float bandA = mix(bandB, texture2D(uCausticsTex, q / 24.0 + vec2(uTime * 0.013, 0.0)).g, midDetail);
          float fineBeam = mix(bandA, texture2D(uCausticsTex, q / 15.0 + vec2(-uTime * 0.009, uTime * 0.011)).r, nearDetail);
          float sweepBand = 0.52 + 0.48 * sin(q.x * 0.044 + q.y * 0.028 + uTime * 0.18);
          float pat = smoothstep(0.26, 0.78, bandA * 0.68 + fineBeam * 0.32) * smoothstep(0.20, 0.76, bandB * 0.72 + sweepBand * 0.28);

          acc += exp(-uSigma * t + uKd * (p.y / max(uSunDir.y, 0.25))) * vis * (0.022 + pat * 5.1) * mist;

          if (uTorchOn > 0.01 && t > 0.8 && t < 50.0) {
            vec3 tp = p - torchOrigin;
            float td = length(tp);
            float cosB = dot(tp / max(td, 1e-4), torchAxis);
            float cone = smoothstep(0.895, 0.978, cosB) * exp(-td * 0.062) * smoothstep(0.8, 2.8, td);
            torchAcc += cone;
          }
        }

        // Henyey-Greenstein forward scattering phase for crisp morning-sunlit Tyndall shafts
        float cosSun = clamp(dot(rd, uSunDir), -1.0, 1.0);
        const float SHAFT_G = 0.56;
        float hgShaft = (1.0 - SHAFT_G * SHAFT_G) / pow(max(1.0 + SHAFT_G * SHAFT_G - 2.0 * SHAFT_G * cosSun, 0.09), 1.5);
        vec3 shaftTint = mix(uWaterCol, vec3(0.42, 0.80, 1.00), 0.36);
        vec3 rays = acc * dt * uSigma * shaftTint * uSunCol * (0.30 + 0.70 * hgShaft) * 0.62 * uSunStrength * (1.0 - uNightMix * 0.52);
        rays += vec3(0.18, 0.44, 0.58) * torchAcc * dt * 0.038 * uTorchOn * mix(0.55, 1.0, uNightMix);
        gl_FragColor = vec4(min(rays, vec3(15.0)), clamp(zEye / 180.0, 0.0, 1.0));
      }
    `,
  });
  const rayQuad = new THREE.Mesh(quadGeo, rayMat);
  const rayScene = new THREE.Scene();
  rayScene.add(rayQuad);

  // Depth-aware Gaussian-bilateral denoiser for half-res sun shafts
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
        float farRelax = smoothstep(0.32, 0.82, center.a);
        float depthSharp = mix(12.0, 2.2, farRelax);
        vec2 blurStep = uTexel * mix(1.25, 1.55, farRelax);
        vec3 sumCol = vec3(0.0);
        float sumW = 0.0;
        for (int dy = -1; dy <= 1; dy++) {
          for (int dx = -1; dx <= 1; dx++) {
            vec2 off = vec2(float(dx), float(dy));
            vec4 sampleVal = texture2D(uRayTex, vUv + off * blurStep);
            float spatialW = exp(-dot(off, off) * 0.42);
            float depthDelta = abs(sampleVal.a - center.a) / max(center.a + 0.02, 0.02);
            float depthW = exp(-depthDelta * depthSharp);
            float w = spatialW * depthW;
            sumCol += sampleVal.rgb * w;
            sumW += w;
          }
        }
        gl_FragColor = vec4(sumCol / max(sumW, 1e-4), center.a);
      }
    `,
  });
  const blurQuad = new THREE.Mesh(quadGeo, blurMat);
  const blurScene = new THREE.Scene();
  blurScene.add(blurQuad);

  // Soft-knee bright-pass underwater halation bloom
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

      vec3 extractGlow(vec3 c) {
        vec3 clamped = min(c, vec3(16.0));
        float lum = dot(clamped, vec3(0.2126, 0.7152, 0.0722));
        float knee = smoothstep(0.66, 2.05, lum);
        return clamped * knee / (1.0 + lum * 0.65);
      }

      void main() {
        vec2 stepPx = uTexel * 2.6;
        vec3 glow =
          extractGlow(texture2D(uSceneTex, vUv).rgb) * 0.32 +
          extractGlow(texture2D(uSceneTex, vUv + vec2(stepPx.x, 0.0)).rgb) * 0.17 +
          extractGlow(texture2D(uSceneTex, vUv - vec2(stepPx.x, 0.0)).rgb) * 0.17 +
          extractGlow(texture2D(uSceneTex, vUv + vec2(0.0, stepPx.y)).rgb) * 0.17 +
          extractGlow(texture2D(uSceneTex, vUv - vec2(0.0, stepPx.y)).rgb) * 0.17;
        gl_FragColor = vec4(glow, 1.0);
      }
    `,
  });
  const bloomQuad = new THREE.Mesh(quadGeo, bloomMat);
  const bloomScene = new THREE.Scene();
  bloomScene.add(bloomQuad);

  // Final Underwater Filmic Tone-Map & Mask-Optics Composite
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

      // Precision-safe Interleaved Gradient Noise dither (zero sin() precision shimmer on mobile GPUs)
      float screenDither(vec2 px) {
        float ign = fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
        return (ign - 0.5) * (0.75 / 255.0);
      }

      // Balanced underwater filmic rational tone curve (luminous sunlit daylight, deep sapphire shadows)
      vec3 filmicToneMap(vec3 hdr) {
        vec3 x = max(hdr, vec3(0.0));
        vec3 num = x * (x * 2.15 + 0.10);
        vec3 den = x * (x * 2.08 + 0.66) + 0.13;
        return clamp(num / den, vec3(0.0), vec3(1.0));
      }

      void main() {
        vec2 centered = vUv - 0.5;
        vec2 ndc = centered * 2.0;
        float rad2 = dot(ndc, ndc);
        float normScale = 1.0 + uFisheye * 2.0;
        vec2 lensUv = clamp(0.5 + 0.5 * ndc * ((1.0 + uFisheye * rad2) / normScale), vec2(0.001), vec2(0.999));

        vec3 sceneCol = texture2D(uSceneTex, lensUv).rgb;
        vec3 shaftCol = texture2D(uRayTex, lensUv).rgb;
        vec3 haloCol = texture2D(uBloomTex, lensUv).rgb;

        vec3 hdr = sceneCol + shaftCol + haloCol * mix(0.105, 0.145, uNightMix);
        hdr *= uExposure * mix(1.03, 1.07, uNightMix);

        // Gentle dive-mask peripheral vignette
        hdr *= 1.0 - dot(centered, centered) * 0.45;

        vec3 mapped = filmicToneMap(hdr);
        // Crisp sunlit contrast & vibrant pelagic color saturation
        float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
        float shapedLum = mix(lum, smoothstep(0.0, 1.0, lum), 0.44);
        mapped *= shapedLum / max(lum, 1e-4);
        mapped = mix(vec3(shapedLum), mapped, 1.10);

        // Encode to sRGB + anti-banding dither
        vec3 srgb = pow(max(mapped, vec3(1e-4)), vec3(1.0 / 2.2));
        gl_FragColor = vec4(clamp(srgb + screenDither(gl_FragCoord.xy), 0.0, 1.0), 1.0);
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

    // Crisp morning-sunshine underwater daylight exposure
    const depthFrac = Math.max(0, Math.min(1, (-camera.position.y - 8) / 28));
    compMat.uniforms.uExposure!.value = 0.50 + 0.19 * depthFrac;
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

      vec3 triplanarColor(vec3 pos, vec3 nrm, float freq) {
        vec3 blend = abs(nrm);
        blend = blend * blend * blend;
        blend /= max(blend.x + blend.y + blend.z, 1e-4);
        vec4 sX = texture2D(uDetailTex, pos.zy * freq);
        vec4 sY = texture2D(uDetailTex, pos.xz * freq);
        vec4 sZ = texture2D(uDetailTex, pos.xy * freq);
        return vec3(
          sX.b * blend.x + sY.b * blend.y + sZ.b * blend.z,
          sX.a * blend.x + sY.a * blend.y + sZ.a * blend.z,
          sX.r * blend.x + sY.r * blend.y + sZ.r * blend.z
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
        float topCatch = smoothstep(0.28, 0.76, N.y) * smoothstep(0.14, 0.52, dot(N, L));
        vec3 dl = E * ndl * (2.05 + ca * topCatch * 1.85);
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
