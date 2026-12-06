import * as THREE from 'three';
import {
  ARTIFACT_CATALOG,
  MAX_CAMO_PROPS_PER_RELIC,
  SURFACE_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  createRng,
  getArtifactForSeat,
  getChannelCenterX,
  getChannelHalfWidth,
  getPlaneReefSpot,
  getSandMask,
  type ArtifactKind,
  type ArtifactPlacement,
  type CamoPropKind,
  type CamoPropPlacement,
  type CamoSurfaceType,
  type CarrierCreatureKind,
  type DailyDiveSpec,
  type DiveLandmark,
  type TrenchModifierId,
} from '../shared/dailyDive';
import type { BottleMessage, GhostTrailRecord } from '../shared/api';
import {
  buildAmphoraBodyGeometry,
  buildAnchorAndChainGeometry,
  buildBarrelSpongeGeometry,
  buildBiolumeShrimpGeometry,
  buildCoralBranchGeometry,
  buildCoralCathedralGeometry,
  buildCrashedPlaneReefGeometry,
  buildDolphinGeometry,
  buildErodedRockGeometry,
  buildFishGeometry,
  buildFlashlightGeometry,
  buildKelpStripGeometry,
  buildMantaRayGeometry,
  buildMessageBottleGeometry,
  buildPebbleGeometry,
  buildRibbedConchShellGeometry,
  buildSeaUrchinGeometry,
  buildSeabedShellGeometry,
  buildShipwreckGeometry,
  buildStoneArchMonumentGeometry,
  buildSubmarineGeometry,
  buildTubeSpongeGeometry,
  buildWoodenBoatHullGeometry,
  buildWoodenBoatSailGeometry,
} from './oceanGeometry';
import {
  OCEAN_PALETTES,
  createBubbleMaterial,
  createCamoArtifactMaterial,
  createCausticsGenerator,
  createDolphinMaterial,
  createFishMaterial,
  createHidePreviewMaterial,
  createKelpAndFloraMaterial,
  createMantaMaterial,
  createMarineSnowMaterial,
  createOceanBackdropMaterial,
  createShrimpMaterial,
  createOceanPostProcessor,
  createSharedOceanUniforms,
  createSporeGlintMaterial,
  createTerrainHeightMap,
  createWaterSurfaceMaterial,
  createWorldMaterial,
  generateDetailTexture,
  isMobileViewport,
  type OceanPalette,
  type SharedOceanUniforms,
} from './oceanShaders';
import { buildCanyonSurfaceNetsAsync, yieldPaintFrame } from './surfaceNets';

export type TargetArtifactVisual = {
  seatIndex: number;
  kind: ArtifactKind;
  placement: ArtifactPlacement;
  collected: boolean;
  group: THREE.Group;
  material: THREE.ShaderMaterial;
};

export type HideSurfaceHit = {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  surfaceType: CamoSurfaceType;
  distance: number;
  surfaceClear: boolean;
  carrierIndex?: number;
  carrierKind?: CarrierCreatureKind;
  carrierLocalOffset?: [number, number, number];
};

export type MovablePropHit = {
  id: string;
  kind: CamoPropKind;
  distance: number;
};

export type TargetHit = {
  seatIndex: number;
  kind: ArtifactKind;
  distance: number;
};

type SparkBurst = {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
};

type SurfaceSample = {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  sandMask: number;
};

type SphereCollider = {
  kind: 'sphere';
  x: number;
  y: number;
  z: number;
  r: number;
  outerR?: number;
  surfaceTag?: CamoSurfaceType;
};

type CapsuleCollider = {
  kind: 'capsule';
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  r: number;
};

type SolidCollider = SphereCollider | CapsuleCollider;

type PickInstItem = {
  inst: THREE.InstancedMesh;
  instanceId: number;
  x: number;
  y: number;
  z: number;
  boundR: number;
  surface: CamoSurfaceType;
  rayStamp: number;
};

type DynamicCreatureOrbit = {
  index: number;
  kind: CarrierCreatureKind;
  rollAng: number;
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  phase: number;
  speed: number;
  scale: number;
  seed: number;
  yBobAmp: number;
  zSquash: number;
  bodyRadius: number;
};

export type OceanLightPhase = 'sunlit' | 'shadows' | 'dusk' | 'night';

export type BuiltOceanWorld = {
  scene: THREE.Scene;
  palette: OceanPalette;
  uniforms: SharedOceanUniforms;
  targets: TargetArtifactVisual[];
  sampleSDF: (x: number, y: number, z: number) => number;
  sampleFloorY: (x: number, z: number) => number;
  collideDiver: (pos: THREE.Vector3, vel: THREE.Vector3, elapsed: number) => void;
  spawnPickupSpark: (pos: THREE.Vector3, colorHex: number, count?: number) => void;
  triggerSonarVisual: (origin: THREE.Vector3) => void;
  hasFlashlight: () => boolean;
  isTorchOn: () => boolean;
  setTorchEnabled: (enabled: boolean) => void;
  collectFlashlight: () => boolean;
  resetFlashlightPickup: () => void;
  getLightPhase: () => OceanLightPhase;
  getFlashlightWorldPos: () => { x: number; y: number; z: number };
  tryCollectFlashlightNear: (pos: THREE.Vector3, maxDist?: number) => boolean;
  raycastFlashlight: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => boolean;
  raycastHideSurface: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ) => HideSurfaceHit | null;
  raycastCamoDropSurface: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ) => HideSurfaceHit | null;
  raycastMovableProp: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ) => MovablePropHit | null;
  pickUpMovableProp: (id: string) => { kind: CamoPropKind; scale: number } | null;
  setCamoPreview: (
    kind: CamoPropKind | null,
    pos: THREE.Vector3 | null,
    normal: THREE.Vector3 | null,
    yaw: number,
    valid: boolean,
    scale?: number
  ) => void;
  placeCarriedCamoProp: (
    kind: CamoPropKind,
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    yaw: number,
    scale?: number
  ) => CamoPropPlacement;
  getUserCamoPropsNear: (x: number, y: number, z: number, radiusM: number) => CamoPropPlacement[];
  getTargetWorldPosition: (seatIndex: number) => { x: number; y: number; z: number } | null;
  setHidePreview: (
    kind: ArtifactKind | null,
    pos: THREE.Vector3 | null,
    normal: THREE.Vector3 | null,
    yaw: number,
    valid: boolean,
    isCarrier?: boolean
  ) => void;
  setMyPlacedArtifact: (placement: ArtifactPlacement, keepExisting?: boolean) => void;
  clearMyPlacedArtifacts: () => void;
  syncTargetArtifacts: (
    targets: ReadonlyArray<ArtifactPlacement>,
    foundSeatIndices: ReadonlyArray<number>
  ) => void;
  syncMessageBottles: (bottles: ReadonlyArray<BottleMessage>) => void;
  syncGhostTrails: (trails: ReadonlyArray<GhostTrailRecord>) => void;
  readonly bottles: ReadonlyArray<{ data: BottleMessage; mesh: THREE.Mesh; badge?: THREE.Sprite }>;
  raycastBottle: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ) => BottleMessage | null;
  markTargetCollected: (seatIndex: number) => void;
  getTargetCoverBlocker: (origin: THREE.Vector3, seatIndex: number) => CamoPropKind | null;
  raycastTargetArtifact: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ) => TargetHit | null;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera
  ) => void;
  renderFrame: (camera: THREE.PerspectiveCamera) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

function ensureAoAttribute(geo: THREE.BufferGeometry, aoValue = 1.0): THREE.BufferGeometry {
  if (!geo.attributes.aAo) {
    const count = geo.attributes.position?.count ?? 0;
    const ao = new Float32Array(count).fill(aoValue);
    geo.setAttribute('aAo', new THREE.BufferAttribute(ao, 1));
  }
  return geo;
}

export function alignGroupToNormal(
  group: THREE.Group,
  nx: number,
  ny: number,
  nz: number,
  yaw: number
): void {
  const up = new THREE.Vector3(0, 1, 0);
  const targetN = new THREE.Vector3(nx, ny, nz);
  if (targetN.lengthSq() < 1e-4) targetN.set(0, 1, 0);
  targetN.normalize();
  const alignQ = new THREE.Quaternion().setFromUnitVectors(up, targetN);
  const spinQ = new THREE.Quaternion().setFromAxisAngle(up, yaw);
  group.quaternion.copy(alignQ).multiply(spinQ);
}

function colorizeGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const count = geo.attributes.position?.count ?? 0;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('aPartColor', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function disposeGroupGeometries(group: THREE.Group): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  });
}

/**
 * 4 sculpted multi-tone underwater hide-and-seek artifacts anchored strictly at local y >= 0:
 * Terracotta Amphora Flower Pot, Ribbed Spiral Conch Seashell, Crowned Sea-King Statue, Wooden Sailboat.
 */
export function buildArtifactMesh(kind: ArtifactKind, mat: THREE.Material): THREE.Group {
  const root = new THREE.Group();

  if (kind === 'flower_pot') {
    // Turned Greco-Mediterranean terracotta amphora with arched side handles & sea-lily blossom
    const body = new THREE.Mesh(colorizeGeo(buildAmphoraBodyGeometry(), 0xc46b42), mat);
    const rimBand = new THREE.Mesh(colorizeGeo(new THREE.TorusGeometry(0.31, 0.036, 8, 22), 0xde915c), mat);
    rimBand.rotation.x = Math.PI * 0.5;
    rimBand.position.y = 0.895;

    const bellyBand = new THREE.Mesh(colorizeGeo(new THREE.TorusGeometry(0.392, 0.022, 6, 22), 0xe6ad79), mat);
    bellyBand.rotation.x = Math.PI * 0.5;
    bellyBand.position.y = 0.49;

    for (const side of [-1, 1] as const) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.21, 0.77, 0),
        new THREE.Vector3(side * 0.37, 0.76, 0),
        new THREE.Vector3(side * 0.44, 0.62, 0),
        new THREE.Vector3(side * 0.35, 0.49, 0),
      ]);
      const handle = new THREE.Mesh(
        colorizeGeo(new THREE.TubeGeometry(curve, 12, 0.036, 8, false), 0xd88550),
        mat
      );
      root.add(handle);
    }

    const soil = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.24, 12, 8), 0x4b3828), mat);
    soil.scale.set(1, 0.32, 1);
    soil.position.y = 0.82;

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.3;
      const leaf = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.085, 0.34, 5), 0x4ea878), mat);
      leaf.scale.set(1.0, 1.0, 0.38);
      leaf.position.set(Math.cos(ang) * 0.14, 0.99, Math.sin(ang) * 0.14);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = -ang + Math.PI * 0.5;
      leaf.rotation.x = 0.68;
      root.add(leaf);
    }

    const stem = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.022, 0.028, 0.36, 8), 0x3f8f65), mat);
    stem.position.y = 1.05;

    for (let p = 0; p < 6; p++) {
      const ang = (p / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.105, 10, 8), 0xf07a6c), mat);
      petal.scale.set(0.66, 0.32, 1.38);
      petal.position.set(Math.cos(ang) * 0.125, 1.23, Math.sin(ang) * 0.125);
      petal.rotation.order = 'YXZ';
      petal.rotation.y = -ang + Math.PI * 0.5;
      petal.rotation.x = -0.22;
      root.add(petal);
    }

    const flowerCore = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.072, 10, 8), 0xf6cb55), mat);
    flowerCore.position.y = 1.25;

    root.add(body, rimBand, bellyBand, soil, stem, flowerCore);
  } else if (kind === 'seashell') {
    // Sculpted continuous ribbed giant spiral conch with coral shoulder crown, rosy aperture & pearl
    const conch = new THREE.Mesh(colorizeGeo(buildRibbedConchShellGeometry(), 0xe7d7c1), mat);
    root.add(conch);

    const knobSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-0.26, 0.62, 0.04, 0.16, 0.18],
      [-0.08, 0.58, -0.06, 0.14, 0.24],
      [0.10, 0.50, 0.05, 0.12, 0.28],
      [0.27, 0.41, -0.04, 0.10, 0.32],
      [0.42, 0.32, 0.03, 0.085, 0.36],
    ];
    for (const [kx, ky, kz, kh, tilt] of knobSpecs) {
      const knob = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(kh * 0.38, kh, 7), 0xd48e6c), mat);
      knob.position.set(kx, ky, kz);
      knob.rotation.z = tilt;
      root.add(knob);
    }

    const innerLip = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.25, 12, 10), 0xe69aa6), mat);
    innerLip.scale.set(0.95, 1.06, 0.32);
    innerLip.position.set(-0.34, 0.33, 0.31);
    innerLip.rotation.y = -0.35;

    const pearl = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.095, 12, 10), 0xfcf7eb), mat);
    pearl.position.set(-0.31, 0.29, 0.43);

    root.add(innerLip, pearl);
  } else if (kind === 'statue') {
    // Sculpted Sunken Reef King Bust: stepped slate plinth, sea-marble bust, carved face & 5-point antique gold crown
    const plinthLower = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.38, 0.44, 0.14, 8), 0x4b5e6d),
      mat
    );
    plinthLower.position.y = 0.07;

    const plinthUpper = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.30, 0.35, 0.10, 8), 0x708d9c),
      mat
    );
    plinthUpper.position.y = 0.19;

    const pedestalStem = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.20, 0.25, 0.16, 12), 0x8aaab6),
      mat
    );
    pedestalStem.position.y = 0.32;

    const torso = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.28, 0.21, 0.46, 14), 0xa5c4ce),
      mat
    );
    torso.position.y = 0.61;

    const shoulders = new THREE.Mesh(
      colorizeGeo(new THREE.SphereGeometry(0.32, 14, 10), 0xa5c4ce),
      mat
    );
    shoulders.scale.set(1.36, 0.56, 0.72);
    shoulders.position.y = 0.80;

    const togaSash = new THREE.Mesh(
      colorizeGeo(new THREE.TorusGeometry(0.28, 0.044, 7, 18), 0x7c9faa),
      mat
    );
    togaSash.position.set(0, 0.72, 0.02);
    togaSash.rotation.set(0.45, 0, 0.55);

    const medallion = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.082, 0.082, 0.04, 12), 0xdcb34e),
      mat
    );
    medallion.rotation.x = Math.PI * 0.5;
    medallion.position.set(0, 0.75, 0.24);

    const neck = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.11, 0.135, 0.14, 12), 0x9fbec9),
      mat
    );
    neck.position.y = 0.96;

    const head = new THREE.Mesh(
      colorizeGeo(new THREE.SphereGeometry(0.20, 16, 14), 0xb4d1da),
      mat
    );
    head.scale.set(0.88, 1.12, 0.96);
    head.position.y = 1.14;

    const brow = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.24, 0.045, 0.08), 0x99b8c2), mat);
    brow.position.set(0, 1.19, 0.15);

    const nose = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.038, 0.12, 4), 0xb9d6df), mat);
    nose.position.set(0, 1.13, 0.19);
    nose.rotation.x = 0.28;

    const beard = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.14, 0.20, 8), 0x8eaeb8), mat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.99, 0.11);

    const eyeL = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.028, 8, 6), 0x263744), mat);
    eyeL.position.set(-0.068, 1.155, 0.175);
    const eyeR = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.028, 8, 6), 0x263744), mat);
    eyeR.position.set(0.068, 1.155, 0.175);

    const crownBand = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.19, 0.175, 0.085, 16), 0xdcb14a),
      mat
    );
    crownBand.position.y = 1.29;

    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2 + Math.PI * 0.1;
      const sx = Math.cos(ang) * 0.165;
      const sz = Math.sin(ang) * 0.165;
      const spike = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.042, 0.20, 6), 0xeac35c), mat);
      spike.position.set(sx, 1.40, sz);
      spike.rotation.set(Math.sin(ang) * 0.22, 0, -Math.cos(ang) * 0.22);
      const finial = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.028, 8, 6), 0xf6d877), mat);
      finial.position.set(sx * 1.14, 1.50, sz * 1.14);
      root.add(spike, finial);
    }

    root.add(
      plinthLower,
      plinthUpper,
      pedestalStem,
      torso,
      shoulders,
      togaSash,
      medallion,
      neck,
      head,
      brow,
      nose,
      beard,
      eyeL,
      eyeR,
      crownBand
    );
  } else {
    // wooden_boat: Handcrafted miniature wooden sailboat / clinker dinghy with planks, benches, oars, rudder & billowing sail
    const hull = new THREE.Mesh(colorizeGeo(buildWoodenBoatHullGeometry(), 0x9e5f2e), mat);
    root.add(hull);

    // Dark cedar gunwale rub-rails sweeping along port and starboard rims to the pointed bow
    for (const side of [-1, 1] as const) {
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.26, 0.425, 0.72),
        new THREE.Vector3(side * 0.39, 0.375, 0.36),
        new THREE.Vector3(side * 0.415, 0.368, 0.02),
        new THREE.Vector3(side * 0.31, 0.405, -0.40),
        new THREE.Vector3(side * 0.02, 0.505, -0.82),
      ]);
      const rail = new THREE.Mesh(
        colorizeGeo(new THREE.TubeGeometry(railCurve, 14, 0.026, 6, false), 0x5c3317),
        mat
      );
      root.add(rail);
    }

    // Recessed wooden deck floorboards
    const deckFloor = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.46, 0.036, 1.04), 0xb8814c), mat);
    deckFloor.position.set(0, 0.145, 0.08);

    // 3 horizontal wooden rowing benches (thwarts)
    const benchFore = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.50, 0.04, 0.13), 0xc79158), mat);
    benchFore.position.set(0, 0.315, -0.36);
    const benchMid = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.72, 0.045, 0.15), 0xc79158), mat);
    benchMid.position.set(0, 0.315, -0.04);
    const benchStern = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.52, 0.04, 0.17), 0xc79158), mat);
    benchStern.position.set(0, 0.325, 0.51);

    // Carved wooden stern rudder & angled tiller handle
    const rudder = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.045, 0.28, 0.16), 0x6f3e1d), mat);
    rudder.position.set(0, 0.23, 0.78);
    const tiller = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.016, 0.022, 0.34, 6), 0xb77f48), mat);
    tiller.rotation.x = Math.PI * 0.5 - 0.18;
    tiller.position.set(0, 0.42, 0.64);

    // Paired carved wooden oars resting along port and starboard benches
    for (const side of [-1, 1] as const) {
      const oarGroup = new THREE.Group();
      const shaft = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.015, 0.017, 1.08, 7), 0xd39e66), mat);
      shaft.rotation.x = Math.PI * 0.5;
      const blade = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.022, 0.095, 0.28), 0xc28a52), mat);
      blade.position.set(0, 0, 0.46);
      oarGroup.add(shaft, blade);
      oarGroup.position.set(side * 0.30, 0.375, 0.08);
      oarGroup.rotation.y = side * -0.09;
      oarGroup.rotation.z = side * 0.18;
      root.add(oarGroup);
    }

    // Tapered wooden mast, horizontal boom, bowsprit & billowing linen canvas sails
    const mast = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.024, 0.044, 1.32, 10), 0x7c4922), mat);
    mast.position.set(0, 0.78, -0.06);

    const boom = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.017, 0.022, 0.68, 8), 0x8e552a), mat);
    boom.rotation.x = Math.PI * 0.5;
    boom.position.set(0, 0.54, 0.26);

    const bowsprit = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.015, 0.028, 0.36, 8), 0x7c4922), mat);
    bowsprit.rotation.x = Math.PI * 0.5 + 0.24;
    bowsprit.position.set(0, 0.49, -0.84);

    const sails = new THREE.Mesh(colorizeGeo(buildWoodenBoatSailGeometry(), 0xe9dfc8), mat);

    const pennant = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.032, 0.18, 4), 0xcf5646), mat);
    pennant.rotation.x = Math.PI * 0.5;
    pennant.position.set(0, 1.42, 0.02);

    root.add(deckFloor, benchFore, benchMid, benchStern, rudder, tiller, mast, boom, bowsprit, sails, pennant);
  }

  return root;
}

function addLandmark(
  scene: THREE.Scene,
  landmark: DiveLandmark,
  palette: OceanPalette,
  materials: {
    stoneMat: THREE.ShaderMaterial;
    woodMat: THREE.ShaderMaterial;
    rockMat: THREE.ShaderMaterial;
    coralMat: THREE.ShaderMaterial;
  },
  registerCollider: (col: SolidCollider) => void,
  registerPickMesh: (obj: THREE.Object3D, surface: CamoSurfaceType) => void,
  disposables: Array<{ dispose: () => void }>
): void {
  const group = new THREE.Group();
  group.position.set(landmark.x, landmark.y, landmark.z);
  group.rotation.y = landmark.yaw;
  group.updateMatrixWorld(true);

  const localToWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
    const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(group.matrixWorld);
    return [v.x, v.y, v.z];
  };

  if (landmark.kind === 'shipwreck') {
    const shipGeo = ensureAoAttribute(buildShipwreckGeometry(), 0.92);
    const shipMesh = new THREE.Mesh(shipGeo, materials.woodMat);
    shipMesh.position.y = 1.4;
    shipMesh.rotation.z = 0.28;
    shipMesh.rotation.x = -0.14;
    shipMesh.updateMatrixWorld(true);
    group.add(shipMesh);
    scene.add(group);
    registerPickMesh(shipMesh, 'wood');
    disposables.push(shipGeo);

    const wPt = (lx: number, ly: number, lz: number): [number, number, number] => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(shipMesh.matrixWorld);
      return [v.x, v.y, v.z];
    };
    // Solid hull keel & bow/stern frames leaving deck & upper breach holes passable
    const keelA = wPt(-14, -4.2, 0);
    const keelB = wPt(14, -3.5, 0);
    registerCollider({
      kind: 'capsule',
      ax: keelA[0],
      ay: keelA[1],
      az: keelA[2],
      bx: keelB[0],
      by: keelB[1],
      bz: keelB[2],
      r: 2.3,
    });
    for (const side of [-1, 1] as const) {
      const fA = wPt(3.5, -0.5, side * 4.2);
      const fB = wPt(13.5, 1.5, side * 2.5);
      registerCollider({
        kind: 'capsule',
        ax: fA[0],
        ay: fA[1],
        az: fA[2],
        bx: fB[0],
        by: fB[1],
        bz: fB[2],
        r: 1.4,
      });
    }
    // Masts & bowsprit solid collision
    const m1a = wPt(6, -3, 0);
    const m1b = wPt(6.8, 13.8, 0.8);
    registerCollider({
      kind: 'capsule',
      ax: m1a[0],
      ay: m1a[1],
      az: m1a[2],
      bx: m1b[0],
      by: m1b[1],
      bz: m1b[2],
      r: 0.7,
    });
    const m2a = wPt(-3, -3, 0);
    const m2b = wPt(-5.1, 9.0, 2.4);
    registerCollider({
      kind: 'capsule',
      ax: m2a[0],
      ay: m2a[1],
      az: m2a[2],
      bx: m2b[0],
      by: m2b[1],
      bz: m2b[2],
      r: 0.75,
    });
    return;
  }

  if (landmark.kind === 'ruins') {
    const offsets = [
      [-6.5, -4],
      [6.5, -4],
      [-6.5, 5],
      [6.5, 5],
    ] as const;
    offsets.forEach(([ox, oz], idx) => {
      const h = idx === 2 ? 7.5 : 11.4;
      const colGeo = ensureAoAttribute(new THREE.CylinderGeometry(0.84, 1.05, h, 14), 0.92);
      const col = new THREE.Mesh(colGeo, materials.stoneMat);
      col.position.set(ox, h * 0.5 - 0.8, oz);
      if (idx === 2) col.rotation.z = 0.18;
      group.add(col);
      disposables.push(colGeo);

      const pA = localToWorld(ox, -0.8, oz);
      const pB = localToWorld(ox, h - 0.8, oz);
      registerCollider({
        kind: 'capsule',
        ax: pA[0],
        ay: pA[1],
        az: pA[2],
        bx: pB[0],
        by: pB[1],
        bz: pB[2],
        r: 1.05,
      });
    });
    const lintelGeo = ensureAoAttribute(new THREE.BoxGeometry(15.6, 1.4, 2.2), 0.95);
    const lintel = new THREE.Mesh(lintelGeo, materials.stoneMat);
    lintel.position.set(0, 10.7, -4);
    const lA = localToWorld(-7.4, 10.7, -4);
    const lB = localToWorld(7.4, 10.7, -4);
    registerCollider({
      kind: 'capsule',
      ax: lA[0],
      ay: lA[1],
      az: lA[2],
      bx: lB[0],
      by: lB[1],
      bz: lB[2],
      r: 1.15,
    });

    const fallenGeo = ensureAoAttribute(new THREE.CylinderGeometry(0.84, 0.9, 6.4, 14), 0.85);
    const fallen = new THREE.Mesh(fallenGeo, materials.stoneMat);
    fallen.rotation.z = Math.PI * 0.5;
    fallen.rotation.y = 0.45;
    fallen.position.set(-1.5, 0.4, 7.8);
    const fA = localToWorld(-4.4, 0.4, 9.1);
    const fB = localToWorld(1.4, 0.4, 6.5);
    registerCollider({
      kind: 'capsule',
      ax: fA[0],
      ay: fA[1],
      az: fA[2],
      bx: fB[0],
      by: fB[1],
      bz: fB[2],
      r: 0.95,
    });

    group.add(lintel, fallen);
    scene.add(group);
    registerPickMesh(group, 'rock');
    disposables.push(lintelGeo, fallenGeo);
    return;
  }

  if (landmark.kind === 'grotto') {
    const archGeo = ensureAoAttribute(new THREE.TorusGeometry(8.5, 2.3, 10, 20, Math.PI), 0.85);
    const caveArch = new THREE.Mesh(archGeo, materials.rockMat);
    caveArch.position.set(0, 1.2, 0);
    group.add(caveArch);
    disposables.push(archGeo);

    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI;
      const a1 = ((k + 1) / 5) * Math.PI;
      const pA = localToWorld(Math.cos(a0) * 8.5, 1.2 + Math.sin(a0) * 8.5, 0);
      const pB = localToWorld(Math.cos(a1) * 8.5, 1.2 + Math.sin(a1) * 8.5, 0);
      registerCollider({
        kind: 'capsule',
        ax: pA[0],
        ay: pA[1],
        az: pA[2],
        bx: pB[0],
        by: pB[1],
        bz: pB[2],
        r: 2.3,
      });
    }

    const crystalMat = new THREE.MeshStandardMaterial({
      color: palette.grottoGlow,
      emissive: palette.grottoGlow,
      emissiveIntensity: 1.5,
      roughness: 0.15,
      metalness: 0.25,
    });
    disposables.push(crystalMat);

    const clusterPts = [
      [-3.2, 0.5, -2.5, 4.4, 0.3],
      [2.8, 0.4, 2.1, 3.8, -0.25],
      [-0.8, 0.3, 3.2, 5.1, 0.15],
      [4.2, 0.6, -2.2, 3.2, -0.4],
      [-4.6, 0.8, 1.5, 2.9, 0.42],
    ] as const;
    for (const [cx, cy, cz, ch, tilt] of clusterPts) {
      const spireGeo = new THREE.ConeGeometry(0.85, ch, 6);
      const spire = new THREE.Mesh(spireGeo, crystalMat);
      spire.position.set(cx, cy + ch * 0.42, cz);
      spire.rotation.z = tilt;
      group.add(spire);
      disposables.push(spireGeo);
      const spP = localToWorld(cx, cy + ch * 0.42, cz);
      registerCollider({ kind: 'sphere', x: spP[0], y: spP[1], z: spP[2], r: 1.15 });
    }

    const grottoLight = new THREE.PointLight(palette.grottoGlow, 2.8, 42, 1.5);
    grottoLight.position.set(0, 5.5, 0);
    group.add(grottoLight);
    scene.add(group);
    registerPickMesh(group, 'coral');
    return;
  }

  // monolith: Sculpted Stone Sanctuary & Giant Arched Ribs (open swim-through middle!)
  const monoGeo = ensureAoAttribute(buildStoneArchMonumentGeometry(), 0.94);
  const monoMesh = new THREE.Mesh(monoGeo, materials.stoneMat);
  group.add(monoMesh);

  for (const side of [-1, 1] as const) {
    const sA = localToWorld(0, 0, 0);
    const sB = localToWorld(side * 6.5, 13.8, 0);
    registerCollider({
      kind: 'capsule',
      ax: sA[0],
      ay: sA[1],
      az: sA[2],
      bx: sB[0],
      by: sB[1],
      bz: sB[2],
      r: 1.5,
    });
  }

  const ringGeo = new THREE.TorusGeometry(6.8, 0.22, 8, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
  });
  const runeRing = new THREE.Mesh(ringGeo, ringMat);
  runeRing.rotation.x = Math.PI * 0.5;
  runeRing.position.y = 0.6;
  group.add(runeRing);
  scene.add(group);
  registerPickMesh(monoMesh, 'rock');
  disposables.push(monoGeo, ringGeo, ringMat);
}

