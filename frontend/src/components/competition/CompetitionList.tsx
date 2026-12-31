/**
 * CompetitionList Component
 *
 * Displays a responsive grid of competition cards:
 * - 1 column on mobile
 * - 2 columns on tablet
 * - 3 columns on desktop
 * - Loading skeleton state
 * - Empty state handling
 * - Competition count display
 *
 * Story 5-1: Competition Entry System - Task 3
 */

import { Filter, Trophy } from 'lucide-react';
import EmptyStatePrimitive from '@/components/ui/EmptyState';
import CompetitionCard, { type Competition } from './CompetitionCard';

/**
 * CompetitionList component props
 */
export interface CompetitionListProps {
  competitions: Competition[];
  onCompetitionClick: (_competitionId: number) => void;
  isLoading?: boolean;
  className?: string;
  title?: string;
  /** Optional server-reported total across all pages (falls back to competitions.length). */
  totalCount?: number;
  /** An empty list is the chosen filters' doing: there are shows under other choices. */
  filteredOut?: boolean;
}

/**
 * Loading skeleton grid component
 */
const LoadingSkeletons = () => (
  <>
    {Array.from({ length: 6 }).map((_, index) => (
      <div
        key={`skeleton-${index}`}
        className="glass-panel rounded-lg p-4 animate-pulse"
        data-testid="competition-card-skeleton"
      >
        <div className="h-6 bg-[rgba(37,99,235,0.2)] rounded w-3/4 mb-2" />
        <div className="h-4 bg-[rgba(37,99,235,0.2)] rounded w-1/2 mb-4" />
        <div className="space-y-2">
          <div className="h-4 bg-[rgba(37,99,235,0.2)] rounded w-2/3" />
          <div className="h-4 bg-[rgba(37,99,235,0.2)] rounded w-1/2" />
          <div className="h-4 bg-[rgba(37,99,235,0.2)] rounded w-3/5" />
        </div>
      </div>
    ))}
  </>
);

/**
 * Empty state component
 */
const EmptyState = () => (
  <div className="py-12 text-center" data-testid="empty-state">
    <Trophy className="mx-auto h-12 w-12 text-slate-400 mb-4" aria-hidden="true" />
    <h3 className="text-lg font-medium text-[rgb(220,235,255)] mb-2">No competitions found</h3>
    <p className="text-sm text-slate-400">Check back later for upcoming competitions to enter.</p>
  </div>
);

/** Shows exist, but none under the chosen filters (Equoria-repq7). */
const FilteredEmptyState = () => (
  <div data-testid="empty-state">
    <div data-testid="filtered-empty-state">
      <EmptyStatePrimitive
        variant="filtered"
        icon={<Filter className="h-8 w-8" aria-hidden="true" />}
        title="No competitions match your filters"
        description="Try adjusting your filters to see more results."
      />
    </div>
  </div>
);

/**
 * CompetitionList component
 *
 * Displays a grid of competition cards with loading and empty states.
 */
const CompetitionList = ({
  competitions,
  onCompetitionClick,
  isLoading = false,
  className = '',
  title,
  totalCount,
  filteredOut = false,
}: CompetitionListProps) => {
  const competitionCount = competitions.length;
  const displayedCount = totalCount ?? competitionCount;
  const displayTitle = title || 'Competitions';

  return (
    <div
      className={`glass-panel rounded-lg ${className}`}
      data-testid="competition-list"
      role="region"
      aria-label="Competition listings"
    >
      <div className="p-6">
        {/* Header */}
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[rgb(220,235,255)]">{displayTitle}</h2>
          {!isLoading && (
            <p className="text-sm text-slate-400">
              {displayedCount} {displayedCount === 1 ? 'competition' : 'competitions'} available
            </p>
          )}
          {isLoading && <p className="text-sm text-slate-400">Loading competitions...</p>}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            data-testid="competition-grid"
            role="status"
            aria-busy="true"
            aria-label="Loading competitions"
          >
            <LoadingSkeletons />
          </div>
        )}

        {/* Empty State */}
        {!isLoading &&
          competitionCount === 0 &&
          (filteredOut ? <FilteredEmptyState /> : <EmptyState />)}

        {/* Competition Grid */}
        {!isLoading && competitionCount > 0 && (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            data-testid="competition-grid"
          >
            {competitions.map((competition) => (
              <CompetitionCard
                key={competition.id}
                competition={competition}
                onClick={onCompetitionClick}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompetitionList;
