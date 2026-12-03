import * as THREE from 'three';
import { createRng } from '../shared/dailyDive';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalize3(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function hashLattice3(ix: number, iy: number, iz: number): number {
  let h = (Math.imul(ix, 1597334677) ^ Math.imul(iy, 3812015801) ^ Math.imul(iz, 2798796415)) | 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function latticeNoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const sz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const c000 = hashLattice3(ix, iy, iz);
  const c100 = hashLattice3(ix + 1, iy, iz);
  const c010 = hashLattice3(ix, iy + 1, iz);
  const c110 = hashLattice3(ix + 1, iy + 1, iz);
  const c001 = hashLattice3(ix, iy, iz + 1);
  const c101 = hashLattice3(ix + 1, iy, iz + 1);
  const c011 = hashLattice3(ix, iy + 1, iz + 1);
  const c111 = hashLattice3(ix + 1, iy + 1, iz + 1);

  const x00 = lerp(c000, c100, sx);
  const x10 = lerp(c010, c110, sx);
  const x01 = lerp(c001, c101, sx);
  const x11 = lerp(c011, c111, sx);
  return lerp(lerp(x00, x10, sy), lerp(x01, x11, sy), sz);
}

function fbm3(x: number, y: number, z: number, octaves = 3): number {
  let weight = 0.5;
  let total = 0;
  let weightSum = 0;
  let cx = x;
  let cy = y;
  let cz = z;
  for (let oct = 0; oct < octaves; oct++) {
    total += weight * latticeNoise3(cx, cy, cz);
    weightSum += weight;
    // Orthogonal domain rotation + lacunarity shift avoids axial grid alignment
    const nx = (0.8 * cx - 0.6 * cz) * 2.11 + 11.3;
    const ny = cy * 2.11 + 19.7;
    const nz = (0.6 * cx + 0.8 * cz) * 2.11 - 7.9;
    cx = nx;
    cy = ny;
    cz = nz;
    weight *= 0.48;
  }
  return total / (weightSum || 1);
}

function cross3(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): [number, number, number] {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

export class OrganicMeshBuilder {
  positions: number[] = [];
  indices: number[] = [];
  aux: number[] = [];

  v(x: number, y: number, z: number, auxVal = 1): number {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.aux.push(auxVal);
    return idx;
  }

  tri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  sweepRect(
    points: ReadonlyArray<readonly [number, number, number]>,
    widthOrFn: number | ((idx: number) => number),
    heightOrFn: number | ((idx: number) => number),
    upFn?: (pt: readonly [number, number, number], idx: number) => readonly [number, number, number],
    capped = true
  ): void {
    if (points.length < 2) return;
    const cornerSigns: ReadonlyArray<readonly [number, number]> = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ];
    const stationRings: number[][] = [];

    for (let i = 0; i < points.length; i++) {
      const cur = points[i]!;
      const pPrev = points[Math.max(0, i - 1)]!;
      const pNext = points[Math.min(points.length - 1, i + 1)]!;
      const tan = normalize3([pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]]);

      const refUp = upFn ? upFn(cur, i) : [0, 1, 0];
      let side = cross3(refUp[0], refUp[1], refUp[2], tan[0], tan[1], tan[2]);
      if (Math.hypot(side[0], side[1], side[2]) < 1e-5) {
        side = cross3(0, 0, 1, tan[0], tan[1], tan[2]);
      }
      side = normalize3(side);
      const binorm = normalize3(cross3(tan[0], tan[1], tan[2], side[0], side[1], side[2]));

      const w = typeof widthOrFn === 'function' ? widthOrFn(i) : widthOrFn;
      const h = typeof heightOrFn === 'function' ? heightOrFn(i) : heightOrFn;

      const corners: Array<[number, number, number]> = [];
      for (const [su, sv] of cornerSigns) {
        corners.push([
          cur[0] + side[0] * su * w + binorm[0] * sv * h,
          cur[1] + side[1] * su * w + binorm[1] * sv * h,
          cur[2] + side[2] * su * w + binorm[2] * sv * h,
        ]);
      }

      // Duplicate corner vertices per face for crisp timber/beam normals
      const ringVerts: number[] = [];
      for (let edge = 0; edge < 4; edge++) {
        const cA = corners[edge]!;
        const cB = corners[(edge + 1) % 4]!;
        ringVerts.push(this.v(cA[0], cA[1], cA[2], 1), this.v(cB[0], cB[1], cB[2], 1));
      }
      stationRings.push(ringVerts);

      if (capped && (i === 0 || i === points.length - 1)) {
        const cap = corners.map((c) => this.v(c[0], c[1], c[2], 1));
        if (i === 0) {
          this.quad(cap[0]!, cap[3]!, cap[2]!, cap[1]!);
        } else {
          this.quad(cap[0]!, cap[1]!, cap[2]!, cap[3]!);
        }
      }
    }

    for (let i = 0; i < stationRings.length - 1; i++) {
      const aRing = stationRings[i]!;
      const bRing = stationRings[i + 1]!;
      for (let f = 0; f < 4; f++) {
        this.quad(aRing[f * 2]!, aRing[f * 2 + 1]!, bRing[f * 2 + 1]!, bRing[f * 2]!);
      }
    }
  }

  tube(
    points: ReadonlyArray<readonly [number, number, number]>,
    radiusOrFn: number | ((idx: number) => number),
    sides = 6,
    capTip = true,
    aoFn?: (idx: number) => number
  ): void {
    if (points.length < 2) return;
    const rings: number[][] = [];

    // Rotation-minimizing Bishop frame initialized perpendicular to initial tangent
    const tInit = normalize3([
      points[1]![0] - points[0]![0],
      points[1]![1] - points[0]![1],
      points[1]![2] - points[0]![2],
    ]);
    const refAxis: [number, number, number] = Math.abs(tInit[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
    let frameN = normalize3(
      cross3(refAxis[0], refAxis[1], refAxis[2], tInit[0], tInit[1], tInit[2])
    );

    for (let i = 0; i < points.length; i++) {
      const cur = points[i]!;
      const pPrev = points[Math.max(0, i - 1)]!;
      const pNext = points[Math.min(points.length - 1, i + 1)]!;
      const tan = normalize3([pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]]);

      // Project previous normal orthogonal to current tangent
      const proj = frameN[0] * tan[0] + frameN[1] * tan[1] + frameN[2] * tan[2];
      let ortho: [number, number, number] = [
        frameN[0] - tan[0] * proj,
        frameN[1] - tan[1] * proj,
        frameN[2] - tan[2] * proj,
      ];
      if (Math.hypot(ortho[0], ortho[1], ortho[2]) < 1e-5) {
        const alt: [number, number, number] = Math.abs(tan[0]) < 0.85 ? [1, 0, 0] : [0, 0, 1];
        ortho = cross3(alt[0], alt[1], alt[2], tan[0], tan[1], tan[2]);
      }
      frameN = normalize3(ortho);
      const frameB = normalize3(cross3(tan[0], tan[1], tan[2], frameN[0], frameN[1], frameN[2]));

      const rad = typeof radiusOrFn === 'function' ? radiusOrFn(i) : radiusOrFn;
      const ao = aoFn ? aoFn(i) : clamp(0.4 + 0.6 * (i / Math.max(1, points.length - 1)), 0, 1);

      const ring: number[] = [];
      for (let s = 0; s < sides; s++) {
        const phi = (s / sides) * Math.PI * 2;
        const c = Math.cos(phi);
        const sn = Math.sin(phi);
        ring.push(
          this.v(
            cur[0] + (frameN[0] * c + frameB[0] * sn) * rad,
            cur[1] + (frameN[1] * c + frameB[1] * sn) * rad,
            cur[2] + (frameN[2] * c + frameB[2] * sn) * rad,
            ao
          )
        );
      }
      rings.push(ring);
    }

    for (let i = 0; i < rings.length - 1; i++) {
      const rA = rings[i]!;
      const rB = rings[i + 1]!;
      for (let s = 0; s < sides; s++) {
        const sNext = (s + 1) % sides;
        this.quad(rA[s]!, rA[sNext]!, rB[sNext]!, rB[s]!);
      }
    }

    if (capTip && rings.length > 0) {
      const tipPt = points[points.length - 1]!;
      const tipAo = aoFn ? aoFn(points.length - 1) : 1;
      const centerVert = this.v(tipPt[0], tipPt[1], tipPt[2], tipAo);
      const endRing = rings[rings.length - 1]!;
      for (let s = 0; s < sides; s++) {
        this.tri(endRing[s]!, endRing[(s + 1) % sides]!, centerVert);
      }
    }
  }

  toBufferGeometry(auxAttrName = 'aAo'): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute(auxAttrName, new THREE.Float32BufferAttribute(this.aux, 1));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

export function buildErodedRockGeometry(seed: number, detail = 2): THREE.BufferGeometry {
  const rng = createRng(seed ^ 0x4b1d);
  // Seeded triaxial boulder proportions + spherical harmonic lobe weights
  const axX = 0.86 + rng() * 0.34;
  const axY = 0.68 + rng() * 0.24;
  const axZ = 0.84 + rng() * 0.36;
  const lobePhaseA = rng() * Math.PI * 2;
  const lobePhaseB = rng() * Math.PI * 2;
  const strataFreq = 4.5 + rng() * 3.5;
  const noiseShiftX = (rng() - 0.5) * 40;
  const noiseShiftZ = (rng() - 0.5) * 40;

  const geo = new THREE.IcosahedronGeometry(1, detail);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const aoVals = new Float32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i++) {
    const nx = posAttr.getX(i);
    const ny = posAttr.getY(i);
    const nz = posAttr.getZ(i);

    const az = Math.atan2(nz, nx);
    const horiz = Math.hypot(nx, nz);

    // Broad organic boulder silhouette via low-order spherical harmonics
    const harmonic =
      0.14 * Math.cos(az * 2 + lobePhaseA) * horiz * horiz +
      0.10 * Math.sin(az * 3 + lobePhaseB) * horiz * (0.4 + ny * 0.6) -
      0.08 * ny * ny;

    // Ridged limestone erosion crags & sedimentary shelf terraces
    const baseCrag = fbm3(nx * 1.85 + noiseShiftX, ny * 2.1, nz * 1.85 + noiseShiftZ, 3);
    const ridged = 1 - Math.abs(baseCrag * 2 - 1);
    const fineChip = fbm3(nx * 4.4 - noiseShiftZ, ny * 4.4, nz * 4.4 + noiseShiftX, 2) - 0.5;
    const ledge = Math.sin(ny * strataFreq + baseCrag * 2.4) * 0.048;

    const rad = clamp(0.76 + harmonic + ridged * 0.34 + fineChip * 0.18 + ledge, 0.48, 1.32);

    const px = nx * rad * axX;
    let py = ny * rad * axY;
    const pz = nz * rad * axZ;

    // Gently flatten underside so reef boulders nest naturally onto canyon rock/sand
    if (py < -0.46) {
      py = -0.46 + (py + 0.46) * 0.35;
    }

    posAttr.setXYZ(i, px, py, pz);
    aoVals[i] = clamp(0.38 + ridged * 0.44 + (ny * 0.5 + 0.5) * 0.22, 0.25, 1.0);
  }

  geo.setAttribute('aAo', new THREE.BufferAttribute(aoVals, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildPebbleGeometry(seed: number): THREE.BufferGeometry {
  return buildErodedRockGeometry(seed, 1);
}

export function buildCoralBranchGeometry(seed: number, isFan = false): THREE.BufferGeometry {
  const rng = createRng(seed ^ 0x7c3e);
  const builder = new OrganicMeshBuilder();
  const GOLDEN_ANGLE = 2.39996323;

  const sprout = (
    basePt: readonly [number, number, number],
    heading: readonly [number, number, number],
    baseRad: number,
    spanLen: number,
    tier: number,
    maxTier: number
  ): void => {
    const segs = tier >= 2 ? 3 : 2;
    const spine: Array<[number, number, number]> = [[basePt[0], basePt[1], basePt[2]]];
    let curPt: [number, number, number] = [basePt[0], basePt[1], basePt[2]];
    let dir: [number, number, number] = normalize3([heading[0], heading[1], heading[2]]);

    // Gently upward-curving phototropic coral stem
    const bendX = (rng() - 0.5) * 0.45;
    const bendZ = isFan ? (rng() - 0.5) * 0.08 : (rng() - 0.5) * 0.45;
    for (let k = 1; k <= segs; k++) {
      const t = k / segs;
      dir = normalize3([
        dir[0] + bendX * 0.30 + (rng() - 0.5) * 0.18,
        dir[1] + 0.18 * (1 - t * 0.4),
        dir[2] + bendZ * 0.30 + (rng() - 0.5) * (isFan ? 0.04 : 0.18),
      ]);
      const step = spanLen / segs;
      curPt = [curPt[0] + dir[0] * step, curPt[1] + dir[1] * step, curPt[2] + dir[2] * step];
      spine.push(curPt);
    }

    // Rounded bulbous polyp tip on terminal twigs
    if (tier === 0) {
      spine.push([
        curPt[0] + dir[0] * baseRad * 1.15,
        curPt[1] + dir[1] * baseRad * 1.15,
        curPt[2] + dir[2] * baseRad * 1.15,
      ]);
    }

    const tierFrac = 1 - tier / (maxTier + 1);
    const radialSides = isFan ? 4 : tier >= 1 ? 5 : 4;
    builder.tube(
      spine,
      (idx) => {
        const f = idx / Math.max(1, spine.length - 1);
        if (tier === 0 && idx === spine.length - 1) return baseRad * 0.48;
        return baseRad * lerp(1.0, 0.64, f);
      },
      radialSides,
      true,
      (idx) => clamp(0.28 + 0.72 * (tierFrac * 0.7 + (idx / Math.max(1, spine.length - 1)) * 0.3), 0.2, 1.0)
    );

    if (tier > 0) {
      const forkCount = tier === maxTier ? 3 : 2;
      const baseAz = rng() * Math.PI * 2;
      for (let f = 0; f < forkCount; f++) {
        const az = baseAz + f * GOLDEN_ANGLE + (rng() - 0.5) * 0.35;
        const spread = isFan ? 0.55 + rng() * 0.35 : 0.48 + rng() * 0.42;
        const nextHeading = normalize3(
          isFan
            ? [
                dir[0] + (f % 2 === 0 ? -1 : 1) * spread * (0.7 + rng() * 0.4),
                dir[1] + 0.24 + rng() * 0.32,
                dir[2] + (rng() - 0.5) * 0.14,
              ]
            : [
                dir[0] + Math.cos(az) * spread,
                dir[1] + 0.22 + rng() * 0.35,
                dir[2] + Math.sin(az) * spread,
              ]
        );
        const attachPt = spine[Math.max(1, segs - (f === 2 ? 1 : 0))]!;
        sprout(attachPt, nextHeading, baseRad * 0.72, spanLen * 0.78, tier - 1, maxTier);
      }
    }
  };

  const rootCount = isFan ? 1 : 2;
  const startTier = isFan ? 3 : 2;
  for (let r = 0; r < rootCount; r++) {
    const rootAng = (r / rootCount) * Math.PI * 2 + rng() * 0.6;
    const offsetR = isFan ? 0 : 0.05 + rng() * 0.05;
    sprout(
      [Math.cos(rootAng) * offsetR, 0, Math.sin(rootAng) * offsetR],
      normalize3([
        Math.cos(rootAng) * (isFan ? 0.12 : 0.35),
        1.0,
        isFan ? 0 : Math.sin(rootAng) * 0.35,
      ]),
      isFan ? 0.062 : 0.092,
      isFan ? 0.54 : 0.58,
      startTier,
      startTier
    );
  }

  return builder.toBufferGeometry('aAo');
}

export function buildTubeSpongeGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed ^ 0x3f91);
  const builder = new OrganicMeshBuilder();
  const chimneyCount = 6 + Math.floor(rng() * 2);
  const radialSegs = 8;
  const GOLDEN = 2.39996323;

  // Clustered organ-pipe chimneys with fluted outer ribs and recessed osculum throats
  for (let c = 0; c < chimneyCount; c++) {
    const theta = c * GOLDEN + rng() * 0.35;
    const clusterR = c === 0 ? 0.03 : 0.10 + Math.sqrt(c / chimneyCount) * 0.22;
    const height = lerp(0.52, 1.24, c === 0 ? 0.85 : rng());
    const radius = lerp(0.082, 0.135, rng());
    const leanMag = lerp(0.08, 0.28, rng());
    const fluteCount = 5 + (c % 3);

    const bx = Math.cos(theta) * clusterR;
    const bz = Math.sin(theta) * clusterR;
    const lx = Math.cos(theta) * leanMag;
    const lz = Math.sin(theta) * leanMag;

    // Profile rings: base -> mid-body -> flared crown -> recessed inner lip
    const ringSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [0.0, 0.78, 0.32, 0.04],
      [0.48, 0.98, 0.68, 0.09],
      [0.98, 1.10, 0.96, 0.08],
      [0.86, 0.56, 0.22, 0.0],
    ];

    const rings: number[][] = [];
    for (const [hFrac, radMul, aoVal, fluteAmp] of ringSpecs) {
      const cx = bx + lx * hFrac * hFrac * height;
      const cy = height * hFrac;
      const cz = bz + lz * hFrac * hFrac * height;
      const ring: number[] = [];
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2;
        const rib = 1 + fluteAmp * Math.cos(fluteCount * a + hFrac * 2.2);
        const rHere = radius * radMul * rib;
        ring.push(builder.v(cx + Math.cos(a) * rHere, cy, cz + Math.sin(a) * rHere, aoVal));
      }
      rings.push(ring);
    }

    for (let r = 0; r < rings.length - 1; r++) {
      const r0 = rings[r]!;
      const r1 = rings[r + 1]!;
      for (let s = 0; s < radialSegs; s++) {
        const next = (s + 1) % radialSegs;
        builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
      }
    }

    // Close deep shaded chimney throat floor
    const throatPt = [bx + lx * 0.5 * height, height * 0.58, bz + lz * 0.5 * height] as const;
    const pitCenter = builder.v(throatPt[0], throatPt[1], throatPt[2], 0.05);
    const innerRing = rings[rings.length - 1]!;
    for (let s = 0; s < radialSegs; s++) {
      builder.tri(innerRing[s]!, pitCenter, innerRing[(s + 1) % radialSegs]!);
    }
  }

  return builder.toBufferGeometry('aAo');
}

