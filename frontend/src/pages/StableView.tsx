/**
 * StableView — Stable (roster browser at /stable)
 *
 * The player's horse roster: player info strip + tabbed horse grid with
 * medium-density cards (portrait + stats bars + trait chips + care strip).
 *
 * Design-system migration (Equoria-o5hub.20): renamed "My Stable" → "Stable"
 * per D-27 (DECISIONS.md §10); PageHeader + PageContainer replace the local
 * atmospheric hero; player info strip is a Surface panel; empty states use
 * the shared EmptyState; EQ renders via the canonical Currency component.
 */

import { useRef } from 'react';
import { Award, Grid3X3, List, Star, Users } from 'lucide-react';
import { useNavigate } from 'react-router';
import { CanonicalTabs } from '@/components/ui/game';
import { SkeletonBase } from '@/components/ui/SkeletonCard';
import { CardGrid } from '@/components/ui/CardGrid';
import { LoadingRegion } from '@/components/ui/state';
import { ErrorCard } from '@/components/ui/ErrorCard';
import { IconButton } from '@/components/ui/IconButton';
import { Input, Select } from '@/components/ui/form';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import EmptyState from '@/components/ui/EmptyState';
import { HorseCard } from '@/components/horse/HorseCard';
import { CustomBarnRail } from '@/components/horse/CustomBarnRail';
import { useHorses } from '../hooks/api/useHorses';
import { useProfile } from '../hooks/useAuth';
import { useTrainableRows } from '@/hooks/api/useTraining';
import { userMessageFor } from '@/lib/http/userMessage';
import { getXPProgressPercent } from '@/lib/xp-utils';
import { RosterFilters } from '@/components/horse/RosterFilters';
import { rosterViewNames, rosterViewSpent } from '@/hooks/useRosterArrival';
import { useRosterView } from '@/hooks/useRosterView';
import {
  getHorseCategory,
  horseMatchesRosterFilters,
  horseMatchesRosterSearch,
  horseSortOptions,
  noRosterFilters,
  rosterFiltersActive,
  sortHorses,
} from '@/lib/rosterOrder';
import { RosterArrivalNote } from './stable-roster/RosterArrivalNote';
import { RosterList } from './stable-roster/RosterList';
import { RosterPagination } from './stable-roster/RosterPagination';

/* ─── Skeleton card for loading state ─────────────────────────────────── */
function SkeletonHorseCard() {
  return <SkeletonBase className="h-64 rounded-[var(--radius-lg)]" />;
}

/* ─── Main StableView ─────────────────────────────────────────────────── */
const horsesPerPage = 12;

