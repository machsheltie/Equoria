/**
 * RosterUtilityRow — the row under the barn rail (Equoria-1sx3d.4; wireframes
 * F2 and F3): Portrait or Ledger, search, the sort in words, Refine Roster.
 * It stays pinned with the rail.
 */
import React from 'react';
import type { RosterMode } from '@/lib/rosterOrder';

export type { RosterMode };

const rosterModes: { value: RosterMode; label: string }[] = [
  { value: 'portrait', label: 'Portrait' },
  { value: 'ledger', label: 'Ledger' },
];

export interface RosterUtilityRowProps {
  mode: RosterMode;
  onModeChange: (mode: RosterMode) => void;
  /** Computers only; below 1024 px the search field is on the Refine view. */
  search?: { value: string; onChange: (value: string) => void };
  /** `buttonRef` lets the Refine view give focus back when it closes. */
  refine?: {
    open: boolean;
    onToggle: () => void;
    controlsId?: string;
    buttonRef?: React.RefObject<HTMLButtonElement | null>;
  };
  /** The Ledger's order in words: "Sorted: Speed, high to low". */
  sortWords?: string;
  /** What is narrowing the roster: "Mares · Arabian: 6 of 22", and how to stop it. */
  summary?: { words: string; onClear: () => void };
  /** The page title in short, shown only once the real title has scrolled away. */
  scrolledTitle?: string;
}

export function RosterUtilityRow({
  mode,
  onModeChange,
  search,
  refine,
  sortWords,
  summary,
  scrolledTitle,
}: RosterUtilityRowProps) {
  return (
    <div className="roster-utility">
      <div className="roster-switch" role="group" aria-label="Roster view">
        {rosterModes.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className="roster-control roster-switch__side"
            aria-pressed={mode === value}
            onClick={() => {
              if (mode !== value) onModeChange(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {search && (
        <label className="roster-search">
          <span className="roster-spoken">Search horses</span>
          <input
            type="search"
            className="horse-page-field roster-search__field"
            placeholder="Find a horse"
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
          />
        </label>
      )}

      {sortWords && (
        <div className="roster-utility__order">
          {/* Said politely when a heading is pressed. */}
          <p className="roster-utility__sort" aria-live="polite">
            {sortWords}
          </p>
          <p className="roster-utility__hint">Tap a heading to sort</p>
        </div>
      )}

      {summary && (
        <div className="roster-utility__summary">
          <p className="roster-utility__narrowed">{summary.words}</p>
          <button
            type="button"
            className="roster-control"
            onClick={() => {
              // This button leaves with the line: hand focus to its neighbor.
              refine?.buttonRef?.current?.focus({ preventScroll: true });
              summary.onClear();
            }}
          >
            Clear All
          </button>
        </div>
      )}

      {/* The summary names the barn and its count already. */}
      {scrolledTitle && !summary && (
        <span className="roster-utility__title" aria-hidden="true">
          {scrolledTitle}
        </span>
      )}

      {refine && (
        <button
          ref={refine.buttonRef}
          type="button"
          className="roster-control roster-refine"
          aria-expanded={refine.open}
          aria-controls={refine.open ? refine.controlsId : undefined}
          onClick={refine.onToggle}
        >
          Refine <span className="roster-refine__rest">Roster</span>
        </button>
      )}
    </div>
  );
}
