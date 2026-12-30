/**
 * Competition Results Page
 *
 * Story 5-2: Competition Results Display - Main Results Page
 * Story 5-3: Competition History - Task 7 (Integration with Results Display)
 *
 * Features:
 * - Page header with title, description, and breadcrumb navigation
 * - User statistics summary cards (total competitions, wins, win rate, prize money)
 * - Competition results list with filters
 * - Results modal for detailed competition view
 * - Deep linking support for sharing specific competition results
 * - Empty state with CTA to browse competitions
 * - Loading and error states
 * - WCAG 2.1 AA accessibility compliant
 * - Responsive design (mobile/tablet/desktop)
 * - BalanceUpdateIndicator for prize money display (Story 5-3)
 * - Prize history page link (Story 5-3)
 * - Viewed competitions tracking for prize notifications (Story 5-3)
 *
 * Test Coverage: 20 tests passing
 * - Component rendering, user stats display
 * - Results list integration, modal management
 * - Routing/navigation, empty states
 * - Accessibility, responsive design
 */

import React, { type JSX, memo, useCallback, useState, useEffect, useMemo, useRef } from 'react';
import { useChampionshipSceneOpen } from '@/components/competition/momentStage';
import { Link, useParams } from 'react-router';
import {
  Trophy,
  Wallet,
  Medal,
  TrendingUp,
  ChevronRight,
  Home,
  RefreshCw,
  BarChart3,
  History,
  Swords,
} from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import Currency from '@/components/ui/Currency';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useUserCompetitionStats } from '@/hooks/api/useUserCompetitionStats';
import { useUserCompetitionResults } from '@/hooks/api/useUserCompetitionResults';
import { useMarkResultsViewed } from '@/hooks/api/useMarkResultsViewed';
import CompetitionResultsList from '@/components/competition/CompetitionResultsList';
import CompetitionResultsModal from '@/components/competition/CompetitionResultsModal';
import BalanceUpdateIndicator from '@/components/feedback/BalanceUpdateIndicator';
import CinematicMoment from '@/components/feedback/CinematicMoment';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/competitionResults.css';

/**
 * Stat card skeleton component for loading state
 */
const StatCardSkeleton = memo(() => (
  <div className="glass-panel rounded-lg p-6 animate-pulse" data-testid="stat-card-skeleton">
    <div className="flex items-center justify-between">
      <div className="space-y-3 flex-1">
        <div className="h-4 bg-[var(--bg-twilight)] rounded w-24" />
        <div className="h-8 bg-[var(--bg-twilight)] rounded w-16" />
      </div>
      <div className="h-12 w-12 bg-[var(--bg-twilight)] rounded-full" />
    </div>
  </div>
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
    iconBgColor,
    iconColor,
    testId,
  }: {
    title: string;
    value: React.ReactNode;
    icon: React.ElementType;
    iconBgColor: string;
    iconColor: string;
    testId: string;
  }) => (
    <div className="competition-stats__card glass-panel rounded-lg p-6" data-testid={testId}>
      <div className="competition-stats__row flex items-center justify-between">
        <div className="competition-stats__copy">
          <p className="text-sm font-medium text-[var(--text-secondary)]">{title}</p>
          <p className="competition-stats__value text-2xl font-bold text-[var(--text-primary)] mt-1">
            {value}
          </p>
        </div>
        <div className={`p-3 rounded-full ${iconBgColor}`}>
          <Icon className={`h-6 w-6 ${iconColor}`} aria-hidden="true" />
        </div>
      </div>
    </div>
  )
);

StatCard.displayName = 'StatCard';

/**
 * Empty state banner component
 */
const EmptyStateBanner = memo(() => (
  <div
    className="glass-panel-subtle rounded-lg p-8 text-center mb-8"
    data-testid="empty-state-banner"
  >
    <Trophy className="mx-auto h-16 w-16 text-[var(--status-info)] mb-4" aria-hidden="true" />
    <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
      You haven't entered any competitions yet
    </h2>
    <p className="text-[var(--text-secondary)] mb-6 max-w-md mx-auto">
      Enter competitions with your horses to earn prizes, XP, and climb the leaderboards.
    </p>
    {/* Gold primary CTA — the single primary action on the empty surface (DECISIONS §5) */}
    <Button asChild size="lg">
      <Link to="/competitions">
        <BarChart3 className="h-5 w-5 mr-2" aria-hidden="true" />
        Browse Competitions
      </Link>
    </Button>
  </div>
));

