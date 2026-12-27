import { countSymbiontBits, getExclusiveRoleBit, getRaceAllowedRoles } from './races';
import {
  type CellSpecialization,
  type ColonyPattern,
  type GenomeBrain,
  type GenomeEdge,
  type GenomeNode,
  type GenomeTraits,
  type OrganismArchetypeId,
  type OrganismGenome,
  RACE_ANIMAL,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_FUNGI,
  RACE_PLANT,
  RACE_PROTIST,
  ROLE_ANCHOR,
  ROLE_ARMOR,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_COUNT,
  ROLE_HYPHA,
  ROLE_LINK,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_SENSOR,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export const DEFAULT_BRAIN: GenomeBrain = {
  foodWeight: 0.9,
  preyWeight: -0.2,
  threatWeight: -0.9,
  trailWeight: 0.25,
  lightWeight: 0.1,
  wallWeight: 0.0,
};

export function resolveGenomeBrain(g: OrganismGenome): GenomeBrain {
  if (!g.brain) return { ...DEFAULT_BRAIN };
  return {
    foodWeight: clamp(g.brain.foodWeight, -1.5, 1.5),
    preyWeight: clamp(g.brain.preyWeight, -1.5, 1.5),
    threatWeight: clamp(g.brain.threatWeight, -1.5, 1.5),
    trailWeight: clamp(g.brain.trailWeight, -1.5, 1.5),
    lightWeight: clamp(g.brain.lightWeight, -1.5, 1.5),
    wallWeight: clamp(g.brain.wallWeight, -1.5, 1.5),
  };
}

function scaleNodes(nodes: GenomeNode[], factor = 1.3): GenomeNode[] {
  return nodes.map((n) => ({
    dx: n.dx * factor,
    dy: n.dy * factor,
    dz: n.dz * factor,
    role: n.role,
  }));
}

export const STARTER_GENOMES: readonly OrganismGenome[] = [
  {
    id: 'sun-rosette',
    name: 'Sun Rosette',
    race: RACE_PLANT,
    lineageId: 1,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 18, dy: 0, dz: 2, role: ROLE_MEMBRANE },
      { dx: -9, dy: 15.6, dz: -2, role: ROLE_MEMBRANE },
      { dx: -9, dy: -15.6, dz: 1, role: ROLE_MEMBRANE },
      { dx: 34, dy: 0, dz: 3, role: ROLE_CHLOROPLAST },
      { dx: 10.5, dy: 32.3, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: -27.5, dy: 20, dz: 2, role: ROLE_CHLOROPLAST },
      { dx: -27.5, dy: -20, dz: -3, role: ROLE_CHLOROPLAST },
      { dx: 10.5, dy: -32.3, dz: 2, role: ROLE_CHLOROPLAST },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1],
      [1, 2, 1.0], [2, 3, 1.0], [3, 1, 1.0],
      [1, 4, 1.0], [1, 5, 0.9], [1, 8, 0.9],
      [2, 5, 0.9], [2, 6, 1.0],
      [3, 7, 1.0], [3, 8, 0.9],
      [4, 5, 0.95], [5, 6, 0.95], [6, 7, 0.95], [7, 8, 0.95], [8, 4, 0.95],
    ],
    traits: {
      thrustMul: 0.55,
      waveFreqMul: 0.75,
      budThreshold: 1.38,
      metabolismMul: 0.90,
      sensorRangeMul: 0.9,
      stiffnessBase: 410,
    },
    brain: {
      foodWeight: 0.2,
      preyWeight: -0.2,
      threatWeight: -0.35,
      trailWeight: 0.15,
      lightWeight: 1.25,
      wallWeight: -0.1,
    },
  },
  {
    id: 'vent-archon',
    name: 'Vent Archon',
    race: RACE_ARCHAEA,
    lineageId: 2,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 20, dy: 0, dz: 2, role: ROLE_CHEMOSYNTH },
      { dx: 0, dy: 20, dz: -2, role: ROLE_CHEMOSYNTH },
      { dx: -20, dy: 0, dz: 2, role: ROLE_CHEMOSYNTH },
      { dx: 0, dy: -20, dz: -2, role: ROLE_CHEMOSYNTH },
      { dx: 26, dy: 26, dz: -1, role: ROLE_ARMOR },
      { dx: -26, dy: 26, dz: 2, role: ROLE_MEMBRANE },
      { dx: -26, dy: -26, dz: -1, role: ROLE_ARMOR },
      { dx: 26, dy: -26, dz: 2, role: ROLE_MEMBRANE },
      { dx: 0, dy: 0, dz: 14, role: ROLE_SENSOR },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1], [0, 4, 1.1],
      [1, 2, 0.95], [2, 3, 0.95], [3, 4, 0.95], [4, 1, 0.95],
      [1, 5, 1.0], [2, 5, 1.0], [2, 6, 1.0], [3, 6, 1.0],
      [3, 7, 1.0], [4, 7, 1.0], [4, 8, 1.0], [1, 8, 1.0],
      [5, 6, 0.85], [6, 7, 0.85], [7, 8, 0.85], [8, 5, 0.85],
      [9, 0, 1.1], [9, 1, 0.7], [9, 3, 0.7],
    ],
    traits: {
      thrustMul: 0.65,
      waveFreqMul: 0.85,
      budThreshold: 1.38,
      metabolismMul: 0.88,
      sensorRangeMul: 1.0,
      stiffnessBase: 480,
      optTemp: 52,
      toxResist: 0.40,
    },
    brain: {
      foodWeight: 0.3,
      preyWeight: -0.1,
      threatWeight: -0.2,
      trailWeight: 0.3,
      lightWeight: -0.85,
      wallWeight: 0.55,
    },
  },
  {
    id: 'mycelium-drifter',
    name: 'Mycelium Drifter',
    race: RACE_FUNGI,
    lineageId: 3,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'chain',
    colonyMaxSize: 5,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 18, dy: 0, dz: 1, role: ROLE_LINK },
      { dx: -16, dy: 12, dz: -1, role: ROLE_ANCHOR },
      { dx: -16, dy: -12, dz: 1, role: ROLE_ANCHOR },
      { dx: 38, dy: 8, dz: 2, role: ROLE_HYPHA },
      { dx: 36, dy: -12, dz: -2, role: ROLE_HYPHA },
      { dx: -26, dy: 30, dz: 2, role: ROLE_HYPHA },
      { dx: -36, dy: 12, dz: -2, role: ROLE_LINK },
      { dx: -26, dy: -30, dz: -1, role: ROLE_HYPHA },
      { dx: -36, dy: -12, dz: 2, role: ROLE_HYPHA },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1],
      [1, 2, 0.95], [2, 3, 0.95], [3, 1, 0.95],
      [1, 4, 1.0], [1, 5, 1.0], [4, 5, 0.8],
      [2, 6, 1.0], [2, 7, 1.0], [6, 7, 0.8],
      [3, 8, 1.0], [3, 9, 1.0], [8, 9, 0.8],
      [0, 4, 0.55], [0, 6, 0.55], [0, 8, 0.55],
    ],
    traits: {
      thrustMul: 0.72,
      waveFreqMul: 0.9,
      budThreshold: 1.26,
      metabolismMul: 0.78,
      sensorRangeMul: 1.15,
      stiffnessBase: 395,
    },
    brain: {
      foodWeight: 1.15,
      preyWeight: -0.1,
      threatWeight: 0.45,
      trailWeight: 0.35,
      lightWeight: -0.5,
      wallWeight: 0.95,
    },
  },
  {
    id: 'grazer-swimmer',
    name: 'Grazer Swimmer',
    race: RACE_BACTERIA,
    lineageId: 4,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 30, dy: 0, dz: 0, role: ROLE_SENSOR },
      { dx: 18, dy: 11, dz: 2, role: ROLE_MOUTH },
      { dx: 18, dy: -11, dz: -2, role: ROLE_MEMBRANE },
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 0, dy: 19, dz: 3, role: ROLE_MEMBRANE },
      { dx: 0, dy: -19, dz: -3, role: ROLE_TOXIN },
      { dx: -16, dy: 10, dz: 1, role: ROLE_MEMBRANE },
      { dx: -16, dy: -10, dz: -1, role: ROLE_MEMBRANE },
      { dx: -32, dy: 11, dz: 2, role: ROLE_MUSCLE },
      { dx: -32, dy: -11, dz: -2, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.0], [0, 2, 1.0], [0, 3, 1.05],
      [1, 2, 0.9], [1, 3, 1.1], [2, 3, 1.1],
      [1, 4, 0.95], [2, 5, 0.95],
      [3, 4, 1.0], [3, 5, 1.0], [4, 6, 0.95], [5, 7, 0.95],
      [3, 6, 1.05], [3, 7, 1.05], [6, 7, 0.95],
      [4, 7, 0.7], [5, 6, 0.7],
      [6, 8, 1.0], [7, 9, 1.0], [6, 9, 0.75], [7, 8, 0.75],
    ],
    traits: {
      thrustMul: 1.0,
      waveFreqMul: 1.05,
      budThreshold: 1.26,
      metabolismMul: 0.88,
      sensorRangeMul: 1.05,
      stiffnessBase: 430,
    },
    brain: {
      foodWeight: 1.3,
      preyWeight: -0.35,
      threatWeight: -1.35,
      trailWeight: 0.6,
      lightWeight: 0.25,
      wallWeight: -0.15,
    },
  },
  {
    id: 'apex-hunter',
    name: 'Apex Hunter',
    race: RACE_ANIMAL,
    lineageId: 5,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 30, dy: 12, dz: 2, role: ROLE_MOUTH },
      { dx: 30, dy: -12, dz: -2, role: ROLE_MOUTH },
      { dx: 18, dy: 26, dz: 3, role: ROLE_SENSOR },
      { dx: 18, dy: -26, dz: -3, role: ROLE_SENSOR },
      { dx: 14, dy: 0, dz: 0, role: ROLE_SYNAPSE },
      { dx: 2, dy: 18, dz: 2, role: ROLE_ARMOR },
      { dx: 2, dy: -18, dz: -2, role: ROLE_ARMOR },
      { dx: -4, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -18, dy: 12, dz: 1, role: ROLE_MEMBRANE },
      { dx: -18, dy: -12, dz: -1, role: ROLE_MEMBRANE },
      { dx: -24, dy: 0, dz: 0, role: ROLE_SYNAPSE },
      { dx: -36, dy: 14, dz: 2, role: ROLE_MUSCLE },
      { dx: -36, dy: -14, dz: -2, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 0.9], [0, 4, 1.05], [1, 4, 1.05],
      [0, 2, 1.0], [1, 3, 1.0],
      [2, 5, 1.0], [3, 6, 1.0], [0, 5, 0.9], [1, 6, 0.9],
      [4, 5, 1.0], [4, 6, 1.0], [4, 7, 1.15],
      [5, 7, 1.1], [6, 7, 1.1], [5, 8, 0.95], [6, 9, 0.95],
      [7, 8, 1.05], [7, 9, 1.05], [7, 10, 1.05],
      [8, 9, 0.95], [8, 10, 1.0], [9, 10, 1.0],
      [8, 11, 1.0], [9, 12, 1.0], [10, 11, 0.95], [10, 12, 0.95],
    ],
    traits: {
      thrustMul: 1.42,
      waveFreqMul: 1.25,
      budThreshold: 1.32,
      metabolismMul: 1.08,
      sensorRangeMul: 1.25,
      stiffnessBase: 470,
    },
    brain: {
      foodWeight: 0.08,
      preyWeight: 1.5,
      threatWeight: 0.3,
      trailWeight: 0.45,
      lightWeight: -0.1,
      wallWeight: -0.1,
    },
  },
  {
    id: 'crawler-worm',
    name: 'Crawler Worm',
    race: RACE_ANIMAL,
    lineageId: 6,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'chain',
    colonyMaxSize: 4,
    nodes: scaleNodes([
      { dx: 44, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: 30, dy: 9, dz: 1, role: ROLE_MOUTH },
      { dx: 30, dy: -9, dz: -1, role: ROLE_SENSOR },
      { dx: 14, dy: 10, dz: 2, role: ROLE_SYNAPSE },
      { dx: 14, dy: -10, dz: -2, role: ROLE_MEMBRANE },
      { dx: -2, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -16, dy: 10, dz: -1, role: ROLE_MUSCLE },
      { dx: -16, dy: -10, dz: 1, role: ROLE_MUSCLE },
      { dx: -32, dy: 9, dz: 2, role: ROLE_MEMBRANE },
      { dx: -32, dy: -9, dz: -2, role: ROLE_SYNAPSE },
      { dx: -46, dy: 7, dz: 0, role: ROLE_MUSCLE },
      { dx: -46, dy: -7, dz: 0, role: ROLE_LINK },
    ]),
    edges: [
      [0, 1, 1.0], [0, 2, 1.0], [1, 2, 0.95],
      [1, 3, 1.0], [2, 4, 1.0], [1, 4, 0.72], [2, 3, 0.72], [3, 4, 0.95],
      [3, 5, 1.05], [4, 5, 1.05],
      [5, 6, 1.05], [5, 7, 1.05], [6, 7, 0.95],
      [3, 6, 0.65], [4, 7, 0.65],
      [6, 8, 1.0], [7, 9, 1.0], [6, 9, 0.72], [7, 8, 0.72], [8, 9, 0.95],
      [8, 10, 1.0], [9, 11, 1.0], [8, 11, 0.72], [9, 10, 0.72], [10, 11, 0.9],
    ],
    traits: {
      thrustMul: 1.05,
      waveFreqMul: 1.4,
      budThreshold: 1.26,
      metabolismMul: 1.05,
      sensorRangeMul: 1.0,
      stiffnessBase: 420,
    },
    brain: {
      foodWeight: 1.15,
      preyWeight: -0.25,
      threatWeight: -1.1,
      trailWeight: 0.3,
      lightWeight: -0.2,
      wallWeight: 0.75,
    },
  },
  {
    id: 'rooted-kelp',
    name: 'Kelp',
    race: RACE_PLANT,
    lineageId: 8,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: -48, dy: 0, dz: 0, role: ROLE_ANCHOR },
      { dx: -36, dy: 11, dz: 1, role: ROLE_ANCHOR },
      { dx: -26, dy: -8, dz: -1, role: ROLE_MEMBRANE },
      { dx: -10, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 8, dy: 10, dz: 2, role: ROLE_MEMBRANE },
      { dx: 8, dy: -10, dz: -2, role: ROLE_MEMBRANE },
      { dx: 26, dy: 15, dz: 2, role: ROLE_CHLOROPLAST },
      { dx: 28, dy: -14, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: 42, dy: 11, dz: -1, role: ROLE_CHLOROPLAST },
      { dx: 44, dy: -11, dz: 1, role: ROLE_CHLOROPLAST },
      { dx: 56, dy: 0, dz: 0, role: ROLE_CHLOROPLAST },
      { dx: 24, dy: 0, dz: 10, role: ROLE_SENSOR },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [1, 2, 0.95],
      [1, 3, 0.9], [2, 3, 1.0],
      [3, 4, 1.0], [3, 5, 1.0], [4, 5, 0.85],
      [4, 6, 1.0], [5, 7, 1.0], [4, 7, 0.7], [5, 6, 0.7],
      [6, 8, 0.95], [7, 9, 0.95], [6, 11, 0.75], [7, 11, 0.75],
      [8, 9, 0.75], [8, 10, 0.95], [9, 10, 0.95], [10, 11, 0.65],
      [3, 11, 0.85],
    ],
    traits: {
      thrustMul: 0.42,
      waveFreqMul: 0.68,
      budThreshold: 1.30,
      metabolismMul: 0.78,
      sensorRangeMul: 0.95,
      stiffnessBase: 390,
    },
    brain: {
      foodWeight: 0.15,
      preyWeight: -0.2,
      threatWeight: -0.2,
      trailWeight: 0.0,
      lightWeight: 1.1,
      wallWeight: 1.15,
    },
  },
  {
    id: 'coral-polyp',
    name: 'Coral Polyp',
    race: RACE_PLANT,
    lineageId: 9,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'branch',
    colonyMaxSize: 5,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -26, dy: 0, dz: 0, role: ROLE_ANCHOR },
      { dx: 26, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: 6, dy: 26, dz: 2, role: ROLE_LINK },
      { dx: 6, dy: -26, dz: -2, role: ROLE_LINK },
      { dx: -14, dy: 20, dz: 2, role: ROLE_CHLOROPLAST },
      { dx: -14, dy: -20, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: 24, dy: 18, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: -16, dy: 0, dz: 14, role: ROLE_ARMOR },
      { dx: 18, dy: -16, dz: 2, role: ROLE_ARMOR },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.05], [0, 4, 1.05],
      [1, 5, 1.0], [1, 6, 1.0], [1, 8, 1.0],
      [5, 3, 1.0], [5, 0, 0.9], [5, 8, 0.85],
      [6, 4, 1.0], [6, 0, 0.9], [6, 8, 0.85],
      [3, 7, 1.0], [7, 2, 1.0], [2, 9, 1.0], [9, 4, 1.0],
      [2, 3, 0.75], [2, 4, 0.75], [0, 8, 0.95], [0, 9, 0.9],
    ],
    traits: {
      thrustMul: 0.45,
      waveFreqMul: 0.65,
      budThreshold: 1.32,
      metabolismMul: 0.82,
      sensorRangeMul: 0.9,
      stiffnessBase: 460,
    },
    brain: {
      foodWeight: 0.25,
      preyWeight: -0.2,
      threatWeight: -0.1,
      trailWeight: 0.35,
      lightWeight: 0.95,
      wallWeight: 0.85,
    },
  },
  // 8: Ciliate Feeder — fast filter-feeding protist with feeding vortex pulling free nutrients inward
  {
    id: 'ciliate-feeder',
    name: 'Ciliate Feeder',
    race: RACE_PROTIST,
    lineageId: 10,
    generation: 1,
    mutationCount: 0,
    specialization: 'ciliate',
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 22, dy: 0, dz: 1, role: ROLE_MOUTH },
      { dx: 12, dy: 18, dz: 2, role: ROLE_SENSOR },
      { dx: 12, dy: -18, dz: -2, role: ROLE_VACUOLE },
      { dx: -10, dy: 20, dz: -1, role: ROLE_MUSCLE },
      { dx: -10, dy: -20, dz: 1, role: ROLE_MUSCLE },
      { dx: -24, dy: 10, dz: 2, role: ROLE_MUSCLE },
      { dx: -24, dy: -10, dz: -2, role: ROLE_MUSCLE },
      { dx: 24, dy: 12, dz: -1, role: ROLE_MEMBRANE },
      { dx: 24, dy: -12, dz: 1, role: ROLE_MOUTH },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.0], [0, 3, 1.0], [0, 4, 1.0], [0, 5, 1.0], [0, 6, 1.0], [0, 7, 1.0],
      [1, 8, 0.95], [1, 9, 0.95], [2, 8, 0.95], [3, 9, 0.95],
      [2, 4, 0.9], [4, 6, 0.95], [6, 7, 0.9], [7, 5, 0.95], [5, 3, 0.9],
      [8, 9, 0.8],
    ],
    traits: {
      thrustMul: 1.05,
      waveFreqMul: 1.55,
      budThreshold: 1.28,
      metabolismMul: 0.86,
      sensorRangeMul: 1.25,
      stiffnessBase: 430,
    },
    brain: {
      foodWeight: 1.45,
      preyWeight: -0.25,
      threatWeight: -1.1,
      trailWeight: 0.35,
      lightWeight: 0.2,
      wallWeight: -0.15,
    },
  },
  // 9: Cyano Filament — buoyant surface chain-forming phototroph
  {
    id: 'cyano-filament',
    name: 'Cyano Filament',
    race: RACE_PLANT,
    lineageId: 11,
    generation: 1,
    mutationCount: 0,
    specialization: 'filament',
    colonyPattern: 'chain',
    colonyMaxSize: 5,
    nodes: scaleNodes([
      { dx: -38, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: -20, dy: 8, dz: 1, role: ROLE_CHLOROPLAST },
      { dx: -20, dy: -8, dz: -1, role: ROLE_MEMBRANE },
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 20, dy: 8, dz: -1, role: ROLE_MEMBRANE },
      { dx: 20, dy: -8, dz: 1, role: ROLE_CHLOROPLAST },
      { dx: 38, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: 0, dy: 14, dz: 2, role: ROLE_CHLOROPLAST },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [1, 2, 0.95],
      [1, 3, 1.05], [2, 3, 1.05], [1, 7, 0.9], [3, 7, 1.0],
      [3, 4, 1.05], [3, 5, 1.05], [4, 5, 0.95], [4, 7, 0.9],
      [4, 6, 1.05], [5, 6, 1.05],
    ],
    traits: {
      thrustMul: 0.48,
      waveFreqMul: 0.72,
      budThreshold: 1.32,
      metabolismMul: 0.84,
      sensorRangeMul: 0.9,
      stiffnessBase: 410,
    },
    brain: {
      foodWeight: 0.25,
      preyWeight: -0.2,
      threatWeight: -0.2,
      trailWeight: 0.45,
      lightWeight: 1.35,
      wallWeight: -0.30,
    },
  },
  // 10: Slime Mold — protist that aggregates into fast migrating slugs when starving
  {
    id: 'slime-mold',
    name: 'Slime Mold',
    race: RACE_PROTIST,
    lineageId: 12,
    generation: 1,
    mutationCount: 0,
    specialization: 'slime',
    colonyPattern: 'chain',
    colonyMaxSize: 5,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 22, dy: 0, dz: 1, role: ROLE_LINK },
      { dx: 12, dy: 18, dz: 2, role: ROLE_VACUOLE },
      { dx: 12, dy: -18, dz: -2, role: ROLE_SENSOR },
      { dx: -16, dy: 16, dz: 1, role: ROLE_LINK },
      { dx: -16, dy: -16, dz: -1, role: ROLE_MEMBRANE },
      { dx: -24, dy: 0, dz: 0, role: ROLE_MUSCLE },
      { dx: -4, dy: 2, dz: 10, role: ROLE_VACUOLE },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.0], [0, 3, 1.0], [0, 4, 1.0], [0, 5, 1.0], [0, 6, 1.05],
      [1, 2, 0.9], [1, 3, 0.9], [2, 4, 0.9], [3, 5, 0.9], [4, 6, 0.95], [5, 6, 0.95],
      [7, 0, 1.0], [7, 2, 0.7], [7, 3, 0.7], [7, 4, 0.7],
    ],
    traits: {
      thrustMul: 0.92,
      waveFreqMul: 1.0,
      budThreshold: 1.26,
      metabolismMul: 0.80,
      sensorRangeMul: 1.2,
      stiffnessBase: 390,
    },
    brain: {
      foodWeight: 1.35,
      preyWeight: -0.1,
      threatWeight: 0.2,
      trailWeight: 0.45,
      lightWeight: -0.45,
      wallWeight: 0.25,
    },
  },
  // 11: Bdellovibrio — compact agile micro-parasite that latches onto larger hosts
  {
    id: 'bdellovibrio-parasite',
    name: 'Bdellovibrio',
    race: RACE_BACTERIA,
    lineageId: 13,
    generation: 1,
    mutationCount: 0,
    specialization: 'parasite',
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 18, dy: 0, dz: 0, role: ROLE_MOUTH },
      { dx: 12, dy: 12, dz: 2, role: ROLE_SENSOR },
      { dx: 10, dy: -12, dz: -2, role: ROLE_TOXIN },
      { dx: -12, dy: 10, dz: -1, role: ROLE_MEMBRANE },
      { dx: -18, dy: -4, dz: 1, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.0], [0, 3, 1.0], [0, 4, 1.0], [0, 5, 1.05],
      [1, 2, 0.95], [1, 3, 0.95], [2, 4, 0.9], [3, 5, 0.9], [4, 5, 0.95],
    ],
    traits: {
      thrustMul: 1.55,
      waveFreqMul: 1.45,
      budThreshold: 1.26,
      metabolismMul: 0.96,
      sensorRangeMul: 1.35,
      stiffnessBase: 460,
    },
    brain: {
      foodWeight: 0.2,
      preyWeight: 1.45,
      threatWeight: 0.45,
      trailWeight: 0.2,
      lightWeight: 0.0,
      wallWeight: 0.0,
    },
  },
  // 12: Silica Diatom — armored mixotrophic protist (secondary chloroplast endosymbiont)
  {
    id: 'silica-diatom',
    name: 'Silica Diatom',
    race: RACE_PROTIST,
    lineageId: 14,
    generation: 1,
    mutationCount: 0,
    specialization: 'diatom',
    symbiontMask: 1, // assimilated Chloroplast
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 16, dy: 0, dz: 1, role: ROLE_CHLOROPLAST },
      { dx: 0, dy: 16, dz: -1, role: ROLE_VACUOLE },
      { dx: -16, dy: 0, dz: 1, role: ROLE_CHLOROPLAST },
      { dx: 0, dy: -16, dz: -1, role: ROLE_VACUOLE },
      { dx: 24, dy: 24, dz: 0, role: ROLE_ARMOR },
      { dx: -24, dy: 24, dz: 0, role: ROLE_ARMOR },
      { dx: -24, dy: -24, dz: 0, role: ROLE_ARMOR },
      { dx: 24, dy: -24, dz: 0, role: ROLE_ARMOR },
      { dx: 0, dy: 0, dz: 14, role: ROLE_SENSOR },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1], [0, 4, 1.1],
      [1, 2, 0.95], [2, 3, 0.95], [3, 4, 0.95], [4, 1, 0.95],
      [1, 5, 1.0], [2, 5, 1.0], [2, 6, 1.0], [3, 6, 1.0],
      [3, 7, 1.0], [4, 7, 1.0], [4, 8, 1.0], [1, 8, 1.0],
      [5, 6, 0.9], [6, 7, 0.9], [7, 8, 0.9], [8, 5, 0.9],
      [9, 0, 1.1], [9, 1, 0.7], [9, 3, 0.7],
    ],
    traits: {
      thrustMul: 0.42,
      waveFreqMul: 0.65,
      budThreshold: 1.36,
      metabolismMul: 0.85,
      sensorRangeMul: 0.95,
      stiffnessBase: 540,
      viralResist: 0.65,
    },
    brain: {
      foodWeight: 0.15,
      preyWeight: -0.2,
      threatWeight: -0.1,
      trailWeight: 0.25,
      lightWeight: 1.15,
      wallWeight: -0.25,
    },
  },
  // 13: Acid Halophile — toxic-zone extremophile archaeon that feeds on high toxicity
  {
    id: 'acid-halophile',
    name: 'Acid Halophile',
    race: RACE_ARCHAEA,
    lineageId: 15,
    generation: 1,
    mutationCount: 0,
    specialization: 'acidophile',
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 20, dy: 0, dz: 1, role: ROLE_CHEMOSYNTH },
      { dx: -20, dy: 0, dz: -1, role: ROLE_CHEMOSYNTH },
      { dx: 0, dy: 20, dz: 2, role: ROLE_ARMOR },
      { dx: 0, dy: -20, dz: -2, role: ROLE_ARMOR },
      { dx: 16, dy: 16, dz: -1, role: ROLE_MEMBRANE },
      { dx: -16, dy: -16, dz: 1, role: ROLE_MEMBRANE },
      { dx: -22, dy: 16, dz: 0, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.05], [0, 4, 1.05],
      [1, 3, 0.95], [1, 4, 0.95], [2, 3, 0.95], [2, 4, 0.95],
      [1, 5, 1.0], [3, 5, 1.0], [2, 6, 1.0], [4, 6, 1.0],
      [2, 7, 1.0], [3, 7, 0.95], [0, 7, 0.9],
    ],
    traits: {
      thrustMul: 0.72,
      waveFreqMul: 0.9,
      budThreshold: 1.30,
      metabolismMul: 0.80,
      sensorRangeMul: 1.0,
      stiffnessBase: 510,
      viralResist: 0.35,
      optTemp: 34,
      toxResist: 0.80,
    },
    brain: {
      foodWeight: 0.35,
      preyWeight: -0.2,
      threatWeight: -0.2,
      trailWeight: 0.35,
      lightWeight: -0.65,
      wallWeight: 0.45,
    },
  },
  // 14: Abyss Methanogen — dark deep-trench archaeon harvesting abyssal detritus
  {
    id: 'abyss-methanogen',
    name: 'Abyss Methanogen',
    race: RACE_ARCHAEA,
    lineageId: 16,
    generation: 1,
    mutationCount: 0,
    specialization: 'methanogen',
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 24, dy: 0, dz: 0, role: ROLE_SENSOR },
      { dx: 14, dy: 16, dz: 2, role: ROLE_CHEMOSYNTH },
      { dx: 14, dy: -16, dz: -2, role: ROLE_CHEMOSYNTH },
      { dx: -14, dy: 14, dz: -1, role: ROLE_MOUTH },
      { dx: -14, dy: -14, dz: 1, role: ROLE_MEMBRANE },
      { dx: -26, dy: 0, dz: 0, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05], [0, 6, 1.05],
      [1, 2, 0.95], [1, 3, 0.95], [2, 4, 0.95], [3, 5, 0.95], [4, 6, 0.95], [5, 6, 0.95],
    ],
    traits: {
      thrustMul: 0.85,
      waveFreqMul: 0.95,
      budThreshold: 1.28,
      metabolismMul: 0.82,
      sensorRangeMul: 1.15,
      stiffnessBase: 440,
      optTemp: 12,
      toxResist: 0.42,
    },
    brain: {
      foodWeight: 0.95,
      preyWeight: -0.25,
      threatWeight: -0.5,
      trailWeight: 0.3,
      lightWeight: -1.1,
      wallWeight: 0.35,
    },
  },
  // 15: Cryo Archaea — cold-loving ring-forming extremophile
  {
    id: 'cryo-archaea',
    name: 'Cryo Archaea',
    race: RACE_ARCHAEA,
    lineageId: 17,
    generation: 1,
    mutationCount: 0,
    specialization: 'psychrophile',
    colonyPattern: 'ring',
    colonyMaxSize: 4,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -8, dy: 22, dz: 0, role: ROLE_LINK },      // CCW / Left socket
      { dx: -8, dy: -22, dz: 0, role: ROLE_LINK },     // CW / Right socket
      { dx: 18, dy: 14, dz: 1, role: ROLE_CHEMOSYNTH },
      { dx: 18, dy: -14, dz: -1, role: ROLE_CHEMOSYNTH },
      { dx: 24, dy: 6, dz: 2, role: ROLE_MUSCLE },
      { dx: 24, dy: -6, dz: -2, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05], [0, 6, 1.05],
      [1, 3, 0.95], [1, 2, 0.85], [2, 4, 0.95], [3, 5, 0.95], [4, 6, 0.95], [5, 6, 0.95],
    ],
    traits: {
      thrustMul: 0.88,
      waveFreqMul: 1.05,
      budThreshold: 1.28,
      metabolismMul: 0.82,
      sensorRangeMul: 1.05,
      stiffnessBase: 430,
      optTemp: 6,
      toxResist: 0.30,
    },
    brain: {
      foodWeight: 0.55,
      preyWeight: -0.2,
      threatWeight: -0.4,
      trailWeight: 0.5,
      lightWeight: -0.35,
      wallWeight: 0.1,
    },
  },
  // 16: Cave Lichen — wall-anchored branching fungal biofilm mat
  {
    id: 'cave-lichen',
    name: 'Cave Lichen',
    race: RACE_FUNGI,
    lineageId: 18,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'branch',
    colonyMaxSize: 5,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -22, dy: 10, dz: -1, role: ROLE_ANCHOR },
      { dx: -22, dy: -10, dz: 1, role: ROLE_ANCHOR },
      { dx: 22, dy: 14, dz: 1, role: ROLE_LINK },
      { dx: 22, dy: -14, dz: -1, role: ROLE_LINK },
      { dx: 0, dy: 24, dz: 2, role: ROLE_HYPHA },
      { dx: 0, dy: -24, dz: -2, role: ROLE_HYPHA },
      { dx: 28, dy: 0, dz: 0, role: ROLE_HYPHA },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.0], [0, 6, 1.0],
      [1, 2, 0.95], [1, 5, 0.95], [2, 6, 0.95],
      [5, 3, 0.95], [6, 4, 0.95], [3, 7, 1.0], [4, 7, 1.0], [0, 7, 0.85],
    ],
    traits: {
      thrustMul: 0.44,
      waveFreqMul: 0.65,
      budThreshold: 1.28,
      metabolismMul: 0.76,
      sensorRangeMul: 1.1,
      stiffnessBase: 455,
      optTemp: 16,
      toxResist: 0.48,
    },
    brain: {
      foodWeight: 0.85,
      preyWeight: -0.1,
      threatWeight: 0.1,
      trailWeight: 0.4,
      lightWeight: -0.8,
      wallWeight: 1.25,
    },
  },
  // 17: Snare Fungus — predatory trapping fungus using hypha reach & mouths
  {
    id: 'snare-fungus',
    name: 'Snare Fungus',
    race: RACE_FUNGI,
    lineageId: 19,
    generation: 1,
    mutationCount: 0,
    specialization: 'parasite',
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 22, dy: 12, dz: 1, role: ROLE_MOUTH },
      { dx: 22, dy: -12, dz: -1, role: ROLE_MOUTH },
      { dx: 12, dy: 24, dz: 2, role: ROLE_HYPHA },
      { dx: 12, dy: -24, dz: -2, role: ROLE_HYPHA },
      { dx: 26, dy: 0, dz: 0, role: ROLE_SENSOR },
      { dx: -18, dy: 10, dz: -1, role: ROLE_MEMBRANE },
      { dx: -22, dy: -8, dz: 1, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.0], [0, 4, 1.0], [0, 5, 1.0], [0, 6, 1.0], [0, 7, 1.0],
      [1, 5, 0.95], [2, 5, 0.95], [1, 3, 0.95], [2, 4, 0.95], [3, 6, 0.9], [4, 7, 0.9], [6, 7, 0.95],
    ],
    traits: {
      thrustMul: 1.02,
      waveFreqMul: 1.1,
      budThreshold: 1.28,
      metabolismMul: 0.90,
      sensorRangeMul: 1.25,
      stiffnessBase: 425,
    },
    brain: {
      foodWeight: 0.75,
      preyWeight: 0.85,
      threatWeight: 0.35,
      trailWeight: 0.2,
      lightWeight: -0.55,
      wallWeight: 0.45,
    },
  },
  // 18: Spore Yeast — compact fast-budding single-cell decomposer
  {
    id: 'spore-yeast',
    name: 'Spore Yeast',
    race: RACE_FUNGI,
    lineageId: 20,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 18, dy: 0, dz: 2, role: ROLE_HYPHA },
      { dx: -18, dy: 0, dz: -2, role: ROLE_HYPHA },
      { dx: 0, dy: 18, dz: -1, role: ROLE_MEMBRANE },
      { dx: 0, dy: -18, dz: 1, role: ROLE_MEMBRANE },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1], [0, 4, 1.1],
      [1, 3, 0.95], [3, 2, 0.95], [2, 4, 0.95], [4, 1, 0.95],
    ],
    traits: {
      thrustMul: 0.62,
      waveFreqMul: 0.85,
      budThreshold: 1.16,
      metabolismMul: 0.74,
      sensorRangeMul: 1.0,
      stiffnessBase: 400,
    },
    brain: {
      foodWeight: 1.1,
      preyWeight: -0.25,
      threatWeight: -0.45,
      trailWeight: 0.35,
      lightWeight: -0.4,
      wallWeight: 0.35,
    },
  },
  // 19: Biofilm Bacillus — rod-chain colonial bacterium
  {
    id: 'biofilm-bacillus',
    name: 'Biofilm Bacillus',
    race: RACE_BACTERIA,
    lineageId: 21,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'chain',
    colonyMaxSize: 4,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -30, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: 30, dy: 0, dz: 0, role: ROLE_LINK },
      { dx: 12, dy: 12, dz: 2, role: ROLE_TOXIN },
      { dx: 12, dy: -12, dz: -2, role: ROLE_MOUTH },
      { dx: -12, dy: 12, dz: -1, role: ROLE_MEMBRANE },
      { dx: -12, dy: -12, dz: 1, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05], [0, 6, 1.05],
      [2, 3, 1.0], [2, 4, 1.0], [1, 5, 1.0], [1, 6, 1.0],
      [3, 5, 0.95], [4, 6, 0.95], [3, 4, 0.85], [5, 6, 0.85],
    ],
    traits: {
      thrustMul: 0.95,
      waveFreqMul: 1.1,
      budThreshold: 1.24,
      metabolismMul: 0.86,
      sensorRangeMul: 1.05,
      stiffnessBase: 430,
    },
    brain: {
      foodWeight: 1.05,
      preyWeight: 0.35,
      threatWeight: -0.65,
      trailWeight: 0.65,
      lightWeight: 0.1,
      wallWeight: 0.15,
    },
  },
  // 20: Volvox Colony — hollow ring-forming photosynthetic protist
  {
    id: 'volvox-colony',
    name: 'Volvox Colony',
    race: RACE_PROTIST,
    lineageId: 22,
    generation: 1,
    mutationCount: 0,
    symbiontMask: 1, // assimilated Chloroplast
    colonyPattern: 'ring',
    colonyMaxSize: 6,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -6, dy: 24, dz: 0, role: ROLE_LINK },      // CCW / Left socket
      { dx: -6, dy: -24, dz: 0, role: ROLE_LINK },     // CW / Right socket
      { dx: 20, dy: 14, dz: 2, role: ROLE_CHLOROPLAST },
      { dx: 20, dy: -14, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: -20, dy: 0, dz: 0, role: ROLE_VACUOLE },
      { dx: 24, dy: 0, dz: 0, role: ROLE_MUSCLE },
    ]),
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05], [0, 6, 1.05],
      [1, 3, 0.95], [1, 5, 0.95], [2, 4, 0.95], [2, 5, 0.95], [3, 6, 0.95], [4, 6, 0.95],
    ],
    traits: {
      thrustMul: 0.78,
      waveFreqMul: 0.95,
      budThreshold: 1.30,
      metabolismMul: 0.82,
      sensorRangeMul: 1.05,
      stiffnessBase: 415,
    },
    brain: {
      foodWeight: 0.65,
      preyWeight: -0.25,
      threatWeight: -0.65,
      trailWeight: 0.7,
      lightWeight: 1.15,
      wallWeight: -0.2,
    },
  },
  // 21: Hydra Polyp — rock-anchored branching ambush micro-fauna
  {
    id: 'hydra-polyp',
    name: 'Hydra Polyp',
    race: RACE_ANIMAL,
    lineageId: 23,
    generation: 1,
    mutationCount: 0,
    colonyPattern: 'branch',
    colonyMaxSize: 4,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -24, dy: 0, dz: 0, role: ROLE_ANCHOR },
      { dx: 8, dy: 18, dz: 2, role: ROLE_LINK },
      { dx: 8, dy: -18, dz: -2, role: ROLE_LINK },
      { dx: 26, dy: 10, dz: 1, role: ROLE_MOUTH },
      { dx: 26, dy: -10, dz: -1, role: ROLE_MOUTH },
      { dx: 14, dy: 0, dz: 8, role: ROLE_SYNAPSE },
      { dx: -8, dy: 16, dz: -1, role: ROLE_SENSOR },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.05], [0, 3, 1.05], [0, 6, 1.05], [0, 7, 1.0],
      [1, 7, 0.95], [2, 7, 0.9], [2, 4, 1.0], [3, 5, 1.0], [4, 5, 0.85],
      [4, 6, 0.95], [5, 6, 0.95], [2, 6, 0.8], [3, 6, 0.8],
    ],
    traits: {
      thrustMul: 0.65,
      waveFreqMul: 0.95,
      budThreshold: 1.32,
      metabolismMul: 0.86,
      sensorRangeMul: 1.3,
      stiffnessBase: 470,
    },
    brain: {
      foodWeight: 0.45,
      preyWeight: 1.3,
      threatWeight: 0.2,
      trailWeight: 0.35,
      lightWeight: 0.1,
      wallWeight: 0.95,
    },
  },
  // 22: Rock Moss — creeping low-light plant with dual roots & lateral chain links
  {
    id: 'rock-moss',
    name: 'Rock Moss',
    race: RACE_PLANT,
    lineageId: 24,
    generation: 1,
    mutationCount: 0,
    specialization: 'moss',
    colonyPattern: 'chain',
    colonyMaxSize: 6,
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -20, dy: 12, dz: 0, role: ROLE_ANCHOR },
      { dx: -20, dy: -12, dz: 0, role: ROLE_ANCHOR },
      { dx: 0, dy: 24, dz: 0, role: ROLE_LINK },
      { dx: 0, dy: -24, dz: 0, role: ROLE_LINK },
      { dx: 18, dy: 12, dz: 2, role: ROLE_CHLOROPLAST },
      { dx: 18, dy: -12, dz: -2, role: ROLE_CHLOROPLAST },
      { dx: 16, dy: 0, dz: 0, role: ROLE_MEMBRANE },
    ]),
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.05], [0, 4, 1.05],
      [0, 5, 1.0], [0, 6, 1.0], [0, 7, 1.0],
      [1, 2, 0.95], [1, 3, 1.0], [2, 4, 1.0],
      [3, 5, 0.95], [4, 6, 0.95], [5, 7, 0.95], [6, 7, 0.95], [5, 6, 0.85],
    ],
    traits: {
      thrustMul: 0.42,
      waveFreqMul: 0.65,
      budThreshold: 1.18,
      metabolismMul: 0.68,
      sensorRangeMul: 0.9,
      stiffnessBase: 460,
      viralResist: 0.24,
      optTemp: 18,
      toxResist: 0.24,
    },
    brain: {
      foodWeight: 0.55,
      preyWeight: -0.4,
      threatWeight: -0.4,
      trailWeight: 0.85,
      lightWeight: 0.55,
      wallWeight: 1.45,
    },
  },
];