const StableView = () => {
  const navigate = useNavigate();
  const { data: horsesData, isLoading, isError, error, refetch } = useHorses();
  const { data: profileData } = useProfile();
  // Each card's training mark is the server's verdict (Equoria-k219j).
  const trainableOf = useTrainableRows(profileData?.user?.id);
  // Every choice on this page, kept in its link (Equoria-1sx3d.5).
  const view = useRosterView(horsesData);
  const { arrival, customBarnRoster, riderAssignments, search, openHorse } = view;
  const { selectedBarnId: selectedCustomBarnId, ownBarn: openBarn, barn: activeCategory } = view;
  const searchInput = useRef<HTMLInputElement>(null);
  const categoryTabs = useRef<HTMLDivElement>(null);
  const handleClearSearch = () => {
    view.setSearch('');
    searchInput.current?.focus();
  };

  const handleShowAll = () => {
    view.showAll();
    // The pressed button leaves with the note: hand focus to View All, the first
    // tab. The tab marked open is still the old one until the page redraws.
    const viewAll = categoryTabs.current?.querySelector<HTMLElement>('[role="tab"]');
    (viewAll ?? searchInput.current)?.focus();
  };

  // Each figure is UNKNOWN (null / NaN → "—") until its own query has loaded:
  // a failed or pending profile must not read as 0 EQ / level 1, nor a
  // pending roster as 0 horses (Equoria-rbso5, doctrine §4).
  const user = profileData?.user;
  const playerStats = {
    coins: typeof user?.money === 'number' ? user.money : Number.NaN,
    xp: typeof user?.xp === 'number' ? user.xp : null,
    level: typeof user?.level === 'number' ? user.level : null,
    horseCount: horsesData ? horsesData.length : null,
  };

  const xpPercent = playerStats.xp === null ? 0 : getXPProgressPercent(playerStats.xp);

  const searchTerm = search.trim();
  const showRosterControls = !isLoading && !isError && !!horsesData?.length;

  // Narrow and order the complete roster before slicing the visible page.
  const filtered = sortHorses(
    (arrival.horses ?? []).filter(
      (horse) =>
        (activeCategory === 'all' ||
          (selectedCustomBarnId !== null
            ? openBarn?.horses.some((barnHorse) => barnHorse.id === horse.id) === true
            : getHorseCategory(horse) === activeCategory)) &&
        horseMatchesRosterSearch(horse, search) &&
        horseMatchesRosterFilters(horse, view.filters, riderAssignments)
    ),
    view.portraitOrder
  );

  const renderHorseList = () => {
    if (isLoading || (!isError && view.isLoading)) {
      return (
        <LoadingRegion label="Loading horses">
          <CardGrid className="p-4">
            {[...Array(6)].map((_, i) => (
              <SkeletonHorseCard key={i} />
            ))}
          </CardGrid>
        </LoadingRegion>
      );
    }

    if (isError) {
      return (
        <ErrorCard
          title="Unable to Load Horses"
          message={userMessageFor(error).message}
          onRetry={() => refetch()}
        />
      );
    }

    if (arrival.view && arrival.error) {
      return (
        <ErrorCard
          title="Unable to Load This List"
          message={userMessageFor(arrival.error).message}
          onRetry={arrival.retry}
        />
      );
    }

    if (!filtered.length) {
      const stableIsEmpty = (horsesData?.length ?? 0) === 0;
      const isAll = activeCategory === 'all';
      const filtersOn = rosterFiltersActive(view.filters);

      // Genuinely-empty stable → first-use encouragement (only on the All tab,
      // one gold primary + one secondary action, D-08).
      if (stableIsEmpty && isAll) {
        return (
          <EmptyState
            variant="first-use"
            icon={<Star className="w-8 h-8" />}
            title="Your stable is empty"
            description="Buy your first horse to get started."
            primaryAction={{
              label: 'Browse Marketplace',
              onClick: () => navigate('/marketplace/horses'),
            }}
          />
        );
      }

      // A Stable Rounds list with nothing left: search and filters emptied nothing.
      const spentView = !stableIsEmpty && arrival.horses?.length === 0 ? arrival.view : null;
      const searched = !spentView && !!searchTerm;
      const narrowed = !spentView && filtersOn;
      // The list still has horses, so it is only this tab that has none of them.
      const onList = arrival.view && !stableIsEmpty ? (arrival.horses?.length ?? 0) : 0;
      const elsewhere =
        onList === 1
          ? 'The one horse on this list is waiting under View All.'
          : `All ${onList} horses on this list are waiting under View All.`;

      // On a Stable Rounds list an empty tab does not mean the stable has none.
      const onThisList =
        activeCategory === 'all'
          ? 'horses'
          : selectedCustomBarnId !== null
            ? 'horses from this barn'
            : activeCategory === 'retired'
              ? 'retired horses'
              : activeCategory;

      return (
        <EmptyState
          variant="filtered"
          icon={<Star className="w-8 h-8" />}
          title={
            searched
              ? 'No horses match your search'
              : narrowed
                ? 'No horses match these filters'
                : arrival.view
                  ? `No ${onThisList} on this list`
                  : selectedCustomBarnId !== null
                    ? `No horses in ${openBarn?.name ?? 'this barn'} yet`
                    : `No ${activeCategory} yet`
          }
          description={
            spentView
              ? rosterViewSpent[spentView]
              : searched || narrowed
                ? undefined
                : onList
                  ? elsewhere
                  : `You have no horses in this ${selectedCustomBarnId !== null ? 'barn' : 'category'} yet.`
          }
          secondaryAction={
            searched
              ? { label: 'Clear search', onClick: handleClearSearch }
              : narrowed
                ? { label: 'Clear filters', onClick: () => view.setFilters(noRosterFilters) }
                : undefined
          }
        />
      );
    }

    // Pagination — clamp page to valid range when tab filter changes result count
    const totalPages = Math.ceil(filtered.length / horsesPerPage);
    const safePage = view.page > totalPages ? 1 : view.page;
    const paginated = filtered.slice((safePage - 1) * horsesPerPage, safePage * horsesPerPage);

    return (
      <div className="p-4 space-y-4">
        {/* View toggle + count */}
        <div className="flex items-center justify-between">
          <p className="text-xs text-[var(--text-muted)]">
            {filtered.length} horse{filtered.length !== 1 ? 's' : ''}
            {totalPages > 1 && ` · Page ${safePage} of ${totalPages}`}
          </p>
          <div className="flex gap-1">
            {/* IconButton (D-07/D-09): canonical icon-only control with required aria-label */}
            <IconButton
              type="button"
              onClick={() => view.setMode('portrait')}
              className={
                view.mode === 'portrait'
                  ? 'bg-[var(--glass-glow)] text-[var(--gold-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }
              aria-label="Grid view"
              aria-pressed={view.mode === 'portrait'}
              icon={<Grid3X3 className="w-4 h-4" />}
            />
            <IconButton
              type="button"
              onClick={() => view.setMode('ledger')}
              className={
                view.mode === 'ledger'
                  ? 'bg-[var(--glass-glow)] text-[var(--gold-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }
              aria-label="List view"
              aria-pressed={view.mode === 'ledger'}
              icon={<List className="w-4 h-4" />}
            />
          </div>
        </div>

        {/* Grid or List view */}
        {view.mode === 'portrait' ? (
          <CardGrid>
            {paginated.map((horse) => (
              <HorseCard
                key={horse.id}
                horse={horse}
                trainable={trainableOf(horse.id)}
                onClick={() => openHorse(horse.id)}
              />
            ))}
          </CardGrid>
        ) : (
          <RosterList horses={paginated} trainableOf={trainableOf} onOpen={openHorse} />
        )}

        {totalPages > 1 && (
          <RosterPagination page={safePage} totalPages={totalPages} onPage={view.setPage} />
        )}
      </div>
    );
  };

  const tabs = [
    { value: 'all', label: 'View All', icon: <Star className="w-4 h-4" /> },
    { value: 'colts', label: 'Colts', icon: <Star className="w-4 h-4" /> },
    { value: 'fillies', label: 'Fillies', icon: <Star className="w-4 h-4" /> },
    { value: 'stallions', label: 'Stallions', icon: <Users className="w-4 h-4" /> },
    { value: 'mares', label: 'Mares', icon: <Users className="w-4 h-4" /> },
    { value: 'retired', label: 'Retired', icon: <Award className="w-4 h-4" /> },
  ].map((tab) => ({ ...tab, content: tab.value === activeCategory ? renderHorseList() : null }));

  return (
    <PageContainer variant="wide" padded={false} className="pb-8">
      {/* PageHeader (D-01): compact operational header — replaces the local
          atmospheric hero (ambient orbs + gradient divider removed). Title is
          "Stable" per D-27 (DECISIONS.md §10). */}
      <PageHeader
        title="Stable"
        subtitle="Your horse roster"
        metadata={
          /* Player Info Strip — Surface panel replaces the local glass recipe
             (page-local backdrop-filter removed per the single-blur rule). */
          <Surface
            variant="panel"
            className="flex items-center justify-between gap-4 px-4 py-3"
            data-testid="stable-player-info"
          >
            {/* EQ balance — canonical Currency component (DECISIONS.md §9) */}
            <Currency amount={playerStats.coins} variant="balance" />

            {/* XP + Level */}
            <div className="flex items-center gap-4">
              <div className="text-center">
                <p className="text-2xs text-[var(--text-secondary)] uppercase tracking-wide mb-1">
                  XP
                </p>
                {playerStats.xp !== null && (
                  <div className="w-24 h-1.5 rounded-full overflow-hidden bg-[var(--bg-twilight)]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${xpPercent}%`, background: 'var(--gold-primary)' }}
                    />
                  </div>
                )}
                <p className="text-xs text-role-primary mt-1">
                  {playerStats.xp === null ? '—' : playerStats.xp.toLocaleString()}
                </p>
              </div>
              <div className="text-center">
                <p className="text-2xs text-[var(--text-secondary)] uppercase tracking-wide">
                  Level
                </p>
                <p className="text-xl font-bold text-[var(--gold-primary)] font-[var(--font-body)]">
                  {playerStats.level ?? '—'}
                </p>
              </div>
            </div>

            {/* Horse count */}
            <div className="text-center">
              <p className="text-2xs text-[var(--text-secondary)] uppercase tracking-wide">
                Horses
              </p>
              <p className="text-xl font-bold text-[var(--gold-primary)] font-[var(--font-body)]">
                {playerStats.horseCount ?? '—'}
              </p>
            </div>
          </Surface>
        }
      />

      {/* Main content — tabbed horse grid */}
      <div className="mt-2">
        {arrival.view && horsesData?.length !== 0 && (
          <RosterArrivalNote
            name={rosterViewNames[arrival.view]}
            count={arrival.horses?.length ?? null}
            total={horsesData?.length ?? null}
            onShowAll={handleShowAll}
          />
        )}
        {customBarnRoster && customBarnRoster.slots > 0 && (
          <CustomBarnRail
            roster={customBarnRoster}
            selectedBarnId={selectedCustomBarnId}
            onSelectBarn={(barnId) => view.setBarn(`custom:${barnId}`)}
            onBarnDeleted={() => view.setBarn('all')}
          />
        )}
        <p className="sr-only" role="status">
          {showRosterControls &&
            arrival.horses &&
            !view.isLoading &&
            `${filtered.length} horse${filtered.length !== 1 ? 's' : ''} found`}
        </p>
        {showRosterControls && (
          <div className="flex flex-wrap gap-3 px-4 pb-3">
            <label className="grid min-w-48 flex-1 gap-1 text-sm text-role-secondary">
              Search horses
              <Input
                ref={searchInput}
                type="search"
                value={search}
                onChange={(event) => view.setSearch(event.target.value)}
              />
            </label>
            <label className="grid min-w-44 gap-1 text-sm text-role-secondary">
              Sort horses
              <Select
                value={view.portraitOrder}
                options={horseSortOptions}
                onChange={(event) => view.setPortraitOrder(event.target.value)}
              />
            </label>
          </div>
        )}
        {showRosterControls && (
          <RosterFilters
            horses={horsesData ?? []}
            assignments={riderAssignments}
            filters={view.filters}
            onChange={view.setFilters}
            open={view.refineOpen}
            onOpenChange={view.setRefineOpen}
          />
        )}
        <div ref={categoryTabs}>
          <CanonicalTabs tabs={tabs} value={activeCategory} onValueChange={view.setBarn} />
        </div>
        {selectedCustomBarnId !== null && renderHorseList()}
      </div>
    </PageContainer>
  );
};

export default StableView;
