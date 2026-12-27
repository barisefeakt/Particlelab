import React, { useMemo, useRef, useState } from 'react';
import {
  blendHex,
  DOT_PALETTE_HEX,
  isCommonOrganelleRole,
  resolveDotColorIndex,
  ROLE_PALETTE,
} from '../config/palette';
import {
  autoBraceGenome,
  cloneGenome,
  computeGenomeMetabolism,
  resolveGenomeBrain,
  resolveGenomeOptTemp,
  resolveGenomeToxResist,
  STARTER_GENOMES,
  validateGenome,
} from '../sim/genome';
import {
  decodeGenomeShareCode,
  encodeGenomeShareCode,
} from '../platform/storage';
import { RACES, countSymbiontBits, getExclusiveRoleBit, isRoleFunctionalForOrganism, isRoleFunctionalForRace } from '../sim/races';
import {
  type ColonyPattern,
  type GenomeEdge,
  type GenomeTraits,
  type OrganismGenome,
  type RaceId,
  ROLE_CHEMOSYNTH,
  ROLE_CHLOROPLAST,
  ROLE_CORE,
  ROLE_HYPHA,
  ROLE_MEMBRANE,
  ROLE_SYNAPSE,
  ROLE_TOXIN,
  ROLE_VACUOLE,
} from '../sim/types';
import { useI18n } from './i18n';
import { InfoTip } from './InfoTip';

const SYMBIONT_ROLES = [
  ROLE_CHLOROPLAST,
  ROLE_CHEMOSYNTH,
  ROLE_HYPHA,
  ROLE_TOXIN,
  ROLE_VACUOLE,
  ROLE_SYNAPSE,
] as const;

export interface CellDesignerModalProps {
  initialGenome: OrganismGenome | null;
  customGenomes: OrganismGenome[];
  onClose: () => void;
  onSave: (genome: OrganismGenome) => void;
  onSpawn: (genome: OrganismGenome, count: number) => void;
}

type DesignerTool = 'place' | 'bond' | 'cut' | 'delete';

const PLACEABLE_ROLES = [4, 2, 0, 1, 3, 6, 11, 12, 7, 8, 9, 10, 13, 14] as const;

const SVG_W = 360;
const SVG_H = 260;
const VIEW_SCALE = 2.4; // world units -> px at zoom=1

function computeFitViewport(g: OrganismGenome): { zoom: number; pan: { x: number; y: number } } {
  if (g.nodes.length === 0) return { zoom: 1.0, pan: { x: 0, y: 0 } };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of g.nodes) {
    if (n.dx < minX) minX = n.dx;
    if (n.dx > maxX) maxX = n.dx;
    if (n.dy < minY) minY = n.dy;
    if (n.dy > maxY) maxY = n.dy;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const spanX = Math.max(40, maxX - minX + 36);
  const spanY = Math.max(40, maxY - minY + 36);
  const fitZoom = Math.min(SVG_W / (spanX * VIEW_SCALE), SVG_H / (spanY * VIEW_SCALE));
  return {
    zoom: Math.max(0.55, Math.min(1.35, Math.round(fitZoom * 100) / 100)),
    pan: { x: cx, y: cy },
  };
}

function makeBlankGenome(race: RaceId = 3): OrganismGenome {
  return {
    id: `custom-${Date.now()}`,
    name: 'Custom Cell',
    race,
    lineageId: Math.floor(100 + Math.random() * 899),
    generation: 1,
    mutationCount: 0,
    isCustom: true,
    nodes: [{ dx: 0, dy: 0, dz: 0, role: ROLE_CORE }],
    edges: [],
    traits: {
      thrustMul: 1.0,
      waveFreqMul: 1.0,
      budThreshold: 1.35,
      metabolismMul: 1.0,
      sensorRangeMul: 1.0,
      stiffnessBase: 430,
    },
  };
}

