import {
  resolveGenomeBrain,
  resolveGenomeOptTemp,
  resolveGenomeToxResist,
  validateGenome,
} from '../sim/genome';
import {
  type ColonyPattern,
  type GenomeEdge,
  type GenomeNode,
  type OrganismGenome,
  RACE_COUNT,
  type RaceId,
  ROLE_COUNT,
} from '../sim/types';

const STORAGE_KEY = 'particlelab.savedGenomes.v1';
const SHARE_PREFIX = 'PLAB1:';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

interface CompactGenomePayload {
  v: 1;
  n: string;
  r: number;
  s?: string;
  p?: string;
  m?: number;
  sym?: number;
  nd: [number, number, number, number][];
  ed: [number, number, number][];
  tr: {
    th: number;
    wv: number;
    bt: number;
    mt: number;
    sr: number;
    st: number;
    vr: number;
    ot: number;
    tx: number;
  };
  br: [number, number, number, number, number, number];
}

export function encodeGenomeShareCode(genome: OrganismGenome): string {
  const brain = resolveGenomeBrain(genome);
  const payload: CompactGenomePayload = {
    v: 1,
    n: (genome.name || 'Shared Cell').trim().slice(0, 24),
    r: clamp(Math.round(genome.race), 0, RACE_COUNT - 1),
    s: genome.specialization ?? 'standard',
    p: genome.colonyPattern ?? 'none',
    m: clamp(Math.round(genome.colonyMaxSize ?? 1), 1, 6),
    sym: clamp(Math.round(genome.symbiontMask ?? 0), 0, 63),
    nd: genome.nodes.map((nd) => [
      Math.round(nd.dx * 10) / 10,
      Math.round(nd.dy * 10) / 10,
      Math.round(nd.dz * 10) / 10,
      clamp(Math.round(nd.role), 0, ROLE_COUNT - 1),
    ]),
    ed: genome.edges.map(([a, b, s]) => [
      Math.round(a),
      Math.round(b),
      Math.round(s * 100) / 100,
    ]),
    tr: {
      th: Math.round(genome.traits.thrustMul * 100) / 100,
      wv: Math.round(genome.traits.waveFreqMul * 100) / 100,
      bt: Math.round(genome.traits.budThreshold * 100) / 100,
      mt: Math.round(genome.traits.metabolismMul * 100) / 100,
      sr: Math.round(genome.traits.sensorRangeMul * 100) / 100,
      st: Math.round(genome.traits.stiffnessBase),
      vr: Math.round((genome.traits.viralResist ?? 0.15) * 100) / 100,
      ot: Math.round(resolveGenomeOptTemp(genome) * 10) / 10,
      tx: Math.round(resolveGenomeToxResist(genome) * 100) / 100,
    },
    br: [
      Math.round(brain.foodWeight * 100) / 100,
      Math.round(brain.preyWeight * 100) / 100,
      Math.round(brain.threatWeight * 100) / 100,
      Math.round(brain.trailWeight * 100) / 100,
      Math.round(brain.lightWeight * 100) / 100,
      Math.round(brain.wallWeight * 100) / 100,
    ],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return `${SHARE_PREFIX}${bytesToBase64Url(jsonBytes)}`;
}

export function decodeGenomeShareCode(raw: string): OrganismGenome | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed.startsWith(SHARE_PREFIX)) return null;
    const body = trimmed.slice(SHARE_PREFIX.length);
    if (!body) return null;
    const jsonText = new TextDecoder().decode(base64UrlToBytes(body));
    const parsed = JSON.parse(jsonText) as Partial<CompactGenomePayload>;
    if (
      !parsed ||
      parsed.v !== 1 ||
      typeof parsed.n !== 'string' ||
      !Array.isArray(parsed.nd) ||
      !Array.isArray(parsed.ed) ||
      !parsed.tr ||
      !Array.isArray(parsed.br) ||
      parsed.br.length !== 6
    ) {
      return null;
    }

    const nodes: GenomeNode[] = parsed.nd.map((arr) => ({
      dx: clamp(Number(arr[0]) || 0, -64, 64),
      dy: clamp(Number(arr[1]) || 0, -64, 64),
      dz: clamp(Number(arr[2]) || 0, -18, 18),
      role: clamp(Math.round(Number(arr[3]) || 0), 0, ROLE_COUNT - 1),
    }));
    const edges: GenomeEdge[] = parsed.ed.map((arr) => [
      Math.round(Number(arr[0]) || 0),
      Math.round(Number(arr[1]) || 0),
      clamp(Number(arr[2]) || 1, 0.2, 2.5),
    ]);
    const validPat: ColonyPattern =
      parsed.p === 'chain' || parsed.p === 'branch' || parsed.p === 'ring' ? parsed.p : 'none';
    const race = clamp(Math.round(Number(parsed.r) || 0), 0, RACE_COUNT - 1) as RaceId;
    const genome: OrganismGenome = {
      id: `shared-${Date.now()}`,
      name: parsed.n.trim().slice(0, 24) || 'Shared Cell',
      race,
      lineageId: Math.floor(100 + Math.random() * 899),
      generation: 1,
      mutationCount: 0,
      isCustom: true,
      specialization: (parsed.s as OrganismGenome['specialization']) ?? 'standard',
      colonyPattern: validPat,
      colonyMaxSize: clamp(Math.round(Number(parsed.m) || 1), 1, 6),
      symbiontMask: clamp(Math.round(Number(parsed.sym) || 0), 0, 63),
      nodes,
      edges,
      traits: {
        thrustMul: clamp(Number(parsed.tr.th) || 1, 0.4, 2.0),
        waveFreqMul: clamp(Number(parsed.tr.wv) || 1, 0.5, 2.0),
        budThreshold: clamp(Number(parsed.tr.bt) || 1.35, 1.05, 1.85),
        metabolismMul: clamp(Number(parsed.tr.mt) || 1, 0.5, 2.2),
        sensorRangeMul: clamp(Number(parsed.tr.sr) || 1, 0.6, 1.8),
        stiffnessBase: clamp(Number(parsed.tr.st) || 430, 280, 620),
        viralResist: clamp(Number(parsed.tr.vr ?? 0.15), 0.02, 0.85),
        optTemp: clamp(Number(parsed.tr.ot ?? 25), 0, 75),
        toxResist: clamp(Number(parsed.tr.tx ?? 0.08), 0.0, 0.90),
      },
      brain: {
        foodWeight: clamp(Number(parsed.br[0]) || 0, -1.5, 1.5),
        preyWeight: clamp(Number(parsed.br[1]) || 0, -1.5, 1.5),
        threatWeight: clamp(Number(parsed.br[2]) || 0, -1.5, 1.5),
        trailWeight: clamp(Number(parsed.br[3]) || 0, -1.5, 1.5),
        lightWeight: clamp(Number(parsed.br[4]) || 0, -1.5, 1.5),
        wallWeight: clamp(Number(parsed.br[5]) || 0, -1.5, 1.5),
      },
    };
    return validateGenome(genome).valid ? genome : null;
  } catch {
    return null;
  }
}

