import {
  type MapId,
  MAX_TYPES,
  ROLE_ARMOR,
  ROLE_CORE,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_NUTRIENT,
} from './types';

export const BIOME_SHALLOWS = 0;
export const BIOME_TRENCH = 1;
export const BIOME_VENT = 2;
export const BIOME_CURRENT = 3;
export const BIOME_COUNT = 4;

export interface BiomeDefinition {
  id: number;
  name: string;
  shortName: string;
  summary: string;
  lightMul: number;
  viscosityMul: number;
  forceMul: number;
  currentMul: number;
  energyFlowMul: number;
  colorHex: string;
  accentHex: string;
}

export const BIOMES: readonly BiomeDefinition[] = [
  {
    id: BIOME_SHALLOWS,
    name: 'Sunlit Shallows',
    shortName: 'Shallows',
    summary: '+Light · Calm Nursery',
    lightMul: 1.65,
    viscosityMul: 1.0,
    forceMul: 1.0,
    currentMul: 0.45,
    energyFlowMul: 1.1,
    colorHex: '#1B2D48',
    accentHex: '#38E8FF',
  },
  {
    id: BIOME_TRENCH,
    name: 'Abyssal Trench',
    shortName: 'Trench',
    summary: 'Low Light · +Predation',
    lightMul: 0.35,
    viscosityMul: 1.22,
    forceMul: 1.08,
    currentMul: 0.35,
    energyFlowMul: 0.95,
    colorHex: '#0E0B20',
    accentHex: '#C77DFF',
  },
  {
    id: BIOME_VENT,
    name: 'Thermal Vents',
    shortName: 'Vents',
    summary: '+Energy · Upwelling',
    lightMul: 0.90,
    viscosityMul: 0.78,
    forceMul: 1.24,
    currentMul: 1.55,
    energyFlowMul: 1.45,
    colorHex: '#2A1633',
    accentHex: '#FF5C8A',
  },
  {
    id: BIOME_CURRENT,
    name: 'Jet Stream',
    shortName: 'Currents',
    summary: 'Fast Fluid Currents',
    lightMul: 1.0,
    viscosityMul: 0.85,
    forceMul: 1.0,
    currentMul: 1.75,
    energyFlowMul: 1.0,
    colorHex: '#141E3A',
    accentHex: '#64DFDF',
  },
];

export interface BiomeZoneSeed {
  nx: number;
  ny: number;
  radius: number;
  biomeId: number;
}

// 8 deterministic zones evenly distributed across the world (shared between CPU & bg.frag.glsl)
export const BIOME_ZONE_SEEDS: readonly BiomeZoneSeed[] = [
  { nx: 0.22, ny: 0.76, radius: 0.26, biomeId: BIOME_SHALLOWS },
  { nx: 0.78, ny: 0.24, radius: 0.25, biomeId: BIOME_SHALLOWS },
  { nx: 0.76, ny: 0.74, radius: 0.25, biomeId: BIOME_TRENCH },
  { nx: 0.20, ny: 0.25, radius: 0.24, biomeId: BIOME_TRENCH },
  { nx: 0.48, ny: 0.22, radius: 0.19, biomeId: BIOME_VENT },
  { nx: 0.52, ny: 0.78, radius: 0.19, biomeId: BIOME_VENT },
  { nx: 0.28, ny: 0.50, radius: 0.22, biomeId: BIOME_CURRENT },
  { nx: 0.67, ny: 0.50, radius: 0.22, biomeId: BIOME_CURRENT },
];

export const BIOME_ZONE_COUNT = BIOME_ZONE_SEEDS.length;

export const BIOME_ZONE_DATA = new Float32Array(
  BIOME_ZONE_SEEDS.flatMap((z) => [z.nx, z.ny, z.radius, z.biomeId])
);