export const REEF_GENOME: OrganismGenome = {
  id: 'armored-reef',
  name: 'Armored Reef',
  race: RACE_PLANT,
  lineageId: 7,
  generation: 1,
  mutationCount: 0,
  colonyPattern: 'branch',
  colonyMaxSize: 4,
  nodes: scaleNodes([
    { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
    { dx: 20, dy: 0, dz: 2, role: ROLE_CHLOROPLAST },
    { dx: 6.2, dy: 19, dz: -2, role: ROLE_MOUTH },
    { dx: -16.2, dy: 11.8, dz: 2, role: ROLE_CHLOROPLAST },
    { dx: -16.2, dy: -11.8, dz: -2, role: ROLE_MOUTH },
    { dx: 6.2, dy: -19, dz: 1, role: ROLE_CHLOROPLAST },
    { dx: 39, dy: 0, dz: -1, role: ROLE_ARMOR },
    { dx: 27.6, dy: 27.6, dz: 2, role: ROLE_LINK },
    { dx: 0, dy: 39, dz: -2, role: ROLE_ARMOR },
    { dx: -27.6, dy: 27.6, dz: 1, role: ROLE_ANCHOR },
    { dx: -39, dy: 0, dz: -1, role: ROLE_ARMOR },
    { dx: -27.6, dy: -27.6, dz: 2, role: ROLE_ANCHOR },
    { dx: 0, dy: -39, dz: -2, role: ROLE_ARMOR },
    { dx: 27.6, dy: -27.6, dz: 1, role: ROLE_LINK },
    { dx: 0, dy: 0, dz: 18, role: ROLE_SENSOR },
  ]),
  edges: [
    [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05],
    [1, 2, 0.95], [2, 3, 0.95], [3, 4, 0.95], [4, 5, 0.95], [5, 1, 0.95],
    [1, 6, 0.95], [1, 13, 0.85], [2, 7, 0.95], [2, 8, 0.85],
    [3, 9, 0.95], [3, 10, 0.85], [4, 11, 0.95], [4, 12, 0.85],
    [5, 13, 0.95], [5, 12, 0.85],
    [6, 7, 1.0], [7, 8, 1.0], [8, 9, 1.0], [9, 10, 1.0],
    [10, 11, 1.0], [11, 12, 1.0], [12, 13, 1.0], [13, 6, 1.0],
    [14, 0, 1.1], [14, 1, 0.7], [14, 3, 0.7], [14, 5, 0.7],
  ],
  traits: {
    thrustMul: 0.45,
    waveFreqMul: 0.65,
    budThreshold: 1.42,
    metabolismMul: 0.92,
    sensorRangeMul: 0.95,
    stiffnessBase: 500,
  },
  brain: {
    foodWeight: 0.55,
    preyWeight: -0.1,
    threatWeight: 0.0,
    trailWeight: 0.1,
    lightWeight: 0.9,
    wallWeight: 0.85,
  },
};

export function computeGenomeElongation(nodes: readonly GenomeNode[]): number {
  const n = nodes.length;
  if (n < 2) return 1.0;
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) {
    meanX += nodes[i].dx;
    meanY += nodes[i].dy;
  }
  meanX /= n;
  meanY /= n;

  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = nodes[i].dx - meanX;
    const dy = nodes[i].dy - meanY;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }
  cxx /= n;
  cyy /= n;
  cxy /= n;

  const halfDiff = (cxx - cyy) * 0.5;
  const disc = Math.sqrt(halfDiff * halfDiff + cxy * cxy);
  const avg = (cxx + cyy) * 0.5;
  const lambda1 = Math.max(0, avg + disc);
  const lambda2 = Math.max(0, avg - disc);
  return clamp(Math.sqrt((lambda1 + 120) / (lambda2 + 120)), 1.0, 3.2);
}

