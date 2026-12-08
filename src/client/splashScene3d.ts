import * as THREE from 'three';
import {
  SURFACE_Y,
  createRng,
  getSandMask,
  getSeabedHeight,
  type DailyDiveSpec,
} from '../shared/dailyDive';
import {
  buildBarrelSpongeGeometry,
  buildCoralBranchGeometry,
  buildErodedRockGeometry,
  buildFishGeometry,
  buildKelpStripGeometry,
  buildMantaRayGeometry,
  buildShipwreckGeometry,
  buildTubeSpongeGeometry,
} from './oceanGeometry';
import {
  OCEAN_PALETTES,
  createBubbleMaterial,
  createCamoArtifactMaterial,
  createCausticsGenerator,
  createFishMaterial,
  createHidePreviewMaterial,
  createKelpAndFloraMaterial,
  createMantaMaterial,
  createMarineSnowMaterial,
  createOceanBackdropMaterial,
  createSharedOceanUniforms,
  createTerrainHeightMap,
  createWaterSurfaceMaterial,
  createWorldMaterial,
  generateDetailTexture,
  isMobileViewport,
} from './oceanShaders';
import { alignGroupToNormal, buildArtifactMesh } from './oceanWorld';

export type SplashShowcaseBeat = {
  phase: 'hide_preview' | 'hide_locked' | 'seek_scan' | 'sonar_reveal';
  pinXPct: number;
  pinYPct: number;
  pinVisible: boolean;
};

export type SplashShowcase3D = {
  renderer: THREE.WebGLRenderer;
  resize: (width: number, height: number) => void;
  stepAndRender: (elapsedSec: number) => SplashShowcaseBeat;
  disposeSceneOnly: () => void;
};

function ensureAoAttr(geo: THREE.BufferGeometry, aoVal = 0.94): THREE.BufferGeometry {
  if (!geo.attributes.aAo) {
    const cnt = geo.attributes.position?.count ?? 0;
    geo.setAttribute('aAo', new THREE.BufferAttribute(new Float32Array(cnt).fill(aoVal), 1));
  }
  return geo;
}

function disposeGroupMeshes(group: THREE.Group): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  });
}

/**
 * Freeze-proof single-pass 3D WebGL reef showcase using the exact game shaders,
 * caustics, Snell's window water surface, 3D volumetric god-ray shafts, swaying kelp,
 * schooling fish, manta rays, shipwreck, and real 3D sculpted artifacts.
 * Skips the heavy 4-FBO post-processor so mobile Reddit WebViews stay 100% smooth.
 */
