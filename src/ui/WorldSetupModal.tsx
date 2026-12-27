import React, { useMemo, useState } from 'react';
import { ALL_CATALOG_GENOMES } from '../sim/genome';
import { RACES } from '../sim/races';
import {
  MAX_PARTICLES,
  MAX_VIRIONS,
  type OrganismGenome,
  type RaceId,
  type VirusKind,
  type WorldSetupConfig,
} from '../sim/types';
import { useI18n } from './i18n';
import { InfoTip } from './InfoTip';

export interface WorldSetupModalProps {
  customGenomes: OrganismGenome[];
  defaultCap: number;
  defaultVirusesEnabled: boolean;
  defaultMaxVirions: number;
  onClose: () => void;
  onLaunch: (config: WorldSetupConfig) => void;
  onQuickReset: () => void;
}

const MAP_OPTIONS = [
  { id: 'archipelago', name: 'Archipelago Basin', desc: 'Caves, shallow ponds, thermal rifts & abyssal trenches', available: true },
  { id: 'tidal-atoll', name: 'Tidal Atoll & Reef', desc: 'Circular shallow lagoon, 4 tidal nutrient gates & deep outer abyss', available: true },
  { id: 'abyssal-caves', name: 'Abyssal Caves', desc: 'Tight negative-space rock tunnels linking 3 big caverns, dim light & mild toxicity', available: true },
  { id: 'cryo-glacier', name: 'Glacial Crystal Rift', desc: 'Sub-zero crystalline spires, branched ice clusters & frozen channels', available: true },
] as const;

type WorldTemplateId = 'balanced' | 'classic6' | 'predators' | 'viral-lab' | 'blank';

function makeDefaultCounts(catalog: readonly OrganismGenome[], tpl: WorldTemplateId): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const g of catalog) counts[g.id] = 0;

  if (tpl === 'balanced') {
    // Balanced ~40-44 starting organisms per race across all 6 races
    // Plants (44)
    counts['sun-rosette'] = 10;
    counts['rooted-kelp'] = 8;
    counts['coral-polyp'] = 6;
    counts['cyano-filament'] = 6;
    counts['armored-reef'] = 6;
    counts['rock-moss'] = 8;
    // Archaea (44)
    counts['vent-archon'] = 14;
    counts['acid-halophile'] = 10;
    counts['abyss-methanogen'] = 10;
    counts['cryo-archaea'] = 10;
    // Fungi (44)
    counts['mycelium-drifter'] = 12;
    counts['cave-lichen'] = 10;
    counts['snare-fungus'] = 10;
    counts['spore-yeast'] = 12;
    // Bacteria (44)
    counts['grazer-swimmer'] = 18;
    counts['bdellovibrio-parasite'] = 12;
    counts['biofilm-bacillus'] = 14;
    // Protists (44)
    counts['ciliate-feeder'] = 12;
    counts['slime-mold'] = 10;
    counts['silica-diatom'] = 12;
    counts['volvox-colony'] = 10;
    // Fauna (40)
    counts['apex-hunter'] = 14;
    counts['crawler-worm'] = 14;
    counts['hydra-polyp'] = 12;
  } else if (tpl === 'classic6') {
    counts['sun-rosette'] = 32;
    counts['vent-archon'] = 32;
    counts['mycelium-drifter'] = 32;
    counts['grazer-swimmer'] = 32;
    counts['ciliate-feeder'] = 32;
    counts['apex-hunter'] = 24;
  } else if (tpl === 'predators') {
    counts['sun-rosette'] = 28;
    counts['grazer-swimmer'] = 32;
    counts['bdellovibrio-parasite'] = 22;
    counts['ciliate-feeder'] = 24;
    counts['silica-diatom'] = 16;
    counts['snare-fungus'] = 20;
    counts['crawler-worm'] = 18;
    counts['apex-hunter'] = 24;
    counts['hydra-polyp'] = 14;
  } else if (tpl === 'viral-lab') {
    counts['sun-rosette'] = 28;
    counts['silica-diatom'] = 24;
    counts['cyano-filament'] = 20;
    counts['vent-archon'] = 24;
    counts['acid-halophile'] = 16;
    counts['mycelium-drifter'] = 22;
    counts['spore-yeast'] = 18;
    counts['grazer-swimmer'] = 24;
    counts['biofilm-bacillus'] = 18;
    counts['volvox-colony'] = 16;
    counts['apex-hunter'] = 16;
  }
  return counts;
}

