import { DEFAULT_SIM_PARAMS, PRESETS } from '../config/presets';
import { SpatialGrid } from './spatialGrid';
import {
  MAX_PARTICLES,
  MAX_TYPES,
  MIN_TYPES,
  type CameraState,
  type HudSnapshot,
  type OpticsParams,
  type ParticleBuffers,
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

export class ParticleEngine {
  private readonly buffers: ParticleBuffers;
  private readonly accX: Float32Array;
  private readonly accY: Float32Array;
  private readonly accZ: Float32Array;
  private readonly spatialGrid: SpatialGrid;

  private readonly params: SimParams;
  private readonly speciesSlots: Uint8Array;
  private readonly matrixFlat: Float32Array;

  private worldWidth: number;
  private worldHeight: number;
  private worldDepth: number;
  private maxFloat32X: number;
  private maxFloat32Y: number;
  private maxFloat32Z: number;
  private activeCount = 0;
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
    };

    this.accX = new Float32Array(MAX_PARTICLES);
    this.accY = new Float32Array(MAX_PARTICLES);
    this.accZ = new Float32Array(MAX_PARTICLES);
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

    this.loadPreset('symbiosis');
    this.resetPositions();
  }

  public step(dt: number): void {
    if (this.params.paused) return;

    const clampedDt = Math.min(Math.max(dt, 0), 0.033);
    const n = this.activeCount;
    if (clampedDt <= 0 || n <= 0) return;

    const beta = clamp(this.params.beta, 0.15, 0.45);
    const rMax = Math.max(1e-3, this.params.rMax);
    const rMax2 = rMax * rMax;
    const invRMax = 1 / rMax;
    const invBeta = 1 / beta;
    const invOneMinusBeta = 1 / (1 - beta);
    const onePlusBeta = 1 + beta;
    const forceScale = this.params.forceStrength;

    const W = this.worldWidth;
    const H = this.worldHeight;
    const D = this.worldDepth;
    const maxX = this.maxFloat32X;
    const maxY = this.maxFloat32Y;
    const maxZ = this.maxFloat32Z;
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const isWrap = this.params.boundaryMode === 'wrap';

    const { posX, posY, posZ, velX, velY, velZ, type } = this.buffers;
    const { accX, accY, accZ, matrixFlat } = this;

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

    for (let i = 0; i < n; i++) {
      const px = posX[i];
      const py = posY[i];
      const pz = posZ[i];
      const typeOffset = type[i] * MAX_TYPES;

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
                    let f: number;
                    if (d < beta) {
                      f = d * invBeta - 1.0;
                    } else {
                      const a = matrixFlat[typeOffset + type[j]];
                      f = a * (1.0 - Math.abs(2.0 * d - onePlusBeta) * invOneMinusBeta);
                    }
                    const k = (forceScale * f) / r;
                    ax += k * dx;
                    ay += k * dy;
                    az += k * dz;
                  }
                }
              }
              j = particleNext[j];
            }
          }
        }
      }

      accX[i] = ax;
      accY[i] = ay;
      accZ[i] = az;
    }

    const viscosity = clamp(this.params.viscosity, 0.05, 0.95);
    const tHalf = 0.015 + (1.0 - viscosity) * (1.0 - viscosity) * 0.38;
    const mu = Math.pow(0.5, clampedDt / tHalf);

    const mz = 0.10 * D;
    const kz = Math.max(400, 1.5 * forceScale);
    const mxy = Math.min(0.5 * rMax, 0.08 * Math.min(W, H));
    const kxy = Math.max(400, 1.5 * forceScale);

    for (let i = 0; i < n; i++) {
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
  }

  public randomizeMatrix(): void {
    const numTypes = this.params.numTypes;
    for (let r = 0; r < numTypes; r++) {
      for (let c = 0; c < numTypes; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = Math.round((Math.random() * 2 - 1) * 100) / 100;
      }
    }
    this.activePresetId = null;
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
  }

  public zeroMatrix(): void {
    const numTypes = this.params.numTypes;
    for (let r = 0; r < numTypes; r++) {
      for (let c = 0; c < numTypes; c++) {
        this.matrixFlat[r * MAX_TYPES + c] = 0;
      }
    }
    this.activePresetId = null;
  }

  public loadPreset(id: string): void {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) {
      throw new Error(`Unknown preset: ${id}`);
    }

    for (let i = 0; i < MAX_TYPES; i++) {
      this.speciesSlots[i] = i;
    }

    this.params.numTypes = clamp(Math.round(preset.numTypes), MIN_TYPES, MAX_TYPES);
    this.matrixFlat.fill(0);

    for (let r = 0; r < this.params.numTypes; r++) {
      for (let c = 0; c < this.params.numTypes; c++) {
        const val = preset.matrix[r]?.[c] ?? 0;
        this.matrixFlat[r * MAX_TYPES + c] = clamp(val, -1, 1);
      }
    }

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
    }
    this.rescaleDepth(oldD);

    const { posX, posY, posZ, velX, velY, velZ, type, seed } = this.buffers;
    if (this.activeCount === 0) {
      const target = clamp(DEFAULT_SIM_PARAMS.totalParticles, 1, MAX_PARTICLES);
      for (let i = 0; i < target; i++) {
        posX[i] = Math.random() * this.worldWidth;
        if (posX[i] >= this.worldWidth) posX[i] = 0;
        posY[i] = Math.random() * this.worldHeight;
        if (posY[i] >= this.worldHeight) posY[i] = 0;
        posZ[i] = Math.random() * this.maxFloat32Z;
        velX[i] = 0;
        velY[i] = 0;
        velZ[i] = 0;
        type[i] = i % this.params.numTypes;
        seed[i] = Math.random();
      }
      this.activeCount = target;
      this.params.totalParticles = target;
    } else {
      for (let i = 0; i < this.activeCount; i++) {
        velX[i] = 0;
        velY[i] = 0;
        velZ[i] = 0;
        type[i] = i % this.params.numTypes;
      }
    }

    this.activePresetId = id;
  }

  public resetPositions(): void {
    const { posX, posY, posZ, velX, velY, velZ } = this.buffers;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const maxZ = this.maxFloat32Z;

    for (let i = 0; i < this.activeCount; i++) {
      posX[i] = Math.random() * W;
      if (posX[i] >= W) posX[i] = 0;
      posY[i] = Math.random() * H;
      if (posY[i] >= H) posY[i] = 0;
      posZ[i] = Math.random() * maxZ;
      velX[i] = 0;
      velY[i] = 0;
      velZ[i] = 0;
    }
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

    this.activePresetId = null;

    const desiredSpawn =
      spawnBatch !== undefined
        ? Math.max(0, Math.round(spawnBatch))
        : Math.max(50, Math.round(this.activeCount / Math.max(1, tNew)));
    const spawnCount = Math.max(0, Math.min(desiredSpawn, MAX_PARTICLES - this.activeCount));

    const { posX, posY, posZ, velX, velY, velZ, type, seed } = this.buffers;
    const W = this.worldWidth;
    const H = this.worldHeight;
    const maxZ = this.maxFloat32Z;

    for (let k = 0; k < spawnCount; k++) {
      const idx = this.activeCount + k;
      posX[idx] = Math.random() * W;
      if (posX[idx] >= W) posX[idx] = 0;
      posY[idx] = Math.random() * H;
      if (posY[idx] >= H) posY[idx] = 0;
      posZ[idx] = Math.random() * maxZ;
      velX[idx] = 0;
      velY[idx] = 0;
      velZ[idx] = 0;
      type[idx] = tNew;
      seed[idx] = Math.random();
    }

    this.activeCount += spawnCount;
    this.params.totalParticles = this.activeCount;
  }

  public removeSpecies(typeIdx: number = this.params.numTypes - 1): void {
    const oldNumTypes = this.params.numTypes;
    if (oldNumTypes <= MIN_TYPES || typeIdx < 0 || typeIdx >= oldNumTypes) return;

    const { posX, posY, posZ, velX, velY, velZ, type, seed } = this.buffers;
    let writeIdx = 0;

    for (let i = 0; i < this.activeCount; i++) {
      const t = type[i];
      if (t === typeIdx) continue;
      if (writeIdx !== i) {
        posX[writeIdx] = posX[i];
        posY[writeIdx] = posY[i];
        posZ[writeIdx] = posZ[i];
        velX[writeIdx] = velX[i];
        velY[writeIdx] = velY[i];
        velZ[writeIdx] = velZ[i];
        seed[writeIdx] = seed[i];
      }
      type[writeIdx] = t > typeIdx ? t - 1 : t;
      writeIdx++;
    }

    this.activeCount = writeIdx;
    this.params.totalParticles = writeIdx;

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
  }

  public setTypeCount(typeIdx: number, targetCount: number): void {
    if (typeIdx < 0 || typeIdx >= this.params.numTypes) return;

    const { posX, posY, posZ, velX, velY, velZ, type, seed } = this.buffers;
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
      }
      this.activeCount += addCount;
      this.params.totalParticles = this.activeCount;
    } else {
      let keptOfType = 0;
      let writeIdx = 0;
      for (let i = 0; i < this.activeCount; i++) {
        if (type[i] === typeIdx) {
          if (keptOfType >= target) continue;
          keptOfType++;
        }
        if (writeIdx !== i) {
          posX[writeIdx] = posX[i];
          posY[writeIdx] = posY[i];
          posZ[writeIdx] = posZ[i];
          velX[writeIdx] = velX[i];
          velY[writeIdx] = velY[i];
          velZ[writeIdx] = velZ[i];
          type[writeIdx] = type[i];
          seed[writeIdx] = seed[i];
        }
        writeIdx++;
      }
      this.activeCount = writeIdx;
      this.params.totalParticles = writeIdx;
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
      this.params.depthRatio = clamp(patch.depthRatio, 2.5, 4.0);
    }
    if (patch.boundaryMode !== undefined) {
      this.params.boundaryMode = patch.boundaryMode;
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

  public getSnapshot(optics: OpticsParams, fps: number, camera?: CameraState): HudSnapshot {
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
    }
  }
}
