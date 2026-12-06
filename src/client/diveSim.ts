import * as THREE from 'three';
import {
  COLLECT_REACH_M,
  HIDE_REACH_M,
  RELICS_PER_DIVE,
  SONAR_REVEAL_SEC,
  SURFACE_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  computeHideCraftScore,
  getArtifactForSeat,
  getPlaneReefSpot,
  validateArtifactPlacement,
  type ArtifactKind,
  type ArtifactPlacement,
  type CamoPropKind,
  type CamoPropPlacement,
  type CamoSurfaceType,
  type CarrierCreatureKind,
  type DailyDiveSpec,
} from '../shared/dailyDive';
import {
  type BuiltOceanWorld,
  type HideSurfaceHit,
  type MovablePropHit,
  type OceanLightPhase,
} from './oceanWorld';
import type { BottleMessage, GhostTrailRecord } from '../shared/api';
import type { OceanAudio } from './oceanAudio';

export type SimMatchPhase = 'roam' | 'hide' | 'seek' | 'completed';

export type SwimInput = {
  moveX: number;
  moveZ: number;
  moveY: number;
  boost: boolean;
  sonarPressed: boolean;
  torchPressed: boolean;
};

export type SonarTargetPip = {
  seatIndex: number;
  kind: ArtifactKind | 'torch';
  emoji: string;
  label: string;
  distanceMeters: number;
  relativeBearingDeg: number;
  verticalDeltaMeters: number;
};

export type CompassLandmarkPip = {
  emoji: string;
  label: string;
  distanceMeters: number;
  relativeBearingDeg: number;
};

export type DiveHudTelemetry = {
  matchPhase: SimMatchPhase;
  diveTimeSec: number;
  depthMeters: number;
  maxDepthMeters: number;
  speedMs: number;
  headingDeg: number;
  compassLandmarks: CompassLandmarkPip[];
  myArtifactKind: ArtifactKind;
  mySeatIndex: number;
  armedHideSeatIndex: number | null;
  targetCount: number;
  foundSeatIndices: number[];
  hiddenSeatIndices: number[];
  sonarCooldownSecRemaining: number;
  sonarPingsUsed: number;
  sonarActive: boolean;
  sonarTargets: SonarTargetPip[];
  hydrophoneNear: boolean;
  hydrophoneKind: 'artifact' | 'torch' | null;
  hydrophoneStrength01: number;
  canHideAtAim: boolean;
  hideBlockedReason: string | null;
  aimCraftScorePreview: number;
  aimCarrierKind: CarrierCreatureKind | null;
  carriedCamoKind: CamoPropKind | null;
  aimedCamoPropKind: CamoPropKind | null;
  canDropCamoAtAim: boolean;
  canCollectAtAim: boolean;
  collectTargetKind: ArtifactKind | null;
  blockedCollectByCover: CamoPropKind | null;
  hasFlashlight: boolean;
  torchOn: boolean;
  lightPhase: OceanLightPhase;
  canCollectFlashlightAtAim: boolean;
  flashlightDistMeters: number | null;
  hasStartedMoving: boolean;
  nearbyBottle: BottleMessage | null;
  aimedBottle: BottleMessage | null;
};

export type PendingHideSubmission = {
  seatIndex: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  surfaceType: CamoSurfaceType;
  carrierIndex?: number;
  carrierKind?: CarrierCreatureKind;
  carrierLocalOffset?: [number, number, number];
  camoProps?: CamoPropPlacement[];
};

export type SimCallbacks = {
  onHidePlaced: (submission: PendingHideSubmission) => void;
  onSonarPinged: (pingsUsed: number) => void;
  onFlashlightFound?: () => void;
  onBottleClicked?: (bottle: BottleMessage) => void;
  onCamoPropPickedUp?: (kind: CamoPropKind) => void;
  onCollectBlockedByCover?: (coverKind: CamoPropKind) => void;
  onCamoPropPlaced?: (ev: {
    kind: CamoPropKind;
    attachedSeatIndex: number | null;
    camoProps: CamoPropPlacement[];
  }) => void;
  onTargetCollected: (event: {
    seatIndex: number;
    kind: ArtifactKind;
    seekElapsedSec: number;
    sonarPingsUsed: number;
    maxDepthMeters: number;
    foundCount: number;
    foundAtPos?: { x: number; y: number; z: number } | null;
  }) => void;
};

export class DiveSimulation {
  private dive: DailyDiveSpec;
  private camera: THREE.PerspectiveCamera;
  private audio: OceanAudio;
  private callbacks: SimCallbacks;
  private world: BuiltOceanWorld;

  private matchPhase: SimMatchPhase = 'roam';
  private seekFirstMode = true;
  private targetCount = RELICS_PER_DIVE;
  private mySeatIndex = 0;
  private myArtifactKind: ArtifactKind = 'flower_pot';
  private armedHideSeatIndex: number | null = null;
  private foundSeatIndices: number[] = [];
  private hiddenSeatIndices: number[] = [];
  private myHiddenPlacements: ArtifactPlacement[] = [];

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private pitch = -0.14;
  private targetYaw = 0;
  private targetPitch = -0.14;
  private yawVel = 0;
  private currentRoll = 0;

  private elapsedTotal = 0;
  private seekTimeSec = 0;
  private hasStartedMoving = false;
  private maxDepthMeters = 0;

  private sonarCooldownSec = 0;
  private sonarRevealSec = 0;
  private sonarPingsUsed = 0;
  private hydrophoneTimerSec = 0;

  private aimNdc = new THREE.Vector2(0, 0);
  private raycasterTmp = new THREE.Raycaster();
  private lastHideHit: HideSurfaceHit | null = null;
  private lastHideYaw = 0;
  private lastHideValid = false;
  private lastHideReason: string | null = null;
  private lastHideCraftPreview = 0;
  private lastCollectHit: { seatIndex: number; kind: ArtifactKind } | null = null;
  private lastBlockedCoverKind: CamoPropKind | null = null;
  private lastAimedBottle: BottleMessage | null = null;
  private lastFlashlightAim = false;
  private carriedCamoKind: CamoPropKind | null = null;
  private carriedCamoScale = 1.12;
  private lastAimedMovableProp: MovablePropHit | null = null;
  private lastCamoDropHit: HideSurfaceHit | null = null;
  private ghostTrailPoints: Array<[number, number, number]> = [];
  private nextGhostSampleSec = 0;

