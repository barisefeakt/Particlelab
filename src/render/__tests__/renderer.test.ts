import { describe, expect, it } from 'vitest';
import bgVertSrc from '../shaders/bg.vert.glsl?raw';
import bgFragSrc from '../shaders/bg.frag.glsl?raw';
import speckVertSrc from '../shaders/speck.vert.glsl?raw';
import speckFragSrc from '../shaders/speck.frag.glsl?raw';
import hullVertSrc from '../shaders/hull.vert.glsl?raw';
import hullFragSrc from '../shaders/hull.frag.glsl?raw';
import biteVertSrc from '../shaders/bite.vert.glsl?raw';
import biteFragSrc from '../shaders/bite.frag.glsl?raw';
import bondVertSrc from '../shaders/bond.vert.glsl?raw';
import bondFragSrc from '../shaders/bond.frag.glsl?raw';
import cellVertSrc from '../shaders/cell.vert.glsl?raw';
import cellFragSrc from '../shaders/cell.frag.glsl?raw';
import virionVertSrc from '../shaders/virion.vert.glsl?raw';
import virionFragSrc from '../shaders/virion.frag.glsl?raw';
import { computeConvexHull2D, computeDepthMetrics, sortParticlesByZ } from '../renderer';
import { isCommonOrganelleRole, resolveDotColorIndex } from '../../config/palette';
import {
  MAX_PARTICLES,
  OpticsParams,
  RACE_ANIMAL,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_FUNGI,
  RACE_PLANT,
  RACE_PROTIST,
  ROLE_ANCHOR,
  ROLE_ARMOR,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_LINK,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
} from '../../sim/types';

const DEFAULT_OPTICS: OpticsParams = {
  focalDepth: 0.5,
  foregroundTransparency: 1.0,
  depthBlurIntensity: 1.0,
  cellRadius: 6.5,
  showBonds: true,
};