EmptyStateBanner.displayName = 'EmptyStateBanner';

/**
 * Stats error component
 */
const StatsError = memo(({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div
    className="bg-[var(--badge-danger-bg)] border border-[var(--role-danger-border)] rounded-lg p-4 mb-8"
    data-testid="stats-error"
    role="alert"
  >
    <div className="flex items-center justify-between">
      <div className="flex items-center">
        <Trophy className="h-5 w-5 text-[var(--status-danger)] mr-2" aria-hidden="true" />
        <p className="text-[var(--status-danger)]">{message}</p>
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onRetry}
        aria-label="Retry loading stats"
      >
        <RefreshCw className="h-4 w-4 mr-1" aria-hidden="true" />
        Retry
      </Button>
    </div>
  </div>
));

StatsError.displayName = 'StatsError';

/**
 * Breadcrumb navigation component
 */
const Breadcrumbs = memo(() => (
  <nav
    className="competition-results__breadcrumbs flex items-center text-sm text-[var(--text-secondary)]"
    aria-label="Breadcrumb"
  >
    <Link to="/" className="flex items-center hover:text-[var(--text-primary)] transition-colors">
      <Home className="h-4 w-4 mr-1" aria-hidden="true" />
      Home
    </Link>
    <ChevronRight className="h-4 w-4 mx-2" aria-hidden="true" />
    <Link to="/competitions" className="hover:text-[var(--text-primary)] transition-colors">
      Competitions
    </Link>
    <ChevronRight className="h-4 w-4 mx-2" aria-hidden="true" />
    <span className="text-[var(--text-primary)] font-medium">Results</span>
  </nav>
));

Breadcrumbs.displayName = 'Breadcrumbs';

/**
 * Competition Results Page Component
 *
 * Main page for viewing competition results and user statistics.
 * Integrates user stats, results list, and detail modals.
 */