export function classifyGenomePhenotype(
  g: OrganismGenome
): Exclude<OrganismArchetypeId, 'nutrient-cloud'> {
  let hasMouth = false;
  let hasMuscle = false;
  let hasAnchor = false;
  let hasLink = false;
  let armorCount = 0;
  let producerCount = 0;
  for (let i = 0; i < g.nodes.length; i++) {
    const r = g.nodes[i].role;
    if (r === ROLE_MOUTH) hasMouth = true;
    else if (r === ROLE_MUSCLE) hasMuscle = true;
    else if (r === ROLE_ANCHOR) hasAnchor = true;
    else if (r === ROLE_LINK) hasLink = true;
    else if (r === ROLE_ARMOR) armorCount++;
    else if (r === ROLE_CHLOROPLAST || r === ROLE_CHEMOSYNTH) producerCount++;
  }
  const brain = resolveGenomeBrain(g);
  if (hasMouth && brain.preyWeight > 0.55 && hasMuscle) return 'predator';
  if (hasLink && (hasAnchor || armorCount >= 2 || producerCount >= 2)) return 'reef';
  if (hasMuscle && computeGenomeElongation(g.nodes) >= 2.0) return 'worm';
  if (hasMuscle) return 'swimmer';
  return 'producer';
}

export function resolveGenomeOptTemp(
  g: Pick<OrganismGenome, 'race' | 'specialization' | 'traits'>
): number {
  if (g.traits.optTemp !== undefined) {
    return clamp(g.traits.optTemp, 0, 75);
  }
  switch (g.specialization) {
    case 'psychrophile':
      return 6;
    case 'methanogen':
      return 12;
    case 'acidophile':
      return 34;
    case 'moss':
      return 18;
  }
  if (g.race === RACE_ARCHAEA) return 45;
  if (g.race === RACE_FUNGI) return 20;
  return 25;
}