  private forwardVec = new THREE.Vector3();
  private rightVec = new THREE.Vector3();
  private wishDir = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(params: {
    world: BuiltOceanWorld;
    dive: DailyDiveSpec;
    camera: THREE.PerspectiveCamera;
    audio: OceanAudio;
    callbacks: SimCallbacks;
  }) {
    this.dive = params.dive;
    this.camera = params.camera;
    this.audio = params.audio;
    this.callbacks = params.callbacks;

    this.world = params.world;
    this.pos.set(this.dive.spawn.x, this.dive.spawn.y, this.dive.spawn.z);
    this.maxDepthMeters = Math.max(0, -this.pos.y);

    this.yaw = 0;
    const initPitch = (this.camera.aspect || 1.6) < 1.0 ? -0.05 : -0.11;
    this.pitch = initPitch;
    this.targetYaw = 0;
    this.targetPitch = initPitch;
    this.syncCamera(0.016);
    this.audio.startDiveAmbience();
  }

  getDive(): DailyDiveSpec {
    return this.dive;
  }

  getMatchPhase(): SimMatchPhase {
    return this.matchPhase;
  }

  configureSession(params: {
    phase: SimMatchPhase;
    mySeatIndex: number;
    myPlacement: ArtifactPlacement | null;
    myHiddenPlacements?: ReadonlyArray<ArtifactPlacement>;
    hiddenSeatIndices?: ReadonlyArray<number>;
    targetPlacements: ReadonlyArray<ArtifactPlacement>;
    foundSeatIndices: ReadonlyArray<number>;
    totalTargets?: number;
    seekFirstMode?: boolean;
    sonarPingsUsed: number;
    resetPosition?: boolean;
  }): void {
    this.seekFirstMode = params.seekFirstMode ?? true;
    this.targetCount = Math.max(1, params.totalTargets ?? params.targetPlacements.length);
    this.mySeatIndex = params.mySeatIndex;
    this.myArtifactKind = getArtifactForSeat(params.mySeatIndex).id;
    this.foundSeatIndices = [...params.foundSeatIndices];
    this.hiddenSeatIndices = [...(params.hiddenSeatIndices ?? [])];
    this.myHiddenPlacements = [...(params.myHiddenPlacements ?? [])];
    this.sonarPingsUsed = Math.max(0, params.sonarPingsUsed);
    this.matchPhase = params.phase;
    this.armedHideSeatIndex = params.phase === 'hide' ? this.mySeatIndex : null;

    if (params.resetPosition) {
      this.pos.set(this.dive.spawn.x, this.dive.spawn.y, this.dive.spawn.z);
      this.vel.set(0, 0, 0);
      this.yaw = 0;
      const startPitch = (this.camera.aspect || 1.6) < 1.0 ? -0.05 : -0.11;
      this.pitch = startPitch;
      this.targetYaw = 0;
      this.targetPitch = startPitch;
      this.hasStartedMoving = false;
      this.seekTimeSec = 0;
      this.sonarCooldownSec = 0;
      this.sonarRevealSec = 0;
      this.lastFlashlightAim = false;
      this.ghostTrailPoints = [];
      this.nextGhostSampleSec = 1.5;
      this.world.resetFlashlightPickup();
    }

    this.world.clearMyPlacedArtifacts();
    if (this.myHiddenPlacements.length > 0) {
      for (const hp of this.myHiddenPlacements) {
        this.world.setMyPlacedArtifact(hp, true);
      }
    } else if (params.myPlacement) {
      this.world.setMyPlacedArtifact(params.myPlacement, false);
    }

    if (params.phase === 'hide') {
      // Clear collected targets visually so Step 2 (Re-Hide) is crystal clean
      this.world.syncTargetArtifacts([], []);
    } else {
      this.world.setHidePreview(null, null, null, 0, false);
      this.world.syncTargetArtifacts(params.targetPlacements, params.foundSeatIndices);
    }
    this.carriedCamoKind = null;
    this.carriedCamoScale = 1.12;
    this.lastAimedMovableProp = null;
    this.lastCamoDropHit = null;
    this.world.setCamoPreview(null, null, null, 0, false);
  }

  setActiveHideSeat(seatIndex: number): void {
    const safe = Math.max(0, Math.min(3, Math.round(seatIndex)));
    if (this.carriedCamoKind !== null) {
      this.dropCarriedCamoProp();
    }
    this.mySeatIndex = safe;
    this.myArtifactKind = getArtifactForSeat(safe).id;
    if (this.matchPhase === 'hide' || this.armedHideSeatIndex !== null) {
      this.armedHideSeatIndex = safe;
    }
  }

  /**
   * Arms a found relic for live placement right in the middle of seeking (or toggles off to resume seeking).
   * If currently holding a Stone/Coral/Kelp cover prop, sets it down cleanly on the reef right beside you
   * (never destroying it!) and switches smoothly to placing the clicked found relic!
   */
  toggleArmHideSeat(seatIndex: number): number | null {
    const safe = Math.max(0, Math.min(3, Math.round(seatIndex)));
    if (this.matchPhase === 'completed') return null;
    if (this.matchPhase === 'seek') {
      // Clicking an unfound relic does NOT drop your carried stone/coral/kelp!
      if (!this.foundSeatIndices.includes(safe)) return null;
      const wasCarryingCover = this.carriedCamoKind !== null;
      if (wasCarryingCover) {
        this.dropCarriedCamoProp();
      }
      if (!wasCarryingCover && this.armedHideSeatIndex === safe) {
        this.armedHideSeatIndex = null;
        this.world.setHidePreview(null, null, null, 0, false);
        return null;
      }
      this.armedHideSeatIndex = safe;
      this.mySeatIndex = safe;
      this.myArtifactKind = getArtifactForSeat(safe).id;
      return safe;
    }
    if (this.matchPhase === 'hide') {
      if (this.carriedCamoKind !== null) {
        this.dropCarriedCamoProp();
      }
      this.mySeatIndex = safe;
      this.myArtifactKind = getArtifactForSeat(safe).id;
      this.armedHideSeatIndex = safe;
      return safe;
    }
    return null;
  }

  disarmHideMode(): void {
    if (this.matchPhase === 'seek') {
      this.armedHideSeatIndex = null;
      this.world.setHidePreview(null, null, null, 0, false);
    }
  }

  getArmedHideSeat(): number | null {
    return this.armedHideSeatIndex;
  }

  getCarriedCamoKind(): CamoPropKind | null {
    return this.carriedCamoKind;
  }

