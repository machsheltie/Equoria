/**
 * FoalGroomingStrip: a foal's first 21 days as a row of small marks, each day
 * groomed or missed, with "Day N of 21" (Equoria-iwf1a; owner rulings
 * Q-DESK-862 A and Q-DESK-861 A, 2026-12-17). It reads the care status the
 * groom button already uses, so it shows real grooming records and a press
 * updates it at once. Every foal activity counts as a groomed day. No trait
 * numbers, odds or stats are shown. Marks differ by shape as well as colour.
 */

import React from 'react';
import { useCareStatus } from '@/hooks/api/useGroomCare';
import '@/styles/horsePage.css';
import '@/styles/foalGroomingStrip.css';

const foalDays = 21;
const days = Array.from({ length: foalDays }, (_, i) => i + 1);

type DayMark = 'groomed' | 'missed' | 'today' | 'ahead';

function markFor(day: number, today: number, groomedDays: ReadonlySet<number>): DayMark {
  if (groomedDays.has(day)) {
    return 'groomed';
  }
  if (day === today) {
    return 'today';
  }
  return day < today ? 'missed' : 'ahead';
}

const markWords: Record<DayMark, string> = {
  groomed: 'groomed',
  missed: 'missed',
  today: 'today, not yet groomed',
  ahead: 'still to come',
};

const FoalGroomingStrip: React.FC<{ horseId: number }> = ({ horseId }) => {
  const { data } = useCareStatus(horseId);
  const foal = data?.foal;
  if (!foal) {
    return null;
  }
  const groomed = new Set(foal.groomedDays ?? []);

  return (
    <section
      className="horse-page-section"
      aria-labelledby="foal-strip-heading"
      data-testid="foal-grooming-strip"
    >
      <h3 id="foal-strip-heading" className="horse-page-title">
        The First Three Weeks
      </h3>
      <p className="foal-strip__caption">
        Day {foal.day} of {foalDays}
      </p>
      <ol className="foal-strip__row" aria-label="Grooming, day by day">
        {days.map((day) => {
          const mark = markFor(day, foal.day, groomed);
          return (
            <li
              key={day}
              className={`foal-strip__mark foal-strip__mark--${mark}`}
              data-mark={mark}
              aria-label={`Day ${day}: ${markWords[mark]}`}
              title={`Day ${day}: ${markWords[mark]}`}
            />
          );
        })}
      </ol>
      <p className="horse-page-quiet">
        A filled mark is a day the groom was with {data?.horseName ?? 'the foal'}; an empty ring is
        a day missed.
      </p>
    </section>
  );
};

export default FoalGroomingStrip;
