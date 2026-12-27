import { DEFAULT_SIM_PARAMS } from '../config/presets';
import { ParticleEngine } from './engine';
import {
  createPacketViews,
  PACKET_BYTES,
  type PacketViews,
  type WorkerCommand,
  type WorkerResponse,
} from './simWorker';
import {
  type BondBuffers,
  type BoundaryMode,
  type CameraState,
  type GrabState,
  type HudSnapshot,
  type MapId,
  MAX_BONDS,
  MAX_PARTICLES,
  MAX_TYPES,
  type OpticsParams,
  type OrganismArchetypeId,
  type OrganismGenome,
  type ParticleBuffers,
  RACE_COUNT,
  type RaceId,
  type SimMode,
  type SimParams,
  type VirusKind,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type WorldSetupConfig,
} from './types';

export interface RenderFrameState {
  buffers: ParticleBuffers;
  bonds: BondBuffers;
  activeCount: number;
  worldWidth: number;
  worldHeight: number;
  worldDepth: number;
  boundaryMode: BoundaryMode;
  bioEnabled: boolean;
  biomesEnabled: boolean;
  obstaclesEnabled: boolean;
  mapId: MapId;
  temperature: number;
  lightExposure: number;
  toxicity: number;
  speciesSlots: Uint8Array;
  grabMask?: Uint8Array;
  biteBursts?: Float32Array;
  biteBurstCount?: number;
  virions?: Float32Array;
  virionCount?: number;
  simStepMs: number;
}

const EMPTY_F32 = new Float32Array(0);
const EMPTY_U16 = new Uint16Array(0);

export class SimClient {
  private readonly worker: Worker | null = null;
  private readonly fallbackEngine: ParticleEngine | null = null;
  public readonly usingWorker: boolean;

  private activeViews: PacketViews | null = null;
  private returnableBuffer: ArrayBuffer | null = null;
  private stepInFlight = false;
  private activeCount = 0;
  private bondCount = 0;
  private biteBurstCount = 0;
  private virionCount = 0;
  private worldWidth = WORLD_WIDTH;
  private worldHeight = WORLD_HEIGHT;
  private worldDepth = DEFAULT_SIM_PARAMS.depthRatio * DEFAULT_SIM_PARAMS.rMax;
  private boundaryMode: BoundaryMode = DEFAULT_SIM_PARAMS.boundaryMode;
  private bioEnabled = DEFAULT_SIM_PARAMS.bioEnabled;
  private biomesEnabled = DEFAULT_SIM_PARAMS.biomesEnabled;
  private obstaclesEnabled = DEFAULT_SIM_PARAMS.obstaclesEnabled;
  private mapId: MapId = 'archipelago';
  private temperature = DEFAULT_SIM_PARAMS.temperature;
  private lightExposure = DEFAULT_SIM_PARAMS.lightExposure;
  private toxicity = DEFAULT_SIM_PARAMS.toxicity;
  private speciesSlots: Uint8Array = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  private grabbing = false;
  private simStepMs = 0;
  private readonly fallbackHighlightMask = new Uint8Array(MAX_PARTICLES);

  private latestSnapshot: HudSnapshot;
  private reqCounter = 1;
  private readonly grabCallbacks = new Map<number, (count: number, zNorm: number) => void>();
  private readonly pickCallbacks = new Map<number, (orgId: number) => void>();
  private onSnapshotCallback: ((snap: HudSnapshot) => void) | null = null;

