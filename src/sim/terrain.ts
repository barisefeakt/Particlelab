export interface TerrainSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

export const TERRAIN_SEG_COUNT = 22;
export const TERRAIN_GRID_W = 280;
export const TERRAIN_GRID_H = 188;
export const TERRAIN_SMIN_K = 0.045;

// 22 curved, smooth-blended rock capsule segments in normalized [0, 1] x [0, 1] space
// forming 4 organic small caves/grottoes, east canyon narrows, and sculpted mid-basin seamounts.
// Leaves center (0.50, 0.50) and biome seeds open.
export const TERRAIN_SEGMENTS: readonly TerrainSegment[] = [
  // Cave 1: NW Sunlit Grotto (opens SE)
  { ax: 0.08, ay: 0.76, bx: 0.12, by: 0.88, r: 0.032 },
  { ax: 0.12, ay: 0.88, bx: 0.24, by: 0.89, r: 0.030 },
  { ax: 0.24, ay: 0.89, bx: 0.28, by: 0.81, r: 0.026 },
  // Cave 2: NE Abyssal Cavern (opens W)
  { ax: 0.80, ay: 0.89, bx: 0.91, by: 0.85, r: 0.030 },
  { ax: 0.91, ay: 0.85, bx: 0.92, by: 0.70, r: 0.032 },
  { ax: 0.92, ay: 0.70, bx: 0.83, by: 0.65, r: 0.026 },
  // Cave 3: South Hydrothermal Alcove (opens N)
  { ax: 0.37, ay: 0.14, bx: 0.46, by: 0.09, r: 0.028 },
  { ax: 0.46, ay: 0.09, bx: 0.57, by: 0.12, r: 0.028 },
  { ax: 0.57, ay: 0.12, bx: 0.61, by: 0.20, r: 0.024 },
  // Cave 4: West Coral Lagoon / Sea-Arch
  { ax: 0.08, ay: 0.54, bx: 0.15, by: 0.56, r: 0.024 },
  { ax: 0.15, ay: 0.56, bx: 0.20, by: 0.47, r: 0.024 },
  { ax: 0.09, ay: 0.34, bx: 0.17, by: 0.21, r: 0.028 },
  // East Canyon Narrows & Reef Wall
  { ax: 0.74, ay: 0.36, bx: 0.86, by: 0.32, r: 0.027 },
  { ax: 0.86, ay: 0.32, bx: 0.92, by: 0.20, r: 0.028 },
  { ax: 0.76, ay: 0.12, bx: 0.85, by: 0.15, r: 0.024 },
  // Sculpted Mid-Basin Seamounts, Arches & Reef Pillars
  { ax: 0.35, ay: 0.60, bx: 0.42, by: 0.67, r: 0.024 },
  { ax: 0.58, ay: 0.59, bx: 0.65, by: 0.51, r: 0.024 },
  { ax: 0.33, ay: 0.35, bx: 0.39, by: 0.30, r: 0.022 },
  { ax: 0.62, ay: 0.82, bx: 0.69, by: 0.88, r: 0.025 },
  { ax: 0.26, ay: 0.18, bx: 0.31, by: 0.12, r: 0.023 },
  { ax: 0.68, ay: 0.36, bx: 0.70, by: 0.26, r: 0.022 },
  { ax: 0.28, ay: 0.46, bx: 0.32, by: 0.43, r: 0.020 },
];

export const TERRAIN_SEG_A_DATA = new Float32Array(
  TERRAIN_SEGMENTS.flatMap((s) => [s.ax, s.ay, s.bx, s.by])
);

export const TERRAIN_SEG_R_DATA = new Float32Array(TERRAIN_SEGMENTS.map((s) => s.r));

// Normalized surface-anchor hints for seeding rooted flora and cave fungi
export const PLANT_ANCHOR_HINTS: readonly [number, number][] = [
  [0.14, 0.78],
  [0.22, 0.83],
  [0.37, 0.68],
  [0.43, 0.60],
  [0.60, 0.59],
  [0.66, 0.52],
  [0.77, 0.39],
  [0.83, 0.26],
  [0.36, 0.40],
  // West Coral Lagoon & mid-basin seamounts
  [0.12, 0.60],
  [0.22, 0.50],
  [0.30, 0.49],
  [0.65, 0.79],
  [0.67, 0.30],
  // Outer canyon basin wall spots
  [0.06, 0.56],
  [0.94, 0.44],
  [0.54, 0.94],
  [0.28, 0.07],
];