// Map 2: Tidal Atoll & Reef biome layout — sunlit central lagoon, 3 tidal gate jets,
// outer deep trenches, and only 1 minor SW thermal seep (energy shifts to sunlight & tidal upwelling).
export const ATOLL_BIOME_ZONE_SEEDS: readonly BiomeZoneSeed[] = [
  { nx: 0.50, ny: 0.50, radius: 0.29, biomeId: BIOME_SHALLOWS }, // Central Sunlit Lagoon
  { nx: 0.76, ny: 0.50, radius: 0.17, biomeId: BIOME_SHALLOWS }, // East Sunlit Reef Shelf
  { nx: 0.50, ny: 0.80, radius: 0.19, biomeId: BIOME_CURRENT },  // North Tidal Gate Jet
  { nx: 0.50, ny: 0.20, radius: 0.19, biomeId: BIOME_CURRENT },  // South Tidal Gate Jet
  { nx: 0.23, ny: 0.50, radius: 0.18, biomeId: BIOME_CURRENT },  // West Tidal Gate Jet
  { nx: 0.18, ny: 0.80, radius: 0.22, biomeId: BIOME_TRENCH },   // NW Outer Abyss
  { nx: 0.83, ny: 0.78, radius: 0.22, biomeId: BIOME_TRENCH },   // NE Outer Abyss
  { nx: 0.16, ny: 0.19, radius: 0.14, biomeId: BIOME_VENT },     // Minor SW Thermal Seep
];

export const ATOLL_BIOME_ZONE_DATA = new Float32Array(
  ATOLL_BIOME_ZONE_SEEDS.flatMap((z) => [z.nx, z.ny, z.radius, z.biomeId])
);

// Map 3: Abyssal Caves — 3-cavern negative-space sketch with skylight, deep vents & tunnel streams
export const CAVE_BIOME_ZONE_SEEDS: readonly BiomeZoneSeed[] = [
  { nx: 0.36, ny: 0.69, radius: 0.16, biomeId: BIOME_SHALLOWS }, // Upper-Left Skylight Cavern
  { nx: 0.22, ny: 0.17, radius: 0.20, biomeId: BIOME_TRENCH },   // Lower-Left Dark Cavern
  { nx: 0.80, ny: 0.39, radius: 0.20, biomeId: BIOME_TRENCH },   // Right Dark Cavern
  { nx: 0.85, ny: 0.20, radius: 0.14, biomeId: BIOME_TRENCH },   // SE Hanging Pocket
  { nx: 0.14, ny: 0.15, radius: 0.14, biomeId: BIOME_VENT },     // SW Cave Vent Fissure
  { nx: 0.86, ny: 0.40, radius: 0.14, biomeId: BIOME_VENT },     // East Cave Vent Fissure
  { nx: 0.56, ny: 0.54, radius: 0.16, biomeId: BIOME_CURRENT },  // Upper-Right Tunnel Stream
  { nx: 0.58, ny: 0.22, radius: 0.16, biomeId: BIOME_CURRENT },  // Lower-Right Tunnel Stream
];

export const CAVE_BIOME_ZONE_DATA = new Float32Array(
  CAVE_BIOME_ZONE_SEEDS.flatMap((z) => [z.nx, z.ny, z.radius, z.biomeId])
);

// Map 4: Glacial Crystal Rift — arctic melt pools, deep freezing fissures, brisk meltwater currents & 1 sub-glacial vent
export const GLACIER_BIOME_ZONE_SEEDS: readonly BiomeZoneSeed[] = [
  { nx: 0.28, ny: 0.72, radius: 0.22, biomeId: BIOME_SHALLOWS }, // NW Arctic Melt Pool
  { nx: 0.74, ny: 0.28, radius: 0.22, biomeId: BIOME_SHALLOWS }, // SE Arctic Melt Pool
  { nx: 0.22, ny: 0.24, radius: 0.22, biomeId: BIOME_TRENCH },   // SW Deep Fissure
  { nx: 0.50, ny: 0.50, radius: 0.22, biomeId: BIOME_TRENCH },   // Central Ice Chasm
  { nx: 0.78, ny: 0.74, radius: 0.22, biomeId: BIOME_TRENCH },   // NE Ice Abyss
  { nx: 0.36, ny: 0.50, radius: 0.19, biomeId: BIOME_CURRENT },  // West Glacial Channel
  { nx: 0.64, ny: 0.50, radius: 0.19, biomeId: BIOME_CURRENT },  // East Glacial Channel
  { nx: 0.22, ny: 0.22, radius: 0.14, biomeId: BIOME_VENT },     // Sub-Glacial Thermal Seep
];