export function buildBarrelSpongeGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed ^ 0x61a3);
  const builder = new OrganicMeshBuilder();
  const segs = 12;
  const buttresses = 9 + Math.floor(rng() * 4);
  const phase = rng() * Math.PI * 2;
  const maxHeight = 0.86 + rng() * 0.18;
  const bellyRadius = 0.44 + rng() * 0.08;

  // Parametric barrel exterior + rounded crater rim + deep concave chalice bowl
  const steps: Array<{ r: number; y: number; ao: number; ribScale: number }> = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const swell = Math.sin(t * Math.PI * 0.82 + 0.35);
    steps.push({
      r: bellyRadius * (0.64 + 0.42 * swell),
      y: maxHeight * t,
      ao: clamp(0.36 + t * 0.64, 0.35, 1.0),
      ribScale: 0.06 + 0.07 * Math.sin(t * Math.PI),
    });
  }
  // Curved lip dipping into deep interior hollow
  steps.push({ r: bellyRadius * 0.62, y: maxHeight * 0.96, ao: 0.72, ribScale: 0.025 });
  steps.push({ r: bellyRadius * 0.46, y: maxHeight * 0.68, ao: 0.28, ribScale: 0.01 });
  steps.push({ r: bellyRadius * 0.24, y: maxHeight * 0.30, ao: 0.08, ribScale: 0.0 });

  const rings: number[][] = [];
  for (const st of steps) {
    const ring: number[] = [];
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sz = Math.sin(ang);
      const ridge = st.ribScale * Math.sin(buttresses * ang + st.y * 3.1 + phase);
      const bump = 0.09 * (fbm3(cx * 1.9 + phase, st.y * 2.8, sz * 1.9, 2) - 0.5);
      const rFin = st.r * (1 + ridge + bump);
      ring.push(builder.v(cx * rFin, st.y, sz * rFin, st.ao));
    }
    rings.push(ring);
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
    }
  }

  // Seal inner cup bottom
  const bottomIdx = builder.v(0, maxHeight * 0.24, 0, 0.04);
  const lastRing = rings[rings.length - 1]!;
  for (let s = 0; s < segs; s++) {
    builder.tri(lastRing[s]!, bottomIdx, lastRing[(s + 1) % segs]!);
  }

  return builder.toBufferGeometry('aAo');
}