export const FUNGI_ANCHOR_HINTS: readonly [number, number][] = [
  [0.84, 0.81],
  [0.86, 0.75],
  [0.83, 0.69],
  [0.46, 0.14],
  [0.54, 0.16],
  [0.16, 0.28],
  [0.10, 0.25],
  [0.15, 0.84],
  // East canyon narrows & deeper rock shelves
  [0.81, 0.18],
  [0.89, 0.24],
  [0.28, 0.17],
  [0.71, 0.84],
  // Outer basin walls
  [0.94, 0.20],
  [0.06, 0.16],
  [0.72, 0.94],
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function sminPoly(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0.0, 1.0);
  return b * (1.0 - h) + a * h - k * h * (1.0 - h);
}

function sdSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 1e-10 ? clamp((pax * bax + pay * bay) / denom, 0.0, 1.0) : 0.0;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Exact procedural SDF matching bg.frag.glsl verbatim.
 * Returns signed distance in normalized world-height units (< 0 inside rock, > 0 open water).
 */
export function evaluateTerrainSdfNorm(
  nx: number,
  ny: number,
  aspect: number,
  includeOuterRim = true
): number {
  const px = nx * aspect;
  const py = ny;
  let d = 10.0;
  for (let i = 0; i < TERRAIN_SEG_COUNT; i++) {
    const s = TERRAIN_SEGMENTS[i];
    const segD = sdSegment(px, py, s.ax * aspect, s.ay, s.bx * aspect, s.by) - s.r;
    d = sminPoly(d, segD, TERRAIN_SMIN_K);
  }
  if (includeOuterRim) {
    const edgeX = sminPoly(px, aspect - px, 0.08);
    const edgeY = sminPoly(py, 1.0 - py, 0.08);
    const edgeMin = sminPoly(edgeX, edgeY, 0.08);
    const coveWave =
      Math.sin(px * 9.5 + Math.cos(py * 8.0) * 1.1) * 0.014 +
      Math.cos(py * 13.0 - px * 6.5) * 0.011;
    const outerSdf = edgeMin - (0.034 + coveWave);
    d = sminPoly(d, outerSdf, 0.055);
  }
  const rough =
    Math.sin(px * 19.0 + Math.cos(py * 17.0)) * 0.0055 +
    Math.cos(px * 37.0 - py * 31.0) * 0.0028;
  return d + rough;
}

export class TerrainField {
  public readonly sdf = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  public readonly normX = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  public readonly normY = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  private builtW = -1;
  private builtH = -1;
  private builtOuterRim = true;

  public rebuild(worldWidth: number, worldHeight: number, includeOuterRim = true): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    if (W === this.builtW && H === this.builtH && includeOuterRim === this.builtOuterRim) return;
    this.builtW = W;
    this.builtH = H;
    this.builtOuterRim = includeOuterRim;

    const aspect = W / H;
    for (let gy = 0; gy < TERRAIN_GRID_H; gy++) {
      const ny = gy / (TERRAIN_GRID_H - 1);
      for (let gx = 0; gx < TERRAIN_GRID_W; gx++) {
        const nx = gx / (TERRAIN_GRID_W - 1);
        this.sdf[gy * TERRAIN_GRID_W + gx] =
          evaluateTerrainSdfNorm(nx, ny, aspect, includeOuterRim) * H;
      }
    }