export const WorldSetupModal: React.FC<WorldSetupModalProps> = ({
  customGenomes,
  defaultCap,
  defaultVirusesEnabled,
  defaultMaxVirions,
  onClose,
  onLaunch,
  onQuickReset,
}) => {
  const { t, raceName, mapName, mapDesc, speciesName, speciesSummary } = useI18n();
  const catalog = useMemo(
    () => [...ALL_CATALOG_GENOMES, ...customGenomes],
    [customGenomes]
  );
  const [mapId, setMapId] = useState<string>('archipelago');
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    makeDefaultCounts(catalog, 'balanced')
  );
  const [initialNutrients, setInitialNutrients] = useState<number>(380);
  const [carryingCapacity, setCarryingCapacity] = useState<number>(defaultCap);
  const [virusesEnabled, setVirusesEnabled] = useState<boolean>(defaultVirusesEnabled);
  const [maxVirions, setMaxVirions] = useState<number>(defaultMaxVirions);

  const [lyticEnabled, setLyticEnabled] = useState<boolean>(false);
  const [lyticCount, setLyticCount] = useState<number>(18);
  const [lyticTarget, setLyticTarget] = useState<RaceId | 'auto'>('auto');

  const [tempEnabled, setTempEnabled] = useState<boolean>(false);
  const [tempCount, setTempCount] = useState<number>(18);
  const [tempTarget, setTempTarget] = useState<RaceId | 'auto'>('auto');

  const applyTemplate = (tpl: WorldTemplateId) => {
    setCounts(makeDefaultCounts(catalog, tpl));
    if (tpl === 'viral-lab') {
      setVirusesEnabled(true);
      setLyticEnabled(true);
      setLyticCount(24);
      setLyticTarget(0);
      setTempEnabled(true);
      setTempCount(24);
      setTempTarget(3);
    } else if (tpl === 'blank') {
      setLyticEnabled(false);
      setTempEnabled(false);
      setInitialNutrients(200);
    }
  };

  const totals = useMemo(() => {
    let orgs = 0;
    let dots = initialNutrients;
    for (const g of catalog) {
      const c = counts[g.id] ?? 0;
      if (c > 0) {
        orgs += c;
        dots += c * g.nodes.length;
      }
    }
    const virs = (lyticEnabled ? lyticCount : 0) + (tempEnabled ? tempCount : 0);
    return { orgs, dots, virs };
  }, [catalog, counts, initialNutrients, lyticEnabled, lyticCount, tempEnabled, tempCount]);

  const handleLaunch = () => {
    const species = catalog
      .map((g) => ({ genomeId: g.id, count: counts[g.id] ?? 0 }))
      .filter((e) => e.count > 0);
    const viruses: Array<{ kind: VirusKind; count: number; targetRace: RaceId | 'auto' }> = [];
    if (lyticEnabled && lyticCount > 0) {
      viruses.push({ kind: 'lytic', count: lyticCount, targetRace: lyticTarget });
    }
    if (tempEnabled && tempCount > 0) {
      viruses.push({ kind: 'temperate', count: tempCount, targetRace: tempTarget });
    }
    onLaunch({
      mapId,
      species,
      viruses,
      initialNutrients,
      carryingCapacity,
      virusesEnabled,
      maxVirions,
    });
  };

  return (
    <div
      className="designer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('worldSetupAria')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="world-setup-modal">
        <div className="designer-header">
          <div>
            <h2 className="designer-title">{t('worldSetupTitle')}</h2>
            <p className="designer-sub">{t('worldSetupSub')}</p>
          </div>
          <button
            type="button"
            className="btn btn-compact"
            aria-label={t('closeWorldSetupAria')}
            onClick={onClose}
          >
            &times;
          </button>
        </div>

        <div className="world-setup-body">
          {/* Map Selector (placeholders for future maps) */}
          <div className="setup-section">
            <div className="section-header">
              <h3 className="section-title">{t('mapSelection')}</h3>
              <span className="section-meta">{t('moreMapsLater')}</span>
            </div>
            <div className="map-card-grid">
              {MAP_OPTIONS.map((m) => {
                const mName = mapName(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!m.available}
                    className={`map-card${mapId === m.id ? ' is-selected' : ''}${!m.available ? ' is-disabled' : ''}`}
                    onClick={() => m.available && setMapId(m.id)}
                  >
                    <div className="map-card-top">
                      <span className="map-card-name">{mName}</span>
                      <span className="map-card-badge">
                        {m.available ? t('mapActive') : t('mapSoon')}
                      </span>
                      <InfoTip text={mapDesc(m.id)} label={`${mName} ${t('infoSuffix')}`} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Templates */}
          <div className="setup-section">
            <div className="section-header">
              <h3 className="section-title">{t('startingPlans')}</h3>
            </div>
            <div className="preset-grid">
              <button type="button" className="preset-pill" onClick={() => applyTemplate('balanced')}>
                {t('planBalanced')}
              </button>
              <button type="button" className="preset-pill" onClick={() => applyTemplate('classic6')}>
                {t('planClassic6')}
              </button>
              <button type="button" className="preset-pill" onClick={() => applyTemplate('predators')}>
                {t('planPredators')}
              </button>
              <button type="button" className="preset-pill" onClick={() => applyTemplate('viral-lab')}>
                {t('planViralLab')}
              </button>
              <button type="button" className="preset-pill" onClick={() => applyTemplate('blank')}>
                {t('planBlank')}
              </button>
            </div>
          </div>

          {/* Section 1: Single-Celled Organisms */}
          <div className="setup-section">
            <div className="section-header">
              <h3 className="section-title">{t('singleCelledOrganisms')}</h3>
              <span className="section-meta">
                {totals.orgs} {t('orgs')} &middot; ~{totals.dots.toLocaleString()} {t('dots')}
              </span>
            </div>
            <div className="setup-species-grid">
              {catalog.map((g) => {
                const count = counts[g.id] ?? 0;
                const included = count > 0;
                const race = RACES[g.race];
                const gName = speciesName(g.id, g.name);
                const summary = speciesSummary(g.id, g.isCustom, g.race);
                const tipText = `${raceName(g.race)}: ${summary}`;
                return (
                  <div
                    key={g.id}
                    className={`setup-species-card${included ? ' is-included' : ''}`}
                  >
                    <div className="setup-species-top">
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={included}
                          onChange={(e) =>
                            setCounts((prev) => ({
                              ...prev,
                              [g.id]: e.target.checked ? (prev[g.id] > 0 ? prev[g.id] : 16) : 0,
                            }))
                          }
                        />
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: race.accentHex, borderColor: 'rgba(255,255,255,0.45)' }}
                        />
                        <span className="setup-species-name">{gName}</span>
                      </label>
                      <span className="setup-species-val">{count}</span>
                      <InfoTip text={tipText} label={`${gName} ${t('infoSuffix')}`} />
                    </div>
                    <input
                      type="range"
                      className="slider-input"
                      min={0}
                      max={80}
                      step={2}
                      value={count}
                      onChange={(e) =>
                        setCounts((prev) => ({
                          ...prev,
                          [g.id]: parseInt(e.target.value, 10),
                        }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className="setup-sliders-row">
              <div className="slider-field">
                <div className="slider-label-row">
                  <label className="slider-label" htmlFor="setup-nutrients">
                    {t('initialNutrients')}
                  </label>
                  <span className="slider-value">{initialNutrients}</span>
                </div>
                <input
                  id="setup-nutrients"
                  type="range"
                  className="slider-input"
                  min={0}
                  max={800}
                  step={20}
                  value={initialNutrients}
                  onChange={(e) => setInitialNutrients(parseInt(e.target.value, 10))}
                />
              </div>
              <div className="slider-field">
                <div className="slider-label-row">
                  <label className="slider-label" htmlFor="setup-cap">
                    {t('populationCap')}
                  </label>
                  <span className="slider-value">{carryingCapacity.toLocaleString()}</span>
                </div>
                <input
                  id="setup-cap"
                  type="range"
                  className="slider-input"
                  min={1000}
                  max={MAX_PARTICLES}
                  step={250}
                  value={carryingCapacity}
                  onChange={(e) => setCarryingCapacity(parseInt(e.target.value, 10))}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Acellular Viruses (Explicitly Separated) */}
          <div className="setup-section">
            <div className="section-header">
              <h3 className="section-title">{t('viruses')}</h3>
              <label className="toggle-chip" style={{ padding: '3px 8px' }}>
                <input
                  type="checkbox"
                  checked={virusesEnabled}
                  onChange={(e) => setVirusesEnabled(e.target.checked)}
                />
                <span>{t('naturalOutbreaks')}</span>
              </label>
            </div>
            <div className="slider-field" style={{ marginBottom: 4 }}>
              <div className="slider-label-row">
                <label className="slider-label" htmlFor="setup-max-virions">
                  {t('maxViruses')}
                </label>
                <span className="slider-value">{maxVirions}</span>
              </div>
              <input
                id="setup-max-virions"
                type="range"
                className="slider-input"
                min={0}
                max={MAX_VIRIONS}
                step={8}
                value={maxVirions}
                onChange={(e) => setMaxVirions(parseInt(e.target.value, 10))}
              />
            </div>
            <div className="setup-virus-grid">
              <div className={`setup-virus-card${lyticEnabled ? ' is-included' : ''}`}>
                <div className="setup-species-top">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={lyticEnabled}
                      onChange={(e) => setLyticEnabled(e.target.checked)}
                    />
                    <span className="swatch-dot" style={{ backgroundColor: '#A3E635', borderColor: '#EC4899' }} />
                    <span className="setup-species-name">{t('lyticPhage')}</span>
                  </label>
                  <span className="setup-species-val">{lyticEnabled ? lyticCount : 0}</span>
                  <InfoTip
                    text={t('lyticPhageTip')}
                    label={`${t('lyticPhage')} ${t('infoSuffix')}`}
                  />
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={0}
                  max={60}
                  step={2}
                  disabled={!lyticEnabled}
                  value={lyticCount}
                  onChange={(e) => setLyticCount(parseInt(e.target.value, 10))}
                />
                <label className="setup-target-row">
                  <span>{t('targetRace')}</span>
                  <select
                    className="setup-select"
                    value={lyticTarget}
                    disabled={!lyticEnabled}
                    onChange={(e) =>
                      setLyticTarget(
                        e.target.value === 'auto' ? 'auto' : (parseInt(e.target.value, 10) as RaceId)
                      )
                    }
                  >
                    <option value="auto">{t('autoDominant')}</option>
                    {RACES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {raceName(r.id)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={`setup-virus-card is-temperate${tempEnabled ? ' is-included' : ''}`}>
                <div className="setup-species-top">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={tempEnabled}
                      onChange={(e) => setTempEnabled(e.target.checked)}
                    />
                    <span className="swatch-dot" style={{ backgroundColor: '#8B5CF6', borderColor: '#38BDF8' }} />
                    <span className="setup-species-name">{t('temperateVirus')}</span>
                  </label>
                  <span className="setup-species-val">{tempEnabled ? tempCount : 0}</span>
                  <InfoTip
                    text={t('temperateVirusTip')}
                    label={`${t('temperateVirus')} ${t('infoSuffix')}`}
                  />
                </div>
                <input
                  type="range"
                  className="slider-input"
                  min={0}
                  max={60}
                  step={2}
                  disabled={!tempEnabled}
                  value={tempCount}
                  onChange={(e) => setTempCount(parseInt(e.target.value, 10))}
                />
                <label className="setup-target-row">
                  <span>{t('targetRace')}</span>
                  <select
                    className="setup-select"
                    value={tempTarget}
                    disabled={!tempEnabled}
                    onChange={(e) =>
                      setTempTarget(
                        e.target.value === 'auto' ? 'auto' : (parseInt(e.target.value, 10) as RaceId)
                      )
                    }
                  >
                    <option value="auto">{t('autoDominant')}</option>
                    {RACES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {raceName(r.id)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="world-setup-footer">
          <span className="matrix-hint">
            {t('planPrefix')}: {totals.orgs} {t('cells')} &middot; {initialNutrients} {t('food')} &middot;{' '}
            {totals.virs} {t('virionsLower')}
          </span>
          <div className="btn-row">
            <button type="button" className="btn btn-compact" onClick={onQuickReset}>
              {t('quickReset')}
            </button>
            <button type="button" className="btn btn-compact" onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="button" className="btn btn-primary btn-compact" onClick={handleLaunch}>
              {t('launchSimulation')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
