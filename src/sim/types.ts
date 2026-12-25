export const MAX_PARTICLES = 8000;
export const MAX_BONDS = 24000;
export const MAX_TYPES = 8;
export const MIN_TYPES = 1;
export const WORLD_WIDTH = 6000;
export const WORLD_HEIGHT = 4000;

export const ROLE_MUSCLE = 0;    // Coral Amber (#FF9F1C) - propulsion
export const ROLE_MOUTH = 1;     // Hot Magenta (#FF4D94) - eats nutrients / siphons prey
export const ROLE_MEMBRANE = 2;  // Electric Cyan (#38E8FF) - structural body
export const ROLE_SENSOR = 3;    // Acid Lime (#80ED99) - steers toward food / prey
export const ROLE_CORE = 4;      // Deep Violet (#C77DFF) - shares energy & buds daughters
export const ROLE_NUTRIENT = 5;  // Solar Gold (#FFE66D) - free food/energy particles
export const ROLE_ARMOR = 6;     // Crimson Rose (#FF5C8A) - heavy defensive plates
export const ROLE_EMITTER = 7;   // Aqua Mint (#64DFDF) - autotroph producer

export type BoundaryMode = 'wrap' | 'wall';

export type OrganismArchetypeId =
  | 'swimmer'
  | 'predator'
  | 'producer'
  | 'worm'
  | 'reef'
  | 'nutrient-cloud';

export type OrganismAiState = 'foraging' | 'hunting' | 'fleeing' | 'budding';

export interface InspectedOrganism {
  id: number;
  archetype: Exclude<OrganismArchetypeId, 'nutrient-cloud'>;
  aiState: OrganismAiState;
  biomeId: number;
  biomeName: string;
  dotCount: number;
  avgEnergy: number;
  ageSeconds: number;
  offspring: number;
  centerX: number;
  centerY: number;
  centerZ: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface SimParams {
  numTypes: number;          // integer in [1, 8]
  totalParticles: number;    // active particle count in [0, MAX_PARTICLES]
  forceStrength: number;     // F_scale, default 420 (range 50..1000)
  rMax: number;              // R_max, default 105 (range 40..180)
  beta: number;              // core repulsion threshold in (0.15, 0.45), default 0.30
  viscosity: number;         // normalized drag [0.05, 0.95], default 0.55
  boundaryMode: BoundaryMode;// 'wrap' (default) or 'wall' on X/Y; Z is always 'wall'
  depthRatio: number;        // D / R_max in [1.2, 4.0], default 1.8
  bioEnabled: boolean;       // enable functional roles, bonds, eating, budding
  biomesEnabled: boolean;    // enable living biomes, per-biome interaction tables & currents
  currentStrength: number;   // [0, 2.0], default 1.0
  paused: boolean;           // default false
}

export interface OpticsParams {
  focalDepth: number;             // z_f in [0.10, 0.90], default 0.50
  foregroundTransparency: number; // [0.00, 1.00], default 1.00
  depthBlurIntensity: number;     // [0.00, 2.00], default 1.00
  cellRadius: number;             // base dot radius in world units, default 6.5
  showBonds: boolean;             // draw structural spring bonds between organism dots
}

export interface GrabState {
  active: boolean;
  count: number;
  screenX: number;
  screenY: number;
  radiusPx: number;
  zNorm: number;
}

export interface ParticleBuffers {
  posX: Float32Array;       // length MAX_PARTICLES
  posY: Float32Array;       // length MAX_PARTICLES
  posZ: Float32Array;       // length MAX_PARTICLES
  velX: Float32Array;       // length MAX_PARTICLES
  velY: Float32Array;       // length MAX_PARTICLES
  velZ: Float32Array;       // length MAX_PARTICLES
  type: Uint8Array;         // length MAX_PARTICLES, values in [0, numTypes - 1]
  seed: Float32Array;       // length MAX_PARTICLES, static [0, 1)
  energy: Float32Array;     // length MAX_PARTICLES, [0, 2.0]
  organismId: Int32Array;   // length MAX_PARTICLES, 0 = free/unbonded, >= 1 = organism
  neighborCount: Uint16Array; // length MAX_PARTICLES
}

export interface BondBuffers {
  bondA: Int32Array;       // length MAX_BONDS
  bondB: Int32Array;       // length MAX_BONDS
  restLen: Float32Array;   // length MAX_BONDS
  stiffness: Float32Array; // length MAX_BONDS
  activeCount: number;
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
  organismCount: number;
  bondCount: number;
  grabState: GrabState;
  inspectedOrganism: InspectedOrganism | null;
  followInspected: boolean;
}