export function createSplashShowcase3D(params: {
  canvas: HTMLCanvasElement;
  dive: DailyDiveSpec;
  existingRenderer?: THREE.WebGLRenderer;
}): SplashShowcase3D {
  const { canvas, dive } = params;
  const mobile = isMobileViewport();
  const initW = Math.max(2, window.innerWidth);
  const initH = Math.max(2, window.innerHeight);

  const renderer =
    params.existingRenderer ??
    new THREE.WebGLRenderer({
      antialias: false,
      canvas,
      powerPreference: mobile ? 'default' : 'high-performance',
    });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.86;
  const maxDpr = mobile ? 1.15 : 1.35;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(initW, initH);

  const camera = new THREE.PerspectiveCamera(64, initW / initH, 0.3, 320);

  const palette = OCEAN_PALETTES[dive.biome];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.deepFog);

  const detailRT = generateDetailTexture(renderer);
  const causticsGen = createCausticsGenerator(renderer);
  causticsGen.update(0);
  // 48x48 heightmap is 16x-28x faster to generate on feed scroll while looking identical in the cove
  const heightMapTex = createTerrainHeightMap(dive, (x, z) => getSeabedHeight(x, z, dive), 48);
  const grottoVec = new THREE.Vector3(16, -24, -18);

  const shared = createSharedOceanUniforms(
    palette,
    detailRT.texture,
    causticsGen.target.texture,
    heightMapTex,
    grottoVec
  );
  shared.uSunDir.value.set(0.32, 0.88, -0.34).normalize();
  shared.uSunCol.value.set(
    palette.sunCol[0] * 0.78,
    palette.sunCol[1] * 0.78,
    palette.sunCol[2] * 0.82
  );
  shared.uNightMix.value = 0.0;
  shared.uTorchOn.value = 0.0;

  const rng = createRng((dive.seed ^ 0x51a54) >>> 0);
  const disposables: Array<{ dispose: () => void }> = [detailRT, heightMapTex];

  const hemiLight = new THREE.HemisphereLight(palette.surfaceSky, palette.deepFog, 0.95);
  const sunLight = new THREE.DirectionalLight(0xbbeeff, 1.28);
  sunLight.position.set(24, 90, -26);
  scene.add(hemiLight, sunLight);

  const terrainMat = createWorldMaterial(palette, shared, 0);
  const rockMat = createWorldMaterial(palette, shared, 1);
  const woodMat = createWorldMaterial(palette, shared, 3);
  const spongeMat = createWorldMaterial(palette, shared, 4);
  const coralMat = createWorldMaterial(palette, shared, 5);
  disposables.push(terrainMat, rockMat, woodMat, spongeMat, coralMat);

  // 1. Underwater atmospheric scattering backdrop dome
  const skyGeo = new THREE.SphereGeometry(260, 20, 12);
  const skyMat = createOceanBackdropMaterial(shared);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // 2. Rippling overhead Snell's window water canopy
  const waterGeo = new THREE.PlaneGeometry(200, 200, 44, 44);
  waterGeo.rotateX(Math.PI * 0.5);
  const waterMat = createWaterSurfaceMaterial(shared);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = SURFACE_Y;
  waterMesh.frustumCulled = false;
  scene.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // 3. Lightweight real-3D additive sunlight shafts (zero FBO raymarch cost!)
  const rayShaftGeo = new THREE.PlaneGeometry(7.5, 34, 1, 1);
  const rayShaftMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color(0x7dd3fc) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float edge = sin(vUv.x * 3.14159);
        float vertical = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float shimmer = 0.78 + 0.22 * sin(uTime * 1.0 + vUv.x * 6.0);
        float a = edge * edge * vertical * shimmer * 0.072;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  const rayPlacements: ReadonlyArray<readonly [number, number, number, number]> = [
    [-4, -10, -14, 0.22],
    [3.5, -10, -12, 0.18],
    [10, -10, -19, 0.25],
    [-8, -10, -24, 0.2],
    [6, -10, -27, 0.16],
  ];
  for (const [rx, ry, rz, tilt] of rayPlacements) {
    const shaft = new THREE.Mesh(rayShaftGeo, rayShaftMat);
    shaft.position.set(rx, ry, rz);
    shaft.rotation.set(0, 0.18, tilt);
    scene.add(shaft);
  }
  disposables.push(rayShaftGeo, rayShaftMat);

  // 4. Sculpted sunlit mini coral canyon floor + walls (exact terrain shader!)
  const coveFloorY = (x: number, z: number): number => {
    const channel = Math.abs(x - Math.sin(z * 0.06) * 4.5);
    const walls = Math.pow(Math.max(0, (channel - 9.5) / 14), 1.65) * 16.5;
    const ripples =
      Math.sin(x * 0.14 + z * 0.09) * 1.15 +
      Math.cos(x * 0.27 - z * 0.21) * 0.65;
    const backRidge = z < -28 ? Math.pow((-28 - z) / 18, 1.5) * 11 : 0;
    return Math.min(SURFACE_Y - 2.4, -22.5 + walls + ripples + backRidge);
  };

  const floorGeo = new THREE.PlaneGeometry(98, 98, 34, 34);
  floorGeo.rotateX(-Math.PI * 0.5);
  const posAttr = floorGeo.attributes.position as THREE.BufferAttribute;
  const sandMasks = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i) - 10;
    const y = coveFloorY(x, z);
    posAttr.setXYZ(i, x, y, z);
    const slopeEst = Math.abs(coveFloorY(x + 1.2, z) - coveFloorY(x - 1.2, z)) * 0.42;
    const rawSand = getSandMask(x * 1.4, z * 1.4, dive);
    sandMasks[i] = Math.max(0, Math.min(1, (0.78 - slopeEst) * (0.45 + rawSand * 0.55)));
  }
  floorGeo.setAttribute('aSandMask', new THREE.BufferAttribute(sandMasks, 1));
  floorGeo.computeVertexNormals();
  const floorMesh = new THREE.Mesh(floorGeo, terrainMat);
  scene.add(floorMesh);
  disposables.push(floorGeo);

  // 5. Sunken Shipwreck silhouette in mid-distance
  const shipGeo = ensureAoAttr(buildShipwreckGeometry(), 0.92);
  const shipMesh = new THREE.Mesh(shipGeo, woodMat);
  shipMesh.position.set(14.5, coveFloorY(14.5, -30) + 4.4, -30);
  shipMesh.rotation.set(-0.1, -0.58, 0.22);
  shipMesh.scale.setScalar(0.82);
  scene.add(shipMesh);
  disposables.push(shipGeo);

  // 6. Sculpted Eroded Boulders & Hero Hide-Spot Pedestals
  const dummy = new THREE.Object3D();
  const rockGeo = ensureAoAttr(buildErodedRockGeometry(dive.seed + 19, mobile ? 1 : 2), 0.9);
  const heroBoulders: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [4.2, -11.5, 2.9, 1.95, 2.5, 0.4],
    [-4.8, -16.2, 3.2, 2.35, 2.8, 1.8],
    [10.2, -16.8, 3.4, 2.7, 3.0, 2.6],
    [1.8, -21.5, 2.5, 1.8, 2.3, 0.9],
    [-12.5, -10.5, 4.2, 3.8, 3.8, 1.1],
    [14.8, -9.0, 4.4, 3.6, 3.6, 0.7],
    [-9.5, -24.5, 4.6, 4.0, 4.1, 2.1],
    [13.5, -24.0, 4.0, 3.4, 3.8, 1.4],
  ];
  const extraRockCount = mobile ? 10 : 18;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, heroBoulders.length + extraRockCount);
  heroBoulders.forEach(([rx, rz, sx, sy, sz, ry], i) => {
    const fy = coveFloorY(rx, rz);
    dummy.position.set(rx, fy + sy * 0.25, rz);
    dummy.rotation.set(0.06, ry, -0.05);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  for (let i = 0; i < extraRockCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rx = side * (8 + rng() * 18) + (rng() - 0.5) * 4;
    const rz = -4 - rng() * 34;
    const sx = 1.4 + rng() * 3.0;
    const sy = 1.1 + rng() * 2.4;
    const sz = 1.4 + rng() * 2.9;
    dummy.position.set(rx, coveFloorY(rx, rz) + sy * 0.18, rz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(heroBoulders.length + i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  scene.add(rockInst);
  disposables.push(rockGeo);

  // 7. Corals, Sea Fans & Sponges
  const coralGeo = ensureAoAttr(buildCoralBranchGeometry(dive.seed + 101, false), 0.96);
  const fanGeo = ensureAoAttr(buildCoralBranchGeometry(dive.seed + 202, true), 0.96);
  const spongeGeo = ensureAoAttr(buildTubeSpongeGeometry(dive.seed + 303), 0.95);
  const barrelGeo = ensureAoAttr(buildBarrelSpongeGeometry(dive.seed + 404), 0.95);
  const populateReefProp = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number): void => {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const rx = (rng() - 0.46) * 32;
      const rz = -5 - rng() * 28;
      const sc = 0.85 + rng() * 1.4;
      dummy.position.set(rx, coveFloorY(rx, rz) - 0.08, rz);
      dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
      dummy.scale.set(sc, sc * (0.9 + rng() * 0.35), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
    disposables.push(geo);
  };
  populateReefProp(coralGeo, coralMat, mobile ? 14 : 26);
  populateReefProp(fanGeo, coralMat, mobile ? 12 : 22);
  populateReefProp(spongeGeo, spongeMat, mobile ? 8 : 14);
  populateReefProp(barrelGeo, spongeMat, mobile ? 6 : 10);

  // 8. Swaying Kelp Cathedrals (exact game kelp shader!)
  const kelpGeo = buildKelpStripGeometry(5);
  const kelpMat = createKelpAndFloraMaterial(palette, shared);
  disposables.push(kelpGeo, kelpMat);
  const kMatrices: THREE.Matrix4[] = [];
  const kCurve: number[] = [];
  const kProps: number[] = [];
  const kPos = new THREE.Vector3();
  const kQuat = new THREE.Quaternion();
  const kScale = new THREE.Vector3();
  const kMat4 = new THREE.Matrix4();

  const kelpTowers: ReadonlyArray<readonly [number, number, boolean]> = [
    [-10.5, -13, true],
    [-12.5, -20, false],
    [13.2, -12, true],
    [15.4, -21, false],
    [8.4, -25, true],
    [-7.8, -28, true],
  ];
  for (const [kx, kz, irid] of kelpTowers) {
    const ky = coveFloorY(kx, kz);
    const towerH = Math.min(18, SURFACE_Y - 1.8 - ky);
    if (towerH < 5) continue;
    for (let h = 0; h < towerH - 1; h += 2.2) {
      kPos.set(kx, ky + h - 0.1, kz);
      kScale.set(1, 2.3, 1);
      kMat4.compose(kPos, kQuat, kScale);
      kMatrices.push(kMat4.clone());
      kCurve.push(h * 0.4, 0.08, 0.17, h);
      kProps.push(1, rng(), rng(), 0.3);
    }
    const leaves = Math.floor(towerH * (mobile ? 5 : 9));
    for (let i = 0; i < leaves; i++) {
      const f = rng();
      const h = f * towerH;
      const len = (0.75 + rng() * 0.85) * (1 - 0.35 * f);
      kPos.set(kx + (rng() - 0.5) * 0.5, ky + h, kz + (rng() - 0.5) * 0.5);
      kScale.set(1, len, 1);
      kMat4.compose(kPos, kQuat, kScale);
      kMatrices.push(kMat4.clone());
      kCurve.push(rng() * Math.PI * 2, 0.55 + rng() * 0.4, len * 0.2, h);
      kProps.push(irid ? (rng() < 0.72 ? 3 : 4) : 0, rng(), rng(), 0.45 + rng() * 0.45);
    }
  }
  for (let i = 0; i < (mobile ? 110 : 220); i++) {
    const gx = (rng() - 0.46) * 30;
    const gz = -4 - rng() * 26;
    const gy = coveFloorY(gx, gz);
    const len = 0.45 + rng() * 0.65;
    kPos.set(gx, gy - 0.04, gz);
    kScale.set(1, len, 1);
    kMat4.compose(kPos, kQuat, kScale);
    kMatrices.push(kMat4.clone());
    kCurve.push(rng() * Math.PI * 2, 0.22 + rng() * 0.45, 0.06, 0);
    kProps.push(rng() < 0.38 ? 5 : 7, rng(), rng(), 0.38);
  }
  kelpGeo.setAttribute('aCurve', new THREE.InstancedBufferAttribute(new Float32Array(kCurve), 4));
  kelpGeo.setAttribute('aProps', new THREE.InstancedBufferAttribute(new Float32Array(kProps), 4));
  const kelpInst = new THREE.InstancedMesh(kelpGeo, kelpMat, kMatrices.length);
  for (let i = 0; i < kMatrices.length; i++) kelpInst.setMatrixAt(i, kMatrices[i]!);
  kelpInst.instanceMatrix.needsUpdate = true;
  kelpInst.frustumCulled = false;
  scene.add(kelpInst);

  // 9. Schooling Fish + Gliding Manta Rays
  const fishGeo = buildFishGeometry();
  const fishCount = mobile ? 95 : 175;
  const fOrbit = new Float32Array(fishCount * 4);
  const fParam = new Float32Array(fishCount * 4);
  for (let i = 0; i < fishCount; i++) {
    const s = i % 3;
    const bx = s === 0 ? 5.5 : s === 1 ? -2.0 : 10.0;
    const by = s === 0 ? -12.5 : s === 1 ? -15.5 : -9.5;
    const bz = s === 0 ? -14.5 : s === 1 ? -19.5 : -22.0;
    fOrbit[i * 4] = bx + (rng() - 0.5) * 3.5;
    fOrbit[i * 4 + 1] = by + (rng() - 0.5) * 2.4;
    fOrbit[i * 4 + 2] = bz + (rng() - 0.5) * 3.5;
    fOrbit[i * 4 + 3] = 5.5 + rng() * 5.0;
    fParam[i * 4] = i * 0.87 + rng() * 0.9;
    fParam[i * 4 + 1] = (s % 2 === 0 ? 1 : -1) * (0.28 + rng() * 0.14);
    fParam[i * 4 + 2] = 0.56 + rng() * 0.46;
    fParam[i * 4 + 3] = rng() * Math.PI * 2;
  }
  fishGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(fOrbit, 4));
  fishGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(fParam, 4));
  const fishMat = createFishMaterial(shared);
  const fishInst = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  for (let i = 0; i < fishCount; i++) fishInst.setMatrixAt(i, new THREE.Matrix4());
  fishInst.frustumCulled = false;
  scene.add(fishInst);
  disposables.push(fishGeo, fishMat);

  const mantaGeo = buildMantaRayGeometry();
  if (!mantaGeo.attributes.aSpan) {
    const cnt = mantaGeo.attributes.position?.count ?? 0;
    mantaGeo.setAttribute('aSpan', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  }
  const mOrbit = new Float32Array(8);
  const mParam = new Float32Array(8);
  mOrbit.set([5.0, -8.5, -20.0, 14.0, -4.0, -11.5, -26.0, 16.0]);
  mParam.set([0.4, 0.22, 3.4, 1.2, 3.2, -0.18, 2.9, 4.7]);
  mantaGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(mOrbit, 4));
  mantaGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(mParam, 4));
  const mantaMat = createMantaMaterial(shared);
  const mantaInst = new THREE.InstancedMesh(mantaGeo, mantaMat, 2);
  mantaInst.setMatrixAt(0, new THREE.Matrix4());
  mantaInst.setMatrixAt(1, new THREE.Matrix4());
  mantaInst.frustumCulled = false;
  scene.add(mantaInst);
  disposables.push(mantaGeo, mantaMat);

  // 10. Marine Snow + Rising Bubbles
  const snowCount = mobile ? 180 : 320;
  const snowGeo = new THREE.PlaneGeometry(2, 2);
  const snowSeeds = new Float32Array(snowCount * 4);
  for (let i = 0; i < snowCount * 4; i++) snowSeeds[i] = rng();
  snowGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(snowSeeds, 4));
  const snowMat = createMarineSnowMaterial(shared);
  const snowInst = new THREE.InstancedMesh(snowGeo, snowMat, snowCount);
  for (let i = 0; i < snowCount; i++) snowInst.setMatrixAt(i, new THREE.Matrix4());
  snowInst.frustumCulled = false;
  scene.add(snowInst);
  disposables.push(snowGeo, snowMat);

  const bStreams: ReadonlyArray<readonly [number, number]> = [
    [6.5, -13],
    [-3.5, -17],
    [11.5, -19],
    [1.0, -10],
  ];
  const B_PER = mobile ? 18 : 26;
  const bTotal = bStreams.length * B_PER;
  const bGeo = new THREE.PlaneGeometry(2, 2);
  const bPos = new Float32Array(bTotal * 4);
  const bMeta = new Float32Array(bTotal * 4);
  let bc = 0;
  for (const [bx, bz] of bStreams) {
    const by = coveFloorY(bx, bz) + 0.2;
    for (let k = 0; k < B_PER; k++) {
      bPos[bc * 4] = bx + (rng() - 0.5) * 0.55;
      bPos[bc * 4 + 1] = by;
      bPos[bc * 4 + 2] = bz + (rng() - 0.5) * 0.55;
      bPos[bc * 4 + 3] = 0.04 + rng() * 0.11;
      bMeta[bc * 4] = rng();
      bMeta[bc * 4 + 1] = 1.6 + rng() * 1.1;
      bMeta[bc * 4 + 2] = Math.max(8, SURFACE_Y - 1.2 - by);
      bMeta[bc * 4 + 3] = 0.09 + rng() * 0.12;
      bc++;
    }
  }
  bGeo.setAttribute('aVentPos', new THREE.InstancedBufferAttribute(bPos, 4));
  bGeo.setAttribute('aVentMeta', new THREE.InstancedBufferAttribute(bMeta, 4));
  const bMat = createBubbleMaterial(shared);
  const bInst = new THREE.InstancedMesh(bGeo, bMat, bTotal);
  for (let i = 0; i < bTotal; i++) bInst.setMatrixAt(i, new THREE.Matrix4());
  bInst.frustumCulled = false;
  scene.add(bInst);
  disposables.push(bGeo, bMat);

  // 11. REAL 3D Sculpted Hide-and-Seek Artifacts seated proudly atop the hero boulders
  const boatPos = new THREE.Vector3(4.2, coveFloorY(4.2, -11.5) + 2.02, -11.5);
  const previewMat = createHidePreviewMaterial(shared);
  previewMat.uniforms.uValid!.value = 1.0;
  const boatCamoMat = createCamoArtifactMaterial(palette, shared, 'rock', 'wooden_boat', 1.3);
  const boatGhostGroup = buildArtifactMesh('wooden_boat', previewMat);
  boatGhostGroup.scale.setScalar(1.95);
  boatGhostGroup.position.copy(boatPos);
  alignGroupToNormal(boatGhostGroup, 0.08, 0.99, 0.05, 0.58);
  scene.add(boatGhostGroup);

  const boatRealGroup = buildArtifactMesh('wooden_boat', boatCamoMat);
  boatRealGroup.scale.setScalar(1.95);
  boatRealGroup.position.copy(boatPos);
  alignGroupToNormal(boatRealGroup, 0.08, 0.99, 0.05, 0.58);
  boatRealGroup.visible = false;
  scene.add(boatRealGroup);

  const statuePos = new THREE.Vector3(-4.6, coveFloorY(-4.8, -16.2) + 2.38, -16.0);
  const statueMat = createCamoArtifactMaterial(palette, shared, 'rock', 'statue', 4.7);
  const statueGroup = buildArtifactMesh('statue', statueMat);
  statueGroup.scale.setScalar(1.95);
  statueGroup.position.copy(statuePos);
  alignGroupToNormal(statueGroup, 0.05, 0.99, 0.08, 0.35);
  scene.add(statueGroup);

  const shellPos = new THREE.Vector3(9.8, coveFloorY(10.2, -16.8) + 2.55, -16.4);
  const shellMat = createCamoArtifactMaterial(palette, shared, 'coral', 'seashell', 7.1);
  const shellGroup = buildArtifactMesh('seashell', shellMat);
  shellGroup.scale.setScalar(1.85);
  shellGroup.position.copy(shellPos);
  alignGroupToNormal(shellGroup, -0.1, 0.99, 0.06, -0.8);
  scene.add(shellGroup);

  const potPos = new THREE.Vector3(1.8, coveFloorY(1.8, -21.5) + 1.82, -21.3);
  const potMat = createCamoArtifactMaterial(palette, shared, 'sand', 'flower_pot', 2.9);
  const potGroup = buildArtifactMesh('flower_pot', potMat);
  potGroup.scale.setScalar(1.85);
  potGroup.position.copy(potPos);
  alignGroupToNormal(potGroup, 0, 1, 0, 0.2);
  scene.add(potGroup);

  disposables.push(previewMat, boatCamoMat, statueMat, shellMat, potMat);

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const projVec = new THREE.Vector3();
  let frameTick = 0;

  const syncBillboard = (mat: THREE.ShaderMaterial): void => {
    const ur = mat.uniforms.uCamRight;
    const uu = mat.uniforms.uCamUp;
    if (ur?.value instanceof THREE.Vector3) ur.value.copy(camRight);
    if (uu?.value instanceof THREE.Vector3) uu.value.copy(camUp);
  };

  const LOOP_SEC = 12.0;

  const stepAndRender = (elapsedSec: number): SplashShowcaseBeat => {
    const cycleT = ((elapsedSec % LOOP_SEC) + LOOP_SEC) % LOOP_SEC;

    const sunSway = Math.sin(elapsedSec * 0.25) * 0.18;
    shared.uSunDir.value.set(0.28 + sunSway, 0.88, -0.34).normalize();
    shared.uTime.value = elapsedSec;
    if ((frameTick++ & 1) === 0) {
      causticsGen.update(elapsedSec);
    }

    const orbitAng = (cycleT / LOOP_SEC) * Math.PI * 2;
    const camX = -2.2 + Math.sin(orbitAng) * 5.4;
    const camY = -14.8 + Math.sin(elapsedSec * 0.55) * 1.1;
    const camZ = 1.8 + Math.cos(orbitAng) * 2.6;
    camPos.set(camX, camY, camZ);

    let phase: SplashShowcaseBeat['phase'];
    let focusTarget: THREE.Vector3;
    if (cycleT < 3.4) {
      phase = 'hide_preview';
      boatGhostGroup.visible = true;
      boatRealGroup.visible = false;
      boatGhostGroup.position.y = boatPos.y + Math.sin(elapsedSec * 3.8) * 0.12;
      shared.uSonarAlpha.value = 0;
      focusTarget = boatPos;
    } else if (cycleT < 6.0) {
      phase = 'hide_locked';
      boatGhostGroup.visible = false;
      boatRealGroup.visible = true;
      shared.uSonarAlpha.value = 0;
      focusTarget = boatPos;
    } else if (cycleT < 8.4) {
      phase = 'seek_scan';
      boatGhostGroup.visible = false;
      boatRealGroup.visible = true;
      shared.uSonarAlpha.value = 0;
      focusTarget = statuePos;
    } else {
      phase = 'sonar_reveal';
      boatGhostGroup.visible = false;
      boatRealGroup.visible = true;
      const sonarAge = cycleT - 8.4;
      shared.uSonarOrigin.value.copy(camPos);
      shared.uSonarRadius.value = 2.0 + sonarAge * 14.5;
      shared.uSonarAlpha.value = Math.max(0, 1.0 - sonarAge / 3.2);
      focusTarget = statuePos;
    }

    const isPortrait = camera.aspect < 1.05;
    const blendSeek =
      THREE.MathUtils.smoothstep(cycleT, 5.2, 7.0) *
      (1 - THREE.MathUtils.smoothstep(cycleT, 11.2, 12.0));
    const xBias = isPortrait ? 0.0 : -2.4;
    const yBias = isPortrait ? -0.9 : 1.1;
    const desiredLookX = THREE.MathUtils.lerp(boatPos.x + xBias, statuePos.x + xBias * 0.7, blendSeek);
    const desiredLookY = THREE.MathUtils.lerp(boatPos.y + yBias, statuePos.y + yBias, blendSeek);
    const desiredLookZ = THREE.MathUtils.lerp(boatPos.z, statuePos.z, blendSeek);
    camLook.set(desiredLookX, desiredLookY, desiredLookZ);

    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld();
    shared.uPlayerPos.value.copy(camPos);
    shared.uCamFwd.value.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    skyMesh.position.copy(camPos);

    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    syncBillboard(snowMat);
    syncBillboard(bMat);

    renderer.setRenderTarget(null);
    renderer.render(scene, camera);

    projVec.copy(focusTarget);
    projVec.y += 2.25;
    projVec.project(camera);
    const minX = isPortrait ? 18 : 36;
    const maxX = isPortrait ? 82 : 90;
    const minY = isPortrait ? 14 : 18;
    const maxY = isPortrait ? 44 : 80;
    const pinXPct = Math.max(minX, Math.min(maxX, (projVec.x * 0.5 + 0.5) * 100));
    const pinYPct = Math.max(minY, Math.min(maxY, (-projVec.y * 0.5 + 0.5) * 100));
    const pinVisible = projVec.z > -1 && projVec.z < 1;

    return { phase, pinXPct, pinYPct, pinVisible };
  };

  const resize = (width: number, height: number): void => {
    const w = Math.max(2, width);
    const h = Math.max(2, height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(w, h);
  };

  const disposeSceneOnly = (): void => {
    causticsGen.dispose();
    disposeGroupMeshes(boatGhostGroup);
    disposeGroupMeshes(boatRealGroup);
    disposeGroupMeshes(statueGroup);
    disposeGroupMeshes(shellGroup);
    disposeGroupMeshes(potGroup);
    for (const d of disposables) d.dispose();
    renderer.setRenderTarget(null);
  };

  return { renderer, resize, stepAndRender, disposeSceneOnly };
}
