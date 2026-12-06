import { EmptyState } from '@/components/ui/EmptyState';
import { GameBadge } from '@/components/ui/game/GameBadge';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { useFoalDevelopment } from '@/hooks/api/useBreeding';
import { formatDate } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';

const badgeLabels = [
  ['bond-25', 'Bond 25'],
  ['bond-50', 'Bond 50'],
  ['bond-75', 'Bond 75'],
  ['bond-100', 'Bond 100'],
  ['first-trait', 'First Trait'],
] as const;

export default function FoalDevelopmentSection({ horseId }: { horseId: number }) {
  const development = useFoalDevelopment(horseId);
  const activities = development.data?.activityHistory ?? [];
  const earnedIds = new Set(development.data?.completedMilestones.map(({ id }) => id));
  const badges = badgeLabels.filter(([id]) => earnedIds.has(id));

  return (
    <section aria-labelledby="foal-development-heading">
      <h3 id="foal-development-heading" className="type-section-heading mb-3">
        Foal Development
      </h3>
      {development.isPending ? (
        <SectionLoading label="Loading foal development" minHeight={64} />
      ) : development.isError ? (
        <ErrorState
          title="Could not load foal development"
          message={userMessageFor(development.error).message}
          retry={{ label: 'Try Again', onClick: development.refetch }}
          focusOnMount={false}
        />
      ) : activities.length === 0 && badges.length === 0 ? (
        <EmptyState
          variant="first-use"
          title="No groom activities recorded yet"
          description="No badges earned yet"
        />
      ) : (
        <div className="space-y-4">
          <div>
            <h4 className="type-card-title mb-2">Groom Activity History</h4>
            {activities.length > 0 ? (
              <ul className="divide-y divide-[var(--border-muted)]">
                {activities.map(({ id, description, timestamp }) => (
                  <li key={id} className="flex flex-wrap justify-between gap-x-4 py-2">
                    <span className="fantasy-body">{description}</span>
                    <time dateTime={timestamp} className="fantasy-caption text-[var(--text-muted)]">
                      {formatDate(timestamp)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fantasy-caption text-[var(--text-muted)]">
                No groom activities recorded yet
              </p>
            )}
          </div>
          <div>
            <h4 className="type-card-title mb-2">Earned Badges</h4>
            {badges.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {badges.map(([id, label]) => (
                  <li key={id}>
                    <GameBadge>{label}</GameBadge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fantasy-caption text-[var(--text-muted)]">No badges earned yet</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
