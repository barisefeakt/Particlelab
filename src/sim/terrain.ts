import type { MapId } from './types';

export interface TerrainSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

export function normalizeMapId(id?: string): MapId {
  if (id === 'tidal-atoll') return 'tidal-atoll';
  if (id === 'abyssal-caves') return 'abyssal-caves';
  if (id === 'cryo-glacier') return 'cryo-glacier';
  return 'archipelago';
}

export function mapIdToCode(id: MapId): number {
  if (id === 'tidal-atoll') return 1;
  if (id === 'abyssal-caves') return 2;
  if (id === 'cryo-glacier') return 3;
  return 0;
}

export function getMapEnvDefaults(mapId: MapId): {
  temperature: number;
  lightExposure: number;
  toxicity: number;
} {
  if (mapId === 'abyssal-caves') {
    return { temperature: 19, lightExposure: 0.28, toxicity: 0.32 };
  }
  if (mapId === 'cryo-glacier') {
    return { temperature: 4, lightExposure: 0.72, toxicity: 0.0 };
  }
  if (mapId === 'tidal-atoll') {
    return { temperature: 26, lightExposure: 1.15, toxicity: 0.0 };
  }
  return { temperature: 25, lightExposure: 1.0, toxicity: 0.0 };
}

export const TERRAIN_SEG_COUNT = 22;
export const TERRAIN_GRID_W = 280;
export const TERRAIN_GRID_H = 188;
export const TERRAIN_SMIN_K = 0.045;

// 22 curved, smooth-blended rock capsule segments in normalized [0, 1] x [0, 1] space
// sculpting cave arches, pond mouth sills, caldera outcrops, abyssal overhangs, and seamounts
// inside the organic non-rectangular basin coastline. Leaves (0.50, 0.50) and biome hubs open.
export const TERRAIN_SEGMENTS: readonly TerrainSegment[] = [
  // Cave 1: NW Sunlit Pond north arch & pond entrance sill
  { ax: 0.08, ay: 0.76, bx: 0.12, by: 0.88, r: 0.032 },
  { ax: 0.12, ay: 0.88, bx: 0.24, by: 0.89, r: 0.030 },
  { ax: 0.24, ay: 0.89, bx: 0.28, by: 0.81, r: 0.026 },
  // Cave 2: NE Abyssal Cavern roof & dark overhang
  { ax: 0.80, ay: 0.90, bx: 0.91, by: 0.85, r: 0.030 },
  { ax: 0.91, ay: 0.85, bx: 0.93, by: 0.70, r: 0.032 },
  { ax: 0.91, ay: 0.67, bx: 0.84, by: 0.63, r: 0.025 },
  // Cave 3: South Hydrothermal Caldera rim wall
  { ax: 0.37, ay: 0.12, bx: 0.46, by: 0.07, r: 0.028 },
  { ax: 0.46, ay: 0.07, bx: 0.57, by: 0.10, r: 0.028 },
  { ax: 0.57, ay: 0.10, bx: 0.62, by: 0.17, r: 0.024 },
  // West Coral Cove sea-arch & rocky cape flank
  { ax: 0.08, ay: 0.59, bx: 0.15, by: 0.61, r: 0.022 },
  { ax: 0.10, ay: 0.40, bx: 0.17, by: 0.39, r: 0.022 },
  { ax: 0.08, ay: 0.32, bx: 0.15, by: 0.21, r: 0.026 },
  // SE Lagoon & East Cliff Promontory ribs
  { ax: 0.79, ay: 0.44, bx: 0.87, by: 0.41, r: 0.028 },
  { ax: 0.86, ay: 0.15, bx: 0.92, by: 0.24, r: 0.026 },
  { ax: 0.76, ay: 0.10, bx: 0.85, by: 0.13, r: 0.024 },
  // Sculpted Mid-Basin Seamounts, Pond Mouth Pillars & Volcanic Ridges
  { ax: 0.35, ay: 0.60, bx: 0.42, by: 0.67, r: 0.024 },
  { ax: 0.59, ay: 0.59, bx: 0.65, by: 0.51, r: 0.022 },
  { ax: 0.34, ay: 0.34, bx: 0.40, by: 0.29, r: 0.020 },
  { ax: 0.63, ay: 0.82, bx: 0.69, by: 0.88, r: 0.024 },
  { ax: 0.28, ay: 0.15, bx: 0.34, by: 0.11, r: 0.023 },
  { ax: 0.67, ay: 0.34, bx: 0.71, by: 0.27, r: 0.019 },
  { ax: 0.29, ay: 0.56, bx: 0.32, by: 0.53, r: 0.018 },
];

export const TERRAIN_SEG_A_DATA = new Float32Array(
  TERRAIN_SEGMENTS.flatMap((s) => [s.ax, s.ay, s.bx, s.by])
);

export const TERRAIN_SEG_R_DATA = new Float32Array(TERRAIN_SEGMENTS.map((s) => s.r));

