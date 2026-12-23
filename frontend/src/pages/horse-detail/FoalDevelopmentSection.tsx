import { AlertCircle } from 'lucide-react';
import type { useFoalDevelopment } from '@/hooks/api/useBreeding';
import { formatDate } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/horsePage.css';
import '@/styles/horseCare.css';

const badgeLabels = [
  ['bond-25', 'Bond 25'],
  ['bond-50', 'Bond 50'],
  ['bond-75', 'Bond 75'],
  ['bond-100', 'Bond 100'],
  ['first-trait', 'First Trait'],
] as const;

export default function FoalDevelopmentSection({
  development,
}: {
  development: ReturnType<typeof useFoalDevelopment>;
}) {
  const activities = development.data?.activityHistory ?? [];
  const earnedIds = new Set(development.data?.completedMilestones.map(({ id }) => id));
  const badges = badgeLabels.filter(([id]) => earnedIds.has(id));

  return (
    <section className="horse-page-section" aria-labelledby="foal-development-heading">
      <h3 id="foal-development-heading" className="horse-page-title">
        Foal Development
      </h3>
      {development.isPending ? (
        <p className="horse-page-loading" role="status" aria-label="Loading foal development">
          Loading foal development…
        </p>
      ) : development.isError ? (
        <div className="horse-page-notice horse-page-notice--danger" role="alert">
          <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <h4 className="horse-page-notice__title">Could not load foal development</h4>
            <p className="horse-page-text">{userMessageFor(development.error).message}</p>
            <div className="horse-page-actions">
              <button
                type="button"
                className="horse-page-button horse-page-button--quiet"
                onClick={() => development.refetch()}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      ) : activities.length === 0 && badges.length === 0 ? (
        <div data-testid="empty-state-first-use">
          <h4 className="horse-page-subtitle">No groom activities recorded yet</h4>
          <p className="horse-page-quiet">No badges earned yet</p>
        </div>
      ) : (
        <div className="horse-page-columns">
          <div>
            <h4 className="horse-page-subtitle">Groom Activity History</h4>
            {activities.length > 0 ? (
              <ul className="horse-page-ledger horse-foal__history">
                {activities.map(({ id, description, timestamp }) => (
                  <li key={id} className="horse-page-ledger__row">
                    <span>{description}</span>
                    <time dateTime={timestamp} className="horse-page-ledger__label">
                      {formatDate(timestamp)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="horse-page-quiet">No groom activities recorded yet</p>
            )}
          </div>
          <div>
            <h4 className="horse-page-subtitle">Earned Badges</h4>
            {badges.length > 0 ? (
              <ul className="horse-foal__badges">
                {badges.map(([id, label]) => (
                  <li key={id} className="horse-foal__badge">
                    {label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="horse-page-quiet">No badges earned yet</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
