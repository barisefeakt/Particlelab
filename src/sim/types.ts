export const MAX_PARTICLES = 8000;
export const MAX_TYPES = 8;
export const MIN_TYPES = 1;
export const WORLD_WIDTH = 3600;
export const WORLD_HEIGHT = 2400;

export type BoundaryMode = 'wrap' | 'wall';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface SimParams {
  numTypes: number;          // integer in [1, 8]
  totalParticles: number;    // active particle count in [0, MAX_PARTICLES]
  forceStrength: number;     // F_scale, default 420 (range 50..1000)
  rMax: number;              // R_max, default 90 (range 40..180)
  beta: number;              // core repulsion threshold in (0.15, 0.45), default 0.30
  viscosity: number;         // normalized drag [0.05, 0.95], default 0.55
  boundaryMode: BoundaryMode;// 'wrap' (default) or 'wall' on X/Y; Z is always 'wall'
  depthRatio: number;        // D / R_max in [2.5, 4.0], default 3.0
  paused: boolean;           // default false
}

export interface OpticsParams {
  focalDepth: number;             // z_f in [0.10, 0.90], default 0.50
  foregroundTransparency: number; // [0.00, 1.00], default 1.00
  depthBlurIntensity: number;     // [0.00, 2.00], default 1.00
  cellRadius: number;             // base cell radius in world units, default 13.5
}

export interface ParticleBuffers {
  posX: Float32Array;   // length MAX_PARTICLES
  posY: Float32Array;   // length MAX_PARTICLES
  posZ: Float32Array;   // length MAX_PARTICLES
  velX: Float32Array;   // length MAX_PARTICLES
  velY: Float32Array;   // length MAX_PARTICLES
  velZ: Float32Array;   // length MAX_PARTICLES
  type: Uint8Array;     // length MAX_PARTICLES, values in [0, numTypes - 1]
  seed: Float32Array;   // length MAX_PARTICLES, static [0, 1)
}

export interface HudSnapshot {
  params: SimParams;
  optics: OpticsParams;
  matrix: number[][];        // numTypes x numTypes in [-1, 1]
  speciesSlots: number[];    // length numTypes, palette indices in [0, 7]
  typeCounts: number[];      // length numTypes, active count per species
  activePresetId: string | null;
  fps: number;
  camera: CameraState;
  worldSize: { width: number; height: number; depth: number };
}