export const GLACIER_BIOME_ZONE_DATA = new Float32Array(
  GLACIER_BIOME_ZONE_SEEDS.flatMap((z) => [z.nx, z.ny, z.radius, z.biomeId])
);

export function getBiomeZonesForMap(mapId: MapId): readonly BiomeZoneSeed[] {
  if (mapId === 'tidal-atoll') return ATOLL_BIOME_ZONE_SEEDS;
  if (mapId === 'abyssal-caves') return CAVE_BIOME_ZONE_SEEDS;
  if (mapId === 'cryo-glacier') return GLACIER_BIOME_ZONE_SEEDS;
  return BIOME_ZONE_SEEDS;
}

export function getBiomeZoneDataForMap(mapId: MapId): Float32Array {
  if (mapId === 'tidal-atoll') return ATOLL_BIOME_ZONE_DATA;
  if (mapId === 'abyssal-caves') return CAVE_BIOME_ZONE_DATA;
  if (mapId === 'cryo-glacier') return GLACIER_BIOME_ZONE_DATA;
  return BIOME_ZONE_DATA;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function sampleBiomeWeights(
  nx: number,
  ny: number,
  mapId: MapId = 'archipelago'
): [number, number, number, number] {
  const zones = getBiomeZonesForMap(mapId);
  const weights: [number, number, number, number] = [0.05, 0.05, 0.05, 0.05];
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const dx = nx - z.nx;
    const dy = ny - z.ny;
    const invR = 1 / Math.max(0.05, z.radius);
    const d2 = (dx * dx + dy * dy) * invR * invR;
    const w = Math.exp(-d2 * 1.45);
    weights[z.biomeId] += w;
  }
  const sum = weights[0] + weights[1] + weights[2] + weights[3];
  const invSum = sum > 1e-6 ? 1 / sum : 0.25;
  weights[0] *= invSum;
  weights[1] *= invSum;
  weights[2] *= invSum;
  weights[3] *= invSum;
  return weights;
}

export function getDominantBiome(nx: number, ny: number, mapId: MapId = 'archipelago'): number {
  const w = sampleBiomeWeights(nx, ny, mapId);
  let bestId = 0;
  let bestW = w[0];
  for (let b = 1; b < BIOME_COUNT; b++) {
    if (w[b] > bestW) {
      bestW = w[b];
      bestId = b;
    }
  }
  return bestId;
}

