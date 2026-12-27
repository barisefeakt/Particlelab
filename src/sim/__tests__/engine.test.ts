import { describe, expect, it } from 'vitest';
import {
  BG_AMBIENT_SPECK,
  BG_BASE,
  BG_CENTER_GLOW,
  BG_VIGNETTE,
  SPECIES_PALETTE,
  hexToRgb01,
} from '../../config/palette';
import { DEFAULT_OPTICS_PARAMS, DEFAULT_SIM_PARAMS, PRESETS } from '../../config/presets';
import { ParticleEngine } from '../engine';
import { MAX_PARTICLES, MAX_TYPES, MIN_TYPES, WORLD_HEIGHT, WORLD_WIDTH } from '../types';

function computeBruteForceVelocities(
  engine: ParticleEngine,
  dt: number
): { vx: Float32Array; vy: Float32Array; vz: Float32Array } {
  const params = engine.getParams();
  const n = engine.getActiveCount();
  const { width: W, height: H, depth: D } = engine.getWorldSize();
  const buffers = engine.getBuffers();
  const matrix = engine.getMatrixFlat();

  const beta = Math.min(0.45, Math.max(0.15, params.beta));
  const rMax = params.rMax;
  const halfW = W * 0.5;
  const halfH = H * 0.5;
  const isWrap = params.boundaryMode === 'wrap';

  const outVx = new Float32Array(n);
  const outVy = new Float32Array(n);
  const outVz = new Float32Array(n);

  const viscosity = Math.min(0.95, Math.max(0.05, params.viscosity));
  const tHalf = 0.015 + (1 - viscosity) * (1 - viscosity) * 0.38;
  const mu = Math.pow(0.5, dt / tHalf);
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

    if (pz < mz) az += kz * ((mz - pz) / mz);
    else if (pz > D - mz) az -= kz * ((pz - (D - mz)) / mz);

    if (!isWrap) {
      if (px < mxy) ax += kxy * ((mxy - px) / mxy);
      else if (px > W - mxy) ax -= kxy * ((px - (W - mxy)) / mxy);
      if (py < mxy) ay += kxy * ((mxy - py) / mxy);
      else if (py > H - mxy) ay -= kxy * ((py - (H - mxy)) / mxy);
    }

    outVx[i] = buffers.velX[i] * mu + ax * dt;
    outVy[i] = buffers.velY[i] * mu + ay * dt;
    outVz[i] = buffers.velZ[i] * mu + az * dt;
  }

  return { vx: outVx, vy: outVy, vz: outVz };
}

