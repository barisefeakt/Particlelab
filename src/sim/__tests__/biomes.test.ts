import { describe, expect, it } from 'vitest';
import {
  BIOME_CURRENT,
  BIOME_SHALLOWS,
  BIOME_TRENCH,
  BIOME_VENT,
  BiomeFieldGrid,
  buildBiomeMatrices,
  sampleBiomeWeights,
  sampleCurrentField,
} from '../biomes';
import { ParticleEngine } from '../engine';
import {
  MAX_TYPES,
  ROLE_CORE,
  ROLE_EMITTER,
  ROLE_MOUTH,
  ROLE_NUTRIENT,
} from '../types';

describe('Biomes, Per-Biome Interaction Tables & Stateful Biomechanics', () => {
  it('samples all 4 biome weights cleanly and builds a finite BiomeFieldGrid', () => {
    const grid = new BiomeFieldGrid();
    const seenBiomes = new Set<number>();
    for (let i = 0; i < grid.biomeId.length; i++) {
      seenBiomes.add(grid.biomeId[i]);
      expect(grid.lightMul[i]).toBeGreaterThan(0);
      expect(Number.isFinite(grid.viscMul[i])).toBe(true);
      expect(Number.isFinite(grid.forceMul[i])).toBe(true);
      expect(Number.isFinite(grid.currentMul[i])).toBe(true);
      expect(Number.isFinite(grid.lightGradX[i])).toBe(true);
      expect(Number.isFinite(grid.lightGradY[i])).toBe(true);
    }
    expect(seenBiomes.has(BIOME_SHALLOWS)).toBe(true);
    expect(seenBiomes.has(BIOME_TRENCH)).toBe(true);
    expect(seenBiomes.has(BIOME_VENT)).toBe(true);
    expect(seenBiomes.has(BIOME_CURRENT)).toBe(true);

    const w = sampleBiomeWeights(0.22, 0.76);
    expect(w[0] + w[1] + w[2] + w[3]).toBeCloseTo(1, 5);
    expect(w[BIOME_SHALLOWS]).toBeGreaterThan(w[BIOME_TRENCH]);

    const [fx, fy] = sampleCurrentField(0.48, 0.22, 1.5);
    expect(Number.isFinite(fx)).toBe(true);
    expect(Number.isFinite(fy)).toBe(true);
  });

  it('produces distinct biome-specific interaction tables from the base matrix', () => {
    const base = new Float32Array(MAX_TYPES * MAX_TYPES);
    base[ROLE_MOUTH * MAX_TYPES + ROLE_CORE] = 0.2;
    base[ROLE_NUTRIENT * MAX_TYPES + ROLE_NUTRIENT] = 0.1;

    const slots = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    const out = Array.from({ length: 4 }, () => new Float32Array(MAX_TYPES * MAX_TYPES));
    buildBiomeMatrices(base, 8, slots, out);

    // Trench increases predation (Mouth -> Core) compared to Shallows
    expect(out[BIOME_TRENCH][ROLE_MOUTH * MAX_TYPES + ROLE_CORE]).toBeGreaterThan(
      out[BIOME_SHALLOWS][ROLE_MOUTH * MAX_TYPES + ROLE_CORE]
    );
    // Shallows boosts nutrient clumping compared to baseline
    expect(out[BIOME_SHALLOWS][ROLE_NUTRIENT * MAX_TYPES + ROLE_NUTRIENT]).toBeGreaterThan(0.1);
    // Vents amplify non-zero values
    expect(out[BIOME_VENT][ROLE_MOUTH * MAX_TYPES + ROLE_CORE]).toBeCloseTo(0.25, 5);
    // Jet Stream keeps baseline values
    expect(out[BIOME_CURRENT][ROLE_MOUTH * MAX_TYPES + ROLE_CORE]).toBeCloseTo(0.2, 5);
  });

  it('generates more Emitter energy in Sunlit Shallows than in Abyssal Trench', () => {
    const engineShallows = new ParticleEngine(6000, 4000);
    const engineTrench = new ParticleEngine(6000, 4000);

    for (const eng of [engineShallows, engineTrench]) {
      eng.loadPreset('ecosystem');
      eng.setTotalParticles(1);
      eng.clearBonds();
      eng.updateParams({ biomesEnabled: true, currentStrength: 0 });
    }

    // Shallows zone at (0.22, 0.76); Trench zone at (0.76, 0.74)
    const idS = engineShallows.spawnOrganism('producer', 0.22 * 6000, 0.76 * 4000, 120);
    const idT = engineTrench.spawnOrganism('producer', 0.76 * 6000, 0.74 * 4000, 120);
    expect(idS).toBeGreaterThan(0);
    expect(idT).toBeGreaterThan(0);

    const setEmitterEnergy = (eng: ParticleEngine, id: number, val: number) => {
      const b = eng.getBuffers();
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id) b.energy[i] = val;
      }
    };
    const avgEnergy = (eng: ParticleEngine, id: number) => {
      const b = eng.getBuffers();
      let sum = 0;
      let cnt = 0;
      for (let i = 0; i < eng.getActiveCount(); i++) {
        if (b.organismId[i] === id && (b.type[i] === ROLE_EMITTER || b.type[i] === ROLE_CORE)) {
          sum += b.energy[i];
          cnt++;
        }
      }
      return sum / Math.max(1, cnt);
    };

    setEmitterEnergy(engineShallows, idS, 0.8);
    setEmitterEnergy(engineTrench, idT, 0.8);

    for (let s = 0; s < 30; s++) {
      engineShallows.step(0.02);
      engineTrench.step(0.02);
    }

    expect(avgEnergy(engineShallows, idS)).toBeGreaterThan(avgEnergy(engineTrench, idT));
  });

  it('transitions stateful AI (hunting & fleeing) and supports click-to-inspect', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();
    engine.updateParams({ biomesEnabled: true, currentStrength: 0 });

    const predId = engine.spawnOrganism('predator', 2000, 2000, 120);
    const preyId = engine.spawnOrganism('swimmer', 2085, 2000, 120);

    // Ensure swimmer's Sensor is deterministically within threat-detection range (<110) of predator's Mouth
    const b = engine.getBuffers();
    let predMouth = -1;
    let preySensor = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (predMouth < 0 && b.organismId[i] === predId && b.type[i] === ROLE_MOUTH) predMouth = i;
      if (preySensor < 0 && b.organismId[i] === preyId && b.type[i] === 3) preySensor = i;
    }
    expect(predMouth).toBeGreaterThanOrEqual(0);
    expect(preySensor).toBeGreaterThanOrEqual(0);
    b.posX[preySensor] = b.posX[predMouth] + 55;
    b.posY[preySensor] = b.posY[predMouth];
    b.posZ[preySensor] = b.posZ[predMouth];

    for (let s = 0; s < 4; s++) {
      engine.step(0.016);
    }

    const predInfo = engine.getInspectedOrganism(predId);
    const preyInfo = engine.getInspectedOrganism(preyId);
    expect(predInfo).not.toBeNull();
    expect(preyInfo).not.toBeNull();
    expect(predInfo?.aiState).toBe('hunting');
    expect(preyInfo?.aiState).toBe('fleeing');

    const picked = engine.pickOrganismAt(predInfo!.centerX, predInfo!.centerY, 80, 0.5);
    expect(picked).toBe(predId);
  });
});
