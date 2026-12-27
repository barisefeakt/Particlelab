import { ParticleEngine } from './engine';
import {
  BITE_BURST_FLOATS,
  type BoundaryMode,
  type MapId,
  MAX_BITE_BURSTS,
  MAX_BONDS,
  MAX_PARTICLES,
  MAX_VIRIONS,
  type OpticsParams,
  type OrganismArchetypeId,
  type OrganismGenome,
  type RaceId,
  type SimMode,
  type SimParams,
  VIRION_FLOATS,
  type VirusKind,
  type WorldSetupConfig,
} from './types';

export const PACKET_BYTES =
  MAX_PARTICLES * (4 + 4 + 4 + 4 + 1 + 1 + 1 + 4 + 1) +
  MAX_BONDS * (4 + 4) +
  MAX_BITE_BURSTS * BITE_BURST_FLOATS * 4 +
  MAX_VIRIONS * VIRION_FLOATS * 4;

export interface PacketViews {
  buffer: ArrayBuffer;
  posX: Float32Array;
  posY: Float32Array;
  posZ: Float32Array;
  energy: Float32Array;
  type: Uint8Array;
  role: Uint8Array;
  race: Uint8Array;
  organismId: Int32Array;
  grabMask: Uint8Array;
  bondA: Int32Array;
  bondB: Int32Array;
  biteBursts: Float32Array;
  virions: Float32Array;
}

export function createPacketViews(buffer: ArrayBuffer): PacketViews {
  let offset = 0;
  const posX = new Float32Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES * 4;
  const posY = new Float32Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES * 4;
  const posZ = new Float32Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES * 4;
  const energy = new Float32Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES * 4;
  const organismId = new Int32Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES * 4;
  const bondA = new Int32Array(buffer, offset, MAX_BONDS);
  offset += MAX_BONDS * 4;
  const bondB = new Int32Array(buffer, offset, MAX_BONDS);
  offset += MAX_BONDS * 4;
  const biteBursts = new Float32Array(buffer, offset, MAX_BITE_BURSTS * BITE_BURST_FLOATS);
  offset += MAX_BITE_BURSTS * BITE_BURST_FLOATS * 4;
  const virions = new Float32Array(buffer, offset, MAX_VIRIONS * VIRION_FLOATS);
  offset += MAX_VIRIONS * VIRION_FLOATS * 4;
  const type = new Uint8Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES;
  const role = new Uint8Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES;
  const race = new Uint8Array(buffer, offset, MAX_PARTICLES);
  offset += MAX_PARTICLES;
  const grabMask = new Uint8Array(buffer, offset, MAX_PARTICLES);
  return { buffer, posX, posY, posZ, energy, type, role, race, organismId, grabMask, bondA, bondB, biteBursts, virions };
}

export type WorkerCommand =
  | { type: 'init'; packetA: ArrayBuffer; packetB: ArrayBuffer }
  | { type: 'step'; dt: number; returnBuffer?: ArrayBuffer; wantSnapshot: boolean; optics: OpticsParams; inspectedOrgId: number | null }
  | { type: 'updateParams'; patch: Partial<SimParams> }
  | { type: 'setMode'; mode: SimMode }
  | { type: 'loadPreset'; presetId: string }
  | { type: 'launchCustomWorld'; config: WorldSetupConfig }
  | { type: 'resetPositions' }
  | { type: 'resetPhysics' }
  | { type: 'resetWorldSettings' }
  | { type: 'setMatrix'; row: number; col: number; value: number }
  | { type: 'randomizeMatrix' }
  | { type: 'symmetrizeMatrix' }
  | { type: 'zeroMatrix' }
  | { type: 'setRaceDiplomacy'; row: number; col: number; value: number }
  | { type: 'addSpecies' }
  | { type: 'removeSpecies'; typeIdx: number }
  | { type: 'setTypeCount'; typeIdx: number; count: number }
  | { type: 'redistributeEvenly' }
  | { type: 'spawnOrganism'; archetype: OrganismArchetypeId; x: number; y: number }
  | { type: 'spawnGenome'; genome: OrganismGenome; x: number; y: number; count: number }
  | { type: 'spawnVirus'; x?: number; y?: number; targetRace?: RaceId; count?: number; kind?: VirusKind }
  | { type: 'saveCustomGenome'; genome: OrganismGenome }
  | { type: 'deleteCustomGenome'; id: string }
  | { type: 'beginGrab'; reqId: number; x: number; y: number; radius: number; preferredZNorm: number }
  | { type: 'moveGrab'; x: number; y: number }
  | { type: 'endGrab' }
  | { type: 'pickOrganism'; reqId: number; x: number; y: number; radius: number; preferredZNorm: number }
  | { type: 'requestSnapshot'; optics: OpticsParams; inspectedOrgId: number | null };

