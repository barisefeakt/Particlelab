export const BG_BASE = '#16142B';
export const BG_VIGNETTE = '#0E0C1D';
export const BG_CENTER_GLOW = '#1F1B3A';
export const BG_AMBIENT_SPECK = '#2B2654';

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export interface SpeciesPaletteEntry {
  id: number;
  name: string;
  membraneHex: string;
  cytoplasmHex: string;
  nucleusHex: string;
  organelleHex: string;
  membraneRgb: [number, number, number];
  cytoplasmRgb: [number, number, number];
  nucleusRgb: [number, number, number];
  organelleRgb: [number, number, number];
}

interface RawSpeciesSpec {
  id: number;
  name: string;
  membraneHex: string;
  cytoplasmHex: string;
  nucleusHex: string;
  organelleHex: string;
}

const RAW_SPECIES: readonly RawSpeciesSpec[] = [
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
];

export const SPECIES_PALETTE: readonly SpeciesPaletteEntry[] = RAW_SPECIES.map((entry) => ({
  ...entry,
  membraneRgb: hexToRgb01(entry.membraneHex),
  cytoplasmRgb: hexToRgb01(entry.cytoplasmHex),
  nucleusRgb: hexToRgb01(entry.nucleusHex),
  organelleRgb: hexToRgb01(entry.organelleHex),
}));

export const BG_BASE_RGB = new Float32Array(hexToRgb01(BG_BASE));
export const BG_VIGNETTE_RGB = new Float32Array(hexToRgb01(BG_VIGNETTE));
export const BG_CENTER_GLOW_RGB = new Float32Array(hexToRgb01(BG_CENTER_GLOW));
export const BG_AMBIENT_SPECK_RGB = new Float32Array(hexToRgb01(BG_AMBIENT_SPECK));

export const SPECIES_MEMBRANE_RGB = new Float32Array(
  SPECIES_PALETTE.flatMap((s) => s.membraneRgb)
);
export const SPECIES_CYTOPLASM_RGB = new Float32Array(
  SPECIES_PALETTE.flatMap((s) => s.cytoplasmRgb)
);
export const SPECIES_NUCLEUS_RGB = new Float32Array(
  SPECIES_PALETTE.flatMap((s) => s.nucleusRgb)
);
export const SPECIES_ORGANELLE_RGB = new Float32Array(
  SPECIES_PALETTE.flatMap((s) => s.organelleRgb)
);

export interface RoleColorEntry {
  id: number;
  name: string;
  hex: string;
  rgb: [number, number, number];
}

const RAW_ROLE_COLORS: readonly { id: number; name: string; hex: string }[] = [
  { id: 0, name: 'Muscle', hex: '#FF9F1C' },
  { id: 1, name: 'Mouth', hex: '#FF4D94' },
  { id: 2, name: 'Membrane', hex: '#38E8FF' },
  { id: 3, name: 'Sensor', hex: '#80ED99' },
  { id: 4, name: 'Core', hex: '#C77DFF' },
  { id: 5, name: 'Nutrient', hex: '#FFE66D' },
  { id: 6, name: 'Armor', hex: '#FF5C8A' },
  { id: 7, name: 'Chloroplast', hex: '#64DFDF' },
  { id: 8, name: 'Chemosynth', hex: '#FF7A45' },
  { id: 9, name: 'Hypha', hex: '#D8B4FE' },
  { id: 10, name: 'Toxin', hex: '#22D3EE' },
  { id: 11, name: 'Root', hex: '#D9A066' },
  { id: 12, name: 'Link', hex: '#E2E8F0' },
  { id: 13, name: 'Vacuole', hex: '#FDE047' },
  { id: 14, name: 'Synapse', hex: '#F43F5E' },
];

export const ROLE_PALETTE: readonly RoleColorEntry[] = RAW_ROLE_COLORS.map((entry) => ({
  ...entry,
  rgb: hexToRgb01(entry.hex),
}));

export const ROLE_COLORS_RGB = new Float32Array(ROLE_PALETTE.flatMap((r) => r.rgb));

// Race-tinted building-material colors (exact same hue per race, brighter shade for Core)
// Indices 15..20 = Race Membrane (Plant, Archaea, Fungi, Bacteria, Protist, Fauna)
export const RACE_MEMBRANE_HEX: readonly string[] = [
  '#22C55E', // Plant: Emerald Green
  '#F97316', // Archaea: Volcanic Orange
  '#C084FC', // Fungi: Royal Violet
  '#38BDF8', // Bacteria: Electric Sky-Cyan
  '#FACC15', // Protist: Sunburst Yellow
  '#FB7185', // Fauna: Coral Rose
];

export const RACE_MEMBRANE_RGB = new Float32Array(
  RACE_MEMBRANE_HEX.flatMap((h) => hexToRgb01(h))
);

// Indices 21..26 = Race Core (Plant, Archaea, Fungi, Bacteria, Protist, Fauna)
export const RACE_CORE_HEX: readonly string[] = [
  '#86EFAC', // Plant Core
  '#FDBA74', // Archaea Core
  '#E9D5FF', // Fungi Core
  '#BAE6FD', // Bacteria Core
  '#FEF08A', // Protist Core
  '#FECDD3', // Fauna Core
];

export const DOT_PALETTE_HEX: readonly string[] = [
  ...ROLE_PALETTE.map((r) => r.hex),
  ...RACE_MEMBRANE_HEX,
  ...RACE_CORE_HEX,
];

export const DOT_PALETTE_RGB = new Float32Array(
  DOT_PALETTE_HEX.flatMap((hex) => hexToRgb01(hex))
);

/**
 * Resolves the dot color index into DOT_PALETTE_HEX / DOT_PALETTE_RGB (0..26).
 * In Ecosystem mode (useRoles=true), living organism building materials
 * (Membrane & Core) are tinted to the organism's race hue while functional
 * and foreign-exclusive roles retain their distinct role colors.
 */
export function resolveDotColorIndex(
  role: number,
  race: number,
  organismId: number,
  useRoles: boolean,
  typeSlot: number
): number {
  if (!useRoles) {
    return typeSlot < 0 ? 0 : typeSlot > 14 ? 14 : typeSlot;
  }
  if (organismId > 0 && race >= 0 && race < 6) {
    if (role === 2) return 15 + race; // ROLE_MEMBRANE
    if (role === 4) return 21 + race; // ROLE_CORE
  }
  return role < 0 ? 0 : role > 14 ? 14 : role;
}

/**
 * Common structural/behavioral organelles present across all races
 * (Muscle, Mouth, Sensor, Armor, Root/Anchor, Link). Slightly tinted toward
 * the owning race hue so species remain readable from afar while exclusive
 * and foreign endosymbiont organelles retain their pure vivid color.
 */
export function isCommonOrganelleRole(role: number): boolean {
  return (
    role === 0 ||
    role === 1 ||
    role === 3 ||
    role === 6 ||
    role === 11 ||
    role === 12
  );
}

/** Linearly blends two #RRGGBB hex colors (matches GLSL mix(a, b, t)). */
export function blendHex(hexA: string, hexB: string, t: number): string {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const [ar, ag, ab] = hexToRgb01(hexA);
  const [br, bg, bb] = hexToRgb01(hexB);
  const toHex = (v: number): string =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(ar + (br - ar) * k)}${toHex(ag + (bg - ag) * k)}${toHex(ab + (bb - ab) * k)}`;
}
