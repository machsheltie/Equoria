/**
 * LeaderboardTable Component
 *
 * Displays a ranked list of leaderboard entries in a table layout with
 * pagination controls, loading skeletons, and empty state handling.
 *
 * Features:
 * - Column headers (Rank, Change, Name, Score, Stats)
 * - Renders LeaderboardEntry rows for each entry
 * - Pagination controls (Previous/Next, page indicator)
 * - Loading state with animated skeleton rows
 * - Empty state with descriptive message
 * - Entry click propagation to parent
 * - Full ARIA accessibility (table role, labeled buttons)
 *
 * Story 5-5: Leaderboards - Task 2
 */

import { ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import LeaderboardEntryComponent from './LeaderboardEntry';
import './ClubStandings.css';
import type { LeaderboardEntryData } from './LeaderboardEntry';
import type { LeaderboardCategory } from './LeaderboardCategorySelector';
import { Skeleton } from '@/components/ui/state';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import EmptyState from '@/components/ui/EmptyState';

/**
 * Props for the LeaderboardTable component.
 */
export interface LeaderboardTableProps {
  entries: LeaderboardEntryData[];
  category: LeaderboardCategory;
  isLoading?: boolean;
  currentPage: number;
  totalPages: number;
  onPageChange: (_page: number) => void;
  onEntryClick?: (_entry: LeaderboardEntryData) => void;
  /** Empty-state copy for a successful, genuinely empty board. */
  emptyTitle?: string;
  emptyDescription?: string;
  /** Small crests by owner id, once the crests are open (Equoria-rxkkf). */
  crests?: Record<string, StoredCrest | null>;
  crestCatalog?: CrestCatalogReady | null;
  className?: string;
}

/**
 * Number of skeleton rows displayed during loading.
 */
const skeletonRowCount = 10;

/**
 * Animated skeleton row placeholder shown during loading.
 * Built from the canonical Skeleton primitives (D-15 / §15); the row wrapper
 * preserves the test-pinned `skeleton-row` testid.
 */
const SkeletonRow = () => (
  <div className="flex items-center gap-4 px-4 py-3" data-testid="skeleton-row">
    <Skeleton.Circle size={40} />
    <Skeleton.Rect className="w-12 h-4" />
    <div className="flex-1 space-y-2">
      <Skeleton.Rect className="h-4 w-3/4" />
      <Skeleton.Rect className="h-3 w-1/2" />
    </div>
    <Skeleton.Rect className="w-16 h-6" />
    <Skeleton.Rect className="hidden md:block w-40 h-4" />
  </div>
);

/**
 * LeaderboardTable renders a complete leaderboard with headers, entry rows,
 * pagination, loading skeletons, and an empty state.
 */
const LeaderboardTable = ({
  entries,
  category,
  isLoading = false,
  currentPage,
  totalPages,
  onPageChange,
  onEntryClick,
  emptyTitle = 'No entries found',
  emptyDescription = 'There are no entries for this leaderboard yet.',
  crests,
  crestCatalog = null,
  className = '',
}: LeaderboardTableProps) => {
  const isClickable = Boolean(onEntryClick);
  // A club row has no rank change and no further figures, so the club board has
  // no columns for them: the names get the room (Equoria-1dhvv).
  const isClubBoard = category === 'club-wins';

  return (
    <div className={`glass-panel rounded-lg ${className}`} data-testid="leaderboard-table">
      {/* Table with ARIA role */}
      <div role="table" aria-label="Leaderboard rankings">
        {/* Column Headers */}
        <div
          className={`${
            isClubBoard ? 'club-standings-header' : 'flex items-center gap-4 px-4 py-2'
          } bg-[var(--role-neutral-bg)] rounded-t-lg font-bold text-sm text-role-secondary`}
          data-testid="table-header"
          role="row"
        >
          <div
            className={isClubBoard ? 'leaderboard-rank' : 'flex-shrink-0 w-10'}
            role="columnheader"
          >
            Rank
          </div>
          {!isClubBoard && (
            <div className="flex-shrink-0 w-12" role="columnheader">
              Change
            </div>
          )}
          <div className="flex-1" role="columnheader">
            Name
          </div>
          <div className="flex-shrink-0 w-16 text-right" role="columnheader">
            {isClubBoard ? 'Wins' : 'Score'}
          </div>
          {!isClubBoard && (
            <div className="hidden md:block flex-shrink-0 w-40 text-right" role="columnheader">
              Stats
            </div>
          )}
        </div>

        {/* Loading Skeleton Rows */}
        {isLoading && (
          <div>
            {Array.from({ length: skeletonRowCount }, (_, i) => (
              <SkeletonRow key={`skeleton-${i}`} />
            ))}
          </div>
        )}

        {/* Entry Rows */}
        {!isLoading && entries.length > 0 && (
          <div>
            {entries.map((entry) => (
              <LeaderboardEntryComponent
                key={entry.clubId ?? `${entry.rank}-${entry.ownerId}`}
                entry={entry}
                category={category}
                crest={entry.ownerId ? crests?.[entry.ownerId] : undefined}
                crestCatalog={crestCatalog}
                isClickable={isClickable}
                onClick={onEntryClick ? () => onEntryClick(entry) : undefined}
              />
            ))}
          </div>
        )}

        {/* Empty State — canonical EmptyState (D-17 / §15); wrapper preserves
            the test-pinned `empty-state` testid */}
        {!isLoading && entries.length === 0 && (
          <div data-testid="empty-state">
            <EmptyState
              variant="first-use"
              icon={<Trophy className="h-8 w-8" aria-hidden="true" />}
              title={emptyTitle}
              description={emptyDescription}
            />
          </div>
        )}
      </div>

      {/* Pagination Controls */}
      <div
        className="flex items-center justify-between px-4 py-3 border-t border-[var(--glass-border)]"
        data-testid="pagination"
      >
        <button
          className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-role-primary bg-[var(--role-neutral-bg)] border border-[var(--glass-border)] rounded hover:bg-[rgba(15,35,70,0.6)] disabled:opacity-50 disabled:cursor-not-allowed"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          data-testid="pagination-prev"
          aria-label="Previous page"
        >
          <ChevronLeft size={16} aria-hidden="true" />
          Previous
        </button>

        <span className="text-sm text-role-secondary">
          Page {currentPage} of {totalPages}
        </span>

        <button
          className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-role-primary bg-[var(--role-neutral-bg)] border border-[var(--glass-border)] rounded hover:bg-[rgba(15,35,70,0.6)] disabled:opacity-50 disabled:cursor-not-allowed"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          data-testid="pagination-next"
          aria-label="Next page"
        >
          Next
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default LeaderboardTable;
