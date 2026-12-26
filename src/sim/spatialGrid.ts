import { type BoundaryMode, MAX_PARTICLES } from './types';

const INITIAL_CELL_CAPACITY = 32768;

export class SpatialGrid {
  public cellHead: Int32Array;
  public readonly particleNext: Int32Array;
  public readonly activeCells: Int32Array;
  public activeCellCount = 0;

  public nx = 1;
  public ny = 1;
  public nz = 1;
  public cellSizeX = 90;
  public cellSizeY = 90;
  public cellSizeZ = 90;
  public numCells = 1;

  constructor() {
    this.cellHead = new Int32Array(INITIAL_CELL_CAPACITY);
    this.cellHead.fill(-1);
    this.particleNext = new Int32Array(MAX_PARTICLES);
    this.particleNext.fill(-1);
    this.activeCells = new Int32Array(MAX_PARTICLES);
  }

  public build(
    posX: Float32Array,
    posY: Float32Array,
    posZ: Float32Array,
    activeCount: number,
    worldWidth: number,
    worldHeight: number,
    worldDepth: number,
    rMax: number,
    boundaryMode: BoundaryMode
  ): void {
    const safeRMax = Math.max(1e-3, rMax);

    if (boundaryMode === 'wrap') {
      this.nx = Math.max(1, Math.floor(worldWidth / safeRMax));
      this.cellSizeX = worldWidth / this.nx;
      this.ny = Math.max(1, Math.floor(worldHeight / safeRMax));
      this.cellSizeY = worldHeight / this.ny;
    } else {
      this.nx = Math.max(1, Math.ceil(worldWidth / safeRMax));
      this.cellSizeX = safeRMax;
      this.ny = Math.max(1, Math.ceil(worldHeight / safeRMax));
      this.cellSizeY = safeRMax;
    }

    this.nz = Math.max(1, Math.ceil(worldDepth / safeRMax));
    this.cellSizeZ = safeRMax;

    const totalCells = this.nx * this.ny * this.nz;
    this.numCells = totalCells;

    if (totalCells > this.cellHead.length) {
      let nextCap = this.cellHead.length;
      while (nextCap < totalCells) {
        nextCap *= 2;
      }
      this.cellHead = new Int32Array(nextCap);
      this.cellHead.fill(-1);
      this.activeCellCount = 0;
    } else {
      // Clear only previously occupied cells: O(activeCellCount) instead of O(totalCells)
      const prevActive = this.activeCellCount;
      const cellHead = this.cellHead;
      const activeCells = this.activeCells;
      for (let k = 0; k < prevActive; k++) {
        cellHead[activeCells[k]] = -1;
      }
      this.activeCellCount = 0;
    }

    const invSizeX = 1 / this.cellSizeX;
    const invSizeY = 1 / this.cellSizeY;
    const invSizeZ = 1 / this.cellSizeZ;
    const nx = this.nx;
    const ny = this.ny;
    const nz = this.nz;
    const maxCx = nx - 1;
    const maxCy = ny - 1;
    const maxCz = nz - 1;
    const nxy = nx * ny;

    const cellHead = this.cellHead;
    const particleNext = this.particleNext;
    const activeCells = this.activeCells;
    let activeCellCount = 0;

    for (let i = 0; i < activeCount; i++) {
      let cx = Math.floor(posX[i] * invSizeX);
      if (cx < 0) cx = 0;
      else if (cx > maxCx) cx = maxCx;

      let cy = Math.floor(posY[i] * invSizeY);
      if (cy < 0) cy = 0;
      else if (cy > maxCy) cy = maxCy;

      let cz = Math.floor(posZ[i] * invSizeZ);
      if (cz < 0) cz = 0;
      else if (cz > maxCz) cz = maxCz;

      const cellIdx = cx + cy * nx + cz * nxy;
      const prevHead = cellHead[cellIdx];
      if (prevHead === -1) {
        activeCells[activeCellCount++] = cellIdx;
      }
      particleNext[i] = prevHead;
      cellHead[cellIdx] = i;
    }

    this.activeCellCount = activeCellCount;
  }
}