export function sampleCurrentFieldInto(
  nx: number,
  ny: number,
  timeSeconds: number,
  outXY: Float32Array,
  mapId: MapId = 'archipelago'
): void {
  const phase = timeSeconds * 0.22;
  const psiX = Math.sin(nx * Math.PI * 2.0 + phase) * Math.cos(ny * Math.PI * 2.0);
  const psiY = Math.cos(nx * Math.PI * 2.0 - phase * 0.7) * Math.sin(ny * Math.PI * 2.0);
  let fx = psiX * 55 + Math.sin(ny * Math.PI * 3.0 + phase) * 35;
  let fy = psiY * 45 + Math.cos(nx * Math.PI * 3.0 - phase * 0.5) * 28;

  if (mapId === 'tidal-atoll') {
    // Gentle circular lagoon gyre + breathing tidal pulse through the 4 reef gates
    const rx = nx - 0.5;
    const ry = ny - 0.5;
    const r = Math.hypot(rx, ry);
    if (r > 1e-4) {
      const invR = 1 / r;
      const gyre = Math.exp(-Math.pow((r - 0.34) / 0.14, 2)) * 68;
      fx += -ry * invR * gyre;
      fy += rx * invR * gyre;
      const tide = Math.sin(timeSeconds * 0.35) * Math.exp(-Math.pow((r - 0.28) / 0.10, 2)) * 55;
      fx += rx * invR * tide;
      fy += ry * invR * tide;
    }
  } else if (mapId === 'abyssal-caves') {
    // Calm subterranean water with gentle directional drift along upper & lower tunnels
    fx *= 0.48;
    fy *= 0.48;
    const upperTunnel = Math.exp(-Math.pow((ny - 0.54) / 0.08, 2)) * 42;
    const lowerTunnel = Math.exp(-Math.pow((ny - 0.22) / 0.08, 2)) * 42;
    fx += upperTunnel * (0.75 + 0.25 * Math.cos(timeSeconds * 0.35));
    fx -= lowerTunnel * (0.75 + 0.25 * Math.sin(timeSeconds * 0.35));
  } else if (mapId === 'cryo-glacier') {
    // Brisk diagonal meltwater current sweeping between the crystal clusters
    const crossBand = Math.exp(-Math.pow((ny - 0.50) / 0.14, 2)) * 62;
    fx += crossBand * (0.8 + 0.2 * Math.sin(timeSeconds * 0.45));
    fy += Math.sin(nx * Math.PI * 2.0 + timeSeconds * 0.35) * 28;
  }

  // Swirling eddies around Thermal Vents
  const zones = getBiomeZonesForMap(mapId);
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.biomeId !== BIOME_VENT) continue;
    const dx = nx - z.nx;
    const dy = ny - z.ny;
    const d2 = dx * dx + dy * dy;
    const r2 = z.radius * z.radius;
    if (d2 < r2 && d2 > 1e-6) {
      const falloff = 1 - d2 / r2;
      const invD = 1 / Math.sqrt(d2);
      // Tangential swirl + gentle outward upwelling
      fx += (-dy * invD * 85 + dx * invD * 22) * falloff;
      fy += (dx * invD * 85 + dy * invD * 22) * falloff;
    }
  }

  outXY[0] = fx;
  outXY[1] = fy;
}

export function sampleCurrentField(
  nx: number,
  ny: number,
  timeSeconds: number
): [number, number] {
  const out = new Float32Array(2);
  sampleCurrentFieldInto(nx, ny, timeSeconds, out);
  return [out[0], out[1]];
}

export function buildBiomeMatrices(
  baseMatrixFlat: Float32Array,
  numTypes: number,
  speciesSlots: Uint8Array,
  outMatrices: Float32Array[]
): void {
  const n = Math.min(Math.max(0, numTypes), MAX_TYPES);
  for (let b = 0; b < BIOME_COUNT; b++) {
    const mat = outMatrices[b];
    mat.fill(0);
    for (let r = 0; r < n; r++) {
      const roleR = speciesSlots[r];
      for (let c = 0; c < n; c++) {
        const roleC = speciesSlots[c];
        let v = baseMatrixFlat[r * MAX_TYPES + c];

        if (b === BIOME_SHALLOWS) {
          // Calmer nursery: more nutrient clumping & membrane cohesion, gentler predation
          if (roleR === ROLE_NUTRIENT && roleC === ROLE_NUTRIENT) v += 0.16;
          if (roleR === ROLE_MEMBRANE && roleC === ROLE_MEMBRANE) v += 0.12;
          if (roleR === ROLE_MOUTH && roleC === ROLE_CORE) v -= 0.12;
        } else if (b === BIOME_TRENCH) {
          // Aggressive hunting ground: stronger predation toward core & membrane
          if (roleR === ROLE_MOUTH && roleC === ROLE_CORE) v += 0.40;
          if (roleR === ROLE_MOUTH && roleC === ROLE_MEMBRANE) v += 0.25;
          if (roleR === ROLE_ARMOR && roleC === ROLE_MOUTH) v -= 0.25;
        } else if (b === BIOME_VENT) {
          // High-energy volatile interactions
          v *= 1.25;
        }
        // BIOME_CURRENT uses baseline matrix unmodified (fast migration corridor)

        mat[r * MAX_TYPES + c] = clamp(v, -1, 1);
      }
    }
  }
}

