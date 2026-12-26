import { describe, expect, it } from 'vitest';
import { ParticleEngine } from '../engine';
import {
  autoBraceGenome,
  classifyGenomePhenotype,
  computeGenomeElongation,
  computeGenomeMetabolism,
  crossoverGenomes,
  mutateGenome,
  STARTER_GENOMES,
  validateGenome,
} from '../genome';
import {
  getRoleNutritionYield,
  isRoleFunctionalForRace,
} from '../races';
import { evaluateTerrainSdfNorm, TERRAIN_SEG_COUNT, TerrainField } from '../terrain';
import {
  MAX_TYPES,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_FUNGI,
  RACE_PLANT,
  ROLE_ARMOR,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_HYPHA,
  ROLE_LINK,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_NUTRIENT,
  ROLE_SENSOR,
  ROLE_TOXIN,
  type OrganismGenome,
} from '../types';

function computeBruteForceStep(
  engine: ParticleEngine,
  dt: number
): { vx: Float32Array; vy: Float32Array; vz: Float32Array } {
  const params = engine.getParams();
  const n = engine.getActiveCount();
  const { width: W, height: H, depth: D } = engine.getWorldSize();
  const b = engine.getBuffers();
  const matrix = engine.getMatrixFlat();

  const beta = Math.min(0.45, Math.max(0.15, params.beta));
  const rMax = params.rMax;
  const halfW = W * 0.5;
  const halfH = H * 0.5;
  const isWrap = params.boundaryMode === 'wrap';

  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const vz = new Float32Array(n);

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
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      let dx = b.posX[j] - b.posX[i];
      let dy = b.posY[j] - b.posY[i];
      const dz = b.posZ[j] - b.posZ[i];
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
      const f =
        d < beta
          ? d / beta - 1
          : matrix[b.type[i] * MAX_TYPES + b.type[j]] *
            (1 - Math.abs(2 * d - 1 - beta) / (1 - beta));
      const k = (params.forceStrength * f) / r;
      ax += k * dx;
      ay += k * dy;
      az += k * dz;
    }

    if (b.posZ[i] < mz) az += kz * ((mz - b.posZ[i]) / mz);
    else if (b.posZ[i] > D - mz) az -= kz * ((b.posZ[i] - (D - mz)) / mz);

    if (!isWrap) {
      if (b.posX[i] < mxy) ax += kxy * ((mxy - b.posX[i]) / mxy);
      else if (b.posX[i] > W - mxy) ax -= kxy * ((b.posX[i] - (W - mxy)) / mxy);
      if (b.posY[i] < mxy) ay += kxy * ((mxy - b.posY[i]) / mxy);
      else if (b.posY[i] > H - mxy) ay -= kxy * ((b.posY[i] - (H - mxy)) / mxy);
    }

    vx[i] = b.velX[i] * mu + ax * dt;
    vy[i] = b.velY[i] * mu + ay * dt;
    vz[i] = b.velZ[i] * mu + az * dt;
  }

  return { vx, vy, vz };
}