function syncBillboardBasis(
  mat: THREE.ShaderMaterial,
  right: THREE.Vector3,
  up: THREE.Vector3
): void {
  const ur = mat.uniforms.uCamRight;
  const uu = mat.uniforms.uCamUp;
  if (ur?.value instanceof THREE.Vector3) ur.value.copy(right);
  if (uu?.value instanceof THREE.Vector3) uu.value.copy(up);
}

function pickRandomSample(list: SurfaceSample[], rng: () => number): SurfaceSample | null {
  if (list.length === 0) return null;
  const idx = Math.floor(rng() * list.length);
  return list[idx] ?? null;
}

const SOLAR_CYCLE_SEC = 210; // ~3.5 minute cycle: sunlit -> shifting shadows -> dusk -> night -> dawn

function smoother01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-5)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function computeSolarCycle(
  elapsed: number,
  baseSunCol: readonly [number, number, number],
  modifierId: TrenchModifierId = 'standard'
): {
  sunDir: THREE.Vector3;
  sunCol: [number, number, number];
  nightMix: number;
  sunStrengthMul: number;
  phase: OceanLightPhase;
} {
  const p = (((elapsed % SOLAR_CYCLE_SEC) + SOLAR_CYCLE_SEC) % SOLAR_CYCLE_SEC) / SOLAR_CYCLE_SEC;

  // Strictly 2*PI-periodic orbit so midnight->dawn->day wraps with zero direction snap
  const orbitAngle = p * Math.PI * 2 - 0.35;
  const sunX = Math.sin(orbitAngle) * 0.42;
  const sunZ = -0.28 - 0.16 * Math.cos(orbitAngle);

  const tiltElev = 0.96 - 0.52 * smoother01(0.22, 0.68, p) + 0.52 * smoother01(0.84, 0.985, p);

  // Quintic easing into night and slow ~28s dawn ease-out back to calm morning
  let nightMix: number;
  if (modifierId === 'night_shift') {
    // Extended Abyssal Night Shift: gentle twilight & long nocturnal biolume exploration
    nightMix =
      p < 0.12
        ? 0.25
        : p < 0.44
          ? 0.25 + 0.75 * smoother01(0.14, 0.44, p)
          : p < 0.86
            ? 1
            : p < 0.985
              ? 1 - 0.75 * smoother01(0.86, 0.985, p)
              : 0.25;
  } else {
    nightMix =
      p < 0.32
        ? 0
        : p < 0.73
          ? smoother01(0.34, 0.73, p)
          : p < 0.85
            ? 1
            : p < 0.985
              ? 1 - smoother01(0.85, 0.985, p)
              : 0;
  }

  const shadowDip = 1 - 0.34 * smoother01(0.24, 0.42, p) * (1 - smoother01(0.54, 0.72, p));

  // Periodic dusk + dawn warm glow that smoothly settles back to 0 before p = 1.0
  const duskWarm = smoother01(0.46, 0.62, p) * (1 - smoother01(0.66, 0.80, p));
  const dawnWarm = smoother01(0.85, 0.92, p) * (1 - smoother01(0.92, 0.985, p));
  const horizonWarm = Math.max(duskWarm, dawnWarm);

  const goldenMul = modifierId === 'golden_tide' ? 1.1 : 1.0;
  const dayR = baseSunCol[0] * (1 + 0.14 * horizonWarm) * goldenMul;
  const dayG = baseSunCol[1] * (1 - 0.14 * horizonWarm) * (modifierId === 'golden_tide' ? 1.05 : 1.0);
  const dayB = baseSunCol[2] * (1 - 0.22 * horizonWarm);
  const moonR = 0.28;
  const moonG = 0.44;
  const moonB = 0.72;

  const r = (dayR * (1 - nightMix) + moonR * nightMix) * shadowDip;
  const g = (dayG * (1 - nightMix) + moonG * nightMix) * shadowDip;
  const b = (dayB * (1 - nightMix) + moonB * nightMix) * shadowDip;

  const sunY = THREE.MathUtils.lerp(Math.max(0.40, tiltElev), 0.78, nightMix);
  const sunDir = new THREE.Vector3(sunX, sunY, sunZ).normalize();

  let phase: OceanLightPhase = 'sunlit';
  if (nightMix >= 0.72) {
    phase = 'night';
  } else if (nightMix >= 0.30) {
    phase = 'dusk';
  } else if (p >= 0.24 && p < 0.56) {
    phase = 'shadows';
  }

  return {
    sunDir,
    sunCol: [r, g, b],
    nightMix,
    sunStrengthMul: (1 - nightMix * 0.35) * shadowDip * (modifierId === 'golden_tide' ? 1.12 : 1.0),
    phase,
  };
}