export const BIOME_GRID_W = 64;
export const BIOME_GRID_H = 44;

export class BiomeFieldGrid {
  public readonly biomeId = new Uint8Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly lightMul = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly viscMul = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly forceMul = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly currentMul = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly energyFlowMul = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly lightGradX = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);
  public readonly lightGradY = new Float32Array(BIOME_GRID_W * BIOME_GRID_H);

  constructor() {
    this.rebuild();
  }

  public rebuild(mapId: MapId = 'archipelago'): void {
    for (let gy = 0; gy < BIOME_GRID_H; gy++) {
      const ny = (gy + 0.5) / BIOME_GRID_H;
      for (let gx = 0; gx < BIOME_GRID_W; gx++) {
        const nx = (gx + 0.5) / BIOME_GRID_W;
        const idx = gy * BIOME_GRID_W + gx;
        const w = sampleBiomeWeights(nx, ny, mapId);

        let bestId = 0;
        let bestW = w[0];
        let light = 0;
        let visc = 0;
        let force = 0;
        let curr = 0;
        let eFlow = 0;
        for (let b = 0; b < BIOME_COUNT; b++) {
          const def = BIOMES[b];
          const wb = w[b];
          if (wb > bestW) {
            bestW = wb;
            bestId = b;
          }
          light += def.lightMul * wb;
          visc += def.viscosityMul * wb;
          force += def.forceMul * wb;
          curr += def.currentMul * wb;
          eFlow += def.energyFlowMul * wb;
        }

        this.biomeId[idx] = bestId;
        this.lightMul[idx] = light;
        this.viscMul[idx] = visc;
        this.forceMul[idx] = force;
        this.currentMul[idx] = curr;
        this.energyFlowMul[idx] = eFlow;
      }
    }

    // Compute normalized light gradient for gentle phototaxis toward Sunlit Shallows
    for (let gy = 0; gy < BIOME_GRID_H; gy++) {
      const y0 = gy > 0 ? gy - 1 : 0;
      const y1 = gy < BIOME_GRID_H - 1 ? gy + 1 : BIOME_GRID_H - 1;
      for (let gx = 0; gx < BIOME_GRID_W; gx++) {
        const x0 = gx > 0 ? gx - 1 : 0;
        const x1 = gx < BIOME_GRID_W - 1 ? gx + 1 : BIOME_GRID_W - 1;
        const idx = gy * BIOME_GRID_W + gx;
        this.lightGradX[idx] = this.lightMul[gy * BIOME_GRID_W + x1] - this.lightMul[gy * BIOME_GRID_W + x0];
        this.lightGradY[idx] = this.lightMul[y1 * BIOME_GRID_W + gx] - this.lightMul[y0 * BIOME_GRID_W + gx];
      }
    }
  }

  public sampleCellIndex(x: number, y: number, worldWidth: number, worldHeight: number): number {
    let gx = Math.floor((x / Math.max(1, worldWidth)) * BIOME_GRID_W);
    let gy = Math.floor((y / Math.max(1, worldHeight)) * BIOME_GRID_H);
    if (gx < 0) gx = 0;
    else if (gx >= BIOME_GRID_W) gx = BIOME_GRID_W - 1;
    if (gy < 0) gy = 0;
    else if (gy >= BIOME_GRID_H) gy = BIOME_GRID_H - 1;
    return gy * BIOME_GRID_W + gx;
  }
}
