import bgVertSrc from './shaders/bg.vert.glsl?raw';
import bgFragSrc from './shaders/bg.frag.glsl?raw';
import speckVertSrc from './shaders/speck.vert.glsl?raw';
import speckFragSrc from './shaders/speck.frag.glsl?raw';
import hullVertSrc from './shaders/hull.vert.glsl?raw';
import hullFragSrc from './shaders/hull.frag.glsl?raw';
import biteVertSrc from './shaders/bite.vert.glsl?raw';
import biteFragSrc from './shaders/bite.frag.glsl?raw';
import bondVertSrc from './shaders/bond.vert.glsl?raw';
import bondFragSrc from './shaders/bond.frag.glsl?raw';
import cellVertSrc from './shaders/cell.vert.glsl?raw';
import cellFragSrc from './shaders/cell.frag.glsl?raw';
import virionVertSrc from './shaders/virion.vert.glsl?raw';
import virionFragSrc from './shaders/virion.frag.glsl?raw';
import {
  BG_AMBIENT_SPECK_RGB,
  BG_BASE_RGB,
  BG_CENTER_GLOW_RGB,
  BG_VIGNETTE_RGB,
  DOT_PALETTE_RGB,
  isCommonOrganelleRole,
  RACE_MEMBRANE_RGB,
  resolveDotColorIndex,
} from '../config/palette';
import { getBiomeZoneDataForMap } from '../sim/biomes';
import { getTerrainSegDataForMap, mapIdToCode, normalizeMapId } from '../sim/terrain';
import {
  BITE_BURST_FLOATS,
  type BondBuffers,
  type BoundaryMode,
  type CameraState,
  type MapId,
  MAX_BITE_BURSTS,
  MAX_BONDS,
  MAX_PARTICLES,
  MAX_VIRIONS,
  type OpticsParams,
  type ParticleBuffers,
  VIRION_FLOATS,
} from '../sim/types';
import { getViewSize } from './camera';

const AMBIENT_SPECK_COUNT = 90;
const INSTANCE_FLOATS = 6;
const BOND_VERTEX_FLOATS = 6; // x, y, z, r, g, b
const HULL_TABLE_SIZE = 2048;
const HULL_TABLE_MASK = HULL_TABLE_SIZE - 1;
const MAX_HULLS = 1024;
const MAX_ORG_PTS = 48;
const HULL_VERTEX_FLOATS = 6; // x, y, z, race, edge, flash
const MAX_HULL_VERTS = 49152;

/**
 * Pure zero-allocation 2D convex hull (Andrew's monotone chain).
 * Writes CCW hull vertex indices (referencing px/py) into outHullIdx and
 * returns the hull vertex count (0 if < 3 or degenerate/collinear).
 */
export function computeConvexHull2D(
  px: Float32Array,
  py: Float32Array,
  count: number,
  orderScratch: Int32Array,
  outHullIdx: Int32Array
): number {
  if (count < 3) return 0;

  for (let i = 0; i < count; i++) {
    orderScratch[i] = i;
  }

  // Insertion sort by (x, y) — optimal for small organism dot counts (<= 48)
  for (let i = 1; i < count; i++) {
    const keyIdx = orderScratch[i];
    const kx = px[keyIdx];
    const ky = py[keyIdx];
    let j = i - 1;
    while (j >= 0) {
      const prevIdx = orderScratch[j];
      const pvx = px[prevIdx];
      const pvy = py[prevIdx];
      if (pvx > kx || (pvx === kx && pvy > ky)) {
        orderScratch[j + 1] = prevIdx;
        j--;
      } else {
        break;
      }
    }
    orderScratch[j + 1] = keyIdx;
  }

  // Lower hull
  let k = 0;
  for (let i = 0; i < count; i++) {
    const idx = orderScratch[i];
    const x = px[idx];
    const y = py[idx];
    while (k >= 2) {
      const a = outHullIdx[k - 2];
      const b = outHullIdx[k - 1];
      const cross = (px[b] - px[a]) * (y - py[a]) - (py[b] - py[a]) * (x - px[a]);
      if (cross <= 1e-6) k--;
      else break;
    }
    outHullIdx[k++] = idx;
  }

  // Upper hull
  const t = k + 1;
  for (let i = count - 2; i >= 0; i--) {
    const idx = orderScratch[i];
    const x = px[idx];
    const y = py[idx];
    while (k >= t) {
      const a = outHullIdx[k - 2];
      const b = outHullIdx[k - 1];
      const cross = (px[b] - px[a]) * (y - py[a]) - (py[b] - py[a]) * (x - px[a]);
      if (cross <= 1e-6) k--;
      else break;
    }
    outHullIdx[k++] = idx;
  }

  const hullLen = k - 1;
  return hullLen >= 3 ? hullLen : 0;
}

