/**
 * Placement badge for a competition result row. A withdrawn horse has a null
 * rank and shows a "Withdrawn" badge instead of a placement.
 */
import { memo } from 'react';
import { Trophy, Medal, Star } from 'lucide-react';

/**
 * Get placement badge styling based on rank
 */
const getPlacementBadgeClasses = (rank: number): string => {
  // o5hub.44: podium colors migrated to first-class --tier-* tokens.
  switch (rank) {
    case 1:
      return 'bg-[var(--tier-gold)] text-[var(--bg-deep-space)]'; // Gold
    case 2:
      return 'bg-[var(--tier-silver-bg)] text-[var(--tier-silver)]'; // Silver
    case 3:
      return 'bg-[var(--tier-bronze)] text-[var(--bg-deep-space)]'; // Bronze
    default:
      return 'bg-[var(--alpha-bg-midnight-50)] text-[var(--text-muted)]'; // Other
  }
};

/**
 * Get placement icon based on rank
 */
const PlacementIcon = memo(({ rank }: { rank: number }) => {
  if (rank === 1) return <Trophy className="h-3 w-3" aria-hidden="true" />;
  if (rank <= 3) return <Medal className="h-3 w-3" aria-hidden="true" />;
  return <Star className="h-3 w-3" aria-hidden="true" />;
});

PlacementIcon.displayName = 'PlacementIcon';

/**
 * Placement badge component
 */
const PlacementBadge = memo(({ rank }: { rank: number | null }) => {
  if (rank === null) {
    return (
      <span
        className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-[var(--alpha-bg-midnight-50)] text-[var(--text-muted)]"
        data-testid="withdrawn-badge"
      >
        Withdrawn
      </span>
    );
  }
  const badgeClasses = getPlacementBadgeClasses(rank);
  const suffix = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ${badgeClasses}`}
      data-testid={`placement-badge-${rank}`}
    >
      <PlacementIcon rank={rank} />
      {rank}
      {suffix}
    </span>
  );
});

PlacementBadge.displayName = 'PlacementBadge';

export default PlacementBadge;