export async function buildOceanWorldAsync(
  renderer: THREE.WebGLRenderer,
  dive: DailyDiveSpec,
  warmupCamera?: THREE.PerspectiveCamera,
  onProgress?: (pct: number, label: string) => void
): Promise<BuiltOceanWorld> {
  const scene = new THREE.Scene();
  const palette = OCEAN_PALETTES[dive.biome];
  scene.background = new THREE.Color(palette.deepFog);
  const mobile = isMobileViewport();

  const grottoLm = dive.landmarks.find((l) => l.kind === 'grotto');
  const grottoVec = grottoLm
    ? new THREE.Vector3(grottoLm.x, grottoLm.y + 4, grottoLm.z)
    : new THREE.Vector3(0, -34, 0);

  // 1. Adaptive 3D Surface Nets Gorge + 5 Arches + 7 Spurs + Non-Flat Sculpted Knolls (chunked async)
  onProgress?.(16, 'Sculpting 3D coral canyon…');
  const terrain = await buildCanyonSurfaceNetsAsync(dive, mobile, (frac) => {
    onProgress?.(16 + Math.round(frac * 28), 'Sculpting 3D coral canyon…');
  });

  onProgress?.(46, 'Brewing sunlight & ocean optics…');
  await yieldPaintFrame();
  const detailRT = generateDetailTexture(renderer);
  const causticsGen = createCausticsGenerator(renderer);
  causticsGen.update(0);
  const heightMapTex = createTerrainHeightMap(dive, terrain.sampleRoofY);

  const sharedUniforms = createSharedOceanUniforms(
    palette,
    detailRT.texture,
    causticsGen.target.texture,
    heightMapTex,
    grottoVec
  );
  sharedUniforms.uPlayerPos.value.set(dive.spawn.x, dive.spawn.y, dive.spawn.z);

  const postProcessor = createOceanPostProcessor(renderer);
  const rng = createRng(dive.seed ^ 0x9e3779b9);

  const hemiLight = new THREE.HemisphereLight(palette.surfaceSky, palette.deepFog, 1.2);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xe0fbfc, 1.75);
  sunLight.position.set(31, 92, -25);
  scene.add(sunLight);

  const disposables: Array<{ dispose: () => void }> = [
    detailRT,
    heightMapTex,
    terrain.geometry,
  ];

  // Shared custom PBR-style underwater shader materials
  const terrainMat = createWorldMaterial(palette, sharedUniforms, 0);
  const rockMat = createWorldMaterial(palette, sharedUniforms, 1);
  const stoneMat = createWorldMaterial(palette, sharedUniforms, 2);
  const woodMat = createWorldMaterial(palette, sharedUniforms, 3);
  const spongeMat = createWorldMaterial(palette, sharedUniforms, 4);
  const coralMat = createWorldMaterial(palette, sharedUniforms, 5);
  const urchinMat = createWorldMaterial(palette, sharedUniforms, 6);
  const shellMat = createWorldMaterial(palette, sharedUniforms, 7);
  disposables.push(terrainMat, rockMat, stoneMat, woodMat, spongeMat, coralMat, urchinMat, shellMat);

  // Spatial Hash Grid (16m x 16m XZ buckets) for fast O(1) solid object collision & exact triangle picking
  const GRID_CELL = 16;
  const GRID_NX = Math.ceil((WORLD_HALF_X * 2) / GRID_CELL) + 1;
  const GRID_NZ = Math.ceil((WORLD_HALF_Z * 2) / GRID_CELL) + 1;
  const colliderBuckets: SolidCollider[][] = Array.from(
    { length: GRID_NX * GRID_NZ },
    () => []
  );
  const pickInstBuckets: PickInstItem[][] = Array.from(
    { length: GRID_NX * GRID_NZ },
    () => []
  );
  const pickCenterTmp = new THREE.Vector3();

  const registerCollider = (col: SolidCollider): void => {
    let minX: number;
    let maxX: number;
    let minZ: number;
    let maxZ: number;
    if (col.kind === 'sphere') {
      const cRad = col.outerR ?? col.r;
      minX = col.x - cRad;
      maxX = col.x + cRad;
      minZ = col.z - cRad;
      maxZ = col.z + cRad;
    } else {
      minX = Math.min(col.ax, col.bx) - col.r;
      maxX = Math.max(col.ax, col.bx) + col.r;
      minZ = Math.min(col.az, col.bz) - col.r;
      maxZ = Math.max(col.az, col.bz) + col.r;
    }
    const ix0 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((minX + WORLD_HALF_X) / GRID_CELL)));
    const ix1 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((maxX + WORLD_HALF_X) / GRID_CELL)));
    const iz0 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((minZ + WORLD_HALF_Z) / GRID_CELL)));
    const iz1 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((maxZ + WORLD_HALF_Z) / GRID_CELL)));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        colliderBuckets[iz * GRID_NX + ix]!.push(col);
      }
    }
  };

  const registerPickInstance = (
    inst: THREE.InstancedMesh,
    instanceId: number,
    localMat: THREE.Matrix4,
    maxScale: number,
    surface: CamoSurfaceType
  ): void => {
    if (!inst.geometry.boundingSphere) {
      inst.geometry.computeBoundingSphere();
    }
    const bs = inst.geometry.boundingSphere;
    if (!bs) return;
    pickCenterTmp.copy(bs.center).applyMatrix4(localMat);
    const boundR = Math.max(0.25, bs.radius * maxScale * 1.06);
    const item: PickInstItem = {
      inst,
      instanceId,
      x: pickCenterTmp.x,
      y: pickCenterTmp.y,
      z: pickCenterTmp.z,
      boundR,
      surface,
      rayStamp: 0,
    };
    const ix0 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((item.x - boundR + WORLD_HALF_X) / GRID_CELL)));
    const ix1 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((item.x + boundR + WORLD_HALF_X) / GRID_CELL)));
    const iz0 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((item.z - boundR + WORLD_HALF_Z) / GRID_CELL)));
    const iz1 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((item.z + boundR + WORLD_HALF_Z) / GRID_CELL)));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        pickInstBuckets[iz * GRID_NX + ix]!.push(item);
      }
    }
  };

  // 2. Underwater Atmospheric Scattering Backdrop Dome
  const skyGeo = new THREE.SphereGeometry(520, 28, 18);
  const skyMat = createOceanBackdropMaterial(sharedUniforms);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  const terrainMesh = new THREE.Mesh(terrain.geometry, terrainMat);
  terrainMesh.frustumCulled = false;
  scene.add(terrainMesh);

  // 3. Rippling Overhead Water Surface Canopy (Snell's window + TIR reflection)
  const waterGeo = new THREE.PlaneGeometry(WORLD_HALF_X * 3.4, WORLD_HALF_Z * 3.4, 64, 80);
  waterGeo.rotateX(Math.PI * 0.5);
  const waterMat = createWaterSurfaceMaterial(sharedUniforms);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = SURFACE_Y;
  waterMesh.frustumCulled = false;
  scene.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Clear-zone guard so boulders/corals/kelp never swallow player spawn
  const isClearSpot = (x: number, _y: number, z: number, extraPad = 0): boolean => {
    const dxS = x - dive.spawn.x;
    const dzS = z - dive.spawn.z;
    if (dxS * dxS + dzS * dzS < Math.pow(7.2 + extraPad, 2)) return false;
    return true;
  };

  const pickMeshes: Array<{ obj: THREE.Object3D; surface: CamoSurfaceType }> = [];
  const registerPickMesh = (obj: THREE.Object3D, surface: CamoSurfaceType): void => {
    pickMeshes.push({ obj, surface });
  };

  // Harvest Surface Nets mesh anchor buckets — strictly filtered to VISIBLE interior canyon walls & playable seabed!
  const sandEdgeVerts: SurfaceSample[] = [];
  const flatSandVerts: SurfaceSample[] = [];
  const crossWingFloorVerts: SurfaceSample[] = [];
  const rockShelfVerts: SurfaceSample[] = [];
  const cliffWallVerts: SurfaceSample[] = [];
  const wallCornerVerts: SurfaceSample[] = [];
  const endWallVerts: SurfaceSample[] = [];
  const overhangVerts: SurfaceSample[] = [];
  const highCliffVerts: SurfaceSample[] = [];
  const sightlineShelfVerts: SurfaceSample[] = [];
  const sightlineFloorVerts: SurfaceSample[] = [];

  // Stratified spatial cell maps guaranteeing zero bald patches on vertical cliff walls or wide seabed ground
  const wallCellMap = new Map<string, SurfaceSample>();
  const floorCellMap = new Map<string, SurfaceSample>();

  for (let i = 0; i < terrain.vertexCount; i++) {
    const x = terrain.positions[i * 3]!;
    const y = terrain.positions[i * 3 + 1]!;
    const z = terrain.positions[i * 3 + 2]!;
    const nx = terrain.normals[i * 3]!;
    const ny = terrain.normals[i * 3 + 1]!;
    const nz = terrain.normals[i * 3 + 2]!;
    const sandMask = terrain.sandMasks[i]!;

    if (y > SURFACE_Y - 1.4 || Math.abs(x) > WORLD_HALF_X - 6 || Math.abs(z) > WORLD_HALF_Z - 6) {
      continue;
    }

    const cx = getChannelCenterX(z, dive);
    const halfW = getChannelHalfWidth(z, dive);
    const absDx = Math.abs(x - cx);

    // Exclude invisible outer back-mountain plateaus so 100% of rocks, corals, moss & kelp land inside visible canyon!
    if (absDx > halfW + 30 || Math.abs(z) > 208 || Math.abs(x) > 168) {
      continue;
    }

    const s: SurfaceSample = { x, y, z, nx, ny, nz, sandMask };
    const inSightline = z > -40 && z < 180 && absDx < halfW + 10;
    const isCornerOrWallBand = absDx >= halfW * 0.56 || Math.abs(z) >= 132 || Math.abs(x) >= 118;
    const inCrossWing = Math.abs(z + 4) <= 56 && absDx >= 16;

    if (ny < -0.14 && y > -46) {
      overhangVerts.push(s);
    } else if (sandMask < 0.48 && ny >= -0.20 && ny <= 0.50) {
      // Capture ALL vertical & steep-sloped inner cliff walls (not just exact 90° ledges)
      cliffWallVerts.push(s);
      if (y > -26 && y < -3.2) highCliffVerts.push(s);
    } else if (sandMask < 0.48 && ny > 0.50) {
      rockShelfVerts.push(s);
      if (inSightline) sightlineShelfVerts.push(s);
      if (y > -24 && y < -3.5) highCliffVerts.push(s);
    }

    if (isCornerOrWallBand && ny > -0.24 && ny < 0.68 && y < SURFACE_Y - 2.4) {
      wallCornerVerts.push(s);
    }

    if (
      (Math.abs(z) >= 172 && absDx < halfW + 28 && y < SURFACE_Y - 1.8 && ny > -0.3) ||
      (Math.abs(x) >= 122 && Math.abs(z + 4) <= 64 && y < SURFACE_Y - 1.8 && ny > -0.3)
    ) {
      endWallVerts.push(s);
    }

    if (sandMask >= 0.18 && sandMask <= 0.85 && ny > 0.45) {
      sandEdgeVerts.push(s);
      if (inSightline) sightlineFloorVerts.push(s);
      if (inCrossWing) crossWingFloorVerts.push(s);
    } else if (sandMask > 0.60 && ny > 0.58) {
      flatSandVerts.push(s);
      if (inCrossWing) crossWingFloorVerts.push(s);
    }

    // Populate stratified vertical wall cell grid (11m XZ x 7.5m Y)
    if (sandMask < 0.52 && ny >= -0.22 && ny <= 0.58 && y < SURFACE_Y - 2.0) {
      const wk = `${Math.floor(x / 11)}:${Math.floor(y / 7.5)}:${Math.floor(z / 11)}`;
      if (!wallCellMap.has(wk)) wallCellMap.set(wk, s);
    }
    // Populate stratified playable seabed cell grid (13m x 13m XZ)
    if (ny > 0.54 && absDx <= halfW + 8 && Math.abs(z) <= 188 && y < SURFACE_Y - 4.0) {
      const fk = `${Math.floor(x / 13)}:${Math.floor(z / 13)}`;
      if (!floorCellMap.has(fk)) floorCellMap.set(fk, s);
    }
  }

  const stratifiedWallCells = Array.from(wallCellMap.values());
  const stratifiedFloorCells = Array.from(floorCellMap.values());
  // Deterministic shuffle so partial iterations cover the entire canyon evenly
  for (let i = stratifiedWallCells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = stratifiedWallCells[i]!;
    stratifiedWallCells[i] = stratifiedWallCells[j]!;
    stratifiedWallCells[j] = tmp;
  }
  for (let i = stratifiedFloorCells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = stratifiedFloorCells[i]!;
    stratifiedFloorCells[i] = stratifiedFloorCells[j]!;
    stratifiedFloorCells[j] = tmp;
  }

  const pickRockSurface = (): SurfaceSample => {
    const picked =
      sightlineShelfVerts.length > 0 && rng() < 0.22
        ? pickRandomSample(sightlineShelfVerts, rng)
        : pickRandomSample(rockShelfVerts, rng) ?? pickRandomSample(cliffWallVerts, rng);
    if (picked) return picked;
    const z = (rng() - 0.5) * (WORLD_HALF_Z * 1.65);
    const x =
      getChannelCenterX(z, dive) + (rng() < 0.5 ? -1 : 1) * (getChannelHalfWidth(z, dive) + 2);
    const y = terrain.sampleFloorY(x, z);
    return { x, y, z, nx: 0, ny: 1, nz: 0, sandMask: 0.1 };
  };

  // 4. Sculpted Gorge Boulders, Cliff Crags & Carpeting Sea Pebbles (boulders solid-collided)
  onProgress?.(54, 'Growing swaying corals & reef shelves…');
  await yieldPaintFrame();
  const dummy = new THREE.Object3D();
  const identityMat = new THREE.Matrix4();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normVec = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();

  const cragAnchorVerts: Array<{ x: number; y: number; z: number }> = [];
  const reefPatchAnchors: SurfaceSample[] = [];

  // 4a. Eroded Reef Boulders + Cantilevered Wall Crags + Wide-Basin Patch-Reef Outcrops
  let wallRockCursor = 0;
  let floorRockCursor = 0;
  for (let vIdx = 0; vIdx < 3; vIdx++) {
    const rGeo = ensureAoAttribute(buildErodedRockGeometry(dive.seed + vIdx * 31, 2), 0.9);
    const count = mobile ? 155 : 245;
    const rInst = new THREE.InstancedMesh(rGeo, rockMat, count);
    rInst.frustumCulled = false;

    const wallBudget = Math.floor(count * 0.34);
    const floorPatchBudget = Math.floor(count * 0.66);

    for (let i = 0; i < count; i++) {
      let rx = 0;
      let ry = -32;
      let rz = 0;
      let isHighCrag = false;
      let isFloorOutcrop = false;

      if (i < 16 && endWallVerts.length > 0) {
        // Sculpted rocky buttresses & craggy ledges breaking up N/S and E/W canyon end walls
        const ep = pickRandomSample(endWallVerts, rng)!;
        rx = ep.x + ep.nx * (0.6 + rng() * 1.8) + (rng() - 0.5) * 2.4;
        ry = ep.y + (rng() - 0.35) * 2.2;
        rz = ep.z + ep.nz * (0.6 + rng() * 1.8) + (rng() - 0.5) * 2.4;
        isHighCrag = true;
      } else if (i < wallBudget && stratifiedWallCells.length > 0) {
        // Evenly distributed rock crags & ledges breaking up EVERY vertical cliff wall face
        const wp = stratifiedWallCells[wallRockCursor++ % stratifiedWallCells.length]!;
        rx = wp.x + wp.nx * (0.35 + rng() * 1.4) + (rng() - 0.5) * 2.2;
        ry = wp.y + (rng() - 0.4) * 1.8;
        rz = wp.z + wp.nz * (0.35 + rng() * 1.4) + (rng() - 0.5) * 2.2;
        isHighCrag = true;
      } else if (i < floorPatchBudget && stratifiedFloorCells.length > 0) {
        // Stepping-stone patch-reef boulder outcrops distributed across the entire wide (+) seabed & wings!
        for (let tries = 0; tries < 5; tries++) {
          const fp =
            tries === 0
              ? stratifiedFloorCells[floorRockCursor++ % stratifiedFloorCells.length]!
              : pickRandomSample(crossWingFloorVerts, rng) ?? pickRandomSample(flatSandVerts, rng) ?? pickRockSurface();
          rx = fp.x + (rng() - 0.5) * 3.8;
          rz = fp.z + (rng() - 0.5) * 3.8;
          ry = terrain.sampleFloorY(rx, rz);
          if (isClearSpot(rx, ry, rz, 2.2)) {
            isFloorOutcrop = true;
            break;
          }
        }
      } else {
        for (let tries = 0; tries < 6; tries++) {
          const sample =
            rng() < 0.32 && crossWingFloorVerts.length > 0
              ? pickRandomSample(crossWingFloorVerts, rng)
              : rng() < 0.68
                ? pickRandomSample(sandEdgeVerts, rng) ?? pickRandomSample(rockShelfVerts, rng)
                : pickRandomSample(flatSandVerts, rng);
          if (sample) {
            rx = sample.x + (rng() - 0.5) * 2.6;
            rz = sample.z + (rng() - 0.5) * 2.6;
            ry = terrain.sampleFloorY(rx, rz);
          } else {
            rz = (rng() - 0.5) * (WORLD_HALF_Z * 1.72);
            const hw = getChannelHalfWidth(rz, dive);
            rx = getChannelCenterX(rz, dive) + (rng() < 0.5 ? -1 : 1) * (hw - 2 + rng() * 14);
            ry = terrain.sampleFloorY(rx, rz);
          }
          if (isClearSpot(rx, ry, rz, 1.5)) break;
        }
      }

      const sx = isHighCrag ? 2.2 + rng() * 3.6 : 1.2 + rng() * 3.5;
      const sy = isHighCrag ? 1.6 + rng() * 2.8 : 0.9 + rng() * 2.6;
      const sz = isHighCrag ? 2.0 + rng() * 3.4 : 1.2 + rng() * 3.4;
      const py = ry + sy * 0.16;
      dummy.position.set(rx, py, rz);
      dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rInst.setMatrixAt(i, dummy.matrix);

      const maxAxis = Math.max(sx, sy, sz);
      const rockGeoR = rGeo.boundingSphere?.radius ?? 1.25;
      registerPickInstance(rInst, i, dummy.matrix, maxAxis, 'rock');

      // Register solid boulder collider (tight r for diver swim, outerR for zero-burial artifact placement)
      registerCollider({
        kind: 'sphere',
        x: rx,
        y: py,
        z: rz,
        r: ((sx + sy + sz) / 3) * 0.78,
        outerR: maxAxis * rockGeoR * 1.04,
        surfaceTag: 'rock',
      });

      if (isFloorOutcrop && reefPatchAnchors.length < 240) {
        reefPatchAnchors.push({ x: rx, y: py + sy * 0.35, z: rz, nx: 0, ny: 1, nz: 0, sandMask: 0.4 });
      }
      if (!isHighCrag && cragAnchorVerts.length < 420 && rng() < 0.48) {
        cragAnchorVerts.push({ x: rx, y: py + sy * 0.45, z: rz });
      }
    }
    rInst.instanceMatrix.needsUpdate = true;
    rInst.computeBoundingSphere();
    scene.add(rInst);
    disposables.push(rGeo);
  }

  // 4b. Carpeting Sea Pebbles & Reef Rubble across wide sand flats, (+) wings, and rock skirts
  for (let pIdx = 0; pIdx < 2; pIdx++) {
    const pGeo = ensureAoAttribute(buildPebbleGeometry(dive.seed + pIdx * 53 + 17), 0.92);
    const count = mobile ? 290 : 480;
    const pInst = new THREE.InstancedMesh(pGeo, rockMat, count);
    pInst.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const sample =
        (i % 3 === 0 && stratifiedFloorCells.length > 0
          ? stratifiedFloorCells[(i + pIdx * 137) % stratifiedFloorCells.length]
          : i % 3 === 1 && crossWingFloorVerts.length > 0
            ? pickRandomSample(crossWingFloorVerts, rng)
            : rng() < 0.55
              ? pickRandomSample(flatSandVerts, rng)
              : pickRandomSample(sandEdgeVerts, rng)) ?? pickRockSurface();
      const px = sample.x + (rng() - 0.5) * 5.6;
      const pz = sample.z + (rng() - 0.5) * 5.6;
      const py = terrain.sampleFloorY(px, pz);
      const sc = 0.24 + rng() * 0.62;
      const psx = sc * (0.85 + rng() * 0.5);
      const psy = sc * (0.45 + rng() * 0.35);
      const psz = sc * (0.85 + rng() * 0.5);

      dummy.position.set(px, py + sc * 0.08, pz);
      dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
      dummy.scale.set(psx, psy, psz);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
      registerPickInstance(pInst, i, dummy.matrix, Math.max(psx, psy, psz), 'rock');
    }
    pInst.instanceMatrix.needsUpdate = true;
    pInst.computeBoundingSphere();
    scene.add(pInst);
    disposables.push(pGeo);
  }

  // 5. Dense Clustered Corals, Gorgonian Sea Fans & Sponges — evenly distributed across ALL visible walls & wide (+) seabed!
  await yieldPaintFrame();
  const cScale = mobile ? 0.50 : 0.82;
  const coralBatches = [
    { geo: ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 101, false), 0.96), count: Math.round(1080 * cScale), fan: false },
    { geo: ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 202, true), 0.96), count: Math.round(1180 * cScale), fan: true },
    { geo: ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 307, false), 0.96), count: Math.round(920 * cScale), fan: false },
    { geo: ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 419, true), 0.96), count: Math.round(1040 * cScale), fan: true },
  ] as const;

  let stratWallCoralCursor = 0;
  let stratFloorCoralCursor = 0;
  let reefPatchCoralCursor = 0;

  const placeReefClustered = (
    count: number,
    inst: THREE.InstancedMesh,
    preferWalls: boolean,
    minScale: number,
    maxScale: number
  ): void => {
    let clusterCenter: SurfaceSample = pickRockSurface();
    let clusterIsWall = preferWalls;
    for (let i = 0; i < count; i++) {
      if (i % 4 === 0) {
        if (preferWalls) {
          clusterIsWall = true;
          if (i < Math.floor(count * 0.68) && stratifiedWallCells.length > 0) {
            // Walk EVERY vertical cliff wall cell systematically so zero walls look empty!
            clusterCenter = stratifiedWallCells[stratWallCoralCursor++ % stratifiedWallCells.length]!;
          } else if (endWallVerts.length > 0 && rng() < 0.35) {
            clusterCenter = pickRandomSample(endWallVerts, rng) ?? pickRockSurface();
          } else if (cliffWallVerts.length > 0) {
            clusterCenter = pickRandomSample(cliffWallVerts, rng) ?? pickRockSurface();
          } else {
            clusterCenter = pickRockSurface();
          }
        } else {
          const roll = rng();
          if (roll < 0.34 && reefPatchAnchors.length > 0) {
            // Living coral heads blooming directly on wide-floor boulder patch-reefs!
            clusterCenter = reefPatchAnchors[reefPatchCoralCursor++ % reefPatchAnchors.length]!;
            clusterIsWall = false;
          } else if (roll < 0.62 && stratifiedFloorCells.length > 0) {
            // Coral gardens distributed evenly across the entire wide (+) seabed & East/West wings!
            clusterCenter = stratifiedFloorCells[stratFloorCoralCursor++ % stratifiedFloorCells.length]!;
            clusterIsWall = false;
          } else if (roll < 0.82 && stratifiedWallCells.length > 0) {
            // Coral shelves jutting out from inner cliff walls!
            clusterCenter = stratifiedWallCells[stratWallCoralCursor++ % stratifiedWallCells.length]!;
            clusterIsWall = true;
          } else {
            clusterCenter = pickRandomSample(sandEdgeVerts, rng) ?? pickRockSurface();
            clusterIsWall = clusterCenter.ny < 0.42;
          }
        }
      }

      const jx = clusterCenter.x + (rng() - 0.5) * 3.2;
      const jz = clusterCenter.z + (rng() - 0.5) * 3.2;
      const jy = clusterIsWall
        ? clusterCenter.y + (rng() - 0.5) * 2.0
        : terrain.sampleFloorY(jx, jz);
      let px = clusterIsWall ? clusterCenter.x + clusterCenter.nx * 0.16 + (rng() - 0.5) * 1.4 : jx;
      let pz = clusterIsWall ? clusterCenter.z + clusterCenter.nz * 0.16 + (rng() - 0.5) * 1.4 : jz;
      let py = Math.min(SURFACE_Y - 1.8, jy) - 0.08;

      if (!isClearSpot(px, jy, pz)) {
        px = clusterCenter.x;
        py = clusterCenter.y - 0.1;
        pz = clusterCenter.z;
      }

      normVec.set(clusterCenter.nx, Math.max(-0.15, clusterCenter.ny), clusterCenter.nz);
      normVec.lerp(upVec, clusterIsWall ? 0.28 : 0.68).normalize();
      alignQuat.setFromUnitVectors(upVec, normVec);
      spinQuat.setFromAxisAngle(upVec, rng() * Math.PI * 2);
      dummy.position.set(px, py, pz);
      dummy.quaternion.copy(alignQuat).multiply(spinQuat);

      const sc = minScale + rng() * (maxScale - minScale);
      const csx = sc * (0.88 + rng() * 0.36);
      const csy = sc * (0.88 + rng() * 0.46);
      const csz = sc * (0.88 + rng() * 0.36);
      dummy.scale.set(csx, csy, csz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      registerPickInstance(inst, i, dummy.matrix, Math.max(csx, csy, csz), 'coral');

      // Register solid collision on reef corals & sponges
      if (sc >= 0.9 && isClearSpot(px, py + sc * 0.5, pz, 0.2)) {
        const geoR = inst.geometry.boundingSphere?.radius ?? 0.9;
        registerCollider({
          kind: 'sphere',
          x: px + normVec.x * sc * 0.45,
          y: py + normVec.y * sc * 0.45,
          z: pz + normVec.z * sc * 0.45,
          r: sc * 0.46,
          outerR: Math.max(csx, csy, csz) * geoR * 0.85,
          surfaceTag: 'coral',
        });
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  };

  for (let bIdx = 0; bIdx < coralBatches.length; bIdx++) {
    const batch = coralBatches[bIdx]!;
    const cInst = new THREE.InstancedMesh(batch.geo, coralMat, batch.count);
    cInst.frustumCulled = false;
    placeReefClustered(batch.count, cInst, batch.fan, 0.92, 2.75);
    scene.add(cInst);
    disposables.push(batch.geo);
    if ((bIdx & 1) === 1) await yieldPaintFrame();
  }

  const spongeBatches = [
    { geo: ensureAoAttribute(buildTubeSpongeGeometry(dive.seed + 303), 0.94), count: mobile ? 380 : 660, walls: true },
    { geo: ensureAoAttribute(buildBarrelSpongeGeometry(dive.seed + 404), 0.94), count: mobile ? 300 : 520, walls: false },
  ] as const;

  for (const batch of spongeBatches) {
    const sInst = new THREE.InstancedMesh(batch.geo, spongeMat, batch.count);
    sInst.frustumCulled = false;
    placeReefClustered(batch.count, sInst, batch.walls, 0.95, 2.60);
    scene.add(sInst);
    disposables.push(batch.geo);
  }

  // 6. Lush Dense Oceanic Vegetation (1 fast zero-GC InstancedMesh draw call)
  onProgress?.(68, 'Weaving kelp cathedrals & flowing wall moss…');
  await yieldPaintFrame();
  const kelpGeo = buildKelpStripGeometry(5);
  const kelpMat = createKelpAndFloraMaterial(palette, sharedUniforms);
  disposables.push(kelpGeo, kelpMat);

  const curveList: number[] = [];
  const propsList: number[] = [];
  const floraPosLen: number[] = [];

  const glintAnchors: Array<{ x: number; y: number; z: number; baseH: number; hueBias: number }> = [];

  const pushFlora = (
    x: number,
    y: number,
    z: number,
    len: number,
    yaw: number,
    tilt: number,
    width: number,
    baseH: number,
    typeId: number,
    archK: number
  ): void => {
    floraPosLen.push(x, y, z, len);
    curveList.push(yaw, tilt, width, baseH);
    propsList.push(typeId, rng(), rng(), archK);
  };

  // Phyllotaxis giant-kelp column generator (golden-angle frond spiral + sunlit canopy crown)
  const spawnKelpTower = (
    kx: number,
    ky: number,
    kz: number,
    useIridescent: boolean,
    minRoom = 9
  ): void => {
    const clearance = SURFACE_Y - 1.5 - ky;
    if (clearance < minRoom) return;

    const GOLDEN_ANGLE = 2.39996323;
    const colHeight = Math.min(clearance - 0.4, (minRoom < 7 ? 7.5 : 17.5) + rng() * 17.5);
    const stipeCount = 2 + Math.floor(rng() * 2.4);
    const rootTwist = rng() * Math.PI * 2;
    const helixFreq = 0.12 + rng() * 0.14;
    const holdfastRad = 0.24 + rng() * 0.30;
    const bowDir = rng() * Math.PI * 2;
    const bowSpan = 0.35 + rng() * 1.1;
    const frondScale = 0.85 + rng() * 0.42;

    const sampleStipe = (stipeIdx: number, elev: number): [number, number, number] => {
      const frac = Math.max(0, Math.min(1, elev / Math.max(colHeight, 1)));
      const az = rootTwist + (stipeIdx * Math.PI * 2) / stipeCount + elev * helixFreq;
      const r = holdfastRad * (1 - 0.52 * frac) + 0.08 * Math.sin(frac * Math.PI);
      const swayBow = bowSpan * Math.sin(frac * Math.PI * 0.85) * frac;
      return [
        kx + Math.cos(az) * r + Math.cos(bowDir) * swayBow,
        kz + Math.sin(az) * r + Math.sin(bowDir) * swayBow,
        az,
      ];
    };

    // Fibrous central kelp stipes rising from holdfast to surface canopy
    for (let s = 0; s < stipeCount; s++) {
      const segStep = 1.9;
      for (let elev = 0; elev < colHeight - 0.8; elev += segStep) {
        const [sx, sz, az] = sampleStipe(s, elev);
        pushFlora(sx, ky + elev - 0.12, sz, 2.3, az + Math.PI * 0.5, 0.08, 0.17, elev, 1, 0.32);
      }
    }

    // Golden-angle phyllotaxis frond spiral with broader sunlit canopy leaves near crown
    const totalFronds = Math.floor(
      colHeight * (mobile ? (useIridescent ? 12 : 10) : useIridescent ? 16 : 14)
    );
    const phase0 = rng() * Math.PI * 2;
    for (let i = 0; i < totalFronds; i++) {
      const rank = (i + rng() * 0.7) / Math.max(totalFronds, 1);
      const elev = Math.pow(rank, 0.92) * colHeight;
      const sIdx = i % stipeCount;
      const [fx, fz] = sampleStipe(sIdx, elev);

      const canopyBoost = rank > 0.72 ? 1.18 : 1.0;
      const bladeLen =
        (0.74 + 0.78 * Math.sin(rank * Math.PI * 0.88 + 0.2)) *
        frondScale *
        canopyBoost *
        (useIridescent ? 1.24 : 1.14);
      const tiltAng = (0.34 + 0.52 * (1 - rank * 0.45)) * (0.8 + rng() * 0.4);
      const speciesId = useIridescent
        ? rng() < 0.76
          ? 3
          : 4
        : rng() < 0.20
          ? 4
          : 0;
      const bladeW = bladeLen * (speciesId === 3 ? 0.15 + rng() * 0.05 : 0.18 + rng() * 0.07) + 0.035;
      const yawAng = phase0 + i * GOLDEN_ANGLE + (rng() - 0.5) * 0.35;

      pushFlora(
        fx,
        ky + elev,
        fz,
        bladeLen,
        yawAng,
        tiltAng,
        bladeW,
        elev,
        speciesId,
        0.42 + rng() * 0.48
      );
    }

    // Bioluminescent spore anchors nestled along the kelp column
    const sporeCount = Math.floor(colHeight * 2.4);
    for (let i = 0; i < sporeCount; i++) {
      const frac = rng();
      const elev = frac * colHeight;
      const ang = i * GOLDEN_ANGLE + rng() * 0.6;
      const rad = (0.22 + rng() * 0.72) * (1 - 0.4 * frac);
      const [bx, bz] = sampleStipe(i % stipeCount, elev);
      glintAnchors.push({
        x: bx + Math.cos(ang) * rad,
        y: ky + elev,
        z: bz + Math.sin(ang) * rad,
        baseH: elev,
        hueBias: useIridescent ? rng() : rng() * 0.72,
      });
    }
  };

  // Mid-height bushy kelp & swaying ribbon-seaweed thicket generator (fills wide seabed & reef outcrops!)
  const spawnKelpBush = (bx: number, by: number, bz: number, bushyScale = 1.0): void => {
    if (by > SURFACE_Y - 3.0) return;
    const fronds = mobile ? 7 : 11;
    const baseYaw = rng() * Math.PI * 2;
    const bushSpecies = rng() < 0.42 ? 0 : rng() < 0.74 ? 2 : rng() < 0.90 ? 4 : 3;
    for (let f = 0; f < fronds; f++) {
      const ang = baseYaw + (f / fronds) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const rad = 0.25 + rng() * 1.15 * bushyScale;
      const bladeLen = (1.6 + rng() * 3.1) * bushyScale;
      pushFlora(
        bx + Math.cos(ang) * rad,
        by - 0.08,
        bz + Math.sin(ang) * rad,
        bladeLen,
        ang,
        0.18 + rng() * 0.46,
        0.11 + rng() * 0.14,
        0.4,
        bushSpecies,
        0.34 + rng() * 0.44
      );
    }
  };

  // 6a. Dense Vertical Kelp Cathedrals across every canyon zone + sprawling East/West (+) wings!
  const sightlineTowerSpots: Array<[number, number, boolean]> = [
    [182, -14, true],
    [174, -12, true],
    [170, 12.5, true],
    [160, 15, false],
    [156, -14, false],
    [152, 11.5, true],
    [140, 14.5, true],
    [134, -12.5, false],
    [118, 12, true],
    [102, -13.5, false],
    [86, 13.5, true],
    [72, -12, true],
    [54, 14.5, true],
    [38, 16, false],
    [32, -13, false],
    [12, 13, true],
    [-4, 15.5, false],
    [-16, -13, false],
    [-28, -16, true],
    [-42, 14, true],
    [-56, 15, false],
    [-70, -13, true],
    [-84, -15.5, false],
    [-98, 13, false],
    [-112, 15, true],
    [-124, -12, true],
    [-142, 13.5, true],
    [-158, -13.5, false],
    [-172, 12, true],
    // East Coral Wing & West Lagoon Wing (+) towering kelp groves filling the wide mid-map expanse
    [28, 30, false],
    [22, 48, true],
    [16, 44, true],
    [10, 68, false],
    [4, 62, false],
    [-2, 32, true],
    [-8, 52, true],
    [-12, 76, true],
    [-18, 34, false],
    [-22, 42, false],
    [-28, 60, true],
    [-34, 30, false],
    [26, -32, true],
    [18, -54, false],
    [12, -46, false],
    [6, -74, true],
    [0, -64, true],
    [-4, -30, false],
    [-12, -52, true],
    [-16, -78, true],
    [-24, -40, false],
    [-32, -58, true],
    [-36, -28, false],
  ];
  for (const [tz, sideOff, irid] of sightlineTowerSpots) {
    const tx = getChannelCenterX(tz, dive) + sideOff;
    const ty = terrain.sampleFloorY(tx, tz);
    if (isClearSpot(tx, ty, tz, 1.0)) {
      spawnKelpTower(tx, ty, tz, irid);
    }
  }

  // Stratified floor kelp cathedrals spread evenly across the entire wide seabed & (+) wings
  const floorTowerTarget = mobile ? 84 : 132;
  for (let c = 0; c < floorTowerTarget; c++) {
    const sample =
      c < Math.floor(floorTowerTarget * 0.65) && stratifiedFloorCells.length > 0
        ? stratifiedFloorCells[(c * 3) % stratifiedFloorCells.length]
        : rng() < 0.42 && crossWingFloorVerts.length > 0
          ? pickRandomSample(crossWingFloorVerts, rng)
          : rng() < 0.72
            ? pickRandomSample(sandEdgeVerts, rng)
            : pickRandomSample(flatSandVerts, rng);
    if (!sample) continue;
    const kx = sample.x + (rng() - 0.5) * 6.0;
    const kz = sample.z + (rng() - 0.5) * 6.0;
    const ky = terrain.sampleFloorY(kx, kz);
    if (!isClearSpot(kx, ky, kz, 1.6)) continue;
    const inCove = Math.abs(kz - dive.kelpCoveZ) < 42 || Math.abs(kz + 4) < 48;
    spawnKelpTower(kx, ky, kz, inCove ? rng() < 0.58 : rng() < 0.42);
  }

  await yieldPaintFrame();

  // Mid-height swaying kelp bushes around floor reef outcrops & across every open ground sector
  for (let i = 0; i < reefPatchAnchors.length; i++) {
    const rp = reefPatchAnchors[i]!;
    if (isClearSpot(rp.x, rp.y, rp.z, 1.2)) {
      spawnKelpBush(rp.x + (rng() - 0.5) * 2.2, terrain.sampleFloorY(rp.x, rp.z), rp.z + (rng() - 0.5) * 2.2, 0.9 + rng() * 0.45);
    }
  }
  const bushStep = mobile ? 2 : 1;
  for (let i = 0; i < stratifiedFloorCells.length; i += bushStep) {
    const fc = stratifiedFloorCells[i]!;
    const bx = fc.x + (rng() - 0.5) * 5.2;
    const bz = fc.z + (rng() - 0.5) * 5.2;
    const by = terrain.sampleFloorY(bx, bz);
    if (isClearSpot(bx, by, bz, 1.5)) {
      spawnKelpBush(bx, by, bz, 0.8 + rng() * 0.55);
    }
  }

  // Wall & canyon-corner kelp columns climbing steep inner cliffs, (+) wing walls & canyon end walls
  const wallTowerTarget = mobile ? 76 : 124;
  for (let c = 0; c < wallTowerTarget; c++) {
    const sample =
      c < Math.floor(wallTowerTarget * 0.65) && stratifiedWallCells.length > 0
        ? stratifiedWallCells[(c * 5) % stratifiedWallCells.length]
        : (c % 3 === 0 && endWallVerts.length > 0
            ? pickRandomSample(endWallVerts, rng)
            : pickRandomSample(cliffWallVerts, rng)) ?? pickRandomSample(rockShelfVerts, rng);
    if (!sample) continue;
    const kx = sample.x + sample.nx * 0.72 + (rng() - 0.5) * 2.2;
    const kz = sample.z + sample.nz * 0.72 + (rng() - 0.5) * 2.2;
    const ky = Math.min(SURFACE_Y - 6.8, sample.y - 0.35);
    if (!isClearSpot(kx, ky, kz, 1.2)) continue;
    spawnKelpTower(kx, ky, kz, rng() < 0.52, 5.0);
  }

  await yieldPaintFrame();

  // 6b. Stratified Vertical Cliff-Wall Tapestry (Guarantees EVERY visible vertical wall patch has flowing moss + kelp drapes!)
  const wallCellMossBlades = mobile ? 4 : 6;
  const wallCellDrapes = mobile ? 2 : 3;
  for (let wIdx = 0; wIdx < stratifiedWallCells.length; wIdx++) {
    const sample = stratifiedWallCells[wIdx]!;
    if (sample.y > SURFACE_Y - 1.8) continue;
    const wallYaw = Math.atan2(sample.nz, sample.nx);

    // Flowing emerald / jade / violet cliff moss blanket tufts protruding along wall
    const mossRoll = rng();
    const mossType = mossRoll < 0.44 ? 7 : mossRoll < 0.72 ? 5 : mossRoll < 0.90 ? 2 : 4;
    for (let b = 0; b < wallCellMossBlades; b++) {
      const mx = sample.x + sample.nx * 0.12 + (rng() - 0.5) * 3.8;
      const my = Math.min(SURFACE_Y - 1.6, sample.y + (rng() - 0.5) * 2.8);
      const mz = sample.z + sample.nz * 0.12 + (rng() - 0.5) * 3.8;
      pushFlora(
        mx,
        my,
        mz,
        0.34 + rng() * 0.62,
        wallYaw + (rng() - 0.5) * 1.75,
        0.68 + rng() * 0.92,
        0.07 + rng() * 0.08,
        0.4,
        mossType,
        0.34 + rng() * 0.46
      );
    }

    // Swaying wall-kelp drapes & sea-jade ribbon seaweeds streaming off the vertical stone face
    for (let d = 0; d < wallCellDrapes; d++) {
      const wx = sample.x + sample.nx * 0.18 + (rng() - 0.5) * 3.4;
      const wy = Math.min(SURFACE_Y - 1.6, sample.y + (rng() - 0.5) * 2.4);
      const wz = sample.z + sample.nz * 0.18 + (rng() - 0.5) * 3.4;
      const ty = rng() < 0.45 ? 0 : rng() < 0.78 ? 2 : 4;
      pushFlora(
        wx,
        wy,
        wz,
        1.15 + rng() * 2.05,
        wallYaw + (rng() - 0.5) * 1.5,
        0.28 + rng() * 0.65,
        0.11 + rng() * 0.16,
        0,
        ty,
        0.26 + rng() * 0.44
      );
    }
  }

  // Extra irregular wall kelp & algae clusters along cliff faces & corners
  const wallFloraCount = mobile ? 2400 : 4400;
  for (let i = 0; i < wallFloraCount; i++) {
    const sample =
      (i % 4 === 0 && endWallVerts.length > 0
        ? pickRandomSample(endWallVerts, rng)
        : i % 2 === 0 && cliffWallVerts.length > 0
          ? pickRandomSample(cliffWallVerts, rng)
          : rng() < 0.65 && wallCornerVerts.length > 0
            ? pickRandomSample(wallCornerVerts, rng)
            : pickRandomSample(rockShelfVerts, rng)) ?? pickRockSurface();
    const wx = sample.x + sample.nx * 0.14 + (rng() - 0.5) * 1.8;
    const wz = sample.z + sample.nz * 0.14 + (rng() - 0.5) * 1.8;
    const wy = Math.min(SURFACE_Y - 1.6, sample.y + (rng() - 0.5) * 1.2);
    const faceYaw = Math.atan2(sample.nz, sample.nx) + (rng() - 0.5) * 1.45;
    const isWallKelpDrape = rng() < 0.42;
    const ty = isWallKelpDrape ? (rng() < 0.5 ? 0 : 2) : rng() < 0.42 ? 2 : rng() < 0.74 ? 4 : 3;
    const bladeLen = isWallKelpDrape ? 1.25 + rng() * 2.0 : 0.65 + rng() * 1.5;
    pushFlora(
      wx,
      wy,
      wz,
      bladeLen,
      faceYaw,
      isWallKelpDrape ? 0.25 + rng() * 0.48 : 0.35 + rng() * 0.75,
      isWallKelpDrape ? 0.12 + rng() * 0.18 : 0.08 + rng() * 0.14,
      0,
      ty,
      0.24 + rng() * 0.44
    );
  }

  await yieldPaintFrame();

  // 6b2. Extra Flowing Wall Moss Tufts for lush layered depth on cliff walls
  const wallMossPatchCount = mobile ? 950 : 1850;
  for (let i = 0; i < wallMossPatchCount; i++) {
    const sample =
      (i % 4 === 0 && endWallVerts.length > 0
        ? pickRandomSample(endWallVerts, rng)
        : i % 2 === 0 && cliffWallVerts.length > 0
          ? pickRandomSample(cliffWallVerts, rng)
          : rng() < 0.68 && wallCornerVerts.length > 0
            ? pickRandomSample(wallCornerVerts, rng)
            : pickRandomSample(rockShelfVerts, rng)) ?? pickRockSurface();
    if (sample.y > SURFACE_Y - 1.8) continue;

    const wallYaw = Math.atan2(sample.nz, sample.nx);
    const tuftBlades = mobile ? 3 : 3 + Math.floor(rng() * 2);
    const mossRoll = rng();
    const mossType = mossRoll < 0.46 ? 7 : mossRoll < 0.74 ? 5 : mossRoll < 0.90 ? 2 : 4;
    for (let b = 0; b < tuftBlades; b++) {
      const mx = sample.x + sample.nx * 0.08 + (rng() - 0.5) * 0.95;
      const my = Math.min(SURFACE_Y - 1.6, sample.y + (rng() - 0.5) * 0.85);
      const mz = sample.z + sample.nz * 0.08 + (rng() - 0.5) * 0.95;
      const tiltOut = 0.72 + rng() * 0.88;
      pushFlora(
        mx,
        my,
        mz,
        0.28 + rng() * 0.52,
        wallYaw + (rng() - 0.5) * 1.65,
        tiltOut,
        0.06 + rng() * 0.07,
        0.4,
        mossType,
        0.34 + rng() * 0.44
      );
    }
  }

  // 6c. Hanging Crimson Cliff Kelp from arches (including East/West + gateway arches!) & overhangs
  const hangingCount = mobile ? 1300 : 2400;
  if (overhangVerts.length > 0) {
    for (let i = 0; i < hangingCount; i++) {
      const ov = pickRandomSample(overhangVerts, rng);
      if (!ov) break;
      pushFlora(
        ov.x + (rng() - 0.5) * 1.4,
        Math.min(SURFACE_Y - 1.2, ov.y + 0.15),
        ov.z + (rng() - 0.5) * 1.4,
        1.1 + rng() * 2.8,
        rng() * Math.PI * 2,
        Math.PI - rng() * 0.44,
        0.09 + rng() * 0.12,
        0,
        6,
        0.28 + rng() * 0.36
      );
    }
  }

  // 6d. Stratified Wide-Ground Seagrass Meadows & Glowing Reef Carpet Moss (Zero barren ground across entire + canyon!)
  const floorPatchesPerCell = mobile ? 2 : 3;
  for (let fIdx = 0; fIdx < stratifiedFloorCells.length; fIdx++) {
    const cell = stratifiedFloorCells[fIdx]!;
    if (cell.y > SURFACE_Y - 2.0) continue;
    for (let p = 0; p < floorPatchesPerCell; p++) {
      const px = cell.x + (rng() - 0.5) * 9.5;
      const pz = cell.z + (rng() - 0.5) * 9.5;
      const py = terrain.sampleFloorY(px, pz);
      if (py > SURFACE_Y - 2.2) continue;
      const isMoss = cell.sandMask < 0.62 && rng() < 0.52;
      const blades = mobile ? 4 : 5 + Math.floor(rng() * 3);
      const baseYaw = rng() * Math.PI * 2;
      const typeId = isMoss ? 5 : rng() < 0.18 ? 4 : rng() < 0.38 ? 2 : 7;
      for (let b = 0; b < blades; b++) {
        pushFlora(
          px + (rng() - 0.5) * 0.85,
          py - 0.04,
          pz + (rng() - 0.5) * 0.85,
          isMoss ? 0.22 + rng() * 0.42 : 0.52 + rng() * 0.96,
          baseYaw + (b * Math.PI * 2) / blades + (rng() - 0.5) * 0.5,
          isMoss ? 0.16 + rng() * 0.62 : 0.12 + rng() * 0.52,
          isMoss ? 0.055 + rng() * 0.055 : 0.052 + rng() * 0.068,
          0,
          typeId,
          0.32 + rng() * 0.46
        );
      }
      if (isMoss && glintAnchors.length < 6200 && rng() < 0.35) {
        glintAnchors.push({ x: px, y: py + 0.2, z: pz, baseH: 0, hueBias: 0.72 + rng() * 0.28 });
      }
    }
  }

  // Extra dense seagrass & magenta moss tufts balanced across flat sand, (+) wings, shelves & edges
  const carpetSamples = [...rockShelfVerts, ...sandEdgeVerts, ...flatSandVerts, ...crossWingFloorVerts];
  const carpetCount = mobile ? 1700 : 3200;
  for (let i = 0; i < carpetCount; i++) {
    const sample =
      (i % 3 === 0 && crossWingFloorVerts.length > 0
        ? pickRandomSample(crossWingFloorVerts, rng)
        : i % 3 === 1 && flatSandVerts.length > 0
          ? pickRandomSample(flatSandVerts, rng)
          : pickRandomSample(carpetSamples, rng)) ?? pickRockSurface();
    if (sample.y > SURFACE_Y - 2.0) continue;

    const isFlatSand = sample.sandMask >= 0.65;
    const isMoss = !isFlatSand && rng() < 0.58;
    const blades = isMoss ? 3 + Math.floor(rng() * 4) : 3 + Math.floor(rng() * 3);
    const baseYaw = rng() * Math.PI * 2;
    const typeId = isMoss ? 5 : rng() < 0.22 ? 4 : rng() < 0.42 ? 2 : 7;
    for (let b = 0; b < blades; b++) {
      pushFlora(
        sample.x + (rng() - 0.5) * 0.65,
        sample.y - 0.04,
        sample.z + (rng() - 0.5) * 0.65,
        isMoss ? 0.20 + rng() * 0.38 : 0.48 + rng() * 0.88,
        baseYaw + (b * Math.PI * 2) / blades + (rng() - 0.5) * 0.5,
        isMoss ? 0.14 + rng() * 0.65 : 0.1 + rng() * 0.55,
        isMoss ? 0.052 + rng() * 0.052 : 0.048 + rng() * 0.065,
        0,
        typeId,
        0.3 + rng() * 0.45
      );
    }
    if (isMoss && glintAnchors.length < 6200 && rng() < 0.42) {
      glintAnchors.push({
        x: sample.x,
        y: sample.y + 0.15 + rng() * 0.25,
        z: sample.z,
        baseH: 0,
        hueBias: 0.72 + rng() * 0.28,
      });
    }
  }

  await yieldPaintFrame();
  const totalFlora = floraPosLen.length >> 2;
  kelpGeo.setAttribute(
    'aCurve',
    new THREE.InstancedBufferAttribute(new Float32Array(curveList), 4)
  );
  kelpGeo.setAttribute(
    'aProps',
    new THREE.InstancedBufferAttribute(new Float32Array(propsList), 4)
  );
  const kelpInst = new THREE.InstancedMesh(kelpGeo, kelpMat, totalFlora);
  const kelpArr = kelpInst.instanceMatrix.array as Float32Array;
  for (let i = 0; i < totalFlora; i++) {
    const pOff = i << 2;
    const mOff = i << 4;
    kelpArr[mOff] = 1;
    kelpArr[mOff + 5] = floraPosLen[pOff + 3]!;
    kelpArr[mOff + 10] = 1;
    kelpArr[mOff + 12] = floraPosLen[pOff]!;
    kelpArr[mOff + 13] = floraPosLen[pOff + 1]!;
    kelpArr[mOff + 14] = floraPosLen[pOff + 2]!;
    kelpArr[mOff + 15] = 1;
  }
  kelpInst.instanceMatrix.needsUpdate = true;
  kelpInst.frustumCulled = false;
  scene.add(kelpInst);

  // 6e. Seabed Fan Scallop Shells scattered evenly across wide sand flats, (+) wings & reef beds
  const shellGeo = buildSeabedShellGeometry(dive.seed + 511);
  const shellCount = mobile ? 460 : 860;
  const shellInst = new THREE.InstancedMesh(shellGeo, shellMat, shellCount);
  shellInst.frustumCulled = false;
  let shellPlaced = 0;
  for (let i = 0; i < shellCount * 2 && shellPlaced < shellCount; i++) {
    const sample =
      (i % 3 === 0 && stratifiedFloorCells.length > 0
        ? stratifiedFloorCells[i % stratifiedFloorCells.length]
        : i % 3 === 1 && crossWingFloorVerts.length > 0
          ? pickRandomSample(crossWingFloorVerts, rng)
          : rng() < 0.62
            ? pickRandomSample(flatSandVerts, rng)
            : pickRandomSample(sandEdgeVerts, rng)) ?? pickRockSurface();
    const sx = sample.x + (rng() - 0.5) * 4.4;
    const sz = sample.z + (rng() - 0.5) * 4.4;
    const sy = terrain.sampleFloorY(sx, sz);
    if (sy > SURFACE_Y - 1.8 || !isClearSpot(sx, sy, sz, 0.7)) continue;

    normVec.set(sample.nx, Math.max(0.2, sample.ny), sample.nz).normalize();
    alignQuat.setFromUnitVectors(upVec, normVec);
    spinQuat.setFromAxisAngle(upVec, rng() * Math.PI * 2);
    dummy.position.set(sx, sy + 0.025, sz);
    dummy.quaternion.copy(alignQuat).multiply(spinQuat);
    const sc = 0.48 + rng() * 0.52;
    dummy.scale.set(sc, sc * (0.85 + rng() * 0.35), sc);
    dummy.updateMatrix();
    shellInst.setMatrixAt(shellPlaced++, dummy.matrix);
  }
  shellInst.count = shellPlaced;
  shellInst.instanceMatrix.needsUpdate = true;
  scene.add(shellInst);
  disposables.push(shellGeo);

  // 6f. Clustered Spiky Sea Urchins across inner cliff walls, reef outcrops & wide seabed edges
  const urchinGeo = buildSeaUrchinGeometry(dive.seed + 617);
  const urchinCount = mobile ? 500 : 920;
  const urchinInst = new THREE.InstancedMesh(urchinGeo, urchinMat, urchinCount);
  urchinInst.frustumCulled = false;
  let urchinCluster: SurfaceSample = pickRockSurface();
  let urchinPlaced = 0;
  let urchinWallCursor = 0;
  for (let i = 0; i < urchinCount * 2 && urchinPlaced < urchinCount; i++) {
    if (i % 5 === 0) {
      urchinCluster =
        (i % 10 === 0 && stratifiedWallCells.length > 0
          ? stratifiedWallCells[urchinWallCursor++ % stratifiedWallCells.length]
          : rng() < 0.35 && reefPatchAnchors.length > 0
            ? pickRandomSample(reefPatchAnchors, rng)
            : rng() < 0.68
              ? pickRandomSample(cliffWallVerts, rng)
              : pickRandomSample(sandEdgeVerts, rng)) ?? pickRockSurface();
    }
    const ux = urchinCluster.x + (rng() - 0.5) * 2.2;
    const uz = urchinCluster.z + (rng() - 0.5) * 2.2;
    const isWall = urchinCluster.ny < 0.35;
    const uy = isWall ? urchinCluster.y + (rng() - 0.5) * 1.4 : terrain.sampleFloorY(ux, uz);
    if (uy > SURFACE_Y - 1.8 || !isClearSpot(ux, uy, uz, 0.5)) continue;

    normVec.set(urchinCluster.nx, Math.max(-0.15, urchinCluster.ny), urchinCluster.nz).normalize();
    alignQuat.setFromUnitVectors(upVec, normVec);
    spinQuat.setFromAxisAngle(upVec, rng() * Math.PI * 2);
    dummy.position.set(ux, uy - 0.02, uz);
    dummy.quaternion.copy(alignQuat).multiply(spinQuat);
    const sc = 0.38 + rng() * 0.44;
    dummy.scale.set(sc, sc * (0.9 + rng() * 0.3), sc);
    dummy.updateMatrix();
    urchinInst.setMatrixAt(urchinPlaced++, dummy.matrix);
  }
  urchinInst.count = urchinPlaced;
  urchinInst.instanceMatrix.needsUpdate = true;
  scene.add(urchinInst);
  disposables.push(urchinGeo);

  // 7. Subtle Luminous Kelp Pearls & Polyp Spore Motes
  const SPORE_COUNT = mobile ? 380 : 740;
  const sporeGeo = new THREE.PlaneGeometry(2, 2);
  const sporeOrigin = new Float32Array(SPORE_COUNT * 4);
  const sporeMeta = new Float32Array(SPORE_COUNT * 4);
  for (let i = 0; i < SPORE_COUNT; i++) {
    const a =
      glintAnchors.length > 0 && rng() < 0.88
        ? glintAnchors[Math.floor(rng() * glintAnchors.length)]!
        : (() => {
            const p =
              cragAnchorVerts.length > 0 && rng() < 0.5
                ? cragAnchorVerts[Math.floor(rng() * cragAnchorVerts.length)]!
                : pickRockSurface();
            return { x: p.x, y: p.y + 0.5, z: p.z, baseH: 0.5, hueBias: rng() };
          })();

    const sx = a.x + (rng() - 0.5) * 2.4;
    const sy = Math.min(SURFACE_Y - 1.0, a.y + (rng() - 0.5) * 1.4);
    const sz = a.z + (rng() - 0.5) * 2.4;

    sporeOrigin[i * 4] = sx;
    sporeOrigin[i * 4 + 1] = sy;
    sporeOrigin[i * 4 + 2] = sz;
    sporeOrigin[i * 4 + 3] = a.baseH;

    sporeMeta[i * 4] = rng() * 100;
    sporeMeta[i * 4 + 1] = a.hueBias;
    sporeMeta[i * 4 + 2] = 0.020 + rng() * 0.036;
    sporeMeta[i * 4 + 3] = 0;
  }
  sporeGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(sporeOrigin, 4));
  sporeGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(sporeMeta, 4));
  const sporeMat = createSporeGlintMaterial(sharedUniforms);
  const sporeInst = new THREE.InstancedMesh(sporeGeo, sporeMat, SPORE_COUNT);
  for (let i = 0; i < SPORE_COUNT; i++) {
    sporeInst.setMatrixAt(i, identityMat);
  }
  sporeInst.frustumCulled = false;
  scene.add(sporeInst);
  disposables.push(sporeGeo, sporeMat);

  // 8. Primary Landmarks + Pass-Through Ocean Wrecks (Breached Submarine, Anchor & Coral Cathedral)
  onProgress?.(80, 'Summoning wrecks, manta rays & schooling fish…');
  await yieldPaintFrame();
  for (const lm of dive.landmarks) {
    addLandmark(
      scene,
      lm,
      palette,
      { stoneMat, woodMat, rockMat, coralMat },
      registerCollider,
      registerPickMesh,
      disposables
    );
  }

  // 8b. Breached Sunken Submarine (pass through central open flooded engine section!)
  {
    const subZ = 70;
    const subX = getChannelCenterX(subZ, dive) + 6.5;
    const subY = terrain.sampleFloorY(subX, subZ) + 2.8;
    const subYaw = -0.35;
    const subGeo = ensureAoAttribute(buildSubmarineGeometry(), 0.88);
    const subMesh = new THREE.Mesh(subGeo, woodMat);
    subMesh.position.set(subX, subY, subZ);
    subMesh.rotation.set(0.08, subYaw, -0.14);
    subMesh.updateMatrixWorld(true);
    scene.add(subMesh);
    registerPickMesh(subMesh, 'wood');
    disposables.push(subGeo);

    const sWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(subMesh.matrixWorld);
      return [v.x, v.y, v.z];
    };
    // Bow solid steel pressure hull (+4.8 .. +15.0, keeping center [-3.8..+4.2] passable!)
    const bowA = sWorld(5.0, 0, 0);
    const bowB = sWorld(15.0, 0, 0);
    registerCollider({
      kind: 'capsule',
      ax: bowA[0],
      ay: bowA[1],
      az: bowA[2],
      bx: bowB[0],
      by: bowB[1],
      bz: bowB[2],
      r: 3.0,
    });
    // Stern solid steel hull (-15.2 .. -4.8)
    const sternA = sWorld(-15.2, 0, 0);
    const sternB = sWorld(-5.0, 0, 0);
    registerCollider({
      kind: 'capsule',
      ax: sternA[0],
      ay: sternA[1],
      az: sternA[2],
      bx: sternB[0],
      by: sternB[1],
      bz: sternB[2],
      r: 3.0,
    });
    // Lower keel plate underneath swim-through section
    const subKeelA = sWorld(-4.6, -2.9, 0);
    const subKeelB = sWorld(4.6, -2.9, 0);
    registerCollider({
      kind: 'capsule',
      ax: subKeelA[0],
      ay: subKeelA[1],
      az: subKeelA[2],
      bx: subKeelB[0],
      by: subKeelB[1],
      bz: subKeelB[2],
      r: 1.0,
    });
    // Conning tower sail solid collision
    const ctA = sWorld(6.6, 3.0, 0);
    const ctB = sWorld(7.6, 5.7, 0);
    registerCollider({
      kind: 'capsule',
      ax: ctA[0],
      ay: ctA[1],
      az: ctA[2],
      bx: ctB[0],
      by: ctB[1],
      bz: ctB[2],
      r: 1.4,
    });
  }

  // 8c. Colossal Admiralty Anchor & Giant Open Chain Links (pass through open chain loops!)
  {
    const ancZ = -26;
    const ancX = getChannelCenterX(ancZ, dive) - 7.5;
    const ancY = terrain.sampleFloorY(ancX, ancZ) - 0.3;
    const ancGeo = ensureAoAttribute(buildAnchorAndChainGeometry(), 0.9);
    const ancMesh = new THREE.Mesh(ancGeo, stoneMat);
    ancMesh.position.set(ancX, ancY, ancZ);
    ancMesh.rotation.set(0.12, 0.55, -0.18);
    ancMesh.updateMatrixWorld(true);
    scene.add(ancMesh);
    registerPickMesh(ancMesh, 'rock');
    disposables.push(ancGeo);

    const aWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(ancMesh.matrixWorld);
      return [v.x, v.y, v.z];
    };
    const shA = aWorld(0, 0.5, 0);
    const shB = aWorld(0, 8.2, 0);
    registerCollider({
      kind: 'capsule',
      ax: shA[0],
      ay: shA[1],
      az: shA[2],
      bx: shB[0],
      by: shB[1],
      bz: shB[2],
      r: 0.72,
    });
    const stA = aWorld(-3.1, 7.1, 0);
    const stB = aWorld(3.1, 7.1, 0);
    registerCollider({
      kind: 'capsule',
      ax: stA[0],
      ay: stA[1],
      az: stA[2],
      bx: stB[0],
      by: stB[1],
      bz: stB[2],
      r: 0.55,
    });
  }

  // 8d. Sunken Coral Cathedral Pavilion (swim cleanly beneath hollow coral arches!)
  {
    const ccZ = -90;
    const ccX = getChannelCenterX(ccZ, dive) + 4.5;
    const ccY = terrain.sampleFloorY(ccX, ccZ) - 0.2;
    const ccGeo = ensureAoAttribute(buildCoralCathedralGeometry(), 0.94);
    const ccMesh = new THREE.Mesh(ccGeo, coralMat);
    ccMesh.position.set(ccX, ccY, ccZ);
    ccMesh.rotation.y = 0.28;
    ccMesh.updateMatrixWorld(true);
    scene.add(ccMesh);
    registerPickMesh(ccMesh, 'coral');
    disposables.push(ccGeo);

    const cWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(ccMesh.matrixWorld);
      return [v.x, v.y, v.z];
    };
    for (const [px, pz] of [
      [-5.2, -3.5],
      [5.2, -3.5],
      [-5.2, 3.8],
      [5.2, 3.8],
    ] as const) {
      const pA = cWorld(px, -0.5, pz);
      const pB = cWorld(px * 0.72, 9.6, pz * 0.8);
      registerCollider({
        kind: 'capsule',
        ax: pA[0],
        ay: pA[1],
        az: pA[2],
        bx: pB[0],
        by: pB[1],
        bz: pB[2],
        r: 1.35,
      });
    }
  }

  // 8e. Crashed Vintage Twin-Prop Plane Coral Reef (far North end of canyon!)
  {
    const ps = getPlaneReefSpot(dive);
    const planeY = terrain.sampleFloorY(ps.x, ps.z) + 2.35;
    const planeGeo = ensureAoAttribute(buildCrashedPlaneReefGeometry(), 0.90);
    const planeMesh = new THREE.Mesh(planeGeo, stoneMat);
    planeMesh.position.set(ps.x, planeY, ps.z);
    planeMesh.rotation.set(-0.20, ps.yaw, -0.16);
    planeMesh.updateMatrixWorld(true);
    scene.add(planeMesh);
    registerPickMesh(planeMesh, 'rock');
    disposables.push(planeGeo);

    const pWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(planeMesh.matrixWorld);
      return [v.x, v.y, v.z];
    };

    // Solid airframe colliders: fuselage, port wing, starboard wing, vertical tailfin
    const fA = pWorld(1.6, 0, 0);
    const fB = pWorld(8.6, -0.1, 0);
    registerCollider({
      kind: 'capsule',
      ax: fA[0],
      ay: fA[1],
      az: fA[2],
      bx: fB[0],
      by: fB[1],
      bz: fB[2],
      r: 1.75,
    });
    const tA = pWorld(-10.2, 1.3, 0);
    const tB = pWorld(-2.4, 0.1, 0);
    registerCollider({
      kind: 'capsule',
      ax: tA[0],
      ay: tA[1],
      az: tA[2],
      bx: tB[0],
      by: tB[1],
      bz: tB[2],
      r: 1.45,
    });
    const pwA = pWorld(2.0, -0.2, 1.6);
    const pwB = pWorld(0.7, 0.45, 11.8);
    registerCollider({
      kind: 'capsule',
      ax: pwA[0],
      ay: pwA[1],
      az: pwA[2],
      bx: pwB[0],
      by: pwB[1],
      bz: pwB[2],
      r: 1.25,
    });
    const swA = pWorld(2.0, -0.3, -1.6);
    const swB = pWorld(0.9, -0.75, -9.4);
    registerCollider({
      kind: 'capsule',
      ax: swA[0],
      ay: swA[1],
      az: swA[2],
      bx: swB[0],
      by: swB[1],
      bz: swB[2],
      r: 1.25,
    });
    const finA = pWorld(-9.0, 1.6, 0);
    const finB = pWorld(-10.1, 5.5, 0);
    registerCollider({
      kind: 'capsule',
      ax: finA[0],
      ay: finA[1],
      az: finA[2],
      bx: finB[0],
      by: finB[1],
      bz: finB[2],
      r: 0.95,
    });

    // Living reef overgrowth: thriving colorful corals & tube sponges encrusting the crashed plane's wings, engines & tail!
    const planeCoralGeo = ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 777, false), 0.95);
    const planeSpongeGeo = ensureAoAttribute(buildTubeSpongeGeometry(dive.seed + 789), 0.94);
    const reefSpots: ReadonlyArray<[number, number, number, number, boolean]> = [
      [2.1, 0.15, 2.8, 1.65, false],
      [1.6, 0.30, 6.2, 1.85, true],
      [1.0, 0.55, 9.8, 1.45, false],
      [1.9, -0.05, -3.1, 1.70, true],
      [1.3, -0.25, -6.8, 1.55, false],
      [4.2, 0.72, 4.5, 1.35, true],
      [4.2, 0.52, -4.5, 1.30, false],
      [6.4, 1.25, 0.4, 1.40, true],
      [2.8, 1.75, -0.5, 1.25, false],
      [-0.5, -1.35, 0.2, 1.45, true],
      [-3.8, 1.65, 0.3, 1.50, false],
      [-6.8, 1.75, -0.2, 1.40, true],
      [-9.2, 2.95, 0.15, 1.15, false],
      [-9.6, 1.75, 2.6, 1.25, true],
      [-9.6, 1.75, -2.5, 1.20, false],
    ];
    const coralOnly = reefSpots.filter((s) => !s[4]);
    const spongeOnly = reefSpots.filter((s) => s[4]);
    const pcInst = new THREE.InstancedMesh(planeCoralGeo, coralMat, coralOnly.length);
    const psInst = new THREE.InstancedMesh(planeSpongeGeo, spongeMat, spongeOnly.length);
    pcInst.frustumCulled = false;
    psInst.frustumCulled = false;

    const placeOnPlane = (
      inst: THREE.InstancedMesh,
      list: ReadonlyArray<[number, number, number, number, boolean]>
    ): void => {
      for (let i = 0; i < list.length; i++) {
        const [lx, ly, lz, sc] = list[i]!;
        const [wx, wy, wz] = pWorld(lx, ly, lz);
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
        dummy.scale.set(sc, sc * (0.9 + rng() * 0.3), sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        registerPickInstance(inst, i, dummy.matrix, sc * 1.2, 'coral');
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      scene.add(inst);
    };
    placeOnPlane(pcInst, coralOnly);
    placeOnPlane(psInst, spongeOnly);
    disposables.push(planeCoralGeo, planeSpongeGeo);
  }

  // Track dynamic creature orbits for solid Manta Ray & Dolphin collision avoidance
  await yieldPaintFrame();
  const creatureOrbits: DynamicCreatureOrbit[] = [];

  // 9. Anatomical Undulating Manta Rays (6 majestic gliders)
  const mantaGeo = buildMantaRayGeometry();
  if (!mantaGeo.attributes.aSpan) {
    const cnt = mantaGeo.attributes.position?.count ?? 0;
    mantaGeo.setAttribute('aSpan', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  }
  const MANTA_COUNT = 6;
  const mantaOrbit = new Float32Array(MANTA_COUNT * 4);
  const mantaParam = new Float32Array(MANTA_COUNT * 4);
  for (let i = 0; i < MANTA_COUNT; i++) {
    const cz = 148 - i * 56;
    const cx = getChannelCenterX(cz, dive);
    const cy = -10.5 - rng() * 7.0;
    const rad = 16 + rng() * 11;
    const phase = rng() * Math.PI * 2;
    const spd = (rng() < 0.5 ? 1 : -1) * (0.16 + rng() * 0.1);
    const sz = 3.2 + rng() * 1.6;
    const sd = rng() * 10;

    mantaOrbit[i * 4] = cx;
    mantaOrbit[i * 4 + 1] = cy;
    mantaOrbit[i * 4 + 2] = cz;
    mantaOrbit[i * 4 + 3] = rad;

    mantaParam[i * 4] = phase;
    mantaParam[i * 4 + 1] = spd;
    mantaParam[i * 4 + 2] = sz;
    mantaParam[i * 4 + 3] = sd;

    creatureOrbits.push({
      index: i,
      kind: 'manta',
      rollAng: -0.24,
      cx,
      cy,
      cz,
      radius: rad,
      phase,
      speed: spd,
      scale: sz,
      seed: sd,
      yBobAmp: 2.4,
      zSquash: 0.72,
      bodyRadius: sz * 0.52,
    });
  }
  mantaGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(mantaOrbit, 4));
  mantaGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(mantaParam, 4));

  const mantaMat = createMantaMaterial(sharedUniforms);
  const mantaInst = new THREE.InstancedMesh(mantaGeo, mantaMat, MANTA_COUNT);
  for (let i = 0; i < MANTA_COUNT; i++) {
    mantaInst.setMatrixAt(i, identityMat);
  }
  mantaInst.frustumCulled = false;
  scene.add(mantaInst);
  disposables.push(mantaGeo, mantaMat);

  // 9b. Playful Porpoising Dolphins (8 undulating dolphins gliding through the canyon!)
  const dolphinGeo = buildDolphinGeometry();
  const DOLPHIN_COUNT = 8;
  const dOrbit = new Float32Array(DOLPHIN_COUNT * 4);
  const dParam = new Float32Array(DOLPHIN_COUNT * 4);
  for (let i = 0; i < DOLPHIN_COUNT; i++) {
    const cz = 158 - i * 42;
    const cx = getChannelCenterX(cz, dive) + (i % 2 === 0 ? -3.5 : 3.5);
    const cy = -9.5 - (i % 3) * 4.5;
    const rad = 14 + rng() * 10;
    const phase = rng() * Math.PI * 2;
    const spd = (i % 2 === 0 ? 1 : -1) * (0.28 + rng() * 0.14);
    const sz = 2.4 + rng() * 0.9;
    const sd = rng() * 10;

    dOrbit[i * 4] = cx;
    dOrbit[i * 4 + 1] = cy;
    dOrbit[i * 4 + 2] = cz;
    dOrbit[i * 4 + 3] = rad;

    dParam[i * 4] = phase;
    dParam[i * 4 + 1] = spd;
    dParam[i * 4 + 2] = sz;
    dParam[i * 4 + 3] = sd;

    creatureOrbits.push({
      index: MANTA_COUNT + i,
      kind: 'dolphin',
      rollAng: -0.34,
      cx,
      cy,
      cz,
      radius: rad,
      phase,
      speed: spd,
      scale: sz,
      seed: sd,
      yBobAmp: 3.4,
      zSquash: 0.68,
      bodyRadius: sz * 0.42,
    });
  }
  dolphinGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(dOrbit, 4));
  dolphinGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(dParam, 4));

  const dolphinMat = createDolphinMaterial(sharedUniforms);
  const dolphinInst = new THREE.InstancedMesh(dolphinGeo, dolphinMat, DOLPHIN_COUNT);
  for (let i = 0; i < DOLPHIN_COUNT; i++) {
    dolphinInst.setMatrixAt(i, identityMat);
  }
  dolphinInst.frustumCulled = false;
  scene.add(dolphinInst);
  disposables.push(dolphinGeo, dolphinMat);

  // 10. Vibrant Schooling Fish with Double-Sided Tail, Dorsal & Pectoral Fins + GPU Diver Scattering
  const fishGeo = buildFishGeometry();
  const SCHOOL_COUNT = mobile ? 12 : 16;
  const FISH_PER_SCHOOL = mobile ? 95 : 160;
  const TOTAL_FISH = SCHOOL_COUNT * FISH_PER_SCHOOL;
  const fishOrbit = new Float32Array(TOTAL_FISH * 4);
  const fishParam = new Float32Array(TOTAL_FISH * 4);

  for (let s = 0; s < SCHOOL_COUNT; s++) {
    // Route 4 schools into the wide East & West (+) mid-canyon wings so horizontal wings feel alive!
    let bz: number;
    let bx: number;
    if (s >= SCHOOL_COUNT - 4) {
      const wingIdx = s - (SCHOOL_COUNT - 4);
      const wingSide = wingIdx % 2 === 0 ? 1 : -1;
      bz = -4 + (wingIdx < 2 ? -14 : 14) + (rng() - 0.5) * 10;
      bx = getChannelCenterX(bz, dive) + wingSide * (46 + rng() * 24);
    } else {
      const mainCount = Math.max(2, SCHOOL_COUNT - 4);
      bz = 176 - s * (348 / Math.max(1, mainCount - 1)) + (rng() - 0.5) * 5;
      const cx = getChannelCenterX(bz, dive);
      bx = cx + (rng() - 0.5) * 11;
    }
    const floorHere = terrain.sampleFloorY(bx, bz);
    const by = Math.min(SURFACE_Y - 6.0, Math.max(floorHere + 4.5, -20.0 - (s % 4) * 3.8));
    const rad = 8 + rng() * 10;
    const spd = (s % 2 === 0 ? 1 : -1) * (0.26 + rng() * 0.14);
    const phase = rng() * Math.PI * 2;

    for (let f = 0; f < FISH_PER_SCHOOL; f++) {
      const idx = s * FISH_PER_SCHOOL + f;
      fishOrbit[idx * 4] = bx;
      fishOrbit[idx * 4 + 1] = by;
      fishOrbit[idx * 4 + 2] = bz;
      fishOrbit[idx * 4 + 3] = rad * (0.55 + rng() * 0.65);

      fishParam[idx * 4] = idx * 0.87 + rng() * 0.9;
      fishParam[idx * 4 + 1] = spd * (0.85 + rng() * 0.3);
      fishParam[idx * 4 + 2] = 0.54 + rng() * 0.52;
      fishParam[idx * 4 + 3] = phase + s * 0.75;
    }
  }
  fishGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(fishOrbit, 4));
  fishGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(fishParam, 4));
  const fishMat = createFishMaterial(sharedUniforms);
  const fishInst = new THREE.InstancedMesh(fishGeo, fishMat, TOTAL_FISH);
  for (let i = 0; i < TOTAL_FISH; i++) {
    fishInst.setMatrixAt(i, identityMat);
  }
  fishInst.frustumCulled = false;
  scene.add(fishInst);
  disposables.push(fishGeo, fishMat);

  // 10b. Bioluminescent Reef Shrimp Swarms around kelp forests, crevices & shadowed ledges
  const SHRIMP_CLUSTERS = mobile ? 22 : 34;
  const SHRIMP_PER_CLUSTER = mobile ? 8 : 10;
  const TOTAL_SHRIMP = SHRIMP_CLUSTERS * SHRIMP_PER_CLUSTER;
  const shrimpGeo = buildBiolumeShrimpGeometry();
  const shrimpOrbit = new Float32Array(TOTAL_SHRIMP * 4);
  const shrimpParam = new Float32Array(TOTAL_SHRIMP * 4);

  for (let cl = 0; cl < SHRIMP_CLUSTERS; cl++) {
    let ax: number;
    let ay: number;
    let az: number;
    if (cl < glintAnchors.length && rng() < 0.55) {
      const ga = glintAnchors[Math.floor(rng() * glintAnchors.length)]!;
      ax = ga.x;
      ay = ga.y + 0.6;
      az = ga.z;
    } else {
      const anchor =
        (rng() < 0.45
          ? pickRandomSample(wallCornerVerts, rng)
          : rng() < 0.72
            ? pickRandomSample(overhangVerts, rng)
            : pickRandomSample(rockShelfVerts, rng)) ?? pickRockSurface();
      ax = anchor.x + anchor.nx * 1.4;
      ay = Math.min(SURFACE_Y - 3.0, anchor.y + 1.1);
      az = anchor.z + anchor.nz * 1.4;
    }
    const radius = 1.6 + rng() * 2.4;
    const speed = (rng() < 0.5 ? 1 : -1) * (0.48 + rng() * 0.65);
    const phase = rng() * Math.PI * 2;
    for (let s = 0; s < SHRIMP_PER_CLUSTER; s++) {
      const idx = cl * SHRIMP_PER_CLUSTER + s;
      shrimpOrbit[idx * 4] = ax;
      shrimpOrbit[idx * 4 + 1] = ay;
      shrimpOrbit[idx * 4 + 2] = az;
      shrimpOrbit[idx * 4 + 3] = radius;
      shrimpParam[idx * 4] = rng();
      shrimpParam[idx * 4 + 1] = speed * (0.85 + rng() * 0.3);
      shrimpParam[idx * 4 + 2] = 0.48 + rng() * 0.36;
      shrimpParam[idx * 4 + 3] = phase + s * 0.65;
    }
  }
  shrimpGeo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(shrimpOrbit, 4));
  shrimpGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(shrimpParam, 4));
  const shrimpMat = createShrimpMaterial(sharedUniforms);
  const shrimpInst = new THREE.InstancedMesh(shrimpGeo, shrimpMat, TOTAL_SHRIMP);
  for (let i = 0; i < TOTAL_SHRIMP; i++) {
    shrimpInst.setMatrixAt(i, identityMat);
  }
  shrimpInst.frustumCulled = false;
  scene.add(shrimpInst);
  disposables.push(shrimpGeo, shrimpMat);

  // 11. Drifting Marine Snow / Suspended Plankton Motes
  const SNOW_COUNT = mobile ? 750 : 1500;
  const snowQuadGeo = new THREE.PlaneGeometry(2, 2);
  const snowSeeds = new Float32Array(SNOW_COUNT * 4);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowSeeds[i * 4] = rng();
    snowSeeds[i * 4 + 1] = rng();
    snowSeeds[i * 4 + 2] = rng();
    snowSeeds[i * 4 + 3] = rng();
  }
  snowQuadGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(snowSeeds, 4));
  const snowMat = createMarineSnowMaterial(sharedUniforms);
  const snowInst = new THREE.InstancedMesh(snowQuadGeo, snowMat, SNOW_COUNT);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowInst.setMatrixAt(i, identityMat);
  }
  snowInst.frustumCulled = false;
  scene.add(snowInst);
  disposables.push(snowQuadGeo, snowMat);

  // 12. Rising Ambient Seabed Bubble Streams (natural floor plumes)
  const bubbleStreams: Array<{
    x: number;
    y: number;
    z: number;
    count: number;
    speed: number;
    height: number;
    spread: number;
  }> = [];

  for (let f = 0; f < (mobile ? 18 : 28); f++) {
    const fz = 178 - f * (340 / (mobile ? 18 : 28)) + (rng() - 0.5) * 4;
    const fx = getChannelCenterX(fz, dive) + (rng() - 0.5) * (getChannelHalfWidth(fz, dive) * 1.15);
    const fy = terrain.sampleFloorY(fx, fz);
    bubbleStreams.push({
      x: fx,
      y: fy + 0.15,
      z: fz,
      count: 48,
      speed: 1.5 + rng() * 1.1,
      height: Math.min(30, SURFACE_Y - 1.0 - fy),
      spread: 0.35 + rng() * 0.35,
    });
  }

  let totalBubbles = 0;
  for (const s of bubbleStreams) totalBubbles += s.count;

  const bubbleGeo = new THREE.PlaneGeometry(2, 2);
  const bubbleVentPos = new Float32Array(totalBubbles * 4);
  const bubbleVentMeta = new Float32Array(totalBubbles * 4);
  let bCursor = 0;
  for (const stream of bubbleStreams) {
    for (let k = 0; k < stream.count; k++) {
      const size = rng() < 0.25 ? 0.1 + rng() * 0.16 : 0.03 + rng() * 0.065;
      bubbleVentPos[bCursor * 4] = stream.x + (rng() - 0.5) * stream.spread;
      bubbleVentPos[bCursor * 4 + 1] = stream.y;
      bubbleVentPos[bCursor * 4 + 2] = stream.z + (rng() - 0.5) * stream.spread;
      bubbleVentPos[bCursor * 4 + 3] = size;

      bubbleVentMeta[bCursor * 4] = rng();
      bubbleVentMeta[bCursor * 4 + 1] = stream.speed * (0.8 + rng() * 0.45);
      bubbleVentMeta[bCursor * 4 + 2] = Math.max(4, stream.height * (0.8 + rng() * 0.3));
      bubbleVentMeta[bCursor * 4 + 3] = 0.08 + rng() * 0.14;
      bCursor++;
    }
  }
  bubbleGeo.setAttribute('aVentPos', new THREE.InstancedBufferAttribute(bubbleVentPos, 4));
  bubbleGeo.setAttribute('aVentMeta', new THREE.InstancedBufferAttribute(bubbleVentMeta, 4));
  const bubbleMat = createBubbleMaterial(sharedUniforms);
  const bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, totalBubbles);
  for (let i = 0; i < totalBubbles; i++) {
    bubbleInst.setMatrixAt(i, identityMat);
  }
  bubbleInst.frustumCulled = false;
  scene.add(bubbleInst);
  disposables.push(bubbleGeo, bubbleMat);

  // Pre-compile WebGL shader programs behind the bubble curtain so frame 1 renders with zero stutter
  onProgress?.(90, 'Warming up underwater optics…');
  await yieldPaintFrame();
  if (warmupCamera) {
    try {
      warmupCamera.position.set(dive.spawn.x, dive.spawn.y, dive.spawn.z);
      scene.updateMatrixWorld(true);
      renderer.compile(scene, warmupCamera);
    } catch {
      // Safe fallback if renderer context skips precompile
    }
    await yieldPaintFrame();
  }

  // 13. Exact Solid-World Triangle Raycaster + Hide Preview Ghost + Zero-Burial Guarantee
  const ARTIFACT_WORLD_SCALE = 1.85;
  const CARRIER_ARTIFACT_SCALE = 0.76; // Smaller, sneaky silhouette when tucked under a swimming Manta/Dolphin!
  const SURFACE_SEAT_OFFSET = 0.08;
  const previewMat = createHidePreviewMaterial(sharedUniforms);
  disposables.push(previewMat);
  let previewKind: ArtifactKind | null = null;
  let previewGroup: THREE.Group | null = null;

  const hideRaycaster = new THREE.Raycaster();
  const targetRaycaster = new THREE.Raycaster();
  const tmpNormalMatrix = new THREE.Matrix3();
  const tmpInstMat = new THREE.Matrix4();
  const pickScratchMesh = new THREE.Mesh();
  pickScratchMesh.matrixAutoUpdate = false;
  const tmpInstHits: THREE.Intersection[] = [];
  let rayStampSeq = 1;

  type SolidSurfaceHit = {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    surfaceType: CamoSurfaceType;
    distance: number;
  };

  /**
   * Exact rendered-triangle raycaster across ALL 3D world geometry:
   * 1) Hero Landmarks (Shipwreck, Submarine, Ruins, Grotto, Coral Cathedral, Anchor, Monolith)
   * 2) Surface Nets Canyon Stone Walls & Seabed (microsecond 10m XZ spatial triangle grid)
   * 3) Instanced 3D Eroded Rock Boulders, Pebbles, Corals & Sponges (exact instance triangles!)
   * Always returns an outward-facing world normal oriented toward the ray origin.
   */
  const raycastAllSolid = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    minDist: number,
    maxDist: number
  ): SolidSurfaceHit | null => {
    let bestDist = maxDist + 0.001;
    let bestHit: SolidSurfaceHit | null = null;

    // 1. Hero Landmarks (exact mesh triangles)
    hideRaycaster.set(origin, dir);
    hideRaycaster.near = minDist;
    hideRaycaster.far = maxDist;
    for (const pm of pickMeshes) {
      const hits = hideRaycaster.intersectObject(pm.obj, true);
      for (const h of hits) {
        if (h.distance >= minDist && h.distance < bestDist && h.face) {
          bestDist = h.distance;
          tmpNormalMatrix.getNormalMatrix(h.object.matrixWorld);
          const worldN = h.face.normal.clone().applyMatrix3(tmpNormalMatrix).normalize();
          if (worldN.dot(dir) > 0) worldN.negate();
          bestHit = {
            point: h.point.clone(),
            normal: worldN,
            surfaceType: pm.surface,
            distance: h.distance,
          };
          break;
        }
      }
    }

    // 2. Surface Nets Terrain Mesh (exact rendered triangles — zero voxel/SDF discrepancy!)
    const terrainHit = terrain.raycastMesh(
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      minDist,
      Math.min(maxDist, bestDist)
    );
    if (terrainHit && terrainHit.distance < bestDist) {
      const hitNormal = new THREE.Vector3(terrainHit.nx, terrainHit.ny, terrainHit.nz);
      if (hitNormal.lengthSq() < 1e-4) hitNormal.set(0, 1, 0);
      else hitNormal.normalize();
      if (hitNormal.dot(dir) > 0) hitNormal.negate();
      const sand = getSandMask(terrainHit.x, terrainHit.z, dive);
      const surfaceType: CamoSurfaceType =
        sand > 0.48 && hitNormal.y > 0.52 ? 'sand' : 'rock';
      bestDist = terrainHit.distance;
      bestHit = {
        point: new THREE.Vector3(terrainHit.x, terrainHit.y, terrainHit.z),
        normal: hitNormal,
        surfaceType,
        distance: terrainHit.distance,
      };
    }

    // 3. Instanced 3D Rock Boulders, Pebbles, Corals & Sponges (spatial-hashed exact triangles)
    const startX = origin.x + dir.x * minDist;
    const startZ = origin.z + dir.z * minDist;
    const endX = origin.x + dir.x * Math.min(maxDist, bestDist);
    const endZ = origin.z + dir.z * Math.min(maxDist, bestDist);
    const gMinX = Math.max(0, Math.floor((Math.min(startX, endX) - 6 + WORLD_HALF_X) / GRID_CELL));
    const gMaxX = Math.min(GRID_NX - 1, Math.floor((Math.max(startX, endX) + 6 + WORLD_HALF_X) / GRID_CELL));
    const gMinZ = Math.max(0, Math.floor((Math.min(startZ, endZ) - 6 + WORLD_HALF_Z) / GRID_CELL));
    const gMaxZ = Math.min(GRID_NZ - 1, Math.floor((Math.max(startZ, endZ) + 6 + WORLD_HALF_Z) / GRID_CELL));

    const stamp = ++rayStampSeq;
    hideRaycaster.set(origin, dir);
    hideRaycaster.near = minDist;
    let instChecks = 0;

    for (let gz = gMinZ; gz <= gMaxZ; gz++) {
      const rowOff = gz * GRID_NX;
      for (let gx = gMinX; gx <= gMaxX; gx++) {
        const bucket = pickInstBuckets[rowOff + gx]!;
        for (const item of bucket) {
          if (item.rayStamp === stamp) continue;
          item.rayStamp = stamp;

          const ocx = origin.x - item.x;
          const ocy = origin.y - item.y;
          const ocz = origin.z - item.z;
          const b = ocx * dir.x + ocy * dir.y + ocz * dir.z;
          const cVal = ocx * ocx + ocy * ocy + ocz * ocz - item.boundR * item.boundR;
          const disc = b * b - cVal;
          if (disc < 0) continue;
          const sq = Math.sqrt(disc);
          const tNear = -b - sq;
          const tFar = -b + sq;
          if (tFar < minDist || tNear > bestDist) continue;
          if (++instChecks > 10) continue;

          item.inst.getMatrixAt(item.instanceId, tmpInstMat);
          pickScratchMesh.geometry = item.inst.geometry;
          pickScratchMesh.material = item.inst.material;
          pickScratchMesh.matrixWorld.multiplyMatrices(item.inst.matrixWorld, tmpInstMat);
          hideRaycaster.far = bestDist;
          tmpInstHits.length = 0;
          pickScratchMesh.raycast(hideRaycaster, tmpInstHits);

          for (const h of tmpInstHits) {
            if (h.distance >= minDist && h.distance < bestDist && h.face) {
              bestDist = h.distance;
              tmpNormalMatrix.getNormalMatrix(pickScratchMesh.matrixWorld);
              const worldN = h.face.normal.clone().applyMatrix3(tmpNormalMatrix).normalize();
              if (worldN.dot(dir) > 0) worldN.negate();
              bestHit = {
                point: h.point.clone(),
                normal: worldN,
                surfaceType: item.surface,
                distance: h.distance,
              };
            }
          }
        }
      }
    }

    return bestHit;
  };

  const closestPointOnSegment = (
    px: number,
    py: number,
    pz: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): [number, number, number] => {
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const t =
      lenSq > 1e-6
        ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq))
        : 0;
    return [ax + abx * t, ay + aby * t, az + abz * t];
  };

  const isSpotClearAndVisible = (seat: THREE.Vector3, normal: THREE.Vector3): boolean => {
    if (seat.y >= SURFACE_Y - 1.35) return false;
    // Keep body protruding outward along normal in open water (allow snug overhangs, wrecks & crevices!)
    const pMid = seat.clone().addScaledVector(normal, 0.42);
    const pTop = seat.clone().addScaledVector(normal, 0.85);
    if (terrain.sampleSDF(pMid.x, pMid.y, pMid.z) < 0.04) return false;
    if (terrain.sampleSDF(pTop.x, pTop.y, pTop.z) < -0.04) return false;

    // Ensure no solid wall pinches immediately against the relic face
    const outwardOrigin = seat.clone().addScaledVector(normal, 0.14);
    const outwardBlock = raycastAllSolid(outwardOrigin, normal, 0.05, 0.78);
    if (outwardBlock) return false;

    // Ensure clear sightline from 1.15m in front of the artifact face (keeps under-hull & inside-wreck spots valid!)
    const outsideOrigin = seat.clone().addScaledVector(normal, 1.15);
    const inwardDir = normal.clone().negate();
    const occluder = raycastAllSolid(outsideOrigin, inwardDir, 0.05, 0.92);
    if (occluder) return false;

    return true;
  };

  const resolveVisibleArtifactSpot = (
    rawX: number,
    rawY: number,
    rawZ: number,
    rawNx = 0,
    rawNy = 1,
    rawNz = 0
  ): { x: number; y: number; z: number; nx: number; ny: number; nz: number } => {
    const rawPt = new THREE.Vector3(rawX, rawY, rawZ);
    const baseN = new THREE.Vector3(rawNx, rawNy, rawNz);
    if (baseN.lengthSq() < 1e-4) baseN.set(0, 1, 0);
    else baseN.normalize();

    // Phase 0: Tight exact-spot verification (preserves exact human placements inside tight wrecks, crevices & overhangs!)
    const tightProbe = rawPt.clone().addScaledVector(baseN, 0.72);
    if (terrain.sampleSDF(tightProbe.x, tightProbe.y, tightProbe.z) > 0.05) {
      const inwardDir = baseN.clone().negate();
      const exactHit = raycastAllSolid(tightProbe, inwardDir, 0.04, 1.65);
      if (
        exactHit &&
        exactHit.point.distanceTo(rawPt) <= 0.95 &&
        exactHit.normal.dot(baseN) > 0.25
      ) {
        const candSeat = exactHit.point.clone().addScaledVector(exactHit.normal, SURFACE_SEAT_OFFSET);
        if (isSpotClearAndVisible(candSeat, exactHit.normal)) {
          return {
            x: candSeat.x,
            y: candSeat.y,
            z: candSeat.z,
            nx: exactHit.normal.x,
            ny: exactHit.normal.y,
            nz: exactHit.normal.z,
          };
        }
      }
    }

    // Phase 1: Exterior surface re-seat along normal (handles Desktop<->Mobile mesh diffs & sneaky wall/wreck niches!)
    const probeOut = rawPt.clone().addScaledVector(baseN, 2.2);
    if (terrain.sampleSDF(probeOut.x, probeOut.y, probeOut.z) > 0.15) {
      const inwardDir = baseN.clone().negate();
      const seatHit = raycastAllSolid(probeOut, inwardDir, 0.05, 5.2);
      if (
        seatHit &&
        seatHit.point.distanceTo(rawPt) <= 3.2 &&
        seatHit.normal.dot(baseN) > 0.22
      ) {
        const candSeat = seatHit.point.clone().addScaledVector(seatHit.normal, SURFACE_SEAT_OFFSET);
        if (isSpotClearAndVisible(candSeat, seatHit.normal)) {
          return {
            x: candSeat.x,
            y: candSeat.y,
            z: candSeat.z,
            nx: seatHit.normal.x,
            ny: seatHit.normal.y,
            nz: seatHit.normal.z,
          };
        }
      }
    }

    // Phase 2: Full extrication from Surface Nets rock, 3D boulder outer hulls, corals & wreck/ruin capsules
    const pt = rawPt.clone();
    for (let iter = 0; iter < 4; iter++) {
      // 2a. Extricate from Surface Nets terrain interior
      for (let pass = 0; pass < 16; pass++) {
        const sdf = terrain.sampleSDF(pt.x, pt.y, pt.z);
        if (sdf >= 0.72) break;
        const eps = 0.48;
        const gx =
          terrain.sampleSDF(pt.x + eps, pt.y, pt.z) -
          terrain.sampleSDF(pt.x - eps, pt.y, pt.z);
        const gy =
          terrain.sampleSDF(pt.x, pt.y + eps, pt.z) -
          terrain.sampleSDF(pt.x, pt.y - eps, pt.z);
        const gz =
          terrain.sampleSDF(pt.x, pt.y, pt.z + eps) -
          terrain.sampleSDF(pt.x, pt.y, pt.z - eps);
        const gVec = new THREE.Vector3(gx, Math.max(0.2, gy + 0.25), gz);
        if (gVec.lengthSq() < 1e-4) {
          const cx = getChannelCenterX(pt.z, dive);
          gVec.set(Math.sign(cx - pt.x) * 0.6, 0.8, 0).normalize();
        } else {
          gVec.normalize();
        }
        pt.addScaledVector(gVec, Math.max(0.4, 0.82 - sdf));
      }

      // 2b. Extricate across full 3x3 spatial neighborhood (BOTH sphere boulders/corals AND capsule wrecks/ruins!)
      const gx0 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((pt.x + WORLD_HALF_X) / GRID_CELL)));
      const gz0 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((pt.z + WORLD_HALF_Z) / GRID_CELL)));
      const seenCols = new Set<SolidCollider>();

      for (let dz = -1; dz <= 1; dz++) {
        const gz = gz0 + dz;
        if (gz < 0 || gz >= GRID_NZ) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const gx = gx0 + dx;
          if (gx < 0 || gx >= GRID_NX) continue;
          const bucket = colliderBuckets[gz * GRID_NX + gx]!;
          for (const col of bucket) {
            if (seenCols.has(col)) continue;
            seenCols.add(col);
            if (col.kind === 'sphere') {
              const cx = pt.x - col.x;
              const cy = pt.y - col.y;
              const cz = pt.z - col.z;
              const minD = (col.outerR ?? col.r) + 0.95;
              const dist = Math.hypot(cx, cy, cz);
              if (dist < minD) {
                if (dist < 1e-3) {
                  pt.y = col.y + minD;
                } else {
                  const k = (minD - dist) / dist;
                  pt.x += cx * k;
                  pt.y += cy * k;
                  pt.z += cz * k;
                }
              }
            } else {
              const [qx, qy, qz] = closestPointOnSegment(
                pt.x,
                pt.y,
                pt.z,
                col.ax,
                col.ay,
                col.az,
                col.bx,
                col.by,
                col.bz
              );
              const cx = pt.x - qx;
              const cy = pt.y - qy;
              const cz = pt.z - qz;
              const minD = col.r + 0.95;
              const dist = Math.hypot(cx, cy, cz);
              if (dist < minD) {
                if (dist < 1e-3) {
                  pt.y = qy + minD;
                } else {
                  const k = (minD - dist) / dist;
                  pt.x += cx * k;
                  pt.y += cy * k;
                  pt.z += cz * k;
                }
              }
            }
          }
        }
      }

      pt.y = Math.min(SURFACE_Y - 2.2, pt.y);
    }

    // Phase 3: Re-seat cleanly ON the nearest wall/wreck/overhang/surface (preferring intended sneaky orientation over flat floor!)
    const downDir = new THREE.Vector3(0, -1, 0);
    const channelCx = getChannelCenterX(pt.z, dive);
    const towardWall = new THREE.Vector3(Math.sign(pt.x - channelCx) || 1, -0.22, 0).normalize();
    const probeDirs: THREE.Vector3[] = [];
    if (Math.abs(baseN.y) < 0.88) {
      probeDirs.push(baseN.clone().negate());
      probeDirs.push(towardWall);
    }
    probeDirs.push(downDir);
    if (Math.abs(baseN.y) >= 0.88) {
      probeDirs.push(towardWall);
    }

    // Elevate slightly before downward raycast only when probing downward
    const elevatedPt = new THREE.Vector3(pt.x, Math.min(SURFACE_Y - 1.8, pt.y + 1.2), pt.z);
    for (const dir of probeDirs) {
      const origin = dir === downDir ? elevatedPt : pt;
      const gHit = raycastAllSolid(origin, dir, 0.1, 18.0);
      if (gHit && gHit.point.y < SURFACE_Y - 1.55) {
        const seat = gHit.point.clone().addScaledVector(gHit.normal, SURFACE_SEAT_OFFSET);
        if (isSpotClearAndVisible(seat, gHit.normal)) {
          return {
            x: seat.x,
            y: seat.y,
            z: seat.z,
            nx: gHit.normal.x,
            ny: gHit.normal.y,
            nz: gHit.normal.z,
          };
        }
      }
    }

    // Final open-floor fallback directly onto exact terrain triangles
    const floorY = terrain.sampleFloorY(pt.x, pt.z);
    const skyProbe = new THREE.Vector3(pt.x, Math.min(SURFACE_Y - 1.6, Math.max(pt.y, floorY + 7.5)), pt.z);
    const floorHit = raycastAllSolid(skyProbe, downDir, 0.1, 24.0);
    if (floorHit) {
      const seat = floorHit.point.clone().addScaledVector(floorHit.normal, SURFACE_SEAT_OFFSET);
      return {
        x: seat.x,
        y: Math.min(SURFACE_Y - 1.8, seat.y),
        z: seat.z,
        nx: floorHit.normal.x,
        ny: floorHit.normal.y,
        nz: floorHit.normal.z,
      };
    }

    return {
      x: pt.x,
      y: Math.min(SURFACE_Y - 1.8, Math.max(floorY + 0.14, pt.y)),
      z: pt.z,
      nx: 0,
      ny: 1,
      nz: 0,
    };
  };

  const setHidePreview = (
    kind: ArtifactKind | null,
    pos: THREE.Vector3 | null,
    normal: THREE.Vector3 | null,
    yaw: number,
    valid: boolean,
    isCarrier = false
  ): void => {
    if (!kind || !pos || !normal) {
      if (previewGroup) previewGroup.visible = false;
      return;
    }
    if (previewKind !== kind || !previewGroup) {
      if (previewGroup) {
        scene.remove(previewGroup);
        disposeGroupGeometries(previewGroup);
      }
      previewKind = kind;
      previewGroup = buildArtifactMesh(kind, previewMat);
      scene.add(previewGroup);
    }
    previewGroup.visible = true;
    previewGroup.scale.setScalar(isCarrier ? CARRIER_ARTIFACT_SCALE : ARTIFACT_WORLD_SCALE);
    previewGroup.position.copy(pos);
    alignGroupToNormal(previewGroup, normal.x, normal.y, normal.z, yaw);
    previewMat.uniforms.uValid!.value = valid ? 1.0 : 0.0;
  };

  let lastElapsedSec = 0;
  const creatureTmpFwd = new THREE.Vector3();
  const creatureTmpRight = new THREE.Vector3();
  const creatureTmpUp = new THREE.Vector3();
  const creatureTmpBankRight = new THREE.Vector3();
  const creatureTmpBankUp = new THREE.Vector3();
  const creatureTmpCenter = new THREE.Vector3();
  const creatureTmpBasis = new THREE.Matrix4();

  const evaluateCreatureFrame = (
    c: DynamicCreatureOrbit,
    elapsed: number,
    localOffset?: [number, number, number]
  ): {
    mountPos: THREE.Vector3;
    upNormal: THREE.Vector3;
    quaternion: THREE.Quaternion;
    center: THREE.Vector3;
  } => {
    const ang = elapsed * c.speed + c.phase;
    const signSpd = c.speed >= 0 ? 1 : -1;
    creatureTmpCenter.set(
      c.cx + c.radius * Math.cos(ang),
      c.cy + c.yBobAmp * Math.sin(2.0 * ang + c.seed),
      c.cz + c.radius * c.zSquash * Math.sin(ang)
    );
    creatureTmpFwd
      .set(
        -c.radius * Math.sin(ang),
        2.0 * c.yBobAmp * Math.cos(2.0 * ang + c.seed),
        c.radius * c.zSquash * Math.cos(ang)
      )
      .normalize()
      .multiplyScalar(signSpd);
    creatureTmpRight.crossVectors(upVec, creatureTmpFwd);
    if (creatureTmpRight.lengthSq() < 1e-5) creatureTmpRight.set(1, 0, 0);
    else creatureTmpRight.normalize();
    creatureTmpUp.crossVectors(creatureTmpFwd, creatureTmpRight).normalize();

    const roll = c.rollAng * signSpd;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    creatureTmpBankRight
      .copy(creatureTmpRight)
      .multiplyScalar(cr)
      .addScaledVector(creatureTmpUp, sr);
    creatureTmpBankUp
      .copy(creatureTmpUp)
      .multiplyScalar(cr)
      .addScaledVector(creatureTmpRight, -sr);

    const heave = c.kind === 'manta' ? -0.08 * Math.sin(elapsed * 1.42 + c.seed * 4.7) : 0;
    const lx = localOffset ? localOffset[0] : c.kind === 'manta' ? 0.24 : 0.16;
    const ly =
      (localOffset ? localOffset[1] : c.kind === 'manta' ? -0.16 : -0.18) + heave;
    const lz = localOffset ? localOffset[2] : c.kind === 'manta' ? -0.22 : -0.06;

    const mountPos = creatureTmpCenter
      .clone()
      .addScaledVector(creatureTmpBankRight, lx * c.scale)
      .addScaledVector(creatureTmpBankUp, ly * c.scale)
      .addScaledVector(creatureTmpFwd, lz * c.scale);
    // Flip underside/ventral mount flush beneath wing/belly so it's hidden from above!
    const tuckedRight = creatureTmpBankRight.clone().negate();
    const tuckedUp = creatureTmpBankUp.clone().negate();
    creatureTmpBasis.makeBasis(tuckedRight, tuckedUp, creatureTmpFwd);
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(creatureTmpBasis);
    return {
      mountPos,
      upNormal: tuckedUp.clone().normalize(),
      quaternion,
      center: creatureTmpCenter.clone(),
    };
  };

  const applyCarrierTransform = (
    group: THREE.Group,
    placement: ArtifactPlacement,
    elapsed: number
  ): boolean => {
    if (typeof placement.carrierIndex !== 'number') return false;
    const orbit = creatureOrbits[placement.carrierIndex];
    if (!orbit) return false;
    const frame = evaluateCreatureFrame(orbit, elapsed, placement.carrierLocalOffset);
    group.position.copy(frame.mountPos);
    group.quaternion.copy(frame.quaternion);
    return true;
  };

  // Large Movable Reef Cover Props:
  // - Stones: enclosure-grade reef boulders (2.4–3.4m wide) matching world rockMat
  // - Coral: dense multi-branch reef coral clusters (2.6–3.4m wide) matching world coralMat
  // - Kelp: tall 4.5–6m vertical swaying giant-kelp curtains using the EXACT world kelpMat shader!
  const camoStoneGeo = ensureAoAttribute(buildErodedRockGeometry(dive.seed + 911, 2), 0.92);
  const camoCoralGeo = ensureAoAttribute(buildCoralBranchGeometry(dive.seed + 919, false), 0.94);
  const camoKelpPreviewStalkGeo = new THREE.CylinderGeometry(0.08, 0.14, 4.2, 6, 1);
  camoKelpPreviewStalkGeo.translate(0, 2.1, 0);
  disposables.push(camoStoneGeo, camoCoralGeo, camoKelpPreviewStalkGeo);

  const buildCamoSolidPropGroup = (
    kind: 'stone' | 'coral',
    usePreviewMat = false
  ): THREE.Group => {
    const root = new THREE.Group();
    if (kind === 'stone') {
      const m = new THREE.Mesh(camoStoneGeo, usePreviewMat ? previewMat : rockMat);
      m.scale.set(2.25, 1.85, 2.05);
      m.position.y = 0.72;
      root.add(m);
    } else {
      // Dense 3-branch reef coral screen large enough to conceal a relic behind it
      const mat = usePreviewMat ? previewMat : coralMat;
      const mainC = new THREE.Mesh(camoCoralGeo, mat);
      mainC.scale.set(2.35, 2.25, 2.35);
      mainC.position.y = 0.08;
      const sideA = new THREE.Mesh(camoCoralGeo, mat);
      sideA.scale.set(1.65, 1.75, 1.65);
      sideA.position.set(0.68, 0.04, 0.34);
      sideA.rotation.set(0.14, 1.9, -0.18);
      const sideB = new THREE.Mesh(camoCoralGeo, mat);
      sideB.scale.set(1.55, 1.6, 1.55);
      sideB.position.set(-0.62, 0.04, -0.28);
      sideB.rotation.set(-0.12, 4.1, 0.16);
      root.add(mainC, sideA, sideB);
    }
    return root;
  };

  const buildKelpPreviewGroup = (): THREE.Group => {
    const root = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.45;
      const m = new THREE.Mesh(camoKelpPreviewStalkGeo, previewMat);
      m.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      m.rotation.set((i % 2 === 0 ? 1 : -1) * 0.06, ang, 0.05);
      m.scale.set(1.1, 0.85 + (i % 3) * 0.16, 1.1);
      root.add(m);
    }
    return root;
  };

  // Authentic vertical swaying ocean kelp stand using the world's EXACT kelpMat shader (zero star shape or glow!)
  const buildMovableVerticalKelpInstanced = (
    p: CamoPropPlacement
  ): { obj: THREE.Object3D; geo: THREE.BufferGeometry } => {
    const kGeo = buildKelpStripGeometry(5);
    const total = 18;
    const cList = new Float32Array(total * 4);
    const pList = new Float32Array(total * 4);
    const inst = new THREE.InstancedMesh(kGeo, kelpMat, total);
    inst.frustumCulled = false;

    const kSeed = Math.abs(Math.round(p.x * 73 + p.z * 137 + p.yaw * 1000)) + 17;
    const kRng = createRng(kSeed);
    const stScale = Math.max(0.75, Math.min(1.65, p.scale));
    const room = Math.max(2.6, SURFACE_Y - 1.4 - p.y);
    const arr = inst.instanceMatrix.array as Float32Array;
    let idx = 0;

    const pushBlade = (
      ox: number,
      oy: number,
      oz: number,
      len: number,
      yaw: number,
      tilt: number,
      width: number,
      elev: number,
      species: number,
      droop: number
    ): void => {
      if (idx >= total) return;
      const mOff = idx << 4;
      arr[mOff] = 1;
      arr[mOff + 5] = len;
      arr[mOff + 10] = 1;
      arr[mOff + 12] = ox;
      arr[mOff + 13] = oy;
      arr[mOff + 14] = oz;
      arr[mOff + 15] = 1;
      cList[idx * 4] = yaw;
      cList[idx * 4 + 1] = tilt;
      cList[idx * 4 + 2] = width;
      cList[idx * 4 + 3] = elev;
      pList[idx * 4] = species;
      pList[idx * 4 + 1] = kRng();
      pList[idx * 4 + 2] = kRng();
      pList[idx * 4 + 3] = droop;
      idx += 1;
    };

    // 4 vertical braided kelp stipe stalks rising 4.4–6.0m straight up
    const stalkOffsets: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [0.42, 0.28],
      [-0.38, 0.32],
      [0.12, -0.44],
    ];
    for (let s = 0; s < 4; s++) {
      const [oxOff, ozOff] = stalkOffsets[s]!;
      const cosY = Math.cos(p.yaw);
      const sinY = Math.sin(p.yaw);
      const sx = p.x + (oxOff * cosY - ozOff * sinY) * stScale;
      const sz = p.z + (oxOff * sinY + ozOff * cosY) * stScale;
      const stalkH = Math.min(room, (4.3 + kRng() * 1.6) * stScale);
      pushBlade(
        sx,
        p.y,
        sz,
        stalkH,
        p.yaw + s * 1.57,
        0.05 + kRng() * 0.08,
        0.22 * stScale,
        0,
        1,
        0.16 + kRng() * 0.14
      );
    }

    // 14 vertical/arching golden-olive & sea-jade kelp fronds creating a dense concealing curtain
    for (let f = 0; f < 14; f++) {
      const ang = p.yaw + f * 2.39996 + (kRng() - 0.5) * 0.35;
      const radial = (0.18 + kRng() * 0.68) * stScale;
      const fx = p.x + Math.cos(ang) * radial;
      const fz = p.z + Math.sin(ang) * radial;
      const elev = Math.min(room - 1.2, (0.25 + (f / 14) * 3.4) * stScale);
      const frondLen = Math.min(room - elev + 0.6, (2.1 + kRng() * 1.45) * stScale);
      const species = f % 3 === 0 ? 2 : 0;
      pushBlade(
        fx,
        p.y + elev,
        fz,
        frondLen,
        ang,
        0.18 + kRng() * 0.48,
        (0.54 + kRng() * 0.32) * stScale,
        elev,
        species,
        0.26 + kRng() * 0.36
      );
    }

    kGeo.setAttribute('aCurve', new THREE.InstancedBufferAttribute(cList, 4));
    kGeo.setAttribute('aProps', new THREE.InstancedBufferAttribute(pList, 4));
    inst.instanceMatrix.needsUpdate = true;
    return { obj: inst, geo: kGeo };
  };

  type MovablePropVisual = {
    id: string;
    kind: CamoPropKind;
    mesh: THREE.Object3D;
    disposeGeo?: THREE.BufferGeometry;
    placement: CamoPropPlacement;
    userPlaced: boolean;
    attachedToTargetSeat: number | null;
  };
  const movableProps: MovablePropVisual[] = [];
  let movablePropSeq = 1;

  const removeMovablePropAt = (idx: number): void => {
    const entry = movableProps[idx];
    if (!entry) return;
    scene.remove(entry.mesh);
    entry.disposeGeo?.dispose();
    movableProps.splice(idx, 1);
  };

  const spawnMovableProp = (
    placement: CamoPropPlacement,
    opts: { userPlaced: boolean; attachedToTargetSeat?: number | null }
  ): MovablePropVisual => {
    const id = `mprop-${movablePropSeq++}`;
    let mesh: THREE.Object3D;
    let disposeGeo: THREE.BufferGeometry | undefined;
    if (placement.kind === 'kelp') {
      const built = buildMovableVerticalKelpInstanced(placement);
      mesh = built.obj;
      disposeGeo = built.geo;
    } else {
      const grp = buildCamoSolidPropGroup(placement.kind, false);
      grp.position.set(placement.x, placement.y, placement.z);
      grp.scale.setScalar(placement.scale);
      alignGroupToNormal(grp, placement.nx, placement.ny, placement.nz, placement.yaw);
      mesh = grp;
    }
    scene.add(mesh);
    const entry: MovablePropVisual = {
      id,
      kind: placement.kind,
      mesh,
      ...(disposeGeo ? { disposeGeo } : {}),
      placement: { ...placement },
      userPlaced: opts.userPlaced,
      attachedToTargetSeat: opts.attachedToTargetSeat ?? null,
    };
    movableProps.push(entry);
    return entry;
  };

  // Scatter abundant large movable boulders (~66% stones), lush corals & vertical kelp stands across the reef!
  {
    const weightedKinds: ReadonlyArray<CamoPropKind> = [
      'stone',
      'stone',
      'stone',
      'coral',
      'stone',
      'stone',
      'kelp',
      'stone',
      'coral',
      'stone',
      'kelp',
    ];
    const totalScatter = mobile ? 76 : 104;
    for (let i = 0; i < totalScatter; i++) {
      const kind = weightedKinds[i % weightedKinds.length]!;
      const z = 156 - (i / Math.max(1, totalScatter - 1)) * 296 + (rng() - 0.5) * 14;
      const cx = getChannelCenterX(z, dive);
      const hw = getChannelHalfWidth(z, dive);
      const x = cx + (rng() - 0.5) * Math.max(22, hw * 1.58);
      const y = terrain.sampleFloorY(x, z);
      if (y > SURFACE_Y - 3.0) continue;
      if (Math.hypot(x - dive.spawn.x, z - dive.spawn.z) < 8.5) continue;
      const baseScale =
        kind === 'stone'
          ? 0.98 + rng() * 0.44
          : kind === 'coral'
            ? 0.94 + rng() * 0.36
            : 0.95 + rng() * 0.32;
      spawnMovableProp(
        {
          kind,
          x: Number(x.toFixed(2)),
          y: Number((y + 0.04).toFixed(2)),
          z: Number(z.toFixed(2)),
          nx: 0,
          ny: 1,
          nz: 0,
          yaw: Number((rng() * Math.PI * 2).toFixed(2)),
          scale: Number(baseScale.toFixed(2)),
        },
        { userPlaced: false }
      );
    }

    // Guarantee 3 large movable boulders near every major landmark & Plane Reef so divers ALWAYS find cover stones nearby!
    const planeAnchor = getPlaneReefSpot(dive);
    const stoneAnchors: Array<{ x: number; z: number }> = [
      ...dive.landmarks.map((lm) => ({ x: lm.x, z: lm.z })),
      { x: planeAnchor.x, z: planeAnchor.z },
      { x: dive.spawn.x, z: dive.spawn.z - 22 },
    ];
    for (let a = 0; a < stoneAnchors.length; a++) {
      const anchor = stoneAnchors[a]!;
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2 + a * 0.9 + rng() * 0.45;
        const dist = 7.5 + rng() * 8.0;
        const x = anchor.x + Math.cos(ang) * dist;
        const z = anchor.z + Math.sin(ang) * dist;
        const y = terrain.sampleFloorY(x, z);
        if (y > SURFACE_Y - 3.0) continue;
        if (Math.hypot(x - dive.spawn.x, z - dive.spawn.z) < 7.5) continue;
        spawnMovableProp(
          {
            kind: 'stone',
            x: Number(x.toFixed(2)),
            y: Number((y + 0.04).toFixed(2)),
            z: Number(z.toFixed(2)),
            nx: 0,
            ny: 1,
            nz: 0,
            yaw: Number((rng() * Math.PI * 2).toFixed(2)),
            scale: Number((1.02 + rng() * 0.38).toFixed(2)),
          },
          { userPlaced: false }
        );
      }
    }
  }

  let camoPreviewGroup: THREE.Group | null = null;
  let camoPreviewKind: CamoPropKind | null = null;

  const setCamoPreview = (
    kind: CamoPropKind | null,
    pos: THREE.Vector3 | null,
    normal: THREE.Vector3 | null,
    yaw: number,
    valid: boolean,
    scale = 1.12
  ): void => {
    if (!kind || !pos || !normal) {
      if (camoPreviewGroup) camoPreviewGroup.visible = false;
      return;
    }
    if (camoPreviewKind !== kind || !camoPreviewGroup) {
      if (camoPreviewGroup) scene.remove(camoPreviewGroup);
      camoPreviewKind = kind;
      camoPreviewGroup =
        kind === 'kelp' ? buildKelpPreviewGroup() : buildCamoSolidPropGroup(kind, true);
      scene.add(camoPreviewGroup);
    }
    camoPreviewGroup.visible = true;
    camoPreviewGroup.scale.setScalar(scale);
    camoPreviewGroup.position.copy(pos);
    if (kind === 'kelp') {
      // Vertical kelp stands always grow straight up toward the ocean surface!
      alignGroupToNormal(camoPreviewGroup, 0, 1, 0, yaw);
    } else {
      alignGroupToNormal(camoPreviewGroup, normal.x, normal.y, normal.z, yaw);
    }
    previewMat.uniforms.uValid!.value = valid ? 1.0 : 0.0;
  };

  const raycastMovableProp = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): MovablePropHit | null => {
    let bestDist = maxDist;
    let best: MovablePropHit | null = null;
    for (const mp of movableProps) {
      if (!mp.mesh.visible) continue;
      const cx = mp.placement.x;
      const cy = mp.placement.y + (mp.kind === 'kelp' ? 2.1 * mp.placement.scale : 1.05 * mp.placement.scale);
      const cz = mp.placement.z;
      const ox = cx - origin.x;
      const oy = cy - origin.y;
      const oz = cz - origin.z;
      const proj = ox * dir.x + oy * dir.y + oz * dir.z;
      if (proj < 0.35 || proj > bestDist) continue;
      const perpSq = Math.max(0, ox * ox + oy * oy + oz * oz - proj * proj);
      const hitRad =
        mp.kind === 'kelp'
          ? Math.max(1.55, mp.placement.scale * 1.45)
          : Math.max(1.65, mp.placement.scale * 1.55);
      if (perpSq <= hitRad * hitRad) {
        bestDist = proj;
        best = { id: mp.id, kind: mp.kind, distance: proj };
      }
    }
    return best;
  };

  const pickUpMovableProp = (id: string): { kind: CamoPropKind; scale: number } | null => {
    const idx = movableProps.findIndex((p) => p.id === id);
    if (idx < 0) return null;
    const entry = movableProps[idx]!;
    const out = { kind: entry.kind, scale: entry.placement.scale };
    spawnPickupSpark(
      new THREE.Vector3(entry.placement.x, entry.placement.y + 0.9, entry.placement.z),
      0x94f0d8,
      16
    );
    removeMovablePropAt(idx);
    return out;
  };

  const placeCarriedCamoProp = (
    kind: CamoPropKind,
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    yaw: number,
    scale = 1.12
  ): CamoPropPlacement => {
    const safeScale = Math.max(0.85, Math.min(1.65, Number(scale.toFixed(2))));
    const placement: CamoPropPlacement = {
      kind,
      x: Number(pos.x.toFixed(2)),
      y: Number(pos.y.toFixed(2)),
      z: Number(pos.z.toFixed(2)),
      nx: kind === 'kelp' ? 0 : Number(normal.x.toFixed(3)),
      ny: kind === 'kelp' ? 1 : Number(normal.y.toFixed(3)),
      nz: kind === 'kelp' ? 0 : Number(normal.z.toFixed(3)),
      yaw: Number(yaw.toFixed(2)),
      scale: safeScale,
    };
    spawnMovableProp(placement, { userPlaced: true });
    spawnPickupSpark(pos, 0x67e8f9, 18);
    return placement;
  };

  const getUserCamoPropsNear = (
    x: number,
    y: number,
    z: number,
    radiusM: number
  ): CamoPropPlacement[] => {
    const rSq = radiusM * radiusM;
    const matches: Array<{ distSq: number; p: CamoPropPlacement }> = [];
    for (const mp of movableProps) {
      if (!mp.userPlaced || !mp.mesh.visible) continue;
      const dx = mp.placement.x - x;
      const dy = mp.placement.y - y;
      const dz = mp.placement.z - z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= rSq) {
        matches.push({ distSq: dSq, p: mp.placement });
      }
    }
    matches.sort((a, b) => a.distSq - b.distSq);
    return matches.slice(0, MAX_CAMO_PROPS_PER_RELIC).map((m) => ({ ...m.p }));
  };

  // Glowing distance beacon sprites + pulsing ring halo ONLY for the player's OWN hidden relics
  // (lets you swim away for stones/kelp and easily spot where you hid your relics; invisible to seekers!)
  const myHideBeaconGeo = new THREE.TorusGeometry(0.92, 0.065, 10, 28);
  disposables.push(myHideBeaconGeo);
  const myHideRingMat = new THREE.MeshBasicMaterial({
    color: 0x38f8e2,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(myHideRingMat);

  const myHideBadgeCache = new Map<ArtifactKind, THREE.SpriteMaterial>();
  const getMyHideBadgeMat = (kind: ArtifactKind): THREE.SpriteMaterial => {
    const cached = myHideBadgeCache.get(kind);
    if (cached) return cached;
    const emoji = ARTIFACT_CATALOG[kind].emoji;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      // Outer soft aqua glow so your own hidden relic is unmistakable from far across the canyon
      const outerGlow = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
      outerGlow.addColorStop(0, 'rgba(94, 234, 212, 0.92)');
      outerGlow.addColorStop(0.55, 'rgba(14, 165, 233, 0.55)');
      outerGlow.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
      ctx.fillStyle = outerGlow;
      ctx.fillRect(0, 0, 128, 128);

      const core = ctx.createRadialGradient(54, 46, 6, 64, 64, 42);
      core.addColorStop(0, '#cffafe');
      core.addColorStop(1, '#0891b2');
      ctx.beginPath();
      ctx.arc(64, 64, 40, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.font = '700 46px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emoji, 64, 66);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(tex);
    const sMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      opacity: 0.94,
    });
    disposables.push(sMat);
    myHideBadgeCache.set(kind, sMat);
    return sMat;
  };

  const myPlacedEntries: Array<{
    seatIndex: number;
    placement: ArtifactPlacement;
    group: THREE.Group;
    mat: THREE.ShaderMaterial;
    beacon: THREE.Sprite;
    haloRing: THREE.Mesh;
  }> = [];

  const clearMyPlacedArtifacts = (): void => {
    for (const e of myPlacedEntries) {
      scene.remove(e.group);
      scene.remove(e.beacon);
      scene.remove(e.haloRing);
      disposeGroupGeometries(e.group);
      e.mat.dispose();
    }
    myPlacedEntries.length = 0;
  };

  /**
   * Places the player's own hidden relic at the EXACT 1:1 surface point & normal
   * shown by the blue preview hologram — or locks it onto a swimming Manta Ray / Dolphin!
   */
  const setMyPlacedArtifact = (placement: ArtifactPlacement, keepExisting = false): void => {
    if (!keepExisting) {
      clearMyPlacedArtifacts();
    } else {
      const prevIdx = myPlacedEntries.findIndex((e) => e.seatIndex === placement.seatIndex);
      if (prevIdx >= 0) {
        const prev = myPlacedEntries[prevIdx]!;
        scene.remove(prev.group);
        scene.remove(prev.beacon);
        scene.remove(prev.haloRing);
        disposeGroupGeometries(prev.group);
        prev.mat.dispose();
        myPlacedEntries.splice(prevIdx, 1);
      }
    }
    const seed = placement.x * 0.13 + placement.z * 0.07 + placement.seatIndex * 1.7;
    const mat = createCamoArtifactMaterial(
      palette,
      sharedUniforms,
      placement.surfaceType,
      placement.kind,
      seed
    );
    const grp = buildArtifactMesh(placement.kind, mat);
    const isCarrier = typeof placement.carrierIndex === 'number';
    grp.scale.setScalar(isCarrier ? CARRIER_ARTIFACT_SCALE : ARTIFACT_WORLD_SCALE);
    if (!applyCarrierTransform(grp, placement, lastElapsedSec)) {
      grp.position.set(placement.x, placement.y, placement.z);
      alignGroupToNormal(grp, placement.nx, placement.ny, placement.nz, placement.yaw);
    }
    scene.add(grp);

    const beacon = new THREE.Sprite(getMyHideBadgeMat(placement.kind));
    beacon.renderOrder = 22;
    beacon.position.set(grp.position.x, grp.position.y + 1.45, grp.position.z);
    beacon.scale.setScalar(1.35);
    scene.add(beacon);

    const haloRing = new THREE.Mesh(myHideBeaconGeo, myHideRingMat);
    haloRing.position.set(grp.position.x, grp.position.y + 0.45, grp.position.z);
    haloRing.rotation.x = Math.PI * 0.5;
    scene.add(haloRing);

    myPlacedEntries.push({
      seatIndex: placement.seatIndex,
      placement: { ...placement },
      group: grp,
      mat,
      beacon,
      haloRing,
    });
  };

  const targets: TargetArtifactVisual[] = [];
  const disposeTargetVisual = (tv: TargetArtifactVisual): void => {
    scene.remove(tv.group);
    tv.material.dispose();
    disposeGroupGeometries(tv.group);
  };

  const syncTargetArtifacts = (
    targetPlacements: ReadonlyArray<ArtifactPlacement>,
    foundSeatIndices: ReadonlyArray<number>
  ): void => {
    const foundSet = new Set(foundSeatIndices);
    for (const nextP of targetPlacements) {
      const existingIdx = targets.findIndex((t) => t.seatIndex === nextP.seatIndex);
      const collected = foundSet.has(nextP.seatIndex);
      if (existingIdx >= 0) {
        const cur = targets[existingIdx]!;
        const sameSpot =
          Math.abs(cur.placement.x - nextP.x) < 0.05 &&
          Math.abs(cur.placement.y - nextP.y) < 0.05 &&
          Math.abs(cur.placement.z - nextP.z) < 0.05 &&
          cur.placement.carrierIndex === nextP.carrierIndex &&
          cur.kind === nextP.kind;
        if (sameSpot) {
          cur.collected = cur.collected || collected;
          cur.group.visible = !cur.collected;
          continue;
        }
        disposeTargetVisual(cur);
        targets.splice(existingIdx, 1);
      }

      const isCarrierRelic = typeof nextP.carrierIndex === 'number';
      const safeSpot = isCarrierRelic
        ? { x: nextP.x, y: nextP.y, z: nextP.z, nx: nextP.nx, ny: nextP.ny, nz: nextP.nz }
        : resolveVisibleArtifactSpot(nextP.x, nextP.y, nextP.z, nextP.nx, nextP.ny, nextP.nz);
      const seed = safeSpot.x * 0.13 + safeSpot.z * 0.07 + nextP.seatIndex * 1.7;
      const mat = createCamoArtifactMaterial(
        palette,
        sharedUniforms,
        nextP.surfaceType,
        nextP.kind,
        seed
      );
      const group = buildArtifactMesh(nextP.kind, mat);
      group.scale.setScalar(isCarrierRelic ? CARRIER_ARTIFACT_SCALE : ARTIFACT_WORLD_SCALE);
      if (!applyCarrierTransform(group, nextP, lastElapsedSec)) {
        group.position.set(safeSpot.x, safeSpot.y, safeSpot.z);
        alignGroupToNormal(group, safeSpot.nx, safeSpot.ny, safeSpot.nz, nextP.yaw);
      }
      group.userData.seatIndex = nextP.seatIndex;
      group.visible = !collected;
      scene.add(group);

      // Remove any stale attached camo props for this target seat, then spawn hider's real placed cover props!
      for (let m = movableProps.length - 1; m >= 0; m--) {
        if (movableProps[m]!.attachedToTargetSeat === nextP.seatIndex) {
          removeMovablePropAt(m);
        }
      }
      if (!collected && !isCarrierRelic && Array.isArray(nextP.camoProps)) {
        for (const cp of nextP.camoProps.slice(0, MAX_CAMO_PROPS_PER_RELIC)) {
          spawnMovableProp(cp, {
            userPlaced: false,
            attachedToTargetSeat: nextP.seatIndex,
          });
        }
      }

      targets.push({
        seatIndex: nextP.seatIndex,
        kind: nextP.kind,
        placement: { ...nextP },
        collected,
        group,
        material: mat,
      });
    }
  };

  const getTargetWorldPosition = (
    seatIndex: number
  ): { x: number; y: number; z: number } | null => {
    const tv = targets.find((t) => t.seatIndex === seatIndex);
    if (!tv) return null;
    return {
      x: Number(tv.group.position.x.toFixed(2)),
      y: Number(tv.group.position.y.toFixed(2)),
      z: Number(tv.group.position.z.toFixed(2)),
    };
  };

  const markTargetCollected = (seatIndex: number): void => {
    const found = targets.find((t) => t.seatIndex === seatIndex);
    if (found) {
      found.collected = true;
      found.group.visible = false;
    }
  };

  // Floating 3D Message Bottles (aqua-teal) & Found-Spot Reveal Marker Bottles (warm amber-gold + '?' / '💬' badge)
  const bottleSharedGeo = buildMessageBottleGeometry();
  const bottleMat = new THREE.MeshStandardMaterial({
    color: 0x5eead4,
    emissive: 0x0d9488,
    emissiveIntensity: 0.75,
    roughness: 0.18,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });
  const revealBottleMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.05,
    roughness: 0.16,
    metalness: 0.22,
    transparent: true,
    opacity: 0.94,
  });

  const makeBottleBadgeMat = (glyph: string, bgTop: string, bgBot: string, strokeHex: string, textHex: string): THREE.SpriteMaterial => {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      const grad = ctx.createRadialGradient(54, 44, 8, 64, 64, 54);
      grad.addColorStop(0, bgTop);
      grad.addColorStop(1, bgBot);
      ctx.beginPath();
      ctx.arc(64, 64, 50, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = strokeHex;
      ctx.stroke();
      ctx.font = '900 72px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textHex;
      ctx.fillText(glyph, 64, 68);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(tex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    disposables.push(mat);
    return mat;
  };

  const questionBadgeMat = makeBottleBadgeMat('?', '#fef08a', '#f59e0b', '#ffffff', '#082f49');
  const sealedBadgeMat = makeBottleBadgeMat('💬', '#67e8f9', '#0284c7', '#e0f2fe', '#ffffff');

  disposables.push(bottleSharedGeo, bottleMat, revealBottleMat);
  const bottleEntries: Array<{ data: BottleMessage; mesh: THREE.Mesh; badge?: THREE.Sprite }> = [];

  const syncMessageBottles = (incoming: ReadonlyArray<BottleMessage>): void => {
    for (const entry of bottleEntries) {
      scene.remove(entry.mesh);
      if (entry.badge) scene.remove(entry.badge);
    }
    bottleEntries.length = 0;

    for (const b of incoming) {
      const isReveal = b.kind === 'reveal_marker';
      const floorY = terrain.sampleFloorY(b.x, b.z);
      const yPos = Math.min(
        SURFACE_Y - 1.6,
        Math.max(floorY + (isReveal ? 0.75 : 1.15), b.y)
      );
      const mesh = new THREE.Mesh(bottleSharedGeo, isReveal ? revealBottleMat : bottleMat);
      mesh.scale.setScalar(isReveal ? 1.52 : 1.35);
      mesh.position.set(b.x, yPos, b.z);
      mesh.rotation.set(0.18, b.seatIndex * 1.4, 0.24);
      scene.add(mesh);

      let badge: THREE.Sprite | undefined;
      if (b.needsMessage || isReveal) {
        badge = new THREE.Sprite(b.needsMessage ? questionBadgeMat : sealedBadgeMat);
        badge.position.set(b.x, yPos + 1.38, b.z);
        badge.scale.setScalar(b.needsMessage ? 1.22 : 0.88);
        scene.add(badge);
      }

      bottleEntries.push({
        data: { ...b, y: yPos },
        mesh,
        ...(badge ? { badge } : {}),
      });
    }
  };

  const raycastBottle = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): BottleMessage | null => {
    let bestT = maxDist;
    let best: BottleMessage | null = null;
    for (const entry of bottleEntries) {
      // Check bounding sphere covering both bottle body & floating '?' badge right above it
      const cx = entry.mesh.position.x;
      const cy = entry.mesh.position.y + 0.55;
      const cz = entry.mesh.position.z;
      const ox = cx - origin.x;
      const oy = cy - origin.y;
      const oz = cz - origin.z;
      const proj = ox * dir.x + oy * dir.y + oz * dir.z;
      if (proj < 0.3 || proj > bestT) continue;
      const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
      const hitRadius = entry.data.needsMessage ? 1.85 : 1.45;
      if (perpSq <= hitRadius * hitRadius) {
        bestT = proj;
        best = entry.data;
      }
    }
    return best;
  };

  // Squadmate Ghost Bubble Trails (faint drifting bioluminescent breadcrumbs from teammates' runs)
  const ghostTrailMeshes: Array<{ points: THREE.Points; phase: number }> = [];
  const clearGhostTrails = (): void => {
    for (const g of ghostTrailMeshes) {
      scene.remove(g.points);
      g.points.geometry.dispose();
      (g.points.material as THREE.Material).dispose();
    }
    ghostTrailMeshes.length = 0;
  };
  const syncGhostTrails = (trails: ReadonlyArray<GhostTrailRecord>): void => {
    clearGhostTrails();
    const trailColors = [0x38bdf8, 0xf472b6, 0x34d399, 0xfacc15] as const;
    for (const tr of trails) {
      if (tr.points.length < 2) continue;
      const samplePts: number[] = [];
      for (let i = 0; i < tr.points.length - 1; i++) {
        const a = tr.points[i]!;
        const b = tr.points[i + 1]!;
        for (let k = 0; k < 4; k++) {
          const t = k / 4;
          samplePts.push(
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t + Math.sin(i * 1.7 + k) * 0.25,
            a[2] + (b[2] - a[2]) * t
          );
        }
      }
      const last = tr.points[tr.points.length - 1]!;
      samplePts.push(last[0], last[1], last[2]);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(samplePts, 3));
      const mat = new THREE.PointsMaterial({
        color: trailColors[tr.seatIndex % trailColors.length] ?? 0x38bdf8,
        size: 0.48,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      scene.add(pts);
      ghostTrailMeshes.push({ points: pts, phase: tr.seatIndex * 1.9 });
    }
  };

  // Hidden Underwater Dive Flashlight Pickup (tucked along a reachable mid-canyon shadowy nook)
  const flashlightAnchor = (() => {
    const candidates: Array<{ x: number; y: number; z: number; score: number }> = [];
    const pool = [...overhangVerts, ...wallCornerVerts, ...rockShelfVerts];
    for (let k = 0; k < 36 && pool.length > 0; k++) {
      const sample = pickRandomSample(pool, rng);
      if (!sample) continue;
      if (sample.z < -45 || sample.z > 115) continue;
      const distFromSpawn = Math.hypot(sample.x - dive.spawn.x, sample.z - dive.spawn.z);
      if (distFromSpawn < 28 || distFromSpawn > 82) continue;
      const depthDarkScore = -sample.y * 1.1 + (sample.ny < 0.22 ? 16 : 0) - distFromSpawn * 0.15;
      candidates.push({
        x: sample.x + sample.nx * 1.5,
        y: Math.max(-42, Math.min(-16, sample.y + 0.65)),
        z: sample.z + sample.nz * 1.5,
        score: depthDarkScore,
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0] ?? {
      x: grottoVec.x + 5.5,
      y: Math.min(-18, grottoVec.y - 1.5),
      z: grottoVec.z + 7.0,
    };
    const safe = resolveVisibleArtifactSpot(chosen.x, chosen.y, chosen.z);
    return {
      x: safe.x + safe.nx * 0.75,
      y: Math.min(SURFACE_Y - 5.2, safe.y + safe.ny * 0.75 + 0.35),
      z: safe.z + safe.nz * 0.75,
    };
  })();

  const flashlightGroup = new THREE.Group();
  flashlightGroup.position.set(flashlightAnchor.x, flashlightAnchor.y, flashlightAnchor.z);

  const flashlightGeo = buildFlashlightGeometry();
  const flashlightBodyMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x0e7490,
    emissiveIntensity: 0.42,
    metalness: 0.52,
    roughness: 0.28,
  });
  const flashlightBody = new THREE.Mesh(flashlightGeo, flashlightBodyMat);
  flashlightBody.scale.setScalar(1.65);
  flashlightBody.rotation.z = -1.18;
  flashlightGroup.add(flashlightBody);

  const torchLensGeo = new THREE.SphereGeometry(0.145, 12, 10);
  const torchLensMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
  const torchLensMesh = new THREE.Mesh(torchLensGeo, torchLensMat);
  torchLensMesh.position.set(0, 0.43, 0);
  flashlightBody.add(torchLensMesh);

  const torchHaloGeo = new THREE.TorusGeometry(0.68, 0.04, 8, 28);
  const torchHaloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
  });
  const torchHaloRing = new THREE.Mesh(torchHaloGeo, torchHaloMat);
  flashlightGroup.add(torchHaloRing);

  scene.add(flashlightGroup);
  disposables.push(
    flashlightGeo,
    flashlightBodyMat,
    torchLensGeo,
    torchLensMat,
    torchHaloGeo,
    torchHaloMat
  );

  let flashlightCollected = false;
  let torchEnabled = false;
  let currentLightPhase: OceanLightPhase = 'sunlit';
  let currentSunStrengthMul = 1.0;

  const hasFlashlight = (): boolean => flashlightCollected;
  const isTorchOn = (): boolean => flashlightCollected && torchEnabled;
  const setTorchEnabled = (enabled: boolean): void => {
    torchEnabled = flashlightCollected ? enabled : false;
    sharedUniforms.uTorchOn.value = torchEnabled ? 1 : 0;
  };
  const resetFlashlightPickup = (): void => {
    flashlightCollected = false;
    torchEnabled = false;
    sharedUniforms.uTorchOn.value = 0;
    flashlightGroup.visible = true;
  };
  const getLightPhase = (): OceanLightPhase => currentLightPhase;
  const getFlashlightWorldPos = (): { x: number; y: number; z: number } => ({
    x: flashlightAnchor.x,
    y: flashlightAnchor.y,
    z: flashlightAnchor.z,
  });

  const collectFlashlightNow = (): boolean => {
    if (flashlightCollected) return false;
    flashlightCollected = true;
    flashlightGroup.visible = false;
    torchEnabled = true;
    sharedUniforms.uTorchOn.value = 1;
    spawnPickupSpark(flashlightGroup.position, 0xfde047, 30);
    return true;
  };

  const tryCollectFlashlightNear = (pos: THREE.Vector3, maxDist = 5.4): boolean => {
    if (flashlightCollected) return false;
    const dx = flashlightGroup.position.x - pos.x;
    const dy = flashlightGroup.position.y - pos.y;
    const dz = flashlightGroup.position.z - pos.z;
    if (dx * dx + dy * dy + dz * dz <= maxDist * maxDist) {
      return collectFlashlightNow();
    }
    return false;
  };

  const raycastFlashlight = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): boolean => {
    if (flashlightCollected) return false;
    const dx = flashlightGroup.position.x - origin.x;
    const dy = flashlightGroup.position.y - origin.y;
    const dz = flashlightGroup.position.z - origin.z;
    const proj = dx * dir.x + dy * dir.y + dz * dir.z;
    if (proj < -0.5 || proj > maxDist) return false;
    const clampedProj = Math.max(0.2, proj);
    const perpSq = Math.max(0, dx * dx + dy * dy + dz * dz - proj * proj);
    const grabRad = Math.max(2.3, clampedProj * 0.14);
    if (perpSq > grabRad * grabRad) return false;
    const midX = origin.x + dir.x * (clampedProj * 0.65);
    const midY = origin.y + dir.y * (clampedProj * 0.65);
    const midZ = origin.z + dir.z * (clampedProj * 0.65);
    return terrain.sampleSDF(midX, midY, midZ) >= -0.25;
  };

  // Exact 3D surface hide raycaster: seats artifacts cleanly ON rendered stone, boulder, coral & wreck faces
  const tmpTargetCenter = new THREE.Vector3();

  const raycastHideSurface = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): HideSurfaceHit | null => {
    // Raycast from near camera (0.25m) so close rock faces are NEVER skipped to hit interiors/backfaces
    const rawHit = raycastAllSolid(origin, dir, 0.25, maxDist);

    // Check swimming Manta Rays & Dolphins so players can attach a relic right onto a moving sea creature!
    let creatureHit: HideSurfaceHit | null = null;
    let bestCreatureDist = rawHit ? Math.min(maxDist + 4, rawHit.distance) : maxDist + 4;
    for (const c of creatureOrbits) {
      const frame = evaluateCreatureFrame(c, lastElapsedSec);
      const ox = frame.center.x - origin.x;
      const oy = frame.center.y - origin.y;
      const oz = frame.center.z - origin.z;
      const proj = ox * dir.x + oy * dir.y + oz * dir.z;
      if (proj < 1.2 || proj > bestCreatureDist) continue;
      const perpSq = Math.max(0, ox * ox + oy * oy + oz * oz - proj * proj);
      const grabR = c.kind === 'manta' ? c.scale * 0.72 : c.scale * 0.56;
      if (perpSq <= grabR * grabR) {
        bestCreatureDist = proj;
        const localOff: [number, number, number] =
          c.kind === 'manta' ? [0.24, -0.16, -0.22] : [0.16, -0.18, -0.06];
        creatureHit = {
          point: frame.mountPos,
          normal: frame.upNormal,
          surfaceType: 'coral',
          distance: proj,
          surfaceClear: true,
          carrierIndex: c.index,
          carrierKind: c.kind,
          carrierLocalOffset: localOff,
        };
      }
    }
    if (creatureHit) return creatureHit;

    if (!rawHit || rawHit.distance < 1.1) return null;

    const seatedPoint = rawHit.point.clone().addScaledVector(rawHit.normal, SURFACE_SEAT_OFFSET);
    const pMid = seatedPoint.clone().addScaledVector(rawHit.normal, 0.55);
    const pTop = seatedPoint.clone().addScaledVector(rawHit.normal, 1.12);
    let surfaceClear =
      seatedPoint.y < SURFACE_Y - 1.35 &&
      terrain.sampleSDF(pMid.x, pMid.y, pMid.z) >= 0.05 &&
      terrain.sampleSDF(pTop.x, pTop.y, pTop.z) >= -0.05;

    if (surfaceClear) {
      // Ensure no opposing rock overhang or nearby boulder pinches right in front of the artifact
      const outwardOrigin = seatedPoint.clone().addScaledVector(rawHit.normal, 0.14);
      const pinchHit = raycastAllSolid(outwardOrigin, rawHit.normal, 0.05, 1.15);
      if (pinchHit) {
        surfaceClear = false;
      }
    }

    return {
      point: seatedPoint,
      normal: rawHit.normal,
      surfaceType: rawHit.surfaceType,
      distance: rawHit.distance,
      surfaceClear,
    };
  };

  const raycastCamoDropSurface = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): HideSurfaceHit | null => {
    const rawHit = raycastAllSolid(origin, dir, 0.25, maxDist);
    if (!rawHit || rawHit.distance < 1.0) return null;
    const seatedPoint = rawHit.point.clone().addScaledVector(rawHit.normal, 0.04);
    const surfaceClear = seatedPoint.y < SURFACE_Y - 1.25;
    return {
      point: seatedPoint,
      normal: rawHit.normal,
      surfaceType: rawHit.surfaceType,
      distance: rawHit.distance,
      surfaceClear,
    };
  };

  /**
   * Returns the blocking cover kind ('stone' | 'coral') if a target relic is buried under
   * or physically screened behind a movable boulder/coral from `origin`.
   * Sonar & Hydrophone still detect covered relics normally — seekers simply have to move
   * the blocking boulder aside before they can grab the relic!
   */
  const getTargetCoverBlocker = (
    origin: THREE.Vector3,
    seatIndex: number
  ): CamoPropKind | null => {
    const tv = targets.find((t) => t.seatIndex === seatIndex && !t.collected && t.group.visible);
    if (!tv) return null;
    if (typeof tv.placement.carrierIndex === 'number') return null;

    tmpTargetCenter.set(0, 0.72, 0).applyQuaternion(tv.group.quaternion).add(tv.group.position);
    const tx = tmpTargetCenter.x;
    const ty = tmpTargetCenter.y;
    const tz = tmpTargetCenter.z;
    const segX = tx - origin.x;
    const segY = ty - origin.y;
    const segZ = tz - origin.z;
    const segLen = Math.hypot(segX, segY, segZ);
    if (segLen < 0.15) return null;
    const invLen = 1 / segLen;
    const dirX = segX * invLen;
    const dirY = segY * invLen;
    const dirZ = segZ * invLen;

    for (const mp of movableProps) {
      if (!mp.mesh.visible) continue;
      if (mp.kind !== 'stone' && mp.kind !== 'coral') continue;
      const sc = mp.placement.scale;
      const lift = (mp.kind === 'stone' ? 0.96 : 1.02) * sc;
      const cx = mp.placement.x + mp.placement.nx * lift;
      const cy = mp.placement.y + mp.placement.ny * lift;
      const cz = mp.placement.z + mp.placement.nz * lift;

      // 1) Relic directly buried under / inside the boulder's cover footprint -> must move stone first!
      const coverDist = Math.hypot(cx - tx, cy - ty, cz - tz);
      const buryRad = (mp.kind === 'stone' ? 1.88 : 1.32) * sc;
      if (coverDist <= buryRad) {
        return mp.kind;
      }

      // 2) Boulder physically sits along the diver's line-of-sight between camera and relic!
      const ox = cx - origin.x;
      const oy = cy - origin.y;
      const oz = cz - origin.z;
      const proj = ox * dirX + oy * dirY + oz * dirZ;
      if (proj > 0.25 && proj < segLen + 0.3) {
        const perpSq = Math.max(0, ox * ox + oy * oy + oz * oz - proj * proj);
        const screenRad = (mp.kind === 'stone' ? 1.72 : 1.38) * sc;
        if (perpSq <= screenRad * screenRad) {
          return mp.kind;
        }
      }
    }
    return null;
  };

  const raycastTargetArtifact = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): TargetHit | null => {
    const activeTargets: TargetArtifactVisual[] = [];
    const activeGroups: THREE.Object3D[] = [];
    for (const tv of targets) {
      if (!tv.collected && tv.group.visible) {
        activeTargets.push(tv);
        activeGroups.push(tv.group);
      }
    }
    if (activeGroups.length === 0) return null;

    targetRaycaster.set(origin, dir);
    targetRaycaster.near = 0.25;
    targetRaycaster.far = maxDist;
    const hits = targetRaycaster.intersectObjects(activeGroups, true);
    for (const hitItem of hits) {
      let cur: THREE.Object3D | null = hitItem.object;
      while (cur && cur.userData.seatIndex === undefined) {
        cur = cur.parent;
      }
      const seatIdx = cur?.userData.seatIndex;
      if (typeof seatIdx === 'number') {
        if (getTargetCoverBlocker(origin, seatIdx) !== null) continue;
        return {
          seatIndex: seatIdx,
          kind: getArtifactForSeat(seatIdx).id,
          distance: hitItem.distance,
        };
      }
    }

    // Generous proximity cone fallback oriented along each artifact's outward surface normal
    let bestConeHit: TargetHit | null = null;
    for (const tv of activeTargets) {
      if (getTargetCoverBlocker(origin, tv.seatIndex) !== null) continue;
      const isCarrier = typeof tv.placement.carrierIndex === 'number';
      if (isCarrier) {
        tmpTargetCenter.copy(tv.group.position);
      } else {
        tmpTargetCenter.set(0, 0.72, 0).applyQuaternion(tv.group.quaternion).add(tv.group.position);
      }
      const dx = tmpTargetCenter.x - origin.x;
      const dy = tmpTargetCenter.y - origin.y;
      const dz = tmpTargetCenter.z - origin.z;
      const proj = dx * dir.x + dy * dir.y + dz * dir.z;
      if (proj < -0.5 || proj > maxDist) continue;
      const clampedProj = Math.max(0.2, proj);
      const perpSq = Math.max(0, dx * dx + dy * dy + dz * dz - proj * proj);
      const grabRad = isCarrier
        ? Math.max(2.15, clampedProj * 0.14)
        : Math.max(2.65, clampedProj * 0.16);
      if (perpSq > grabRad * grabRad) continue;

      const midX = origin.x + dir.x * (clampedProj * 0.65);
      const midY = origin.y + dir.y * (clampedProj * 0.65);
      const midZ = origin.z + dir.z * (clampedProj * 0.65);
      if (terrain.sampleSDF(midX, midY, midZ) < -0.25) continue;

      const dist = Math.hypot(dx, dy, dz);
      if (!bestConeHit || dist < bestConeHit.distance) {
        bestConeHit = {
          seatIndex: tv.seatIndex,
          kind: tv.kind,
          distance: dist,
        };
      }
    }

    return bestConeHit;
  };

  // Unified Solid Collision Solver (Terrain + Boulders + Corals + Wrecks + Mantas + Dolphins)
  const diverRadius = 0.85;
  const pushOutSphere = (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    sx: number,
    sy: number,
    sz: number,
    rad: number
  ): void => {
    const dx = pos.x - sx;
    const dy = pos.y - sy;
    const dz = pos.z - sz;
    const dSq = dx * dx + dy * dy + dz * dz;
    const minD = rad + diverRadius;
    if (dSq < minD * minD && dSq > 1e-6) {
      const dist = Math.sqrt(dSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const push = minD - dist;
      pos.x += nx * push;
      pos.y += ny * push;
      pos.z += nz * push;
      const vDot = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vDot < 0) {
        vel.x -= nx * vDot;
        vel.y -= ny * vDot;
        vel.z -= nz * vDot;
      }
    }
  };

  const collideDiver = (pos: THREE.Vector3, vel: THREE.Vector3, elapsed: number): void => {
    for (let pass = 0; pass < 2; pass++) {
      const clearance = 1.6;
      const sdf = terrain.sampleSDF(pos.x, pos.y, pos.z);
      if (sdf < clearance) {
        const eps = 0.45;
        const nx =
          terrain.sampleSDF(pos.x + eps, pos.y, pos.z) -
          terrain.sampleSDF(pos.x - eps, pos.y, pos.z);
        const ny =
          terrain.sampleSDF(pos.x, pos.y + eps, pos.z) -
          terrain.sampleSDF(pos.x, pos.y - eps, pos.z);
        const nz =
          terrain.sampleSDF(pos.x, pos.y, pos.z + eps) -
          terrain.sampleSDF(pos.x, pos.y, pos.z - eps);
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-4) {
          const inv = 1 / len;
          const gx = nx * inv;
          const gy = ny * inv;
          const gz = nz * inv;
          const push = clearance - sdf;
          pos.x += gx * push;
          pos.y += gy * push;
          pos.z += gz * push;
          const vDot = vel.x * gx + vel.y * gy + vel.z * gz;
          if (vDot < 0) {
            vel.x -= gx * vDot;
            vel.y -= gy * vDot;
            vel.z -= gz * vDot;
          }
        } else {
          pos.y += clearance - sdf;
          if (vel.y < 0) vel.y = 0;
        }
      }

      const gx0 = Math.max(0, Math.min(GRID_NX - 1, Math.floor((pos.x + WORLD_HALF_X) / GRID_CELL)));
      const gz0 = Math.max(0, Math.min(GRID_NZ - 1, Math.floor((pos.z + WORLD_HALF_Z) / GRID_CELL)));
      const bucket = colliderBuckets[gz0 * GRID_NX + gx0]!;
      for (const col of bucket) {
        if (col.kind === 'sphere') {
          pushOutSphere(pos, vel, col.x, col.y, col.z, col.r);
        } else {
          const abx = col.bx - col.ax;
          const aby = col.by - col.ay;
          const abz = col.bz - col.az;
          const apx = pos.x - col.ax;
          const apy = pos.y - col.ay;
          const apz = pos.z - col.az;
          const abLenSq = abx * abx + aby * aby + abz * abz;
          const t =
            abLenSq > 1e-5
              ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq))
              : 0;
          pushOutSphere(
            pos,
            vel,
            col.ax + abx * t,
            col.ay + aby * t,
            col.az + abz * t,
            col.r
          );
        }
      }
    }

    for (const c of creatureOrbits) {
      const ta = elapsed * c.speed + c.phase;
      const cx = c.cx + c.radius * Math.cos(ta);
      const cy = c.cy + c.yBobAmp * Math.sin(2.0 * ta + c.seed);
      const cz = c.cz + c.radius * c.zSquash * Math.sin(ta);
      pushOutSphere(pos, vel, cx, cy, cz, c.bodyRadius);
    }
  };

  const bursts: SparkBurst[] = [];
  const spawnPickupSpark = (pos: THREE.Vector3, colorHex: number, count = 24): void => {
    const arr = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = pos.x;
      arr[i * 3 + 1] = pos.y;
      arr[i * 3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = 2.5 + Math.random() * 5.5;
      vel[i * 3] = Math.sin(phi) * Math.cos(theta) * spd;
      vel[i * 3 + 1] = Math.abs(Math.cos(phi)) * spd + 1.5;
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: colorHex,
      size: 0.42,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    bursts.push({ points, velocities: vel, age: 0, maxAge: 0.9 });
  };

  let sonarActiveAge = -1;
  const triggerSonarVisual = (origin: THREE.Vector3): void => {
    sharedUniforms.uSonarOrigin.value.copy(origin);
    sharedUniforms.uSonarRadius.value = 1.0;
    sharedUniforms.uSonarAlpha.value = 1.0;
    sonarActiveAge = 0;
  };

  const camRightTmp = new THREE.Vector3();
  const camUpTmp = new THREE.Vector3();

  const nightBgColor = new THREE.Color(0x041026);
  const dayBgColor = new THREE.Color(palette.deepFog);
  const workingBgColor = new THREE.Color();

  const update = (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera
  ): void => {
    lastElapsedSec = elapsed;
    sharedUniforms.uTime.value = elapsed;
    sharedUniforms.uPlayerPos.value.copy(playerPos);
    sharedUniforms.uCamFwd.value
      .set(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .normalize();

    // Sync any relics riding gliding Manta Rays or porpoising Dolphins in real time!
    for (const tv of targets) {
      if (!tv.collected && typeof tv.placement.carrierIndex === 'number') {
        applyCarrierTransform(tv.group, tv.placement, elapsed);
      }
    }
    for (const me of myPlacedEntries) {
      if (typeof me.placement.carrierIndex === 'number') {
        applyCarrierTransform(me.group, me.placement, elapsed);
      }
      // Keep your own placed relic's distance glow beacon & halo synced so you can easily bring stones/kelp back!
      const bob = Math.sin(elapsed * 2.4 + me.seatIndex * 1.7) * 0.22;
      me.beacon.position.set(me.group.position.x, me.group.position.y + 1.48 + bob, me.group.position.z);
      const camDist = camera.position.distanceTo(me.group.position);
      const beaconScale =
        THREE.MathUtils.clamp(0.95 + camDist * 0.042, 1.05, 4.4) *
        (1.0 + Math.sin(elapsed * 4.2 + me.seatIndex) * 0.08);
      me.beacon.scale.setScalar(beaconScale);
      me.haloRing.position.set(me.group.position.x, me.group.position.y + 0.42, me.group.position.z);
      me.haloRing.rotation.z = elapsed * 1.1 + me.seatIndex;
      const ringScale = 0.96 + Math.sin(elapsed * 3.1 + me.seatIndex) * 0.14;
      me.haloRing.scale.setScalar(ringScale);
    }

    const solar = computeSolarCycle(elapsed, palette.sunCol, dive.modifier.id);
    currentLightPhase = solar.phase;
    currentSunStrengthMul = solar.sunStrengthMul;
    sharedUniforms.uSunDir.value.copy(solar.sunDir);
    sharedUniforms.uSunCol.value.set(solar.sunCol[0], solar.sunCol[1], solar.sunCol[2]);
    sharedUniforms.uNightMix.value = solar.nightMix;

    for (const g of ghostTrailMeshes) {
      (g.points.material as THREE.PointsMaterial).opacity =
        0.24 + 0.24 * (0.5 + 0.5 * Math.sin(elapsed * 1.9 + g.phase));
    }

    sunLight.position.copy(solar.sunDir).multiplyScalar(110);
    sunLight.intensity = 1.75 * (1 - solar.nightMix * 0.81);
    hemiLight.intensity = 1.2 * (1 - solar.nightMix * 0.74);
    workingBgColor.copy(dayBgColor).lerp(nightBgColor, solar.nightMix);
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(workingBgColor);
    }

    if (flashlightGroup.visible) {
      flashlightGroup.rotation.y += dt * 0.72;
      flashlightGroup.position.y = flashlightAnchor.y + Math.sin(elapsed * 2.1) * 0.16;
      torchHaloRing.rotation.x = Math.sin(elapsed * 1.4) * 0.55;
      torchHaloMat.opacity = 0.42 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 3.4));
    }

    causticsGen.update(elapsed);

    skyMesh.position.copy(playerPos);

    camRightTmp.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUpTmp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    syncBillboardBasis(snowMat, camRightTmp, camUpTmp);
    syncBillboardBasis(sporeMat, camRightTmp, camUpTmp);
    syncBillboardBasis(bubbleMat, camRightTmp, camUpTmp);

    for (const entry of bottleEntries) {
      entry.mesh.rotation.y += dt * 0.85;
      const bobY = entry.data.y + Math.sin(elapsed * 1.8 + entry.data.seatIndex * 1.9) * 0.28;
      entry.mesh.position.y = bobY;
      if (entry.badge) {
        const pulse = entry.data.needsMessage
          ? 1.18 + Math.sin(elapsed * 5.2 + entry.data.seatIndex) * 0.14
          : 0.88;
        entry.badge.position.set(entry.mesh.position.x, bobY + 1.38, entry.mesh.position.z);
        entry.badge.scale.setScalar(pulse);
      }
    }

    if (sonarActiveAge >= 0) {
      sonarActiveAge += dt;
      sharedUniforms.uSonarRadius.value = 2 + sonarActiveAge * 95;
      sharedUniforms.uSonarAlpha.value = Math.max(0, 1 - sonarActiveAge / 2.3);
      if (sonarActiveAge >= 2.3) {
        sonarActiveAge = -1;
        sharedUniforms.uSonarAlpha.value = 0;
      }
    }

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]!;
      b.age += dt;
      if (b.age >= b.maxAge) {
        scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        bursts.splice(i, 1);
        continue;
      }
      const pAttr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < pAttr.count; k++) {
        pAttr.setXYZ(
          k,
          pAttr.getX(k) + b.velocities[k * 3]! * dt,
          pAttr.getY(k) + b.velocities[k * 3 + 1]! * dt,
          pAttr.getZ(k) + b.velocities[k * 3 + 2]! * dt
        );
      }
      pAttr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = 1 - b.age / b.maxAge;
    }
  };

  const renderFrame = (camera: THREE.PerspectiveCamera): void => {
    postProcessor.render(
      scene,
      camera,
      sharedUniforms,
      dive.causticStrength * currentSunStrengthMul
    );
  };

  const resize = (width: number, height: number): void => {
    postProcessor.setSize(width, height);
  };

  const dispose = (): void => {
    causticsGen.dispose();
    postProcessor.dispose();
    clearGhostTrails();
    for (const d of disposables) d.dispose();
    if (previewGroup) disposeGroupGeometries(previewGroup);
    clearMyPlacedArtifacts();
    for (const tv of targets) disposeTargetVisual(tv);
    for (let m = movableProps.length - 1; m >= 0; m--) removeMovablePropAt(m);
    for (const b of bursts) {
      b.points.geometry.dispose();
      (b.points.material as THREE.Material).dispose();
    }
  };

  return {
    scene,
    palette,
    uniforms: sharedUniforms,
    targets,
    bottles: bottleEntries,
    sampleSDF: terrain.sampleSDF,
    sampleFloorY: terrain.sampleFloorY,
    collideDiver,
    spawnPickupSpark,
    triggerSonarVisual,
    hasFlashlight,
    isTorchOn,
    setTorchEnabled,
    collectFlashlight: collectFlashlightNow,
    resetFlashlightPickup,
    getLightPhase,
    getFlashlightWorldPos,
    tryCollectFlashlightNear,
    raycastFlashlight,
    raycastHideSurface,
    raycastCamoDropSurface,
    raycastMovableProp,
    pickUpMovableProp,
    setCamoPreview,
    placeCarriedCamoProp,
    getUserCamoPropsNear,
    getTargetWorldPosition,
    setHidePreview,
    setMyPlacedArtifact,
    clearMyPlacedArtifacts,
    syncTargetArtifacts,
    syncMessageBottles,
    syncGhostTrails,
    raycastBottle,
    markTargetCollected,
    getTargetCoverBlocker,
    raycastTargetArtifact,
    update,
    renderFrame,
    resize,
    dispose,
  };
}