export function buildShipwreckGeometry(): THREE.BufferGeometry {
  // Original sunken 17th-century coastal galleon wreck (~28.5m long along X)
  // Designed to match existing hull & mast colliders in oceanWorld.ts
  const rng = createRng(9127);
  const builder = new OrganicMeshBuilder();

  const BOW_X = 14.2;
  const STERN_X = -14.2;
  const MAX_BEAM = 4.65;
  const KEEL_DEPTH = 6.2;

  // Parametric waterline beam: sleek pointed bow (+X), fuller rounded transom stern (-X)
  const halfBeamAt = (x: number): number => {
    const u = clamp(x / BOW_X, -1, 1);
    if (u >= 0) {
      return MAX_BEAM * Math.cos(u * Math.PI * 0.495) * (1 - 0.14 * u * u);
    }
    const back = -u;
    return MAX_BEAM * (0.58 + 0.42 * Math.cos(back * Math.PI * 0.5)) * Math.pow(1 - back * 0.34, 0.45);
  };

  // Sheer line rises sharply at aft quarterdeck castle (-X) and gracefully toward prow (+X)
  const deckSheerAt = (x: number): number => {
    const u = clamp(x / BOW_X, -1, 1);
    const quarterLift = u < -0.25 ? Math.pow((-u - 0.25) / 0.75, 1.8) * 3.1 : 0;
    const forecastleLift = u > 0.35 ? Math.pow((u - 0.35) / 0.65, 1.9) * 2.1 : 0;
    return 0.55 + quarterLift + forecastleLift;
  };

  // Keel rises slightly at bow stem and stern skeg
  const keelYAt = (x: number): number => {
    const u = clamp(x / BOW_X, -1, 1);
    const bowCurve = u > 0.62 ? Math.pow((u - 0.62) / 0.38, 2.2) * 3.4 : 0;
    const sternCurve = u < -0.72 ? Math.pow((-u - 0.72) / 0.28, 2.0) * 1.6 : 0;
    return -KEEL_DEPTH + bowCurve + sternCurve;
  };

  // Cross-section point: s in [-1..+1] sweeps from port gunwale (-1) through keel (0) to starboard (+1)
  const hullSurface = (x: number, s: number, shellOut = 0): [number, number, number] => {
    const absS = Math.abs(s);
    const beam = halfBeamAt(x) + shellOut;
    const yTop = deckSheerAt(x);
    const yBot = keelYAt(x) - shellOut * 0.7;
    // Tumblehome galleon section: broad rounded bilge narrowing subtly near upper rail
    const bilgeCurve = Math.sin(absS * Math.PI * 0.52);
    const tumblehome = 1 - 0.08 * Math.pow(Math.max(0, absS - 0.65) / 0.35, 2);
    const yFrac = Math.pow(absS, 1.55);
    return [x, lerp(yBot, yTop, yFrac), Math.sign(s) * beam * bilgeCurve * tumblehome];
  };

  const verticalUp = (): readonly [number, number, number] => [0, 1, 0];

  // 1. Heavy oak keel + curved stempost prow
  const keelSpine: Array<[number, number, number]> = [];
  for (let i = 0; i <= 32; i++) {
    const x = lerp(STERN_X - 0.4, BOW_X + 1.4, i / 32);
    const prowLift = x > BOW_X - 1.5 ? Math.pow((x - (BOW_X - 1.5)) / 2.9, 2.1) * 5.2 : 0;
    keelSpine.push([x, keelYAt(x) - 0.22 + prowLift, 0]);
  }
  builder.sweepRect(keelSpine, 0.56, 0.92, verticalUp);

  // 2. Curved structural hull frames (ribs), some weathered/broken along port side
  for (let x = STERN_X + 0.9; x <= BOW_X - 0.8; x += 0.92) {
    const portLimit = x > -5 && x < 2 && rng() < 0.45 ? -0.58 - rng() * 0.25 : -1.0;
    const stbdLimit = x > 3 && x < 9 && rng() < 0.35 ? 0.62 + rng() * 0.22 : 1.0;
    const framePts: Array<[number, number, number]> = [];
    for (let k = 0; k <= 12; k++) {
      framePts.push(hullSurface(x, lerp(portLimit, stbdLimit, k / 12), -0.04));
    }
    builder.sweepRect(framePts, 0.22, 0.28, (pt) =>
      normalize3([0, pt[1] + 2.4, pt[2] * 1.15])
    );
  }

  // 3. Double-sided carvel timber hull planking with storm-torn swim-through wounds
  const isPlankMissing = (x: number, sMid: number): boolean => {
    // Amidships port hull breach & starboard upper tear
    const portBreach = Math.hypot((x + 1.8) / 3.4, (sMid + 0.62) / 0.34);
    const stbdBreach = Math.hypot((x - 5.2) / 2.5, (sMid - 0.68) / 0.28);
    const sternCrack = Math.hypot((x + 9.4) / 2.2, (sMid - 0.42) / 0.26);
    const splinter = 0.22 * Math.sin(x * 2.4 + sMid * 11.0);
    return portBreach < 1.0 + splinter || stbdBreach < 1.0 - splinter || sternCrack < 0.95 + splinter * 0.7;
  };

  const strakeRows = 12;
  const xGrid: number[] = [];
  for (let x = STERN_X + 0.4; x <= BOW_X - 0.3; x += 0.95) xGrid.push(x);

  for (let row = 0; row < strakeRows; row++) {
    const s0 = lerp(-0.98, 0.98, row / strakeRows);
    const s1 = lerp(-0.98, 0.98, (row + 1) / strakeRows);
    const sMid = (s0 + s1) * 0.5;
    let prev: [number, number, number, number] | null = null;
    for (const x of xGrid) {
      const outA = hullSurface(x, s0, 0.20);
      const outB = hullSurface(x, s1, 0.20);
      const inA = hullSurface(x, s0, 0.04);
      const inB = hullSurface(x, s1, 0.04);
      const ring: [number, number, number, number] = [
        builder.v(outA[0], outA[1], outA[2]),
        builder.v(outB[0], outB[1], outB[2]),
        builder.v(inA[0], inA[1], inA[2]),
        builder.v(inB[0], inB[1], inB[2]),
      ];
      if (prev && !isPlankMissing(x - 0.48, sMid)) {
        builder.quad(prev[0], ring[0], ring[1], prev[1]);
        builder.quad(prev[2], prev[3], ring[3], ring[2]);
      }
      prev = ring;
    }
  }

  // 4. Flat timber transom bulkhead & stern gallery railing at -X
  const transomTop = deckSheerAt(STERN_X + 0.4);
  for (let y = -2.8; y <= transomTop + 1.2; y += 0.78) {
    const halfW = clamp(halfBeamAt(STERN_X + 0.5) * (0.58 + 0.42 * ((y + 3.2) / 7.5)), 1.3, 3.3);
    if (rng() < 0.88) {
      builder.sweepRect(
        [
          [STERN_X + 0.45, y, -halfW],
          [STERN_X + 0.45, y, halfW],
        ],
        0.72,
        0.16,
        () => [1, 0, 0]
      );
    }
  }

  // 5. Gunwale rails & quarterdeck bulwarks
  for (const side of [-1, 1] as const) {
    const rail: Array<[number, number, number]> = [];
    for (let x = STERN_X + 0.6; x <= BOW_X - 0.6; x += 1.1) {
      rail.push(hullSurface(x, side * 0.99, 0.16));
    }
    builder.sweepRect(rail, 0.34, 0.28, verticalUp);

    // Aft quarterdeck rail posts & upper cap rail
    const qRail: Array<[number, number, number]> = [];
    for (let x = STERN_X + 0.6; x <= STERN_X + 7.2; x += 1.1) {
      const p = hullSurface(x, side * 0.97, 0.12);
      qRail.push([p[0], p[1] + 1.35, p[2]]);
    }
    builder.sweepRect(qRail, 0.24, 0.22, verticalUp);
  }

  // 6. Transverse deck beams & weathered longitudinal deck planks (leaving central cargo hatch open)
  for (let x = STERN_X + 2.2; x <= BOW_X - 2.2; x += 2.3) {
    const bw = halfBeamAt(x) * 0.94;
    const dy = deckSheerAt(x) - 0.24;
    builder.sweepRect(
      [
        [x, dy, -bw],
        [x, dy + 0.12, 0],
        [x, dy, bw],
      ],
      0.26,
      0.24,
      verticalUp
    );
  }

  for (let z = -3.2; z <= 3.2; z += 0.68) {
    let cursor = STERN_X + 1.2;
    while (cursor < BOW_X - 2.8) {
      const segLen = 3.2 + rng() * 4.5;
      const segEnd = Math.min(cursor + segLen, BOW_X - 2.6);
      const hitsCargoHatch = Math.abs(z) < 1.35 && cursor < 3.0 && segEnd > -1.8;
      if (!hitsCargoHatch && rng() < 0.64) {
        const plankPts: Array<[number, number, number]> = [];
        for (let px = cursor; px <= segEnd; px += 1.1) {
          if (halfBeamAt(px) > Math.abs(z) + 0.45) {
            plankPts.push([px, deckSheerAt(px) - 0.04, z]);
          }
        }
        if (plankPts.length >= 2) {
          builder.sweepRect(plankPts, 0.56, 0.08, verticalUp);
        }
      }
      cursor = segEnd + 0.7 + rng() * 2.1;
    }
  }

  // 7. Canted Foremast (x ≈ 6) with twin yardarms + crow's nest, broken Mainmast (x ≈ -3), and Bowsprit
  builder.tube(
    [
      [6.0, -4.4, 0],
      [6.2, 1.2, 0.1],
      [6.5, 7.6, 0.45],
      [6.8, 13.6, 0.85],
    ],
    (i) => 0.40 - i * 0.065,
    8,
    true
  );
  // Foremast lower & upper yardarms
  builder.tube(
    [
      [6.55, 8.6, -4.9],
      [6.55, 8.8, 0.45],
      [6.55, 8.3, 5.2],
    ],
    0.17,
    6,
    true
  );
  builder.tube(
    [
      [6.72, 12.1, -3.1],
      [6.72, 12.2, 0.75],
      [6.72, 11.9, 3.6],
    ],
    0.13,
    6,
    true
  );
  // Crow's nest fighting top ring on foremast
  builder.sweepRect(
    [
      [5.5, 10.2, -0.5],
      [7.6, 10.2, -0.5],
      [7.6, 10.2, 1.5],
      [5.5, 10.2, 1.5],
      [5.5, 10.2, -0.5],
    ],
    0.26,
    0.34,
    verticalUp
  );

  // Splintered mainmast leaning starboard
  builder.tube(
    [
      [-3.0, -4.5, 0],
      [-3.3, 0.8, 0.35],
      [-4.0, 5.4, 1.25],
      [-5.0, 8.8, 2.35],
    ],
    (i) => 0.46 - i * 0.065,
    8,
    true
  );

  // Projecting bowsprit spar at prow
  builder.tube(
    [
      [BOW_X - 1.2, 1.6, 0],
      [BOW_X + 3.2, 3.4, 0.1],
      [BOW_X + 7.2, 5.1, 0.2],
    ],
    (i) => 0.28 - i * 0.06,
    7,
    true
  );

  return builder.toBufferGeometry('aAo');
}

