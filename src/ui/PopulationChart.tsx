import React from 'react';
import { RACES } from '../sim/races';
import type { PopulationHistory } from '../sim/types';
import { useI18n } from './i18n';

export interface PopulationChartProps {
  history: PopulationHistory;
}

const CHART_W = 296;
const CHART_H = 74;
const PAD_X = 4;
const PAD_Y = 6;

function buildPath(values: readonly number[], maxVal: number): string {
  const n = values.length;
  if (n < 2 || maxVal <= 0) return '';
  const innerW = CHART_W - PAD_X * 2;
  const innerH = CHART_H - PAD_Y * 2;
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = PAD_X + (i / (n - 1)) * innerW;
    const y = PAD_Y + innerH - (Math.min(values[i], maxVal) / maxVal) * innerH;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return d;
}

export const PopulationChart: React.FC<PopulationChartProps> = ({ history }) => {
  const { t, raceShort } = useI18n();
  const { plants, archaea, fungi, bacteria, protists, animals, lineages, crossovers } = history;
  const series = [
    { key: 'plants', data: plants, color: RACES[0].accentHex },
    { key: 'archaea', data: archaea, color: RACES[1].accentHex },
    { key: 'fungi', data: fungi, color: RACES[2].accentHex },
    { key: 'bacteria', data: bacteria, color: RACES[3].accentHex },
    { key: 'protists', data: protists, color: RACES[4].accentHex },
    { key: 'animals', data: animals, color: RACES[5].accentHex },
  ] as const;

  let maxPop = 20;
  for (const s of series) {
    for (let i = 0; i < s.data.length; i++) {
      if (s.data[i] > maxPop) maxPop = s.data[i];
    }
  }
  maxPop = Math.ceil(maxPop * 1.12);

  let maxLin = 8;
  for (let i = 0; i < lineages.length; i++) {
    if (lineages[i] > maxLin) maxLin = lineages[i];
  }
  maxLin = Math.ceil(maxLin * 1.15);

  const latestLineages = lineages.length > 0 ? lineages[lineages.length - 1] : 0;

  return (
    <div className="pop-chart-card">
      <div className="section-header">
        <span className="section-title">{t('populationHistory')}</span>
        <span
          className="section-meta"
          title={t('populationHistoryMetaTitle')}
        >
          {latestLineages} {t('sp')} &middot; {crossovers} &#9892;
        </span>
      </div>
      <svg
        className="pop-chart-svg"
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t('populationHistoryAria')}
      >
        <line x1={PAD_X} y1={PAD_Y} x2={CHART_W - PAD_X} y2={PAD_Y} className="pop-chart-grid" />
        <line
          x1={PAD_X}
          y1={CHART_H * 0.5}
          x2={CHART_W - PAD_X}
          y2={CHART_H * 0.5}
          className="pop-chart-grid"
        />
        <line
          x1={PAD_X}
          y1={CHART_H - PAD_Y}
          x2={CHART_W - PAD_X}
          y2={CHART_H - PAD_Y}
          className="pop-chart-grid"
        />
        {lineages.length >= 2 && (
          <path
            d={buildPath(lineages, maxLin)}
            fill="none"
            stroke="rgba(226, 232, 240, 0.58)"
            strokeWidth="1.25"
            strokeDasharray="3 2"
          />
        )}
        {series.map((s) =>
          s.data.length >= 2 ? (
            <path
              key={s.key}
              d={buildPath(s.data, maxPop)}
              fill="none"
              stroke={s.color}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null
        )}
      </svg>
      <div className="pop-chart-legend">
        {RACES.map((r) => (
          <span key={r.id} className="pop-legend-item">
            <span className="pop-legend-dot" style={{ backgroundColor: r.accentHex }} />
            {raceShort(r.id)}
          </span>
        ))}
        <span className="pop-legend-item">
          <span className="pop-legend-dash" />
          {t('lineages')}
        </span>
      </div>
    </div>
  );
};