export function resolveGenomeToxResist(
  g: Pick<OrganismGenome, 'race' | 'specialization' | 'traits'>
): number {
  if (g.traits.toxResist !== undefined) {
    return clamp(g.traits.toxResist, 0.0, 0.90);
  }
  if (g.specialization === 'acidophile') return 0.80;
  if (g.specialization === 'moss') return 0.20;
  if (g.race === RACE_ARCHAEA || g.race === RACE_FUNGI) return 0.40;
  return 0.08;
}

export function makeSpeciatedName(g: OrganismGenome): string {
  const raceWord =
    g.race === RACE_PLANT
      ? 'Plant'
      : g.race === RACE_ARCHAEA
        ? 'Archaea'
        : g.race === RACE_FUNGI
          ? 'Fungi'
          : g.race === RACE_BACTERIA
            ? 'Bacteria'
            : g.race === RACE_PROTIST
              ? 'Protist'
              : 'Fauna';
  let hasLink = false;
  let hasToxin = false;
  let hasArmor = false;
  let hasAnchor = false;
  for (let i = 0; i < g.nodes.length; i++) {
    const r = g.nodes[i].role;
    if (r === ROLE_LINK) hasLink = true;
    else if (r === ROLE_TOXIN) hasToxin = true;
    else if (r === ROLE_ARMOR) hasArmor = true;
    else if (r === ROLE_ANCHOR) hasAnchor = true;
  }
  const brain = resolveGenomeBrain(g);
  const pheno = classifyGenomePhenotype(g);

  const optT = resolveGenomeOptTemp(g);
  const toxR = resolveGenomeToxResist(g);
  const symPrefix =
    (g.symbiontMask ?? 0) !== 0
      ? 'Symbio-'
      : optT <= 10
        ? 'Frost '
        : optT >= 46
          ? 'Thermo-'
          : toxR >= 0.55
            ? 'Acid-'
            : '';
  if (pheno === 'predator') {
    if (hasToxin) return `${symPrefix}Venom Hunter`;
    if (brain.lightWeight < -0.4) return `${symPrefix}Trench Hunter`;
    if (hasArmor) return `${symPrefix}Armored Stalker`;
    return `${symPrefix}Stalker ${raceWord}`;
  }
  if (pheno === 'reef') {
    if (hasAnchor && hasLink) return `${symPrefix}Coral ${raceWord}`;
    if (hasArmor) return `${symPrefix}Shell Reef`;
    return `${symPrefix}Colony ${raceWord}`;
  }
  if (pheno === 'worm') {
    if (hasToxin) return `${symPrefix}Venom Crawler`;
    if (brain.wallWeight > 0.5) return `${symPrefix}Cave Crawler`;
    return `${symPrefix}Serpent ${raceWord}`;
  }
  if (pheno === 'swimmer') {
    if (hasArmor) return `${symPrefix}Armored Swimmer`;
    if (brain.trailWeight > 0.55) return `${symPrefix}Pack Swimmer`;
    if (hasLink) return `${symPrefix}Raft Swimmer`;
    return `${symPrefix}Drifter ${raceWord}`;
  }
  if (hasLink) return `${symPrefix}Cluster ${raceWord}`;
  if (hasAnchor) return `${symPrefix}Anchored ${raceWord}`;
  if (brain.lightWeight < -0.45) return `${symPrefix}Abyss ${raceWord}`;
  return `${symPrefix}Evolved ${raceWord}`;
}