export const CellDesignerModal: React.FC<CellDesignerModalProps> = ({
  initialGenome,
  customGenomes,
  onClose,
  onSave,
  onSpawn,
}) => {
  const {
    t,
    raceName,
    raceShort,
    roleName,
    roleDesc,
    speciesName,
    translateValidationError,
  } = useI18n();
  const [genome, setGenome] = useState<OrganismGenome>(() => {
    if (initialGenome) {
      const c = cloneGenome(initialGenome);
      c.id = c.isCustom ? c.id : `custom-${Date.now()}`;
      c.isCustom = true;
      return c;
    }
    return cloneGenome(STARTER_GENOMES[3]);
  });
  const [tool, setTool] = useState<DesignerTool>('place');
  const [selectedRole, setSelectedRole] = useState<number>(ROLE_MEMBRANE);
  const [zLayer, setZLayer] = useState<number>(0);
  const [bondStart, setBondStart] = useState<number | null>(null);
  const [hoveredEdgeIdx, setHoveredEdgeIdx] = useState<number | null>(null);
  const [hoveredNodeIdx, setHoveredNodeIdx] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [importCode, setImportCode] = useState<string>('');
  const [openGeneGroup, setOpenGeneGroup] = useState<{
    physio: boolean;
    brain: boolean;
    colony: boolean;
  }>({ physio: false, brain: false, colony: false });
  const toggleGeneGroup = (key: 'physio' | 'brain' | 'colony') =>
    setOpenGeneGroup((prev) => ({ ...prev, [key]: !prev[key] }));

  const initialFit = useMemo(() => computeFitViewport(genome), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [viewZoom, setViewZoom] = useState<number>(initialFit.zoom);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>(initialFit.pan);
  const [isPanning, setIsPanning] = useState<boolean>(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    kind: 'node' | 'pan';
    nodeIdx: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);

  const scale = VIEW_SCALE * viewZoom;
  const toSvgX = (dx: number): number => SVG_W * 0.5 + (dx - viewPan.x) * scale;
  const toSvgY = (dy: number): number => SVG_H * 0.5 - (dy - viewPan.y) * scale;
  const clientToWorld = (clientX: number, clientY: number, rect: DOMRect) => {
    const sx = ((clientX - rect.left) / rect.width) * SVG_W;
    const sy = ((clientY - rect.top) / rect.height) * SVG_H;
    return {
      dx: (sx - SVG_W * 0.5) / scale + viewPan.x,
      dy: (SVG_H * 0.5 - sy) / scale + viewPan.y,
    };
  };

  const clampCircle64 = (dx: number, dy: number): { dx: number; dy: number } => {
    const r = Math.hypot(dx, dy);
    if (r > 64) {
      const s = 64 / r;
      return { dx: Math.round(dx * s), dy: Math.round(dy * s) };
    }
    return { dx: Math.round(dx), dy: Math.round(dy) };
  };

  const fitView = (target: OrganismGenome) => {
    const next = computeFitViewport(target);
    setViewZoom(next.zoom);
    setViewPan(next.pan);
  };

  const validation = useMemo(() => validateGenome(genome), [genome]);
  const metab = useMemo(
    () => computeGenomeMetabolism(genome.nodes, genome.traits, genome.symbiontMask ?? 0),
    [genome.nodes, genome.traits, genome.symbiontMask]
  );

  const selectedIsForeign = !isRoleFunctionalForOrganism(
    selectedRole,
    genome.race,
    genome.symbiontMask ?? 0
  );

  const updateTrait = (patch: Partial<GenomeTraits>) => {
    setGenome((prev) => {
      const nextTraits = { ...prev.traits, ...patch };
      return {
        ...prev,
        traits: {
          ...nextTraits,
          metabolismMul: computeGenomeMetabolism(prev.nodes, nextTraits, prev.symbiontMask ?? 0),
        },
      };
    });
  };

  const loadTemplate = (tpl: OrganismGenome) => {
    const c = cloneGenome(tpl);
    c.id = tpl.isCustom ? tpl.id : `custom-${Date.now()}`;
    c.isCustom = true;
    setBondStart(null);
    setHoveredEdgeIdx(null);
    setGenome(c);
    fitView(c);
    setStatusMsg(`${t('statusLoadedPrefix')} ${tpl.isCustom ? tpl.name : speciesName(tpl.id, tpl.name)}`);
  };

  const removeEdge = (edgeIdx: number) => {
    setHoveredEdgeIdx(null);
    setGenome((prev) => ({
      ...prev,
      edges: prev.edges.filter((_, i) => i !== edgeIdx),
    }));
    setStatusMsg(t('statusBondCut'));
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.button === 2 || e.target === e.currentTarget || (e.target as Element).getAttribute('data-bg') === '1') {
      dragRef.current = {
        kind: 'pan',
        nodeIdx: -1,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: viewPan.x,
        startPanY: viewPan.y,
        moved: false,
      };
      setIsPanning(true);
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent, idx: number) => {
    if (e.button === 1 || e.button === 2) return;
    e.stopPropagation();
    dragRef.current = {
      kind: 'node',
      nodeIdx: idx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: viewPan.x,
      startPanY: viewPan.y,
      moved: false,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
    if (!drag.moved && dist > 4) {
      drag.moved = true;
      try {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture errors
      }
    }
    if (!drag.moved) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (drag.kind === 'pan') {
      const dSx = ((e.clientX - drag.startClientX) / rect.width) * SVG_W;
      const dSy = ((e.clientY - drag.startClientY) / rect.height) * SVG_H;
      setViewPan({
        x: Math.max(-80, Math.min(80, drag.startPanX - dSx / scale)),
        y: Math.max(-80, Math.min(80, drag.startPanY + dSy / scale)),
      });
    } else if (drag.kind === 'node') {
      const raw = clientToWorld(e.clientX, e.clientY, rect);
      const clamped = clampCircle64(raw.dx, raw.dy);
      setGenome((prev) => {
        const cur = prev.nodes[drag.nodeIdx];
        if (!cur) return prev;
        for (let j = 0; j < prev.nodes.length; j++) {
          if (j === drag.nodeIdx) continue;
          if (Math.hypot(clamped.dx - prev.nodes[j].dx, clamped.dy - prev.nodes[j].dy) < 11) {
            return prev;
          }
        }
        if (cur.dx === clamped.dx && cur.dy === clamped.dy) return prev;
        const nextNodes = prev.nodes.map((n, i) =>
          i === drag.nodeIdx ? { ...n, dx: clamped.dx, dy: clamped.dy } : n
        );
        return { ...prev, nodes: nextNodes };
      });
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag) {
      if (drag.moved) {
        suppressClickRef.current = true;
      } else if (drag.kind === 'node' && drag.nodeIdx >= 0) {
        suppressClickRef.current = true;
        handleNodeTap(drag.nodeIdx);
      }
      dragRef.current = null;
      setIsPanning(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  const handleSvgWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    setViewZoom((z) =>
      Math.max(0.55, Math.min(2.2, Math.round(z * (e.deltaY < 0 ? 1.12 : 0.89) * 100) / 100))
    );
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (tool !== 'place') return;
    if (genome.nodes.length >= 22) {
      setStatusMsg(t('statusMaxDots'));
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = clientToWorld(e.clientX, e.clientY, rect);
    const { dx, dy } = clampCircle64(raw.dx, raw.dy);

    // Auto-prevent exact overlap
    for (const n of genome.nodes) {
      if (Math.hypot(n.dx - dx, n.dy - dy, n.dz - zLayer) < 12) {
        setStatusMsg(t('statusTooClose'));
        return;
      }
    }

    setGenome((prev) => {
      const nextNodes = [...prev.nodes, { dx, dy, dz: zLayer, role: selectedRole }];
      const newIdx = nextNodes.length - 1;
      const nextEdges: GenomeEdge[] = [...prev.edges];
      // Auto-bond to nearest existing dot if within 46 units for convenience
      if (prev.nodes.length > 0) {
        let nearest = -1;
        let bestD = Infinity;
        for (let i = 0; i < prev.nodes.length; i++) {
          const d = Math.hypot(prev.nodes[i].dx - dx, prev.nodes[i].dy - dy);
          if (d < bestD) {
            bestD = d;
            nearest = i;
          }
        }
        if (nearest >= 0 && bestD <= 46) {
          nextEdges.push([nearest, newIdx, 1.0]);
        }
      }
      return {
        ...prev,
        nodes: nextNodes,
        edges: nextEdges,
        traits: {
          ...prev.traits,
          metabolismMul: computeGenomeMetabolism(nextNodes, prev.traits),
        },
      };
    });
    setStatusMsg('');
  };

  const handleNodeTap = (idx: number) => {
    if (tool === 'cut') return;
    if (tool === 'delete') {
      setBondStart(null);
      setHoveredNodeIdx(null);
      setGenome((prev) => {
        const nextNodes = prev.nodes.filter((_, i) => i !== idx);
        const nextEdges: GenomeEdge[] = [];
        for (const [a, b, s] of prev.edges) {
          if (a === idx || b === idx) continue;
          nextEdges.push([a > idx ? a - 1 : a, b > idx ? b - 1 : b, s]);
        }
        return {
          ...prev,
          nodes: nextNodes,
          edges: nextEdges,
          traits: {
            ...prev.traits,
            metabolismMul: computeGenomeMetabolism(nextNodes, prev.traits),
          },
        };
      });
    } else if (tool === 'bond') {
      if (bondStart === null) {
        setBondStart(idx);
        setStatusMsg(t('statusSelectSecondDot'));
      } else if (bondStart === idx) {
        setBondStart(null);
        setStatusMsg('');
      } else {
        const lo = bondStart < idx ? bondStart : idx;
        const hi = bondStart < idx ? idx : bondStart;
        const alreadyExists = genome.edges.some(
          ([a, b]) => (a === lo && b === hi) || (a === hi && b === lo)
        );
        setGenome((prev) => {
          const exists = prev.edges.some(([a, b]) => (a === lo && b === hi) || (a === hi && b === lo));
          const nextEdges = exists
            ? prev.edges.filter(([a, b]) => !((a === lo && b === hi) || (a === hi && b === lo)))
            : [...prev.edges, [lo, hi, 1.0] as GenomeEdge];
          return { ...prev, edges: nextEdges };
        });
        setBondStart(null);
        setStatusMsg(alreadyExists ? t('statusRemovedBond') : t('statusBondedDots'));
      }
    } else {
      // Clicking a node in place mode swaps its role to selectedRole
      setGenome((prev) => {
        const nextNodes = prev.nodes.map((n, i) =>
          i === idx ? { ...n, role: selectedRole } : n
        );
        return {
          ...prev,
          nodes: nextNodes,
          traits: {
            ...prev.traits,
            metabolismMul: computeGenomeMetabolism(nextNodes, prev.traits),
          },
        };
      });
    }
  };

  const handleNodeClick = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    handleNodeTap(idx);
  };

  const finalizedGenome = (): OrganismGenome => ({
    ...cloneGenome(genome),
    id: genome.id || `custom-${Date.now()}`,
    name: genome.name.trim() || 'Custom Cell',
    isCustom: true,
    traits: { ...genome.traits, metabolismMul: metab },
  });

  return (
    <div className="designer-backdrop" role="dialog" aria-modal="true" aria-label={t('designerAria')}>
      <div className="designer-modal">
        <header className="designer-header">
          <div>
            <h2 className="designer-title">{t('designerTitle')}</h2>
            <span className="hud-subtitle">
              {genome.nodes.length}/22 {t('dots')} &middot; {genome.edges.length} {t('bonds')} &middot;{' '}
              {t('metabolism')} {metab.toFixed(2)}&times;
            </span>
          </div>
          <button type="button" className="hud-collapse-btn" onClick={onClose}>
            {t('close')} &times;
          </button>
        </header>

        <div className="designer-body">
          <div className="designer-left">
            <div className="designer-row">
              <label className="designer-label" htmlFor="designer-name">
                {t('name')}
              </label>
              <input
                id="designer-name"
                type="text"
                className="designer-input"
                maxLength={24}
                value={genome.name}
                onChange={(e) => setGenome((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>

            <div className="designer-row">
              <span className="designer-label">{t('race')}</span>
              <div className="race-seg">
                {RACES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`segmented-btn${genome.race === r.id ? ' is-active' : ''}`}
                    style={
                      genome.race === r.id
                        ? { boxShadow: `inset 0 0 0 1px ${r.accentHex}` }
                        : undefined
                    }
                    onClick={() => setGenome((prev) => ({ ...prev, race: r.id }))}
                  >
                    {raceShort(r.id)}
                  </button>
                ))}
              </div>
            </div>

            <div className="designer-row">
              <label className="designer-label" htmlFor="designer-template">
                {t('template')}
              </label>
              <select
                id="designer-template"
                className="designer-select"
                defaultValue=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (id === '__blank__') {
                    setGenome(makeBlankGenome(genome.race));
                    return;
                  }
                  const found = [...STARTER_GENOMES, ...customGenomes].find((g) => g.id === id);
                  if (found) loadTemplate(found);
                }}
              >
                <option value="" disabled>
                  {t('loadTemplate')}
                </option>
                <option value="__blank__">{t('blankTemplate')}</option>
                {STARTER_GENOMES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {speciesName(g.id, g.name)} ({raceShort(g.race)})
                  </option>
                ))}
                {customGenomes.map((g) => (
                  <option key={g.id} value={g.id}>
                    ★ {g.name} ({raceShort(g.race)})
                  </option>
                ))}
              </select>
            </div>

            <div className="tool-row">
              {(['place', 'bond', 'cut', 'delete'] as const).map((toolId) => (
                <button
                  key={toolId}
                  type="button"
                  className={`btn btn-compact btn-grow${tool === toolId ? ' btn-primary' : ''}`}
                  onClick={() => {
                    setTool(toolId);
                    setBondStart(null);
                    setHoveredEdgeIdx(null);
                  }}
                >
                  {toolId === 'place'
                    ? t('toolPlace')
                    : toolId === 'bond'
                      ? t('toolBond')
                      : toolId === 'cut'
                        ? t('toolCut')
                        : t('toolDelete')}
                </button>
              ))}
            </div>

            <svg
              ref={svgRef}
              className={`designer-canvas${isPanning ? ' is-panning' : tool === 'cut' ? ' is-cut' : ''}`}
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              onClick={handleSvgClick}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onWheel={handleSvgWheel}
              onContextMenu={(e) => e.preventDefault()}
            >
              <defs>
                <pattern id="designerGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="rgba(148,163,184,0.12)"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect data-bg="1" width={SVG_W} height={SVG_H} fill="url(#designerGrid)" />
              <circle
                data-bg="1"
                cx={toSvgX(0)}
                cy={toSvgY(0)}
                r={64 * scale}
                fill="none"
                stroke="rgba(56,189,248,0.14)"
                strokeDasharray="3 4"
              />
              <line
                data-bg="1"
                x1={toSvgX(0)}
                y1={0}
                x2={toSvgX(0)}
                y2={SVG_H}
                stroke="rgba(56,189,248,0.22)"
                strokeDasharray="4 4"
              />
              <line
                data-bg="1"
                x1={0}
                y1={toSvgY(0)}
                x2={SVG_W}
                y2={toSvgY(0)}
                stroke="rgba(56,189,248,0.22)"
                strokeDasharray="4 4"
              />
              {genome.edges.map(([a, b], idx) => {
                const na = genome.nodes[a];
                const nb = genome.nodes[b];
                if (!na || !nb) return null;
                const isCutHover = tool === 'cut' && hoveredEdgeIdx === idx;
                return (
                  <g key={`e-${idx}`}>
                    <line
                      x1={toSvgX(na.dx)}
                      y1={toSvgY(na.dy)}
                      x2={toSvgX(nb.dx)}
                      y2={toSvgY(nb.dy)}
                      stroke={isCutHover ? '#f43f5e' : 'rgba(226,232,240,0.48)'}
                      strokeWidth={isCutHover ? 3.5 : 2}
                    />
                    {tool === 'cut' && (
                      <line
                        x1={toSvgX(na.dx)}
                        y1={toSvgY(na.dy)}
                        x2={toSvgX(nb.dx)}
                        y2={toSvgY(nb.dy)}
                        stroke="transparent"
                        strokeWidth={12}
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setHoveredEdgeIdx(idx)}
                        onMouseLeave={() => setHoveredEdgeIdx(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeEdge(idx);
                        }}
                      />
                    )}
                  </g>
                );
              })}
              {tool === 'bond' &&
                bondStart !== null &&
                hoveredNodeIdx !== null &&
                hoveredNodeIdx !== bondStart &&
                genome.nodes[bondStart] &&
                genome.nodes[hoveredNodeIdx] && (
                  <line
                    x1={toSvgX(genome.nodes[bondStart].dx)}
                    y1={toSvgY(genome.nodes[bondStart].dy)}
                    x2={toSvgX(genome.nodes[hoveredNodeIdx].dx)}
                    y2={toSvgY(genome.nodes[hoveredNodeIdx].dy)}
                    stroke="#38bdf8"
                    strokeWidth={2.2}
                    strokeDasharray="4 4"
                    pointerEvents="none"
                  />
                )}
              {genome.nodes.map((n, idx) => {
                const baseColor =
                  DOT_PALETTE_HEX[resolveDotColorIndex(n.role, genome.race, 1, true, n.role)] ??
                  '#ffffff';
                const color = isCommonOrganelleRole(n.role)
                  ? blendHex(baseColor, RACES[genome.race].accentHex, 0.38)
                  : baseColor;
                const isSelected = bondStart === idx;
                const isHover = hoveredNodeIdx === idx;
                const foreign = !isRoleFunctionalForOrganism(n.role, genome.race, genome.symbiontMask ?? 0);
                return (
                  <g
                    key={`n-${idx}`}
                    style={{ cursor: tool === 'cut' ? 'grab' : 'pointer' }}
                    onPointerDown={(e) => handleNodePointerDown(e, idx)}
                    onClick={(e) => handleNodeClick(e, idx)}
                    onMouseEnter={() => setHoveredNodeIdx(idx)}
                    onMouseLeave={() => setHoveredNodeIdx((cur) => (cur === idx ? null : cur))}
                  >
                    <circle
                      cx={toSvgX(n.dx)}
                      cy={toSvgY(n.dy)}
                      r={isSelected ? 10 : isHover ? 9.5 : 8}
                      fill={color}
                      stroke={isSelected || isHover ? '#ffffff' : foreign ? '#fbbf24' : '#0f172a'}
                      strokeWidth={isSelected ? 2.5 : isHover ? 2.2 : foreign ? 2 : 1.5}
                      strokeDasharray={foreign ? '3 2' : undefined}
                    />
                  </g>
                );
              })}
              {hoveredNodeIdx !== null && genome.nodes[hoveredNodeIdx] && (() => {
                const hn = genome.nodes[hoveredNodeIdx];
                const foreign = !isRoleFunctionalForOrganism(hn.role, genome.race, genome.symbiontMask ?? 0);
                const labelText = `${roleName(hn.role) || t('dotFallback')}${foreign ? ' *' : ''}`;
                const boxW = Math.max(66, labelText.length * 6.8 + 24);
                const boxH = 21;
                const nx = toSvgX(hn.dx);
                const ny = toSvgY(hn.dy);
                const bx = Math.max(6, Math.min(SVG_W - boxW - 6, nx - boxW * 0.5));
                const by = ny - 34 < 6 ? ny + 14 : ny - 34;
                const baseColor =
                  DOT_PALETTE_HEX[resolveDotColorIndex(hn.role, genome.race, 1, true, hn.role)] ??
                  '#ffffff';
                const dotCol = isCommonOrganelleRole(hn.role)
                  ? blendHex(baseColor, RACES[genome.race].accentHex, 0.38)
                  : baseColor;
                return (
                  <g pointerEvents="none">
                    <rect
                      x={bx}
                      y={by}
                      width={boxW}
                      height={boxH}
                      rx={6}
                      fill="rgba(10, 14, 24, 0.94)"
                      stroke="rgba(56, 189, 248, 0.48)"
                      strokeWidth={1}
                    />
                    <circle cx={bx + 11} cy={by + boxH * 0.5} r={4} fill={dotCol} />
                    <text
                      x={bx + 20}
                      y={by + boxH * 0.5 + 3.5}
                      fill="#e2e8f0"
                      fontSize="10.5"
                      fontWeight="500"
                      fontFamily="system-ui, -apple-system, sans-serif"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })()}
            </svg>

            <div className="canvas-nav-row">
              <InfoTip
                text={t('canvasHelpTip')}
                label={t('canvasHelpLabel')}
              />
              <div className="btn-row" style={{ gap: 3 }}>
                <button
                  type="button"
                  className="btn btn-compact"
                  title={t('zoomOutAria')}
                  onClick={() => setViewZoom((z) => Math.max(0.55, Math.round(z * 0.85 * 100) / 100))}
                >
                  &minus;
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  title={t('fitTitle')}
                  onClick={() => fitView(genome)}
                >
                  {t('fit')} {Math.round(viewZoom * 100)}%
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  title={t('zoomInAria')}
                  onClick={() => setViewZoom((z) => Math.min(2.2, Math.round(z * 1.18 * 100) / 100))}
                >
                  +
                </button>
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-compact btn-grow"
                onClick={() => {
                  setGenome((prev) => autoBraceGenome(prev));
                  setStatusMsg(t('statusAutoBraced'));
                }}
              >
                {t('autoBrace')}
              </button>
              <button
                type="button"
                className="btn btn-compact btn-grow"
                onClick={() => {
                  setBondStart(null);
                  setGenome(makeBlankGenome(genome.race));
                }}
              >
                {t('clear')}
              </button>
            </div>
          </div>

          <div className="designer-right">
            <span className="section-title">{t('dotRolePalette')}</span>
            <div className="role-palette-grid">
              {PLACEABLE_ROLES.map((rId) => {
                const entry = ROLE_PALETTE[rId];
                const rLabel = roleName(rId);
                const foreign = !isRoleFunctionalForOrganism(rId, genome.race, genome.symbiontMask ?? 0);
                return (
                  <button
                    key={rId}
                    type="button"
                    className={`species-chip${selectedRole === rId ? ' is-selected' : ''}`}
                    onClick={() => {
                      setSelectedRole(rId);
                      setTool('place');
                    }}
                  >
                    <span
                      className="swatch-dot"
                      style={{
                        backgroundColor:
                          DOT_PALETTE_HEX[
                            resolveDotColorIndex(rId, genome.race, 1, true, rId)
                          ] ?? entry.hex,
                        borderColor: foreign ? '#fbbf24' : 'rgba(255,255,255,0.55)',
                      }}
                    />
                    <span className="species-chip-name">
                      {rLabel}
                      {foreign ? ' *' : ''}
                    </span>
                    <InfoTip text={roleDesc(rId)} label={`${rLabel} ${t('infoSuffix')}`} />
                  </button>
                );
              })}
            </div>

            {selectedIsForeign && (
              <p className="designer-warn">
                {t('foreignWarnPre')} {raceName(genome.race)}
                {t('foreignWarnPost')}
              </p>
            )}

            <div className="slider-field">
              <div className="slider-label-row">
                <span className="slider-label">{t('zLayerOffset')}</span>
                <span className="slider-value">{zLayer}</span>
              </div>
              <input
                type="range"
                className="slider-input"
                min={-14}
                max={14}
                step={1}
                value={zLayer}
                onChange={(e) => setZLayer(parseInt(e.target.value, 10))}
              />
            </div>

            {(() => {
              const brain = resolveGenomeBrain(genome);
              const updateBrain = (k: keyof typeof brain, v: number) =>
                setGenome((prev) => ({
                  ...prev,
                  brain: { ...resolveGenomeBrain(prev), [k]: v },
                }));
              const pat: ColonyPattern = genome.colonyPattern ?? 'none';
              const patLabel =
                pat === 'chain'
                  ? t('patChain')
                  : pat === 'branch'
                    ? t('patBranch')
                    : pat === 'ring'
                      ? t('patRing')
                      : t('patNone');
              const symMask = genome.symbiontMask ?? 0;
              const symCount = countSymbiontBits(symMask);
              const optTemp = resolveGenomeOptTemp(genome);
              const toxRes = resolveGenomeToxResist(genome);
              const viralRes = genome.traits.viralResist ?? 0.15;

              return (
                <>
                  {/* Group 1: Physiology & Climate */}
                  <div className={`accordion-group${openGeneGroup.physio ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="accordion-trigger"
                      aria-expanded={openGeneGroup.physio}
                      onClick={() => toggleGeneGroup('physio')}
                    >
                      <span className="accordion-title">{t('physioClimate')}</span>
                      <span className="accordion-meta">
                        <span className="accordion-summary">
                          {Math.round(optTemp)}&deg;C &middot; {Math.round(toxRes * 100)}% {t('toxShort')}
                        </span>
                        <span className="accordion-chevron" aria-hidden="true">
                          {openGeneGroup.physio ? '▾' : '▸'}
                        </span>
                      </span>
                    </button>
                    {openGeneGroup.physio && (
                      <div className="accordion-body">
                        <div className="slider-list">
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('thrustPower')}</span>
                              <span className="slider-value">{genome.traits.thrustMul.toFixed(2)}&times;</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0.4}
                              max={2.0}
                              step={0.05}
                              value={genome.traits.thrustMul}
                              onChange={(e) => updateTrait({ thrustMul: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('waveSpeed')}</span>
                              <span className="slider-value">{genome.traits.waveFreqMul.toFixed(2)}&times;</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0.5}
                              max={2.0}
                              step={0.05}
                              value={genome.traits.waveFreqMul}
                              onChange={(e) => updateTrait({ waveFreqMul: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('budThreshold')}</span>
                              <span className="slider-value">{genome.traits.budThreshold.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={1.05}
                              max={1.85}
                              step={0.02}
                              value={genome.traits.budThreshold}
                              onChange={(e) => updateTrait({ budThreshold: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('sensorRange')}</span>
                              <span className="slider-value">{genome.traits.sensorRangeMul.toFixed(2)}&times;</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0.6}
                              max={1.8}
                              step={0.05}
                              value={genome.traits.sensorRangeMul}
                              onChange={(e) => updateTrait({ sensorRangeMul: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('bondStiffness')}</span>
                              <span className="slider-value">{Math.round(genome.traits.stiffnessBase)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={280}
                              max={620}
                              step={10}
                              value={genome.traits.stiffnessBase}
                              onChange={(e) => updateTrait({ stiffnessBase: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('viralResistance')}</span>
                              <span className="slider-value">{Math.round(viralRes * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0.02}
                              max={0.85}
                              step={0.02}
                              value={viralRes}
                              onChange={(e) => updateTrait({ viralResist: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('preferredTemp')}</span>
                              <span className="slider-value">{Math.round(optTemp)}&deg;C</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0}
                              max={75}
                              step={1}
                              value={optTemp}
                              onChange={(e) => updateTrait({ optTemp: parseFloat(e.target.value) })}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('toxinResistance')}</span>
                              <span className="slider-value">{Math.round(toxRes * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={0}
                              max={0.9}
                              step={0.02}
                              value={toxRes}
                              onChange={(e) => updateTrait({ toxResist: parseFloat(e.target.value) })}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Group 2: Neural Brain */}
                  <div className={`accordion-group${openGeneGroup.brain ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="accordion-trigger"
                      aria-expanded={openGeneGroup.brain}
                      onClick={() => toggleGeneGroup('brain')}
                    >
                      <span className="accordion-title">{t('neuralBrain')}</span>
                      <span className="accordion-meta">
                        <span className="accordion-summary">
                          {t('brainFood')} {brain.foodWeight >= 0 ? '+' : ''}
                          {brain.foodWeight.toFixed(1)} &middot; {t('preyShort')}{' '}
                          {brain.preyWeight >= 0 ? '+' : ''}
                          {brain.preyWeight.toFixed(1)}
                        </span>
                        <span className="accordion-chevron" aria-hidden="true">
                          {openGeneGroup.brain ? '▾' : '▸'}
                        </span>
                      </span>
                    </button>
                    {openGeneGroup.brain && (
                      <div className="accordion-body">
                        <div className="slider-list">
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('foodAttraction')}</span>
                              <span className="slider-value">{brain.foodWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.foodWeight}
                              onChange={(e) => updateBrain('foodWeight', parseFloat(e.target.value))}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('huntAvoidPrey')}</span>
                              <span className="slider-value">{brain.preyWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.preyWeight}
                              onChange={(e) => updateBrain('preyWeight', parseFloat(e.target.value))}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('boldFleeThreats')}</span>
                              <span className="slider-value">{brain.threatWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.threatWeight}
                              onChange={(e) => updateBrain('threatWeight', parseFloat(e.target.value))}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('schoolSoloKin')}</span>
                              <span className="slider-value">{brain.trailWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.trailWeight}
                              onChange={(e) => updateBrain('trailWeight', parseFloat(e.target.value))}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('seekLightDark')}</span>
                              <span className="slider-value">{brain.lightWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.lightWeight}
                              onChange={(e) => updateBrain('lightWeight', parseFloat(e.target.value))}
                            />
                          </div>
                          <div className="slider-field">
                            <div className="slider-label-row">
                              <span className="slider-label">{t('caveWallOpenSea')}</span>
                              <span className="slider-value">{brain.wallWeight.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              className="slider-input"
                              min={-1.5}
                              max={1.5}
                              step={0.05}
                              value={brain.wallWeight}
                              onChange={(e) => updateBrain('wallWeight', parseFloat(e.target.value))}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Group 3: Colony & Symbionts */}
                  <div className={`accordion-group${openGeneGroup.colony ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="accordion-trigger"
                      aria-expanded={openGeneGroup.colony}
                      onClick={() => toggleGeneGroup('colony')}
                    >
                      <span className="accordion-title">{t('colonySymbionts')}</span>
                      <span className="accordion-meta">
                        <span className="accordion-summary">
                          {patLabel} &middot; {symCount}/2 {t('symShort')}
                        </span>
                        <span className="accordion-chevron" aria-hidden="true">
                          {openGeneGroup.colony ? '▾' : '▸'}
                        </span>
                      </span>
                    </button>
                    {openGeneGroup.colony && (
                      <div className="accordion-body">
                        <div className="slider-field">
                          <span className="slider-label">{t('colonyPattern')}</span>
                          <div
                            className="segmented"
                            style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
                            role="group"
                            aria-label={t('colonyPattern')}
                          >
                            {(['none', 'chain', 'branch', 'ring'] as const).map((p) => (
                              <button
                                key={p}
                                type="button"
                                className={`segmented-btn${pat === p ? ' is-active' : ''}`}
                                onClick={() =>
                                  setGenome((prev) => ({
                                    ...prev,
                                    colonyPattern: p,
                                    colonyMaxSize:
                                      p === 'none'
                                        ? 1
                                        : Math.max(2, prev.colonyMaxSize ?? 4),
                                  }))
                                }
                              >
                                {p === 'none'
                                  ? t('patNone')
                                  : p === 'chain'
                                    ? t('patChain')
                                    : p === 'branch'
                                      ? t('patBranch')
                                      : t('patRing')}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="slider-field">
                          <div className="slider-label-row">
                            <span className="slider-label">{t('maxColonySize')}</span>
                            <span className="slider-value">
                              {pat === 'none' ? '—' : Math.max(2, genome.colonyMaxSize ?? 4)}
                            </span>
                          </div>
                          <input
                            type="range"
                            className="slider-input"
                            min={2}
                            max={6}
                            step={1}
                            disabled={pat === 'none'}
                            value={Math.max(2, genome.colonyMaxSize ?? 4)}
                            onChange={(e) =>
                              setGenome((prev) => ({
                                ...prev,
                                colonyMaxSize: parseInt(e.target.value, 10),
                              }))
                            }
                          />
                        </div>

                        <div className="slider-field">
                          <div className="slider-label-row">
                            <span className="slider-label">{t('endosymbionts')}</span>
                            <span className="slider-value">{symCount} / 2</span>
                          </div>
                          <div className="role-palette-grid">
                            {SYMBIONT_ROLES.map((sRole) => {
                              const bit = getExclusiveRoleBit(sRole);
                              const isNative = isRoleFunctionalForRace(sRole, genome.race);
                              const active = (symMask & bit) !== 0;
                              const atCap = !active && symCount >= 2;
                              const entry = ROLE_PALETTE[sRole];
                              return (
                                <button
                                  key={sRole}
                                  type="button"
                                  disabled={isNative || atCap}
                                  className={`species-chip${active ? ' is-selected' : ''}`}
                                  style={isNative || atCap ? { opacity: 0.48, cursor: 'not-allowed' } : undefined}
                                  onClick={() => {
                                    setGenome((prev) => {
                                      const curMask = prev.symbiontMask ?? 0;
                                      const nextMask = active ? curMask & ~bit : curMask | bit;
                                      return {
                                        ...prev,
                                        symbiontMask: nextMask,
                                        traits: {
                                          ...prev.traits,
                                          metabolismMul: computeGenomeMetabolism(
                                            prev.nodes,
                                            prev.traits,
                                            nextMask
                                          ),
                                        },
                                      };
                                    });
                                  }}
                                >
                                  <span
                                    className="swatch-dot"
                                    style={{ backgroundColor: entry.hex }}
                                  />
                                  <span className="species-chip-name">
                                    {roleName(sRole)}
                                    {isNative ? ` ${t('nativeTag')}` : ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {!validation.valid && (
              <p className="designer-error">
                {validation.errors.map((err) => translateValidationError(err)).join(' ')}
              </p>
            )}
            {statusMsg && <p className="matrix-hint">{statusMsg}</p>}

            <div className="btn-row" style={{ gap: 5, marginTop: 'auto' }}>
              <input
                type="text"
                className="designer-input"
                placeholder={t('shareCodePlaceholder')}
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                style={{ flex: 1, minWidth: 0, fontSize: 10 }}
              />
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => {
                  const decoded = decodeGenomeShareCode(importCode);
                  if (!decoded) {
                    setStatusMsg(t('statusInvalidCode'));
                    return;
                  }
                  loadTemplate(decoded);
                  setImportCode('');
                  setStatusMsg(`${t('statusLoadedPrefix')} "${decoded.name}" (${t('statusLoadedFromCode')})`);
                }}
              >
                {t('importBtn')}
              </button>
              <button
                type="button"
                className="btn btn-compact"
                disabled={!validation.valid}
                onClick={() => {
                  const code = encodeGenomeShareCode(finalizedGenome());
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(code).then(
                      () => setStatusMsg(t('statusCopiedCode')),
                      () => {
                        setImportCode(code);
                        setStatusMsg(t('statusCodeInBoxManual'));
                      }
                    );
                  } else {
                    setImportCode(code);
                    setStatusMsg(t('statusCodeInBox'));
                  }
                }}
              >
                {t('shareBtn')}
              </button>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSave(g);
                  setStatusMsg(`${t('statusSavedPrefix')} "${g.name}"`);
                }}
              >
                {t('saveSpecies')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSpawn(g, 1);
                  setStatusMsg(`${t('statusSpawnedPrefix')} ${g.name}`);
                }}
              >
                {t('spawnX1')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSpawn(g, 5);
                  setStatusMsg(`${t('statusSpawnedPrefix')} 5x ${g.name}`);
                }}
              >
                {t('spawnX5')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
