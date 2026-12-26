import { getRaceAllowedRoles } from './races';
import {
  type GenomeBrain,
  type GenomeEdge,
  type GenomeNode,
  type GenomeTraits,
  type OrganismArchetypeId,
  type OrganismGenome,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_FUNGI,
  RACE_PLANT,
  ROLE_ANCHOR,
  ROLE_ARMOR,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_HYPHA,
  ROLE_LINK,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_SENSOR,
  ROLE_TOXIN,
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
      budThreshold: 1.32,
      metabolismMul: 0.85,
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
    nodes: scaleNodes([
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 18, dy: 0, dz: 1, role: ROLE_LINK },
      { dx: -16, dy: 12, dz: -1, role: ROLE_ANCHOR },
      { dx: -16, dy: -12, dz: 1, role: ROLE_ANCHOR },
      { dx: 38, dy: 8, dz: 2, role: ROLE_HYPHA },
      { dx: 36, dy: -12, dz: -2, role: ROLE_HYPHA },
      { dx: -26, dy: 30, dz: 2, role: ROLE_HYPHA },
      { dx: -36, dy: 12, dz: -2, role: ROLE_HYPHA },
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
      budThreshold: 1.34,
      metabolismMul: 0.86,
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
      budThreshold: 1.35,
      metabolismMul: 1.0,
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
    race: RACE_BACTERIA,
    lineageId: 5,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 30, dy: 12, dz: 2, role: ROLE_MOUTH },
      { dx: 30, dy: -12, dz: -2, role: ROLE_MOUTH },
      { dx: 18, dy: 26, dz: 3, role: ROLE_SENSOR },
      { dx: 18, dy: -26, dz: -3, role: ROLE_SENSOR },
      { dx: 14, dy: 0, dz: 0, role: ROLE_TOXIN },
      { dx: 2, dy: 18, dz: 2, role: ROLE_ARMOR },
      { dx: 2, dy: -18, dz: -2, role: ROLE_ARMOR },
      { dx: -4, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -18, dy: 12, dz: 1, role: ROLE_MEMBRANE },
      { dx: -18, dy: -12, dz: -1, role: ROLE_MEMBRANE },
      { dx: -24, dy: 0, dz: 0, role: ROLE_TOXIN },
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
      budThreshold: 1.42,
      metabolismMul: 1.28,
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
    race: RACE_BACTERIA,
    lineageId: 6,
    generation: 1,
    mutationCount: 0,
    nodes: scaleNodes([
      { dx: 44, dy: 0, dz: 0, role: ROLE_SENSOR },
      { dx: 30, dy: 9, dz: 1, role: ROLE_MOUTH },
      { dx: 30, dy: -9, dz: -1, role: ROLE_MEMBRANE },
      { dx: 14, dy: 10, dz: 2, role: ROLE_MEMBRANE },
      { dx: 14, dy: -10, dz: -2, role: ROLE_MEMBRANE },
      { dx: -2, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: -16, dy: 10, dz: -1, role: ROLE_MUSCLE },
      { dx: -16, dy: -10, dz: 1, role: ROLE_MUSCLE },
      { dx: -32, dy: 9, dz: 2, role: ROLE_MEMBRANE },
      { dx: -32, dy: -9, dz: -2, role: ROLE_MEMBRANE },
      { dx: -46, dy: 7, dz: 0, role: ROLE_MUSCLE },
      { dx: -46, dy: -7, dz: 0, role: ROLE_MUSCLE },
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
      budThreshold: 1.38,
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
];

export const REEF_GENOME: OrganismGenome = {
  id: 'armored-reef',
  name: 'Armored Reef',
  race: RACE_PLANT,
  lineageId: 7,
  generation: 1,
  mutationCount: 0,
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

export function makeSpeciatedName(g: OrganismGenome): string {
  const raceWord =
    g.race === RACE_PLANT
      ? 'Plant'
      : g.race === RACE_ARCHAEA
        ? 'Archaea'
        : g.race === RACE_FUNGI
          ? 'Fungi'
          : 'Bacteria';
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

  if (pheno === 'predator') {
    if (hasToxin) return `Venom Hunter`;
    if (brain.lightWeight < -0.4) return `Trench Hunter`;
    if (hasArmor) return `Armored Stalker`;
    return `Stalker ${raceWord}`;
  }
  if (pheno === 'reef') {
    if (hasAnchor && hasLink) return `Coral ${raceWord}`;
    if (hasArmor) return `Shell Reef`;
    return `Colony ${raceWord}`;
  }
  if (pheno === 'worm') {
    if (hasToxin) return `Venom Crawler`;
    if (brain.wallWeight > 0.5) return `Cave Crawler`;
    return `Serpent ${raceWord}`;
  }
  if (pheno === 'swimmer') {
    if (hasArmor) return `Armored Swimmer`;
    if (brain.trailWeight > 0.55) return `Pack Swimmer`;
    if (hasLink) return `Raft Swimmer`;
    return `Drifter ${raceWord}`;
  }
  if (hasLink) return `Cluster ${raceWord}`;
  if (hasAnchor) return `Anchored ${raceWord}`;
  if (brain.lightWeight < -0.45) return `Abyss ${raceWord}`;
  return `Evolved ${raceWord}`;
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
    nodes: g.nodes.map((n) => ({ dx: n.dx, dy: n.dy, dz: n.dz, role: n.role })),
    edges: g.edges.map((e) => [e[0], e[1], e[2]] as GenomeEdge),
    traits: { ...g.traits },
    brain: resolveGenomeBrain(g),
  };
}

export function computeGenomeMetabolism(nodes: readonly GenomeNode[], traits: GenomeTraits): number {
  let cost = 0.65 + traits.thrustMul * 0.30;
  let mouthCount = 0;
  for (let i = 0; i < nodes.length; i++) {
    const r = nodes[i].role;
    if (r === ROLE_MUSCLE || r === ROLE_TOXIN) cost += 0.04;
    else if (r === ROLE_ARMOR) cost += 0.025;
    else if (r === ROLE_MOUTH) {
      mouthCount++;
      cost += 0.035;
    }
  }
  if (mouthCount > 3) {
    cost += (mouthCount - 3) * 0.025;
  }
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

  // 2. Geometry nudge on 1-2 non-core nodes
  if (rng() < rate * 0.75 && g.nodes.length > 0) {
    const idx = Math.floor(rng() * g.nodes.length);
    if (g.nodes[idx].role !== ROLE_CORE) {
      const nx = g.nodes[idx].dx + (rng() * 2 - 1) * 7;
      const ny = g.nodes[idx].dy + (rng() * 2 - 1) * 7;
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
    ((g.race === RACE_PLANT || g.race === RACE_FUNGI || g.race === RACE_ARCHAEA) && rng() < 0.12);
  if (rng() < rate * 0.22 && g.nodes.length > 1) {
    const allowed = getRaceAllowedRoles(g.race).filter(
      (r) => r !== ROLE_CORE && (canGainLink || r !== ROLE_LINK)
    );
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
      const dist = 26 + rng() * 14;
      const nx = g.nodes[anchorA].dx + Math.cos(ang) * dist;
      const ny = g.nodes[anchorA].dy + Math.sin(ang) * dist;
      const nz = clamp(g.nodes[anchorA].dz + (rng() * 2 - 1) * 6, -18, 18);
      let tooClose = false;
      for (let j = 0; j < g.nodes.length; j++) {
        if (Math.hypot(nx - g.nodes[j].dx, ny - g.nodes[j].dy, nz - g.nodes[j].dz) < 18) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        const allowed = getRaceAllowedRoles(g.race).filter(
          (r) => r !== ROLE_CORE && (canGainLink || r !== ROLE_LINK)
        );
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

  g.traits.metabolismMul = computeGenomeMetabolism(g.nodes, g.traits);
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
  const allowed = getRaceAllowedRoles(child.race).filter((r) => r !== ROLE_CORE);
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
      const countA = new Int32Array(13);
      const countB = new Int32Array(13);
      for (let i = 0; i < child.nodes.length; i++) {
        if (child.nodes[i].role < 13) countA[child.nodes[i].role]++;
      }
      for (let i = 0; i < bNonCore.length; i++) {
        if (bNonCore[i].role < 13) countB[bNonCore[i].role]++;
      }
      const candidates: number[] = [];
      for (let r = 0; r < allowed.length; r++) {
        const roleId = allowed[r];
        if (roleId < 13 && countB[roleId] > countA[roleId]) candidates.push(roleId);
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
  child.traits.metabolismMul = computeGenomeMetabolism(child.nodes, child.traits);

  if (validateGenome(child).valid) {
    return child;
  }
  const safe = cloneGenome(parentA);
  safe.generation = child.generation;
  safe.mutationCount = child.mutationCount;
  safe.traits = {
    ...child.traits,
    metabolismMul: computeGenomeMetabolism(safe.nodes, child.traits),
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
