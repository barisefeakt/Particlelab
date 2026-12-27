import { DEFAULT_SIM_PARAMS, PRESETS, type SpawnRecipe } from '../config/presets';
import {
  BIOME_COUNT,
  BIOME_CURRENT,
  BIOME_SHALLOWS,
  BIOME_TRENCH,
  BIOME_VENT,
  BIOMES,
  BiomeFieldGrid,
  buildBiomeMatrices,
  getBiomeZonesForMap,
  sampleCurrentFieldInto,
} from './biomes';
import {
  ALL_CATALOG_GENOMES,
  classifyGenomePhenotype,
  cloneGenome,
  colonyPatternCode,
  colonyPatternFromCode,
  computeGenomeElongation,
  crossoverGenomes,
  getStarterGenomeByArchetype,
  makeSpeciatedName,
  mutateGenome,
  REEF_GENOME,
  resolveGenomeBrain,
  resolveGenomeOptTemp,
  resolveGenomeToxResist,
  specCodeFromGenome,
  specNameFromCode,
  STARTER_GENOMES,
  validateGenome,
} from './genome';
import { ROLE_MASS } from './organisms';
import {
  countSymbiontBits,
  DEFAULT_RACE_MATRIX,
  getExclusiveRoleBit,
  getRaceName,
  getRoleNutritionYield,
  getSymbiontRoleNames,
  isRoleFunctionalForOrganism,
  isRoleFunctionalForRace,
  ROLE_NATIVE_RACE,
} from './races';
import { SpatialGrid } from './spatialGrid';
import {
  evaluateRockMineralRichness,
  getAnchorHintsForMap,
  getMapEnvDefaults,
  normalizeMapId,
  TerrainField,
} from './terrain';
import {
  type BondBuffers,
  type CameraState,
  type GrabState,
  type HudSnapshot,
  type InspectedOrganism,
  type MapId,
  BITE_BURST_FLOATS,
  MAX_BITE_BURSTS,
  MAX_BONDS,
  MAX_PARTICLES,
  MAX_TYPES,
  MAX_VIRIONS,
  MIN_TYPES,
  VIRION_FLOATS,
  type OpticsParams,
  type OrganismAiState,
  type OrganismArchetypeId,
  type OrganismGenome,
  type ParticleBuffers,
  type PopulationHistory,
  RACE_ANIMAL,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_COUNT,
  RACE_FUNGI,
  RACE_PLANT,
  RACE_PROTIST,
  type RaceId,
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
  ROLE_NUTRIENT,
  ROLE_SENSOR,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
  type SeasonState,
  type SimMode,
  type SimParams,
  type VirusKind,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type WorldSetupConfig,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapCoord(v: number, span: number): number {
  let r = ((v % span) + span) % span;
  if (r >= span) r -= span;
  if (r < 0) r += span;
  return r;
}

function floorToFloat32(v: number): number {
  let f = Math.fround(v);
  if (f > v) {
    const step = Math.max(1e-7, Math.abs(v) * 1.1920929e-7);
    while (f > v) {
      f = Math.fround(f - step);
    }
  }
  return f;
}

function gaussianJitter(): number {
  return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
}

type LivingArchetype = Exclude<OrganismArchetypeId, 'nutrient-cloud'>;

const ARCH_NONE = 0;
const ARCH_SWIMMER = 1;
const ARCH_PREDATOR = 2;
const ARCH_PRODUCER = 3;
const ARCH_WORM = 4;
const ARCH_REEF = 5;

const CODE_TO_ARCH: readonly LivingArchetype[] = [
  'swimmer',
  'swimmer',
  'predator',
  'producer',
  'worm',
  'reef',
];

const AI_FORAGING = 0;
const AI_HUNTING = 1;
const AI_FLEEING = 2;
const AI_BUDDING = 3;

const AI_NAMES: readonly OrganismAiState[] = [
  'foraging',
  'hunting',
  'fleeing',
  'budding',
];

const MAX_ORGANISMS = 4096;
const ORG_GRID_W = 28;
const ORG_GRID_H = 20;
const ORG_GRID_CELLS = ORG_GRID_W * ORG_GRID_H;
const MAX_PENDING_BUDS = 6;
const MAX_PENDING_LINKS = 12;
const DAY_PERIOD_SEC = 90;
const SEASON_PERIOD_SEC = 360;
const HISTORY_LEN = 80;

// 13 forward neighbor cell offsets for half-pair symmetric 3D spatial hash traversal
const FWD_DX = new Int8Array([1, -1, 0, 1, -1, 0, 1, -1, 0, 1, -1, 0, 1]);
const FWD_DY = new Int8Array([0, 1, 1, 1, -1, -1, -1, 0, 0, 0, 1, 1, 1]);
const FWD_DZ = new Int8Array([0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);

const MOUTH_SCALE_LUT = new Float32Array(32);
for (let m = 0; m < 32; m++) {
  MOUTH_SCALE_LUT[m] = m <= 3 ? 1.0 : 3.0 / Math.pow(m, 0.72);
}

function archCodeFromPhenotype(pheno: LivingArchetype): number {
  switch (pheno) {
    case 'predator':
      return ARCH_PREDATOR;
    case 'worm':
      return ARCH_WORM;
    case 'reef':
      return ARCH_REEF;
    case 'producer':
      return ARCH_PRODUCER;
    default:
      return ARCH_SWIMMER;
  }
}

const EMPTY_GRAB_STATE: GrabState = {
  active: false,
  count: 0,
  screenX: 0,
  screenY: 0,
  radiusPx: 0,
  zNorm: 0.5,
};

export class ParticleEngine {
  private readonly buffers: ParticleBuffers;
  private readonly accX: Float32Array;
  private readonly accY: Float32Array;
  private readonly accZ: Float32Array;
  private readonly steerX: Float32Array;
  private readonly steerY: Float32Array;
  private readonly steerZ: Float32Array;
  private readonly reproCooldown: Float32Array;
  private readonly pendingRemove: Uint8Array;
  private readonly indexRemap: Int32Array;

  // Flat precomputed per-particle caches
  private readonly particleArchCode: Uint8Array;
  private readonly particleOrgSlot: Uint16Array;
  private readonly particleInvMass: Float32Array;
  private readonly particleBiome: Uint8Array;
  private readonly particleBiomeCell: Int32Array;

  // Flat per-organism biomechanics, stateful AI & genome-trait pool (slot 0 = unused)
  private readonly orgUsed = new Uint8Array(MAX_ORGANISMS);
  private readonly orgIdBySlot = new Int32Array(MAX_ORGANISMS);
  private readonly orgParentId = new Int32Array(MAX_ORGANISMS);
  private readonly orgArch = new Uint8Array(MAX_ORGANISMS);
  private readonly orgRace = new Uint8Array(MAX_ORGANISMS);
  private readonly orgAiState = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHeadingX = new Float32Array(MAX_ORGANISMS);
  private readonly orgHeadingY = new Float32Array(MAX_ORGANISMS);
  private readonly orgHeadingZ = new Float32Array(MAX_ORGANISMS);
  private readonly orgDesireX = new Float32Array(MAX_ORGANISMS);
  private readonly orgDesireY = new Float32Array(MAX_ORGANISMS);
  private readonly orgDesireZ = new Float32Array(MAX_ORGANISMS);
  private readonly orgThreatX = new Float32Array(MAX_ORGANISMS);
  private readonly orgThreatY = new Float32Array(MAX_ORGANISMS);
  private readonly orgThreatZ = new Float32Array(MAX_ORGANISMS);
  private readonly orgPhase = new Float32Array(MAX_ORGANISMS);
  private readonly orgCenterX = new Float32Array(MAX_ORGANISMS);
  private readonly orgCenterY = new Float32Array(MAX_ORGANISMS);
  private readonly orgCenterZ = new Float32Array(MAX_ORGANISMS);
  private readonly orgEnergySum = new Float32Array(MAX_ORGANISMS);
  private readonly orgDotCount = new Uint16Array(MAX_ORGANISMS);
  private readonly orgAge = new Float32Array(MAX_ORGANISMS);
  private readonly orgOffspring = new Uint16Array(MAX_ORGANISMS);
  private readonly orgAnchoredCount = new Uint16Array(MAX_ORGANISMS);
  // Flat cached genome traits per organism slot (zero object derefs in hot loop!)
  private readonly orgThrustMul = new Float32Array(MAX_ORGANISMS);
  private readonly orgWaveMul = new Float32Array(MAX_ORGANISMS);
  private readonly orgBudThresh = new Float32Array(MAX_ORGANISMS);
  private readonly orgMetabMul = new Float32Array(MAX_ORGANISMS);
  private readonly orgHasMouths = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasAnchor = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasMuscles = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasLink = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasToxin = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasVacuole = new Uint8Array(MAX_ORGANISMS);
  private readonly orgHasSynapse = new Uint8Array(MAX_ORGANISMS);
  private readonly orgColonyPattern = new Uint8Array(MAX_ORGANISMS);
  private readonly orgColonyMaxSize = new Uint8Array(MAX_ORGANISMS);
  private readonly orgColonySize = new Uint8Array(MAX_ORGANISMS);
  private readonly orgColonyRoot = new Int32Array(MAX_ORGANISMS);
  private readonly orgColonyParent = new Int32Array(MAX_ORGANISMS);
  private readonly orgSymbiontMask = new Uint8Array(MAX_ORGANISMS);
  private readonly orgViralResist = new Float32Array(MAX_ORGANISMS);
  private readonly orgOptTemp = new Float32Array(MAX_ORGANISMS);
  private readonly orgToxResist = new Float32Array(MAX_ORGANISMS);
  private readonly orgInfectedStrain = new Int32Array(MAX_ORGANISMS);
  private readonly orgInfectionLoad = new Float32Array(MAX_ORGANISMS);
  private readonly orgInfectedTargetRace = new Uint8Array(MAX_ORGANISMS);
  private readonly orgInfectedKind = new Uint8Array(MAX_ORGANISMS);
  private readonly orgProphageStrain = new Int32Array(MAX_ORGANISMS);
  private readonly orgProphageTargetRace = new Uint8Array(MAX_ORGANISMS);
  private readonly orgImmuneStrain = new Int32Array(MAX_ORGANISMS);
  private readonly orgSpec = new Uint8Array(MAX_ORGANISMS);
  private readonly particleInfected = new Uint8Array(MAX_PARTICLES);
  private readonly orgLineageId = new Int32Array(MAX_ORGANISMS);
  private readonly orgElongation = new Float32Array(MAX_ORGANISMS);
  private readonly orgColonyBonds = new Uint8Array(MAX_ORGANISMS);
  private readonly orgGrowthScale = new Float32Array(MAX_ORGANISMS);
  private readonly orgColonialKin = new Uint8Array(MAX_ORGANISMS);
  private readonly orgLaunchedSpore = new Uint8Array(MAX_ORGANISMS);
  // Evolved sensor-to-muscle neural weight caches (zero object derefs in hot loop!)
  private readonly orgBrainFood = new Float32Array(MAX_ORGANISMS);
  private readonly orgBrainPrey = new Float32Array(MAX_ORGANISMS);
  private readonly orgBrainThreat = new Float32Array(MAX_ORGANISMS);
  private readonly orgBrainTrail = new Float32Array(MAX_ORGANISMS);
  private readonly orgBrainLight = new Float32Array(MAX_ORGANISMS);
  private readonly orgBrainWall = new Float32Array(MAX_ORGANISMS);
  private readonly orgGenomes: Array<OrganismGenome | null> = new Array(MAX_ORGANISMS).fill(null);
  private nextSlotCursor = 1;
  private highestOrgSlot = 0;
  private nextLineageId = 20;
  private cachedLineageCount = 0;
  private readonly seenLineages = new Set<number>();

  // Zero-allocation Core connectivity BFS & severed-particle decay buffers
  private readonly coreConnected = new Uint8Array(MAX_PARTICLES);
  private readonly detachedTimer = new Float32Array(MAX_PARTICLES);
  private readonly particleFlash = new Float32Array(MAX_PARTICLES);
  private readonly biteBursts = new Float32Array(MAX_BITE_BURSTS * BITE_BURST_FLOATS);
  private biteBurstCount = 0;

  // Acellular Lytic Phage Virion Pool (zero pairwise force overhead)
  private readonly virionX = new Float32Array(MAX_VIRIONS);
  private readonly virionY = new Float32Array(MAX_VIRIONS);
  private readonly virionZ = new Float32Array(MAX_VIRIONS);
  private readonly virionVx = new Float32Array(MAX_VIRIONS);
  private readonly virionVy = new Float32Array(MAX_VIRIONS);
  private readonly virionAge = new Float32Array(MAX_VIRIONS);
  private readonly virionMaxAge = new Float32Array(MAX_VIRIONS);
  private readonly virionTargetRace = new Uint8Array(MAX_VIRIONS);
  private readonly virionKind = new Uint8Array(MAX_VIRIONS);
  private readonly virionStrain = new Int32Array(MAX_VIRIONS);
  private readonly virionRenderData = new Float32Array(MAX_VIRIONS * VIRION_FLOATS);
  private activeVirionCount = 0;
  private nextViralStrainId = 1;
  private viralEmergenceTimer = 0;
  private endosymbiosisCount = 0;
  private cachedInfectedCount = 0;
  private sEffectiveMutRate = 0.35;
  private readonly particleColonyBonds = new Uint8Array(MAX_PARTICLES);
  private readonly orgLunge = new Uint8Array(MAX_ORGANISMS);
  private readonly activeOrgSlots = new Int32Array(MAX_ORGANISMS);
  private readonly activeOrgCx = new Float32Array(MAX_ORGANISMS);
  private readonly activeOrgCy = new Float32Array(MAX_ORGANISMS);
  private readonly activeOrgCz = new Float32Array(MAX_ORGANISMS);
  private readonly orgSightX = new Float32Array(MAX_ORGANISMS);
  private readonly orgSightY = new Float32Array(MAX_ORGANISMS);
  private readonly orgSightZ = new Float32Array(MAX_ORGANISMS);
  private readonly orgEvadeX = new Float32Array(MAX_ORGANISMS);
  private readonly orgEvadeY = new Float32Array(MAX_ORGANISMS);
  private readonly orgCellHead = new Int16Array(ORG_GRID_CELLS);
  private readonly orgCellNext = new Int16Array(MAX_ORGANISMS);
  private sightTimer = 0;
  private readonly adjHead = new Int32Array(MAX_PARTICLES);
  private readonly adjTo = new Int32Array(MAX_BONDS * 2);
  private readonly adjNext = new Int32Array(MAX_BONDS * 2);
  private readonly bfsQueue = new Int32Array(MAX_PARTICLES);
  private coreCheckTimer = 0;
  private coreConnectivityDirty = true;

  // Pending colonial link queue (committed after pair loop when neighborCount is exact)
  private readonly pendingLinkA = new Int32Array(MAX_PENDING_LINKS);
  private readonly pendingLinkB = new Int32Array(MAX_PENDING_LINKS);
  private pendingLinkCount = 0;

  // Pre-allocated bud queue
  private readonly budParentSlot = new Uint16Array(MAX_PENDING_BUDS);
  private readonly budX = new Float32Array(MAX_PENDING_BUDS);
  private readonly budY = new Float32Array(MAX_PENDING_BUDS);
  private readonly budZ = new Float32Array(MAX_PENDING_BUDS);
  private readonly budDirX = new Float32Array(MAX_PENDING_BUDS);
  private readonly budDirY = new Float32Array(MAX_PENDING_BUDS);
  private readonly budDirZ = new Float32Array(MAX_PENDING_BUDS);
  private readonly budIsRunner = new Uint8Array(MAX_PENDING_BUDS);
  private readonly budIsColonial = new Uint8Array(MAX_PENDING_BUDS);
  private readonly budParentLinkIdx = new Int32Array(MAX_PENDING_BUDS);
  private readonly budLinkPolarity = new Int8Array(MAX_PENDING_BUDS);
  private readonly budMateSlot = new Uint16Array(MAX_PENDING_BUDS);
  private readonly budHeading = new Float32Array(MAX_PENDING_BUDS);
  private pendingBudCount = 0;

  // Sexual mate-tracking caches (nearest high-energy same-race Core within 115 units)
  private readonly orgMateSlot = new Uint16Array(MAX_ORGANISMS);
  private readonly orgMateDist2 = new Float32Array(MAX_ORGANISMS);
  private crossoverCount = 0;

  // Live population & lineage history ring buffer
  private readonly histPlant = new Uint16Array(HISTORY_LEN);
  private readonly histArchaea = new Uint16Array(HISTORY_LEN);
  private readonly histFungi = new Uint16Array(HISTORY_LEN);
  private readonly histBacteria = new Uint16Array(HISTORY_LEN);
  private readonly histProtist = new Uint16Array(HISTORY_LEN);
  private readonly histAnimal = new Uint16Array(HISTORY_LEN);
  private readonly histLineages = new Uint16Array(HISTORY_LEN);
  private histHead = 0;
  private histCount = 0;
  private histTimer = 0;
  private cycleTime = 0;

  // Pre-allocated scratch buffers for live parent genome extraction
  private readonly liveNodeIdx = new Int32Array(22);
  private readonly liveNodeMap = new Map<number, number>();

  // Custom saved genomes from Cell Designer
  private customGenomes: OrganismGenome[] = [];

  // Biome grid, per-biome interaction tables & 4x4 race diplomacy matrix
  private readonly biomeGrid = new BiomeFieldGrid();
  private readonly biomeMatrices: Float32Array[];
  private readonly raceMatrixFlat = new Float32Array(RACE_COUNT * RACE_COUNT);
  private readonly muByBiome = new Float32Array(BIOME_COUNT);
  private readonly currScratch = new Float32Array(2);

  // Organic rock/cave SDF terrain field & surface anchoring caches
  private readonly terrainField = new TerrainField();
  private readonly terrainScratch = new Float32Array(3);
  private readonly terrainScratch4 = new Float32Array(4);
  private readonly openSpotScratch = new Float32Array(2);
  private readonly particleAnchored = new Uint8Array(MAX_PARTICLES);
  private readonly particleTerrainDist = new Float32Array(MAX_PARTICLES);
  private readonly particleTerrainNx = new Float32Array(MAX_PARTICLES);
  private readonly particleTerrainNy = new Float32Array(MAX_PARTICLES);
  private readonly particleWaterDepth = new Float32Array(MAX_PARTICLES);

  // Per-step scalar scratch state (avoids closure allocations in step() hot loop)
  private sClampedDt = 0;
  private sRMax2 = 0;
  private sInvRMax = 0;
  private sBeta = 0;
  private sInvBeta = 0;
  private sOnePlusBeta = 0;
  private sInvOneMinusBeta = 0;
  private sBaseForceScale = 0;
  private sW = 0;
  private sH = 0;
  private sHalfW = 0;
  private sHalfH = 0;
  private sIsWrap = false;
  private sBioEnabled = false;
  private sBiomesEnabled = false;

  // Structural spring bond buffers
  private readonly bondA: Int32Array;
  private readonly bondB: Int32Array;
  private readonly bondRestLen: Float32Array;
  private readonly bondStiffness: Float32Array;
  private activeBondCount = 0;

  // 3D region grab & carry state
  private readonly grabbedIndices: Int32Array;
  private readonly grabOffsetX: Float32Array;
  private readonly grabOffsetY: Float32Array;
  private readonly grabOffsetZ: Float32Array;
  private readonly isGrabbedMask: Uint8Array;
  private readonly grabOrgSet = new Set<number>();
  private grabActive = false;
  private grabCount = 0;
  private grabTargetX = 0;
  private grabTargetY = 0;
  private grabZ = 0;

  private readonly spatialGrid: SpatialGrid;
  private readonly params: SimParams;
  private readonly speciesSlots: Uint8Array;
  private readonly matrixFlat: Float32Array;
  private readonly raceCounts = new Int32Array(RACE_COUNT);
  private readonly raceShare = new Float32Array(RACE_COUNT);
  private readonly raceExtinctTimer = new Float32Array(RACE_COUNT);

  private worldWidth: number;
  private worldHeight: number;
  private worldDepth: number;
  private maxFloat32X: number;
  private maxFloat32Y: number;
  private maxFloat32Z: number;
  private activeCount = 0;
  private nextOrganismId = 1;
  private simTime = 0;
  private nutrientCheckTimer = 0;
  private ventTimer = 0;
  private shedTimer = 0;
  private homeostasisTimer = 0;
  private lastFreeNutrientCount = 0;
  private cachedOrganismCount = 0;
  private lastStepMs = 0;
  private activePresetId: string | null = null;
  private activeMapId: MapId = 'archipelago';
  private allowedRefugeMask = (1 << RACE_COUNT) - 1;

  constructor(worldWidth = WORLD_WIDTH, worldHeight = WORLD_HEIGHT) {
    this.buffers = {
      posX: new Float32Array(MAX_PARTICLES),
      posY: new Float32Array(MAX_PARTICLES),
      posZ: new Float32Array(MAX_PARTICLES),
      velX: new Float32Array(MAX_PARTICLES),
      velY: new Float32Array(MAX_PARTICLES),
      velZ: new Float32Array(MAX_PARTICLES),
      type: new Uint8Array(MAX_PARTICLES),
      role: new Uint8Array(MAX_PARTICLES),
      race: new Uint8Array(MAX_PARTICLES),
      seed: new Float32Array(MAX_PARTICLES),
      energy: new Float32Array(MAX_PARTICLES),
      organismId: new Int32Array(MAX_PARTICLES),
      neighborCount: new Uint16Array(MAX_PARTICLES),
    };

    this.accX = new Float32Array(MAX_PARTICLES);
    this.accY = new Float32Array(MAX_PARTICLES);
    this.accZ = new Float32Array(MAX_PARTICLES);
    this.steerX = new Float32Array(MAX_PARTICLES);
    this.steerY = new Float32Array(MAX_PARTICLES);
    this.steerZ = new Float32Array(MAX_PARTICLES);
    this.reproCooldown = new Float32Array(MAX_PARTICLES);
    this.pendingRemove = new Uint8Array(MAX_PARTICLES);
    this.indexRemap = new Int32Array(MAX_PARTICLES);

    this.particleArchCode = new Uint8Array(MAX_PARTICLES);
    this.particleOrgSlot = new Uint16Array(MAX_PARTICLES);
    this.particleInvMass = new Float32Array(MAX_PARTICLES);
    this.particleBiome = new Uint8Array(MAX_PARTICLES);
    this.particleBiomeCell = new Int32Array(MAX_PARTICLES);

    this.biomeMatrices = Array.from(
      { length: BIOME_COUNT },
      () => new Float32Array(MAX_TYPES * MAX_TYPES)
    );
    this.resetRaceMatrix();

    this.bondA = new Int32Array(MAX_BONDS);
    this.bondB = new Int32Array(MAX_BONDS);
    this.bondRestLen = new Float32Array(MAX_BONDS);
    this.bondStiffness = new Float32Array(MAX_BONDS);

    this.grabbedIndices = new Int32Array(MAX_PARTICLES);
    this.grabOffsetX = new Float32Array(MAX_PARTICLES);
    this.grabOffsetY = new Float32Array(MAX_PARTICLES);
    this.grabOffsetZ = new Float32Array(MAX_PARTICLES);
    this.isGrabbedMask = new Uint8Array(MAX_PARTICLES);

    this.spatialGrid = new SpatialGrid();
    this.params = { ...DEFAULT_SIM_PARAMS };
    this.terrainField.rebuild(
      worldWidth,
      worldHeight,
      this.params.boundaryMode !== 'wrap',
      this.activeMapId
    );
    this.speciesSlots = new Uint8Array(MAX_TYPES);
    for (let i = 0; i < MAX_TYPES; i++) {
      this.speciesSlots[i] = i;
    }
    this.matrixFlat = new Float32Array(MAX_TYPES * MAX_TYPES);
    this.orgGrowthScale.fill(1.0);

    this.worldWidth = Math.max(200, worldWidth);
    this.worldHeight = Math.max(200, worldHeight);
    this.worldDepth = this.params.depthRatio * this.params.rMax;
    this.maxFloat32X = floorToFloat32(this.worldWidth);
    this.maxFloat32Y = floorToFloat32(this.worldHeight);
    this.maxFloat32Z = floorToFloat32(this.worldDepth);

    this.loadPreset('ecosystem');
  }

  private resetRaceMatrix(): void {
    for (let r = 0; r < RACE_COUNT; r++) {
      for (let c = 0; c < RACE_COUNT; c++) {
        this.raceMatrixFlat[r * RACE_COUNT + c] = DEFAULT_RACE_MATRIX[r][c];
      }
    }
  }

  public setRaceDiplomacy(row: number, col: number, value: number): void {
    if (row < 0 || row >= RACE_COUNT || col < 0 || col >= RACE_COUNT) return;
    this.raceMatrixFlat[row * RACE_COUNT + col] = clamp(value, -1, 1);
  }

  public getRaceMatrix(): number[][] {
    const out: number[][] = new Array(RACE_COUNT);
    for (let r = 0; r < RACE_COUNT; r++) {
      const row = new Array<number>(RACE_COUNT);
      for (let c = 0; c < RACE_COUNT; c++) {
        row[c] = this.raceMatrixFlat[r * RACE_COUNT + c];
      }
      out[r] = row;
    }
    return out;
  }

  public setMode(mode: SimMode): void {
    if (mode === 'ecosystem') {
      this.loadPreset('ecosystem');
    } else {
      this.loadPreset('symbiosis');
    }
  }

  public saveCustomGenome(genome: OrganismGenome): void {
    const copy = cloneGenome(genome);
    copy.isCustom = true;
    const existingIdx = this.customGenomes.findIndex((g) => g.id === copy.id);
    if (existingIdx >= 0) {
      this.customGenomes[existingIdx] = copy;
    } else {
      this.customGenomes.push(copy);
    }
  }

  public deleteCustomGenome(id: string): void {
    this.customGenomes = this.customGenomes.filter((g) => g.id !== id);
  }

  public getCustomGenomes(): OrganismGenome[] {
    return this.customGenomes.map((g) => cloneGenome(g));
  }

  private allocOrgSlot(
    orgId: number,
    genome: OrganismGenome,
    rotAngle: number,
    parentOrgId = 0,
    launchedSpore = false,
    colonialKin = false
  ): number {
    for (let tries = 0; tries < MAX_ORGANISMS - 1; tries++) {
      const s = this.nextSlotCursor++;
      if (this.nextSlotCursor >= MAX_ORGANISMS) this.nextSlotCursor = 1;
      if (this.orgUsed[s] === 0) {
        const aCode = archCodeFromPhenotype(classifyGenomePhenotype(genome));
        let hasMouth = 0;
        let hasAnchor = 0;
        let hasMuscle = 0;
        let hasLink = 0;
        let hasToxin = 0;
        let hasVacuole = 0;
        let hasSynapse = 0;
        for (let i = 0; i < genome.nodes.length; i++) {
          const nr = genome.nodes[i].role;
          if (nr === ROLE_MOUTH && hasMouth < 255) hasMouth++;
          else if (nr === ROLE_ANCHOR) hasAnchor = 1;
          else if (nr === ROLE_MUSCLE) hasMuscle = 1;
          else if (nr === ROLE_LINK) hasLink = 1;
          else if (nr === ROLE_TOXIN) hasToxin = 1;
          else if (nr === ROLE_VACUOLE) hasVacuole = 1;
          else if (nr === ROLE_SYNAPSE) hasSynapse = 1;
        }
        this.orgUsed[s] = 1;
        this.orgIdBySlot[s] = orgId;
        this.orgParentId[s] = parentOrgId;
        this.orgArch[s] = aCode;
        this.orgRace[s] = genome.race;
        this.orgAiState[s] = AI_FORAGING;
        this.orgHeadingX[s] = Math.cos(rotAngle);
        this.orgHeadingY[s] = Math.sin(rotAngle);
        this.orgHeadingZ[s] = 0;
        this.orgDesireX[s] = 0;
        this.orgDesireY[s] = 0;
        this.orgDesireZ[s] = 0;
        this.orgThreatX[s] = 0;
        this.orgThreatY[s] = 0;
        this.orgThreatZ[s] = 0;
        this.orgPhase[s] = Math.random() * Math.PI * 2;
        this.orgAge[s] = 0;
        this.orgOffspring[s] = 0;
        this.orgThrustMul[s] = genome.traits.thrustMul;
        this.orgWaveMul[s] = genome.traits.waveFreqMul;
        this.orgBudThresh[s] = genome.traits.budThreshold;
        this.orgMetabMul[s] = genome.traits.metabolismMul;
        this.orgHasMouths[s] = hasMouth;
        this.orgHasAnchor[s] = hasAnchor;
        this.orgHasMuscles[s] = hasMuscle;
        this.orgHasLink[s] = hasLink;
        this.orgHasToxin[s] = hasToxin;
        this.orgHasVacuole[s] = hasVacuole;
        this.orgHasSynapse[s] = hasSynapse;
        const pCode = colonyPatternCode(genome.colonyPattern);
        this.orgColonyPattern[s] = hasLink && pCode === 0 ? 1 : pCode;
        this.orgColonyMaxSize[s] = hasLink ? clamp(genome.colonyMaxSize ?? 5, 2, 6) : 1;
        this.orgColonySize[s] = 1;
        this.orgColonyRoot[s] = s;
        this.orgSymbiontMask[s] = genome.symbiontMask ?? 0;
        this.orgViralResist[s] = clamp(genome.traits.viralResist ?? 0.15, 0.02, 0.85);
        this.orgOptTemp[s] = resolveGenomeOptTemp(genome);
        this.orgToxResist[s] = resolveGenomeToxResist(genome);
        this.orgInfectedStrain[s] = 0;
        this.orgInfectionLoad[s] = 0;
        this.orgInfectedTargetRace[s] = 0;
        this.orgInfectedKind[s] = 0;
        this.orgProphageStrain[s] = 0;
        this.orgProphageTargetRace[s] = 0;
        this.orgImmuneStrain[s] = 0;
        this.orgSpec[s] = specCodeFromGenome(genome.specialization);
        this.orgLineageId[s] = genome.lineageId;
        this.orgElongation[s] = computeGenomeElongation(genome.nodes);
        this.orgColonyBonds[s] = 0;
        this.orgGrowthScale[s] = 1.0;
        this.orgColonialKin[s] = colonialKin ? 1 : 0;
        this.orgLaunchedSpore[s] = launchedSpore ? 1 : 0;
        const brain = resolveGenomeBrain(genome);
        this.orgBrainFood[s] = brain.foodWeight;
        this.orgBrainPrey[s] = brain.preyWeight;
        this.orgBrainThreat[s] = brain.threatWeight;
        this.orgBrainTrail[s] = brain.trailWeight;
        this.orgBrainLight[s] = brain.lightWeight;
        this.orgBrainWall[s] = brain.wallWeight;
        this.orgGenomes[s] = cloneGenome(genome);
        if (s > this.highestOrgSlot) this.highestOrgSlot = s;
        return s;
      }
    }
    return 0;
  }

  private rebuildBiomeMatrices(): void {
    buildBiomeMatrices(
      this.matrixFlat,
      this.params.numTypes,
      this.speciesSlots,
      this.biomeMatrices
    );
  }

  public getBiomeMatrices(): readonly Float32Array[] {
    return this.biomeMatrices;
  }

  public getBiomeGrid(): BiomeFieldGrid {
    return this.biomeGrid;
  }

  public clearBonds(): void {
    this.activeBondCount = 0;
    this.buffers.organismId.fill(0, 0, this.activeCount);
    this.particleArchCode.fill(ARCH_NONE, 0, this.activeCount);
    this.particleOrgSlot.fill(0, 0, this.activeCount);
    this.coreConnected.fill(0, 0, this.activeCount);
    this.detachedTimer.fill(0, 0, this.activeCount);
    this.particleColonyBonds.fill(0, 0, this.activeCount);
    this.biteBurstCount = 0;
    this.orgUsed.fill(0);
    this.orgIdBySlot.fill(0);
    this.orgParentId.fill(0);
    this.orgAnchoredCount.fill(0);
    this.orgHasAnchor.fill(0);
    this.orgHasMuscles.fill(0);
    this.orgHasLink.fill(0);
    this.orgHasToxin.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgSymbiontMask.fill(0);
    this.orgViralResist.fill(0.15);
    this.orgInfectedStrain.fill(0);
    this.orgInfectionLoad.fill(0);
    this.orgInfectedTargetRace.fill(0);
    this.orgInfectedKind.fill(0);
    this.orgProphageStrain.fill(0);
    this.orgProphageTargetRace.fill(0);
    this.orgImmuneStrain.fill(0);
    this.orgSpec.fill(0);
    this.particleInfected.fill(0);
    this.activeVirionCount = 0;
    this.viralEmergenceTimer = 0;
    this.cachedInfectedCount = 0;
    this.endosymbiosisCount = 0;
    this.orgLineageId.fill(0);
    this.orgColonyBonds.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgGrowthScale.fill(1.0);
    this.orgColonialKin.fill(0);
    this.orgLaunchedSpore.fill(0);
    this.orgMateSlot.fill(0);
    this.orgGenomes.fill(null);
    this.raceCounts.fill(0);
    this.raceExtinctTimer.fill(0);
    this.allowedRefugeMask = (1 << RACE_COUNT) - 1;
    this.cachedOrganismCount = 0;
    this.cachedLineageCount = 0;
    this.coreConnectivityDirty = true;
    this.pendingLinkCount = 0;
    this.highestOrgSlot = 0;
    this.homeostasisTimer = 0;
    this.shedTimer = 0;
    this.lastFreeNutrientCount = 0;
    this.simTime = 0;
    this.cycleTime = 0;
    this.histHead = 0;
    this.histCount = 0;
    this.histTimer = 0;
    this.crossoverCount = 0;
    this.endGrab();
  }

  public pickOrganismAt(
    worldX: number,
    worldY: number,
    pickRadius: number,
    preferredZNorm = 0.5
  ): number {
    const n = this.activeCount;
    if (n <= 0 || pickRadius <= 0) return 0;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.params.boundaryMode === 'wrap';
    const r2Limit = pickRadius * pickRadius;
    const prefZ = clamp(preferredZNorm, 0, 1) * D;
    const { posX, posY, posZ, organismId } = this.buffers;

    let bestOrg = 0;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      const oid = organismId[i];
      if (oid <= 0) continue;
      let dx = posX[i] - worldX;
      let dy = posY[i] - worldY;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2Limit) {
        const score = Math.sqrt(d2) + Math.abs(posZ[i] - prefZ) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          bestOrg = oid;
        }
      }
    }
    return bestOrg;
  }

  public getInspectedOrganism(orgId: number): InspectedOrganism | null {
    if (orgId <= 0) return null;
    let slot = 0;
    for (let s = 1; s < MAX_ORGANISMS; s++) {
      if (this.orgUsed[s] !== 0 && this.orgIdBySlot[s] === orgId) {
        slot = s;
        break;
      }
    }
    if (slot === 0) return null;
    const genome = this.orgGenomes[slot];
    if (!genome) return null;

    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let sumE = 0;
    let count = 0;
    const { posX, posY, posZ, energy, organismId } = this.buffers;
    for (let i = 0; i < this.activeCount; i++) {
      if (organismId[i] === orgId) {
        sumX += posX[i];
        sumY += posY[i];
        sumZ += posZ[i];
        sumE += energy[i];
        count++;
      }
    }
    if (count === 0) return null;

    const cx = sumX / count;
    const cy = sumY / count;
    const cz = sumZ / count;
    const bCell = this.biomeGrid.sampleCellIndex(cx, cy, this.worldWidth, this.worldHeight);
    const biomeId = this.params.biomesEnabled ? this.biomeGrid.biomeId[bCell] : 0;
    const waterDepth = this.params.obstaclesEnabled
      ? this.terrainField.sampleDepth(cx, cy, this.worldWidth, this.worldHeight)
      : 0.5;
    const race = clamp(this.orgRace[slot], 0, RACE_COUNT - 1) as RaceId;

    return {
      id: orgId,
      name: genome.name,
      archetype: CODE_TO_ARCH[this.orgArch[slot]] ?? 'swimmer',
      race,
      raceName: getRaceName(race),
      lineageId: genome.lineageId,
      generation: genome.generation,
      mutationCount: genome.mutationCount,
      aiState: AI_NAMES[this.orgAiState[slot]] ?? 'foraging',
      biomeId,
      biomeName: this.params.biomesEnabled
        ? BIOMES[biomeId]?.name ?? 'Open Fluid'
        : 'Uniform Fluid',
      waterDepth,
      dotCount: count,
      avgEnergy: sumE / count,
      ageSeconds: this.orgAge[slot],
      offspring: this.orgOffspring[slot],
      centerX: cx,
      centerY: cy,
      centerZ: cz,
      anchored: this.orgAnchoredCount[slot] > 0,
      colonyBonds: this.orgColonyBonds[slot],
      colonySize: Math.max(1, this.orgColonySize[slot]),
      colonyPattern: colonyPatternFromCode(this.orgColonyPattern[slot]),
      colonyMaxSize: Math.max(1, this.orgColonyMaxSize[slot]),
      symbiontMask: this.orgSymbiontMask[slot],
      symbiontRoles: getSymbiontRoleNames(this.orgSymbiontMask[slot]),
      infected: this.orgInfectedStrain[slot] > 0,
      infectionProgress: clamp(this.orgInfectionLoad[slot], 0, 1),
      immune: this.orgImmuneStrain[slot] > 0,
      prophage: this.orgProphageStrain[slot] > 0,
      specialization: specNameFromCode(this.orgSpec[slot]),
      optTemp: this.orgOptTemp[slot],
      toxResist: this.orgToxResist[slot],
      brain: resolveGenomeBrain(genome),
      genome: cloneGenome(genome),
    };
  }

  public beginGrab(
    worldX: number,
    worldY: number,
    grabRadius: number,
    preferredZNorm = 0.5
  ): { count: number; grabZ: number; grabZNorm: number } {
    this.endGrab();
    const n = this.activeCount;
    if (n <= 0 || grabRadius <= 0) {
      return { count: 0, grabZ: 0, grabZNorm: preferredZNorm };
    }

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.params.boundaryMode === 'wrap';
    const r2Limit = grabRadius * grabRadius;
    const prefZ = clamp(preferredZNorm, 0, 1) * D;
    const { posX, posY, posZ, organismId } = this.buffers;

    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      let dx = posX[i] - worldX;
      let dy = posY[i] - worldY;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2Limit) {
        const score = Math.sqrt(d2) + Math.abs(posZ[i] - prefZ) * 0.35;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }

    if (bestIdx < 0) {
      return { count: 0, grabZ: 0, grabZNorm: preferredZNorm };
    }

    const grabZ = posZ[bestIdx];
    const zHalfThick = Math.max(45, Math.min(D * 0.30, grabRadius * 0.65));

    this.grabOrgSet.clear();
    let count = 0;
    for (let i = 0; i < n; i++) {
      const dz = posZ[i] - grabZ;
      if (Math.abs(dz) > zHalfThick) continue;
      let dx = posX[i] - worldX;
      let dy = posY[i] - worldY;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      if (dx * dx + dy * dy <= r2Limit) {
        this.isGrabbedMask[i] = 1;
        this.grabbedIndices[count] = i;
        this.grabOffsetX[count] = dx;
        this.grabOffsetY[count] = dy;
        this.grabOffsetZ[count] = dz;
        count++;
        const oid = organismId[i];
        if (oid > 0) this.grabOrgSet.add(oid);
      }
    }

    if (this.grabOrgSet.size > 0) {
      for (let i = 0; i < n; i++) {
        if (this.isGrabbedMask[i] !== 0) continue;
        const oid = organismId[i];
        if (oid > 0 && this.grabOrgSet.has(oid)) {
          let dx = posX[i] - worldX;
          let dy = posY[i] - worldY;
          if (isWrap) {
            if (dx > halfW) dx -= W;
            else if (dx < -halfW) dx += W;
            if (dy > halfH) dy -= H;
            else if (dy < -halfH) dy += H;
          }
          this.isGrabbedMask[i] = 1;
          this.grabbedIndices[count] = i;
          this.grabOffsetX[count] = dx;
          this.grabOffsetY[count] = dy;
          this.grabOffsetZ[count] = posZ[i] - grabZ;
          count++;
        }
      }
    }

    this.grabActive = count > 0;
    this.grabCount = count;
    this.grabTargetX = worldX;
    this.grabTargetY = worldY;
    this.grabZ = grabZ;

    return {
      count,
      grabZ,
      grabZNorm: D > 0 ? clamp(grabZ / D, 0, 1) : 0.5,
    };
  }

  public moveGrab(worldX: number, worldY: number): void {
    if (!this.grabActive || this.grabCount <= 0) return;
    this.grabTargetX = worldX;
    this.grabTargetY = worldY;

    if (this.params.paused) {
      const W = this.worldWidth;
      const H = this.worldHeight;
      const maxX = this.maxFloat32X;
      const maxY = this.maxFloat32Y;
      const maxZ = this.maxFloat32Z;
      const isWrap = this.params.boundaryMode === 'wrap';
      const { posX, posY, posZ } = this.buffers;

      for (let k = 0; k < this.grabCount; k++) {
        const idx = this.grabbedIndices[k];
        if (idx < 0 || idx >= this.activeCount) continue;
        let tx = this.grabTargetX + this.grabOffsetX[k];
        let ty = this.grabTargetY + this.grabOffsetY[k];
        const tz = clamp(this.grabZ + this.grabOffsetZ[k], 0, maxZ);
        if (isWrap) {
          tx = wrapCoord(tx, W);
          ty = wrapCoord(ty, H);
          if (tx >= W) tx = 0;
          if (ty >= H) ty = 0;
        } else {
          tx = clamp(tx, 0, maxX);
          ty = clamp(ty, 0, maxY);
        }
        posX[idx] = tx;
        posY[idx] = ty;
        posZ[idx] = tz;
      }
    }
  }

  public endGrab(): void {
    if (!this.grabActive && this.grabCount === 0) return;
    for (let k = 0; k < this.grabCount; k++) {
      const idx = this.grabbedIndices[k];
      if (idx >= 0 && idx < MAX_PARTICLES) {
        this.isGrabbedMask[idx] = 0;
      }
    }
    this.grabActive = false;
    this.grabCount = 0;
  }

  public getGrabMask(): Uint8Array {
    return this.isGrabbedMask;
  }

  public getFlashTimers(): Float32Array {
    return this.particleFlash;
  }

  public getBiteBursts(): { data: Float32Array; count: number } {
    return { data: this.biteBursts, count: this.biteBurstCount };
  }

  private emitBiteBurst(x: number, y: number, z: number, duration: number, kind: number): void {
    const bursts = this.biteBursts;
    const count = this.biteBurstCount;
    const W = this.sW || this.worldWidth;
    const H = this.sH || this.worldHeight;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.sIsWrap;

    // Dedupe nearby recent bursts of same kind so multi-dot contact doesn't spam stacked rings
    let oldestIdx = 0;
    let oldestRatio = -1;
    for (let k = 0; k < count; k++) {
      const base = k * BITE_BURST_FLOATS;
      const age = bursts[base + 3];
      const dur = bursts[base + 4];
      const ratio = dur > 0 ? age / dur : 1;
      if (ratio > oldestRatio) {
        oldestRatio = ratio;
        oldestIdx = k;
      }
      if (age < 0.12 && bursts[base + 5] === kind) {
        let dx = bursts[base] - x;
        let dy = bursts[base + 1] - y;
        if (isWrap) {
          if (dx > halfW) dx -= W;
          else if (dx < -halfW) dx += W;
          if (dy > halfH) dy -= H;
          else if (dy < -halfH) dy += H;
        }
        if (dx * dx + dy * dy < 1156) return;
      }
    }

    let writeSlot: number;
    if (count >= MAX_BITE_BURSTS) {
      writeSlot = oldestIdx;
    } else {
      writeSlot = count;
      this.biteBurstCount = count + 1;
    }
    const base = writeSlot * BITE_BURST_FLOATS;
    bursts[base] = x;
    bursts[base + 1] = y;
    bursts[base + 2] = z;
    bursts[base + 3] = 0;
    bursts[base + 4] = duration;
    bursts[base + 5] = kind;
  }

  public isGrabbing(): boolean {
    return this.grabActive && this.grabCount > 0;
  }

  private findTypeForSlot(slot: number): number {
    const clampedSlot =
      slot === ROLE_ANCHOR || slot === ROLE_LINK ? ROLE_MEMBRANE : slot > 7 ? 7 : slot;
    for (let t = 0; t < this.params.numTypes; t++) {
      if (this.speciesSlots[t] === clampedSlot) return t;
    }
    return -1;
  }

  private addBondInternal(a: number, b: number, restLen: number, stiffness: number): boolean {
    if (this.activeBondCount >= MAX_BONDS) return false;
    const bi = this.activeBondCount++;
    this.bondA[bi] = a;
    this.bondB[bi] = b;
    this.bondRestLen[bi] = Math.max(4, restLen);
    this.bondStiffness[bi] = stiffness;
    return true;
  }

  public spawnGenome(
    genome: OrganismGenome,
    centerX: number,
    centerY: number,
    centerZ?: number,
    launchVelX = 0,
    launchVelY = 0,
    launchVelZ = 0,
    headingAngle?: number,
    parentOrgId = 0,
    launchedSpore = false,
    colonialKin = false
  ): number {
    const nodeCount = genome.nodes.length;
    const edgeCount = genome.edges.length;
    if (
      nodeCount === 0 ||
      this.activeCount + nodeCount > MAX_PARTICLES ||
      this.activeBondCount + edgeCount > MAX_BONDS
    ) {
      return 0;
    }

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const isWrap = this.params.boundaryMode === 'wrap';

    let cx = isWrap ? wrapCoord(centerX, W) : clamp(centerX, 30, Math.max(30, maxX - 30));
    let cy = isWrap ? wrapCoord(centerY, H) : clamp(centerY, 30, Math.max(30, maxY - 30));
    if (this.params.obstaclesEnabled) {
      const hasAnchor = genome.nodes.some((nd) => nd.role === ROLE_ANCHOR);
      const minMargin = hasAnchor ? 16 : 55;
      this.terrainField.findOpenSpot(cx, cy, minMargin, W, H, this.openSpotScratch);
      cx = this.openSpotScratch[0];
      cy = this.openSpotScratch[1];
    }
    const cz =
      centerZ !== undefined
        ? clamp(centerZ, 0.14 * D, Math.max(0.14 * D, 0.86 * D))
        : (0.20 + Math.random() * 0.60) * D;

    const orgId = this.nextOrganismId++;
    const rot = headingAngle !== undefined ? headingAngle : Math.random() * Math.PI * 2;
    const orgSlot = this.allocOrgSlot(orgId, genome, rot, parentOrgId, launchedSpore, colonialKin);
    const aCode = archCodeFromPhenotype(classifyGenomePhenotype(genome));
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const baseIdx = this.activeCount;

    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;

    for (let i = 0; i < nodeCount; i++) {
      const node = genome.nodes[i];
      const idx = this.activeCount++;
      const rx = node.dx * cosR - node.dy * sinR;
      const ry = node.dx * sinR + node.dy * cosR;
      let x = cx + rx;
      let y = cy + ry;
      let z = cz + node.dz;
      if (isWrap) {
        x = wrapCoord(x, W);
        y = wrapCoord(y, H);
        if (x >= W) x = 0;
        if (y >= H) y = 0;
      } else {
        x = clamp(x, 0, maxX);
        y = clamp(y, 0, maxY);
      }
      if (this.params.obstaclesEnabled) {
        this.terrainField.sampleInto(x, y, W, H, this.terrainScratch);
        if (this.terrainScratch[0] < 8) {
          const push = 8 - this.terrainScratch[0];
          x = clamp(x + this.terrainScratch[1] * push, 0, maxX);
          y = clamp(y + this.terrainScratch[2] * push, 0, maxY);
        }
      }
      z = clamp(z, 0.05 * D, Math.min(maxZ, 0.95 * D));

      const nodeRole = clamp(node.role, 0, ROLE_COUNT - 1);
      const mappedType = this.findTypeForSlot(nodeRole);
      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = z;
      velX[idx] = launchVelX;
      velY[idx] = launchVelY;
      velZ[idx] = launchVelZ;
      type[idx] = mappedType >= 0 ? mappedType : nodeRole % this.params.numTypes;
      role[idx] = nodeRole;
      race[idx] = genome.race;
      seed[idx] = Math.random();
      energy[idx] = 0.85;
      organismId[idx] = orgId;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = aCode;
      this.particleOrgSlot[idx] = orgSlot;
      this.coreConnected[idx] = 1;
      this.detachedTimer[idx] = 0;
      this.particleFlash[idx] = 0;
      this.particleColonyBonds[idx] = 0;
      this.particleAnchored[idx] = 0;
      this.reproCooldown[idx] = 6.0 + Math.random() * 6.0;
    }

    const baseStiff = clamp(genome.traits.stiffnessBase, 220, 750);
    for (let e = 0; e < edgeCount; e++) {
      const [na, nb, stiffMul] = genome.edges[e];
      if (na < 0 || nb < 0 || na >= nodeCount || nb >= nodeCount || na === nb) continue;
      const aNode = genome.nodes[na];
      const bNode = genome.nodes[nb];
      const ddx = bNode.dx - aNode.dx;
      const ddy = bNode.dy - aNode.dy;
      const ddz = bNode.dz - aNode.dz;
      const restLen = clamp(Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz), 16, 66);
      this.addBondInternal(baseIdx + na, baseIdx + nb, restLen, baseStiff * stiffMul);
    }

    this.params.totalParticles = this.activeCount;
    this.cachedOrganismCount++;
    this.raceCounts[genome.race]++;
    this.coreConnectivityDirty = true;
    return orgId;
  }

  public spawnOrganism(
    archetypeId: OrganismArchetypeId,
    centerX: number,
    centerY: number,
    centerZ?: number,
    cloudCount = 32
  ): number {
    if (archetypeId === 'nutrient-cloud') {
      const W = this.worldWidth;
      const H = this.worldHeight;
      const D = this.worldDepth;
      const maxX = this.maxFloat32X;
      const maxY = this.maxFloat32Y;
      const maxZ = this.maxFloat32Z;
      const isWrap = this.params.boundaryMode === 'wrap';

      const cx = isWrap ? wrapCoord(centerX, W) : clamp(centerX, 30, Math.max(30, maxX - 30));
      const cy = isWrap ? wrapCoord(centerY, H) : clamp(centerY, 30, Math.max(30, maxY - 30));
      const cz =
        centerZ !== undefined
          ? clamp(centerZ, 0.14 * D, Math.max(0.14 * D, 0.86 * D))
          : (0.20 + Math.random() * 0.60) * D;

      const {
        posX,
        posY,
        posZ,
        velX,
        velY,
        velZ,
        type,
        role,
        race,
        seed,
        energy,
        organismId,
        neighborCount,
      } = this.buffers;
      const nutType = this.findTypeForSlot(ROLE_NUTRIENT);
      const fallbackType = nutType >= 0 ? nutType : 0;
      const toSpawn = Math.max(0, Math.min(cloudCount, MAX_PARTICLES - this.activeCount));

      for (let k = 0; k < toSpawn; k++) {
        const idx = this.activeCount++;
        const rad = 18 + Math.random() * 92;
        const ang = Math.random() * Math.PI * 2;
        const zOff = gaussianJitter() * 0.18 * D;
        let x = cx + Math.cos(ang) * rad * Math.abs(gaussianJitter() * 1.15);
        let y = cy + Math.sin(ang) * rad * Math.abs(gaussianJitter() * 1.15);
        let z = cz + zOff;
        if (isWrap) {
          x = wrapCoord(x, W);
          y = wrapCoord(y, H);
          if (x >= W) x = 0;
          if (y >= H) y = 0;
        } else {
          x = clamp(x, 0, maxX);
          y = clamp(y, 0, maxY);
        }
        if (this.params.obstaclesEnabled) {
          this.terrainField.findOpenSpot(x, y, 16, W, H, this.openSpotScratch);
          x = this.openSpotScratch[0];
          y = this.openSpotScratch[1];
        }
        z = clamp(z, 0.04 * D, Math.min(maxZ, 0.96 * D));

        posX[idx] = x;
        posY[idx] = y;
        posZ[idx] = z;
        velX[idx] = (Math.random() - 0.5) * 18;
        velY[idx] = (Math.random() - 0.5) * 18;
        velZ[idx] = 0;
        type[idx] = fallbackType;
        role[idx] = ROLE_NUTRIENT;
        race[idx] = 0;
        seed[idx] = Math.random();
        energy[idx] = 0.65;
        organismId[idx] = 0;
        neighborCount[idx] = 0;
        this.particleArchCode[idx] = ARCH_NONE;
        this.particleOrgSlot[idx] = 0;
        this.detachedTimer[idx] = 0;
        this.particleFlash[idx] = 0;
        this.reproCooldown[idx] = 0;
      }
      this.params.totalParticles = this.activeCount;
      return 0;
    }

    const starter = getStarterGenomeByArchetype(archetypeId);
    return this.spawnGenome(starter, centerX, centerY, centerZ);
  }

  private spawnClusteredRecipe(recipe: SpawnRecipe): void {
    this.endGrab();
    this.activeCount = 0;
    this.activeBondCount = 0;
    this.orgUsed.fill(0);
    this.orgIdBySlot.fill(0);
    this.orgParentId.fill(0);
    this.orgAnchoredCount.fill(0);
    this.orgHasAnchor.fill(0);
    this.orgHasMuscles.fill(0);
    this.orgHasLink.fill(0);
    this.orgHasToxin.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgSymbiontMask.fill(0);
    this.orgViralResist.fill(0.15);
    this.orgInfectedStrain.fill(0);
    this.orgInfectionLoad.fill(0);
    this.orgInfectedTargetRace.fill(0);
    this.orgInfectedKind.fill(0);
    this.orgProphageStrain.fill(0);
    this.orgProphageTargetRace.fill(0);
    this.orgImmuneStrain.fill(0);
    this.orgSpec.fill(0);
    this.particleInfected.fill(0);
    this.activeVirionCount = 0;
    this.viralEmergenceTimer = 0;
    this.cachedInfectedCount = 0;
    this.endosymbiosisCount = 0;
    this.orgLineageId.fill(0);
    this.orgColonyBonds.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgGrowthScale.fill(1.0);
    this.orgColonialKin.fill(0);
    this.orgLaunchedSpore.fill(0);
    this.orgLunge.fill(0);
    this.orgSightX.fill(0);
    this.orgSightY.fill(0);
    this.orgSightZ.fill(0);
    this.orgEvadeX.fill(0);
    this.orgEvadeY.fill(0);
    this.sightTimer = 0;
    this.orgMateSlot.fill(0);
    this.orgGenomes.fill(null);
    this.coreConnected.fill(0);
    this.detachedTimer.fill(0);
    this.particleFlash.fill(0);
    this.biteBurstCount = 0;
    this.particleColonyBonds.fill(0);
    this.coreConnectivityDirty = true;
    this.pendingLinkCount = 0;
    this.raceCounts.fill(0);
    this.raceExtinctTimer.fill(0);
    this.cachedOrganismCount = 0;
    this.cachedLineageCount = 0;
    this.highestOrgSlot = 0;
    this.homeostasisTimer = 0;
    this.shedTimer = 0;
    this.lastFreeNutrientCount = 0;
    this.simTime = 0;
    this.cycleTime = 0;
    this.histHead = 0;
    this.histCount = 0;
    this.histTimer = 0;
    this.crossoverCount = 0;
    this.nextOrganismId = 1;
    this.nextSlotCursor = 1;

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;

    const cols = Math.max(3, Math.min(5, Math.round(W / 1400)));
    const rows = Math.max(2, Math.min(4, Math.round(H / 1200)));
    const hubs: Array<{ x: number; y: number }> = [];
    const cellW = (W * 0.84) / cols;
    const cellH = (H * 0.84) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        hubs.push({
          x: W * 0.08 + (c + 0.15 + Math.random() * 0.70) * cellW,
          y: H * 0.08 + (r + 0.15 + Math.random() * 0.70) * cellH,
        });
      }
    }

    const pickHubPos = (spread: number): { x: number; y: number; z: number } => {
      const hub = hubs[Math.floor(Math.random() * hubs.length)];
      return {
        x: hub.x + gaussianJitter() * spread,
        y: hub.y + gaussianJitter() * spread,
        z: (0.20 + Math.random() * 0.60) * D,
      };
    };

    const anchorHints = getAnchorHintsForMap(this.activeMapId);
    const PLANT_ANCHOR_HINTS = anchorHints.plant;
    const FUNGI_ANCHOR_HINTS = anchorHints.fungi;
    const pickBiomePos = (targetBiome: number, spread: number) => {
      const zones = getBiomeZonesForMap(this.activeMapId);
      const matches = zones.filter((z) => z.biomeId === targetBiome);
      if (matches.length === 0) return pickHubPos(spread);
      const z = matches[Math.floor(Math.random() * matches.length)];
      return {
        x: z.nx * W + gaussianJitter() * (z.radius * W * 0.52),
        y: z.ny * H + gaussianJitter() * (z.radius * H * 0.52),
        z: (0.20 + Math.random() * 0.60) * D,
      };
    };

    // Spawn Rooted Kelp directly on sunlit rock/cave rims & half of Fungi on dark cave walls
    const kelpGenome = STARTER_GENOMES.find((g) => g.id === 'rooted-kelp') ?? STARTER_GENOMES[0];
    const spotScratch = new Float32Array(3);
    for (let i = 0; i < recipe.kelp; i++) {
      if (this.params.obstaclesEnabled) {
        const hint = PLANT_ANCHOR_HINTS[i % PLANT_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.08,
          hint[1] + (Math.random() - 0.5) * 0.08,
          W,
          H,
          spotScratch
        );
        const z = (0.20 + Math.random() * 0.60) * D;
        const heading = spotScratch[2];
        const cx = spotScratch[0] + Math.cos(heading) * 32;
        const cy = spotScratch[1] + Math.sin(heading) * 32;
        this.spawnGenome(kelpGenome, cx, cy, z, 0, 0, 0, heading);
      } else {
        const p = pickBiomePos(BIOME_SHALLOWS, 280);
        this.spawnGenome(kelpGenome, p.x, p.y, p.z);
      }
    }

    // Spawn Coral Polyps in adjacent interlocking pairs along rock/cave rims
    const coralGenome = STARTER_GENOMES.find((g) => g.id === 'coral-polyp') ?? STARTER_GENOMES[0];
    const coralPairs = Math.ceil(recipe.corals / 2);
    let spawnedCorals = 0;
    for (let i = 0; i < coralPairs && spawnedCorals < recipe.corals; i++) {
      if (this.params.obstaclesEnabled) {
        const hint = PLANT_ANCHOR_HINTS[(i * 2 + 1) % PLANT_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.08,
          hint[1] + (Math.random() - 0.5) * 0.08,
          W,
          H,
          spotScratch
        );
        const z = (0.20 + Math.random() * 0.60) * D;
        const heading = spotScratch[2];
        const cx = spotScratch[0] + Math.cos(heading) * 32;
        const cy = spotScratch[1] + Math.sin(heading) * 32;
        this.spawnGenome(coralGenome, cx, cy, z, 0, 0, 0, heading);
        spawnedCorals++;
        if (spawnedCorals < recipe.corals) {
          const tx = -Math.sin(heading);
          const ty = Math.cos(heading);
          this.spawnGenome(coralGenome, cx + tx * 72, cy + ty * 72, z, 0, 0, 0, heading, 0, false, true);
          spawnedCorals++;
        }
      } else {
        const p = pickBiomePos(BIOME_SHALLOWS, 260);
        this.spawnGenome(coralGenome, p.x, p.y, p.z);
        spawnedCorals++;
        if (spawnedCorals < recipe.corals) {
          this.spawnGenome(coralGenome, p.x + 72, p.y, p.z, 0, 0, 0, 0, 0, false, true);
          spawnedCorals++;
        }
      }
    }

    // Spawn Plants preferentially near Sunlit Shallows, Archaea near Thermal Vents
    for (let i = 0; i < recipe.producers; i++) {
      const p = i % 3 === 0 ? pickHubPos(260) : pickBiomePos(BIOME_SHALLOWS, 280);
      this.spawnGenome(STARTER_GENOMES[0], p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.archons; i++) {
      const p = i % 3 === 0 ? pickHubPos(260) : pickBiomePos(BIOME_VENT, 260);
      this.spawnGenome(STARTER_GENOMES[1], p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.fungi; i++) {
      if (this.params.obstaclesEnabled && i % 2 === 0) {
        const hint = FUNGI_ANCHOR_HINTS[(i >> 1) % FUNGI_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.07,
          hint[1] + (Math.random() - 0.5) * 0.07,
          W,
          H,
          spotScratch
        );
        const z = (0.20 + Math.random() * 0.60) * D;
        const heading = spotScratch[2];
        this.spawnGenome(
          STARTER_GENOMES[2],
          spotScratch[0] + Math.cos(heading) * 24,
          spotScratch[1] + Math.sin(heading) * 24,
          z,
          0,
          0,
          0,
          heading
        );
      } else {
        const p = pickHubPos(300);
        this.spawnGenome(STARTER_GENOMES[2], p.x, p.y, p.z);
      }
    }
    for (let i = 0; i < recipe.reefs; i++) {
      const p = pickHubPos(230);
      this.spawnGenome(REEF_GENOME, p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.worms; i++) {
      const p = pickHubPos(280);
      this.spawnGenome(STARTER_GENOMES[5], p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.swimmers; i++) {
      const p = pickHubPos(300);
      this.spawnGenome(STARTER_GENOMES[3], p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.predators; i++) {
      const p = i % 2 === 0 ? pickBiomePos(BIOME_TRENCH, 290) : pickHubPos(330);
      this.spawnGenome(STARTER_GENOMES[4], p.x, p.y, p.z);
    }
    const ciliateCount = recipe.ciliates ?? 0;
    for (let i = 0; i < ciliateCount; i++) {
      const p = pickHubPos(300);
      this.spawnGenome(STARTER_GENOMES[8], p.x, p.y, p.z);
    }
    const filamentCount = recipe.filaments ?? 0;
    for (let i = 0; i < filamentCount; i++) {
      const p = pickBiomePos(BIOME_SHALLOWS, 280);
      this.spawnGenome(STARTER_GENOMES[9], p.x, p.y, clamp(0.68 * D + (Math.random() - 0.5) * 0.14 * D, 0.2 * D, 0.9 * D));
    }
    const slimeCount = recipe.slimeMolds ?? 0;
    for (let i = 0; i < slimeCount; i++) {
      const p = pickBiomePos(BIOME_TRENCH, 280);
      this.spawnGenome(STARTER_GENOMES[10], p.x, p.y, p.z);
    }
    const parasiteCount = recipe.parasites ?? 0;
    for (let i = 0; i < parasiteCount; i++) {
      const p = pickHubPos(310);
      this.spawnGenome(STARTER_GENOMES[11], p.x, p.y, p.z);
    }
    const diatomCount = recipe.diatoms ?? 0;
    for (let i = 0; i < diatomCount; i++) {
      const p = pickBiomePos(BIOME_SHALLOWS, 280);
      this.spawnGenome(STARTER_GENOMES[12], p.x, p.y, p.z);
    }
    const acidCount = recipe.acidophiles ?? 0;
    for (let i = 0; i < acidCount; i++) {
      const p = i % 2 === 0 ? pickBiomePos(BIOME_VENT, 270) : pickBiomePos(BIOME_TRENCH, 290);
      this.spawnGenome(STARTER_GENOMES[13], p.x, p.y, p.z);
    }
    const methanoCount = recipe.methanogens ?? 0;
    for (let i = 0; i < methanoCount; i++) {
      const p = pickBiomePos(BIOME_TRENCH, 280);
      this.spawnGenome(STARTER_GENOMES[14], p.x, p.y, clamp(0.24 * D + Math.random() * 0.22 * D, 0.12 * D, 0.6 * D));
    }
    const cryoCount = recipe.cryos ?? 0;
    for (let i = 0; i < cryoCount; i++) {
      const p = pickHubPos(340);
      this.spawnGenome(STARTER_GENOMES[15], p.x, p.y, p.z);
    }
    const lichenCount = recipe.caveLichens ?? 0;
    for (let i = 0; i < lichenCount; i++) {
      if (this.params.obstaclesEnabled) {
        const hint = FUNGI_ANCHOR_HINTS[i % FUNGI_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.06,
          hint[1] + (Math.random() - 0.5) * 0.06,
          W,
          H,
          spotScratch
        );
        const heading = spotScratch[2];
        this.spawnGenome(
          STARTER_GENOMES[16],
          spotScratch[0] + Math.cos(heading) * 26,
          spotScratch[1] + Math.sin(heading) * 26,
          (0.20 + Math.random() * 0.60) * D,
          0, 0, 0, heading
        );
      } else {
        const p = pickHubPos(300);
        this.spawnGenome(STARTER_GENOMES[16], p.x, p.y, p.z);
      }
    }
    const snareCount = recipe.snareFungi ?? 0;
    for (let i = 0; i < snareCount; i++) {
      const p = pickBiomePos(BIOME_TRENCH, 300);
      this.spawnGenome(STARTER_GENOMES[17], p.x, p.y, p.z);
    }
    const yeastCount = recipe.yeasts ?? 0;
    for (let i = 0; i < yeastCount; i++) {
      const p = pickHubPos(300);
      this.spawnGenome(STARTER_GENOMES[18], p.x, p.y, p.z);
    }
    const bacillusCount = recipe.bacilli ?? 0;
    for (let i = 0; i < bacillusCount; i++) {
      const p = pickHubPos(310);
      this.spawnGenome(STARTER_GENOMES[19], p.x, p.y, p.z);
    }
    const volvoxCount = recipe.volvox ?? 0;
    for (let i = 0; i < volvoxCount; i++) {
      const p = pickBiomePos(BIOME_SHALLOWS, 280);
      this.spawnGenome(STARTER_GENOMES[20], p.x, p.y, p.z);
    }
    const hydraCount = recipe.hydras ?? 0;
    for (let i = 0; i < hydraCount; i++) {
      if (this.params.obstaclesEnabled) {
        const hint = PLANT_ANCHOR_HINTS[i % PLANT_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.06,
          hint[1] + (Math.random() - 0.5) * 0.06,
          W,
          H,
          spotScratch
        );
        const heading = spotScratch[2];
        this.spawnGenome(
          STARTER_GENOMES[21],
          spotScratch[0] + Math.cos(heading) * 28,
          spotScratch[1] + Math.sin(heading) * 28,
          (0.20 + Math.random() * 0.60) * D,
          0, 0, 0, heading
        );
      } else {
        const p = pickHubPos(300);
        this.spawnGenome(STARTER_GENOMES[21], p.x, p.y, p.z);
      }
    }
    const mossCount = recipe.mosses ?? 0;
    for (let i = 0; i < mossCount; i++) {
      if (this.params.obstaclesEnabled) {
        const hint = PLANT_ANCHOR_HINTS[(i + 2) % PLANT_ANCHOR_HINTS.length];
        this.terrainField.findSurfaceAnchorSpot(
          hint[0] + (Math.random() - 0.5) * 0.06,
          hint[1] + (Math.random() - 0.5) * 0.06,
          W,
          H,
          spotScratch
        );
        const heading = spotScratch[2];
        this.spawnGenome(
          STARTER_GENOMES[22],
          spotScratch[0] + Math.cos(heading) * 24,
          spotScratch[1] + Math.sin(heading) * 24,
          (0.20 + Math.random() * 0.60) * D,
          0, 0, 0, heading
        );
      } else {
        const p = pickBiomePos(BIOME_SHALLOWS, 280);
        this.spawnGenome(STARTER_GENOMES[22], p.x, p.y, p.z);
      }
    }
    for (let i = 0; i < recipe.nutrientClouds; i++) {
      const p = pickHubPos(320);
      this.spawnOrganism('nutrient-cloud', p.x, p.y, p.z, recipe.particlesPerCloud);
    }

    const nutType = this.findTypeForSlot(ROLE_NUTRIENT);
    const fallbackType = nutType >= 0 ? nutType : 0;
    const isWrap = this.params.boundaryMode === 'wrap';
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    const rogueCount = Math.max(0, Math.min(recipe.ambientRogues, MAX_PARTICLES - this.activeCount));
    for (let k = 0; k < rogueCount; k++) {
      const idx = this.activeCount++;
      let x = Math.random() * W;
      let y = Math.random() * H;
      if (isWrap) {
        if (x >= W) x = 0;
        if (y >= H) y = 0;
      } else {
        x = clamp(x, 0, maxX);
        y = clamp(y, 0, maxY);
      }
      if (this.params.obstaclesEnabled) {
        this.terrainField.findOpenSpot(x, y, 16, W, H, this.openSpotScratch);
        x = this.openSpotScratch[0];
        y = this.openSpotScratch[1];
      }
      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = clamp((0.06 + Math.random() * 0.88) * D, 0, maxZ);
      velX[idx] = (Math.random() - 0.5) * 20;
      velY[idx] = (Math.random() - 0.5) * 20;
      velZ[idx] = 0;
      type[idx] = fallbackType;
      role[idx] = ROLE_NUTRIENT;
      race[idx] = 0;
      seed[idx] = Math.random();
      energy[idx] = 0.65;
      organismId[idx] = 0;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = ARCH_NONE;
      this.particleOrgSlot[idx] = 0;
      this.detachedTimer[idx] = 0;
      this.particleFlash[idx] = 0;
      this.reproCooldown[idx] = 0;
    }
    this.params.totalParticles = this.activeCount;
    this.recountOrganisms();
    this.recordHistorySample();
  }

  private spawnClusteredParticles(count: number): void {
    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const isWrap = this.params.boundaryMode === 'wrap';
    const numTypes = this.params.numTypes;

    const numClusters = Math.max(6, Math.min(20, Math.round(count / 170)));
    const centers: Array<{ x: number; y: number; z: number }> = [];
    for (let c = 0; c < numClusters; c++) {
      centers.push({
        x: (0.12 + Math.random() * 0.76) * W,
        y: (0.12 + Math.random() * 0.76) * H,
        z: (0.20 + Math.random() * 0.60) * D,
      });
    }

    const clusterRadius = Math.max(110, Math.min(240, this.params.rMax * 1.8));
    for (let i = 0; i < count; i++) {
      const hub = centers[i % numClusters];
      let x = hub.x + gaussianJitter() * clusterRadius;
      let y = hub.y + gaussianJitter() * clusterRadius;
      let z = hub.z + gaussianJitter() * 0.24 * D;
      if (isWrap) {
        x = wrapCoord(x, W);
        y = wrapCoord(y, H);
        if (x >= W) x = 0;
        if (y >= H) y = 0;
      } else {
        x = clamp(x, 0, maxX);
        y = clamp(y, 0, maxY);
      }
      if (this.params.obstaclesEnabled) {
        this.terrainField.findOpenSpot(x, y, 16, W, H, this.openSpotScratch);
        x = this.openSpotScratch[0];
        y = this.openSpotScratch[1];
      }
      z = clamp(z, 0.04 * D, Math.min(maxZ, 0.96 * D));

      const t = i % numTypes;
      posX[i] = x;
      posY[i] = y;
      posZ[i] = z;
      velX[i] = 0;
      velY[i] = 0;
      velZ[i] = 0;
      type[i] = t;
      role[i] = this.speciesSlots[t];
      race[i] = 0;
      seed[i] = Math.random();
      energy[i] = 0.70;
      organismId[i] = 0;
      neighborCount[i] = 0;
      this.particleArchCode[i] = ARCH_NONE;
      this.particleOrgSlot[i] = 0;
      this.reproCooldown[i] = 0;
    }
  }

  public step(dt: number): void {
    if (this.params.paused) return;

    const baseDt = Math.min(Math.max(dt, 0), 0.033);
    if (baseDt <= 0 || this.activeCount <= 0) return;

    const speed = clamp(this.params.simSpeed, 0.25, 8.0);
    if (Math.abs(speed - 1.0) < 1e-4) {
      this.stepSingle(baseDt);
      return;
    }

    const totalDt = baseDt * speed;
    const substeps = Math.min(8, Math.max(1, Math.ceil(totalDt / 0.028)));
    const subDt = Math.min(0.033, totalDt / substeps);
    const tStart = typeof performance !== 'undefined' ? performance.now() : 0;
    for (let s = 0; s < substeps; s++) {
      this.stepSingle(subDt);
    }
    if (typeof performance !== 'undefined') {
      this.lastStepMs = performance.now() - tStart;
    }
  }

  private stepSingle(clampedDt: number): void {
    const n = this.activeCount;
    if (clampedDt <= 0 || n <= 0) return;

    const tStart = typeof performance !== 'undefined' ? performance.now() : 0;
    this.simTime += clampedDt;

    const beta = clamp(this.params.beta, 0.15, 0.45);
    const rMax = Math.max(1e-3, this.params.rMax);
    const rMax2 = rMax * rMax;
    const invRMax = 1 / rMax;
    const invBeta = 1 / beta;
    const invOneMinusBeta = 1 / (1 - beta);
    const onePlusBeta = 1 + beta;
    const baseForceScale = this.params.forceStrength;

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const invW = 1 / Math.max(1, W);
    const invH = 1 / Math.max(1, H);
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.params.boundaryMode === 'wrap';
    const bioEnabled = this.params.bioEnabled;
    const biomesEnabled = this.params.biomesEnabled;
    const obstaclesEnabled = this.params.obstaclesEnabled;
    const currentStrength = this.params.currentStrength;
    const useSeasons = bioEnabled && this.params.seasonsEnabled;
    if (useSeasons) {
      this.cycleTime += clampedDt;
    }
    let temp = this.params.temperature;
    let lightExp = this.params.lightExposure;
    let nutRich = this.params.nutrientRichness;
    if (useSeasons) {
      const dayPhase = ((this.cycleTime / DAY_PERIOD_SEC) % 1 + 1) % 1;
      const seasonPhase = ((this.cycleTime / SEASON_PERIOD_SEC) % 1 + 1) % 1;
      const dayWave = Math.sin(dayPhase * Math.PI * 2);
      const seasonWave = Math.sin(seasonPhase * Math.PI * 2);
      lightExp = clamp(lightExp * (1.0 + 0.52 * dayWave + 0.28 * seasonWave), 0, 2.5);
      temp = clamp(temp + 14.0 * seasonWave + 3.0 * dayWave, 0, 80);
      nutRich = clamp(nutRich * (1.0 - 0.20 * seasonWave), 0, 2.5);
    }
    const tox = this.params.toxicity;
    const metabTempMul = Math.abs(temp - 25) > 0.01 ? Math.pow(2.0, (temp - 25) / 28) : 1.0;
    const reproTempMul = Math.abs(temp - 25) > 0.01 ? clamp(0.45 + 0.55 * (temp / 25), 0.30, 2.0) : 1.0;
    const thrustTempMul =
      temp < 15
        ? clamp(0.50 + 0.50 * (temp / 15), 0.45, 1.0)
        : Math.abs(temp - 25) > 0.01
          ? clamp(1.0 + (temp - 25) * 0.008, 1.0, 1.35)
          : 1.0;
    const chemoTempMul = Math.abs(temp - 25) > 0.01 ? clamp(0.55 + 0.45 * (temp / 25), 0.40, 2.2) : 1.0;
    const coldPhotoMul = temp < 12 ? clamp(0.55 + 0.45 * (temp / 12), 0.50, 1.0) : 1.0;
    const uvStressBase = lightExp > 1.85 ? (lightExp - 1.85) * 0.018 : 0;
    const uvMutBonus = lightExp > 1.85 ? (lightExp - 1.85) * 0.22 : 0;
    const effectiveMutRate = clamp(this.params.mutationRate + tox * 0.35 + uvMutBonus, 0, 1.0);
    this.sEffectiveMutRate = effectiveMutRate;
    const cap = clamp(this.params.carryingCapacity, 500, MAX_PARTICLES);
    const popLoad = n / cap;
    const resourceFactor =
      popLoad <= 0.55 ? 1.0 : clamp(1.0 - ((popLoad - 0.55) / 0.48) * 0.86, 0.14, 1.0);
    const crowdMetabMul = popLoad <= 0.94 ? 1.0 : 1.0 + (popLoad - 0.94) * 3.5;
    const maxLifespan =
      popLoad <= 0.75 ? 180 : popLoad >= 1.0 ? 95 : 180 - ((popLoad - 0.75) / 0.25) * 85;
    const popBudPenalty =
      popLoad <= 0.70 ? 0 : clamp((popLoad - 0.70) / 0.28, 0, 1) * 0.38;

    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    const {
      accX,
      accY,
      accZ,
      steerX,
      steerY,
      steerZ,
      matrixFlat,
      raceMatrixFlat,
      pendingRemove,
      particleArchCode,
      particleOrgSlot,
      particleInvMass,
      particleBiome,
      particleBiomeCell,
      biomeGrid,
      biomeMatrices,
    } = this;

    // Reset accumulators for half-pair symmetric traversal
    accX.fill(0, 0, n);
    accY.fill(0, 0, n);
    accZ.fill(0, 0, n);
    neighborCount.fill(0, 0, n);

    if (bioEnabled || this.activeBondCount > 0 || biomesEnabled || obstaclesEnabled) {
      const t4 = this.terrainScratch4;
      const pTDist = this.particleTerrainDist;
      const pTNx = this.particleTerrainNx;
      const pTNy = this.particleTerrainNy;
      const pWDepth = this.particleWaterDepth;
      const needMass = bioEnabled || this.activeBondCount > 0 || biomesEnabled;
      for (let i = 0; i < n; i++) {
        if (needMass) {
          particleInvMass[i] = 1 / (ROLE_MASS[role[i]] ?? 1.0);
        }
        if (biomesEnabled) {
          const cell = biomeGrid.sampleCellIndex(posX[i], posY[i], W, H);
          particleBiomeCell[i] = cell;
          particleBiome[i] = biomeGrid.biomeId[cell];
        }
        if (obstaclesEnabled) {
          this.terrainField.sampleAllInto(posX[i], posY[i], W, H, t4);
          pTDist[i] = t4[0];
          pTNx[i] = t4[1];
          pTNy[i] = t4[2];
          pWDepth[i] = t4[3];
        }
      }
    }

    if (bioEnabled) {
      const flash = this.particleFlash;
      for (let i = 0; i < n; i++) {
        if (flash[i] > 0) {
          const nf = flash[i] - clampedDt;
          flash[i] = nf > 0 ? nf : 0;
        }
      }
      if (this.biteBurstCount > 0) {
        const bursts = this.biteBursts;
        for (let k = this.biteBurstCount - 1; k >= 0; k--) {
          const base = k * BITE_BURST_FLOATS;
          const nextAge = bursts[base + 3] + clampedDt;
          if (nextAge >= bursts[base + 4]) {
            const last = --this.biteBurstCount;
            if (k !== last) {
              const lBase = last * BITE_BURST_FLOATS;
              bursts[base] = bursts[lBase];
              bursts[base + 1] = bursts[lBase + 1];
              bursts[base + 2] = bursts[lBase + 2];
              bursts[base + 3] = bursts[lBase + 3];
              bursts[base + 4] = bursts[lBase + 4];
              bursts[base + 5] = bursts[lBase + 5];
            }
          } else {
            bursts[base + 3] = nextAge;
          }
        }
      }
      pendingRemove.fill(0, 0, n);
      steerX.fill(0, 0, n);
      steerY.fill(0, 0, n);
      steerZ.fill(0, 0, n);
      this.particleColonyBonds.fill(0, 0, n);
      const maxOrg = this.highestOrgSlot;
      this.orgColonyBonds.fill(0, 0, maxOrg + 1);
      this.pendingBudCount = 0;
      this.pendingLinkCount = 0;

      // Refresh Core connectivity BFS periodically or after bond/death mutations
      this.coreCheckTimer += clampedDt;
      if (this.coreCheckTimer >= 0.35 || (this.coreConnectivityDirty && this.coreCheckTimer >= 0.12)) {
        this.refreshCoreConnectivity();
      }

      // Count active inter-organism colonial bonds & compute exact connected colony components via union-find
      const colParent = this.orgColonyParent;
      const colSize = this.orgColonySize;
      const colRoot = this.orgColonyRoot;
      for (let s = 1; s <= maxOrg; s++) {
        colParent[s] = s;
        colSize[s] = 1;
        colRoot[s] = s;
      }
      if (this.activeBondCount > 0) {
        for (let bi = 0; bi < this.activeBondCount; bi++) {
          const a = this.bondA[bi];
          const b = this.bondB[bi];
          const oa = organismId[a];
          const ob = organismId[b];
          if (oa !== ob && oa > 0 && ob > 0) {
            this.particleColonyBonds[a]++;
            this.particleColonyBonds[b]++;
            const sa = particleOrgSlot[a];
            const sb = particleOrgSlot[b];
            if (sa > 0 && this.orgColonyBonds[sa] < 255) this.orgColonyBonds[sa]++;
            if (sb > 0 && this.orgColonyBonds[sb] < 255) this.orgColonyBonds[sb]++;
            if (sa > 0 && sb > 0 && sa <= maxOrg && sb <= maxOrg) {
              let ra = sa;
              while (colParent[ra] !== ra) ra = colParent[ra];
              let rb = sb;
              while (colParent[rb] !== rb) rb = colParent[rb];
              if (ra !== rb) {
                if (colSize[ra] < colSize[rb]) {
                  colParent[ra] = rb;
                  const nextSz = colSize[rb] + colSize[ra];
                  colSize[rb] = nextSz > 255 ? 255 : nextSz;
                } else {
                  colParent[rb] = ra;
                  const nextSz = colSize[ra] + colSize[rb];
                  colSize[ra] = nextSz > 255 ? 255 : nextSz;
                }
              }
            }
          }
        }
        for (let s = 1; s <= maxOrg; s++) {
          if (this.orgUsed[s] === 0) continue;
          let r = s;
          while (colParent[r] !== r) r = colParent[r];
          let curr = s;
          while (colParent[curr] !== r) {
            const nxt = colParent[curr];
            colParent[curr] = r;
            curr = nxt;
          }
          colRoot[s] = r;
          colSize[s] = colSize[r];
        }
      }

      for (let s = 1; s <= maxOrg; s++) {
        if (this.orgUsed[s] !== 0) {
          this.orgDesireX[s] = 0;
          this.orgDesireY[s] = 0;
          this.orgDesireZ[s] = 0;
          this.orgThreatX[s] = 0;
          this.orgThreatY[s] = 0;
          this.orgThreatZ[s] = 0;
          this.orgCenterX[s] = 0;
          this.orgCenterY[s] = 0;
          this.orgCenterZ[s] = 0;
          this.orgEnergySum[s] = 0;
          this.orgDotCount[s] = 0;
          this.orgAnchoredCount[s] = 0;
          this.orgMateSlot[s] = 0;
          this.orgMateDist2[s] = 1e9;
        }
      }
      // Accumulate organism centroids & energy sums once per particle
      for (let i = 0; i < n; i++) {
        const slotI = particleOrgSlot[i];
        if (slotI > 0 && this.orgUsed[slotI] !== 0) {
          this.orgCenterX[slotI] += posX[i];
          this.orgCenterY[slotI] += posY[i];
          this.orgCenterZ[slotI] += posZ[i];
          this.orgEnergySum[slotI] += energy[i];
          this.orgDotCount[slotI]++;
        }
      }
    }

    this.spatialGrid.build(posX, posY, posZ, n, W, H, D, rMax, this.params.boundaryMode);

    const grid = this.spatialGrid;
    const nx = grid.nx;
    const ny = grid.ny;
    const nz = grid.nz;
    const nxy = nx * ny;
    const cellHead = grid.cellHead;
    const particleNext = grid.particleNext;
    const activeCells = grid.activeCells;
    const activeCellCount = grid.activeCellCount;

    this.sClampedDt = clampedDt;
    this.sRMax2 = rMax2;
    this.sInvRMax = invRMax;
    this.sBeta = beta;
    this.sInvBeta = invBeta;
    this.sOnePlusBeta = onePlusBeta;
    this.sInvOneMinusBeta = invOneMinusBeta;
    this.sBaseForceScale = baseForceScale;
    this.sW = W;
    this.sH = H;
    this.sHalfW = halfW;
    this.sHalfH = halfH;
    this.sIsWrap = isWrap;
    this.sBioEnabled = bioEnabled;
    this.sBiomesEnabled = biomesEnabled;

    // Use half-pair symmetric 14-cell traversal whenever wrap won't alias forward/backward cells
    const useHalfPair = !isWrap || (nx >= 3 && ny >= 3);
    if (useHalfPair) {
      for (let ac = 0; ac < activeCellCount; ac++) {
        const cIdx = activeCells[ac];
        const cz = Math.floor(cIdx / nxy);
        const rem = cIdx - cz * nxy;
        const cy = Math.floor(rem / nx);
        const cx = rem - cy * nx;

        // Same-cell unordered pairs
        let i = cellHead[cIdx];
        while (i !== -1) {
          let j = particleNext[i];
          while (j !== -1) {
            this.applyPairSymmetric(i, j);
            j = particleNext[j];
          }
          i = particleNext[i];
        }

        // 13 forward neighbor cells
        for (let off = 0; off < 13; off++) {
          const ncz = cz + FWD_DZ[off];
          if (ncz >= nz) continue;
          let ncy = cy + FWD_DY[off];
          let ncx = cx + FWD_DX[off];
          if (isWrap) {
            if (ncy < 0) ncy += ny;
            else if (ncy >= ny) ncy -= ny;
            if (ncx < 0) ncx += nx;
            else if (ncx >= nx) ncx -= nx;
          } else {
            if (ncy < 0 || ncy >= ny || ncx < 0 || ncx >= nx) continue;
          }

          const headJ = cellHead[ncz * nxy + ncy * nx + ncx];
          if (headJ === -1) continue;

          i = cellHead[cIdx];
          while (i !== -1) {
            let j = headJ;
            while (j !== -1) {
              this.applyPairSymmetric(i, j);
              j = particleNext[j];
            }
            i = particleNext[i];
          }
        }
      }
    } else {
      // Degenerate narrow wrap grid (nx <= 2 or ny <= 2) — exact full traversal
      const maxCx = nx - 1;
      const maxCy = ny - 1;
      const maxCz = nz - 1;
      const invCellX = 1 / grid.cellSizeX;
      const invCellY = 1 / grid.cellSizeY;
      const invCellZ = 1 / grid.cellSizeZ;
      const dxStart = nx <= 2 ? 0 : -1;
      const dxEnd = nx === 1 ? 0 : 1;
      const dyStart = ny <= 2 ? 0 : -1;
      const dyEnd = ny === 1 ? 0 : 1;

      for (let i = 0; i < n; i++) {
        const px = posX[i];
        const py = posY[i];
        const pz = posZ[i];
        const ti = type[i];
        const typeOffset = ti * MAX_TYPES;
        const activeMatrix = biomesEnabled ? biomeMatrices[particleBiome[i]] : matrixFlat;
        const fScale = biomesEnabled
          ? baseForceScale * biomeGrid.forceMul[particleBiomeCell[i]]
          : baseForceScale;

        let cx = Math.floor(px * invCellX);
        if (cx < 0) cx = 0;
        else if (cx > maxCx) cx = maxCx;
        let cy = Math.floor(py * invCellY);
        if (cy < 0) cy = 0;
        else if (cy > maxCy) cy = maxCy;
        let cz = Math.floor(pz * invCellZ);
        if (cz < 0) cz = 0;
        else if (cz > maxCz) cz = maxCz;

        const czStart = cz > 0 ? cz - 1 : 0;
        const czEnd = cz < maxCz ? cz + 1 : maxCz;

        for (let ncz = czStart; ncz <= czEnd; ncz++) {
          const zBase = ncz * nxy;
          for (let dyOff = dyStart; dyOff <= dyEnd; dyOff++) {
            let ncy = cy + dyOff;
            if (ncy < 0) ncy += ny;
            else if (ncy >= ny) ncy -= ny;
            const yzBase = zBase + ncy * nx;
            for (let dxOff = dxStart; dxOff <= dxEnd; dxOff++) {
              let ncx = cx + dxOff;
              if (ncx < 0) ncx += nx;
              else if (ncx >= nx) ncx -= nx;

              let j = cellHead[yzBase + ncx];
              while (j !== -1) {
                if (j !== i) {
                  let dx = posX[j] - px;
                  let dy = posY[j] - py;
                  const dz = posZ[j] - pz;
                  if (dx > halfW) dx -= W;
                  else if (dx < -halfW) dx += W;
                  if (dy > halfH) dy -= H;
                  else if (dy < -halfH) dy += H;

                  const r2 = dx * dx + dy * dy + dz * dz;
                  if (r2 < rMax2) {
                    neighborCount[i]++;
                    if (r2 < 1e-8) {
                      const lo = i < j ? i : j;
                      const hi = i < j ? j : i;
                      let h = ((lo * 73856093) ^ (hi * 19349663)) | 0;
                      h = Math.imul((h >>> 16) ^ h, 0x45d9f3b);
                      h = (h >>> 16) ^ h;
                      const hxRaw = (h & 0xff) / 127.5 - 1.0;
                      const hyRaw = ((h >>> 8) & 0xff) / 127.5 - 1.0;
                      const hzRaw = ((h >>> 16) & 0xff) / 127.5 - 1.0;
                      const lenSq = hxRaw * hxRaw + hyRaw * hyRaw + hzRaw * hzRaw;
                      let hx = 1.0;
                      let hy = 0.0;
                      let hz = 0.0;
                      if (lenSq > 1e-6) {
                        const invLen = 1 / Math.sqrt(lenSq);
                        hx = hxRaw * invLen;
                        hy = hyRaw * invLen;
                        hz = hzRaw * invLen;
                      }
                      const dirSign = i < j ? -1 : 1;
                      accX[i] += dirSign * fScale * hx;
                      accY[i] += dirSign * fScale * hy;
                      accZ[i] += dirSign * fScale * hz;
                    } else {
                      const r = Math.sqrt(r2);
                      const d = r * invRMax;
                      const f =
                        d < beta
                          ? d * invBeta - 1.0
                          : activeMatrix[typeOffset + type[j]] *
                            (1.0 - Math.abs(2.0 * d - onePlusBeta) * invOneMinusBeta);
                      const k = (fScale * f) / r;
                      accX[i] += k * dx;
                      accY[i] += k * dy;
                      accZ[i] += k * dz;
                      if (bioEnabled) this.applyDirectionalBio(i, j, dx, dy, dz, r, r2);
                    }
                  }
                }
                j = particleNext[j];
              }
            }
          }
        }
      }
    }

    // Gentle divergence-free fluid currents & Thermal Vent eddies (glides around obstacles)
    if (biomesEnabled && currentStrength > 0.001) {
      const currScratch = this.currScratch;
      const pTDist = this.particleTerrainDist;
      const pTNx = this.particleTerrainNx;
      const pTNy = this.particleTerrainNy;
      for (let i = 0; i < n; i++) {
        const cell = particleBiomeCell[i];
        const currMul = biomeGrid.currentMul[cell] * currentStrength;
        sampleCurrentFieldInto(
          posX[i] * invW,
          posY[i] * invH,
          this.simTime,
          currScratch,
          this.activeMapId
        );
        let fx = currScratch[0];
        let fy = currScratch[1];
        if (obstaclesEnabled && pTDist[i] < 55) {
          const tnx = pTNx[i];
          const tny = pTNy[i];
          const dot = fx * tnx + fy * tny;
          if (dot < 0) {
            fx -= tnx * dot;
            fy -= tny * dot;
          }
        }
        const dragFactor = organismId[i] === 0 ? 1.35 : particleInvMass[i] * 0.82;
        accX[i] += fx * currMul * dragFactor;
        accY[i] += fy * currMul * dragFactor;
      }
    }

    // Commit pending colonial Link spring bonds & run stateful AI transitions
    if (bioEnabled) {
      // Commit pending colonial Link spring bonds now that neighborCount is exact
      if (this.pendingLinkCount > 0) {
        for (let l = 0; l < this.pendingLinkCount; l++) {
          const a = this.pendingLinkA[l];
          const b = this.pendingLinkB[l];
          if (
            a >= 0 &&
            b >= 0 &&
            a < n &&
            b < n &&
            neighborCount[a] < 24 &&
            neighborCount[b] < 24 &&
            this.activeBondCount < MAX_BONDS
          ) {
            if (this.addBondInternal(a, b, 30, 320)) {
              this.coreConnectivityDirty = true;
            }
          } else {
            if (a >= 0 && a < n && this.particleColonyBonds[a] > 0) this.particleColonyBonds[a]--;
            if (b >= 0 && b < n && this.particleColonyBonds[b] > 0) this.particleColonyBonds[b]--;
            const sa = a >= 0 && a < n ? particleOrgSlot[a] : 0;
            const sb = b >= 0 && b < n ? particleOrgSlot[b] : 0;
            if (sa > 0 && this.orgColonyBonds[sa] > 0) this.orgColonyBonds[sa]--;
            if (sb > 0 && this.orgColonyBonds[sb] > 0) this.orgColonyBonds[sb]--;
          }
        }
        this.pendingLinkCount = 0;
      }

      // Stateful organism AI transitions, throttled compact sight/lunge scan & wave phase
      const maxOrgLoop = this.highestOrgSlot;
      this.sightTimer -= clampedDt;
      if (this.sightTimer <= 0) {
        this.sightTimer = 0.06;
        const slots = this.activeOrgSlots;
        const cxs = this.activeOrgCx;
        const cys = this.activeOrgCy;
        const czs = this.activeOrgCz;
        const orgCellHead = this.orgCellHead;
        const orgCellNext = this.orgCellNext;
        orgCellHead.fill(-1);
        let activeOrgs = 0;
        for (let s = 1; s <= maxOrgLoop; s++) {
          if (this.orgUsed[s] === 0) continue;
          const d = this.orgDotCount[s];
          if (d === 0) continue;
          const invD = 1 / d;
          const cx = this.orgCenterX[s] * invD;
          const cy = this.orgCenterY[s] * invD;
          slots[activeOrgs] = s;
          cxs[activeOrgs] = cx;
          cys[activeOrgs] = cy;
          czs[activeOrgs] = this.orgCenterZ[s] * invD;
          let gx = Math.floor(cx * invW * ORG_GRID_W);
          if (gx < 0) gx = 0;
          else if (gx >= ORG_GRID_W) gx = ORG_GRID_W - 1;
          let gy = Math.floor(cy * invH * ORG_GRID_H);
          if (gy < 0) gy = 0;
          else if (gy >= ORG_GRID_H) gy = ORG_GRID_H - 1;
          const cell = gy * ORG_GRID_W + gx;
          orgCellNext[activeOrgs] = orgCellHead[cell];
          orgCellHead[cell] = activeOrgs;
          activeOrgs++;
        }

        for (let a = 0; a < activeOrgs; a++) {
          const s = slots[a];
          this.orgLunge[s] = 0;
          this.orgSightX[s] = 0;
          this.orgSightY[s] = 0;
          this.orgSightZ[s] = 0;
          this.orgEvadeX[s] = 0;
          this.orgEvadeY[s] = 0;

          const wPrey = this.orgBrainPrey[s];
          const wThreat = this.orgBrainThreat[s];
          const wantHunt = wPrey > 0.50 && this.orgHasMouths[s] !== 0;
          const wantFlee = !wantHunt && wThreat < -0.15 && this.orgHasMuscles[s] !== 0;
          if (!wantHunt && !wantFlee) continue;

          const myRace = this.orgRace[s];
          const cx = cxs[a];
          const cy = cys[a];
          let gx = Math.floor(cx * invW * ORG_GRID_W);
          if (gx < 0) gx = 0;
          else if (gx >= ORG_GRID_W) gx = ORG_GRID_W - 1;
          let gy = Math.floor(cy * invH * ORG_GRID_H);
          if (gy < 0) gy = 0;
          else if (gy >= ORG_GRID_H) gy = ORG_GRID_H - 1;

          if (wantHunt) {
            const cz = czs[a];
            const hasSyn =
              this.orgHasSynapse[s] !== 0 &&
              isRoleFunctionalForOrganism(ROLE_SYNAPSE, myRace, this.orgSymbiontMask[s]);
            const baseSight = this.orgHasToxin[s] !== 0 ? 560 : 460;
            const sightRange = hasSyn ? baseSight * 1.3 : baseSight;
            const sightRange2 = sightRange * sightRange;
            let bestD2 = sightRange2;
            let bestDx = 0;
            let bestDy = 0;
            let bestDz = 0;
            const cellRadX = Math.max(1, Math.ceil((sightRange * ORG_GRID_W) / W));
            const cellRadY = Math.max(1, Math.ceil((sightRange * ORG_GRID_H) / H));
            for (let oy = -cellRadY; oy <= cellRadY; oy++) {
              let ngy = gy + oy;
              if (isWrap) {
                if (ngy < 0) ngy += ORG_GRID_H;
                else if (ngy >= ORG_GRID_H) ngy -= ORG_GRID_H;
              } else if (ngy < 0 || ngy >= ORG_GRID_H) continue;
              const rowOff = ngy * ORG_GRID_W;
              for (let ox = -cellRadX; ox <= cellRadX; ox++) {
                let ngx = gx + ox;
                if (isWrap) {
                  if (ngx < 0) ngx += ORG_GRID_W;
                  else if (ngx >= ORG_GRID_W) ngx -= ORG_GRID_W;
                } else if (ngx < 0 || ngx >= ORG_GRID_W) continue;
                let b = orgCellHead[rowOff + ngx];
                while (b !== -1) {
                  if (b !== a) {
                    const o = slots[b];
                    if (this.orgRace[o] !== myRace) {
                      let dx = cxs[b] - cx;
                      let dy = cys[b] - cy;
                      if (isWrap) {
                        if (dx > halfW) dx -= W;
                        else if (dx < -halfW) dx += W;
                        if (dy > halfH) dy -= H;
                        else if (dy < -halfH) dy += H;
                      }
                      const d2 = dx * dx + dy * dy;
                      if (d2 > 1e-4 && d2 < bestD2) {
                        bestD2 = d2;
                        bestDx = dx;
                        bestDy = dy;
                        bestDz = czs[b] - cz;
                      }
                    }
                  }
                  b = orgCellNext[b];
                }
              }
            }
            if (bestD2 < sightRange2) {
              const dist = Math.sqrt(bestD2);
              const invDist = 1 / dist;
              this.orgSightX[s] = bestDx * invDist * 2.1 * wPrey;
              this.orgSightY[s] = bestDy * invDist * 2.1 * wPrey;
              this.orgSightZ[s] = bestDz * invDist * 1.1 * wPrey;
              if (dist < 240) {
                this.orgLunge[s] = 1;
              }
            }
          } else {
            let bestD2 = 210 * 210;
            let fleeDx = 0;
            let fleeDy = 0;
            for (let oy = -1; oy <= 1; oy++) {
              let ngy = gy + oy;
              if (isWrap) {
                if (ngy < 0) ngy += ORG_GRID_H;
                else if (ngy >= ORG_GRID_H) ngy -= ORG_GRID_H;
              } else if (ngy < 0 || ngy >= ORG_GRID_H) continue;
              const rowOff = ngy * ORG_GRID_W;
              for (let ox = -1; ox <= 1; ox++) {
                let ngx = gx + ox;
                if (isWrap) {
                  if (ngx < 0) ngx += ORG_GRID_W;
                  else if (ngx >= ORG_GRID_W) ngx -= ORG_GRID_W;
                } else if (ngx < 0 || ngx >= ORG_GRID_W) continue;
                let b = orgCellHead[rowOff + ngx];
                while (b !== -1) {
                  if (b !== a) {
                    const o = slots[b];
                    if (
                      this.orgRace[o] !== myRace &&
                      this.orgBrainPrey[o] > 0.50 &&
                      this.orgHasMouths[o] !== 0
                    ) {
                      let dx = cxs[b] - cx;
                      let dy = cys[b] - cy;
                      if (isWrap) {
                        if (dx > halfW) dx -= W;
                        else if (dx < -halfW) dx += W;
                        if (dy > halfH) dy -= H;
                        else if (dy < -halfH) dy += H;
                      }
                      const d2 = dx * dx + dy * dy;
                      if (d2 > 1e-4 && d2 < bestD2) {
                        bestD2 = d2;
                        const invDist = 1 / Math.sqrt(d2);
                        fleeDx = -dx * invDist;
                        fleeDy = -dy * invDist;
                      }
                    }
                  }
                  b = orgCellNext[b];
                }
              }
            }
            if (bestD2 < 210 * 210) {
              this.orgEvadeX[s] = fleeDx * 1.6 * (-wThreat);
              this.orgEvadeY[s] = fleeDy * 1.6 * (-wThreat);
            }
          }
        }
      }

      for (let s = 1; s <= maxOrgLoop; s++) {
        if (this.orgUsed[s] === 0) continue;
        const dots = this.orgDotCount[s];
        if (dots === 0) {
          this.orgUsed[s] = 0;
          this.orgIdBySlot[s] = 0;
          this.orgGenomes[s] = null;
          continue;
        }

        const avgE = this.orgEnergySum[s] / dots;
        const budT = this.orgBudThresh[s] || 1.35;
        if (avgE >= 0.85) {
          const growT = clamp((avgE - 0.85) / Math.max(0.25, budT - 0.85), 0, 1);
          this.orgGrowthScale[s] = 1.0 + growT * 0.30;
        } else if (avgE < 0.55) {
          const starveT = clamp((0.55 - avgE) / 0.55, 0, 1);
          this.orgGrowthScale[s] = 1.0 - starveT * 0.12;
        } else {
          this.orgGrowthScale[s] = 1.0;
        }
        const cx = this.orgCenterX[s] / dots;
        const cy = this.orgCenterY[s] / dots;
        this.orgAge[s] += clampedDt;

        let threatX = this.orgThreatX[s] + this.orgEvadeX[s];
        let threatY = this.orgThreatY[s] + this.orgEvadeY[s];
        const threatZ = this.orgThreatZ[s];

        let goalX = this.orgDesireX[s] + this.orgSightX[s];
        let goalY = this.orgDesireY[s] + this.orgSightY[s];
        let goalZ = this.orgDesireZ[s] + this.orgSightZ[s];

        const wPrey = this.orgBrainPrey[s];
        const wThreat = this.orgBrainThreat[s];
        const wLight = this.orgBrainLight[s];
        const wWall = this.orgBrainWall[s];

        // Evolved phototaxis weight (+ Shallows, - Caves/Trench)
        if (biomesEnabled && Math.abs(wLight) > 0.05) {
          const cell = biomeGrid.sampleCellIndex(cx, cy, W, H);
          goalX += biomeGrid.lightGradX[cell] * wLight * 1.6;
          goalY += biomeGrid.lightGradY[cell] * wLight * 1.6;
        }

        // Evolved rock-wall / cave affinity weight (+ wall-hugger, - open-water)
        if (obstaclesEnabled && Math.abs(wWall) > 0.05 && this.orgAnchoredCount[s] === 0) {
          this.terrainField.sampleInto(cx, cy, W, H, this.terrainScratch);
          if (this.terrainScratch[0] < 320) {
            goalX -= this.terrainScratch[1] * wWall * 0.9;
            goalY -= this.terrainScratch[2] * wWall * 0.9;
          }
        }

        const threatMag = Math.sqrt(threatX * threatX + threatY * threatY + threatZ * threatZ);
        const desMag = Math.sqrt(goalX * goalX + goalY * goalY + goalZ * goalZ);

        let state = AI_FORAGING;
        if (threatMag > 0.025 && wThreat < -0.15) {
          state = AI_FLEEING;
          goalX = threatX;
          goalY = threatY;
          goalZ = threatZ;
        } else if (wPrey > 0.55 && desMag > 0.02) {
          state = AI_HUNTING;
        } else if (avgE >= this.orgBudThresh[s] - 0.03) {
          state = AI_BUDDING;
        }

        this.orgAiState[s] = state;

        const goalLen = Math.sqrt(goalX * goalX + goalY * goalY + goalZ * goalZ);
        let hx = this.orgHeadingX[s];
        let hy = this.orgHeadingY[s];
        let hz = this.orgHeadingZ[s];
        if (goalLen > 1e-4) {
          const invG = 1 / goalLen;
          const turnRate = Math.min(
            1,
            (state === AI_HUNTING || state === AI_FLEEING ? 5.2 : 2.6) * clampedDt
          );
          hx = hx + (goalX * invG - hx) * turnRate;
          hy = hy + (goalY * invG - hy) * turnRate;
          hz = hz + (goalZ * invG - hz) * turnRate;
        } else {
          const angDelta = Math.sin(this.simTime * 0.7 + s * 1.9) * 0.55 * clampedDt;
          const cA = Math.cos(angDelta);
          const sA = Math.sin(angDelta);
          const nhx = hx * cA - hy * sA;
          const nhy = hx * sA + hy * cA;
          hx = nhx;
          hy = nhy;
          hz *= 0.96;
        }
        const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz);
        if (hLen > 1e-5) {
          const invH = 1 / hLen;
          this.orgHeadingX[s] = hx * invH;
          this.orgHeadingY[s] = hy * invH;
          this.orgHeadingZ[s] = hz * invH;
        }
        // Fauna neural colony coordination: blend heading toward colony root
        if (
          this.orgColonyBonds[s] > 0 &&
          this.orgHasSynapse[s] !== 0 &&
          isRoleFunctionalForOrganism(ROLE_SYNAPSE, this.orgRace[s], this.orgSymbiontMask[s])
        ) {
          const cRoot = this.orgColonyRoot[s];
          if (cRoot > 0 && cRoot !== s && this.orgUsed[cRoot] !== 0) {
            const bHx = this.orgHeadingX[s] * 0.72 + this.orgHeadingX[cRoot] * 0.28;
            const bHy = this.orgHeadingY[s] * 0.72 + this.orgHeadingY[cRoot] * 0.28;
            const bLen = Math.hypot(bHx, bHy);
            if (bLen > 1e-5) {
              this.orgHeadingX[s] = bHx / bLen;
              this.orgHeadingY[s] = bHy / bLen;
            }
          }
        }

        const bodyFreq =
          5.0 +
          clamp((this.orgElongation[s] - 1.0) * 1.4, 0, 2.5) +
          (this.orgBrainPrey[s] > 0.55 ? 0.8 : 0);
        const baseFreq = bodyFreq * this.orgWaveMul[s];
        const stateMul =
          state === AI_HUNTING || state === AI_FLEEING ? 1.55 : state === AI_BUDDING ? 0.65 : 1.0;
        this.orgPhase[s] += baseFreq * stateMul * clampedDt;
      }
    }

    // Damped Hooke spring bonds + biome-scaled energy equalization + steering diffusion
    if (this.activeBondCount > 0) {
      const baseEBlend = Math.min(0.45, 2.5 * clampedDt);
      for (let bi = this.activeBondCount - 1; bi >= 0; bi--) {
        const a = this.bondA[bi];
        const b = this.bondB[bi];
        let dx = posX[b] - posX[a];
        let dy = posY[b] - posY[a];
        const dz = posZ[b] - posZ[a];
        if (isWrap) {
          if (dx > halfW) dx -= W;
          else if (dx < -halfW) dx += W;
          if (dy > halfH) dy -= H;
          else if (dy < -halfH) dy += H;
        }

        const r2 = dx * dx + dy * dy + dz * dz;
        const rest = this.bondRestLen[bi];
        if (r2 > rest * rest * 9.0) {
          const last = --this.activeBondCount;
          if (bi !== last) {
            this.bondA[bi] = this.bondA[last];
            this.bondB[bi] = this.bondB[last];
            this.bondRestLen[bi] = this.bondRestLen[last];
            this.bondStiffness[bi] = this.bondStiffness[last];
          }
          this.coreConnectivityDirty = true;
          continue;
        }

        if (r2 > 1e-8) {
          const r = Math.sqrt(r2);
          const invR = 1 / r;
          const dirX = dx * invR;
          const dirY = dy * invR;
          const dirZ = dz * invR;

          const sameOrg = organismId[a] > 0 && organismId[a] === organismId[b];
          const slotA = sameOrg ? particleOrgSlot[a] : 0;
          let scale = slotA > 0 ? this.orgGrowthScale[slotA] : 1.0;
          if (scale > 1.0) {
            const maxNb = neighborCount[a] > neighborCount[b] ? neighborCount[a] : neighborCount[b];
            if (maxNb > 22) {
              const damp = maxNb >= 34 ? 0 : (34 - maxNb) / 12;
              scale = 1.0 + (scale - 1.0) * damp;
            }
          }
          const effRest = rest * scale;
          let fSpring = this.bondStiffness[bi] * (r - effRest);
          if (sameOrg && r > effRest * 1.25) {
            const over = (r - effRest * 1.25) / effRest;
            fSpring += this.bondStiffness[bi] * effRest * over * over * 3.8;
          }
          const relVelAlong =
            (velX[b] - velX[a]) * dirX +
            (velY[b] - velY[a]) * dirY +
            (velZ[b] - velZ[a]) * dirZ;
          const maxForce = sameOrg ? 4800 : 2200;
          const fTotal = clamp(fSpring + 14.0 * relVelAlong, -maxForce, maxForce);

          const invMassA = particleInvMass[a];
          const invMassB = particleInvMass[b];

          accX[a] += dirX * fTotal * invMassA;
          accY[a] += dirY * fTotal * invMassA;
          accZ[a] += dirZ * fTotal * invMassA;
          accX[b] -= dirX * fTotal * invMassB;
          accY[b] -= dirY * fTotal * invMassB;
          accZ[b] -= dirZ * fTotal * invMassB;

          // Soft position-based flex constraint pulls body along instead of spiking unrealistically
          if (sameOrg && r > effRest * 1.55) {
            const wA = this.isGrabbedMask[a] !== 0 || this.particleAnchored[a] !== 0 ? invMassA * 0.15 : invMassA;
            const wB = this.isGrabbedMask[b] !== 0 || this.particleAnchored[b] !== 0 ? invMassB * 0.15 : invMassB;
            const wSum = wA + wB;
            if (wSum > 1e-6) {
              const corr = ((r - effRest * 1.55) * 0.45) / wSum;
              posX[a] += dirX * corr * wA;
              posY[a] += dirY * corr * wA;
              posZ[a] += dirZ * corr * wA;
              posX[b] -= dirX * corr * wB;
              posY[b] -= dirY * corr * wB;
              posZ[b] -= dirZ * corr * wB;
            }
            if (relVelAlong > 0) {
              const damp = relVelAlong * 0.28;
              const invSum = invMassA + invMassB;
              if (invSum > 1e-6) {
                const jA = (damp * invMassA) / invSum;
                const jB = (damp * invMassB) / invSum;
                velX[a] += dirX * jA;
                velY[a] += dirY * jA;
                velZ[a] += dirZ * jA;
                velX[b] -= dirX * jB;
                velY[b] -= dirY * jB;
                velZ[b] -= dirZ * jB;
              }
            }
          }
        }

        if (bioEnabled) {
          if (
            this.coreConnected[a] !== 0 &&
            this.coreConnected[b] !== 0 &&
            energy[a] > 0 &&
            energy[b] > 0
          ) {
            const eFlowMul = biomesEnabled ? biomeGrid.energyFlowMul[particleBiomeCell[a]] : 1.0;
            const colBoost =
              organismId[a] !== organismId[b] &&
              (this.orgColonyBonds[particleOrgSlot[a]] >= 2 || this.orgColonyBonds[particleOrgSlot[b]] >= 2)
                ? 1.15
                : 1.0;
            const eFlow = (energy[a] - energy[b]) * Math.min(0.48, baseEBlend * eFlowMul * colBoost);
            energy[a] -= eFlow;
            energy[b] += eFlow;
          }

          const avgSx = 0.5 * (steerX[a] + steerX[b]);
          const avgSy = 0.5 * (steerY[a] + steerY[b]);
          const avgSz = 0.5 * (steerZ[a] + steerZ[b]);
          steerX[a] = steerX[a] * 0.45 + avgSx * 0.55;
          steerY[a] = steerY[a] * 0.45 + avgSy * 0.55;
          steerZ[a] = steerZ[a] * 0.45 + avgSz * 0.55;
          steerX[b] = steerX[b] * 0.45 + avgSx * 0.55;
          steerY[b] = steerY[b] * 0.45 + avgSy * 0.55;
          steerZ[b] = steerZ[b] * 0.45 + avgSz * 0.55;
        }
      }
    }

    // Functional role behaviors (Race-exclusive roles, Muscle wave swim, Mutating Core budding)
    let freeNutrientCount = 0;
    let shedNutrientCount = 0;
    const nutType = bioEnabled ? this.findTypeForSlot(ROLE_NUTRIENT) : -1;

    if (bioEnabled) {
      this.shedTimer += clampedDt;
      const maxShedFree = Math.round(Math.min(340, cap * 0.07) * nutRich);
      // Surface-anchoring pass for ROLE_ANCHOR (Root / Holdfast) dots near rock/cave walls
      this.particleAnchored.fill(0, 0, n);
      if (obstaclesEnabled) {
        const tScratch = this.terrainScratch;
        for (let i = 0; i < n; i++) {
          if (pendingRemove[i] !== 0 || role[i] !== ROLE_ANCHOR || organismId[i] <= 0) continue;
          if (this.isGrabbedMask[i] !== 0) continue;
          const slotA = particleOrgSlot[i];
          // Launched kelp spores keep Holdfast dormant briefly so they escape their parent's wall
          if (slotA > 0 && this.orgLaunchedSpore[slotA] !== 0 && this.orgAge[slotA] < 2.2) continue;
          let dist = this.particleTerrainDist[i];
          let nx = this.particleTerrainNx[i];
          let ny = this.particleTerrainNy[i];
          // Allow anchoring to outer soft walls too
          if (!isWrap && dist > 28) {
            if (posX[i] < 26) { dist = posX[i]; nx = 1; ny = 0; }
            else if (posX[i] > W - 26) { dist = W - posX[i]; nx = -1; ny = 0; }
            else if (posY[i] < 26) { dist = posY[i]; nx = 0; ny = 1; }
            else if (posY[i] > H - 26) { dist = H - posY[i]; nx = 0; ny = -1; }
          }
          const crowdScale = neighborCount[i] > 18 ? 18 / neighborCount[i] : 1.0;
          const isConnected = this.coreConnected[i] !== 0;
          if (dist <= 28) {
            this.particleAnchored[i] = 1;
            if (isConnected && slotA > 0) this.orgAnchoredCount[slotA]++;
            const pull = (10 - dist) * (isConnected ? 75 : 26);
            accX[i] += nx * pull - velX[i] * (isConnected ? 30 : 12);
            accY[i] += ny * pull - velY[i] * (isConnected ? 30 : 12);
            accZ[i] -= velZ[i] * (isConnected ? 14 : 6);
            if (isConnected) {
              const rShareA = race[i] < RACE_COUNT ? this.raceShare[race[i]] : 0;
              const nicheA =
                this.cachedOrganismCount >= 24 && rShareA > 0.55
                  ? clamp(1.0 - (rShareA - 0.55) * 1.45, 0.35, 1.0)
                  : 1.0;
              const mineralRich =
                evaluateRockMineralRichness(posX[i] * invW, posY[i] * invH, this.activeMapId) *
                (this.particleWaterDepth[i] > 0.55 ? 1.15 : 1.0);
              const mossRootMul = slotA > 0 && this.orgSpec[slotA] === 9 ? 1.22 : 1.0;
              const baseRate =
                race[i] === RACE_FUNGI ? 0.095 : race[i] === RACE_PLANT ? 0.075 : 0.032;
              energy[i] = Math.min(
                2.0,
                energy[i] +
                  baseRate * mossRootMul * mineralRich * nutRich * resourceFactor * crowdScale * nicheA * clampedDt
              );
            }
          } else if (dist < 145 && isConnected) {
            // Surface-seeking Holdfast pulls drifting kelp spores toward nearby rock walls
            accX[i] -= nx * 650;
            accY[i] -= ny * 650;
          }
        }
      }

      for (let i = 0; i < n; i++) {
        if (pendingRemove[i] !== 0) continue;
        const rRole = role[i];
        const org = organismId[i];

        if (org === 0 && rRole === ROLE_NUTRIENT) {
          this.detachedTimer[i] += clampedDt;
          let dissolveAge = Infinity;
          if (popLoad > 1.05) {
            dissolveAge = 18.0;
          } else if (popLoad > 0.90) {
            dissolveAge = clamp(80 - (popLoad - 0.90) * 400, 18.0, 80.0);
          } else if (this.lastFreeNutrientCount > Math.round(450 * nutRich)) {
            dissolveAge = 95.0;
          }
          if (this.detachedTimer[i] >= dissolveAge) {
            pendingRemove[i] = 1;
            continue;
          }
          freeNutrientCount++;
          continue;
        }

        if (org > 0) {
          // Severed / orphaned dots disconnected from any living Core slowly decay back into reusable Nutrients
          if (this.coreConnected[i] === 0) {
            this.detachedTimer[i] += clampedDt;
            energy[i] -= 0.08 * clampedDt;
            if (this.detachedTimer[i] >= 5.5 || energy[i] <= 0) {
              organismId[i] = 0;
              role[i] = ROLE_NUTRIENT;
              this.particleArchCode[i] = ARCH_NONE;
              this.particleOrgSlot[i] = 0;
              this.detachedTimer[i] = 0;
              this.coreConnected[i] = 0;
              energy[i] = 0.55;
              if (nutType >= 0) {
                type[i] = nutType;
              }
              this.removeBondsForParticle(i);
              this.coreConnectivityDirty = true;
            }
            continue;
          }
          this.detachedTimer[i] = 0;

          const slot = particleOrgSlot[i];
          const rRace = race[i];
          const metabMul = slot > 0 ? this.orgMetabMul[slot] : 1.0;
          const isAnchoredOrg = slot > 0 && this.orgAnchoredCount[slot] > 0;
          const crowdScale = neighborCount[i] > 18 ? 18 / neighborCount[i] : 1.0;
          const symMask = slot > 0 ? this.orgSymbiontMask[slot] : 0;
          const hasVac =
            slot > 0 &&
            this.orgHasVacuole[slot] !== 0 &&
            isRoleFunctionalForOrganism(ROLE_VACUOLE, rRace, symMask);
          const colBonds = slot > 0 ? this.orgColonyBonds[slot] : 0;
          const colMetabMul = colBonds >= 2 ? 0.78 : 1.0;
          const colTipBonus = colBonds === 1 ? 1.15 : 1.0;
          const specCode = slot > 0 ? this.orgSpec[slot] : 0;
          const coldBoost =
            specCode === 8 && temp < 22 ? clamp(1.0 + (22 - temp) / 18, 1.0, 1.85) : 1.0;
          const vacMetabMul = hasVac ? 0.85 : 1.0;
          const isUprootedFlora =
            slot > 0 &&
            this.orgHasAnchor[slot] !== 0 &&
            !isAnchoredOrg &&
            (rRace === RACE_PLANT || rRace === RACE_FUNGI) &&
            (this.orgLaunchedSpore[slot] === 0 || this.orgAge[slot] >= 4.0);
          const anchorMetabMul = isAnchoredOrg ? 0.75 : isUprootedFlora ? 1.22 : 1.0;
          const uprootYieldMul = isUprootedFlora ? 0.78 : 1.0;
          energy[i] -=
            0.006 *
            metabMul *
            metabTempMul *
            crowdMetabMul *
            colMetabMul *
            vacMetabMul *
            anchorMetabMul *
            clampedDt;
          if (slot > 0 && this.orgAge[slot] > maxLifespan) {
            energy[i] -= ((this.orgAge[slot] - maxLifespan) / 60) * 0.018 * clampedDt;
          }

          const orgOptT = slot > 0 ? this.orgOptTemp[slot] : 25;
          const orgToxR = slot > 0 ? this.orgToxResist[slot] : 0.08;
          const tempDiff = Math.abs(temp - orgOptT);
          const coldAdapted =
            temp < 15 && orgOptT <= temp + 10
              ? clamp(1.0 - Math.max(0, orgOptT - temp) / 14, 0, 1)
              : 0;

          if (tempDiff > 18) {
            const isArchaeaHotImmune = rRace === RACE_ARCHAEA && temp > orgOptT && temp <= 70;
            if (!isArchaeaHotImmune) {
              const armorThermMul = rRole === ROLE_ARMOR ? 0.5 : 1.0;
              energy[i] -= ((tempDiff - 18) / 22) * 0.018 * armorThermMul * clampedDt;
            }
          }

          if (uvStressBase > 0 && rRace !== RACE_PLANT) {
            const armorUvMul = rRole === ROLE_ARMOR ? 0.5 : 1.0;
            energy[i] -= uvStressBase * armorUvMul * clampedDt;
          }

          if (tox > 0) {
            if (slot > 0 && this.orgSpec[slot] === 6) {
              // Acidophile/Halophile thrives on toxicity instead of taking damage
              if (rRole === ROLE_CHEMOSYNTH || rRole === ROLE_CORE) {
                energy[i] = Math.min(2.0, energy[i] + 0.14 * tox * clampedDt);
              }
            } else {
              const geneToxMul = clamp(1.0 - orgToxR, 0.10, 1.0);
              const armorToxMul = rRole === ROLE_ARMOR ? 0.35 : 1.0;
              const raceToxMul = rRace === RACE_ARCHAEA || rRace === RACE_FUNGI ? 0.78 : 1.0;
              energy[i] -= tox * 0.034 * geneToxMul * armorToxMul * raceToxMul * clampedDt;
            }
          }

          const localCrowd = neighborCount[i] > 14 ? (14 / neighborCount[i]) * Math.sqrt(14 / neighborCount[i]) : 1.0;
          const rShare = rRace < RACE_COUNT ? this.raceShare[rRace] : 0;
          const nicheFactor =
            this.cachedOrganismCount >= 24 && rShare > 0.55
              ? clamp(1.0 - (rShare - 0.55) * 1.45, 0.35, 1.0)
              : 1.0;
          const depthLightMul = obstaclesEnabled
            ? clamp(1.28 - this.particleWaterDepth[i] * 0.90, 0.28, 1.28)
            : 1.0;
          const symMask2 = symMask;
          const infectedOrg = slot > 0 && this.orgInfectedStrain[slot] > 0;
          if (infectedOrg) {
            energy[i] -= 0.065 * clampedDt;
          }
          if (rRole === ROLE_CHLOROPLAST && isRoleFunctionalForOrganism(ROLE_CHLOROPLAST, rRace, symMask2)) {
            const symEff = isRoleFunctionalForRace(ROLE_CHLOROPLAST, rRace) ? 1.0 : 0.72;
            const lightMul = biomesEnabled ? biomeGrid.lightMul[particleBiomeCell[i]] : 1.0;
            const anchorPhotoMul = isAnchoredOrg ? 1.22 : uprootYieldMul;
            const effLightExp =
              specCode === 9 && isAnchoredOrg && lightExp < 0.7
                ? Math.max(lightExp * 1.18, 0.34)
                : lightExp;
            const effColdPhoto = coldPhotoMul + (1.0 - coldPhotoMul) * coldAdapted;
            energy[i] = Math.min(
              2.0,
              energy[i] +
                0.105 *
                  symEff *
                  lightMul *
                  depthLightMul *
                  effLightExp *
                  effColdPhoto *
                  anchorPhotoMul *
                  colTipBonus *
                  resourceFactor *
                  localCrowd *
                  nicheFactor *
                  clampedDt
            );
            if (isAnchoredOrg && obstaclesEnabled && this.particleTerrainDist[i] < 105) {
              // Gently unfurl anchored kelp fronds outward away from rock into sunlit currents
              accX[i] += this.particleTerrainNx[i] * 55;
              accY[i] += this.particleTerrainNy[i] * 55;
            }
            if (
              energy[i] > 1.72 &&
              neighborCount[i] <= 14 &&
              nutType >= 0 &&
              this.shedTimer >= 0.75 &&
              this.lastFreeNutrientCount < maxShedFree &&
              shedNutrientCount < 1 &&
              this.activeCount + shedNutrientCount < Math.min(MAX_PARTICLES - 25, cap * 0.92)
            ) {
              energy[i] -= 0.45;
              this.shedTimer = 0;
              shedNutrientCount += this.spawnShedNutrient(
                this.activeCount + shedNutrientCount,
                posX[i],
                posY[i],
                posZ[i],
                nutType
              );
            }
          } else if (rRole === ROLE_CHEMOSYNTH && isRoleFunctionalForOrganism(ROLE_CHEMOSYNTH, rRace, symMask2)) {
            const symEff = isRoleFunctionalForRace(ROLE_CHEMOSYNTH, rRace) ? 1.0 : 0.72;
            // Archaea specialize strongly in Thermal Vents & drop off sharply in Shallows/Currents
            let heatMul = 0.95;
            if (biomesEnabled) {
              const bId = particleBiome[i];
              heatMul = bId === BIOME_VENT ? 1.65 : bId === BIOME_TRENCH ? 0.62 : bId === BIOME_SHALLOWS ? 0.25 : 0.38;
            }
            const anchorChemoMul = isAnchoredOrg ? 1.30 : 1.0;
            energy[i] = Math.min(
              2.0,
              energy[i] +
                0.105 *
                  symEff *
                  heatMul *
                  chemoTempMul *
                  coldBoost *
                  anchorChemoMul *
                  colTipBonus *
                  resourceFactor *
                  localCrowd *
                  nicheFactor *
                  clampedDt
            );
            // Acidophile bonus mineral yield near vents/caves
            if (specCode === 6 && (!biomesEnabled || particleBiome[i] === BIOME_VENT || this.particleTerrainDist[i] < 100)) {
              energy[i] = Math.min(2.0, energy[i] + 0.035 * nutRich * clampedDt);
            }
            // Abyssal Methanogen dark deep-water methanogenesis (even without vents)
            if (specCode === 7 && this.particleWaterDepth[i] > 0.45) {
              energy[i] = Math.min(
                2.0,
                energy[i] +
                  0.085 *
                    this.particleWaterDepth[i] *
                    nutRich *
                    resourceFactor *
                    localCrowd *
                    nicheFactor *
                    clampedDt
              );
            }
            if (
              energy[i] > 1.72 &&
              neighborCount[i] <= 14 &&
              nutType >= 0 &&
              this.shedTimer >= 0.75 &&
              this.lastFreeNutrientCount < maxShedFree &&
              shedNutrientCount < 1 &&
              this.activeCount + shedNutrientCount < Math.min(MAX_PARTICLES - 25, cap * 0.92)
            ) {
              energy[i] -= 0.45;
              this.shedTimer = 0;
              shedNutrientCount += this.spawnShedNutrient(
                this.activeCount + shedNutrientCount,
                posX[i],
                posY[i],
                posZ[i],
                nutType
              );
            }
          } else if (rRole === ROLE_HYPHA && isRoleFunctionalForOrganism(ROLE_HYPHA, rRace, symMask)) {
            const symEff = isRoleFunctionalForRace(ROLE_HYPHA, rRace) ? 1.0 : 0.72;
            if (isAnchoredOrg) {
              // Fungi anchored on cave walls feed on dark mineral biofilms even without sunlight
              energy[i] = Math.min(2.0, energy[i] + 0.115 * symEff * colTipBonus * nutRich * resourceFactor * localCrowd * nicheFactor * clampedDt);
            } else {
              // Depth-scaled marine-snow absorption across mid & deep waters (penalized if root-bearing fungus is uprooted)
              const depthDetritus = obstaclesEnabled
                ? 0.35 + 0.95 * this.particleWaterDepth[i]
                : biomesEnabled && biomeGrid.lightMul[particleBiomeCell[i]] < 0.65
                  ? 1.0
                  : 0.45;
              energy[i] = Math.min(2.0, energy[i] + 0.064 * symEff * colTipBonus * uprootYieldMul * depthDetritus * nutRich * resourceFactor * localCrowd * nicheFactor * clampedDt);
            }
          } else if (rRole === ROLE_TOXIN && isRoleFunctionalForOrganism(ROLE_TOXIN, rRace, symMask)) {
            // Bacteria toxin flagellum adds subtle extra propulsion surge when hunting
            if (slot > 0 && this.orgAiState[slot] === AI_HUNTING && energy[i] > 0.15) {
              accX[i] += this.orgHeadingX[slot] * 240;
              accY[i] += this.orgHeadingY[slot] * 240;
              energy[i] -= 0.012 * clampedDt;
            }
          } else if (rRole === ROLE_SENSOR || rRole === ROLE_MOUTH) {
            const isHunterBrain = slot > 0 && this.orgBrainPrey[slot] > 0.55;
            if (slot > 0 && this.orgHasMuscles[slot] !== 0) {
              const alignF = isHunterBrain ? 165 : 120;
              accX[i] += this.orgHeadingX[slot] * alignF;
              accY[i] += this.orgHeadingY[slot] * alignF;
              accZ[i] += this.orgHeadingZ[slot] * alignF * 0.65;
            }
          } else if (rRole === ROLE_MUSCLE && energy[i] > 0.08) {
            const preyDrive = slot > 0 ? clamp(this.orgBrainPrey[slot], 0, 1.5) : 0;
            const hasSyn =
              slot > 0 &&
              this.orgHasSynapse[slot] !== 0 &&
              isRoleFunctionalForOrganism(ROLE_SYNAPSE, rRace, symMask);
            const effThrustTemp = thrustTempMul + (1.0 - thrustTempMul) * coldAdapted;
            const baseThrust =
              (650 + preyDrive * 180) *
              (slot > 0 ? this.orgThrustMul[slot] : 1.0) *
              effThrustTemp *
              coldBoost;
            if (slot > 0) {
              const spec = this.orgSpec[slot];
              if (spec === 2 && posZ[i] < 0.78 * D) {
                accZ[i] += 220;
              }
              const state = this.orgAiState[slot];
              const slimeBoost = spec === 3 && colBonds > 0 ? 1.35 : 1.0;
              const synBoost = hasSyn && (state === AI_HUNTING || state === AI_FLEEING) ? 1.18 : 1.0;
              const stateMul =
                state === AI_HUNTING && this.orgLunge[slot] !== 0
                  ? 1.72
                  : state === AI_HUNTING || state === AI_FLEEING
                    ? 1.45
                    : state === AI_BUDDING
                      ? 0.55
                      : 1.0;
              const hx = this.orgHeadingX[slot];
              const hy = this.orgHeadingY[slot];
              const hz = this.orgHeadingZ[slot];
              const thrust = baseThrust * stateMul * slimeBoost * synBoost;
              const wagDamp = colBonds >= 2 ? 0.45 : 1.0;
              const wagAmp = (0.24 + clamp((this.orgElongation[slot] - 1.1) * 0.24, 0, 0.42)) * wagDamp;
              const wag = Math.sin(this.orgPhase[slot] + seed[i] * 6.283185) * wagAmp * thrust;
              accX[i] += hx * thrust - hy * wag;
              accY[i] += hy * thrust + hx * wag;
              accZ[i] += hz * thrust * 0.85;
            } else {
              const heading = seed[i] * Math.PI * 2 + Math.sin(this.simTime * 0.85 + seed[i] * 12.0) * 1.2;
              accX[i] += Math.cos(heading) * baseThrust * 0.72;
              accY[i] += Math.sin(heading) * baseThrust * 0.72;
            }
            energy[i] -= 0.012 * metabMul * metabTempMul * (hasSyn ? 0.82 : 1.0) * clampedDt;
          } else if (rRole === ROLE_CORE) {
            if (this.reproCooldown[i] > 0) {
              this.reproCooldown[i] -= clampedDt * reproTempMul;
            }
            const budThresh = (slot > 0 ? this.orgBudThresh[slot] : 1.35) + popBudPenalty;
            // Contact inhibition, viral suppression & density-gated carrying capacity pause budding
            if (
              energy[i] >= budThresh &&
              neighborCount[i] <= 34 &&
              this.reproCooldown[i] <= 0 &&
              slot > 0 &&
              this.orgInfectedStrain[slot] === 0 &&
              this.pendingBudCount < MAX_PENDING_BUDS &&
              this.activeCount + shedNutrientCount < Math.min(MAX_PARTICLES - 30, Math.round(cap * 0.98)) &&
              this.activeBondCount < MAX_BONDS - 60
            ) {
              const orgDots = this.orgDotCount[slot];
              const budCost = clamp(0.68 + orgDots * 0.02, 0.75, 1.05);
              energy[i] -= budCost;
              this.reproCooldown[i] = 12.0 + clamp((popLoad - 0.70) / 0.28, 0, 1) * 10.0;
              const isAnchoredKelp =
                this.orgHasAnchor[slot] !== 0 &&
                this.orgAnchoredCount[slot] > 0 &&
                obstaclesEnabled;
              const orgIdSelf = organismId[i];
              let openLinkIdx = -1;
              if (this.orgHasLink[slot] !== 0) {
                const lo = Math.max(0, i - 24);
                const hi = Math.min(n - 1, i + 24);
                for (let k = lo; k <= hi; k++) {
                  if (organismId[k] === orgIdSelf && role[k] === ROLE_LINK && this.particleColonyBonds[k] === 0) {
                    openLinkIdx = k;
                    break;
                  }
                }
                if (openLinkIdx < 0) {
                  for (let k = 0; k < n; k++) {
                    if (organismId[k] === orgIdSelf && role[k] === ROLE_LINK && this.particleColonyBonds[k] === 0) {
                      openLinkIdx = k;
                      break;
                    }
                  }
                }
              }
              const curColSize = Math.max(1, this.orgColonySize[slot]);
              const maxColSize = Math.max(2, this.orgColonyMaxSize[slot] || 5);
              const pat = this.orgColonyPattern[slot] || 1;
              const growChance = pat === 3 ? 0.94 : 0.80;
              const isColonialBud =
                this.orgHasLink[slot] !== 0 &&
                openLinkIdx >= 0 &&
                curColSize < maxColSize &&
                neighborCount[openLinkIdx] <= 24 &&
                Math.random() < growChance;
              const dirZ = (Math.random() - 0.5) * 0.4;
              const bi = this.pendingBudCount++;
              this.budParentSlot[bi] = slot;
              this.budIsColonial[bi] = isColonialBud ? 1 : 0;
              this.budParentLinkIdx[bi] = isColonialBud ? openLinkIdx : -1;
              this.budLinkPolarity[bi] = 0;
              this.budMateSlot[bi] = this.orgMateSlot[slot];

              let wantRunner = false;
              let runnerX = 0;
              let runnerY = 0;
              let runnerAng = 0;
              if (!isColonialBud && isAnchoredKelp && Math.random() < 0.35) {
                const spot = this.terrainScratch;
                this.terrainField.findAdjacentSurfaceSpot(
                  posX[i],
                  posY[i],
                  Math.random() < 0.5 ? 1 : -1,
                  W,
                  H,
                  spot
                );
                runnerAng = spot[2];
                runnerX = spot[0] + Math.cos(runnerAng) * 38;
                runnerY = spot[1] + Math.sin(runnerAng) * 38;
                // Only plant runner if adjacent wall isn't already crowded
                let nearby = 0;
                for (let k = 0; k < n && nearby < 8; k++) {
                  const dxR = posX[k] - runnerX;
                  const dyR = posY[k] - runnerY;
                  if (dxR * dxR + dyR * dyR < 75 * 75) nearby++;
                }
                wantRunner = nearby < 8;
              }

              if (isColonialBud && openLinkIdx >= 0) {
                // Budding in place: align daughter onto the parent's open Link socket following colony pattern
                const invD = 1 / Math.max(1, orgDots);
                const pCx = this.orgCenterX[slot] * invD;
                const pCy = this.orgCenterY[slot] * invD;
                const sx = posX[openLinkIdx] - pCx;
                const sy = posY[openLinkIdx] - pCy;
                const sockAng = Math.hypot(sx, sy) > 1e-2 ? Math.atan2(sy, sx) : Math.random() * Math.PI * 2;
                let placeAng = sockAng;
                let childHead = sockAng;
                let placeDist = 44;
                if (this.orgSpec[slot] === 9 && isAnchoredKelp && obstaclesEnabled) {
                  // Creeping Rock Moss hugs curved rock walls tangentially along its open lateral Link
                  const spot = this.terrainScratch;
                  const stepNx = clamp((posX[openLinkIdx] + Math.cos(sockAng) * 48) / Math.max(1, W), 0.02, 0.98);
                  const stepNy = clamp((posY[openLinkIdx] + Math.sin(sockAng) * 48) / Math.max(1, H), 0.02, 0.98);
                  this.terrainField.findSurfaceAnchorSpot(stepNx, stepNy, W, H, spot);
                  const wallAng = spot[2];
                  this.budIsRunner[bi] = 0;
                  this.budHeading[bi] = wallAng;
                  this.budX[bi] = spot[0] + Math.cos(wallAng) * 24;
                  this.budY[bi] = spot[1] + Math.sin(wallAng) * 24;
                  this.budZ[bi] = clamp(posZ[openLinkIdx], 0.14 * D, 0.86 * D);
                  this.budDirX[bi] = Math.cos(wallAng);
                  this.budDirY[bi] = Math.sin(wallAng);
                  this.budDirZ[bi] = 0;
                } else {
                  if (pat === 2) {
                    // Branching coral / mycelium / hydra fork
                    const fork = (curColSize % 2 === 0 ? 1 : -1) * 0.36;
                    placeAng = sockAng + fork;
                    childHead = placeAng;
                  } else if (pat === 3) {
                    // Polarity-matched hollow ring wedge (CCW <-> CW sockets only, zero wrong-side S-bends)
                    const hx = this.orgHeadingX[slot];
                    const hy = this.orgHeadingY[slot];
                    const parentAng = hx * hx + hy * hy > 1e-4 ? Math.atan2(hy, hx) : 0;
                    const cross = Math.cos(parentAng) * sy - Math.sin(parentAng) * sx;
                    const side = cross >= 0 ? 1 : -1;
                    this.budLinkPolarity[bi] = side;
                    const stepAng = (Math.PI * 2) / Math.max(4, maxColSize);
                    childHead = parentAng + side * stepAng;
                    placeAng = parentAng + side * (Math.PI * 0.5 + stepAng * 0.5);
                    placeDist = 38;
                  }
                  const dirX = Math.cos(placeAng);
                  const dirY = Math.sin(placeAng);
                  this.budIsRunner[bi] = 0;
                  this.budHeading[bi] = childHead;
                  this.budX[bi] = posX[openLinkIdx] + dirX * placeDist;
                  this.budY[bi] = posY[openLinkIdx] + dirY * placeDist;
                  this.budZ[bi] = clamp(posZ[openLinkIdx], 0.14 * D, 0.86 * D);
                  this.budDirX[bi] = dirX;
                  this.budDirY[bi] = dirY;
                  this.budDirZ[bi] = 0;
                }
              } else if (wantRunner) {
                // 35% Local Runner Offshoot: plant beside parent along uncrowded rock face
                this.budIsRunner[bi] = 1;
                this.budHeading[bi] = runnerAng;
                this.budX[bi] = runnerX;
                this.budY[bi] = runnerY;
                this.budZ[bi] = clamp(posZ[i] + dirZ * 18, 0.14 * D, 0.86 * D);
                this.budDirX[bi] = Math.cos(runnerAng);
                this.budDirY[bi] = Math.sin(runnerAng);
                this.budDirZ[bi] = dirZ;
              } else if (isAnchoredKelp) {
                // 65% Pelagic Spore Launch: fire outward into currents to colonize new caves/walls
                this.terrainField.sampleInto(posX[i], posY[i], W, H, this.terrainScratch);
                const outAng = Math.atan2(this.terrainScratch[2], this.terrainScratch[1]) + (Math.random() - 0.5) * 1.4;
                const dirX = Math.cos(outAng);
                const dirY = Math.sin(outAng);
                this.budIsRunner[bi] = 0;
                this.budHeading[bi] = outAng;
                this.budX[bi] = posX[i] + dirX * 132;
                this.budY[bi] = posY[i] + dirY * 132;
                this.budZ[bi] = clamp(posZ[i] + dirZ * 26, 0.14 * D, 0.86 * D);
                this.budDirX[bi] = dirX;
                this.budDirY[bi] = dirY;
                this.budDirZ[bi] = dirZ;
              } else {
                const hx = this.orgHeadingX[slot];
                const hy = this.orgHeadingY[slot];
                const hasHeading = hx * hx + hy * hy > 0.01;
                const ang = hasHeading
                  ? Math.atan2(-hy, -hx) + (Math.random() - 0.5) * 1.4
                  : Math.random() * Math.PI * 2;
                let dirX = Math.cos(ang);
                let dirY = Math.sin(ang);
                if (!isWrap) {
                  if (posX[i] < 180 && dirX < 0) dirX = -dirX;
                  else if (posX[i] > W - 180 && dirX > 0) dirX = -dirX;
                  if (posY[i] < 180 && dirY < 0) dirY = -dirY;
                  else if (posY[i] > H - 180 && dirY > 0) dirY = -dirY;
                }
                if (obstaclesEnabled) {
                  this.terrainField.sampleInto(posX[i] + dirX * 90, posY[i] + dirY * 90, W, H, this.terrainScratch);
                  if (this.terrainScratch[0] < 45) {
                    dirX = this.terrainScratch[1];
                    dirY = this.terrainScratch[2];
                  }
                }
                this.budIsRunner[bi] = 0;
                this.budHeading[bi] = Math.atan2(dirY, dirX);
                this.budX[bi] = posX[i] + dirX * 132;
                this.budY[bi] = posY[i] + dirY * 132;
                this.budZ[bi] = clamp(posZ[i] + dirZ * 26, 0.14 * D, 0.86 * D);
                this.budDirX[bi] = dirX;
                this.budDirY[bi] = dirY;
                this.budDirZ[bi] = dirZ;
              }
            }
          }

          if (energy[i] <= 0) {
            const wasDiatom = slot > 0 && this.orgSpec[slot] === 5;
            organismId[i] = 0;
            role[i] = ROLE_NUTRIENT;
            this.particleArchCode[i] = ARCH_NONE;
            this.particleOrgSlot[i] = 0;
            this.coreConnected[i] = 0;
            this.detachedTimer[i] = 0;
            energy[i] = wasDiatom ? 0.78 : 0.45;
            if (wasDiatom) {
              velZ[i] -= 45;
            }
            if (nutType >= 0) {
              type[i] = nutType;
            }
            this.removeBondsForParticle(i);
            this.coreConnectivityDirty = true;
          }
        }
      }

      if (shedNutrientCount > 0) {
        this.activeCount += shedNutrientCount;
        this.params.totalParticles = this.activeCount;
      }
    }

    // 3D Region Grab & Carry damped spring
    if (this.grabActive && this.grabCount > 0) {
      const kGrab = 1100;
      const cGrab = 24;
      for (let k = 0; k < this.grabCount; k++) {
        const idx = this.grabbedIndices[k];
        if (idx < 0 || idx >= this.activeCount) continue;
        let dx = this.grabTargetX + this.grabOffsetX[k] - posX[idx];
        let dy = this.grabTargetY + this.grabOffsetY[k] - posY[idx];
        const dz = this.grabZ + this.grabOffsetZ[k] - posZ[idx];
        if (isWrap) {
          if (dx > halfW) dx -= W;
          else if (dx < -halfW) dx += W;
          if (dy > halfH) dy -= H;
          else if (dy < -halfH) dy += H;
        }
        accX[idx] += clamp(dx * kGrab - velX[idx] * cGrab, -5500, 5500);
        accY[idx] += clamp(dy * kGrab - velY[idx] * cGrab, -5500, 5500);
        accZ[idx] += clamp(dz * kGrab - velZ[idx] * cGrab, -5500, 5500);
      }
    }

    // Integration & boundary containment
    const baseViscosityRaw = clamp(this.params.viscosity, 0.05, 0.95);
    const baseViscosity =
      Math.abs(temp - 25) > 0.01
        ? clamp(baseViscosityRaw * clamp(1.35 - 0.35 * (temp / 25), 0.55, 1.45), 0.05, 0.95)
        : baseViscosityRaw;
    const thermalJitter = temp > 30 ? (temp - 30) * 5.0 : 0;
    const jitterPhase = this.simTime * 19.0;
    const baseTHalf = 0.015 + (1.0 - baseViscosity) * (1.0 - baseViscosity) * 0.38;
    const baseMu = Math.pow(0.5, clampedDt / baseTHalf);
    if (biomesEnabled) {
      for (let b = 0; b < BIOME_COUNT; b++) {
        const bv = clamp(baseViscosity * BIOMES[b].viscosityMul, 0.05, 0.95);
        const bt = 0.015 + (1.0 - bv) * (1.0 - bv) * 0.38;
        this.muByBiome[b] = Math.pow(0.5, clampedDt / bt);
      }
    }

    const mz = 0.10 * D;
    const kz = Math.max(400, 1.5 * baseForceScale);
    const mxy = Math.min(0.5 * rMax, 0.08 * Math.min(W, H));
    const kxy = Math.max(400, 1.5 * baseForceScale);

    const integrateCount = this.activeCount;
    for (let i = 0; i < integrateCount; i++) {
      let ax = accX[i];
      let ay = accY[i];
      let az = accZ[i];
      if (thermalJitter > 0) {
        const ph = jitterPhase + i * 1.6180339 + seed[i] * 6.283185;
        ax += Math.sin(ph) * thermalJitter;
        ay += Math.cos(ph * 1.13) * thermalJitter;
        az += Math.sin(ph * 0.79) * thermalJitter * 0.6;
      }

      let x = posX[i];
      let y = posY[i];
      let z = posZ[i];

      if (mz > 0) {
        if (z < mz) {
          az += kz * ((mz - z) / mz);
        } else if (z > D - mz) {
          az -= kz * ((z - (D - mz)) / mz);
        }
      }

      if (!isWrap && mxy > 0) {
        if (x < mxy) {
          ax += kxy * ((mxy - x) / mxy);
        } else if (x > W - mxy) {
          ax -= kxy * ((x - (W - mxy)) / mxy);
        }
        if (y < mxy) {
          ay += kxy * ((mxy - y) / mxy);
        } else if (y > H - mxy) {
          ay -= kxy * ((y - (H - mxy)) / mxy);
        }
      }

      if (obstaclesEnabled && biomesEnabled) {
        const wd = this.particleWaterDepth[i];
        if (wd < 0.55) {
          const floorZ = ((0.55 - wd) / 0.55) * 0.46 * D;
          if (z < floorZ) {
            az += kz * 0.55 * ((floorZ - z) / Math.max(12, floorZ));
          }
        }
      }

      if (obstaclesEnabled && this.particleAnchored[i] === 0 && this.particleTerrainDist[i] < 16) {
        const push = ((16 - this.particleTerrainDist[i]) / 16) * 420;
        ax += this.particleTerrainNx[i] * push;
        ay += this.particleTerrainNy[i] * push;
      }

      const mu = biomesEnabled ? this.muByBiome[particleBiome[i]] : baseMu;
      let vx = velX[i] * mu + ax * clampedDt;
      let vy = velY[i] * mu + ay * clampedDt;
      let vz = velZ[i] * mu + az * clampedDt;

      x += vx * clampedDt;
      y += vy * clampedDt;
      z += vz * clampedDt;

      if (obstaclesEnabled && this.particleTerrainDist[i] < 48) {
        this.terrainField.sampleInto(x, y, W, H, this.terrainScratch);
        if (this.terrainScratch[0] < 7) {
          const nx = this.terrainScratch[1];
          const ny = this.terrainScratch[2];
          const push = 7 - this.terrainScratch[0];
          x += nx * push;
          y += ny * push;
          const vn = vx * nx + vy * ny;
          if (vn < 0) {
            vx -= 1.35 * vn * nx;
            vy -= 1.35 * vn * ny;
          }
        }
      }

      if (isWrap) {
        x = wrapCoord(x, W);
        y = wrapCoord(y, H);
      } else {
        if (x < 0) {
          x = 0;
          if (vx < 0) vx = -0.5 * vx;
        } else if (x > W) {
          x = maxX;
          if (vx > 0) vx = -0.5 * vx;
        }
        if (y < 0) {
          y = 0;
          if (vy < 0) vy = -0.5 * vy;
        } else if (y > H) {
          y = maxY;
          if (vy > 0) vy = -0.5 * vy;
        }
      }

      if (z < 0) {
        z = 0;
        if (vz < 0) vz = -0.5 * vz;
      } else if (z > D) {
        z = maxZ;
        if (vz > 0) vz = -0.5 * vz;
      }

      posX[i] = x;
      posY[i] = y;
      posZ[i] = z;
      if (isWrap) {
        if (posX[i] >= W) posX[i] = 0;
        if (posY[i] >= H) posY[i] = 0;
      } else {
        if (posX[i] > W) posX[i] = maxX;
        if (posY[i] > H) posY[i] = maxY;
      }
      if (posZ[i] > D) posZ[i] = maxZ;
      velX[i] = vx;
      velY[i] = vy;
      velZ[i] = vz;
    }

    if (bioEnabled) {
      // Non-destructive carrying-capacity homeostasis: recycle nutrients first, age oldest cells,
      // and only apply proportional overflow drain when well above cap (e.g. user lowers slider).
      this.homeostasisTimer += clampedDt;
      if (this.homeostasisTimer >= 0.45) {
        this.homeostasisTimer = 0;
        this.lastFreeNutrientCount = freeNutrientCount;
        if (this.activeCount > cap * 1.01) {
          let toCull = Math.min(110, this.activeCount - cap);
          const allowFresh = this.activeCount > cap * 1.08;
          for (let i = 0; i < integrateCount && toCull > 0; i++) {
            if (
              organismId[i] === 0 &&
              role[i] === ROLE_NUTRIENT &&
              pendingRemove[i] === 0 &&
              (allowFresh || this.detachedTimer[i] > 12.0)
            ) {
              pendingRemove[i] = 1;
              toCull--;
            }
          }
        }
        if (this.activeCount > cap * 1.03) {
          const hi = this.highestOrgSlot;
          for (let s = 1; s <= hi; s++) {
            if (this.orgUsed[s] !== 0) this.orgAge[s] += 12.0;
          }
        }
        if (this.activeCount > cap * 1.08) {
          const excessRatio = clamp((this.activeCount - cap) / Math.max(200, cap * 0.5), 0.1, 2.0);
          const drain = 0.26 * excessRatio;
          for (let i = 0; i < integrateCount; i++) {
            if (organismId[i] > 0 && pendingRemove[i] === 0) {
              energy[i] -= drain;
            }
          }
        }
      }

      let anyRemoved = false;
      for (let i = 0; i < integrateCount; i++) {
        if (pendingRemove[i] !== 0) {
          anyRemoved = true;
          break;
        }
      }
      if (anyRemoved) {
        this.compactMarkedParticles(pendingRemove);
      }

      // Bud mutated daughter genomes launched cleanly away from the parent
      for (let b = 0; b < this.pendingBudCount; b++) {
        const parentSlot = this.budParentSlot[b];
        const parentGenome = parentSlot > 0 ? this.orgGenomes[parentSlot] : null;
        if (!parentGenome) continue;
        const dx = this.budDirX[b];
        const dy = this.budDirY[b];
        const dz = this.budDirZ[b];
        const isRunner = this.budIsRunner[b] !== 0;
        const isColonial = this.budIsColonial[b] !== 0;
        const parentLinkIdx = isColonial ? this.budParentLinkIdx[b] : -1;
        const isAnchoredSpore =
          !isRunner &&
          !isColonial &&
          this.orgHasAnchor[parentSlot] !== 0 &&
          this.orgAnchoredCount[parentSlot] > 0;
        const launchSpeed = isRunner ? 30 : isColonial ? 0 : isAnchoredSpore ? 580 : 620;
        const headingAngle = this.budHeading[b];
        const parentOrgId = this.orgIdBySlot[parentSlot];
        const templateGenome = this.extractLiveParentGenome(parentSlot, parentOrgId, parentGenome);
        const mateSlot = this.budMateSlot[b];
        const mateGenome =
          !isColonial &&
          mateSlot > 0 &&
          this.orgUsed[mateSlot] !== 0 &&
          this.orgRace[mateSlot] === parentGenome.race
            ? this.orgGenomes[mateSlot]
            : null;
        let childGenome: OrganismGenome;
        if (mateGenome) {
          const crossed = crossoverGenomes(templateGenome, mateGenome);
          childGenome = mutateGenome(crossed, effectiveMutRate * 0.7);
          this.crossoverCount++;
          if (parentGenome.lineageId !== mateGenome.lineageId) {
            childGenome.lineageId = this.nextLineageId++;
            childGenome.name = parentGenome.isCustom
              ? `${parentGenome.name} ×`
              : makeSpeciatedName(childGenome);
          }
        } else {
          childGenome = mutateGenome(templateGenome, isColonial ? effectiveMutRate * 0.35 : effectiveMutRate);
          if (isColonial) {
            // Preserve clonal lineage & pattern across cells budding in place within the same multicellular body
            childGenome.lineageId = parentGenome.lineageId;
          } else if (
            childGenome.mutationCount > 0 &&
            (classifyGenomePhenotype(childGenome) !== classifyGenomePhenotype(parentGenome) ||
              Math.floor(childGenome.mutationCount / 5) > Math.floor(parentGenome.mutationCount / 5))
          ) {
            // Speciation: assign a new lineage & descriptive name when phenotype shifts or every 5 cumulative mutations
            childGenome.lineageId = this.nextLineageId++;
            childGenome.name = parentGenome.isCustom
              ? `${parentGenome.name} · II`
              : makeSpeciatedName(childGenome);
          }
        }
        const initVx =
          isColonial && parentLinkIdx >= 0 && parentLinkIdx < this.activeCount
            ? velX[parentLinkIdx]
            : dx * launchSpeed;
        const initVy =
          isColonial && parentLinkIdx >= 0 && parentLinkIdx < this.activeCount
            ? velY[parentLinkIdx]
            : dy * launchSpeed;
        const childBaseIdx = this.activeCount;
        const childOrg = this.spawnGenome(
          childGenome,
          this.budX[b],
          this.budY[b],
          this.budZ[b],
          initVx,
          initVy,
          isRunner || isColonial ? 0 : dz * 160,
          headingAngle,
          parentOrgId,
          isAnchoredSpore,
          isColonial
        );
        if (childOrg > 0 && this.orgUsed[parentSlot] !== 0) {
          this.orgOffspring[parentSlot]++;
          const childEndIdx = this.activeCount;
          let childSlot = 0;
          if (childEndIdx > childBaseIdx) {
            childSlot = this.particleOrgSlot[childBaseIdx];
          }
          // Immediate socket weld for in-place multicellular budding (opposite polarity for rings)
          if (
            isColonial &&
            parentLinkIdx >= 0 &&
            parentLinkIdx < childBaseIdx &&
            this.buffers.organismId[parentLinkIdx] === parentOrgId &&
            this.buffers.role[parentLinkIdx] === ROLE_LINK &&
            this.particleColonyBonds[parentLinkIdx] === 0 &&
            this.activeBondCount < MAX_BONDS
          ) {
            const budPol = this.budLinkPolarity[b];
            const isRingBud = this.orgColonyPattern[parentSlot] === 3 && budPol !== 0;
            const cHx = Math.cos(headingAngle);
            const cHy = Math.sin(headingAngle);
            let cCx = 0;
            let cCy = 0;
            const cCount = Math.max(1, childEndIdx - childBaseIdx);
            for (let k = childBaseIdx; k < childEndIdx; k++) {
              cCx += posX[k];
              cCy += posY[k];
            }
            cCx /= cCount;
            cCy /= cCount;

            const pLx = posX[parentLinkIdx];
            const pLy = posY[parentLinkIdx];
            let bestChildLink = -1;
            let bestD2 = Infinity;
            for (let k = childBaseIdx; k < childEndIdx; k++) {
              if (this.buffers.role[k] === ROLE_LINK && this.particleColonyBonds[k] === 0) {
                if (isRingBud) {
                  const cCross = cHx * (posY[k] - cCy) - cHy * (posX[k] - cCx);
                  if (cCross * budPol >= 0) continue; // require opposite polarity socket
                }
                const ldx = posX[k] - pLx;
                const ldy = posY[k] - pLy;
                const d2 = ldx * ldx + ldy * ldy;
                if (d2 < bestD2) {
                  bestD2 = d2;
                  bestChildLink = k;
                }
              }
            }
            if (bestChildLink >= 0 && this.addBondInternal(parentLinkIdx, bestChildLink, 28, 360)) {
              this.particleColonyBonds[parentLinkIdx] = 1;
              this.particleColonyBonds[bestChildLink] = 1;
              if (this.orgColonyBonds[parentSlot] < 255) this.orgColonyBonds[parentSlot]++;
              if (childSlot > 0 && this.orgColonyBonds[childSlot] < 255) this.orgColonyBonds[childSlot]++;
              const newSize = Math.min(255, Math.max(1, this.orgColonySize[parentSlot]) + 1);
              const rootSlot = this.orgColonyRoot[parentSlot] || parentSlot;
              this.orgColonySize[parentSlot] = newSize;
              if (childSlot > 0) {
                this.orgColonySize[childSlot] = newSize;
                this.orgColonyRoot[childSlot] = rootSlot;
              }
              this.coreConnectivityDirty = true;

              // Auto-close completed/near-complete ring onto opposite-polarity open tip
              const maxSz = Math.max(4, this.orgColonyMaxSize[parentSlot] || 5);
              if (isRingBud && newSize >= maxSz - 1 && this.activeBondCount < MAX_BONDS) {
                let childOtherLink = -1;
                for (let k = childBaseIdx; k < childEndIdx; k++) {
                  if (k !== bestChildLink && this.buffers.role[k] === ROLE_LINK && this.particleColonyBonds[k] === 0) {
                    childOtherLink = k;
                    break;
                  }
                }
                if (childOtherLink >= 0) {
                  const ox = posX[childOtherLink];
                  const oy = posY[childOtherLink];
                  let bestTip = -1;
                  let tipBestD2 = 120 * 120;
                  for (let k = 0; k < childBaseIdx; k++) {
                    if (this.buffers.role[k] !== ROLE_LINK || this.particleColonyBonds[k] !== 0) continue;
                    const sK = this.particleOrgSlot[k];
                    if (sK <= 0 || sK === parentSlot || sK === childSlot) continue;
                    if ((this.orgColonyRoot[sK] || sK) !== rootSlot) continue;
                    const dK = Math.max(1, this.orgDotCount[sK]);
                    const kCx = this.orgCenterX[sK] / dK;
                    const kCy = this.orgCenterY[sK] / dK;
                    const kCross = this.orgHeadingX[sK] * (posY[k] - kCy) - this.orgHeadingY[sK] * (posX[k] - kCx);
                    if (kCross * budPol <= 0) continue; // tip must have opposite polarity to childOtherLink
                    const tdx = posX[k] - ox;
                    const tdy = posY[k] - oy;
                    const td2 = tdx * tdx + tdy * tdy;
                    if (td2 < tipBestD2) {
                      tipBestD2 = td2;
                      bestTip = k;
                    }
                  }
                  if (bestTip >= 0 && this.addBondInternal(childOtherLink, bestTip, 28, 340)) {
                    this.particleColonyBonds[childOtherLink] = 1;
                    this.particleColonyBonds[bestTip] = 1;
                    const tipSlot = this.particleOrgSlot[bestTip];
                    if (childSlot > 0 && this.orgColonyBonds[childSlot] < 255) this.orgColonyBonds[childSlot]++;
                    if (tipSlot > 0 && this.orgColonyBonds[tipSlot] < 255) this.orgColonyBonds[tipSlot]++;
                  }
                }
              }
            }
          }
          const imm = this.orgImmuneStrain[parentSlot];
          const pro = this.orgProphageStrain[parentSlot];
          const proRace = this.orgProphageTargetRace[parentSlot];
          if (childSlot > 0 && (imm > 0 || pro > 0)) {
            if (imm > 0) this.orgImmuneStrain[childSlot] = imm;
            // 92% vertical transmission of dormant temperate prophage to daughters
            if (pro > 0 && Math.random() < 0.92) {
              this.orgProphageStrain[childSlot] = pro;
              this.orgProphageTargetRace[childSlot] = proRace;
            }
          }
          if (!isRunner && !isColonial && parentOrgId > 0) {
            const pOrgIds = this.buffers.organismId;
            for (let k = 0; k < this.activeCount; k++) {
              if (pOrgIds[k] === parentOrgId) {
                velX[k] -= dx * 120;
                velY[k] -= dy * 120;
              }
            }
          }
        }
      }
      this.pendingBudCount = 0;

      // Thermal Vent & Tidal Gate upwelling
      if (biomesEnabled && nutType >= 0) {
        this.ventTimer += clampedDt;
        if (this.ventTimer >= 3.2) {
          this.ventTimer = 0;
          const zones = getBiomeZonesForMap(this.activeMapId);
          const ventBatch = Math.round(5 * nutRich * resourceFactor);
          const tidalBatch =
            this.activeMapId === 'tidal-atoll' ? Math.round(3 * nutRich * resourceFactor) : 0;
          if (this.activeCount < Math.min(MAX_PARTICLES - 120, cap * 0.90)) {
            for (let zIdx = 0; zIdx < zones.length; zIdx++) {
              const z = zones[zIdx];
              if (z.biomeId === BIOME_VENT && ventBatch > 0) {
                this.spawnOrganism(
                  'nutrient-cloud',
                  z.nx * W,
                  z.ny * H,
                  (0.25 + Math.random() * 0.5) * D,
                  ventBatch
                );
              } else if (z.biomeId === BIOME_CURRENT && tidalBatch > 0) {
                this.spawnOrganism(
                  'nutrient-cloud',
                  z.nx * W,
                  z.ny * H,
                  (0.25 + Math.random() * 0.5) * D,
                  tidalBatch
                );
              }
            }
          }
        }
      }

      this.nutrientCheckTimer += clampedDt;
      if (this.nutrientCheckTimer >= 2.5) {
        this.nutrientCheckTimer = 0;
        const targetFree = Math.round(Math.min(380, cap * 0.075) * nutRich);
        const ambientBatch = Math.round(20 * nutRich * resourceFactor);
        if (
          nutType >= 0 &&
          ambientBatch > 0 &&
          freeNutrientCount < targetFree &&
          this.activeCount < Math.min(MAX_PARTICLES - 50, cap * 0.90)
        ) {
          this.spawnOrganism(
            'nutrient-cloud',
            Math.random() * W,
            Math.random() * H,
            (0.18 + Math.random() * 0.64) * D,
            ambientBatch
          );
        }
        this.recountOrganisms();
        // Long-run ecological refuge safeguard (only for races included in the current world!)
        if (
          biomesEnabled &&
          nutRich > 0.1 &&
          this.allowedRefugeMask !== 0 &&
          this.cachedOrganismCount >= 8 &&
          this.activeCount < Math.min(MAX_PARTICLES - 30, cap * 0.92)
        ) {
          const refugeZones = getBiomeZonesForMap(this.activeMapId);
          for (let r = 0; r < RACE_COUNT; r++) {
            if ((this.allowedRefugeMask & (1 << r)) === 0) {
              this.raceExtinctTimer[r] = 0;
              continue;
            }
            if (this.raceCounts[r] > 0) {
              this.raceExtinctTimer[r] = 0;
              continue;
            }
            this.raceExtinctTimer[r] += 2.5;
            if (this.raceExtinctTimer[r] >= 25.0) {
              this.raceExtinctTimer[r] = 0;
              const targetBiome =
                r === RACE_PLANT || r === RACE_PROTIST
                  ? BIOME_SHALLOWS
                  : r === RACE_ARCHAEA
                    ? BIOME_VENT
                    : r === RACE_BACTERIA || r === RACE_ANIMAL
                      ? BIOME_TRENCH
                      : -1;
              const starterIdx =
                r === RACE_PLANT
                  ? 0
                  : r === RACE_ARCHAEA
                    ? 1
                    : r === RACE_FUNGI
                      ? 2
                      : r === RACE_BACTERIA
                        ? 3
                        : r === RACE_PROTIST
                          ? 8
                          : 4;
              let sx = (0.2 + Math.random() * 0.6) * W;
              let sy = (0.2 + Math.random() * 0.6) * H;
              if (targetBiome >= 0) {
                let matchCount = 0;
                for (let zIdx = 0; zIdx < refugeZones.length; zIdx++) {
                  if (refugeZones[zIdx].biomeId === targetBiome) matchCount++;
                }
                if (matchCount > 0) {
                  let pick = Math.floor(Math.random() * matchCount);
                  for (let zIdx = 0; zIdx < refugeZones.length; zIdx++) {
                    const z = refugeZones[zIdx];
                    if (z.biomeId !== targetBiome) continue;
                    if (pick-- === 0) {
                      sx = z.nx * W + gaussianJitter() * (z.radius * W * 0.45);
                      sy = z.ny * H + gaussianJitter() * (z.radius * H * 0.45);
                      break;
                    }
                  }
                }
              }
              this.spawnGenome(STARTER_GENOMES[starterIdx], sx, sy, (0.2 + Math.random() * 0.6) * D);
            }
          }
        }
      }

      this.histTimer += clampedDt;
      if (this.histTimer >= 1.5) {
        this.histTimer = 0;
        this.recountOrganisms();
        this.recordHistorySample();
      }

      // Acellular Lytic Phage Virus Update (drift, adsorption, hijacking, immunity & lysis burst)
      if (this.params.virusesEnabled) {
        this.stepViruses(clampedDt, W, H, D, isWrap, biomesEnabled, obstaclesEnabled, currentStrength, temp, lightExp, nutType);
      } else {
        this.particleInfected.fill(0, 0, this.activeCount);
        this.cachedInfectedCount = 0;
      }
    }

    if (typeof performance !== 'undefined') {
      this.lastStepMs = performance.now() - tStart;
    }
  }

  private isFreshKinPair(orgI: number, orgJ: number, slotI: number, slotJ: number): boolean {
    return (
      (slotJ > 0 &&
        this.orgParentId[slotJ] === orgI &&
        this.orgAge[slotJ] < 3.0 &&
        this.orgColonialKin[slotJ] === 0) ||
      (slotI > 0 &&
        this.orgParentId[slotI] === orgJ &&
        this.orgAge[slotI] < 3.0 &&
        this.orgColonialKin[slotI] === 0)
    );
  }

  private refreshCoreConnectivity(): void {
    const n = this.activeCount;
    const { organismId, role, energy } = this.buffers;
    const pendingRemove = this.pendingRemove;
    const coreConnected = this.coreConnected;
    const adjHead = this.adjHead;
    const adjTo = this.adjTo;
    const adjNext = this.adjNext;
    const bfsQueue = this.bfsQueue;

    coreConnected.fill(0, 0, n);
    adjHead.fill(-1, 0, n);

    let edgeCursor = 0;
    const bc = this.activeBondCount;
    for (let bi = 0; bi < bc; bi++) {
      const a = this.bondA[bi];
      const b = this.bondB[bi];
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      if (edgeCursor + 2 > adjTo.length) break;
      adjTo[edgeCursor] = b;
      adjNext[edgeCursor] = adjHead[a];
      adjHead[a] = edgeCursor++;

      adjTo[edgeCursor] = a;
      adjNext[edgeCursor] = adjHead[b];
      adjHead[b] = edgeCursor++;
    }

    let qHead = 0;
    let qTail = 0;
    for (let i = 0; i < n; i++) {
      if (organismId[i] > 0 && role[i] === ROLE_CORE && pendingRemove[i] === 0 && energy[i] > 0) {
        coreConnected[i] = 1;
        bfsQueue[qTail++] = i;
      }
    }

    while (qHead < qTail) {
      const u = bfsQueue[qHead++];
      let e = adjHead[u];
      while (e !== -1) {
        const v = adjTo[e];
        if (coreConnected[v] === 0 && organismId[v] > 0 && pendingRemove[v] === 0) {
          coreConnected[v] = 1;
          bfsQueue[qTail++] = v;
        }
        e = adjNext[e];
      }
    }

    this.coreConnectivityDirty = false;
    this.coreCheckTimer = 0;
  }

  private extractLiveParentGenome(
    parentSlot: number,
    parentOrgId: number,
    fallback: OrganismGenome
  ): OrganismGenome {
    if (parentOrgId <= 0) return fallback;
    const n = this.activeCount;
    const { posX, posY, posZ, role, organismId } = this.buffers;
    const coreConnected = this.coreConnected;
    const nodeIdx = this.liveNodeIdx;
    const nodeMap = this.liveNodeMap;
    nodeMap.clear();

    let count = 0;
    let hasCore = false;
    for (let i = 0; i < n; i++) {
      if (organismId[i] === parentOrgId && coreConnected[i] !== 0) {
        if (count >= 22) return fallback;
        nodeIdx[count] = i;
        nodeMap.set(i, count);
        if (role[i] === ROLE_CORE) hasCore = true;
        count++;
      }
    }
    if (count < 5 || !hasCore) return fallback;

    const W = this.sW || this.worldWidth;
    const H = this.sH || this.worldHeight;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.sIsWrap;

    const refIdx = nodeIdx[0];
    const refX = posX[refIdx];
    const refY = posY[refIdx];
    const refZ = posZ[refIdx];
    let sumDx = 0;
    let sumDy = 0;
    let sumDz = 0;
    for (let k = 0; k < count; k++) {
      const idx = nodeIdx[k];
      let dx = posX[idx] - refX;
      let dy = posY[idx] - refY;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      sumDx += dx;
      sumDy += dy;
      sumDz += posZ[idx] - refZ;
    }
    const cx = sumDx / count;
    const cy = sumDy / count;
    const cz = sumDz / count;

    const hx = this.orgHeadingX[parentSlot];
    const hy = this.orgHeadingY[parentSlot];
    const hLen = Math.hypot(hx, hy);
    const cosH = hLen > 1e-4 ? hx / hLen : 1;
    const sinH = hLen > 1e-4 ? hy / hLen : 0;

    // Divide out pre-division swelling (orgGrowthScale) so daughter genomes never ratchet larger!
    const invGrow = 1 / Math.max(1.0, this.orgGrowthScale[parentSlot]);
    const nodes = new Array<OrganismGenome['nodes'][number]>(count);
    for (let k = 0; k < count; k++) {
      const idx = nodeIdx[k];
      let dx = posX[idx] - refX;
      let dy = posY[idx] - refY;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      dx -= cx;
      dy -= cy;
      const dz = posZ[idx] - refZ - cz;
      // De-rotate by parent heading & undo pre-division swelling
      const lx = (dx * cosH + dy * sinH) * invGrow;
      const ly = (-dx * sinH + dy * cosH) * invGrow;
      nodes[k] = {
        dx: lx,
        dy: ly,
        dz: clamp(dz * invGrow, -20, 20),
        role: role[idx],
      };
    }

    const edges: OrganismGenome['edges'] = [];
    const baseStiff = Math.max(220, fallback.traits.stiffnessBase);
    for (let bi = 0; bi < this.activeBondCount; bi++) {
      const a = this.bondA[bi];
      const b = this.bondB[bi];
      if (organismId[a] !== parentOrgId || organismId[b] !== parentOrgId) continue;
      const ma = nodeMap.get(a);
      const mb = nodeMap.get(b);
      if (ma === undefined || mb === undefined || ma === mb) continue;
      edges.push([ma, mb, clamp(this.bondStiffness[bi] / baseStiff, 0.5, 1.4)]);
    }
    if (edges.length < 4) return fallback;

    // 2 fast edge-relaxation passes prevent stretched single-dot spikes from inheriting
    for (let pass = 0; pass < 2; pass++) {
      for (let ei = 0; ei < edges.length; ei++) {
        const na = nodes[edges[ei][0]];
        const nb = nodes[edges[ei][1]];
        const edx = nb.dx - na.dx;
        const edy = nb.dy - na.dy;
        const dist = Math.hypot(edx, edy);
        if (dist > 54 && dist > 1e-4) {
          const pull = (dist - 50) * 0.45 / dist;
          na.dx += edx * pull;
          na.dy += edy * pull;
          nb.dx -= edx * pull;
          nb.dy -= edy * pull;
        } else if (dist < 18 && dist > 1e-4) {
          const push = (20 - dist) * 0.4 / dist;
          na.dx -= edx * push;
          na.dy -= edy * push;
          nb.dx += edx * push;
          nb.dy += edy * push;
        }
      }
    }

    // Re-center and enforce circular body radius cap (<= 64) instead of square ±90 clamp
    let mx = 0;
    let my = 0;
    for (let k = 0; k < count; k++) {
      mx += nodes[k].dx;
      my += nodes[k].dy;
    }
    mx /= count;
    my /= count;
    let maxR = 0;
    for (let k = 0; k < count; k++) {
      nodes[k].dx -= mx;
      nodes[k].dy -= my;
      const r = Math.hypot(nodes[k].dx, nodes[k].dy);
      if (r > maxR) maxR = r;
    }
    if (maxR > 64) {
      const sCap = 64 / maxR;
      for (let k = 0; k < count; k++) {
        nodes[k].dx *= sCap;
        nodes[k].dy *= sCap;
        nodes[k].dz *= sCap;
      }
    }

    const live: OrganismGenome = {
      id: fallback.id,
      name: fallback.name,
      race: fallback.race,
      lineageId: fallback.lineageId,
      generation: fallback.generation,
      mutationCount: fallback.mutationCount,
      isCustom: fallback.isCustom,
      specialization: fallback.specialization ?? specNameFromCode(this.orgSpec[parentSlot]),
      colonyPattern: fallback.colonyPattern ?? colonyPatternFromCode(this.orgColonyPattern[parentSlot]),
      colonyMaxSize: fallback.colonyMaxSize ?? (this.orgColonyMaxSize[parentSlot] || 5),
      symbiontMask: this.orgSymbiontMask[parentSlot] ?? fallback.symbiontMask ?? 0,
      nodes,
      edges,
      traits: { ...fallback.traits },
      brain: resolveGenomeBrain(fallback),
    };
    return validateGenome(live).valid ? live : fallback;
  }

  private tryEndosymbiosis(
    slotI: number,
    orgI: number,
    raceI: number,
    roleJ: number,
    x: number,
    y: number,
    z: number
  ): boolean {
    if (slotI <= 0 || orgI <= 0) return false;
    const bit = getExclusiveRoleBit(roleJ);
    if (bit === 0) return false;
    if (ROLE_NATIVE_RACE[roleJ] === raceI) return false;
    const currentMask = this.orgSymbiontMask[slotI];
    if ((currentMask & bit) !== 0) return false;
    if (countSymbiontBits(currentMask) >= 2) return false;
    const hasVac =
      this.orgHasVacuole[slotI] !== 0 &&
      isRoleFunctionalForOrganism(ROLE_VACUOLE, raceI, currentMask);
    const chance = (0.04 + this.sEffectiveMutRate * 0.08) * (hasVac ? 3.0 : 1.0);
    if (Math.random() >= chance) return false;

    const nextMask = currentMask | bit;
    this.orgSymbiontMask[slotI] = nextMask;
    this.endosymbiosisCount++;
    if (roleJ === ROLE_TOXIN) this.orgHasToxin[slotI] = 1;
    else if (roleJ === ROLE_VACUOLE) this.orgHasVacuole[slotI] = 1;
    else if (roleJ === ROLE_SYNAPSE) this.orgHasSynapse[slotI] = 1;
    const g = this.orgGenomes[slotI];
    if (g) {
      g.symbiontMask = nextMask;
      g.lineageId = this.nextLineageId++;
      this.orgLineageId[slotI] = g.lineageId;
      g.name = makeSpeciatedName(g);
    }

    // Convert one non-Core Membrane particle on the living host into the assimilated organelle
    const { organismId, role, type } = this.buffers;
    let convertIdx = -1;
    for (let k = 0; k < this.activeCount; k++) {
      if (organismId[k] !== orgI) continue;
      if (role[k] === ROLE_MEMBRANE) {
        convertIdx = k;
        break;
      }
      if (convertIdx < 0 && role[k] !== ROLE_CORE && role[k] !== ROLE_MOUTH) {
        convertIdx = k;
      }
    }
    if (convertIdx >= 0) {
      role[convertIdx] = roleJ;
      const tSlot = this.findTypeForSlot(roleJ);
      if (tSlot >= 0) type[convertIdx] = tSlot;
    }

    this.emitBiteBurst(x, y, z, 0.45, 4.0);
    return true;
  }

  public spawnVirus(
    x?: number,
    y?: number,
    targetRace?: RaceId,
    count = 12,
    kind: VirusKind = 'lytic'
  ): number {
    if (!this.params.bioEnabled) return 0;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    let raceId: RaceId = targetRace ?? RACE_PLANT;
    if (targetRace === undefined) {
      let bestCount = -1;
      for (let r = 0; r < RACE_COUNT; r++) {
        if (this.raceCounts[r] > bestCount) {
          bestCount = this.raceCounts[r];
          raceId = r as RaceId;
        }
      }
    }
    let cx = x !== undefined ? x : W * 0.5;
    let cy = y !== undefined ? y : H * 0.5;
    if (this.params.obstaclesEnabled) {
      this.terrainField.findOpenSpot(cx, cy, 24, W, H, this.openSpotScratch);
      cx = this.openSpotScratch[0];
      cy = this.openSpotScratch[1];
    }
    const kindCode = kind === 'temperate' ? 1 : 0;
    const strain = this.nextViralStrainId++;
    let spawned = 0;
    const cz = D * 0.5;
    const virionCap = clamp(Math.round(this.params.maxVirions ?? MAX_VIRIONS), 0, MAX_VIRIONS);
    for (let k = 0; k < count && this.activeVirionCount < virionCap; k++) {
      const v = this.activeVirionCount++;
      const ang = (k / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 45 + Math.random() * 50;
      let px = cx + Math.cos(ang) * (10 + Math.random() * 18);
      let py = cy + Math.sin(ang) * (10 + Math.random() * 18);
      if (this.params.obstaclesEnabled) {
        this.terrainField.findOpenSpot(px, py, 14, W, H, this.openSpotScratch);
        px = this.openSpotScratch[0];
        py = this.openSpotScratch[1];
      }
      this.virionX[v] = clamp(px, 0, this.maxFloat32X);
      this.virionY[v] = clamp(py, 0, this.maxFloat32Y);
      this.virionZ[v] = clamp(cz + (Math.random() - 0.5) * D * 0.32, 0.08 * D, 0.92 * D);
      this.virionVx[v] = Math.cos(ang) * spd;
      this.virionVy[v] = Math.sin(ang) * spd;
      this.virionAge[v] = 0;
      this.virionMaxAge[v] = 38 + Math.random() * 18;
      this.virionTargetRace[v] = raceId;
      this.virionKind[v] = kindCode;
      this.virionStrain[v] = strain;
      spawned++;
    }
    if (spawned > 0) {
      this.emitBiteBurst(cx, cy, cz, 0.36, kindCode === 1 ? 4.0 : 5.0);
    }
    return spawned;
  }

  public launchCustomWorld(config: WorldSetupConfig): void {
    this.endGrab();
    this.activeCount = 0;
    this.activeBondCount = 0;
    this.orgUsed.fill(0);
    this.orgIdBySlot.fill(0);
    this.orgParentId.fill(0);
    this.orgAnchoredCount.fill(0);
    this.orgHasAnchor.fill(0);
    this.orgHasMuscles.fill(0);
    this.orgHasLink.fill(0);
    this.orgHasToxin.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgSymbiontMask.fill(0);
    this.orgViralResist.fill(0.15);
    this.orgInfectedStrain.fill(0);
    this.orgInfectionLoad.fill(0);
    this.orgInfectedTargetRace.fill(0);
    this.orgInfectedKind.fill(0);
    this.orgProphageStrain.fill(0);
    this.orgProphageTargetRace.fill(0);
    this.orgImmuneStrain.fill(0);
    this.orgSpec.fill(0);
    this.particleInfected.fill(0);
    this.activeVirionCount = 0;
    this.viralEmergenceTimer = 0;
    this.cachedInfectedCount = 0;
    this.endosymbiosisCount = 0;
    this.orgLineageId.fill(0);
    this.orgColonyBonds.fill(0);
    this.orgHasVacuole.fill(0);
    this.orgHasSynapse.fill(0);
    this.orgColonyPattern.fill(0);
    this.orgColonyMaxSize.fill(1);
    this.orgColonySize.fill(1);
    this.orgColonyRoot.fill(0);
    this.orgGrowthScale.fill(1.0);
    this.orgColonialKin.fill(0);
    this.orgLaunchedSpore.fill(0);
    this.orgLunge.fill(0);
    this.orgSightX.fill(0);
    this.orgSightY.fill(0);
    this.orgSightZ.fill(0);
    this.orgEvadeX.fill(0);
    this.orgEvadeY.fill(0);
    this.sightTimer = 0;
    this.orgMateSlot.fill(0);
    this.orgGenomes.fill(null);
    this.coreConnected.fill(0);
    this.detachedTimer.fill(0);
    this.particleFlash.fill(0);
    this.biteBurstCount = 0;
    this.particleColonyBonds.fill(0);
    this.coreConnectivityDirty = true;
    this.pendingLinkCount = 0;
    this.raceCounts.fill(0);
    this.raceExtinctTimer.fill(0);
    this.cachedOrganismCount = 0;
    this.cachedLineageCount = 0;
    this.highestOrgSlot = 0;
    this.homeostasisTimer = 0;
    this.shedTimer = 0;
    this.lastFreeNutrientCount = 0;
    this.simTime = 0;
    this.cycleTime = 0;
    this.histHead = 0;
    this.histCount = 0;
    this.histTimer = 0;
    this.crossoverCount = 0;

    this.params.bioEnabled = true;
    this.params.carryingCapacity = clamp(Math.round(config.carryingCapacity), 500, MAX_PARTICLES);
    this.params.virusesEnabled = config.virusesEnabled;
    this.params.maxVirions = clamp(Math.round(config.maxVirions ?? MAX_VIRIONS), 0, MAX_VIRIONS);
    this.activePresetId = 'ecosystem';
    this.setMap(normalizeMapId(config.mapId));
    const mapEnv = getMapEnvDefaults(this.activeMapId);
    this.params.temperature = mapEnv.temperature;
    this.params.lightExposure = mapEnv.lightExposure;
    this.params.toxicity = mapEnv.toxicity;

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const obstaclesEnabled = this.params.obstaclesEnabled;
    const catalog = [...ALL_CATALOG_GENOMES, ...this.customGenomes];
    const tmpSpot = new Float32Array(3);
    const mapZones = getBiomeZonesForMap(this.activeMapId);
    const anchorHints = getAnchorHintsForMap(this.activeMapId);

    let refugeMask = 0;
    for (const entry of config.species) {
      if (entry.count > 0) {
        const g = catalog.find((item) => item.id === entry.genomeId);
        if (g) refugeMask |= 1 << g.race;
      }
    }
    this.allowedRefugeMask = refugeMask;

    const pickOpen = (): { x: number; y: number; z: number } => {
      let x = (0.1 + Math.random() * 0.8) * W;
      let y = (0.1 + Math.random() * 0.8) * H;
      if (obstaclesEnabled) {
        this.terrainField.findOpenSpot(x, y, 52, W, H, this.openSpotScratch);
        x = this.openSpotScratch[0];
        y = this.openSpotScratch[1];
      }
      return { x, y, z: (0.18 + Math.random() * 0.64) * D };
    };

    const pickBiome = (biomeId: number): { x: number; y: number; z: number } => {
      let match = 0;
      for (let z = 0; z < mapZones.length; z++) {
        if (mapZones[z].biomeId === biomeId) match++;
      }
      if (match === 0) return pickOpen();
      let pick = Math.floor(Math.random() * match);
      for (let z = 0; z < mapZones.length; z++) {
        const s = mapZones[z];
        if (s.biomeId !== biomeId) continue;
        if (pick-- === 0) {
          let x = s.nx * W + gaussianJitter() * (s.radius * W * 0.5);
          let y = s.ny * H + gaussianJitter() * (s.radius * H * 0.5);
          if (obstaclesEnabled) {
            this.terrainField.findOpenSpot(x, y, 48, W, H, this.openSpotScratch);
            x = this.openSpotScratch[0];
            y = this.openSpotScratch[1];
          }
          return { x, y, z: (0.20 + Math.random() * 0.60) * D };
        }
      }
      return pickOpen();
    };

    for (const entry of config.species) {
      const count = Math.max(0, Math.min(200, Math.round(entry.count)));
      if (count === 0) continue;
      const g = catalog.find((item) => item.id === entry.genomeId);
      if (!g) continue;
      const hasAnchor = g.nodes.some((nd) => nd.role === ROLE_ANCHOR);
      for (let i = 0; i < count; i++) {
        if (this.activeCount + g.nodes.length >= MAX_PARTICLES - 20) break;
        if (hasAnchor && obstaclesEnabled) {
          const hints = g.race === RACE_FUNGI ? anchorHints.fungi : anchorHints.plant;
          const h = hints[i % hints.length];
          this.terrainField.findSurfaceAnchorSpot(
            h[0] + (Math.random() - 0.5) * 0.04,
            h[1] + (Math.random() - 0.5) * 0.04,
            W,
            H,
            tmpSpot
          );
          const ang = tmpSpot[2];
          this.spawnGenome(
            g,
            tmpSpot[0] + Math.cos(ang) * 34,
            tmpSpot[1] + Math.sin(ang) * 34,
            (0.22 + Math.random() * 0.56) * D,
            0,
            0,
            0,
            ang
          );
        } else if (g.specialization === 'filament') {
          const p = pickBiome(BIOME_SHALLOWS);
          this.spawnGenome(g, p.x, p.y, clamp(0.70 * D + (Math.random() - 0.5) * 0.14 * D, 0.2 * D, 0.9 * D));
        } else if (g.specialization === 'methanogen') {
          const p = pickBiome(BIOME_TRENCH);
          this.spawnGenome(g, p.x, p.y, clamp(0.24 * D + Math.random() * 0.22 * D, 0.12 * D, 0.6 * D));
        } else if (g.race === RACE_PLANT || g.id === 'volvox-colony' || g.id === 'silica-diatom') {
          const p = pickBiome(BIOME_SHALLOWS);
          this.spawnGenome(g, p.x, p.y, p.z);
        } else if (g.race === RACE_ARCHAEA && g.specialization !== 'psychrophile') {
          const p = pickBiome(BIOME_VENT);
          this.spawnGenome(g, p.x, p.y, p.z);
        } else if (g.race === RACE_FUNGI || g.race === RACE_ANIMAL) {
          const p = pickBiome(BIOME_TRENCH);
          this.spawnGenome(g, p.x, p.y, p.z);
        } else {
          const p = pickOpen();
          this.spawnGenome(g, p.x, p.y, p.z);
        }
      }
    }

    const nutType = this.findTypeForSlot(ROLE_NUTRIENT);
    const fallbackType = nutType >= 0 ? nutType : 0;
    const nutCount = Math.max(0, Math.min(config.initialNutrients, MAX_PARTICLES - this.activeCount));
    const {
      posX, posY, posZ, velX, velY, velZ,
      type, role, race, seed, energy, organismId, neighborCount,
    } = this.buffers;
    for (let k = 0; k < nutCount; k++) {
      const idx = this.activeCount++;
      const p = pickOpen();
      posX[idx] = clamp(p.x, 0, this.maxFloat32X);
      posY[idx] = clamp(p.y, 0, this.maxFloat32Y);
      posZ[idx] = clamp(p.z, 0, this.maxFloat32Z);
      velX[idx] = (Math.random() - 0.5) * 18;
      velY[idx] = (Math.random() - 0.5) * 18;
      velZ[idx] = 0;
      type[idx] = fallbackType;
      role[idx] = ROLE_NUTRIENT;
      race[idx] = 0;
      seed[idx] = Math.random();
      energy[idx] = 0.65;
      organismId[idx] = 0;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = ARCH_NONE;
      this.particleOrgSlot[idx] = 0;
      this.detachedTimer[idx] = 0;
      this.particleFlash[idx] = 0;
      this.reproCooldown[idx] = 0;
    }

    this.params.totalParticles = this.activeCount;
    this.recountOrganisms();

    for (const vEntry of config.viruses) {
      const vc = Math.max(0, Math.min(120, Math.round(vEntry.count)));
      if (vc <= 0) continue;
      const tRace = vEntry.targetRace === 'auto' ? undefined : vEntry.targetRace;
      const p = pickOpen();
      this.spawnVirus(p.x, p.y, tRace, vc, vEntry.kind);
    }

    this.recordHistorySample();
  }

  private stepViruses(
    clampedDt: number,
    W: number,
    H: number,
    D: number,
    isWrap: boolean,
    biomesEnabled: boolean,
    obstaclesEnabled: boolean,
    currentStrength: number,
    temp: number,
    lightExp: number,
    nutType: number
  ): void {
    const n = this.activeCount;
    const { posX, posY, posZ, organismId, race, role, energy, type } = this.buffers;
    const pSlot = this.particleOrgSlot;
    const invW = 1 / Math.max(1, W);
    const invH = 1 / Math.max(1, H);

    // 1. Natural Kill-the-Winner outbreak emergence when one race dominates
    const virionCap = clamp(Math.round(this.params.maxVirions ?? MAX_VIRIONS), 0, MAX_VIRIONS);
    if (this.activeVirionCount > virionCap) {
      this.activeVirionCount = virionCap;
    }
    this.viralEmergenceTimer += clampedDt;
    if (this.viralEmergenceTimer >= 14.0) {
      this.viralEmergenceTimer = 0;
      if (this.activeVirionCount < Math.min(48, virionCap) && this.cachedOrganismCount >= 30) {
        for (let r = 0; r < RACE_COUNT; r++) {
          if (this.raceShare[r] > 0.48 && this.raceCounts[r] >= 32) {
            // Find a living organism of the dominant race to nucleate the outbreak beside
            let targetSlot = 0;
            const hi = this.highestOrgSlot;
            let seen = 0;
            for (let s = 1; s <= hi; s++) {
              if (this.orgUsed[s] !== 0 && this.orgRace[s] === r && this.orgDotCount[s] > 0) {
                seen++;
                if (Math.random() < 1 / seen) targetSlot = s;
              }
            }
            if (targetSlot > 0) {
              const invD = 1 / Math.max(1, this.orgDotCount[targetSlot]);
              this.spawnVirus(
                this.orgCenterX[targetSlot] * invD,
                this.orgCenterY[targetSlot] * invD,
                r as RaceId,
                8
              );
              break;
            }
          }
        }
      }
    }

    // 2. Passive virion drift, environmental decay & single-cell spatial-grid adsorption
    const decayMul = (lightExp > 1.5 ? 1.45 : 1.0) * (temp > 55 ? 1.5 : 1.0);
    const grid = this.spatialGrid;
    const gNx = grid.nx;
    const gNy = grid.ny;
    const gNz = grid.nz;
    const gNxy = gNx * gNy;
    const invCellX = 1 / Math.max(1e-3, grid.cellSizeX);
    const invCellY = 1 / Math.max(1e-3, grid.cellSizeY);
    const invCellZ = 1 / Math.max(1e-3, grid.cellSizeZ);
    const cellHead = grid.cellHead;
    const particleNext = grid.particleNext;
    const currScratch = this.currScratch;
    const tScratch = this.terrainScratch;
    const drag = Math.pow(0.5, clampedDt * 1.4);

    for (let v = this.activeVirionCount - 1; v >= 0; v--) {
      const nextAge = this.virionAge[v] + clampedDt * decayMul;
      if (nextAge >= this.virionMaxAge[v]) {
        const last = --this.activeVirionCount;
        if (v !== last) {
          this.virionX[v] = this.virionX[last];
          this.virionY[v] = this.virionY[last];
          this.virionZ[v] = this.virionZ[last];
          this.virionVx[v] = this.virionVx[last];
          this.virionVy[v] = this.virionVy[last];
          this.virionAge[v] = this.virionAge[last];
          this.virionMaxAge[v] = this.virionMaxAge[last];
          this.virionTargetRace[v] = this.virionTargetRace[last];
          this.virionKind[v] = this.virionKind[last];
          this.virionStrain[v] = this.virionStrain[last];
        }
        continue;
      }
      this.virionAge[v] = nextAge;

      let x = this.virionX[v];
      let y = this.virionY[v];
      const z = this.virionZ[v];
      let vx = this.virionVx[v] * drag;
      let vy = this.virionVy[v] * drag;

      if (biomesEnabled && currentStrength > 0.001) {
        sampleCurrentFieldInto(x * invW, y * invH, this.simTime, currScratch, this.activeMapId);
        const cell = this.biomeGrid.sampleCellIndex(x, y, W, H);
        const cMul = this.biomeGrid.currentMul[cell] * currentStrength * 1.15;
        vx += currScratch[0] * cMul * clampedDt;
        vy += currScratch[1] * cMul * clampedDt;
      }
      const ph = this.simTime * 11.0 + v * 2.3;
      vx += Math.sin(ph) * 48 * clampedDt;
      vy += Math.cos(ph * 1.17) * 48 * clampedDt;

      x += vx * clampedDt;
      y += vy * clampedDt;

      if (obstaclesEnabled) {
        this.terrainField.sampleInto(x, y, W, H, tScratch);
        if (tScratch[0] < 10) {
          const push = 10 - tScratch[0];
          x += tScratch[1] * push;
          y += tScratch[2] * push;
          const vn = vx * tScratch[1] + vy * tScratch[2];
          if (vn < 0) {
            vx -= 1.6 * vn * tScratch[1];
            vy -= 1.6 * vn * tScratch[2];
          }
        }
      }

      if (isWrap) {
        x = wrapCoord(x, W);
        y = wrapCoord(y, H);
      } else {
        if (x < 0) { x = 0; if (vx < 0) vx = -0.8 * vx; }
        else if (x > W) { x = this.maxFloat32X; if (vx > 0) vx = -0.8 * vx; }
        if (y < 0) { y = 0; if (vy < 0) vy = -0.8 * vy; }
        else if (y > H) { y = this.maxFloat32Y; if (vy > 0) vy = -0.8 * vy; }
      }

      this.virionX[v] = x;
      this.virionY[v] = y;
      this.virionVx[v] = vx;
      this.virionVy[v] = vy;

      // Single-cell adsorption query
      let cx = Math.floor(x * invCellX);
      if (cx < 0) cx = 0; else if (cx >= gNx) cx = gNx - 1;
      let cy = Math.floor(y * invCellY);
      if (cy < 0) cy = 0; else if (cy >= gNy) cy = gNy - 1;
      let cz = Math.floor(z * invCellZ);
      if (cz < 0) cz = 0; else if (cz >= gNz) cz = gNz - 1;

      const tRace = this.virionTargetRace[v];
      const strain = this.virionStrain[v];
      let absorbed = false;
      let p = cellHead[cz * gNxy + cy * gNx + cx];
      while (p !== -1) {
        if (
          organismId[p] > 0 &&
          race[p] === tRace &&
          this.coreConnected[p] !== 0
        ) {
          const dx = posX[p] - x;
          const dy = posY[p] - y;
          const dz = posZ[p] - z;
          if (dx * dx + dy * dy + dz * dz < 32 * 32) {
            const slot = pSlot[p];
            if (
              slot > 0 &&
              this.orgInfectedStrain[slot] === 0 &&
              this.orgImmuneStrain[slot] !== strain &&
              this.orgProphageStrain[slot] !== strain
            ) {
              if (role[p] === ROLE_ARMOR && Math.random() < 0.60) {
                this.virionVx[v] = -vx * 0.9;
                this.virionVy[v] = -vy * 0.9;
                break;
              }
              if (Math.random() >= this.orgViralResist[slot] * 0.55) {
                if (this.virionKind[v] === 1) {
                  // Temperate (lysogenic) virion integrates silently as a prophage
                  if (this.orgProphageStrain[slot] === 0) {
                    this.orgProphageStrain[slot] = strain;
                    this.orgProphageTargetRace[slot] = tRace;
                    absorbed = true;
                  }
                } else {
                  this.orgInfectedStrain[slot] = strain;
                  this.orgInfectionLoad[slot] = 0.04;
                  this.orgInfectedTargetRace[slot] = tRace;
                  this.orgInfectedKind[slot] = 0;
                  absorbed = true;
                }
                break;
              }
            }
          }
        }
        p = particleNext[p];
      }

      if (absorbed) {
        const last = --this.activeVirionCount;
        if (v !== last) {
          this.virionX[v] = this.virionX[last];
          this.virionY[v] = this.virionY[last];
          this.virionZ[v] = this.virionZ[last];
          this.virionVx[v] = this.virionVx[last];
          this.virionVy[v] = this.virionVy[last];
          this.virionAge[v] = this.virionAge[last];
          this.virionMaxAge[v] = this.virionMaxAge[last];
          this.virionTargetRace[v] = this.virionTargetRace[last];
          this.virionKind[v] = this.virionKind[last];
          this.virionStrain[v] = this.virionStrain[last];
        }
      }
    }

    // 3. Latent hijacking, acquired immunity clearance & lysis burst (viral shunt -> nutrients)
    this.particleInfected.fill(0, 0, n);
    let infectedCount = 0;
    const hi = this.highestOrgSlot;
    const loadRate = 0.115 + (temp > 30 ? 0.02 : 0);

    for (let s = 1; s <= hi; s++) {
      if (this.orgUsed[s] === 0) continue;
      // Stress-induced lytic switch for dormant temperate prophages
      const proStrain = this.orgProphageStrain[s];
      if (proStrain > 0 && this.orgInfectedStrain[s] === 0) {
        const dPro = this.orgDotCount[s];
        const avgProE = dPro > 0 ? this.orgEnergySum[s] / dPro : 1.0;
        const stressed =
          temp > 40 || this.params.toxicity > 0.22 || avgProE < 0.45;
        if (stressed && Math.random() < 0.35 * clampedDt) {
          this.orgInfectedStrain[s] = proStrain;
          this.orgInfectionLoad[s] = 0.20;
          this.orgInfectedTargetRace[s] = this.orgProphageTargetRace[s];
          this.orgInfectedKind[s] = 1;
          this.orgProphageStrain[s] = 0;
        }
      }
      const strain = this.orgInfectedStrain[s];
      if (strain <= 0) continue;
      const dots = this.orgDotCount[s];
      if (dots === 0) {
        this.orgInfectedStrain[s] = 0;
        this.orgInfectionLoad[s] = 0;
        continue;
      }

      const nextLoad = this.orgInfectionLoad[s] + loadRate * clampedDt;
      this.orgInfectionLoad[s] = nextLoad;

      // Host immune clearance (Red Queen adaptation)
      const avgE = this.orgEnergySum[s] / dots;
      if (nextLoad > 0.35) {
        const clearChance =
          this.orgViralResist[s] * 0.22 * (avgE > 1.05 ? 1.5 : 1.0) * clampedDt;
        if (Math.random() < clearChance) {
          this.orgImmuneStrain[s] = strain;
          this.orgInfectedStrain[s] = 0;
          this.orgInfectionLoad[s] = 0;
          this.orgViralResist[s] = Math.min(0.85, this.orgViralResist[s] + 0.05);
          continue;
        }
      }

      if (nextLoad >= 1.0) {
        // Lysis Burst: rupture host into reusable Nutrient detritus & release 3-5 daughter virions
        const orgId = this.orgIdBySlot[s];
        const invD = 1 / dots;
        const cx = this.orgCenterX[s] * invD;
        const cy = this.orgCenterY[s] * invD;
        const cz = this.orgCenterZ[s] * invD;
        const tRace = this.orgInfectedTargetRace[s];
        const infKind = this.orgInfectedKind[s];

        for (let i = 0; i < n; i++) {
          if (organismId[i] !== orgId) continue;
          organismId[i] = 0;
          role[i] = ROLE_NUTRIENT;
          this.particleArchCode[i] = ARCH_NONE;
          pSlot[i] = 0;
          this.coreConnected[i] = 0;
          this.detachedTimer[i] = 0;
          energy[i] = 0.55;
          if (nutType >= 0) type[i] = nutType;
          this.removeBondsForParticle(i);
        }
        this.coreConnectivityDirty = true;

        // 8% chance of receptor/strain mutation on lysis burst
        const mutatedStrain = Math.random() < 0.08 ? this.nextViralStrainId++ : strain;
        const burstN = 3 + Math.floor(Math.random() * 3);
        for (let k = 0; k < burstN && this.activeVirionCount < virionCap; k++) {
          const v = this.activeVirionCount++;
          const ang = (k / burstN) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const spd = 70 + Math.random() * 65;
          this.virionX[v] = clamp(cx + Math.cos(ang) * 14, 0, this.maxFloat32X);
          this.virionY[v] = clamp(cy + Math.sin(ang) * 14, 0, this.maxFloat32Y);
          this.virionZ[v] = clamp(cz, 0.08 * D, 0.92 * D);
          this.virionVx[v] = Math.cos(ang) * spd;
          this.virionVy[v] = Math.sin(ang) * spd;
          this.virionAge[v] = 0;
          this.virionMaxAge[v] = 34 + Math.random() * 18;
          this.virionTargetRace[v] = tRace;
          this.virionKind[v] = infKind;
          this.virionStrain[v] = mutatedStrain;
        }
        this.emitBiteBurst(cx, cy, cz, 0.40, 5.0);
        this.orgInfectedStrain[s] = 0;
        this.orgInfectionLoad[s] = 0;
        this.orgInfectedTargetRace[s] = 0;
        this.orgInfectedKind[s] = 0;
        this.orgUsed[s] = 0;
        this.orgIdBySlot[s] = 0;
        this.orgGenomes[s] = null;
        continue;
      }

      infectedCount++;
    }

    this.cachedInfectedCount = infectedCount;
    if (infectedCount > 0) {
      for (let i = 0; i < n; i++) {
        const slot = pSlot[i];
        if (slot > 0 && this.orgInfectedStrain[slot] > 0) {
          this.particleInfected[i] = 1;
        }
      }
    }
  }

  private applyDirectionalBio(
    i: number,
    j: number,
    dx: number,
    dy: number,
    dz: number,
    r: number,
    r2: number
  ): void {
    const { posX, posY, posZ, role, organismId, race, energy, velX, velY, velZ } = this.buffers;
    const { accX, accY, accZ, steerX, steerY, steerZ, pendingRemove, particleOrgSlot, particleFlash } = this;
    const clampedDt = this.sClampedDt;
    const roleI = role[i];
    const roleJ = role[j];
    const orgI = organismId[i];
    const orgJ = organismId[j];
    const raceI = race[i];
    const raceJ = race[j];
    const slotI = particleOrgSlot[i];

    // Ciliate filter-feeding vortex pulls free Nutrients gently inward
    if (
      slotI > 0 &&
      this.orgSpec[slotI] === 1 &&
      (roleI === ROLE_MOUTH || roleI === ROLE_SENSOR) &&
      orgJ === 0 &&
      roleJ === ROLE_NUTRIENT &&
      r > 1 &&
      r2 < 115 * 115
    ) {
      const pull = 340 / r;
      accX[j] -= dx * pull;
      accY[j] -= dy * pull;
    }

    // Universal Mouth or Fungi-native Hypha decomposition
    if (roleI === ROLE_MOUTH) {
      if (orgJ === 0 && roleJ === ROLE_NUTRIENT && r2 < 34 * 34) {
        if (pendingRemove[j] === 0 && pendingRemove[i] === 0) {
          pendingRemove[j] = 1;
          const isCarnivore = slotI > 0 && this.orgBrainPrey[slotI] > 0.50;
          energy[i] = Math.min(2.0, energy[i] + (isCarnivore ? 0.16 : 0.44));
        }
      } else if (orgJ > 0 && orgJ !== orgI && r2 < 42 * 42) {
        const slotJ = particleOrgSlot[j];
        if (orgI > 0 && this.isFreshKinPair(orgI, orgJ, slotI, slotJ)) {
          const rep = 360 / r;
          accX[i] -= rep * dx;
          accY[i] -= rep * dy;
          accZ[i] -= rep * dz;
        } else if (
          raceI === raceJ &&
          slotI > 0 &&
          slotJ > 0 &&
          this.orgColonyBonds[slotI] > 0 &&
          this.orgColonyBonds[slotJ] > 0 &&
          this.orgLineageId[slotI] > 0 &&
          this.orgLineageId[slotI] === this.orgLineageId[slotJ]
        ) {
          // Colony reef-mates (same lineage) do not siphon energy from each other
        } else if (roleJ === ROLE_ARMOR) {
          // Spiny Armor knocks attackers back and inflicts thorny recoil damage
          const rep = 820 / r;
          accX[i] -= rep * dx;
          accY[i] -= rep * dy;
          accZ[i] -= rep * dz;
          const thornDmg = Math.min(energy[i], 0.55 * clampedDt);
          energy[i] -= thornDmg;
          particleFlash[i] = 0.24;
          particleFlash[j] = 0.22;
          if (energy[i] < 0.20) {
            this.removeBondsForParticle(i);
            this.coreConnectivityDirty = true;
          }
          this.emitBiteBurst(posX[i] + dx * 0.5, posY[i] + dy * 0.5, posZ[i] + dz * 0.5, 0.20, 3.0);
        } else {
          // Archaea thermal/acid defense scalds non-Archaea mouths biting Chemosynth (1.6x near vents)
          if (roleJ === ROLE_CHEMOSYNTH && raceJ === RACE_ARCHAEA && raceI !== RACE_ARCHAEA) {
            const inVent = this.sBiomesEnabled && this.particleBiome[j] === BIOME_VENT;
            const scaldMul = inVent ? 1.6 : 1.0;
            energy[i] = Math.max(0, energy[i] - 0.42 * scaldMul * clampedDt);
            const rep = (inVent ? 220 : 140) / r;
            accX[i] -= rep * dx;
            accY[i] -= rep * dy;
            accZ[i] -= rep * dz;
          }

          // Bite-latch velocity drag pulls jaw and prey together during active bites
          const isParasite = slotI > 0 && this.orgSpec[slotI] === 4 && slotJ > 0 && this.orgDotCount[slotJ] >= 7;
          const rvx = velX[j] - velX[i];
          const rvy = velY[j] - velY[i];
          const rvz = velZ[j] - velZ[i];
          const latchI = isParasite ? 0.48 : 0.14;
          velX[i] += rvx * latchI;
          velY[i] += rvy * latchI;
          velZ[i] += rvz * latchI;
          if (isParasite && r > 1) {
            const pIn = 280 / r;
            accX[i] += dx * pIn;
            accY[i] += dy * pIn;
          }
          velX[j] -= rvx * 0.22;
          velY[j] -= rvy * 0.22;
          velZ[j] -= rvz * 0.22;

          const symMaskI = slotI > 0 ? this.orgSymbiontMask[slotI] : 0;
          const isBacteriaToxin =
            slotI > 0 &&
            this.orgHasToxin[slotI] !== 0 &&
            isRoleFunctionalForOrganism(ROLE_TOXIN, raceI, symMaskI);
          const isCarnivore = slotI > 0 && this.orgBrainPrey[slotI] > 0.50;
          const mouthCount = slotI > 0 ? this.orgHasMouths[slotI] : 1;
          const mouthScale = mouthCount < 32 ? MOUTH_SCALE_LUT[mouthCount] : 0.25;
          const toxinMul = isRoleFunctionalForRace(ROLE_TOXIN, raceI) ? 1.55 : 1.38;
          const rateMul = (isBacteriaToxin ? toxinMul : 1.0) * (isParasite ? 0.55 : 1.0);
          const sameRace = raceI === raceJ;
          const eff = sameRace ? 0.55 : isCarnivore ? 0.96 : 0.78;
          const bonus = getRoleNutritionYield(roleJ, raceI, raceJ);
          const taken = Math.min(energy[j], 1.85 * rateMul * mouthScale * clampedDt);
          if (taken > 0) {
            energy[j] -= taken;
            energy[i] = Math.min(2.0, energy[i] + taken * bonus * eff);
            const wasRecentlyHit = particleFlash[i] > 0.24 && particleFlash[j] > 0.26;
            particleFlash[i] = 0.28;
            particleFlash[j] = 0.32;
            const snapThresh = isParasite ? 0.15 : 0.42;
            if (energy[j] < snapThresh) {
              this.removeBondsForParticle(j);
              this.coreConnectivityDirty = true;
            }
            if (energy[j] <= 0.02) {
              if (!sameRace) {
                energy[i] = Math.min(2.0, energy[i] + 0.24);
                this.tryEndosymbiosis(
                  slotI,
                  orgI,
                  raceI,
                  roleJ,
                  posX[i] + dx * 0.5,
                  posY[i] + dy * 0.5,
                  posZ[i] + dz * 0.5
                );
              }
              this.emitBiteBurst(posX[i] + dx * 0.5, posY[i] + dy * 0.5, posZ[i] + dz * 0.5, 0.38, 2.0);
            } else if (!wasRecentlyHit) {
              this.emitBiteBurst(posX[i] + dx * 0.5, posY[i] + dy * 0.5, posZ[i] + dz * 0.5, 0.26, 1.0);
            }
          }
        }
      }
    } else if (
      roleI === ROLE_HYPHA &&
      orgI > 0 &&
      isRoleFunctionalForOrganism(ROLE_HYPHA, raceI, slotI > 0 ? this.orgSymbiontMask[slotI] : 0)
    ) {
      if (orgJ === 0 && roleJ === ROLE_NUTRIENT && r2 < 64 * 64) {
        if (pendingRemove[j] === 0 && pendingRemove[i] === 0) {
          pendingRemove[j] = 1;
          energy[i] = Math.min(2.0, energy[i] + 0.62);
        }
      } else if (
        orgJ > 0 &&
        orgJ !== orgI &&
        r2 < 2116 &&
        (energy[j] < 0.45 || roleJ === ROLE_MOUTH || particleFlash[i] > 0.05 || r2 < 1024)
      ) {
        const slotJ = particleOrgSlot[j];
        if (this.isFreshKinPair(orgI, orgJ, slotI, slotJ)) {
          const rep = 360 / r;
          accX[i] -= rep * dx;
          accY[i] -= rep * dy;
          accZ[i] -= rep * dz;
        } else if (
          raceI === raceJ &&
          slotI > 0 &&
          slotJ > 0 &&
          this.orgColonyBonds[slotI] > 0 &&
          this.orgColonyBonds[slotJ] > 0 &&
          this.orgLineageId[slotI] > 0 &&
          this.orgLineageId[slotI] === this.orgLineageId[slotJ]
        ) {
          // Colony mates do not decompose each other
        } else {
          const symEff = isRoleFunctionalForRace(ROLE_HYPHA, raceI) ? 1.0 : 0.72;
          const plantBonus =
            raceJ === RACE_PLANT && (roleJ === ROLE_CHLOROPLAST || roleJ === ROLE_MEMBRANE)
              ? 1.15
              : 1.0;
          const bonus = getRoleNutritionYield(roleJ, raceI, raceJ) * plantBonus;
          const taken = Math.min(energy[j], 1.15 * symEff * clampedDt);
          if (taken > 0) {
            energy[j] -= taken;
            energy[i] = Math.min(2.0, energy[i] + taken * bonus * 0.85);
            const wasRecentlyHit = particleFlash[i] > 0.20 && particleFlash[j] > 0.22;
            particleFlash[i] = 0.24;
            particleFlash[j] = 0.26;
            if (energy[j] <= 0.02 && raceI !== raceJ) {
              this.tryEndosymbiosis(
                slotI,
                orgI,
                raceI,
                roleJ,
                posX[i] + dx * 0.5,
                posY[i] + dy * 0.5,
                posZ[i] + dz * 0.5
              );
            }
            if (!wasRecentlyHit) {
              this.emitBiteBurst(posX[i] + dx * 0.5, posY[i] + dy * 0.5, posZ[i] + dz * 0.5, 0.26, 1.0);
            }
          }
        }
      }
    }

    // Anchored Root capillary absorption: pull & absorb free nutrients trapped along rock walls
    if (
      roleI === ROLE_ANCHOR &&
      this.particleAnchored[i] !== 0 &&
      orgJ === 0 &&
      roleJ === ROLE_NUTRIENT &&
      (raceI === RACE_PLANT || raceI === RACE_FUNGI) &&
      r2 < 48 * 48
    ) {
      if (r > 1) {
        const pull = 160 / r;
        accX[j] -= pull * dx;
        accY[j] -= pull * dy;
        accZ[j] -= pull * dz;
      }
      if (r2 < 30 * 30 && pendingRemove[j] === 0 && pendingRemove[i] === 0) {
        pendingRemove[j] = 1;
        energy[i] = Math.min(2.0, energy[i] + 0.38);
      }
    }

    // Protist Vacuole phagocytosis: pull & engulf nearby free nutrients
    if (
      roleI === ROLE_VACUOLE &&
      orgJ === 0 &&
      roleJ === ROLE_NUTRIENT &&
      r2 < 54 * 54 &&
      isRoleFunctionalForOrganism(ROLE_VACUOLE, raceI, slotI > 0 ? this.orgSymbiontMask[slotI] : 0)
    ) {
      if (r > 1) {
        const pull = 220 / r;
        accX[j] -= pull * dx;
        accY[j] -= pull * dy;
        accZ[j] -= pull * dz;
      }
      if (r2 < 38 * 38 && pendingRemove[j] === 0 && pendingRemove[i] === 0) {
        pendingRemove[j] = 1;
        energy[i] = Math.min(2.0, energy[i] + 0.46);
      }
    }

    // Evolved neural sensor steering & threat detection
    if (roleI === ROLE_SENSOR && orgI > 0 && orgJ !== orgI && slotI > 0) {
      if (orgJ > 0 && this.isFreshKinPair(orgI, orgJ, slotI, particleOrgSlot[j])) return;
      const wFood = this.orgBrainFood[slotI];
      const wPrey = this.orgBrainPrey[slotI];
      const wThreat = this.orgBrainThreat[slotI];
      const w = 1.0 / (r + 20.0);
      if (roleJ === ROLE_NUTRIENT && orgJ === 0) {
        if (Math.abs(wFood) > 0.05) {
          this.orgDesireX[slotI] += dx * w * wFood;
          this.orgDesireY[slotI] += dy * w * wFood;
          this.orgDesireZ[slotI] += dz * w * wFood;
          steerX[i] += dx * w * wFood;
          steerY[i] += dy * w * wFood;
          steerZ[i] += dz * w * wFood;
        }
      } else if (orgJ > 0 && roleJ === ROLE_CORE) {
        if (raceJ === raceI) {
          const wTrail = this.orgBrainTrail[slotI];
          if (Math.abs(wTrail) > 0.05) {
            this.orgDesireX[slotI] += dx * w * wTrail * 1.1;
            this.orgDesireY[slotI] += dy * w * wTrail * 1.1;
            this.orgDesireZ[slotI] += dz * w * wTrail * 1.1;
          }
        } else {
          this.orgDesireX[slotI] += dx * w * wPrey * 1.4;
          this.orgDesireY[slotI] += dy * w * wPrey * 1.4;
          this.orgDesireZ[slotI] += dz * w * wPrey * 1.4;
        }
      } else if (orgJ > 0 && roleJ === ROLE_MOUTH && r < 120) {
        const tw = 1.5 / (r + 18.0);
        if (wThreat < -0.15) {
          this.orgThreatX[slotI] -= dx * tw * (-wThreat);
          this.orgThreatY[slotI] -= dy * tw * (-wThreat);
          this.orgThreatZ[slotI] -= dz * tw * (-wThreat);
        } else if (wThreat > 0.2) {
          this.orgDesireX[slotI] += dx * tw * wThreat * 0.7;
          this.orgDesireY[slotI] += dy * tw * wThreat * 0.7;
          this.orgDesireZ[slotI] += dz * tw * wThreat * 0.7;
        }
      }
    }
  }

  private applyPairSymmetric(i: number, j: number): void {
    const { posX, posY, posZ, type, role, race, organismId, neighborCount } = this.buffers;
    const { accX, accY, accZ, matrixFlat, raceMatrixFlat, particleBiome, particleBiomeCell, biomeGrid, biomeMatrices } = this;
    let dx = posX[j] - posX[i];
    let dy = posY[j] - posY[i];
    const dz = posZ[j] - posZ[i];

    if (this.sIsWrap) {
      if (dx > this.sHalfW) dx -= this.sW;
      else if (dx < -this.sHalfW) dx += this.sW;
      if (dy > this.sHalfH) dy -= this.sH;
      else if (dy < -this.sHalfH) dy += this.sH;
    }

    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 >= this.sRMax2) return;

    neighborCount[i]++;
    neighborCount[j]++;

    const biomesEnabled = this.sBiomesEnabled;
    const bioEnabled = this.sBioEnabled;
    const baseForceScale = this.sBaseForceScale;
    const fScaleI = biomesEnabled ? baseForceScale * biomeGrid.forceMul[particleBiomeCell[i]] : baseForceScale;
    const fScaleJ = biomesEnabled ? baseForceScale * biomeGrid.forceMul[particleBiomeCell[j]] : baseForceScale;

    if (r2 < 1e-8) {
      const lo = i < j ? i : j;
      const hi = i < j ? j : i;
      let h = ((lo * 73856093) ^ (hi * 19349663)) | 0;
      h = Math.imul((h >>> 16) ^ h, 0x45d9f3b);
      h = (h >>> 16) ^ h;
      const hxRaw = (h & 0xff) / 127.5 - 1.0;
      const hyRaw = ((h >>> 8) & 0xff) / 127.5 - 1.0;
      const hzRaw = ((h >>> 16) & 0xff) / 127.5 - 1.0;
      const lenSq = hxRaw * hxRaw + hyRaw * hyRaw + hzRaw * hzRaw;
      let hx = 1.0;
      let hy = 0.0;
      let hz = 0.0;
      if (lenSq > 1e-6) {
        const invLen = 1 / Math.sqrt(lenSq);
        hx = hxRaw * invLen;
        hy = hyRaw * invLen;
        hz = hzRaw * invLen;
      }
      const dirSign = i < j ? -1 : 1;
      accX[i] += dirSign * fScaleI * hx;
      accY[i] += dirSign * fScaleI * hy;
      accZ[i] += dirSign * fScaleI * hz;
      accX[j] -= dirSign * fScaleJ * hx;
      accY[j] -= dirSign * fScaleJ * hy;
      accZ[j] -= dirSign * fScaleJ * hz;
      return;
    }

    const r = Math.sqrt(r2);
    const invR = 1 / r;
    const d = r * this.sInvRMax;
    const beta = this.sBeta;
    const invBeta = this.sInvBeta;
    const onePlusBeta = this.sOnePlusBeta;
    const invOneMinusBeta = this.sInvOneMinusBeta;
    const ti = type[i];
    const tj = type[j];

    const matI = biomesEnabled ? biomeMatrices[particleBiome[i]] : matrixFlat;
    const matJ = biomesEnabled ? biomeMatrices[particleBiome[j]] : matrixFlat;

    let ki: number;
    let kj: number;
    let roleI = 0;
    let roleJ = 0;
    let orgI = 0;
    let orgJ = 0;
    if (bioEnabled) {
      roleI = role[i];
      roleJ = role[j];
      orgI = organismId[i];
      orgJ = organismId[j];
    }

    if (d < beta) {
      const repCore = d * invBeta - 1.0;
      const mouthPullI =
        bioEnabled &&
        roleI === ROLE_MOUTH &&
        ((orgJ === 0 && roleJ === ROLE_NUTRIENT) ||
          (orgJ > 0 &&
            orgJ !== orgI &&
            roleJ !== ROLE_ARMOR &&
            race[i] !== race[j] &&
            !this.isFreshKinPair(orgI, orgJ, this.particleOrgSlot[i], this.particleOrgSlot[j])));
      const mouthPullJ =
        bioEnabled &&
        roleJ === ROLE_MOUTH &&
        ((orgI === 0 && roleI === ROLE_NUTRIENT) ||
          (orgI > 0 &&
            orgI !== orgJ &&
            roleI !== ROLE_ARMOR &&
            race[j] !== race[i] &&
            !this.isFreshKinPair(orgJ, orgI, this.particleOrgSlot[j], this.particleOrgSlot[i])));
      ki = mouthPullI
        ? fScaleI * (orgJ === 0 ? 0.45 : 0.65) * invR
        : fScaleI * repCore * invR;
      kj = mouthPullJ
        ? fScaleJ * (orgI === 0 ? 0.45 : 0.65) * invR
        : fScaleJ * repCore * invR;
    } else {
      const triInvR = (1.0 - Math.abs(2.0 * d - onePlusBeta) * invOneMinusBeta) * invR;
      let ai = matI[ti * MAX_TYPES + tj];
      let aj = matJ[tj * MAX_TYPES + ti];
      if (bioEnabled) {
        const slotI = orgI > 0 ? this.particleOrgSlot[i] : 0;
        const slotJ = orgJ > 0 ? this.particleOrgSlot[j] : 0;
        if (orgI > 0 && orgJ > 0 && orgI !== orgJ) {
          if (this.isFreshKinPair(orgI, orgJ, slotI, slotJ)) {
            ai = -0.45;
            aj = -0.45;
          } else {
            const rI = race[i];
            const rJ = race[j];
            ai += raceMatrixFlat[rI * RACE_COUNT + rJ] * 0.35;
            aj += raceMatrixFlat[rJ * RACE_COUNT + rI] * 0.35;
          }
        }
        // Trim passive attraction on muscle-less Mouth-only builds so hunters need Muscles
        if (roleI === ROLE_MOUTH && orgI > 0 && ai > 0 && this.orgHasMuscles[slotI] === 0) {
          ai *= 0.45;
        }
        if (roleJ === ROLE_MOUTH && orgJ > 0 && aj > 0 && this.orgHasMuscles[slotJ] === 0) {
          aj *= 0.45;
        }
        // Crowding attraction cap: prevent dense clumps from becoming gravitational black holes
        if (ai > 0 || aj > 0) {
          const maxNb = neighborCount[i] > neighborCount[j] ? neighborCount[i] : neighborCount[j];
          if (maxNb > 14) {
            const crowdMul = 14 / maxNb;
            if (ai > 0) ai *= crowdMul;
            if (aj > 0) aj *= crowdMul;
          }
        }
      }
      ki = fScaleI * ai * triInvR;
      kj = fScaleJ * aj * triInvR;
    }

    accX[i] += ki * dx;
    accY[i] += ki * dy;
    accZ[i] += ki * dz;
    accX[j] -= kj * dx;
    accY[j] -= kj * dy;
    accZ[j] -= kj * dz;

    if (bioEnabled) {
      if (
        roleI === ROLE_CORE &&
        roleJ === ROLE_CORE &&
        r2 < 13225 &&
        orgI > 0 &&
        orgJ > 0 &&
        orgI !== orgJ &&
        race[i] === race[j]
      ) {
        const energy = this.buffers.energy;
        if (energy[i] > 0.70 && energy[j] > 0.70) {
          const slotI = this.particleOrgSlot[i];
          const slotJ = this.particleOrgSlot[j];
          if (slotI > 0 && slotJ > 0 && !this.isFreshKinPair(orgI, orgJ, slotI, slotJ)) {
            if (r2 < this.orgMateDist2[slotI]) {
              this.orgMateDist2[slotI] = r2;
              this.orgMateSlot[slotI] = slotJ;
            }
            if (r2 < this.orgMateDist2[slotJ]) {
              this.orgMateDist2[slotJ] = r2;
              this.orgMateSlot[slotJ] = slotI;
            }
          }
        }
      }
      if (
        roleI === ROLE_LINK &&
        roleJ === ROLE_LINK &&
        r2 < 120 * 120 &&
        orgI > 0 &&
        orgJ > 0 &&
        orgI !== orgJ &&
        race[i] === race[j]
      ) {
        const slotI = this.particleOrgSlot[i];
        const slotJ = this.particleOrgSlot[j];
        const sameColony = slotI > 0 && slotJ > 0 && this.orgColonyRoot[slotI] === this.orgColonyRoot[slotJ];
        const isRingPair =
          slotI > 0 && slotJ > 0 && this.orgColonyPattern[slotI] === 3 && this.orgColonyPattern[slotJ] === 3;
        let polarityOk = true;
        if (isRingPair) {
          const dI = Math.max(1, this.orgDotCount[slotI]);
          const dJ = Math.max(1, this.orgDotCount[slotJ]);
          const cI = this.orgHeadingX[slotI] * (posY[i] - this.orgCenterY[slotI] / dI) -
            this.orgHeadingY[slotI] * (posX[i] - this.orgCenterX[slotI] / dI);
          const cJ = this.orgHeadingX[slotJ] * (posY[j] - this.orgCenterY[slotJ] / dJ) -
            this.orgHeadingY[slotJ] * (posX[j] - this.orgCenterX[slotJ] / dJ);
          polarityOk = cI * cJ < 0; // opposite-polarity ring sockets only!
        }
        // Gentle closing attraction between open opposite-polarity tips of a ring colony
        if (
          isRingPair &&
          polarityOk &&
          sameColony &&
          this.orgColonySize[slotI] >= 3 &&
          this.particleColonyBonds[i] === 0 &&
          this.particleColonyBonds[j] === 0 &&
          r > 1
        ) {
          const pull = 160 / r;
          const accX = this.accX;
          const accY = this.accY;
          accX[i] += dx * pull;
          accY[i] += dy * pull;
          accX[j] -= dx * pull;
          accY[j] -= dy * pull;
        }
        const snapR2 = isRingPair && sameColony ? 78 * 78 : 46 * 46;
        const maxCombined = Math.max(this.orgColonyMaxSize[slotI] || 5, this.orgColonyMaxSize[slotJ] || 5);
        const fitsPattern =
          sameColony
            ? this.orgColonyPattern[slotI] === 3 && this.orgColonySize[slotI] >= 3
            : this.orgColonySize[slotI] + this.orgColonySize[slotJ] <= maxCombined;
        if (
          r2 < snapR2 &&
          this.pendingLinkCount < MAX_PENDING_LINKS &&
          slotI > 0 &&
          slotJ > 0 &&
          polarityOk &&
          fitsPattern &&
          (this.orgSpec[slotI] !== 3 || this.orgEnergySum[slotI] / Math.max(1, this.orgDotCount[slotI]) < 0.74) &&
          (this.orgSpec[slotJ] !== 3 || this.orgEnergySum[slotJ] / Math.max(1, this.orgDotCount[slotJ]) < 0.74) &&
          (this.orgLaunchedSpore[slotI] === 0 || this.orgAge[slotI] >= 2.2) &&
          (this.orgLaunchedSpore[slotJ] === 0 || this.orgAge[slotJ] >= 2.2) &&
          !this.isFreshKinPair(orgI, orgJ, slotI, slotJ) &&
          this.orgLineageId[slotI] > 0 &&
          this.orgLineageId[slotI] === this.orgLineageId[slotJ] &&
          this.particleColonyBonds[i] === 0 &&
          this.particleColonyBonds[j] === 0 &&
          this.orgColonyBonds[slotI] < 3 &&
          this.orgColonyBonds[slotJ] < 3
        ) {
          const li = this.pendingLinkCount++;
          this.pendingLinkA[li] = i;
          this.pendingLinkB[li] = j;
          this.particleColonyBonds[i] = 1;
          this.particleColonyBonds[j] = 1;
          this.orgColonyBonds[slotI]++;
          this.orgColonyBonds[slotJ]++;
        }
      }
      if (
        roleI === ROLE_SENSOR ||
        (roleI === ROLE_VACUOLE && roleJ === ROLE_NUTRIENT && r2 < 2916) ||
        (roleI === ROLE_ANCHOR && this.particleAnchored[i] !== 0 && roleJ === ROLE_NUTRIENT && r2 < 2304) ||
        (roleI === ROLE_MOUTH && (r2 < 1764 || (this.particleOrgSlot[i] > 0 && this.orgSpec[this.particleOrgSlot[i]] === 1 && roleJ === ROLE_NUTRIENT && r2 < 13225))) ||
        (roleI === ROLE_HYPHA && r2 < 4096)
      ) {
        this.applyDirectionalBio(i, j, dx, dy, dz, r, r2);
      }
      if (
        roleJ === ROLE_SENSOR ||
        (roleJ === ROLE_VACUOLE && roleI === ROLE_NUTRIENT && r2 < 2916) ||
        (roleJ === ROLE_ANCHOR && this.particleAnchored[j] !== 0 && roleI === ROLE_NUTRIENT && r2 < 2304) ||
        (roleJ === ROLE_MOUTH && (r2 < 1764 || (this.particleOrgSlot[j] > 0 && this.orgSpec[this.particleOrgSlot[j]] === 1 && roleI === ROLE_NUTRIENT && r2 < 13225))) ||
        (roleJ === ROLE_HYPHA && r2 < 4096)
      ) {
        this.applyDirectionalBio(j, i, -dx, -dy, -dz, r, r2);
      }
    }
  }

  private spawnShedNutrient(
    idx: number,
    px: number,
    py: number,
    pz: number,
    nutType: number
  ): number {
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const isWrap = this.params.boundaryMode === 'wrap';

    const ang = Math.random() * Math.PI * 2;
    let x = px + Math.cos(ang) * 30;
    let y = py + Math.sin(ang) * 30;
    const z = clamp(pz + (Math.random() - 0.5) * 16, 0.05 * D, 0.95 * D);
    if (isWrap) {
      x = wrapCoord(x, W);
      y = wrapCoord(y, H);
      if (x >= W) x = 0;
      if (y >= H) y = 0;
    } else {
      x = clamp(x, 0, maxX);
      y = clamp(y, 0, maxY);
    }

    const b = this.buffers;
    b.posX[idx] = x;
    b.posY[idx] = y;
    b.posZ[idx] = z;
    b.velX[idx] = Math.cos(ang) * 45;
    b.velY[idx] = Math.sin(ang) * 45;
    b.velZ[idx] = 0;
    b.type[idx] = nutType;
    b.role[idx] = ROLE_NUTRIENT;
    b.race[idx] = 0;
    b.seed[idx] = Math.random();
    b.energy[idx] = 0.65;
    b.organismId[idx] = 0;
    b.neighborCount[idx] = 0;
    this.particleArchCode[idx] = ARCH_NONE;
    this.particleOrgSlot[idx] = 0;
    this.detachedTimer[idx] = 0;
    this.particleFlash[idx] = 0;
    this.reproCooldown[idx] = 0;
    this.pendingRemove[idx] = 0;
    return 1;
  }

  private removeBondsForParticle(particleIdx: number): void {
    for (let bi = this.activeBondCount - 1; bi >= 0; bi--) {
      if (this.bondA[bi] === particleIdx || this.bondB[bi] === particleIdx) {
        const last = --this.activeBondCount;
        if (bi !== last) {
          this.bondA[bi] = this.bondA[last];
          this.bondB[bi] = this.bondB[last];
          this.bondRestLen[bi] = this.bondRestLen[last];
          this.bondStiffness[bi] = this.bondStiffness[last];
        }
      }
    }
  }

  private compactMarkedParticles(removeMask: Uint8Array, decrementTypesAfterIdx = -1): void {
    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    const remap = this.indexRemap;
    const n = this.activeCount;
    let writeIdx = 0;

    for (let i = 0; i < n; i++) {
      if (removeMask[i] !== 0) {
        remap[i] = -1;
        continue;
      }
      remap[i] = writeIdx;
      if (writeIdx !== i) {
        posX[writeIdx] = posX[i];
        posY[writeIdx] = posY[i];
        posZ[writeIdx] = posZ[i];
        velX[writeIdx] = velX[i];
        velY[writeIdx] = velY[i];
        velZ[writeIdx] = velZ[i];
        role[writeIdx] = role[i];
        race[writeIdx] = race[i];
        seed[writeIdx] = seed[i];
        energy[writeIdx] = energy[i];
        organismId[writeIdx] = organismId[i];
        neighborCount[writeIdx] = neighborCount[i];
        this.particleArchCode[writeIdx] = this.particleArchCode[i];
        this.particleOrgSlot[writeIdx] = this.particleOrgSlot[i];
        this.coreConnected[writeIdx] = this.coreConnected[i];
        this.detachedTimer[writeIdx] = this.detachedTimer[i];
        this.particleFlash[writeIdx] = this.particleFlash[i];
        this.particleColonyBonds[writeIdx] = this.particleColonyBonds[i];
        this.particleAnchored[writeIdx] = this.particleAnchored[i];
        this.reproCooldown[writeIdx] = this.reproCooldown[i];
      }
      const t = type[i];
      type[writeIdx] = decrementTypesAfterIdx >= 0 && t > decrementTypesAfterIdx ? t - 1 : t;
      writeIdx++;
    }

    this.activeCount = writeIdx;
    this.params.totalParticles = writeIdx;

    let bWrite = 0;
    for (let bi = 0; bi < this.activeBondCount; bi++) {
      const na = remap[this.bondA[bi]];
      const nb = remap[this.bondB[bi]];
      if (na < 0 || nb < 0) continue;
      this.bondA[bWrite] = na;
      this.bondB[bWrite] = nb;
      this.bondRestLen[bWrite] = this.bondRestLen[bi];
      this.bondStiffness[bWrite] = this.bondStiffness[bi];
      bWrite++;
    }
    this.activeBondCount = bWrite;
    this.coreConnectivityDirty = true;

    if (this.grabActive && this.grabCount > 0) {
      this.isGrabbedMask.fill(0, 0, n);
      let gWrite = 0;
      for (let k = 0; k < this.grabCount; k++) {
        const oldIdx = this.grabbedIndices[k];
        if (oldIdx < 0 || oldIdx >= n) continue;
        const newIdx = remap[oldIdx];
        if (newIdx < 0) continue;
        this.grabbedIndices[gWrite] = newIdx;
        this.grabOffsetX[gWrite] = this.grabOffsetX[k];
        this.grabOffsetY[gWrite] = this.grabOffsetY[k];
        this.grabOffsetZ[gWrite] = this.grabOffsetZ[k];
        this.isGrabbedMask[newIdx] = 1;
        gWrite++;
      }
      this.grabCount = gWrite;
      if (gWrite === 0) {
        this.grabActive = false;
      }
    }
  }

  private recountOrganisms(): void {
    this.raceCounts.fill(0);
    this.seenLineages.clear();
    let orgCount = 0;
    let hiSlot = 0;
    for (let s = 1; s < MAX_ORGANISMS; s++) {
      if (this.orgUsed[s] !== 0) {
        orgCount++;
        hiSlot = s;
        const r = this.orgRace[s];
        if (r < RACE_COUNT) this.raceCounts[r]++;
        const lid = this.orgLineageId[s];
        if (lid > 0) this.seenLineages.add(lid);
      }
    }
    this.highestOrgSlot = hiSlot;
    this.cachedOrganismCount = orgCount;
    this.cachedLineageCount = this.seenLineages.size;
    if (orgCount > 0) {
      const invOrg = 1 / orgCount;
      for (let r = 0; r < RACE_COUNT; r++) {
        this.raceShare[r] = this.raceCounts[r] * invOrg;
      }
    } else {
      this.raceShare.fill(0);
    }
  }

  public resize(newWidth: number, newHeight: number): void {
    const safeW = Math.max(200, newWidth);
    const safeH = Math.max(200, newHeight);
    this.worldWidth = safeW;
    this.worldHeight = safeH;
    this.maxFloat32X = floorToFloat32(safeW);
    this.maxFloat32Y = floorToFloat32(safeH);
    this.terrainField.rebuild(safeW, safeH, this.params.boundaryMode !== 'wrap', this.activeMapId);

    const { posX, posY } = this.buffers;
    const isWrap = this.params.boundaryMode === 'wrap';

    for (let i = 0; i < this.activeCount; i++) {
      if (isWrap) {
        posX[i] = wrapCoord(posX[i], safeW);
        if (posX[i] >= safeW) posX[i] = 0;
        posY[i] = wrapCoord(posY[i], safeH);
        if (posY[i] >= safeH) posY[i] = 0;
      } else {
        posX[i] = clamp(posX[i], 0, this.maxFloat32X);
        posY[i] = clamp(posY[i], 0, this.maxFloat32Y);
      }
    }
  }

  public setMatrixValue(r: number, c: number, v: number): void {
    const numTypes = this.params.numTypes;
    if (r < 0 || r >= numTypes || c < 0 || c >= numTypes) return;
    this.matrixFlat[r * MAX_TYPES + c] = clamp(v, -1, 1);
    this.activePresetId = null;
    this.rebuildBiomeMatrices();
  }

  public randomizeMatrix(): void {
    const numTypes = this.params.numTypes;
    for (let r = 0; r < numTypes; r++) {
      for (let c = 0; c < numTypes; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = Math.round((Math.random() * 2 - 1) * 100) / 100;
      }
    }
    this.activePresetId = null;
    this.rebuildBiomeMatrices();
  }

  public symmetrizeMatrix(): void {
    const numTypes = this.params.numTypes;
    for (let r = 0; r < numTypes; r++) {
      for (let c = r + 1; c < numTypes; c++) {
        const avg = 0.5 * (this.matrixFlat[r * MAX_TYPES + c] + this.matrixFlat[c * MAX_TYPES + r]);
        this.matrixFlat[r * MAX_TYPES + c] = avg;
        this.matrixFlat[c * MAX_TYPES + r] = avg;
      }
    }
    this.activePresetId = null;
    this.rebuildBiomeMatrices();
  }

  public zeroMatrix(): void {
    const numTypes = this.params.numTypes;
    for (let r = 0; r < numTypes; r++) {
      for (let c = 0; c < numTypes; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = 0;
      }
    }
    this.activePresetId = null;
    this.rebuildBiomeMatrices();
  }

  public loadPreset(id: string): void {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) {
      throw new Error(`Unknown preset: ${id}`);
    }

    this.endGrab();
    for (let i = 0; i < MAX_TYPES; i++) {
      this.speciesSlots[i] = i;
    }

    this.params.numTypes = clamp(Math.round(preset.numTypes), MIN_TYPES, MAX_TYPES);
    this.params.bioEnabled = preset.bioEnabled ?? false;
    this.allowedRefugeMask = (1 << RACE_COUNT) - 1;
    this.biomeGrid.rebuild(this.activeMapId);
    this.terrainField.rebuild(this.worldWidth, this.worldHeight, this.params.boundaryMode !== 'wrap', this.activeMapId);
    this.params.biomesEnabled = preset.paramsOverride?.biomesEnabled ?? (preset.bioEnabled ?? false);
    this.params.obstaclesEnabled = preset.paramsOverride?.obstaclesEnabled ?? (preset.bioEnabled ?? false);
    this.params.seasonsEnabled = preset.paramsOverride?.seasonsEnabled ?? (preset.bioEnabled ?? false);
    this.params.virusesEnabled = preset.paramsOverride?.virusesEnabled ?? (preset.bioEnabled ?? false);
    this.params.currentStrength =
      preset.paramsOverride?.currentStrength ?? DEFAULT_SIM_PARAMS.currentStrength;
    this.params.mutationRate =
      preset.paramsOverride?.mutationRate ?? DEFAULT_SIM_PARAMS.mutationRate;
    this.params.carryingCapacity =
      preset.paramsOverride?.carryingCapacity ?? DEFAULT_SIM_PARAMS.carryingCapacity;
    this.params.temperature = DEFAULT_SIM_PARAMS.temperature;
    this.params.lightExposure = DEFAULT_SIM_PARAMS.lightExposure;
    this.params.nutrientRichness = DEFAULT_SIM_PARAMS.nutrientRichness;
    this.params.toxicity = DEFAULT_SIM_PARAMS.toxicity;
    this.matrixFlat.fill(0);

    for (let r = 0; r < this.params.numTypes; r++) {
      for (let c = 0; c < this.params.numTypes; c++) {
        const val = preset.matrix[r]?.[c] ?? 0;
        this.matrixFlat[r * MAX_TYPES + c] = clamp(val, -1, 1);
      }
    }
    this.resetRaceMatrix();
    this.rebuildBiomeMatrices();

    const oldD = this.worldDepth;
    if (preset.paramsOverride) {
      if (preset.paramsOverride.rMax !== undefined) {
        this.params.rMax = Math.max(1, preset.paramsOverride.rMax);
      }
      if (preset.paramsOverride.forceStrength !== undefined) {
        this.params.forceStrength = Math.max(0, preset.paramsOverride.forceStrength);
      }
      if (preset.paramsOverride.beta !== undefined) {
        this.params.beta = clamp(preset.paramsOverride.beta, 0.15, 0.45);
      }
      if (preset.paramsOverride.viscosity !== undefined) {
        this.params.viscosity = clamp(preset.paramsOverride.viscosity, 0.05, 0.95);
      }
      if (preset.paramsOverride.depthRatio !== undefined) {
        this.params.depthRatio = clamp(preset.paramsOverride.depthRatio, 1.2, 4.0);
      }
    }
    this.rescaleDepth(oldD);

    this.activePresetId = id;
    if (preset.spawnRecipe && this.params.bioEnabled) {
      this.spawnClusteredRecipe(preset.spawnRecipe);
    } else {
      this.clearBonds();
      const target =
        this.activeCount > 0
          ? this.activeCount
          : clamp(DEFAULT_SIM_PARAMS.totalParticles, 1, MAX_PARTICLES);
      this.activeCount = target;
      this.params.totalParticles = target;
      this.spawnClusteredParticles(target);
    }
  }

  public resetPositions(): void {
    this.endGrab();
    const preset = this.activePresetId
      ? PRESETS.find((p) => p.id === this.activePresetId)
      : undefined;

    if (preset?.spawnRecipe && this.params.bioEnabled) {
      this.spawnClusteredRecipe(preset.spawnRecipe);
      return;
    }

    this.clearBonds();
    this.spawnClusteredParticles(this.activeCount);
  }

  public resetPhysicsParams(): void {
    const preset = this.activePresetId
      ? PRESETS.find((p) => p.id === this.activePresetId)
      : undefined;
    const overrides = preset?.paramsOverride;
    const patch: Partial<SimParams> = {
      forceStrength: overrides?.forceStrength ?? DEFAULT_SIM_PARAMS.forceStrength,
      rMax: overrides?.rMax ?? DEFAULT_SIM_PARAMS.rMax,
      beta: overrides?.beta ?? DEFAULT_SIM_PARAMS.beta,
      viscosity: overrides?.viscosity ?? DEFAULT_SIM_PARAMS.viscosity,
      depthRatio: overrides?.depthRatio ?? DEFAULT_SIM_PARAMS.depthRatio,
      boundaryMode: DEFAULT_SIM_PARAMS.boundaryMode,
      biomesEnabled: overrides?.biomesEnabled ?? DEFAULT_SIM_PARAMS.biomesEnabled,
      obstaclesEnabled: overrides?.obstaclesEnabled ?? DEFAULT_SIM_PARAMS.obstaclesEnabled,
      seasonsEnabled: overrides?.seasonsEnabled ?? (this.params.bioEnabled ? DEFAULT_SIM_PARAMS.seasonsEnabled : false),
      virusesEnabled: overrides?.virusesEnabled ?? (this.params.bioEnabled ? DEFAULT_SIM_PARAMS.virusesEnabled : false),
      maxVirions: DEFAULT_SIM_PARAMS.maxVirions,
      currentStrength: overrides?.currentStrength ?? DEFAULT_SIM_PARAMS.currentStrength,
      mutationRate: overrides?.mutationRate ?? DEFAULT_SIM_PARAMS.mutationRate,
      carryingCapacity: overrides?.carryingCapacity ?? DEFAULT_SIM_PARAMS.carryingCapacity,
      temperature: getMapEnvDefaults(this.activeMapId).temperature,
      lightExposure: getMapEnvDefaults(this.activeMapId).lightExposure,
      nutrientRichness: DEFAULT_SIM_PARAMS.nutrientRichness,
      toxicity: getMapEnvDefaults(this.activeMapId).toxicity,
      simSpeed: DEFAULT_SIM_PARAMS.simSpeed,
    };
    if (!this.params.bioEnabled) {
      patch.totalParticles = DEFAULT_SIM_PARAMS.totalParticles;
    }
    this.updateParams(patch);
  }

  public resetWorldSettings(): void {
    this.resetPhysicsParams();
    for (let r = 0; r < RACE_COUNT; r++) {
      for (let c = 0; c < RACE_COUNT; c++) {
        this.raceMatrixFlat[r * RACE_COUNT + c] = DEFAULT_RACE_MATRIX[r][c];
      }
    }
    const preset =
      (this.activePresetId ? PRESETS.find((p) => p.id === this.activePresetId) : undefined) ??
      PRESETS.find((p) => p.id === (this.params.bioEnabled ? 'ecosystem' : 'symbiosis'));
    if (preset) {
      const n = Math.min(this.params.numTypes, preset.matrix.length);
      for (let r = 0; r < n; r++) {
        const row = preset.matrix[r];
        const m = Math.min(this.params.numTypes, row.length);
        for (let c = 0; c < m; c++) {
          this.matrixFlat[r * MAX_TYPES + c] = row[c];
        }
      }
    }
    this.rebuildBiomeMatrices();
  }

  public addSpecies(spawnBatch?: number): void {
    if (this.params.numTypes >= MAX_TYPES) return;

    const usedSlots = new Uint8Array(MAX_TYPES);
    for (let t = 0; t < this.params.numTypes; t++) {
      usedSlots[this.speciesSlots[t]] = 1;
    }
    let nextSlot = 0;
    for (let s = 0; s < MAX_TYPES; s++) {
      if (usedSlots[s] === 0) {
        nextSlot = s;
        break;
      }
    }

    const tNew = this.params.numTypes;
    this.speciesSlots[tNew] = nextSlot;
    this.params.numTypes = tNew + 1;

    for (let c = 0; c <= tNew; c++) {
      this.matrixFlat[tNew * MAX_TYPES + c] = Math.round((Math.random() * 2 - 1) * 100) / 100;
    }
    for (let r = 0; r < tNew; r++) {
      this.matrixFlat[r * MAX_TYPES + tNew] = Math.round((Math.random() * 2 - 1) * 100) / 100;
    }
    this.rebuildBiomeMatrices();

    this.activePresetId = null;

    const desiredSpawn =
      spawnBatch !== undefined
        ? Math.max(0, Math.round(spawnBatch))
        : Math.max(50, Math.round(this.activeCount / Math.max(1, tNew)));
    const spawnCount = Math.max(0, Math.min(desiredSpawn, MAX_PARTICLES - this.activeCount));

    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const isWrap = this.params.boundaryMode === 'wrap';

    const cx = (0.2 + Math.random() * 0.6) * W;
    const cy = (0.2 + Math.random() * 0.6) * H;
    const cz = (0.2 + Math.random() * 0.6) * D;

    for (let k = 0; k < spawnCount; k++) {
      const idx = this.activeCount + k;
      let x = cx + gaussianJitter() * 140;
      let y = cy + gaussianJitter() * 140;
      let z = cz + gaussianJitter() * 0.2 * D;
      if (isWrap) {
        x = wrapCoord(x, W);
        y = wrapCoord(y, H);
        if (x >= W) x = 0;
        if (y >= H) y = 0;
      } else {
        x = clamp(x, 0, maxX);
        y = clamp(y, 0, maxY);
      }
      z = clamp(z, 0, maxZ);

      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = z;
      velX[idx] = 0;
      velY[idx] = 0;
      velZ[idx] = 0;
      type[idx] = tNew;
      role[idx] = nextSlot;
      race[idx] = 0;
      seed[idx] = Math.random();
      energy[idx] = 0.65;
      organismId[idx] = 0;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = ARCH_NONE;
      this.particleOrgSlot[idx] = 0;
      this.detachedTimer[idx] = 0;
      this.particleFlash[idx] = 0;
      this.reproCooldown[idx] = 0;
    }

    this.activeCount += spawnCount;
    this.params.totalParticles = this.activeCount;
  }

  public removeSpecies(typeIdx: number = this.params.numTypes - 1): void {
    const oldNumTypes = this.params.numTypes;
    if (oldNumTypes <= MIN_TYPES || typeIdx < 0 || typeIdx >= oldNumTypes) return;

    const removeMask = this.pendingRemove;
    const type = this.buffers.type;
    for (let i = 0; i < this.activeCount; i++) {
      removeMask[i] = type[i] === typeIdx ? 1 : 0;
    }
    this.compactMarkedParticles(removeMask, typeIdx);

    const removedSlot = this.speciesSlots[typeIdx];
    for (let t = typeIdx; t < oldNumTypes - 1; t++) {
      this.speciesSlots[t] = this.speciesSlots[t + 1];
    }
    this.speciesSlots[oldNumTypes - 1] = removedSlot;

    for (let r = typeIdx; r < oldNumTypes - 1; r++) {
      for (let c = 0; c < oldNumTypes; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = this.matrixFlat[(r + 1) * MAX_TYPES + c];
      }
    }
    for (let r = 0; r < oldNumTypes - 1; r++) {
      for (let c = typeIdx; c < oldNumTypes - 1; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = this.matrixFlat[r * MAX_TYPES + (c + 1)];
      }
      this.matrixFlat[r * MAX_TYPES + (oldNumTypes - 1)] = 0;
    }
    for (let c = 0; c < MAX_TYPES; c++) {
      this.matrixFlat[(oldNumTypes - 1) * MAX_TYPES + c] = 0;
    }

    this.params.numTypes = oldNumTypes - 1;
    this.activePresetId = null;
    this.rebuildBiomeMatrices();
    this.recountOrganisms();
  }

  public setTypeCount(typeIdx: number, targetCount: number): void {
    if (typeIdx < 0 || typeIdx >= this.params.numTypes) return;

    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
      role,
      race,
      seed,
      energy,
      organismId,
      neighborCount,
    } = this.buffers;
    let existing = 0;
    for (let i = 0; i < this.activeCount; i++) {
      if (type[i] === typeIdx) existing++;
    }

    const maxAllowed = existing + (MAX_PARTICLES - this.activeCount);
    const target = clamp(Math.round(targetCount), 0, maxAllowed);
    if (target === existing) return;

    if (target > existing) {
      const addCount = target - existing;
      const W = this.worldWidth;
      const H = this.worldHeight;
      const maxZ = this.maxFloat32Z;
      const slotRole = this.speciesSlots[typeIdx];
      for (let k = 0; k < addCount; k++) {
        const idx = this.activeCount + k;
        posX[idx] = Math.random() * W;
        if (posX[idx] >= W) posX[idx] = 0;
        posY[idx] = Math.random() * H;
        if (posY[idx] >= H) posY[idx] = 0;
        posZ[idx] = Math.random() * maxZ;
        velX[idx] = 0;
        velY[idx] = 0;
        velZ[idx] = 0;
        type[idx] = typeIdx;
        role[idx] = slotRole;
        race[idx] = 0;
        seed[idx] = Math.random();
        energy[idx] = 0.65;
        organismId[idx] = 0;
        neighborCount[idx] = 0;
        this.particleArchCode[idx] = ARCH_NONE;
        this.particleOrgSlot[idx] = 0;
        this.detachedTimer[idx] = 0;
        this.particleFlash[idx] = 0;
        this.reproCooldown[idx] = 0;
      }
      this.activeCount += addCount;
      this.params.totalParticles = this.activeCount;
    } else {
      const removeMask = this.pendingRemove;
      let keptOfType = 0;
      for (let i = 0; i < this.activeCount; i++) {
        if (type[i] === typeIdx) {
          if (keptOfType >= target) {
            removeMask[i] = 1;
            continue;
          }
          keptOfType++;
        }
        removeMask[i] = 0;
      }
      this.compactMarkedParticles(removeMask);
      this.recountOrganisms();
    }
  }

  public redistributeEvenly(): void {
    const numTypes = this.params.numTypes;
    const type = this.buffers.type;
    const role = this.buffers.role;
    for (let i = 0; i < this.activeCount; i++) {
      const t = i % numTypes;
      type[i] = t;
      role[i] = this.speciesSlots[t];
    }
  }

  public setTotalParticles(count: number): void {
    const target = clamp(Math.round(count), 1, MAX_PARTICLES);

    // In Ecosystem mode, increasing Total Particle Count spawns raw Nutrients (outside rock)
    if (this.params.bioEnabled && target > this.activeCount) {
      const addCount = target - this.activeCount;
      const nutType = this.findTypeForSlot(ROLE_NUTRIENT);
      const fallbackType = nutType >= 0 ? nutType : 0;
      const W = this.worldWidth;
      const H = this.worldHeight;
      const D = this.worldDepth;
      const maxX = this.maxFloat32X;
      const maxY = this.maxFloat32Y;
      const maxZ = this.maxFloat32Z;
      const isWrap = this.params.boundaryMode === 'wrap';
      const {
        posX, posY, posZ, velX, velY, velZ,
        type, role, race, seed, energy, organismId, neighborCount,
      } = this.buffers;
      for (let k = 0; k < addCount; k++) {
        const idx = this.activeCount + k;
        let x = Math.random() * W;
        let y = Math.random() * H;
        if (isWrap) {
          if (x >= W) x = 0;
          if (y >= H) y = 0;
        } else {
          x = clamp(x, 0, maxX);
          y = clamp(y, 0, maxY);
        }
        if (this.params.obstaclesEnabled) {
          this.terrainField.findOpenSpot(x, y, 16, W, H, this.openSpotScratch);
          x = this.openSpotScratch[0];
          y = this.openSpotScratch[1];
        }
        posX[idx] = x;
        posY[idx] = y;
        posZ[idx] = clamp((0.10 + Math.random() * 0.80) * D, 0, maxZ);
        velX[idx] = (Math.random() - 0.5) * 18;
        velY[idx] = (Math.random() - 0.5) * 18;
        velZ[idx] = 0;
        type[idx] = fallbackType;
        role[idx] = ROLE_NUTRIENT;
        race[idx] = 0;
        seed[idx] = Math.random();
        energy[idx] = 0.65;
        organismId[idx] = 0;
        neighborCount[idx] = 0;
        this.particleArchCode[idx] = ARCH_NONE;
        this.particleOrgSlot[idx] = 0;
        this.detachedTimer[idx] = 0;
        this.particleFlash[idx] = 0;
        this.reproCooldown[idx] = 0;
      }
      this.activeCount += addCount;
      this.params.totalParticles = this.activeCount;
      return;
    }

    const numTypes = this.params.numTypes;

    if (this.activeCount === 0) {
      const base = Math.floor(target / numTypes);
      const rem = target % numTypes;
      for (let t = 0; t < numTypes; t++) {
        this.setTypeCount(t, t < rem ? base + 1 : base);
      }
      return;
    }

    const currentCounts = new Array<number>(numTypes).fill(0);
    const type = this.buffers.type;
    for (let i = 0; i < this.activeCount; i++) {
      const t = type[i];
      if (t < numTypes) currentCounts[t]++;
    }

    const scale = target / this.activeCount;
    const newCounts = new Array<number>(numTypes).fill(0);
    const remainders = new Array<number>(numTypes).fill(0);
    let allocated = 0;

    for (let t = 0; t < numTypes; t++) {
      const exact = currentCounts[t] * scale;
      const floored = Math.floor(exact);
      newCounts[t] = floored;
      remainders[t] = exact - floored;
      allocated += floored;
    }

    const deficit = target - allocated;
    if (deficit > 0) {
      const order = Array.from({ length: numTypes }, (_, idx) => idx);
      order.sort((a, b) => remainders[b] - remainders[a] || a - b);
      for (let k = 0; k < deficit; k++) {
        newCounts[order[k]] += 1;
      }
    }

    for (let t = 0; t < numTypes; t++) {
      if (newCounts[t] < currentCounts[t]) {
        this.setTypeCount(t, newCounts[t]);
      }
    }
    for (let t = 0; t < numTypes; t++) {
      if (newCounts[t] > currentCounts[t]) {
        this.setTypeCount(t, newCounts[t]);
      }
    }
  }

  public updateParams(patch: Partial<SimParams>): void {
    const oldD = this.worldDepth;
    const oldBoundaryMode = this.params.boundaryMode;

    if (patch.forceStrength !== undefined) {
      this.params.forceStrength = Math.max(0, patch.forceStrength);
    }
    if (patch.rMax !== undefined) {
      this.params.rMax = Math.max(1, patch.rMax);
    }
    if (patch.beta !== undefined) {
      this.params.beta = clamp(patch.beta, 0.15, 0.45);
    }
    if (patch.viscosity !== undefined) {
      this.params.viscosity = clamp(patch.viscosity, 0.05, 0.95);
    }
    if (patch.depthRatio !== undefined) {
      this.params.depthRatio = clamp(patch.depthRatio, 1.2, 4.0);
    }
    if (patch.boundaryMode !== undefined) {
      this.params.boundaryMode = patch.boundaryMode;
    }
    if (patch.bioEnabled !== undefined) {
      this.params.bioEnabled = patch.bioEnabled;
    }
    if (patch.biomesEnabled !== undefined) {
      this.params.biomesEnabled = patch.biomesEnabled;
    }
    if (patch.obstaclesEnabled !== undefined) {
      this.params.obstaclesEnabled = patch.obstaclesEnabled;
    }
    if (patch.seasonsEnabled !== undefined) {
      this.params.seasonsEnabled = patch.seasonsEnabled;
    }
    if (patch.virusesEnabled !== undefined) {
      this.params.virusesEnabled = patch.virusesEnabled;
    }
    if (patch.currentStrength !== undefined) {
      this.params.currentStrength = clamp(patch.currentStrength, 0, 2.0);
    }
    if (patch.mutationRate !== undefined) {
      this.params.mutationRate = clamp(patch.mutationRate, 0, 1.0);
    }
    if (patch.carryingCapacity !== undefined) {
      this.params.carryingCapacity = clamp(Math.round(patch.carryingCapacity), 500, MAX_PARTICLES);
    }
    if (patch.temperature !== undefined) {
      this.params.temperature = clamp(patch.temperature, 0, 80);
    }
    if (patch.lightExposure !== undefined) {
      this.params.lightExposure = clamp(patch.lightExposure, 0, 2.5);
    }
    if (patch.nutrientRichness !== undefined) {
      this.params.nutrientRichness = clamp(patch.nutrientRichness, 0, 2.5);
    }
    if (patch.toxicity !== undefined) {
      this.params.toxicity = clamp(patch.toxicity, 0, 1.0);
    }
    if (patch.simSpeed !== undefined) {
      this.params.simSpeed = clamp(patch.simSpeed, 0.25, 8.0);
    }
    if (patch.paused !== undefined) {
      this.params.paused = patch.paused;
    }

    this.rescaleDepth(oldD);

    if (patch.boundaryMode !== undefined && patch.boundaryMode !== oldBoundaryMode) {
      this.terrainField.rebuild(this.worldWidth, this.worldHeight, this.params.boundaryMode !== 'wrap', this.activeMapId);
      const { posX, posY } = this.buffers;
      const W = this.worldWidth;
      const H = this.worldHeight;
      const isWrap = this.params.boundaryMode === 'wrap';
      for (let i = 0; i < this.activeCount; i++) {
        if (isWrap) {
          posX[i] = wrapCoord(posX[i], W);
          posY[i] = wrapCoord(posY[i], H);
          if (posX[i] >= W) posX[i] = 0;
          if (posY[i] >= H) posY[i] = 0;
        } else {
          posX[i] = clamp(posX[i], 0, this.maxFloat32X);
          posY[i] = clamp(posY[i], 0, this.maxFloat32Y);
        }
      }
    }

    if (patch.totalParticles !== undefined && patch.totalParticles !== this.activeCount) {
      this.setTotalParticles(patch.totalParticles);
    }
  }

  public getBuffers(): ParticleBuffers {
    return this.buffers;
  }

  public getBonds(): BondBuffers {
    return {
      bondA: this.bondA,
      bondB: this.bondB,
      restLen: this.bondRestLen,
      stiffness: this.bondStiffness,
      activeCount: this.activeBondCount,
    };
  }

  public getMapId(): MapId {
    return this.activeMapId;
  }

  private setMap(mapId: MapId): void {
    this.activeMapId = mapId;
    this.biomeGrid.rebuild(mapId);
    this.terrainField.rebuild(
      this.worldWidth,
      this.worldHeight,
      this.params.boundaryMode !== 'wrap',
      mapId
    );
  }

  public getOrganismCount(): number {
    return this.cachedOrganismCount;
  }

  public getLastStepMs(): number {
    return this.lastStepMs;
  }

  public getSimTime(): number {
    return this.simTime;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getWorldSize(): { width: number; height: number; depth: number } {
    return {
      width: this.worldWidth,
      height: this.worldHeight,
      depth: this.worldDepth,
    };
  }

  public getSpeciesSlots(): Uint8Array {
    return this.speciesSlots;
  }

  public getMatrixFlat(): Float32Array {
    return this.matrixFlat;
  }

  public getParams(): SimParams {
    return { ...this.params };
  }

  public getSeasonState(): SeasonState {
    const dayPhase = ((this.cycleTime / DAY_PERIOD_SEC) % 1 + 1) % 1;
    const seasonPhase = ((this.cycleTime / SEASON_PERIOD_SEC) % 1 + 1) % 1;
    const dayWave = Math.sin(dayPhase * Math.PI * 2);
    const seasonWave = Math.sin(seasonPhase * Math.PI * 2);
    const seasonName: SeasonState['seasonName'] =
      seasonPhase < 0.25
        ? 'Spring'
        : seasonPhase < 0.5
          ? 'Summer'
          : seasonPhase < 0.75
            ? 'Autumn'
            : 'Winter';
    const timeOfDay: SeasonState['timeOfDay'] =
      dayPhase < 0.15 || dayPhase >= 0.90
        ? 'Dawn'
        : dayPhase < 0.45
          ? 'Day'
          : dayPhase < 0.60
            ? 'Dusk'
            : 'Night';
    const active = this.params.seasonsEnabled && this.params.bioEnabled;
    const effectiveLight = active
      ? clamp(this.params.lightExposure * (1.0 + 0.52 * dayWave + 0.28 * seasonWave), 0, 2.5)
      : this.params.lightExposure;
    const effectiveTemp = active
      ? clamp(this.params.temperature + 14.0 * seasonWave + 3.0 * dayWave, 0, 80)
      : this.params.temperature;
    return {
      dayPhase,
      seasonPhase,
      seasonName,
      timeOfDay,
      effectiveTemp,
      effectiveLight,
    };
  }

  public getEffectiveEnv(): { temperature: number; lightExposure: number; toxicity: number } {
    const s = this.getSeasonState();
    return {
      temperature: s.effectiveTemp,
      lightExposure: s.effectiveLight,
      toxicity: this.params.toxicity,
    };
  }

  private recordHistorySample(): void {
    const idx = this.histHead;
    this.histPlant[idx] = Math.min(65535, this.raceCounts[RACE_PLANT]);
    this.histArchaea[idx] = Math.min(65535, this.raceCounts[RACE_ARCHAEA]);
    this.histFungi[idx] = Math.min(65535, this.raceCounts[RACE_FUNGI]);
    this.histBacteria[idx] = Math.min(65535, this.raceCounts[RACE_BACTERIA]);
    this.histProtist[idx] = Math.min(65535, this.raceCounts[RACE_PROTIST]);
    this.histAnimal[idx] = Math.min(65535, this.raceCounts[RACE_ANIMAL]);
    this.histLineages[idx] = Math.min(65535, this.cachedLineageCount);
    this.histHead = (idx + 1) % HISTORY_LEN;
    if (this.histCount < HISTORY_LEN) {
      this.histCount++;
    }
  }

  public getPopulationHistory(): PopulationHistory {
    const len = this.histCount;
    const plants = new Array<number>(len);
    const archaea = new Array<number>(len);
    const fungi = new Array<number>(len);
    const bacteria = new Array<number>(len);
    const protists = new Array<number>(len);
    const animals = new Array<number>(len);
    const lineages = new Array<number>(len);
    const start = (this.histHead - len + HISTORY_LEN) % HISTORY_LEN;
    for (let i = 0; i < len; i++) {
      const idx = (start + i) % HISTORY_LEN;
      plants[i] = this.histPlant[idx];
      archaea[i] = this.histArchaea[idx];
      fungi[i] = this.histFungi[idx];
      bacteria[i] = this.histBacteria[idx];
      protists[i] = this.histProtist[idx];
      animals[i] = this.histAnimal[idx];
      lineages[i] = this.histLineages[idx];
    }
    return {
      plants,
      archaea,
      fungi,
      bacteria,
      protists,
      animals,
      lineages,
      crossovers: this.crossoverCount,
    };
  }

  public getVirions(): { data: Float32Array; count: number } {
    const count = this.activeVirionCount;
    const out = this.virionRenderData;
    for (let v = 0; v < count; v++) {
      const base = v * VIRION_FLOATS;
      out[base] = this.virionX[v];
      out[base + 1] = this.virionY[v];
      out[base + 2] = this.virionZ[v];
      out[base + 3] = this.virionTargetRace[v] + this.virionKind[v] * 8;
      out[base + 4] = this.virionAge[v];
    }
    return { data: out, count };
  }

  public getInfectedMask(): Uint8Array {
    return this.particleInfected;
  }

  public getVirionCount(): number {
    return this.activeVirionCount;
  }

  public getInfectedCount(): number {
    return this.cachedInfectedCount;
  }

  public getEndosymbiosisCount(): number {
    return this.endosymbiosisCount;
  }

  public getSnapshot(
    optics: OpticsParams,
    fps: number,
    camera?: CameraState,
    grabState?: GrabState,
    inspectedOrgId?: number | null,
    followInspected = false,
    usingWorker = false
  ): HudSnapshot {
    const numTypes = this.params.numTypes;
    const matrix: number[][] = new Array(numTypes);
    for (let r = 0; r < numTypes; r++) {
      const row = new Array<number>(numTypes);
      for (let c = 0; c < numTypes; c++) {
        row[c] = this.matrixFlat[r * MAX_TYPES + c];
      }
      matrix[r] = row;
    }

    const speciesSlots = new Array<number>(numTypes);
    for (let t = 0; t < numTypes; t++) {
      speciesSlots[t] = this.speciesSlots[t];
    }

    const typeCounts = new Array<number>(numTypes).fill(0);
    const type = this.buffers.type;
    for (let i = 0; i < this.activeCount; i++) {
      const t = type[i];
      if (t < numTypes) {
        typeCounts[t]++;
      }
    }

    this.recountOrganisms();

    return {
      params: { ...this.params },
      optics: { ...optics },
      matrix,
      speciesSlots,
      typeCounts,
      raceCounts: Array.from(this.raceCounts),
      raceMatrix: this.getRaceMatrix(),
      customGenomes: this.getCustomGenomes(),
      activePresetId: this.activePresetId,
      mapId: this.activeMapId,
      fps,
      simStepMs: this.lastStepMs,
      usingWorker,
      camera: camera
        ? { ...camera }
        : { x: this.worldWidth * 0.5, y: this.worldHeight * 0.5, zoom: 1 },
      worldSize: this.getWorldSize(),
      organismCount: this.cachedOrganismCount,
      lineageCount: this.cachedLineageCount,
      bondCount: this.activeBondCount,
      virionCount: this.activeVirionCount,
      infectedCount: this.cachedInfectedCount,
      endosymbiosisCount: this.endosymbiosisCount,
      simTime: this.simTime,
      grabState: grabState ? { ...grabState } : { ...EMPTY_GRAB_STATE },
      inspectedOrganism: inspectedOrgId ? this.getInspectedOrganism(inspectedOrgId) : null,
      followInspected,
      season: this.getSeasonState(),
      history: this.getPopulationHistory(),
    };
  }

  private rescaleDepth(oldD: number): void {
    const newD = this.params.depthRatio * this.params.rMax;
    this.worldDepth = newD;
    this.maxFloat32Z = floorToFloat32(newD);
    if (oldD > 0 && Math.abs(newD - oldD) > 1e-9) {
      const ratio = newD / oldD;
      const posZ = this.buffers.posZ;
      for (let i = 0; i < this.activeCount; i++) {
        posZ[i] = clamp(posZ[i] * ratio, 0, this.maxFloat32Z);
      }
      this.grabZ = clamp(this.grabZ * ratio, 0, this.maxFloat32Z);
    }
  }
}
