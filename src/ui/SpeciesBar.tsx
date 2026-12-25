import React, { useEffect, useState } from 'react';
import { SPECIES_PALETTE } from '../config/palette';
import { getRoleName, ROLE_DESCRIPTIONS } from '../sim/organisms';
import { MAX_PARTICLES, MAX_TYPES, MIN_TYPES } from '../sim/types';

export interface SpeciesBarProps {
  numTypes: number;
  totalParticles: number;
  speciesSlots: number[];
  typeCounts: number[];
  bioEnabled: boolean;
  onAddSpecies: () => void;
  onRemoveSpecies: (typeIdx: number) => void;
  onSetTypeCount: (typeIdx: number, count: number) => void;
  onRedistributeEvenly: () => void;
}

export const SpeciesBar: React.FC<SpeciesBarProps> = ({
  numTypes,
  totalParticles,
  speciesSlots,
  typeCounts,
  bioEnabled,
  onAddSpecies,
  onRemoveSpecies,
  onSetTypeCount,
  onRedistributeEvenly,
}) => {
  const [selectedType, setSelectedType] = useState<number>(0);

  useEffect(() => {
    if (selectedType >= numTypes) {
      setSelectedType(Math.max(0, numTypes - 1));
    }
  }, [numTypes, selectedType]);

  const safeSelected = Math.min(selectedType, Math.max(0, numTypes - 1));
  const selectedSlot = speciesSlots[safeSelected] ?? 0;
  const selectedSpecies = SPECIES_PALETTE[selectedSlot] ?? SPECIES_PALETTE[0];
  const selectedCount = typeCounts[safeSelected] ?? 0;
  const remainingCapacity = Math.max(0, MAX_PARTICLES - totalParticles);
  const maxForSelected = selectedCount + remainingCapacity;

  const canAdd = numTypes < MAX_TYPES;
  const canRemove = numTypes > MIN_TYPES;

  const handleAdd = () => {
    if (!canAdd) return;
    setSelectedType(numTypes);
    onAddSpecies();
  };

  const handleRemove = () => {
    if (!canRemove) return;
    const target = safeSelected;
    if (target >= numTypes - 1) {
      setSelectedType(Math.max(0, numTypes - 2));
    }
    onRemoveSpecies(target);
  };

  const selectedLabel = bioEnabled ? getRoleName(selectedSlot) : selectedSpecies.name;
  const selectedDesc = bioEnabled ? ROLE_DESCRIPTIONS[selectedSlot] : null;

  return (
    <section className="hud-section" aria-label="Species Management">
      <div className="section-header">
        <h2 className="section-title">{bioEnabled ? 'Particle Roles' : 'Species'}</h2>
        <span className="section-meta">
          {numTypes} / {MAX_TYPES}
        </span>
      </div>

      <div className="species-chips" role="listbox" aria-label="Active particle species">
        {Array.from({ length: numTypes }, (_, t) => {
          const slot = speciesSlots[t] ?? 0;
          const entry = SPECIES_PALETTE[slot] ?? SPECIES_PALETTE[0];
          const label = bioEnabled ? getRoleName(slot) : entry.name;
          const desc = bioEnabled ? ROLE_DESCRIPTIONS[slot] : entry.name;
          const count = typeCounts[t] ?? 0;
          const isSelected = t === safeSelected;
          return (
            <button
              key={`species-${t}-${slot}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`species-chip${isSelected ? ' is-selected' : ''}`}
              onClick={() => setSelectedType(t)}
              title={`${label} — ${desc} (${count} pts)`}
            >
              <span
                className="swatch-dot"
                style={{
                  backgroundColor: entry.membraneHex,
                  borderColor: 'rgba(255, 255, 255, 0.45)',
                }}
              />
              <span className="species-chip-name">{label}</span>
              <span className="species-chip-count">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary btn-grow"
          disabled={!canAdd}
          onClick={handleAdd}
          title={canAdd ? 'Add new species' : 'Maximum 8 species reached'}
        >
          + Species
        </button>
        <button
          type="button"
          className="btn btn-grow"
          disabled={!canRemove}
          onClick={handleRemove}
          title={
            canRemove
              ? `Remove ${selectedSpecies.name}`
              : 'Minimum 1 species required'
          }
        >
          &minus; Species
        </button>
        <button
          type="button"
          className="btn"
          onClick={onRedistributeEvenly}
          title="Redistribute existing particles evenly across active species"
        >
          Even Split
        </button>
      </div>

      <div className="species-selected-card" aria-label="Selected species particle count">
        <div className="species-selected-top">
          <span className="species-selected-title">
            <span
              className="swatch-dot swatch-dot-lg"
              style={{
                backgroundColor: selectedSpecies.membraneHex,
                borderColor: 'rgba(255, 255, 255, 0.45)',
              }}
            />
            <span>{selectedLabel}</span>
          </span>
          <span className="slider-value">{selectedCount} pts</span>
        </div>

        {selectedDesc && <p className="preset-desc">{selectedDesc}</p>}

        <input
          type="range"
          className="slider-input"
          min={0}
          max={Math.max(100, maxForSelected)}
          step={5}
          value={selectedCount}
          aria-label={`${selectedSpecies.name} particle count`}
          onChange={(e) => onSetTypeCount(safeSelected, parseInt(e.target.value, 10))}
        />

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-compact btn-grow"
            disabled={selectedCount <= 0}
            onClick={() => onSetTypeCount(safeSelected, Math.max(0, selectedCount - 25))}
          >
            &minus;25
          </button>
          <button
            type="button"
            className="btn btn-compact btn-grow"
            disabled={selectedCount >= maxForSelected}
            onClick={() =>
              onSetTypeCount(safeSelected, Math.min(maxForSelected, selectedCount + 25))
            }
          >
            +25
          </button>
        </div>
      </div>
    </section>
  );
};