  /**
   * Cleanly sets any carried Stone/Coral/Kelp down onto the seabed right near the diver
   * (instead of deleting it!) so switching to a relic or pressing Drop never loses the prop.
   */
  dropCarriedCamoProp(): CamoPropKind | null {
    if (this.carriedCamoKind === null) return null;
    const droppedKind = this.carriedCamoKind;
    const dropScale = this.carriedCamoScale;
    let dropPoint: THREE.Vector3;
    let dropNormal: THREE.Vector3;

    if (this.lastCamoDropHit && this.lastCamoDropHit.surfaceClear) {
      dropPoint = this.lastCamoDropHit.point.clone();
      dropNormal = this.lastCamoDropHit.normal.clone();
    } else {
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const downHit = this.world.raycastCamoDropSurface(
        this.pos,
        new THREE.Vector3(fwdX * 0.28, -0.96, fwdZ * 0.28).normalize(),
        14
      );
      if (downHit && downHit.surfaceClear) {
        dropPoint = downHit.point.clone();
        dropNormal = downHit.normal.clone();
      } else {
        const px = this.pos.x + fwdX * 3.0;
        const pz = this.pos.z + fwdZ * 3.0;
        const py = Math.min(SURFACE_Y - 2.2, this.world.sampleFloorY(px, pz) + 0.04);
        dropPoint = new THREE.Vector3(px, py, pz);
        dropNormal = new THREE.Vector3(0, 1, 0);
      }
    }

    const placedProp = this.world.placeCarriedCamoProp(
      droppedKind,
      dropPoint,
      dropNormal,
      this.yaw + Math.PI,
      dropScale
    );
    this.carriedCamoKind = null;
    this.carriedCamoScale = 1.12;
    this.lastCamoDropHit = null;
    this.world.setCamoPreview(null, null, null, 0, false);
    this.attachPlacedCamoToNearestRelic(droppedKind, placedProp);
    return droppedKind;
  }

  private attachPlacedCamoToNearestRelic(
    placedKind: CamoPropKind,
    placedProp: CamoPropPlacement
  ): void {
    let nearestSeat: number | null = null;
    let nearestDistSq = 6.8 * 6.8;
    let nearestPlacement: ArtifactPlacement | null = null;
    for (const hp of this.myHiddenPlacements) {
      if (typeof hp.carrierIndex === 'number') continue;
      const dx = placedProp.x - hp.x;
      const dy = placedProp.y - hp.y;
      const dz = placedProp.z - hp.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= nearestDistSq) {
        nearestDistSq = dSq;
        nearestSeat = hp.seatIndex;
        nearestPlacement = hp;
      }
    }

