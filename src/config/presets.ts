import type { OpticsParams, SimParams } from '../sim/types';

export interface SpawnRecipe {
  swimmers: number;
  predators: number;
  producers: number;
  kelp: number;
  corals: number;
  archons: number;
  fungi: number;
  worms: number;
  reefs: number;
  nutrientClouds: number;
  particlesPerCloud: number;
  ambientRogues: number;
  ciliates?: number;
  filaments?: number;
  slimeMolds?: number;
  parasites?: number;
  diatoms?: number;
  acidophiles?: number;
  methanogens?: number;
  cryos?: number;
  caveLichens?: number;
  snareFungi?: number;
  yeasts?: number;
  bacilli?: number;
  volvox?: number;
  hydras?: number;
  mosses?: number;
}

export interface PresetDefinition {
  id: string;
  name: string;
  description: string;
  numTypes: number;
  bioEnabled?: boolean;
  spawnRecipe?: SpawnRecipe;
  matrix: number[][];
  paramsOverride?: Partial<
    Pick<
      SimParams,
      | 'rMax'
      | 'forceStrength'
      | 'beta'
      | 'viscosity'
      | 'depthRatio'
      | 'biomesEnabled'
      | 'obstaclesEnabled'
      | 'seasonsEnabled'
      | 'virusesEnabled'
      | 'currentStrength'
      | 'mutationRate'
      | 'carryingCapacity'
    >
  >;
}

export const DEFAULT_SIM_PARAMS: SimParams = {
  numTypes: 8,
  totalParticles: 5000,
  carryingCapacity: 5500,
  forceStrength: 900,
  rMax: 140,
  beta: 0.24,
  viscosity: 0.38,
  boundaryMode: 'wall',
  depthRatio: 1.8,
  bioEnabled: true,
  biomesEnabled: true,
  obstaclesEnabled: true,
  seasonsEnabled: true,
  virusesEnabled: true,
  maxVirions: 256,
  currentStrength: 1.0,
  mutationRate: 0.35,
  temperature: 25,
  lightExposure: 1.0,
  nutrientRichness: 1.0,
  toxicity: 0.0,
  simSpeed: 1.0,
  paused: false,
};

export const DEFAULT_OPTICS_PARAMS: OpticsParams = {
  focalDepth: 0.90,
  foregroundTransparency: 1.00,
  depthBlurIntensity: 1.00,
  cellRadius: 6.5,
  showBonds: true,
};

// Lively 8-role base matrix:
// 0 Muscle, 1 Mouth, 2 Membrane, 3 Sensor, 4 Core, 5 Nutrient, 6 Armor, 7 Chloroplast/Emitter
const ECO_MATRIX: number[][] = [
  // Msc   Mth   Mem   Sns   Cor   Nut   Arm   Chl
  [ 0.00,  0.00,  0.04,  0.00,  0.00,  0.10, -0.05,  0.00], // Muscle
  [ 0.00, -0.14,  0.20,  0.00,  0.55,  0.55, -0.55,  0.32], // Mouth seeks prey/core/chloroplast, avoids armor
  [ 0.00, -0.08, -0.06,  0.00,  0.02,  0.05,  0.02,  0.00], // Membrane keeps personal space
  [ 0.00, -0.10,  0.00,  0.00,  0.08,  0.48, -0.08,  0.25], // Sensor steers toward food/producers
  [ 0.00, -0.10,  0.02,  0.00, -0.04,  0.18,  0.02,  0.02], // Core keeps gentle personal space
  [ 0.00, -0.10,  0.00,  0.00,  0.00,  0.04,  0.00,  0.00], // Nutrient gently disperses instead of clumping on Plants
  [-0.08, -0.60,  0.02,  0.00,  0.02,  0.00, -0.04,  0.00], // Armor strongly repels mouths
  [ 0.00, -0.18,  0.00,  0.00,  0.02,  0.08,  0.00, -0.05], // Chloroplast/Emitter spaces out
];

