/**
 * DisciplinesTab — the horse's trained score in each discipline.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 * Equoria-mz0at.7: ledger rows. Discipline scores have no cap, so each is a
 * plain number, with no bar and no maximum.
 * Equoria-wco76: titled Training Scores, because the full Discipline Scores
 * (stats and tack added) are Progression's.
 */

import React from 'react';
import type { Horse } from './HorseDetailPageTypes';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import '@/styles/horsePage.css';
import '@/styles/horseBody.css';

const DisciplinesTab: React.FC<{ horse: Horse }> = ({ horse }) => {
  const disciplines = Object.entries(horse.disciplineScores);

  if (disciplines.length === 0) {
    return (
      <div className="horse-body">
        <p className="horse-page-quiet">This horse has not trained in any disciplines yet.</p>
      </div>
    );
  }

  return (
    <div className="horse-body">
      <h3 className="horse-page-title">Training Scores</h3>
      <dl className="horse-page-ledger horse-page-ledger--paired">
        {disciplines.map(([discipline, score]) => (
          <div key={discipline} className="horse-page-ledger__row">
            <dt className="horse-page-ledger__label">{competitionDisciplineLabel(discipline)}</dt>
            <dd className="horse-page-ledger__value horse-body-score">
              <span className="horse-body-score__number">{score}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

export default DisciplinesTab;
