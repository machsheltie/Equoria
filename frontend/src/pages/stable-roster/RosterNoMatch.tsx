/**
 * RosterNoMatch — no horse matches, and why (Equoria-1sx3d.8; wireframe F4).
 *
 * For when the open barn has horses but the filters and search leave none. It
 * says what the player has, names the choice no horse meets, and offers to take
 * off the one that brings back the most. A barn with no horses is not this.
 */
import React from 'react';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import type { RosterChoices } from '@/lib/rosterOrder';
import { clearRosterChoices, rosterNoMatch, type RosterBarnWords } from '@/lib/rosterRefine';
import '@/styles/horsePage.css';
import './refine.css';

export interface RosterNoMatchProps {
  barn: RosterBarnWords;
  /** All the horses in the open barn, before the filters and search. */
  horses: HorseCardData[];
  choices: RosterChoices;
  onChange: (choices: RosterChoices) => void;
  assignments: RiderAssignment[] | undefined;
  /** The moment Needs care is counted from. */
  now: number;
}

export function RosterNoMatch({
  barn,
  horses,
  choices,
  onChange,
  assignments,
  now,
}: RosterNoMatchProps) {
  const aisle = React.useRef<HTMLDivElement>(null);
  const { title, reason, clearLabel, fix } = rosterNoMatch(barn, horses, choices, assignments, now);

  const change = (next: RosterChoices) => {
    // The pressed button leaves with this message: keep the place in the page.
    const panel = aisle.current?.closest<HTMLElement>('[role="tabpanel"]');
    if (panel && !panel.hasAttribute('tabindex')) panel.tabIndex = -1;
    panel?.focus({ preventScroll: true });
    onChange(next);
  };

  return (
    <div ref={aisle} className="refine-nomatch">
      <h2 className="refine-title">{title}</h2>
      <p className="horse-page-text">{reason}</p>
      <div className="horse-page-actions">
        <button
          type="button"
          className="horse-page-button horse-page-button--primary"
          onClick={() => change(clearRosterChoices(choices))}
        >
          {clearLabel}
        </button>
        {fix && (
          <button type="button" className="horse-page-button" onClick={() => change(fix.choices)}>
            {fix.label}
          </button>
        )}
      </div>
    </div>
  );
}
