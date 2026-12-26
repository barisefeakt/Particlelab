import React, { useMemo, useState } from 'react';
import { DOT_PALETTE_HEX, resolveDotColorIndex, ROLE_PALETTE } from '../config/palette';
import {
  autoBraceGenome,
  cloneGenome,
  computeGenomeMetabolism,
  resolveGenomeBrain,
  STARTER_GENOMES,
  validateGenome,
} from '../sim/genome';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../sim/organisms';
import { isRoleFunctionalForRace, RACES } from '../sim/races';
import {
  type GenomeEdge,
  type OrganismGenome,
  type RaceId,
  ROLE_CORE,
  ROLE_MEMBRANE,
} from '../sim/types';

export interface CellDesignerModalProps {
  initialGenome: OrganismGenome | null;
  customGenomes: OrganismGenome[];
  onClose: () => void;
  onSave: (genome: OrganismGenome) => void;
  onSpawn: (genome: OrganismGenome, count: number) => void;
}

type DesignerTool = 'place' | 'bond' | 'delete';

const PLACEABLE_ROLES = [4, 2, 0, 1, 3, 6, 11, 12, 7, 8, 9, 10] as const;

const SVG_W = 360;
const SVG_H = 260;
const VIEW_SCALE = 2.4; // world units -> px

