import React, { useState } from 'react';
import { BIOMES } from '../sim/biomes';
import { STARTER_GENOMES } from '../sim/genome';
import { RACES } from '../sim/races';
import {
  type BoundaryMode,
  type HudSnapshot,
  MAX_PARTICLES,
  type OpticsParams,
  type OrganismArchetypeId,
  type OrganismGenome,
  type RaceId,
  type SimMode,
  type SimParams,
  type VirusKind,
  type WorldSetupConfig,
} from '../sim/types';
import { CellDesignerModal } from './CellDesignerModal';
import { InfoTip } from './InfoTip';
import { PopulationChart } from './PopulationChart';
import { WorldSetupModal } from './WorldSetupModal';

export interface SimControllerApi {
  getSnapshot(): HudSnapshot;
  subscribe(listener: (snapshot: HudSnapshot) => void): () => void;
  setMode(mode: SimMode): void;
  setHighlightedRace(race: RaceId | null): void;
  getHighlightedRace(): RaceId | null;
  setPaused(paused: boolean): void;
  resetPositions(): void;
  resetPhysics(): void;
  resetOptics(): void;
  resetWorldSettings(): void;
  resetView(): void;
  zoomBy(factor: number): void;
  clearInspect(): void;
  setFollowInspected(follow: boolean): void;
  spawnOrganism(archetype: OrganismArchetypeId): void;
  spawnGenome(genome: OrganismGenome, count?: number): void;
  spawnVirus(kind?: VirusKind): void;
  launchCustomWorld(config: WorldSetupConfig): void;
  saveCustomGenome(genome: OrganismGenome): void;
  deleteCustomGenome(id: string): void;
  setMatrixValue(row: number, col: number, value: number): void;
  randomizeMatrix(): void;
  symmetrizeMatrix(): void;
  zeroMatrix(): void;
  setRaceDiplomacy(row: number, col: number, value: number): void;
  loadPreset(presetId: string): void;
  addSpecies(): void;
  removeSpecies(typeIdx: number): void;
  setTypeCount(typeIdx: number, count: number): void;
  redistributeEvenly(): void;
  updateParams(patch: Partial<SimParams>): void;
  updateOptics(patch: Partial<OpticsParams>): void;
}

export interface ControlPanelProps {
  snapshot: HudSnapshot;
  controller: SimControllerApi;
}

