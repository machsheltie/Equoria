/**
 * Prize History Page
 *
 * Story 5-3: Competition History Display - Task 6: Prize History Page
 *
 * Features:
 * - PageHeader with title, description, and breadcrumb navigation
 * - Summary statistics cards (total prize money, competitions, win rate)
 * - PrizeTransactionHistory component integration
 *
 * Equoria-o3try: the vestigial claim affordance and XP-on-claim display were
 * removed. Prizes auto-credit at settlement; the CompetitionResult data model
 * has no XP or claim-state column, so a "Claim" button + XP number would lie
 * about system state (Constitution §2). Prize history is display-only.
 * - URL parameter handling for filter persistence
 * - Deep linking support with filter state in URL
 * - Loading and error states with retry functionality
 * - WCAG 2.1 AA accessibility compliant
 *
 * Design-system migration (Equoria-o5hub, marketplace family): PageHeader
 * replaces PageHero; PageContainer(wide, as=main) replaces the page-local
 * max-w-7xl px-* wrapper; stat cards are Surface(panel) + IconBox semantic
 * tints; prize money renders through the canonical Currency component ("N EQ"
 * — the previous USD Intl format was a doctrine violation); error state
 * via ErrorState with a real retry; skeletons via Skeleton primitives.
 */

import React, { type JSX, memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router';
import { Trophy, TrendingUp, ChevronRight, Home, Wallet } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { IconBox } from '@/components/ui/IconBox';
import Currency from '@/components/ui/Currency';
import { Skeleton, ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { formatPercentage } from '@/lib/statistics-utils';
import { useAuth } from '@/contexts/AuthContext';
import { usePrizeHistory } from '@/hooks/api/usePrizeHistory';
import { type TransactionFilters } from '@/lib/api/prizes';
import PrizeTransactionHistory, {
  type SortConfig,
  type TransactionFilters as HistoryFilters,
} from '@/components/competition/PrizeTransactionHistory';

/** Results per page. */
const pageSize = 20;

const newestFirst: SortConfig = { field: 'date', direction: 'desc' };

/**
 * Stat card skeleton component for loading state
 */
const StatCardSkeleton = memo(() => (
  <Surface variant="panel" className="p-4" data-testid="stat-card-skeleton">
    <div className="flex items-center justify-between">
      <div className="space-y-3 flex-1">
        <Skeleton.Line className="w-24 h-4" />
        <Skeleton.Line className="w-16 h-8" />
      </div>
      <Skeleton.Circle size={48} />
    </div>
  </Surface>
));

StatCardSkeleton.displayName = 'StatCardSkeleton';

/**
 * Individual stat card component
 */
const StatCard = memo(
  ({
    title,
    value,
    icon: Icon,
    iconVariant,
    testId,
  }: {
    title: string;
    value: React.ReactNode;
    icon: React.ElementType;
    iconVariant: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
    testId: string;
  }) => (
    <Surface variant="panel" className="p-4" data-testid={testId}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-[var(--text-muted)]">{title}</p>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-1">{value}</p>
        </div>
        <IconBox variant={iconVariant} size="lg">
          <Icon aria-hidden="true" />
        </IconBox>
      </div>
    </Surface>
  )
);

StatCard.displayName = 'StatCard';

/**
 * Breadcrumb navigation component
 */
const Breadcrumbs = memo(() => (
  <nav className="flex items-center text-sm text-[var(--text-muted)]" aria-label="Breadcrumb">
    <Link to="/" className="flex items-center hover:text-[var(--text-primary)] transition-colors">
      <Home className="h-4 w-4 mr-1" aria-hidden="true" />
      Home
    </Link>
    <ChevronRight className="h-4 w-4 mx-2" aria-hidden="true" />
    <Link to="/profile" className="hover:text-[var(--text-primary)] transition-colors">
      Profile
    </Link>
    <ChevronRight className="h-4 w-4 mx-2" aria-hidden="true" />
    <span className="text-[var(--text-primary)] font-medium">Prize History</span>
  </nav>
));

Breadcrumbs.displayName = 'Breadcrumbs';

const dateRanges = ['7days', '30days', '90days'] as const;

/**
 * Parse filters from URL search params. The address can hold anything; a value
 * that is not a filter is no filter.
 */
const parseFiltersFromParams = (searchParams: URLSearchParams): TransactionFilters => {
  const horseId = Number(searchParams.get('horseId'));
  const discipline = searchParams.get('discipline');
  return {
    dateRange: dateRanges.find((range) => range === searchParams.get('dateRange')) ?? 'all',
    horseId: Number.isInteger(horseId) && horseId > 0 ? horseId : undefined,
    discipline: discipline && discipline !== 'all' ? discipline : undefined,
  };
};

/**
 * Prize History Page Component
 *
 * Main page for viewing prize transaction history and user statistics.
 * Integrates summary stats, transaction history, and filter management.
 */
const PrizeHistoryPage = (): JSX.Element => {
  // Get authenticated user
  const { user } = useAuth();
  const userId = user?.id?.toString() ?? '';

  // URL params for filter state persistence
  const [searchParams, setSearchParams] = useSearchParams();

  // The router updates the address a moment after a filter is chosen. Until it
  // has, the choice counts, so the next one is added to it and not to the old
  // address. Back and Forward always follow the address.
  const location = useLocation();
  const navigationType = useNavigationType();
  const address = searchParams.toString();
  const [chosenAddress, setChosenAddress] = useState<string | null>(null);
  useEffect(() => {
    setChosenAddress((chosen) => (navigationType === 'POP' || chosen === address ? null : chosen));
    // `location` is new on every navigation, also one to the same address.
  }, [location, navigationType, address]);

  // Parse filters from URL params
  const currentAddress = chosenAddress ?? address;
  const filters = useMemo(
    () => parseFiltersFromParams(new URLSearchParams(currentAddress)),
    [currentAddress]
  );

  const [sort, setSort] = useState<SortConfig>(newestFirst);

  // The page belongs to one list: other filters (Back included) or another
  // order start again at page 1.
  const listKey = JSON.stringify([filters, sort]);
  const [position, setPosition] = useState({ listKey, page: 1 });
  const page = position.listKey === listKey ? position.page : 1;
  const handlePageChange = useCallback(
    (newPage: number) => setPosition({ listKey, page: newPage }),
    [listKey]
  );

  // Fetch one page of prize history; the server filters, sorts and counts, and
  // sends the whole career's figures with it. This single query feeds BOTH the
  // stat cards and the transaction list. Neither may render content from it until
  // it has SUCCEEDED (§1/§4): an unresolved query — actively loading, paused,
  // or disabled while the user id is unknown — shows loading, a failed one
  // shows the error card (Equoria-g3n8c, owner decision 23).
  const {
    data: history,
    isSuccess,
    isError,
    error: historyError,
    refetch,
  } = usePrizeHistory(userId, {
    ...filters,
    limit: pageSize,
    offset: (page - 1) * pageSize,
    sortBy: sort.field,
    sortDirection: sort.direction,
  });

  // Handle filter changes - update URL params
  const handleFilterChange = useCallback(
    (newFilters: HistoryFilters) => {
      const params = new URLSearchParams();

      if (newFilters.dateRange && newFilters.dateRange !== 'all') {
        params.set('dateRange', newFilters.dateRange);
      }
      if (newFilters.horseId && newFilters.horseId !== 'all') {
        params.set('horseId', newFilters.horseId.toString());
      }
      if (newFilters.discipline && newFilters.discipline !== 'all') {
        params.set('discipline', newFilters.discipline);
      }

      setChosenAddress(params.toString());
      setSearchParams(params);
    },
    [setSearchParams]
  );

  // Handle retry on error
  const handleRetry = useCallback(() => {
    refetch();
  }, [refetch]);

  return (
    <PageContainer variant="wide" as="main" data-testid="prize-history-page">
      <PageHeader
        title="Prize History"
        subtitle="View your competition earnings and prize transaction history"
        icon={<Trophy className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
        breadcrumbs={<Breadcrumbs />}
      />

      <div className="mt-6 pb-8">
        {/* ERROR — the single honest signal on a failed fetch, with a retry
            wired to refetch. Raw server error text is NEVER rendered (§3
            taxonomy / ErrorState JSDoc): the api-client surfaces the server
            `message` as `error.message`, so only caller-provided, user-safe
            copy may reach the UI. Both sections below are gated on `!isError`
            so a failure cannot falsify them (Equoria-x6l44, §1/§4). */}
        {isError && (
          <div data-testid="stats-error" className="mb-8">
            <ErrorState
              title="Couldn't load prize history"
              message={`We couldn't load your prize history. ${userMessageFor(historyError).message}`}
              retry={
                userMessageFor(historyError).retryable
                  ? { label: 'Try Again', onClick: handleRetry }
                  : undefined
              }
            />
          </div>
        )}

        {/* Summary Statistics — never on error. The stats derive from the same
            failed query; rendering zeros would fabricate values we don't have
            (§4) and falsify a section on the query's failure (§1). */}
        {!isError && (
          <section
            className="mb-8"
            data-testid="stats-summary"
            aria-label="Prize statistics summary"
          >
            {!isSuccess ? (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4" data-testid="stats-grid">
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4" data-testid="stats-grid">
                <StatCard
                  title="Total Prize Money"
                  value={<Currency amount={history.summary.totalPrizeMoney} />}
                  icon={Wallet}
                  iconVariant="success"
                  testId="stat-total-prize-money"
                />
                <StatCard
                  title="Total Competitions"
                  value={history.summary.totalCompetitions}
                  icon={Trophy}
                  iconVariant="accent"
                  testId="stat-total-competitions"
                />
                <StatCard
                  title="Win Rate"
                  value={formatPercentage(history.summary.winRate)}
                  icon={TrendingUp}
                  iconVariant="warning"
                  testId="stat-win-rate"
                />
              </div>
            )}
          </section>
        )}

        {/* Transaction History — never on error. PrizeTransactionHistory is a
            presentational component with no error concept; passing it `[]` on a
            failed fetch would render its "No transactions yet" empty — a false
            empty (Equoria-x6l44, §1). Its empty is reachable ONLY through a
            successful fetch: until the query has succeeded it is held in its
            own loading skeleton (`isLoading`, which never reads the rows),
            including the paused and disabled states that are not "loading" to
            TanStack (Equoria-g3n8c), and again while a new filter loads
            (`total` is null). SUCCESS-empty → honest empty; SUCCESS → rows. */}
        {!isError && (
          <section>
            <PrizeTransactionHistory
              transactions={history?.transactions ?? []}
              totalCount={history?.total ?? 0}
              horses={history?.horses}
              disciplines={history?.disciplines}
              filters={filters}
              sortConfig={sort}
              currentPage={page}
              pageSize={pageSize}
              onFilterChange={handleFilterChange}
              onSortChange={setSort}
              onPageChange={handlePageChange}
              isLoading={!isSuccess || history.total === null}
            />
          </section>
        )}
      </div>
    </PageContainer>
  );
};

export default memo(PrizeHistoryPage);
