import * as THREE from 'three';
import {
  CANYON_SPUR_CONFIGS,
  SURFACE_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  getChannelCenterX,
  getChannelHalfWidth,
  getPlaneReefSpot,
  getSandMask,
  getSeabedHeight,
  type DailyDiveSpec,
} from '../shared/dailyDive';

const MIN_X = -WORLD_HALF_X;
const MIN_Y = -56;
const MIN_Z = -WORLD_HALF_Z;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function hash3(ix: number, iy: number, iz: number): number {
  let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const a = n000 + (n100 - n000) * ux;
  const b = n010 + (n110 - n010) * ux;
  const c = n001 + (n101 - n001) * ux;
  const d = n011 + (n111 - n011) * ux;
  const ab = a + (b - a) * uy;
  const cd = c + (d - c) * uy;
  return ab + (cd - ab) * uz;
}

function worleyApprox(x: number, y: number, z: number): number {
  const sx = Math.sin(x * 1.3 + Math.cos(z * 1.1));
  const sy = Math.cos(y * 1.4 + Math.sin(x * 1.2));
  const sz = Math.sin(z * 1.25 - Math.cos(y * 1.15));
  return 0.5 + 0.25 * (sx * sy + sy * sz);
}

export type TerrainTriangleHit = {
  distance: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
};

export type SurfaceNetsTerrain = {
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  normals: Float32Array;
  sandMasks: Float32Array;
  vertexCount: number;
  sampleSDF: (x: number, y: number, z: number) => number;
  sampleFloorY: (x: number, z: number) => number;
  sampleRoofY: (x: number, z: number) => number;
  raycastMesh: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    minDist: number,
    maxDist: number
  ) => TerrainTriangleHit | null;
};

type RockArchSpec = {
  x: number;
  y: number;
  z: number;
  cosYaw: number;
  sinYaw: number;
  radius: number;
  tubeR: number;
  yStretch: number;
  maxBound: number;
};

export function yieldPaintFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const fallback = globalThis.setTimeout(finish, 48);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        globalThis.clearTimeout(fallback);
        globalThis.setTimeout(finish, 0);
      });
    } else {
      globalThis.clearTimeout(fallback);
      globalThis.setTimeout(finish, 0);
    }
  });
}