// Map 2: Tidal Atoll & Reef — circular broken barrier reef around a shallow sunlit lagoon
// with 4 wide tidal gates (N/S/E/W), 2 small inner bommies, and deep outer ocean trench crags.
export const ATOLL_TERRAIN_SEGMENTS: readonly TerrainSegment[] = [
  // NE Barrier Arc
  { ax: 0.67, ay: 0.59, bx: 0.64, by: 0.68, r: 0.028 },
  { ax: 0.64, ay: 0.68, bx: 0.58, by: 0.75, r: 0.028 },
  { ax: 0.58, ay: 0.75, bx: 0.55, by: 0.77, r: 0.024 },
  // NW Barrier Arc
  { ax: 0.45, ay: 0.77, bx: 0.42, by: 0.75, r: 0.024 },
  { ax: 0.42, ay: 0.75, bx: 0.36, by: 0.68, r: 0.028 },
  { ax: 0.36, ay: 0.68, bx: 0.33, by: 0.59, r: 0.028 },
  // SW Barrier Arc
  { ax: 0.33, ay: 0.41, bx: 0.36, by: 0.32, r: 0.028 },
  { ax: 0.36, ay: 0.32, bx: 0.42, by: 0.25, r: 0.028 },
  { ax: 0.42, ay: 0.25, bx: 0.45, by: 0.23, r: 0.024 },
  // SE Barrier Arc
  { ax: 0.55, ay: 0.23, bx: 0.58, by: 0.25, r: 0.024 },
  { ax: 0.58, ay: 0.25, bx: 0.64, by: 0.32, r: 0.028 },
  { ax: 0.64, ay: 0.32, bx: 0.67, by: 0.41, r: 0.028 },
  // 2 Inner Lagoon Coral Bommies (leave 0.50, 0.50 wide open)
  { ax: 0.44, ay: 0.56, bx: 0.46, by: 0.60, r: 0.017 },
  { ax: 0.54, ay: 0.40, bx: 0.56, by: 0.44, r: 0.017 },
  // 8 Outer Ocean Trench Crags / Pillars
  { ax: 0.14, ay: 0.69, bx: 0.20, by: 0.77, r: 0.026 },
  { ax: 0.80, ay: 0.77, bx: 0.86, by: 0.69, r: 0.026 },
  { ax: 0.86, ay: 0.31, bx: 0.80, by: 0.23, r: 0.026 },
  { ax: 0.20, ay: 0.23, bx: 0.14, by: 0.31, r: 0.026 },
  { ax: 0.11, ay: 0.48, bx: 0.14, by: 0.54, r: 0.022 },
  { ax: 0.86, ay: 0.46, bx: 0.89, by: 0.52, r: 0.022 },
  { ax: 0.48, ay: 0.935, bx: 0.53, by: 0.935, r: 0.042 },
  { ax: 0.47, ay: 0.065, bx: 0.52, by: 0.065, r: 0.042 },
];

export const ATOLL_SEG_A_DATA = new Float32Array(
  ATOLL_TERRAIN_SEGMENTS.flatMap((s) => [s.ax, s.ay, s.bx, s.by])
);

export const ATOLL_SEG_R_DATA = new Float32Array(ATOLL_TERRAIN_SEGMENTS.map((s) => s.r));

// Map 3: Abyssal Caves — negative-space cave network matching the 3-cavern sketch:
// massive central solid rock island surrounded by 3 big irregular caverns, mid-left waystation,
// NW/SE alcoves, and 3 tight winding tunnels. All 22 segments stay strictly in solid rock walls.
export const CAVE_TERRAIN_SEGMENTS: readonly TerrainSegment[] = [
  // Massive central solid rock island (0.44..0.63, 0.31..0.46)
  { ax: 0.45, ay: 0.39, bx: 0.56, by: 0.40, r: 0.036 },
  { ax: 0.48, ay: 0.34, bx: 0.60, by: 0.35, r: 0.030 },
  { ax: 0.52, ay: 0.44, bx: 0.62, by: 0.42, r: 0.026 },
  // Outer NW rock wall framing Upper-Left cavern
  { ax: 0.06, ay: 0.88, bx: 0.16, by: 0.86, r: 0.032 },
  { ax: 0.12, ay: 0.71, bx: 0.14, by: 0.60, r: 0.028 },
  { ax: 0.14, ay: 0.54, bx: 0.16, by: 0.42, r: 0.028 },
  // Outer North & NE rock headland
  { ax: 0.57, ay: 0.88, bx: 0.72, by: 0.86, r: 0.036 },
  { ax: 0.75, ay: 0.82, bx: 0.90, by: 0.78, r: 0.036 },
  { ax: 0.64, ay: 0.71, bx: 0.78, by: 0.68, r: 0.032 },
  { ax: 0.84, ay: 0.64, bx: 0.94, by: 0.62, r: 0.030 },
  // Outer South-Central rock headland below lower-right tunnel
  { ax: 0.47, ay: 0.07, bx: 0.62, by: 0.08, r: 0.030 },
  { ax: 0.66, ay: 0.08, bx: 0.78, by: 0.07, r: 0.028 },
  // Small cavern shelf ledges strictly on outer edges (keep tunnel centerlines clear)
  { ax: 0.25, ay: 0.82, bx: 0.30, by: 0.84, r: 0.018 },
  { ax: 0.43, ay: 0.83, bx: 0.49, by: 0.82, r: 0.018 },
  { ax: 0.03, ay: 0.42, bx: 0.05, by: 0.34, r: 0.022 },
  { ax: 0.03, ay: 0.05, bx: 0.08, by: 0.03, r: 0.022 },
  { ax: 0.95, ay: 0.26, bx: 0.97, by: 0.19, r: 0.022 },
  { ax: 0.92, ay: 0.54, bx: 0.96, by: 0.48, r: 0.020 },
  // Subtle rock outcrops framing the waystation flanks
  { ax: 0.18, ay: 0.49, bx: 0.21, by: 0.45, r: 0.020 },
  { ax: 0.18, ay: 0.32, bx: 0.20, by: 0.29, r: 0.018 },
  { ax: 0.38, ay: 0.47, bx: 0.42, by: 0.44, r: 0.020 },
  { ax: 0.72, ay: 0.18, bx: 0.75, by: 0.22, r: 0.020 },
];

