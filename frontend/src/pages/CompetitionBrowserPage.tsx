/**
 * Competition Browser Page — The Arena
 *
 * Browse and filter available competitions. Competitive mood — gold trophies
 * and racing red accents set the tone.
 */

import {
  actionMessageFor,
  enterShowRefusalCodes,
  enterShowRefused,
} from '@/lib/http/actionMessage';
import { type JSX, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trophy, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  competitionKeys,
  useCompetitionsPage,
  useFiltersMayHideShows,
  useShowEntryOptions,
} from '@/hooks/api/useCompetitions';
import { useHorses } from '@/hooks/api/useHorses';
import { useAuth } from '@/contexts/AuthContext';
import { competitionsApi, ApiError } from '@/lib/api-client';
import CompetitionFilters, {
  type DisciplineFilter,
  type DateRangeFilter,
  type EntryFeeFilter,
  type LevelFilter,
  type PrizeFilter,
} from '@/components/competition/CompetitionFilters';
import { CompetitionList } from '@/components/competition';
import ActiveDisciplineTypes from '@/components/competition/ActiveDisciplineTypes';
import { activeDisciplineTypesQueryKeys } from '@/hooks/api/useActiveDisciplineTypes';
import { stableHomeQueryKey } from '@/hooks/api/useStableHome';
import CompetitionDetailModal, {
  type Competition as ModalCompetition,
} from '@/components/competition/CompetitionDetailModal';
import ConformationShowsPanel from '@/components/competition/ConformationShowsPanel';
import MajorEventsPanel, { type OpenableShow } from '@/components/competition/MajorEventsPanel';
import ParadeShowsPanel from '@/components/competition/ParadeShowsPanel';
import CreateShowDialog from '@/components/competition/CreateShowDialog';
import { Button } from '@/components/ui/button';
import { applyCompetitionFilters } from '@/lib/utils/competition-filters';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import { useShowField } from '@/hooks/api/useShowField';
import { useMajorEvents } from '@/hooks/api/useMajorEvents';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { horsesForActiveBarn } from '@/components/competition/activeBarnHorseFilter';
import {
  isHeld,
  pickAfterClose,
  pickSent,
  type HorsePick,
} from '@/components/competition/entryHorsePick';
import { noHorsesWords, noneCanEnterWords } from '@/components/competition/entryWindowWords';

// Equoria-8g4n (31F-FE-3): the unified browser exposes ridden and
// conformation shows as tabs so testers reach both from one surface. Tab
// state lives in the ?tab= search param so /conformation-shows can redirect
// to /competitions?tab=conformation and deep-link straight to the panel.
// Equoria-6y89o: Parades are the third tab (?tab=parades).
// Equoria-3siaj.6: Qualifiers & Championships are the fourth (?tab=major), only while the
// program holds something.
type BrowserTab = 'ridden' | 'conformation' | 'parades' | 'major';
const otherTabs: readonly BrowserTab[] = ['conformation', 'parades', 'major'];
const pageSize = 20;
const uncheckedHorse =
  "We haven't checked this horse for this show yet. Close this window and open it again.";