    const dxWorld = W / (TERRAIN_GRID_W - 1);
    const dyWorld = H / (TERRAIN_GRID_H - 1);
    for (let gy = 0; gy < TERRAIN_GRID_H; gy++) {
      const y0 = gy > 0 ? gy - 1 : 0;
      const y1 = gy < TERRAIN_GRID_H - 1 ? gy + 1 : TERRAIN_GRID_H - 1;
      const invDy = 1 / ((y1 - y0) * dyWorld);
      for (let gx = 0; gx < TERRAIN_GRID_W; gx++) {
        const x0 = gx > 0 ? gx - 1 : 0;
        const x1 = gx < TERRAIN_GRID_W - 1 ? gx + 1 : TERRAIN_GRID_W - 1;
        const invDx = 1 / ((x1 - x0) * dxWorld);
        const idx = gy * TERRAIN_GRID_W + gx;
        const gxVal = (this.sdf[gy * TERRAIN_GRID_W + x1] - this.sdf[gy * TERRAIN_GRID_W + x0]) * invDx;
        const gyVal = (this.sdf[y1 * TERRAIN_GRID_W + gx] - this.sdf[y0 * TERRAIN_GRID_W + gx]) * invDy;
        const len = Math.sqrt(gxVal * gxVal + gyVal * gyVal);
        if (len > 1e-6) {
          this.normX[idx] = gxVal / len;
          this.normY[idx] = gyVal / len;
        } else {
          this.normX[idx] = 0;
          this.normY[idx] = 1;
        }
      }
    }
  }

  /**
   * Zero-allocation bilinear sample storing [distWorld, normalX, normalY] into out3.
   */
  public sampleInto(
    x: number,
    y: number,
    worldWidth: number,
    worldHeight: number,
    out3: Float32Array
  ): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    if (W !== this.builtW || H !== this.builtH) {
      this.rebuild(W, H);
    }

    const fx = clamp((x / W) * (TERRAIN_GRID_W - 1), 0, TERRAIN_GRID_W - 1.0001);
    const fy = clamp((y / H) * (TERRAIN_GRID_H - 1), 0, TERRAIN_GRID_H - 1.0001);
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const itx = 1 - tx;
    const ity = 1 - ty;

    const i00 = iy * TERRAIN_GRID_W + ix;
    const i10 = i00 + 1;
    const i01 = i00 + TERRAIN_GRID_W;
    const i11 = i01 + 1;

    const w00 = itx * ity;
    const w10 = tx * ity;
    const w01 = itx * ty;
    const w11 = tx * ty;

    const dist =
      this.sdf[i00] * w00 +
      this.sdf[i10] * w10 +
      this.sdf[i01] * w01 +
      this.sdf[i11] * w11;

    let nx =
      this.normX[i00] * w00 +
      this.normX[i10] * w10 +
      this.normX[i01] * w01 +
      this.normX[i11] * w11;
    let ny =
      this.normY[i00] * w00 +
      this.normY[i10] * w10 +
      this.normY[i01] * w01 +
      this.normY[i11] * w11;
    const nLen = Math.sqrt(nx * nx + ny * ny);
    if (nLen > 1e-6) {
      nx /= nLen;
      ny /= nLen;
    } else {
      nx = 0;
      ny = 1;
    }

    out3[0] = dist;
    out3[1] = nx;
    out3[2] = ny;
  }

  public findOpenSpot(
    x: number,
    y: number,
    margin: number,
    worldWidth: number,
    worldHeight: number,
    outXY: Float32Array
  ): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    const tmp = new Float32Array(3);
    let px = clamp(x, margin, Math.max(margin, W - margin));
    let py = clamp(y, margin, Math.max(margin, H - margin));
    for (let iter = 0; iter < 6; iter++) {
      this.sampleInto(px, py, W, H, tmp);
      if (tmp[0] >= margin) break;
      const push = margin - tmp[0] + 4;
      px = clamp(px + tmp[1] * push, margin, Math.max(margin, W - margin));
      py = clamp(py + tmp[2] * push, margin, Math.max(margin, H - margin));
    }
    outXY[0] = px;
    outXY[1] = py;
  }

  /**
   * Finds a spot just outside a rock surface (dist ≈ 20) and outputs [x, y, outwardAngle].
   */
  public findSurfaceAnchorSpot(
    targetNx: number,
    targetNy: number,
    worldWidth: number,
    worldHeight: number,
    out3: Float32Array
  ): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    const tmp = new Float32Array(3);
    let px = clamp(targetNx * W, 40, Math.max(40, W - 40));
    let py = clamp(targetNy * H, 40, Math.max(40, H - 40));
    const targetDist = 20;

    for (let iter = 0; iter < 12; iter++) {
      this.sampleInto(px, py, W, H, tmp);
      const err = targetDist - tmp[0];
      if (Math.abs(err) < 4) break;
      const step = clamp(err, -260, 260);
      px = clamp(px + tmp[1] * step, 40, Math.max(40, W - 40));
      py = clamp(py + tmp[2] * step, 40, Math.max(40, H - 40));
    }
    this.sampleInto(px, py, W, H, tmp);
    if (tmp[0] < 14) {
      px = clamp(px + tmp[1] * (18 - tmp[0]), 40, Math.max(40, W - 40));
      py = clamp(py + tmp[2] * (18 - tmp[0]), 40, Math.max(40, H - 40));
    }
    out3[0] = px;
    out3[1] = py;
    out3[2] = Math.atan2(tmp[2], tmp[1]);
  }

  /**
   * Finds a neighboring wall anchor spot stepped tangentially along the current rock surface.
   */
  public findAdjacentSurfaceSpot(
    x: number,
    y: number,
    dirSign: number,
    worldWidth: number,
    worldHeight: number,
    out3: Float32Array
  ): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    const tmp = new Float32Array(3);
    this.sampleInto(x, y, W, H, tmp);
    const tanX = -tmp[2] * dirSign;
    const tanY = tmp[1] * dirSign;
    const tx = clamp(x + tanX * 115, 40, Math.max(40, W - 40));
    const ty = clamp(y + tanY * 115, 40, Math.max(40, H - 40));
    this.findSurfaceAnchorSpot(tx / W, ty / H, W, H, out3);
  }
}
