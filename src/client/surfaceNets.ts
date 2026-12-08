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

  // Flood-fill from top water layer to eliminate closed underground pockets
  const visited = new Uint8Array(totalVoxels);
  const queue: number[] = [];
  const topOffset = NX * (NY - 2);
  for (let iz = 1; iz < NZ - 1; iz++) {
    for (let ix = 1; ix < NX - 1; ix++) {
      const idx = ix + topOffset + sliceStride * iz;
      if (field[idx]! > 0) {
        visited[idx] = 1;
        queue.push(idx);
      }
    }
  }

  let head = 0;
  const neighbors = [1, -1, NX, -NX, sliceStride, -sliceStride];
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const off of neighbors) {
      const nb = cur + off;
      if (nb >= 0 && nb < totalVoxels && !visited[nb] && field[nb]! > 0) {
        visited[nb] = 1;
        queue.push(nb);
      }
    }
  }
  for (let i = 0; i < totalVoxels; i++) {
    if (field[i]! > 0 && !visited[i]) {
      field[i] = -field[i]!;
    }
  }

  // Surface Nets mesh extraction
  let vertBuf = new Float32Array(131072 * 3);
  let vertCount = 0;
  let idxBuf = new Uint32Array(262144);
  let idxCount = 0;

  const sliceSize = NX * NY;
  let prevSlice = new Int32Array(sliceSize);
  let curSlice = new Int32Array(sliceSize);

  for (let x = 0; x < NZ - 1; x++) {
    for (let y = 0; y < NY - 1; y++) {
      let e = NX * (y + NY * x);
      for (let z = 0; z < NX - 1; z++, e++) {
        const v000 = field[e]!;
        const v100 = field[e + 1]!;
        const v010 = field[e + NX]!;
        const v110 = field[e + NX + 1]!;
        const v001 = field[e + sliceStride]!;
        const v101 = field[e + sliceStride + 1]!;
        const v011 = field[e + sliceStride + NX]!;
        const v111 = field[e + sliceStride + NX + 1]!;

        const mask =
          (v000 > 0 ? 1 : 0) |
          (v100 > 0 ? 2 : 0) |
          (v010 > 0 ? 4 : 0) |
          (v110 > 0 ? 8 : 0) |
          (v001 > 0 ? 16 : 0) |
          (v101 > 0 ? 32 : 0) |
          (v011 > 0 ? 64 : 0) |
          (v111 > 0 ? 128 : 0);

        if (mask === 0 || mask === 255) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let cnt = 0;

        if ((v000 > 0) !== (v100 > 0)) {
          sx += v000 / (v000 - v100);
          cnt++;
        }
        if ((v010 > 0) !== (v110 > 0)) {
          sx += v010 / (v010 - v110);
          sy += 1;
          cnt++;
        }
        if ((v001 > 0) !== (v101 > 0)) {
          sx += v001 / (v001 - v101);
          sz += 1;
          cnt++;
        }
        if ((v011 > 0) !== (v111 > 0)) {
          sx += v011 / (v011 - v111);
          sy += 1;
          sz += 1;
          cnt++;
        }

        if ((v000 > 0) !== (v010 > 0)) {
          sy += v000 / (v000 - v010);
          cnt++;
        }
        if ((v100 > 0) !== (v110 > 0)) {
          sy += v100 / (v100 - v110);
          sx += 1;
          cnt++;
        }
        if ((v001 > 0) !== (v011 > 0)) {
          sy += v001 / (v001 - v011);
          sz += 1;
          cnt++;
        }
        if ((v101 > 0) !== (v111 > 0)) {
          sy += v101 / (v101 - v111);
          sx += 1;
          sz += 1;
          cnt++;
        }

        if ((v000 > 0) !== (v001 > 0)) {
          sz += v000 / (v000 - v001);
          cnt++;
        }
        if ((v100 > 0) !== (v101 > 0)) {
          sz += v100 / (v100 - v101);
          sx += 1;
          cnt++;
        }
        if ((v010 > 0) !== (v011 > 0)) {
          sz += v010 / (v010 - v011);
          sy += 1;
          cnt++;
        }
        if ((v110 > 0) !== (v111 > 0)) {
          sz += v110 / (v110 - v111);
          sx += 1;
          sy += 1;
          cnt++;
        }

        if (vertCount * 3 + 3 > vertBuf.length) {
          const grown = new Float32Array(vertBuf.length * 2);
          grown.set(vertBuf);
          vertBuf = grown;
        }
        const vi = vertCount++;
        vertBuf[vi * 3] = MIN_X + (z + sx / cnt) * STEP_X;
        vertBuf[vi * 3 + 1] = MIN_Y + (y + sy / cnt) * STEP_Y;
        vertBuf[vi * 3 + 2] = MIN_Z + (x + sz / cnt) * STEP_Z;

        const re = z + NX * y;
        curSlice[re] = vi;

        if (idxCount + 18 > idxBuf.length) {
          const grownIdx = new Uint32Array(idxBuf.length * 2);
          grownIdx.set(idxBuf);
          idxBuf = grownIdx;
        }

        const isWater = v000 > 0;
        const pushQuad = (a: number, b: number, c: number, d: number): void => {
          if (!isWater) {
            idxBuf[idxCount++] = a;
            idxBuf[idxCount++] = b;
            idxBuf[idxCount++] = c;
            idxBuf[idxCount++] = a;
            idxBuf[idxCount++] = c;
            idxBuf[idxCount++] = d;
          } else {
            idxBuf[idxCount++] = a;
            idxBuf[idxCount++] = c;
            idxBuf[idxCount++] = b;
            idxBuf[idxCount++] = a;
            idxBuf[idxCount++] = d;
            idxBuf[idxCount++] = c;
          }
        };

        if ((v100 > 0) !== isWater && y > 0 && x > 0) {
          pushQuad(vi, curSlice[re - NX]!, prevSlice[re - NX]!, prevSlice[re]!);
        }
        if ((v010 > 0) !== isWater && z > 0 && x > 0) {
          pushQuad(vi, prevSlice[re]!, prevSlice[re - 1]!, curSlice[re - 1]!);
        }
        if ((v001 > 0) !== isWater && z > 0 && y > 0) {
          pushQuad(vi, curSlice[re - 1]!, curSlice[re - 1 - NX]!, curSlice[re - NX]!);
        }
      }
    }
    const tmp = prevSlice;
    prevSlice = curSlice;
    curSlice = tmp;
  }

  const positions = vertBuf.subarray(0, vertCount * 3);
  const indices = idxBuf.subarray(0, idxCount);

  const sampleSDF = (wx: number, wy: number, wz: number): number => {
    const gx = clamp((wx - MIN_X) / STEP_X, 0.001, NX - 1.001);
    const gy = clamp((wy - MIN_Y) / STEP_Y, 0.001, NY - 1.001);
    const gz = clamp((wz - MIN_Z) / STEP_Z, 0.001, NZ - 1.001);
    const ix = gx | 0;
    const iy = gy | 0;
    const iz = gz | 0;
    const tx = gx - ix;
    const ty = gy - iy;
    const tz = gz - iz;

    const base = ix + NX * (iy + NY * iz);
    const d000 = field[base]!;
    const d100 = field[base + 1]!;
    const d010 = field[base + NX]!;
    const d110 = field[base + NX + 1]!;
    const d001 = field[base + sliceStride]!;
    const d101 = field[base + sliceStride + 1]!;
    const d011 = field[base + sliceStride + NX]!;
    const d111 = field[base + sliceStride + NX + 1]!;

    const a = d000 + (d100 - d000) * tx;
    const b = d010 + (d110 - d010) * tx;
    const c = d001 + (d101 - d001) * tx;
    const d = d011 + (d111 - d011) * tx;
    return a + (b - a) * ty + (c + (d - c) * ty - (a + (b - a) * ty)) * tz;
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