describe('Config: Palette & Presets', () => {
  it('defines exact background tokens and 8 Kurzgesagt species color triads', () => {
    expect(BG_BASE).toBe('#16142B');
    expect(BG_VIGNETTE).toBe('#0E0C1D');
    expect(BG_CENTER_GLOW).toBe('#1F1B3A');
    expect(BG_AMBIENT_SPECK).toBe('#2B2654');

    const [r, g, b] = hexToRgb01('#FF9F1C');
    expect(r).toBeCloseTo(1.0, 5);
    expect(g).toBeCloseTo(159 / 255, 5);
    expect(b).toBeCloseTo(28 / 255, 5);

    expect(SPECIES_PALETTE).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      expect(SPECIES_PALETTE[i].id).toBe(i);
      expect(SPECIES_PALETTE[i].membraneRgb).toHaveLength(3);
      expect(SPECIES_PALETTE[i].cytoplasmRgb).toHaveLength(3);
      expect(SPECIES_PALETTE[i].nucleusRgb).toHaveLength(3);
      expect(SPECIES_PALETTE[i].organelleRgb).toHaveLength(3);
    }
  });

  it('defines 5 valid curated presets and default params', () => {
    expect(DEFAULT_SIM_PARAMS.totalParticles).toBe(5000);
    expect(DEFAULT_SIM_PARAMS.obstaclesEnabled).toBe(true);
    expect(DEFAULT_SIM_PARAMS.mutationRate).toBeCloseTo(0.35, 5);
    expect(DEFAULT_SIM_PARAMS.temperature).toBe(25);
    expect(DEFAULT_SIM_PARAMS.lightExposure).toBeCloseTo(1.0, 5);
    expect(DEFAULT_SIM_PARAMS.nutrientRichness).toBeCloseTo(1.0, 5);
    expect(DEFAULT_SIM_PARAMS.toxicity).toBeCloseTo(0.0, 5);
    expect(DEFAULT_SIM_PARAMS.simSpeed).toBeCloseTo(1.0, 5);
    expect(DEFAULT_SIM_PARAMS.boundaryMode).toBe('wall');
    expect(DEFAULT_SIM_PARAMS.forceStrength).toBe(900);
    expect(DEFAULT_SIM_PARAMS.viscosity).toBeCloseTo(0.38, 5);
    expect(DEFAULT_SIM_PARAMS.rMax).toBe(140);
    expect(DEFAULT_SIM_PARAMS.depthRatio).toBeCloseTo(1.8, 5);
    expect(DEFAULT_SIM_PARAMS.bioEnabled).toBe(true);
    expect(DEFAULT_SIM_PARAMS.biomesEnabled).toBe(true);
    expect(DEFAULT_SIM_PARAMS.currentStrength).toBeCloseTo(1.0, 5);
    expect(DEFAULT_OPTICS_PARAMS.focalDepth).toBe(0.9);
    expect(DEFAULT_OPTICS_PARAMS.showBonds).toBe(true);
    expect(PRESETS.map((p) => p.id)).toEqual([
      'ecosystem',
      'predator-prey',
      'coral-reef',
      'symbiosis',
      'micro-swarm',
    ]);
    for (const preset of PRESETS) {
      expect(preset.numTypes).toBeGreaterThanOrEqual(MIN_TYPES);
      expect(preset.numTypes).toBeLessThanOrEqual(MAX_TYPES);
      expect(preset.matrix).toHaveLength(preset.numTypes);
      for (const row of preset.matrix) {
        expect(row).toHaveLength(preset.numTypes);
        for (const v of row) {
          expect(v).toBeGreaterThanOrEqual(-1);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('ParticleEngine: 3D Force Law, Damping & Timestep', () => {
  it('applies core repulsion for 0 < d < beta, peak attraction/repulsion for beta <= d < 1, and zero for d >= 1', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis');
    engine.updateParams({
      rMax: 100,
      beta: 0.3,
      forceStrength: 500,
      viscosity: 0.5,
      boundaryMode: 'wall',
      bioEnabled: false,
    });
    engine.setTotalParticles(2);

    const { depth: D } = engine.getWorldSize();
    const midZ = D * 0.5;
    const buffers = engine.getBuffers();
    buffers.type[0] = 0;
    buffers.type[1] = 1;

    // Strong positive attraction M[0][1] = 1, M[1][0] = -0.5 (asymmetric)
    engine.setMatrixValue(0, 1, 1.0);
    engine.setMatrixValue(1, 0, -0.5);

    const placePair = (dist: number) => {
      buffers.posX[0] = 500;
      buffers.posY[0] = 500;
      buffers.posZ[0] = midZ;
      buffers.posX[1] = 500 + dist;
      buffers.posY[1] = 500;
      buffers.posZ[1] = midZ;
      buffers.velX[0] = buffers.velY[0] = buffers.velZ[0] = 0;
      buffers.velX[1] = buffers.velY[1] = buffers.velZ[1] = 0;
    };

    const dt = 0.01;

    // 1. Core repulsion at d = 0.15 < beta (0.3): pushes apart even though M[0][1] = +1
    placePair(15);
    engine.step(dt);
    // f = 0.15/0.30 - 1 = -0.5 => particle 0 accelerates in -X, particle 1 in +X
    expect(buffers.velX[0]).toBeCloseTo(-2.5, 4);
    expect(buffers.velX[1]).toBeCloseTo(2.5, 4);

    // 2. Boundary d = beta (0.30) => f = 0
    placePair(30);
    engine.step(dt);
    expect(buffers.velX[0]).toBeCloseTo(0, 5);
    expect(buffers.velX[1]).toBeCloseTo(0, 5);

    // 3. Peak species interaction at d = (1 + beta)/2 = 0.65 => f_0 = +1, f_1 = -0.5
    placePair(65);
    engine.step(dt);
    expect(buffers.velX[0]).toBeCloseTo(5.0, 4); // +500 * 1.0 * 0.01
    expect(buffers.velX[1]).toBeCloseTo(2.5, 4); // +500 * (-0.5) * (-1) * 0.01 = +2.5 (fleeing in +X)

    // 4. Beyond R_max (d >= 1) => zero force
    placePair(100);
    engine.step(dt);
    expect(buffers.velX[0]).toBe(0);
    expect(buffers.velX[1]).toBe(0);
  });

  it('prevents NaN and separates overlapping particles at distance 0', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.setTotalParticles(2);
    const { depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();
    buffers.posX[0] = buffers.posX[1] = 400;
    buffers.posY[0] = buffers.posY[1] = 400;
    buffers.posZ[0] = buffers.posZ[1] = D * 0.5;
    buffers.velX[0] = buffers.velY[0] = buffers.velZ[0] = 0;
    buffers.velX[1] = buffers.velY[1] = buffers.velZ[1] = 0;

    engine.step(0.016);

    for (let i = 0; i < 2; i++) {
      expect(Number.isFinite(buffers.posX[i])).toBe(true);
      expect(Number.isFinite(buffers.posY[i])).toBe(true);
      expect(Number.isFinite(buffers.posZ[i])).toBe(true);
      expect(Number.isFinite(buffers.velX[i])).toBe(true);
    }
    const dx = buffers.posX[1] - buffers.posX[0];
    const dy = buffers.posY[1] - buffers.posY[0];
    const dz = buffers.posZ[1] - buffers.posZ[0];
    expect(dx * dx + dy * dy + dz * dz).toBeGreaterThan(0);
  });

  it('applies exponential viscous damping and clamps dt <= 0.033', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.updateParams({
      forceStrength: 0,
      viscosity: 0.55,
      biomesEnabled: false,
      bioEnabled: false,
      obstaclesEnabled: false,
    });
    engine.setTotalParticles(1);
    const { depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();
    buffers.posX[0] = 500;
    buffers.posY[0] = 500;
    buffers.posZ[0] = D * 0.5;
    buffers.velX[0] = 100;
    buffers.velY[0] = -50;
    buffers.velZ[0] = 0;

    const tHalf = 0.015 + Math.pow(1 - 0.55, 2) * 0.38;
    const expectedMu = Math.pow(0.5, 0.033 / tHalf);

    // Passing huge dt = 1.0 must clamp to 0.033
    engine.step(1.0);
    expect(buffers.velX[0]).toBeCloseTo(100 * expectedMu, 4);
    expect(buffers.velY[0]).toBeCloseTo(-50 * expectedMu, 4);

    // Paused engine must not advance
    const prevX = buffers.posX[0];
    engine.updateParams({ paused: true });
    engine.step(0.016);
    expect(buffers.posX[0]).toBe(prevX);
  });
});

describe('ParticleEngine: Boundaries & Spatial Grid Parity', () => {
  it('handles toroidal X/Y wrap across seams even when W is non-multiple of R_max', () => {
    const defaultEngine = new ParticleEngine();
    expect(defaultEngine.getWorldSize().width).toBe(WORLD_WIDTH);
    expect(defaultEngine.getWorldSize().height).toBe(WORLD_HEIGHT);
    expect(WORLD_WIDTH).toBe(13500);
    expect(WORLD_HEIGHT).toBe(9000);

    // 1777.777... x 1000, rMax = 90 => W / rMax = 19.753 (non-integer)
    const engine = new ParticleEngine(1777.7777777777776, 1000);
    engine.loadPreset('symbiosis');
    expect(engine.getWorldSize().height).toBe(1000);
    engine.updateParams({
      rMax: 90,
      beta: 0.3,
      forceStrength: 420,
      boundaryMode: 'wrap',
      bioEnabled: false,
    });
    engine.setTotalParticles(2);
    const { width: W, height: H, depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();
    buffers.type[0] = 0;
    buffers.type[1] = 0;
    engine.setMatrixValue(0, 0, 1.0);

    // Place across X wrap seam at wrapped distance 50 (in attraction range [27, 90))
    buffers.posX[0] = 10;
    buffers.posY[0] = 10;
    buffers.posZ[0] = D * 0.5;
    buffers.posX[1] = W - 40;
    buffers.posY[1] = H - 20;
    buffers.posZ[1] = D * 0.5;
    buffers.velX[0] = buffers.velY[0] = buffers.velZ[0] = 0;
    buffers.velX[1] = buffers.velY[1] = buffers.velZ[1] = 0;

    engine.step(0.016);
    // Particle 0 should be pulled toward particle 1 across the X=0/W and Y=0/H wrap seams (-X, -Y),
    // wrapping its position into [W-..., W) or [H-..., H) if crossed, with negative velX and velY.
    expect(buffers.velX[0]).toBeLessThan(0);
    expect(buffers.velY[0]).toBeLessThan(0);
    expect(buffers.velX[1]).toBeGreaterThan(0);
    expect(buffers.velY[1]).toBeGreaterThan(0);
  });

  it('strictly contains Z within [0, D] without Z-teleportation under wrap mode', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.updateParams({ boundaryMode: 'wrap', forceStrength: 420 });
    engine.setTotalParticles(2);
    const { depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();

    // 1. Extreme outward velocity clamps at Z limits and reflects inward instead of wrapping
    buffers.posX[0] = 300;
    buffers.posY[0] = 300;
    buffers.posZ[0] = 1;
    buffers.velX[0] = 0;
    buffers.velY[0] = 0;
    buffers.velZ[0] = -20000;

    buffers.posX[1] = 600;
    buffers.posY[1] = 600;
    buffers.posZ[1] = D - 1;
    buffers.velX[1] = 0;
    buffers.velY[1] = 0;
    buffers.velZ[1] = 20000;

    engine.step(0.016);
    expect(buffers.posZ[0]).toBe(0);
    expect(buffers.velZ[0]).toBeGreaterThan(0);
    expect(buffers.posZ[1]).toBe(D);
    expect(buffers.velZ[1]).toBeLessThan(0);

    // 2. Strong realistic outward velocity stays strictly bounded near respective walls over 5 steps
    buffers.posZ[0] = 1;
    buffers.velZ[0] = -800;
    buffers.posZ[1] = D - 1;
    buffers.velZ[1] = 800;

    for (let s = 0; s < 5; s++) {
      engine.step(0.016);
      expect(buffers.posZ[0]).toBeGreaterThanOrEqual(0);
      expect(buffers.posZ[0]).toBeLessThan(D * 0.25);
      expect(buffers.posZ[1]).toBeLessThanOrEqual(D);
      expect(buffers.posZ[1]).toBeGreaterThan(D * 0.75);
    }
  });

  it('rescales posZ proportionally when rMax or depthRatio changes', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis');
    engine.updateParams({ rMax: 90, bioEnabled: false });
    engine.setTotalParticles(10);
    const { depth: oldD } = engine.getWorldSize();
    const buffers = engine.getBuffers();
    buffers.posZ[0] = oldD * 0.4;

    engine.updateParams({ rMax: 180 });
    const { depth: newD } = engine.getWorldSize();
    expect(newD).toBeCloseTo(oldD * 2, 5);
    expect(buffers.posZ[0]).toBeCloseTo(newD * 0.4, 4);
  });

  it('matches brute-force O(N^2) accelerations within 1e-4 in both wrap and wall modes', () => {
    for (const mode of ['wrap', 'wall'] as const) {
      const engine = new ParticleEngine(1280, 720);
      engine.loadPreset('symbiosis');
      engine.updateParams({ boundaryMode: mode, rMax: 90, bioEnabled: false });
      engine.setTotalParticles(250);
      engine.resetPositions();

      const dt = 0.016;
      const brute = computeBruteForceVelocities(engine, dt);
      engine.step(dt);

      const buffers = engine.getBuffers();
      let maxErr = 0;
      for (let i = 0; i < 250; i++) {
        maxErr = Math.max(
          maxErr,
          Math.abs(buffers.velX[i] - brute.vx[i]),
          Math.abs(buffers.velY[i] - brute.vy[i]),
          Math.abs(buffers.velZ[i] - brute.vz[i])
        );
      }
      expect(maxErr).toBeLessThan(1e-4);
    }
  });
});

describe('ParticleEngine: Species Compaction, Scaling & Matrix Edits', () => {
  it('supports adding species up to 8 and removing species down to 1 with clean compaction', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis'); // 5 species
    engine.setTotalParticles(200);

    // Add 3 more species up to MAX_TYPES = 8
    for (let k = 0; k < 3; k++) {
      engine.addSpecies(40);
    }
    expect(engine.getParams().numTypes).toBe(MAX_TYPES);
    expect(engine.getActiveCount()).toBe(320);

    // Adding past 8 is a no-op
    engine.addSpecies(40);
    expect(engine.getParams().numTypes).toBe(MAX_TYPES);

    // Record speciesSlots[0] and speciesSlots[2] before removing type 1
    const slotsBefore = Array.from(engine.getSpeciesSlots().slice(0, 8));
    engine.setMatrixValue(2, 3, 0.77);

    // Remove middle species (index 1)
    engine.removeSpecies(1);
    expect(engine.getParams().numTypes).toBe(7);

    const snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snap.speciesSlots).toEqual([
      slotsBefore[0],
      slotsBefore[2],
      slotsBefore[3],
      slotsBefore[4],
      slotsBefore[5],
      slotsBefore[6],
      slotsBefore[7],
    ]);
    // Former cell (2, 3) shifted to (1, 2)
    expect(snap.matrix[1][2]).toBeCloseTo(0.77, 5);

    // Remove type 0 and verify all active type indices stay in [0, numTypes - 1]
    engine.removeSpecies(0);
    expect(engine.getParams().numTypes).toBe(6);
    const buffers = engine.getBuffers();
    const active = engine.getActiveCount();
    for (let i = 0; i < active; i++) {
      expect(buffers.type[i]).toBeGreaterThanOrEqual(0);
      expect(buffers.type[i]).toBeLessThan(6);
    }

    // Remove down to MIN_TYPES = 1
    while (engine.getParams().numTypes > MIN_TYPES) {
      engine.removeSpecies(0);
    }
    expect(engine.getParams().numTypes).toBe(1);
    engine.removeSpecies(0); // no-op at MIN_TYPES
    expect(engine.getParams().numTypes).toBe(1);
    expect(engine.getActiveCount()).toBeGreaterThan(0);
  });

  it('scales totalParticles proportionally without wiping out newly added species', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis'); // 5 species
    engine.setTotalParticles(500); // 100 each
    engine.addSpecies(100); // 6th species at tail with 100 particles => 600 total

    // Scale down to 300 -> each of the 6 species should scale proportionally to 50
    engine.setTotalParticles(300);
    const snapDown = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(engine.getActiveCount()).toBe(300);
    expect(snapDown.typeCounts).toEqual([50, 50, 50, 50, 50, 50]);

    // Scale up to 600 -> each species scales back to 100
    engine.setTotalParticles(600);
    const snapUp = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(engine.getActiveCount()).toBe(600);
    expect(snapUp.typeCounts).toEqual([100, 100, 100, 100, 100, 100]);
  });

  it('applies matrix edits immediately and supports symmetrize/zero/randomize/loadPreset', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis');
    expect(engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60).activePresetId).toBe('symbiosis');

    engine.setMatrixValue(0, 1, 0.92);
    const snap1 = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snap1.activePresetId).toBeNull();
    expect(snap1.matrix[0][1]).toBeCloseTo(0.92, 5);

    engine.setMatrixValue(1, 0, -0.12);
    engine.symmetrizeMatrix();
    const snapSym = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snapSym.matrix[0][1]).toBeCloseTo(0.4, 5);
    expect(snapSym.matrix[1][0]).toBeCloseTo(0.4, 5);

    engine.zeroMatrix();
    const snapZero = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    for (const row of snapZero.matrix) {
      for (const val of row) expect(val).toBe(0);
    }

    engine.randomizeMatrix();
    const snapRand = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snapRand.activePresetId).toBeNull();
  });

  it('enforces MAX_PARTICLES cap gracefully when adding species at capacity', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis'); // 5 species
    engine.setTotalParticles(MAX_PARTICLES);
    expect(engine.getActiveCount()).toBe(MAX_PARTICLES);

    engine.addSpecies(100);
    expect(engine.getParams().numTypes).toBe(6);
    expect(engine.getActiveCount()).toBe(MAX_PARTICLES);
  });

  it('resets physics params back to active preset defaults without disturbing live organisms', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    const orgsBefore = engine.getOrganismCount();
    const countBefore = engine.getActiveCount();

    engine.updateParams({
      forceStrength: 2100,
      rMax: 60,
      beta: 0.42,
      viscosity: 0.88,
      depthRatio: 3.4,
      boundaryMode: 'wrap',
      simSpeed: 4.0,
    });

    engine.resetPhysicsParams();
    const p = engine.getParams();
    expect(p.forceStrength).toBe(900);
    expect(p.rMax).toBe(140);
    expect(p.beta).toBeCloseTo(0.24, 5);
    expect(p.viscosity).toBeCloseTo(0.38, 5);
    expect(p.depthRatio).toBeCloseTo(1.8, 5);
    expect(p.boundaryMode).toBe('wall');
    expect(p.simSpeed).toBeCloseTo(1.0, 5);
    expect(engine.getOrganismCount()).toBe(orgsBefore);
    expect(engine.getActiveCount()).toBe(countBefore);
  });
});

describe('ParticleEngine: Performance Benchmark', () => {
  it('runs 120 steps at 2,200 particles well within the 16.6ms 60 FPS budget', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.setTotalParticles(2200);
    expect(engine.getActiveCount()).toBe(2200);

    // Warmup JIT
    for (let i = 0; i < 10; i++) {
      engine.step(1 / 60);
    }

    const start = performance.now();
    for (let i = 0; i < 120; i++) {
      engine.step(1 / 60);
    }
    const elapsedMs = performance.now() - start;
    const meanMs = elapsedMs / 120;

    // Target < 6ms/step in V8; assert safely below 15ms even under CI/sandbox load
    expect(meanMs).toBeLessThan(15);
  });
});