  constructor(initialOptics: OpticsParams) {
    let createdWorker: Worker | null = null;
    if (typeof Worker !== 'undefined') {
      try {
        createdWorker = new Worker(new URL('./simWorker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        createdWorker = null;
      }
    }

    if (createdWorker) {
      this.worker = createdWorker;
      this.usingWorker = true;
      this.latestSnapshot = this.makeBootstrapSnapshot(initialOptics);
      this.worker.onmessage = this.handleWorkerMessage;
      this.worker.onerror = () => {
        // Ignore transient worker errors in console handler
      };
      const packetA = new ArrayBuffer(PACKET_BYTES);
      const packetB = new ArrayBuffer(PACKET_BYTES);
      this.stepInFlight = true;
      this.post({ type: 'init', packetA, packetB }, [packetA, packetB]);
    } else {
      this.usingWorker = false;
      this.fallbackEngine = new ParticleEngine();
      this.latestSnapshot = this.fallbackEngine.getSnapshot(
        initialOptics,
        60,
        undefined,
        undefined,
        null,
        false,
        false
      );
      this.syncFromFallback();
    }
  }

  private makeBootstrapSnapshot(optics: OpticsParams): HudSnapshot {
    const numTypes = DEFAULT_SIM_PARAMS.numTypes;
    return {
      params: { ...DEFAULT_SIM_PARAMS },
      optics: { ...optics },
      matrix: Array.from({ length: numTypes }, () => new Array(numTypes).fill(0)),
      speciesSlots: Array.from({ length: MAX_TYPES }, (_, i) => i).slice(0, numTypes),
      typeCounts: new Array(numTypes).fill(0),
      raceCounts: new Array(RACE_COUNT).fill(0),
      raceMatrix: Array.from({ length: RACE_COUNT }, () => new Array(RACE_COUNT).fill(0)),
      customGenomes: [],
      activePresetId: 'ecosystem',
      mapId: 'archipelago',
      fps: 60,
      simStepMs: 0,
      usingWorker: true,
      camera: { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5, zoom: 1 },
      worldSize: {
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
        depth: DEFAULT_SIM_PARAMS.depthRatio * DEFAULT_SIM_PARAMS.rMax,
      },
      organismCount: 0,
      lineageCount: 0,
      bondCount: 0,
      virionCount: 0,
      infectedCount: 0,
      endosymbiosisCount: 0,
      simTime: 0,
      grabState: { active: false, count: 0, screenX: 0, screenY: 0, radiusPx: 0, zNorm: 0.5 },
      inspectedOrganism: null,
      followInspected: false,
      season: {
        dayPhase: 0,
        seasonPhase: 0,
        seasonName: 'Spring',
        timeOfDay: 'Dawn',
        effectiveTemp: DEFAULT_SIM_PARAMS.temperature,
        effectiveLight: DEFAULT_SIM_PARAMS.lightExposure,
      },
      history: {
        plants: [],
        archaea: [],
        fungi: [],
        bacteria: [],
        protists: [],
        animals: [],
        lineages: [],
        crossovers: 0,
      },
    };
  }

  public setSnapshotListener(cb: (snap: HudSnapshot) => void): void {
    this.onSnapshotCallback = cb;
  }

  private post(cmd: WorkerCommand, transfer?: Transferable[]): void {
    if (!this.worker) return;
    if (transfer && transfer.length > 0) {
      this.worker.postMessage(cmd, transfer);
    } else {
      this.worker.postMessage(cmd);
    }
  }

  private readonly handleWorkerMessage = (event: MessageEvent<WorkerResponse>) => {
    const msg = event.data;
    if (msg.type === 'frame') {
      // Return previous active buffer to the worker pool on next step
      if (this.activeViews) {
        this.returnableBuffer = this.activeViews.buffer;
      }
      this.activeViews = createPacketViews(msg.buffer);
      this.activeCount = msg.activeCount;
      this.bondCount = msg.bondCount;
      this.biteBurstCount = msg.biteBurstCount;
      this.virionCount = msg.virionCount;
      this.worldWidth = msg.worldWidth;
      this.worldHeight = msg.worldHeight;
      this.worldDepth = msg.worldDepth;
      this.boundaryMode = msg.boundaryMode;
      this.bioEnabled = msg.bioEnabled;
      this.biomesEnabled = msg.biomesEnabled;
      this.obstaclesEnabled = msg.obstaclesEnabled;
      this.mapId = msg.mapId;
      this.temperature = msg.temperature;
      this.lightExposure = msg.lightExposure;
      this.toxicity = msg.toxicity;
      this.speciesSlots = msg.speciesSlots;
      this.grabbing = msg.grabbing;
      this.simStepMs = msg.simStepMs;
      this.stepInFlight = false;

      if (msg.snapshot) {
        this.latestSnapshot = msg.snapshot;
        this.onSnapshotCallback?.(msg.snapshot);
      }
    } else if (msg.type === 'grabResult') {
      const cb = this.grabCallbacks.get(msg.reqId);
      if (cb) {
        this.grabCallbacks.delete(msg.reqId);
        cb(msg.count, msg.grabZNorm);
      }
    } else if (msg.type === 'pickResult') {
      const cb = this.pickCallbacks.get(msg.reqId);
      if (cb) {
        this.pickCallbacks.delete(msg.reqId);
        cb(msg.orgId);
      }
    } else if (msg.type === 'snapshot') {
      this.latestSnapshot = msg.snapshot;
      this.onSnapshotCallback?.(msg.snapshot);
    }
  };

  private syncFromFallback(): void {
    if (!this.fallbackEngine) return;
    const world = this.fallbackEngine.getWorldSize();
    const params = this.fallbackEngine.getParams();
    this.activeCount = this.fallbackEngine.getActiveCount();
    this.bondCount = this.fallbackEngine.getBonds().activeCount;
    this.biteBurstCount = this.fallbackEngine.getBiteBursts().count;
    this.virionCount = this.fallbackEngine.getVirionCount();
    this.worldWidth = world.width;
    this.worldHeight = world.height;
    this.worldDepth = world.depth;
    this.boundaryMode = params.boundaryMode;
    this.bioEnabled = params.bioEnabled;
    this.biomesEnabled = params.biomesEnabled;
    this.obstaclesEnabled = params.obstaclesEnabled;
    this.mapId = this.fallbackEngine.getMapId();
    const env = this.fallbackEngine.getEffectiveEnv();
    this.temperature = env.temperature;
    this.lightExposure = env.lightExposure;
    this.toxicity = env.toxicity;
    this.speciesSlots = this.fallbackEngine.getSpeciesSlots();
    this.grabbing = this.fallbackEngine.isGrabbing();
    this.simStepMs = this.fallbackEngine.getLastStepMs();
  }

  public step(
    dt: number,
    wantSnapshot: boolean,
    optics: OpticsParams,
    inspectedOrgId: number | null
  ): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.step(dt);
      this.syncFromFallback();
      if (wantSnapshot) {
        this.latestSnapshot = this.fallbackEngine.getSnapshot(
          optics,
          60,
          undefined,
          undefined,
          inspectedOrgId,
          false,
          false
        );
      }
      return;
    }

    if (this.stepInFlight) return;
    this.stepInFlight = true;
    const ret = this.returnableBuffer;
    this.returnableBuffer = null;
    if (ret) {
      this.post(
        { type: 'step', dt, returnBuffer: ret, wantSnapshot, optics, inspectedOrgId },
        [ret]
      );
    } else {
      this.post({ type: 'step', dt, wantSnapshot, optics, inspectedOrgId });
    }
  }