interface TauriInternals {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

function getTauriInvoke(): TauriInternals['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const t = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  return typeof t?.invoke === 'function' ? t.invoke : null;
}

export function loadSavedGenomesSync(): OrganismGenome[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is OrganismGenome => g && typeof g.id === 'string' && validateGenome(g).valid
    );
  } catch {
    return [];
  }
}

export async function loadSavedGenomes(): Promise<OrganismGenome[]> {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const json = await invoke('load_custom_genomes');
      if (typeof json === 'string' && json.trim().length > 0) {
        const parsed = JSON.parse(json);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (g): g is OrganismGenome => g && typeof g.id === 'string' && validateGenome(g).valid
          );
        }
      }
      return [];
    } catch {
      // Fall back to localStorage below
    }
  }
  return loadSavedGenomesSync();
}

export async function persistSavedGenomes(genomes: readonly OrganismGenome[]): Promise<void> {
  const json = JSON.stringify(genomes);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, json);
    }
  } catch {
    // Ignore storage quota errors
  }
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      await invoke('save_custom_genomes', { json });
    } catch {
      // Already backed up to localStorage
    }
  }
}

export async function toggleAppFullscreen(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (invoke) {
    try {
      const next = await invoke('toggle_fullscreen');
      return Boolean(next);
    } catch {
      return false;
    }
  }
  try {
    if (typeof document === 'undefined') return false;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}