export type WorkerResponse =
  | {
      type: 'frame';
      buffer: ArrayBuffer;
      activeCount: number;
      bondCount: number;
      biteBurstCount: number;
      virionCount: number;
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
      grabbing: boolean;
      simStepMs: number;
      snapshot?: ReturnType<ParticleEngine['getSnapshot']>;
    }
  | {
      type: 'grabResult';
      reqId: number;
      count: number;
      grabZNorm: number;
    }
  | {
      type: 'pickResult';
      reqId: number;
      orgId: number;
    }
  | {
      type: 'snapshot';
      snapshot: ReturnType<ParticleEngine['getSnapshot']>;
    };

const engine = new ParticleEngine();
const spareBuffers: ArrayBuffer[] = [];

function packAndPostFrame(
  wantSnapshot: boolean,
  optics: OpticsParams | null,
  inspectedOrgId: number | null
): void {
  const buf = spareBuffers.pop();
  if (!buf) return;

  const views = createPacketViews(buf);
  const b = engine.getBuffers();
  const bonds = engine.getBonds();
  const n = engine.getActiveCount();
  const bc = bonds.activeCount;

  views.posX.set(b.posX.subarray(0, n));
  views.posY.set(b.posY.subarray(0, n));
  views.posZ.set(b.posZ.subarray(0, n));
  views.energy.set(b.energy.subarray(0, n));
  views.type.set(b.type.subarray(0, n));
  views.role.set(b.role.subarray(0, n));
  views.race.set(b.race.subarray(0, n));
  views.organismId.set(b.organismId.subarray(0, n));
  const gm = engine.getGrabMask();
  const fl = engine.getFlashTimers();
  const inf = engine.getInfectedMask();
  for (let i = 0; i < n; i++) {
    views.grabMask[i] =
      (gm[i] !== 0 ? 1 : 0) |
      (fl[i] > 0.01 ? 2 : 0) |
      (inf[i] !== 0 ? 4 : 0);
  }
  if (bc > 0) {
    views.bondA.set(bonds.bondA.subarray(0, bc));
    views.bondB.set(bonds.bondB.subarray(0, bc));
  }
  const bursts = engine.getBiteBursts();
  const bbc = Math.min(bursts.count, MAX_BITE_BURSTS);
  if (bbc > 0) {
    views.biteBursts.set(bursts.data.subarray(0, bbc * BITE_BURST_FLOATS));
  }
  const virs = engine.getVirions();
  const vc = Math.min(virs.count, MAX_VIRIONS);
  if (vc > 0) {
    views.virions.set(virs.data.subarray(0, vc * VIRION_FLOATS));
  }

  const world = engine.getWorldSize();
  const params = engine.getParams();
  const env = engine.getEffectiveEnv();
  const msg: WorkerResponse = {
    type: 'frame',
    buffer: buf,
    activeCount: n,
    bondCount: bc,
    biteBurstCount: bbc,
    virionCount: vc,
    worldWidth: world.width,
    worldHeight: world.height,
    worldDepth: world.depth,
    boundaryMode: params.boundaryMode,
    bioEnabled: params.bioEnabled,
    biomesEnabled: params.biomesEnabled,
    obstaclesEnabled: params.obstaclesEnabled,
    mapId: engine.getMapId(),
    temperature: env.temperature,
    lightExposure: env.lightExposure,
    toxicity: env.toxicity,
    speciesSlots: new Uint8Array(engine.getSpeciesSlots()),
    grabbing: engine.isGrabbing(),
    simStepMs: engine.getLastStepMs(),
    snapshot:
      wantSnapshot && optics
        ? engine.getSnapshot(optics, 60, undefined, undefined, inspectedOrgId, false, true)
        : undefined,
  };

  (self as unknown as Worker).postMessage(msg, [buf]);
}