export function cloneGenome(g: OrganismGenome): OrganismGenome {
  return {
    id: g.id,
    name: g.name,
    race: g.race,
    lineageId: g.lineageId,
    generation: g.generation,
    mutationCount: g.mutationCount,
    isCustom: g.isCustom,
    specialization: g.specialization ?? 'standard',
    colonyPattern: g.colonyPattern ?? inferColonyPattern(g.nodes),
    colonyMaxSize: g.colonyMaxSize ?? (g.nodes.some((n) => n.role === ROLE_LINK) ? 5 : 1),
    symbiontMask: g.symbiontMask ?? 0,
    nodes: g.nodes.map((n) => ({ dx: n.dx, dy: n.dy, dz: n.dz, role: n.role })),
    edges: g.edges.map((e) => [e[0], e[1], e[2]] as GenomeEdge),
    traits: { ...g.traits },
    brain: resolveGenomeBrain(g),
  };
}

export function computeGenomeMetabolism(
  nodes: readonly GenomeNode[],
  traits: GenomeTraits,
  symbiontMask = 0
): number {
  let cost = 0.65 + traits.thrustMul * 0.30 + 0.06 * countSymbiontBits(symbiontMask);
  let mouthCount = 0;
  for (let i = 0; i < nodes.length; i++) {
    const r = nodes[i].role;
    if (r === ROLE_MUSCLE || r === ROLE_TOXIN) cost += 0.04;
    else if (r === ROLE_ARMOR) cost += 0.025;
    else if (r === ROLE_MOUTH) {
      mouthCount++;
      cost += 0.026;
    }
  }
  if (mouthCount > 3) {
    cost += (mouthCount - 3) * 0.028;
  }
  const tr = clamp(traits.toxResist ?? 0.08, 0, 0.9);
  cost += Math.max(0, tr - 0.10) * 0.16;
  const ot = clamp(traits.optTemp ?? 25, 0, 75);
  cost += Math.abs(ot - 25) * 0.0018;
  return clamp(cost, 0.5, 2.2);
}