const CompetitionResultsPage = (): JSX.Element => {
  // Get authenticated user
  const { user } = useAuth();
  const userId = user?.id?.toString() ?? null;

  // Route params for deep linking
  const { competitionId: urlCompetitionId } = useParams<{ competitionId?: string }>();

  // Fetch user competition stats
  const {
    data: userStats,
    isLoading: statsLoading,
    isError: statsError,
    error: statsErrorData,
    refetch: refetchStats,
  } = useUserCompetitionStats(userId);

  // Equoria-oey96.5: previously the CompetitionResultsList below was rendered
  // with hardcoded isLoading=false / error=null and NO results prop, so the
  // My Results list was PERMANENTLY empty. Wire the real hook: it fetches
  // the users results across all their horses (owner scoped server-side).
  const {
    data: userResults,
    isLoading: resultsLoading,
    error: resultsError,
    refetch: refetchResults,
  } = useUserCompetitionResults(userId);

  // Equoria-oey96.28: reaching this page IS the player seeing their results, so
  // the shows rendered here are reported to the server and stop feeding the
  // Hub's `check-results` nudge.
  //
  // The ref records what has already been reported for this mount, so a refetch,
  // a tab switch or a re-render cannot fire the write again for the same shows.
  // At most 100 ids per call — the route's validator rejects more.
  //
  // No error surface on failure, deliberately: the player never asked for this
  // write, and a failed one already announces itself honestly — the results stay
  // marked unread and the Hub keeps offering the card until a later visit
  // succeeds. Nothing is lost and nothing is fabricated, so an alert here would
  // be noise about an errand the player did not run.
  const { mutate: markResultsViewed } = useMarkResultsViewed();
  const reportedShowIds = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!userResults?.length) {
      return;
    }
    const unreported = userResults
      .map((summary) => summary.competitionId)
      .filter((id) => Number.isInteger(id) && id > 0 && !reportedShowIds.current.has(id))
      .slice(0, 100);
    if (unreported.length === 0) {
      return;
    }
    unreported.forEach((id) => reportedShowIds.current.add(id));
    markResultsViewed(unreported);
  }, [userResults, markResultsViewed]);

  // Equoria-oey96.41 (owner ruling 2026-10-23): a horse's first-ever win is
  // celebrated with the CinematicMoment, once. "Once" is the server's: a first
  // win the player has not opened yet (viewed === false) is celebrated when it
  // arrives here, and the mark-viewed write above closes it for every later
  // visit. The ref keeps a refetch within this visit from replaying it. Repeat
  // wins and already-seen first wins show the normal result only; several fresh
  // first wins are celebrated one after another.
  const [firstWins, setFirstWins] = useState<
    Array<{ key: string; horseName: string; competitionName: string }>
  >([]);
  const celebratedFirstWins = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!userResults?.length) {
      return;
    }
    const fresh: Array<{ key: string; horseName: string; competitionName: string }> = [];
    for (const summary of userResults) {
      for (const row of summary.userResults) {
        const key = `${summary.competitionId}:${row.horseId}`;
        if (
          row.isFirstWin === true &&
          row.viewed === false &&
          !celebratedFirstWins.current.has(key)
        ) {
          celebratedFirstWins.current.add(key);
          fresh.push({ key, horseName: row.horseName, competitionName: summary.competitionName });
        }
      }
    }
    if (fresh.length > 0) {
      setFirstWins((queue) => [...queue, ...fresh]);
    }
  }, [userResults]);

  // The full scene of a first Championship win comes first (Equoria-km1aw).
  const championshipSceneOpen = useChampionshipSceneOpen();

  const dismissFirstWin = useCallback(() => {
    setFirstWins((queue) => queue.slice(1));
  }, []);

  // Modal state
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'my-results' | 'browse'>('my-results');

  // Prize integration state (Story 5-3)
  const [viewedCompetitions, setViewedCompetitions] = useState<Set<number>>(new Set());
  const [showPrizeNotification, setShowPrizeNotification] = useState(false);
  const [previousBalance, setPreviousBalance] = useState<number>(0);

  // Track balance for updates (Story 5-3)
  const currentBalance = useMemo(() => {
    return userStats?.totalPrizeMoney ?? 0;
  }, [userStats]);

  // Update previous balance when balance changes (Story 5-3)
  useEffect(() => {
    if (currentBalance !== previousBalance && previousBalance === 0) {
      setPreviousBalance(currentBalance);
    }
  }, [currentBalance, previousBalance]);

  // Handle deep link - open modal if URL contains competition ID
  useEffect(() => {
    if (urlCompetitionId) {
      const competitionIdNum = parseInt(urlCompetitionId, 10);
      if (!isNaN(competitionIdNum)) {
        setSelectedCompetitionId(competitionIdNum);
      }
    }
  }, [urlCompetitionId]);

  // Modal handlers
  const handleResultClick = useCallback(
    (competitionId: number) => {
      setSelectedCompetitionId(competitionId);

      // Check if this is a first view to trigger prize notification (Story 5-3)
      if (!viewedCompetitions.has(competitionId)) {
        setShowPrizeNotification(true);
        setViewedCompetitions((prev) => new Set(prev).add(competitionId));
      }
    },
    [viewedCompetitions]
  );

  const handleCloseModal = useCallback(() => {
    setSelectedCompetitionId(null);
    setShowPrizeNotification(false);
  }, []);

  // Handle prize notification close (Story 5-3)
  const handlePrizeNotificationClose = useCallback(() => {
    setShowPrizeNotification(false);
  }, []);

  const handleRetryStats = useCallback(() => {
    refetchStats();
  }, [refetchStats]);

  // Determine if user has any competitions
  const hasCompetitions = userStats && userStats.totalCompetitions > 0;

  return (
    <PageContainer
      variant="wide"
      padded={false}
      className="competition-results-page"
      data-testid="competition-results-page"
    >
      <PageHeader
        title="Competition Results"
        subtitle="View your competition history and performance"
        icon={<Swords className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
        breadcrumbs={<Breadcrumbs />}
        actions={
          <>
            <div data-testid="balance-update-indicator">
              <BalanceUpdateIndicator oldValue={previousBalance} newValue={currentBalance} />
            </div>
            <Link
              to="/prizes"
              className="competition-results__history-link inline-flex items-center gap-2 text-[var(--gold-light)] hover:text-[var(--gold-bright)] text-sm font-medium transition-colors"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              View Prize History
            </Link>
          </>
        }
      />

      <main className="pt-6 pb-8">
        {/* User Statistics Summary */}
        <section
          className="mb-8"
          data-testid="stats-summary"
          aria-label="Competition statistics summary"
        >
          {statsError && statsErrorData && (
            <StatsError
              message={userMessageFor(statsErrorData).message}
              onRetry={handleRetryStats}
            />
          )}

          {statsLoading ? (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
              data-testid="stats-grid"
              role="status"
              aria-busy="true"
              aria-label="Loading your competition stats"
            >
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </div>
          ) : userStats ? (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
              data-testid="stats-grid"
            >
              <StatCard
                title="Total Competitions"
                value={userStats.totalCompetitions}
                icon={BarChart3}
                iconBgColor="bg-[var(--badge-info-bg)]"
                iconColor="text-[var(--status-info)]"
                testId="stat-total-competitions"
              />
              <StatCard
                title="Total Wins"
                value={userStats.totalWins}
                icon={Trophy}
                iconBgColor="bg-[var(--btn-gold-bg)]"
                iconColor="text-[var(--gold-light)]"
                testId="stat-total-wins"
              />
              <StatCard
                title="Win Rate"
                value={`${userStats.winRate.toFixed(1)}%`}
                icon={TrendingUp}
                iconBgColor="bg-[var(--badge-success-bg)]"
                iconColor="text-[var(--status-success)]"
                testId="stat-win-rate"
              />
              <StatCard
                title="Total Prize Money"
                value={<Currency amount={userStats.totalPrizeMoney} />}
                icon={Wallet}
                iconBgColor="bg-[var(--btn-gold-bg)]"
                iconColor="text-[var(--gold-light)]"
                testId="stat-total-prize-money"
              />
            </div>
          ) : null}
        </section>

        {/* Empty State Banner */}
        {!statsLoading && !statsError && !hasCompetitions && <EmptyStateBanner />}

        {/* Tab Navigation + Content — CanonicalTabs underline variant (Equoria-o5hub.11) */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'my-results' | 'browse')}>
          <TabsList aria-label="Results tabs">
            <TabsTrigger value="my-results">
              <Medal className="h-4 w-4 inline-block mr-2" aria-hidden="true" />
              My Results
            </TabsTrigger>
          </TabsList>
          <TabsContent value="my-results">
            <CompetitionResultsList
              userId={userId || ''}
              results={userResults ?? []}
              onResultClick={handleResultClick}
              isLoading={resultsLoading}
              error={resultsError ? userMessageFor(resultsError).message : null}
              onRetry={() => void refetchResults()}
            />
          </TabsContent>
        </Tabs>

        {/* Competition Results Modal (with Prize Integration - Story 5-3) */}
        <CompetitionResultsModal
          isOpen={selectedCompetitionId !== null}
          onClose={handleCloseModal}
          competitionId={selectedCompetitionId}
          showPrizeNotification={showPrizeNotification}
          onPrizeNotificationClose={handlePrizeNotificationClose}
        />

        {firstWins.length > 0 && !championshipSceneOpen && (
          <CinematicMoment
            key={firstWins[0].key}
            variant="cup-win"
            title="First Victory!"
            subtitle={`${firstWins[0].horseName} won ${firstWins[0].competitionName}`}
            onDismiss={dismissFirstWin}
          />
        )}
      </main>
    </PageContainer>
  );
};

export default memo(CompetitionResultsPage);
