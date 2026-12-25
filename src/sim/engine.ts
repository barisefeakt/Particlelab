import { DEFAULT_SIM_PARAMS, PRESETS, type SpawnRecipe } from '../config/presets';
import {
  BIOME_COUNT,
  BIOME_VENT,
  BIOME_ZONE_COUNT,
  BIOME_ZONE_SEEDS,
  BIOMES,
  BiomeFieldGrid,
  buildBiomeMatrices,
  sampleCurrentFieldInto,
} from './biomes';
import { getArchetypeBlueprint, ROLE_MASS } from './organisms';
import { SpatialGrid } from './spatialGrid';
import {
  type BondBuffers,
  type CameraState,
  type GrabState,
  type HudSnapshot,
  type InspectedOrganism,
  MAX_BONDS,
  MAX_PARTICLES,
  MAX_TYPES,
  MIN_TYPES,
  type OpticsParams,
  type OrganismAiState,
  type OrganismArchetypeId,
  type ParticleBuffers,
  ROLE_ARMOR,
  ROLE_CORE,
  ROLE_EMITTER,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_NUTRIENT,
  ROLE_SENSOR,
  type SimParams,
  WORLD_HEIGHT,
  WORLD_WIDTH,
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

const MAX_ORGANISMS = 2048;

function archToCode(arch: LivingArchetype): number {
  switch (arch) {
    case 'swimmer':
      return ARCH_SWIMMER;
    case 'predator':
      return ARCH_PREDATOR;
    case 'producer':
      return ARCH_PRODUCER;
    case 'worm':
      return ARCH_WORM;
    case 'reef':
      return ARCH_REEF;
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

const MAX_PENDING_BUDS = 4;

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
  private readonly particleRole: Uint8Array;
  private readonly particleArchCode: Uint8Array;
  private readonly particleOrgSlot: Uint16Array;
  private readonly particleInvMass: Float32Array;
  private readonly particleBiome: Uint8Array;
  private readonly particleBiomeCell: Int32Array;

  // Flat per-organism biomechanics & stateful AI pool (slot 0 = unused)
  private readonly orgUsed = new Uint8Array(MAX_ORGANISMS);
  private readonly orgIdBySlot = new Int32Array(MAX_ORGANISMS);
  private readonly orgArch = new Uint8Array(MAX_ORGANISMS);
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
  private nextSlotCursor = 1;

  // Pre-allocated bud queue
  private readonly budArch = new Uint8Array(MAX_PENDING_BUDS);
  private readonly budParentSlot = new Uint16Array(MAX_PENDING_BUDS);
  private readonly budX = new Float32Array(MAX_PENDING_BUDS);
  private readonly budY = new Float32Array(MAX_PENDING_BUDS);
  private readonly budZ = new Float32Array(MAX_PENDING_BUDS);
  private pendingBudCount = 0;

  // Biome grid & per-biome interaction tables
  private readonly biomeGrid = new BiomeFieldGrid();
  private readonly biomeMatrices: Float32Array[];
  private readonly muByBiome = new Float32Array(BIOME_COUNT);
  private readonly currScratch = new Float32Array(2);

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
  private readonly activeOrgSet = new Set<number>();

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
  private cachedOrganismCount = 0;
  private activePresetId: string | null = null;

  constructor(worldWidth = WORLD_WIDTH, worldHeight = WORLD_HEIGHT) {
    this.buffers = {
      posX: new Float32Array(MAX_PARTICLES),
      posY: new Float32Array(MAX_PARTICLES),
      posZ: new Float32Array(MAX_PARTICLES),
      velX: new Float32Array(MAX_PARTICLES),
      velY: new Float32Array(MAX_PARTICLES),
      velZ: new Float32Array(MAX_PARTICLES),
      type: new Uint8Array(MAX_PARTICLES),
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

    this.particleRole = new Uint8Array(MAX_PARTICLES);
    this.particleArchCode = new Uint8Array(MAX_PARTICLES);
    this.particleOrgSlot = new Uint16Array(MAX_PARTICLES);
    this.particleInvMass = new Float32Array(MAX_PARTICLES);
    this.particleBiome = new Uint8Array(MAX_PARTICLES);
    this.particleBiomeCell = new Int32Array(MAX_PARTICLES);

    this.biomeMatrices = Array.from(
      { length: BIOME_COUNT },
      () => new Float32Array(MAX_TYPES * MAX_TYPES)
    );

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
    this.speciesSlots = new Uint8Array(MAX_TYPES);
    for (let i = 0; i < MAX_TYPES; i++) {
      this.speciesSlots[i] = i;
    }
    this.matrixFlat = new Float32Array(MAX_TYPES * MAX_TYPES);

    this.worldWidth = Math.max(200, worldWidth);
    this.worldHeight = Math.max(200, worldHeight);
    this.worldDepth = this.params.depthRatio * this.params.rMax;
    this.maxFloat32X = floorToFloat32(this.worldWidth);
    this.maxFloat32Y = floorToFloat32(this.worldHeight);
    this.maxFloat32Z = floorToFloat32(this.worldDepth);

    this.loadPreset('ecosystem');
  }

  private allocOrgSlot(orgId: number, archCode: number, rotAngle: number): number {
    for (let tries = 0; tries < MAX_ORGANISMS - 1; tries++) {
      const s = this.nextSlotCursor++;
      if (this.nextSlotCursor >= MAX_ORGANISMS) this.nextSlotCursor = 1;
      if (this.orgUsed[s] === 0) {
        this.orgUsed[s] = 1;
        this.orgIdBySlot[s] = orgId;
        this.orgArch[s] = archCode;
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
    this.orgUsed.fill(0);
    this.orgIdBySlot.fill(0);
    this.cachedOrganismCount = 0;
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

    return {
      id: orgId,
      archetype: CODE_TO_ARCH[this.orgArch[slot]] ?? 'swimmer',
      aiState: AI_NAMES[this.orgAiState[slot]] ?? 'foraging',
      biomeId,
      biomeName: this.params.biomesEnabled
        ? BIOMES[biomeId]?.name ?? 'Open Fluid'
        : 'Uniform Fluid',
      dotCount: count,
      avgEnergy: sumE / count,
      ageSeconds: this.orgAge[slot],
      offspring: this.orgOffspring[slot],
      centerX: cx,
      centerY: cy,
      centerZ: cz,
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

  public isGrabbing(): boolean {
    return this.grabActive && this.grabCount > 0;
  }

  private findTypeForSlot(slot: number): number {
    for (let t = 0; t < this.params.numTypes; t++) {
      if (this.speciesSlots[t] === slot) return t;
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

  public spawnOrganism(
    archetypeId: OrganismArchetypeId,
    centerX: number,
    centerY: number,
    centerZ?: number,
    cloudCount = 32
  ): number {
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

    const { posX, posY, posZ, velX, velY, velZ, type, seed, energy, organismId, neighborCount } =
      this.buffers;

    if (archetypeId === 'nutrient-cloud') {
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
        z = clamp(z, 0.04 * D, Math.min(maxZ, 0.96 * D));

        posX[idx] = x;
        posY[idx] = y;
        posZ[idx] = z;
        velX[idx] = (Math.random() - 0.5) * 18;
        velY[idx] = (Math.random() - 0.5) * 18;
        velZ[idx] = 0;
        type[idx] = fallbackType;
        seed[idx] = Math.random();
        energy[idx] = 0.65;
        organismId[idx] = 0;
        neighborCount[idx] = 0;
        this.particleArchCode[idx] = ARCH_NONE;
        this.particleOrgSlot[idx] = 0;
        this.reproCooldown[idx] = 0;
      }
      this.params.totalParticles = this.activeCount;
      return 0;
    }

    const blueprint = getArchetypeBlueprint(archetypeId);
    const nodeCount = blueprint.nodes.length;
    const edgeCount = blueprint.edges.length;

    if (
      this.activeCount + nodeCount > MAX_PARTICLES ||
      this.activeBondCount + edgeCount > MAX_BONDS
    ) {
      return 0;
    }

    const orgId = this.nextOrganismId++;
    const aCode = archToCode(archetypeId);
    const rot = Math.random() * Math.PI * 2;
    const orgSlot = this.allocOrgSlot(orgId, aCode, rot);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const baseIdx = this.activeCount;

    for (let i = 0; i < nodeCount; i++) {
      const node = blueprint.nodes[i];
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
      z = clamp(z, 0.05 * D, Math.min(maxZ, 0.95 * D));

      const mappedType = this.findTypeForSlot(node.role);
      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = z;
      velX[idx] = 0;
      velY[idx] = 0;
      velZ[idx] = 0;
      type[idx] = mappedType >= 0 ? mappedType : node.role % this.params.numTypes;
      seed[idx] = Math.random();
      energy[idx] = 0.95;
      organismId[idx] = orgId;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = aCode;
      this.particleOrgSlot[idx] = orgSlot;
      this.reproCooldown[idx] = 6.0 + Math.random() * 6.0;
    }

    for (let e = 0; e < edgeCount; e++) {
      const [na, nb, stiffMul] = blueprint.edges[e];
      const aNode = blueprint.nodes[na];
      const bNode = blueprint.nodes[nb];
      const ddx = bNode.dx - aNode.dx;
      const ddy = bNode.dy - aNode.dy;
      const ddz = bNode.dz - aNode.dz;
      const restLen = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      this.addBondInternal(
        baseIdx + na,
        baseIdx + nb,
        restLen,
        blueprint.baseStiffness * stiffMul
      );
    }

    this.params.totalParticles = this.activeCount;
    this.cachedOrganismCount++;
    return orgId;
  }

  private spawnClusteredRecipe(recipe: SpawnRecipe): void {
    this.endGrab();
    this.activeCount = 0;
    this.activeBondCount = 0;
    this.orgUsed.fill(0);
    this.orgIdBySlot.fill(0);
    this.cachedOrganismCount = 0;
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

    for (let i = 0; i < recipe.producers; i++) {
      const p = pickHubPos(220);
      this.spawnOrganism('producer', p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.reefs; i++) {
      const p = pickHubPos(210);
      this.spawnOrganism('reef', p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.worms; i++) {
      const p = pickHubPos(260);
      this.spawnOrganism('worm', p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.swimmers; i++) {
      const p = pickHubPos(290);
      this.spawnOrganism('swimmer', p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.predators; i++) {
      const p = pickHubPos(320);
      this.spawnOrganism('predator', p.x, p.y, p.z);
    }
    for (let i = 0; i < recipe.nutrientClouds; i++) {
      const p = pickHubPos(300);
      this.spawnOrganism('nutrient-cloud', p.x, p.y, p.z, recipe.particlesPerCloud);
    }

    const nutType = this.findTypeForSlot(ROLE_NUTRIENT);
    const fallbackType = nutType >= 0 ? nutType : 0;
    const isWrap = this.params.boundaryMode === 'wrap';
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const { posX, posY, posZ, velX, velY, velZ, type, seed, energy, organismId, neighborCount } =
      this.buffers;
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
      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = clamp((0.06 + Math.random() * 0.88) * D, 0, maxZ);
      velX[idx] = (Math.random() - 0.5) * 20;
      velY[idx] = (Math.random() - 0.5) * 20;
      velZ[idx] = 0;
      type[idx] = fallbackType;
      seed[idx] = Math.random();
      energy[idx] = 0.65;
      organismId[idx] = 0;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = ARCH_NONE;
      this.particleOrgSlot[idx] = 0;
      this.reproCooldown[idx] = 0;
    }
    this.params.totalParticles = this.activeCount;
  }

  private spawnClusteredParticles(count: number): void {
    const { posX, posY, posZ, velX, velY, velZ, type, seed, energy, organismId, neighborCount } =
      this.buffers;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const isWrap = this.params.boundaryMode === 'wrap';
    const numTypes = this.params.numTypes;

    const numClusters = Math.max(6, Math.min(18, Math.round(count / 170)));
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
      z = clamp(z, 0.04 * D, Math.min(maxZ, 0.96 * D));

      posX[i] = x;
      posY[i] = y;
      posZ[i] = z;
      velX[i] = 0;
      velY[i] = 0;
      velZ[i] = 0;
      type[i] = i % numTypes;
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

    const clampedDt = Math.min(Math.max(dt, 0), 0.033);
    const n = this.activeCount;
    if (clampedDt <= 0 || n <= 0) return;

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
    const currentStrength = this.params.currentStrength;

    const {
      posX,
      posY,
      posZ,
      velX,
      velY,
      velZ,
      type,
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
      speciesSlots,
      pendingRemove,
      particleRole,
      particleArchCode,
      particleOrgSlot,
      particleInvMass,
      particleBiome,
      particleBiomeCell,
      biomeGrid,
      biomeMatrices,
    } = this;

    // Precompute flat role, mass, and biome cell caches once per step
    if (bioEnabled || this.activeBondCount > 0 || biomesEnabled) {
      for (let i = 0; i < n; i++) {
        const r = speciesSlots[type[i]];
        particleRole[i] = r;
        particleInvMass[i] = 1 / (ROLE_MASS[r] ?? 1.0);
        if (biomesEnabled) {
          const cell = biomeGrid.sampleCellIndex(posX[i], posY[i], W, H);
          particleBiomeCell[i] = cell;
          particleBiome[i] = biomeGrid.biomeId[cell];
        }
      }
    }

    // Reset per-organism accumulators for stateful AI pass
    if (bioEnabled) {
      pendingRemove.fill(0, 0, n);
      steerX.fill(0, 0, n);
      steerY.fill(0, 0, n);
      steerZ.fill(0, 0, n);
      this.pendingBudCount = 0;
      for (let s = 1; s < MAX_ORGANISMS; s++) {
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
        }
      }
    }

    this.spatialGrid.build(posX, posY, posZ, n, W, H, D, rMax, this.params.boundaryMode);

    const grid = this.spatialGrid;
    const nx = grid.nx;
    const ny = grid.ny;
    const nz = grid.nz;
    const nxy = nx * ny;
    const maxCx = nx - 1;
    const maxCy = ny - 1;
    const maxCz = nz - 1;
    const invCellX = 1 / grid.cellSizeX;
    const invCellY = 1 / grid.cellSizeY;
    const invCellZ = 1 / grid.cellSizeZ;
    const cellHead = grid.cellHead;
    const particleNext = grid.particleNext;

    const dxStart = isWrap ? (nx <= 2 ? 0 : -1) : -1;
    const dxEnd = isWrap ? (nx === 1 ? 0 : 1) : 1;
    const dyStart = isWrap ? (ny <= 2 ? 0 : -1) : -1;
    const dyEnd = isWrap ? (ny === 1 ? 0 : 1) : 1;

    const eatDist2 = 34 * 34;
    const siphonDist2 = 38 * 38;

    for (let i = 0; i < n; i++) {
      const px = posX[i];
      const py = posY[i];
      const pz = posZ[i];
      const ti = type[i];
      const typeOffset = ti * MAX_TYPES;
      const roleI = bioEnabled ? particleRole[i] : 0;
      const orgI = bioEnabled ? organismId[i] : 0;
      const slotI = bioEnabled ? particleOrgSlot[i] : 0;
      const isPredator = bioEnabled && particleArchCode[i] === ARCH_PREDATOR;

      const activeMatrix = biomesEnabled ? biomeMatrices[particleBiome[i]] : matrixFlat;
      const forceScale = biomesEnabled
        ? baseForceScale * biomeGrid.forceMul[particleBiomeCell[i]]
        : baseForceScale;

      if (bioEnabled && slotI > 0 && this.orgUsed[slotI] !== 0) {
        this.orgCenterX[slotI] += px;
        this.orgCenterY[slotI] += py;
        this.orgCenterZ[slotI] += pz;
        this.orgEnergySum[slotI] += energy[i];
        this.orgDotCount[slotI]++;
      }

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

      let ax = 0;
      let ay = 0;
      let az = 0;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let tx = 0;
      let ty = 0;
      let tz = 0;
      let nCount = 0;

      for (let ncz = czStart; ncz <= czEnd; ncz++) {
        const zBase = ncz * nxy;
        for (let dyOff = dyStart; dyOff <= dyEnd; dyOff++) {
          let ncy = cy + dyOff;
          if (isWrap) {
            if (ncy < 0) ncy += ny;
            else if (ncy >= ny) ncy -= ny;
          } else {
            if (ncy < 0 || ncy >= ny) continue;
          }
          const yzBase = zBase + ncy * nx;

          for (let dxOff = dxStart; dxOff <= dxEnd; dxOff++) {
            let ncx = cx + dxOff;
            if (isWrap) {
              if (ncx < 0) ncx += nx;
              else if (ncx >= nx) ncx -= nx;
            } else {
              if (ncx < 0 || ncx >= nx) continue;
            }

            let j = cellHead[yzBase + ncx];
            while (j !== -1) {
              if (j !== i) {
                let dx = posX[j] - px;
                let dy = posY[j] - py;
                const dz = posZ[j] - pz;

                if (isWrap) {
                  if (dx > halfW) dx -= W;
                  else if (dx < -halfW) dx += W;
                  if (dy > halfH) dy -= H;
                  else if (dy < -halfH) dy += H;
                }

                const r2 = dx * dx + dy * dy + dz * dz;
                if (r2 < rMax2) {
                  nCount++;
                  const tj = type[j];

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
                    ax += dirSign * forceScale * hx;
                    ay += dirSign * forceScale * hy;
                    az += dirSign * forceScale * hz;
                  } else {
                    const r = Math.sqrt(r2);
                    const d = r * invRMax;
                    const roleJ = bioEnabled ? particleRole[j] : 0;
                    const orgJ = bioEnabled ? organismId[j] : 0;

                    if (
                      bioEnabled &&
                      roleI === ROLE_MOUTH &&
                      orgJ === 0 &&
                      roleJ === ROLE_NUTRIENT &&
                      d < beta
                    ) {
                      const k = (forceScale * 0.45) / r;
                      ax += k * dx;
                      ay += k * dy;
                      az += k * dz;
                    } else {
                      let f: number;
                      if (d < beta) {
                        f = d * invBeta - 1.0;
                      } else {
                        const a = activeMatrix[typeOffset + tj];
                        f = a * (1.0 - Math.abs(2.0 * d - onePlusBeta) * invOneMinusBeta);
                      }
                      const k = (forceScale * f) / r;
                      ax += k * dx;
                      ay += k * dy;
                      az += k * dz;
                    }

                    if (bioEnabled) {
                      if (roleI === ROLE_MOUTH) {
                        if (orgJ === 0 && roleJ === ROLE_NUTRIENT && r2 < eatDist2) {
                          if (pendingRemove[j] === 0 && pendingRemove[i] === 0) {
                            pendingRemove[j] = 1;
                            energy[i] = Math.min(2.0, energy[i] + 0.48);
                          }
                        } else if (orgJ > 0 && orgJ !== orgI && r2 < siphonDist2) {
                          if (roleJ === ROLE_ARMOR) {
                            const rep = 680 / r;
                            ax -= rep * dx;
                            ay -= rep * dy;
                            az -= rep * dz;
                          } else {
                            const taken = Math.min(energy[j], 0.65 * clampedDt);
                            if (taken > 0) {
                              energy[j] -= taken;
                              energy[i] = Math.min(2.0, energy[i] + taken);
                            }
                          }
                        }
                      }

                      if (roleI === ROLE_SENSOR && orgI > 0 && orgJ !== orgI) {
                        const w = 1.0 / (r + 20.0);
                        if (roleJ === ROLE_NUTRIENT && orgJ === 0 && !isPredator) {
                          sx += dx * w;
                          sy += dy * w;
                          sz += dz * w;
                        } else if (orgJ > 0 && roleJ === ROLE_CORE) {
                          if (isPredator) {
                            sx += dx * w * 1.9;
                            sy += dy * w * 1.9;
                            sz += dz * w * 1.9;
                          } else {
                            sx -= dx * w * 0.25;
                            sy -= dy * w * 0.25;
                            sz -= dz * w * 0.25;
                          }
                        } else if (orgJ > 0 && roleJ === ROLE_MOUTH && r < 110 && !isPredator) {
                          const tw = 1.5 / (r + 18.0);
                          tx -= dx * tw;
                          ty -= dy * tw;
                          tz -= dz * tw;
                        }
                      }
                    }
                  }
                }
              }
              j = particleNext[j];
            }
          }
        }
      }

      neighborCount[i] = nCount;
      accX[i] = ax;
      accY[i] = ay;
      accZ[i] = az;

      if (bioEnabled && slotI > 0) {
        if (sx !== 0 || sy !== 0 || sz !== 0) {
          this.orgDesireX[slotI] += sx;
          this.orgDesireY[slotI] += sy;
          this.orgDesireZ[slotI] += sz;
          const sLen = Math.sqrt(sx * sx + sy * sy + sz * sz);
          if (sLen > 1e-5) {
            const invS = 1 / sLen;
            steerX[i] = sx * invS;
            steerY[i] = sy * invS;
            steerZ[i] = sz * invS;
          }
        }
        if (tx !== 0 || ty !== 0 || tz !== 0) {
          this.orgThreatX[slotI] += tx;
          this.orgThreatY[slotI] += ty;
          this.orgThreatZ[slotI] += tz;
        }
      }
    }

    // Gentle divergence-free fluid currents & Thermal Vent eddies
    if (biomesEnabled && currentStrength > 0.001) {
      const currScratch = this.currScratch;
      for (let i = 0; i < n; i++) {
        const cell = particleBiomeCell[i];
        const currMul = biomeGrid.currentMul[cell] * currentStrength;
        sampleCurrentFieldInto(posX[i] * invW, posY[i] * invH, this.simTime, currScratch);
        // Unbonded nutrients ride currents freely; heavy reefs resist gently
        const dragFactor = organismId[i] === 0 ? 1.35 : particleInvMass[i] * 0.82;
        accX[i] += currScratch[0] * currMul * dragFactor;
        accY[i] += currScratch[1] * currMul * dragFactor;
      }
    }

    // Stateful organism AI transitions, smooth heading inertia & wave phase
    if (bioEnabled) {
      for (let s = 1; s < MAX_ORGANISMS; s++) {
        if (this.orgUsed[s] === 0) continue;
        const dots = this.orgDotCount[s];
        if (dots === 0) {
          this.orgUsed[s] = 0;
          this.orgIdBySlot[s] = 0;
          continue;
        }

        const arch = this.orgArch[s];
        const avgE = this.orgEnergySum[s] / dots;
        const cx = this.orgCenterX[s] / dots;
        const cy = this.orgCenterY[s] / dots;
        this.orgAge[s] += clampedDt;

        const threatX = this.orgThreatX[s];
        const threatY = this.orgThreatY[s];
        const threatZ = this.orgThreatZ[s];
        const threatMag = Math.sqrt(threatX * threatX + threatY * threatY + threatZ * threatZ);

        let desX = this.orgDesireX[s];
        let desY = this.orgDesireY[s];
        let desZ = this.orgDesireZ[s];
        const desMag = Math.sqrt(desX * desX + desY * desY + desZ * desZ);

        let state = AI_FORAGING;
        let goalX = desX;
        let goalY = desY;
        let goalZ = desZ;

        if (threatMag > 0.025 && arch !== ARCH_PREDATOR && arch !== ARCH_REEF) {
          state = AI_FLEEING;
          goalX = threatX;
          goalY = threatY;
          goalZ = threatZ;
        } else if (arch === ARCH_PREDATOR && desMag > 0.02) {
          state = AI_HUNTING;
        } else if (avgE >= 1.32) {
          state = AI_BUDDING;
        } else if (biomesEnabled && (arch === ARCH_PRODUCER || arch === ARCH_REEF)) {
          // Gentle phototaxis toward Sunlit Shallows
          const cell = biomeGrid.sampleCellIndex(cx, cy, W, H);
          goalX += biomeGrid.lightGradX[cell] * 1.4;
          goalY += biomeGrid.lightGradY[cell] * 1.4;
        }

        this.orgAiState[s] = state;

        // Smooth heading update with gentle organic wandering curve
        const goalLen = Math.sqrt(goalX * goalX + goalY * goalY + goalZ * goalZ);
        let hx = this.orgHeadingX[s];
        let hy = this.orgHeadingY[s];
        let hz = this.orgHeadingZ[s];
        if (goalLen > 1e-4) {
          const invG = 1 / goalLen;
          const turnRate = Math.min(1, (state === AI_HUNTING || state === AI_FLEEING ? 5.2 : 2.6) * clampedDt);
          hx = hx + (goalX * invG - hx) * turnRate;
          hy = hy + (goalY * invG - hy) * turnRate;
          hz = hz + (goalZ * invG - hz) * turnRate;
        } else {
          // Gentle curved cruise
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

        // Advance wave swim phase faster when hunting, fleeing, or as a worm
        const baseFreq = arch === ARCH_WORM ? 7.5 : arch === ARCH_PREDATOR ? 6.2 : 5.2;
        const stateMul = state === AI_HUNTING || state === AI_FLEEING ? 1.55 : state === AI_BUDDING ? 0.65 : 1.0;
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
          continue;
        }

        if (r2 > 1e-8) {
          const r = Math.sqrt(r2);
          const invR = 1 / r;
          const dirX = dx * invR;
          const dirY = dy * invR;
          const dirZ = dz * invR;

          const fSpring = this.bondStiffness[bi] * (r - rest);
          const relVelAlong =
            (velX[b] - velX[a]) * dirX +
            (velY[b] - velY[a]) * dirY +
            (velZ[b] - velZ[a]) * dirZ;
          const fTotal = clamp(fSpring + 12.0 * relVelAlong, -2200, 2200);

          const invMassA = particleInvMass[a];
          const invMassB = particleInvMass[b];

          accX[a] += dirX * fTotal * invMassA;
          accY[a] += dirY * fTotal * invMassA;
          accZ[a] += dirZ * fTotal * invMassA;
          accX[b] -= dirX * fTotal * invMassB;
          accY[b] -= dirY * fTotal * invMassB;
          accZ[b] -= dirZ * fTotal * invMassB;
        }

        if (bioEnabled) {
          const eFlowMul = biomesEnabled ? biomeGrid.energyFlowMul[particleBiomeCell[a]] : 1.0;
          const eFlow = (energy[a] - energy[b]) * Math.min(0.48, baseEBlend * eFlowMul);
          energy[a] -= eFlow;
          energy[b] += eFlow;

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

    // Functional role behaviors (Biome-scaled photosynthesis, wave Muscle swimming, nose-tail torque, Core budding)
    let freeNutrientCount = 0;
    let shedNutrientCount = 0;
    const nutType = bioEnabled ? this.findTypeForSlot(ROLE_NUTRIENT) : -1;

    if (bioEnabled) {
      for (let i = 0; i < n; i++) {
        if (pendingRemove[i] !== 0) continue;
        const role = particleRole[i];
        const org = organismId[i];

        if (org === 0 && role === ROLE_NUTRIENT) {
          freeNutrientCount++;
          continue;
        }

        if (org > 0) {
          const slot = particleOrgSlot[i];
          const arch = particleArchCode[i];
          energy[i] -= 0.006 * clampedDt;

          if (role === ROLE_EMITTER) {
            const lightMul = biomesEnabled ? biomeGrid.lightMul[particleBiomeCell[i]] : 1.0;
            energy[i] = Math.min(2.0, energy[i] + 0.11 * lightMul * clampedDt);
            if (
              energy[i] > 1.65 &&
              nutType >= 0 &&
              shedNutrientCount < 2 &&
              this.activeCount + shedNutrientCount < MAX_PARTICLES - 20
            ) {
              energy[i] -= 0.45;
              shedNutrientCount++;
              const idx = this.activeCount + shedNutrientCount - 1;
              const ang = Math.random() * Math.PI * 2;
              let x = posX[i] + Math.cos(ang) * 30;
              let y = posY[i] + Math.sin(ang) * 30;
              const z = clamp(posZ[i] + (Math.random() - 0.5) * 16, 0.05 * D, 0.95 * D);
              if (isWrap) {
                x = wrapCoord(x, W);
                y = wrapCoord(y, H);
                if (x >= W) x = 0;
                if (y >= H) y = 0;
              } else {
                x = clamp(x, 0, maxX);
                y = clamp(y, 0, maxY);
              }
              posX[idx] = x;
              posY[idx] = y;
              posZ[idx] = z;
              velX[idx] = Math.cos(ang) * 45;
              velY[idx] = Math.sin(ang) * 45;
              velZ[idx] = 0;
              type[idx] = nutType;
              seed[idx] = Math.random();
              energy[idx] = 0.65;
              organismId[idx] = 0;
              neighborCount[idx] = 0;
              this.particleArchCode[idx] = ARCH_NONE;
              this.particleOrgSlot[idx] = 0;
              this.reproCooldown[idx] = 0;
              pendingRemove[idx] = 0;
            }
          } else if (role === ROLE_SENSOR || role === ROLE_MOUTH) {
            // Subtle nose alignment force along organism heading
            if (slot > 0 && (arch === ARCH_SWIMMER || arch === ARCH_PREDATOR || arch === ARCH_WORM)) {
              const alignF = arch === ARCH_PREDATOR ? 160 : 120;
              accX[i] += this.orgHeadingX[slot] * alignF;
              accY[i] += this.orgHeadingY[slot] * alignF;
              accZ[i] += this.orgHeadingZ[slot] * alignF * 0.65;
            }
          } else if (role === ROLE_MUSCLE && energy[i] > 0.08) {
            const baseThrust = arch === ARCH_PREDATOR ? 880 : 650;
            if (slot > 0) {
              const state = this.orgAiState[slot];
              const stateMul =
                state === AI_HUNTING || state === AI_FLEEING
                  ? 1.45
                  : state === AI_BUDDING
                    ? 0.55
                    : 1.0;
              const hx = this.orgHeadingX[slot];
              const hy = this.orgHeadingY[slot];
              const hz = this.orgHeadingZ[slot];
              const thrust = baseThrust * stateMul;

              // Forward propulsion + sinusoidal lateral tail wag (stronger undulation for worms)
              const wagAmp = arch === ARCH_WORM ? 0.58 : 0.28;
              const wag = Math.sin(this.orgPhase[slot] + seed[i] * 6.283185) * wagAmp * thrust;
              accX[i] += hx * thrust - hy * wag;
              accY[i] += hy * thrust + hx * wag;
              accZ[i] += hz * thrust * 0.85;
            } else {
              const heading =
                seed[i] * Math.PI * 2 +
                Math.sin(this.simTime * 0.85 + seed[i] * 12.0) * 1.2;
              accX[i] += Math.cos(heading) * baseThrust * 0.72;
              accY[i] += Math.sin(heading) * baseThrust * 0.72;
            }
            energy[i] -= 0.016 * clampedDt;
          } else if (role === ROLE_CORE) {
            if (this.reproCooldown[i] > 0) {
              this.reproCooldown[i] -= clampedDt;
            }
            if (
              energy[i] >= 1.35 &&
              this.reproCooldown[i] <= 0 &&
              this.pendingBudCount < MAX_PENDING_BUDS &&
              this.activeCount + shedNutrientCount < MAX_PARTICLES - 25 &&
              this.activeBondCount < MAX_BONDS - 40
            ) {
              const aCode = particleArchCode[i];
              if (aCode > 0) {
                energy[i] -= 0.75;
                this.reproCooldown[i] = 12.0;
                const ang = Math.random() * Math.PI * 2;
                const bi = this.pendingBudCount++;
                this.budArch[bi] = aCode;
                this.budParentSlot[bi] = slot;
                this.budX[bi] = posX[i] + Math.cos(ang) * 84;
                this.budY[bi] = posY[i] + Math.sin(ang) * 84;
                this.budZ[bi] = posZ[i];
              }
            }
          }

          if (energy[i] <= 0) {
            organismId[i] = 0;
            this.particleArchCode[i] = ARCH_NONE;
            this.particleOrgSlot[i] = 0;
            energy[i] = 0.45;
            if (nutType >= 0) {
              type[i] = nutType;
            }
            this.removeBondsForParticle(i);
          }
        }
      }

      if (shedNutrientCount > 0) {
        this.activeCount += shedNutrientCount;
        this.params.totalParticles = this.activeCount;
      }
    }

    // 3D Region Grab & Carry damped spring (locks carried particles to grabZ plane)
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

    // Integration & boundary containment (per-biome viscosity when biomesEnabled)
    const baseViscosity = clamp(this.params.viscosity, 0.05, 0.95);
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

      const mu = biomesEnabled ? this.muByBiome[particleBiome[i]] : baseMu;
      let vx = velX[i] * mu + ax * clampedDt;
      let vy = velY[i] * mu + ay * clampedDt;
      let vz = velZ[i] * mu + az * clampedDt;

      x += vx * clampedDt;
      y += vy * clampedDt;
      z += vz * clampedDt;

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

      for (let b = 0; b < this.pendingBudCount; b++) {
        const arch = CODE_TO_ARCH[this.budArch[b]] ?? 'swimmer';
        const childOrg = this.spawnOrganism(arch, this.budX[b], this.budY[b], this.budZ[b]);
        const parentSlot = this.budParentSlot[b];
        if (childOrg > 0 && parentSlot > 0 && this.orgUsed[parentSlot] !== 0) {
          this.orgOffspring[parentSlot]++;
        }
      }
      this.pendingBudCount = 0;

      // Thermal Vent nutrient upwelling
      if (biomesEnabled && nutType >= 0) {
        this.ventTimer += clampedDt;
        if (this.ventTimer >= 3.2) {
          this.ventTimer = 0;
          if (this.activeCount < MAX_PARTICLES - 120) {
            for (let zIdx = 0; zIdx < BIOME_ZONE_COUNT; zIdx++) {
              const z = BIOME_ZONE_SEEDS[zIdx];
              if (z.biomeId !== BIOME_VENT) continue;
              this.spawnOrganism(
                'nutrient-cloud',
                z.nx * W,
                z.ny * H,
                (0.25 + Math.random() * 0.5) * D,
                8
              );
            }
          }
        }
      }

      this.nutrientCheckTimer += clampedDt;
      if (this.nutrientCheckTimer >= 2.5) {
        this.nutrientCheckTimer = 0;
        if (nutType >= 0 && freeNutrientCount < 800 && this.activeCount < MAX_PARTICLES - 45) {
          this.spawnOrganism(
            'nutrient-cloud',
            Math.random() * W,
            Math.random() * H,
            (0.18 + Math.random() * 0.64) * D,
            35
          );
        }
        this.recountOrganisms();
      }
    }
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
        seed[writeIdx] = seed[i];
        energy[writeIdx] = energy[i];
        organismId[writeIdx] = organismId[i];
        neighborCount[writeIdx] = neighborCount[i];
        this.particleArchCode[writeIdx] = this.particleArchCode[i];
        this.particleOrgSlot[writeIdx] = this.particleOrgSlot[i];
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
    this.activeOrgSet.clear();
    const orgs = this.buffers.organismId;
    for (let i = 0; i < this.activeCount; i++) {
      const oid = orgs[i];
      if (oid > 0) this.activeOrgSet.add(oid);
    }
    this.cachedOrganismCount = this.activeOrgSet.size;
  }

  public resize(newWidth: number, newHeight: number): void {
    const safeW = Math.max(200, newWidth);
    const safeH = Math.max(200, newHeight);
    this.worldWidth = safeW;
    this.worldHeight = safeH;
    this.maxFloat32X = floorToFloat32(safeW);
    this.maxFloat32Y = floorToFloat32(safeH);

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
    this.params.biomesEnabled = preset.paramsOverride?.biomesEnabled ?? (preset.bioEnabled ?? false);
    this.params.currentStrength = preset.paramsOverride?.currentStrength ?? DEFAULT_SIM_PARAMS.currentStrength;
    this.matrixFlat.fill(0);

    for (let r = 0; r < this.params.numTypes; r++) {
      for (let c = 0; c < this.params.numTypes; c++) {
        const val = preset.matrix[r]?.[c] ?? 0;
        this.matrixFlat[r * MAX_TYPES + c] = clamp(val, -1, 1);
      }
    }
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
      currentStrength: overrides?.currentStrength ?? DEFAULT_SIM_PARAMS.currentStrength,
    };
    if (!this.params.bioEnabled) {
      patch.totalParticles = DEFAULT_SIM_PARAMS.totalParticles;
    }
    this.updateParams(patch);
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

    const { posX, posY, posZ, velX, velY, velZ, type, seed, energy, organismId, neighborCount } =
      this.buffers;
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
      seed[idx] = Math.random();
      energy[idx] = 0.65;
      organismId[idx] = 0;
      neighborCount[idx] = 0;
      this.particleArchCode[idx] = ARCH_NONE;
      this.particleOrgSlot[idx] = 0;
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

    const { posX, posY, posZ, velX, velY, velZ, type, seed, energy, organismId, neighborCount } =
      this.buffers;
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
        seed[idx] = Math.random();
        energy[idx] = 0.65;
        organismId[idx] = 0;
        neighborCount[idx] = 0;
        this.particleArchCode[idx] = ARCH_NONE;
        this.particleOrgSlot[idx] = 0;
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
    for (let i = 0; i < this.activeCount; i++) {
      type[i] = i % numTypes;
    }
  }

  public setTotalParticles(count: number): void {
    const target = clamp(Math.round(count), 1, MAX_PARTICLES);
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
    if (patch.currentStrength !== undefined) {
      this.params.currentStrength = clamp(patch.currentStrength, 0, 2.0);
    }
    if (patch.paused !== undefined) {
      this.params.paused = patch.paused;
    }

    this.rescaleDepth(oldD);

    if (patch.boundaryMode !== undefined && patch.boundaryMode !== oldBoundaryMode) {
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

  public getOrganismCount(): number {
    return this.cachedOrganismCount;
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

  public getSnapshot(
    optics: OpticsParams,
    fps: number,
    camera?: CameraState,
    grabState?: GrabState,
    inspectedOrgId?: number | null,
    followInspected = false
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

    return {
      params: { ...this.params },
      optics: { ...optics },
      matrix,
      speciesSlots,
      typeCounts,
      activePresetId: this.activePresetId,
      fps,
      camera: camera
        ? { ...camera }
        : { x: this.worldWidth * 0.5, y: this.worldHeight * 0.5, zoom: 1 },
      worldSize: this.getWorldSize(),
      organismCount: this.cachedOrganismCount,
      bondCount: this.activeBondCount,
      grabState: grabState ? { ...grabState } : { ...EMPTY_GRAB_STATE },
      inspectedOrganism: inspectedOrgId ? this.getInspectedOrganism(inspectedOrgId) : null,
      followInspected,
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