  public getRenderState(): RenderFrameState | null {
    if (this.fallbackEngine) {
      const gm = this.fallbackEngine.getGrabMask();
      const fl = this.fallbackEngine.getFlashTimers();
      for (let i = 0; i < this.activeCount; i++) {
        this.fallbackHighlightMask[i] = (gm[i] !== 0 ? 1 : 0) | (fl[i] > 0.01 ? 2 : 0);
      }
      return {
        buffers: this.fallbackEngine.getBuffers(),
        bonds: this.fallbackEngine.getBonds(),
        activeCount: this.activeCount,
        worldWidth: this.worldWidth,
        worldHeight: this.worldHeight,
        worldDepth: this.worldDepth,
        boundaryMode: this.boundaryMode,
        bioEnabled: this.bioEnabled,
        biomesEnabled: this.biomesEnabled,
        obstaclesEnabled: this.obstaclesEnabled,
        mapId: this.mapId,
        temperature: this.temperature,
        lightExposure: this.lightExposure,
        toxicity: this.toxicity,
        speciesSlots: this.speciesSlots,
        grabMask: this.fallbackHighlightMask,
        biteBursts: this.fallbackEngine.getBiteBursts().data,
        biteBurstCount: this.biteBurstCount,
        simStepMs: this.simStepMs,
      };
    }

    if (!this.activeViews) return null;
    const v = this.activeViews;
    const buffers: ParticleBuffers = {
      posX: v.posX,
      posY: v.posY,
      posZ: v.posZ,
      velX: EMPTY_F32,
      velY: EMPTY_F32,
      velZ: EMPTY_F32,
      type: v.type,
      role: v.role,
      race: v.race,
      seed: EMPTY_F32,
      energy: v.energy,
      organismId: v.organismId,
      neighborCount: EMPTY_U16,
    };
    const bonds: BondBuffers = {
      bondA: v.bondA,
      bondB: v.bondB,
      restLen: EMPTY_F32,
      stiffness: EMPTY_F32,
      activeCount: Math.min(this.bondCount, MAX_BONDS),
    };
    return {
      buffers,
      bonds,
      activeCount: Math.min(this.activeCount, MAX_PARTICLES),
      worldWidth: this.worldWidth,
      worldHeight: this.worldHeight,
      worldDepth: this.worldDepth,
      boundaryMode: this.boundaryMode,
      bioEnabled: this.bioEnabled,
      biomesEnabled: this.biomesEnabled,
      obstaclesEnabled: this.obstaclesEnabled,
      mapId: this.mapId,
      temperature: this.temperature,
      lightExposure: this.lightExposure,
      toxicity: this.toxicity,
      speciesSlots: this.speciesSlots,
      grabMask: v.grabMask,
      biteBursts: v.biteBursts,
      biteBurstCount: this.biteBurstCount,
      virions: v.virions,
      virionCount: this.virionCount,
      simStepMs: this.simStepMs,
    };
  }

