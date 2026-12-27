import {
  RACE_ANIMAL,
  RACE_ARCHAEA,
  RACE_BACTERIA,
  RACE_COUNT,
  RACE_FUNGI,
  RACE_PLANT,
  RACE_PROTIST,
  type RaceId,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_HYPHA,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
} from './types';

export interface RaceDefinition {
  id: RaceId;
  name: string;
  shortName: string;
  accentHex: string;
  exclusiveRole: number;
  exclusiveRoleName: string;
  foreignNutritionMul: number;
  summary: string;
}

export const RACES: readonly RaceDefinition[] = [
  {
    id: RACE_PLANT,
    name: 'Plants',
    shortName: 'Plant',
    accentHex: '#22C55E',
    exclusiveRole: ROLE_CHLOROPLAST,
    exclusiveRoleName: 'Chloroplast',
    foreignNutritionMul: 1.45,
    summary: 'Phototrophs — Chloroplasts harvest light in Sunlit Shallows.',
  },
  {
    id: RACE_ARCHAEA,
    name: 'Archaea',
    shortName: 'Archaea',
    accentHex: '#F97316',
    exclusiveRole: ROLE_CHEMOSYNTH,
    exclusiveRoleName: 'Chemosynth',
    foreignNutritionMul: 1.25,
    summary: 'Chemotrophs — Chemosynths thrive near Thermal Vents & dark depths.',
  },
  {
    id: RACE_FUNGI,
    name: 'Fungi',
    shortName: 'Fungi',
    accentHex: '#C084FC',
    exclusiveRole: ROLE_HYPHA,
    exclusiveRoleName: 'Hypha',
    foreignNutritionMul: 1.35,
    summary: 'Decomposers — Hyphae absorb distant nutrients & dying biomass.',
  },
  {
    id: RACE_BACTERIA,
    name: 'Bacteria',
    shortName: 'Bacteria',
    accentHex: '#38BDF8',
    exclusiveRole: ROLE_TOXIN,
    exclusiveRoleName: 'Toxin',
    foreignNutritionMul: 1.15,
    summary: 'Motile hunters — Toxin boosts bursts & siphoning against rivals.',
  },
  {
    id: RACE_PROTIST,
    name: 'Protists',
    shortName: 'Protist',
    accentHex: '#FACC15',
    exclusiveRole: ROLE_VACUOLE,
    exclusiveRoleName: 'Vacuole',
    foreignNutritionMul: 1.30,
    summary: 'Versatile eukaryotes — Vacuoles engulf distant nutrients & readily assimilate symbionts.',
  },
  {
    id: RACE_ANIMAL,
    name: 'Fauna',
    shortName: 'Fauna',
    accentHex: '#FB7185',
    exclusiveRole: ROLE_SYNAPSE,
    exclusiveRoleName: 'Synapse',
    foreignNutritionMul: 1.25,
    summary: 'Coordinated micro-fauna — Synapses amplify senses, lunges & multicellular movement.',
  },
];

// -1 = universal role (works for every race), 0..5 = native race for exclusive roles
export const ROLE_NATIVE_RACE: readonly number[] = [
  -1, // 0 Muscle
  -1, // 1 Mouth
  -1, // 2 Membrane
  -1, // 3 Sensor
  -1, // 4 Core
  -1, // 5 Nutrient
  -1, // 6 Armor
  RACE_PLANT,    // 7 Chloroplast
  RACE_ARCHAEA,  // 8 Chemosynth
  RACE_FUNGI,    // 9 Hypha
  RACE_BACTERIA, // 10 Toxin
  -1,            // 11 Root / Anchor (universal surface holdfast)
  -1,            // 12 Link (universal colonial adhesion junction)
  RACE_PROTIST,  // 13 Vacuole
  RACE_ANIMAL,   // 14 Synapse
];

export const DEFAULT_RACE_MATRIX: readonly (readonly number[])[] = [
  // Plt    Arc    Fng    Bac    Prt    Fna
  [-0.06,  0.02, -0.04, -0.10, -0.08, -0.14], // Plants keep gentle personal space
  [ 0.02, -0.04,  0.02, -0.08, -0.06, -0.12], // Archaea keep personal space near vents
  [ 0.08,  0.06, -0.05, -0.04,  0.06, -0.06], // Fungi gravitate toward plant/archaea/protist matter
  [ 0.24,  0.18,  0.18, -0.08,  0.16, -0.12], // Bacteria pursue other unicells, avoid large fauna
  [ 0.18,  0.06,  0.08,  0.28, -0.06, -0.14], // Protists graze bacteria & plants
  [ 0.34,  0.24,  0.20,  0.30,  0.32, -0.08], // Fauna actively hunt rival races
];

export function isRoleFunctionalForRace(role: number, race: number): boolean {
  const native = ROLE_NATIVE_RACE[role];
  if (native === undefined) return false;
  return native === -1 || native === race;
}

export function getExclusiveRoleBit(role: number): number {
  if (role === ROLE_CHLOROPLAST) return 1;
  if (role === ROLE_CHEMOSYNTH) return 2;
  if (role === ROLE_HYPHA) return 4;
  if (role === ROLE_TOXIN) return 8;
  if (role === ROLE_VACUOLE) return 16;
  if (role === ROLE_SYNAPSE) return 32;
  return 0;
}

export function isRoleFunctionalForOrganism(
  role: number,
  race: number,
  symbiontMask = 0
): boolean {
  if (isRoleFunctionalForRace(role, race)) return true;
  if (symbiontMask === 0) return false;
  return (getExclusiveRoleBit(role) & symbiontMask) !== 0;
}

export function countSymbiontBits(mask: number): number {
  let m = mask & 0x3f;
  let c = 0;
  while (m !== 0) {
    c += m & 1;
    m >>>= 1;
  }
  return c;
}

export function getSymbiontRoleNames(symbiontMask: number): string[] {
  const names: string[] = [];
  if ((symbiontMask & 1) !== 0) names.push('Chloroplast');
  if ((symbiontMask & 2) !== 0) names.push('Chemosynth');
  if ((symbiontMask & 4) !== 0) names.push('Hypha');
  if ((symbiontMask & 8) !== 0) names.push('Toxin');
  if ((symbiontMask & 16) !== 0) names.push('Vacuole');
  if ((symbiontMask & 32) !== 0) names.push('Synapse');
  return names;
}

export function getRoleNutritionYield(
  role: number,
  eaterRace: number,
  targetRace: number
): number {
  const native = ROLE_NATIVE_RACE[role];
  // Foreign exclusive role eaten by another race yields rich biomass bonus!
  if (native !== undefined && native >= 0 && native !== eaterRace) {
    return RACES[native]?.foreignNutritionMul ?? 1.25;
  }
  if (eaterRace !== targetRace && targetRace >= 0 && targetRace < RACE_COUNT) {
    return 1.1;
  }
  return 1.0;
}

export function getRaceName(race: number): string {
  return RACES[race]?.name ?? 'Unknown';
}

export function getRaceAllowedRoles(race: RaceId): number[] {
  return [0, 1, 2, 3, 4, 6, 11, 12, RACES[race].exclusiveRole];
}