export function buildMantaRayGeometry(): THREE.BufferGeometry {
  // Original pelagic manta ray lofted with NACA-0014 symmetric hydrofoil sections
  // `aSpan` stores normalized span position in [-1..+1] for wingbeat undulation.
  const builder = new OrganicMeshBuilder();
  const spanCount = 58;
  const chordCount = 18;
  const wingRings: number[][] = [];

  for (let i = 0; i <= spanCount; i++) {
    const s = (i / spanCount) * 2 - 1;
    const absS = Math.abs(s);

    // Swept kite-wing planform: blunt broad mouth between cephalic lobes, swept sickle wingtips
    const mouthNotch = 0.065 * Math.cos(Math.min(absS / 0.14, 1) * Math.PI * 0.5);
    const shoulderCurve = 0.055 * Math.sin(clamp((absS - 0.06) / 0.18, 0, 1) * Math.PI);
    const leadZ = 0.49 - 0.69 * Math.pow(absS, 1.28) - mouthNotch + shoulderCurve - 0.07 * Math.pow(absS, 4);
    const trailZ = -0.47 + 0.31 * Math.pow(absS, 0.85) - 0.09 * Math.pow(absS, 3.6);
    const chord = Math.max(0.012, leadZ - trailZ);

    // Dorsal spinal dome + sleek hydrofoil taper toward wingtips
    const bodyCore = 0.115 * Math.cos(Math.min(absS / 0.34, 1) * Math.PI * 0.5);
    const wingThick = 0.075 * Math.pow(1 - absS, 1.2) + 0.005 + Math.max(0, bodyCore);

    const ring: number[] = [];
    for (let k = 0; k < chordCount; k++) {
      // Parameterize around airfoil perimeter: theta 0 = leading edge, PI = trailing edge
      const theta = (k / chordCount) * Math.PI * 2;
      const xc = 0.5 * (1 - Math.cos(theta)); // 0 at leading edge -> 1 at trailing edge
      const sideSign = Math.sin(theta) >= 0 ? 1 : -1;
      // NACA 4-digit thickness distribution (scaled to unit peak ~ 1.0)
      const naca =
        5.0 *
        (0.2969 * Math.sqrt(Math.max(xc, 1e-4)) -
          0.126 * xc -
          0.3516 * xc * xc +
          0.2843 * xc * xc * xc -
          0.1015 * xc * xc * xc * xc);
      const camber = 0.018 * Math.sin(xc * Math.PI) * (1 - absS * 0.6);
      const py = sideSign * wingThick * naca + camber;
      const pz = leadZ - xc * chord;
      ring.push(builder.v(s, py, pz, s));
    }
    wingRings.push(ring);
  }

  for (let i = 0; i < spanCount; i++) {
    const r0 = wingRings[i]!;
    const r1 = wingRings[i + 1]!;
    for (let k = 0; k < chordCount; k++) {
      const kNext = (k + 1) % chordCount;
      builder.quad(r0[k]!, r1[k]!, r1[kNext]!, r0[kNext]!);
    }
  }

  // Slender tapering whip tail (aSpan = 0)
  const tailSpine: Array<[number, number, number]> = [];
  for (let i = 0; i <= 9; i++) {
    const f = i / 9;
    tailSpine.push([0, -0.01 * f, -0.40 - f * 1.55]);
  }
  const tailStart = builder.positions.length / 3;
  builder.tube(tailSpine, (idx) => 0.022 * Math.pow(1 - idx / 9.4, 1.25), 5, true);
  for (let i = tailStart; i < builder.aux.length; i++) builder.aux[i] = 0;

  // Small triangular dorsal fin above tail root
  const df0 = builder.v(0, 0.02, -0.34, 0);
  const df1 = builder.v(0, 0.095, -0.45, 0);
  const df2 = builder.v(0, 0.01, -0.50, 0);
  builder.tri(df0, df1, df2);
  builder.tri(df0, df2, df1);

  // Twin curved cephalic feeding fins flanking the mouth
  for (const side of [-1, 1] as const) {
    const hornStart = builder.positions.length / 3;
    builder.tube(
      [
        [side * 0.13, -0.015, 0.44],
        [side * 0.145, -0.042, 0.56],
        [side * 0.125, -0.082, 0.67],
        [side * 0.088, -0.118, 0.73],
      ],
      (idx) => 0.044 * (1 - idx * 0.22),
      6,
      true
    );
    for (let i = hornStart; i < builder.aux.length; i++) builder.aux[i] = side * 0.11;
  }

  return builder.toBufferGeometry('aSpan');
}

export function buildFishGeometry(): THREE.BufferGeometry {
  // Original streamlined reef fish: 7-station elliptical fusiform body + forked crescent tail & fins
  const builder = new OrganicMeshBuilder();
  const stations: ReadonlyArray<readonly [number, number, number]> = [
    [0.47, 0.012, 0.010],
    [0.36, 0.105, 0.044],
    [0.18, 0.168, 0.066],
    [-0.02, 0.152, 0.056],
    [-0.18, 0.096, 0.034],
    [-0.31, 0.040, 0.016],
    [-0.36, 0.026, 0.010],
  ];
  const radialSegs = 8;
  const rings: number[][] = [];

  for (const [x, halfH, halfW] of stations) {
    const ring: number[] = [];
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      ring.push(builder.v(x, Math.sin(a) * halfH, Math.cos(a) * halfW));
    }
    rings.push(ring);
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs;
      builder.quad(r0[s]!, r0[next]!, r1[next]!, r1[s]!);
    }
  }

  // Crescent forked caudal tail fin
  const tRoot = builder.v(-0.34, 0, 0);
  const tNotch = builder.v(-0.46, 0, 0);
  const tTopMid = builder.v(-0.49, 0.11, 0);
  const tTopTip = builder.v(-0.61, 0.22, 0);
  const tBotMid = builder.v(-0.49, -0.11, 0);
  const tBotTip = builder.v(-0.61, -0.22, 0);
  builder.tri(tRoot, tTopTip, tTopMid);
  builder.tri(tRoot, tTopMid, tNotch);
  builder.tri(tRoot, tNotch, tBotMid);
  builder.tri(tRoot, tBotMid, tBotTip);

  // Swept dorsal fin & ventral anal fin
  const d0 = builder.v(0.16, 0.145, 0);
  const d1 = builder.v(-0.04, 0.285, 0);
  const d2 = builder.v(-0.20, 0.095, 0);
  builder.tri(d0, d1, d2);

  const a0 = builder.v(-0.06, -0.12, 0);
  const a1 = builder.v(-0.18, -0.20, 0);
  const a2 = builder.v(-0.25, -0.06, 0);
  builder.tri(a0, a2, a1);

  // Paired swept pectoral fins
  for (const side of [-1, 1] as const) {
    const p0 = builder.v(0.15, -0.025, side * 0.052);
    const p1 = builder.v(-0.03, -0.095, side * 0.215);
    const p2 = builder.v(-0.08, -0.02, side * 0.038);
    builder.tri(p0, p1, p2);
  }

  return builder.toBufferGeometry('aAo');
}