export const CAVE_SEG_A_DATA = new Float32Array(
  CAVE_TERRAIN_SEGMENTS.flatMap((s) => [s.ax, s.ay, s.bx, s.by])
);

export const CAVE_SEG_R_DATA = new Float32Array(CAVE_TERRAIN_SEGMENTS.map((s) => s.r));

// Map 4: Glacial Crystal Rift — 4 sharp branched dendritic ice-crystal clusters
// + outer rift ice fangs. Combined with exact min() (no smooth blending) for crisp crystalline silhouettes.
export const GLACIER_TERRAIN_SEGMENTS: readonly TerrainSegment[] = [
  // Cluster 1: NW Dendritic Ice Crystal (spine + 3 sharp 60° branches)
  { ax: 0.17, ay: 0.70, bx: 0.30, by: 0.76, r: 0.019 },
  { ax: 0.21, ay: 0.72, bx: 0.19, by: 0.82, r: 0.013 },
  { ax: 0.24, ay: 0.73, bx: 0.27, by: 0.65, r: 0.013 },
  { ax: 0.27, ay: 0.75, bx: 0.32, by: 0.83, r: 0.011 },
  // Cluster 2: NE Frost Spire Crystal
  { ax: 0.69, ay: 0.74, bx: 0.83, by: 0.68, r: 0.019 },
  { ax: 0.74, ay: 0.72, bx: 0.71, by: 0.62, r: 0.013 },
  { ax: 0.77, ay: 0.71, bx: 0.82, by: 0.80, r: 0.013 },
  { ax: 0.72, ay: 0.73, bx: 0.65, by: 0.79, r: 0.011 },
  // Cluster 3: SW Shattered Glacier Shard
  { ax: 0.18, ay: 0.26, bx: 0.32, by: 0.31, r: 0.019 },
  { ax: 0.23, ay: 0.28, bx: 0.21, by: 0.38, r: 0.013 },
  { ax: 0.27, ay: 0.29, bx: 0.29, by: 0.19, r: 0.013 },
  { ax: 0.21, ay: 0.27, bx: 0.14, by: 0.20, r: 0.011 },
  // Cluster 4: SE Branched Crystal Star
  { ax: 0.68, ay: 0.29, bx: 0.82, by: 0.24, r: 0.019 },
  { ax: 0.73, ay: 0.27, bx: 0.70, by: 0.17, r: 0.013 },
  { ax: 0.76, ay: 0.26, bx: 0.80, by: 0.36, r: 0.013 },
  { ax: 0.79, ay: 0.25, bx: 0.87, by: 0.19, r: 0.011 },
  // Sharp Rift Ice Fangs jutting from N/S/E/W canyon walls (center (0.50, 0.50) wide open)
  { ax: 0.48, ay: 0.90, bx: 0.52, by: 0.76, r: 0.018 },
  { ax: 0.52, ay: 0.10, bx: 0.48, by: 0.24, r: 0.018 },
  { ax: 0.10, ay: 0.51, bx: 0.20, by: 0.49, r: 0.017 },
  { ax: 0.90, ay: 0.49, bx: 0.80, by: 0.51, r: 0.017 },
  // Two small floating inner ice prism shards flanking central rift
  { ax: 0.39, ay: 0.55, bx: 0.43, by: 0.61, r: 0.012 },
  { ax: 0.57, ay: 0.39, bx: 0.61, by: 0.45, r: 0.012 },
];

export const GLACIER_SEG_A_DATA = new Float32Array(
  GLACIER_TERRAIN_SEGMENTS.flatMap((s) => [s.ax, s.ay, s.bx, s.by])
);

export const GLACIER_SEG_R_DATA = new Float32Array(GLACIER_TERRAIN_SEGMENTS.map((s) => s.r));

