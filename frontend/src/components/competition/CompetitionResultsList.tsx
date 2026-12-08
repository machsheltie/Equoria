/**
 * CompetitionResultsList Component
 *
 * Displays a list of completed competitions with user's participation and results.
 * Features:
 * - Filter controls (status, discipline)
 * - Sort options (recent, prize, placement)
 * - Competition cards with placement badges
 * - Loading skeleton and error states
 * - Responsive grid layout (1/2/3 columns)
 * - WCAG 2.1 AA accessibility compliant
 *
 * Story 5-2: Competition Results Display
 */

import { memo, useCallback, useMemo, useState } from 'react';
import { Trophy, Medal, Star, Calendar, Coins, Filter, X } from 'lucide-react';
import Currency from '@/components/ui/Currency';
import { Surface } from '@/components/ui/Surface';
import { DISCIPLINES, competitionDisciplineLabel } from '@/lib/utils/training-utils';
import { Select } from '@/components/ui/form';
import { Skeleton, ErrorState } from '@/components/ui/state';
import EmptyState from '@/components/ui/EmptyState';
import { sumHorsePoints, type CompetitionResultUserRow } from '@/lib/api/competitionResults';

/** User result for a single horse in a competition (the canonical API row). */
export type UserResult = CompetitionResultUserRow;

/**
 * Competition result summary data structure
 */
export interface CompetitionResultSummary {
  competitionId: number;
  competitionName: string;
  discipline: string;
  date: string;
  totalParticipants: number;
  prizePool: number;
  userResults: UserResult[];
}

/**
 * Status filter type
 */
export type StatusFilter = 'all' | 'wins' | 'top3' | 'participated';

/**
 * Filter options for competition results
 */
export interface CompetitionResultsFilters {
  status?: StatusFilter;
  discipline?: string;
}

/**
 * Sort options for competition results
 */
export type SortOption = 'recent' | 'prize' | 'placement';

/**
 * CompetitionResultsList component props
 */
export interface CompetitionResultsListProps {
  userId?: string; // Optional; ignored (parent hook scopes server-side; Equoria-oey96.5).
  results?: CompetitionResultSummary[];
  filters?: CompetitionResultsFilters;
  sortBy?: SortOption;
  onResultClick: (_competitionId: number) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
}

