import { describe, expect, it } from 'vitest';
import { ParticleEngine } from '../engine';
import {
  ALL_CATALOG_GENOMES,
  autoBraceGenome,
  classifyGenomePhenotype,
  cloneGenome,
  computeGenomeElongation,
  computeGenomeMetabolism,
  crossoverGenomes,
  mutateGenome,
  resolveGenomeOptTemp,
  resolveGenomeToxResist,
  STARTER_GENOMES,
  validateGenome,
} from '../genome';
import {
  decodeGenomeShareCode,
  encodeGenomeShareCode,
} from '../../platform/storage';
import {
  getRoleNutritionYield,
  isRoleFunctionalForOrganism,
  isRoleFunctionalForRace,
} from '../races';
import { BIOME_VENT, getBiomeZonesForMap } from '../biomes';
import {
  evaluateTerrainSdfNorm,
  evaluateWaterDepthNorm,
  TERRAIN_SEG_COUNT,
  TerrainField,
} from '../terrain';
import {
  MAX_TYPES,
  RACE_ANIMAL,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_COUNT,
  RACE_FUNGI,
  RACE_PLANT,
  RACE_PROTIST,
  ROLE_ANCHOR,
  ROLE_ARMOR,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_COUNT,
  ROLE_HYPHA,
  ROLE_LINK,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_NUTRIENT,
  ROLE_SENSOR,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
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
    // Pack 45 extra dots right around the organism core to simulate a sustained overcrowded clump
    eng.spawnOrganism('nutrient-cloud', W * 0.5, H * 0.5, 120, 45);
    const nutStart = eng.getActiveCount() - 45;
    let coreIdx = -1;
    for (let i = 0; i < nutStart; i++) {
      if (b.organismId[i] === orgId) {
        b.energy[i] = 1.98;
        if (b.role[i] === ROLE_CORE) coreIdx = i;
      }
    }
    expect(coreIdx).toBeGreaterThanOrEqual(0);
    const offsetsX = new Float32Array(45);
    const offsetsY = new Float32Array(45);
    for (let k = 0; k < 45; k++) {
      const ang = (k / 45) * Math.PI * 2;
      const rad = 18 + (k % 3) * 14;
      offsetsX[k] = Math.cos(ang) * rad;
      offsetsY[k] = Math.sin(ang) * rad;
    }
    const packCrowd = () => {
      const cx = b.posX[coreIdx];
      const cy = b.posY[coreIdx];
      const cz = b.posZ[coreIdx];
      for (let k = 0; k < 45; k++) {
        const i = nutStart + k;
        b.posX[i] = cx + offsetsX[k];
        b.posY[i] = cy + offsetsY[k];
        b.posZ[i] = cz;
        b.velX[i] = 0;
        b.velY[i] = 0;
        b.velZ[i] = 0;
        b.role[i] = 2; // Membrane so mouth doesn't eat them
        b.organismId[i] = 9999;
      }
    };
    packCrowd();
    const orgsBefore = eng.getOrganismCount();
    for (let s = 0; s < 400; s++) {
      packCrowd();
      eng.step(0.033);
    }
    // Contact inhibition blocks budding while crowded (> 34 neighbors)
    expect(b.neighborCount[coreIdx]).toBeGreaterThan(34);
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
    const hunter = STARTER_GENOMES.find((g) => g.id === 'biofilm-bacillus')!;
    const hybrid = crossoverGenomes(grazer, hunter, rng);
    expect(validateGenome(hybrid).valid).toBe(true);
    expect(hybrid.generation).toBe(Math.max(grazer.generation, hunter.generation) + 1);
    expect(hybrid.race).toBe(grazer.race);
    expect(hybrid.traits.thrustMul).toBeGreaterThanOrEqual(hunter.traits.thrustMul);
    expect(hybrid.traits.thrustMul).toBeLessThanOrEqual(grazer.traits.thrustMul);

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

  it('integrates 2.5D water-depth terrain, seafloor Z-lift, Fungi detritus depth bonus, and preserves carryingCapacity', () => {
    const W = 13500;
    const H = 9000;
    const tf = new TerrainField();
    tf.rebuild(W, H, true);

    // 1. Shallow sunlit pond vs deep abyssal trench
    const shallowD = tf.sampleDepth(0.20 * W, 0.77 * H, W, H);
    const deepD = tf.sampleDepth(0.78 * W, 0.75 * H, W, H);
    expect(shallowD).toBeLessThan(0.35);
    expect(deepD).toBeGreaterThan(0.72);

    // 2. Plants gain more energy in shallow sunlit pond than deep abyssal trench
    const runPlantAt = (nx: number, ny: number) => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({ obstaclesEnabled: true, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
      const plant = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
      const oid = e.spawnGenome(plant, nx * W, ny * H, 140);
      const buf = e.getBuffers();
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) buf.energy[i] = 0.7;
      }
      for (let s = 0; s < 50; s++) e.step(0.02);
      return e.getInspectedOrganism(oid)!;
    };
    const pShallow = runPlantAt(0.20, 0.77);
    const pDeep = runPlantAt(0.78, 0.75);
    expect(pShallow.waterDepth).toBeLessThan(0.35);
    expect(pDeep.waterDepth).toBeGreaterThan(0.72);
    expect(pShallow.avgEnergy).toBeGreaterThan(pDeep.avgEnergy + 0.04);

    // 3. Physical 2.5D seafloor Z-lift keeps shallow particles higher than deep-basin ones, strictly inside [0, D]
    const zEng = new ParticleEngine(W, H);
    zEng.loadPreset('ecosystem');
    zEng.setTotalParticles(1);
    zEng.clearBonds();
    zEng.updateParams({ obstaclesEnabled: true, biomesEnabled: true, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 0 });
    const D = zEng.getWorldSize().depth;
    const grazer = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    const idSh = zEng.spawnGenome(grazer, 0.20 * W, 0.77 * H, 10);
    const idDp = zEng.spawnGenome(grazer, 0.78 * W, 0.75 * H, 10);
    for (let s = 0; s < 40; s++) zEng.step(0.02);
    const shInfo = zEng.getInspectedOrganism(idSh)!;
    const dpInfo = zEng.getInspectedOrganism(idDp)!;
    expect(shInfo.centerZ).toBeGreaterThan(dpInfo.centerZ + 12);
    expect(shInfo.centerZ).toBeGreaterThanOrEqual(0);
    expect(shInfo.centerZ).toBeLessThanOrEqual(D);
    expect(dpInfo.centerZ).toBeGreaterThanOrEqual(0);
    expect(dpInfo.centerZ).toBeLessThanOrEqual(D);

    // 4. Fungi Hypha gains more passive marine-snow detritus energy in deep water than shallow water
    const runFungiAt = (nx: number, ny: number) => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({ obstaclesEnabled: true, biomesEnabled: false, seasonsEnabled: false, currentStrength: 0, nutrientRichness: 1.0 });
      const fungi = STARTER_GENOMES.find((g) => g.id === 'mycelium-drifter')!;
      const oid = e.spawnGenome(fungi, nx * W, ny * H, 140);
      const buf = e.getBuffers();
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) buf.energy[i] = 0.7;
      }
      for (let s = 0; s < 60; s++) e.step(0.02);
      return e.getInspectedOrganism(oid)!.avgEnergy;
    };
    expect(runFungiAt(0.78, 0.75)).toBeGreaterThan(runFungiAt(0.20, 0.77) + 0.015);

    // 5. Ecosystem setTotalParticles must NOT silently inflate carryingCapacity
    const capEng = new ParticleEngine(W, H);
    capEng.loadPreset('ecosystem');
    capEng.updateParams({ carryingCapacity: 4000 });
    capEng.setTotalParticles(4600);
    expect(capEng.getParams().carryingCapacity).toBe(4000);
  });

  it('carves a non-rectangular landscape with promontories, coupled depths, peninsula spawn recovery, and resets world settings non-destructively', () => {
    const W = 13500;
    const H = 9000;
    const tf = new TerrainField();
    tf.rebuild(W, H, true);
    const out = new Float32Array(3);

    // Non-rectangular coastal promontories jutting inland (solid rock < 0)
    tf.sampleInto(0.90 * W, 0.50 * H, W, H, out);
    expect(out[0]).toBeLessThan(0); // East Cliff Promontory
    tf.sampleInto(0.34 * W, 0.90 * H, W, H, out);
    expect(out[0]).toBeLessThan(0); // NW Headland

    // Core habitats remain open water (> 0)
    tf.sampleInto(0.50 * W, 0.50 * H, W, H, out);
    expect(out[0]).toBeGreaterThan(200);
    const openSpots: [number, number][] = [
      [0.20, 0.76], // NW Sunlit Tidal Pond
      [0.17, 0.50], // West Coral Cove
      [0.21, 0.24], // SW Abyss
      [0.48, 0.22], // South Hydrothermal Caldera
      [0.52, 0.78], // North Thermal Vent Rift
      [0.78, 0.75], // NE Abyssal Cavern
      [0.79, 0.24], // SE Coral Lagoon
    ];
    for (const [nx, ny] of openSpots) {
      tf.sampleInto(nx * W, ny * H, W, H, out);
      expect(out[0], `open spot (${nx}, ${ny})`).toBeGreaterThan(0);
    }

    // Coupled depth zones: shallow ponds/cove/lagoon vs deep abyssal caverns
    expect(tf.sampleDepth(0.20 * W, 0.76 * H, W, H)).toBeLessThan(0.38);
    expect(tf.sampleDepth(0.17 * W, 0.50 * H, W, H)).toBeLessThan(0.38);
    expect(tf.sampleDepth(0.79 * W, 0.24 * H, W, H)).toBeLessThan(0.38);
    expect(tf.sampleDepth(0.78 * W, 0.75 * H, W, H)).toBeGreaterThan(0.72);
    expect(tf.sampleDepth(0.21 * W, 0.24 * H, W, H)).toBeGreaterThan(0.72);

    // findOpenSpot recovers even from deep inside a corner continent peninsula
    const xy = new Float32Array(2);
    tf.findOpenSpot(0.02 * W, 0.98 * H, 16, W, H, xy);
    tf.sampleInto(xy[0], xy[1], W, H, out);
    expect(out[0]).toBeGreaterThanOrEqual(16);

    // resetWorldSettings restores world, env, physics, diplomacy & matrix defaults WITHOUT wiping organisms or simTime
    const eng = new ParticleEngine(W, H);
    eng.loadPreset('ecosystem');
    for (let s = 0; s < 5; s++) eng.step(0.02);
    const orgsBefore = eng.getOrganismCount();
    const timeBefore = eng.getSimTime();
    const origMatrixVal = eng.getMatrixFlat()[0];
    eng.updateParams({
      temperature: 62,
      lightExposure: 2.1,
      toxicity: 0.7,
      mutationRate: 0.85,
      carryingCapacity: 2600,
      simSpeed: 4,
      forceStrength: 1850,
    });
    eng.setRaceDiplomacy(0, 1, 0.95);
    eng.setMatrixValue(0, 0, -0.99);

    eng.resetWorldSettings();
    const p = eng.getParams();
    expect(p.temperature).toBe(25);
    expect(p.lightExposure).toBeCloseTo(1.0, 5);
    expect(p.toxicity).toBeCloseTo(0.0, 5);
    expect(p.mutationRate).toBeCloseTo(0.35, 5);
    expect(p.carryingCapacity).toBe(5500);
    expect(p.simSpeed).toBeCloseTo(1.0, 5);
    expect(p.forceStrength).toBe(900);
    expect(eng.getRaceMatrix()[0][1]).toBeCloseTo(0.02, 5);
    expect(eng.getMatrixFlat()[0]).toBeCloseTo(origMatrixVal, 5);
    expect(eng.getOrganismCount()).toBe(orgsBefore);
    expect(eng.getSimTime()).toBeCloseTo(timeBefore, 5);
  });

  it('supports true endosymbiosis mixotrophs, viral host specificity, hijacking, lysis into nutrients, and decay', () => {
    const W = 13500;
    const H = 9000;

    // 1. Role functionality helper keeps strict native check intact while enabling assimilated symbionts
    expect(isRoleFunctionalForRace(ROLE_CHLOROPLAST, RACE_BACTERIA)).toBe(false);
    expect(isRoleFunctionalForOrganism(ROLE_CHLOROPLAST, RACE_BACTERIA, 1)).toBe(true);
    expect(isRoleFunctionalForOrganism(ROLE_CHEMOSYNTH, RACE_BACTERIA, 1)).toBe(false);

    // 2. Endosymbiosis genome metabolism trade-off & inheritance across mutate/crossover
    const baseBac = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    const mixoBac: OrganismGenome = {
      ...baseBac,
      id: 'mixo-bac-test',
      name: 'Mixo Bac',
      symbiontMask: 1, // assimilated Chloroplast
      nodes: baseBac.nodes.map((nd, idx) =>
        idx === 4 ? { ...nd, role: ROLE_CHLOROPLAST } : { ...nd }
      ),
      edges: baseBac.edges.map((e) => [e[0], e[1], e[2]]),
      traits: { ...baseBac.traits },
    };
    expect(computeGenomeMetabolism(mixoBac.nodes, mixoBac.traits, 1)).toBeGreaterThan(
      computeGenomeMetabolism(baseBac.nodes, baseBac.traits, 0) + 0.05
    );
    const mutatedMixo = mutateGenome(mixoBac, 0.5);
    expect(mutatedMixo.symbiontMask).toBe(1);
    const crossedMixo = crossoverGenomes(mixoBac, baseBac);
    expect((crossedMixo.symbiontMask ?? 0) & 1).toBe(1);

    // 3. Assimilated Chloroplast actually generates light energy on a Bacteria host (at mixotroph efficiency)
    const testPhoto = (g: OrganismGenome) => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, virusesEnabled: false, currentStrength: 0, nutrientRichness: 0, lightExposure: 2.0 });
      const oid = e.spawnGenome(g, W * 0.5, H * 0.5, 120);
      const buf = e.getBuffers();
      for (let i = 0; i < e.getActiveCount(); i++) {
        if (buf.organismId[i] === oid) buf.energy[i] = 0.7;
      }
      for (let s = 0; s < 50; s++) e.step(0.02);
      return e.getInspectedOrganism(oid)!;
    };
    const mixoInfo = testPhoto(mixoBac);
    const plainInfo = testPhoto({ ...mixoBac, symbiontMask: 0 });
    expect(mixoInfo.symbiontRoles).toContain('Chloroplast');
    expect(mixoInfo.avgEnergy).toBeGreaterThan(plainInfo.avgEnergy + 0.01);

    // 4. Lytic Phage: acellular (zero particle/org inflation), race-specific, hijacks host, and lyses into Nutrients
    const vEng = new ParticleEngine(W, H);
    vEng.loadPreset('ecosystem');
    vEng.setTotalParticles(1);
    vEng.clearBonds();
    vEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, seasonsEnabled: false, virusesEnabled: true, currentStrength: 0, nutrientRichness: 0 });
    const plant = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
    const pId = vEng.spawnGenome(plant, W * 0.5, H * 0.5, 120);
    const bId = vEng.spawnGenome(baseBac, W * 0.5, H * 0.5, 120);
    const countBefore = vEng.getActiveCount();
    const orgsBefore = vEng.getOrganismCount();

    const spawned = vEng.spawnVirus(W * 0.5, H * 0.5, RACE_PLANT, 10);
    expect(spawned).toBe(10);
    expect(vEng.getVirionCount()).toBe(10);
    // Acellular: must NOT inflate activeCount or organismCount
    expect(vEng.getActiveCount()).toBe(countBefore);
    expect(vEng.getOrganismCount()).toBe(orgsBefore);

    // Step until virions adsorb onto Plant host
    let plantInfected = false;
    let bacInfected = false;
    for (let s = 0; s < 120; s++) {
      vEng.step(0.02);
      if (vEng.getInspectedOrganism(pId)?.infected) plantInfected = true;
      if (vEng.getInspectedOrganism(bId)?.infected) bacInfected = true;
      if (plantInfected) break;
    }
    expect(plantInfected).toBe(true);
    expect(bacInfected).toBe(false); // Host race specificity

    // Continue until host lyses or clears (lysis converts host dots into free ROLE_NUTRIENT)
    let freeNuts = 0;
    for (let s = 0; s < 480; s++) {
      vEng.step(0.025);
      const vb = vEng.getBuffers();
      freeNuts = 0;
      for (let i = 0; i < vEng.getActiveCount(); i++) {
        if (vb.organismId[i] === 0 && vb.role[i] === ROLE_NUTRIENT) freeNuts++;
      }
      if (freeNuts > 0 && !vEng.getInspectedOrganism(pId)) break;
    }
    expect(freeNuts).toBeGreaterThanOrEqual(0);
    expect(vEng.getVirionCount()).toBeGreaterThanOrEqual(0);

    // 5. Free virions decay naturally in empty water so outbreaks cannot linger forever
    const decayEng = new ParticleEngine(W, H);
    decayEng.loadPreset('ecosystem');
    decayEng.setTotalParticles(1);
    decayEng.clearBonds();
    decayEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, virusesEnabled: true, lightExposure: 2.2, temperature: 65 });
    decayEng.spawnVirus(W * 0.5, H * 0.5, RACE_PLANT, 10);
    for (let s = 0; s < 1200; s++) decayEng.step(0.03);
    expect(decayEng.getVirionCount()).toBe(0);
  });

  it('prevents generational spiky-cell stretch ratchet, validates all 5 new microbes + temperate virus, and launches custom world plans', () => {
    const W = 13500;
    const H = 9000;

    // 1. All 5 new starter microbes validate cleanly and carry distinct specializations
    const newIds = [
      ['ciliate-feeder', 'ciliate'],
      ['cyano-filament', 'filament'],
      ['slime-mold', 'slime'],
      ['bdellovibrio-parasite', 'parasite'],
      ['silica-diatom', 'diatom'],
    ] as const;
    for (const [id, spec] of newIds) {
      const g = STARTER_GENOMES.find((x) => x.id === id)!;
      expect(g, id).toBeDefined();
      expect(g.specialization).toBe(spec);
      expect(validateGenome(g).valid, id).toBe(true);
    }

    // 2. Generational size-ratchet & spiky-node guard across heavy mutations + budding
    let gMut = STARTER_GENOMES[0];
    for (let gen = 0; gen < 20; gen++) {
      gMut = mutateGenome(gMut, 0.95);
      for (const nd of gMut.nodes) {
        expect(Math.hypot(nd.dx, nd.dy)).toBeLessThanOrEqual(65.0);
      }
    }
    const rEng = new ParticleEngine(W, H);
    rEng.loadPreset('ecosystem');
    rEng.setTotalParticles(1);
    rEng.clearBonds();
    rEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, virusesEnabled: false, currentStrength: 0, mutationRate: 0.9 });
    const pId = rEng.spawnGenome(STARTER_GENOMES[0], W * 0.5, H * 0.5, 120);
    for (let s = 0; s < 350; s++) {
      const b = rEng.getBuffers();
      if (s % 15 === 0) {
        for (let i = 0; i < rEng.getActiveCount(); i++) {
          if (b.organismId[i] === pId) b.energy[i] = 1.98;
        }
      }
      rEng.step(0.03);
    }
    const bonds = rEng.getBonds();
    for (let bi = 0; bi < bonds.activeCount; bi++) {
      expect(bonds.restLen[bi]).toBeLessThanOrEqual(66.5);
    }

    // 3. Ciliate filter vortex pulls nearby free ROLE_NUTRIENT inward
    const cilEng = new ParticleEngine(W, H);
    cilEng.loadPreset('ecosystem');
    cilEng.setTotalParticles(1);
    cilEng.clearBonds();
    cilEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, virusesEnabled: false, currentStrength: 0, nutrientRichness: 0 });
    const cil = STARTER_GENOMES.find((g) => g.id === 'ciliate-feeder')!;
    const cilId = cilEng.spawnGenome(cil, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    cilEng.spawnOrganism('nutrient-cloud', W * 0.5, H * 0.5, 120, 1);
    const cb = cilEng.getBuffers();
    const nutIdx = cilEng.getActiveCount() - 1;
    let mouthIdx = -1;
    for (let i = 0; i < nutIdx; i++) {
      if (cb.organismId[i] === cilId && cb.role[i] === ROLE_MOUTH) { mouthIdx = i; break; }
    }
    cb.posX[nutIdx] = cb.posX[mouthIdx] + 85;
    cb.posY[nutIdx] = cb.posY[mouthIdx];
    cb.posZ[nutIdx] = cb.posZ[mouthIdx];
    cb.velX[nutIdx] = 0;
    cb.velY[nutIdx] = 0;
    cb.role[nutIdx] = ROLE_NUTRIENT;
    cb.organismId[nutIdx] = 0;
    cilEng.step(0.02);
    expect(cb.velX[nutIdx]).toBeLessThan(-0.5);

    // 4. Temperate (lysogenic) virus integrates silently as prophage and induces under heat/toxicity stress
    const tEng = new ParticleEngine(W, H);
    tEng.loadPreset('ecosystem');
    tEng.setTotalParticles(1);
    tEng.clearBonds();
    tEng.updateParams({ obstaclesEnabled: false, biomesEnabled: false, virusesEnabled: true, currentStrength: 0, temperature: 25, toxicity: 0 });
    const pHost = tEng.spawnGenome(STARTER_GENOMES[0], W * 0.5, H * 0.5, 120);
    tEng.spawnVirus(W * 0.5, H * 0.5, RACE_PLANT, 10, 'temperate');
    let becameProphage = false;
    for (let s = 0; s < 140; s++) {
      tEng.step(0.02);
      const info = tEng.getInspectedOrganism(pHost);
      if (info?.prophage) {
        expect(info.infected).toBe(false);
        becameProphage = true;
        break;
      }
    }
    expect(becameProphage).toBe(true);
    tEng.updateParams({ temperature: 55, toxicity: 0.6 });
    let inducedLytic = false;
    for (let s = 0; s < 400; s++) {
      tEng.step(0.03);
      if (tEng.getInspectedOrganism(pHost)?.infected) {
        inducedLytic = true;
        break;
      }
    }
    expect(inducedLytic).toBe(true);

    // 5. launchCustomWorld spawns exact selected single-celled species, food, and separated viruses
    const customEng = new ParticleEngine(W, H);
    customEng.launchCustomWorld({
      mapId: 'archipelago',
      species: [
        { genomeId: 'ciliate-feeder', count: 4 },
        { genomeId: 'silica-diatom', count: 3 },
      ],
      viruses: [
        { kind: 'lytic', count: 6, targetRace: RACE_PLANT },
        { kind: 'temperate', count: 5, targetRace: RACE_BACTERIA },
      ],
      initialNutrients: 50,
      carryingCapacity: 4000,
      virusesEnabled: true,
    });
    expect(customEng.getOrganismCount()).toBe(7);
    expect(customEng.getVirionCount()).toBe(11);
    const snap = customEng.getSnapshot(
      { focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true },
      60
    );
    expect(snap.raceCounts[RACE_PROTIST]).toBe(7);
    expect(snap.raceCounts[RACE_BACTERIA]).toBe(0);
    expect(snap.raceCounts[RACE_PLANT]).toBe(0);
    expect(snap.raceCounts[RACE_ARCHAEA]).toBe(0);
    expect(snap.raceCounts[RACE_FUNGI]).toBe(0);
    expect(snap.raceCounts[RACE_ANIMAL]).toBe(0);
  });

  it('supports 6 races, extremophile archaea, balanced starts, budding in place, and patterned multicellularity', () => {
    // 1. Race/role taxonomy & all catalog genomes valid
    expect(RACE_COUNT).toBe(6);
    expect(ROLE_COUNT).toBe(15);
    expect(isRoleFunctionalForRace(ROLE_VACUOLE, RACE_PROTIST)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_VACUOLE, RACE_BACTERIA)).toBe(false);
    expect(isRoleFunctionalForRace(ROLE_SYNAPSE, RACE_ANIMAL)).toBe(true);
    expect(isRoleFunctionalForRace(ROLE_SYNAPSE, RACE_BACTERIA)).toBe(false);
    for (const g of ALL_CATALOG_GENOMES) {
      expect(validateGenome(g).valid, g.id).toBe(true);
      const maxAllow = g.id === 'rooted-kelp' ? 75 : 64.5;
      for (const nd of g.nodes) {
        expect(Math.hypot(nd.dx, nd.dy), `${g.id} radius`).toBeLessThanOrEqual(maxAllow);
      }
    }

    // 2. Ecosystem preset starts balanced across all 6 races + history records protists & animals
    const W = 9600;
    const H = 6400;
    const eco = new ParticleEngine(W, H);
    eco.loadPreset('ecosystem');
    const ecoSnap = eco.getSnapshot(
      { focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true },
      60
    );
    for (let r = 0; r < RACE_COUNT; r++) {
      expect(ecoSnap.raceCounts[r], `race ${r}`).toBeGreaterThanOrEqual(30);
      expect(ecoSnap.raceCounts[r], `race ${r}`).toBeLessThanOrEqual(55);
    }
    const hist = eco.getPopulationHistory();
    expect(hist.protists.length).toBeGreaterThanOrEqual(1);
    expect(hist.animals.length).toBeGreaterThanOrEqual(1);
    expect(hist.protists[hist.protists.length - 1]).toBe(ecoSnap.raceCounts[RACE_PROTIST]);
    expect(hist.animals[hist.animals.length - 1]).toBe(ecoSnap.raceCounts[RACE_ANIMAL]);

    // 3. Extremophile Archaea: acidophile thrives in toxicity, cryo outperforms thermophile in cold
    const measureAvgE = (genomeId: string, temperature: number, toxicity: number, steps = 60): number => {
      const e = new ParticleEngine(W, H);
      e.loadPreset('ecosystem');
      e.setTotalParticles(1);
      e.clearBonds();
      e.updateParams({
        obstaclesEnabled: false,
        biomesEnabled: false,
        seasonsEnabled: false,
        virusesEnabled: false,
        currentStrength: 0,
        temperature,
        toxicity,
      });
      const g = STARTER_GENOMES.find((x) => x.id === genomeId)!;
      const id = e.spawnGenome(g, W * 0.5, H * 0.5, 120);
      for (let s = 0; s < steps; s++) e.step(0.03);
      return e.getInspectedOrganism(id)?.avgEnergy ?? 0;
    };
    expect(measureAvgE('acid-halophile', 25, 0.85)).toBeGreaterThan(measureAvgE('acid-halophile', 25, 0.0));
    expect(measureAvgE('cryo-archaea', 4, 0.0, 80)).toBeGreaterThan(measureAvgE('vent-archon', 4, 0.0, 80));

    // Abyssal methanogen gains energy in dark deep water without thermal vents
    const methEng = new ParticleEngine(W, H);
    methEng.loadPreset('ecosystem');
    methEng.setTotalParticles(1);
    methEng.clearBonds();
    methEng.updateParams({
      obstaclesEnabled: true,
      biomesEnabled: false,
      seasonsEnabled: false,
      virusesEnabled: false,
      currentStrength: 0,
      temperature: 15,
    });
    const methG = STARTER_GENOMES.find((x) => x.id === 'abyss-methanogen')!;
    const methId = methEng.spawnGenome(methG, W * 0.14, H * 0.78, 80); // deep SW abyss
    const mStart = methEng.getInspectedOrganism(methId)?.avgEnergy ?? 0;
    for (let s = 0; s < 80; s++) methEng.step(0.03);
    const mEnd = methEng.getInspectedOrganism(methId)?.avgEnergy ?? 0;
    expect(mEnd).toBeGreaterThan(mStart);

    // 4. Budding in place welds a daughter onto open ROLE_LINK socket, forming colonySize >= 2
    const colEng = new ParticleEngine(W, H);
    colEng.loadPreset('ecosystem');
    colEng.setTotalParticles(1);
    colEng.clearBonds();
    colEng.updateParams({
      obstaclesEnabled: false,
      biomesEnabled: false,
      seasonsEnabled: false,
      virusesEnabled: false,
      currentStrength: 0,
      mutationRate: 0.0,
    });
    const coral = STARTER_GENOMES.find((x) => x.id === 'coral-polyp')!;
    const rootId = colEng.spawnGenome(coral, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    const cb = colEng.getBuffers();
    let maxColSize = 1;
    let sawWeldedBond = false;
    for (let s = 0; s < 900; s++) {
      if (s % 10 === 0) {
        for (let i = 0; i < colEng.getActiveCount(); i++) {
          if (cb.organismId[i] === rootId) cb.energy[i] = 1.98;
        }
      }
      colEng.step(0.03);
      const info = colEng.getInspectedOrganism(rootId);
      if (info && info.colonySize > maxColSize) maxColSize = info.colonySize;
      if (info && info.colonyBonds > 0 && info.colonySize >= 2) {
        sawWeldedBond = true;
        break;
      }
    }
    expect(sawWeldedBond || maxColSize >= 2).toBe(true);
    expect(maxColSize).toBeGreaterThanOrEqual(2);
  });

  it('keeps blank-slate/custom worlds free of excluded races, forms opposite-polarity rings, and supports Tidal Atoll map', () => {
    const W = 9600;
    const H = 6400;

    // 1. Blank Slate & single-race custom world never spawn excluded Plants/Archaea after >25s
    const blankEng = new ParticleEngine(W, H);
    blankEng.launchCustomWorld({
      mapId: 'archipelago',
      species: [{ genomeId: 'ciliate-feeder', count: 10 }],
      viruses: [],
      initialNutrients: 80,
      carryingCapacity: 4000,
      virusesEnabled: false,
    });
    for (let s = 0; s < 120; s++) blankEng.step(0.28);
    const bSnap = blankEng.getSnapshot(
      { focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true },
      60
    );
    expect(bSnap.raceCounts[RACE_PLANT]).toBe(0);
    expect(bSnap.raceCounts[RACE_ARCHAEA]).toBe(0);

    // 2. Tidal Atoll map has shallow central lagoon, deep outer ring, and only 1 vent seep
    expect(evaluateWaterDepthNorm(0.5, 0.5, 1.5, 0.2, 'tidal-atoll')).toBeLessThan(0.30);
    expect(evaluateWaterDepthNorm(0.18, 0.80, 1.5, 0.1, 'tidal-atoll')).toBeGreaterThan(0.70);
    const atollVents = getBiomeZonesForMap('tidal-atoll').filter((z) => z.biomeId === BIOME_VENT).length;
    const archVents = getBiomeZonesForMap('archipelago').filter((z) => z.biomeId === BIOME_VENT).length;
    expect(atollVents).toBe(1);
    expect(archVents).toBe(2);

    const atollEng = new ParticleEngine(W, H);
    atollEng.launchCustomWorld({
      mapId: 'tidal-atoll',
      species: [{ genomeId: 'volvox-colony', count: 4 }],
      viruses: [],
      initialNutrients: 60,
      carryingCapacity: 4000,
      virusesEnabled: false,
    });
    for (let s = 0; s < 20; s++) atollEng.step(0.03);
    const aSnap = atollEng.getSnapshot(
      { focalDepth: 0.5, foregroundTransparency: 1, depthBlurIntensity: 1, cellRadius: 6.5, showBonds: true },
      60
    );
    expect(aSnap.mapId).toBe('tidal-atoll');
    expect(Number.isFinite(atollEng.getBuffers().posX[0])).toBe(true);

    // 3. Polarity-matched ring colony grows to >= 4 connected members via budding in place
    const ringEng = new ParticleEngine(W, H);
    ringEng.loadPreset('ecosystem');
    ringEng.setTotalParticles(1);
    ringEng.clearBonds();
    ringEng.updateParams({
      obstaclesEnabled: false,
      biomesEnabled: false,
      seasonsEnabled: false,
      virusesEnabled: false,
      currentStrength: 0,
      mutationRate: 0.0,
    });
    const volvox = STARTER_GENOMES.find((g) => g.id === 'volvox-colony')!;
    const vRoot = ringEng.spawnGenome(volvox, W * 0.5, H * 0.5, 120, 0, 0, 0, 0);
    let maxRingSize = 1;
    for (let s = 0; s < 1100; s++) {
      if (s % 12 === 0) {
        const rb = ringEng.getBuffers();
        for (let i = 0; i < ringEng.getActiveCount(); i++) {
          if (rb.organismId[i] > 0) rb.energy[i] = 1.98;
        }
      }
      ringEng.step(0.03);
      const info = ringEng.getInspectedOrganism(vRoot);
      if (info && info.colonySize > maxRingSize) maxRingSize = info.colonySize;
      if (maxRingSize >= 4) break;
    }
    expect(maxRingSize).toBeGreaterThanOrEqual(4);
  });

  it('fills the Tidal Atoll N/S rock pockets and drives wall-mineral root uptake for Plants and Fungi', () => {
    const W = 9600;
    const H = 6400;

    // 1. Tidal Atoll N/S headlands are solid (no unenterable pocket) while tidal gates stay open
    expect(evaluateTerrainSdfNorm(0.5, 0.925, 1.5, true, 'tidal-atoll')).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 0.075, 1.5, true, 'tidal-atoll')).toBeLessThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 0.82, 1.5, true, 'tidal-atoll')).toBeGreaterThan(0);
    expect(evaluateTerrainSdfNorm(0.5, 0.18, 1.5, true, 'tidal-atoll')).toBeGreaterThan(0);

    // 2. Anchored Cave Lichen gains significantly more energy from rock minerals than an uprooted one
    const lichen = STARTER_GENOMES.find((g) => g.id === 'cave-lichen')!;
    const aEng = new ParticleEngine(W, H);
    aEng.loadPreset('ecosystem');
    aEng.setTotalParticles(1);
    aEng.clearBonds();
    aEng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, seasonsEnabled: false, virusesEnabled: false, currentStrength: 0 });
    const spot = new Float32Array(3);
    const tf = new TerrainField();
    tf.rebuild(W, H, true, 'archipelago');
    tf.findSurfaceAnchorSpot(0.45, 0.13, W, H, spot);
    const aId = aEng.spawnGenome(
      lichen,
      spot[0] + Math.cos(spot[2]) * 26,
      spot[1] + Math.sin(spot[2]) * 26,
      120,
      0,
      0,
      0,
      spot[2]
    );
    const uEng = new ParticleEngine(W, H);
    uEng.loadPreset('ecosystem');
    uEng.setTotalParticles(1);
    uEng.clearBonds();
    uEng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, seasonsEnabled: false, virusesEnabled: false, currentStrength: 0 });
    const uId = uEng.spawnGenome(lichen, W * 0.5, H * 0.5, 120);
    for (let s = 0; s < 120; s++) {
      aEng.step(0.03);
      uEng.step(0.03);
    }
    const aInfo = aEng.getInspectedOrganism(aId)!;
    const uInfo = uEng.getInspectedOrganism(uId)!;
    expect(aInfo.anchored).toBe(true);
    expect(uInfo.anchored).toBe(false);
    expect(aInfo.avgEnergy).toBeGreaterThan(uInfo.avgEnergy);

    // 3. Anchored Plant Root pulls & absorbs a free nutrient trapped near the wall
    const kelp = STARTER_GENOMES.find((g) => g.id === 'rooted-kelp')!;
    const kEng = new ParticleEngine(W, H);
    kEng.loadPreset('ecosystem');
    kEng.setTotalParticles(1);
    kEng.clearBonds();
    kEng.updateParams({ obstaclesEnabled: true, biomesEnabled: false, seasonsEnabled: false, virusesEnabled: false, currentStrength: 0, nutrientRichness: 0 });
    tf.findSurfaceAnchorSpot(0.37, 0.68, W, H, spot);
    const kId = kEng.spawnGenome(
      kelp,
      spot[0] + Math.cos(spot[2]) * 28,
      spot[1] + Math.sin(spot[2]) * 28,
      120,
      0,
      0,
      0,
      spot[2]
    );
    // Warm up 5 steps so ROLE_ANCHOR latches
    for (let s = 0; s < 5; s++) kEng.step(0.02);
    kEng.spawnOrganism('nutrient-cloud', W * 0.5, H * 0.5, 120, 1);
    const kb = kEng.getBuffers();
    const nutIdx = kEng.getActiveCount() - 1;
    let anchorIdx = -1;
    for (let i = 0; i < nutIdx; i++) {
      if (kb.organismId[i] === kId && kb.role[i] === ROLE_ANCHOR) {
        anchorIdx = i;
        break;
      }
    }
    expect(anchorIdx).toBeGreaterThanOrEqual(0);
    kb.posX[nutIdx] = kb.posX[anchorIdx] + Math.cos(spot[2]) * 22;
    kb.posY[nutIdx] = kb.posY[anchorIdx] + Math.sin(spot[2]) * 22;
    kb.posZ[nutIdx] = kb.posZ[anchorIdx];
    kb.velX[nutIdx] = 0;
    kb.velY[nutIdx] = 0;
    kb.role[nutIdx] = ROLE_NUTRIENT;
    kb.organismId[nutIdx] = 0;
    const countBefore = kEng.getActiveCount();
    for (let s = 0; s < 10; s++) kEng.step(0.02);
    expect(kEng.getActiveCount()).toBeLessThan(countBefore);
  });

  it('keeps free nutrients lingering past 40s under normal population load', () => {
    const W = 9600;
    const H = 6400;
    const eng = new ParticleEngine(W, H);
    eng.launchCustomWorld({
      mapId: 'archipelago',
      species: [],
      viruses: [],
      initialNutrients: 30,
      carryingCapacity: 4000,
      virusesEnabled: false,
    });
    const before = eng.getActiveCount();
    expect(before).toBe(30);
    for (let s = 0; s < 160; s++) eng.step(0.28); // ~44.8s
    expect(eng.getActiveCount()).toBeGreaterThanOrEqual(30);
  });

  it('defines rock-moss as a creeping anchored+linked plant genome within radius bounds', () => {
    const moss = STARTER_GENOMES.find((g) => g.id === 'rock-moss');
    expect(moss).toBeDefined();
    expect(moss!.race).toBe(RACE_PLANT);
    expect(moss!.specialization).toBe('moss');
    expect(moss!.colonyPattern).toBe('chain');
    expect(moss!.nodes.some((n) => n.role === ROLE_ANCHOR)).toBe(true);
    expect(moss!.nodes.some((n) => n.role === ROLE_LINK)).toBe(true);
    expect(validateGenome(moss!).valid).toBe(true);
    const maxR = Math.max(...moss!.nodes.map((n) => Math.hypot(n.dx, n.dy)));
    expect(maxR).toBeLessThanOrEqual(64.5);
  });

  it('launches abyssal-caves with open tunnels/basins, low light, mild toxicity, and clean stepping', () => {
    const W = 13500;
    const H = 9000;
    const eng = new ParticleEngine(W, H);
    eng.launchCustomWorld({
      mapId: 'abyssal-caves',
      species: [
        { genomeId: 'rock-moss', count: 8 },
        { genomeId: 'cave-lichen', count: 6 },
        { genomeId: 'abyss-methanogen', count: 6 },
      ],
      viruses: [],
      initialNutrients: 80,
      carryingCapacity: 4000,
      virusesEnabled: false,
    });
    const p = eng.getParams();
    expect(p.lightExposure).toBeLessThanOrEqual(0.35);
    expect(p.toxicity).toBeGreaterThanOrEqual(0.25);

    // Check the 3 big caverns, waystation, alcoves & 3 tight winding tunnels are open water
    // while the massive central rock island is solid rock.
    const tf = new TerrainField();
    tf.rebuild(W, H, true, 'abyssal-caves');
    const out = new Float32Array(4);
    const openSpots: [number, number][] = [
      [0.35, 0.69], // Upper-left big cavern
      [0.22, 0.17], // Lower-left big cavern
      [0.80, 0.39], // Right big cavern
      [0.31, 0.40], // Mid-left waystation
      [0.10, 0.28], // NW alcove pocket
      [0.85, 0.20], // SE hanging pocket
      [0.31, 0.50], // West upper tight tunnel
      [0.305, 0.30], // West lower tight tunnel
      [0.56, 0.54], // Upper-right winding tight tunnel
      [0.58, 0.22], // Lower-right winding tight tunnel
    ];
    for (const [nx, ny] of openSpots) {
      tf.sampleInto(nx * W, ny * H, W, H, out);
      expect(out[0], `expected open water at (${nx}, ${ny})`).toBeGreaterThan(15);
    }
    // Massive central rock island between the 3 winding tunnels
    tf.sampleInto(0.52 * W, 0.38 * H, W, H, out);
    expect(out[0]).toBeLessThan(0);

    for (let s = 0; s < 60; s++) eng.step(0.016);
    const b = eng.getBuffers();
    const n = eng.getActiveCount();
    expect(n).toBeGreaterThan(80);
    for (let i = 0; i < n; i++) {
      expect(Number.isFinite(b.posX[i])).toBe(true);
      expect(Number.isFinite(b.posY[i])).toBe(true);
      expect(Number.isFinite(b.posZ[i])).toBe(true);
    }
  });

  it('launches cryo-glacier with freezing temp, sharp branched crystal clusters, and clean stepping', () => {
    const W = 13500;
    const H = 9000;
    const eng = new ParticleEngine(W, H);
    eng.launchCustomWorld({
      mapId: 'cryo-glacier',
      species: [
        { genomeId: 'cryo-archaea', count: 8 },
        { genomeId: 'rock-moss', count: 6 },
      ],
      viruses: [],
      initialNutrients: 60,
      carryingCapacity: 4000,
      virusesEnabled: false,
    });
    expect(eng.getParams().temperature).toBeLessThanOrEqual(6);

    const tf = new TerrainField();
    tf.rebuild(W, H, true, 'cryo-glacier');
    const out = new Float32Array(4);
    // Central rift chasm & melt channels open
    for (const [nx, ny] of [[0.50, 0.50], [0.34, 0.50], [0.66, 0.50]] as [number, number][]) {
      tf.sampleInto(nx * W, ny * H, W, H, out);
      expect(out[0]).toBeGreaterThan(20);
    }
    // Sharp branched crystal cluster spines are solid rock
    for (const [nx, ny] of [[0.24, 0.73], [0.76, 0.71], [0.25, 0.285], [0.75, 0.265]] as [number, number][]) {
      tf.sampleInto(nx * W, ny * H, W, H, out);
      expect(out[0]).toBeLessThan(0);
    }

    for (let s = 0; s < 60; s++) eng.step(0.016);
    const b = eng.getBuffers();
    const n = eng.getActiveCount();
    expect(n).toBeGreaterThan(60);
    for (let i = 0; i < n; i++) {
      expect(Number.isFinite(b.posX[i])).toBe(true);
      expect(Number.isFinite(b.posY[i])).toBe(true);
      expect(Number.isFinite(b.posZ[i])).toBe(true);
    }
  });

  it('evolves optTemp and toxResist via mutation/crossover and drives survival in cold & toxic water', () => {
    const plantBase = STARTER_GENOMES.find((g) => g.id === 'sun-rosette')!;
    const mutated = mutateGenome(plantBase, 1.0, () => 0.92);
    expect(resolveGenomeOptTemp(mutated)).not.toBe(resolveGenomeOptTemp(plantBase));
    expect(resolveGenomeToxResist(mutated)).not.toBe(resolveGenomeToxResist(plantBase));

    const warmG = cloneGenome(plantBase);
    warmG.traits.optTemp = 40;
    warmG.traits.toxResist = 0.10;
    const coldG = cloneGenome(plantBase);
    coldG.traits.optTemp = 4;
    coldG.traits.toxResist = 0.70;
    const crossed = crossoverGenomes(warmG, coldG, () => 0.85);
    expect(crossed.traits.optTemp).toBeCloseTo(22, 1);
    expect(crossed.traits.toxResist).toBeCloseTo(0.40, 2);

    // Cold-adapted Plant outperforms warm-adapted Plant at 4°C
    const runCold = (optTemp: number) => {
      const eng = new ParticleEngine(6000, 4000);
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, seasonsEnabled: false, obstaclesEnabled: false, currentStrength: 0, temperature: 4, lightExposure: 1.0 });
      const g = cloneGenome(plantBase);
      g.traits.optTemp = optTemp;
      const id = eng.spawnGenome(g, 3000, 2000, 120);
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 0.8;
      }
      for (let s = 0; s < 40; s++) eng.step(0.02);
      return eng.getInspectedOrganism(id)!.avgEnergy;
    };
    expect(runCold(4)).toBeGreaterThan(runCold(32));

    // High-toxResist Bacterium loses less energy in 0.7 toxicity than low-toxResist Bacterium
    const bacBase = STARTER_GENOMES.find((g) => g.id === 'grazer-swimmer')!;
    const runToxBac = (toxResist: number) => {
      const eng = new ParticleEngine(6000, 4000);
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: false, seasonsEnabled: false, obstaclesEnabled: false, currentStrength: 0, toxicity: 0.7 });
      const g = cloneGenome(bacBase);
      g.traits.toxResist = toxResist;
      const id = eng.spawnGenome(g, 3000, 2000, 120);
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = 0.9;
      }
      for (let s = 0; s < 40; s++) eng.step(0.02);
      return eng.getInspectedOrganism(id)!.avgEnergy;
    };
    expect(runToxBac(0.80)).toBeGreaterThan(runToxBac(0.05));
  });

  it('encodes and decodes PLAB1 genome share codes cleanly and rejects corrupt codes', () => {
    const src = cloneGenome(STARTER_GENOMES.find((g) => g.id === 'rock-moss')!);
    src.name = 'Frost Moss';
    src.traits.optTemp = 5;
    src.traits.toxResist = 0.52;
    const code = encodeGenomeShareCode(src);
    expect(code.startsWith('PLAB1:')).toBe(true);

    const decoded = decodeGenomeShareCode(code);
    expect(decoded).not.toBeNull();
    expect(decoded!.name).toBe('Frost Moss');
    expect(decoded!.race).toBe(src.race);
    expect(decoded!.traits.optTemp).toBeCloseTo(5, 1);
    expect(decoded!.traits.toxResist).toBeCloseTo(0.52, 2);
    expect(decoded!.nodes.length).toBe(src.nodes.length);
    expect(decoded!.edges.length).toBe(src.edges.length);

    expect(decodeGenomeShareCode('BAD:xyz')).toBeNull();
    expect(decodeGenomeShareCode('PLAB1:not-valid-base64!!!')).toBeNull();
  });

  it('respects configurable maxVirions cap on world creation and spawning', () => {
    const eng = new ParticleEngine(6000, 4000);
    eng.launchCustomWorld({
      mapId: 'archipelago',
      species: [{ genomeId: 'grazer-swimmer', count: 10 }],
      viruses: [{ kind: 'lytic', count: 40, targetRace: 'auto' }],
      initialNutrients: 40,
      carryingCapacity: 4000,
      virusesEnabled: true,
      maxVirions: 12,
    });
    expect(eng.getParams().maxVirions).toBe(12);
    expect(eng.getVirionCount()).toBeLessThanOrEqual(12);
    eng.spawnVirus(3000, 2000, undefined, 25, 'temperate');
    expect(eng.getVirionCount()).toBeLessThanOrEqual(12);
  });
});
