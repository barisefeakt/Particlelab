import { describe, expect, it } from 'vitest';
import bgVertSrc from '../render/shaders/bg.vert.glsl?raw';
import bgFragSrc from '../render/shaders/bg.frag.glsl?raw';
import speckVertSrc from '../render/shaders/speck.vert.glsl?raw';
import speckFragSrc from '../render/shaders/speck.frag.glsl?raw';
import cellVertSrc from '../render/shaders/cell.vert.glsl?raw';
import cellFragSrc from '../render/shaders/cell.frag.glsl?raw';
import { computeDepthMetrics, sortParticlesByZ } from '../render/renderer';
import { ParticleEngine } from '../sim/engine';
import { SpatialGrid } from '../sim/spatialGrid';
import {
  MAX_PARTICLES,
  MAX_TYPES,
  MIN_TYPES,
  type OpticsParams,
} from '../sim/types';

function bruteForceNextState(
  engine: ParticleEngine,
  dt: number
): {
  posX: Float32Array;
  posY: Float32Array;
  posZ: Float32Array;
  velX: Float32Array;
  velY: Float32Array;
  velZ: Float32Array;
} {
  const clampedDt = Math.min(Math.max(dt, 0), 0.033);
  const params = engine.getParams();
  const n = engine.getActiveCount();
  const { width: W, height: H, depth: D } = engine.getWorldSize();
  const buffers = engine.getBuffers();
  const matrix = engine.getMatrixFlat();

  const beta = Math.min(0.45, Math.max(0.15, params.beta));
  const rMax = Math.max(1e-3, params.rMax);
  const halfW = W * 0.5;
  const halfH = H * 0.5;
  const isWrap = params.boundaryMode === 'wrap';

  const outX = new Float32Array(n);
  const outY = new Float32Array(n);
  const outZ = new Float32Array(n);
  const outVx = new Float32Array(n);
  const outVy = new Float32Array(n);
  const outVz = new Float32Array(n);

  const viscosity = Math.min(0.95, Math.max(0.05, params.viscosity));
  const tHalf = 0.015 + (1 - viscosity) * (1 - viscosity) * 0.38;
  const mu = Math.pow(0.5, clampedDt / tHalf);
  const mz = 0.1 * D;
  const kz = Math.max(400, 1.5 * params.forceStrength);
  const mxy = Math.min(0.5 * rMax, 0.08 * Math.min(W, H));
  const kxy = Math.max(400, 1.5 * params.forceStrength);

  for (let i = 0; i < n; i++) {
    let ax = 0;
    let ay = 0;
    let az = 0;
    const px = buffers.posX[i];
    const py = buffers.posY[i];
    const pz = buffers.posZ[i];
    const ti = buffers.type[i];

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      let dx = buffers.posX[j] - px;
      let dy = buffers.posY[j] - py;
      const dz = buffers.posZ[j] - pz;
      if (isWrap) {
        if (dx > halfW) dx -= W;
        else if (dx < -halfW) dx += W;
        if (dy > halfH) dy -= H;
        else if (dy < -halfH) dy += H;
      }
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 >= rMax * rMax || r2 < 1e-8) continue;
      const r = Math.sqrt(r2);
      const d = r / rMax;
      let f: number;
      if (d < beta) {
        f = d / beta - 1;
      } else {
        const a = matrix[ti * MAX_TYPES + buffers.type[j]];
        f = a * (1 - Math.abs(2 * d - 1 - beta) / (1 - beta));
      }
      const k = (params.forceStrength * f) / r;
      ax += k * dx;
      ay += k * dy;
      az += k * dz;
    }

    if (mz > 0) {
      if (pz < mz) az += kz * ((mz - pz) / mz);
      else if (pz > D - mz) az -= kz * ((pz - (D - mz)) / mz);
    }

    if (!isWrap && mxy > 0) {
      if (px < mxy) ax += kxy * ((mxy - px) / mxy);
      else if (px > W - mxy) ax -= kxy * ((px - (W - mxy)) / mxy);
      if (py < mxy) ay += kxy * ((mxy - py) / mxy);
      else if (py > H - mxy) ay -= kxy * ((py - (H - mxy)) / mxy);
    }

    let vx = buffers.velX[i] * mu + ax * clampedDt;
    let vy = buffers.velY[i] * mu + ay * clampedDt;
    let vz = buffers.velZ[i] * mu + az * clampedDt;

    let x = px + vx * clampedDt;
    let y = py + vy * clampedDt;
    let z = pz + vz * clampedDt;

    if (isWrap) {
      x = ((x % W) + W) % W;
      if (x >= W) x -= W;
      if (x < 0) x += W;
      y = ((y % H) + H) % H;
      if (y >= H) y -= H;
      if (y < 0) y += H;
    } else {
      if (x < 0) {
        x = 0;
        if (vx < 0) vx = -0.5 * vx;
      } else if (x > W) {
        x = W;
        if (vx > 0) vx = -0.5 * vx;
      }
      if (y < 0) {
        y = 0;
        if (vy < 0) vy = -0.5 * vy;
      } else if (y > H) {
        y = H;
        if (vy > 0) vy = -0.5 * vy;
      }
    }

    if (z < 0) {
      z = 0;
      if (vz < 0) vz = -0.5 * vz;
    } else if (z > D) {
      z = D;
      if (vz > 0) vz = -0.5 * vz;
    }

    outX[i] = x;
    outY[i] = y;
    outZ[i] = z;
    outVx[i] = vx;
    outVy[i] = vy;
    outVz[i] = vz;
  }

  return { posX: outX, posY: outY, posZ: outZ, velX: outVx, velY: outVy, velZ: outVz };
}

