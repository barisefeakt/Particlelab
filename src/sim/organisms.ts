import {
  type OrganismArchetypeId,
  ROLE_ARMOR,
  ROLE_CORE,
  ROLE_EMITTER,
  ROLE_MEMBRANE,
  ROLE_MOUTH,
  ROLE_MUSCLE,
  ROLE_NUTRIENT,
  ROLE_SENSOR,
} from './types';

export const ROLE_LABELS: readonly string[] = [
  'Muscle',
  'Mouth',
  'Membrane',
  'Sensor',
  'Core',
  'Nutrient',
  'Armor',
  'Emitter',
];

export const ROLE_DESCRIPTIONS: readonly string[] = [
  'Propels bonded organisms along steering or swim heading.',
  'Absorbs free nutrients and siphons energy from rival organisms.',
  'Structural dot forming an organism’s body and spring lattice.',
  'Detects nearby food, prey, and threats to steer connected muscles.',
  'Stores/shares energy and buds a daughter organism when full.',
  'Free-floating energy dot consumed by mouths and shed by emitters.',
  'Heavy defensive plate that knocks back attacking mouths.',
  'Autotroph producer that generates energy and sheds nutrient dots.',
];

export const ROLE_MASS: readonly number[] = [
  1.0,  // Muscle
  1.0,  // Mouth
  1.0,  // Membrane
  0.9,  // Sensor
  1.15, // Core
  0.65, // Nutrient
  1.9,  // Armor
  1.05, // Emitter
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
    description: 'Agile 10-dot grazer with sensor nose, mouth, core, and twin muscle tail.',
  },
  {
    id: 'predator',
    label: 'Predator',
    shortLabel: '+ Predator',
    description: '13-dot chevron hunter with twin jaws, armor shoulders, and twin thrusters.',
  },
  {
    id: 'producer',
    label: 'Producer',
    shortLabel: '+ Producer',
    description: '9-dot autotroph rosette that builds energy and sheds nutrient dots.',
  },
  {
    id: 'worm',
    label: 'Worm',
    shortLabel: '+ Worm',
    description: '12-dot cross-braced undulating crawler with mouth head and muscle segments.',
  },
  {
    id: 'reef',
    label: 'Reef',
    shortLabel: '+ Reef',
    description: '15-dot armored filter-feeder ring combining emitters, mouths, and armor.',
  },
  {
    id: 'nutrient-cloud',
    label: 'Food Cloud',
    shortLabel: '+ Food',
    description: 'Cluster of free solar-gold nutrient dots for grazers and producers.',
  },
];