export function buildKelpStripGeometry(rows = 7): THREE.BufferGeometry {
  const segRows = Math.max(2, rows);
  const pos: number[] = [];
  const uvArr: number[] = [];
  const idx: number[] = [];

  for (let r = 0; r < segRows; r++) {
    const t = r / (segRows - 1);
    // Concentrate segments smoothly along mid-to-tip arch where blades flex most
    const vCoord = t * (0.45 + 0.55 * t);
    pos.push(-1, vCoord, 0, 1, vCoord, 0);
    uvArr.push(-1, vCoord, 1, vCoord);
  }

  for (let r = 0; r < segRows - 1; r++) {
    const row0 = r * 2;
    const row1 = row0 + 2;
    idx.push(row0, row0 + 1, row1, row0 + 1, row1 + 1, row1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idx);
  return geo;
}

export function buildStoneArchMonumentGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  builder.tube(
    [
      [0, -0.5, 0],
      [0, 3.5, 0.2],
      [-0.5, 8.2, 0.4],
      [-3.8, 12.6, 0.2],
      [-7.2, 14.2, -0.4],
    ],
    (i) => 2.2 - i * 0.36,
    10,
    true
  );
  builder.tube(
    [
      [0, -0.5, 0],
      [0, 3.5, 0.2],
      [0.5, 8.2, 0.4],
      [3.8, 12.6, 0.2],
      [7.2, 14.2, -0.4],
    ],
    (i) => 2.2 - i * 0.36,
    10,
    true
  );
  for (const side of [-1, 1] as const) {
    for (let r = 0; r < 3; r++) {
      const zOff = 6 + r * 6.5;
      const ribPts: Array<[number, number, number]> = [];
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * Math.PI * 0.56;
        ribPts.push([
          side * (10.5 - Math.cos(a) * 5.2),
          Math.sin(a) * 10.5 - 0.5,
          zOff,
        ]);
      }
      builder.tube(ribPts, (i) => 0.72 - i * 0.08, 8, true);
    }
  }
  return builder.toBufferGeometry('aAo');
}

export function buildDolphinGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();

  const stations: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.86, -0.04, 0.015, 0.015, 0.0],
    [0.72, -0.02, 0.045, 0.038, 0.0],
    [0.56, 0.04, 0.095, 0.095, 0.0],
    [0.34, 0.03, 0.165, 0.175, 0.04],
    [0.06, 0.02, 0.19, 0.21, 0.12],
    [-0.24, 0.01, 0.145, 0.165, 0.34],
    [-0.54, 0.0, 0.075, 0.095, 0.64],
    [-0.78, 0.0, 0.035, 0.048, 0.88],
  ];

  const radial = 12;
  const rings: number[][] = [];
  for (const [z, yc, hw, hh, flex] of stations) {
    const ring: number[] = [];
    for (let s = 0; s < radial; s++) {
      const ang = (s / radial) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const yScale = sn > 0 ? hh * 1.08 : hh * 0.92;
      ring.push(builder.v(cs * hw, yc + sn * yScale, z, flex));
    }
    rings.push(ring);
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < radial; s++) {
      const next = (s + 1) % radial;
      builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
    }
  }

  const tipVert = builder.v(0, -0.04, 0.9, 0);
  const firstRing = rings[0]!;
  for (let s = 0; s < radial; s++) {
    builder.tri(firstRing[(s + 1) % radial]!, firstRing[s]!, tipVert);
  }

  const dfRootF = builder.v(0, 0.21, 0.14, 0.1);
  const dfPeak = builder.v(0, 0.44, -0.14, 0.24);
  const dfNotch = builder.v(0, 0.32, -0.22, 0.32);
  const dfRootB = builder.v(0, 0.17, -0.18, 0.3);
  builder.tri(dfRootF, dfPeak, dfNotch);
  builder.tri(dfRootF, dfNotch, dfRootB);

  for (const side of [-1, 1] as const) {
    const pfBaseF = builder.v(side * 0.14, -0.06, 0.24, 0.05);
    const pfTip = builder.v(side * 0.39, -0.19, -0.03, 0.12);
    const pfTrail = builder.v(side * 0.24, -0.12, -0.1, 0.18);
    const pfBaseB = builder.v(side * 0.13, -0.07, 0.06, 0.12);
    builder.tri(pfBaseF, pfTip, pfTrail);
    builder.tri(pfBaseF, pfTrail, pfBaseB);
  }

  const flBase = builder.v(0, 0, -0.75, 0.88);
  const flMid = builder.v(0, 0, -0.9, 0.98);
  const flTipL = builder.v(-0.36, 0.01, -1.03, 1.05);
  const flTipR = builder.v(0.36, 0.01, -1.03, 1.05);
  builder.tri(flBase, flTipL, flMid);
  builder.tri(flBase, flMid, flTipR);

  return builder.toBufferGeometry('aFlex');
}

export function buildSubmarineGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const R = 3.0;
  const segs = 16;

  const addHullSection = (xStations: ReadonlyArray<number>, radFn: (x: number) => number): void => {
    const rings: number[][] = [];
    for (const x of xStations) {
      const rad = radFn(x);
      const ring: number[] = [];
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        ring.push(builder.v(x, Math.sin(ang) * rad, Math.cos(ang) * rad, 0.85));
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i]!;
      const r1 = rings[i + 1]!;
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
      }
    }
  };

  // Forward pressure hull section (+4.2 .. +15.8)
  addHullSection([4.2, 6.5, 9.0, 11.8, 13.8, 15.1, 15.8], (x) => {
    if (x <= 11.8) return R;
    const u = clamp((x - 11.8) / 4.2, 0, 1);
    return Math.max(0.25, R * Math.sqrt(Math.max(0, 1 - u * u)));
  });

  // Aft stern section (-15.8 .. -4.2)
  addHullSection([-15.8, -14.2, -12.0, -9.2, -6.5, -4.2], (x) => {
    if (x >= -9.2) return R;
    const u = clamp((-9.2 - x) / 6.8, 0, 1);
    return Math.max(0.28, R * (1 - u * 0.86));
  });

  // Center pass-through open steel ribs (-3.6 .. +3.6)
  for (const rx of [-3.6, -1.8, 0, 1.8, 3.6]) {
    const ribPts: Array<[number, number, number]> = [];
    for (let k = 0; k <= 12; k++) {
      const a = lerp(-Math.PI * 0.2, Math.PI * 1.2, k / 12);
      ribPts.push([rx, Math.sin(a) * (R + 0.14), Math.cos(a) * (R + 0.14)]);
    }
    builder.tube(ribPts, 0.24, 6, true);
  }

  builder.sweepRect(
    [
      [-14.5, -R + 0.2, 0],
      [-5, -R + 0.15, 0],
      [0, -R + 0.1, 0],
      [5, -R + 0.15, 0],
      [14.5, -R + 0.2, 0],
    ],
    0.9,
    0.55
  );

  for (const side of [-1, 1] as const) {
    builder.sweepRect(
      [
        [-10, R + 0.15, side * 1.15],
        [-4.2, R + 0.25, side * 1.15],
      ],
      0.55,
      0.35
    );
    builder.sweepRect(
      [
        [4.2, R + 0.25, side * 1.15],
        [12, R + 0.15, side * 1.15],
      ],
      0.55,
      0.35
    );
  }

  builder.sweepRect(
    [
      [5.5, R - 0.2, 0],
      [6.2, R + 2.6, 0],
      [7.8, R + 2.7, 0],
      [8.6, R - 0.2, 0],
    ],
    2.4,
    1.55
  );
  builder.tube(
    [
      [7.4, R + 2.6, 0],
      [7.4, R + 4.9, 0],
      [8.2, R + 5.1, 0.25],
    ],
    0.16,
    8,
    true
  );

  builder.sweepRect(
    [
      [12.2, 0.2, -4.6],
      [12.2, 0.2, 4.6],
    ],
    0.9,
    0.18
  );
  builder.sweepRect(
    [
      [-13.8, -3.4, 0],
      [-13.8, 3.4, 0],
    ],
    1.1,
    0.22
  );
  for (let b = 0; b < 4; b++) {
    const a = b * Math.PI * 0.5 + 0.4;
    builder.sweepRect(
      [
        [-15.8, 0, 0],
        [-16.1, Math.sin(a) * 1.75, Math.cos(a) * 1.75],
      ],
      0.48,
      0.12
    );
  }

  return builder.toBufferGeometry('aAo');
}

