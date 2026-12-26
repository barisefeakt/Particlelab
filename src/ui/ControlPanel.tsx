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
  type SimMode,
  type SimParams,
} from '../sim/types';
import { CellDesignerModal } from './CellDesignerModal';
import { MatrixEditor } from './MatrixEditor';
import { PopulationChart } from './PopulationChart';
import { SpeciesBar } from './SpeciesBar';

export interface SimControllerApi {
  getSnapshot(): HudSnapshot;
  subscribe(listener: (snapshot: HudSnapshot) => void): () => void;
  setMode(mode: SimMode): void;
  setPaused(paused: boolean): void;
  resetPositions(): void;
  resetPhysics(): void;
  resetOptics(): void;
  resetView(): void;
  zoomBy(factor: number): void;
  clearInspect(): void;
  setFollowInspected(follow: boolean): void;
  spawnOrganism(archetype: OrganismArchetypeId): void;
  spawnGenome(genome: OrganismGenome, count?: number): void;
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
    matrix,
    speciesSlots,
    typeCounts,
    raceCounts,
    raceMatrix,
    customGenomes,
    activePresetId,
    fps,
    simStepMs,
    usingWorker,
    camera,
    worldSize,
    organismCount,
    lineageCount,
    bondCount,
    grabState,
    inspectedOrganism,
    followInspected,
    season,
    history,
    simTime,
  } = snapshot;
  const timerText = formatSimTime(simTime);

  const isEcosystemMode = params.bioEnabled;
  const totalCountSliderValue = clamp(params.totalParticles, 100, MAX_PARTICLES);
  const roundedFps = Math.round(fps);

  const handleBoundaryChange = (mode: BoundaryMode) => {
    if (params.boundaryMode !== mode) {
      controller.updateParams({ boundaryMode: mode });
    }
  };

  const openDesigner = (seed: OrganismGenome | null = null) => {
    setDesignerSeed(seed);
    setDesignerOpen(true);
  };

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
        <span className="inspector-label">Attachment</span>
        <span
          className="inspector-val"
          style={
            inspectedOrganism.colonyBonds > 0
              ? { color: '#E2E8F0' }
              : inspectedOrganism.anchored
                ? { color: '#D9A066' }
                : undefined
          }
        >
          {inspectedOrganism.anchored && inspectedOrganism.colonyBonds > 0
            ? `Anchored · Colony (${inspectedOrganism.colonyBonds})`
            : inspectedOrganism.colonyBonds > 0
              ? `Colony (${inspectedOrganism.colonyBonds} links)`
              : inspectedOrganism.anchored
                ? 'Anchored on Rock'
                : 'Free-Drifting'}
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

          <div className="hud-mode-bar">
            <div className="segmented" role="group" aria-label="Simulation Mode">
              <button
                type="button"
                className={`segmented-btn${isEcosystemMode ? ' is-active' : ''}`}
                aria-pressed={isEcosystemMode}
                onClick={() => controller.setMode('ecosystem')}
              >
                Ecosystem
              </button>
              <button
                type="button"
                className={`segmented-btn${!isEcosystemMode ? ' is-active' : ''}`}
                aria-pressed={!isEcosystemMode}
                onClick={() => {
                  controller.setMode('physics');
                  setOpenGroups((prev) => ({ ...prev, physics: true }));
                }}
              >
                Classic Physics
              </button>
            </div>
          </div>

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
              onClick={() => controller.resetPositions()}
            >
              Reset World
            </button>
            {isEcosystemMode && (
              <button
                type="button"
                className="btn btn-compact btn-grow"
                onClick={() => openDesigner(null)}
              >
                Designer
              </button>
            )}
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
                    title={`Simulation speed ${spd}× (keys [ / ])`}
                    onClick={() => controller.updateParams({ simSpeed: spd })}
                  >
                    {spd}&times;
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hud-scroll">
            {isEcosystemMode && (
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
                  <span className="section-meta">{bondCount.toLocaleString()} bonds</span>
                </div>

                <div className="biome-legend">
                  {RACES.map((r) => (
                    <div key={r.id} className="biome-card" title={r.summary}>
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: r.accentHex, borderColor: 'rgba(255,255,255,0.5)' }}
                      />
                      <div className="biome-text">
                        <span className="biome-name">
                          {r.name} ({raceCounts[r.id] ?? 0})
                        </span>
                        <span className="biome-meta">{r.exclusiveRoleName}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <PopulationChart history={history} />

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

                <div className="slider-field" title="Ecosystem stabilizes around this particle target by slowing reproduction, dissolving excess free nutrients, and increasing competition above the cap.">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-carrying-capacity">
                      Population Cap
                    </label>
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
                  <button
                    type="button"
                    className="btn btn-primary btn-compact"
                    onClick={() => openDesigner(null)}
                  >
                    + Design Cell
                  </button>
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
                  <span className="section-title">Race Diplomacy (4&times;4)</span>
                  <span className="section-meta">Click to flip</span>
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
            )}

            <AccordionGroup
              id="env"
              title="Environment & Terrain"
              summary={
                params.seasonsEnabled && isEcosystemMode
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
                      seasonsEnabled: isEcosystemMode,
                    })
                  }
                >
                  Reset
                </button>
              </div>

              {params.seasonsEnabled && isEcosystemMode && (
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
                <div className="slider-field" title="Controls metabolism, viscosity, swimming speed, thermal jitter, and heat stress (Archaea resist up to 70°C).">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-temperature">
                      Temperature
                    </label>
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

                <div className="slider-field" title="Scales Plant Chloroplast photosynthesis. Above 185%, UV adds mild stress and extra mutations for non-Plants.">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-light-exposure">
                      Light Exposure
                    </label>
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

                <div className="slider-field" title="Scales Thermal Vent upwelling and ambient nutrient replenishment rate.">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-nutrient-richness">
                      Nutrient Richness
                    </label>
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

                <div className="slider-field" title="Drains energy (Armor & Archaea/Fungi resist best) and increases mutation rate.">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-toxicity">
                      Toxicity / Acidity
                    </label>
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
                  <div key={b.id} className="biome-card" title={b.summary}>
                    <span
                      className="biome-swatch"
                      style={{ backgroundColor: b.colorHex, borderColor: b.accentHex }}
                    />
                    <div className="biome-text">
                      <span className="biome-name">{b.shortName}</span>
                      <span className="biome-meta">{b.summary}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
            </AccordionGroup>

            <AccordionGroup
              id="physics"
              title="Physics & Interactions"
              summary={`${params.numTypes} types · F${Math.round(params.forceStrength)}`}
              open={openGroups.physics}
              onToggle={() => toggleGroup('physics')}
            >
            <SpeciesBar
              numTypes={params.numTypes}
              totalParticles={params.totalParticles}
              speciesSlots={speciesSlots}
              typeCounts={typeCounts}
              bioEnabled={params.bioEnabled}
              onAddSpecies={() => controller.addSpecies()}
              onRemoveSpecies={(t) => controller.removeSpecies(t)}
              onSetTypeCount={(t, count) => controller.setTypeCount(t, count)}
              onRedistributeEvenly={() => controller.redistributeEvenly()}
            />

            <MatrixEditor
              matrix={matrix}
              speciesSlots={speciesSlots}
              activePresetId={activePresetId}
              onSetMatrixValue={(r, c, v) => controller.setMatrixValue(r, c, v)}
              onRandomizeMatrix={() => controller.randomizeMatrix()}
              onSymmetrizeMatrix={() => controller.symmetrizeMatrix()}
              onZeroMatrix={() => controller.zeroMatrix()}
              onLoadPreset={(id) => controller.loadPreset(id)}
            />

            <section className="hud-section" aria-label="Global Physics">
              <div className="section-header">
                <h2 className="section-title">Physics</h2>
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-label="Reset physics settings"
                  onClick={() => controller.resetPhysics()}
                >
                  Reset
                </button>
              </div>

              <div className="slider-list">
                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-total-particles">
                      Total Particle Count
                    </label>
                    <span className="slider-value">
                      {params.totalParticles.toLocaleString()}
                    </span>
                  </div>
                  <input
                    id="ctrl-total-particles"
                    type="range"
                    className="slider-input"
                    min={100}
                    max={MAX_PARTICLES}
                    step={100}
                    value={totalCountSliderValue}
                    onChange={(e) =>
                      controller.updateParams({
                        totalParticles: parseInt(e.target.value, 10),
                      })
                    }
                  />
                </div>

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
                    <span className="slider-label">Boundary Mode (X/Y)</span>
                    <span className="section-meta">Z: Soft Wall</span>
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
                  {Math.round(worldSize.width)}&times;{Math.round(worldSize.height)} &middot;{' '}
                  {camera.zoom.toFixed(2)}&times;
                </span>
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
              <span className="matrix-hint">
                Click org: inspect &middot; Left-drag: grab 3D &middot; Right-drag: pan
              </span>
            </section>

            <section className="hud-section" aria-label="Optics and Depth">
              <div className="section-header">
                <h2 className="section-title">Optics &amp; Depth</h2>
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-label="Reset optics settings"
                  onClick={() => controller.resetOptics()}
                >
                  Reset
                </button>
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