  public getWorldSize(): { width: number; height: number; depth: number } {
    return { width: this.worldWidth, height: this.worldHeight, depth: this.worldDepth };
  }

  public getBoundaryMode(): BoundaryMode {
    return this.boundaryMode;
  }

  public getSnapshot(
    optics: OpticsParams,
    fps: number,
    camera: CameraState,
    grabState: GrabState,
    inspectedOrgId: number | null,
    followInspected: boolean
  ): HudSnapshot {
    if (this.fallbackEngine) {
      return this.fallbackEngine.getSnapshot(
        optics,
        fps,
        camera,
        grabState,
        inspectedOrgId,
        followInspected,
        false
      );
    }
    return {
      ...this.latestSnapshot,
      optics: { ...optics },
      fps,
      simStepMs: this.simStepMs,
      usingWorker: true,
      camera: { ...camera },
      grabState: { ...grabState },
      followInspected,
      worldSize: this.getWorldSize(),
    };
  }

  public requestSnapshot(optics: OpticsParams, inspectedOrgId: number | null): void {
    if (this.fallbackEngine) {
      this.syncFromFallback();
      return;
    }
    this.post({ type: 'requestSnapshot', optics, inspectedOrgId });
  }

  public updateParams(patch: Partial<SimParams>): void {
    if (patch.boundaryMode !== undefined) this.boundaryMode = patch.boundaryMode;
    if (patch.bioEnabled !== undefined) this.bioEnabled = patch.bioEnabled;
    if (patch.biomesEnabled !== undefined) this.biomesEnabled = patch.biomesEnabled;
    if (this.fallbackEngine) {
      this.fallbackEngine.updateParams(patch);
      this.syncFromFallback();
    } else {
      this.post({ type: 'updateParams', patch });
    }
  }

