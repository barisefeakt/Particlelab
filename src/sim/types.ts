export const MAX_PARTICLES = 16000;
export const MAX_BONDS = 48000;
export const MAX_BITE_BURSTS = 128;
export const BITE_BURST_FLOATS = 6; // x, y, z, age, duration, kind
export const MAX_VIRIONS = 256;
export const VIRION_FLOATS = 5; // x, y, z, targetRace, phase
export const MAX_TYPES = 8;
export const MIN_TYPES = 1;
export const WORLD_WIDTH = 13500;
export const WORLD_HEIGHT = 9000;

// Universal roles (0..6)
export const ROLE_MUSCLE = 0;      // Coral Amber (#FF9F1C) - propulsion
export const ROLE_MOUTH = 1;       // Hot Magenta (#FF4D94) - eats nutrients / siphons prey
export const ROLE_MEMBRANE = 2;    // Electric Cyan (#38E8FF) - structural body
export const ROLE_SENSOR = 3;      // Acid Lime (#80ED99) - steers toward food / prey
export const ROLE_CORE = 4;        // Deep Violet (#C77DFF) - shares energy & buds daughters
export const ROLE_NUTRIENT = 5;    // Solar Gold (#FFE66D) - free food/energy particles
export const ROLE_ARMOR = 6;       // Crimson Rose (#FF5C8A) - heavy defensive plates

// Race-exclusive roles (7..10) — inert biomass (extra nutrition) on other races
export const ROLE_CHLOROPLAST = 7; // Aqua Mint (#64DFDF) - Plant photosynthesis
export const ROLE_EMITTER = ROLE_CHLOROPLAST; // Backwards-compat alias
export const ROLE_CHEMOSYNTH = 8;  // Ember Coral (#FF7A45) - Archaea thermal chemosynthesis
export const ROLE_HYPHA = 9;       // Spore Lilac (#D8B4FE) - Fungi decomposition
export const ROLE_TOXIN = 10;      // Venom Teal (#22D3EE) - Bacteria flagellum/toxin burst
export const ROLE_ANCHOR = 11;     // Sandstone Root (#D9A066) - latches onto rock/cave surfaces
export const ROLE_LINK = 12;       // Pearl Coral (#E2E8F0) - locks with kin/same-race Link dots to form colonies
export const ROLE_VACUOLE = 13;    // Canary Gold (#FDE047) - Protist phagocytosis & high endosymbiosis
export const ROLE_SYNAPSE = 14;    // Rose Pulse (#F43F5E) - Fauna neural coordination, sight & lunge boost
export const ROLE_COUNT = 15;

// Biological races (0..5)
export const RACE_PLANT = 0;
export const RACE_ARCHAEA = 1;
export const RACE_FUNGI = 2;
export const RACE_BACTERIA = 3;
export const RACE_PROTIST = 4;
export const RACE_ANIMAL = 5;
export const RACE_COUNT = 6;

export type RaceId = 0 | 1 | 2 | 3 | 4 | 5;

export type SimMode = 'ecosystem' | 'physics';

export type BoundaryMode = 'wrap' | 'wall';

export type OrganismArchetypeId =
  | 'swimmer'
  | 'predator'
  | 'producer'
  | 'worm'
  | 'reef'
  | 'nutrient-cloud';

export type OrganismAiState = 'foraging' | 'hunting' | 'fleeing' | 'budding';

export type CellSpecialization =
  | 'standard'
  | 'ciliate'
  | 'filament'
  | 'slime'
  | 'parasite'
  | 'diatom'
  | 'acidophile'
  | 'methanogen'
  | 'psychrophile'
  | 'moss';

export type ColonyPattern = 'none' | 'chain' | 'branch' | 'ring';

export type VirusKind = 'lytic' | 'temperate';

export type MapId = 'archipelago' | 'tidal-atoll' | 'abyssal-caves' | 'cryo-glacier';

export interface WorldSpeciesEntry {
  genomeId: string;
  count: number;
}

export interface WorldVirusEntry {
  kind: VirusKind;
  count: number;
  targetRace: RaceId | 'auto';
}

export interface WorldSetupConfig {
  mapId: string;
  species: WorldSpeciesEntry[];
  viruses: WorldVirusEntry[];
  initialNutrients: number;
  carryingCapacity: number;
  virusesEnabled: boolean;
  maxVirions?: number;
}

export interface GenomeNode {
  dx: number;
  dy: number;
  dz: number;
  role: number; // [0..ROLE_COUNT-1]
}

export type GenomeEdge = [number, number, number]; // [nodeA, nodeB, stiffnessMul]

export interface GenomeTraits {
  thrustMul: number;       // [0.4, 2.0]
  waveFreqMul: number;     // [0.5, 2.0]
  budThreshold: number;    // [1.05, 1.85]
  metabolismMul: number;   // [0.5, 2.2] (coupled with thrustMul & high-cost roles)
  sensorRangeMul: number;  // [0.6, 1.8]
  stiffnessBase: number;   // [280, 620]
  viralResist?: number;    // [0.02, 0.85] baseline viral resistance (default 0.15)
  optTemp?: number;        // [0, 75] °C preferred temperature (default 25)
  toxResist?: number;      // [0.0, 0.90] evolved chemical/acid resistance
}

export interface GenomeBrain {
  foodWeight: number;   // [-1.5, 1.5] food attraction
  preyWeight: number;   // [-1.5, 1.5] rival Core hunting (+) vs avoidance (-)
  threatWeight: number; // [-1.5, 1.5] rival Mouth response (- flee, + bold/scavenge)
  trailWeight: number;  // [-1.5, 1.5] kin/same-race schooling (+) vs solitary (-)
  lightWeight: number;  // [-1.5, 1.5] phototaxis (+ Shallows, - dark Caves/Trench)
  wallWeight: number;   // [-1.5, 1.5] surface/cave hugging (+ rock wall, - open water)
}

