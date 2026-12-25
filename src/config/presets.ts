import type { OpticsParams, SimParams } from '../sim/types';

export interface SpawnRecipe {
  swimmers: number;
  predators: number;
  producers: number;
  worms: number;
  reefs: number;
  nutrientClouds: number;
  particlesPerCloud: number;
  ambientRogues: number;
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
      'rMax' | 'forceStrength' | 'beta' | 'viscosity' | 'depthRatio' | 'biomesEnabled' | 'currentStrength'
    >
  >;
}

export const DEFAULT_SIM_PARAMS: SimParams = {
  numTypes: 8,
  totalParticles: 3600,
  forceStrength: 900,
  rMax: 140,
  beta: 0.24,
  viscosity: 0.38,
  boundaryMode: 'wall',
  depthRatio: 1.8,
  bioEnabled: true,
  biomesEnabled: true,
  currentStrength: 1.0,
  paused: false,
};

export const DEFAULT_OPTICS_PARAMS: OpticsParams = {
  focalDepth: 0.50,
  foregroundTransparency: 1.00,
  depthBlurIntensity: 1.00,
  cellRadius: 6.5,
  showBonds: true,
};

// Lively 8-role matrix:
// 0 Muscle, 1 Mouth, 2 Membrane, 3 Sensor, 4 Core, 5 Nutrient, 6 Armor, 7 Emitter
const ECO_MATRIX: number[][] = [
  // Msc   Mth   Mem   Sns   Cor   Nut   Arm   Emt
  [ 0.08,  0.00,  0.08,  0.00,  0.00,  0.10, -0.05,  0.00], // Muscle
  [ 0.00, -0.12,  0.08,  0.00,  0.35,  0.75, -0.55,  0.18], // Mouth actively seeks nutrient/core, avoids armor
  [ 0.00, -0.08,  0.10,  0.00,  0.08,  0.05,  0.05,  0.04], // Membrane
  [ 0.00, -0.10,  0.00,  0.06,  0.10,  0.55, -0.08,  0.25], // Sensor steers toward food/emitters
  [ 0.00, -0.10,  0.06,  0.00,  0.08,  0.22,  0.06,  0.08], // Core
  [ 0.00, -0.10,  0.00,  0.00,  0.00,  0.18,  0.00,  0.08], // Nutrient gently clumps
  [-0.08, -0.60,  0.06,  0.00,  0.06,  0.00,  0.10,  0.00], // Armor strongly repels mouths
  [ 0.00, -0.15,  0.04,  0.00,  0.06,  0.12,  0.00,  0.12], // Emitter
];

export const PRESETS: readonly PresetDefinition[] = [
  {
    id: 'ecosystem',
    name: 'Living Ecosystem',
    description: 'Bonded swimmers, worms, producers, reefs, and predators amid food clouds.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      swimmers: 55,
      predators: 18,
      producers: 45,
      worms: 24,
      reefs: 14,
      nutrientClouds: 36,
      particlesPerCloud: 28,
      ambientRogues: 950,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 140,
      forceStrength: 900,
      beta: 0.24,
      viscosity: 0.38,
      depthRatio: 1.8,
      biomesEnabled: true,
      currentStrength: 1.0,
    },
  },
  {
    id: 'predator-prey',
    name: 'Hunters & Grazers',
    description: 'Agile swimmer schools hunted by armored predator packs around nutrient clouds.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      swimmers: 75,
      predators: 28,
      producers: 22,
      worms: 14,
      reefs: 8,
      nutrientClouds: 38,
      particlesPerCloud: 26,
      ambientRogues: 900,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 145,
      forceStrength: 960,
      beta: 0.24,
      viscosity: 0.36,
      depthRatio: 1.8,
      biomesEnabled: true,
      currentStrength: 0.9,
    },
  },
  {
    id: 'coral-reef',
    name: 'Armored Reef',
    description: 'Dense producer rosettes and armored reefs feeding grazing worms and swimmers.',
    numTypes: 8,
    bioEnabled: true,
    spawnRecipe: {
      swimmers: 36,
      predators: 10,
      producers: 65,
      worms: 28,
      reefs: 24,
      nutrientClouds: 30,
      particlesPerCloud: 26,
      ambientRogues: 850,
    },
    matrix: ECO_MATRIX,
    paramsOverride: {
      rMax: 135,
      forceStrength: 880,
      beta: 0.24,
      viscosity: 0.44,
      depthRatio: 1.8,
      biomesEnabled: true,
      currentStrength: 1.15,
    },
  },
  {
    id: 'symbiosis',
    name: 'Symbiosis (Physics)',
    description: 'Pure physics Particle Life: mutualistic attract/repel cycles in clusters.',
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
      currentStrength: 0.0,
    },
  },
  {
    id: 'micro-swarm',
    name: 'Micro-Swarm (Physics)',
    description: 'Pure physics 6-species swirling streams spawned in tight cohesive clusters.',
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
      currentStrength: 0.0,
    },
  },
];