export function validateGenome(g: OrganismGenome): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (g.nodes.length < 5) errors.push('Requires at least 5 dots.');
  if (g.nodes.length > 22) errors.push('Maximum 22 dots allowed.');
  if (!g.nodes.some((n) => n.role === ROLE_CORE)) errors.push('Requires at least 1 Core dot.');
  if (g.edges.length < 4) errors.push('Connect dots with at least 4 bonds.');
  for (const [a, b] of g.edges) {
    if (a < 0 || b < 0 || a >= g.nodes.length || b >= g.nodes.length || a === b) {
      errors.push('Contains an invalid bond endpoint.');
      break;
    }
  }
  return { valid: errors.length === 0, errors };
}

export function autoBraceGenome(g: OrganismGenome): OrganismGenome {
  const next = cloneGenome(g);
  const edgeKey = new Set<string>();
  const addKey = (a: number, b: number) => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    edgeKey.add(`${lo}:${hi}`);
  };
  for (const [a, b] of next.edges) addKey(a, b);

  const n = next.nodes.length;
  for (let i = 0; i < n; i++) {
    const dists: Array<{ j: number; d2: number }> = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = next.nodes[j].dx - next.nodes[i].dx;
      const dy = next.nodes[j].dy - next.nodes[i].dy;
      const dz = next.nodes[j].dz - next.nodes[i].dz;
      dists.push({ j, d2: dx * dx + dy * dy + dz * dz });
    }
    dists.sort((a, b) => a.d2 - b.d2);
    const maxLinks = Math.min(3, dists.length);
    for (let k = 0; k < maxLinks; k++) {
      const j = dists[k].j;
      const lo = i < j ? i : j;
      const hi = i < j ? j : i;
      const key = `${lo}:${hi}`;
      if (!edgeKey.has(key)) {
        edgeKey.add(key);
        next.edges.push([lo, hi, 0.95]);
      }
    }
  }
  return next;
}