interface AccordionGroupProps {
  id: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const AccordionGroup: React.FC<AccordionGroupProps> = ({
  id,
  title,
  summary,
  open,
  onToggle,
  children,
}) => (
  <div className={`accordion-group${open ? ' is-open' : ''}`}>
    <button
      type="button"
      id={`acc-btn-${id}`}
      className="accordion-trigger"
      aria-expanded={open}
      aria-controls={`acc-panel-${id}`}
      onClick={onToggle}
    >
      <span className="accordion-title">{title}</span>
      <span className="accordion-meta">
        <span className="accordion-summary">{summary}</span>
        <span className="accordion-chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </span>
    </button>
    {open && (
      <div
        id={`acc-panel-${id}`}
        role="region"
        aria-labelledby={`acc-btn-${id}`}
        className="accordion-body"
      >
        {children}
      </div>
    )}
  </div>
);

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatSimTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function getDiplomacyBg(value: number): string {
  const mag = Math.min(1, Math.abs(value));
  if (mag < 0.02) return '#1D2632';
  const alpha = (0.16 + mag * 0.58).toFixed(3);
  return value > 0 ? `rgba(56, 232, 255, ${alpha})` : `rgba(255, 77, 148, ${alpha})`;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({ snapshot, controller }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [designerSeed, setDesignerSeed] = useState<OrganismGenome | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [highlightedRace, setHighlightedRace] = useState<RaceId | null>(null);
  const [openGroups, setOpenGroups] = useState<{
    bio: boolean;
    env: boolean;
    physics: boolean;
    optics: boolean;
  }>({
    bio: true,
    env: false,
    physics: false,
    optics: false,
  });

  const toggleGroup = (key: 'bio' | 'env' | 'physics' | 'optics') => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const {
    params,
    optics,
    raceCounts,
    raceMatrix,
    customGenomes,
    fps,
    simStepMs,
    usingWorker,
    camera,
    organismCount,
    lineageCount,
    bondCount,
    virionCount,
    infectedCount,
    endosymbiosisCount,
    grabState,
    inspectedOrganism,
    followInspected,
    season,
    history,
    simTime,
  } = snapshot;
  const timerText = formatSimTime(simTime);
  const roundedFps = Math.round(fps);

  const toggleHighlightRace = (rId: RaceId) => {
    setHighlightedRace((prev) => {
      const next = prev === rId ? null : rId;
      controller.setHighlightedRace(next);
      return next;
    });
  };

  const handleBoundaryChange = (mode: BoundaryMode) => {
    if (params.boundaryMode !== mode) {
      controller.updateParams({ boundaryMode: mode });
    }
  };

  const openDesigner = (seed: OrganismGenome | null = null) => {
    setDesignerSeed(seed);
    setDesignerOpen(true);
  };

  const worldSetupModal = setupOpen ? (
    <WorldSetupModal
      customGenomes={customGenomes}
      defaultCap={params.carryingCapacity}
      defaultVirusesEnabled={params.virusesEnabled}
      defaultMaxVirions={params.maxVirions}
      onClose={() => setSetupOpen(false)}
      onQuickReset={() => {
        controller.resetPositions();
        setSetupOpen(false);
      }}
      onLaunch={(cfg) => {
        controller.launchCustomWorld(cfg);
        setSetupOpen(false);
      }}
    />
  ) : null;

  const designerModal = designerOpen ? (
    <CellDesignerModal
      initialGenome={designerSeed}
      customGenomes={customGenomes}
      onClose={() => setDesignerOpen(false)}
      onSave={(g) => controller.saveCustomGenome(g)}
      onSpawn={(g, count) => controller.spawnGenome(g, count)}
    />
  ) : null;

  const inspectCard = inspectedOrganism ? (
    <div className="inspector-card" role="region" aria-label="Selected organism inspector">
      <div className="inspector-header">
        <div className="inspector-title">
          <span className="inspector-name">{inspectedOrganism.name}</span>
          <span className="inspector-id">#{inspectedOrganism.id}</span>
        </div>
        <span className={`ai-pill ai-${inspectedOrganism.aiState}`}>
          {inspectedOrganism.aiState}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Race &amp; Gen</span>
        <span
          className="inspector-val"
          style={{ color: RACES[inspectedOrganism.race]?.accentHex }}
        >
          {inspectedOrganism.raceName} &middot; Gen {inspectedOrganism.generation}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Lineage / Mut</span>
        <span className="inspector-val">
          L{inspectedOrganism.lineageId} &middot; {inspectedOrganism.mutationCount} mut
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Biome</span>
        <span className="inspector-val">{inspectedOrganism.biomeName}</span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Climate</span>
        <span className="inspector-val">
          Opt {Math.round(inspectedOrganism.optTemp)}&deg;C &middot; ToxRes{' '}
          {Math.round(inspectedOrganism.toxResist * 100)}%
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Water Depth</span>
        <span className="inspector-val">
          {inspectedOrganism.waterDepth < 0.36
            ? 'Shallow'
            : inspectedOrganism.waterDepth > 0.68
              ? 'Abyssal'
              : 'Mid'}{' '}
          &middot; {Math.round(inspectedOrganism.waterDepth * 100)}%
        </span>
      </div>
      {inspectedOrganism.symbiontRoles.length > 0 && (
        <div className="inspector-row">
          <span className="inspector-label">Symbionts</span>
          <span className="inspector-val" style={{ color: '#2DD4BF' }}>
            +{inspectedOrganism.symbiontRoles.join(', +')}
          </span>
        </div>
      )}
      {inspectedOrganism.infected && (
        <div className="inspector-row">
          <span className="inspector-label">Infection</span>
          <span className="inspector-val" style={{ color: '#A3E635' }}>
            Viral Load {Math.round(inspectedOrganism.infectionProgress * 100)}%
          </span>
        </div>
      )}
      {!inspectedOrganism.infected && inspectedOrganism.prophage && (
        <div className="inspector-row">
          <span className="inspector-label">Genome</span>
          <span className="inspector-val" style={{ color: '#C084FC' }}>
            Prophage Carrier (Dormant)
          </span>
        </div>
      )}
      {!inspectedOrganism.infected && inspectedOrganism.immune && (
        <div className="inspector-row">
          <span className="inspector-label">Immunity</span>
          <span className="inspector-val" style={{ color: '#7DD3FC' }}>
            Strain Immune
          </span>
        </div>
      )}
      <div className="inspector-row">
        <span className="inspector-label">Attachment</span>
        <span
          className="inspector-val"
          style={
            inspectedOrganism.colonySize > 1 || inspectedOrganism.colonyBonds > 0
              ? { color: '#E2E8F0' }
              : inspectedOrganism.anchored
                ? { color: '#D9A066' }
                : undefined
          }
        >
          {(() => {
            const patLabel =
              inspectedOrganism.colonyPattern === 'chain'
                ? 'Chain'
                : inspectedOrganism.colonyPattern === 'branch'
                  ? 'Branch'
                  : inspectedOrganism.colonyPattern === 'ring'
                    ? 'Ring'
                    : 'Colony';
            const roleLabel = inspectedOrganism.colonyBonds >= 2 ? 'Interior' : 'Tip';
            const isCol = inspectedOrganism.colonySize > 1 || inspectedOrganism.colonyBonds > 0;
            const colText = `${patLabel} (${inspectedOrganism.colonySize}/${inspectedOrganism.colonyMaxSize} · ${roleLabel})`;
            if (inspectedOrganism.anchored && isCol) return `Anchored · ${colText}`;
            if (isCol) return colText;
            if (inspectedOrganism.anchored) return 'Anchored on Rock';
            return 'Free-Drifting';
          })()}
        </span>
      </div>
      <div className="brain-tags" aria-label="Evolved neural instincts">
        <span className="brain-tag">
          Food {inspectedOrganism.brain.foodWeight >= 0 ? '+' : ''}
          {inspectedOrganism.brain.foodWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.preyWeight >= 0.3 ? 'Hunt' : 'Avoid'}{' '}
          {inspectedOrganism.brain.preyWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.threatWeight < -0.15 ? 'Flee' : 'Bold'}{' '}
          {inspectedOrganism.brain.threatWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          Pack {inspectedOrganism.brain.trailWeight >= 0 ? '+' : ''}
          {inspectedOrganism.brain.trailWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.lightWeight >= 0 ? 'Light' : 'Dark'}{' '}
          {inspectedOrganism.brain.lightWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.wallWeight >= 0 ? 'Cave' : 'Open'}{' '}
          {inspectedOrganism.brain.wallWeight.toFixed(1)}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Energy</span>
        <span className="inspector-val">{inspectedOrganism.avgEnergy.toFixed(2)} / 2.00</span>
      </div>
      <div className="energy-bar-track">
        <div
          className="energy-bar-fill"
          style={{ width: `${clamp((inspectedOrganism.avgEnergy / 2.0) * 100, 0, 100)}%` }}
        />
      </div>
      <div className="inspector-stats">
        <span>{inspectedOrganism.dotCount} dots</span>
        <span>{Math.floor(inspectedOrganism.ageSeconds)}s old</span>
        <span>{inspectedOrganism.offspring} kids</span>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className={`btn btn-compact btn-grow${followInspected ? ' btn-primary' : ''}`}
          aria-pressed={followInspected}
          onClick={() => controller.setFollowInspected(!followInspected)}
        >
          {followInspected ? 'Following' : 'Follow'}
        </button>
        <button
          type="button"
          className="btn btn-compact btn-grow"
          onClick={() => openDesigner(inspectedOrganism.genome)}
        >
          Clone
        </button>
        <button
          type="button"
          className="btn btn-compact"
          onClick={() => controller.clearInspect()}
        >
          &times;
        </button>
      </div>
    </div>
  ) : null;

  const grabOverlay = grabState.active ? (
    <div
      className="grab-reticle"
      aria-hidden="true"
      style={{
        left: grabState.screenX,
        top: grabState.screenY,
        width: grabState.radiusPx * 2,
        height: grabState.radiusPx * 2,
      }}
    >
      <span className="grab-badge">
        {grabState.count} pts &middot; Z {grabState.zNorm.toFixed(2)}
      </span>
    </div>
  ) : null;

  if (collapsed) {
    return (
      <>
        {grabOverlay}
        {inspectCard}
        {designerModal}
        {worldSetupModal}
        <div className="hud-shell is-collapsed">
          <button
            type="button"
            className="hud-toggle-btn"
            aria-expanded={false}
            aria-label="Open simulation controls"
            onClick={() => setCollapsed(false)}
          >
            <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
            <span className="hud-toggle-label">
              Controls &middot; {timerText}
              {params.simSpeed !== 1 ? ` · ${params.simSpeed}×` : ''}
            </span>
            <span className="hud-toggle-icon" aria-hidden="true">
              &#9776;
            </span>
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {grabOverlay}
      {inspectCard}
      {designerModal}
      {worldSetupModal}
      <div className="hud-shell">
        <aside className="hud-panel" aria-label="Simulation controls">
          <header className="hud-header">
            <div className="hud-title-group">
              <div className="hud-title-row">
                <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
                <h1 className="hud-title">ParticleLab</h1>
                {usingWorker && <span className="worker-badge">MT</span>}
                <span className="sim-timer" title="Elapsed in-game time">
                  {timerText}
                </span>
              </div>
              <span className="hud-subtitle">
                {params.totalParticles.toLocaleString()} pts &middot; {organismCount} orgs &middot;{' '}
                {roundedFps} FPS &middot; {simStepMs.toFixed(1)}ms
              </span>
            </div>
            <button
              type="button"
              className="hud-collapse-btn"
              aria-expanded={true}
              aria-label="Collapse simulation controls"
              title="Retract controls to top-right button"
              onClick={() => setCollapsed(true)}
            >
              Hide &times;
            </button>
          </header>

          <div className="hud-toolbar">
            <button
              type="button"
              className="btn btn-primary btn-compact btn-grow"
              onClick={() => controller.setPaused(!params.paused)}
            >
              {params.paused ? 'Play' : 'Pause'}
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => openDesigner(null)}
            >
              Designer
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => setSetupOpen(true)}
            >
              New World
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => controller.resetWorldSettings()}
            >
              Reset Settings
            </button>
          </div>

          <div className="hud-speed-bar">
            <div className="segmented speed-seg" role="group" aria-label="Simulation speed">
              {[0.5, 1, 2, 4, 8].map((spd) => {
                const active = Math.abs(params.simSpeed - spd) < 0.01;
                return (
                  <button
                    key={spd}
                    type="button"
                    className={`segmented-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => controller.updateParams({ simSpeed: spd })}
                  >
                    {spd}&times;
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hud-scroll">
            <AccordionGroup
              id="bio"
              title="Biology & Evolution"
              summary={`${organismCount} orgs · ${lineageCount} sp`}
              open={openGroups.bio}
              onToggle={() => toggleGroup('bio')}
            >
              <section className="hud-section" aria-label="Races and Evolution">
                <div className="section-header">
                  <h2 className="section-title">Races &amp; Evolution</h2>
                  {highlightedRace !== null ? (
                    <button
                      type="button"
                      className="btn btn-compact"
                      style={{
                        borderColor: RACES[highlightedRace].accentHex,
                        color: RACES[highlightedRace].accentHex,
                        padding: '2px 7px',
                      }}
                      onClick={() => toggleHighlightRace(highlightedRace)}
                    >
                      Focus: {RACES[highlightedRace].shortName} &times;
                    </button>
                  ) : (
                    <span className="section-meta">{bondCount.toLocaleString()} bonds</span>
                  )}
                </div>

                <div className="biome-legend">
                  {RACES.map((r) => {
                    const isSelected = highlightedRace === r.id;
                    const isDimmed = highlightedRace !== null && !isSelected;
                    return (
                      <div
                        key={r.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        className={`biome-card is-selectable${isSelected ? ' is-highlighted' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                        style={
                          isSelected
                            ? {
                                borderColor: r.accentHex,
                                boxShadow: `0 0 0 1px ${r.accentHex}55, inset 0 0 16px ${r.accentHex}22`,
                              }
                            : undefined
                        }
                        onClick={() => toggleHighlightRace(r.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleHighlightRace(r.id);
                          }
                        }}
                      >
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: r.accentHex, borderColor: 'rgba(255,255,255,0.5)' }}
                        />
                        <span className="biome-name">
                          {r.name} ({raceCounts[r.id] ?? 0})
                        </span>
                        <InfoTip text={r.summary} label={`${r.name} info`} />
                      </div>
                    );
                  })}
                </div>

                <PopulationChart history={history} />

                <div className="brain-tags" aria-label="Viral and endosymbiosis telemetry">
                  <span className="brain-tag" title="Free acellular lytic phage virions">
                    Virions {virionCount}
                  </span>
                  <span className="brain-tag" title="Currently infected host organisms" style={infectedCount > 0 ? { color: '#A3E635' } : undefined}>
                    Infected {infectedCount}
                  </span>
                  <span className="brain-tag" title="Endosymbiotic organelle assimilation events" style={endosymbiosisCount > 0 ? { color: '#2DD4BF' } : undefined}>
                    Symbioses {endosymbiosisCount}
                  </span>
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-mutation-rate">
                      Mutation Rate
                    </label>
                    <span className="slider-value">
                      {Math.round(params.mutationRate * 100)}%
                    </span>
                  </div>
                  <input
                    id="ctrl-mutation-rate"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={1}
                    step={0.05}
                    value={params.mutationRate}
                    onChange={(e) =>
                      controller.updateParams({ mutationRate: parseFloat(e.target.value) })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-carrying-capacity">
                      Population Cap
                    </label>
                    <InfoTip
                      text="Ecosystem stabilizes around this particle target by slowing reproduction, dissolving excess free nutrients, and increasing competition above the cap."
                      label="Population Cap info"
                    />
                    <span className="slider-value">
                      {params.totalParticles.toLocaleString()} /{' '}
                      {params.carryingCapacity.toLocaleString()}
                    </span>
                  </div>
                  <input
                    id="ctrl-carrying-capacity"
                    type="range"
                    className="slider-input"
                    min={1000}
                    max={MAX_PARTICLES}
                    step={250}
                    value={clamp(params.carryingCapacity, 1000, MAX_PARTICLES)}
                    onChange={(e) =>
                      controller.updateParams({
                        carryingCapacity: parseInt(e.target.value, 10),
                      })
                    }
                  />
                </div>

                <div className="toggle-row">
                  <label className="toggle-chip">
                    <input
                      type="checkbox"
                      checked={optics.showBonds}
                      onChange={(e) => controller.updateOptics({ showBonds: e.target.checked })}
                    />
                    <span>Show Bonds</span>
                  </label>
                  <label className="toggle-chip" title="Toggle acellular lytic phage viruses (kill-the-winner)">
                    <input
                      type="checkbox"
                      checked={params.virusesEnabled}
                      onChange={(e) =>
                        controller.updateParams({ virusesEnabled: e.target.checked })
                      }
                    />
                    <span>Viruses</span>
                  </label>
                </div>

                <div className="spawn-grid" role="group" aria-label="Spawn starter genome">
                  {STARTER_GENOMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="btn btn-compact"
                      title={`Spawn ${g.name} (${RACES[g.race].name}) at camera center`}
                      onClick={() => controller.spawnGenome(g, 1)}
                    >
                      + {g.name.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn-compact"
                    title="Spawn nutrient cloud"
                    onClick={() => controller.spawnOrganism('nutrient-cloud')}
                  >
                    + Food
                  </button>
                  <button
                    type="button"
                    className="btn btn-compact"
                    title="Release a lytic phage burst targeting the most populous race at camera center"
                    onClick={() => controller.spawnVirus('lytic')}
                  >
                    + Lytic
                  </button>
                  <button
                    type="button"
                    className="btn btn-compact"
                    title="Release a temperate (lysogenic) virus burst that hides in host DNA across generations"
                    onClick={() => controller.spawnVirus('temperate')}
                  >
                    + Temp.
                  </button>
                </div>

                {customGenomes.length > 0 && (
                  <div className="custom-list">
                    <span className="matrix-hint">Custom Saved Cells</span>
                    {customGenomes.map((g) => (
                      <div key={g.id} className="custom-chip">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: RACES[g.race].accentHex }}
                        />
                        <span className="species-chip-name">{g.name}</span>
                        <button
                          type="button"
                          className="btn btn-compact"
                          onClick={() => controller.spawnGenome(g, 3)}
                        >
                          +&times;3
                        </button>
                        <button
                          type="button"
                          className="btn btn-compact"
                          onClick={() => openDesigner(g)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-compact"
                          onClick={() => controller.deleteCustomGenome(g.id)}
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="section-header" style={{ marginTop: 2 }}>
                  <span className="section-title">Race Diplomacy (6&times;6)</span>
                </div>
                <div className="diplomacy-grid">
                  <div className="matrix-corner">R&rarr;C</div>
                  {RACES.map((c) => (
                    <div key={`dc-${c.id}`} className="matrix-axis-cell" title={c.name}>
                      <span className="swatch-dot" style={{ backgroundColor: c.accentHex }} />
                    </div>
                  ))}
                  {RACES.map((r) => (
                    <React.Fragment key={`dr-${r.id}`}>
                      <div className="matrix-axis-cell" title={r.name}>
                        <span className="swatch-dot" style={{ backgroundColor: r.accentHex }} />
                      </div>
                      {RACES.map((c) => {
                        const val = raceMatrix[r.id]?.[c.id] ?? 0;
                        return (
                          <button
                            key={`d-${r.id}-${c.id}`}
                            type="button"
                            className="matrix-cell is-dense"
                            style={{ backgroundColor: getDiplomacyBg(val) }}
                            title={`${r.name} toward ${c.name}: ${val.toFixed(2)} (click to cycle)`}
                            onClick={() => {
                              const next = val >= 0.45 ? -0.45 : val <= -0.25 ? 0 : val + 0.25;
                              controller.setRaceDiplomacy(r.id, c.id, Math.round(next * 100) / 100);
                            }}
                          >
                            {val.toFixed(2)}
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </section>
            </AccordionGroup>

            <AccordionGroup
              id="env"
              title="Environment & Terrain"
              summary={
                params.seasonsEnabled
                  ? `${season.seasonName} · ${Math.round(season.effectiveTemp)}°C`
                  : `${Math.round(params.temperature)}°C · ${Math.round(params.lightExposure * 100)}%☀`
              }
              open={openGroups.env}
              onToggle={() => toggleGroup('env')}
            >
            <section className="hud-section" aria-label="Environment Manipulator">
              <div className="section-header">
                <h2 className="section-title">Environment Manipulator</h2>
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-label="Reset environment settings"
                  onClick={() =>
                    controller.updateParams({
                      temperature: 25,
                      lightExposure: 1.0,
                      nutrientRichness: 1.0,
                      toxicity: 0.0,
                      currentStrength: 1.0,
                      biomesEnabled: true,
                      obstaclesEnabled: true,
                      seasonsEnabled: true,
                    })
                  }
                >
                  Reset
                </button>
              </div>

              {params.seasonsEnabled && (
                <div className="season-banner" role="status" aria-live="polite">
                  <span className="season-phase">
                    {season.seasonName} &middot; {season.timeOfDay}
                  </span>
                  <span className="season-metrics">
                    {Math.round(season.effectiveTemp)}&deg;C &middot;{' '}
                    {Math.round(season.effectiveLight * 100)}%&#9728;
                  </span>
                </div>
              )}

              <div className="preset-grid" role="group" aria-label="Climate presets">
                {[
                  {
                    id: 'balanced',
                    label: 'Balanced',
                    patch: { temperature: 25, lightExposure: 1.0, nutrientRichness: 1.0, toxicity: 0.0, currentStrength: 1.0 },
                  },
                  {
                    id: 'solar-bloom',
                    label: 'Solar Bloom',
                    patch: { temperature: 30, lightExposure: 2.1, nutrientRichness: 1.7, toxicity: 0.0, currentStrength: 0.6 },
                  },
                  {
                    id: 'ice-age',
                    label: 'Ice Age',
                    patch: { temperature: 4, lightExposure: 0.55, nutrientRichness: 0.65, toxicity: 0.0, currentStrength: 0.35 },
                  },
                  {
                    id: 'hydrothermal',
                    label: 'Hydrothermal',
                    patch: { temperature: 60, lightExposure: 0.3, nutrientRichness: 1.4, toxicity: 0.15, currentStrength: 1.6 },
                  },
                  {
                    id: 'toxic-eclipse',
                    label: 'Toxic Eclipse',
                    patch: { temperature: 32, lightExposure: 0.15, nutrientRichness: 0.5, toxicity: 0.75, currentStrength: 1.2 },
                  },
                ].map((cp) => {
                  const isActive =
                    Math.abs(params.temperature - cp.patch.temperature) < 0.5 &&
                    Math.abs(params.lightExposure - cp.patch.lightExposure) < 0.04 &&
                    Math.abs(params.nutrientRichness - cp.patch.nutrientRichness) < 0.04 &&
                    Math.abs(params.toxicity - cp.patch.toxicity) < 0.04;
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      className={`preset-pill${isActive ? ' is-active' : ''}`}
                      onClick={() => controller.updateParams(cp.patch)}
                    >
                      {cp.label}
                    </button>
                  );
                })}
              </div>

              <div className="slider-list">
                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-temperature">
                      Temperature
                    </label>
                    <InfoTip
                      text="Controls metabolism, viscosity, swimming speed, thermal jitter, and heat stress (Archaea resist up to 70°C)."
                      label="Temperature info"
                    />
                    <span className="slider-value">
                      {Math.round(params.temperature)}&deg;C &middot;{' '}
                      {params.temperature < 14
                        ? 'Cold'
                        : params.temperature > 48
                          ? 'Extreme Heat'
                          : params.temperature > 32
                            ? 'Warm'
                            : 'Optimal'}
                    </span>
                  </div>
                  <input
                    id="ctrl-temperature"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={80}
                    step={1}
                    value={params.temperature}
                    onChange={(e) =>
                      controller.updateParams({
                        temperature: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-light-exposure">
                      Light Exposure
                    </label>
                    <InfoTip
                      text="Scales Plant Chloroplast photosynthesis. Above 185%, UV adds mild stress and extra mutations for non-Plants."
                      label="Light Exposure info"
                    />
                    <span className="slider-value">{Math.round(params.lightExposure * 100)}%</span>
                  </div>
                  <input
                    id="ctrl-light-exposure"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={params.lightExposure}
                    onChange={(e) =>
                      controller.updateParams({
                        lightExposure: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-nutrient-richness">
                      Nutrient Richness
                    </label>
                    <InfoTip
                      text="Scales Thermal Vent upwelling and ambient nutrient replenishment rate."
                      label="Nutrient Richness info"
                    />
                    <span className="slider-value">{Math.round(params.nutrientRichness * 100)}%</span>
                  </div>
                  <input
                    id="ctrl-nutrient-richness"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={params.nutrientRichness}
                    onChange={(e) =>
                      controller.updateParams({
                        nutrientRichness: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-toxicity">
                      Toxicity / Acidity
                    </label>
                    <InfoTip
                      text="Drains energy (Armor & Archaea/Fungi resist best) and increases mutation rate."
                      label="Toxicity info"
                    />
                    <span className="slider-value">{Math.round(params.toxicity * 100)}%</span>
                  </div>
                  <input
                    id="ctrl-toxicity"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={1}
                    step={0.05}
                    value={params.toxicity}
                    onChange={(e) =>
                      controller.updateParams({
                        toxicity: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-current-strength">
                      Current Strength
                    </label>
                    <span className="slider-value">{params.currentStrength.toFixed(2)}&times;</span>
                  </div>
                  <input
                    id="ctrl-current-strength"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={2}
                    step={0.05}
                    value={params.currentStrength}
                    disabled={!params.biomesEnabled}
                    onChange={(e) =>
                      controller.updateParams({
                        currentStrength: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="toggle-row">
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={params.biomesEnabled}
                    onChange={(e) => controller.updateParams({ biomesEnabled: e.target.checked })}
                  />
                  <span>Biomes &amp; Currents</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={params.obstaclesEnabled}
                    onChange={(e) =>
                      controller.updateParams({ obstaclesEnabled: e.target.checked })
                    }
                  />
                  <span>Caves &amp; Rocks</span>
                </label>
                <label className="toggle-chip" style={{ gridColumn: '1 / -1' }}>
                  <input
                    type="checkbox"
                    checked={params.seasonsEnabled}
                    onChange={(e) =>
                      controller.updateParams({ seasonsEnabled: e.target.checked })
                    }
                  />
                  <span>Day/Night &amp; Seasons</span>
                </label>
              </div>

              <div className="biome-legend">
                {BIOMES.map((b) => (
                  <div key={b.id} className="biome-card">
                    <span
                      className="biome-swatch"
                      style={{ backgroundColor: b.colorHex, borderColor: b.accentHex }}
                    />
                    <span className="biome-name">{b.shortName}</span>
                    <InfoTip text={b.summary} label={`${b.shortName} info`} />
                  </div>
                ))}
              </div>
            </section>
            </AccordionGroup>

            <AccordionGroup
              id="physics"
              title="Physics"
              summary={`F${Math.round(params.forceStrength)} · μ${params.viscosity.toFixed(2)}`}
              open={openGroups.physics}
              onToggle={() => toggleGroup('physics')}
            >
            <section className="hud-section" aria-label="Global Physics">
              <div className="slider-list">

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-force-strength">
                      Force Strength
                    </label>
                    <span className="slider-value">{Math.round(params.forceStrength)}</span>
                  </div>
                  <input
                    id="ctrl-force-strength"
                    type="range"
                    className="slider-input"
                    min={100}
                    max={2500}
                    step={25}
                    value={params.forceStrength}
                    onChange={(e) =>
                      controller.updateParams({
                        forceStrength: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-r-max">
                      Interaction Radius
                    </label>
                    <span className="slider-value">{Math.round(params.rMax)}</span>
                  </div>
                  <input
                    id="ctrl-r-max"
                    type="range"
                    className="slider-input"
                    min={40}
                    max={180}
                    step={2}
                    value={params.rMax}
                    onChange={(e) =>
                      controller.updateParams({
                        rMax: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-beta">
                      Core Repulsion (&beta;)
                    </label>
                    <span className="slider-value">{params.beta.toFixed(2)}</span>
                  </div>
                  <input
                    id="ctrl-beta"
                    type="range"
                    className="slider-input"
                    min={0.15}
                    max={0.45}
                    step={0.01}
                    value={params.beta}
                    onChange={(e) =>
                      controller.updateParams({
                        beta: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-viscosity">
                      Fluid Viscosity
                    </label>
                    <span className="slider-value">{params.viscosity.toFixed(2)}</span>
                  </div>
                  <input
                    id="ctrl-viscosity"
                    type="range"
                    className="slider-input"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={params.viscosity}
                    onChange={(e) =>
                      controller.updateParams({
                        viscosity: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <span className="slider-label">Boundary Mode</span>
                  </div>
                  <div className="segmented" role="group" aria-label="Boundary Mode">
                    <button
                      type="button"
                      className={`segmented-btn${
                        params.boundaryMode === 'wrap' ? ' is-active' : ''
                      }`}
                      aria-pressed={params.boundaryMode === 'wrap'}
                      onClick={() => handleBoundaryChange('wrap')}
                    >
                      Wrap X/Y
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn${
                        params.boundaryMode === 'wall' ? ' is-active' : ''
                      }`}
                      aria-pressed={params.boundaryMode === 'wall'}
                      onClick={() => handleBoundaryChange('wall')}
                    >
                      Soft Walls
                    </button>
                  </div>
                </div>
              </div>
            </section>
            </AccordionGroup>

            <AccordionGroup
              id="optics"
              title="Camera & Optics"
              summary={`${camera.zoom.toFixed(2)}× · DoF`}
              open={openGroups.optics}
              onToggle={() => toggleGroup('optics')}
            >
            <section className="hud-section" aria-label="Viewport and Map">
              <div className="section-header">
                <h2 className="section-title">Map &amp; Camera</h2>
                <span className="section-meta">
                  {camera.zoom.toFixed(2)}&times;
                </span>
                <InfoTip
                  text="Click an organism to inspect. Left-drag grabs a 3D region. Right-drag pans the camera. Press F11 for fullscreen."
                  label="Camera controls"
                />
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  aria-label="Zoom out"
                  onClick={() => controller.zoomBy(1 / 1.25)}
                >
                  &minus; Zoom
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  onClick={() => controller.resetView()}
                >
                  Reset View
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  aria-label="Zoom in"
                  onClick={() => controller.zoomBy(1.25)}
                >
                  + Zoom
                </button>
              </div>
            </section>

            <section className="hud-section" aria-label="Optics and Depth">
              <div className="section-header">
                <h2 className="section-title">Optics &amp; Depth</h2>
              </div>

              <div className="slider-list">
                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-dot-size">
                      Dot Size
                    </label>
                    <span className="slider-value">{optics.cellRadius.toFixed(1)}</span>
                  </div>
                  <input
                    id="ctrl-dot-size"
                    type="range"
                    className="slider-input"
                    min={3}
                    max={14}
                    step={0.5}
                    value={optics.cellRadius}
                    onChange={(e) =>
                      controller.updateOptics({
                        cellRadius: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-focal-depth">
                      Focal Depth
                    </label>
                    <span className="slider-value">{optics.focalDepth.toFixed(2)}</span>
                  </div>
                  <input
                    id="ctrl-focal-depth"
                    type="range"
                    className="slider-input"
                    min={0.1}
                    max={0.9}
                    step={0.01}
                    value={optics.focalDepth}
                    onChange={(e) =>
                      controller.updateOptics({
                        focalDepth: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-fg-transparency">
                      Foreground Transparency
                    </label>
                    <span className="slider-value">
                      {optics.foregroundTransparency.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="ctrl-fg-transparency"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={1}
                    step={0.01}
                    value={optics.foregroundTransparency}
                    onChange={(e) =>
                      controller.updateOptics({
                        foregroundTransparency: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-depth-blur">
                      Depth Blur Intensity
                    </label>
                    <span className="slider-value">
                      {optics.depthBlurIntensity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="ctrl-depth-blur"
                    type="range"
                    className="slider-input"
                    min={0}
                    max={2}
                    step={0.01}
                    value={optics.depthBlurIntensity}
                    onChange={(e) =>
                      controller.updateOptics({
                        depthBlurIntensity: parseFloat(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
            </section>
            </AccordionGroup>
          </div>
        </aside>
      </div>
    </>
  );
};