export interface DepthMetrics {
  scale: number;
  fog: number;
  bNear: number;
  bFar: number;
  dofBlur: number;
  edgeSoft: number;
  alphaShell: number;
  alphaInterior: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeDepthMetrics(zNorm: number, optics: OpticsParams): DepthMetrics {
  const z = clamp(zNorm, 0, 1);
  const zf = optics.focalDepth;
  const fgT = optics.foregroundTransparency;
  const blurInt = optics.depthBlurIntensity;

  const scale = 0.45 + 1.40 * Math.pow(z, 1.15);
  const fog = 0.65 * (1 - smoothstep(0, zf + 0.05, z));
  const bNear = smoothstep(zf + 0.08, 1.0, z);
  const bFar = 0.15 * (1 - smoothstep(0, Math.max(0.05, zf - 0.12), z));
  const dofBlur = clamp((bNear * 0.65 + bFar) * blurInt, 0, 0.90);
  const edgeSoft = 0.02 + dofBlur * 0.28;
  const alphaShell = clamp(
    mix(0.85, 0.95, smoothstep(0, zf, z)) -
      0.68 * fgT * smoothstep(zf + 0.05, 1.0, z),
    0.18,
    0.96
  );
  const alphaInterior =
    mix(0.35, 0.85, smoothstep(0, zf, z)) *
    mix(1.0, 0.894, smoothstep(zf + 0.08, 1.0, z) * fgT);

  return {
    scale,
    fog,
    bNear,
    bFar,
    dofBlur,
    edgeSoft,
    alphaShell,
    alphaInterior,
  };
}

export function sortParticlesByZ(
  posZ: Float32Array,
  activeCount: number,
  worldDepth: number,
  outIndices: Int32Array,
  tempIndices: Int32Array,
  keys: Uint16Array,
  hist: Int32Array
): void {
  if (activeCount <= 0) {
    return;
  }
  if (activeCount === 1) {
    outIndices[0] = 0;
    return;
  }

  const invDepth = worldDepth > 0 ? 65535 / worldDepth : 0;
  for (let i = 0; i < activeCount; i++) {
    outIndices[i] = i;
    const raw = Math.floor(posZ[i] * invDepth);
    keys[i] = raw <= 0 ? 0 : raw >= 65535 ? 65535 : raw;
  }

  // Pass 1: low byte (outIndices -> tempIndices)
  hist.fill(0);
  for (let i = 0; i < activeCount; i++) {
    hist[keys[outIndices[i]] & 0xff]++;
  }
  let sum = 0;
  for (let b = 0; b < 256; b++) {
    const c = hist[b];
    hist[b] = sum;
    sum += c;
  }
  for (let i = 0; i < activeCount; i++) {
    const idx = outIndices[i];
    tempIndices[hist[keys[idx] & 0xff]++] = idx;
  }

  // Pass 2: high byte (tempIndices -> outIndices)
  hist.fill(0);
  for (let i = 0; i < activeCount; i++) {
    hist[(keys[tempIndices[i]] >> 8) & 0xff]++;
  }
  sum = 0;
  for (let b = 0; b < 256; b++) {
    const c = hist[b];
    hist[b] = sum;
    sum += c;
  }
  for (let i = 0; i < activeCount; i++) {
    const idx = tempIndices[i];
    outIndices[hist[(keys[idx] >> 8) & 0xff]++] = idx;
  }
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to create WebGL2 shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`Shader compilation failed: ${log}`);
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  let frag: WebGLShader | null = null;
  const program = gl.createProgram();
  try {
    frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!program) {
      throw new Error('Failed to create WebGL2 program');
    }
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'Unknown program link error';
      throw new Error(`Program link failed: ${log}`);
    }
    return program;
  } catch (err) {
    if (program) gl.deleteProgram(program);
    throw err;
  } finally {
    gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
  }
}

function buildAmbientSpecks(): Float32Array {
  const data = new Float32Array(AMBIENT_SPECK_COUNT * 4);
  let state = 0x9e3779b9;
  const nextRand = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < AMBIENT_SPECK_COUNT; i++) {
    const base = i * 4;
    data[base] = nextRand();
    data[base + 1] = nextRand();
    data[base + 2] = 0.02 + nextRand() * 0.07; // z_norm in [0.02, 0.09]
    data[base + 3] = nextRand();
  }
  return data;
}