export function mutateGenome(
  parent: OrganismGenome,
  mutationRate: number,
  rng: () => number = Math.random
): OrganismGenome {
  const g = cloneGenome(parent);
  g.generation = parent.generation + 1;
  const rate = clamp(mutationRate, 0, 1);
  if (rate <= 0.001) return g;

  let mutations = 0;

  // 1. Continuous trait drift (always small organic variation proportional to rate)
  const drift = (scale: number) => (rng() * 2 - 1) * scale * rate;
  g.traits.thrustMul = clamp(g.traits.thrustMul + drift(0.14), 0.4, 2.0);
  g.traits.waveFreqMul = clamp(g.traits.waveFreqMul + drift(0.14), 0.5, 2.0);
  g.traits.budThreshold = clamp(g.traits.budThreshold + drift(0.08), 1.05, 1.85);
  g.traits.sensorRangeMul = clamp(g.traits.sensorRangeMul + drift(0.12), 0.6, 1.8);
  g.traits.stiffnessBase = clamp(g.traits.stiffnessBase + drift(32), 280, 620);
  g.traits.viralResist = clamp((g.traits.viralResist ?? 0.15) + (rng() - 0.5) * 0.14 * rate, 0.02, 0.85);
  const curOpt = resolveGenomeOptTemp(g);
  const dTemp = drift(6.5);
  g.traits.optTemp = clamp(curOpt + dTemp, 0, 75);
  if (Math.abs(dTemp) > 2.2) mutations++;
  const curTox = resolveGenomeToxResist(g);
  const dTox = drift(0.14);
  g.traits.toxResist = clamp(curTox + dTox, 0.0, 0.90);
  if (Math.abs(dTox) > 0.04) mutations++;

  // 1b. Continuous neural weight drift (evolvable sensor-to-muscle instincts)
  const brain = resolveGenomeBrain(g);
  const dFood = drift(0.24);
  const dPrey = drift(0.24);
  const dThreat = drift(0.24);
  const dTrail = drift(0.24);
  const dLight = drift(0.24);
  const dWall = drift(0.24);
  brain.foodWeight = clamp(brain.foodWeight + dFood, -1.5, 1.5);
  brain.preyWeight = clamp(brain.preyWeight + dPrey, -1.5, 1.5);
  brain.threatWeight = clamp(brain.threatWeight + dThreat, -1.5, 1.5);
  brain.trailWeight = clamp(brain.trailWeight + dTrail, -1.5, 1.5);
  brain.lightWeight = clamp(brain.lightWeight + dLight, -1.5, 1.5);
  brain.wallWeight = clamp(brain.wallWeight + dWall, -1.5, 1.5);
  if (
    Math.abs(dFood) > 0.08 ||
    Math.abs(dPrey) > 0.08 ||
    Math.abs(dThreat) > 0.08 ||
    Math.abs(dTrail) > 0.08 ||
    Math.abs(dLight) > 0.08 ||
    Math.abs(dWall) > 0.08
  ) {
    mutations++;
  }
  g.brain = brain;

  // 2. Geometry nudge on 1-2 non-core nodes (capped within circular body radius 64)
  if (rng() < rate * 0.75 && g.nodes.length > 0) {
    const idx = Math.floor(rng() * g.nodes.length);
    if (g.nodes[idx].role !== ROLE_CORE) {
      let nx = g.nodes[idx].dx + (rng() * 2 - 1) * 7;
      let ny = g.nodes[idx].dy + (rng() * 2 - 1) * 7;
      const rad = Math.hypot(nx, ny);
      if (rad > 64) {
        nx = (nx / rad) * 64;
        ny = (ny / rad) * 64;
      }
      const nz = clamp(g.nodes[idx].dz + (rng() * 2 - 1) * 3, -18, 18);
      let tooClose = false;
      for (let j = 0; j < g.nodes.length; j++) {
        if (j === idx) continue;
        const dd = Math.hypot(nx - g.nodes[j].dx, ny - g.nodes[j].dy, nz - g.nodes[j].dz);
        if (dd < 18) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        g.nodes[idx].dx = nx;
        g.nodes[idx].dy = ny;
        g.nodes[idx].dz = nz;
        mutations++;
      }
    }
  }

  // 3. Occasional role swap (within universal + this race's exclusive role)
  // Restrict ROLE_LINK from spontaneously mutating onto non-colonial species
  const parentHasLink = parent.nodes.some((nd) => nd.role === ROLE_LINK);
  const canGainLink =
    parentHasLink ||
    ((g.race === RACE_PLANT ||
      g.race === RACE_FUNGI ||
      g.race === RACE_ARCHAEA ||
      g.race === RACE_PROTIST ||
      g.race === RACE_ANIMAL) &&
      rng() < 0.08);
  const symMask = g.symbiontMask ?? 0;
  const getAllowedForGenome = (): number[] => {
    const base = getRaceAllowedRoles(g.race);
    if (symMask !== 0) {
      if ((symMask & 1) !== 0 && !base.includes(ROLE_CHLOROPLAST)) base.push(ROLE_CHLOROPLAST);
      if ((symMask & 2) !== 0 && !base.includes(ROLE_CHEMOSYNTH)) base.push(ROLE_CHEMOSYNTH);
      if ((symMask & 4) !== 0 && !base.includes(ROLE_HYPHA)) base.push(ROLE_HYPHA);
      if ((symMask & 8) !== 0 && !base.includes(ROLE_TOXIN)) base.push(ROLE_TOXIN);
      if ((symMask & 16) !== 0 && !base.includes(ROLE_VACUOLE)) base.push(ROLE_VACUOLE);
      if ((symMask & 32) !== 0 && !base.includes(ROLE_SYNAPSE)) base.push(ROLE_SYNAPSE);
    }
    return base.filter((r) => r !== ROLE_CORE && (canGainLink || r !== ROLE_LINK));
  };
  if (parentHasLink && rng() < rate * 0.14) {
    const curMax = g.colonyMaxSize ?? 5;
    g.colonyMaxSize = clamp(curMax + (rng() < 0.5 ? -1 : 1), 2, 6);
  }
  if (rng() < rate * 0.22 && g.nodes.length > 1) {
    const allowed = getAllowedForGenome();
    const candidates: number[] = [];
    for (let i = 0; i < g.nodes.length; i++) {
      if (g.nodes[i].role !== ROLE_CORE) candidates.push(i);
    }
    if (candidates.length > 0 && allowed.length > 0) {
      const targetIdx = candidates[Math.floor(rng() * candidates.length)];
      const newRole = allowed[Math.floor(rng() * allowed.length)];
      if (g.nodes[targetIdx].role !== newRole) {
        g.nodes[targetIdx].role = newRole;
        mutations++;
      }
    }
  }

  // 4. Rare structural dot addition (up to 22 dots, triangulated to 2 nearest existing dots)
  if (rng() < rate * 0.14 && g.nodes.length < 22) {
    const anchorA = Math.floor(rng() * g.nodes.length);
    let anchorB = -1;
    let bestD2 = Infinity;
    for (let j = 0; j < g.nodes.length; j++) {
      if (j === anchorA) continue;
      const dx = g.nodes[j].dx - g.nodes[anchorA].dx;
      const dy = g.nodes[j].dy - g.nodes[anchorA].dy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        anchorB = j;
      }
    }
    if (anchorB >= 0) {
      const ang = rng() * Math.PI * 2;
      const dist = 22 + rng() * 12;
      let nx = g.nodes[anchorA].dx + Math.cos(ang) * dist;
      let ny = g.nodes[anchorA].dy + Math.sin(ang) * dist;
      const rad = Math.hypot(nx, ny);
      if (rad > 64) {
        nx = (nx / rad) * 64;
        ny = (ny / rad) * 64;
      }
      const nz = clamp(g.nodes[anchorA].dz + (rng() * 2 - 1) * 6, -18, 18);
      let tooClose = false;
      for (let j = 0; j < g.nodes.length; j++) {
        if (Math.hypot(nx - g.nodes[j].dx, ny - g.nodes[j].dy, nz - g.nodes[j].dz) < 18) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        const allowed = getAllowedForGenome();
        const newIdx = g.nodes.length;
        g.nodes.push({
          dx: nx,
          dy: ny,
          dz: nz,
          role: allowed[Math.floor(rng() * allowed.length)] ?? ROLE_MEMBRANE,
        });
        g.edges.push([anchorA, newIdx, 0.95]);
        g.edges.push([anchorB, newIdx, 0.85]);
        mutations++;
      }
    }
  } else if (rng() < rate * 0.12 && g.nodes.length > 5) {
    // 5. Rare peripheral leaf dot pruning (never delete the last Core)
    const coreCount = g.nodes.filter((n) => n.role === ROLE_CORE).length;
    const deg = new Int32Array(g.nodes.length);
    for (const [a, b] of g.edges) {
      deg[a]++;
      deg[b]++;
    }
    const leaves: number[] = [];
    for (let i = 0; i < g.nodes.length; i++) {
      if (deg[i] <= 2 && (g.nodes[i].role !== ROLE_CORE || coreCount > 1)) {
        leaves.push(i);
      }
    }
    if (leaves.length > 0) {
      const rem = leaves[Math.floor(rng() * leaves.length)];
      // Guard against pruning down to a flat 1D needle
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < g.nodes.length; i++) {
        if (i === rem) continue;
        const nd = g.nodes[i];
        if (nd.dx < minX) minX = nd.dx;
        if (nd.dx > maxX) maxX = nd.dx;
        if (nd.dy < minY) minY = nd.dy;
        if (nd.dy > maxY) maxY = nd.dy;
      }
      const minSpread = Math.min(maxX - minX, maxY - minY);
      if (minSpread >= 10) {
        g.nodes.splice(rem, 1);
        const nextEdges: GenomeEdge[] = [];
        for (const [a, b, s] of g.edges) {
          if (a === rem || b === rem) continue;
          nextEdges.push([a > rem ? a - 1 : a, b > rem ? b - 1 : b, s]);
        }
        if (nextEdges.length >= 4) {
          g.edges = nextEdges;
          mutations++;
        } else {
          return cloneGenome(parent);
        }
      }
    }
  }

  g.traits.metabolismMul = computeGenomeMetabolism(g.nodes, g.traits, g.symbiontMask ?? 0);
  g.mutationCount = parent.mutationCount + mutations;
  return g;
}

