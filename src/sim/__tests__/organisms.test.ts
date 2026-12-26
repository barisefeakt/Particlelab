import { describe, expect, it } from 'vitest';
import { getArchetypeBlueprint } from '../organisms';
import { ParticleEngine } from '../engine';
import {
  type OrganismArchetypeId,
  ROLE_ARMOR,
  ROLE_CORE,
  ROLE_MOUTH,
  ROLE_NUTRIENT,
} from '../types';

function assertValidBonds(engine: ParticleEngine): void {
  const n = engine.getActiveCount();
  const bonds = engine.getBonds();
  for (let bi = 0; bi < bonds.activeCount; bi++) {
    expect(bonds.bondA[bi]).toBeGreaterThanOrEqual(0);
    expect(bonds.bondA[bi]).toBeLessThan(n);
    expect(bonds.bondB[bi]).toBeGreaterThanOrEqual(0);
    expect(bonds.bondB[bi]).toBeLessThan(n);
    expect(bonds.bondA[bi]).not.toBe(bonds.bondB[bi]);
    expect(Number.isFinite(bonds.restLen[bi])).toBe(true);
    expect(bonds.restLen[bi]).toBeGreaterThan(0);
  }
}

describe('Option B: Hybrid Bonded / Functional Particle Organisms', () => {
  it('spawns all 5 organism archetypes cleanly with valid bonds and survives 60 steps', () => {
    const engine = new ParticleEngine(3600, 2400);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(0); // clear if clamped (stays >= 1)
    engine.clearBonds();
    const archetypes: Array<Exclude<OrganismArchetypeId, 'nutrient-cloud'>> = [
      'swimmer',
      'predator',
      'producer',
      'worm',
      'reef',
    ];

    const startCount = engine.getActiveCount();
    let expectedAddedNodes = 0;
    let expectedEdges = 0;
    for (let i = 0; i < archetypes.length; i++) {
      const arch = archetypes[i];
      const bp = getArchetypeBlueprint(arch);
      const id = engine.spawnOrganism(arch, 600 + i * 350, 1200, 130);
      expect(id).toBeGreaterThan(0);
      expectedAddedNodes += bp.nodes.length;
      expectedEdges += bp.edges.length;
    }

    expect(engine.getActiveCount()).toBe(startCount + expectedAddedNodes);
    expect(engine.getBonds().activeCount).toBe(expectedEdges);
    assertValidBonds(engine);

    for (let frame = 0; frame < 60; frame++) {
      engine.step(1 / 60);
    }

    assertValidBonds(engine);
    const { width: W, height: H, depth: D } = engine.getWorldSize();
    const buffers = engine.getBuffers();
    for (let i = 0; i < engine.getActiveCount(); i++) {
      expect(Number.isFinite(buffers.posX[i])).toBe(true);
      expect(Number.isFinite(buffers.posY[i])).toBe(true);
      expect(Number.isFinite(buffers.posZ[i])).toBe(true);
      expect(buffers.posX[i]).toBeGreaterThanOrEqual(0);
      expect(buffers.posX[i]).toBeLessThanOrEqual(W);
      expect(buffers.posY[i]).toBeGreaterThanOrEqual(0);
      expect(buffers.posY[i]).toBeLessThanOrEqual(H);
      expect(buffers.posZ[i]).toBeGreaterThanOrEqual(0);
      expect(buffers.posZ[i]).toBeLessThanOrEqual(D);
    }
  });

  it('holds bonded pairs together and breaks bonds stretched past 3x restLen', () => {
    const engine = new ParticleEngine(3600, 2400);
    engine.loadPreset('ecosystem');
    engine.clearBonds();
    engine.spawnOrganism('swimmer', 1800, 1200, 135);
    const initialBonds = engine.getBonds().activeCount;
    expect(initialBonds).toBeGreaterThan(10);

    // Step 30 frames — organism should remain intact
    for (let s = 0; s < 30; s++) {
      engine.step(1 / 60);
    }
    expect(engine.getBonds().activeCount).toBeGreaterThan(initialBonds * 0.8);

    // Force-stretch one bonded pair past 3.0 * restLen and confirm it snaps cleanly
    const bonds = engine.getBonds();
    const a = bonds.bondA[0];
    const b = bonds.bondB[0];
    const rest = bonds.restLen[0];
    const buffers = engine.getBuffers();
    const beforeCount = bonds.activeCount;
    buffers.posX[b] = buffers.posX[a] + rest * 4.0;
    buffers.posY[b] = buffers.posY[a];
    buffers.posZ[b] = buffers.posZ[a];
    engine.step(1 / 60);
    expect(engine.getBonds().activeCount).toBeLessThan(beforeCount);
    assertValidBonds(engine);
  });

  it('lets a Mouth dot consume an adjacent free Nutrient dot and compacts bonds safely', () => {
    const engine = new ParticleEngine(3600, 2400);
    engine.loadPreset('ecosystem');
    engine.clearBonds();
    const orgId = engine.spawnOrganism('swimmer', 1800, 1200, 135);
    expect(orgId).toBeGreaterThan(0);

    // Find the mouth index in the newly spawned swimmer
    const buffers = engine.getBuffers();
    let mouthIdx = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.organismId[i] === orgId && buffers.type[i] === ROLE_MOUTH) {
        mouthIdx = i;
        break;
      }
    }
    expect(mouthIdx).toBeGreaterThanOrEqual(0);
    const initialEnergy = buffers.energy[mouthIdx];

    // Add a single free nutrient right next to the mouth (distance = 10 < 22)
    engine.spawnOrganism('nutrient-cloud', buffers.posX[mouthIdx] + 10, buffers.posY[mouthIdx], buffers.posZ[mouthIdx], 1);
    const nutIdx = engine.getActiveCount() - 1;
    buffers.posX[nutIdx] = buffers.posX[mouthIdx] + 10;
    buffers.posY[nutIdx] = buffers.posY[mouthIdx];
    buffers.posZ[nutIdx] = buffers.posZ[mouthIdx];
    buffers.type[nutIdx] = ROLE_NUTRIENT;
    buffers.organismId[nutIdx] = 0;

    const countBefore = engine.getActiveCount();
    engine.step(1 / 60);

    expect(engine.getActiveCount()).toBeLessThan(countBefore);
    // Mouth gained energy from eating (minus tiny basal metabolism)
    let foundMouthEnergy = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.organismId[i] === orgId && buffers.type[i] === ROLE_MOUTH) {
        foundMouthEnergy = buffers.energy[i];
        break;
      }
    }
    expect(foundMouthEnergy).toBeGreaterThan(initialEnergy + 0.3);
    assertValidBonds(engine);
  });

  it('buds a daughter organism when a Core dot has high energy and cooldown is ready', () => {
    const engine = new ParticleEngine(3600, 2400);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();
    const orgId = engine.spawnOrganism('producer', 1800, 1200, 135);
    const buffers = engine.getBuffers();

    // Boost energy on all dots of the producer (so bond equalization stays >= 1.55)
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.organismId[i] === orgId) {
        buffers.energy[i] = 1.95;
      }
    }
    const orgsBefore = engine.getOrganismCount();
    const particlesBefore = engine.getActiveCount();

    // Advance enough simulated seconds for initial cooldown (<=12s) to elapse
    let budded = false;
    for (let s = 0; s < 420; s++) {
      engine.step(0.033);
      if (engine.getOrganismCount() > orgsBefore && engine.getActiveCount() > particlesBefore) {
        budded = true;
        break;
      }
    }
    expect(budded).toBe(true);
    expect(engine.getOrganismCount()).toBeGreaterThan(orgsBefore);
    assertValidBonds(engine);

    // Ensure ROLE_CORE still exists in the world
    let coreFound = false;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.type[i] === ROLE_CORE) coreFound = true;
    }
    expect(coreFound).toBe(true);
  });

  it('keeps bond indices strictly valid after removeSpecies and setTotalParticles', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    expect(engine.getBonds().activeCount).toBeGreaterThan(100);

    engine.removeSpecies(2); // remove Membrane
    assertValidBonds(engine);

    engine.setTotalParticles(900);
    assertValidBonds(engine);

    engine.removeSpecies(0); // remove Muscle
    assertValidBonds(engine);
  });

  it('grabs a 3D region at a locked depth layer, carries bonded organisms intact, and stays safe during compaction', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();

    const nearOrg = engine.spawnOrganism('swimmer', 3000, 2000, 120);
    const farOrg = engine.spawnOrganism('producer', 3000, 2000, 240);
    expect(nearOrg).toBeGreaterThan(0);
    expect(farOrg).toBeGreaterThan(0);

    const buffers = engine.getBuffers();
    // Pick near depth layer (preferredZNorm = 120 / D)
    const D = engine.getWorldSize().depth;
    const grab = engine.beginGrab(3000, 2000, 90, 120 / D);
    expect(grab.count).toBeGreaterThanOrEqual(10);
    expect(Math.abs(grab.grabZ - 120)).toBeLessThan(25);
    expect(engine.isGrabbing()).toBe(true);

    // Every dot of the grabbed swimmer is included in the grab mask, while farOrg is left behind
    const mask = engine.getGrabMask();
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.organismId[i] === nearOrg) {
        expect(mask[i]).toBe(1);
      } else if (buffers.organismId[i] === farOrg) {
        expect(mask[i]).toBe(0);
      }
    }

    // Drag region by (+400, +300) and verify carried organism follows at constant depth
    engine.moveGrab(3400, 2300);
    for (let s = 0; s < 25; s++) {
      engine.step(0.016);
    }

    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let cnt = 0;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (buffers.organismId[i] === nearOrg) {
        sumX += buffers.posX[i];
        sumY += buffers.posY[i];
        sumZ += buffers.posZ[i];
        cnt++;
      }
    }
    expect(cnt).toBeGreaterThanOrEqual(10);
    expect(sumX / cnt).toBeGreaterThan(3250);
    expect(sumY / cnt).toBeGreaterThan(2150);
    expect(Math.abs(sumZ / cnt - grab.grabZ)).toBeLessThan(25);

    // Compaction while grabbing stays safe
    engine.removeSpecies(5); // remove Nutrient
    assertValidBonds(engine);

    engine.endGrab();
    expect(engine.isGrabbing()).toBe(false);
  });

  it('lets a Mouth siphon energy from rival organisms and Armor knocks back attackers', () => {
    const engine = new ParticleEngine(6000, 4000);
    engine.loadPreset('ecosystem');
    engine.setTotalParticles(1);
    engine.clearBonds();

    const attackerOrg = engine.spawnOrganism('predator', 2000, 2000, 135);
    const preyOrg = engine.spawnOrganism('producer', 2100, 2000, 135);
    const armorOrg = engine.spawnOrganism('reef', 2400, 2000, 135);

    const buffers = engine.getBuffers();
    let mouthIdx = -1;
    let preyCoreIdx = -1;
    let armorIdx = -1;
    for (let i = 0; i < engine.getActiveCount(); i++) {
      if (mouthIdx < 0 && buffers.organismId[i] === attackerOrg && buffers.type[i] === ROLE_MOUTH) {
        mouthIdx = i;
      }
      if (preyCoreIdx < 0 && buffers.organismId[i] === preyOrg && buffers.type[i] === ROLE_CORE) {
        preyCoreIdx = i;
      }
      if (armorIdx < 0 && buffers.organismId[i] === armorOrg && buffers.type[i] === ROLE_ARMOR) {
        armorIdx = i;
      }
    }
    expect(mouthIdx).toBeGreaterThanOrEqual(0);
    expect(preyCoreIdx).toBeGreaterThanOrEqual(0);
    expect(armorIdx).toBeGreaterThanOrEqual(0);

    // 1. Mouth siphons energy from rival core within siphonDist (38)
    buffers.posX[preyCoreIdx] = buffers.posX[mouthIdx] + 28;
    buffers.posY[preyCoreIdx] = buffers.posY[mouthIdx];
    buffers.posZ[preyCoreIdx] = buffers.posZ[mouthIdx];
    buffers.energy[preyCoreIdx] = 1.0;
    buffers.energy[mouthIdx] = 0.5;
    engine.step(0.02);
    expect(buffers.energy[preyCoreIdx]).toBeLessThan(1.0);
    expect(buffers.energy[mouthIdx]).toBeGreaterThan(0.5);

    // 2. Armor pushes attacker mouth away (-X when armor is at +X) in an isolated arena
    const armorEngine = new ParticleEngine(6000, 4000);
    armorEngine.loadPreset('ecosystem');
    armorEngine.setTotalParticles(1);
    armorEngine.clearBonds();
    const attacker2 = armorEngine.spawnOrganism('predator', 2000, 2000, 135);
    const armor2 = armorEngine.spawnOrganism('reef', 2600, 2000, 135);
    const ab = armorEngine.getBuffers();
    let m2 = -1;
    let a2 = -1;
    for (let i = 0; i < armorEngine.getActiveCount(); i++) {
      if (m2 < 0 && ab.organismId[i] === attacker2 && ab.type[i] === ROLE_MOUTH) m2 = i;
      if (a2 < 0 && ab.organismId[i] === armor2 && ab.type[i] === ROLE_ARMOR) a2 = i;
    }
    expect(m2).toBeGreaterThanOrEqual(0);
    expect(a2).toBeGreaterThanOrEqual(0);
    ab.posX[a2] = ab.posX[m2] + 28;
    ab.posY[a2] = ab.posY[m2];
    ab.posZ[a2] = ab.posZ[m2];
    ab.velX[m2] = 0;
    armorEngine.step(0.02);
    expect(ab.velX[m2]).toBeLessThan(0);
  });
});