self.onmessage = (event: MessageEvent<WorkerCommand>) => {
  const cmd = event.data;
  switch (cmd.type) {
    case 'init': {
      spareBuffers.length = 0;
      spareBuffers.push(cmd.packetA, cmd.packetB);
      packAndPostFrame(false, null, null);
      break;
    }
    case 'step': {
      if (cmd.returnBuffer) {
        spareBuffers.push(cmd.returnBuffer);
      }
      engine.step(cmd.dt);
      packAndPostFrame(cmd.wantSnapshot, cmd.optics, cmd.inspectedOrgId);
      break;
    }
    case 'updateParams':
      engine.updateParams(cmd.patch);
      break;
    case 'setMode':
      engine.setMode(cmd.mode);
      break;
    case 'loadPreset':
      engine.loadPreset(cmd.presetId);
      break;
    case 'launchCustomWorld':
      engine.launchCustomWorld(cmd.config);
      break;
    case 'resetPositions':
      engine.resetPositions();
      break;
    case 'resetPhysics':
      engine.resetPhysicsParams();
      break;
    case 'resetWorldSettings':
      engine.resetWorldSettings();
      break;
    case 'setMatrix':
      engine.setMatrixValue(cmd.row, cmd.col, cmd.value);
      break;
    case 'randomizeMatrix':
      engine.randomizeMatrix();
      break;
    case 'symmetrizeMatrix':
      engine.symmetrizeMatrix();
      break;
    case 'zeroMatrix':
      engine.zeroMatrix();
      break;
    case 'setRaceDiplomacy':
      engine.setRaceDiplomacy(cmd.row, cmd.col, cmd.value);
      break;
    case 'addSpecies':
      engine.addSpecies();
      break;
    case 'removeSpecies':
      engine.removeSpecies(cmd.typeIdx);
      break;
    case 'setTypeCount':
      engine.setTypeCount(cmd.typeIdx, cmd.count);
      break;
    case 'redistributeEvenly':
      engine.redistributeEvenly();
      break;
    case 'spawnOrganism':
      engine.spawnOrganism(cmd.archetype, cmd.x, cmd.y);
      break;
    case 'spawnVirus':
      engine.spawnVirus(cmd.x, cmd.y, cmd.targetRace, cmd.count, cmd.kind);
      break;
    case 'spawnGenome':
      for (let i = 0; i < cmd.count; i++) {
        const jx = cmd.count > 1 ? (Math.random() - 0.5) * 180 : 0;
        const jy = cmd.count > 1 ? (Math.random() - 0.5) * 180 : 0;
        engine.spawnGenome(cmd.genome, cmd.x + jx, cmd.y + jy);
      }
      break;
    case 'saveCustomGenome':
      engine.saveCustomGenome(cmd.genome);
      break;
    case 'deleteCustomGenome':
      engine.deleteCustomGenome(cmd.id);
      break;
    case 'beginGrab': {
      const res = engine.beginGrab(cmd.x, cmd.y, cmd.radius, cmd.preferredZNorm);
      (self as unknown as Worker).postMessage({
        type: 'grabResult',
        reqId: cmd.reqId,
        count: res.count,
        grabZNorm: res.grabZNorm,
      } satisfies WorkerResponse);
      break;
    }
    case 'moveGrab':
      engine.moveGrab(cmd.x, cmd.y);
      break;
    case 'endGrab':
      engine.endGrab();
      break;
    case 'pickOrganism': {
      const orgId = engine.pickOrganismAt(cmd.x, cmd.y, cmd.radius, cmd.preferredZNorm);
      (self as unknown as Worker).postMessage({
        type: 'pickResult',
        reqId: cmd.reqId,
        orgId,
      } satisfies WorkerResponse);
      break;
    }
    case 'requestSnapshot': {
      const snapshot = engine.getSnapshot(
        cmd.optics,
        60,
        undefined,
        undefined,
        cmd.inspectedOrgId,
        false,
        true
      );
      (self as unknown as Worker).postMessage({
        type: 'snapshot',
        snapshot,
      } satisfies WorkerResponse);
      break;
    }
  }
};
