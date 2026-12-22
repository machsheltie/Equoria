/**
 * MarkingsPanel — Equoria-ga5g (31E-3 follow-up)
 *
 * Renders the markings stored on Horse.phenotype JSONB:
 *   - Face marking (none / star / strip / blaze / snip)
 *   - Per-leg markings (FL / FR / HL / HR — coronet / pastern / sock / stocking / none)
 *   - Advanced markings (bloody shoulder / snowflake / frost / body white / sparse mane and tail) — only when present
 *   - Boolean modifiers (sooty / flaxen / pangare / rabicano) — only when true
 *
 * Modifier / advanced chips are intentionally hidden when their flag is false
 * to avoid clutter; we never show "sooty: false".
 *
 * Returns null when the markings object is missing — legacy horses created
 * before the 31E-3 marking system have no marking data on phenotype.
 *
 * `inline` (Equoria-2w4yo, owner request 2026-10-28): the horse page's Horse
 * Details ledger carries the markings in its own "Markings" row, so the lines
 * render without the boxed panel and its heading, and a horse with nothing to
 * show reads "not recorded" there instead of an empty row.
 */

import React from 'react';
import type { HorseMarkings } from '@/pages/horse-detail/HorseDetailPageTypes';
import '@/styles/horseCare.css';

interface MarkingsPanelProps {
  markings?: HorseMarkings | null;
  /** Lines only, no box or heading; "not recorded" when there is nothing. */
  inline?: boolean;
}

function capitalize(word?: string): string {
  if (!word) return 'None';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const legLabels: Record<keyof NonNullable<HorseMarkings['legMarkings']>, string> = {
  frontLeft: 'FL',
  frontRight: 'FR',
  hindLeft: 'HL',
  hindRight: 'HR',
};

const advancedLabels: Record<keyof NonNullable<HorseMarkings['advancedMarkings']>, string> = {
  bloodyShoulderPresent: 'Bloody Shoulder',
  snowflakePresent: 'Snowflake',
  frostPresent: 'Frost',
  // Equoria-a5x2w (owner Q-DESK-534 A): two W20 copies add a sabino-like body white.
  bodyWhitePresent: 'Body White',
  // Equoria-41k97 (owner Q-DESK-552 A): a plain line, never an odds number or a gene.
  sparseManeTailPresent: 'Sparse mane and tail',
};

const modifierLabels: Record<keyof NonNullable<HorseMarkings['modifiers']>, string> = {
  isSooty: 'Sooty',
  isFlaxen: 'Flaxen',
  hasPangare: 'Pangare',
  isRabicano: 'Rabicano',
};

const notRecorded = <span data-testid="markings-not-recorded">not recorded</span>;

const MarkingsPanel: React.FC<MarkingsPanelProps> = ({ markings, inline = false }) => {
  if (!markings) return inline ? notRecorded : null;

  const { faceMarking, legMarkings, advancedMarkings, modifiers } = markings;

  // Build the list of "true" advanced markings — we hide the false ones.
  const presentAdvanced = advancedMarkings
    ? (Object.entries(advancedMarkings).filter(([, v]) => v === true) as Array<
        [keyof NonNullable<HorseMarkings['advancedMarkings']>, boolean]
      >)
    : [];

  // Build the list of "true" modifiers.
  const presentModifiers = modifiers
    ? (Object.entries(modifiers).filter(([, v]) => v === true) as Array<
        [keyof NonNullable<HorseMarkings['modifiers']>, boolean]
      >)
    : [];

  // If literally nothing to show (legacy horse with empty subfields), return null.
  const hasFace = faceMarking !== undefined && faceMarking !== null;
  const hasLegs = legMarkings && Object.values(legMarkings).some((v) => v !== undefined);
  const hasAdvanced = presentAdvanced.length > 0;
  const hasModifiers = presentModifiers.length > 0;
  if (!hasFace && !hasLegs && !hasAdvanced && !hasModifiers) {
    return inline ? notRecorded : null;
  }

  const lines = (
    <div
      className={
        inline ? 'horse-markings__lines horse-markings__lines--inline' : 'horse-markings__lines'
      }
    >
      {hasFace && (
        <div data-testid="markings-face">
          <span className="horse-markings__part">Face: </span>
          <span className="horse-markings__value" data-testid="markings-face-value">
            {capitalize(faceMarking)}
          </span>
        </div>
      )}

      {hasLegs && legMarkings && (
        <div data-testid="markings-legs">
          <span className="horse-markings__part">Legs: </span>
          <span className="horse-markings__value">
            {(Object.keys(legLabels) as Array<keyof typeof legLabels>)
              .map((leg) => `${legLabels[leg]}: ${capitalize(legMarkings[leg])}`)
              .join(', ')}
          </span>
        </div>
      )}

      {hasAdvanced && (
        <div data-testid="markings-advanced" className="horse-markings__tags">
          {presentAdvanced.map(([key]) => (
            <span
              key={key}
              data-testid={`markings-advanced-${key}`}
              className="horse-markings__tag horse-markings__tag--advanced"
            >
              {advancedLabels[key]}
            </span>
          ))}
        </div>
      )}

      {hasModifiers && (
        <div data-testid="markings-modifiers" className="horse-markings__tags">
          {presentModifiers.map(([key]) => (
            <span
              key={key}
              data-testid={`markings-modifier-${key}`}
              className="horse-markings__tag"
            >
              {modifierLabels[key]}
            </span>
          ))}
        </div>
      )}
    </div>
  );

  if (inline) {
    return <div data-testid="markings-panel">{lines}</div>;
  }

  return (
    <div className="horse-markings" data-testid="markings-panel">
      <h3 className="horse-markings__title" data-testid="markings-panel-title">
        Markings
      </h3>
      {lines}
    </div>
  );
};

export default MarkingsPanel;