    if (nearestSeat !== null && nearestPlacement) {
      const nearbyCamo = this.world.getUserCamoPropsNear(
        nearestPlacement.x,
        nearestPlacement.y,
        nearestPlacement.z,
        7.0
      );
      nearestPlacement.camoProps = nearbyCamo;
      nearestPlacement.craftScore = computeHideCraftScore(nearestPlacement, this.dive);
      this.callbacks.onCamoPropPlaced?.({
        kind: placedKind,
        attachedSeatIndex: nearestSeat,
        camoProps: nearbyCamo,
      });
    } else {
      this.callbacks.onCamoPropPlaced?.({
        kind: placedKind,
        attachedSeatIndex: null,
        camoProps: [],
      });
    }
  }

  /**
   * Dedicated Stone / Coral / Kelp camouflage interact (G key or HUD grab/drop button):
   * works in BOTH Seek and Hide phases so players can pluck cover props even right after placing a relic!
   */
  tryCamoInteract(ndcX = 0, ndcY = 0): boolean {
    if (this.matchPhase === 'completed') return false;
    if (this.carriedCamoKind !== null) {
      return this.commitCarriedCamoDrop(ndcX, ndcY);
    }
    const ray = this.computeRayFromNdc(ndcX, ndcY);
    const hit =
      this.world.raycastMovableProp(ray.origin, ray.dir, 14.0) ??
      this.lastAimedMovableProp;
    if (!hit) return false;
    const picked = this.world.pickUpMovableProp(hit.id);
    if (!picked) return false;
    this.carriedCamoKind = picked.kind;
    this.carriedCamoScale = picked.scale;
    this.lastAimedMovableProp = null;
    this.world.setHidePreview(null, null, null, 0, false);
    this.audio.playHidePlaced();
    this.callbacks.onCamoPropPickedUp?.(picked.kind);
    return true;
  }

  private commitCarriedCamoDrop(ndcX: number, ndcY: number): boolean {
    if (this.carriedCamoKind === null) return false;
    let hit = this.lastCamoDropHit && this.lastCamoDropHit.surfaceClear ? this.lastCamoDropHit : null;
    if (!hit) {
      const ray = this.computeRayFromNdc(ndcX, ndcY);
      const fresh = this.world.raycastCamoDropSurface(ray.origin, ray.dir, HIDE_REACH_M);
      if (fresh && fresh.surfaceClear) hit = fresh;
    }
    if (!hit) return false;

    const placedKind = this.carriedCamoKind;
    const placedProp = this.world.placeCarriedCamoProp(
      placedKind,
      hit.point,
      hit.normal,
      this.yaw + Math.PI,
      this.carriedCamoScale
    );
    this.carriedCamoKind = null;
    this.carriedCamoScale = 1.12;
    this.lastCamoDropHit = null;
    this.world.setCamoPreview(null, null, null, 0, false);
    this.audio.playHidePlaced();
    this.attachPlacedCamoToNearestRelic(placedKind, placedProp);
    return true;
  }

  markMatchCompleted(): void {
    this.matchPhase = 'completed';
    this.armedHideSeatIndex = null;
    this.carriedCamoKind = null;
    this.world.setHidePreview(null, null, null, 0, false);
    this.world.setCamoPreview(null, null, null, 0, false);
  }

  syncMessageBottles(bottles: ReadonlyArray<BottleMessage>): void {
    this.world.syncMessageBottles(bottles);
  }

  syncGhostTrails(trails: ReadonlyArray<GhostTrailRecord>): void {
    this.world.syncGhostTrails(trails);
  }

  getGhostTrailPoints(): Array<[number, number, number]> {
    return this.ghostTrailPoints.slice(0, 16);
  }

  getSeekElapsedSec(): number {
    return Math.max(1, Number(this.seekTimeSec.toFixed(1)));
  }

  getDiverPosition(): { x: number; y: number; z: number } {
    return {
      x: Number(this.pos.x.toFixed(2)),
      y: Number(this.pos.y.toFixed(2)),
      z: Number(this.pos.z.toFixed(2)),
    };
  }

  syncIncomingTargets(
    targetPlacements: ReadonlyArray<ArtifactPlacement>,
    foundSeatIndices: ReadonlyArray<number>
  ): void {
    if (this.matchPhase !== 'seek') return;
    this.foundSeatIndices = [...foundSeatIndices];
    this.world.syncTargetArtifacts(targetPlacements, foundSeatIndices);
  }

  setPointerAimNdc(ndcX: number, ndcY: number): void {
    this.aimNdc.set(
      Math.max(-1, Math.min(1, ndcX)),
      Math.max(-1, Math.min(1, ndcY))
    );
  }

  render(): void {
    this.world.renderFrame(this.camera);
  }

  resize(width: number, height: number): void {
    this.world.resize(width, height);
    this.camera.fov = this.getAdaptiveBaseFov();
    this.camera.updateProjectionMatrix();
  }

  private getAdaptiveBaseFov(): number {
    const aspect = Math.max(0.42, this.camera.aspect || 1.6);
    if (aspect >= 1.1) return 72;
    const t = Math.max(0, Math.min(1, (1.1 - aspect) / 0.68));
    return Math.round(72 + t * 22);
  }

  applyLookDelta(dxPixels: number, dyPixels: number, sensitivity = 0.0026): void {
    if (this.matchPhase === 'completed') return;
    this.targetYaw -= dxPixels * sensitivity;
    this.targetPitch -= dyPixels * sensitivity;
    const maxPitch = Math.PI * 0.45;
    this.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, this.targetPitch));
  }

  private computeRayFromNdc(ndcX: number, ndcY: number): {
    origin: THREE.Vector3;
    dir: THREE.Vector3;
  } {
    this.raycasterTmp.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    return {
      origin: this.raycasterTmp.ray.origin.clone(),
      dir: this.raycasterTmp.ray.direction.clone().normalize(),
    };
  }

  private findClosestFrontTarget(maxDist = 7.5): {
    seatIndex: number;
    kind: ArtifactKind;
    distance: number;
  } | null {
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let bestDist = maxDist;
    let best: { seatIndex: number; kind: ArtifactKind; distance: number } | null = null;
    for (const tv of this.world.targets) {
      if (tv.collected || !tv.group.visible) continue;
      if (this.foundSeatIndices.includes(tv.seatIndex)) continue;
      // If a movable boulder/coral hides this relic, seekers MUST pull that stone aside first!
      if (this.world.getTargetCoverBlocker(this.camera.position, tv.seatIndex) !== null) continue;
      const toObj = tv.group.position.clone().sub(this.pos);
      const dist = toObj.length();
      if (dist <= bestDist && toObj.normalize().dot(camFwd) > 0.2) {
        bestDist = dist;
        best = { seatIndex: tv.seatIndex, kind: tv.kind, distance: dist };
      }
    }
    return best;
  }

  private findBlockedFrontTargetCover(maxDist = 8.5): CamoPropKind | null {
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let bestDist = maxDist;
    let blockerKind: CamoPropKind | null = null;
    for (const tv of this.world.targets) {
      if (tv.collected || !tv.group.visible) continue;
      if (this.foundSeatIndices.includes(tv.seatIndex)) continue;
      const toObj = tv.group.position.clone().sub(this.pos);
      const dist = toObj.length();
      if (dist <= bestDist && toObj.normalize().dot(camFwd) > 0.45) {
        const blocker = this.world.getTargetCoverBlocker(this.camera.position, tv.seatIndex);
        if (blocker) {
          bestDist = dist;
          blockerKind = blocker;
        }
      }
    }
    return blockerKind;
  }

  /**
   * Handles left-click / tap / HUD action button:
   * - In HIDE phase: places the player's artifact at the aimed surface point.
   * - In SEEK phase: collects the aimed opposing artifact if within visual reach (<= 14m).
   */
  tryPrimaryAction(ndcX = this.aimNdc.x, ndcY = this.aimNdc.y): boolean {
    if (!this.world.hasFlashlight() && this.matchPhase !== 'completed') {
      const fRay = this.computeRayFromNdc(ndcX, ndcY);
      const aimedTorch =
        this.world.raycastFlashlight(fRay.origin, fRay.dir, COLLECT_REACH_M) ||
        this.lastFlashlightAim;
      if (aimedTorch && this.world.collectFlashlight()) {
        this.lastFlashlightAim = false;
        this.audio.playHidePlaced();
        this.callbacks.onFlashlightFound?.();
        return true;
      }
    }

    // Direct tap/click on a floating '?' Found-Spot Bottle opens its note popup even right after transitioning to Hide!
    if (this.matchPhase !== 'completed') {
      const bRay = this.computeRayFromNdc(ndcX, ndcY);
      const qBottle = this.world.raycastBottle(bRay.origin, bRay.dir, COLLECT_REACH_M);
      if (qBottle && qBottle.needsMessage) {
        this.callbacks.onBottleClicked?.(qBottle);
        return true;
      }
    }

    // If carrying a pulled Stone / Coral / Kelp camouflage prop, tapping drops it cleanly!
    if (this.carriedCamoKind !== null) {
      return this.commitCarriedCamoDrop(ndcX, ndcY);
    }

    const isPlacingNow =
      this.matchPhase === 'hide' ||
      (this.matchPhase === 'seek' && this.armedHideSeatIndex !== null);

    if (isPlacingNow) {
      // Place at the EXACT 1:1 surface point, normal & yaw of the blue preview hologram — or onto a moving Manta/Dolphin!
      let hit = this.lastHideValid && this.lastHideHit ? this.lastHideHit : null;
      let placeYaw = this.lastHideValid && this.lastHideHit ? this.lastHideYaw : this.yaw + Math.PI;
      if (!hit) {
        const ray = this.computeRayFromNdc(ndcX, ndcY);
        const fresh = this.world.raycastHideSurface(ray.origin, ray.dir, HIDE_REACH_M);
        if (fresh && fresh.surfaceClear) {
          hit = fresh;
          placeYaw = this.yaw + Math.PI;
        }
      }
      if (!hit || !hit.surfaceClear) return false;

      const check = validateArtifactPlacement(
        {
          x: hit.point.x,
          y: hit.point.y,
          z: hit.point.z,
          ...(typeof hit.carrierIndex === 'number' ? { carrierIndex: hit.carrierIndex } : {}),
        },
        this.dive,
        this.myHiddenPlacements,
        this.mySeatIndex
      );
      if (!check.valid) return false;

      const yaw = Number(placeYaw.toFixed(2));
      const placedSeat = this.mySeatIndex;
      const placedKind = this.myArtifactKind;
      const nearbyCamo =
        typeof hit.carrierIndex === 'number'
          ? []
          : this.world.getUserCamoPropsNear(hit.point.x, hit.point.y, hit.point.z, 7.0);
      const submission: PendingHideSubmission = {
        seatIndex: placedSeat,
        x: Number(hit.point.x.toFixed(2)),
        y: Number(hit.point.y.toFixed(2)),
        z: Number(hit.point.z.toFixed(2)),
        nx: Number(hit.normal.x.toFixed(3)),
        ny: Number(hit.normal.y.toFixed(3)),
        nz: Number(hit.normal.z.toFixed(3)),
        yaw,
        surfaceType: hit.surfaceType,
        ...(typeof hit.carrierIndex === 'number' ? { carrierIndex: hit.carrierIndex } : {}),
        ...(hit.carrierKind ? { carrierKind: hit.carrierKind } : {}),
        ...(hit.carrierLocalOffset ? { carrierLocalOffset: hit.carrierLocalOffset } : {}),
        ...(nearbyCamo.length > 0 ? { camoProps: nearbyCamo } : {}),
      };

      const previewPlacement: ArtifactPlacement = {
        seatIndex: placedSeat,
        kind: placedKind,
        x: submission.x,
        y: submission.y,
        z: submission.z,
        nx: submission.nx,
        ny: submission.ny,
        nz: submission.nz,
        yaw: submission.yaw,
        surfaceType: submission.surfaceType,
        craftScore: computeHideCraftScore(
          {
            x: submission.x,
            y: submission.y,
            z: submission.z,
            ny: submission.ny,
            surfaceType: submission.surfaceType,
            ...(typeof submission.carrierIndex === 'number'
              ? { carrierIndex: submission.carrierIndex }
              : {}),
            ...(nearbyCamo.length > 0 ? { camoProps: nearbyCamo } : {}),
          },
          this.dive
        ),
        zoneHint: '',
        ...(typeof submission.carrierIndex === 'number'
          ? { carrierIndex: submission.carrierIndex }
          : {}),
        ...(submission.carrierKind ? { carrierKind: submission.carrierKind } : {}),
        ...(submission.carrierLocalOffset
          ? { carrierLocalOffset: submission.carrierLocalOffset }
          : {}),
        ...(nearbyCamo.length > 0 ? { camoProps: nearbyCamo } : {}),
      };

      this.world.setHidePreview(null, null, null, 0, false);
      this.world.setMyPlacedArtifact(previewPlacement, this.seekFirstMode);
      this.world.spawnPickupSpark(hit.point, 0x5eead4, 24);
      this.audio.playHidePlaced();

      if (this.seekFirstMode) {
        if (!this.hiddenSeatIndices.includes(placedSeat)) {
          this.hiddenSeatIndices.push(placedSeat);
        }
        this.myHiddenPlacements = [
          ...this.myHiddenPlacements.filter((p) => p.seatIndex !== placedSeat),
          previewPlacement,
        ];
        if (this.matchPhase === 'seek') {
          // Placed mid-dive while still finding remaining relics -> disarm cleanly so seeking resumes!
          this.armedHideSeatIndex = null;
        } else if (this.hiddenSeatIndices.length >= this.targetCount) {
          this.matchPhase = 'completed';
          this.armedHideSeatIndex = null;
          this.audio.playSurfaceSuccess();
        } else {
          // Advance hand to the next unhidden relic so diver can hide more or tap FINISH!
          const nextSeat = Array.from({ length: this.targetCount }, (_, i) => i).find(
            (i) => !this.hiddenSeatIndices.includes(i)
          );
          if (nextSeat !== undefined) {
            this.mySeatIndex = nextSeat;
            this.myArtifactKind = getArtifactForSeat(nextSeat).id;
            this.armedHideSeatIndex = nextSeat;
          }
        }
      } else {
        this.matchPhase = 'seek';
        this.armedHideSeatIndex = null;
        this.seekTimeSec = 0;
        this.sonarCooldownSec = 0;
        this.sonarRevealSec = 0;
      }
      this.callbacks.onHidePlaced(submission);
      return true;
    }

    if (this.matchPhase === 'seek') {
      const ray = this.computeRayFromNdc(ndcX, ndcY);
      let hit = this.world.raycastTargetArtifact(ray.origin, ray.dir, COLLECT_REACH_M);
      if (!hit && (Math.abs(ndcX) > 0.01 || Math.abs(ndcY) > 0.01)) {
        const centerRay = this.computeRayFromNdc(0, 0);
        hit = this.world.raycastTargetArtifact(centerRay.origin, centerRay.dir, COLLECT_REACH_M);
      }
      if (!hit) {
        hit = this.findClosestFrontTarget(7.5);
      }
      if (!hit) {
        // Check if player tapped/clicked a floating '?' or reveal bottle right in the water!
        let bottleHit = this.world.raycastBottle(ray.origin, ray.dir, COLLECT_REACH_M);
        if (!bottleHit && (Math.abs(ndcX) > 0.01 || Math.abs(ndcY) > 0.01)) {
          const centerRay = this.computeRayFromNdc(0, 0);
          bottleHit = this.world.raycastBottle(centerRay.origin, centerRay.dir, COLLECT_REACH_M);
        }
        if (bottleHit) {
          this.callbacks.onBottleClicked?.(bottleHit);
          return true;
        }
        // Check if player tapped/clicked a movable Boulder, Coral, or Vertical Kelp to pull it aside or carry it!
        let propHit = this.world.raycastMovableProp(ray.origin, ray.dir, 14.0);
        if (!propHit && (Math.abs(ndcX) > 0.01 || Math.abs(ndcY) > 0.01)) {
          const centerRay = this.computeRayFromNdc(0, 0);
          propHit = this.world.raycastMovableProp(centerRay.origin, centerRay.dir, 14.0);
        }
        if (propHit) {
          const picked = this.world.pickUpMovableProp(propHit.id);
          if (picked) {
            this.carriedCamoKind = picked.kind;
            this.carriedCamoScale = picked.scale;
            this.lastAimedMovableProp = null;
            this.audio.playHidePlaced();
            this.callbacks.onCamoPropPickedUp?.(picked.kind);
            return true;
          }
        }
        const blockedBy = this.findBlockedFrontTargetCover(8.5);
        if (blockedBy) {
          this.callbacks.onCollectBlockedByCover?.(blockedBy);
          return false;
        }
        return false;
      }
      if (this.foundSeatIndices.includes(hit.seatIndex)) return false;

      const foundAtPos = this.world.getTargetWorldPosition(hit.seatIndex);
      this.foundSeatIndices.push(hit.seatIndex);
      this.world.markTargetCollected(hit.seatIndex);

      const targetVisual = this.world.targets.find((t) => t.seatIndex === hit.seatIndex);
      if (targetVisual) {
        this.world.spawnPickupSpark(targetVisual.group.position, 0x38bdf8, 36);
      }

      if (this.foundSeatIndices.length >= this.targetCount) {
        if (this.seekFirstMode) {
          if (this.hiddenSeatIndices.length >= this.targetCount) {
            this.matchPhase = 'completed';
            this.armedHideSeatIndex = null;
          } else {
            // Both relics found! Enter 'hide' phase & arm first unhidden relic (forces hiding if none hidden yet!)
            this.matchPhase = 'hide';
            const firstUnhidden =
              Array.from({ length: this.targetCount }, (_, i) => i).find(
                (i) => !this.hiddenSeatIndices.includes(i)
              ) ?? 0;
            this.mySeatIndex = firstUnhidden;
            this.myArtifactKind = getArtifactForSeat(firstUnhidden).id;
            this.armedHideSeatIndex = firstUnhidden;
            this.world.syncTargetArtifacts([], []);
          }
          this.audio.playSurfaceSuccess();
        } else {
          this.matchPhase = 'completed';
          this.armedHideSeatIndex = null;
          this.audio.playSurfaceSuccess();
        }
      } else {
        this.audio.playArtifactFound();
      }

      this.callbacks.onTargetCollected({
        seatIndex: hit.seatIndex,
        kind: hit.kind,
        seekElapsedSec: Math.max(1, Number(this.seekTimeSec.toFixed(1))),
        sonarPingsUsed: this.sonarPingsUsed,
        maxDepthMeters: Number(this.maxDepthMeters.toFixed(1)),
        foundCount: this.foundSeatIndices.length,
        foundAtPos,
      });
      return true;
    }

    return false;
  }

  private syncCamera(dt: number, targetRoll = 0, targetFov = this.getAdaptiveBaseFov()): void {
    const lookAlpha = 1 - Math.exp(-26 * dt);
    const prevYaw = this.yaw;
    this.yaw += (this.targetYaw - this.yaw) * lookAlpha;
    this.pitch += (this.targetPitch - this.pitch) * lookAlpha;
    this.yawVel = (this.yaw - prevYaw) / Math.max(0.001, dt);

    const rollAlpha = 1 - Math.exp(-9 * dt);
    const dynamicRoll = targetRoll + Math.max(-0.04, Math.min(0.04, -this.yawVel * 0.015));
    this.currentRoll += (dynamicRoll - this.currentRoll) * rollAlpha;

    this.euler.set(this.pitch, this.yaw, this.currentRoll, 'YXZ');
    this.camera.position.copy(this.pos);
    this.camera.quaternion.setFromEuler(this.euler);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private triggerSonar(): void {
    const canPingTorchInHide = this.matchPhase === 'hide' && !this.world.hasFlashlight();
    if (this.matchPhase !== 'seek' && !canPingTorchInHide) return;
    if (this.sonarCooldownSec > 0) return;

    this.sonarRevealSec = SONAR_REVEAL_SEC;
    this.world.triggerSonarVisual(this.pos);

    let nearestDist: number | null = null;
    if (this.matchPhase === 'seek') {
      for (const tv of this.world.targets) {
        if (tv.collected) continue;
        const d = this.pos.distanceTo(tv.group.position);
        if (nearestDist === null || d < nearestDist) nearestDist = d;
      }
      this.sonarCooldownSec = this.dive.modifier.sonarCooldownSec;
      this.sonarPingsUsed += 1;
      this.callbacks.onSonarPinged(this.sonarPingsUsed);
    } else {
      this.sonarCooldownSec = 20;
    }

    if (!this.world.hasFlashlight()) {
      const fp = this.world.getFlashlightWorldPos();
      const td = Math.hypot(fp.x - this.pos.x, fp.y - this.pos.y, fp.z - this.pos.z);
      if (nearestDist === null || td < nearestDist) nearestDist = td;
    }

    this.audio.playSonarPing(nearestDist);
  }

  step(rawDt: number, input: SwimInput, useCenterReticle: boolean): DiveHudTelemetry {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsedTotal += dt;

    if (this.matchPhase !== 'completed') {
      const moving =
        Math.abs(input.moveX) > 0.05 ||
        Math.abs(input.moveZ) > 0.05 ||
        Math.abs(input.moveY) > 0.05;

      if (moving && !this.hasStartedMoving) {
        this.hasStartedMoving = true;
      }

      if (input.torchPressed && this.world.hasFlashlight()) {
        this.world.setTorchEnabled(!this.world.isTorchOn());
      }

      if (this.matchPhase === 'seek' || this.matchPhase === 'hide') {
        if (this.matchPhase === 'seek') {
          this.seekTimeSec += dt;
          if (this.seekTimeSec >= this.nextGhostSampleSec && this.ghostTrailPoints.length < 14) {
            this.nextGhostSampleSec = this.seekTimeSec + 4.2;
            this.ghostTrailPoints.push([
              Number(this.pos.x.toFixed(1)),
              Number(this.pos.y.toFixed(1)),
              Number(this.pos.z.toFixed(1)),
            ]);
          }
        }
        if (this.sonarCooldownSec > 0) {
          this.sonarCooldownSec = Math.max(0, this.sonarCooldownSec - dt);
        }
        if (this.sonarRevealSec > 0) {
          this.sonarRevealSec = Math.max(0, this.sonarRevealSec - dt);
        }
        if (input.sonarPressed) {
          this.triggerSonar();
        }
      }

      this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.forwardVec.set(0, 0, -1).applyEuler(this.euler).normalize();
      this.rightVec.set(1, 0, 0).applyEuler(this.euler).normalize();

      this.wishDir.set(0, 0, 0);
      this.wishDir.addScaledVector(this.forwardVec, input.moveZ);
      this.wishDir.addScaledVector(this.rightVec, input.moveX);
      this.wishDir.y += input.moveY;
      if (this.wishDir.lengthSq() > 1) {
        this.wishDir.normalize();
      }

      const maxSpeed = input.boost ? this.dive.modifier.boostSpeedMs : 15.0;
      const accel = input.boost ? 58.0 : 38.0;
      this.vel.addScaledVector(this.wishDir, accel * dt);

      const drag = Math.exp(-2.8 * dt);
      this.vel.multiplyScalar(drag);
      if (this.vel.length() > maxSpeed) {
        this.vel.setLength(maxSpeed);
      }

      this.pos.addScaledVector(this.vel, dt);

      const padX = WORLD_HALF_X - 14;
      const padZ = WORLD_HALF_Z - 14;
      this.pos.x = Math.max(-padX, Math.min(padX, this.pos.x));
      this.pos.z = Math.max(-padZ, Math.min(padZ, this.pos.z));

      this.world.collideDiver(this.pos, this.vel, this.elapsedTotal);
      if (this.pos.y > SURFACE_Y - 0.65) {
        this.pos.y = SURFACE_Y - 0.65;
        if (this.vel.y > 0) this.vel.y = 0;
      }

      const depthMeters = Math.max(0, -this.pos.y);
      if (depthMeters > this.maxDepthMeters) {
        this.maxDepthMeters = depthMeters;
      }

      const rollTarget = -input.moveX * 0.045;
      const fovTarget = this.getAdaptiveBaseFov() + (input.boost && moving ? 6 : 0);
      this.syncCamera(dt, rollTarget, fovTarget);

      this.audio.update({
        depthMeters,
        speed: this.vel.length(),
        boosting: input.boost && moving,
      });
    } else {
      this.syncCamera(dt, 0, this.getAdaptiveBaseFov());
    }

    this.world.update(dt, this.elapsedTotal, this.pos, this.camera);

    const aimX = useCenterReticle ? 0 : this.aimNdc.x;
    const aimY = useCenterReticle ? 0 : this.aimNdc.y;

    if (!this.world.hasFlashlight() && this.matchPhase !== 'completed') {
      if (this.world.tryCollectFlashlightNear(this.pos, 5.2)) {
        this.audio.playHidePlaced();
        this.callbacks.onFlashlightFound?.();
      }
    }

    this.lastFlashlightAim = false;
    if (!this.world.hasFlashlight() && this.matchPhase !== 'completed') {
      const fRay = this.computeRayFromNdc(aimX, aimY);
      this.lastFlashlightAim = this.world.raycastFlashlight(
        fRay.origin,
        fRay.dir,
        COLLECT_REACH_M
      );
    }

    // Real-time 1:1 placement preview (Relic OR carried Stone/Coral/Kelp camouflage prop!)
    this.lastHideHit = null;
    this.lastHideValid = false;
    this.lastHideReason = null;
    this.lastHideCraftPreview = 0;
    this.lastCamoDropHit = null;
    this.lastAimedMovableProp = null;

    const isPlacingNow =
      this.carriedCamoKind === null &&
      (this.matchPhase === 'hide' ||
        (this.matchPhase === 'seek' && this.armedHideSeatIndex !== null));

    if (this.carriedCamoKind !== null) {
      this.world.setHidePreview(null, null, null, 0, false);
      const cRay = this.computeRayFromNdc(aimX, aimY);
      const cHit = this.world.raycastCamoDropSurface(cRay.origin, cRay.dir, HIDE_REACH_M);
      if (cHit && cHit.surfaceClear) {
        this.lastCamoDropHit = cHit;
        this.world.setCamoPreview(
          this.carriedCamoKind,
          cHit.point,
          cHit.normal,
          this.yaw + Math.PI,
          true,
          this.carriedCamoScale
        );
      } else {
        this.world.setCamoPreview(null, null, null, 0, false);
      }
    } else if (isPlacingNow) {
      this.world.setCamoPreview(null, null, null, 0, false);
      const ray = this.computeRayFromNdc(aimX, aimY);
      const hit = this.world.raycastHideSurface(ray.origin, ray.dir, HIDE_REACH_M);
      if (hit) {
        const check = hit.surfaceClear
          ? validateArtifactPlacement(
              {
                x: hit.point.x,
                y: hit.point.y,
                z: hit.point.z,
                ...(typeof hit.carrierIndex === 'number' ? { carrierIndex: hit.carrierIndex } : {}),
              },
              this.dive,
              this.myHiddenPlacements,
              this.mySeatIndex
            )
          : { valid: false, reason: 'Too tight inside stone seam — aim at an open rock, sand, coral, wreck, or swimming Manta/Dolphin' };
        this.lastHideHit = hit;
        this.lastHideYaw = this.yaw + Math.PI;
        this.lastHideValid = check.valid;
        this.lastHideReason = check.reason ?? null;
        if (check.valid) {
          this.lastHideCraftPreview = computeHideCraftScore(
            {
              x: hit.point.x,
              y: hit.point.y,
              z: hit.point.z,
              ny: hit.normal.y,
              surfaceType: hit.surfaceType,
              ...(typeof hit.carrierIndex === 'number' ? { carrierIndex: hit.carrierIndex } : {}),
            },
            this.dive
          );
        }
        this.world.setHidePreview(
          this.myArtifactKind,
          hit.point,
          hit.normal,
          this.lastHideYaw,
          check.valid,
          typeof hit.carrierIndex === 'number'
        );
      } else {
        this.lastHideReason = 'Aim at rock, coral, wreck — or tuck it under a gliding Manta Ray / Dolphin!';
        this.world.setHidePreview(null, null, null, 0, false);
      }
      // Also detect nearby movable Boulder/Coral/Vertical Kelp so players can press [G] / tap GRAB COVER right after hiding!
      this.lastAimedMovableProp = this.world.raycastMovableProp(ray.origin, ray.dir, 14.0);
    } else {
      this.world.setHidePreview(null, null, null, 0, false);
      this.world.setCamoPreview(null, null, null, 0, false);
    }

    // Sonar + Hydrophone acoustic clues for uncollected Artifacts (seek) & hidden Dive Torch (hide/seek)
    const sonarTargets: SonarTargetPip[] = [];
    let hydrophoneNear = false;
    let hydrophoneKind: 'artifact' | 'torch' | null = null;
    let hydrophoneStrength01 = 0;
    this.lastCollectHit = null;

    if (this.matchPhase === 'seek' || (this.matchPhase === 'hide' && !this.world.hasFlashlight())) {
      let nearestArtifactDist = Infinity;
      let nearestTorchDist = Infinity;

      if (this.matchPhase === 'seek') {
        for (const tv of this.world.targets) {
          if (tv.collected) continue;
          const p = tv.group.position;
          const dx = p.x - this.pos.x;
          const dy = p.y - this.pos.y;
          const dz = p.z - this.pos.z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dist < nearestArtifactDist) nearestArtifactDist = dist;

          if (this.sonarRevealSec > 0) {
            const entry = getArtifactForSeat(tv.seatIndex);
            const targetYaw = Math.atan2(-dx, -dz);
            let rel = ((targetYaw - this.yaw) * 180) / Math.PI;
            while (rel > 180) rel -= 360;
            while (rel < -180) rel += 360;
            sonarTargets.push({
              seatIndex: tv.seatIndex,
              kind: tv.kind,
              emoji: entry.emoji,
              label: entry.shortName,
              distanceMeters: Math.round(dist),
              relativeBearingDeg: Number((-rel).toFixed(1)),
              verticalDeltaMeters: Math.round(dy),
            });
          }
        }
      }

      if (!this.world.hasFlashlight()) {
        const fp = this.world.getFlashlightWorldPos();
        const dx = fp.x - this.pos.x;
        const dy = fp.y - this.pos.y;
        const dz = fp.z - this.pos.z;
        nearestTorchDist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (this.sonarRevealSec > 0) {
          const targetYaw = Math.atan2(-dx, -dz);
          let rel = ((targetYaw - this.yaw) * 180) / Math.PI;
          while (rel > 180) rel -= 360;
          while (rel < -180) rel += 360;
          sonarTargets.push({
            seatIndex: -1,
            kind: 'torch',
            emoji: '🔦',
            label: 'Torch',
            distanceMeters: Math.round(nearestTorchDist),
            relativeBearingDeg: Number((-rel).toFixed(1)),
            verticalDeltaMeters: Math.round(dy),
          });
        }
      }

      sonarTargets.sort((a, b) => a.distanceMeters - b.distanceMeters);

      const hydroRange = this.dive.modifier.hydrophoneRangeM;
      const nearestDist = Math.min(nearestArtifactDist, nearestTorchDist);
      if (nearestDist <= hydroRange) {
        hydrophoneNear = true;
        hydrophoneKind = nearestTorchDist <= nearestArtifactDist ? 'torch' : 'artifact';
        hydrophoneStrength01 = Math.max(0.05, Math.min(1, 1 - nearestDist / hydroRange));
        this.hydrophoneTimerSec -= dt;
        if (this.hydrophoneTimerSec <= 0) {
          this.audio.playHydrophoneClick(hydrophoneStrength01);
          this.hydrophoneTimerSec = Math.max(0.42, 2.15 - hydrophoneStrength01 * 1.72);
        }
      } else {
        this.hydrophoneTimerSec = 0;
      }

      this.lastAimedBottle = null;
      this.lastBlockedCoverKind = null;
      if (this.matchPhase === 'seek' && !isPlacingNow) {
        // Close-range reticle Collect raycast check (<= 18m) + immediate nearby grab prompt
        const ray = this.computeRayFromNdc(aimX, aimY);
        const cHit =
          this.world.raycastTargetArtifact(ray.origin, ray.dir, COLLECT_REACH_M) ??
          this.findClosestFrontTarget(6.5);
        if (cHit && !this.foundSeatIndices.includes(cHit.seatIndex)) {
          this.lastCollectHit = { seatIndex: cHit.seatIndex, kind: cHit.kind };
        } else {
          this.lastAimedBottle = this.world.raycastBottle(ray.origin, ray.dir, COLLECT_REACH_M);
          if (!this.lastAimedBottle && this.carriedCamoKind === null) {
            this.lastAimedMovableProp = this.world.raycastMovableProp(ray.origin, ray.dir, 14.0);
          }
          if (this.sonarRevealSec > 0 || hydrophoneNear) {
            this.lastBlockedCoverKind = this.findBlockedFrontTargetCover(8.5);
          }
        }
      }
    }
    if (!this.lastAimedBottle && isPlacingNow) {
      const bRay = this.computeRayFromNdc(aimX, aimY);
      const qHit = this.world.raycastBottle(bRay.origin, bRay.dir, COLLECT_REACH_M);
      if (qHit?.needsMessage) {
        this.lastAimedBottle = qHit;
      }
    }

    let nearbyBottle: BottleMessage | null = null;
    let bestBottleDistSq = 11 * 11;
    for (const b of this.world.bottles) {
      const dSq =
        Math.pow(b.mesh.position.x - this.pos.x, 2) +
        Math.pow(b.mesh.position.y - this.pos.y, 2) +
        Math.pow(b.mesh.position.z - this.pos.z, 2);
      if (dSq < bestBottleDistSq) {
        bestBottleDistSq = dSq;
        nearbyBottle = b.data;
      }
    }

    let flashlightDistMeters: number | null = null;
    if (!this.world.hasFlashlight()) {
      const fp = this.world.getFlashlightWorldPos();
      flashlightDistMeters = Math.round(
        Math.hypot(fp.x - this.pos.x, fp.y - this.pos.y, fp.z - this.pos.z)
      );
    }

    const headingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const compassLandmarks: CompassLandmarkPip[] = this.dive.landmarks.map((lm) => {
      const dx = lm.x - this.pos.x;
      const dz = lm.z - this.pos.z;
      const dist = Math.round(Math.hypot(dx, dz));
      const targetYaw = Math.atan2(-dx, -dz);
      let rel = ((targetYaw - this.yaw) * 180) / Math.PI;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      const meta =
        lm.kind === 'shipwreck'
          ? { emoji: '🚢', label: 'Wreck' }
          : lm.kind === 'ruins'
            ? { emoji: '🏛️', label: 'Ruins' }
            : lm.kind === 'grotto'
              ? { emoji: '🕳️', label: 'Grotto' }
              : { emoji: '🗿', label: 'Sanctuary' };
      return {
        emoji: meta.emoji,
        label: meta.label,
        distanceMeters: dist,
        relativeBearingDeg: Number((-rel).toFixed(1)),
      };
    });

    // Include the Crashed Plane Reef at the far North canyon end on the HUD compass
    {
      const ps = getPlaneReefSpot(this.dive);
      const dx = ps.x - this.pos.x;
      const dz = ps.z - this.pos.z;
      const dist = Math.round(Math.hypot(dx, dz));
      const targetYaw = Math.atan2(-dx, -dz);
      let rel = ((targetYaw - this.yaw) * 180) / Math.PI;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      compassLandmarks.push({
        emoji: '✈️',
        label: 'Plane Reef',
        distanceMeters: dist,
        relativeBearingDeg: Number((-rel).toFixed(1)),
      });
    }

    return {
      matchPhase: this.matchPhase,
      diveTimeSec: this.seekTimeSec,
      depthMeters: Math.round(Math.max(0, -this.pos.y)),
      maxDepthMeters: Math.round(this.maxDepthMeters),
      speedMs: Number(this.vel.length().toFixed(1)),
      headingDeg: Math.round(headingDeg),
      compassLandmarks,
      myArtifactKind: this.myArtifactKind,
      mySeatIndex: this.mySeatIndex,
      armedHideSeatIndex: this.armedHideSeatIndex,
      targetCount: this.targetCount,
      foundSeatIndices: [...this.foundSeatIndices],
      hiddenSeatIndices: [...this.hiddenSeatIndices],
      sonarCooldownSecRemaining: Math.ceil(this.sonarCooldownSec),
      sonarPingsUsed: this.sonarPingsUsed,
      sonarActive: this.sonarRevealSec > 0,
      sonarTargets,
      hydrophoneNear,
      hydrophoneKind,
      hydrophoneStrength01,
      canHideAtAim:
        !this.lastFlashlightAim &&
        isPlacingNow &&
        this.lastHideHit !== null &&
        this.lastHideValid,
      hideBlockedReason: isPlacingNow ? this.lastHideReason : null,
      aimCraftScorePreview: this.lastHideCraftPreview,
      aimCarrierKind:
        isPlacingNow && this.lastHideValid ? (this.lastHideHit?.carrierKind ?? null) : null,
      carriedCamoKind: this.carriedCamoKind,
      aimedCamoPropKind:
        this.carriedCamoKind === null ? (this.lastAimedMovableProp?.kind ?? null) : null,
      canDropCamoAtAim: this.carriedCamoKind !== null && this.lastCamoDropHit !== null,
      canCollectAtAim:
        !this.lastFlashlightAim &&
        !isPlacingNow &&
        this.carriedCamoKind === null &&
        this.lastCollectHit !== null,
      collectTargetKind: !isPlacingNow ? (this.lastCollectHit?.kind ?? null) : null,
      blockedCollectByCover:
        !isPlacingNow && this.lastCollectHit === null ? this.lastBlockedCoverKind : null,
      hasFlashlight: this.world.hasFlashlight(),
      torchOn: this.world.isTorchOn(),
      lightPhase: this.world.getLightPhase(),
      canCollectFlashlightAtAim: this.lastFlashlightAim,
      flashlightDistMeters,
      hasStartedMoving: this.hasStartedMoving,
      nearbyBottle,
      aimedBottle: this.lastAimedBottle,
    };
  }

  dispose(): void {
    this.audio.stopDiveAmbience();
    this.world.dispose();
  }
}