export function getTerrainSegDataForMap(mapId: MapId): {
  segA: Float32Array;
  segR: Float32Array;
} {
  if (mapId === 'tidal-atoll') {
    return { segA: ATOLL_SEG_A_DATA, segR: ATOLL_SEG_R_DATA };
  }
  if (mapId === 'abyssal-caves') {
    return { segA: CAVE_SEG_A_DATA, segR: CAVE_SEG_R_DATA };
  }
  if (mapId === 'cryo-glacier') {
    return { segA: GLACIER_SEG_A_DATA, segR: GLACIER_SEG_R_DATA };
  }
  return { segA: TERRAIN_SEG_A_DATA, segR: TERRAIN_SEG_R_DATA };
}

// Normalized surface-anchor hints for seeding rooted flora and cave fungi
export const PLANT_ANCHOR_HINTS: readonly [number, number][] = [
  [0.14, 0.78],
  [0.22, 0.83],
  [0.37, 0.68],
  [0.43, 0.60],
  [0.60, 0.59],
  [0.65, 0.52],
  [0.77, 0.39],
  [0.83, 0.28],
  [0.36, 0.38],
  // West Coral Cove & shallow pond rims
  [0.13, 0.55],
  [0.20, 0.47],
  [0.28, 0.58],
  [0.66, 0.78],
  [0.69, 0.32],
  // Bay walls & reef capes
  [0.14, 0.68],
  [0.79, 0.40],
  [0.54, 0.90],
  [0.75, 0.16],
];

export const FUNGI_ANCHOR_HINTS: readonly [number, number][] = [
  [0.84, 0.81],
  [0.86, 0.75],
  [0.83, 0.68],
  [0.45, 0.13],
  [0.55, 0.14],
  [0.16, 0.29],
  [0.12, 0.23],
  [0.15, 0.83],
  // East cliff overhangs & deep basin rims
  [0.81, 0.17],
  [0.88, 0.25],
  [0.29, 0.19],
  [0.71, 0.82],
  // North rift & SW abyss walls
  [0.64, 0.79],
  [0.13, 0.35],
  [0.42, 0.81],
];

export const ATOLL_PLANT_ANCHOR_HINTS: readonly [number, number][] = [
  [0.62, 0.62],
  [0.58, 0.70],
  [0.42, 0.70],
  [0.38, 0.62],
  [0.38, 0.38],
  [0.42, 0.30],
  [0.58, 0.30],
  [0.62, 0.38],
  [0.46, 0.58],
  [0.54, 0.42],
  [0.70, 0.52],
  [0.74, 0.46],
];

export const ATOLL_FUNGI_ANCHOR_HINTS: readonly [number, number][] = [
  [0.21, 0.73],
  [0.79, 0.73],
  [0.79, 0.27],
  [0.21, 0.27],
  [0.17, 0.52],
  [0.83, 0.48],
  [0.68, 0.66],
  [0.32, 0.66],
  [0.32, 0.34],
  [0.68, 0.34],
  [0.50, 0.85],
  [0.50, 0.15],
];

export const CAVE_PLANT_ANCHOR_HINTS: readonly [number, number][] = [
  [0.34, 0.77],
  [0.42, 0.76],
  [0.26, 0.68],
  [0.38, 0.60],
  [0.29, 0.42],
  [0.34, 0.39],
  [0.74, 0.48],
  [0.82, 0.46],
  [0.14, 0.24],
  [0.25, 0.23],
  [0.52, 0.56],
  [0.62, 0.49],
  [0.54, 0.24],
  [0.66, 0.30],
];

export const CAVE_FUNGI_ANCHOR_HINTS: readonly [number, number][] = [
  [0.10, 0.28],
  [0.09, 0.14],
  [0.20, 0.10],
  [0.32, 0.12],
  [0.85, 0.17],
  [0.88, 0.24],
  [0.87, 0.36],
  [0.79, 0.31],
  [0.30, 0.52],
  [0.31, 0.28],
  [0.56, 0.51],
  [0.58, 0.19],
  [0.46, 0.69],
  [0.71, 0.39],
];

export const GLACIER_PLANT_ANCHOR_HINTS: readonly [number, number][] = [
  [0.25, 0.78],
  [0.28, 0.68],
  [0.74, 0.76],
  [0.70, 0.64],
  [0.25, 0.34],
  [0.29, 0.22],
  [0.75, 0.32],
  [0.71, 0.20],
  [0.41, 0.59],
  [0.59, 0.42],
  [0.49, 0.79],
  [0.51, 0.21],
];

export const GLACIER_FUNGI_ANCHOR_HINTS: readonly [number, number][] = [
  [0.18, 0.68],
  [0.32, 0.80],
  [0.82, 0.66],
  [0.66, 0.77],
  [0.16, 0.22],
  [0.33, 0.29],
  [0.84, 0.22],
  [0.66, 0.27],
  [0.18, 0.50],
  [0.82, 0.50],
  [0.47, 0.84],
  [0.53, 0.16],
];