const BLUEPRINTS: Record<Exclude<OrganismArchetypeId, 'nutrient-cloud'>, OrganismBlueprint> = {
  // 10 dots: front sensor + mouth, mid core flanked by membrane, trailing twin muscle tail
  swimmer: {
    id: 'swimmer',
    name: 'Swimmer',
    description: 'Agile grazer with sensor nose, mouth, core, and twin muscle tail.',
    baseStiffness: 430,
    nodes: [
      { dx: 30, dy: 0, dz: 0, role: ROLE_SENSOR },      // 0 nose sensor
      { dx: 18, dy: 11, dz: 2, role: ROLE_MOUTH },      // 1 front mouth
      { dx: 18, dy: -11, dz: -2, role: ROLE_MEMBRANE }, // 2 front-right brace
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },         // 3 central core
      { dx: 0, dy: 19, dz: 3, role: ROLE_MEMBRANE },    // 4 left fin
      { dx: 0, dy: -19, dz: -3, role: ROLE_MEMBRANE },  // 5 right fin
      { dx: -16, dy: 10, dz: 1, role: ROLE_MEMBRANE },  // 6 rear left hub
      { dx: -16, dy: -10, dz: -1, role: ROLE_MEMBRANE },// 7 rear right hub
      { dx: -32, dy: 11, dz: 2, role: ROLE_MUSCLE },    // 8 left thruster
      { dx: -32, dy: -11, dz: -2, role: ROLE_MUSCLE },  // 9 right thruster
    ],
    edges: [
      [0, 1, 1.0], [0, 2, 1.0], [0, 3, 1.05],
      [1, 2, 0.9], [1, 3, 1.1], [2, 3, 1.1],
      [1, 4, 0.95], [2, 5, 0.95],
      [3, 4, 1.0], [3, 5, 1.0], [4, 6, 0.95], [5, 7, 0.95],
      [3, 6, 1.05], [3, 7, 1.05], [6, 7, 0.95],
      [4, 7, 0.7], [5, 6, 0.7],
      [6, 8, 1.0], [7, 9, 1.0], [6, 9, 0.75], [7, 8, 0.75],
    ],
  },

  // 13 dots: wide chevron hunter with twin front jaws, flanking sensors, armor shoulders
  predator: {
    id: 'predator',
    name: 'Predator',
    description: 'Chevron hunter with twin jaws, armor shoulders, and twin thrusters.',
    baseStiffness: 470,
    nodes: [
      { dx: 30, dy: 12, dz: 2, role: ROLE_MOUTH },      // 0 left jaw
      { dx: 30, dy: -12, dz: -2, role: ROLE_MOUTH },    // 1 right jaw
      { dx: 18, dy: 26, dz: 3, role: ROLE_SENSOR },     // 2 left eye
      { dx: 18, dy: -26, dz: -3, role: ROLE_SENSOR },   // 3 right eye
      { dx: 14, dy: 0, dz: 0, role: ROLE_MEMBRANE },    // 4 nose bridge
      { dx: 2, dy: 18, dz: 2, role: ROLE_ARMOR },       // 5 left armor shoulder
      { dx: 2, dy: -18, dz: -2, role: ROLE_ARMOR },     // 6 right armor shoulder
      { dx: -4, dy: 0, dz: 0, role: ROLE_CORE },        // 7 central core
      { dx: -18, dy: 12, dz: 1, role: ROLE_MEMBRANE },  // 8 rear-left spine
      { dx: -18, dy: -12, dz: -1, role: ROLE_MEMBRANE },// 9 rear-right spine
      { dx: -24, dy: 0, dz: 0, role: ROLE_MEMBRANE },   // 10 tail hub
      { dx: -36, dy: 14, dz: 2, role: ROLE_MUSCLE },    // 11 left thruster
      { dx: -36, dy: -14, dz: -2, role: ROLE_MUSCLE },  // 12 right thruster
    ],
    edges: [
      [0, 1, 0.9], [0, 4, 1.05], [1, 4, 1.05],
      [0, 2, 1.0], [1, 3, 1.0],
      [2, 5, 1.0], [3, 6, 1.0], [0, 5, 0.9], [1, 6, 0.9],
      [4, 5, 1.0], [4, 6, 1.0], [4, 7, 1.15],
      [5, 7, 1.1], [6, 7, 1.1], [5, 8, 0.95], [6, 9, 0.95],
      [7, 8, 1.05], [7, 9, 1.05], [7, 10, 1.05],
      [8, 9, 0.95], [8, 10, 1.0], [9, 10, 1.0],
      [8, 11, 1.0], [9, 12, 1.0], [10, 11, 0.95], [10, 12, 0.95],
    ],
  },

  // 9 dots: photosynthetic rosette with central core, inner membrane, outer emitters
  producer: {
    id: 'producer',
    name: 'Producer',
    description: 'Drifting autotroph rosette that builds energy and sheds nutrients.',
    baseStiffness: 400,
    nodes: [
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },           // 0 hub
      { dx: 18, dy: 0, dz: 2, role: ROLE_MEMBRANE },      // 1 inner 1
      { dx: -9, dy: 15.6, dz: -2, role: ROLE_MEMBRANE },  // 2 inner 2
      { dx: -9, dy: -15.6, dz: 1, role: ROLE_MEMBRANE },  // 3 inner 3
      { dx: 34, dy: 0, dz: 3, role: ROLE_EMITTER },       // 4 outer petal 1
      { dx: 10.5, dy: 32.3, dz: -2, role: ROLE_EMITTER }, // 5 outer petal 2
      { dx: -27.5, dy: 20, dz: 2, role: ROLE_EMITTER },   // 6 outer petal 3
      { dx: -27.5, dy: -20, dz: -3, role: ROLE_EMITTER }, // 7 outer petal 4
      { dx: 10.5, dy: -32.3, dz: 2, role: ROLE_EMITTER }, // 8 outer petal 5
    ],
    edges: [
      [0, 1, 1.1], [0, 2, 1.1], [0, 3, 1.1],
      [1, 2, 1.0], [2, 3, 1.0], [3, 1, 1.0],
      [1, 4, 1.0], [1, 5, 0.9], [1, 8, 0.9],
      [2, 5, 0.9], [2, 6, 1.0],
      [3, 7, 1.0], [3, 8, 0.9],
      [4, 5, 0.95], [5, 6, 0.95], [6, 7, 0.95], [7, 8, 0.95], [8, 4, 0.95],
    ],
  },

  // 12 dots: cross-braced undulating crawler
  worm: {
    id: 'worm',
    name: 'Worm',
    description: 'Segmented undulating crawler with sensor head and muscle links.',
    baseStiffness: 420,
    nodes: [
      { dx: 44, dy: 0, dz: 0, role: ROLE_SENSOR },      // 0 head sensor
      { dx: 30, dy: 9, dz: 1, role: ROLE_MOUTH },       // 1 head left mouth
      { dx: 30, dy: -9, dz: -1, role: ROLE_MEMBRANE },  // 2 head right
      { dx: 14, dy: 10, dz: 2, role: ROLE_MEMBRANE },   // 3 seg 1 left
      { dx: 14, dy: -10, dz: -2, role: ROLE_MEMBRANE }, // 4 seg 1 right
      { dx: -2, dy: 0, dz: 0, role: ROLE_CORE },        // 5 mid core
      { dx: -16, dy: 10, dz: -1, role: ROLE_MUSCLE },   // 6 seg 2 left
      { dx: -16, dy: -10, dz: 1, role: ROLE_MUSCLE },   // 7 seg 2 right
      { dx: -32, dy: 9, dz: 2, role: ROLE_MEMBRANE },   // 8 seg 3 left
      { dx: -32, dy: -9, dz: -2, role: ROLE_MEMBRANE }, // 9 seg 3 right
      { dx: -46, dy: 7, dz: 0, role: ROLE_MUSCLE },     // 10 tail left
      { dx: -46, dy: -7, dz: 0, role: ROLE_MUSCLE },    // 11 tail right
    ],
    edges: [
      [0, 1, 1.0], [0, 2, 1.0], [1, 2, 0.95],
      [1, 3, 1.0], [2, 4, 1.0], [1, 4, 0.72], [2, 3, 0.72], [3, 4, 0.95],
      [3, 5, 1.05], [4, 5, 1.05],
      [5, 6, 1.05], [5, 7, 1.05], [6, 7, 0.95],
      [3, 6, 0.65], [4, 7, 0.65],
      [6, 8, 1.0], [7, 9, 1.0], [6, 9, 0.72], [7, 8, 0.72], [8, 9, 0.95],
      [8, 10, 1.0], [9, 11, 1.0], [8, 11, 0.72], [9, 10, 0.72], [10, 11, 0.9],
    ],
  },

  // 15 dots: armored filter-feeder ring with emitters, mouths, armor shell
  reef: {
    id: 'reef',
    name: 'Reef',
    description: 'Armored filter-feeder ring combining emitters, mouths, and armor.',
    baseStiffness: 500,
    nodes: [
      { dx: 0, dy: 0, dz: 0, role: ROLE_CORE },           // 0 hub
      { dx: 20, dy: 0, dz: 2, role: ROLE_EMITTER },       // 1 inner 0
      { dx: 6.2, dy: 19, dz: -2, role: ROLE_MOUTH },      // 2 inner 1
      { dx: -16.2, dy: 11.8, dz: 2, role: ROLE_EMITTER }, // 3 inner 2
      { dx: -16.2, dy: -11.8, dz: -2, role: ROLE_MOUTH }, // 4 inner 3
      { dx: 6.2, dy: -19, dz: 1, role: ROLE_EMITTER },    // 5 inner 4
      { dx: 39, dy: 0, dz: -1, role: ROLE_ARMOR },        // 6 outer 0
      { dx: 27.6, dy: 27.6, dz: 2, role: ROLE_MEMBRANE }, // 7 outer 1
      { dx: 0, dy: 39, dz: -2, role: ROLE_ARMOR },        // 8 outer 2
      { dx: -27.6, dy: 27.6, dz: 1, role: ROLE_MEMBRANE },// 9 outer 3
      { dx: -39, dy: 0, dz: -1, role: ROLE_ARMOR },       // 10 outer 4
      { dx: -27.6, dy: -27.6, dz: 2, role: ROLE_MEMBRANE },// 11 outer 5
      { dx: 0, dy: -39, dz: -2, role: ROLE_ARMOR },       // 12 outer 6
      { dx: 27.6, dy: -27.6, dz: 1, role: ROLE_MEMBRANE },// 13 outer 7
      { dx: 0, dy: 0, dz: 18, role: ROLE_SENSOR },        // 14 dorsal sensor
    ],
    edges: [
      [0, 1, 1.05], [0, 2, 1.05], [0, 3, 1.05], [0, 4, 1.05], [0, 5, 1.05],
      [1, 2, 0.95], [2, 3, 0.95], [3, 4, 0.95], [4, 5, 0.95], [5, 1, 0.95],
      [1, 6, 0.95], [1, 13, 0.85], [2, 7, 0.95], [2, 8, 0.85],
      [3, 9, 0.95], [3, 10, 0.85], [4, 11, 0.95], [4, 12, 0.85],
      [5, 13, 0.95], [5, 12, 0.85],
      [6, 7, 1.0], [7, 8, 1.0], [8, 9, 1.0], [9, 10, 1.0],
      [10, 11, 1.0], [11, 12, 1.0], [12, 13, 1.0], [13, 6, 1.0],
      [14, 0, 1.1], [14, 1, 0.7], [14, 3, 0.7], [14, 5, 0.7],
    ],
  },
};

const BLUEPRINT_SCALE = 1.3;

function scaleNodes(nodes: readonly BlueprintNode[]): readonly BlueprintNode[] {
  return nodes.map((n) => ({
    dx: n.dx * BLUEPRINT_SCALE,
    dy: n.dy * BLUEPRINT_SCALE,
    dz: n.dz * BLUEPRINT_SCALE,
    role: n.role,
  }));
}

export function getArchetypeBlueprint(
  id: Exclude<OrganismArchetypeId, 'nutrient-cloud'>
): OrganismBlueprint {
  const bp = BLUEPRINTS[id];
  return {
    ...bp,
    nodes: scaleNodes(bp.nodes),
  };
}

export function getRoleName(slot: number): string {
  return ROLE_LABELS[slot] ?? `Role ${slot}`;
}