describe('sortParticlesByZ', () => {
  const outIndices = new Int32Array(MAX_PARTICLES);
  const tempIndices = new Int32Array(MAX_PARTICLES);
  const keys = new Uint16Array(MAX_PARTICLES);
  const hist = new Int32Array(256);

  it('handles n=0 and n=1 edge cases safely', () => {
    const posZ = new Float32Array(MAX_PARTICLES);
    outIndices.fill(-1);

    sortParticlesByZ(posZ, 0, 270, outIndices, tempIndices, keys, hist);
    expect(outIndices[0]).toBe(-1);

    posZ[0] = 120;
    sortParticlesByZ(posZ, 1, 270, outIndices, tempIndices, keys, hist);
    expect(outIndices[0]).toBe(0);
  });

  it('sorts random z values into monotonically non-decreasing order and preserves all indices', () => {
    const n = 2500;
    const worldDepth = 270;
    const posZ = new Float32Array(MAX_PARTICLES);

    // Deterministic LCG + out-of-range edge values
    let s = 123456789;
    for (let i = 0; i < n; i++) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      const u = s / 4294967296;
      if (i % 100 === 0) {
        posZ[i] = -10.5;
      } else if (i % 100 === 1) {
        posZ[i] = worldDepth + 15.25;
      } else {
        posZ[i] = u * worldDepth;
      }
    }

    sortParticlesByZ(posZ, n, worldDepth, outIndices, tempIndices, keys, hist);

    const seen = new Uint8Array(n);
    const invDepth = 65535 / worldDepth;
    let prevKey = -1;
    for (let k = 0; k < n; k++) {
      const idx = outIndices[k];
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(n);
      expect(seen[idx]).toBe(0);
      seen[idx] = 1;

      const raw = Math.floor(posZ[idx] * invDepth);
      const clampedKey = raw <= 0 ? 0 : raw >= 65535 ? 65535 : raw;
      expect(clampedKey).toBeGreaterThanOrEqual(prevKey);
      prevKey = clampedKey;
    }

    // Verify z<=0 particles appear at the front and z>=D particles appear at the end
    expect(posZ[outIndices[0]]).toBeLessThanOrEqual(0);
    expect(posZ[outIndices[n - 1]]).toBeGreaterThanOrEqual(worldDepth);
  });

  it('preserves relative order for identical z values (radix stability) and handles worldDepth=0', () => {
    const posZ = new Float32Array([50, 10, 50, 10, 50]);
    sortParticlesByZ(posZ, 5, 100, outIndices, tempIndices, keys, hist);
    expect(Array.from(outIndices.subarray(0, 5))).toEqual([1, 3, 0, 2, 4]);

    sortParticlesByZ(posZ, 5, 0, outIndices, tempIndices, keys, hist);
    expect(Array.from(outIndices.subarray(0, 5))).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('computeDepthMetrics', () => {
  it('matches spec anchor points at z=0, 0.5, 1.0 when focalDepth=0.50', () => {
    const far = computeDepthMetrics(0.0, DEFAULT_OPTICS);
    expect(far.scale).toBeCloseTo(0.45, 5);
    expect(far.fog).toBeCloseTo(0.65, 5);
    expect(far.bNear).toBeCloseTo(0.0, 5);
    expect(far.bFar).toBeCloseTo(0.15, 5);
    expect(far.dofBlur).toBeCloseTo(0.15, 5);
    expect(far.edgeSoft).toBeCloseTo(0.062, 5);
    expect(far.alphaShell).toBeCloseTo(0.85, 5);
    expect(far.alphaInterior).toBeCloseTo(0.35, 5);

    const mid = computeDepthMetrics(0.5, DEFAULT_OPTICS);
    expect(mid.scale).toBeCloseTo(0.45 + 1.4 * Math.pow(0.5, 1.15), 5);
    expect(mid.fog).toBeLessThan(0.02);
    expect(mid.bNear).toBeCloseTo(0.0, 5);
    expect(mid.bFar).toBeCloseTo(0.0, 5);
    expect(mid.dofBlur).toBeCloseTo(0.0, 5);
    expect(mid.edgeSoft).toBeCloseTo(0.02, 5);
    expect(mid.alphaShell).toBeCloseTo(0.95, 5);
    expect(mid.alphaInterior).toBeCloseTo(0.85, 5);

    const near = computeDepthMetrics(1.0, DEFAULT_OPTICS);
    expect(near.scale).toBeCloseTo(1.85, 5);
    expect(near.fog).toBeCloseTo(0.0, 5);
    expect(near.bNear).toBeCloseTo(1.0, 5);
    expect(near.bFar).toBeCloseTo(0.0, 5);
    expect(near.dofBlur).toBeCloseTo(0.65, 5);
    expect(near.edgeSoft).toBeCloseTo(0.202, 5);
    expect(near.alphaShell).toBeCloseTo(0.27, 5);
    expect(near.alphaInterior).toBeCloseTo(0.85 * 0.894, 4);
  });

  it('tracks focal racking (z_f=0.2 and z_f=0.8) and optics sliders correctly', () => {
    const nearFocus = computeDepthMetrics(0.2, {
      ...DEFAULT_OPTICS,
      focalDepth: 0.2,
    });
    expect(nearFocus.dofBlur).toBeCloseTo(0.0, 5);
    expect(nearFocus.alphaShell).toBeCloseTo(0.95, 5);

    const farFocus = computeDepthMetrics(0.8, {
      ...DEFAULT_OPTICS,
      focalDepth: 0.8,
    });
    expect(farFocus.dofBlur).toBeCloseTo(0.0, 5);
    expect(farFocus.fog).toBeLessThan(0.02);
    expect(farFocus.alphaShell).toBeCloseTo(0.95, 5);

    // Foreground transparency = 0 keeps foreground shell opaque
    const opaqueFg = computeDepthMetrics(1.0, {
      ...DEFAULT_OPTICS,
      foregroundTransparency: 0.0,
    });
    expect(opaqueFg.alphaShell).toBeCloseTo(0.95, 5);
    expect(opaqueFg.alphaInterior).toBeCloseTo(0.85, 5);

    // Depth blur intensity = 0 removes blur; intensity = 2 clamps <= 0.90
    const zeroBlur = computeDepthMetrics(1.0, {
      ...DEFAULT_OPTICS,
      depthBlurIntensity: 0.0,
    });
    expect(zeroBlur.dofBlur).toBe(0);
    expect(zeroBlur.edgeSoft).toBeCloseTo(0.02, 5);

    const maxBlur = computeDepthMetrics(1.0, {
      ...DEFAULT_OPTICS,
      depthBlurIntensity: 2.0,
    });
    expect(maxBlur.dofBlur).toBeCloseTo(0.9, 5);
  });
});

describe('GLSL shader source contracts', () => {
  const allShaders = [
    ['bg.vert.glsl', bgVertSrc],
    ['bg.frag.glsl', bgFragSrc],
    ['speck.vert.glsl', speckVertSrc],
    ['speck.frag.glsl', speckFragSrc],
    ['hull.vert.glsl', hullVertSrc],
    ['hull.frag.glsl', hullFragSrc],
    ['bite.vert.glsl', biteVertSrc],
    ['bite.frag.glsl', biteFragSrc],
    ['bond.vert.glsl', bondVertSrc],
    ['bond.frag.glsl', bondFragSrc],
    ['cell.vert.glsl', cellVertSrc],
    ['cell.frag.glsl', cellFragSrc],
    ['virion.vert.glsl', virionVertSrc],
    ['virion.frag.glsl', virionFragSrc],
  ] as const;

  it('uses GLSL ES 3.00 and has zero external texture or image fetches', () => {
    for (const [name, src] of allShaders) {
      expect(src.trimStart().startsWith('#version 300 es'), name).toBe(true);
      expect(src).not.toMatch(/\bsampler2D\b/);
      expect(src).not.toMatch(/\btexture\s*\(/);
      expect(src).not.toMatch(/https?:\/\//i);
      expect(src).not.toMatch(/data:image/i);
    }
  });

  it('enforces background, speck, and direct particle dot shader contracts', () => {
    expect(bgFragSrc).toContain('uBgBase');
    expect(bgFragSrc).toContain('uBgCenterGlow');
    expect(bgFragSrc).toContain('uBgVignette');
    expect(bgFragSrc).toContain('uCamPos');
    expect(bgFragSrc).toContain('uViewSize');
    expect(bgFragSrc).toContain('uIsWrap');
    expect(bgFragSrc).toContain('uBiomesEnabled');
    expect(bgFragSrc).toContain('uBiomeZones');
    expect(bgFragSrc).toContain('uEnvParams');
    expect(bgFragSrc).toContain('uObstaclesEnabled');
    expect(bgFragSrc).toContain('uMapId');
    expect(bgFragSrc).toContain('uTerrainSegA');
    expect(bgFragSrc).toContain('uHighlightRace');
    expect(bgFragSrc).toContain('uMapId > 1.5');
    expect(bgFragSrc).toContain('uMapId > 2.5');
    expect(bgFragSrc).not.toContain('seepHalo');
    expect(bgFragSrc).toContain('gridFade');
    expect(bgFragSrc).toContain('outerSdf');

    expect(speckFragSrc).toContain('uSpeckColor * alpha');
    expect(speckVertSrc).toContain('uCamPos');
    expect(speckVertSrc).toContain('uViewSize');

    expect(cellVertSrc).toContain('0.45 + 1.40 * pow(max(z, 1e-6), 1.15)');
    expect(cellVertSrc).toContain('1.65');
    expect(cellVertSrc).toContain('aHighlight');
    expect(cellVertSrc).toContain('aRaceTint');
    expect(cellVertSrc).toContain('vRaceTint');
    expect(cellVertSrc).toContain('uCamPos');
    expect(cellVertSrc).toContain('uViewSize');
    expect(cellVertSrc).toContain('uIsWrap');
    expect(cellVertSrc).not.toContain('uMinDotRadius');
    expect(cellVertSrc).toContain('float worldRadius = uCellRadius * scale;');

    expect(bondVertSrc).toContain('uCamPos');
    expect(bondVertSrc).toContain('uViewSize');
    expect(bondFragSrc).toContain('uFocalDepth');

    expect(hullVertSrc).toContain('uCamPos');
    expect(hullVertSrc).toContain('uViewSize');
    expect(hullVertSrc).toContain('aEdge');
    expect(hullVertSrc).toContain('aFlash');
    expect(hullFragSrc).toContain('uRaceColors');
    expect(hullFragSrc).toContain('uHighlightRace');
    expect(hullFragSrc).toContain('fwidth');

    expect(biteVertSrc).toContain('aBurstMeta');
    expect(biteVertSrc).toContain('uCamPos');
    expect(biteFragSrc).toContain('fwidth');

    expect(virionVertSrc).toContain('aVirionMeta');
    expect(virionVertSrc).toContain('uCamPos');
    expect(virionFragSrc).toContain('uRaceColors');
    expect(virionFragSrc).toContain('uHighlightRace');
    expect(virionFragSrc).toContain('fwidth');

    // Outer glow halo & bio-mode dimming removed; 3D DoF optics, bite flash & grab highlight present
    expect(cellFragSrc).not.toContain('glowFalloff');
    expect(cellFragSrc).not.toContain('glowA');
    expect(cellFragSrc).not.toContain('idleFade');
    expect(cellFragSrc).not.toContain('totalFog');
    expect(cellFragSrc).toContain('uMembraneColors[27]');
    expect(cellFragSrc).toContain('uRaceColors[6]');
    expect(cellFragSrc).toContain('uHighlightRace');
    expect(cellFragSrc).toContain('vRaceTint');
    expect(cellFragSrc).toContain('fwidth(distRaw)');
    expect(cellFragSrc).toContain('vHighlight');
    expect(cellFragSrc).toContain('vHighlight > 1.5');
    expect(cellFragSrc).toContain('quadMask');
    expect(cellFragSrc).toContain('1.0 - smoothstep(1.30, 1.65, distRaw)');
    expect(cellFragSrc).toContain('dotCov');
    expect(cellFragSrc).toContain('alphaShell');
    expect(cellFragSrc).toContain('dofBlur');
    expect(cellFragSrc).toContain('edgeSoft');
    expect(cellFragSrc).toContain('finalDotCol * dotA');
  });
});

describe('resolveDotColorIndex', () => {
  it('tints only structural building materials (Membrane & Core) to race hue on living organisms', () => {
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_PLANT, 42, true, 2)).toBe(15);
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_ARCHAEA, 42, true, 2)).toBe(16);
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_FUNGI, 42, true, 2)).toBe(17);
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_BACTERIA, 42, true, 2)).toBe(18);
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_PROTIST, 42, true, 2)).toBe(19);
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_ANIMAL, 42, true, 2)).toBe(20);

    expect(resolveDotColorIndex(ROLE_CORE, RACE_PLANT, 42, true, 4)).toBe(21);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_ARCHAEA, 42, true, 4)).toBe(22);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_FUNGI, 42, true, 4)).toBe(23);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_BACTERIA, 42, true, 4)).toBe(24);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_PROTIST, 42, true, 4)).toBe(25);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_ANIMAL, 42, true, 4)).toBe(26);

    // Functional and foreign-exclusive roles retain their distinct role colors
    expect(resolveDotColorIndex(ROLE_MOUTH, RACE_BACTERIA, 42, true, 1)).toBe(ROLE_MOUTH);
    expect(resolveDotColorIndex(ROLE_MUSCLE, RACE_FUNGI, 42, true, 0)).toBe(ROLE_MUSCLE);
    expect(resolveDotColorIndex(ROLE_ARMOR, RACE_ARCHAEA, 42, true, 6)).toBe(ROLE_ARMOR);
    expect(resolveDotColorIndex(ROLE_ANCHOR, RACE_PLANT, 42, true, 2)).toBe(ROLE_ANCHOR);
    expect(resolveDotColorIndex(ROLE_LINK, RACE_PLANT, 42, true, 2)).toBe(ROLE_LINK);
    expect(resolveDotColorIndex(ROLE_CHLOROPLAST, RACE_BACTERIA, 42, true, 7)).toBe(ROLE_CHLOROPLAST);
    expect(resolveDotColorIndex(ROLE_TOXIN, RACE_PLANT, 42, true, 10)).toBe(ROLE_TOXIN);
    expect(resolveDotColorIndex(ROLE_VACUOLE, RACE_PROTIST, 42, true, 13)).toBe(ROLE_VACUOLE);
    expect(resolveDotColorIndex(ROLE_SYNAPSE, RACE_ANIMAL, 42, true, 14)).toBe(ROLE_SYNAPSE);

    // Free particles (organismId === 0) stay untinted base role colors
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_PLANT, 0, true, 2)).toBe(ROLE_MEMBRANE);
    expect(resolveDotColorIndex(ROLE_CORE, RACE_BACTERIA, 0, true, 4)).toBe(ROLE_CORE);

    // Classic Physics mode (useRoles === false) uses species typeSlot
    expect(resolveDotColorIndex(ROLE_MEMBRANE, RACE_PLANT, 0, false, 3)).toBe(3);

    // Common organelles get subtle race-hue tinting; Membrane/Core/Exclusives do not
    expect(isCommonOrganelleRole(ROLE_MUSCLE)).toBe(true);
    expect(isCommonOrganelleRole(ROLE_MOUTH)).toBe(true);
    expect(isCommonOrganelleRole(ROLE_ARMOR)).toBe(true);
    expect(isCommonOrganelleRole(ROLE_ANCHOR)).toBe(true);
    expect(isCommonOrganelleRole(ROLE_LINK)).toBe(true);
    expect(isCommonOrganelleRole(ROLE_MEMBRANE)).toBe(false);
    expect(isCommonOrganelleRole(ROLE_CORE)).toBe(false);
    expect(isCommonOrganelleRole(ROLE_CHLOROPLAST)).toBe(false);
    expect(isCommonOrganelleRole(ROLE_TOXIN)).toBe(false);
    expect(isCommonOrganelleRole(ROLE_VACUOLE)).toBe(false);
    expect(isCommonOrganelleRole(ROLE_SYNAPSE)).toBe(false);
  });
});