export const PRESETS: readonly PresetDefinition[] = [
  {
    id: 'ecosystem',
    name: 'Living Ecosystem',
    description: 'All 6 races (Plants, Archaea, Fungi, Bacteria, Protists, Fauna) evolving with patterned colonies across biomes.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      // Balanced ~40-44 starting organisms per race
      producers: 10,
      kelp: 8,
      corals: 6,
      filaments: 6,
      reefs: 6,
      mosses: 8,
      archons: 14,
      acidophiles: 10,
      methanogens: 10,
      cryos: 10,
      fungi: 12,
      caveLichens: 10,
      snareFungi: 10,
      yeasts: 12,
      swimmers: 18,
      parasites: 12,
      bacilli: 14,
      ciliates: 12,
      slimeMolds: 10,
      diatoms: 12,
      volvox: 10,
      predators: 14,
      worms: 14,
      hydras: 12,
      nutrientClouds: 16,
      particlesPerCloud: 22,
      ambientRogues: 340,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 140,
      forceStrength: 900,
      beta: 0.24,
      viscosity: 0.38,
      depthRatio: 1.8,
      biomesEnabled: true,
      obstaclesEnabled: true,
      currentStrength: 1.0,
      mutationRate: 0.35,
    },
  },
  {
    id: 'predator-prey',
    name: 'Hunters & Grazers',
    description: 'Bacteria packs hunt evolving swimmers while Plants and Fungi recycle biomass.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      swimmers: 84,
      predators: 48,
      producers: 26,
      kelp: 18,
      corals: 10,
      archons: 20,
      fungi: 26,
      worms: 18,
      reefs: 8,
      nutrientClouds: 16,
      particlesPerCloud: 20,
      ambientRogues: 320,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 145,
      forceStrength: 960,
      beta: 0.24,
      viscosity: 0.36,
      depthRatio: 1.8,
      biomesEnabled: true,
      obstaclesEnabled: true,
      currentStrength: 0.9,
      mutationRate: 0.4,
    },
  },
  {
    id: 'coral-reef',
    name: 'Armored Reef',
    description: 'Dense Plant reefs, Archaea vents, and Fungi networks feeding grazing worms.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      swimmers: 40,
      predators: 22,
      producers: 52,
      kelp: 44,
      corals: 34,
      archons: 38,
      fungi: 38,
      worms: 24,
      reefs: 22,
      nutrientClouds: 16,
      particlesPerCloud: 20,
      ambientRogues: 340,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 135,
      forceStrength: 880,
      beta: 0.24,
      viscosity: 0.44,
      depthRatio: 1.8,
      biomesEnabled: true,
      obstaclesEnabled: true,
      currentStrength: 1.15,
      mutationRate: 0.3,
    },
  },
  {
    id: 'symbiosis',
    name: 'Symbiosis (Physics)',
    description: 'Classic Particle Life: mutualistic attract/repel cycles in clusters.',
    numTypes: 5,
    bioEnabled: false,
    matrix: [
      [ 0.35,  0.65, -0.25, -0.40,  0.20],
      [-0.20,  0.40,  0.70, -0.30, -0.35],
      [ 0.45, -0.25,  0.30,  0.65, -0.20],
      [-0.30,  0.50, -0.20,  0.40,  0.60],
      [ 0.60, -0.35,  0.40, -0.25,  0.35],
    ],
    paramsOverride: {
      rMax: 120,
      forceStrength: 820,
      beta: 0.30,
      viscosity: 0.42,
      depthRatio: 2.0,
      biomesEnabled: false,
      obstaclesEnabled: false,
      seasonsEnabled: false,
      virusesEnabled: false,
      currentStrength: 0.0,
      mutationRate: 0.0,
    },
  },
  {
    id: 'micro-swarm',
    name: 'Micro-Swarm (Physics)',
    description: 'Classic Particle Life: 6-species swirling streams spawned in tight clusters.',
    numTypes: 6,
    bioEnabled: false,
    matrix: [
      [ 0.20,  0.75, -0.35,  0.15, -0.55,  0.40],
      [-0.45,  0.20,  0.75, -0.35,  0.15, -0.55],
      [ 0.40, -0.45,  0.20,  0.75, -0.35,  0.15],
      [-0.55,  0.40, -0.45,  0.20,  0.75, -0.35],
      [ 0.15, -0.55,  0.40, -0.45,  0.20,  0.75],
      [ 0.75,  0.15, -0.55,  0.40, -0.45,  0.20],
    ],
    paramsOverride: {
      rMax: 115,
      forceStrength: 920,
      beta: 0.26,
      viscosity: 0.30,
      depthRatio: 2.0,
      biomesEnabled: false,
      obstaclesEnabled: false,
      seasonsEnabled: false,
      virusesEnabled: false,
      currentStrength: 0.0,
      mutationRate: 0.0,
    },
  },
];