function toSvgX(dx: number): number {
  return SVG_W * 0.5 + dx * VIEW_SCALE;
}
function toSvgY(dy: number): number {
  return SVG_H * 0.5 - dy * VIEW_SCALE;
}
function fromSvgX(sx: number): number {
  return Math.round((sx - SVG_W * 0.5) / VIEW_SCALE);
}
function fromSvgY(sy: number): number {
  return Math.round((SVG_H * 0.5 - sy) / VIEW_SCALE);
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
  const [statusMsg, setStatusMsg] = useState<string>('');

  const validation = useMemo(() => validateGenome(genome), [genome]);
  const metab = useMemo(
    () => computeGenomeMetabolism(genome.nodes, genome.traits),
    [genome.nodes, genome.traits]
  );

  const selectedIsForeign = !isRoleFunctionalForRace(selectedRole, genome.race);

  const loadTemplate = (tpl: OrganismGenome) => {
    const c = cloneGenome(tpl);
    c.id = tpl.isCustom ? tpl.id : `custom-${Date.now()}`;
    c.isCustom = true;
    setBondStart(null);
    setGenome(c);
    setStatusMsg(`Loaded ${tpl.name}`);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== 'place') return;
    if (genome.nodes.length >= 22) {
      setStatusMsg('Max 22 dots reached.');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const sy = ((e.clientY - rect.top) / rect.height) * SVG_H;
    const dx = Math.max(-68, Math.min(68, fromSvgX(sx)));
    const dy = Math.max(-48, Math.min(48, fromSvgY(sy)));

    // Auto-prevent exact overlap
    for (const n of genome.nodes) {
      if (Math.hypot(n.dx - dx, n.dy - dy, n.dz - zLayer) < 12) {
        setStatusMsg('Too close to another dot.');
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

  const handleNodeClick = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    if (tool === 'delete') {
      setBondStart(null);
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
      } else if (bondStart === idx) {
        setBondStart(null);
      } else {
        const lo = bondStart < idx ? bondStart : idx;
        const hi = bondStart < idx ? idx : bondStart;
        setGenome((prev) => {
          const exists = prev.edges.some(([a, b]) => (a === lo && b === hi) || (a === hi && b === lo));
          const nextEdges = exists
            ? prev.edges.filter(([a, b]) => !((a === lo && b === hi) || (a === hi && b === lo)))
            : [...prev.edges, [lo, hi, 1.0] as GenomeEdge];
          return { ...prev, edges: nextEdges };
        });
        setBondStart(null);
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

  const finalizedGenome = (): OrganismGenome => ({
    ...cloneGenome(genome),
    id: genome.id || `custom-${Date.now()}`,
    name: genome.name.trim() || 'Custom Cell',
    isCustom: true,
    traits: { ...genome.traits, metabolismMul: metab },
  });

  return (
    <div className="designer-backdrop" role="dialog" aria-modal="true" aria-label="Cell Designer">
      <div className="designer-modal">
        <header className="designer-header">
          <div>
            <h2 className="designer-title">Cell &amp; Genome Designer</h2>
            <span className="hud-subtitle">
              {genome.nodes.length}/22 dots &middot; {genome.edges.length} bonds &middot;
              Metabolism {metab.toFixed(2)}&times;
            </span>
          </div>
          <button type="button" className="hud-collapse-btn" onClick={onClose}>
            Close &times;
          </button>
        </header>

        <div className="designer-body">
          <div className="designer-left">
            <div className="designer-row">
              <label className="designer-label" htmlFor="designer-name">
                Name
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
              <span className="designer-label">Race</span>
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
                    {r.shortName}
                  </button>
                ))}
              </div>
            </div>

            <div className="designer-row">
              <label className="designer-label" htmlFor="designer-template">
                Template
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
                  Load template...
                </option>
                <option value="__blank__">Blank (1 Core dot)</option>
                {STARTER_GENOMES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({RACES[g.race].shortName})
                  </option>
                ))}
                {customGenomes.map((g) => (
                  <option key={g.id} value={g.id}>
                    ★ {g.name} ({RACES[g.race].shortName})
                  </option>
                ))}
              </select>
            </div>

            <div className="tool-row">
              {(['place', 'bond', 'delete'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn btn-compact btn-grow${tool === t ? ' btn-primary' : ''}`}
                  onClick={() => {
                    setTool(t);
                    setBondStart(null);
                  }}
                >
                  {t === 'place' ? 'Place / Paint' : t === 'bond' ? 'Wire Bond' : 'Delete Dot'}
                </button>
              ))}
            </div>

            <svg
              className="designer-canvas"
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              onClick={handleSvgClick}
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
              <rect width={SVG_W} height={SVG_H} fill="url(#designerGrid)" />
              <line
                x1={SVG_W / 2}
                y1={0}
                x2={SVG_W / 2}
                y2={SVG_H}
                stroke="rgba(56,189,248,0.22)"
                strokeDasharray="4 4"
              />
              <line
                x1={0}
                y1={SVG_H / 2}
                x2={SVG_W}
                y2={SVG_H / 2}
                stroke="rgba(56,189,248,0.22)"
                strokeDasharray="4 4"
              />
              {genome.edges.map(([a, b], idx) => {
                const na = genome.nodes[a];
                const nb = genome.nodes[b];
                if (!na || !nb) return null;
                return (
                  <line
                    key={`e-${idx}`}
                    x1={toSvgX(na.dx)}
                    y1={toSvgY(na.dy)}
                    x2={toSvgX(nb.dx)}
                    y2={toSvgY(nb.dy)}
                    stroke="rgba(226,232,240,0.48)"
                    strokeWidth="2"
                  />
                );
              })}
              {genome.nodes.map((n, idx) => {
                const color =
                  DOT_PALETTE_HEX[resolveDotColorIndex(n.role, genome.race, 1, true, n.role)] ??
                  '#ffffff';
                const isSelected = bondStart === idx;
                const foreign = !isRoleFunctionalForRace(n.role, genome.race);
                return (
                  <g
                    key={`n-${idx}`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => handleNodeClick(e, idx)}
                  >
                    <circle
                      cx={toSvgX(n.dx)}
                      cy={toSvgY(n.dy)}
                      r={isSelected ? 10 : 8}
                      fill={color}
                      stroke={isSelected ? '#ffffff' : foreign ? '#fbbf24' : '#0f172a'}
                      strokeWidth={isSelected ? 2.5 : foreign ? 2 : 1.5}
                      strokeDasharray={foreign ? '3 2' : undefined}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-compact btn-grow"
                onClick={() => {
                  setGenome((prev) => autoBraceGenome(prev));
                  setStatusMsg('Auto-braced springs.');
                }}
              >
                Auto-Brace
              </button>
              <button
                type="button"
                className="btn btn-compact btn-grow"
                onClick={() => {
                  setBondStart(null);
                  setGenome(makeBlankGenome(genome.race));
                }}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="designer-right">
            <span className="section-title">Dot Role Palette</span>
            <div className="role-palette-grid">
              {PLACEABLE_ROLES.map((rId) => {
                const entry = ROLE_PALETTE[rId];
                const foreign = !isRoleFunctionalForRace(rId, genome.race);
                return (
                  <button
                    key={rId}
                    type="button"
                    className={`species-chip${selectedRole === rId ? ' is-selected' : ''}`}
                    title={`${ROLE_LABELS[rId]} — ${ROLE_DESCRIPTIONS[rId]}`}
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
                      {entry.name}
                      {foreign ? ' *' : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedIsForeign && (
              <p className="designer-warn">
                * Foreign race role: inert on {RACES[genome.race].name}, acts as bonus nutrition
                when eaten by another race.
              </p>
            )}

            <div className="slider-list">
              <div className="slider-field">
                <div className="slider-label-row">
                  <span className="slider-label">Z-Layer Offset</span>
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

              <div className="slider-field">
                <div className="slider-label-row">
                  <span className="slider-label">Thrust Power</span>
                  <span className="slider-value">{genome.traits.thrustMul.toFixed(2)}&times;</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={genome.traits.thrustMul}
                  onChange={(e) =>
                    setGenome((prev) => ({
                      ...prev,
                      traits: { ...prev.traits, thrustMul: parseFloat(e.target.value) },
                    }))
                  }
                />
              </div>

              <div className="slider-field">
                <div className="slider-label-row">
                  <span className="slider-label">Wave Speed</span>
                  <span className="slider-value">{genome.traits.waveFreqMul.toFixed(2)}&times;</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={genome.traits.waveFreqMul}
                  onChange={(e) =>
                    setGenome((prev) => ({
                      ...prev,
                      traits: { ...prev.traits, waveFreqMul: parseFloat(e.target.value) },
                    }))
                  }
                />
              </div>

              <div className="slider-field">
                <div className="slider-label-row">
                  <span className="slider-label">Bud Threshold</span>
                  <span className="slider-value">{genome.traits.budThreshold.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={1.05}
                  max={1.85}
                  step={0.02}
                  value={genome.traits.budThreshold}
                  onChange={(e) =>
                    setGenome((prev) => ({
                      ...prev,
                      traits: { ...prev.traits, budThreshold: parseFloat(e.target.value) },
                    }))
                  }
                />
              </div>

              <div className="slider-field">
                <div className="slider-label-row">
                  <span className="slider-label">Bond Stiffness</span>
                  <span className="slider-value">{Math.round(genome.traits.stiffnessBase)}</span>
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={280}
                  max={620}
                  step={10}
                  value={genome.traits.stiffnessBase}
                  onChange={(e) =>
                    setGenome((prev) => ({
                      ...prev,
                      traits: { ...prev.traits, stiffnessBase: parseFloat(e.target.value) },
                    }))
                  }
                />
              </div>

              {(() => {
                const brain = resolveGenomeBrain(genome);
                const updateBrain = (k: keyof typeof brain, v: number) =>
                  setGenome((prev) => ({
                    ...prev,
                    brain: { ...resolveGenomeBrain(prev), [k]: v },
                  }));
                return (
                  <>
                    <div className="slider-field">
                      <div className="slider-label-row">
                        <span className="slider-label">Hunt vs Avoid Prey</span>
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
                        <span className="slider-label">Bold vs Flee Threats</span>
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
                        <span className="slider-label">School vs Solo Kin</span>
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
                        <span className="slider-label">Cave Wall vs Open Sea</span>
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
                  </>
                );
              })()}
            </div>

            {!validation.valid && (
              <p className="designer-error">{validation.errors.join(' ')}</p>
            )}
            {statusMsg && <p className="matrix-hint">{statusMsg}</p>}

            <div className="btn-row" style={{ marginTop: 'auto' }}>
              <button
                type="button"
                className="btn btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSave(g);
                  setStatusMsg(`Saved "${g.name}"`);
                }}
              >
                Save Species
              </button>
              <button
                type="button"
                className="btn btn-primary btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSpawn(g, 1);
                  setStatusMsg(`Spawned ${g.name}`);
                }}
              >
                Spawn &times;1
              </button>
              <button
                type="button"
                className="btn btn-primary btn-compact btn-grow"
                disabled={!validation.valid}
                onClick={() => {
                  const g = finalizedGenome();
                  onSpawn(g, 5);
                  setStatusMsg(`Spawned 5x ${g.name}`);
                }}
              >
                Spawn &times;5
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
