/**
 * GaitsTab Component
 *
 * Displays a horse's 4 standard gait scores (walk, trot, canter, gallop)
 * plus, for gaited breeds, the named gaiting array.
 *
 * Equoria-aa6b — uses real /api/v1/horses/:id/gaits via the useHorseGaits
 * React Query hook.
 * Equoria-mz0at.7 — ledger rows. Gait scores run from 0 to 100, so each row
 * keeps "/ 100" and a meter.
 */

import { userMessageFor } from '@/lib/http/userMessage';
import { AlertCircle } from 'lucide-react';
import { useHorseGaits, type HorseGaitsResponse } from '@/hooks/api/useGaits';
import { useHorseVisitData } from '@/pages/horse-detail/horseVisitContext';
import '@/styles/horsePage.css';
import '@/styles/horseBody.css';

export interface GaitsTabProps {
  horseId: number;
}

const scoreTone = (score: number) => {
  if (score >= 85) return 'good';
  if (score >= 70) return 'gold';
  if (score >= 50) return 'warning';
  return 'danger';
};

interface GaitRowProps {
  label: string;
  score: number;
  testId: string;
}

const GaitRow = ({ label, score, testId }: GaitRowProps) => (
  <li className="horse-page-ledger__row" data-testid={testId}>
    <span className="horse-page-ledger__label">{label}</span>
    <span className="horse-page-ledger__value horse-body-score" data-testid={`${testId}-score`}>
      <span className={`horse-body-score__number horse-page-tone--${scoreTone(score)}`}>
        {score}
      </span>
      <span className="horse-body-score__scale"> / 100</span>
    </span>
    <span
      className="horse-page-ledger__detail horse-page-meter horse-body-meter"
      aria-hidden="true"
    >
      <span
        className={`horse-page-meter__fill horse-body-meter__fill horse-body-gait--${scoreTone(score)}`}
        style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
      />
    </span>
  </li>
);

const GaitsTab = ({ horseId }: GaitsTabProps) => {
  // Visitor mode (q205): the gait scores come from the visit.
  const visit = useHorseVisitData();
  const own = useHorseGaits(visit ? '' : horseId);
  const data: HorseGaitsResponse | null | undefined = visit
    ? visit.gaitScores
      ? ({ gaitScores: visit.gaitScores } as HorseGaitsResponse)
      : null
    : own.data;
  const isLoading = !visit && own.isLoading;
  const error = visit ? null : own.error;
  const refetch = own.refetch;

  if (isLoading) {
    return (
      <div className="horse-body" data-testid="gaits-loading">
        <p className="horse-page-loading" role="status">
          Loading gait scores...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="horse-body horse-page-notice horse-page-notice--danger"
        data-testid="gaits-error"
      >
        <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
        <div className="horse-page-notice__body">
          <p className="horse-page-notice__title">Error loading gait scores</p>
          <p>{userMessageFor(error).message}</p>
          <div className="horse-page-actions">
            <button
              type="button"
              onClick={() => refetch()}
              className="horse-page-button horse-page-button--quiet"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Pre-31C.1 horses: API returns `data: null` (Equoria-0hqg policy)
  if (!data || !data.gaitScores) {
    return (
      <div className="horse-body" data-testid="gaits-no-data">
        <p className="horse-page-quiet">No gait scores available for this horse.</p>
      </div>
    );
  }

  const { walk, trot, canter, gallop, gaiting } = data.gaitScores;

  return (
    <div className="horse-body" data-testid="gaits-tab">
      <div className="horse-page-section">
        <h2 className="horse-page-title">Standard Gaits</h2>
        <ul className="horse-page-ledger horse-page-ledger--paired">
          <GaitRow label="Walk" score={walk} testId="gait-walk" />
          <GaitRow label="Trot" score={trot} testId="gait-trot" />
          <GaitRow label="Canter" score={canter} testId="gait-canter" />
          <GaitRow label="Gallop" score={gallop} testId="gait-gallop" />
        </ul>
      </div>

      {gaiting && gaiting.length > 0 && (
        <div className="horse-page-section" data-testid="gaits-gaited-section">
          <h2 className="horse-page-title">Breed-Specific Gaits</h2>
          <ul className="horse-page-ledger horse-page-ledger--paired">
            {gaiting.map((entry) => (
              <GaitRow
                key={entry.name}
                label={entry.name}
                score={entry.score}
                testId={`gaiting-${entry.name.toLowerCase().replace(/\s+/g, '-')}`}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default GaitsTab;