// Equoria-2dnd2: date formatting + the f19cz invalid-date guard consolidated
// into the shared util; dateSortKey gives NaN-safe date sorting below.
import { formatDate, dateSortKey } from '@/lib/formatDate';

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
const PlacementBadge = memo(({ rank }: { rank: number }) => {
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

/**
 * Loading skeletons — canonical Skeleton primitives (D-15 / §15).
 * Wrappers preserve the test-pinned `result-card-skeleton` testid.
 */
const LoadingSkeletons = memo(() => (
  <>
    {Array.from({ length: 6 }).map((_, index) => (
      <div
        key={`skeleton-${index}`}
        className="glass-panel rounded-lg p-4"
        data-testid="result-card-skeleton"
      >
        <Skeleton.Rect className="h-6 w-3/4 mb-2" />
        <Skeleton.Rect className="h-4 w-1/2 mb-4" />
        <div className="space-y-2">
          <Skeleton.Rect className="h-4 w-2/3" />
          <Skeleton.Rect className="h-4 w-1/2" />
          <Skeleton.Rect className="h-4 w-3/5" />
        </div>
      </div>
    ))}
  </>
));

LoadingSkeletons.displayName = 'LoadingSkeletons';

/**
 * Empty state — canonical EmptyState (D-17 / §15); wrapper preserves the
 * test-pinned `empty-state` testid.
 */
const ResultsEmptyState = memo(() => (
  <div data-testid="empty-state">
    <EmptyState
      variant="no-results"
      icon={<Trophy className="h-8 w-8" aria-hidden="true" />}
      title="No competition results found"
      description="Enter competitions to see your results here."
    />
  </div>
));

ResultsEmptyState.displayName = 'ResultsEmptyState';

/**
 * Error state — canonical ErrorState (D-16 / §15); wrapper preserves the
 * test-pinned `error-state` testid and the retry behavior.
 */
const ResultsErrorState = memo(
  ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
    <div data-testid="error-state">
      <ErrorState
        title="Unable to load results"
        message={message}
        retry={onRetry ? { label: 'Retry', onClick: onRetry } : undefined}
      />
    </div>
  )
);

ResultsErrorState.displayName = 'ResultsErrorState';

/**
 * Competition result card component
 */
const ResultCard = memo(
  ({
    result,
    onClick,
  }: {
    result: CompetitionResultSummary;
    onClick: (_competitionId: number) => void;
  }) => {
    const handleClick = useCallback(() => {
      onClick(result.competitionId);
    }, [onClick, result.competitionId]);

    // The discipline as its authored name, never the stored value (Equoria-q4pb8)
    const disciplineName = competitionDisciplineLabel(result.discipline);

    // Total prize won and recorded Horse Points (null = unknown, shown as a dash)
    const totalPrize = result.userResults.reduce((sum, r) => sum + r.prizeWon, 0);
    const totalHorsePoints = sumHorsePoints(result.userResults);

    /* o5hub.44 ratchet (3): real <button> semantics via Surface(interactive),
     * mirroring the landed CompetitionCard conversion. Native button gives
     * Enter/Space activation for free (manual onKeyDown removed); the
     * glass-panel-interactive treatment owns the token focus-visible ring +
     * hover lift. The test-pinned `result-card` testid + aria-label preserved. */
    return (
      <Surface
        variant="interactive"
        as="button"
        type="button"
        className="block w-full text-left rounded-lg p-4"
        data-testid="result-card"
        onClick={handleClick}
        aria-label={`View details for ${result.competitionName}`}
      >
        {/* Header */}
        <div className="mb-3">
          <h3 className="text-lg font-semibold text-role-primary truncate">
            {result.competitionName}
          </h3>
          <p className="text-sm text-role-secondary">{disciplineName}</p>
        </div>

        {/* Date */}
        <div className="flex items-center mb-2 text-sm">
          <Calendar className="h-4 w-4 text-role-secondary mr-2" aria-hidden="true" />
          <span className="text-role-primary">{formatDate(result.date)}</span>
        </div>

        {/* Horse Results */}
        <div className="space-y-2 mb-3">
          {result.userResults.map((userResult) => (
            <div
              key={userResult.horseId}
              className="flex items-center justify-between bg-[var(--role-neutral-bg)] rounded p-2"
            >
              <span className="text-sm font-medium text-role-primary truncate">
                {userResult.horseName}
              </span>
              {userResult.rank === null ? (
                <span
                  className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-[var(--alpha-bg-midnight-50)] text-[var(--text-muted)]"
                  data-testid="withdrawn-badge"
                >
                  Withdrawn
                </span>
              ) : (
                <PlacementBadge rank={userResult.rank} />
              )}
            </div>
          ))}
        </div>

        {/* Summary Row */}
        <div className="flex items-center justify-between border-t border-[var(--glass-border)] pt-3 text-sm">
          <div className="flex items-center">
            <Coins className="h-4 w-4 text-[var(--role-success-text)] mr-1" aria-hidden="true" />
            <span className="text-role-primary">
              <Currency amount={totalPrize} showIcon={false} />
            </span>
          </div>
          <div className="flex items-center" data-testid="horse-points-total">
            <Star className="h-4 w-4 text-[var(--role-accent-text)] mr-1" aria-hidden="true" />
            <span className="text-role-primary">{totalHorsePoints ?? '—'} Horse Points</span>
          </div>
        </div>
      </Surface>
    );
  }
);

ResultCard.displayName = 'ResultCard';

/**
 * Filter controls component
 */
const FilterControls = memo(
  ({
    statusFilter,
    disciplineFilter,
    sortBy,
    onStatusChange,
    onDisciplineChange,
    onSortChange,
    onClearFilters,
    hasActiveFilters,
  }: {
    statusFilter: string;
    disciplineFilter: string;
    sortBy: SortOption;
    onStatusChange: (_value: StatusFilter) => void;
    onDisciplineChange: (_value: string) => void;
    onSortChange: (_value: SortOption) => void;
    onClearFilters: () => void;
    hasActiveFilters: boolean;
  }) => {
    // Group disciplines by category
    const disciplinesByCategory = useMemo(() => {
      const grouped: Record<string, typeof DISCIPLINES> = {};
      DISCIPLINES.forEach((discipline) => {
        if (!grouped[discipline.category]) {
          grouped[discipline.category] = [];
        }
        grouped[discipline.category].push(discipline);
      });
      return grouped;
    }, []);

    return (
      <div className="glass-panel rounded-lg p-4 mb-4 sticky top-0 z-[var(--z-raised)]">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Status Filter */}
          <div>
            <label
              htmlFor="status-filter"
              className="block text-sm font-medium text-role-primary mb-1"
            >
              <Filter className="inline h-4 w-4 mr-1" aria-hidden="true" />
              Filter by Status
            </label>
            <Select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => onStatusChange(e.target.value as StatusFilter)}
              data-testid="filter-status"
              aria-label="Filter by status"
            >
              <option value="all">All Results</option>
              <option value="wins">Wins (1st Place)</option>
              <option value="top3">Top 3</option>
              <option value="participated">All Participated</option>
            </Select>
          </div>

          {/* Discipline Filter */}
          <div>
            <label
              htmlFor="discipline-filter"
              className="block text-sm font-medium text-role-primary mb-1"
            >
              <Trophy className="inline h-4 w-4 mr-1" aria-hidden="true" />
              Filter by Discipline
            </label>
            <Select
              id="discipline-filter"
              value={disciplineFilter}
              onChange={(e) => onDisciplineChange(e.target.value)}
              data-testid="filter-discipline"
              aria-label="Filter by discipline"
            >
              <option value="all">All Disciplines</option>
              {Object.entries(disciplinesByCategory).map(([category, disciplines]) => (
                <optgroup key={category} label={category}>
                  {disciplines.map((discipline) => (
                    <option key={discipline.id} value={discipline.id}>
                      {discipline.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>

          {/* Sort Dropdown */}
          <div>
            <label
              htmlFor="sort-dropdown"
              className="block text-sm font-medium text-role-primary mb-1"
            >
              <Star className="inline h-4 w-4 mr-1" aria-hidden="true" />
              Sort Results
            </label>
            <Select
              id="sort-dropdown"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              data-testid="sort-dropdown"
              aria-label="Sort results"
            >
              <option value="recent">Recent First</option>
              <option value="prize">Highest Prize</option>
              <option value="placement">Best Placement</option>
            </Select>
          </div>

          {/* Clear Filters */}
          <div className="flex items-end">
            <button
              onClick={onClearFilters}
              disabled={!hasActiveFilters}
              className={`w-full px-4 py-2 rounded-lg font-medium transition-colors ${
                hasActiveFilters
                  ? 'bg-[var(--role-danger-bg)] text-[var(--role-danger-text)] hover:bg-[rgba(239,68,68,0.25)] focus:outline-none focus:ring-2 focus:ring-[var(--role-danger-text)] focus:ring-offset-2'
                  : 'bg-[var(--role-neutral-bg)] text-role-secondary cursor-not-allowed'
              }`}
              data-testid="clear-filters"
              aria-label="Clear all filters"
            >
              <X className="inline h-4 w-4 mr-1" aria-hidden="true" />
              Clear Filters
            </button>
          </div>
        </div>
      </div>
    );
  }
);

FilterControls.displayName = 'FilterControls';

/**
 * CompetitionResultsList component
 *
 * Displays a filterable, sortable list of competition results.
 */
const CompetitionResultsList = ({
  // Equoria-oey96.5: userId intentionally not destructured (was `_userId` discard).
  results = [],
  filters: initialFilters,
  sortBy: initialSortBy = 'recent',
  onResultClick,
  isLoading = false,
  error = null,
  onRetry,
  className = '',
}: CompetitionResultsListProps) => {
  // Local state for filters and sorting
  const [statusFilter, setStatusFilter] = useState(initialFilters?.status || 'all');
  const [disciplineFilter, setDisciplineFilter] = useState(initialFilters?.discipline || 'all');
  const [sortBy, setSortBy] = useState<SortOption>(initialSortBy);

  // Check if any filters are active
  const hasActiveFilters = useMemo(
    () => statusFilter !== 'all' || disciplineFilter !== 'all',
    [statusFilter, disciplineFilter]
  );

  // Clear all filters handler
  const handleClearFilters = useCallback(() => {
    setStatusFilter('all');
    setDisciplineFilter('all');
  }, []);

  // Filter results based on current filters
  const filteredResults = useMemo(() => {
    let filtered = [...results];

    // Apply status filter
    if (statusFilter === 'wins') {
      filtered = filtered.filter((r) => r.userResults.some((ur) => ur.rank === 1));
    } else if (statusFilter === 'top3') {
      filtered = filtered.filter((r) =>
        r.userResults.some((ur) => ur.rank !== null && ur.rank <= 3)
      );
    }
    // 'participated' and 'all' show everything

    // Apply discipline filter
    if (disciplineFilter !== 'all') {
      filtered = filtered.filter((r) => r.discipline === disciplineFilter);
    }

    return filtered;
  }, [results, statusFilter, disciplineFilter]);

  // Sort results based on current sort option
  const sortedResults = useMemo(() => {
    const sorted = [...filteredResults];

    switch (sortBy) {
      case 'recent':
        // Equoria-2dnd2: NaN-safe sort — new Date(invalid).getTime() is NaN and
        // every NaN comparison is false, which corrupts Array.sort order.
        return sorted.sort((a, b) => dateSortKey(b.date) - dateSortKey(a.date));
      case 'prize':
        return sorted.sort((a, b) => {
          const aPrize = a.userResults.reduce((sum, r) => sum + r.prizeWon, 0);
          const bPrize = b.userResults.reduce((sum, r) => sum + r.prizeWon, 0);
          return bPrize - aPrize;
        });
      case 'placement':
        return sorted.sort((a, b) => {
          const aBestRank = Math.min(...a.userResults.map((r) => r.rank ?? Infinity));
          const bBestRank = Math.min(...b.userResults.map((r) => r.rank ?? Infinity));
          // Infinity - Infinity is NaN, which corrupts Array.sort; compare instead.
          return aBestRank === bBestRank ? 0 : aBestRank < bBestRank ? -1 : 1;
        });
      default:
        return sorted;
    }
  }, [filteredResults, sortBy]);

  // Render loading state
  if (isLoading) {
    return (
      <div
        className={`bg-[rgba(15,35,70,0.4)] rounded-lg ${className}`}
        data-testid="competition-results-list"
        role="region"
        aria-label="Competition results"
      >
        <FilterControls
          statusFilter={statusFilter}
          disciplineFilter={disciplineFilter}
          sortBy={sortBy}
          onStatusChange={setStatusFilter}
          onDisciplineChange={setDisciplineFilter}
          onSortChange={setSortBy}
          onClearFilters={handleClearFilters}
          hasActiveFilters={hasActiveFilters}
        />
        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4"
          data-testid="results-grid"
        >
          <LoadingSkeletons />
        </div>
      </div>
    );
  }

  // Render error state
  if (error) {
    return (
      <div
        className={`bg-[rgba(15,35,70,0.4)] rounded-lg ${className}`}
        data-testid="competition-results-list"
        role="region"
        aria-label="Competition results"
      >
        <ResultsErrorState message={error} onRetry={onRetry} />
      </div>
    );
  }

  // Render empty state
  if (sortedResults.length === 0) {
    return (
      <div
        className={`bg-[rgba(15,35,70,0.4)] rounded-lg ${className}`}
        data-testid="competition-results-list"
        role="region"
        aria-label="Competition results"
      >
        <FilterControls
          statusFilter={statusFilter}
          disciplineFilter={disciplineFilter}
          sortBy={sortBy}
          onStatusChange={setStatusFilter}
          onDisciplineChange={setDisciplineFilter}
          onSortChange={setSortBy}
          onClearFilters={handleClearFilters}
          hasActiveFilters={hasActiveFilters}
        />
        <ResultsEmptyState />
      </div>
    );
  }

  // Render results list
  return (
    <div
      className={`bg-[rgba(15,35,70,0.4)] rounded-lg ${className}`}
      data-testid="competition-results-list"
      role="region"
      aria-label="Competition results"
    >
      <FilterControls
        statusFilter={statusFilter}
        disciplineFilter={disciplineFilter}
        sortBy={sortBy}
        onStatusChange={setStatusFilter}
        onDisciplineChange={setDisciplineFilter}
        onSortChange={setSortBy}
        onClearFilters={handleClearFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {/* Results Count */}
      <div className="px-4 pb-2">
        <p className="text-sm text-role-secondary">
          {sortedResults.length} {sortedResults.length === 1 ? 'result' : 'results'} found
        </p>
      </div>

      {/* Results Grid */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4 pt-0"
        data-testid="results-grid"
      >
        {sortedResults.map((result) => (
          <ResultCard key={result.competitionId} result={result} onClick={onResultClick} />
        ))}
      </div>
    </div>
  );
};

export default memo(CompetitionResultsList);