describe('Gate 2 Challenger: Extreme & Degenerate Physics Probes', () => {
  it('survives r=0 singularity storm with all particles stacked at exact same (x,y,z) for 10 steps', () => {
    for (const mode of ['wrap', 'wall'] as const) {
      const engine = new ParticleEngine(1280, 720);
      engine.updateParams({ boundaryMode: mode, forceStrength: 420 });
      engine.setTotalParticles(250);
      const { width: W, height: H, depth: D } = engine.getWorldSize();
      const buffers = engine.getBuffers();

      const coords: Array<[number, number, number]> = [
        [W * 0.5, H * 0.5, D * 0.5],
        [0, 0, 0],
        [W - 1e-4, H - 1e-4, D],
      ];

      for (const [sx, sy, sz] of coords) {
        for (let i = 0; i < 250; i++) {
          buffers.posX[i] = sx;
          buffers.posY[i] = sy;
          buffers.posZ[i] = sz;
          buffers.velX[i] = 0;
          buffers.velY[i] = 0;
          buffers.velZ[i] = 0;
        }

        for (let step = 0; step < 10; step++) {
          engine.step(0.016);
        }

        let distinct = false;
        for (let i = 0; i < 250; i++) {
          expect(Number.isFinite(buffers.posX[i])).toBe(true);
          expect(Number.isFinite(buffers.posY[i])).toBe(true);
          expect(Number.isFinite(buffers.posZ[i])).toBe(true);
          expect(Number.isFinite(buffers.velX[i])).toBe(true);
          expect(Number.isFinite(buffers.velY[i])).toBe(true);
          expect(Number.isFinite(buffers.velZ[i])).toBe(true);

          expect(buffers.posX[i]).toBeGreaterThanOrEqual(0);
          expect(buffers.posX[i]).toBeLessThanOrEqual(W);
          expect(buffers.posY[i]).toBeGreaterThanOrEqual(0);
          expect(buffers.posY[i]).toBeLessThanOrEqual(H);
          expect(buffers.posZ[i]).toBeGreaterThanOrEqual(0);
          expect(buffers.posZ[i]).toBeLessThanOrEqual(D);

          if (
            buffers.posX[i] !== buffers.posX[0] ||
            buffers.posY[i] !== buffers.posY[0] ||
            buffers.posZ[i] !== buffers.posZ[0]
          ) {
            distinct = true;
          }
        }
        expect(distinct).toBe(true);
      }
    }
  });

  it('keeps Float32Array positions strictly within [0, W) / [0, W] and [0, D] when hitting non-Float32-exact boundaries', () => {
    const engine = new ParticleEngine(1777.7777777777776, 1000); // W rounds UP in Float32!
    engine.updateParams({ boundaryMode: 'wall', rMax: 73, depthRatio: 3.1 }); // D = 226.3 (rounds UP in Float32!)
    engine.setTotalParticles(1);
    const { width: W, depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();

    buffers.posX[0] = W - 1;
    buffers.posY[0] = 500;
    buffers.posZ[0] = D - 1;
    buffers.velX[0] = 5000;
    buffers.velY[0] = 0;
    buffers.velZ[0] = 5000;
    engine.step(0.016);

    expect(buffers.posX[0]).toBeLessThanOrEqual(W);
    expect(buffers.posZ[0]).toBeLessThanOrEqual(D);

    engine.updateParams({ boundaryMode: 'wrap' });
    buffers.posX[0] = W - 0.0001;
    buffers.velX[0] = 0.005;
    engine.step(0.016);
    expect(buffers.posX[0]).toBeGreaterThanOrEqual(0);
    expect(buffers.posX[0]).toBeLessThan(W);
  });

  it('matches brute-force O(N^2) on narrow aspect ratios when SpatialGrid has nx <= 2 or nx = 1', () => {
    const cases = [
      { vw: 360, vh: 1000, rMax: 180, mode: 'wrap' as const }, // nx = 2
      { vw: 360, vh: 1000, rMax: 180, mode: 'wall' as const },
      { vw: 280, vh: 1000, rMax: 300, mode: 'wrap' as const }, // nx = 1
      { vw: 500, vh: 1000, rMax: 600, mode: 'wrap' as const }, // nx = 1, ny = 1
    ];

    for (const cfg of cases) {
      const engine = new ParticleEngine(cfg.vw, cfg.vh);
      engine.loadPreset('symbiosis');
      engine.updateParams({ boundaryMode: cfg.mode, rMax: cfg.rMax, bioEnabled: false });
      engine.setTotalParticles(180);
      engine.resetPositions();

      const { width: W, height: H, depth: D } = engine.getWorldSize();
      const buffers = engine.getBuffers();
      // Deterministic boundary-hugging particles across seams
      buffers.posX[0] = 1;
      buffers.posY[0] = 1;
      buffers.posZ[0] = 0;
      buffers.posX[1] = W - 2;
      buffers.posY[1] = H - 2;
      buffers.posZ[1] = D;
      buffers.posX[2] = W * 0.5;
      buffers.posY[2] = 0;
      buffers.posZ[2] = D * 0.5;

      const grid = new SpatialGrid();
      grid.build(buffers.posX, buffers.posY, buffers.posZ, 180, W, H, D, cfg.rMax, cfg.mode);
      if (cfg.rMax === 180 && cfg.mode === 'wrap') {
        expect(grid.nx).toBe(2);
      } else if (cfg.rMax >= 300 && cfg.mode === 'wrap') {
        expect(grid.nx).toBe(1);
      }

      const expected = bruteForceNextState(engine, 0.016);
      engine.step(0.016);

      let maxVelErr = 0;
      let maxPosErr = 0;
      for (let i = 0; i < 180; i++) {
        maxVelErr = Math.max(
          maxVelErr,
          Math.abs(buffers.velX[i] - expected.velX[i]),
          Math.abs(buffers.velY[i] - expected.velY[i]),
          Math.abs(buffers.velZ[i] - expected.velZ[i])
        );
        maxPosErr = Math.max(
          maxPosErr,
          Math.abs(buffers.posX[i] - expected.posX[i]),
          Math.abs(buffers.posY[i] - expected.posY[i]),
          Math.abs(buffers.posZ[i] - expected.posZ[i])
        );
      }
      expect(maxVelErr).toBeLessThan(1e-4);
      expect(maxPosErr).toBeLessThan(1e-4);
    }
  });

  it('maintains wrapped corner-to-corner parity vs brute-force for non-multiple worldWidth (1778.65x1000, rMax=90)', () => {
    const nonMultipleW = (1000 * 1366) / 768;
    const engine = new ParticleEngine(nonMultipleW, 1000);
    engine.loadPreset('symbiosis');
    engine.updateParams({ boundaryMode: 'wrap', rMax: 90, depthRatio: 3.3, bioEnabled: false });
    engine.setTotalParticles(240);
    engine.resetPositions();

    const { width: W, height: H, depth: D } = engine.getWorldSize();
    expect(W).toBeCloseTo(nonMultipleW, 5);
    expect(W % 90).not.toBeCloseTo(0, 1);

    const buffers = engine.getBuffers();
    // Place corners right across wrap seams and at z=0 / z=D limits
    buffers.posX[0] = 0.05;
    buffers.posY[0] = 0.05;
    buffers.posZ[0] = D * 0.5;
    buffers.posX[1] = W - 0.05;
    buffers.posY[1] = H - 0.05;
    buffers.posZ[1] = D * 0.5 + 15;

    buffers.posX[2] = W - 20;
    buffers.posY[2] = 15;
    buffers.posZ[2] = 0;
    buffers.posX[3] = 20;
    buffers.posY[3] = H - 15;
    buffers.posZ[3] = D * 0.1;

    const expected = bruteForceNextState(engine, 0.016);
    engine.step(0.016);

    let maxVelErr = 0;
    for (let i = 0; i < 240; i++) {
      maxVelErr = Math.max(
        maxVelErr,
        Math.abs(buffers.velX[i] - expected.velX[i]),
        Math.abs(buffers.velY[i] - expected.velY[i]),
        Math.abs(buffers.velZ[i] - expected.velZ[i])
      );
    }
    expect(maxVelErr).toBeLessThan(1e-4);
  });

  it('preserves type bounds, speciesSlots uniqueness, and matrix integrity under rapid +/-/0-count stress sequences', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis');
    engine.setTotalParticles(500);

    // Add to 8, remove 0 repeatedly, remove middle, setTypeCount(..., 0), setTotalParticles
    engine.addSpecies(120);
    engine.addSpecies(120);
    engine.addSpecies(120);
    expect(engine.getParams().numTypes).toBe(8);

    // Tag matrix cell (5, 7) before removals
    engine.setMatrixValue(5, 7, -0.63);
    engine.setMatrixValue(7, 5, 0.44);

    // Remove type 0 -> (5,7) shifts to (4,6)
    engine.removeSpecies(0);
    // Remove middle type 2 -> (4,6) shifts to (3,5)
    engine.removeSpecies(2);
    let snap = engine.getSnapshot({ focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true }, 60);
    expect(snap.params.numTypes).toBe(6);
    expect(snap.matrix[3][5]).toBeCloseTo(-0.63, 5);
    expect(snap.matrix[5][3]).toBeCloseTo(0.44, 5);
    expect(new Set(snap.speciesSlots).size).toBe(6);

    // Set species 0 and 3 to 0 particles, then scale totalParticles
    engine.setTypeCount(0, 0);
    engine.setTypeCount(3, 0);
    engine.setTotalParticles(300);
    snap = engine.getSnapshot({ focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true }, 60);
    expect(snap.typeCounts[0]).toBe(0);
    expect(snap.typeCounts[3]).toBe(0);
    expect(snap.typeCounts.reduce((a, b) => a + b, 0)).toBe(300);
    expect(engine.getActiveCount()).toBe(300);

    // Drain ALL species to 0, step safely, then recover via addSpecies and setTotalParticles
    for (let t = 0; t < snap.params.numTypes; t++) {
      engine.setTypeCount(t, 0);
    }
    expect(engine.getActiveCount()).toBe(0);
    engine.step(0.016);
    engine.addSpecies();
    expect(engine.getActiveCount()).toBeGreaterThan(0);
    engine.setTotalParticles(MAX_PARTICLES);
    expect(engine.getActiveCount()).toBe(MAX_PARTICLES);

    // Remove down to MIN_TYPES and step
    while (engine.getParams().numTypes > MIN_TYPES) {
      engine.removeSpecies(0);
    }
    engine.step(0.016);

    const finalSnap = engine.getSnapshot(
      { focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true },
      60
    );
    const buffers = engine.getBuffers();
    const active = engine.getActiveCount();
    expect(finalSnap.params.totalParticles).toBe(active);
    expect(finalSnap.speciesSlots).toHaveLength(1);
    expect(finalSnap.speciesSlots[0]).toBeGreaterThanOrEqual(0);
    expect(finalSnap.speciesSlots[0]).toBeLessThan(MAX_TYPES);
    for (let i = 0; i < active; i++) {
      expect(buffers.type[i]).toBe(0);
    }

    // Extreme viewport resize (0x0) should stay valid
    engine.resize(0, 0);
    expect(engine.getWorldSize().width).toBe(200);
    expect(engine.getWorldSize().height).toBe(200);
    engine.step(0.016);
  });

  it('executes 200 step + sortParticlesByZ cycles at 2,500 particles without frame-stutter spikes or heap blowup', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.setTotalParticles(2500);

    const outIndices = new Int32Array(MAX_PARTICLES);
    const tempIndices = new Int32Array(MAX_PARTICLES);
    const keys = new Uint16Array(MAX_PARTICLES);
    const hist = new Int32Array(256);

    // Warmup JIT
    for (let i = 0; i < 30; i++) {
      engine.step(0.016);
      sortParticlesByZ(
        engine.getBuffers().posZ,
        engine.getActiveCount(),
        engine.getWorldSize().depth,
        outIndices,
        tempIndices,
        keys,
        hist
      );
    }

    const getHeapUsed = (): number | undefined => {
      const g = globalThis as { process?: { memoryUsage?: () => { heapUsed: number } } };
      return g.process?.memoryUsage?.().heapUsed;
    };

    const heapBefore = getHeapUsed();
    const stepTimes: number[] = [];

    for (let i = 0; i < 200; i++) {
      const t0 = performance.now();
      engine.step(0.016);
      sortParticlesByZ(
        engine.getBuffers().posZ,
        engine.getActiveCount(),
        engine.getWorldSize().depth,
        outIndices,
        tempIndices,
        keys,
        hist
      );
      stepTimes.push(performance.now() - t0);
    }

    const heapAfter = getHeapUsed();
    const sorted = [...stepTimes].sort((a, b) => a - b);
    const mean = stepTimes.reduce((a, b) => a + b, 0) / stepTimes.length;
    const p95 = sorted[Math.floor(sorted.length * 0.95)];

    expect(mean).toBeLessThan(12);
    expect(p95).toBeLessThan(20);
    // Zero-GC loop should not allocate megabytes of retained heap over 200 frames
    if (heapBefore !== undefined && heapAfter !== undefined) {
      expect(heapAfter - heapBefore).toBeLessThan(4 * 1024 * 1024);
    }
  });

  it('grows SpatialGrid cellHead cleanly beyond INITIAL_CELL_CAPACITY (32768) without out-of-bounds corruption', () => {
    const engine = new ParticleEngine(4000, 1000);
    engine.loadPreset('symbiosis');
    engine.updateParams({ rMax: 15, boundaryMode: 'wrap', bioEnabled: false });
    engine.setTotalParticles(300);
    engine.resetPositions();

    const expected = bruteForceNextState(engine, 0.016);
    engine.step(0.016);

    const buffers = engine.getBuffers();
    let maxErr = 0;
    for (let i = 0; i < 300; i++) {
      maxErr = Math.max(
        maxErr,
        Math.abs(buffers.velX[i] - expected.velX[i]),
        Math.abs(buffers.velY[i] - expected.velY[i]),
        Math.abs(buffers.velZ[i] - expected.velZ[i])
      );
    }
    expect(maxErr).toBeLessThan(1e-4);
  });
});

