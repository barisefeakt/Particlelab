import { describe, expect, it } from 'vitest';
import {
  BG_AMBIENT_SPECK,
  BG_BASE,
  BG_CENTER_GLOW,
  BG_VIGNETTE,
  SPECIES_PALETTE,
} from '../config/palette';
import { DEFAULT_OPTICS_PARAMS, PRESETS } from '../config/presets';
import { computeDepthMetrics, sortParticlesByZ } from '../render/renderer';
import { ParticleEngine } from '../sim/engine';
import { MAX_PARTICLES, MAX_TYPES, MIN_TYPES } from '../sim/types';

describe('Gate 1 Black-Box Acceptance Suite', () => {
  it('matches all 8 species palette triads and background hex tokens from skills.md Section 3.1 verbatim', () => {
    expect(BG_BASE).toBe('#16142B');
    expect(BG_VIGNETTE).toBe('#0E0C1D');
    expect(BG_CENTER_GLOW).toBe('#1F1B3A');
    expect(BG_AMBIENT_SPECK).toBe('#2B2654');

    const expectedSpecies = [
      {
        id: 0,
        name: 'Coral Amber',
        membraneHex: '#FF9F1C',
        cytoplasmHex: '#FF5A36',
        nucleusHex: '#00B4FF',
        organelleHex: '#FFE066',
      },
      {
        id: 1,
        name: 'Hot Magenta',
        membraneHex: '#FF4D94',
        cytoplasmHex: '#D91E75',
        nucleusHex: '#38E8FF',
        organelleHex: '#FFB3D1',
      },
      {
        id: 2,
        name: 'Electric Cyan',
        membraneHex: '#38E8FF',
        cytoplasmHex: '#0096C7',
        nucleusHex: '#7AE582',
        organelleHex: '#CAF0F8',
      },
      {
        id: 3,
        name: 'Acid Lime',
        membraneHex: '#80ED99',
        cytoplasmHex: '#38B000',
        nucleusHex: '#FF6B6B',
        organelleHex: '#E9FF70',
      },
      {
        id: 4,
        name: 'Deep Violet',
        membraneHex: '#C77DFF',
        cytoplasmHex: '#7B2CBF',
        nucleusHex: '#FF9F1C',
        organelleHex: '#E0AAFF',
      },
      {
        id: 5,
        name: 'Solar Gold',
        membraneHex: '#FFE66D',
        cytoplasmHex: '#F4A261',
        nucleusHex: '#9D4EDD',
        organelleHex: '#FFF3B0',
      },
      {
        id: 6,
        name: 'Crimson Rose',
        membraneHex: '#FF5C8A',
        cytoplasmHex: '#C9184A',
        nucleusHex: '#4CC9F0',
        organelleHex: '#FFCCD5',
      },
      {
        id: 7,
        name: 'Aqua Mint',
        membraneHex: '#64DFDF',
        cytoplasmHex: '#2EC4B6',
        nucleusHex: '#FF5A36',
        organelleHex: '#B8F2E6',
      },
    ] as const;

    expect(SPECIES_PALETTE).toHaveLength(8);
    for (let i = 0; i < expectedSpecies.length; i++) {
      const actual = SPECIES_PALETTE[i];
      const expected = expectedSpecies[i];
      expect(actual.id).toBe(expected.id);
      expect(actual.name).toBe(expected.name);
      expect(actual.membraneHex).toBe(expected.membraneHex);
      expect(actual.cytoplasmHex).toBe(expected.cytoplasmHex);
      expect(actual.nucleusHex).toBe(expected.nucleusHex);
      expect(actual.organelleHex).toBe(expected.organelleHex);
    }
  });

  it('steps all 5 presets cleanly for 60 frames with finite state and Z strictly in [0, D]', () => {
    const expectedPresetNames = [
      'Living Ecosystem',
      'Hunters & Grazers',
      'Armored Reef',
      'Symbiosis (Physics)',
      'Micro-Swarm (Physics)',
    ];
    expect(PRESETS.map((p) => p.name)).toEqual(expectedPresetNames);

    for (const preset of PRESETS) {
      const engine = new ParticleEngine(3600, 2400);
      engine.loadPreset(preset.id);
      if (!preset.bioEnabled) {
        engine.setTotalParticles(600);
      }

      for (let frame = 0; frame < 60; frame++) {
        engine.step(1 / 60);
      }

      const activeCount = engine.getActiveCount();
      expect(activeCount).toBeGreaterThan(100);
      const { width: W, height: H, depth: D } = engine.getWorldSize();
      const buffers = engine.getBuffers();
      const numTypes = engine.getParams().numTypes;

      for (let i = 0; i < activeCount; i++) {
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

        expect(buffers.type[i]).toBeGreaterThanOrEqual(0);
        expect(buffers.type[i]).toBeLessThan(numTypes);
      }
    }
  });

  it('alters simulation forces immediately on real-time matrix edits without resetting particle state', () => {
    const engineA = new ParticleEngine(1280, 720);
    const engineB = new ParticleEngine(1280, 720);

    for (const eng of [engineA, engineB]) {
      eng.loadPreset('symbiosis');
      eng.updateParams({
        rMax: 100,
        beta: 0.3,
        forceStrength: 500,
        viscosity: 0.5,
        boundaryMode: 'wall',
        bioEnabled: false,
      });
      eng.setTotalParticles(2);
      const { depth: D } = eng.getWorldSize();
      const b = eng.getBuffers();
      b.type[0] = 0;
      b.type[1] = 1;
      b.posX[0] = 500;
      b.posY[0] = 500;
      b.posZ[0] = D * 0.5;
      b.posX[1] = 565; // d = 0.65 (peak interaction distance)
      b.posY[1] = 500;
      b.posZ[1] = D * 0.5;
      b.velX[0] = 12.5;
      b.velY[0] = -3.25;
      b.velZ[0] = 0;
      b.velX[1] = -7.5;
      b.velY[1] = 4.0;
      b.velZ[1] = 0;
    }

    // Real-time matrix edit: attraction in engineA vs repulsion in engineB
    engineA.setMatrixValue(0, 1, 1.0);
    engineB.setMatrixValue(0, 1, -1.0);

    // Positions & velocities must NOT have been reset by setMatrixValue
    expect(engineA.getBuffers().posX[0]).toBe(500);
    expect(engineA.getBuffers().posX[1]).toBe(565);
    expect(engineA.getBuffers().velX[0]).toBe(12.5);
    expect(engineA.getBuffers().velY[0]).toBe(-3.25);

    engineA.step(0.016);
    engineB.step(0.016);

    // Immediate next-step velocity must reflect attraction (+X) vs repulsion (-X)
    expect(engineA.getBuffers().velX[0]).toBeGreaterThan(engineB.getBuffers().velX[0]);
    expect(engineA.getBuffers().posX[0]).toBeGreaterThan(engineB.getBuffers().posX[0]);
  });

  it('preserves speciesSlots, valid type bounds, and totalParticles === activeCount across + (up to 8) and - (down to 1, middle & 0)', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis'); // 5 species -> slots [0, 1, 2, 3, 4]
    engine.setTotalParticles(400);

    while (engine.getParams().numTypes < MAX_TYPES) {
      engine.addSpecies(50);
    }
    expect(engine.getParams().numTypes).toBe(MAX_TYPES);
    expect(engine.getParams().totalParticles).toBe(engine.getActiveCount());
    expect(engine.getActiveCount()).toBe(550);

    // Attempt + past 8 is a no-op
    engine.addSpecies(50);
    expect(engine.getParams().numTypes).toBe(MAX_TYPES);
    expect(engine.getParams().totalParticles).toBe(engine.getActiveCount());

    const initialSlots = Array.from(engine.getSpeciesSlots().slice(0, MAX_TYPES));
    expect(initialSlots).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

    // Remove middle species 1
    engine.removeSpecies(1);
    expect(engine.getParams().numTypes).toBe(7);
    expect(engine.getParams().totalParticles).toBe(engine.getActiveCount());

    let snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snap.speciesSlots).toEqual([0, 2, 3, 4, 5, 6, 7]);
    expect(snap.typeCounts.reduce((a, b) => a + b, 0)).toBe(engine.getActiveCount());

    // Remove species 0
    engine.removeSpecies(0);
    expect(engine.getParams().numTypes).toBe(6);
    expect(engine.getParams().totalParticles).toBe(engine.getActiveCount());

    snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snap.speciesSlots).toEqual([2, 3, 4, 5, 6, 7]);
    expect(snap.typeCounts.reduce((a, b) => a + b, 0)).toBe(engine.getActiveCount());

    const buffers = engine.getBuffers();
    for (let i = 0; i < engine.getActiveCount(); i++) {
      expect(buffers.type[i]).toBeGreaterThanOrEqual(0);
      expect(buffers.type[i]).toBeLessThan(6);
    }

    // Adding a species after removing 0 and 1 reuses lowest freed palette slot (0)
    engine.addSpecies(30);
    snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(snap.params.numTypes).toBe(7);
    expect(snap.speciesSlots).toEqual([2, 3, 4, 5, 6, 7, 0]);
    expect(snap.params.totalParticles).toBe(engine.getActiveCount());

    // Remove down to MIN_TYPES = 1
    while (engine.getParams().numTypes > MIN_TYPES) {
      engine.removeSpecies(0);
      const count = engine.getActiveCount();
      const numTypes = engine.getParams().numTypes;
      expect(engine.getParams().totalParticles).toBe(count);
      for (let i = 0; i < count; i++) {
        expect(buffers.type[i]).toBeGreaterThanOrEqual(0);
        expect(buffers.type[i]).toBeLessThan(numTypes);
      }
    }
    expect(engine.getParams().numTypes).toBe(1);
    expect(engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60).speciesSlots).toEqual([0]);

    // Attempt - below 1 is a no-op
    engine.removeSpecies(0);
    expect(engine.getParams().numTypes).toBe(1);
    expect(engine.getParams().totalParticles).toBe(engine.getActiveCount());
  });

  it('scales totalParticles proportionally without erasing newly added species', () => {
    const engine = new ParticleEngine(1280, 720);
    engine.loadPreset('symbiosis'); // 5 species
    engine.setTotalParticles(500); // 100 per species
    engine.addSpecies(100); // 6th species with 100 particles -> 600 total

    engine.setTotalParticles(300);
    let snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(engine.getActiveCount()).toBe(300);
    expect(snap.params.totalParticles).toBe(300);
    expect(snap.typeCounts).toEqual([50, 50, 50, 50, 50, 50]);

    engine.setTotalParticles(1200);
    snap = engine.getSnapshot(DEFAULT_OPTICS_PARAMS, 60);
    expect(engine.getActiveCount()).toBe(1200);
    expect(snap.params.totalParticles).toBe(1200);
    expect(snap.typeCounts).toEqual([200, 200, 200, 200, 200, 200]);
  });

  it('maintains back-to-front Z sort ordering and continuous DoF optical hierarchy', () => {
    const n = 500;
    const worldDepth = 270;
    const posZ = new Float32Array(MAX_PARTICLES);
    const outIndices = new Int32Array(MAX_PARTICLES);
    const tempIndices = new Int32Array(MAX_PARTICLES);
    const keys = new Uint16Array(MAX_PARTICLES);
    const hist = new Int32Array(256);

    for (let i = 0; i < n; i++) {
      posZ[i] = ((n - 1 - i) / (n - 1)) * worldDepth;
    }

    sortParticlesByZ(posZ, n, worldDepth, outIndices, tempIndices, keys, hist);

    for (let k = 1; k < n; k++) {
      expect(posZ[outIndices[k]]).toBeGreaterThanOrEqual(posZ[outIndices[k - 1]]);
    }

    expect(DEFAULT_OPTICS_PARAMS.focalDepth).toBeCloseTo(0.90, 5);
    const midPlaneOptics = { ...DEFAULT_OPTICS_PARAMS, focalDepth: 0.5 };
    const far = computeDepthMetrics(0.0, midPlaneOptics);
    const focal = computeDepthMetrics(0.5, midPlaneOptics);
    const near = computeDepthMetrics(1.0, midPlaneOptics);

    // Apparent size increases monotonically from far -> focal -> near
    expect(far.scale).toBeLessThan(focal.scale);
    expect(focal.scale).toBeLessThan(near.scale);

    // Deep particles are dimmer (higher fog) than focal & near
    expect(far.fog).toBeGreaterThan(focal.fog);
    expect(focal.fog).toBeGreaterThanOrEqual(near.fog);

    // Focal particles are crispest (lowest dofBlur) and most shell-opaque
    expect(focal.dofBlur).toBeLessThan(far.dofBlur);
    expect(focal.dofBlur).toBeLessThan(near.dofBlur);
    expect(focal.alphaShell).toBeGreaterThan(near.alphaShell);

    // Near particles have semi-transparent shell while retaining prominent interior
    expect(near.alphaShell).toBeLessThan(0.4);
    expect(near.alphaInterior).toBeGreaterThan(near.alphaShell);
  });
});