  public setMode(mode: SimMode): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.setMode(mode);
      this.syncFromFallback();
    } else {
      this.post({ type: 'setMode', mode });
    }
  }

  public loadPreset(presetId: string): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.loadPreset(presetId);
      this.syncFromFallback();
    } else {
      this.post({ type: 'loadPreset', presetId });
    }
  }

  public launchCustomWorld(config: WorldSetupConfig): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.launchCustomWorld(config);
      this.syncFromFallback();
    } else {
      this.post({ type: 'launchCustomWorld', config });
    }
  }

  public resetPositions(): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.resetPositions();
      this.syncFromFallback();
    } else {
      this.post({ type: 'resetPositions' });
    }
  }

  public resetPhysics(): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.resetPhysicsParams();
      this.syncFromFallback();
    } else {
      this.post({ type: 'resetPhysics' });
    }
  }

  public resetWorldSettings(): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.resetWorldSettings();
      this.syncFromFallback();
    } else {
      this.post({ type: 'resetWorldSettings' });
    }
  }

  public spawnVirus(x?: number, y?: number, targetRace?: RaceId, count = 14, kind: VirusKind = 'lytic'): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.spawnVirus(x, y, targetRace, count, kind);
      this.syncFromFallback();
    } else {
      this.post({ type: 'spawnVirus', x, y, targetRace, count, kind });
    }
  }

  public setMatrixValue(row: number, col: number, value: number): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.setMatrixValue(row, col, value);
    } else {
      this.post({ type: 'setMatrix', row, col, value });
    }
  }

  public randomizeMatrix(): void {
    if (this.fallbackEngine) this.fallbackEngine.randomizeMatrix();
    else this.post({ type: 'randomizeMatrix' });
  }

  public symmetrizeMatrix(): void {
    if (this.fallbackEngine) this.fallbackEngine.symmetrizeMatrix();
    else this.post({ type: 'symmetrizeMatrix' });
  }

  public zeroMatrix(): void {
    if (this.fallbackEngine) this.fallbackEngine.zeroMatrix();
    else this.post({ type: 'zeroMatrix' });
  }

  public setRaceDiplomacy(row: number, col: number, value: number): void {
    if (this.fallbackEngine) this.fallbackEngine.setRaceDiplomacy(row, col, value);
    else this.post({ type: 'setRaceDiplomacy', row, col, value });
  }

  public addSpecies(): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.addSpecies();
      this.syncFromFallback();
    } else {
      this.post({ type: 'addSpecies' });
    }
  }

  public removeSpecies(typeIdx: number): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.removeSpecies(typeIdx);
      this.syncFromFallback();
    } else {
      this.post({ type: 'removeSpecies', typeIdx });
    }
  }

  public setTypeCount(typeIdx: number, count: number): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.setTypeCount(typeIdx, count);
      this.syncFromFallback();
    } else {
      this.post({ type: 'setTypeCount', typeIdx, count });
    }
  }

  public redistributeEvenly(): void {
    if (this.fallbackEngine) this.fallbackEngine.redistributeEvenly();
    else this.post({ type: 'redistributeEvenly' });
  }

  public spawnOrganism(archetype: OrganismArchetypeId, x: number, y: number): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.spawnOrganism(archetype, x, y);
      this.syncFromFallback();
    } else {
      this.post({ type: 'spawnOrganism', archetype, x, y });
    }
  }

  public spawnGenome(genome: OrganismGenome, x: number, y: number, count = 1): void {
    if (this.fallbackEngine) {
      for (let i = 0; i < count; i++) {
        const jx = count > 1 ? (Math.random() - 0.5) * 180 : 0;
        const jy = count > 1 ? (Math.random() - 0.5) * 180 : 0;
        this.fallbackEngine.spawnGenome(genome, x + jx, y + jy);
      }
      this.syncFromFallback();
    } else {
      this.post({ type: 'spawnGenome', genome, x, y, count });
    }
  }

  public saveCustomGenome(genome: OrganismGenome): void {
    if (this.fallbackEngine) this.fallbackEngine.saveCustomGenome(genome);
    else this.post({ type: 'saveCustomGenome', genome });
  }

  public deleteCustomGenome(id: string): void {
    if (this.fallbackEngine) this.fallbackEngine.deleteCustomGenome(id);
    else this.post({ type: 'deleteCustomGenome', id });
  }

  public beginGrab(
    x: number,
    y: number,
    radius: number,
    preferredZNorm: number,
    cb: (count: number, zNorm: number) => void
  ): void {
    if (this.fallbackEngine) {
      const res = this.fallbackEngine.beginGrab(x, y, radius, preferredZNorm);
      this.grabbing = res.count > 0;
      cb(res.count, res.grabZNorm);
      return;
    }
    const reqId = this.reqCounter++;
    this.grabCallbacks.set(reqId, cb);
    this.post({ type: 'beginGrab', reqId, x, y, radius, preferredZNorm });
  }

  public moveGrab(x: number, y: number): void {
    if (this.fallbackEngine) {
      this.fallbackEngine.moveGrab(x, y);
    } else {
      this.post({ type: 'moveGrab', x, y });
    }
  }

  public endGrab(): void {
    this.grabbing = false;
    if (this.fallbackEngine) this.fallbackEngine.endGrab();
    else this.post({ type: 'endGrab' });
  }

  public pickOrganismAt(
    x: number,
    y: number,
    radius: number,
    preferredZNorm: number,
    cb: (orgId: number) => void
  ): void {
    if (this.fallbackEngine) {
      cb(this.fallbackEngine.pickOrganismAt(x, y, radius, preferredZNorm));
      return;
    }
    const reqId = this.reqCounter++;
    this.pickCallbacks.set(reqId, cb);
    this.post({ type: 'pickOrganism', reqId, x, y, radius, preferredZNorm });
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate();
    }
    this.grabCallbacks.clear();
    this.pickCallbacks.clear();
  }
}