export async function buildCanyonSurfaceNetsAsync(
  dive: DailyDiveSpec,
  mobile = false,
  onProgress?: (fraction: number) => void
): Promise<SurfaceNetsTerrain> {
  const NX = mobile ? 76 : 104;
  const NY = mobile ? 22 : 28;
  const NZ = mobile ? 96 : 128;
  const STEP_X = (WORLD_HALF_X * 2) / (NX - 1);
  const STEP_Y = (SURFACE_Y + 6 - MIN_Y) / (NY - 1);
  const STEP_Z = (WORLD_HALF_Z * 2) / (NZ - 1);

  const totalVoxels = NX * NY * NZ;
  const field = new Float32Array(totalVoxels);
  const sliceStride = NX * NY;
  let lastYieldMs = performance.now();
  const maybeYield = async (): Promise<void> => {
    if (performance.now() - lastYieldMs >= 11) {
      await yieldPaintFrame();
      lastYieldMs = performance.now();
    }
  };

  // 5 Giant sculpted rock bridges across main canyon + 2 cross-wing gateway arches framing the East/West (+) arms
  const archZs = [148, 86, 28, -46, -112] as const;
  const arches: RockArchSpec[] = archZs.map((az, idx) => {
    const ax = getChannelCenterX(az, dive) + (idx % 2 === 0 ? -1.5 : 2.5);
    const floorY = getSeabedHeight(ax, az, dive);
    const hw = getChannelHalfWidth(az, dive);
    const yaw = idx % 2 === 0 ? 0.24 : -0.30;
    const radius = Math.min(34, hw * 0.94 + 5.5);
    const tubeR = 3.3 + (idx % 2) * 0.5;
    return {
      x: ax,
      y: floorY - 2.0,
      z: az,
      cosYaw: Math.cos(yaw),
      sinYaw: Math.sin(yaw),
      radius,
      tubeR,
      yStretch: 1.05,
      maxBound: radius + tubeR + 4.5,
    };
  });

  // East & West transverse gateway arches framing the wide (+) middle wings
  const midCx = getChannelCenterX(-4, dive);
  for (const side of [-1, 1] as const) {
    const gx = midCx + side * 48;
    const gz = -4 + side * 4;
    const gFloor = getSeabedHeight(gx, gz, dive);
    const yaw = Math.PI * 0.5 + side * 0.14;
    const radius = 26.5;
    const tubeR = 3.5;
    arches.push({
      x: gx,
      y: gFloor - 2.0,
      z: gz,
      cosYaw: Math.cos(yaw),
      sinYaw: Math.sin(yaw),
      radius,
      tubeR,
      yStretch: 1.05,
      maxBound: radius + tubeR + 4.5,
    });
  }

  // 7 Dramatic canyon rock spurs & reef plateaus jutting into the corridor margins
  const spurSpecs: Array<{ x: number; yTop: number; z: number; rx: number; rz: number }> =
    CANYON_SPUR_CONFIGS.map((s) => {
      const sx = getChannelCenterX(s.z, dive) + s.side * s.offset;
      const sy = getSeabedHeight(sx, s.z, dive) + s.h;
      return { x: sx, yTop: sy, z: s.z, rx: s.rx, rz: s.rz };
    });

  const shipLm = dive.landmarks.find((l) => l.kind === 'shipwreck');
  const planeSpot = getPlaneReefSpot(dive);

  // Keep open clear spheres around spawn, landmarks & Crashed Plane Reef so nothing seals the path
  const clearPoints: Array<[number, number, number]> = [
    [dive.spawn.x, dive.spawn.z, 15],
    [planeSpot.x, planeSpot.z, 15],
    ...dive.landmarks.map((l): [number, number, number] => [l.x, l.z, l.kind === 'shipwreck' ? 10 : 14]),
  ];

  // Reusable column-filtered spur & arch scratch arrays to avoid per-voxel work
  const colSpurs: Array<{ ed: number; yTopNoise: number }> = [];
  const colArches: Array<{ arch: RockArchSpec; lx: number; lz: number }> = [];

  // Evaluate 3D SDF across grid (negative = solid rock/sand, positive = water)
  for (let iz = 0; iz < NZ; iz++) {
    if ((iz & 1) === 0) {
      await maybeYield();
      onProgress?.((iz / NZ) * 0.55);
    }
    const wz = MIN_Z + iz * STEP_Z;
    for (let ix = 0; ix < NX; ix++) {
      const wx = MIN_X + ix * STEP_X;
      const baseFloor = getSeabedHeight(wx, wz, dive);
      const sandMask = getSandMask(wx, wz, dive);

      let clearMask = 0;
      for (let c = 0; c < clearPoints.length; c++) {
        const cp = clearPoints[c]!;
        const dxC = wx - cp[0];
        const dzC = wz - cp[1];
        const cr = cp[2];
        if (dxC * dxC + dzC * dzC < cr * cr) {
          const d = Math.hypot(dxC, dzC);
          clearMask = Math.max(clearMask, 1 - smoothstep(cr * 0.45, cr, d));
        }
      }

      // Elevated reef shoal directly beneath the shipwreck so it sits perched on rock
      let shipShoalLift = 0;
      if (shipLm) {
        const sdx = (wx - shipLm.x) * 0.85;
        const sdz = (wz - shipLm.z) * 0.65;
        if (sdx * sdx + sdz * sdz < 256) {
          const sd = Math.hypot(sdx, sdz);
          shipShoalLift = (1 - smoothstep(4, 16, sd)) * 4.2;
        }
      }

      // Column-level spur & arch pre-filtering (saves ~95% of inner-loop evaluations)
      colSpurs.length = 0;
      for (let s = 0; s < spurSpecs.length; s++) {
        const sp = spurSpecs[s]!;
        const dxS = wx - sp.x;
        const dzS = wz - sp.z;
        if (Math.abs(dxS) > sp.rx * 1.36 || Math.abs(dzS) > sp.rz * 1.36) continue;
        const ed = Math.hypot(dxS / sp.rx, dzS / sp.rz);
        if (ed < 1.35) {
          const topNoise = (vnoise3(wx * 0.14, 2.5, wz * 0.14) - 0.5) * 3.5;
          colSpurs.push({ ed, yTopNoise: sp.yTop + topNoise });
        }
      }

      colArches.length = 0;
      for (let a = 0; a < arches.length; a++) {
        const arch = arches[a]!;
        const rx = wx - arch.x;
        const rz = wz - arch.z;
        if (Math.abs(rx) > arch.maxBound || Math.abs(rz) > arch.maxBound) continue;
        const lx = arch.cosYaw * rx + arch.sinYaw * rz;
        const lz = -arch.sinYaw * rx + arch.cosYaw * rz;
        if (Math.abs(lz) > arch.tubeR + 4.5) continue;
        colArches.push({ arch, lx, lz });
      }

      const rockWeight = (1 - sandMask * 0.85) * (1 - clearMask * 0.72);
      const hasKnoll = clearMask < 0.55;
      const knollN = hasKnoll ? vnoise3(wx * 0.068 + 4.1, 1.3, wz * 0.068 + 9.4) : 0;
      const knollH = knollN > 0.48 ? smoothstep(0.48, 0.78, knollN) * 5.2 * (1 - clearMask * 0.85) : 0;
      const outerWall = smoothstep(WORLD_HALF_X - 38, WORLD_HALF_X - 10, Math.abs(wx));
      const isEdgeCol = ix === 0 || ix === NX - 1 || iz === 0 || iz === NZ - 1;
      const colBase = ix + sliceStride * iz;

      for (let iy = 0; iy < NY; iy++) {
        const wy = MIN_Y + iy * STEP_Y;
        const idx = colBase + NX * iy;

        if (isEdgeCol || iy === NY - 1) {
          field[idx] = iy === NY - 1 ? 4.0 : wy > baseFloor ? 1.0 : -4.0;
          continue;
        }
        if (iy === 0) {
          field[idx] = -6.0;
          continue;
        }

        // Base terrain SDF: negative below seabed/mountains, positive in open water
        let d = wy - (baseFloor + shipShoalLift);

        // Domain-warped sculpted rocky shelves, overhangs & Worley rock faces along mountain flanks
        if (rockWeight > 0.04) {
          const n1 = vnoise3(wx * 0.075, wy * 0.095, wz * 0.075) - 0.5;
          const n2 = vnoise3(wx * 0.17 + 13.7, wy * 0.21, wz * 0.17 + 7.1) - 0.5;
          const wor1 = 0.5 - worleyApprox(wx * 0.15, wy * 0.17, wz * 0.15);
          const wor2 = 0.5 - worleyApprox(wx * 0.36 + 7.0, wy * 0.36, wz * 0.36);
          const strata = Math.abs(((wy * 0.22 + n1 * 1.6) % 1 + 1) % 1 - 0.5) - 0.25;
          const heightRamp = smoothstep(-2.0, 5.0, wy - baseFloor + 2.5);
          d -= rockWeight * heightRamp * (n1 * 5.2 + n2 * 2.5 + wor1 * 4.2 + wor2 * 1.6 + strata * 2.4);
        }

        // Rocky reef spur buttresses protruding asymmetrically from canyon flanks
        for (let s = 0; s < colSpurs.length; s++) {
          const sp = colSpurs[s]!;
          const spurD = Math.max(sp.ed - 1.0, (wy - sp.yTopNoise) / 10.0) * 8.0;
          const spurSurf = spurD + (worleyApprox(wx * 0.18, wy * 0.18, wz * 0.18) - 0.5) * 1.8;
          if (spurSurf < d) d = spurSurf;
        }

        // Swim-through curved rock sea arches spanning overhead
        for (let a = 0; a < colArches.length; a++) {
          const ca = colArches[a]!;
          if (wy >= ca.arch.y - 1.5) {
            const ry = (wy - ca.arch.y) / ca.arch.yStretch;
            const ringDist = Math.hypot(Math.hypot(ca.lx, ry) - ca.arch.radius, ca.lz);
            const archSurf = ringDist - ca.arch.tubeR;
            const crags =
              (worleyApprox(wx * 0.2, wy * 0.2, wz * 0.2) - 0.5) * 1.6 +
              (vnoise3(wx * 0.14, wy * 0.14, wz * 0.14) - 0.5) * 1.8;
            const archVal = archSurf + crags;
            if (archVal < d) d = archVal;
          }
        }

        // Coral reef knolls & sculpted rocky mounds eliminating flat floor zones
        if (knollH > 0) {
          const detailKnoll = (worleyApprox(wx * 0.2, wy * 0.2, wz * 0.2) - 0.5) * 1.4;
          d = smin(d, wy - (baseFloor + knollH) + detailKnoll, 1.8);
        }

        // Keep surface clear above SURFACE_Y - 1.2 except highest outer mountain peaks
        if (wy > SURFACE_Y - 1.2 && outerWall < 0.5) {
          d = Math.max(d, wy - (SURFACE_Y - 1.2));
        }

        field[idx] = d;
      }
    }
  }

  // Seal isolated air/water pockets sealed beneath solid stone via iterative flood-fill
  // seeded from the open water column at the top of the volume.
  const openWater = new Uint8Array(totalVoxels);
  const stack = new Int32Array(totalVoxels);
  let stackTop = 0;

  const seedLayerY = NY - 2;
  for (let iz = 1; iz < NZ - 1; iz++) {
    const zBase = iz * sliceStride + seedLayerY * NX;
    for (let ix = 1; ix < NX - 1; ix++) {
      const cellIdx = zBase + ix;
      if (field[cellIdx]! > 0) {
        openWater[cellIdx] = 1;
        stack[stackTop++] = cellIdx;
      }
    }
  }

  await maybeYield();
  let floodSteps = 0;
  while (stackTop > 0) {
    if ((++floodSteps & 32767) === 0) {
      await maybeYield();
    }
    const cur = stack[--stackTop]!;
    const iz = Math.floor(cur / sliceStride);
    const rem = cur - iz * sliceStride;
    const iy = Math.floor(rem / NX);
    const ix = rem - iy * NX;

    if (ix > 1) {
      const nb = cur - 1;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
    if (ix < NX - 2) {
      const nb = cur + 1;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
    if (iy > 1) {
      const nb = cur - NX;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
    if (iy < NY - 2) {
      const nb = cur + NX;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
    if (iz > 1) {
      const nb = cur - sliceStride;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
    if (iz < NZ - 2) {
      const nb = cur + sliceStride;
      if (!openWater[nb] && field[nb]! > 0) {
        openWater[nb] = 1;
        stack[stackTop++] = nb;
      }
    }
  }

  for (let i = 0; i < totalVoxels; i++) {
    if (field[i]! > 0 && openWater[i] === 0) {
      field[i] = -Math.abs(field[i]!);
    }
  }

  // Precompute O(1) floor & roof height grids for instant lookup during placement and shadow-map baking
  const floorYGrid = new Float32Array(NX * NZ);
  const roofYGrid = new Float32Array(NX * NZ);
  for (let iz = 0; iz < NZ; iz++) {
    const wz = MIN_Z + iz * STEP_Z;
    const zSlice = iz * sliceStride;
    const rowOff = iz * NX;
    for (let ix = 0; ix < NX; ix++) {
      const wx = MIN_X + ix * STEP_X;
      let floorY = NaN;
      for (let iy = 1; iy < NY - 1; iy++) {
        const a = field[zSlice + iy * NX + ix]!;
        const b = field[zSlice + (iy + 1) * NX + ix]!;
        if (a <= 0 && b > 0) {
          floorY = MIN_Y + (iy + a / (a - b)) * STEP_Y;
          break;
        }
      }
      let roofY = NaN;
      for (let iy = NY - 2; iy >= 1; iy--) {
        const a = field[zSlice + iy * NX + ix]!;
        const b = field[zSlice + (iy + 1) * NX + ix]!;
        if (a <= 0 && b > 0) {
          roofY = MIN_Y + (iy + a / (a - b)) * STEP_Y;
          break;
        }
      }
      if (Number.isNaN(floorY) || Number.isNaN(roofY)) {
        const fallback = getSeabedHeight(wx, wz, dive);
        if (Number.isNaN(floorY)) floorY = fallback;
        if (Number.isNaN(roofY)) roofY = fallback;
      }
      floorYGrid[rowOff + ix] = floorY;
      roofYGrid[rowOff + ix] = roofY;
    }
  }
  await maybeYield();
  onProgress?.(0.62);

  // Dual-cell isosurface extraction (edge-crossing centroid per sign-changing voxel cell,
  // linked across shared interior sign-flipping edges into oriented quads).
  const CUBE_CORNERS: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
  ];
  const CUBE_EDGES: ReadonlyArray<readonly [number, number]> = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];

  const cellVertex = new Int32Array(totalVoxels).fill(-1);
  let vertCap = mobile ? 32768 : 65536;
  let vertsArr = new Float32Array(vertCap * 3);
  let vertCount = 0;
  let triCap = mobile ? 98304 : 196608;
  let trisArr = new Uint32Array(triCap * 3);
  let idxCount = 0;
  const cornerVals = new Float32Array(8);

  // Pass 1: Place one dual vertex per active cell at the mean of its zero-crossing points
  for (let iz = 0; iz < NZ - 1; iz++) {
    if ((iz & 3) === 0) {
      await maybeYield();
      onProgress?.(0.62 + (iz / NZ) * 0.14);
    }
    for (let iy = 0; iy < NY - 1; iy++) {
      for (let ix = 0; ix < NX - 1; ix++) {
        const base = ix + NX * (iy + NY * iz);
        cornerVals[0] = field[base]!;
        cornerVals[1] = field[base + 1]!;
        cornerVals[2] = field[base + NX]!;
        cornerVals[3] = field[base + NX + 1]!;
        cornerVals[4] = field[base + sliceStride]!;
        cornerVals[5] = field[base + sliceStride + 1]!;
        cornerVals[6] = field[base + sliceStride + NX]!;
        cornerVals[7] = field[base + sliceStride + NX + 1]!;

        let positiveCount = 0;
        for (let c = 0; c < 8; c++) {
          if (cornerVals[c]! > 0) positiveCount++;
        }
        if (positiveCount === 0 || positiveCount === 8) continue;

        let accX = 0;
        let accY = 0;
        let accZ = 0;
        let crossCount = 0;

        for (let eIdx = 0; eIdx < 12; eIdx++) {
          const edge = CUBE_EDGES[eIdx]!;
          const va = cornerVals[edge[0]]!;
          const vb = cornerVals[edge[1]]!;
          if ((va > 0) === (vb > 0)) continue;

          const frac = va / (va - vb);
          const ca = CUBE_CORNERS[edge[0]]!;
          const cb = CUBE_CORNERS[edge[1]]!;
          accX += ca[0] + (cb[0] - ca[0]) * frac;
          accY += ca[1] + (cb[1] - ca[1]) * frac;
          accZ += ca[2] + (cb[2] - ca[2]) * frac;
          crossCount++;
        }

        if (crossCount === 0) continue;
        if (vertCount >= vertCap) {
          vertCap *= 2;
          const grown = new Float32Array(vertCap * 3);
          grown.set(vertsArr);
          vertsArr = grown;
        }
        const inv = 1 / crossCount;
        const vId = vertCount++;
        vertsArr[vId * 3] = MIN_X + (ix + accX * inv) * STEP_X;
        vertsArr[vId * 3 + 1] = MIN_Y + (iy + accY * inv) * STEP_Y;
        vertsArr[vId * 3 + 2] = MIN_Z + (iz + accZ * inv) * STEP_Z;
        cellVertex[base] = vId;
      }
    }
  }

  // Pass 2: Emit dual quads around each interior grid edge that crosses the 0-isosurface
  const emitDualQuad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (idxCount + 6 > trisArr.length) {
      triCap *= 2;
      const grown = new Uint32Array(triCap * 3);
      grown.set(trisArr);
      trisArr = grown;
    }
    if (flip) {
      trisArr[idxCount++] = a;
      trisArr[idxCount++] = c;
      trisArr[idxCount++] = b;
      trisArr[idxCount++] = a;
      trisArr[idxCount++] = d;
      trisArr[idxCount++] = c;
    } else {
      trisArr[idxCount++] = a;
      trisArr[idxCount++] = b;
      trisArr[idxCount++] = c;
      trisArr[idxCount++] = a;
      trisArr[idxCount++] = c;
      trisArr[idxCount++] = d;
    }
  };

  for (let iz = 1; iz < NZ - 1; iz++) {
    if ((iz & 3) === 0) {
      await maybeYield();
      onProgress?.(0.76 + (iz / NZ) * 0.10);
    }
    for (let iy = 1; iy < NY - 1; iy++) {
      for (let ix = 1; ix < NX - 1; ix++) {
        const base = ix + NX * (iy + NY * iz);
        const v0 = field[base]!;
        const v0Water = v0 > 0;

        // X-axis edge: (ix, iy, iz) -> (ix + 1, iy, iz)
        if ((field[base + 1]! > 0) !== v0Water) {
          emitDualQuad(
            cellVertex[base]!,
            cellVertex[base - NX]!,
            cellVertex[base - NX - sliceStride]!,
            cellVertex[base - sliceStride]!,
            v0Water
          );
        }

        // Y-axis edge: (ix, iy, iz) -> (ix, iy + 1, iz)
        if ((field[base + NX]! > 0) !== v0Water) {
          emitDualQuad(
            cellVertex[base]!,
            cellVertex[base - sliceStride]!,
            cellVertex[base - sliceStride - 1]!,
            cellVertex[base - 1]!,
            v0Water
          );
        }

        // Z-axis edge: (ix, iy, iz) -> (ix, iy, iz + 1)
        if ((field[base + sliceStride]! > 0) !== v0Water) {
          emitDualQuad(
            cellVertex[base]!,
            cellVertex[base - 1]!,
            cellVertex[base - 1 - NX]!,
            cellVertex[base - NX]!,
            v0Water
          );
        }
      }
    }
  }

  const positions = vertsArr.slice(0, vertCount * 3);
  const indices = trisArr.slice(0, idxCount);

  const sampleSDF = (wx: number, wy: number, wz: number): number => {
    const maxGx = NX - 1.002;
    const maxGy = NY - 1.002;
    const maxGz = NZ - 1.002;
    const gx = clamp((wx - MIN_X) / STEP_X, 0.002, maxGx);
    const gy = clamp((wy - MIN_Y) / STEP_Y, 0.002, maxGy);
    const gz = clamp((wz - MIN_Z) / STEP_Z, 0.002, maxGz);
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fy = gy - iy;
    const fz = gz - iz;

    const base = ix + NX * (iy + NY * iz);
    const c00 = field[base]! * (1 - fx) + field[base + 1]! * fx;
    const c10 = field[base + NX]! * (1 - fx) + field[base + NX + 1]! * fx;
    const c01 = field[base + sliceStride]! * (1 - fx) + field[base + sliceStride + 1]! * fx;
    const c11 =
      field[base + sliceStride + NX]! * (1 - fx) + field[base + sliceStride + NX + 1]! * fx;
    const lowZ = c00 * (1 - fy) + c10 * fy;
    const highZ = c01 * (1 - fy) + c11 * fy;
    return lowZ * (1 - fz) + highZ * fz;
  };

  // Compute smooth analytical SDF normals + sand masks for vertices
  const normals = new Float32Array(vertCount * 3);
  const sandMasks = new Float32Array(vertCount);
  const eps = 1.4;

  for (let i = 0; i < vertCount; i++) {
    if ((i & 4095) === 0) {
      await maybeYield();
      onProgress?.(0.86 + (i / Math.max(1, vertCount)) * 0.12);
    }
    const vx = positions[i * 3]!;
    const vy = positions[i * 3 + 1]!;
    const vz = positions[i * 3 + 2]!;

    let nx = sampleSDF(vx + eps, vy, vz) - sampleSDF(vx - eps, vy, vz);
    let ny = sampleSDF(vx, vy + eps, vz) - sampleSDF(vx, vy - eps, vz);
    let nz = sampleSDF(vx, vy, vz + eps) - sampleSDF(vx, vy, vz - eps);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;
    const baseFloorHere = getSeabedHeight(vx, vz, dive);
    const floorClear = 1 - smoothstep(baseFloorHere + 1.2, baseFloorHere + 3.8, vy);
    sandMasks[i] = getSandMask(vx, vz, dive) * smoothstep(0.58, 0.86, ny) * floorClear;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('aSandMask', new THREE.BufferAttribute(sandMasks, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  await maybeYield();
  onProgress?.(1.0);

  // Lightweight 10m x 10m XZ spatial triangle index (CSR) for microsecond exact rendered-mesh raycasts
  const TRI_CELL = 10;
  const TRI_GX = Math.ceil((WORLD_HALF_X * 2) / TRI_CELL);
  const TRI_GZ = Math.ceil((WORLD_HALF_Z * 2) / TRI_CELL);
  const triCellCount = TRI_GX * TRI_GZ;
  const triCount = Math.floor(idxCount / 3);
  const cellCounts = new Int32Array(triCellCount);

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3]! * 3;
    const i1 = indices[t * 3 + 1]! * 3;
    const i2 = indices[t * 3 + 2]! * 3;
    const minTx = Math.min(positions[i0]!, positions[i1]!, positions[i2]!);
    const maxTx = Math.max(positions[i0]!, positions[i1]!, positions[i2]!);
    const minTz = Math.min(positions[i0 + 2]!, positions[i1 + 2]!, positions[i2 + 2]!);
    const maxTz = Math.max(positions[i0 + 2]!, positions[i1 + 2]!, positions[i2 + 2]!);
    const gx0 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((minTx - MIN_X) / TRI_CELL)));
    const gx1 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((maxTx - MIN_X) / TRI_CELL)));
    const gz0 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((minTz - MIN_Z) / TRI_CELL)));
    const gz1 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((maxTz - MIN_Z) / TRI_CELL)));
    for (let gz = gz0; gz <= gz1; gz++) {
      const row = gz * TRI_GX;
      for (let gx = gx0; gx <= gx1; gx++) {
        cellCounts[row + gx]! += 1;
      }
    }
  }

  const cellOffsets = new Int32Array(triCellCount + 1);
  for (let c = 0; c < triCellCount; c++) {
    cellOffsets[c + 1] = cellOffsets[c]! + cellCounts[c]!;
  }
  const cellTris = new Uint32Array(cellOffsets[triCellCount]!);
  const writeCursor = new Int32Array(cellOffsets.subarray(0, triCellCount));

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3]! * 3;
    const i1 = indices[t * 3 + 1]! * 3;
    const i2 = indices[t * 3 + 2]! * 3;
    const minTx = Math.min(positions[i0]!, positions[i1]!, positions[i2]!);
    const maxTx = Math.max(positions[i0]!, positions[i1]!, positions[i2]!);
    const minTz = Math.min(positions[i0 + 2]!, positions[i1 + 2]!, positions[i2 + 2]!);
    const maxTz = Math.max(positions[i0 + 2]!, positions[i1 + 2]!, positions[i2 + 2]!);
    const gx0 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((minTx - MIN_X) / TRI_CELL)));
    const gx1 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((maxTx - MIN_X) / TRI_CELL)));
    const gz0 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((minTz - MIN_Z) / TRI_CELL)));
    const gz1 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((maxTz - MIN_Z) / TRI_CELL)));
    for (let gz = gz0; gz <= gz1; gz++) {
      const row = gz * TRI_GX;
      for (let gx = gx0; gx <= gx1; gx++) {
        const idx = row + gx;
        const posOut = writeCursor[idx]!;
        cellTris[posOut] = t;
        writeCursor[idx] = posOut + 1;
      }
    }
  }

  const raycastMesh = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    minDist: number,
    maxDist: number
  ): TerrainTriangleHit | null => {
    const x0 = ox + dx * minDist;
    const z0 = oz + dz * minDist;
    const x1 = ox + dx * maxDist;
    const z1 = oz + dz * maxDist;
    const gx0 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((Math.min(x0, x1) - 0.5 - MIN_X) / TRI_CELL)));
    const gx1 = Math.max(0, Math.min(TRI_GX - 1, Math.floor((Math.max(x0, x1) + 0.5 - MIN_X) / TRI_CELL)));
    const gz0 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((Math.min(z0, z1) - 0.5 - MIN_Z) / TRI_CELL)));
    const gz1 = Math.max(0, Math.min(TRI_GZ - 1, Math.floor((Math.max(z0, z1) + 0.5 - MIN_Z) / TRI_CELL)));

    let bestT = maxDist + 1e-3;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let hitFound = false;

    for (let gz = gz0; gz <= gz1; gz++) {
      const row = gz * TRI_GX;
      for (let gx = gx0; gx <= gx1; gx++) {
        const start = cellOffsets[row + gx]!;
        const end = cellOffsets[row + gx + 1]!;
        for (let k = start; k < end; k++) {
          const tIdx = cellTris[k]!;
          const i0 = indices[tIdx * 3]! * 3;
          const i1 = indices[tIdx * 3 + 1]! * 3;
          const i2 = indices[tIdx * 3 + 2]! * 3;

          const v0x = positions[i0]!;
          const v0y = positions[i0 + 1]!;
          const v0z = positions[i0 + 2]!;
          const e1x = positions[i1]! - v0x;
          const e1y = positions[i1 + 1]! - v0y;
          const e1z = positions[i1 + 2]! - v0z;
          const e2x = positions[i2]! - v0x;
          const e2y = positions[i2 + 1]! - v0y;
          const e2z = positions[i2 + 2]! - v0z;

          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-7) continue;

          const invDet = 1 / det;
          const tx = ox - v0x;
          const ty = oy - v0y;
          const tz = oz - v0z;
          const u = (tx * px + ty * py + tz * pz) * invDet;
          if (u < -1e-4 || u > 1.0001) continue;

          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * invDet;
          if (v < -1e-4 || u + v > 1.0001) continue;

          const hitT = (e2x * qx + e2y * qy + e2z * qz) * invDet;
          if (hitT < minDist || hitT >= bestT) continue;

          let fnx = e1y * e2z - e1z * e2y;
          let fny = e1z * e2x - e1x * e2z;
          let fnz = e1x * e2y - e1y * e2x;
          const fLen = Math.hypot(fnx, fny, fnz);
          if (fLen < 1e-6) continue;
          fnx /= fLen;
          fny /= fLen;
          fnz /= fLen;
          // Always orient normal back toward ray origin (outward from solid stone)
          if (fnx * dx + fny * dy + fnz * dz > 0) {
            fnx = -fnx;
            fny = -fny;
            fnz = -fnz;
          }

          bestT = hitT;
          bestNx = fnx;
          bestNy = fny;
          bestNz = fnz;
          hitFound = true;
        }
      }
    }

    if (!hitFound) return null;
    return {
      distance: bestT,
      x: ox + dx * bestT,
      y: oy + dy * bestT,
      z: oz + dz * bestT,
      nx: bestNx,
      ny: bestNy,
      nz: bestNz,
    };
  };

  const sampleFloorY = (wx: number, wz: number): number => {
    const gx = clamp(Math.round((wx - MIN_X) / STEP_X), 1, NX - 2);
    const gz = clamp(Math.round((wz - MIN_Z) / STEP_Z), 1, NZ - 2);
    return floorYGrid[gz * NX + gx]!;
  };

  // Top-down solid occluder scan captures peaks, cliff overhangs, and rock arches for god-ray shadows
  const sampleRoofY = (wx: number, wz: number): number => {
    const gx = clamp(Math.round((wx - MIN_X) / STEP_X), 1, NX - 2);
    const gz = clamp(Math.round((wz - MIN_Z) / STEP_Z), 1, NZ - 2);
    return roofYGrid[gz * NX + gx]!;
  };

  return {
    geometry,
    positions,
    normals,
    sandMasks,
    vertexCount: vertCount,
    sampleSDF,
    sampleFloorY,
    sampleRoofY,
    raycastMesh,
  };
}
