/**
 * XpProgressBar — the horse's Points toward its next stat (Equoria-a0fim).
 *
 * Owner ruling 2026-10-28: Horse Points do NOT equal a level. They are a
 * bankable currency: every 1,000 earns one stat point the player allocates to
 * the stat of her choice (bible Vol 13, LOCKED). So the bar reads
 * "X / 1000 Points" toward the next stat, says plainly how many stats are
 * ready when banked points have earned some, and links to Allocate Stats.
 * Owner ruling q223 (2026-10-28): Allocate Stats is its own page
 * (/horses/:id/allocate-stats, AllocateStatsPage); the old contract opened a
 * picker in place here.
 * Old contract (Story 3-4): a "Level N" header, a level-up tooltip and reward
 * toasts at 25/50/75/100% — all gone with the level framing.
 *
 * The threshold comes from the server (`pointsPerStatPoint`); the bar holds no
 * number of its own (Equoria-576c0 B13).
 *
 * Equoria-mz0at.9: the horse page's shared authored look. The fence-jump bar
 * is the shared one and keeps its own.
 */

import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router';
import { userMessageFor } from '@/lib/http/userMessage';
import { useHorseXP } from '@/hooks/api/useHorseXP';
import FenceJumpBar from '@/components/ui/FenceJumpBar';
import '@/styles/horsePage.css';
import '@/styles/horseProgression.css';

interface XpProgressBarProps {
  horseId: number;
}

/** "1 stat is ready to allocate." / "3 stats are ready to allocate." */
export function statsReadyLine(ready: number): string {
  return ready === 1 ? '1 stat is ready to allocate.' : `${ready} stats are ready to allocate.`;
}

const XpProgressBar = ({ horseId }: XpProgressBarProps) => {
  const { data: xpData, isPending, error, isError, refetch } = useHorseXP(horseId);

  if (isPending) {
    return (
      <div className="horse-page-section horse-page-loading" role="status" aria-live="polite">
        Loading Points
      </div>
    );
  }

  if (isError || !xpData) {
    return (
      <section className="horse-page-section" aria-labelledby="horse-points-heading">
        <h3 id="horse-points-heading" className="horse-page-title">
          Points
        </h3>
        <div
          className="horse-page-notice horse-page-notice--danger"
          data-testid="horse-points-error"
          role="alert"
        >
          <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <p className="horse-page-text">{userMessageFor(error).message}</p>
            <div className="horse-page-actions">
              <button
                type="button"
                className="horse-page-button horse-page-button--quiet"
                onClick={() => refetch()}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const perStat = xpData.pointsPerStatPoint;
  const towardNext = perStat - xpData.xpToNextStatPoint;
  const percent = perStat > 0 ? Math.round((towardNext / perStat) * 100) : 0;
  const ready = xpData.availableStatPoints;

  return (
    <section className="horse-page-section horse-points" aria-labelledby="horse-points-heading">
      <h3 id="horse-points-heading" className="horse-page-title">
        Points
      </h3>
      <FenceJumpBar
        value={percent}
        label={`${towardNext} of ${perStat} Points toward the next stat`}
      />
      <p className="horse-page-text horse-points__count" data-testid="horse-points-count">
        {towardNext} / {perStat} Points
      </p>
      {ready > 0 && (
        <>
          <p className="horse-page-text" data-testid="stats-ready">
            {statsReadyLine(ready)}
          </p>
          <Link
            to={`/horses/${horseId}/allocate-stats`}
            className="horse-page-link horse-page-link--standalone"
          >
            Allocate Stats
          </Link>
        </>
      )}
    </section>
  );
};

export default XpProgressBar;
