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

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise3(x: number, y: number, z: number): number {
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

  return lerp(
    lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy),
    lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy),
    uz
  );
}

function fbm3(x: number, y: number, z: number, octaves = 3): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let px = x;
  let py = y;
  let pz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3(px, py, pz);
    norm += amp;
    px = px * 2.03 + 17.1;
    py = py * 2.03 + 31.7;
    pz = pz * 2.03 + 5.3;
    amp *= 0.5;
  }
  return sum / (norm || 1);
}

export class OrganicMeshBuilder {
  positions: number[] = [];
  indices: number[] = [];
  aux: number[] = [];

  v(x: number, y: number, z: number, auxVal = 1): number {
    this.positions.push(x, y, z);
    this.aux.push(auxVal);
    return this.positions.length / 3 - 1;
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
    const rings: number[][] = [];
    for (let n = 0; n < points.length; n++) {
      const pt = points[n]!;
      const prev = points[Math.max(0, n - 1)]!;
      const next = points[Math.min(points.length - 1, n + 1)]!;
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      let tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      const upRef = upFn ? upFn(pt, n) : [0, 1, 0];
      let sx = upRef[1] * tz - upRef[2] * ty;
      let sy = upRef[2] * tx - upRef[0] * tz;
      let sz = upRef[0] * ty - upRef[1] * tx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;

      const bx = ty * sz - tz * sy;
      const by = tz * sx - tx * sz;
      const bz = tx * sy - ty * sx;

      const w = typeof widthOrFn === 'function' ? widthOrFn(n) : widthOrFn;
      const h = typeof heightOrFn === 'function' ? heightOrFn(n) : heightOrFn;
      const corners: ReadonlyArray<readonly [number, number]> = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      const verts = corners.map(([cu, cv]): readonly [number, number, number] => [
        pt[0] + sx * cu * w * 0.5 + bx * cv * h * 0.5,
        pt[1] + sy * cu * w * 0.5 + by * cv * h * 0.5,
        pt[2] + sz * cu * w * 0.5 + bz * cv * h * 0.5,
      ]);

      const ring: number[] = [];
      for (let u = 0; u < 4; u++) {
        const p0 = verts[u]!;
        const p1 = verts[(u + 1) % 4]!;
        ring.push(this.v(p0[0], p0[1], p0[2], 1), this.v(p1[0], p1[1], p1[2], 1));
      }
      rings.push(ring);

      if (capped && (n === 0 || n === points.length - 1)) {
        const cap = verts.map((cPt) => this.v(cPt[0], cPt[1], cPt[2], 1));
        if (n === 0) {
          this.quad(cap[0]!, cap[1]!, cap[2]!, cap[3]!);
        } else {
          this.quad(cap[3]!, cap[2]!, cap[1]!, cap[0]!);
        }
      }
    }

    for (let n = 0; n < rings.length - 1; n++) {
      const r0 = rings[n]!;
      const r1 = rings[n + 1]!;
      for (let u = 0; u < 4; u++) {
        const a = r0[u * 2]!;
        const b = r0[u * 2 + 1]!;
        const c = r1[u * 2 + 1]!;
        const d = r1[u * 2]!;
        this.quad(a, d, c, b);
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
    const rings: number[][] = [];
    let nx = 0.31;
    let ny = 0.9;
    let nz = 0.3;

    for (let m = 0; m < points.length; m++) {
      const pt = points[m]!;
      const prev = points[Math.max(0, m - 1)]!;
      const next = points[Math.min(points.length - 1, m + 1)]!;
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      let tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      let sx = ny * tz - nz * ty;
      let sy = nz * tx - nx * tz;
      let sz = nx * ty - ny * tx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;

      nx = ty * sz - tz * sy;
      ny = tz * sx - tx * sz;
      nz = tx * sy - ty * sx;

      const rad = typeof radiusOrFn === 'function' ? radiusOrFn(m) : radiusOrFn;
      const ao = aoFn
        ? aoFn(m)
        : Math.min(1, 0.35 + (0.65 * m) / Math.max(1, points.length - 1));
      const ring: number[] = [];
      for (let z = 0; z < sides; z++) {
        const ang = (z / sides) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        ring.push(
          this.v(
            pt[0] + (sx * ca + nx * sa) * rad,
            pt[1] + (sy * ca + ny * sa) * rad,
            pt[2] + (sz * ca + nz * sa) * rad,
            ao
          )
        );
      }
      rings.push(ring);
    }

    for (let m = 0; m < rings.length - 1; m++) {
      const r0 = rings[m]!;
      const r1 = rings[m + 1]!;
      for (let x = 0; x < sides; x++) {
        const h = (x + 1) % sides;
        this.quad(r0[x]!, r0[h]!, r1[h]!, r1[x]!);
      }
    }

    if (capTip && points.length > 0 && rings.length > 0) {
      const last = points[points.length - 1]!;
      const tipAo = aoFn ? aoFn(points.length - 1) : 1;
      const tipIdx = this.v(last[0], last[1], last[2], tipAo);
      const lastRing = rings[rings.length - 1]!;
      for (let a = 0; a < sides; a++) {
        this.tri(lastRing[a]!, lastRing[(a + 1) % sides]!, tipIdx);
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
  const rng = createRng(seed);
  const planes: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 4; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dir = normalize3([s * Math.cos(phi), u, s * Math.sin(phi)]);
    planes.push([dir[0], dir[1], dir[2], 0.72 + rng() * 0.24]);
  }

  const base = new THREE.IcosahedronGeometry(1, detail);
  const pos = base.attributes.position as THREE.BufferAttribute;
  const ao = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const n =
      1 +
      (fbm3(ox * 1.6 + seed * 0.37, oy * 1.6, oz * 1.6, 2) - 0.5) * 0.85 +
      (fbm3(ox * 4.0 + seed * 0.19, oy * 4.0, oz * 4.0, 2) - 0.5) * 0.24;

    let ux = ox * n;
    let uy = oy * n * 0.78;
    let uz = oz * n;

    for (const [px, py, pz, pd] of planes) {
      const h = ux * px + uy * py + uz * pz - pd;
      if (h > 0) {
        ux -= px * h;
        uy -= py * h;
        uz -= pz * h;
      }
    }
    pos.setXYZ(i, ux, uy, uz);
    ao[i] = clamp(0.45 + 0.55 * n, 0.3, 1.0);
  }

  base.setAttribute('aAo', new THREE.BufferAttribute(ao, 1));
  base.computeVertexNormals();
  base.computeBoundingBox();
  base.computeBoundingSphere();
  return base;
}

export function buildPebbleGeometry(seed: number): THREE.BufferGeometry {
  return buildErodedRockGeometry(seed, 1);
}

export function buildCoralBranchGeometry(seed: number, isFan = false): THREE.BufferGeometry {
  const rng = createRng(seed);
  const builder = new OrganicMeshBuilder();

  const grow = (
    origin: [number, number, number],
    dirIn: [number, number, number],
    radius: number,
    length: number,
    depth: number
  ): void => {
    const pts: Array<[number, number, number]> = [origin];
    let dir = dirIn;
    let cur = origin;
    for (let s = 0; s < 3; s++) {
      dir = normalize3([
        dir[0] + (rng() - 0.5) * 0.55,
        dir[1] + lerp(-0.08, 0.32, rng()),
        dir[2] + (rng() - 0.5) * (isFan ? 0.12 : 0.55),
      ]);
      cur = [
        cur[0] + (dir[0] * length) / 3,
        cur[1] + (dir[1] * length) / 3,
        cur[2] + (dir[2] * length) / 3,
      ];
      pts.push(cur);
    }
    if (depth === 0) {
      pts.push([
        cur[0] + dir[0] * radius * 1.5,
        cur[1] + dir[1] * radius * 1.5,
        cur[2] + dir[2] * radius * 1.5,
      ]);
    }

    builder.tube(
      pts,
      (idx) => (idx > 3 ? radius * 0.36 : radius * (1 - (0.22 * idx) / 3)),
      isFan ? 5 : 6,
      true,
      (idx) => clamp(1 - (depth + 1 - idx / 3) / 5, 0.15, 1)
    );

    if (depth > 0) {
      const branches = 2 + (rng() < 0.45 ? 1 : 0);
      for (let b = 0; b < branches; b++) {
        const nextDir = normalize3([
          dir[0] + (rng() - 0.5) * 1.45,
          dir[1] + lerp(-0.05, 0.5, rng()),
          dir[2] + (rng() - 0.5) * (isFan ? 0.16 : 1.45),
        ]);
        grow(cur, nextDir, radius * 0.76, length * 0.8, depth - 1);
      }
    }
  };

  const stems = isFan ? 1 : 2 + (rng() < 0.5 ? 1 : 0);
  for (let s = 0; s < stems; s++) {
    grow(
      [(rng() - 0.5) * 0.15, 0, (rng() - 0.5) * 0.15],
      normalize3([rng() - 0.5, 1, isFan ? 0 : rng() - 0.5]),
      isFan ? 0.065 : 0.085,
      isFan ? 0.52 : 0.46,
      3
    );
  }

  return builder.toBufferGeometry('aAo');
}

export function buildTubeSpongeGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const builder = new OrganicMeshBuilder();

  for (let t = 0; t < 9; t++) {
    const ang = rng() * Math.PI * 2;
    const baseR = rng() * 0.28;
    const height = lerp(0.5, 1.22, rng());
    const rad = lerp(0.075, 0.13, rng());
    const lean = lerp(0.06, 0.32, rng());
    const pts: Array<[number, number, number]> = [];
    for (let s = 0; s <= 4; s++) {
      const f = s / 4;
      pts.push([
        Math.cos(ang) * (baseR + lean * f * height),
        height * f,
        Math.sin(ang) * (baseR + lean * f * height),
      ]);
    }
    builder.tube(
      pts,
      (idx) => rad * (0.8 + 0.25 * (idx / 4)),
      12,
      false,
      (idx) => 0.35 + (0.65 * idx) / 4
    );
    const top = pts[4]!;
    const baseVert = builder.positions.length / 3;
    const pitIdx = builder.v(top[0], top[1] - rad * 1.25, top[2], 0.05);
    for (let x = 0; x < 12; x++) {
      builder.tri(baseVert - 12 + x, baseVert - 12 + ((x + 1) % 12), pitIdx);
    }
  }

  return builder.toBufferGeometry('aAo');
}

export function buildBarrelSpongeGeometry(seed: number): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const profile: ReadonlyArray<readonly [number, number, number]> = [
    [0.36, 0.0, 0.4],
    [0.48, 0.24, 0.72],
    [0.44, 0.54, 0.92],
    [0.34, 0.78, 1.0],
    [0.24, 0.74, 0.55],
    [0.14, 0.28, 0.08],
  ];
  const segs = 16;
  const rings: number[][] = [];

  for (const [r, y, aoVal] of profile) {
    const ring: number[] = [];
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sz = Math.sin(ang);
      const wobble =
        1 +
        0.16 * (fbm3(cx * 1.6 + seed * 0.2, y * 2.5, sz * 1.6, 2) - 0.5) +
        0.07 * Math.cos(8 * ang + y * 1.8);
      ring.push(builder.v(cx * r * wobble, y, sz * r * wobble, aoVal));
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

  return builder.toBufferGeometry('aAo');
}

export function buildShipwreckGeometry(): THREE.BufferGeometry {
  const rng = createRng(7741);
  const builder = new OrganicMeshBuilder();
  const halfLen = 15;
  const halfBeam = 4.9;
  const hullDepth = 6.7;

  const beamAt = (x: number): number =>
    halfBeam * Math.pow(Math.max(1 - Math.pow(Math.abs(x / halfLen), x < 0 ? 3.5 : 2.5), 0), 0.5);
  const depthAt = (x: number): number => hullDepth * (1 - 0.36 * Math.pow(Math.abs(x / halfLen), 2.5));
  const sheerAt = (x: number): number => 0.45 + (x > 0 ? 2.7 : 3.4) * Math.pow(Math.abs(x / halfLen), 2.2);

  const hullPt = (x: number, sAngle: number, pad = 0): [number, number, number] => {
    const b = beamAt(x) + pad;
    const d = depthAt(x) + pad;
    const sh = sheerAt(x);
    return [
      x,
      sh - (d + sh) * Math.pow(Math.max(Math.cos(sAngle), 0), 0.66),
      b * Math.sign(sAngle) * Math.pow(Math.abs(Math.sin(sAngle)), 0.8),
    ];
  };

  const ribNormal = (pt: readonly [number, number, number]): [number, number, number] => {
    const len = Math.hypot(pt[1] + 0.5, pt[2] * 1.3) || 1;
    return [0, (pt[1] + 0.5) / len, (pt[2] * 1.3) / len];
  };
  const upFlat = (): readonly [number, number, number] => [0, 1, 0];

  // Keel spine
  const keelPts: Array<[number, number, number]> = [];
  for (let i = 0; i <= 40; i++) {
    const x = lerp(-halfLen - 1, halfLen + 2.2, i / 40);
    const bowRise = Math.max(Math.abs(x) / halfLen - 0.78, 0) * 4.0;
    keelPts.push([x, -depthAt(clamp(x, -halfLen, halfLen)) - 0.3 + Math.pow(bowRise, 3) * 3.8, 0]);
  }
  builder.sweepRect(keelPts, 0.52, 0.9, upFlat);

  // Curved hull ribs
  for (let x = -halfLen + 0.7; x < halfLen - 0.3; x += 0.82) {
    const s0 = rng() < 0.12 ? lerp(-0.9, -0.25, rng()) : -Math.PI * 0.5;
    const s1 = rng() < 0.12 ? lerp(0.25, 0.9, rng()) : Math.PI * 0.5;
    const ribPts: Array<[number, number, number]> = [];
    for (let q = 0; q <= 14; q++) {
      ribPts.push(hullPt(x, lerp(s0, s1, q / 14)));
    }
    builder.sweepRect(ribPts, 0.24, 0.3, ribNormal);
  }

  // Planked outer shell with realistic storm breach holes
  const holes: ReadonlyArray<readonly [number, number, number, number]> = [
    [-2.5, 0.75, 3.0, 0.4],
    [6.5, -0.9, 2.2, 0.34],
    [10.8, 0.5, 1.6, 0.26],
    [-9.8, -0.55, 2.0, 0.3],
  ];
  const inBreach = (x: number, sMid: number): boolean => {
    for (const [hx, hs, rx, rs] of holes) {
      const dx = (x - hx) / rx;
      const ds = (sMid - hs) / rs;
      if (dx * dx + ds * ds < 1 + 0.42 * Math.sin(x * 3.1 + sMid * 9)) return true;
    }
    return false;
  };

  const strakes = 14;
  const xStations: number[] = [];
  for (let x = -halfLen + 0.35; x <= halfLen - 0.3; x += 0.85) xStations.push(x);

  for (let i = 0; i < strakes; i++) {
    const sA = lerp(-1.5, 1.5, i / strakes);
    const sB = lerp(-1.5, 1.5, (i + 1) / strakes);
    const sign = sA + sB < 0 ? -1 : 1;
    const sLo = sign < 0 ? sB : sA;
    const sHi = sign < 0 ? sA : sB;

    let prevQuad: [number, number, number, number] | null = null;
    for (const x of xStations) {
      const p0 = hullPt(x, sLo, 0.24);
      const p1 = hullPt(x, sHi, 0.13);
      const p2 = hullPt(x, sLo, 0.09);
      const p3 = hullPt(x, sHi, 0.09);
      const cur: [number, number, number, number] = [
        builder.v(p0[0], p0[1], p0[2]),
        builder.v(p1[0], p1[1], p1[2]),
        builder.v(p2[0], p2[1], p2[2]),
        builder.v(p3[0], p3[1], p3[2]),
      ];
      if (prevQuad && !inBreach(x - 0.42, (sA + sB) * 0.5)) {
        if (sign > 0) {
          builder.quad(prevQuad[0], prevQuad[1], cur[1], cur[0]);
          builder.quad(prevQuad[2], cur[2], cur[3], prevQuad[3]);
        } else {
          builder.quad(prevQuad[0], cur[0], cur[1], prevQuad[1]);
          builder.quad(prevQuad[2], prevQuad[3], cur[3], cur[2]);
        }
      }
      prevQuad = cur;
    }
  }

  for (const side of [-1, 1] as const) {
    const railPts: Array<[number, number, number]> = [];
    for (let x = -halfLen + 0.6; x <= halfLen - 0.6; x += 1) {
      railPts.push(hullPt(x, (side * Math.PI) / 2, 0.2));
    }
    builder.sweepRect(railPts, 0.3, 0.26, upFlat);
  }

  for (let x = -halfLen + 2; x < halfLen - 2; x += lerp(1.7, 2.9, rng())) {
    const b = beamAt(x);
    const sh = sheerAt(x);
    builder.sweepRect(
      [
        [x, sh - 0.25, -b],
        [x, sh - 0.2, 0],
        [x, sh - 0.25, b],
      ],
      0.24,
      0.24,
      upFlat
    );
  }
  for (let z = -3.6; z <= 3.6; z += 0.62) {
    let x = -halfLen + lerp(1, 5, rng());
    while (x < halfLen - 4) {
      const endX = Math.min(x + lerp(3, 8, rng()), halfLen - 3.5);
      if (rng() < 0.6) {
        const plankPts: Array<[number, number, number]> = [];
        for (let q = x; q <= endX; q += 1) {
          if (beamAt(q) > Math.abs(z) + 0.3) {
            plankPts.push([q, sheerAt(q) - 0.05, z]);
          }
        }
        if (plankPts.length > 1) builder.sweepRect(plankPts, 0.54, 0.07, upFlat);
      }
      x = endX + lerp(0.5, 2.8, rng());
    }
  }

  builder.sweepRect(
    [
      [6, -halfBeam + 0.6, 0],
      [6.1, 1, 0],
      [6.4, 7.5, 0.3],
      [6.8, 13.8, 0.8],
    ],
    (i) => 0.58 - i * 0.09,
    (i) => 0.58 - i * 0.09,
    () => [1, 0, 0]
  );
  builder.sweepRect(
    [
      [6.5, 8.8, -4.8],
      [6.5, 8.9, 0.3],
      [6.5, 8.5, 5.1],
    ],
    0.24,
    0.24,
    upFlat
  );
  builder.sweepRect(
    [
      [-3, -halfBeam + 0.6, 0],
      [-3.2, 1, 0.2],
      [-3.9, 5.8, 1.0],
      [-5.1, 9.0, 2.4],
    ],
    (i) => 0.7 - i * 0.09,
    (i) => 0.7 - i * 0.09,
    () => [1, 0, 0]
  );
  builder.sweepRect(
    [
      [halfLen + 1.2, 2.5, 0],
      [halfLen + 7.2, 5.0, 0.2],
    ],
    0.32,
    0.32,
    upFlat
  );

  return builder.toBufferGeometry('aAo');
}

export function buildMantaRayGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const spanSegs = 68;
  const chordSegs = 20;
  const rings: number[][] = [];

  for (let s = 0; s <= spanSegs; s++) {
    const n = (s / spanSegs) * 2 - 1;
    const an = Math.abs(n);

    let le =
      0.52 -
      0.74 * Math.pow(an, 1.35) +
      0.07 * Math.exp(-Math.pow((an - 0.13) / 0.05, 2)) -
      0.05 * Math.exp(-Math.pow(an / 0.05, 2)) -
      0.08 * Math.pow(an, 5);
    const te = -0.5 + 0.3 * Math.pow(an, 0.8) + 0.02 - 0.08 * Math.pow(an, 5);
    if (le < te + 0.004) le = te + 0.004;

    const thick =
      0.08 * Math.pow(1 - an, 1.15) + 0.004 + 0.12 * Math.exp(-Math.pow(n / 0.2, 2));
    const ring: number[] = [];
    for (let a = 0; a < chordSegs; a++) {
      const ang = (a / chordSegs) * Math.PI * 2;
      ring.push(
        builder.v(
          n,
          thick * Math.sin(ang) * (0.62 + 0.38 * Math.cos(ang)),
          lerp(te, le, 0.5 + 0.5 * Math.cos(ang)),
          n
        )
      );
    }
    rings.push(ring);
  }

  for (let s = 0; s < spanSegs; s++) {
    const r0 = rings[s]!;
    const r1 = rings[s + 1]!;
    for (let a = 0; a < chordSegs; a++) {
      const next = (a + 1) % chordSegs;
      builder.quad(r0[a]!, r1[a]!, r1[next]!, r0[next]!);
    }
  }

  const tailPts: Array<[number, number, number]> = [];
  for (let s = 0; s <= 8; s++) tailPts.push([0, 0, -0.42 - s * 0.19]);
  const tailStart = builder.positions.length / 3;
  builder.tube(tailPts, (idx) => 0.016 * (1 - idx / 9), 4, true);
  for (let i = tailStart; i < builder.aux.length; i++) builder.aux[i] = 0;

  for (const side of [-1, 1] as const) {
    const hornStart = builder.positions.length / 3;
    builder.tube(
      [
        [side * 0.12, -0.02, 0.48],
        [side * 0.135, -0.05, 0.6],
        [side * 0.115, -0.09, 0.69],
        [side * 0.085, -0.125, 0.74],
      ],
      (idx) => 0.045 * (1 - idx / 4.4),
      6,
      true
    );
    for (let i = hornStart; i < builder.aux.length; i++) builder.aux[i] = side * 0.1;
  }

  return builder.toBufferGeometry('aSpan');
}

export function buildFishGeometry(): THREE.BufferGeometry {
  const builder = new OrganicMeshBuilder();
  const xStations = [0.5, 0.3, 0.05, -0.22, -0.34] as const;
  const hProfile = [0.01, 0.13, 0.17, 0.09, 0.035] as const;
  const wProfile = [0.01, 0.05, 0.065, 0.03, 0.012] as const;

  const rings: number[][] = [];
  for (let f = 0; f < 5; f++) {
    const ring: number[] = [];
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2;
      ring.push(
        builder.v(xStations[f]!, Math.sin(ang) * hProfile[f]!, Math.cos(ang) * wProfile[f]!)
      );
    }
    rings.push(ring);
  }
  for (let f = 0; f < 4; f++) {
    const r0 = rings[f]!;
    const r1 = rings[f + 1]!;
    for (let s = 0; s < 6; s++) {
      const next = (s + 1) % 6;
      builder.quad(r0[s]!, r1[s]!, r1[next]!, r0[next]!);
    }
  }

  const a = builder.v(-0.32, 0, 0);
  const b = builder.v(-0.58, 0.21, 0);
  const c = builder.v(-0.46, 0, 0);
  const d = builder.v(-0.58, -0.21, 0);
  builder.tri(a, b, c);
  builder.tri(a, c, d);

  const d0 = builder.v(0.14, 0.14, 0);
  const d1 = builder.v(-0.08, 0.29, 0);
  const d2 = builder.v(-0.18, 0.10, 0);
  builder.tri(d0, d1, d2);

  for (const side of [-1, 1] as const) {
    const p0 = builder.v(0.16, -0.03, side * 0.045);
    const p1 = builder.v(-0.02, -0.09, side * 0.21);
    const p2 = builder.v(-0.08, -0.02, side * 0.035);
    builder.tri(p0, p1, p2);
  }

  return builder.toBufferGeometry('aAo');
}

export function buildKelpStripGeometry(rows = 7): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const vNorm = Math.sin((r / (rows - 1)) * Math.PI * 0.5);
    positions.push(-1, vNorm, 0);
    positions.push(1, vNorm, 0);
    uvs.push(-1, vNorm);
    uvs.push(1, vNorm);
  }

  for (let r = 0; r < rows - 1; r++) {
    const a = r * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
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