describe('computeConvexHull2D', () => {
  const orderScratch = new Int32Array(32);
  const outHullIdx = new Int32Array(64);

  it('returns the 4 outer corners for a square containing an interior dot', () => {
    const px = new Float32Array([0, 10, 10, 0, 5]);
    const py = new Float32Array([0, 0, 10, 10, 5]);
    const hLen = computeConvexHull2D(px, py, 5, orderScratch, outHullIdx);
    expect(hLen).toBe(4);
    const hullSet = new Set(Array.from(outHullIdx.subarray(0, hLen)));
    expect(hullSet.has(4)).toBe(false);
    expect(hullSet.has(0) && hullSet.has(1) && hullSet.has(2) && hullSet.has(3)).toBe(true);
  });

  it('returns 3 vertices for a triangle and 0 for collinear or <3 points', () => {
    const triX = new Float32Array([0, 20, 8]);
    const triY = new Float32Array([0, 0, 15]);
    expect(computeConvexHull2D(triX, triY, 3, orderScratch, outHullIdx)).toBe(3);

    const colX = new Float32Array([0, 5, 10, 15]);
    const colY = new Float32Array([0, 5, 10, 15]);
    expect(computeConvexHull2D(colX, colY, 4, orderScratch, outHullIdx)).toBe(0);

    const twoX = new Float32Array([0, 5]);
    const twoY = new Float32Array([0, 5]);
    expect(computeConvexHull2D(twoX, twoY, 2, orderScratch, outHullIdx)).toBe(0);
  });
});