export class WebGLRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private disposed = false;

  private readonly bgProgram: WebGLProgram;
  private readonly speckProgram: WebGLProgram;
  private readonly hullProgram: WebGLProgram;
  private readonly biteProgram: WebGLProgram;
  private readonly bondProgram: WebGLProgram;
  private readonly cellProgram: WebGLProgram;
  private readonly virionProgram: WebGLProgram;

  private readonly quadVbo: WebGLBuffer;
  private readonly quadIbo: WebGLBuffer;
  private readonly speckInstanceVbo: WebGLBuffer;
  private readonly hullVbo: WebGLBuffer;
  private readonly biteVbo: WebGLBuffer;
  private readonly bondVbo: WebGLBuffer;
  private readonly cellInstanceVbo: WebGLBuffer;
  private readonly virionVbo: WebGLBuffer;

  private readonly bgVao: WebGLVertexArrayObject;
  private readonly speckVao: WebGLVertexArrayObject;
  private readonly hullVao: WebGLVertexArrayObject;
  private readonly biteVao: WebGLVertexArrayObject;
  private readonly bondVao: WebGLVertexArrayObject;
  private readonly cellVao: WebGLVertexArrayObject;
  private readonly virionVao: WebGLVertexArrayObject;

  private readonly bgUniforms: {
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    worldSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
    biomesEnabled: WebGLUniformLocation | null;
    obstaclesEnabled: WebGLUniformLocation | null;
    mapId: WebGLUniformLocation | null;
    biomeZones: WebGLUniformLocation | null;
    terrainSegA: WebGLUniformLocation | null;
    terrainSegR: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    envParams: WebGLUniformLocation | null;
    highlightRace: WebGLUniformLocation | null;
  };
  private lastUploadedMapId: MapId = 'archipelago';

  private readonly speckUniforms: {
    worldSize: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    cellRadius: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };

  private readonly hullUniforms: {
    worldDepth: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    focalDepth: WebGLUniformLocation | null;
    fgTransparency: WebGLUniformLocation | null;
    highlightRace: WebGLUniformLocation | null;
  };

  private readonly biteUniforms: {
    worldSize: WebGLUniformLocation | null;
    worldDepth: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
  };

  private readonly bondUniforms: {
    worldSize: WebGLUniformLocation | null;
    worldDepth: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
    focalDepth: WebGLUniformLocation | null;
  };

  private readonly cellUniforms: {
    worldSize: WebGLUniformLocation | null;
    worldDepth: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
    cellRadius: WebGLUniformLocation | null;
    focalDepth: WebGLUniformLocation | null;
    fgTransparency: WebGLUniformLocation | null;
    depthBlurIntensity: WebGLUniformLocation | null;
    highlightRace: WebGLUniformLocation | null;
  };

  private readonly virionUniforms: {
    worldSize: WebGLUniformLocation | null;
    worldDepth: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
    focalDepth: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    highlightRace: WebGLUniformLocation | null;
  };

  private readonly sortIndices = new Int32Array(MAX_PARTICLES);
  private readonly sortTemp = new Int32Array(MAX_PARTICLES);
  private readonly sortKeys = new Uint16Array(MAX_PARTICLES);
  private readonly sortHist = new Int32Array(256);
  private readonly visibleIndices = new Int32Array(MAX_PARTICLES);
  private readonly visiblePosZ = new Float32Array(MAX_PARTICLES);
  private readonly instanceData = new Float32Array(MAX_PARTICLES * INSTANCE_FLOATS);
  private readonly bondLineData = new Float32Array(MAX_BONDS * 2 * BOND_VERTEX_FLOATS);
  private readonly hullTableKeys = new Int32Array(HULL_TABLE_SIZE);
  private readonly hullTableSlot = new Int32Array(HULL_TABLE_SIZE);
  private readonly hullHead = new Int32Array(MAX_HULLS);
  private readonly hullNext = new Int32Array(MAX_PARTICLES);
  private readonly hullRace = new Uint8Array(MAX_HULLS);
  private readonly hullFlash = new Uint8Array(MAX_HULLS);
  private readonly hullEnergySum = new Float32Array(MAX_HULLS);
  private readonly hullDotCount = new Uint16Array(MAX_HULLS);
  private readonly hullScratchX = new Float32Array(MAX_ORG_PTS);
  private readonly hullScratchY = new Float32Array(MAX_ORG_PTS);
  private readonly hullScratchZ = new Float32Array(MAX_ORG_PTS);
  private readonly hullOrderScratch = new Int32Array(MAX_ORG_PTS);
  private readonly hullOutIdx = new Int32Array(MAX_ORG_PTS * 2 + 2);
  private readonly hullVertData = new Float32Array(MAX_HULL_VERTS * HULL_VERTEX_FLOATS);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;

    this.bgProgram = createProgram(gl, bgVertSrc, bgFragSrc);
    this.speckProgram = createProgram(gl, speckVertSrc, speckFragSrc);
    this.hullProgram = createProgram(gl, hullVertSrc, hullFragSrc);
    this.biteProgram = createProgram(gl, biteVertSrc, biteFragSrc);
    this.bondProgram = createProgram(gl, bondVertSrc, bondFragSrc);
    this.cellProgram = createProgram(gl, cellVertSrc, cellFragSrc);
    this.virionProgram = createProgram(gl, virionVertSrc, virionFragSrc);

    const quadVerts = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
    const quadIndices = new Uint16Array([0, 1, 2, 0, 2, 3]);

    const quadVbo = gl.createBuffer();
    const quadIbo = gl.createBuffer();
    const speckInstanceVbo = gl.createBuffer();
    const hullVbo = gl.createBuffer();
    const biteVbo = gl.createBuffer();
    const bondVbo = gl.createBuffer();
    const cellInstanceVbo = gl.createBuffer();
    const virionVbo = gl.createBuffer();
    const bgVao = gl.createVertexArray();
    const speckVao = gl.createVertexArray();
    const hullVao = gl.createVertexArray();
    const biteVao = gl.createVertexArray();
    const bondVao = gl.createVertexArray();
    const cellVao = gl.createVertexArray();
    const virionVao = gl.createVertexArray();

    if (
      !quadVbo ||
      !quadIbo ||
      !speckInstanceVbo ||
      !hullVbo ||
      !biteVbo ||
      !bondVbo ||
      !cellInstanceVbo ||
      !virionVbo ||
      !bgVao ||
      !speckVao ||
      !hullVao ||
      !biteVao ||
      !bondVao ||
      !cellVao ||
      !virionVao
    ) {
      throw new Error('Failed to allocate WebGL2 buffers or VAOs');
    }

    this.quadVbo = quadVbo;
    this.quadIbo = quadIbo;
    this.speckInstanceVbo = speckInstanceVbo;
    this.hullVbo = hullVbo;
    this.biteVbo = biteVbo;
    this.bondVbo = bondVbo;
    this.cellInstanceVbo = cellInstanceVbo;
    this.virionVbo = virionVbo;
    this.bgVao = bgVao;
    this.speckVao = speckVao;
    this.hullVao = hullVao;
    this.biteVao = biteVao;
    this.bondVao = bondVao;
    this.cellVao = cellVao;
    this.virionVao = virionVao;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quadIndices, gl.STATIC_DRAW);

    // Background VAO
    gl.bindVertexArray(this.bgVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);

    // Speck VAO
    const speckData = buildAmbientSpecks();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.speckInstanceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, speckData, gl.STATIC_DRAW);

    gl.bindVertexArray(this.speckVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.speckInstanceVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 8);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 16, 12);
    gl.vertexAttribDivisor(3, 1);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);

    // Polygonal organism hull triangle-fan VAO (6 floats: x, y, z, race, edge, flash)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.hullVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.hullVertData.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.hullVao);
    const hullStride = HULL_VERTEX_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, hullStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, hullStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, hullStride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, hullStride, 20);

    // Expanding bite/kill/armor shockwave bursts VAO (6 floats: x, y, z, age, duration, kind)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.biteVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      MAX_BITE_BURSTS * BITE_BURST_FLOATS * 4,
      gl.DYNAMIC_DRAW
    );

    gl.bindVertexArray(this.biteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.biteVbo);
    const biteStride = BITE_BURST_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, biteStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, biteStride, 12);
    gl.vertexAttribDivisor(2, 1);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);

    // Bond lines VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bondVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.bondLineData.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.bondVao);
    const bondStride = BOND_VERTEX_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bondStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bondStride, 12);

    // Particle Dot VAO (6 floats per instance: posX, posY, posZ, typeSlot, highlight, raceTint)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cellInstanceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.cellVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.cellInstanceVbo);
    const stride = INSTANCE_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 12);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 20);
    gl.vertexAttribDivisor(4, 1);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);
    gl.bindVertexArray(null);

    // Acellular spiky hexagonal virions VAO (5 floats: x, y, z, targetRace, age)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.virionVbo);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_VIRIONS * VIRION_FLOATS * 4, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.virionVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.virionVbo);
    const virStride = VIRION_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, virStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, virStride, 12);
    gl.vertexAttribDivisor(2, 1);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadIbo);
    gl.bindVertexArray(null);

    // Static background uniforms + cached dynamic locations
    gl.useProgram(this.bgProgram);
    gl.uniform3fv(gl.getUniformLocation(this.bgProgram, 'uBgBase'), BG_BASE_RGB);
    gl.uniform3fv(gl.getUniformLocation(this.bgProgram, 'uBgVignette'), BG_VIGNETTE_RGB);
    gl.uniform3fv(
      gl.getUniformLocation(this.bgProgram, 'uBgCenterGlow'),
      BG_CENTER_GLOW_RGB
    );
    const bgZonesLoc =
      gl.getUniformLocation(this.bgProgram, 'uBiomeZones[0]') ??
      gl.getUniformLocation(this.bgProgram, 'uBiomeZones');
    const bgSegALoc =
      gl.getUniformLocation(this.bgProgram, 'uTerrainSegA[0]') ??
      gl.getUniformLocation(this.bgProgram, 'uTerrainSegA');
    const bgSegRLoc =
      gl.getUniformLocation(this.bgProgram, 'uTerrainSegR[0]') ??
      gl.getUniformLocation(this.bgProgram, 'uTerrainSegR');
    const initSegs = getTerrainSegDataForMap('archipelago');
    gl.uniform4fv(bgZonesLoc, getBiomeZoneDataForMap('archipelago'));
    gl.uniform4fv(bgSegALoc, initSegs.segA);
    gl.uniform1fv(bgSegRLoc, initSegs.segR);
    this.bgUniforms = {
      camPos: gl.getUniformLocation(this.bgProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.bgProgram, 'uViewSize'),
      worldSize: gl.getUniformLocation(this.bgProgram, 'uWorldSize'),
      isWrap: gl.getUniformLocation(this.bgProgram, 'uIsWrap'),
      biomesEnabled: gl.getUniformLocation(this.bgProgram, 'uBiomesEnabled'),
      obstaclesEnabled: gl.getUniformLocation(this.bgProgram, 'uObstaclesEnabled'),
      mapId: gl.getUniformLocation(this.bgProgram, 'uMapId'),
      biomeZones: bgZonesLoc,
      terrainSegA: bgSegALoc,
      terrainSegR: bgSegRLoc,
      time: gl.getUniformLocation(this.bgProgram, 'uTime'),
      envParams: gl.getUniformLocation(this.bgProgram, 'uEnvParams'),
      highlightRace: gl.getUniformLocation(this.bgProgram, 'uHighlightRace'),
    };
    gl.uniform1f(this.bgUniforms.mapId, 0);

    // Static speck uniforms + cached dynamic locations
    gl.useProgram(this.speckProgram);
    gl.uniform3fv(
      gl.getUniformLocation(this.speckProgram, 'uSpeckColor'),
      BG_AMBIENT_SPECK_RGB
    );
    this.speckUniforms = {
      worldSize: gl.getUniformLocation(this.speckProgram, 'uWorldSize'),
      camPos: gl.getUniformLocation(this.speckProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.speckProgram, 'uViewSize'),
      cellRadius: gl.getUniformLocation(this.speckProgram, 'uCellRadius'),
      time: gl.getUniformLocation(this.speckProgram, 'uTime'),
    };

    // Static hull uniforms + cached dynamic locations
    gl.useProgram(this.hullProgram);
    gl.uniform3fv(gl.getUniformLocation(this.hullProgram, 'uBgBase'), BG_BASE_RGB);
    gl.uniform3fv(
      gl.getUniformLocation(this.hullProgram, 'uRaceColors[0]') ??
        gl.getUniformLocation(this.hullProgram, 'uRaceColors'),
      RACE_MEMBRANE_RGB
    );
    this.hullUniforms = {
      worldDepth: gl.getUniformLocation(this.hullProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.hullProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.hullProgram, 'uViewSize'),
      focalDepth: gl.getUniformLocation(this.hullProgram, 'uFocalDepth'),
      fgTransparency: gl.getUniformLocation(this.hullProgram, 'uFgTransparency'),
      highlightRace: gl.getUniformLocation(this.hullProgram, 'uHighlightRace'),
    };

    // Cached dynamic bite-burst uniforms
    gl.useProgram(this.biteProgram);
    this.biteUniforms = {
      worldSize: gl.getUniformLocation(this.biteProgram, 'uWorldSize'),
      worldDepth: gl.getUniformLocation(this.biteProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.biteProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.biteProgram, 'uViewSize'),
      isWrap: gl.getUniformLocation(this.biteProgram, 'uIsWrap'),
    };

    // Static bond uniforms + cached dynamic locations
    gl.useProgram(this.bondProgram);
    gl.uniform3fv(gl.getUniformLocation(this.bondProgram, 'uBgBase'), BG_BASE_RGB);
    this.bondUniforms = {
      worldSize: gl.getUniformLocation(this.bondProgram, 'uWorldSize'),
      worldDepth: gl.getUniformLocation(this.bondProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.bondProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.bondProgram, 'uViewSize'),
      isWrap: gl.getUniformLocation(this.bondProgram, 'uIsWrap'),
      focalDepth: gl.getUniformLocation(this.bondProgram, 'uFocalDepth'),
    };

    // Static particle dot palette uniforms + cached dynamic locations
    gl.useProgram(this.cellProgram);
    gl.uniform3fv(gl.getUniformLocation(this.cellProgram, 'uBgBase'), BG_BASE_RGB);
    gl.uniform3fv(
      gl.getUniformLocation(this.cellProgram, 'uMembraneColors[0]') ??
        gl.getUniformLocation(this.cellProgram, 'uMembraneColors'),
      DOT_PALETTE_RGB
    );
    gl.uniform3fv(
      gl.getUniformLocation(this.cellProgram, 'uRaceColors[0]') ??
        gl.getUniformLocation(this.cellProgram, 'uRaceColors'),
      RACE_MEMBRANE_RGB
    );

    this.cellUniforms = {
      worldSize: gl.getUniformLocation(this.cellProgram, 'uWorldSize'),
      worldDepth: gl.getUniformLocation(this.cellProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.cellProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.cellProgram, 'uViewSize'),
      isWrap: gl.getUniformLocation(this.cellProgram, 'uIsWrap'),
      cellRadius: gl.getUniformLocation(this.cellProgram, 'uCellRadius'),
      focalDepth: gl.getUniformLocation(this.cellProgram, 'uFocalDepth'),
      fgTransparency: gl.getUniformLocation(this.cellProgram, 'uFgTransparency'),
      depthBlurIntensity: gl.getUniformLocation(
        this.cellProgram,
        'uDepthBlurIntensity'
      ),
      highlightRace: gl.getUniformLocation(this.cellProgram, 'uHighlightRace'),
    };

    gl.useProgram(this.virionProgram);
    gl.uniform3fv(
      gl.getUniformLocation(this.virionProgram, 'uRaceColors[0]') ??
        gl.getUniformLocation(this.virionProgram, 'uRaceColors'),
      RACE_MEMBRANE_RGB
    );
    this.virionUniforms = {
      worldSize: gl.getUniformLocation(this.virionProgram, 'uWorldSize'),
      worldDepth: gl.getUniformLocation(this.virionProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.virionProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.virionProgram, 'uViewSize'),
      isWrap: gl.getUniformLocation(this.virionProgram, 'uIsWrap'),
      focalDepth: gl.getUniformLocation(this.virionProgram, 'uFocalDepth'),
      time: gl.getUniformLocation(this.virionProgram, 'uTime'),
      highlightRace: gl.getUniformLocation(this.virionProgram, 'uHighlightRace'),
    };
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    if (this.disposed) return;
    const scale = Math.max(1, dpr || 1);
    const width = Math.max(1, Math.round(cssWidth * scale));
    const height = Math.max(1, Math.round(cssHeight * scale));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
  }

  render(
    buffers: ParticleBuffers,
    activeCount: number,
    worldWidth: number,
    worldHeight: number,
    worldDepth: number,
    speciesSlots: Uint8Array,
    optics: OpticsParams,
    timeSeconds: number,
    camera: CameraState = { x: worldWidth * 0.5, y: worldHeight * 0.5, zoom: 1 },
    boundaryMode: BoundaryMode = 'wrap',
    cssWidth: number = Math.max(1, this.canvas.clientWidth || this.canvas.width || 1280),
    cssHeight: number = Math.max(1, this.canvas.clientHeight || this.canvas.height || 720),
    bonds?: BondBuffers,
    grabMask?: Uint8Array,
    biomesEnabled = false,
    useRoles = false,
    envParams: {
      temperature: number;
      lightExposure: number;
      toxicity: number;
      obstaclesEnabled?: boolean;
      mapId?: MapId;
      highlightedRace?: number;
    } = {
      temperature: 25,
      lightExposure: 1.0,
      toxicity: 0.0,
      obstaclesEnabled: false,
      mapId: 'archipelago',
      highlightedRace: -1,
    },
    biteBursts?: Float32Array,
    biteBurstCount = 0,
    virions?: Float32Array,
    virionCount = 0
  ): void {
    if (this.disposed) return;
    const gl = this.gl;
    const count = Math.max(0, Math.min(activeCount, MAX_PARTICLES));
    const isWrap = boundaryMode === 'wrap' ? 1.0 : 0.0;
    const safeCssH = Math.max(1, cssHeight);
    const { viewWidth, viewHeight } = getViewSize(camera.zoom, cssWidth, safeCssH);

    gl.disable(gl.DEPTH_TEST);

    // 1. Background pass (midnight indigo + living biomes + world grid + bounds)
    const activeMapId: MapId = normalizeMapId(envParams.mapId);
    const hRace =
      envParams.highlightedRace !== undefined && envParams.highlightedRace >= 0
        ? envParams.highlightedRace
        : -1.0;
    gl.disable(gl.BLEND);
    gl.useProgram(this.bgProgram);
    if (activeMapId !== this.lastUploadedMapId) {
      this.lastUploadedMapId = activeMapId;
      const segs = getTerrainSegDataForMap(activeMapId);
      gl.uniform1f(this.bgUniforms.mapId, mapIdToCode(activeMapId));
      gl.uniform4fv(this.bgUniforms.biomeZones, getBiomeZoneDataForMap(activeMapId));
      gl.uniform4fv(this.bgUniforms.terrainSegA, segs.segA);
      gl.uniform1fv(this.bgUniforms.terrainSegR, segs.segR);
    }
    gl.uniform2f(this.bgUniforms.camPos, camera.x, camera.y);
    gl.uniform2f(this.bgUniforms.viewSize, viewWidth, viewHeight);
    gl.uniform2f(this.bgUniforms.worldSize, worldWidth, worldHeight);
    gl.uniform1f(this.bgUniforms.isWrap, isWrap);
    gl.uniform1f(this.bgUniforms.biomesEnabled, biomesEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.bgUniforms.obstaclesEnabled, envParams.obstaclesEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.bgUniforms.time, timeSeconds);
    gl.uniform1f(this.bgUniforms.highlightRace, hRace);
    gl.uniform3f(
      this.bgUniforms.envParams,
      envParams.temperature,
      envParams.lightExposure,
      envParams.toxicity
    );
    gl.bindVertexArray(this.bgVao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    // 2. Premultiplied alpha blending for specks, bonds, and dots
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.speckProgram);
    gl.uniform2f(this.speckUniforms.worldSize, worldWidth, worldHeight);
    gl.uniform2f(this.speckUniforms.camPos, camera.x, camera.y);
    gl.uniform2f(this.speckUniforms.viewSize, viewWidth, viewHeight);
    gl.uniform1f(this.speckUniforms.cellRadius, optics.cellRadius);
    gl.uniform1f(this.speckUniforms.time, timeSeconds);
    gl.bindVertexArray(this.speckVao);
    gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, AMBIENT_SPECK_COUNT);

    // 3. Frustum-culled soft organism body silhouettes + structural bonds (underneath dots)
    const cullMargin = optics.cellRadius * 4.5 + 45;
    const cullHalfW = viewWidth * 0.5 + cullMargin;
    const cullHalfH = viewHeight * 0.5 + cullMargin;
    const halfWorldW = worldWidth * 0.5;
    const halfWorldH = worldHeight * 0.5;

    if (useRoles && count > 0) {
      const tableKeys = this.hullTableKeys;
      const tableSlot = this.hullTableSlot;
      const hullHead = this.hullHead;
      const hullNext = this.hullNext;
      tableKeys.fill(0);
      let hullUsed = 0;

      const posX = buffers.posX;
      const posY = buffers.posY;
      const posZ = buffers.posZ;
      const orgIds = buffers.organismId;
      const races = buffers.race;

      for (let i = 0; i < count; i++) {
        const oid = orgIds[i];
        if (oid <= 0) continue;
        let h = ((oid * 2654435761) >>> 0) & HULL_TABLE_MASK;
        let found = -1;
        for (let probe = 0; probe < 32; probe++) {
          const k = tableKeys[h];
          if (k === oid) {
            found = tableSlot[h];
            break;
          }
          if (k === 0) {
            if (hullUsed >= MAX_HULLS) break;
            found = hullUsed++;
            tableKeys[h] = oid;
            tableSlot[h] = found;
            hullHead[found] = -1;
            this.hullRace[found] = races[i] < 6 ? races[i] : 0;
            this.hullFlash[found] = 0;
            this.hullEnergySum[found] = 0;
            this.hullDotCount[found] = 0;
            break;
          }
          h = (h + 1) & HULL_TABLE_MASK;
        }
        if (found < 0) continue;
        hullNext[i] = hullHead[found];
        hullHead[found] = i;
        this.hullDotCount[found]++;
        this.hullEnergySum[found] += buffers.energy.length > i ? buffers.energy[i] : 0.85;
        if (grabMask && (grabMask[i] & 2) !== 0) {
          this.hullFlash[found] |= 1;
        }
        if (grabMask && (grabMask[i] & 4) !== 0) {
          this.hullFlash[found] |= 2;
        }
      }

      if (hullUsed > 0) {
        const sx = this.hullScratchX;
        const sy = this.hullScratchY;
        const sz = this.hullScratchZ;
        const orderScratch = this.hullOrderScratch;
        const outHull = this.hullOutIdx;
        const vertData = this.hullVertData;
        const hullCullW = viewWidth * 0.5 + 120;
        const hullCullH = viewHeight * 0.5 + 120;
        let vertCursor = 0;

        for (let s = 0; s < hullUsed; s++) {
          if (this.hullDotCount[s] < 3) continue;
          let pIdx = hullHead[s];
          if (pIdx < 0) continue;

          // Unwrap organism into continuous camera-local coordinates around its first dot
          const rawAx = posX[pIdx];
          const rawAy = posY[pIdx];
          let baseX = rawAx;
          let baseY = rawAy;
          if (isWrap > 0.5) {
            baseX -= worldWidth * Math.round((rawAx - camera.x) / worldWidth);
            baseY -= worldHeight * Math.round((rawAy - camera.y) / worldHeight);
          }

          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          let ptCount = 0;
          while (pIdx >= 0 && ptCount < MAX_ORG_PTS) {
            let dx = posX[pIdx] - rawAx;
            let dy = posY[pIdx] - rawAy;
            if (isWrap > 0.5) {
              dx -= worldWidth * Math.round(dx / worldWidth);
              dy -= worldHeight * Math.round(dy / worldHeight);
            }
            const wx = baseX + dx;
            const wy = baseY + dy;
            sx[ptCount] = wx;
            sy[ptCount] = wy;
            sz[ptCount] = posZ[pIdx];
            if (wx < minX) minX = wx;
            if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy;
            if (wy > maxY) maxY = wy;
            ptCount++;
            pIdx = hullNext[pIdx];
          }

          if (ptCount < 3) continue;
          // Quick AABB frustum cull
          if (
            maxX < camera.x - hullCullW ||
            minX > camera.x + hullCullW ||
            maxY < camera.y - hullCullH ||
            minY > camera.y + hullCullH
          ) {
            continue;
          }

          const hLen = computeConvexHull2D(sx, sy, ptCount, orderScratch, outHull);
          if (hLen < 3) continue;
          if (vertCursor + hLen * 3 > MAX_HULL_VERTS) break;

          // Compute centroid of hull polygon for clean non-overlapping triangle fan
          let cx = 0;
          let cy = 0;
          let cz = 0;
          for (let k = 0; k < hLen; k++) {
            const hi = outHull[k];
            cx += sx[hi];
            cy += sy[hi];
            cz += sz[hi];
          }
          const invH = 1 / hLen;
          cx *= invH;
          cy *= invH;
          cz *= invH;

          const raceVal = this.hullRace[s];
          const avgE = this.hullEnergySum[s] / this.hullDotCount[s];
          const energyLift = clamp((avgE - 0.90) / 0.50, 0, 1) * 0.45;
          const flashVal =
            (this.hullFlash[s] & 1) !== 0
              ? 1.0
              : (this.hullFlash[s] & 2) !== 0
                ? 0.62
                : energyLift;
          let fIdx = vertCursor * HULL_VERTEX_FLOATS;
          for (let k = 0; k < hLen; k++) {
            const ia = outHull[k];
            const ib = outHull[(k + 1) % hLen];

            // Center vertex (edge = 0.0)
            vertData[fIdx++] = cx;
            vertData[fIdx++] = cy;
            vertData[fIdx++] = cz;
            vertData[fIdx++] = raceVal;
            vertData[fIdx++] = 0.0;
            vertData[fIdx++] = flashVal;

            // Hull vertex A (edge = 1.0)
            vertData[fIdx++] = sx[ia];
            vertData[fIdx++] = sy[ia];
            vertData[fIdx++] = sz[ia];
            vertData[fIdx++] = raceVal;
            vertData[fIdx++] = 1.0;
            vertData[fIdx++] = flashVal;

            // Hull vertex B (edge = 1.0)
            vertData[fIdx++] = sx[ib];
            vertData[fIdx++] = sy[ib];
            vertData[fIdx++] = sz[ib];
            vertData[fIdx++] = raceVal;
            vertData[fIdx++] = 1.0;
            vertData[fIdx++] = flashVal;
          }
          vertCursor += hLen * 3;
        }

        if (vertCursor > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.hullVbo);
          gl.bufferSubData(
            gl.ARRAY_BUFFER,
            0,
            vertData.subarray(0, vertCursor * HULL_VERTEX_FLOATS)
          );

          gl.useProgram(this.hullProgram);
          gl.uniform1f(this.hullUniforms.worldDepth, worldDepth);
          gl.uniform2f(this.hullUniforms.camPos, camera.x, camera.y);
          gl.uniform2f(this.hullUniforms.viewSize, viewWidth, viewHeight);
          gl.uniform1f(this.hullUniforms.focalDepth, optics.focalDepth);
          gl.uniform1f(this.hullUniforms.fgTransparency, optics.foregroundTransparency);
          gl.uniform1f(this.hullUniforms.highlightRace, hRace);
          gl.bindVertexArray(this.hullVao);
          gl.drawArrays(gl.TRIANGLES, 0, vertCursor);
        }
      }
    }

    if (optics.showBonds && bonds && bonds.activeCount > 0 && count > 0) {
      const bCount = Math.min(bonds.activeCount, MAX_BONDS);
      let floatCursor = 0;

      for (let bi = 0; bi < bCount; bi++) {
        const a = bonds.bondA[bi];
        const b = bonds.bondB[bi];
        if (a < 0 || b < 0 || a >= count || b >= count) continue;

        const ax = buffers.posX[a];
        const ay = buffers.posY[a];
        const az = buffers.posZ[a];
        const bx = buffers.posX[b];
        const by = buffers.posY[b];
        const bz = buffers.posZ[b];

        let dax = ax - camera.x;
        let day = ay - camera.y;
        let dbx = bx - camera.x;
        let dby = by - camera.y;

        if (isWrap > 0.5) {
          dax -= worldWidth * Math.round(dax / worldWidth);
          day -= worldHeight * Math.round(day / worldHeight);
          dbx -= worldWidth * Math.round(dbx / worldWidth);
          dby -= worldHeight * Math.round(dby / worldHeight);
          if (Math.abs(dbx - dax) > halfWorldW || Math.abs(dby - day) > halfWorldH) {
            continue;
          }
        }

        // Frustum cull bonds where both endpoints lie outside viewport
        const aIn = Math.abs(dax) <= cullHalfW && Math.abs(day) <= cullHalfH;
        const bIn = Math.abs(dbx) <= cullHalfW && Math.abs(dby) <= cullHalfH;
        if (!aIn && !bIn) continue;

        const orgA = buffers.organismId[a];
        const orgB = buffers.organismId[b];
        let r: number;
        let g: number;
        let bl: number;
        if (useRoles && orgA > 0 && orgB > 0) {
          if (orgA !== orgB) {
            // Inter-organism colonial Link bridge -> crisp pearl-white
            r = 0.94;
            g = 0.97;
            bl = 1.0;
          } else {
            // Intra-organism structural skeleton -> bright race hue
            const rIdx = (15 + (buffers.race[a] < 6 ? buffers.race[a] : 0)) * 3;
            r = DOT_PALETTE_RGB[rIdx] * 0.82 + 0.18;
            g = DOT_PALETTE_RGB[rIdx + 1] * 0.82 + 0.18;
            bl = DOT_PALETTE_RGB[rIdx + 2] * 0.82 + 0.18;
          }
          if (hRace >= 0 && buffers.race[a] !== hRace && buffers.race[b] !== hRace) {
            const luma = r * 0.299 + g * 0.587 + bl * 0.114;
            r = (r * 0.2 + luma * 0.8) * 0.15;
            g = (g * 0.2 + luma * 0.8) * 0.15;
            bl = (bl * 0.2 + luma * 0.8) * 0.15;
          }
        } else {
          const colorIdxA =
            resolveDotColorIndex(
              buffers.role[a],
              buffers.race[a],
              orgA,
              useRoles,
              speciesSlots[buffers.type[a]] ?? 0
            ) * 3;
          const colorIdxB =
            resolveDotColorIndex(
              buffers.role[b],
              buffers.race[b],
              orgB,
              useRoles,
              speciesSlots[buffers.type[b]] ?? 0
            ) * 3;

          r = (DOT_PALETTE_RGB[colorIdxA] + DOT_PALETTE_RGB[colorIdxB]) * 0.35 + 0.25;
          g = (DOT_PALETTE_RGB[colorIdxA + 1] + DOT_PALETTE_RGB[colorIdxB + 1]) * 0.35 + 0.25;
          bl = (DOT_PALETTE_RGB[colorIdxA + 2] + DOT_PALETTE_RGB[colorIdxB + 2]) * 0.35 + 0.25;
        }

        this.bondLineData[floatCursor++] = ax;
        this.bondLineData[floatCursor++] = ay;
        this.bondLineData[floatCursor++] = az;
        this.bondLineData[floatCursor++] = r;
        this.bondLineData[floatCursor++] = g;
        this.bondLineData[floatCursor++] = bl;

        this.bondLineData[floatCursor++] = bx;
        this.bondLineData[floatCursor++] = by;
        this.bondLineData[floatCursor++] = bz;
        this.bondLineData[floatCursor++] = r;
        this.bondLineData[floatCursor++] = g;
        this.bondLineData[floatCursor++] = bl;
      }

      const vertexCount = floatCursor / BOND_VERTEX_FLOATS;
      if (vertexCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bondVbo);
        gl.bufferSubData(
          gl.ARRAY_BUFFER,
          0,
          this.bondLineData.subarray(0, floatCursor)
        );

        gl.useProgram(this.bondProgram);
        gl.uniform2f(this.bondUniforms.worldSize, worldWidth, worldHeight);
        gl.uniform1f(this.bondUniforms.worldDepth, worldDepth);
        gl.uniform2f(this.bondUniforms.camPos, camera.x, camera.y);
        gl.uniform2f(this.bondUniforms.viewSize, viewWidth, viewHeight);
        gl.uniform1f(this.bondUniforms.isWrap, isWrap);
        gl.uniform1f(this.bondUniforms.focalDepth, optics.focalDepth);
        gl.bindVertexArray(this.bondVao);
        gl.drawArrays(gl.LINES, 0, vertexCount);
      }
    }

    // 4. Viewport frustum culling + back-to-front sorted direct particle dots pass
    if (count > 0) {
      let visibleCount = 0;
      const posX = buffers.posX;
      const posY = buffers.posY;
      const posZ = buffers.posZ;
      for (let i = 0; i < count; i++) {
        let dx = posX[i] - camera.x;
        let dy = posY[i] - camera.y;
        if (isWrap > 0.5) {
          dx -= worldWidth * Math.round(dx / worldWidth);
          dy -= worldHeight * Math.round(dy / worldHeight);
        }
        if (Math.abs(dx) <= cullHalfW && Math.abs(dy) <= cullHalfH) {
          this.visibleIndices[visibleCount] = i;
          this.visiblePosZ[visibleCount] = posZ[i];
          visibleCount++;
        }
      }

      if (visibleCount > 0) {
        sortParticlesByZ(
          this.visiblePosZ,
          visibleCount,
          worldDepth,
          this.sortIndices,
          this.sortTemp,
          this.sortKeys,
          this.sortHist
        );

        for (let k = 0; k < visibleCount; k++) {
          const idx = this.visibleIndices[this.sortIndices[k]];
          const base = k * INSTANCE_FLOATS;
          this.instanceData[base] = posX[idx];
          this.instanceData[base + 1] = posY[idx];
          this.instanceData[base + 2] = posZ[idx];
          this.instanceData[base + 3] = resolveDotColorIndex(
            buffers.role[idx],
            buffers.race[idx],
            buffers.organismId[idx],
            useRoles,
            speciesSlots[buffers.type[idx]] ?? 0
          );
          const m = grabMask ? grabMask[idx] : 0;
          this.instanceData[base + 4] = (m & 2) !== 0 ? 2.0 : (m & 1) !== 0 ? 1.0 : 0.0;
          const rRole = buffers.role[idx];
          const rRace = buffers.race[idx];
          this.instanceData[base + 5] =
            useRoles && buffers.organismId[idx] > 0 && rRace < 6
              ? isCommonOrganelleRole(rRole)
                ? 10.0 + rRace
                : rRace
              : -1.0;
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.cellInstanceVbo);
        gl.bufferSubData(
          gl.ARRAY_BUFFER,
          0,
          this.instanceData.subarray(0, visibleCount * INSTANCE_FLOATS)
        );

        gl.useProgram(this.cellProgram);
        gl.uniform2f(this.cellUniforms.worldSize, worldWidth, worldHeight);
        gl.uniform1f(this.cellUniforms.worldDepth, worldDepth);
        gl.uniform2f(this.cellUniforms.camPos, camera.x, camera.y);
        gl.uniform2f(this.cellUniforms.viewSize, viewWidth, viewHeight);
        gl.uniform1f(this.cellUniforms.isWrap, isWrap);
        gl.uniform1f(this.cellUniforms.cellRadius, optics.cellRadius);
        gl.uniform1f(this.cellUniforms.focalDepth, optics.focalDepth);
        gl.uniform1f(
          this.cellUniforms.fgTransparency,
          optics.foregroundTransparency
        );
        gl.uniform1f(
          this.cellUniforms.depthBlurIntensity,
          optics.depthBlurIntensity
        );
        gl.uniform1f(this.cellUniforms.highlightRace, hRace);
        gl.bindVertexArray(this.cellVao);
        gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, visibleCount);
      }
    }

    // 4b. Acellular spiky hexagonal virions pass
    if (virions && virionCount > 0) {
      const vCount = Math.min(virionCount, MAX_VIRIONS);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.virionVbo);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        virions.subarray(0, vCount * VIRION_FLOATS)
      );
      gl.useProgram(this.virionProgram);
      gl.uniform2f(this.virionUniforms.worldSize, worldWidth, worldHeight);
      gl.uniform1f(this.virionUniforms.worldDepth, worldDepth);
      gl.uniform2f(this.virionUniforms.camPos, camera.x, camera.y);
      gl.uniform2f(this.virionUniforms.viewSize, viewWidth, viewHeight);
      gl.uniform1f(this.virionUniforms.isWrap, isWrap);
      gl.uniform1f(this.virionUniforms.focalDepth, optics.focalDepth);
      gl.uniform1f(this.virionUniforms.time, timeSeconds);
      gl.uniform1f(this.virionUniforms.highlightRace, hRace);
      gl.bindVertexArray(this.virionVao);
      gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, vCount);
    }

    // 5. Expanding bite / kill / armor shockwave bursts pass (on top of dots)
    if (biteBursts && biteBurstCount > 0) {
      const bCount = Math.min(biteBurstCount, MAX_BITE_BURSTS);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.biteVbo);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        biteBursts.subarray(0, bCount * BITE_BURST_FLOATS)
      );
      gl.useProgram(this.biteProgram);
      gl.uniform2f(this.biteUniforms.worldSize, worldWidth, worldHeight);
      gl.uniform1f(this.biteUniforms.worldDepth, worldDepth);
      gl.uniform2f(this.biteUniforms.camPos, camera.x, camera.y);
      gl.uniform2f(this.biteUniforms.viewSize, viewWidth, viewHeight);
      gl.uniform1f(this.biteUniforms.isWrap, isWrap);
      gl.bindVertexArray(this.biteVao);
      gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, bCount);
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    gl.deleteVertexArray(this.bgVao);
    gl.deleteVertexArray(this.speckVao);
    gl.deleteVertexArray(this.hullVao);
    gl.deleteVertexArray(this.biteVao);
    gl.deleteVertexArray(this.bondVao);
    gl.deleteVertexArray(this.cellVao);
    gl.deleteVertexArray(this.virionVao);
    gl.deleteBuffer(this.quadVbo);
    gl.deleteBuffer(this.quadIbo);
    gl.deleteBuffer(this.speckInstanceVbo);
    gl.deleteBuffer(this.hullVbo);
    gl.deleteBuffer(this.biteVbo);
    gl.deleteBuffer(this.bondVbo);
    gl.deleteBuffer(this.cellInstanceVbo);
    gl.deleteBuffer(this.virionVbo);
    gl.deleteProgram(this.bgProgram);
    gl.deleteProgram(this.speckProgram);
    gl.deleteProgram(this.hullProgram);
    gl.deleteProgram(this.biteProgram);
    gl.deleteProgram(this.bondProgram);
    gl.deleteProgram(this.cellProgram);
    gl.deleteProgram(this.virionProgram);
  }
}