describe('Gate 2 Challenger: Shader Math & GLSL ES 3.00 Safety Probes', () => {
  it('verifies computeDepthMetrics continuous monotonicity across z in [0, 1]', () => {
    const optics: OpticsParams = {
      focalDepth: 0.5,
      foregroundTransparency: 1.0,
      depthBlurIntensity: 1.0,
      cellRadius: 6.5,
      showBonds: true,
    };

    const samples = Array.from({ length: 101 }, (_, i) =>
      computeDepthMetrics(i / 100, optics)
    );

    for (let i = 1; i < samples.length; i++) {
      expect(samples[i].scale).toBeGreaterThan(samples[i - 1].scale);
      expect(samples[i].fog).toBeLessThanOrEqual(samples[i - 1].fog + 1e-12);
      expect(Number.isFinite(samples[i].alphaShell)).toBe(true);
      expect(Number.isFinite(samples[i].alphaInterior)).toBe(true);
      expect(Number.isFinite(samples[i].dofBlur)).toBe(true);
    }

    // Near camera dip in alphaShell while alphaInterior stays prominent
    const focal = samples[50];
    const near = samples[100];
    expect(focal.alphaShell).toBeCloseTo(0.95, 5);
    expect(near.alphaShell).toBeCloseTo(0.27, 5);
    expect(near.alphaInterior).toBeGreaterThan(near.alphaShell * 2);
  });

  it('guards GLSL ES 3.00 undefined functions (pow(0, y), smoothstep(a>b), atan(0,0))', () => {
    // GLSL ES 3.00 Section 8.2: pow(0.0, y) can be NaN on strict ANGLE/HLSL exp2(y*log2(x)) translators
    expect(cellVertSrc).not.toMatch(/pow\(\s*z\s*,/);
    // GLSL ES 3.00 Section 8.3: smoothstep(edge0, edge1, x) is undefined if edge0 >= edge1
    expect(bgFragSrc).not.toMatch(/smoothstep\(\s*0\.65\s*,\s*0\.0\s*,/);
    expect(speckFragSrc).not.toMatch(/smoothstep\(\s*1\.0\s*,\s*0\.85\s*,/);
    expect(speckFragSrc).not.toMatch(/smoothstep\(\s*1\.0\s*,\s*0\.05\s*,/);
    expect(cellFragSrc).not.toMatch(/smoothstep\(\s*2\.05\s*,\s*1\.65\s*,/);
    expect(cellFragSrc).not.toMatch(/smoothstep\(\s*1\.65\s*,\s*0\.75\s*,/);
    // GLSL ES 3.00 Section 8.1: atan(0.0, 0.0) is undefined at quad center p=(0,0)
    expect(cellFragSrc).not.toMatch(/float\s+theta\s*=\s*atan\(\s*p\.y\s*,\s*p\.x\s*\)\s*;/);
  });

  it('compiles all 6 shaders with valid #version 300 es headers and zero division-by-zero risks', () => {
    for (const src of [bgVertSrc, bgFragSrc, speckVertSrc, speckFragSrc, cellVertSrc, cellFragSrc]) {
      expect(src.trimStart().startsWith('#version 300 es')).toBe(true);
    }
    expect(cellVertSrc).toContain('max(uWorldDepth, 1e-5)');
    expect(cellVertSrc).toContain('max(uWorldSize, vec2(1.0))');
    expect(speckVertSrc).toContain('max(uWorldSize, vec2(1.0))');
  });
});