export function crossoverGenomes(
  parentA: OrganismGenome,
  parentB: OrganismGenome,
  rng: () => number = Math.random
): OrganismGenome {
  const child = cloneGenome(parentA);
  const pick = (a: number, b: number, min: number, max: number): number => {
    const u = rng();
    const v = u < 0.35 ? a : u < 0.70 ? b : (a + b) * 0.5;
    return clamp(v, min, max);
  };

  // Blend continuous physiological traits
  child.traits.thrustMul = pick(parentA.traits.thrustMul, parentB.traits.thrustMul, 0.4, 2.0);
  child.traits.waveFreqMul = pick(parentA.traits.waveFreqMul, parentB.traits.waveFreqMul, 0.5, 2.0);
  child.traits.budThreshold = pick(parentA.traits.budThreshold, parentB.traits.budThreshold, 1.05, 1.85);
  child.traits.sensorRangeMul = pick(parentA.traits.sensorRangeMul, parentB.traits.sensorRangeMul, 0.6, 1.8);
  child.traits.stiffnessBase = pick(parentA.traits.stiffnessBase, parentB.traits.stiffnessBase, 280, 620);
  child.traits.viralResist = pick(
    parentA.traits.viralResist ?? 0.15,
    parentB.traits.viralResist ?? 0.15,
    0.02,
    0.85
  );
  child.traits.optTemp = pick(
    resolveGenomeOptTemp(parentA),
    resolveGenomeOptTemp(parentB),
    0,
    75
  );
  child.traits.toxResist = pick(
    resolveGenomeToxResist(parentA),
    resolveGenomeToxResist(parentB),
    0.0,
    0.90
  );

  // Combine endosymbiont masks (union capped at 2 assimilated organelles)
  let combinedMask = (parentA.symbiontMask ?? 0) | (parentB.symbiontMask ?? 0);
  if (countSymbiontBits(combinedMask) > 2) {
    let trimmed = 0;
    let kept = 0;
    for (let b = 0; b < 6 && kept < 2; b++) {
      const bit = 1 << b;
      if ((combinedMask & bit) !== 0) {
        trimmed |= bit;
        kept++;
      }
    }
    combinedMask = trimmed;
  }
  child.symbiontMask = combinedMask;
  if (parentA.colonyPattern && parentA.colonyPattern !== 'none') {
    child.colonyPattern = parentA.colonyPattern;
    child.colonyMaxSize = Math.round(
      pick(parentA.colonyMaxSize ?? 5, parentB.colonyMaxSize ?? 5, 2, 6)
    );
  } else if (parentB.colonyPattern && parentB.colonyPattern !== 'none') {
    child.colonyPattern = parentB.colonyPattern;
    child.colonyMaxSize = parentB.colonyMaxSize ?? 5;
  }

  // Blend neural brain instinct weights
  const brainA = resolveGenomeBrain(parentA);
  const brainB = resolveGenomeBrain(parentB);
  child.brain = {
    foodWeight: pick(brainA.foodWeight, brainB.foodWeight, -1.5, 1.5),
    preyWeight: pick(brainA.preyWeight, brainB.preyWeight, -1.5, 1.5),
    threatWeight: pick(brainA.threatWeight, brainB.threatWeight, -1.5, 1.5),
    trailWeight: pick(brainA.trailWeight, brainB.trailWeight, -1.5, 1.5),
    lightWeight: pick(brainA.lightWeight, brainB.lightWeight, -1.5, 1.5),
    wallWeight: pick(brainA.wallWeight, brainB.wallWeight, -1.5, 1.5),
  };

  // Recombine anatomy: inherit non-Core roles from spatially nearest dots in parentB
  const allowedBase = getRaceAllowedRoles(child.race);
  if (combinedMask !== 0) {
    for (const r of [ROLE_CHLOROPLAST, ROLE_CHEMOSYNTH, ROLE_HYPHA, ROLE_TOXIN, ROLE_VACUOLE, ROLE_SYNAPSE]) {
      if ((getExclusiveRoleBit(r) & combinedMask) !== 0 && !allowedBase.includes(r)) {
        allowedBase.push(r);
      }
    }
  }
  const allowed = allowedBase.filter((r) => r !== ROLE_CORE);
  const bNonCore = parentB.nodes.filter((n) => n.role !== ROLE_CORE && allowed.includes(n.role));
  if (bNonCore.length > 0) {
    const maxSwaps = Math.max(1, Math.floor(child.nodes.length * 0.4));
    let swaps = 0;
    for (let i = 0; i < child.nodes.length && swaps < maxSwaps; i++) {
      const node = child.nodes[i];
      if (node.role === ROLE_CORE || rng() >= 0.45) continue;
      let nearest = bNonCore[0];
      let bestD2 = Infinity;
      for (let j = 0; j < bNonCore.length; j++) {
        const bn = bNonCore[j];
        const dx = bn.dx - node.dx;
        const dy = bn.dy - node.dy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          nearest = bn;
        }
      }
      if (nearest.role !== node.role) {
        node.role = nearest.role;
        swaps++;
      }
    }

    // Occasional organ grafting from parentB if child has fewer of that role
    if (rng() < 0.35 && child.nodes.length < 22) {
      const countA = new Int32Array(ROLE_COUNT);
      const countB = new Int32Array(ROLE_COUNT);
      for (let i = 0; i < child.nodes.length; i++) {
        if (child.nodes[i].role < ROLE_COUNT) countA[child.nodes[i].role]++;
      }
      for (let i = 0; i < bNonCore.length; i++) {
        if (bNonCore[i].role < ROLE_COUNT) countB[bNonCore[i].role]++;
      }
      const candidates: number[] = [];
      for (let r = 0; r < allowed.length; r++) {
        const roleId = allowed[r];
        if (roleId < ROLE_COUNT && countB[roleId] > countA[roleId]) candidates.push(roleId);
      }
      if (candidates.length > 0) {
        const graftRole = candidates[Math.floor(rng() * candidates.length)];
        const anchorA = Math.floor(rng() * child.nodes.length);
        let anchorB = -1;
        let bestD2 = Infinity;
        for (let j = 0; j < child.nodes.length; j++) {
          if (j === anchorA) continue;
          const dx = child.nodes[j].dx - child.nodes[anchorA].dx;
          const dy = child.nodes[j].dy - child.nodes[anchorA].dy;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            anchorB = j;
          }
        }
        if (anchorB >= 0) {
          const ang = rng() * Math.PI * 2;
          const dist = 26 + rng() * 12;
          const nx = child.nodes[anchorA].dx + Math.cos(ang) * dist;
          const ny = child.nodes[anchorA].dy + Math.sin(ang) * dist;
          const nz = clamp(child.nodes[anchorA].dz + (rng() * 2 - 1) * 5, -18, 18);
          let tooClose = false;
          for (let j = 0; j < child.nodes.length; j++) {
            if (Math.hypot(nx - child.nodes[j].dx, ny - child.nodes[j].dy, nz - child.nodes[j].dz) < 18) {
              tooClose = true;
              break;
            }
          }
          if (!tooClose) {
            const newIdx = child.nodes.length;
            child.nodes.push({ dx: nx, dy: ny, dz: nz, role: graftRole });
            child.edges.push([anchorA, newIdx, 0.95]);
            child.edges.push([anchorB, newIdx, 0.85]);
          }
        }
      }
    }
  }

  child.generation = Math.max(parentA.generation, parentB.generation) + 1;
  child.mutationCount = Math.max(parentA.mutationCount, parentB.mutationCount) + 1;
  child.traits.metabolismMul = computeGenomeMetabolism(child.nodes, child.traits, child.symbiontMask ?? 0);

  if (validateGenome(child).valid) {
    return child;
  }
  const safe = cloneGenome(parentA);
  safe.generation = child.generation;
  safe.mutationCount = child.mutationCount;
  safe.symbiontMask = child.symbiontMask;
  safe.traits = {
    ...child.traits,
    metabolismMul: computeGenomeMetabolism(safe.nodes, child.traits, safe.symbiontMask ?? 0),
  };
  safe.brain = child.brain;
  return safe;
}

export function getStarterGenomeByArchetype(
  id: 'swimmer' | 'predator' | 'producer' | 'worm' | 'reef'
): OrganismGenome {
  switch (id) {
    case 'swimmer':
      return STARTER_GENOMES[3];
    case 'predator':
      return STARTER_GENOMES[4];
    case 'producer':
      return STARTER_GENOMES[0];
    case 'worm':
      return STARTER_GENOMES[5];
    case 'reef':
      return REEF_GENOME;
  }
}

export const ALL_CATALOG_GENOMES: readonly OrganismGenome[] = [
  ...STARTER_GENOMES,
  REEF_GENOME,
];

export const GENOME_SUMMARIES: Readonly<Record<string, string>> = {
  'sun-rosette': 'Soaks up sunlight in shallow, calm ponds.',
  'vent-archon': 'Lives around hot vents and shrugs off extreme heat.',
  'mycelium-drifter': 'Feeds on dead matter and links into chains.',
  'grazer-swimmer': 'Fast single-celled bacterium that chases food.',
  'apex-hunter': 'Pack-hunting predator with sharp senses and jaws.',
  'crawler-worm': 'Segmented animal that links into crawling chains.',
  'rooted-kelp': 'Clings to sunlit rock walls and drinks minerals.',
  'coral-polyp': 'Anchors on rock and branches into connected colonies.',
  'armored-reef': 'Heavily plated colony that repels attacking mouths.',
  'ciliate-feeder': 'Creates a tiny vortex that sweeps nearby food inward.',
  'cyano-filament': 'Floats near the bright surface in linked chains.',
  'slime-mold': 'Lives alone when fed, teams up into chains when hungry.',
  'bdellovibrio-parasite': 'Tiny parasite that latches onto bigger cells.',
  'silica-diatom': 'Armored plankton with high virus resistance.',
  'acid-halophile': 'Thrives in toxic water instead of taking damage.',
  'abyss-methanogen': 'Lives in the dark deep ocean and feeds without vents.',
  'cryo-archaea': 'Loves cold water and forms small ring colonies.',
  'cave-lichen': 'Grows anchored on dark cave walls in branching mats.',
  'snare-fungus': 'Predatory fungus that traps and eats passing cells.',
  'spore-yeast': 'Small, fast-reproducing decomposer cell.',
  'biofilm-bacillus': 'Forms short rod-shaped bacterial chains.',
  'volvox-colony': 'Photosynthetic protist that grows into hollow rings.',
  'hydra-polyp': 'Anchors on rocks and ambushes passing prey.',
  'rock-moss': 'Creeping rock-carpeting moss with dual roots and lateral links that harvests rock minerals & dim light.',
};

export function inferColonyPattern(nodes: readonly GenomeNode[]): ColonyPattern {
  const links: GenomeNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].role === ROLE_LINK) links.push(nodes[i]);
  }
  if (links.length === 0) return 'none';
  if (links.length >= 3) return 'branch';
  if (links.length === 1) return 'chain';
  // 2 links: lateral/symmetric sockets infer 'ring', collinear opposite infer 'chain'
  const a = links[0];
  const b = links[1];
  const la = Math.hypot(a.dx, a.dy);
  const lb = Math.hypot(b.dx, b.dy);
  if (la < 1 || lb < 1) return 'chain';
  if (Math.abs(a.dy - b.dy) < 12 && a.dx * b.dx < 0) return 'chain';
  const cos = (a.dx * b.dx + a.dy * b.dy) / (la * lb);
  if (cos < 0.2 && Math.abs(a.dx + b.dx) > 2) return 'ring';
  return cos < -0.35 ? 'chain' : 'ring';
}

export function colonyPatternCode(p?: ColonyPattern): number {
  switch (p) {
    case 'chain':
      return 1;
    case 'branch':
      return 2;
    case 'ring':
      return 3;
    default:
      return 0;
  }
}

export function colonyPatternFromCode(code: number): ColonyPattern {
  switch (code) {
    case 1:
      return 'chain';
    case 2:
      return 'branch';
    case 3:
      return 'ring';
    default:
      return 'none';
  }
}

export function specCodeFromGenome(spec?: CellSpecialization): number {
  switch (spec) {
    case 'ciliate':
      return 1;
    case 'filament':
      return 2;
    case 'slime':
      return 3;
    case 'parasite':
      return 4;
    case 'diatom':
      return 5;
    case 'acidophile':
      return 6;
    case 'methanogen':
      return 7;
    case 'psychrophile':
      return 8;
    case 'moss':
      return 9;
    default:
      return 0;
  }
}

export function specNameFromCode(code: number): CellSpecialization {
  switch (code) {
    case 1:
      return 'ciliate';
    case 2:
      return 'filament';
    case 3:
      return 'slime';
    case 4:
      return 'parasite';
    case 5:
      return 'diatom';
    case 6:
      return 'acidophile';
    case 7:
      return 'methanogen';
    case 8:
      return 'psychrophile';
    case 9:
      return 'moss';
    default:
      return 'standard';
  }
}