export function getAnchorHintsForMap(mapId: MapId): {
  plant: readonly [number, number][];
  fungi: readonly [number, number][];
} {
  if (mapId === 'tidal-atoll') {
    return { plant: ATOLL_PLANT_ANCHOR_HINTS, fungi: ATOLL_FUNGI_ANCHOR_HINTS };
  }
  if (mapId === 'abyssal-caves') {
    return { plant: CAVE_PLANT_ANCHOR_HINTS, fungi: CAVE_FUNGI_ANCHOR_HINTS };
  }
  if (mapId === 'cryo-glacier') {
    return { plant: GLACIER_PLANT_ANCHOR_HINTS, fungi: GLACIER_FUNGI_ANCHOR_HINTS };
  }
  return { plant: PLANT_ANCHOR_HINTS, fungi: FUNGI_ANCHOR_HINTS };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Procedural mineral/iron vein richness along rock surfaces (matches bg.frag.glsl verbatim).
 * Returns [0.55, 1.55] multiplier for anchored Root / Holdfast mineral absorption.
 */
export function evaluateRockMineralRichness(nx: number, ny: number, mapId: MapId = 'archipelago'): number {
  const wave = Math.sin(nx * 24.0 + ny * 18.0) * Math.cos(ny * 22.0 - nx * 16.0);
  const caveBoost = mapId === 'abyssal-caves' ? 0.12 : 0.0;
  return clamp(1.0 + 0.45 * wave + caveBoost, 0.55, 1.65);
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

const OPEN_BASIN_CENTERS: readonly [number, number][] = [
  [0.50, 0.50],
  [0.20, 0.75],
  [0.79, 0.25],
  [0.77, 0.74],
  [0.22, 0.25],
  [0.49, 0.22],
  [0.52, 0.78],
  [0.17, 0.50],
];

const ATOLL_OPEN_CENTERS: readonly [number, number][] = [
  [0.50, 0.50],
  [0.76, 0.50],
  [0.24, 0.50],
  [0.50, 0.81],
  [0.50, 0.19],
  [0.22, 0.78],
  [0.78, 0.78],
  [0.20, 0.21],
];

const CAVE_OPEN_CENTERS: readonly [number, number][] = [
  [0.35, 0.69],
  [0.22, 0.17],
  [0.80, 0.39],
  [0.31, 0.40],
  [0.10, 0.28],
  [0.85, 0.20],
  [0.56, 0.54],
  [0.58, 0.22],
];

const GLACIER_OPEN_CENTERS: readonly [number, number][] = [
  [0.50, 0.50],
  [0.36, 0.66],
  [0.64, 0.34],
  [0.42, 0.36],
  [0.58, 0.64],
  [0.34, 0.50],
  [0.66, 0.50],
  [0.50, 0.34],
];

function triWave(x: number): number {
  const f = ((x % 1) + 1) % 1;
  return Math.abs(f - 0.5) * 2.0 - 0.5;
}

/**
 * Exact procedural SDF matching bg.frag.glsl verbatim.
 * Returns signed distance in normalized world-height units (< 0 inside rock, > 0 open water).
 */
export function evaluateTerrainSdfNorm(
  nx: number,
  ny: number,
  aspect: number,
  includeOuterRim = true,
  mapId: MapId = 'archipelago'
): number {
  const px = nx * aspect;
  const py = ny;
  const isGlacier = mapId === 'cryo-glacier';
  const segs =
    mapId === 'tidal-atoll'
      ? ATOLL_TERRAIN_SEGMENTS
      : mapId === 'abyssal-caves'
        ? CAVE_TERRAIN_SEGMENTS
        : isGlacier
          ? GLACIER_TERRAIN_SEGMENTS
          : TERRAIN_SEGMENTS;
  let d = 10.0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const segD = sdSegment(px, py, s.ax * aspect, s.ay, s.bx * aspect, s.by) - s.r;
    d = isGlacier ? Math.min(d, segD) : sminPoly(d, segD, TERRAIN_SMIN_K);
  }
  if (includeOuterRim) {
    let coastWarp =
      Math.sin(px * 6.2 + Math.cos(py * 5.8) * 1.4) * 0.020 +
      Math.cos(py * 9.4 - px * 4.8) * 0.014 +
      Math.sin(px * 15.0 + py * 12.0) * 0.007;

    let dWater = 10.0;
    if (mapId === 'tidal-atoll') {
      const ex = (px - 0.5 * aspect) / 1.44;
      const ey = py - 0.5;
      dWater = Math.hypot(ex, ey) - 0.455;
    } else if (mapId === 'abyssal-caves') {
      coastWarp *= 0.45;
      const addCave = (ax: number, ay: number, bx: number, by: number, r: number): void => {
        const b = sdSegment(px, py, ax * aspect, ay, bx * aspect, by) - r;
        dWater = sminPoly(dWater, b, 0.032);
      };
      // Upper-Left big cavern
      addCave(0.29, 0.67, 0.42, 0.70, 0.105);
      addCave(0.39, 0.72, 0.46, 0.73, 0.072);
      addCave(0.28, 0.62, 0.36, 0.61, 0.068);
      // Lower-Left big cavern + NW alcove pocket
      addCave(0.11, 0.16, 0.34, 0.17, 0.102);
      addCave(0.09, 0.25, 0.10, 0.30, 0.052);
      // Mid-Left waystation chamber
      addCave(0.28, 0.40, 0.35, 0.40, 0.052);
      // Right big cavern + SE hanging pocket
      addCave(0.73, 0.40, 0.88, 0.38, 0.108);
      addCave(0.72, 0.45, 0.78, 0.46, 0.068);
      addCave(0.83, 0.20, 0.87, 0.20, 0.050);
      addCave(0.84, 0.29, 0.85, 0.22, 0.034);
      // 3 tight winding tunnels wrapping the solid central rock island
      addCave(0.31, 0.56, 0.31, 0.44, 0.038); // West upper tunnel
      addCave(0.31, 0.36, 0.30, 0.23, 0.038); // West lower tunnel
      addCave(0.41, 0.59, 0.56, 0.54, 0.040); // Upper-right tunnel A
      addCave(0.56, 0.54, 0.70, 0.44, 0.040); // Upper-right tunnel B
      addCave(0.36, 0.17, 0.58, 0.22, 0.040); // Lower-right tunnel A
      addCave(0.58, 0.22, 0.72, 0.34, 0.040); // Lower-right tunnel B
    } else if (isGlacier) {
      coastWarp =
        triWave(px * 1.15 + py * 0.45) * 0.022 +
        triWave(py * 1.85 - px * 0.75) * 0.016 +
        triWave(px * 3.1 + py * 2.2) * 0.008;
      const addRift = (ax: number, ay: number, bx: number, by: number, r: number): void => {
        const b = sdSegment(px, py, ax * aspect, ay, bx * aspect, by) - r;
        dWater = Math.min(dWater, b);
      };
      // Angular glacial rift canyon with crystalline corridors (no soft blobbing)
      addRift(0.18, 0.74, 0.46, 0.62, 0.175); // NW Glacial Fjord
      addRift(0.44, 0.50, 0.56, 0.50, 0.250); // Central Crystal Chasm
      addRift(0.54, 0.62, 0.82, 0.72, 0.175); // NE Ice Vault
      addRift(0.18, 0.26, 0.46, 0.38, 0.175); // SW Deep Fissure
      addRift(0.54, 0.38, 0.82, 0.26, 0.175); // SE Frozen Basin
      addRift(0.12, 0.50, 0.88, 0.50, 0.155); // Cross Rift Strait
    } else {
      // Organic non-rectangular landscape carved from overlapping bays, ponds, fjords & channels
      const addBasin = (ax: number, ay: number, bx: number, by: number, r: number): void => {
        const b = sdSegment(px, py, ax * aspect, ay, bx * aspect, by) - r;
        dWater = sminPoly(dWater, b, 0.105);
      };
      addBasin(0.44, 0.52, 0.58, 0.47, 0.255); // Central Sea
      addBasin(0.17, 0.74, 0.24, 0.75, 0.132); // NW Sunlit Tidal Pond
      addBasin(0.25, 0.70, 0.40, 0.58, 0.092); // NW Pond Channel
      addBasin(0.48, 0.71, 0.55, 0.80, 0.132); // North Thermal Vent Rift Bay
      addBasin(0.74, 0.75, 0.84, 0.73, 0.150); // NE Abyssal Cavern & Deep Fjord
      addBasin(0.61, 0.66, 0.74, 0.74, 0.098); // NE Cavern Passage
      addBasin(0.12, 0.50, 0.27, 0.49, 0.102); // West Coral Cove
      addBasin(0.26, 0.49, 0.41, 0.49, 0.095); // West-Central Strait
      addBasin(0.18, 0.25, 0.29, 0.29, 0.142); // SW Dark Sunken Trench
      addBasin(0.29, 0.30, 0.42, 0.42, 0.095); // SW Trench Channel
      addBasin(0.45, 0.23, 0.54, 0.22, 0.132); // South Hydrothermal Caldera
      addBasin(0.76, 0.23, 0.84, 0.29, 0.148); // SE Sunlit Coral Lagoon
      addBasin(0.63, 0.39, 0.75, 0.29, 0.102); // SE Lagoon Narrows
    }

    const edgeX = sminPoly(px, aspect - px, 0.06);
    const edgeY = sminPoly(py, 1.0 - py, 0.06);
    const edgeMin = sminPoly(edgeX, edgeY, 0.06);
    const outerSdf = isGlacier
      ? Math.min(-dWater + coastWarp, edgeMin - 0.022)
      : sminPoly(-dWater + coastWarp, edgeMin - 0.022, 0.045);
    d = isGlacier ? Math.min(d, outerSdf) : sminPoly(d, outerSdf, 0.055);
  }
  const rough = isGlacier
    ? triWave(px * 4.5 + py * 2.1) * 0.0045 + triWave(px * 8.2 - py * 6.4) * 0.0025
    : Math.sin(px * 19.0 + Math.cos(py * 17.0)) * 0.0055 +
      Math.cos(px * 37.0 - py * 31.0) * 0.0028;
  return d + rough;
}

/**
 * Procedural seafloor water-depth field matching bg.frag.glsl verbatim.
 * Returns normalized depth in [0.05, 1.0]: 0.05 = shallowest sunlit pond/reef terrace,
 * 1.0 = deepest abyssal trench.
 */
export function evaluateWaterDepthNorm(
  nx: number,
  ny: number,
  aspect: number,
  sdfNorm: number,
  mapId: MapId = 'archipelago'
): number {
  const px = nx * aspect;
  const py = ny;
  const addGauss = (cx: number, cy: number, r: number, amp: number): number => {
    const dx = nx - cx;
    const dy = ny - cy;
    const invR = 1.0 / r;
    const d2 = (dx * dx + dy * dy) * invR * invR;
    return amp * Math.exp(-d2 * 1.65);
  };

  if (mapId === 'tidal-atoll') {
    const rad = Math.hypot((nx - 0.5) * 1.05, ny - 0.5);
    const t = clamp((rad - 0.22) / 0.16, 0.0, 1.0);
    const ringDrop = t * t * (3.0 - 2.0 * t);
    let depth = 0.15 + ringDrop * 0.69;
    depth += addGauss(0.76, 0.50, 0.16, -0.28); // East Reef Terrace
    depth += addGauss(0.16, 0.19, 0.17, 0.14);  // SW Abyssal Seep
    depth +=
      Math.sin(px * 6.5 + Math.cos(py * 5.2) * 1.2) * 0.045 +
      Math.cos(py * 7.8 - px * 4.4) * 0.032;
    if (sdfNorm > 0.0) {
      depth -= 0.22 * Math.exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }

  if (mapId === 'abyssal-caves') {
    let depth = 0.78;
    depth += addGauss(0.36, 0.69, 0.16, -0.32); // Upper-Left skylight cavern
    depth += addGauss(0.22, 0.17, 0.16, 0.14);  // Lower-Left deep cavern
    depth += addGauss(0.80, 0.39, 0.16, 0.12);  // Right deep cavern
    depth += addGauss(0.85, 0.20, 0.10, 0.16);  // SE hanging pocket
    depth +=
      Math.sin(px * 6.5 + Math.cos(py * 5.2) * 1.2) * 0.04 +
      Math.cos(py * 7.8 - px * 4.4) * 0.03;
    if (sdfNorm > 0.0) {
      depth -= 0.18 * Math.exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }

  if (mapId === 'cryo-glacier') {
    let depth = 0.50;
    depth += addGauss(0.22, 0.76, 0.18, -0.28); // NW shallow melt pool
    depth += addGauss(0.78, 0.24, 0.18, -0.28); // SE shallow melt pool
    depth += addGauss(0.22, 0.24, 0.19, 0.36);  // SW sub-glacial rift
    depth += addGauss(0.50, 0.48, 0.20, 0.34);  // Central rift trench
    depth += addGauss(0.78, 0.76, 0.19, 0.36);  // NE ice abyss
    depth +=
      triWave(px * 2.2 + py * 1.3) * 0.045 +
      triWave(py * 2.9 - px * 1.9) * 0.030;
    if (sdfNorm > 0.0) {
      depth -= 0.20 * Math.exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }

  let depth = 0.56;
  // Shallow sunlit ponds, coral cove & reef terraces (subtract Gaussian bowls)
  depth += addGauss(0.20, 0.76, 0.20, -0.44); // NW Sunlit Tidal Pond
  depth += addGauss(0.79, 0.24, 0.20, -0.42); // SE Coral Lagoon
  depth += addGauss(0.15, 0.50, 0.14, -0.32); // West Coral Cove
  depth += addGauss(0.38, 0.63, 0.12, -0.22); // Mid-West Seamount Shoal

  // Deep abyssal dark trenches (add Gaussian troughs)
  depth += addGauss(0.78, 0.75, 0.21, 0.40);  // NE Abyssal Cavern
  depth += addGauss(0.21, 0.24, 0.20, 0.36);  // SW Sunken Abyss

  // Gentle organic seafloor relief
  depth +=
    Math.sin(px * 6.5 + Math.cos(py * 5.2) * 1.2) * 0.055 +
    Math.cos(py * 7.8 - px * 4.4) * 0.04;

  // Couple to rock coastlines: islands & cave walls rise out of a submerged coastal apron
  if (sdfNorm > 0.0) {
    depth -= 0.24 * Math.exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
  }

  return clamp(depth, 0.05, 1.0);
}

export class TerrainField {
  public readonly sdf = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  public readonly normX = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  public readonly normY = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  public readonly waterDepth = new Float32Array(TERRAIN_GRID_W * TERRAIN_GRID_H);
  private readonly tmp3 = new Float32Array(3);
  private builtW = -1;
  private builtH = -1;
  private builtOuterRim = true;
  private builtMapId: MapId = 'archipelago';

  public rebuild(
    worldWidth: number,
    worldHeight: number,
    includeOuterRim = true,
    mapId: MapId = this.builtMapId
  ): void {
    const W = Math.max(1, worldWidth);
    const H = Math.max(1, worldHeight);
    if (
      W === this.builtW &&
      H === this.builtH &&
      includeOuterRim === this.builtOuterRim &&
      mapId === this.builtMapId
    ) {
      return;
    }
    this.builtW = W;
    this.builtH = H;
    this.builtOuterRim = includeOuterRim;
    this.builtMapId = mapId;

    const aspect = W / H;
    for (let gy = 0; gy < TERRAIN_GRID_H; gy++) {
      const ny = gy / (TERRAIN_GRID_H - 1);
      for (let gx = 0; gx < TERRAIN_GRID_W; gx++) {
        const nx = gx / (TERRAIN_GRID_W - 1);
        const idx = gy * TERRAIN_GRID_W + gx;
        const sdfNorm = evaluateTerrainSdfNorm(nx, ny, aspect, includeOuterRim, mapId);
        this.sdf[idx] = sdfNorm * H;
        this.waterDepth[idx] = evaluateWaterDepthNorm(nx, ny, aspect, sdfNorm, mapId);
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

  /**
   * Zero-allocation bilinear sample storing [distWorld, normalX, normalY, waterDepth] into out4.
   */
  public sampleAllInto(
    x: number,
    y: number,
    worldWidth: number,
    worldHeight: number,
    out4: Float32Array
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

    const depth =
      this.waterDepth[i00] * w00 +
      this.waterDepth[i10] * w10 +
      this.waterDepth[i01] * w01 +
      this.waterDepth[i11] * w11;

    out4[0] = dist;
    out4[1] = nx;
    out4[2] = ny;
    out4[3] = depth;
  }

  /**
   * Zero-allocation bilinear water-depth sample in [0.05, 1.0].
   */
  public sampleDepth(
    x: number,
    y: number,
    worldWidth: number,
    worldHeight: number
  ): number {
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

    return (
      this.waterDepth[i00] * (itx * ity) +
      this.waterDepth[i10] * (tx * ity) +
      this.waterDepth[i01] * (itx * ty) +
      this.waterDepth[i11] * (tx * ty)
    );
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
    const tmp = this.tmp3;
    let px = clamp(x, margin, Math.max(margin, W - margin));
    let py = clamp(y, margin, Math.max(margin, H - margin));
    for (let iter = 0; iter < 14; iter++) {
      this.sampleInto(px, py, W, H, tmp);
      if (tmp[0] >= margin) break;
      const push = margin - tmp[0] + 4;
      px = clamp(px + tmp[1] * push, margin, Math.max(margin, W - margin));
      py = clamp(py + tmp[2] * push, margin, Math.max(margin, H - margin));
    }
    this.sampleInto(px, py, W, H, tmp);
    if (tmp[0] < margin) {
      // Redirect deep-peninsula spawns toward the nearest open basin center
      const nx = px / W;
      const ny = py / H;
      let bestX = 0.5;
      let bestY = 0.5;
      let bestD2 = Infinity;
      const centers =
        this.builtMapId === 'tidal-atoll'
          ? ATOLL_OPEN_CENTERS
          : this.builtMapId === 'abyssal-caves'
            ? CAVE_OPEN_CENTERS
            : this.builtMapId === 'cryo-glacier'
              ? GLACIER_OPEN_CENTERS
              : OPEN_BASIN_CENTERS;
      for (let i = 0; i < centers.length; i++) {
        const bx = centers[i][0];
        const by = centers[i][1];
        const dx = nx - bx;
        const dy = ny - by;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestX = bx;
          bestY = by;
        }
      }
      px = clamp((bestX + (Math.random() - 0.5) * 0.06) * W, margin, Math.max(margin, W - margin));
      py = clamp((bestY + (Math.random() - 0.5) * 0.06) * H, margin, Math.max(margin, H - margin));
      for (let iter = 0; iter < 4; iter++) {
        this.sampleInto(px, py, W, H, tmp);
        if (tmp[0] >= margin) break;
        const push = margin - tmp[0] + 4;
        px = clamp(px + tmp[1] * push, margin, Math.max(margin, W - margin));
        py = clamp(py + tmp[2] * push, margin, Math.max(margin, H - margin));
      }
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
    const tmp = this.tmp3;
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
    const tmp = this.tmp3;
    this.sampleInto(x, y, W, H, tmp);
    const tanX = -tmp[2] * dirSign;
    const tanY = tmp[1] * dirSign;
    const tx = clamp(x + tanX * 115, 40, Math.max(40, W - 40));
    const ty = clamp(y + tanY * 115, 40, Math.max(40, H - 40));
    this.findSurfaceAnchorSpot(tx / W, ty / H, W, H, out3);
  }
}
