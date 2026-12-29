/**
 * HallRoll: the engraved record of every inducted horse earlier than the wall
 * (Equoria-r7nhc.3; Q-DESK-1035 A).
 *
 * The newest roll year stays open under a ruled heading; earlier years collapse
 * into native `<details>` rows ("2025 · 52 horses", or "1 horse") so they open
 * cleanly by keyboard. No pictures appear on the roll.
 */

import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import '@/styles/horsePage.css';
import type { HallRollYear } from './hallRecord';
import './hallRecord.css';
import { horseLine, joinedLine } from './hallWords';

interface HallRollProps {
  /** Roll groups in server order (newest Eastern year first). */
  years: readonly HallRollYear[];
  /** The owner's small crest. The page returns it only when both reads match. */
  crestFor?: (horse: HallOfFameInductee) => ReactNode;
}

function horseCountLabel(count: number): string {
  return count === 1 ? '1 horse' : `${count} horses`;
}

function HallRollList({
  horses,
  crestFor,
}: {
  horses: readonly HallOfFameInductee[];
  crestFor?: (horse: HallOfFameInductee) => ReactNode;
}) {
  return (
    <ol className="hall-roll__list">
      {horses.map((horse) => {
        const crest = crestFor?.(horse);
        const details = horseLine(horse.breedName, horse.ownerName);
        return (
          <li
            key={horse.horseId}
            className="hall-roll__entry"
            data-testid={`hof-inductee-${horse.horseId}`}
          >
            <div className="hall-roll__horse">
              <Link
                className="horse-page-link horse-page-link--standalone hall-roll__name"
                to={`/horses/${horse.horseId}`}
              >
                {horse.horseName}
              </Link>
              {(crest || details) && (
                <span className="hall-roll__meta">
                  {crest}
                  {details}
                </span>
              )}
            </div>
            <span className="hall-roll__date">{joinedLine(horse.inductedAt)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function HallRoll({ years, crestFor }: HallRollProps) {
  if (years.length === 0) return null;

  return (
    <section className="hall-roll" aria-labelledby="hof-roll">
      <h2 id="hof-roll" className="horse-page-title">
        The Roll
      </h2>
      <div className="hall-roll__years">
        {years.map((group, index) => {
          if (index === 0) {
            return (
              <div key={group.year} className="hall-roll__year hall-roll__year--open">
                <h3 className="hall-roll__year-heading">{group.year}</h3>
                <HallRollList horses={group.horses} crestFor={crestFor} />
              </div>
            );
          }

          return (
            <details key={group.year} className="hall-roll__year hall-roll__year--archive">
              <summary className="hall-roll__summary">
                <span className="hall-roll__summary-year">{group.year}</span>
                <span className="hall-roll__summary-sep" aria-hidden="true">
                  {' '}
                  ·{' '}
                </span>
                <span className="hall-roll__summary-count">
                  {horseCountLabel(group.horses.length)}
                </span>
              </summary>
              <HallRollList horses={group.horses} crestFor={crestFor} />
            </details>
          );
        })}
      </div>
    </section>
  );
}
