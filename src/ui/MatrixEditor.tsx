import React, { useEffect, useRef, useState } from 'react';
import { SPECIES_PALETTE } from '../config/palette';
import { PRESETS } from '../config/presets';

export interface MatrixEditorProps {
  matrix: number[][];
  speciesSlots: number[];
  activePresetId: string | null;
  onSetMatrixValue: (row: number, col: number, value: number) => void;
  onRandomizeMatrix: () => void;
  onSymmetrizeMatrix: () => void;
  onZeroMatrix: () => void;
  onLoadPreset: (presetId: string) => void;
}

interface DragState {
  row: number;
  col: number;
  startX: number;
  startY: number;
  startVal: number;
  moved: boolean;
}

function clampMatrixVal(v: number): number {
  const clamped = Math.max(-1, Math.min(1, v));
  const rounded = Math.round(clamped * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function getCellBackground(value: number): string {
  const mag = Math.min(1, Math.abs(value));
  if (mag < 0.005) {
    return '#1B1835';
  }
  const alpha = (0.14 + mag * 0.62).toFixed(3);
  if (value > 0) {
    return `rgba(56, 232, 255, ${alpha})`;
  }
  return `rgba(255, 77, 148, ${alpha})`;
}

export const MatrixEditor: React.FC<MatrixEditorProps> = ({
  matrix,
  speciesSlots,
  activePresetId,
  onSetMatrixValue,
  onRandomizeMatrix,
  onSymmetrizeMatrix,
  onZeroMatrix,
  onLoadPreset,
}) => {
  const n = matrix.length;
  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    if (editingCell && (editingCell.row >= n || editingCell.col >= n)) {
      setEditingCell(null);
    }
  }, [editingCell, n]);

  const activePreset = PRESETS.find((p) => p.id === activePresetId) ?? null;

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    row: number,
    col: number,
    value: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      row,
      col,
      startX: e.clientX,
      startY: e.clientY,
      startVal: value,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    drag.moved = true;
    const delta = (dx - dy) / 90;
    const nextVal = clampMatrixVal(drag.startVal + delta);
    onSetMatrixValue(drag.row, drag.col, nextVal);
  };

  const handlePointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    row: number,
    col: number
  ) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved) {
      setEditingCell((prev) =>
        prev && prev.row === row && prev.col === col ? null : { row, col }
      );
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  const gridTemplateColumns = `20px repeat(${n}, minmax(0, 1fr))`;

  const editingValue =
    editingCell && editingCell.row < n && editingCell.col < n
      ? matrix[editingCell.row][editingCell.col]
      : null;

  const editingRowSpecies = editingCell
    ? SPECIES_PALETTE[speciesSlots[editingCell.row] ?? 0]
    : null;
  const editingColSpecies = editingCell
    ? SPECIES_PALETTE[speciesSlots[editingCell.col] ?? 0]
    : null;

  return (
    <section className="hud-section" aria-label="Interaction Matrix and Presets">
      <div className="section-header">
        <h2 className="section-title">Presets</h2>
        <span className="section-meta">{activePreset ? activePreset.name : 'Custom'}</span>
      </div>

      <div className="preset-grid" role="group" aria-label="Simulation presets">
        {PRESETS.map((preset) => {
          const isActive = preset.id === activePresetId;
          return (
            <button
              key={preset.id}
              type="button"
              className={`preset-pill${isActive ? ' is-active' : ''}`}
              title={preset.description}
              aria-pressed={isActive}
              onClick={() => onLoadPreset(preset.id)}
            >
              {preset.name}
            </button>
          );
        })}
      </div>

      {activePreset && <p className="preset-desc">{activePreset.description}</p>}

      <div className="section-header" style={{ marginTop: 2 }}>
        <h2 className="section-title">Interaction Matrix</h2>
        <span className="section-meta">
          {n} &times; {n}
        </span>
      </div>

      <div className="matrix-wrap">
        <div
          className="matrix-grid"
          style={{ gridTemplateColumns }}
          role="grid"
          aria-label="Species attraction and repulsion matrix"
        >
          <div className="matrix-corner" title="Row acts toward Column">
            R&rarr;C
          </div>
          {Array.from({ length: n }, (_, c) => {
            const species = SPECIES_PALETTE[speciesSlots[c] ?? 0];
            return (
              <div
                key={`col-${c}`}
                className="matrix-axis-cell"
                title={`Target: ${species.name}`}
              >
                <span
                  className="swatch-dot"
                  style={{
                    backgroundColor: species.membraneHex,
                    borderColor: 'rgba(255, 255, 255, 0.45)',
                  }}
                />
              </div>
            );
          })}

          {matrix.map((rowVals, r) => {
            const rowSpecies = SPECIES_PALETTE[speciesSlots[r] ?? 0];
            return (
              <React.Fragment key={`row-${r}`}>
                <div className="matrix-axis-cell" title={`Actor: ${rowSpecies.name}`}>
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: rowSpecies.membraneHex,
                      borderColor: 'rgba(255, 255, 255, 0.45)',
                    }}
                  />
                </div>
                {rowVals.map((val, c) => {
                  const colSpecies = SPECIES_PALETTE[speciesSlots[c] ?? 0];
                  const isSelected =
                    editingCell !== null &&
                    editingCell.row === r &&
                    editingCell.col === c;
                  const displayVal = Math.abs(val) < 0.005 ? 0 : val;
                  return (
                    <button
                      key={`cell-${r}-${c}`}
                      type="button"
                      className={`matrix-cell${n >= 7 ? ' is-dense' : ''}${
                        isSelected ? ' is-selected' : ''
                      }`}
                      style={{ backgroundColor: getCellBackground(displayVal) }}
                      title={`${rowSpecies.name} -> ${colSpecies.name}: ${displayVal.toFixed(
                        2
                      )} (drag to scrub, click for slider)`}
                      aria-label={`${rowSpecies.name} to ${colSpecies.name}: ${displayVal.toFixed(
                        2
                      )}`}
                      onPointerDown={(e) => handlePointerDown(e, r, c, val)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={(e) => handlePointerUp(e, r, c)}
                      onPointerCancel={handlePointerCancel}
                    >
                      {displayVal.toFixed(2)}
                    </button>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>

        <span className="matrix-hint">
          Drag cell to scrub [-1, +1] &middot; Click for precision slider
        </span>

        {editingCell &&
          editingValue !== null &&
          editingRowSpecies &&
          editingColSpecies && (
            <div className="matrix-popover" role="region" aria-label="Cell force editor">
              <div className="matrix-popover-header">
                <span className="matrix-popover-pair">
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: editingRowSpecies.membraneHex,
                      borderColor: 'rgba(255, 255, 255, 0.45)',
                    }}
                  />
                  <span>&rarr;</span>
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: editingColSpecies.membraneHex,
                      borderColor: 'rgba(255, 255, 255, 0.45)',
                    }}
                  />
                  <span>
                    {editingRowSpecies.name} &rarr; {editingColSpecies.name}
                  </span>
                </span>
                <span className="matrix-popover-val">{editingValue.toFixed(2)}</span>
              </div>

              <input
                type="range"
                className="slider-input"
                min={-1}
                max={1}
                step={0.01}
                value={editingValue}
                aria-label="Precision matrix force slider"
                onChange={(e) =>
                  onSetMatrixValue(
                    editingCell.row,
                    editingCell.col,
                    clampMatrixVal(parseFloat(e.target.value))
                  )
                }
              />

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  onClick={() => onSetMatrixValue(editingCell.row, editingCell.col, 0)}
                >
                  Zero
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-grow"
                  onClick={() => setEditingCell(null)}
                >
                  Done
                </button>
              </div>
            </div>
          )}

        <div className="btn-row">
          <button type="button" className="btn btn-grow" onClick={onRandomizeMatrix}>
            Randomize
          </button>
          <button type="button" className="btn btn-grow" onClick={onSymmetrizeMatrix}>
            Symmetrize
          </button>
          <button type="button" className="btn btn-grow" onClick={onZeroMatrix}>
            Zero All
          </button>
        </div>
      </div>
    </section>
  );
};
