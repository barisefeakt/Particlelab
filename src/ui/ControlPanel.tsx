import React, { useState } from 'react';
import { BIOMES } from '../sim/biomes';
import { ARCHETYPE_LIST } from '../sim/organisms';
import {
  type BoundaryMode,
  type HudSnapshot,
  MAX_PARTICLES,
  type OpticsParams,
  type OrganismArchetypeId,
  type SimParams,
} from '../sim/types';
import { MatrixEditor } from './MatrixEditor';
import { SpeciesBar } from './SpeciesBar';

export interface SimControllerApi {
  getSnapshot(): HudSnapshot;
  subscribe(listener: (snapshot: HudSnapshot) => void): () => void;
  setPaused(paused: boolean): void;
  resetPositions(): void;
  resetPhysics(): void;
  resetOptics(): void;
  resetView(): void;
  zoomBy(factor: number): void;
  clearInspect(): void;
  setFollowInspected(follow: boolean): void;
  spawnOrganism(archetype: OrganismArchetypeId): void;
  setMatrixValue(row: number, col: number, value: number): void;
  randomizeMatrix(): void;
  symmetrizeMatrix(): void;
  zeroMatrix(): void;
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

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({ snapshot, controller }) => {
  const [collapsed, setCollapsed] = useState(false);

  const {
    params,
    optics,
    matrix,
    speciesSlots,
    typeCounts,
    activePresetId,
    fps,
    camera,
    worldSize,
    organismCount,
    bondCount,
    grabState,
    inspectedOrganism,
    followInspected,
  } = snapshot;

  const totalCountSliderValue = clamp(params.totalParticles, 100, MAX_PARTICLES);
  const roundedFps = Math.round(fps);

  const inspectCard = inspectedOrganism ? (
    <div className="inspector-card" role="region" aria-label="Selected organism inspector">
      <div className="inspector-header">
        <div className="inspector-title">
          <span className="inspector-name">{inspectedOrganism.archetype}</span>
          <span className="inspector-id">#{inspectedOrganism.id}</span>
        </div>
        <span className={`ai-pill ai-${inspectedOrganism.aiState}`}>
          {inspectedOrganism.aiState}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">Biome</span>
        <span className="inspector-val">{inspectedOrganism.biomeName}</span>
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
          className="btn btn-compact"
          onClick={() => controller.clearInspect()}
        >
          Close &times;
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

  const handleBoundaryChange = (mode: BoundaryMode) => {
    if (params.boundaryMode !== mode) {
      controller.updateParams({ boundaryMode: mode });
    }
  };

  if (collapsed) {
    return (
      <>
        {grabOverlay}
        {inspectCard}
        <div className="hud-shell is-collapsed">
          <button
            type="button"
            className="hud-toggle-btn"
            aria-expanded={false}
            aria-label="Open simulation controls"
            onClick={() => setCollapsed(false)}
          >
            <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
            <span className="hud-toggle-label">Controls</span>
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
      <div className="hud-shell">
      <aside className="hud-panel" aria-label="Simulation controls">
        <header className="hud-header">
          <div className="hud-title-group">
            <div className="hud-title-row">
              <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
              <h1 className="hud-title">ParticleLab</h1>
            </div>
            <span className="hud-subtitle">
              {params.totalParticles.toLocaleString()} pts &middot; {organismCount} orgs &middot;{' '}
              {roundedFps} FPS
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
            onClick={() => controller.resetPositions()}
          >
            Reset World
          </button>
        </div>

        <div className="hud-scroll">
          <section className="hud-section" aria-label="Ecosystem and Organism Spawner">
            <div className="section-header">
              <h2 className="section-title">Organisms &amp; Bonds</h2>
              <span className="section-meta">
                {organismCount} orgs &middot; {bondCount} bonds
              </span>
            </div>

            <div className="toggle-row">
              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={params.bioEnabled}
                  onChange={(e) => controller.updateParams({ bioEnabled: e.target.checked })}
                />
                <span>Bio Roles &amp; Eating</span>
              </label>
              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={optics.showBonds}
                  onChange={(e) => controller.updateOptics({ showBonds: e.target.checked })}
                />
                <span>Show Bonds</span>
              </label>
            </div>

            <div className="spawn-grid" role="group" aria-label="Spawn organism at view center">
              {ARCHETYPE_LIST.map((arch) => (
                <button
                  key={arch.id}
                  type="button"
                  className="btn btn-compact"
                  title={arch.description}
                  onClick={() => controller.spawnOrganism(arch.id)}
                >
                  {arch.shortLabel}
                </button>
              ))}
            </div>
            <span className="matrix-hint">Spawns at current camera center</span>
          </section>

          <section className="hud-section" aria-label="Environment and Biomes">
            <div className="section-header">
              <h2 className="section-title">Environment &amp; Biomes</h2>
              <span className="section-meta">4 Tables</span>
            </div>

            <label className="toggle-chip">
              <input
                type="checkbox"
                checked={params.biomesEnabled}
                onChange={(e) => controller.updateParams({ biomesEnabled: e.target.checked })}
              />
              <span>Biomes, Tables &amp; Currents</span>
            </label>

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
                  step={50}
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
        </div>
      </aside>
    </div>
    </>
  );
};