export function buildCrashedPlaneReefGeometry(): THREE.BufferGeometry {
  // Original coral-encrusted sunken vintage twin-prop aircraft (~20m fuselage along X, ~24m wingspan along Z)
  const builder = new OrganicMeshBuilder();
  const segs = 14;

  const addTubeSection = (
    stations: ReadonlyArray<{ x: number; yc: number; rw: number; rh: number; ao: number }>,
    capStart: boolean,
    capEnd: boolean
  ): void => {
    const rings: number[][] = [];
    for (const st of stations) {
      const ring: number[] = [];
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        // Subtle hull weathering dent ripples
        const dent = 1 + 0.04 * Math.sin(st.x * 1.3 + ang * 3.0);
        ring.push(builder.v(st.x, st.yc + sn * st.rh * dent, cs * st.rw * dent, st.ao));
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i]!;
      const r1 = rings[i + 1]!;
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
      }
    }
    if (capStart && rings.length > 0) {
      const st = stations[0]!;
      const cIdx = builder.v(st.x - 0.12, st.yc, 0, st.ao * 0.8);
      const r = rings[0]!;
      for (let s = 0; s < segs; s++) {
        builder.tri(r[s]!, r[(s + 1) % segs]!, cIdx);
      }
    }
    if (capEnd && rings.length > 0) {
      const st = stations[stations.length - 1]!;
      const cIdx = builder.v(st.x + 0.14, st.yc, 0, st.ao * 0.9);
      const r = rings[rings.length - 1]!;
      for (let s = 0; s < segs; s++) {
        builder.tri(r[(s + 1) % segs]!, r[s]!, cIdx);
      }
    }
  };

  // 1. Forward cockpit & tapered nose section (+1.4 .. +9.2)
  addTubeSection(
    [
      { x: 1.4, yc: 0.0, rw: 1.75, rh: 1.85, ao: 0.88 },
      { x: 3.4, yc: 0.05, rw: 1.72, rh: 1.82, ao: 0.92 },
      { x: 5.4, yc: 0.08, rw: 1.56, rh: 1.58, ao: 0.94 },
      { x: 7.2, yc: -0.08, rw: 1.18, rh: 1.12, ao: 0.90 },
      { x: 8.5, yc: -0.22, rw: 0.68, rh: 0.62, ao: 0.86 },
      { x: 9.2, yc: -0.28, rw: 0.24, rh: 0.22, ao: 0.82 },
    ],
    false,
    true
  );

  // Open cockpit canopy windscreen framing hoops (lets divers peek into the sunken cockpit!)
  for (const cx of [3.9, 4.9, 5.9]) {
    const hoop: Array<[number, number, number]> = [];
    for (let k = 0; k <= 8; k++) {
      const a = lerp(0.15, Math.PI - 0.15, k / 8);
      hoop.push([cx, 1.18 + Math.sin(a) * 0.98, Math.cos(a) * 1.12]);
    }
    builder.tube(hoop, 0.11, 6, true);
  }
  builder.tube(
    [
      [3.6, 2.08, 0],
      [5.0, 2.16, 0],
      [6.2, 1.78, 0],
    ],
    0.11,
    6,
    true
  );

  // 2. Fractured mid-cabin exposed structural hull ribs (-2.2 .. +1.4) + floor keel plate
  for (const rx of [-1.5, -0.4, 0.7]) {
    const rib: Array<[number, number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const a = lerp(-Math.PI * 0.3, Math.PI * 1.15, k / 10);
      rib.push([rx, Math.sin(a) * 1.78, Math.cos(a) * 1.72]);
    }
    builder.tube(rib, 0.16, 6, true);
  }
  builder.sweepRect(
    [
      [-2.4, -1.55, 0],
      [-0.4, -1.62, 0],
      [1.6, -1.55, 0],
    ],
    2.4,
    0.34
  );

  // 3. Rear tail boom angled slightly upward from impact (-10.6 .. -2.2)
  addTubeSection(
    [
      { x: -10.6, yc: 1.42, rw: 0.34, rh: 0.56, ao: 0.94 },
      { x: -8.6, yc: 1.05, rw: 0.68, rh: 0.94, ao: 0.92 },
      { x: -6.2, yc: 0.58, rw: 1.12, rh: 1.32, ao: 0.90 },
      { x: -4.0, yc: 0.22, rw: 1.48, rh: 1.62, ao: 0.88 },
      { x: -2.2, yc: 0.04, rw: 1.68, rh: 1.78, ao: 0.86 },
    ],
    true,
    false
  );

  // 4. Swept Airfoil Wings (port intact +12.4m, starboard fractured at -9.4m with exposed spar ribs!)
  // Port wing (+Z)
  builder.sweepRect(
    [
      [2.2, -0.35, 1.3],
      [1.8, -0.15, 4.6],
      [1.2, 0.15, 8.4],
      [0.6, 0.48, 12.2],
    ],
    (i) => lerp(4.1, 1.65, i / 3),
    (i) => lerp(0.58, 0.22, i / 3),
    () => [0, 1, 0]
  );

  // Starboard wing (-Z, bent downward slightly & snapped outboard)
  builder.sweepRect(
    [
      [2.2, -0.35, -1.3],
      [1.8, -0.38, -4.6],
      [1.2, -0.58, -7.8],
      [0.8, -0.78, -9.5],
    ],
    (i) => lerp(4.1, 2.2, i / 3),
    (i) => lerp(0.58, 0.30, i / 3),
    () => [0, 1, 0]
  );
  // Jagged exposed wing spars protruding from broken starboard wingtip
  for (const [sx, sy, len] of [
    [1.45, -0.72, 1.9],
    [0.75, -0.82, 2.3],
    [0.05, -0.76, 1.5],
  ] as const) {
    builder.tube(
      [
        [sx, sy, -9.3],
        [sx - 0.18, sy - 0.15, -9.3 - len],
      ],
      0.13,
      6,
      true
    );
  }

  // 5. Twin Radial Engine Nacelles & Bent 3-Blade Propellers on both wings
  for (const side of [-1, 1] as const) {
    const ez = side * 4.55;
    const ey = side > 0 ? -0.18 : -0.38;
    const nacRings: number[][] = [];
    const nacStations: ReadonlyArray<[number, number]> = [
      [1.8, 0.52],
      [3.2, 0.86],
      [4.7, 0.88],
      [5.35, 0.62],
    ];
    for (const [nx, nr] of nacStations) {
      const r: number[] = [];
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * Math.PI * 2;
        r.push(builder.v(nx, ey + Math.sin(a) * nr, ez + Math.cos(a) * nr, 0.90));
      }
      nacRings.push(r);
    }
    for (let i = 0; i < nacRings.length - 1; i++) {
      const r0 = nacRings[i]!;
      const r1 = nacRings[i + 1]!;
      for (let s = 0; s < 10; s++) {
        const nxt = (s + 1) % 10;
        builder.quad(r0[s]!, r1[s]!, r1[nxt]!, r0[nxt]!);
      }
    }
    // Propeller hub & 3 impact-bent blades
    for (let b = 0; b < 3; b++) {
      const ang = (b / 3) * Math.PI * 2 + (side > 0 ? 0.35 : 0.95);
      const bentBack = b === 1 ? -0.58 : -0.14;
      builder.sweepRect(
        [
          [5.4, ey, ez],
          [5.48 + bentBack * 0.4, ey + Math.sin(ang) * 0.85, ez + Math.cos(ang) * 0.85],
          [5.42 + bentBack, ey + Math.sin(ang) * 1.62, ez + Math.cos(ang) * 1.62],
        ],
        0.24,
        0.07
      );
    }
  }

  // 6. Iconic Tall Swept Vertical Tail Fin & Twin Horizontal Tailplanes
  builder.sweepRect(
    [
      [-8.6, 1.35, 0],
      [-9.3, 2.95, 0],
      [-9.9, 4.65, 0],
      [-10.3, 5.75, 0],
    ],
    (i) => lerp(2.8, 1.25, i / 3),
    (i) => lerp(0.42, 0.18, i / 3),
    () => [0, 0, 1]
  );
  for (const side of [-1, 1] as const) {
    builder.sweepRect(
      [
        [-9.2, 1.48, side * 0.4],
        [-9.6, 1.56, side * 2.2],
        [-10.0, 1.64, side * 4.3],
      ],
      (i) => lerp(1.9, 0.95, i / 2),
      (i) => lerp(0.28, 0.14, i / 2),
      () => [0, 1, 0]
    );
  }

  return builder.toBufferGeometry('aAo');
}

export function buildAnchorAndChainGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();

  builder.tube(
    [
      [0, 0.2, 0],
      [0, 3.0, 0],
      [0, 6.2, 0],
      [0, 8.1, 0],
    ],
    (i) => 0.46 - i * 0.05,
    8,
    true
  );

  builder.sweepRect(
    [
      [-3.1, 7.1, 0],
      [0, 7.2, 0],
      [3.1, 7.1, 0],
    ],
    0.45,
    0.45
  );

  for (const side of [-1, 1] as const) {
    builder.tube(
      [
        [0, 0.5, 0],
        [side * 1.35, 0.6, 0],
        [side * 2.55, 1.55, 0],
        [side * 3.2, 3.1, 0],
      ],
      (i) => (i === 3 ? 0.65 : 0.38),
      8,
      true
    );
    builder.sweepRect(
      [
        [side * 2.95, 2.75, 0],
        [side * 3.45, 3.65, 0],
      ],
      1.15,
      0.24
    );
  }

  const shacklePts: Array<[number, number, number]> = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    shacklePts.push([Math.cos(a) * 0.85, 8.85 + Math.sin(a) * 0.85, 0]);
  }
  builder.tube(shacklePts, 0.2, 8, false);

  const linkOffsets: ReadonlyArray<readonly [number, number, number, number]> = [
    [1.6, 8.1, 0.4, 0.35],
    [3.8, 6.2, 1.2, 1.4],
    [6.1, 4.1, 1.8, 0.25],
    [8.2, 2.2, 2.5, 1.35],
  ];
  for (const [lx, ly, lz, rotX] of linkOffsets) {
    const linkPts: Array<[number, number, number]> = [];
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const rx = Math.cos(a) * 1.65;
      const ry = Math.sin(a) * 1.05;
      linkPts.push([
        lx + rx,
        ly + ry * Math.cos(rotX),
        lz + ry * Math.sin(rotX),
      ]);
    }
    builder.tube(linkPts, 0.22, 6, false);
  }

  return builder.toBufferGeometry('aAo');
}