export interface OrganismGenome {
  id: string;
  name: string;
  race: RaceId;
  lineageId: number;
  generation: number;
  mutationCount: number;
  isCustom?: boolean;
  specialization?: CellSpecialization;
  colonyPattern?: ColonyPattern;
  colonyMaxSize?: number;
  symbiontMask?: number; // 6-bit mask of assimilated foreign exclusive roles (bit0=Chl, bit1=Chemo, bit2=Hypha, bit3=Toxin, bit4=Vacuole, bit5=Synapse)
  nodes: GenomeNode[];
  edges: GenomeEdge[];
  traits: GenomeTraits;
  brain?: GenomeBrain;
}

export interface InspectedOrganism {
  id: number;
  name: string;
  archetype: Exclude<OrganismArchetypeId, 'nutrient-cloud'>;
  race: RaceId;
  raceName: string;
  lineageId: number;
  generation: number;
  mutationCount: number;
  aiState: OrganismAiState;
  biomeId: number;
  biomeName: string;
  waterDepth: number;
  dotCount: number;
  avgEnergy: number;
  ageSeconds: number;
  offspring: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  anchored: boolean;
  colonyBonds: number;
  colonySize: number;
  colonyPattern: ColonyPattern;
  colonyMaxSize: number;
  symbiontMask: number;
  symbiontRoles: string[];
  infected: boolean;
  infectionProgress: number;
  immune: boolean;
  prophage: boolean;
  specialization: CellSpecialization;
  optTemp: number;
  toxResist: number;
  brain: GenomeBrain;
  genome: OrganismGenome;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface SimParams {
  numTypes: number;          // integer in [1, 8]
  totalParticles: number;    // active particle count in [0, MAX_PARTICLES]
  carryingCapacity: number;  // target ecosystem particle cap in [1000, MAX_PARTICLES], default 5500
  forceStrength: number;     // F_scale, default 900
  rMax: number;              // R_max, default 140
  beta: number;              // core repulsion threshold in (0.15, 0.45), default 0.24
  viscosity: number;         // normalized drag [0.05, 0.95], default 0.38
  boundaryMode: BoundaryMode;// 'wall' (default) or 'wrap' on X/Y; Z is always 'wall'
  depthRatio: number;        // D / R_max in [1.2, 4.0], default 1.8
  bioEnabled: boolean;       // enable functional roles, bonds, races, genomes
  biomesEnabled: boolean;    // enable living biomes, per-biome interaction tables & currents
  obstaclesEnabled: boolean; // enable organic rock obstacles & cave walls
  seasonsEnabled: boolean;   // enable automatic Day/Night & Seasonal cycles
  virusesEnabled: boolean;   // enable acellular lytic phage viruses (kill-the-winner)
  maxVirions: number;        // maximum active virions in [0, MAX_VIRIONS], default 256
  currentStrength: number;   // [0, 2.0], default 1.0
  mutationRate: number;      // [0, 1.0], default 0.35
  temperature: number;       // [0, 80] °C, default 25
  lightExposure: number;     // [0, 2.5] multiplier, default 1.0
  nutrientRichness: number;  // [0, 2.5] multiplier, default 1.0
  toxicity: number;          // [0, 1.0] hazard level, default 0.0
  simSpeed: number;          // time multiplier [0.25, 8.0], default 1.0
  paused: boolean;           // default false
}

export interface OpticsParams {
  focalDepth: number;             // z_f in [0.10, 0.90], default 0.90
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
  role: Uint8Array;         // length MAX_PARTICLES, values in [0, ROLE_COUNT - 1]
  race: Uint8Array;         // length MAX_PARTICLES, values in [0, RACE_COUNT - 1]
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

export interface SeasonState {
  dayPhase: number;       // [0, 1): 0=Dawn, 0.25=Noon, 0.5=Dusk, 0.75=Midnight
  seasonPhase: number;    // [0, 1): 0=Spring, 0.25=Summer, 0.5=Autumn, 0.75=Winter
  seasonName: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  timeOfDay: 'Dawn' | 'Day' | 'Dusk' | 'Night';
  effectiveTemp: number;
  effectiveLight: number;
}

export interface PopulationHistory {
  plants: number[];
  archaea: number[];
  fungi: number[];
  bacteria: number[];
  protists: number[];
  animals: number[];
  lineages: number[];
  crossovers: number;
}

export interface HudSnapshot {
  params: SimParams;
  optics: OpticsParams;
  matrix: number[][];        // numTypes x numTypes in [-1, 1]
  speciesSlots: number[];    // length numTypes, palette indices in [0, 7]
  typeCounts: number[];      // length numTypes, active count per species
  raceCounts: number[];      // length RACE_COUNT, active organisms per race
  raceMatrix: number[][];    // 4 x 4 race diplomacy matrix in [-1, 1]
  customGenomes: OrganismGenome[];
  activePresetId: string | null;
  mapId: MapId;
  fps: number;
  simStepMs: number;
  usingWorker: boolean;
  camera: CameraState;
  worldSize: { width: number; height: number; depth: number };
  organismCount: number;
  lineageCount: number;
  bondCount: number;
  virionCount: number;
  infectedCount: number;
  endosymbiosisCount: number;
  simTime: number;
  grabState: GrabState;
  inspectedOrganism: InspectedOrganism | null;
  followInspected: boolean;
  season: SeasonState;
  history: PopulationHistory;
}
