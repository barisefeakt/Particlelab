import bgVertSrc from './shaders/bg.vert.glsl?raw';
import bgFragSrc from './shaders/bg.frag.glsl?raw';
import speckVertSrc from './shaders/speck.vert.glsl?raw';
import speckFragSrc from './shaders/speck.frag.glsl?raw';
import bondVertSrc from './shaders/bond.vert.glsl?raw';
import bondFragSrc from './shaders/bond.frag.glsl?raw';
import cellVertSrc from './shaders/cell.vert.glsl?raw';
import cellFragSrc from './shaders/cell.frag.glsl?raw';
import {
  BG_AMBIENT_SPECK_RGB,
  BG_BASE_RGB,
  BG_CENTER_GLOW_RGB,
  BG_VIGNETTE_RGB,
  SPECIES_MEMBRANE_RGB,
} from '../config/palette';
import { BIOME_ZONE_DATA } from '../sim/biomes';
import {
  type BondBuffers,
  type BoundaryMode,
  type CameraState,
  MAX_BONDS,
  MAX_PARTICLES,
  type OpticsParams,
  type ParticleBuffers,
} from '../sim/types';
import { getViewSize } from './camera';

const AMBIENT_SPECK_COUNT = 90;
const INSTANCE_FLOATS = 5;
const BOND_VERTEX_FLOATS = 6; // x, y, z, r, g, b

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
  private readonly bondProgram: WebGLProgram;
  private readonly cellProgram: WebGLProgram;

  private readonly quadVbo: WebGLBuffer;
  private readonly quadIbo: WebGLBuffer;
  private readonly speckInstanceVbo: WebGLBuffer;
  private readonly bondVbo: WebGLBuffer;
  private readonly cellInstanceVbo: WebGLBuffer;

  private readonly bgVao: WebGLVertexArrayObject;
  private readonly speckVao: WebGLVertexArrayObject;
  private readonly bondVao: WebGLVertexArrayObject;
  private readonly cellVao: WebGLVertexArrayObject;

  private readonly bgUniforms: {
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    worldSize: WebGLUniformLocation | null;
    isWrap: WebGLUniformLocation | null;
    biomesEnabled: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };

  private readonly speckUniforms: {
    worldSize: WebGLUniformLocation | null;
    camPos: WebGLUniformLocation | null;
    viewSize: WebGLUniformLocation | null;
    cellRadius: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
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
    minDotRadius: WebGLUniformLocation | null;
    focalDepth: WebGLUniformLocation | null;
    fgTransparency: WebGLUniformLocation | null;
    depthBlurIntensity: WebGLUniformLocation | null;
  };

  private readonly sortIndices = new Int32Array(MAX_PARTICLES);
  private readonly sortTemp = new Int32Array(MAX_PARTICLES);
  private readonly sortKeys = new Uint16Array(MAX_PARTICLES);
  private readonly sortHist = new Int32Array(256);
  private readonly instanceData = new Float32Array(MAX_PARTICLES * INSTANCE_FLOATS);
  private readonly bondLineData = new Float32Array(MAX_BONDS * 2 * BOND_VERTEX_FLOATS);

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
    this.bondProgram = createProgram(gl, bondVertSrc, bondFragSrc);
    this.cellProgram = createProgram(gl, cellVertSrc, cellFragSrc);

    const quadVerts = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
    const quadIndices = new Uint16Array([0, 1, 2, 0, 2, 3]);

    const quadVbo = gl.createBuffer();
    const quadIbo = gl.createBuffer();
    const speckInstanceVbo = gl.createBuffer();
    const bondVbo = gl.createBuffer();
    const cellInstanceVbo = gl.createBuffer();
    const bgVao = gl.createVertexArray();
    const speckVao = gl.createVertexArray();
    const bondVao = gl.createVertexArray();
    const cellVao = gl.createVertexArray();

    if (
      !quadVbo ||
      !quadIbo ||
      !speckInstanceVbo ||
      !bondVbo ||
      !cellInstanceVbo ||
      !bgVao ||
      !speckVao ||
      !bondVao ||
      !cellVao
    ) {
      throw new Error('Failed to allocate WebGL2 buffers or VAOs');
    }

    this.quadVbo = quadVbo;
    this.quadIbo = quadIbo;
    this.speckInstanceVbo = speckInstanceVbo;
    this.bondVbo = bondVbo;
    this.cellInstanceVbo = cellInstanceVbo;
    this.bgVao = bgVao;
    this.speckVao = speckVao;
    this.bondVao = bondVao;
    this.cellVao = cellVao;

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

    // Bond lines VAO
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bondVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.bondLineData.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(this.bondVao);
    const bondStride = BOND_VERTEX_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bondStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bondStride, 12);

    // Particle Dot VAO (5 floats per instance: posX, posY, posZ, typeSlot, isBonded)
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
    gl.uniform4fv(
      gl.getUniformLocation(this.bgProgram, 'uBiomeZones[0]') ??
        gl.getUniformLocation(this.bgProgram, 'uBiomeZones'),
      BIOME_ZONE_DATA
    );
    this.bgUniforms = {
      camPos: gl.getUniformLocation(this.bgProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.bgProgram, 'uViewSize'),
      worldSize: gl.getUniformLocation(this.bgProgram, 'uWorldSize'),
      isWrap: gl.getUniformLocation(this.bgProgram, 'uIsWrap'),
      biomesEnabled: gl.getUniformLocation(this.bgProgram, 'uBiomesEnabled'),
      time: gl.getUniformLocation(this.bgProgram, 'uTime'),
    };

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
      SPECIES_MEMBRANE_RGB
    );

    this.cellUniforms = {
      worldSize: gl.getUniformLocation(this.cellProgram, 'uWorldSize'),
      worldDepth: gl.getUniformLocation(this.cellProgram, 'uWorldDepth'),
      camPos: gl.getUniformLocation(this.cellProgram, 'uCamPos'),
      viewSize: gl.getUniformLocation(this.cellProgram, 'uViewSize'),
      isWrap: gl.getUniformLocation(this.cellProgram, 'uIsWrap'),
      cellRadius: gl.getUniformLocation(this.cellProgram, 'uCellRadius'),
      minDotRadius: gl.getUniformLocation(this.cellProgram, 'uMinDotRadius'),
      focalDepth: gl.getUniformLocation(this.cellProgram, 'uFocalDepth'),
      fgTransparency: gl.getUniformLocation(this.cellProgram, 'uFgTransparency'),
      depthBlurIntensity: gl.getUniformLocation(
        this.cellProgram,
        'uDepthBlurIntensity'
      ),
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
    biomesEnabled = false
  ): void {
    if (this.disposed) return;
    const gl = this.gl;
    const count = Math.max(0, Math.min(activeCount, MAX_PARTICLES));
    const isWrap = boundaryMode === 'wrap' ? 1.0 : 0.0;
    const safeCssH = Math.max(1, cssHeight);
    const { viewWidth, viewHeight } = getViewSize(camera.zoom, cssWidth, safeCssH);
    const minDotRadius = 1.8 * (viewHeight / safeCssH);

    gl.disable(gl.DEPTH_TEST);

    // 1. Background pass (midnight indigo + living biomes + world grid + bounds)
    gl.disable(gl.BLEND);
    gl.useProgram(this.bgProgram);
    gl.uniform2f(this.bgUniforms.camPos, camera.x, camera.y);
    gl.uniform2f(this.bgUniforms.viewSize, viewWidth, viewHeight);
    gl.uniform2f(this.bgUniforms.worldSize, worldWidth, worldHeight);
    gl.uniform1f(this.bgUniforms.isWrap, isWrap);
    gl.uniform1f(this.bgUniforms.biomesEnabled, biomesEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.bgUniforms.time, timeSeconds);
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

    // 3. Structural organism bonds pass (underneath dots)
    if (optics.showBonds && bonds && bonds.activeCount > 0 && count > 0) {
      const halfW = worldWidth * 0.5;
      const halfH = worldHeight * 0.5;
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

        // Skip bonds straddling either the world edge or the camera-centered wrap seam
        if (isWrap > 0.5) {
          let dax = ax - camera.x;
          let day = ay - camera.y;
          let dbx = bx - camera.x;
          let dby = by - camera.y;
          dax -= worldWidth * Math.round(dax / worldWidth);
          day -= worldHeight * Math.round(day / worldHeight);
          dbx -= worldWidth * Math.round(dbx / worldWidth);
          dby -= worldHeight * Math.round(dby / worldHeight);
          if (Math.abs(dbx - dax) > halfW || Math.abs(dby - day) > halfH) {
            continue;
          }
        }

        const slotA = (speciesSlots[buffers.type[a]] ?? 0) * 3;
        const slotB = (speciesSlots[buffers.type[b]] ?? 0) * 3;
        const r = (SPECIES_MEMBRANE_RGB[slotA] + SPECIES_MEMBRANE_RGB[slotB]) * 0.35 + 0.25;
        const g =
          (SPECIES_MEMBRANE_RGB[slotA + 1] + SPECIES_MEMBRANE_RGB[slotB + 1]) * 0.35 + 0.25;
        const bl =
          (SPECIES_MEMBRANE_RGB[slotA + 2] + SPECIES_MEMBRANE_RGB[slotB + 2]) * 0.35 + 0.25;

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

    // 4. Back-to-front sorted direct particle dots pass (outer glow stripped)
    if (count > 0) {
      sortParticlesByZ(
        buffers.posZ,
        count,
        worldDepth,
        this.sortIndices,
        this.sortTemp,
        this.sortKeys,
        this.sortHist
      );

      for (let k = 0; k < count; k++) {
        const idx = this.sortIndices[k];
        const base = k * INSTANCE_FLOATS;
        this.instanceData[base] = buffers.posX[idx];
        this.instanceData[base + 1] = buffers.posY[idx];
        this.instanceData[base + 2] = buffers.posZ[idx];
        this.instanceData[base + 3] = speciesSlots[buffers.type[idx]] ?? 0;
        this.instanceData[base + 4] = grabMask && grabMask[idx] !== 0 ? 1.0 : 0.0;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.cellInstanceVbo);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        this.instanceData.subarray(0, count * INSTANCE_FLOATS)
      );

      gl.useProgram(this.cellProgram);
      gl.uniform2f(this.cellUniforms.worldSize, worldWidth, worldHeight);
      gl.uniform1f(this.cellUniforms.worldDepth, worldDepth);
      gl.uniform2f(this.cellUniforms.camPos, camera.x, camera.y);
      gl.uniform2f(this.cellUniforms.viewSize, viewWidth, viewHeight);
      gl.uniform1f(this.cellUniforms.isWrap, isWrap);
      gl.uniform1f(this.cellUniforms.cellRadius, optics.cellRadius);
      gl.uniform1f(this.cellUniforms.minDotRadius, minDotRadius);
      gl.uniform1f(this.cellUniforms.focalDepth, optics.focalDepth);
      gl.uniform1f(
        this.cellUniforms.fgTransparency,
        optics.foregroundTransparency
      );
      gl.uniform1f(
        this.cellUniforms.depthBlurIntensity,
        optics.depthBlurIntensity
      );
      gl.bindVertexArray(this.cellVao);
      gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, count);
    }

    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    gl.deleteVertexArray(this.bgVao);
    gl.deleteVertexArray(this.speckVao);
    gl.deleteVertexArray(this.bondVao);
    gl.deleteVertexArray(this.cellVao);
    gl.deleteBuffer(this.quadVbo);
    gl.deleteBuffer(this.quadIbo);
    gl.deleteBuffer(this.speckInstanceVbo);
    gl.deleteBuffer(this.bondVbo);
    gl.deleteBuffer(this.cellInstanceVbo);
    gl.deleteProgram(this.bgProgram);
    gl.deleteProgram(this.speckProgram);
    gl.deleteProgram(this.bondProgram);
    gl.deleteProgram(this.cellProgram);
  }
}
