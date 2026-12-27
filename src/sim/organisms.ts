import { getStarterGenomeByArchetype } from './genome';
import { type OrganismArchetypeId } from './types';

export const ROLE_LABELS: readonly string[] = [
  'Muscle',
  'Mouth',
  'Membrane',
  'Sensor',
  'Core',
  'Nutrient',
  'Armor',
  'Chloroplast',
  'Chemosynth',
  'Hypha',
  'Toxin',
  'Root',
  'Link',
  'Vacuole',
  'Synapse',
];

export const ROLE_DESCRIPTIONS: readonly string[] = [
  'Propels bonded organisms along steering heading with wave beats.',
  'Absorbs free nutrients and siphons energy from rival organisms.',
  'Structural dot forming an organism’s body and spring lattice.',
  'Detects nearby food, prey, and threats to steer connected muscles.',
  'Stores/shares energy and buds a mutated daughter when full.',
  'Free-floating energy dot consumed by mouths and hyphae.',
  'Heavy defensive plate that knocks back attacking mouths.',
  'Plant exclusive: harvests light energy in Sunlit Shallows.',
  'Archaea exclusive: chemosynthesizes heat energy near Thermal Vents.',
  'Fungi exclusive: decomposes distant nutrients & dying biomass.',
  'Bacteria exclusive: boosts burst speed & siphoning against rivals.',
  'Latches onto rock/cave surfaces, extracts mineral-vein energy, and draws in wall-trapped nutrients (uprooted Plant/Fungi flora weaken).',
  'Locks physically with kin or same-race Link dots to form branching coral and multicellular colonies.',
  'Protist exclusive: engulfs nearby nutrients, cuts upkeep, and boosts endosymbiosis 3×.',
  'Fauna exclusive: amplifies sight, coordinated hunting lunges, and multicellular steering.',
];

export const ROLE_MASS: readonly number[] = [
  1.0,  // 0 Muscle
  1.0,  // 1 Mouth
  1.0,  // 2 Membrane
  0.9,  // 3 Sensor
  1.15, // 4 Core
  0.65, // 5 Nutrient
  1.9,  // 6 Armor
  1.05, // 7 Chloroplast
  1.10, // 8 Chemosynth
  0.95, // 9 Hypha
  0.95, // 10 Toxin
  1.4,  // 11 Root / Anchor
  1.15, // 12 Link (colonial adhesion junction)
  1.05, // 13 Vacuole (Protist phagocytosis)
  0.90, // 14 Synapse (Fauna neural coordination)
];

export interface BlueprintNode {
  dx: number;
  dy: number;
  dz: number;
  role: number;
}

export interface OrganismBlueprint {
  id: Exclude<OrganismArchetypeId, 'nutrient-cloud'>;
  name: string;
  description: string;
  baseStiffness: number;
  nodes: readonly BlueprintNode[];
  edges: readonly (readonly [number, number, number])[];
}

export interface ArchetypeMeta {
  id: OrganismArchetypeId;
  label: string;
  shortLabel: string;
  description: string;
}

export const ARCHETYPE_LIST: readonly ArchetypeMeta[] = [
  {
    id: 'swimmer',
    label: 'Swimmer',
    shortLabel: '+ Swimmer',
    description: 'Bacteria grazer with sensor nose, mouth, toxin fin, and twin muscles.',
  },
  {
    id: 'predator',
    label: 'Predator',
    shortLabel: '+ Predator',
    description: 'Bacteria apex hunter with twin jaws, armor shoulders, and toxin spine.',
  },
  {
    id: 'producer',
    label: 'Producer',
    shortLabel: '+ Plant',
    description: 'Plant rosette with 5 Chloroplasts that thrive in Sunlit Shallows.',
  },
  {
    id: 'worm',
    label: 'Worm',
    shortLabel: '+ Worm',
    description: 'Segmented undulating crawler with sensor head and muscle links.',
  },
  {
    id: 'reef',
    label: 'Reef',
    shortLabel: '+ Reef',
    description: 'Armored Plant filter-feeder combining chloroplasts, mouths, and armor.',
  },
  {
    id: 'nutrient-cloud',
    label: 'Food Cloud',
    shortLabel: '+ Food',
    description: 'Cluster of free solar-gold nutrient dots.',
  },
];

export function getArchetypeBlueprint(
  id: Exclude<OrganismArchetypeId, 'nutrient-cloud'>
): OrganismBlueprint {
  const g = getStarterGenomeByArchetype(id);
  return {
    id,
    name: g.name,
    description: `${g.name} (${g.nodes.length} dots)`,
    baseStiffness: g.traits.stiffnessBase,
    nodes: g.nodes,
    edges: g.edges,
  };
}

export function getRoleName(slot: number): string {
  return ROLE_LABELS[slot] ?? `Role ${slot}`;
}