export function buildCoralCathedralGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const pillars: ReadonlyArray<readonly [number, number]> = [
    [-5.2, -3.5],
    [5.2, -3.5],
    [-5.2, 3.8],
    [5.2, 3.8],
  ];

  for (const [px, pz] of pillars) {
    builder.tube(
      [
        [px, -0.8, pz],
        [px * 0.96, 3.2, pz * 0.96],
        [px * 0.88, 6.8, pz * 0.9],
        [px * 0.72, 9.6, pz * 0.8],
      ],
      (i) => 1.45 - i * 0.22,
      8,
      true
    );
  }

  const ribZOffsets = [-3.5, 0.15, 3.8] as const;
  for (const rz of ribZOffsets) {
    const pts: Array<[number, number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const ang = t * Math.PI;
      pts.push([Math.cos(ang) * 4.4, 8.6 + Math.sin(ang) * 4.2, rz]);
    }
    builder.tube(pts, (i) => 0.78 + Math.sin((i / 10) * Math.PI) * 0.28, 8, true);
  }

  return builder.toBufferGeometry('aAo');
}

/** Spiky radial sea urchin dome for rocky outcrops and coral crevices. */
export function buildSeaUrchinGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const builder = new OrganicMeshBuilder();

  const segs = 12;
  const rx = 0.22;
  const ry = 0.14;
  const rings: ReadonlyArray<readonly [number, number, number]> = [
    [0.16, 0.0, 0.16],
    [rx, 0.07, 0.28],
    [rx * 0.72, 0.13, 0.42],
  ];
  const vertRings: number[][] = [];
  for (const [r, y, ao] of rings) {
    const ring: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      ring.push(builder.v(Math.cos(a) * r, y, Math.sin(a) * r, ao));
    }
    vertRings.push(ring);
  }
  for (let r = 0; r < vertRings.length - 1; r++) {
    const r0 = vertRings[r]!;
    const r1 = vertRings[r + 1]!;
    for (let s = 0; s < segs; s++) {
      const nx = (s + 1) % segs;
      builder.quad(r0[s]!, r1[s]!, r1[nx]!, r0[nx]!);
    }
  }
  const apex = builder.v(0, ry + 0.015, 0, 0.48);
  const topRing = vertRings[vertRings.length - 1]!;
  for (let s = 0; s < segs; s++) {
    builder.tri(topRing[s]!, apex, topRing[(s + 1) % segs]!);
  }

  const spineCount = 24;
  const goldenAngle = 2.3999632;
  for (let i = 0; i < spineCount; i++) {
    const t = (i + 0.5) / spineCount;
    const cosPhi = 0.18 + t * 0.8;
    const sinPhi = Math.sqrt(Math.max(0.05, 1 - cosPhi * cosPhi));
    const theta = i * goldenAngle + rng() * 0.28;
    const dx = Math.cos(theta) * sinPhi;
    const dy = cosPhi;
    const dz = Math.sin(theta) * sinPhi;
    const len = 0.34 + rng() * 0.24;

    builder.tube(
      [
        [dx * 0.16, 0.06 + dy * 0.09, dz * 0.16],
        [dx * len, 0.06 + dy * len, dz * len],
      ],
      (idx) => (idx === 0 ? 0.025 : 0.004),
      4,
      true,
      (idx) => (idx === 0 ? 0.22 : 1.0)
    );
  }

  return builder.toBufferGeometry('aAo');
}

/** Flat fluted fan-scallop seabed shell distinct from the tall upright conch artifact. */
export function buildSeabedShellGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const builder = new OrganicMeshBuilder();

  const radRings = 5;
  const angSegs = 16;
  const maxR = 0.42 + rng() * 0.08;
  const widthScale = 1.18;
  const domeH = 0.095 + rng() * 0.025;

  const grid: number[][] = [];
  for (let r = 0; r <= radRings; r++) {
    const rf = r / radRings;
    const radius = 0.035 + rf * maxR;
    const row: number[] = [];
    for (let a = 0; a <= angSegs; a++) {
      const af = a / angSegs;
      const theta = (af - 0.5) * 2.15;
      const flute = Math.sin(af * Math.PI * 16);
      const ridgeLift = (0.5 + 0.5 * flute) * 0.024 * rf;
      const archY = Math.sin(rf * Math.PI * 0.88) * domeH + ridgeLift;
      const x = Math.sin(theta) * radius * widthScale;
      const z = Math.cos(theta) * radius - maxR * 0.45;
      const ao = 0.48 + 0.32 * rf + 0.2 * (0.5 + 0.5 * flute);
      row.push(builder.v(x, archY, z, Math.min(1, ao)));
    }
    grid.push(row);
  }

  for (let r = 0; r < radRings; r++) {
    const row0 = grid[r]!;
    const row1 = grid[r + 1]!;
    for (let a = 0; a < angSegs; a++) {
      builder.quad(row0[a]!, row1[a]!, row1[a + 1]!, row0[a + 1]!);
    }
  }

  // Hinge ear wing base so shell silhouette is unmistakably a scallop half
  const earL = builder.v(-0.11, 0.015, -maxR * 0.49, 0.55);
  const earR = builder.v(0.11, 0.015, -maxR * 0.49, 0.55);
  const earCenter = builder.v(0, 0.04, -maxR * 0.39, 0.7);
  builder.tri(earL, earCenter, earR);

  return builder.toBufferGeometry('aAo');
}

/** Corked floating glass message bottle left drifting in the ocean by squadmates. */
export function buildMessageBottleGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const profile: ReadonlyArray<readonly [number, number, number]> = [
    [0.02, -0.45, 0.4],
    [0.24, -0.42, 0.65],
    [0.26, 0.06, 0.9],
    [0.12, 0.24, 0.95],
    [0.09, 0.48, 0.9],
    [0.12, 0.52, 1.0],
    [0.075, 0.55, 0.75],
    [0.08, 0.66, 0.8],
    [0.01, 0.68, 0.9],
  ];
  const segs = 12;
  const rings: number[][] = [];
  for (const [r, y, ao] of profile) {
    const ring: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      ring.push(builder.v(Math.cos(a) * r, y, Math.sin(a) * r, ao));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < segs; s++) {
      const nx = (s + 1) % segs;
      builder.quad(r0[s]!, r1[s]!, r1[nx]!, r0[nx]!);
    }
  }
  return builder.toBufferGeometry('aAo');
}

/** Heavy-duty underwater dive flashlight pickup with flared bezel shroud. */
export function buildFlashlightGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const profile: ReadonlyArray<readonly [number, number, number]> = [
    [0.01, -0.42, 0.3],
    [0.12, -0.41, 0.45],
    [0.13, -0.22, 0.65],
    [0.115, 0.08, 0.68],
    [0.145, 0.14, 0.78],
    [0.21, 0.34, 0.92],
    [0.22, 0.44, 1.0],
    [0.18, 0.43, 0.96],
    [0.01, 0.41, 1.0],
  ];
  const segs = 14;
  const rings: number[][] = [];
  for (const [r, y, ao] of profile) {
    const ring: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      ring.push(builder.v(Math.cos(a) * r, y, Math.sin(a) * r, ao));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < segs; s++) {
      const nx = (s + 1) % segs;
      builder.quad(r0[s]!, r1[s]!, r1[nx]!, r0[nx]!);
    }
  }
  return builder.toBufferGeometry('aAo');
}

/** Arched bioluminescent reef shrimp with sweeping antenna whiskers. */
export function buildBiolumeShrimpGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const spine: Array<[number, number, number]> = [
    [0.24, 0.0, 0.0],
    [0.11, 0.06, 0.0],
    [-0.02, 0.075, 0.0],
    [-0.15, 0.025, 0.0],
    [-0.25, -0.05, 0.0],
  ];
  const radii = [0.032, 0.055, 0.048, 0.032, 0.016] as const;
  builder.tube(spine, (idx) => radii[idx] ?? 0.025, 6, true, (idx) => (idx <= 2 ? 1.0 : 0.6));

  // Two sweeping front whisker antennae
  for (const side of [-1, 1] as const) {
    builder.tube(
      [
        [0.22, 0.01, side * 0.02],
        [0.34, 0.05, side * 0.09],
        [0.44, 0.09, side * 0.16],
      ],
      (idx) => (idx === 0 ? 0.01 : 0.004),
      4,
      true,
      () => 0.85
    );
  }

  return builder.toBufferGeometry('aAo');
}

/**
 * Handcrafted tapered wooden dinghy / sailboat clinker hull with pointed prow,
 * flat stern transom, recessed hollow interior, and lapstrake planks (all vertices y >= 0).
 */
