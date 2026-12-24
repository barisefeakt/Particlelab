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
