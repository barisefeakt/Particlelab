import type { OpticsParams, SimParams } from '../sim/types';

export interface PresetDefinition {
  id: string;
  name: string;
  description: string;
  numTypes: number;
  matrix: number[][];
  paramsOverride?: Partial<Pick<SimParams, 'rMax' | 'forceStrength' | 'beta' | 'viscosity'>>;
}

export const DEFAULT_SIM_PARAMS: SimParams = {
  numTypes: 5,
  totalParticles: 2200,
  forceStrength: 420,
  rMax: 90,
  beta: 0.30,
  viscosity: 0.55,
  boundaryMode: 'wrap',
  depthRatio: 3.0,
  paused: false,
};

export const DEFAULT_OPTICS_PARAMS: OpticsParams = {
  focalDepth: 0.50,
  foregroundTransparency: 1.00,
  depthBlurIntensity: 1.00,
  cellRadius: 13.5,
};

export const PRESETS: readonly PresetDefinition[] = [
  {
    id: 'symbiosis',
    name: 'Symbiosis',
    description: 'Balanced mutualistic attract/repel cycles forming orbiting cellular colonies.',
    numTypes: 5,
    matrix: [
      [ 0.35,  0.65, -0.25, -0.40,  0.20],
      [-0.20,  0.40,  0.70, -0.30, -0.35],
      [ 0.45, -0.25,  0.30,  0.65, -0.20],
      [-0.30,  0.50, -0.20,  0.40,  0.60],
      [ 0.60, -0.35,  0.40, -0.25,  0.35],
    ],
    paramsOverride: {
      rMax: 90,
      forceStrength: 420,
      beta: 0.30,
      viscosity: 0.55,
    },
  },
  {
    id: 'predator-prey',
    name: 'Predator-Prey',
    description: 'Cyclic 5-species pursuit chain with chasing predators and fleeing prey.',
    numTypes: 5,
    matrix: [
      [ 0.25,  0.85, -0.15, -0.25, -0.75],
      [-0.75,  0.25,  0.85, -0.15, -0.25],
      [-0.25, -0.75,  0.25,  0.85, -0.15],
      [-0.15, -0.25, -0.75,  0.25,  0.85],
      [ 0.85, -0.15, -0.25, -0.75,  0.25],
    ],
    paramsOverride: {
      rMax: 96,
      forceStrength: 460,
      beta: 0.28,
      viscosity: 0.50,
    },
  },
  {
    id: 'cellular-chains',
    name: 'Cellular Chains',
    description: 'Self-cohesion paired with directional cross-species alignment into filaments.',
    numTypes: 4,
    matrix: [
      [ 0.70,  0.45, -0.60,  0.15],
      [-0.15,  0.70,  0.45, -0.60],
      [-0.60, -0.15,  0.70,  0.45],
      [ 0.45, -0.60, -0.15,  0.70],
    ],
    paramsOverride: {
      rMax: 84,
      forceStrength: 440,
      beta: 0.32,
      viscosity: 0.60,
    },
  },
  {
    id: 'mitosis-clusters',
    name: 'Mitosis Clusters',
    description: 'High intra-species cohesion with selective repulsion forming layered clusters.',
    numTypes: 5,
    matrix: [
      [ 0.90, -0.55,  0.25, -0.70, -0.45],
      [-0.55,  0.85, -0.60,  0.30, -0.65],
      [ 0.20, -0.60,  0.90, -0.50,  0.25],
      [-0.70,  0.25, -0.50,  0.85, -0.55],
      [-0.45, -0.65,  0.20, -0.55,  0.90],
    ],
    paramsOverride: {
      rMax: 94,
      forceStrength: 450,
      beta: 0.34,
      viscosity: 0.62,
    },
  },
  {
    id: 'micro-swarm',
    name: 'Micro-Swarm',
    description: 'Low-viscosity 6-species swirling streams and turbulent micro-currents.',
    numTypes: 6,
    matrix: [
      [ 0.20,  0.75, -0.35,  0.15, -0.55,  0.40],
      [-0.45,  0.20,  0.75, -0.35,  0.15, -0.55],
      [ 0.40, -0.45,  0.20,  0.75, -0.35,  0.15],
      [-0.55,  0.40, -0.45,  0.20,  0.75, -0.35],
      [ 0.15, -0.55,  0.40, -0.45,  0.20,  0.75],
      [ 0.75,  0.15, -0.55,  0.40, -0.45,  0.20],
    ],
    paramsOverride: {
      rMax: 88,
      forceStrength: 500,
      beta: 0.26,
      viscosity: 0.36,
    },
  },
];
