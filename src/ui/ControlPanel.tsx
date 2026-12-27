import React, { useEffect, useRef, useState } from 'react';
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
import { type Language, useI18n } from './i18n';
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
  const {
    lang,
    setLang,
    t,
    raceName,
    raceShort,
    raceSummary,
    biomeShort,
    biomeSummary,
    translateBiomeName,
    translateRoleLabel,
    speciesName,
    speciesShort,
    translateOrganismName,
    seasonName,
    timeOfDay,
    aiState,
  } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [designerSeed, setDesignerSeed] = useState<OrganismGenome | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [highlightedRace, setHighlightedRace] = useState<RaceId | null>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen]);

  const selectLanguage = (next: Language) => {
    setLang(next);
    setLangMenuOpen(false);
  };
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
    <div className="inspector-card" role="region" aria-label={t('inspectorAria')}>
      <div className="inspector-header">
        <div className="inspector-title">
          <span className="inspector-name">{translateOrganismName(inspectedOrganism.name)}</span>
          <span className="inspector-id">#{inspectedOrganism.id}</span>
        </div>
        <span className={`ai-pill ai-${inspectedOrganism.aiState}`}>
          {aiState(inspectedOrganism.aiState)}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('raceGen')}</span>
        <span
          className="inspector-val"
          style={{ color: RACES[inspectedOrganism.race]?.accentHex }}
        >
          {raceName(inspectedOrganism.race)} &middot; {t('gen')} {inspectedOrganism.generation}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('lineageMut')}</span>
        <span className="inspector-val">
          L{inspectedOrganism.lineageId} &middot; {inspectedOrganism.mutationCount} {t('mut')}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('biome')}</span>
        <span className="inspector-val">{translateBiomeName(inspectedOrganism.biomeName)}</span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('climate')}</span>
        <span className="inspector-val">
          {t('opt')} {Math.round(inspectedOrganism.optTemp)}&deg;C &middot; {t('toxRes')}{' '}
          {Math.round(inspectedOrganism.toxResist * 100)}%
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('waterDepth')}</span>
        <span className="inspector-val">
          {inspectedOrganism.waterDepth < 0.36
            ? t('depthShallow')
            : inspectedOrganism.waterDepth > 0.68
              ? t('depthAbyssal')
              : t('depthMid')}{' '}
          &middot; {Math.round(inspectedOrganism.waterDepth * 100)}%
        </span>
      </div>
      {inspectedOrganism.symbiontRoles.length > 0 && (
        <div className="inspector-row">
          <span className="inspector-label">{t('symbionts')}</span>
          <span className="inspector-val" style={{ color: '#2DD4BF' }}>
            +{inspectedOrganism.symbiontRoles.map((s) => translateRoleLabel(s)).join(', +')}
          </span>
        </div>
      )}
      {inspectedOrganism.infected && (
        <div className="inspector-row">
          <span className="inspector-label">{t('infection')}</span>
          <span className="inspector-val" style={{ color: '#A3E635' }}>
            {t('viralLoad')} {Math.round(inspectedOrganism.infectionProgress * 100)}%
          </span>
        </div>
      )}
      {!inspectedOrganism.infected && inspectedOrganism.prophage && (
        <div className="inspector-row">
          <span className="inspector-label">{t('genome')}</span>
          <span className="inspector-val" style={{ color: '#C084FC' }}>
            {t('prophageCarrier')}
          </span>
        </div>
      )}
      {!inspectedOrganism.infected && inspectedOrganism.immune && (
        <div className="inspector-row">
          <span className="inspector-label">{t('immunity')}</span>
          <span className="inspector-val" style={{ color: '#7DD3FC' }}>
            {t('strainImmune')}
          </span>
        </div>
      )}
      <div className="inspector-row">
        <span className="inspector-label">{t('attachment')}</span>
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
                ? t('patChain')
                : inspectedOrganism.colonyPattern === 'branch'
                  ? t('patBranch')
                  : inspectedOrganism.colonyPattern === 'ring'
                    ? t('patRing')
                    : t('colony');
            const roleLabel =
              inspectedOrganism.colonyBonds >= 2 ? t('colonyInterior') : t('colonyTip');
            const isCol = inspectedOrganism.colonySize > 1 || inspectedOrganism.colonyBonds > 0;
            const colText = `${patLabel} (${inspectedOrganism.colonySize}/${inspectedOrganism.colonyMaxSize} · ${roleLabel})`;
            if (inspectedOrganism.anchored && isCol) return `${t('anchored')} · ${colText}`;
            if (isCol) return colText;
            if (inspectedOrganism.anchored) return t('anchoredOnRock');
            return t('freeDrifting');
          })()}
        </span>
      </div>
      <div className="brain-tags" aria-label={t('instinctsAria')}>
        <span className="brain-tag">
          {t('brainFood')} {inspectedOrganism.brain.foodWeight >= 0 ? '+' : ''}
          {inspectedOrganism.brain.foodWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.preyWeight >= 0.3 ? t('brainHunt') : t('brainAvoid')}{' '}
          {inspectedOrganism.brain.preyWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.threatWeight < -0.15 ? t('brainFlee') : t('brainBold')}{' '}
          {inspectedOrganism.brain.threatWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {t('brainPack')} {inspectedOrganism.brain.trailWeight >= 0 ? '+' : ''}
          {inspectedOrganism.brain.trailWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.lightWeight >= 0 ? t('brainLight') : t('brainDark')}{' '}
          {inspectedOrganism.brain.lightWeight.toFixed(1)}
        </span>
        <span className="brain-tag">
          {inspectedOrganism.brain.wallWeight >= 0 ? t('brainCave') : t('brainOpen')}{' '}
          {inspectedOrganism.brain.wallWeight.toFixed(1)}
        </span>
      </div>
      <div className="inspector-row">
        <span className="inspector-label">{t('energy')}</span>
        <span className="inspector-val">{inspectedOrganism.avgEnergy.toFixed(2)} / 2.00</span>
      </div>
      <div className="energy-bar-track">
        <div
          className="energy-bar-fill"
          style={{ width: `${clamp((inspectedOrganism.avgEnergy / 2.0) * 100, 0, 100)}%` }}
        />
      </div>
      <div className="inspector-stats">
        <span>
          {inspectedOrganism.dotCount} {t('dots')}
        </span>
        <span>
          {Math.floor(inspectedOrganism.ageSeconds)}
          {t('secOldSuffix')}
        </span>
        <span>
          {inspectedOrganism.offspring} {t('kids')}
        </span>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className={`btn btn-compact btn-grow${followInspected ? ' btn-primary' : ''}`}
          aria-pressed={followInspected}
          onClick={() => controller.setFollowInspected(!followInspected)}
        >
          {followInspected ? t('following') : t('follow')}
        </button>
        <button
          type="button"
          className="btn btn-compact btn-grow"
          onClick={() => openDesigner(inspectedOrganism.genome)}
        >
          {t('clone')}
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
        {grabState.count} {t('pts')} &middot; Z {grabState.zNorm.toFixed(2)}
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
            aria-label={t('openControlsAria')}
            onClick={() => setCollapsed(false)}
          >
            <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
            <span className="hud-toggle-label">
              {t('controls')} &middot; {timerText}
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
        <aside className="hud-panel" aria-label={t('simControlsAria')}>
          <header className="hud-header">
            <div className="hud-title-group">
              <div className="hud-title-row">
                <span className={`hud-status-dot${params.paused ? ' is-paused' : ''}`} />
                <h1 className="hud-title">ParticleLab</h1>
                {usingWorker && <span className="worker-badge">MT</span>}
                <span className="sim-timer" title={t('simTimeTitle')}>
                  {timerText}
                </span>
              </div>
              <span className="hud-subtitle">
                {params.totalParticles.toLocaleString()} {t('pts')} &middot; {organismCount}{' '}
                {t('orgs')} &middot; {roundedFps} FPS &middot; {simStepMs.toFixed(1)}ms
              </span>
            </div>
            <div className="hud-header-actions">
              <div className="lang-picker" ref={langMenuRef}>
                <button
                  type="button"
                  className="hud-collapse-btn hud-lang-btn"
                  aria-haspopup="menu"
                  aria-expanded={langMenuOpen}
                  aria-label={t('language')}
                  title={t('language')}
                  onClick={() => setLangMenuOpen((prev) => !prev)}
                >
                  {lang.toUpperCase()}
                  <span className="lang-caret" aria-hidden="true">
                    &#9662;
                  </span>
                </button>
                {langMenuOpen && (
                  <div className="lang-menu" role="menu" aria-label={t('language')}>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={lang === 'en'}
                      className={`lang-option${lang === 'en' ? ' is-active' : ''}`}
                      onClick={() => selectLanguage('en')}
                    >
                      <span className="lang-code">EN</span>
                      <span>English</span>
                    </button>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={lang === 'tr'}
                      className={`lang-option${lang === 'tr' ? ' is-active' : ''}`}
                      onClick={() => selectLanguage('tr')}
                    >
                      <span className="lang-code">TR</span>
                      <span>T&uuml;rk&ccedil;e</span>
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="hud-collapse-btn"
                aria-expanded={true}
                aria-label={t('collapseControlsAria')}
                title={t('collapseControlsTitle')}
                onClick={() => setCollapsed(true)}
              >
                {t('hide')} &times;
              </button>
            </div>
          </header>

          <div className="hud-toolbar">
            <button
              type="button"
              className="btn btn-primary btn-compact btn-grow"
              onClick={() => controller.setPaused(!params.paused)}
            >
              {params.paused ? t('play') : t('pause')}
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => openDesigner(null)}
            >
              {t('designer')}
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => setSetupOpen(true)}
            >
              {t('newWorld')}
            </button>
            <button
              type="button"
              className="btn btn-compact btn-grow"
              onClick={() => controller.resetWorldSettings()}
            >
              {t('resetSettings')}
            </button>
          </div>

          <div className="hud-speed-bar">
            <div className="segmented speed-seg" role="group" aria-label={t('simSpeedAria')}>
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
              title={t('biologyEvolution')}
              summary={`${organismCount} ${t('orgs')} · ${lineageCount} ${t('sp')}`}
              open={openGroups.bio}
              onToggle={() => toggleGroup('bio')}
            >
              <section className="hud-section" aria-label={t('racesEvolution')}>
                <div className="section-header">
                  <h2 className="section-title">{t('racesEvolution')}</h2>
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
                      {t('focus')}: {raceShort(highlightedRace)} &times;
                    </button>
                  ) : (
                    <span className="section-meta">
                      {bondCount.toLocaleString()} {t('bonds')}
                    </span>
                  )}
                </div>

                <div className="biome-legend">
                  {RACES.map((r) => {
                    const isSelected = highlightedRace === r.id;
                    const isDimmed = highlightedRace !== null && !isSelected;
                    const rName = raceName(r.id);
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
                          {rName} ({raceCounts[r.id] ?? 0})
                        </span>
                        <InfoTip text={raceSummary(r.id)} label={`${rName} ${t('infoSuffix')}`} />
                      </div>
                    );
                  })}
                </div>

                <PopulationChart history={history} />

                <div className="brain-tags" aria-label={t('viralTelemetryAria')}>
                  <span className="brain-tag" title={t('virionsTitle')}>
                    {t('virions')} {virionCount}
                  </span>
                  <span
                    className="brain-tag"
                    title={t('infectedTitle')}
                    style={infectedCount > 0 ? { color: '#A3E635' } : undefined}
                  >
                    {t('infected')} {infectedCount}
                  </span>
                  <span
                    className="brain-tag"
                    title={t('symbiosesTitle')}
                    style={endosymbiosisCount > 0 ? { color: '#2DD4BF' } : undefined}
                  >
                    {t('symbioses')} {endosymbiosisCount}
                  </span>
                </div>

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-mutation-rate">
                      {t('mutationRate')}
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
                      {t('populationCap')}
                    </label>
                    <InfoTip
                      text={t('populationCapTip')}
                      label={`${t('populationCap')} ${t('infoSuffix')}`}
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
                    <span>{t('showBonds')}</span>
                  </label>
                  <label className="toggle-chip" title={t('virusesTitle')}>
                    <input
                      type="checkbox"
                      checked={params.virusesEnabled}
                      onChange={(e) =>
                        controller.updateParams({ virusesEnabled: e.target.checked })
                      }
                    />
                    <span>{t('viruses')}</span>
                  </label>
                </div>

                <div className="spawn-grid" role="group" aria-label={t('spawnStarterAria')}>
                  {STARTER_GENOMES.map((g) => {
                    const gName = speciesName(g.id, g.name);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className="btn btn-compact"
                        title={`${t('spawnAtCenterPrefix')} ${gName} (${raceName(g.race)}) ${t('spawnAtCenterSuffix')}`}
                        onClick={() => controller.spawnGenome(g, 1)}
                      >
                        + {speciesShort(g.id, g.name)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="btn btn-compact"
                    title={t('spawnFoodTitle')}
                    onClick={() => controller.spawnOrganism('nutrient-cloud')}
                  >
                    {t('spawnFood')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-compact"
                    title={t('spawnLyticTitle')}
                    onClick={() => controller.spawnVirus('lytic')}
                  >
                    {t('spawnLytic')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-compact"
                    title={t('spawnTempTitle')}
                    onClick={() => controller.spawnVirus('temperate')}
                  >
                    {t('spawnTemp')}
                  </button>
                </div>

                {customGenomes.length > 0 && (
                  <div className="custom-list">
                    <span className="matrix-hint">{t('customSavedCells')}</span>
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
                          {t('edit')}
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
                  <span className="section-title">{t('raceDiplomacy')}</span>
                </div>
                <div className="diplomacy-grid">
                  <div className="matrix-corner">R&rarr;C</div>
                  {RACES.map((c) => (
                    <div key={`dc-${c.id}`} className="matrix-axis-cell" title={raceName(c.id)}>
                      <span className="swatch-dot" style={{ backgroundColor: c.accentHex }} />
                    </div>
                  ))}
                  {RACES.map((r) => (
                    <React.Fragment key={`dr-${r.id}`}>
                      <div className="matrix-axis-cell" title={raceName(r.id)}>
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
                            title={`${raceName(r.id)} ${t('diplomacyToward')} ${raceName(c.id)}: ${val.toFixed(2)} (${t('diplomacyClickCycle')})`}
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
              title={t('envTerrain')}
              summary={
                params.seasonsEnabled
                  ? `${seasonName(season.seasonName)} · ${Math.round(season.effectiveTemp)}°C`
                  : `${Math.round(params.temperature)}°C · ${Math.round(params.lightExposure * 100)}%☀`
              }
              open={openGroups.env}
              onToggle={() => toggleGroup('env')}
            >
            <section className="hud-section" aria-label={t('envManipulator')}>
              <div className="section-header">
                <h2 className="section-title">{t('envManipulator')}</h2>
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-label={t('resetEnvAria')}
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
                  {t('reset')}
                </button>
              </div>

              {params.seasonsEnabled && (
                <div className="season-banner" role="status" aria-live="polite">
                  <span className="season-phase">
                    {seasonName(season.seasonName)} &middot; {timeOfDay(season.timeOfDay)}
                  </span>
                  <span className="season-metrics">
                    {Math.round(season.effectiveTemp)}&deg;C &middot;{' '}
                    {Math.round(season.effectiveLight * 100)}%&#9728;
                  </span>
                </div>
              )}

              <div className="preset-grid" role="group" aria-label={t('climatePresetsAria')}>
                {[
                  {
                    id: 'balanced',
                    label: t('presetBalanced'),
                    patch: { temperature: 25, lightExposure: 1.0, nutrientRichness: 1.0, toxicity: 0.0, currentStrength: 1.0 },
                  },
                  {
                    id: 'solar-bloom',
                    label: t('presetSolarBloom'),
                    patch: { temperature: 30, lightExposure: 2.1, nutrientRichness: 1.7, toxicity: 0.0, currentStrength: 0.6 },
                  },
                  {
                    id: 'ice-age',
                    label: t('presetIceAge'),
                    patch: { temperature: 4, lightExposure: 0.55, nutrientRichness: 0.65, toxicity: 0.0, currentStrength: 0.35 },
                  },
                  {
                    id: 'hydrothermal',
                    label: t('presetHydrothermal'),
                    patch: { temperature: 60, lightExposure: 0.3, nutrientRichness: 1.4, toxicity: 0.15, currentStrength: 1.6 },
                  },
                  {
                    id: 'toxic-eclipse',
                    label: t('presetToxicEclipse'),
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
                      {t('temperature')}
                    </label>
                    <InfoTip
                      text={t('temperatureTip')}
                      label={`${t('temperature')} ${t('infoSuffix')}`}
                    />
                    <span className="slider-value">
                      {Math.round(params.temperature)}&deg;C &middot;{' '}
                      {params.temperature < 14
                        ? t('tempCold')
                        : params.temperature > 48
                          ? t('tempExtremeHeat')
                          : params.temperature > 32
                            ? t('tempWarm')
                            : t('tempOptimal')}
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
                      {t('lightExposure')}
                    </label>
                    <InfoTip
                      text={t('lightExposureTip')}
                      label={`${t('lightExposure')} ${t('infoSuffix')}`}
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
                      {t('nutrientRichness')}
                    </label>
                    <InfoTip
                      text={t('nutrientRichnessTip')}
                      label={`${t('nutrientRichness')} ${t('infoSuffix')}`}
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
                      {t('toxicityAcidity')}
                    </label>
                    <InfoTip
                      text={t('toxicityTip')}
                      label={`${t('toxicityAcidity')} ${t('infoSuffix')}`}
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
                      {t('currentStrength')}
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
                  <span>{t('biomesCurrents')}</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={params.obstaclesEnabled}
                    onChange={(e) =>
                      controller.updateParams({ obstaclesEnabled: e.target.checked })
                    }
                  />
                  <span>{t('cavesRocks')}</span>
                </label>
                <label className="toggle-chip" style={{ gridColumn: '1 / -1' }}>
                  <input
                    type="checkbox"
                    checked={params.seasonsEnabled}
                    onChange={(e) =>
                      controller.updateParams({ seasonsEnabled: e.target.checked })
                    }
                  />
                  <span>{t('dayNightSeasons')}</span>
                </label>
              </div>

              <div className="biome-legend">
                {BIOMES.map((b) => {
                  const bShort = biomeShort(b.id);
                  return (
                    <div key={b.id} className="biome-card">
                      <span
                        className="biome-swatch"
                        style={{ backgroundColor: b.colorHex, borderColor: b.accentHex }}
                      />
                      <span className="biome-name">{bShort}</span>
                      <InfoTip text={biomeSummary(b.id)} label={`${bShort} ${t('infoSuffix')}`} />
                    </div>
                  );
                })}
              </div>
            </section>
            </AccordionGroup>

            <AccordionGroup
              id="physics"
              title={t('physics')}
              summary={`F${Math.round(params.forceStrength)} · μ${params.viscosity.toFixed(2)}`}
              open={openGroups.physics}
              onToggle={() => toggleGroup('physics')}
            >
            <section className="hud-section" aria-label={t('globalPhysicsAria')}>
              <div className="slider-list">

                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-force-strength">
                      {t('forceStrength')}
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
                      {t('interactionRadius')}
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
                      {t('coreRepulsion')}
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
                      {t('fluidViscosity')}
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
                    <span className="slider-label">{t('boundaryMode')}</span>
                  </div>
                  <div className="segmented" role="group" aria-label={t('boundaryMode')}>
                    <button
                      type="button"
                      className={`segmented-btn${
                        params.boundaryMode === 'wrap' ? ' is-active' : ''
                      }`}
                      aria-pressed={params.boundaryMode === 'wrap'}
                      onClick={() => handleBoundaryChange('wrap')}
                    >
                      {t('wrapXY')}
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn${
                        params.boundaryMode === 'wall' ? ' is-active' : ''
                      }`}
                      aria-pressed={params.boundaryMode === 'wall'}
                      onClick={() => handleBoundaryChange('wall')}
                    >
                      {t('softWalls')}
                    </button>
                  </div>
                </div>
              </div>
            </section>
            </AccordionGroup>

            <AccordionGroup
              id="optics"
              title={t('cameraOptics')}
              summary={`${camera.zoom.toFixed(2)}× · DoF`}
              open={openGroups.optics}
              onToggle={() => toggleGroup('optics')}
            >
            <section className="hud-section" aria-label={t('viewportMapAria')}>
              <div className="section-header">
                <h2 className="section-title">{t('mapCamera')}</h2>
                <span className="section-meta">
                  {camera.zoom.toFixed(2)}&times;
                </span>
                <InfoTip
                  text={t('cameraHelpTip')}
                  label={t('cameraControlsLabel')}
                />
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  aria-label={t('zoomOutAria')}
                  onClick={() => controller.zoomBy(1 / 1.25)}
                >
                  {t('zoomOut')}
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  onClick={() => controller.resetView()}
                >
                  {t('resetView')}
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  aria-label={t('zoomInAria')}
                  onClick={() => controller.zoomBy(1.25)}
                >
                  {t('zoomIn')}
                </button>
              </div>
            </section>

            <section className="hud-section" aria-label={t('opticsDepth')}>
              <div className="section-header">
                <h2 className="section-title">{t('opticsDepth')}</h2>
              </div>

              <div className="slider-list">
                <div className="slider-field">
                  <div className="slider-label-row">
                    <label className="slider-label" htmlFor="ctrl-dot-size">
                      {t('dotSize')}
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
                      {t('focalDepth')}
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
                      {t('foregroundTransparency')}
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
                      {t('depthBlurIntensity')}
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