const CompetitionBrowserPage = (): JSX.Element => {
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplineFilter>('all');
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>('all');
  const [entryFeeFilter, setEntryFeeFilter] = useState<EntryFeeFilter>('all');
  const [prizeFilter, setPrizeFilter] = useState<PrizeFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [unenteredOnly, setUnenteredOnly] = useState(false);
  const [page, setPage] = useState(1);

  const listQueryParams = useMemo(
    () => ({
      page,
      limit: pageSize,
      showType: 'ridden' as const,
      ...(levelFilter !== 'all' ? { level: levelFilter } : {}),
      ...(disciplineFilter !== 'all' ? { discipline: disciplineFilter } : {}),
      ...(dateRangeFilter !== 'all' ? { dateRange: dateRangeFilter } : {}),
      ...(entryFeeFilter !== 'all' ? { entryFee: entryFeeFilter } : {}),
      ...(prizeFilter !== 'all' ? { prize: prizeFilter } : {}),
      ...(unenteredOnly ? { unenteredOnly: true } : {}),
    }),
    [
      page,
      levelFilter,
      disciplineFilter,
      dateRangeFilter,
      entryFeeFilter,
      prizeFilter,
      unenteredOnly,
    ]
  );

  const {
    data: pageResult,
    isLoading,
    isFetching,
    isPlaceholderData,
    error,
    refetch,
  } = useCompetitionsPage(listQueryParams);
  const data = pageResult?.competitions;
  const pagination = pageResult?.pagination;
  const hasServerPagination = pageResult?.hasServerPagination ?? false;

  // When a mutation or refetch shrinks the result set (e.g. entering the last
  // unentered show on page 2), clamp back to the last available page (or page 1
  // when the filtered result set becomes empty).
  useEffect(() => {
    if (!hasServerPagination || isPlaceholderData || !pagination) return;
    const maxPage = Math.max(1, pagination.totalPages);
    if (page > maxPage) {
      setPage(maxPage);
    }
  }, [hasServerPagination, isPlaceholderData, pagination, page]);

  // The Conformation tab owns conformation shows (Equoria-g3n8c); keep the
  // client-side guard even when showType=ridden is sent so stubs that ignore
  // query parameters still never surface conformation shows on the Ridden tab.
  const riddenCompetitions = useMemo(
    () => (data ?? []).filter((c) => c.showType !== 'conformation' && c.showType !== 'parade'),
    [data]
  );
  const filteredOut = useFiltersMayHideShows(listQueryParams);
  const { data: horses = [], isPending: horsesPending, error: horsesError } = useHorses();
  const { data: customBarnRoster, isError: customBarnRosterFailed } = useCustomBarns();
  const entryHorses = useMemo(
    () => horsesForActiveBarn(horses, customBarnRoster, customBarnRosterFailed),
    [horses, customBarnRoster, customBarnRosterFailed]
  );
  const { refetchProfile } = useAuth();
  const queryClient = useQueryClient();

  // When the server returns a paginated envelope, all filters ran server-side
  // across the full dataset. When a test stub returns a bare array without
  // pagination metadata, applyCompetitionFilters narrows it client-side.
  const visibleCompetitions = useMemo(
    () =>
      hasServerPagination
        ? riddenCompetitions
        : applyCompetitionFilters(riddenCompetitions, {
            discipline: disciplineFilter,
            dateRange: dateRangeFilter,
            entryFee: entryFeeFilter,
            prize: prizeFilter,
          }),
    [
      hasServerPagination,
      riddenCompetitions,
      disciplineFilter,
      dateRangeFilter,
      entryFeeFilter,
      prizeFilter,
    ]
  );

  const handleDisciplineChange = useCallback((next: DisciplineFilter) => {
    setDisciplineFilter(next);
    setPage(1);
  }, []);
  const handleDateRangeChange = useCallback((next: DateRangeFilter) => {
    setDateRangeFilter(next);
    setPage(1);
  }, []);
  const handleEntryFeeChange = useCallback((next: EntryFeeFilter) => {
    setEntryFeeFilter(next);
    setPage(1);
  }, []);
  const handlePrizeChange = useCallback((next: PrizeFilter) => {
    setPrizeFilter(next);
    setPage(1);
  }, []);
  const handleLevelChange = useCallback((next: LevelFilter) => {
    setLevelFilter(next);
    setPage(1);
  }, []);
  const handleUnenteredOnlyChange = useCallback((next: boolean) => {
    setUnenteredOnly(next);
    setPage(1);
  }, []);
  const [selectedCompetition, setSelectedCompetition] = useState<ModalCompetition | null>(null);
  const [pick, setPick] = useState<HorsePick | null>(null);
  const [entryError, setEntryError] = useState<string | undefined>();
  const [hostDialogOpen, setHostDialogOpen] = useState(false);

  // Equoria-eb13w: the server's verdict per horse for the open show, read before
  // any coins move. The default is the first horse that can enter, else none. A
  // horse picked in this window (or named by a link) is kept, and its reason is
  // shown; once the window closes, a picked horse is kept only where it can enter.
  // A horse with no verdict (bought after the list was read) cannot enter.
  const entryList = useShowEntryOptions(selectedCompetition?.id ?? null);
  const entryListState = entryList.data ? 'ready' : entryList.error ? 'error' : 'loading';
  const judgedHorses = useMemo(() => {
    const verdicts = new Map((entryList.data?.horses ?? []).map((h) => [h.horseId, h]));
    const barnHorseIds = new Set(entryHorses.map(({ id }) => id));
    // The server says which horses entry offers; the barn list stands in until it has answered.
    const offered = horses.filter(({ id }) => verdicts.get(id)?.offered ?? barnHorseIds.has(id));
    return offered.map(({ id, name }) => {
      const verdict = verdicts.get(id);
      // While the list loads or has failed, the window says so once for every horse.
      const reason = verdict ? verdict.reason : entryList.data ? uncheckedHorse : null;
      return { id, name, eligible: verdict?.eligible === true, reason };
    });
  }, [horses, entryHorses, entryList.data]);
  const activeBarn = customBarnRoster?.barns.find((barn) => barn.isActive);
  const picked = judgedHorses.find((h) => h.id === pick?.horseId);
  const keepPick = picked && (picked.eligible || isHeld(pick, selectedCompetition?.id));
  const chosenHorseId: number | '' =
    (keepPick ? picked : judgedHorses.find((h) => h.eligible))?.id ?? '';

  // Equoria-lfkw1: real scouting field for the open detail modal. Fetched
  // here (container) and passed into the presentational modal so the modal
  // stays QueryClient-free.
  const { data: fieldData, isLoading: fieldLoading } = useShowField(
    selectedCompetition?.id ?? null
  );

  // Equoria-ocn9: deep-link from /horses → /competitions?horse=ID. When the
  // user owns the horse referenced in the URL, pre-select it so the entry
  // modal opens with the correct horse already chosen. Runs once per mount
  // to avoid clobbering manual selections.
  //
  // Equoria-ocn9 review fix: strip the consumed ?horse= from the URL via
  // setSearchParams({}). Without this, a user who manually changed the
  // selection and then navigated away/back would see the original
  // deep-linked horse re-selected on remount.
  const [searchParams, setSearchParams] = useSearchParams();
  // Equoria-vlpz4: the horse page and Next Actions send ?horseId=; older links send ?horse=.
  const horseQueryParam = searchParams.get('horseId') ?? searchParams.get('horse');
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (!horseQueryParam || !horses || horses.length === 0) return;
    const targetId = Number(horseQueryParam);
    if (!Number.isFinite(targetId)) return;
    if (horses.some((h) => h.id === targetId)) {
      setPick({ horseId: targetId, heldBy: 'link', enteredShowIds: [] });
      autoSelectedRef.current = true;
      // Equoria-ocn9 re-review fix: only delete `horse`, preserve any other
      // params the URL was carrying (analytics utm_*, filters, etc.).
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('horseId');
          next.delete('horse');
          return next;
        },
        { replace: true }
      );
    }
  }, [horseQueryParam, horses, setSearchParams]);

  const tabParam = searchParams.get('tab') as BrowserTab | null;
  const majorEvents = useMajorEvents();
  // A link to the program waits for its answer; an empty program has no tab.
  const showMajorTab = majorEvents.data
    ? majorEvents.data.weeks.length > 0 || majorEvents.data.next.length > 0
    : majorEvents.isError || tabParam === 'major';
  const activeTab: BrowserTab =
    tabParam && otherTabs.includes(tabParam) && (tabParam !== 'major' || showMajorTab)
      ? tabParam
      : 'ridden';
  // On a phone the tabs scroll sideways and this one is the last: a link to it brings it in view.
  const majorTabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (activeTab === 'major') {
      majorTabRef.current?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    }
  }, [activeTab, majorEvents.data]);
  const selectTab = useCallback(
    (tab: BrowserTab) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab === 'ridden') {
            next.delete('tab');
          } else {
            next.set('tab', tab);
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const closeWindow = useCallback((enteredShowId?: number) => {
    setSelectedCompetition(null);
    setPick((prev) => pickAfterClose(prev, enteredShowId));
  }, []);

  const enterCompetition = useMutation<
    { entryId: number; horseId: number; showId: number; entryFee: number },
    ApiError,
    { competitionId: number; horseId: number }
  >({
    mutationFn: ({ competitionId, horseId }) => competitionsApi.enter({ competitionId, horseId }),
    onSuccess: async (_entry, { competitionId }) => {
      setEntryError(undefined);
      closeWindow(competitionId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: competitionKeys.all }),
        queryClient.invalidateQueries({ queryKey: activeDisciplineTypesQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: stableHomeQueryKey }),
        refetchProfile(),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
      ]);
    },
    onError: (apiError, { competitionId }) => {
      setEntryError(actionMessageFor(apiError, enterShowRefused, enterShowRefusalCodes));
      // The horse may have changed since its verdict was read.
      void queryClient.invalidateQueries({
        queryKey: competitionKeys.entryOptions(competitionId),
      });
    },
  });

  const handleClearFilters = useCallback(() => {
    setDisciplineFilter('all');
    setDateRangeFilter('all');
    setEntryFeeFilter('all');
    setPrizeFilter('all');
    setLevelFilter('all');
    setUnenteredOnly(false);
    setPage(1);
  }, []);

  const openShow = useCallback((show: OpenableShow) => {
    setSelectedCompetition({
      id: show.id,
      name: show.name,
      discipline: show.discipline,
      date: show.date,
      prizePool: show.prizePool,
      entryFee: show.entryFee,
      description: show.description,
      location: show.location,
      currentParticipants: show.currentEntries,
      levelMin: show.levelMin,
      levelMax: show.levelMax,
      requirement: show.requirement,
      prizeNote: show.prizeNote,
    });
    setEntryError(undefined);
  }, []);
  const handleCompetitionClick = useCallback(
    (competitionId: number) => {
      const found = (data ?? []).find((c) => c.id === competitionId);
      if (found) openShow(found);
    },
    [data, openShow]
  );

  const handleEnterCompetition = useCallback(
    (competitionId: number) => {
      if (!chosenHorseId) {
        setEntryError('Choose a horse before entering this competition.');
        return;
      }
      // The horse sent stays on screen if the entry is refused, with its new reason.
      setPick((prev) => pickSent(prev, chosenHorseId));
      enterCompetition.mutate({ competitionId, horseId: chosenHorseId });
    },
    [enterCompetition, chosenHorseId]
  );

  const handleTabChange = useCallback((next: string) => selectTab(next as BrowserTab), [selectTab]);

  // Equoria-8g4n: tab nav rendered in every state so the conformation tab is
  // reachable even while the ridden competition list is loading or errored
  // (the conformation panel manages its own loading/error from the same hook).
  // CanonicalTabs underline variant (Equoria-o5hub.11); tab state stays in the
  // ?tab= search param (controlled mode) so deep links keep working.
  const tabList = (
    <TabsList aria-label="Competition surfaces" data-testid="competition-browser-tabs">
      <TabsTrigger value="ridden" data-testid="tab-ridden">
        Ridden Shows
      </TabsTrigger>
      <TabsTrigger value="conformation" data-testid="tab-conformation">
        Conformation Shows
      </TabsTrigger>
      <TabsTrigger value="parades" data-testid="tab-parades">
        Parades
      </TabsTrigger>
      {showMajorTab && (
        <TabsTrigger ref={majorTabRef} value="major" data-testid="tab-major">
          Qualifiers &amp; Championships
        </TabsTrigger>
      )}
    </TabsList>
  );

  // Shared operational header (canonical PageHeader — Equoria-o5hub.21; the
  // Arena has no location artwork, so it is not a hero surface).
  const pageHeader = (
    <PageHeader
      title="Competition Arena"
      subtitle="Browse and enter horse competitions to test your skills and earn prizes among the stars."
      icon={<Trophy className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
      actions={
        <Button asChild variant="outline">
          <Link to="/competition-results">My Results</Link>
        </Button>
      }
    />
  );

  // Loading state (ridden tab only — conformation panel self-manages).
  if (isLoading && activeTab === 'ridden') {
    return (
      <PageContainer variant="wide" padded={false} data-testid="competition-browser-page">
        {pageHeader}
        <main className="py-8" aria-label="Loading competitions">
          <Tabs value={activeTab} onValueChange={handleTabChange} className="mb-6">
            {tabList}
          </Tabs>
          <div data-testid="loading-spinner">
            <SectionLoading label="Loading competitions" minHeight="240px" />
          </div>
        </main>
      </PageContainer>
    );
  }

  // Error state (ridden tab only — conformation panel self-manages).
  if (error && activeTab === 'ridden') {
    return (
      <PageContainer variant="wide" padded={false} data-testid="competition-browser-page">
        {pageHeader}
        <main className="py-8">
          <Tabs value={activeTab} onValueChange={handleTabChange} className="mb-6">
            {tabList}
          </Tabs>
          <div data-testid="error-state">
            <ErrorState
              title="Failed to load competitions"
              message="Please check your connection and try again."
              retry={{ label: 'Try Again', onClick: () => refetch() }}
            />
          </div>
        </main>
      </PageContainer>
    );
  }

  // Success state
  return (
    <PageContainer variant="wide" padded={false} data-testid="competition-browser-page">
      {pageHeader}

      <main className="pb-12 pt-6">
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          {tabList}

          <TabsContent value="conformation" data-testid="conformation-tab-panel">
            <ConformationShowsPanel />
          </TabsContent>
          <TabsContent value="parades" data-testid="parades-tab-panel">
            <ParadeShowsPanel />
          </TabsContent>
          {showMajorTab && (
            <TabsContent value="major" data-testid="major-tab-panel">
              <MajorEventsPanel onOpenShow={openShow} />
            </TabsContent>
          )}
          <TabsContent value="ridden" data-testid="ridden-tab-panel">
            {/* Hosting a show (Equoria-oey96.13): the one gold action on this tab; the
                entry flow's gold action lives in its own dialog. */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--text-secondary)]">
                Open a show of your own and set the entry fee.
              </p>
              <Button
                type="button"
                data-testid="host-show-button"
                onClick={() => setHostDialogOpen(true)}
              >
                Host a Show
              </Button>
            </div>

            {/* Filters Section — legacy data-testid="page-header" wrapper removed:
                it now collides with the canonical PageHeader root testid. */}
            <CompetitionFilters
              disciplineFilter={disciplineFilter}
              dateRangeFilter={dateRangeFilter}
              entryFeeFilter={entryFeeFilter}
              onDisciplineChange={handleDisciplineChange}
              onDateRangeChange={handleDateRangeChange}
              onEntryFeeChange={handleEntryFeeChange}
              levelFilter={levelFilter}
              onLevelChange={handleLevelChange}
              prizeFilter={prizeFilter}
              onPrizeChange={handlePrizeChange}
              unenteredOnly={unenteredOnly}
              onUnenteredOnlyChange={handleUnenteredOnlyChange}
              onClearFilters={handleClearFilters}
              className="mb-6"
            />

            {/* Competition List */}
            <CompetitionList
              competitions={visibleCompetitions}
              isLoading={isLoading}
              onCompetitionClick={handleCompetitionClick}
              title="Available Competitions"
              totalCount={hasServerPagination ? pagination?.totalRecords : undefined}
              filteredOut={filteredOut}
            />

            {/* Multi-page Pagination (Equoria-c9tbd, BF-08) */}
            {hasServerPagination && pagination && pagination.totalPages > 1 && (
              <nav
                aria-label="Competitions pagination"
                data-testid="competitions-pagination"
                className="mt-6 flex flex-wrap items-center justify-between gap-3 glass-panel rounded-lg px-4 py-3"
              >
                <p
                  className="text-sm text-[var(--text-secondary)]"
                  data-testid="competitions-pagination-status"
                >
                  Page {pagination.currentPage} of {pagination.totalPages} ({pagination.startRecord}
                  –{pagination.endRecord} of {pagination.totalRecords})
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={!pagination.hasPrevPage || isFetching}
                    data-testid="competitions-pagination-prev"
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    disabled={!pagination.hasNextPage || isFetching}
                    data-testid="competitions-pagination-next"
                  >
                    Next
                    <ChevronRight className="h-4 w-4 ml-1" aria-hidden="true" />
                  </Button>
                </div>
              </nav>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {hostDialogOpen && <CreateShowDialog open onOpenChange={setHostDialogOpen} />}

      {/* Competition Detail Modal */}
      <CompetitionDetailModal
        isOpen={selectedCompetition !== null}
        onClose={() => closeWindow()}
        competition={selectedCompetition}
        onEnter={handleEnterCompetition}
        entryHorses={judgedHorses}
        noHorsesNote={noHorsesWords({
          horseCount: horses.length,
          loading: horsesPending,
          failed: horsesError !== null,
          barnName: activeBarn?.name,
        })}
        noneCanEnterNote={noneCanEnterWords(activeBarn?.name, judgedHorses.length < horses.length)}
        entryListState={entryListState}
        onRetryEntryList={() => void entryList.refetch()}
        selectedHorseId={chosenHorseId}
        selectedHorseNote={chosenHorseId ? <ActiveDisciplineTypes horseId={chosenHorseId} /> : null}
        onSelectedHorseIdChange={(horseId) => setPick({ horseId, heldBy: 'window' })}
        isSubmitting={enterCompetition.isPending}
        error={entryError}
        fieldData={fieldData ?? null}
        fieldLoading={fieldLoading}
      />
    </PageContainer>
  );
};

export default CompetitionBrowserPage;
