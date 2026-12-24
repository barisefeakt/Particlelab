import React, { useState } from 'react';
import { type BoundaryMode, type HudSnapshot, MAX_PARTICLES, type OpticsParams, type SimParams } from '../sim/types';
import { MatrixEditor } from './MatrixEditor';
import { SpeciesBar } from './SpeciesBar';

export interface SimControllerApi {
  getSnapshot(): HudSnapshot;
  subscribe(listener: (snapshot: HudSnapshot) => void): () => void;
  setPaused(paused: boolean): void;
  resetPositions(): void;
  resetView(): void;
  zoomBy(factor: number): void;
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

  const { params, optics, matrix, speciesSlots, typeCounts, activePresetId, fps, camera, worldSize } =
    snapshot;

  const totalCountSliderValue = clamp(params.totalParticles, 100, MAX_PARTICLES);
  const roundedFps = Math.round(fps);

  const handleBoundaryChange = (mode: BoundaryMode) => {
    if (params.boundaryMode !== mode) {
      controller.updateParams({ boundaryMode: mode });
    }
  };

  return (
    <div className="hud-shell">
      <button
        type="button"
        className="hud-pill"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand simulation controls' : 'Collapse simulation controls'}
        onClick={() => setCollapsed((prev) => !prev)}
      >
        <span className={`hud-pill-dot${params.paused ? ' is-paused' : ''}`} />
        <span className="hud-pill-stats">
          {params.numTypes} sp &middot; {params.totalParticles.toLocaleString()} pts &middot;{' '}
          {camera.zoom.toFixed(2)}&times; &middot; {roundedFps} FPS
        </span>
        <span className="hud-pill-chevron">{collapsed ? '▾ Controls' : '▴ Hide'}</span>
      </button>

      {!collapsed && (
        <aside className="hud-panel" aria-label="Simulation controls">
          <header className="hud-header">
            <div className="hud-title-group">
              <h1 className="hud-title">ParticleLab</h1>
              <span className="hud-subtitle">3D Particle Space</span>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary btn-compact"
                onClick={() => controller.setPaused(!params.paused)}
              >
                {params.paused ? 'Play' : 'Pause'}
              </button>
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => controller.resetPositions()}
              >
                Reset Positions
              </button>
            </div>
          </header>

          <div className="hud-scroll">
            <SpeciesBar
              numTypes={params.numTypes}
              totalParticles={params.totalParticles}
              speciesSlots={speciesSlots}
              typeCounts={typeCounts}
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
                <span className="section-meta">3D Fluid Slab</span>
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
                    min={50}
                    max={1000}
                    step={10}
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
                Drag to pan &middot; Scroll to zoom &middot; Double-click to reset
              </span>
            </section>

            <section className="hud-section" aria-label="Microscope Optics">
              <div className="section-header">
                <h2 className="section-title">Optics &amp; Depth</h2>
                <span className="section-meta">Depth of Field</span>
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
      )}
    </div>
  );
};
