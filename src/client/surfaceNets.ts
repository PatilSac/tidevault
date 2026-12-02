import * as THREE from 'three';
import {
  CANYON_SPUR_CONFIGS,
  SURFACE_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  getChannelCenterX,
  getChannelHalfWidth,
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
  yaw: number;
  radius: number;
  tubeR: number;
  yStretch: number;
};

export function buildCanyonSurfaceNets(
  dive: DailyDiveSpec,
  mobile = false
): SurfaceNetsTerrain {
  const NX = mobile ? 84 : 112;
  const NY = mobile ? 24 : 30;
  const NZ = mobile ? 104 : 140;
  const STEP_X = (WORLD_HALF_X * 2) / (NX - 1);
  const STEP_Y = (SURFACE_Y + 6 - MIN_Y) / (NY - 1);
  const STEP_Z = (WORLD_HALF_Z * 2) / (NZ - 1);

  const totalVoxels = NX * NY * NZ;
  const field = new Float32Array(totalVoxels);
  const sliceStride = NX * NY;

  // 5 Giant sculpted rock bridges spanning directly across the expanded canyon gorge
  const archZs = [148, 86, 28, -46, -112] as const;
  const arches: RockArchSpec[] = archZs.map((az, idx) => {
    const ax = getChannelCenterX(az, dive) + (idx % 2 === 0 ? -1.5 : 2.5);
    const floorY = getSeabedHeight(ax, az, dive);
    const hw = getChannelHalfWidth(az, dive);
    return {
      x: ax,
      y: floorY - 2.0,
      z: az,
      yaw: idx % 2 === 0 ? 0.24 : -0.30,
      radius: hw * 0.94 + 5.5,
      tubeR: 3.3 + (idx % 2) * 0.5,
      yStretch: 1.05,
    };
  });

  // 7 Dramatic canyon rock spurs & reef plateaus jutting into the corridor margins
  const spurSpecs: Array<{ x: number; yTop: number; z: number; rx: number; rz: number }> =
    CANYON_SPUR_CONFIGS.map((s) => {
      const sx = getChannelCenterX(s.z, dive) + s.side * s.offset;
      const sy = getSeabedHeight(sx, s.z, dive) + s.h;
      return { x: sx, yTop: sy, z: s.z, rx: s.rx, rz: s.rz };
    });

  const shipLm = dive.landmarks.find((l) => l.kind === 'shipwreck');

  // Keep open clear spheres around spawn & landmarks so nothing seals the path
  const clearPoints: Array<[number, number, number]> = [
    [dive.spawn.x, dive.spawn.z, 15],
    ...dive.landmarks.map((l): [number, number, number] => [l.x, l.z, l.kind === 'shipwreck' ? 10 : 14]),
  ];

  // Evaluate 3D SDF across grid (negative = solid rock/sand, positive = water)
  for (let iz = 0; iz < NZ; iz++) {
    const wz = MIN_Z + iz * STEP_Z;
    for (let ix = 0; ix < NX; ix++) {
      const wx = MIN_X + ix * STEP_X;
      const baseFloor = getSeabedHeight(wx, wz, dive);
      const sandMask = getSandMask(wx, wz, dive);

      let clearMask = 0;
      for (const [cx, cz, cr] of clearPoints) {
        const d = Math.hypot(wx - cx, wz - cz);
        if (d < cr) {
          clearMask = Math.max(clearMask, 1 - smoothstep(cr * 0.45, cr, d));
        }
      }

      // Elevated reef shoal directly beneath the shipwreck so it sits perched on rock
      let shipShoalLift = 0;
      if (shipLm) {
        const sd = Math.hypot((wx - shipLm.x) * 0.85, (wz - shipLm.z) * 0.65);
        if (sd < 16) {
          shipShoalLift = (1 - smoothstep(4, 16, sd)) * 4.2;
        }
      }

      for (let iy = 0; iy < NY; iy++) {
        const wy = MIN_Y + iy * STEP_Y;
        const idx = ix + NX * (iy + NY * iz);

        if (
          ix === 0 ||
          ix === NX - 1 ||
          iz === 0 ||
          iz === NZ - 1 ||
          iy === NY - 1
        ) {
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
        const rockWeight = (1 - sandMask * 0.85) * (1 - clearMask * 0.72);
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
        for (const sp of spurSpecs) {
          const ed = Math.hypot((wx - sp.x) / sp.rx, (wz - sp.z) / sp.rz);
          if (ed < 1.35) {
            const topNoise = (vnoise3(wx * 0.14, 2.5, wz * 0.14) - 0.5) * 3.5;
            const spurD = Math.max(ed - 1.0, (wy - (sp.yTop + topNoise)) / 10.0) * 8.0;
            const spurSurf = spurD + (worleyApprox(wx * 0.18, wy * 0.18, wz * 0.18) - 0.5) * 1.8;
            d = Math.min(d, spurSurf);
          }
        }

        // Swim-through curved rock sea arches spanning overhead
        for (const arch of arches) {
          const rx = wx - arch.x;
          const ry = (wy - arch.y) / arch.yStretch;
          const rz = wz - arch.z;
          const cs = Math.cos(arch.yaw);
          const sn = Math.sin(arch.yaw);
          const lx = cs * rx + sn * rz;
          const lz = -sn * rx + cs * rz;
          if (wy >= arch.y - 1.5) {
            const ringDist = Math.hypot(Math.hypot(lx, ry) - arch.radius, lz);
            const archSurf = ringDist - arch.tubeR;
            const crags =
              (worleyApprox(wx * 0.2, wy * 0.2, wz * 0.2) - 0.5) * 1.6 +
              (vnoise3(wx * 0.14, wy * 0.14, wz * 0.14) - 0.5) * 1.8;
            d = Math.min(d, archSurf + crags);
          }
        }

        // Coral reef knolls & sculpted rocky mounds eliminating flat floor zones
        if (clearMask < 0.55) {
          const knollN = vnoise3(wx * 0.068 + 4.1, 1.3, wz * 0.068 + 9.4);
          if (knollN > 0.48) {
            const detailKnoll = (worleyApprox(wx * 0.2, wy * 0.2, wz * 0.2) - 0.5) * 1.4;
            const knollH = smoothstep(0.48, 0.78, knollN) * 5.2 * (1 - clearMask * 0.85);
            d = smin(d, wy - (baseFloor + knollH) + detailKnoll, 1.8);
          }
        }

        // Keep surface clear above SURFACE_Y - 1.2 except highest outer mountain peaks
        const outerWall = smoothstep(WORLD_HALF_X - 38, WORLD_HALF_X - 10, Math.abs(wx));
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

  while (stackTop > 0) {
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
  const vertsOut: number[] = [];
  const trisOut: number[] = [];
  const cornerVals = new Float32Array(8);

  // Pass 1: Place one dual vertex per active cell at the mean of its zero-crossing points
  for (let iz = 0; iz < NZ - 1; iz++) {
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
        const inv = 1 / crossCount;
        const vId = vertsOut.length / 3;
        vertsOut.push(
          MIN_X + (ix + accX * inv) * STEP_X,
          MIN_Y + (iy + accY * inv) * STEP_Y,
          MIN_Z + (iz + accZ * inv) * STEP_Z
        );
        cellVertex[base] = vId;
      }
    }
  }

  // Pass 2: Emit dual quads around each interior grid edge that crosses the 0-isosurface
  const emitDualQuad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) {
      trisOut.push(a, c, b, a, d, c);
    } else {
      trisOut.push(a, b, c, a, c, d);
    }
  };

  for (let iz = 1; iz < NZ - 1; iz++) {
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

  const vertCount = vertsOut.length / 3;
  const idxCount = trisOut.length;
  const positions = new Float32Array(vertsOut);
  const indices = new Uint32Array(trisOut);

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
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('aSandMask', new THREE.BufferAttribute(sandMasks, 1));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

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
    for (let iy = 1; iy < NY - 1; iy++) {
      const a = field[gx + NX * (iy + NY * gz)]!;
      const b = field[gx + NX * (iy + 1 + NY * gz)]!;
      if (a <= 0 && b > 0) {
        return MIN_Y + (iy + a / (a - b)) * STEP_Y;
      }
    }
    return getSeabedHeight(wx, wz, dive);
  };

  // Top-down solid occluder scan captures peaks, cliff overhangs, and rock arches for god-ray shadows
  const sampleRoofY = (wx: number, wz: number): number => {
    const gx = clamp(Math.round((wx - MIN_X) / STEP_X), 1, NX - 2);
    const gz = clamp(Math.round((wz - MIN_Z) / STEP_Z), 1, NZ - 2);
    for (let iy = NY - 2; iy >= 1; iy--) {
      const a = field[gx + NX * (iy + NY * gz)]!;
      const b = field[gx + NX * (iy + 1 + NY * gz)]!;
      if (a <= 0 && b > 0) {
        return MIN_Y + (iy + a / (a - b)) * STEP_Y;
      }
    }
    return getSeabedHeight(wx, wz, dive);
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
