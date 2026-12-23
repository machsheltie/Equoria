/**
 * DisciplineScoresSection — every discipline on its own line with the horse's
 * score and level (Equoria-a0fim; owner request 2026-10-28).
 *
 * The score and level come from the server, computed with the nightly show
 * scorer's own flat score: the discipline's three stats weighted 50/30/20,
 * plus the horse's training in that discipline, plus its saddle and bridle.
 * Health, temperament, rider and luck are show-day modifiers and are not in
 * it. The page shows the numbers only — no ranking, no advice (owner ruling
 * 2026-10-07). The horse page's shared ledger rows (Equoria-mz0at.9).
 */

import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useHorseDisciplineScores } from '@/hooks/api/useHorses';
import { userMessageFor } from '@/lib/http/userMessage';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import '@/styles/horsePage.css';
import '@/styles/horseProgression.css';

const DisciplineScoresSection: React.FC<{ horseId: number }> = ({ horseId }) => {
  const scores = useHorseDisciplineScores(horseId);

  return (
    <section
      className="horse-page-section"
      aria-labelledby="discipline-scores-heading"
      data-testid="discipline-scores"
    >
      <h3 id="discipline-scores-heading" className="horse-page-title">
        Discipline Scores
      </h3>
      <p className="horse-page-quiet discipline-scores__note">
        Each score counts the horse’s stats, training, saddle and bridle.
      </p>
      {scores.isPending && (
        <div className="horse-page-loading" role="status" aria-live="polite">
          Loading discipline scores
        </div>
      )}
      {scores.isError && (
        <div
          className="horse-page-notice horse-page-notice--danger"
          data-testid="discipline-scores-error"
          role="alert"
        >
          <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <p className="horse-page-text">{userMessageFor(scores.error).message}</p>
            <div className="horse-page-actions">
              <button
                type="button"
                className="horse-page-button horse-page-button--quiet"
                onClick={() => scores.refetch()}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      )}
      {scores.isSuccess && (
        <dl className="horse-page-ledger horse-page-ledger--paired">
          {scores.data.map(({ discipline, score, level }) => (
            <div key={discipline} className="horse-page-ledger__row">
              <dt className="horse-page-ledger__label">{competitionDisciplineLabel(discipline)}</dt>
              <dd
                className="horse-page-ledger__value discipline-scores__value"
                data-testid={`discipline-score-${discipline}`}
              >
                <span>{score}</span>
                <span className="discipline-scores__level">Level {level}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

export default DisciplineScoresSection;