describe('Version 3: Races, Mutable Genomes, Cell Designer & Optimizations', () => {
  it('half-pair symmetric spatial hash matches brute-force O(N^2) within 1e-4 in wrap and wall modes', () => {
    for (const mode of ['wrap', 'wall'] as const) {
      const engine = new ParticleEngine(1800, 1200);
      engine.loadPreset('symbiosis');
      engine.updateParams({
        boundaryMode: mode,
        rMax: 110,
        bioEnabled: false,
        biomesEnabled: false,
      });
      engine.setTotalParticles(320);
      engine.resetPositions();

      const dt = 0.016;
      const expected = computeBruteForceStep(engine, dt);
      engine.step(dt);

      const b = engine.getBuffers();
      let maxErr = 0;
      for (let i = 0; i < 320; i++) {
        maxErr = Math.max(
          maxErr,
          Math.abs(b.velX[i] - expected.vx[i]),
          Math.abs(b.velY[i] - expected.vy[i]),
          Math.abs(b.velZ[i] - expected.vz[i])
        );
      }
      expect(maxErr).toBeLessThan(1e-4);
    }
  });

  it('enforces race-exclusive role functionality and foreign-role bonus nutrition', () => {
    expect(isRoleFunctionalForRace(ROLE_CHLOROPLAST, RACE_PLANT)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_CHLOROPLAST, RACE_BACTERIA)).toBe(false);
    expect(isRoleFunctionalForRace(ROLE_CHEMOSYNTH, RACE_ARCHAEA)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_CHEMOSYNTH, RACE_PLANT)).toBe(false);
    expect(isRoleFunctionalForRace(ROLE_HYPHA, RACE_FUNGI)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_HYPHA, RACE_ARCHAEA)).toBe(false);
    expect(isRoleFunctionalForRace(ROLE_TOXIN, RACE_BACTERIA)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_TOXIN, RACE_FUNGI)).toBe(false);

    // Foreign Chloroplast eaten by Bacteria gives 1.45x nutrition
    expect(getRoleNutritionYield(ROLE_CHLOROPLAST, RACE_BACTERIA, RACE_PLANT)).toBeCloseTo(1.45, 5);
    expect(getRoleNutritionYield(ROLE_CHLOROPLAST, RACE_PLANT, RACE_PLANT)).toBeCloseTo(1.0, 5);
    expect(getRoleNutritionYield(ROLE_HYPHA, RACE_BACTERIA, RACE_FUNGI)).toBeCloseTo(1.35, 5);
  });

  it('generates more Chemosynth energy in Thermal Vents than in Sunlit Shallows', () => {
    const ventEngine = new ParticleEngine(6000, 4000);
    const shallowsEngine = new ParticleEngine(6000, 4000);
    for (const eng of [ventEngine, shallowsEngine]) {
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: true, currentStrength: 0 });
    }

    const archon = STARTER_GENOMES.find((g) => g.race === RACE_ARCHAEA)!;
    // Vent seed near (0.28, 0.24), Shallows seed near (0.22, 0.76)
    const idV = ventEngine.spawnGenome(archon, 0.28 * 6000, 0.24 * 4000, 120);
    const idS = shallowsEngine.spawnGenome(archon, 0.22 * 6000, 0.76 * 4000, 120);
    expect(idV).toBeGreaterThan(0);
    expect(idS).toBeGreaterThan(0);

    const setE = (eng: ParticleEngine, id: number, v: number) => {
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = v;
      }
    };
    const avgE = (eng: ParticleEngine, id: number) => {
      const b = eng.getBuffers();
      let sum = 0;
      let cnt = 0;
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id && (b.role[i] === ROLE_CHEMOSYNTH || b.role[i] === ROLE_CORE)) {
          sum += b.energy[i];
          cnt++;
        }
      }
      return sum / Math.max(1, cnt);
    };

    setE(ventEngine, idV, 0.8);
    setE(shallowsEngine, idS, 0.8);
    for (let s = 0; s < 30; s++) {
      ventEngine.step(0.02);
      shallowsEngine.step(0.02);
    }
    expect(avgE(ventEngine, idV)).toBeGreaterThan(avgE(shallowsEngine, idS));
  });

  it('allows Fungi Hyphae to absorb distant nutrients (r ~ 45) beyond Mouth range', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();
    engine.updateParams({ biomesEnabled: false, currentStrength: 0 });

    const fungiGenome = STARTER_GENOMES.find((g) => g.race === RACE_FUNGI)!;
    const orgId = engine.spawnGenome(fungiGenome, 3000, 2000, 120);
    const b = engine.getBuffers();
    let hyphaIdx = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (b.organismId[i] === orgId && b.role[i] === ROLE_HYPHA) {
        hyphaIdx = i;
        break;
      }
    }
    expect(hyphaIdx).toBeGreaterThanOrEqual(0);
    const initialE = b.energy[hyphaIdx];

    engine.spawnOrganism('nutrient-cloud', b.posX[hyphaIdx] + 45, b.posY[hyphaIdx], b.posZ[hyphaIdx], 1);
    const nutIdx = engine.getActiveCount() - 1;
    b.posX[nutIdx] = b.posX[hyphaIdx] + 45;
    b.posY[nutIdx] = b.posY[hyphaIdx];
    b.posZ[nutIdx] = b.posZ[hyphaIdx];
    b.role[nutIdx] = ROLE_NUTRIENT;
    b.organismId[nutIdx] = 0;

    const before = engine.getActiveCount();
    engine.step(0.016);
    expect(engine.getActiveCount()).toBeLessThan(before);

    let afterE = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (b.organismId[i] === orgId && b.role[i] === ROLE_HYPHA) {
        afterE = Math.max(afterE, b.energy[i]);
      }
    }
    expect(afterE).toBeGreaterThan(initialE + 0.35);
  });

  it('mutates genomes across 10 consecutive generations while preserving invariants', () => {
    let seed = 42;
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let g = STARTER_GENOMES[3]; // Grazer Swimmer
    const startGen = g.generation;
    for (let gen = 0; gen < 10; gen++) {
      g = mutateGenome(g, 0.9, rng);
      expect(g.nodes.length).toBeGreaterThanOrEqual(5);
      expect(g.nodes.length).toBeLessThanOrEqual(22);
      expect(g.nodes.some((n) => n.role === ROLE_CORE)).toBe(true);
      expect(validateGenome(g).valid).toBe(true);
      expect(g.traits.metabolismMul).toBeGreaterThanOrEqual(0.5);
      expect(g.traits.metabolismMul).toBeLessThanOrEqual(2.2);
    }
    expect(g.generation).toBe(startGen + 10);
  });

  it('validates, auto-braces, saves, deletes custom genomes, edits race diplomacy, and toggles modes', () => {
    const draft: OrganismGenome = {
      id: 'custom-test',
      name: 'Test Jelly',
      race: RACE_BACTERIA,
      lineageId: 99,
      generation: 1,
      mutationCount: 0,
      nodes: [
        { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
        { dx: 24, dy: 0, dz: 0, role: ROLE_MOUTH },
        { dx: -24, dy: 16, dz: 0, role: ROLE_MEMBRANE },
        { dx: -24, dy: -16, dz: 0, role: ROLE_MEMBRANE },
        { dx: 0, dy: 24, dz: 0, role: ROLE_TOXIN },
      ],
      edges: [],
      traits: {
        thrustMul: 1.0,
        waveFreqMul: 1.0,
        budThreshold: 1.35,
        metabolismMul: 1.0,
        sensorRangeMul: 1.0,
        stiffnessBase: 430,
      },
    };

    expect(validateGenome(draft).valid).toBe(false);
    const braced = autoBraceGenome(draft);
    expect(validateGenome(braced).valid).toBe(true);
    expect(braced.edges.length).toBeGreaterThanOrEqual(4);

    const engine = new ParticleEngine(6000, 4000);
    engine.saveCustomGenome(braced);
    expect(engine.getCustomGenomes()).toHaveLength(1);
    const orgId = engine.spawnGenome(braced, 3000, 2000, 120);
    expect(orgId).toBeGreaterThan(0);

    const info = engine.getInspectedOrganism(orgId);
    expect(info?.name).toBe('Test Jelly');
    expect(info?.race).toBe(RACE_BACTERIA);
    expect(info?.genome.id).toBe('custom-test');

    engine.setRaceDiplomacy(RACE_BACTERIA, RACE_PLANT, 0.88);
    expect(engine.getRaceMatrix()[RACE_BACTERIA][RACE_PLANT]).toBeCloseTo(0.88, 5);

    engine.deleteCustomGenome('custom-test');
    expect(engine.getCustomGenomes()).toHaveLength(0);

    engine.setMode('physics');
    expect(engine.getParams().bioEnabled).toBe(false);
    expect(engine.getBonds().activeCount).toBe(0);

    engine.setMode('ecosystem');
    expect(engine.getParams().bioEnabled).toBe(true);
    expect(engine.getBonds().activeCount).toBeGreaterThan(100);
  });

  it('steps 6,000 particles smoothly under the high-population optimization budget', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.setTotalParticles(6000);
    expect(engine.getActiveCount()).toBe(6000);

    for (let i = 0; i < 5; i++) engine.step(0.016);

    const start = performance.now();
    const steps = 40;
    for (let i = 0; i < steps; i++) engine.step(0.016);
    const meanMs = (performance.now() - start) / steps;

    // Report timing in test stdout for visibility
    console.log(`[bench] 6,000 particles mean step: ${meanMs.toFixed(2)} ms`);
    expect(meanMs).toBeLessThan(25);
  });

  it('launches newly budded daughter organisms cleanly away from the parent without instant absorption', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();
    engine.updateParams({ biomesEnabled: false, currentStrength: 0, simSpeed: 1.0 });

    const predGenome = STARTER_GENOMES.find((g) => g.id === 'apex-hunter')!;
    const parentId = engine.spawnGenome(predGenome, 3000, 2000, 120);
    expect(parentId).toBeGreaterThan(0);

    const b = engine.getBuffers();
    const boostParent = () => {
      for (let i = 0; i < engine.getActiveCount(); i++) {
        if (b.organismId[i] === parentId) b.energy[i] = 1.98;
      }
    };
    boostParent();

    let childId = 0;
    for (let s = 0; s < 480; s++) {
      if (s % 15 === 0) boostParent();
      engine.step(0.033);
      if (engine.getOrganismCount() >= 2) {
        for (let i = 0; i < engine.getActiveCount(); i++) {
          const oid = b.organismId[i];
          if (oid > 0 && oid !== parentId) {
            childId = oid;
            break;
          }
        }
        if (childId > 0) break;
      }
    }
    expect(childId).toBeGreaterThan(0);

    const parentAtBirth = engine.getInspectedOrganism(parentId)!;
    const childAtBirth = engine.getInspectedOrganism(childId)!;
    expect(parentAtBirth).not.toBeNull();
    expect(childAtBirth).not.toBeNull();
    const birthDist = Math.hypot(
      childAtBirth.centerX - parentAtBirth.centerX,
      childAtBirth.centerY - parentAtBirth.centerY
    );
    expect(birthDist).toBeGreaterThan(95);

    const childEnergyAtBirth = childAtBirth.avgEnergy;
    for (let f = 0; f < 20; f++) {
      engine.step(0.016);
    }

    const parentAfter = engine.getInspectedOrganism(parentId)!;
    const childAfter = engine.getInspectedOrganism(childId)!;
    expect(childAfter).not.toBeNull();
    const afterDist = Math.hypot(
      childAfter.centerX - parentAfter.centerX,
      childAfter.centerY - parentAfter.centerY
    );
    expect(afterDist).toBeGreaterThan(birthDist + 10);
    // Child should not have been drained/absorbed by its parent right after birth
    expect(childAfter.avgEnergy).toBeGreaterThan(childEnergyAtBirth * 0.85);
  });

  it('substeps simulation speed cleanly at 4x relative to 1x with valid bonds and finite state', () => {
    const e1 = new ParticleEngine(6000, 4000);
    const e4 = new ParticleEngine(6000, 4000);
    for (const eng of [e1, e4]) {
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, currentStrength: 0 });
    }
    e1.updateParams({ simSpeed: 1.0 });
    e4.updateParams({ simSpeed: 4.0 });

    const swimmer = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    const id1 = e1.spawnGenome(swimmer, 3000, 2000, 120);
    const id4 = e4.spawnGenome(swimmer, 3000, 2000, 120);

    for (let i = 0; i < 15; i++) {
      e1.step(0.016);
      e4.step(0.016);
    }

    const info1 = e1.getInspectedOrganism(id1)!;
    const info4 = e4.getInspectedOrganism(id4)!;
    expect(info1).not.toBeNull();
    expect(info4).not.toBeNull();
    expect(info4.ageSeconds / info1.ageSeconds).toBeGreaterThan(3.5);
    expect(info4.ageSeconds / info1.ageSeconds).toBeLessThan(4.5);

    const bonds4 = e4.getBonds();
    const n4 = e4.getActiveCount();
    const b4 = e4.getBuffers();
    expect(bonds4.activeCount).toBeGreaterThan(10);
    for (let i = 0; i < n4; i++) {
      expect(Number.isFinite(b4.posX[i])).toBe(true);
      expect(Number.isFinite(b4.posY[i])).toBe(true);
      expect(Number.isFinite(b4.posZ[i])).toBe(true);
    }
  });

  it('responds to light exposure, extreme heat, toxicity, and nutrient richness environment controls', () => {
    // 1. Light exposure scales Plant Chloroplast photosynthesis (0 stops it, 2.0 doubles it)
    const makePlant = (lightExposure: number) => {
      const eng = new ParticleEngine(6000, 4000);
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, currentStrength: 0, lightExposure });
      const plant = STARTER_GENOMES.find((g) => g.race === RACE_PLANT)!;
      const id = eng.spawnGenome(plant, 3000, 2000, 120);
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 0.7;
      }
      for (let s = 0; s < 30; s++) eng.step(0.02);
      return eng.getInspectedOrganism(id)!.avgEnergy;
    };

    const eDark = makePlant(0.0);
    const eNorm = makePlant(1.0);
    const eBright = makePlant(2.0);
    expect(eDark).toBeLessThan(0.7);
    expect(eNorm).toBeGreaterThan(eDark);
    expect(eBright).toBeGreaterThan(eNorm);

    // 2. High temperature (62°C) boosts Archaea Chemosynth while draining Bacteria faster than at 25°C
    const runTempRace = (race: number, temperature: number) => {
      const eng = new ParticleEngine(6000, 4000);
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, currentStrength: 0, temperature });
      const g = STARTER_GENOMES.find((x) => x.race === race)!;
      const id = eng.spawnGenome(g, 3000, 2000, 120);
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 0.8;
      }
      for (let s = 0; s < 30; s++) eng.step(0.02);
      return eng.getInspectedOrganism(id)!.avgEnergy;
    };

    const archaea25 = runTempRace(RACE_ARCHAEA, 25);
    const archaea62 = runTempRace(RACE_ARCHAEA, 62);
    const bac25 = runTempRace(RACE_BACTERIA, 25);
    const bac62 = runTempRace(RACE_BACTERIA, 62);
    expect(archaea62).toBeGreaterThan(archaea25);
    expect(bac62).toBeLessThan(bac25);

    // 3. Toxicity (0.8) drains Bacteria faster than resilient Fungi
    const runTox = (race: number) => {
      const eng = new ParticleEngine(6000, 4000);
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, currentStrength: 0, toxicity: 0.8 });
      const g = STARTER_GENOMES.find((x) => x.race === race)!;
      const id = eng.spawnGenome(g, 3000, 2000, 120);
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 1.0;
      }
      for (let s = 0; s < 40; s++) eng.step(0.02);
      return eng.getInspectedOrganism(id)!.avgEnergy;
    };
    expect(runTox(RACE_BACTERIA)).toBeLessThan(runTox(RACE_FUNGI));

    // 4. Nutrient Richness = 0 stops ambient/vent nutrient spawning
    const barren = new ParticleEngine(6000, 4000);
    barren.loadPreset('ecosystem');
    barren.setTotalParticles(1);
    barren.clearBonds();
    barren.updateParams({ biomesEnabled: true, nutrientRichness: 0.0 });
    const countBefore = barren.getActiveCount();
    for (let s = 0; s < 160; s++) barren.step(0.03);
    expect(barren.getActiveCount()).toBe(countBefore);
  });

  it('bakes organic cave & obstacle SDFs and keeps colliding particles outside solid rock', () => {
    const tf = new TerrainField();
    const W = 9600;
    const H = 6400;
    tf.rebuild(W, H);
    const out = new Float32Array(3);

    // Cave 1 wall (NW Sunlit Grotto segment at (0.18, 0.885)) must be solid rock (< 0)
    tf.sampleInto(0.18 * W, 0.885 * H, W, H, out);
    expect(out[0]).toBeLessThan(0);

    // Map center (0.50, 0.50) must be wide open water (> 0)
    tf.sampleInto(0.5 * W, 0.5 * H, W, H, out);
    expect(out[0]).toBeGreaterThan(200);

    // Launch a particle straight toward the cave wall and confirm collision keeps it outside rock
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, bioEnabled: false, forceStrength: 0 });
    const spot = new Float32Array(3);
    tf.findSurfaceAnchorSpot(0.18, 0.80, W, H, spot);
    const b = eng.getBuffers();
    b.posX[0] = spot[0] + Math.cos(spot[2]) * 30;
    b.posY[0] = spot[1] + Math.sin(spot[2]) * 30;
    b.posZ[0] = eng.getWorldSize().depth * 0.5;
    b.velX[0] = -Math.cos(spot[2]) * 600;
    b.velY[0] = -Math.sin(spot[2]) * 600;
    b.velZ[0] = 0;

    for (let s = 0; s < 20; s++) eng.step(0.016);
    tf.sampleInto(b.posX[0], b.posY[0], W, H, out);
    expect(out[0]).toBeGreaterThanOrEqual(0);
  });

  it('anchors Rooted Kelp onto rock surfaces, resisting drift and boosting energy over free-floating kelp', () => {
    const W = 9600;
    const H = 6400;
    const tf = new TerrainField();
    tf.rebuild(W, H);
    const kelp = STARTER_GENOMES.find((g) => g.id === 'rooted-kelp')!;

    const engRock = new ParticleEngine(W, H);
    const engOpen = new ParticleEngine(W, H);
    for (const eng of [engRock, engOpen]) {
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, currentStrength: 0 });
    }

    const spot = new Float32Array(3);
    tf.findSurfaceAnchorSpot(0.42, 0.67, W, H, spot);
    const heading = spot[2];
    const idRock = engRock.spawnGenome(
      kelp,
      spot[0] + Math.cos(heading) * 32,
      spot[1] + Math.sin(heading) * 32,
      120,
      0,
      0,
      0,
      heading
    );
    const idOpen = engOpen.spawnGenome(kelp, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);

    const setE = (eng: ParticleEngine, id: number, v: number) => {
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = v;
      }
    };
    setE(engRock, idRock, 0.7);
    setE(engOpen, idOpen, 0.7);

    for (let s = 0; s < 30; s++) {
      engRock.step(0.02);
      engOpen.step(0.02);
    }

    const infoRock = engRock.getInspectedOrganism(idRock)!;
    const infoOpen = engOpen.getInspectedOrganism(idOpen)!;
    expect(infoRock.anchored).toBe(true);
    expect(infoOpen.anchored).toBe(false);
    expect(infoRock.avgEnergy).toBeGreaterThan(infoOpen.avgEnergy);
  });

  it('carves organic outer basin walls with includeOuterRim=true and leaves edges open when false', () => {
    const aspect = 9600 / 6400;
    // Outer edges & corners are solid rock when includeOuterRim=true
    expect(evaluateTerrainSdfNorm(0.0, 0.5, aspect, true)).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(1.0, 0.5, aspect, true)).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 0.0, aspect, true)).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 1.0, aspect, true)).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(0.02, 0.02, aspect, true)).toBeLessThan(0);
    // Center stays wide open water
    expect(evaluateTerrainSdfNorm(0.5, 0.5, aspect, true)).toBeGreaterThan(0.1);
    // With includeOuterRim=false (wrap mode), open outer edges stay passable
    expect(evaluateTerrainSdfNorm(0.0, 0.5, aspect, false)).toBeGreaterThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 1.0, aspect, false)).toBeGreaterThan(0);
  });

  it('pulls a drifting Kelp spore toward a nearby wall to latch and buds cleanly while anchored', () => {
    const W = 9600;
    const H = 6400;
    const tf = new TerrainField();
    tf.rebuild(W, H, true);
    const kelp = STARTER_GENOMES.find((g) => g.id === 'rooted-kelp')!;

    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, currentStrength: 0 });

    // Spawn drifting Kelp ~75 units off a rock surface (facing away so holdfast is near wall)
    const spot = new Float32Array(3);
    tf.findSurfaceAnchorSpot(0.42, 0.67, W, H, spot);
    const outAng = spot[2];
    const id = eng.spawnGenome(
      kelp,
      spot[0] + Math.cos(outAng) * 105,
      spot[1] + Math.sin(outAng) * 105,
      120,
      0,
      0,
      0,
      outAng
    );
    expect(id).toBeGreaterThan(0);

    for (let s = 0; s < 100; s++) eng.step(0.02);
    expect(eng.getInspectedOrganism(id)?.anchored).toBe(true);

    // Boost energy and confirm anchored Kelp buds cleanly (runner or spore) outside stone
    const b = eng.getBuffers();
    const boost = () => {
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 1.98;
      }
    };
    boost();
    let budded = false;
    for (let s = 0; s < 450; s++) {
      if (s % 15 === 0) boost();
      eng.step(0.033);
      if (eng.getOrganismCount() >= 2) {
        budded = true;
        break;
      }
    }
    expect(budded).toBe(true);
    const out = new Float32Array(3);
    for (let i = 0; i < eng.getActiveCount(); i++) {
      expect(Number.isFinite(b.posX[i])).toBe(true);
      tf.sampleInto(b.posX[i], b.posY[i], W, H, out);
      expect(out[0]).toBeGreaterThanOrEqual(0);
    }
  });

  it('prevents runaway dense-clump budding via contact inhibition and repels fresh kin', () => {
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });

    const producer = STARTER_GENOMES[0];
    const orgId = eng.spawnGenome(producer, W * 0.5, H * 0.5, 120);
    const b = eng.getBuffers();
    // Pack 45 extra dots right around the organism core to simulate an overcrowded 600-pt clump
    eng.spawnOrganism('nutrient-cloud', W * 0.5, H * 0.5, 120, 45);
    const nutStart = eng.getActiveCount() - 45;
    for (let i = nutStart; i < eng.getActiveCount(); i++) {
      b.posX[i] = W * 0.5 + (Math.random() - 0.5) * 40;
      b.posY[i] = H * 0.5 + (Math.random() - 0.5) * 40;
      b.posZ[i] = 120;
      b.role[i] = 2; // Membrane so mouth doesn't eat them
      b.organismId[i] = 9999;
    }
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === orgId) b.energy[i] = 1.98;
    }
    const orgsBefore = eng.getOrganismCount();
    for (let s = 0; s < 400; s++) eng.step(0.033);
    // Contact inhibition blocks budding while crowded (> 34 neighbors)
    expect(eng.getOrganismCount()).toBe(orgsBefore);
  });

  it('steers evolved neural brains directly away from rival Mouth threats and drifts weights in bounds', () => {
    const W = 9600;
    const H = 6400;

    // Mutate genome and verify neural brain weights drift within [-1.5, 1.5]
    let g = STARTER_GENOMES[3];
    for (let k = 0; k < 5; k++) g = mutateGenome(g, 0.9);
    expect(g.brain).toBeDefined();
    expect(g.brain!.foodWeight).toBeGreaterThanOrEqual(-1.5);
    expect(g.brain!.foodWeight).toBeLessThanOrEqual(1.5);
    expect(g.brain!.threatWeight).toBeGreaterThanOrEqual(-1.5);
    expect(g.brain!.threatWeight).toBeLessThanOrEqual(1.5);

    // A grazer with negative threatWeight flees a nearby rival predator's Mouth directly
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });
    const swimmer = STARTER_GENOMES.find((x) => x.id === 'grazer-swimmer')!;
    const predator = STARTER_GENOMES.find((x) => x.id === 'apex-hunter')!;
    const sid = eng.spawnGenome(swimmer, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    eng.spawnGenome(predator, W * 0.5 + 85, H * 0.5, 120, 0, 0, 0, Math.PI);
    eng.step(0.02);
    const info = eng.getInspectedOrganism(sid)!;
    expect(info.aiState).toBe('fleeing');
    expect(info.brain.threatWeight).toBeLessThan(-0.15);
  });

  it('stabilizes ecosystem particle count around carryingCapacity and trims excess when lowered', () => {
    const eng = new ParticleEngine(9600, 6400);
    eng.loadPreset('ecosystem');
    const initialCount = eng.getActiveCount();
    expect(initialCount).toBeGreaterThan(2500);

    // Lower population cap well below the initial spawned count
    eng.updateParams({ carryingCapacity: 1800, simSpeed: 1.0 });
    for (let s = 0; s < 500; s++) {
      eng.step(0.03);
    }
    const reducedCount = eng.getActiveCount();
    expect(reducedCount).toBeLessThan(initialCount);
    expect(reducedCount).toBeLessThanOrEqual(Math.round(1800 * 1.15));

    // Continue running to verify population stays bounded and does not overflood
    for (let s = 0; s < 250; s++) {
      eng.step(0.03);
    }
    expect(eng.getActiveCount()).toBeLessThanOrEqual(Math.round(1800 * 1.15));
  });

  it('decays orphaned particles severed from their living Core back into free Nutrients', () => {
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });

    const kelp = STARTER_GENOMES.find((g) => g.id === 'rooted-kelp')!;
    const kid = eng.spawnGenome(kelp, W * 0.5, H * 0.5, 120);
    expect(kid).toBeGreaterThan(0);

    const b = eng.getBuffers();
    // Kill the Core so all remaining non-Core kelp dots become severed orphans
    let coreIdx = -1;
    let otherCount = 0;
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === kid) {
        if (b.role[i] === ROLE_CORE) coreIdx = i;
        else otherCount++;
      }
    }
    expect(coreIdx).toBeGreaterThanOrEqual(0);
    expect(otherCount).toBeGreaterThan(5);
    b.energy[coreIdx] = 0;

    // Step ~6.5 simulated seconds
    for (let s = 0; s < 220; s++) eng.step(0.03);

    let freeNutrients = 0;
    let remainingOrphans = 0;
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === 0 && b.role[i] === ROLE_NUTRIENT) freeNutrients++;
      if (b.organismId[i] === kid && b.role[i] !== ROLE_CORE) remainingOrphans++;
    }
    expect(remainingOrphans).toBe(0);
    expect(freeNutrients).toBeGreaterThanOrEqual(otherCount);
  });

  it('locks compatible same-race Link dots into energy-sharing colonies and blocks rival-race links', () => {
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });

    const coral = STARTER_GENOMES.find((g) => g.id === 'coral-polyp')!;
    expect(coral).toBeDefined();
    // Place two Plant Coral Polyps facing each other so their Link tips sit within ~46 units
    const c1 = eng.spawnGenome(coral, W * 0.5 - 42, H * 0.5, 120, 0, 0, 0, 0);
    const c2 = eng.spawnGenome(coral, W * 0.5 + 42, H * 0.5, 120, 0, 0, 0, Math.PI);
    const b = eng.getBuffers();
    // Set unequal energies so bond equalization proves energy sharing across the colony bridge
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === c1) b.energy[i] = 1.7;
      else if (b.organismId[i] === c2) b.energy[i] = 0.6;
    }

    for (let s = 0; s < 30; s++) eng.step(0.02);

    const i1 = eng.getInspectedOrganism(c1)!;
    const i2 = eng.getInspectedOrganism(c2)!;
    expect(i1.colonyBonds).toBeGreaterThan(0);
    expect(i2.colonyBonds).toBeGreaterThan(0);
    expect(i2.avgEnergy).toBeGreaterThan(0.70); // shared energy flowed from c1 -> c2

    // Rival-race organism carrying ROLE_LINK must NOT bond to a Plant polyp
    const rivalEng = new ParticleEngine(W, H);
    rivalEng.loadPreset('ecosystem');
    rivalEng.setTotalParticles(1);
    rivalEng.clearBonds();
    rivalEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });
    const rivalCoral: OrganismGenome = {
      ...coral,
      id: 'rival-link',
      name: 'Rival Link',
      race: RACE_BACTERIA,
      lineageId: 55,
      nodes: coral.nodes.map((nd) => ({ ...nd })),
      edges: coral.edges.map((e) => [e[0], e[1], e[2]]),
      traits: { ...coral.traits },
    };
    const p1 = rivalEng.spawnGenome(coral, W * 0.5 - 42, H * 0.5, 120, 0, 0, 0, 0);
    const r1 = rivalEng.spawnGenome(rivalCoral, W * 0.5 + 42, H * 0.5, 120, 0, 0, 0, Math.PI);
    for (let s = 0; s < 25; s++) rivalEng.step(0.02);
    expect(rivalEng.getInspectedOrganism(p1)!.colonyBonds).toBe(0);
    expect(rivalEng.getInspectedOrganism(r1)!.colonyBonds).toBe(0);
  });

  it('derives hunting & wave behavior purely from body organs, geometry, and brain without id stereotypes', () => {
    const fluidHunter: OrganismGenome = {
      id: 'custom-fluid-alpha',
      name: 'Fluid Alpha',
      race: RACE_BACTERIA,
      lineageId: 77,
      generation: 1,
      mutationCount: 0,
      nodes: [
        { dx: 70, dy: 0, dz: 0, role: ROLE_SENSOR },
        { dx: 45, dy: 10, dz: 0, role: ROLE_MOUTH },
        { dx: 45, dy: -10, dz: 0, role: ROLE_MOUTH },
        { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
        { dx: -45, dy: 9, dz: 0, role: ROLE_MUSCLE },
        { dx: -45, dy: -9, dz: 0, role: ROLE_MUSCLE },
        { dx: -75, dy: 0, dz: 0, role: ROLE_MUSCLE },
      ],
      edges: [
        [0, 1, 1], [0, 2, 1], [1, 2, 0.9], [1, 3, 1], [2, 3, 1],
        [3, 4, 1], [3, 5, 1], [4, 5, 0.9], [4, 6, 1], [5, 6, 1],
      ],
      traits: {
        thrustMul: 1.1,
        waveFreqMul: 1.0,
        budThreshold: 1.4,
        metabolismMul: 1.0,
        sensorRangeMul: 1.1,
        stiffnessBase: 430,
      },
      brain: {
        foodWeight: 0.4,
        preyWeight: 1.3,
        threatWeight: 0.2,
        trailWeight: 0.2,
        lightWeight: 0.0,
        wallWeight: 0.0,
      },
    };

    expect(computeGenomeElongation(fluidHunter.nodes)).toBeGreaterThan(2.0);
    expect(classifyGenomePhenotype(fluidHunter)).toBe('predator');

    const calmWorm: OrganismGenome = {
      ...fluidHunter,
      id: 'custom-fluid-beta',
      brain: { ...fluidHunter.brain!, preyWeight: -0.2 },
    };
    expect(classifyGenomePhenotype(calmWorm)).toBe('worm');

    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });
    const hid = eng.spawnGenome(fluidHunter, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    eng.spawnGenome(STARTER_GENOMES[0], W * 0.5 + 115, H * 0.5, 120);
    for (let s = 0; s < 10; s++) eng.step(0.02);
    expect(eng.getInspectedOrganism(hid)!.aiState).toBe('hunting');
  });

  it('cycles Day/Night and Seasons continuously when enabled and stays constant when disabled', () => {
    const eng = new ParticleEngine(9600, 6400);
    eng.loadPreset('ecosystem');
    eng.updateParams({ seasonsEnabled: true, temperature: 25, lightExposure: 1.0, simSpeed: 8.0 });

    const seenSeasons = new Set<string>();
    const seenDays = new Set<string>();
    let minTemp = Infinity;
    let maxTemp = -Infinity;
    let minLight = Infinity;
    let maxLight = -Infinity;

    // Advance across >360 simulated seconds (at 8x speed, 0.03s/call ≈ 0.24s/call -> 1600 calls = 384s)
    // Keep 1 non-nutrient particle so we verify the full 360s climate cycle fast
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.getBuffers().role[0] = ROLE_MEMBRANE;
    eng.updateParams({ nutrientRichness: 0, obstaclesEnabled: false, biomesEnabled: false, currentStrength: 0 });
    for (let i = 0; i < 1600; i++) {
      eng.step(0.03);
      if (i % 25 === 0) {
        const s = eng.getSeasonState();
        seenSeasons.add(s.seasonName);
        seenDays.add(s.timeOfDay);
        if (s.effectiveTemp < minTemp) minTemp = s.effectiveTemp;
        if (s.effectiveTemp > maxTemp) maxTemp = s.effectiveTemp;
        if (s.effectiveLight < minLight) minLight = s.effectiveLight;
        if (s.effectiveLight > maxLight) maxLight = s.effectiveLight;
      }
    }
    expect(seenSeasons.has('Spring')).toBe(true);
    expect(seenSeasons.has('Summer')).toBe(true);
    expect(seenSeasons.has('Autumn')).toBe(true);
    expect(seenSeasons.has('Winter')).toBe(true);
    expect(seenDays.has('Day')).toBe(true);
    expect(seenDays.has('Night')).toBe(true);
    expect(maxTemp).toBeGreaterThan(35);
    expect(minTemp).toBeLessThan(15);
    expect(maxLight).toBeGreaterThan(1.4);
    expect(minLight).toBeLessThan(0.5);

    eng.updateParams({ seasonsEnabled: false, temperature: 27, lightExposure: 1.15 });
    const off = eng.getSeasonState();
    expect(off.effectiveTemp).toBeCloseTo(27, 5);
    expect(off.effectiveLight).toBeCloseTo(1.15, 5);
  });

  it('records live population and lineage history samples over simulated time', () => {
    const eng = new ParticleEngine(9600, 6400);
    eng.loadPreset('ecosystem');
    const h0 = eng.getPopulationHistory();
    expect(h0.plants.length).toBeGreaterThanOrEqual(1);
    expect(h0.lineages[0]).toBeGreaterThan(0);

    // Step ~4.5 simulated seconds -> should record 3+ additional history points
    for (let i = 0; i < 150; i++) eng.step(0.03);
    const h1 = eng.getPopulationHistory();
    expect(h1.plants.length).toBeGreaterThanOrEqual(4);
    expect(h1.archaea.length).toBe(h1.plants.length);
    expect(h1.fungi.length).toBe(h1.plants.length);
    expect(h1.bacteria.length).toBe(h1.plants.length);
    expect(h1.lineages.length).toBe(h1.plants.length);
  });

  it('performs valid sexual gene crossover between neighboring same-race organisms', () => {
    let seed = 1337;
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const grazer = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    const hunter = STARTER_GENOMES.find((g) => g.id === 'apex-hunter')!;
    const hybrid = crossoverGenomes(grazer, hunter, rng);
    expect(validateGenome(hybrid).valid).toBe(true);
    expect(hybrid.generation).toBe(Math.max(grazer.generation, hunter.generation) + 1);
    expect(hybrid.race).toBe(grazer.race);
    expect(hybrid.traits.thrustMul).toBeGreaterThanOrEqual(grazer.traits.thrustMul);
    expect(hybrid.traits.thrustMul).toBeLessThanOrEqual(hunter.traits.thrustMul);

    // Live simulation: two adjacent same-race organisms with high energy trigger sexual crossover on budding
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0 });

    const idA = eng.spawnGenome(grazer, W * 0.5 - 35, H * 0.5, 120, 0, 0, 0, 0);
    const idB = eng.spawnGenome(hunter, W * 0.5 + 35, H * 0.5, 120, 0, 0, 0, Math.PI);
    const b = eng.getBuffers();
    const keepTogetherAndBoost = () => {
      let cxA = 0; let cyA = 0; let nA = 0;
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === idA || b.organismId[i] === idB) {
          b.energy[i] = 1.95;
          if (b.organismId[i] === idA) { cxA += b.posX[i]; cyA += b.posY[i]; nA++; }
        }
      }
      if (nA > 0) {
        cxA /= nA; cyA /= nA;
        for (let i = 0; i < eng.getActiveCount(); i++) {
          if (b.organismId[i] === idB && b.role[i] === ROLE_CORE) {
            b.posX[i] = cxA + 65;
            b.posY[i] = cyA;
            b.posZ[i] = 120;
          }
        }
      }
    };
    keepTogetherAndBoost();

    for (let s = 0; s < 450; s++) {
      if (s % 10 === 0) keepTogetherAndBoost();
      eng.step(0.033);
      if (eng.getPopulationHistory().crossovers >= 1) break;
    }
    expect(eng.getPopulationHistory().crossovers).toBeGreaterThanOrEqual(1);
  });

  it('triggers lethal bite-latch, bite-flash highlights, bond tearing, and carnivore nutrient penalty', () => {
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({
      obstaclesEnabled: false,
      biomesEnabled: false,
      seasonsEnabled: false,
      currentStrength: 0,
      nutrientRichness: 0,
    });

    const hunter = STARTER_GENOMES.find((g) => g.id === 'apex-hunter')!;
    const plant = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
    const hid = eng.spawnGenome(hunter, W * 0.5 - 32, H * 0.5, 120, 0, 0, 0, 0);
    const pid = eng.spawnGenome(plant, W * 0.5 + 32, H * 0.5, 120, 0, 0, 0, Math.PI);
    const b = eng.getBuffers();
    const bondsBefore = eng.getBonds().activeCount;
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === hid) b.energy[i] = 0.85;
      else if (b.organismId[i] === pid) b.energy[i] = 0.52;
    }

    let sawFlash = false;
    let sawBurst = false;
    let sawTeardown = false;
    for (let s = 0; s < 40; s++) {
      eng.step(0.025);
      const fl = eng.getFlashTimers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (fl[i] > 0.05) sawFlash = true;
      }
      if (eng.getBiteBursts().count > 0) sawBurst = true;
      if (eng.getBonds().activeCount < bondsBefore) {
        sawTeardown = true;
      }
      if (sawFlash && sawBurst && sawTeardown) break;
    }
    expect(sawFlash).toBe(true);
    expect(sawBurst).toBe(true);
    expect(sawTeardown).toBe(true);

    // Separate prey and step forward so active bite bursts expire cleanly back to 0
    for (let i = 0; i < eng.getActiveCount(); i++) {
      if (b.organismId[i] === pid) b.posX[i] += 2000;
    }
    for (let s = 0; s < 35; s++) eng.step(0.025);
    expect(eng.getBiteBursts().count).toBe(0);

    // Keep engine.getGrabMask() strictly 0|1 (flash bit lives only in worker/client packets)
    const gm = eng.getGrabMask();
    for (let i = 0; i < eng.getActiveCount(); i++) {
      expect(gm[i] === 0 || gm[i] === 1).toBe(true);
    }

    // Carnivore gains far less energy from loose ambient nutrients than a grazer
    const eatNutrient = (genomeId: string) => {
      const e2 = new ParticleEngine(W, H);
      e2.loadPreset('ecosystem');
      e2.setTotalParticles(1);
      e2.clearBonds();
      e2.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
      const g = STARTER_GENOMES.find((x) => x.id === genomeId)!;
      const oid = e2.spawnGenome(g, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
      const buf = e2.getBuffers();
      let mouthIdx = -1;
      for (let i = 0; i < e2.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) {
          buf.energy[i] = 0.80;
          if (buf.role[i] === 1 && mouthIdx < 0) mouthIdx = i;
        }
      }
      expect(mouthIdx).toBeGreaterThanOrEqual(0);
      // Place free nutrient right next to the Mouth
      buf.posX[0] = buf.posX[mouthIdx] + 6;
      buf.posY[0] = buf.posY[mouthIdx];
      buf.posZ[0] = buf.posZ[mouthIdx];
      buf.role[0] = 5; // ROLE_NUTRIENT
      buf.organismId[0] = 0;
      let beforeSum = 0;
      for (let i = 0; i < e2.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) beforeSum += buf.energy[i];
      }
      e2.step(0.01);
      // Re-scan after step since eating nutrient index 0 compacts the particle buffer
      let afterSum = 0;
      for (let i = 0; i < e2.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) afterSum += buf.energy[i];
      }
      return afterSum - beforeSum;
    };
    const carnGain = eatNutrient('apex-hunter');
    const grazerGain = eatNutrient('grazer-swimmer');
    expect(grazerGain).toBeGreaterThan(carnGain * 2.5);
  });

  it('balances multi-mouth metabolism, race counter-attacks, and lossy same-race cannibalism', () => {
    const baseTraits = {
      thrustMul: 1.0,
      waveFreqMul: 1.0,
      budThreshold: 1.35,
      metabolismMul: 1.0,
      sensorRangeMul: 1.0,
      stiffnessBase: 430,
    };
    const twoMouthNodes = [
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 20, dy: 0, dz: 0, role: ROLE_MOUTH },
      { dx: -20, dy: 0, dz: 0, role: ROLE_MOUTH },
      { dx: 0, dy: 20, dz: 0, role: ROLE_MEMBRANE },
      { dx: 0, dy: -20, dz: 0, role: ROLE_MEMBRANE },
      { dx: 20, dy: 20, dz: 0, role: ROLE_MEMBRANE },
      { dx: -20, dy: 20, dz: 0, role: ROLE_MEMBRANE },
    ];
    const sixMouthNodes = [
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
      { dx: 20, dy: 0, dz: 0, role: ROLE_MOUTH },
      { dx: -20, dy: 0, dz: 0, role: ROLE_MOUTH },
      { dx: 0, dy: 20, dz: 0, role: ROLE_MOUTH },
      { dx: 0, dy: -20, dz: 0, role: ROLE_MOUTH },
      { dx: 20, dy: 20, dz: 0, role: ROLE_MOUTH },
      { dx: -20, dy: 20, dz: 0, role: ROLE_MOUTH },
    ];
    expect(computeGenomeMetabolism(sixMouthNodes, baseTraits)).toBeGreaterThan(
      computeGenomeMetabolism(twoMouthNodes, baseTraits)
    );

    const W = 9600;
    const H = 6400;
    const makeArena = () => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({
        obstaclesEnabled: false,
        biomesEnabled: false,
        seasonsEnabled: false,
        currentStrength: 0,
        nutrientRichness: 0,
      });
      return e;
    };

    const makeBlock = (id: string, race: 0 | 1 | 2 | 3, role: number, lineageId: number): OrganismGenome => ({
      id,
      name: id,
      race,
      lineageId,
      generation: 1,
      mutationCount: 0,
      nodes: [
        { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },
        { dx: 18, dy: 0, dz: 0, role },
        { dx: -18, dy: 0, dz: 0, role },
        { dx: 0, dy: 18, dz: 0, role },
        { dx: 0, dy: -18, dz: 0, role },
      ],
      edges: [
        [0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 3, 1], [2, 4, 1],
      ],
      traits: { ...baseTraits },
      brain: {
        foodWeight: 0,
        preyWeight: role === ROLE_MOUTH ? 1.2 : 0,
        threatWeight: 0,
        trailWeight: 0,
        lightWeight: 0,
        wallWeight: 0,
      },
    });

    // 1. Spiny Armor damages biting Mouth & emits armor spark burst (kind = 3)
    const armorEng = makeArena();
    const attackerA = armorEng.spawnGenome(makeBlock('att-a', RACE_BACTERIA, ROLE_MOUTH, 101), W * 0.5 - 12, H * 0.5, 120, 0, 0, 0, 0);
    const defArmorId = armorEng.spawnGenome(makeBlock('def-arm', RACE_PLANT, ROLE_ARMOR, 102), W * 0.5 + 12, H * 0.5, 120, 0, 0, 0, 0);
    const ab = armorEng.getBuffers();
    let attMouthEnergyBefore = 0;
    for (let i = 0; i < armorEng.getActiveCount(); i++) {
      if (ab.organismId[i] === attackerA) {
        ab.energy[i] = 1.0;
        if (ab.role[i] === ROLE_MOUTH) attMouthEnergyBefore += ab.energy[i];
      } else if (ab.organismId[i] === defArmorId && ab.role[i] === ROLE_CORE) {
        ab.energy[i] = 0; // isolate Armor thorn recoil from simultaneous Core biting
      }
    }
    armorEng.step(0.025);
    let attMouthEnergyAfter = 0;
    for (let i = 0; i < armorEng.getActiveCount(); i++) {
      if (ab.organismId[i] === attackerA && ab.role[i] === ROLE_MOUTH) {
        attMouthEnergyAfter += ab.energy[i];
      }
    }
    expect(attMouthEnergyAfter).toBeLessThan(attMouthEnergyBefore - 0.005);
    const bursts = armorEng.getBiteBursts();
    let sawArmorSpark = false;
    for (let k = 0; k < bursts.count; k++) {
      if (bursts.data[k * 6 + 5] === 3.0) sawArmorSpark = true;
    }
    expect(sawArmorSpark).toBe(true);

    // 2. Archaea Chemosynth scalds biting Bacteria Mouth (attacker gains less than against undefended Membrane)
    const runBiteVs = (defRace: 0 | 1 | 2 | 3, defRole: number) => {
      const e = makeArena();
      const att = e.spawnGenome(makeBlock('att-b', RACE_BACTERIA, ROLE_MOUTH, 201), W * 0.5 - 12, H * 0.5, 120, 0, 0, 0, 0);
      const def = e.spawnGenome(makeBlock('def-b', defRace, defRole, 202), W * 0.5 + 12, H * 0.5, 120, 0, 0, 0, 0);
      const buf = e.getBuffers();
      let before = 0;
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === att) {
          buf.energy[i] = 1.0;
          before += 1.0;
        } else if (buf.organismId[i] === def) {
          buf.energy[i] = 0.6;
        }
      }
      e.step(0.025);
      let after = 0;
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === att) after += buf.energy[i];
      }
      return after - before;
    };
    const gainVsArchaea = runBiteVs(RACE_ARCHAEA, ROLE_CHEMOSYNTH);
    const gainVsMembrane = runBiteVs(RACE_PLANT, ROLE_MEMBRANE);
    expect(gainVsArchaea).toBeLessThan(gainVsMembrane - 0.02);

    // 3. Fungi Hypha counter-drains a full-energy rival organism (previously gated on energy < 0.35)
    const fungiEng = makeArena();
    const attackerF = fungiEng.spawnGenome(makeBlock('att-f', RACE_BACTERIA, ROLE_MEMBRANE, 301), W * 0.5 - 10, H * 0.5, 120, 0, 0, 0, 0);
    const fungiId = fungiEng.spawnGenome(makeBlock('def-fng', RACE_FUNGI, ROLE_HYPHA, 302), W * 0.5 + 10, H * 0.5, 120, 0, 0, 0, 0);
    const fb = fungiEng.getBuffers();
    let attFBefore = 0;
    let fungiBefore = 0;
    for (let i = 0; i < fungiEng.getActiveCount(); i++) {
      if (fb.organismId[i] === attackerF) {
        fb.energy[i] = 1.0;
        attFBefore += 1.0;
      } else if (fb.organismId[i] === fungiId) {
        fb.energy[i] = 1.0;
        fungiBefore += 1.0;
      }
    }
    fungiEng.step(0.025);
    let attFAfter = 0;
    let fungiAfter = 0;
    for (let i = 0; i < fungiEng.getActiveCount(); i++) {
      if (fb.organismId[i] === attackerF) attFAfter += fb.energy[i];
      else if (fb.organismId[i] === fungiId) fungiAfter += fb.energy[i];
    }
    expect(attFAfter).toBeLessThan(attFBefore - 0.02);
    expect(fungiAfter).toBeGreaterThan(fungiBefore + 0.01);

    // 4. Same-race cannibalism is strictly energy-lossy (no perpetual-motion loop)
    const cannEng = makeArena();
    const b1 = cannEng.spawnGenome(makeBlock('can-1', RACE_BACTERIA, ROLE_MOUTH, 401), W * 0.5 - 8, H * 0.5, 120, 0, 0, 0, 0);
    const b2 = cannEng.spawnGenome(makeBlock('can-2', RACE_BACTERIA, ROLE_MEMBRANE, 402), W * 0.5 + 8, H * 0.5, 120, 0, 0, 0, 0);
    const cb = cannEng.getBuffers();
    let totalBefore = 0;
    for (let i = 0; i < cannEng.getActiveCount(); i++) {
      if (cb.organismId[i] === b1 || cb.organismId[i] === b2) {
        cb.energy[i] = 1.0;
        totalBefore += cb.energy[i];
      }
    }
    for (let s = 0; s < 10; s++) cannEng.step(0.025);
    let totalAfter = 0;
    for (let i = 0; i < cannEng.getActiveCount(); i++) {
      if (cb.organismId[i] === b1 || cb.organismId[i] === b2) {
        totalAfter += cb.energy[i];
      }
    }
    expect(totalAfter).toBeLessThan(totalBefore - 0.1);
  });

  it('flexes bonded organisms elastically, tracks simTime, keeps 22-segment terrain invariants, and specializes Archaea to vents', () => {
    // 1. 22-segment expanded terrain preserves solid Cave 1 wall (0.18, 0.885) and wide-open center (0.50, 0.50)
    expect(TERRAIN_SEG_COUNT).toBe(22);
    const W = 13500;
    const H = 9000;
    const tf = new TerrainField();
    tf.rebuild(W, H, true);
    const sample = new Float32Array(3);
    tf.sampleInto(0.18 * W, 0.885 * H, W, H, sample);
    expect(sample[0]).toBeLessThan(0);
    tf.sampleInto(0.50 * W, 0.50 * H, W, H, sample);
    expect(sample[0]).toBeGreaterThan(200);

    // 2. simTime advances with steps and resets cleanly on resetPositions()
    const eng = new ParticleEngine(W, H);
    expect(eng.getSimTime()).toBe(0);
    for (let s = 0; s < 10; s++) eng.step(0.02);
    expect(eng.getSimTime()).toBeGreaterThan(0.18);
    eng.resetPositions();
    expect(eng.getSimTime()).toBe(0);

    // 3. Elastic cell flexing pulls bonded neighbor along when one dot is stretched past 1.55x restLen
    eng.loadPreset('ecosystem');
    eng.setTotalParticles(1);
    eng.clearBonds();
    eng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
    const swimmer = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    eng.spawnGenome(swimmer, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    const bonds = eng.getBonds();
    const b = eng.getBuffers();
    const a = bonds.bondA[0];
    const c = bonds.bondB[0];
    const rest = bonds.restLen[0];
    const beforeAX = b.posX[a];
    b.posX[c] = beforeAX + rest * 2.4;
    b.posY[c] = b.posY[a];
    b.posZ[c] = b.posZ[a];
    eng.step(0.016);
    const distAfter = Math.hypot(b.posX[c] - b.posX[a], b.posY[c] - b.posY[a], b.posZ[c] - b.posZ[a]);
    expect(b.posX[a]).toBeGreaterThan(beforeAX + 2);
    expect(distAfter).toBeLessThan(rest * 2.3);

    // 4. Archaea Chemosynth produces much more energy in Thermal Vents than in Sunlit Shallows
    const runArchaeaAt = (nx: number, ny: number) => {
      const e2 = new ParticleEngine(W, H);
      e2.loadPreset('ecosystem');
      e2.setTotalParticles(1);
      e2.clearBonds();
      e2.updateParams({ obstaclesEnabled: false, biomesEnabled: true, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
      const arch = STARTER_GENOMES.find((g) => g.race === RACE_ARCHAEA)!;
      const oid = e2.spawnGenome(arch, nx * W, ny * H, 120);
      const buf = e2.getBuffers();
      for (let i = 0; i < e2.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) buf.energy[i] = 0.7;
      }
      for (let s = 0; s < 60; s++) e2.step(0.02);
      return e2.getInspectedOrganism(oid)!.avgEnergy;
    };
    const eVent = runArchaeaAt(0.48, 0.22); // BIOME_VENT seed
    const eShallows = runArchaeaAt(0.22, 0.76); // BIOME_SHALLOWS seed
    expect(eVent).toBeGreaterThan(eShallows + 0.05);
  });

  it('swells cells before division, rate-limits nutrient shedding, and adds raw Nutrients via setTotalParticles in Ecosystem mode', () => {
    const W = 13500;
    const H = 9000;

    // 1. High-energy cell swells larger than low-energy cell
    const measureMeanBondDist = (initE: number) => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
      const plant = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
      const oid = e.spawnGenome(plant, W * 0.5, H * 0.5, 120);
      const buf = e.getBuffers();
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) buf.energy[i] = initE;
      }
      for (let s = 0; s < 35; s++) e.step(0.02);
      const bonds = e.getBonds();
      let sum = 0;
      for (let bi = 0; bi < bonds.activeCount; bi++) {
        const a = bonds.bondA[bi];
        const b = bonds.bondB[bi];
        sum += Math.hypot(buf.posX[b] - buf.posX[a], buf.posY[b] - buf.posY[a], buf.posZ[b] - buf.posZ[a]);
      }
      return sum / Math.max(1, bonds.activeCount);
    };
    const lowDist = measureMeanBondDist(0.4);
    const highDist = measureMeanBondDist(1.3);
    expect(highDist).toBeGreaterThan(lowDist * 1.15);

    // 2. Ecosystem setTotalParticles increase spawns raw ROLE_NUTRIENT dots (organismId === 0)
    const eco = new ParticleEngine(W, H);
    eco.loadPreset('ecosystem');
    const beforeCount = eco.getActiveCount();
    eco.setTotalParticles(beforeCount + 120);
    expect(eco.getActiveCount()).toBe(beforeCount + 120);
    const eb = eco.getBuffers();
    for (let i = beforeCount; i < eco.getActiveCount(); i++) {
      expect(eb.organismId[i]).toBe(0);
      expect(eb.role[i]).toBe(ROLE_NUTRIENT);
    }

    // 3. Nutrient shedding is strictly rate-gated (no runaway pileup across 30 high-energy Plant steps)
    const shedEng = new ParticleEngine(W, H);
    shedEng.loadPreset('ecosystem');
    shedEng.setTotalParticles(1);
    shedEng.clearBonds();
    shedEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 1.0, lightExposure: 2.0 });
    const plant = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
    const pid = shedEng.spawnGenome(plant, W * 0.5, H * 0.5, 120);
    const sb = shedEng.getBuffers();
    const startParticles = shedEng.getActiveCount();
    for (let s = 0; s < 30; s++) {
      for (let i = 0; i < shedEng.getActiveCount(); i++) {
        if (sb.organismId[i] === pid && sb.role[i] === ROLE_CHLOROPLAST) sb.energy[i] = 1.9;
      }
      shedEng.step(0.02);
    }
    const addedNutrients = shedEng.getActiveCount() - startParticles;
    expect(addedNutrients).toBeLessThanOrEqual(2);
  });
});