export function buildWoodenBoatHullGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const STATIONS = 13;
  const CROSS = 9; // -1 (port gunwale) .. 0 (keel) .. +1 (starboard gunwale)

  const halfBeamAt = (u: number): number => {
    if (u <= 0.44) {
      const t = u / 0.44;
      return 0.26 + 0.15 * Math.sin(t * Math.PI * 0.5);
    }
    const t = (u - 0.44) / 0.56;
    return Math.max(0.005, 0.41 * Math.pow(Math.max(0, 1 - t * t), 0.78));
  };

  const keelYAt = (u: number): number => {
    const sternLift = Math.pow(Math.max(0, (0.18 - u) / 0.18), 1.8) * 0.08;
    const bowLift = Math.pow(Math.max(0, (u - 0.66) / 0.34), 2.1) * 0.28;
    return 0.03 + sternLift + bowLift;
  };

  const sheerYAt = (u: number): number => {
    const sternSweep = Math.pow(Math.max(0, 0.45 - u) / 0.45, 2) * 0.06;
    const bowSweep = Math.pow(Math.max(0, u - 0.45) / 0.55, 2) * 0.14;
    return 0.36 + sternSweep + bowSweep;
  };

  const outerRings: number[][] = [];
  const innerRings: number[][] = [];
  const wallThick = 0.042;

  for (let s = 0; s < STATIONS; s++) {
    const u = s / (STATIONS - 1);
    const z = lerp(0.72, -0.82, u);
    const hw = halfBeamAt(u);
    const ky = keelYAt(u);
    const sy = sheerYAt(u);

    const oRing: number[] = [];
    const iRing: number[] = [];
    for (let c = 0; c < CROSS; c++) {
      const v = -1 + (2 * c) / (CROSS - 1);
      const absV = Math.abs(v);
      const plankStep = 0.009 * Math.sin(absV * Math.PI * 5.0) * (1 - u * 0.45);
      const xOut = v * hw * (0.22 + 0.78 * Math.pow(absV, 0.58)) + Math.sign(v) * plankStep;
      const yOut = lerp(ky, sy, Math.pow(absV, 1.52));
      oRing.push(builder.v(xOut, Math.max(0.02, yOut), z, 0.75 + 0.25 * absV));

      const xIn = v * Math.max(0.002, hw - wallThick) * (0.22 + 0.78 * Math.pow(absV, 0.58));
      const yIn = lerp(ky + 0.06, sy - 0.005, Math.pow(absV, 1.52));
      iRing.push(builder.v(xIn, Math.max(0.08, yIn), z + (u > 0.92 ? 0.035 : 0), 0.55 + 0.35 * absV));
    }
    outerRings.push(oRing);
    innerRings.push(iRing);
  }

  for (let s = 0; s < STATIONS - 1; s++) {
    const o0 = outerRings[s]!;
    const o1 = outerRings[s + 1]!;
    const i0 = innerRings[s]!;
    const i1 = innerRings[s + 1]!;
    for (let c = 0; c < CROSS - 1; c++) {
      builder.quad(o0[c]!, o0[c + 1]!, o1[c + 1]!, o1[c]!);
      builder.quad(i0[c]!, i1[c]!, i1[c + 1]!, i0[c + 1]!);
    }
    builder.quad(o0[0]!, o1[0]!, i1[0]!, i0[0]!);
    builder.quad(o0[CROSS - 1]!, i0[CROSS - 1]!, i1[CROSS - 1]!, o1[CROSS - 1]!);
  }

  // Flat wooden stern transom board closing u = 0 cleanly
  const sternO = outerRings[0]!;
  const sternTopCenter = builder.v(0, sheerYAt(0), 0.72, 0.92);
  for (let c = 0; c < CROSS - 1; c++) {
    builder.tri(sternTopCenter, sternO[c + 1]!, sternO[c]!);
  }

  // Solid keel timber bar running along bottom so hull anchors flush at y = 0.0
  const keelPts: Array<[number, number, number]> = [];
  for (let s = 0; s < STATIONS; s++) {
    const u = s / (STATIONS - 1);
    const z = lerp(0.71, -0.82, u);
    const ky = Math.max(0.025, keelYAt(u) - 0.015);
    keelPts.push([0, ky, z]);
  }
  builder.sweepRect(
    keelPts,
    (idx) => (idx === STATIONS - 1 ? 0.03 : 0.052),
    (idx) => (idx >= STATIONS - 2 ? 0.06 : 0.05),
    () => [0, 1, 0],
    true
  );

  return builder.toBufferGeometry('aAo');
}

/**
 * Gracefully curved billowing triangular canvas mainsail + foresail jib for the wooden boat.
 */
export function buildWoodenBoatSailGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();

  const M_U = 6;
  const M_V = 6;
  const mainGrid: number[][] = [];
  for (let iv = 0; iv <= M_V; iv++) {
    const v = iv / M_V;
    const row: number[] = [];
    for (let iu = 0; iu <= M_U; iu++) {
      const u = iu / M_U;
      const span = 1 - v;
      const z = -0.05 + u * span * 0.64;
      const y = 0.55 + v * 0.83 - u * (1 - u) * span * 0.03;
      const billow = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.15) * Math.PI) * 0.16 * span;
      row.push(builder.v(billow + 0.015, y, z, 0.9 + 0.1 * v));
    }
    mainGrid.push(row);
  }
  for (let iv = 0; iv < M_V; iv++) {
    for (let iu = 0; iu < M_U; iu++) {
      builder.quad(
        mainGrid[iv]![iu]!,
        mainGrid[iv]![iu + 1]!,
        mainGrid[iv + 1]![iu + 1]!,
        mainGrid[iv + 1]![iu]!
      );
    }
  }

  const J_U = 4;
  const J_V = 4;
  const jibGrid: number[][] = [];
  for (let iv = 0; iv <= J_V; iv++) {
    const v = iv / J_V;
    const row: number[] = [];
    for (let iu = 0; iu <= J_U; iu++) {
      const u = iu / J_U;
      const stayZ = lerp(-0.78, -0.09, v);
      const stayY = lerp(0.49, 1.24, v);
      const clewZ = -0.14;
      const clewY = 0.56;
      const z = lerp(stayZ, clewZ, u * (1 - v));
      const y = lerp(stayY, clewY, u * (1 - v));
      const billow = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.10 * (1 - v * 0.5);
      row.push(builder.v(billow + 0.01, y, z, 0.88 + 0.12 * v));
    }
    jibGrid.push(row);
  }
  for (let iv = 0; iv < J_V; iv++) {
    for (let iu = 0; iu < J_U; iu++) {
      builder.quad(
        jibGrid[iv]![iu]!,
        jibGrid[iv + 1]![iu]!,
        jibGrid[iv + 1]![iu + 1]!,
        jibGrid[iv]![iu + 1]!
      );
    }
  }

  return builder.toBufferGeometry('aAo');
}

/**
 * Classical turned Greco-Mediterranean terracotta amphora planter body (all vertices y >= 0).
 */
export function buildAmphoraBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.004, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.26, 0.05),
    new THREE.Vector2(0.20, 0.11),
    new THREE.Vector2(0.27, 0.20),
    new THREE.Vector2(0.36, 0.34),
    new THREE.Vector2(0.39, 0.46),
    new THREE.Vector2(0.405, 0.49),
    new THREE.Vector2(0.38, 0.52),
    new THREE.Vector2(0.32, 0.61),
    new THREE.Vector2(0.22, 0.71),
    new THREE.Vector2(0.205, 0.79),
    new THREE.Vector2(0.28, 0.85),
    new THREE.Vector2(0.33, 0.88),
    new THREE.Vector2(0.325, 0.915),
    new THREE.Vector2(0.265, 0.915),
    new THREE.Vector2(0.22, 0.82),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Sculpted ribbed giant spiral conch shell with flared scalloped aperture lip (all vertices y >= 0).
 */
export function buildRibbedConchShellGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const RINGS = 30;
  const SIDES = 16;
  const rings: number[][] = [];

  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const cx = lerp(0.76, -0.44, Math.pow(t, 0.92));
    const baseR = 0.012 + 0.38 * Math.pow(t, 1.32);
    const spiralPhase = t * Math.PI * 5.2;
    const cy = baseR * 0.92 + 0.04 + Math.sin(spiralPhase) * 0.035 * t;
    const cz = Math.cos(spiralPhase) * 0.045 * t;

    const flare = clamp((t - 0.72) / 0.28, 0, 1);
    const flareSmooth = flare * flare * (3 - 2 * flare);
    const ring: number[] = [];

    for (let s = 0; s < SIDES; s++) {
      const ang = (s / SIDES) * Math.PI * 2;
      const flute = 1 + 0.13 * Math.cos(ang * 7 + t * 12);
      const whorlStep =
        1 +
        0.16 *
          Math.pow(Math.max(0, Math.sin(t * Math.PI * 5.5)), 2.2) *
          (0.35 + 0.65 * Math.max(0, Math.sin(ang)));
      const rad = baseR * flute * whorlStep;

      const wingReach = Math.max(0, Math.cos(ang)) * flareSmooth * 0.36;
      const scallop = 0.035 * Math.sin(ang * 5) * flareSmooth;

      const vx = cx - flareSmooth * 0.12 * Math.max(0, Math.cos(ang));
      const vy = Math.max(0.01, cy + Math.sin(ang) * rad * 0.92 + scallop);
      const vz = cz + Math.cos(ang) * rad + wingReach;
      ring.push(builder.v(vx, vy, vz, 0.7 + 0.3 * Math.max(0, Math.sin(ang))));
    }
    rings.push(ring);
  }

  for (let i = 0; i < RINGS; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    for (let s = 0; s < SIDES; s++) {
      const sn = (s + 1) % SIDES;
      builder.quad(r0[s]!, r1[s]!, r1[sn]!, r0[sn]!);
    }
  }

  const tipVert = builder.v(0.84, 0.10, 0.0, 0.9);
  const firstRing = rings[0]!;
  for (let s = 0; s < SIDES; s++) {
    builder.tri(tipVert, firstRing[s]!, firstRing[(s + 1) % SIDES]!);
  }

  return builder.toBufferGeometry('aAo');
}
