/**
 * Stable Rounds (Equoria-7ho8q.5): one slate hung from a post in the yard, with
 * three lines that each open the Horse Roster on just those horses.
 *
 * Lines are rows of one list, so another can be added. An unknown count is a
 * dash, never 0; a count of 0 is not a link, because it would open on nothing.
 */
import React from 'react';
import { Link } from 'react-router';
import { rosterViewNames, rosterViews } from '@/hooks/useRosterArrival';
import type { YardState } from '@/hooks/useStableYard';

export interface StableRoundsProps extends Pick<
  YardState,
  'counts' | 'hasNoHorses' | 'failure' | 'countsFailed'
> {
  onRetry: () => void;
}

function RoundsLine({ label, count, to }: { label: string; count: number | null; to: string }) {
  const words = (
    <>
      <span className="yard-rounds__label">{label}</span>{' '}
      <span className="yard-rounds__count">
        {count === null ? '—' : count.toLocaleString('en-US')}
      </span>
    </>
  );
  if (count === 0) return <span className="yard-rounds__line">{words}</span>;
  return (
    <Link
      to={to}
      className="yard-rounds__line yard-rounds__line--link"
      aria-label={`${label}, ${count === null ? 'not known yet' : count.toLocaleString('en-US')}`}
    >
      {words}
      <span className="yard-rounds__chevron" aria-hidden="true" />
    </Link>
  );
}

export function StableRounds({
  counts,
  hasNoHorses,
  failure,
  countsFailed,
  onRetry,
}: StableRoundsProps) {
  const slateRef = React.useRef<HTMLElement>(null);

  const handleRetry = () => {
    // Try Again goes away while loading; keep the player's place in the page.
    slateRef.current?.focus({ preventScroll: true });
    onRetry();
  };

  return (
    <>
      <span className="yard-post yard-place--post" aria-hidden="true" />
      <section
        ref={slateRef}
        className={
          hasNoHorses
            ? 'yard-rounds yard-rounds--no-horses yard-place--slate'
            : 'yard-rounds yard-place--slate'
        }
        aria-labelledby="yard-rounds-title"
        tabIndex={-1}
      >
        <h2 className="yard-rounds__title" id="yard-rounds-title">
          Stable Rounds
        </h2>
        {failure ? (
          <p className="yard-rounds__message" role="alert">
            {failure}
          </p>
        ) : (
          <ul className="yard-rounds__lines">
            {rosterViews.map((view) => (
              <li key={view} className="yard-rounds__row">
                <RoundsLine
                  label={rosterViewNames[view]}
                  count={counts[view]}
                  to={`/stable?show=${view}`}
                />
              </li>
            ))}
          </ul>
        )}
        {countsFailed && !failure && (
          <p className="horse-page-spoken" role="alert">
            Some of your Stable Rounds did not load.
          </p>
        )}
        {(countsFailed || failure) && (
          <button
            type="button"
            className="yard-rounds__retry horse-page-link horse-page-link--standalone"
            onClick={handleRetry}
          >
            Try Again
          </button>
        )}
        {hasNoHorses && (
          <div className="yard-rounds__note">
            <p className="yard-rounds__message">Your stalls are ready</p>
            <Link
              to="/marketplace/horse-trader"
              className="horse-page-link horse-page-link--standalone"
            >
              Horse Trader
            </Link>
            <Link to="/marketplace/horses" className="horse-page-link horse-page-link--standalone">
              Marketplace
            </Link>
          </div>
        )}
      </section>
    </>
  );
}
