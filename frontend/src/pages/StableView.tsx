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

import { useRef, useState } from 'react';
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
import { CareChip } from '@/components/common/CareChip';
import { careChipStatus, trainingCooldownChip } from '@/lib/utils/care-status-utils';
import { getHorseImage } from '@/lib/breed-images';
import { useHorses } from '../hooks/api/useHorses';
import { useProfile } from '../hooks/useAuth';
import { userMessageFor } from '@/lib/http/userMessage';
import { getXPProgressPercent } from '@/lib/xp-utils';
import { isFemaleHorseSex, isMaleHorseSex } from '@/lib/utils';
import { retirementAgeYears } from '@/lib/horseAgePolicy';
import type { HorseCardData } from '@/lib/api-client';
import type { SimpleHorseStats } from '@/lib/api/types';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { useRiderAssignments } from '@/hooks/api/useRiders';
import {
  RosterFilters,
  horseMatchesRosterFilters,
  noRosterFilters,
  rosterFiltersActive,
} from '@/components/horse/RosterFilters';
import { rosterViewNames, rosterViewSpent, useRosterArrival } from '@/hooks/useRosterArrival';
import { RosterArrivalNote } from './stable-roster/RosterArrivalNote';
import { RosterPagination } from './stable-roster/RosterPagination';

/** Resolve a stat from the horse's flat stat columns — used by list view's top-stat reducer. */
function getStat(horse: HorseCardData, stat: keyof SimpleHorseStats): number {
  return horse[stat] ?? 0;
}

/* ─── Helpers ────────────────────────────────────────────────────────── */

/**
 * Determine horse category from age + sex.
 *
 * Equoria-gxcxs: the canonical sex vocabulary is Stallion/Mare/Colt/Filly
 * (backend/constants/schema.mjs HORSE_SEX). A colt becomes a stallion and a
 * filly a mare at 3 (Equoria-wa1ze). Match the sex GROUP, not the exact word,
 * and let age pick the tab, so no horse drops into 'unknown' (invisible on
 * every tab) — a filly is a young mare and a colt a young stallion.
 */
function getHorseCategory(horse: HorseCardData): string {
  const age = horse.ageYears;
  const sex = horse.sex;
  if (age >= retirementAgeYears) return 'retired';
  if (isMaleHorseSex(sex)) return age < 3 ? 'colts' : 'stallions';
  if (isFemaleHorseSex(sex)) return age < 3 ? 'fillies' : 'mares';
  return 'unknown';
}

const horseNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const horseSortOptions = [
  { value: 'roster', label: 'Roster order' },
  { value: 'name-asc', label: 'Name A–Z' },
  { value: 'name-desc', label: 'Name Z–A' },
  { value: 'youngest', label: 'Youngest first' },
  { value: 'oldest', label: 'Oldest first' },
];

function foldHorseSearchText(value: string): string {
  // Uppercasing expands sharp s and unifies both forms of Greek sigma.
  // Keep dotless i distinct and unify the two capital-only variants.
  return value
    .normalize()
    .replace(/[^ı]+/gu, (part) => part.toUpperCase())
    .replace(/ẞ/g, 'SS')
    .replace(/ϴ/g, 'Θ')
    .normalize();
}

function sortHorses(horses: HorseCardData[], order: string) {
  switch (order) {
    case 'name-asc':
      return horses.sort((a, b) => horseNameCollator.compare(a.name, b.name));
    case 'name-desc':
      return horses.sort((a, b) => horseNameCollator.compare(b.name, a.name));
    case 'youngest':
      return horses.sort((a, b) => a.ageYears - b.ageYears);
    case 'oldest':
      return horses.sort((a, b) => b.ageYears - a.ageYears);
    default:
      return horses;
  }
}

/* ─── Skeleton card for loading state ─────────────────────────────────── */
function SkeletonHorseCard() {
  return <SkeletonBase className="h-64 rounded-[var(--radius-lg)]" />;
}

/* ─── Main StableView ─────────────────────────────────────────────────── */
const horsesPerPage = 12;

const StableView = () => {
  const navigate = useNavigate();
  const { data: horsesData, isLoading, isError, error, refetch } = useHorses();
  const { data: customBarnRoster } = useCustomBarns();
  const { data: profileData } = useProfile();
  const { data: riderAssignments } = useRiderAssignments();
  const [rosterFilters, setRosterFilters] = useState(noRosterFilters);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    const stored = localStorage.getItem('stableViewMode');
    return stored === 'grid' || stored === 'list' ? stored : 'grid';
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('roster');
  const searchInput = useRef<HTMLInputElement>(null);
  // Opened from a Stable Rounds line: only the horses that line counts.
  const arrival = useRosterArrival(horsesData);
  const categoryTabs = useRef<HTMLDivElement>(null);
  const handleSearchChange = (value: string) => {
    setSearch(value);
    setCurrentPage(1);
  };
  const handleClearSearch = () => {
    handleSearchChange('');
    searchInput.current?.focus();
  };
  const handleFiltersChange = (next: typeof noRosterFilters) => {
    setRosterFilters(next);
    setCurrentPage(1);
  };
  const handleSortChange = (value: string) => {
    setSortOrder(value);
    setCurrentPage(1);
  };
  // The page number belongs to one category: switching category starts at its
  // first page (Equoria-t1vz2), so Next never steps from another tab's page.
  const [activeCategory, setActiveCategory] = useState('all');
  const selectedCustomBarnId = activeCategory.startsWith('custom:')
    ? Number(activeCategory.slice('custom:'.length))
    : null;
  const handleCategoryChange = (category: string) => {
    setActiveCategory(category);
    setCurrentPage(1);
  };

  const handleShowAll = () => {
    arrival.showAll();
    setCurrentPage(1);
    // The pressed button leaves with the note: hand focus to the open tab.
    const openTab = categoryTabs.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    (openTab ?? searchInput.current)?.focus();
  };

  const handleViewChange = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    localStorage.setItem('stableViewMode', mode);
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
  const foldedSearch = foldHorseSearchText(searchTerm);
  const showRosterControls = !isLoading && !isError && !!horsesData?.length;

  // Narrow and order the complete roster before slicing the visible page.
  const filtered = sortHorses(
    (arrival.horses ?? []).filter(
      (horse) =>
        (activeCategory === 'all' ||
          (selectedCustomBarnId !== null
            ? customBarnRoster?.barns
                .find((barn) => barn.id === selectedCustomBarnId)
                ?.horses.some((barnHorse) => barnHorse.id === horse.id) === true
            : getHorseCategory(horse) === activeCategory)) &&
        (!foldedSearch || foldHorseSearchText(horse.name).includes(foldedSearch)) &&
        horseMatchesRosterFilters(horse, rosterFilters, riderAssignments)
    ),
    sortOrder
  );

  const renderHorseList = () => {
    if (isLoading || (!isError && arrival.isLoading)) {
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
      const filtersOn = rosterFiltersActive(rosterFilters);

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
                  : `No ${activeCategory} yet`
          }
          description={
            spentView
              ? rosterViewSpent[spentView]
              : searched || narrowed
                ? undefined
                : onList
                  ? elsewhere
                  : 'You have no horses in this category yet.'
          }
          secondaryAction={
            searched
              ? { label: 'Clear search', onClick: handleClearSearch }
              : narrowed
                ? { label: 'Clear filters', onClick: () => handleFiltersChange(noRosterFilters) }
                : undefined
          }
        />
      );
    }

    // Pagination — clamp page to valid range when tab filter changes result count
    const totalPages = Math.ceil(filtered.length / horsesPerPage);
    const safePage = currentPage > totalPages ? 1 : currentPage;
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
              onClick={() => handleViewChange('grid')}
              className={
                viewMode === 'grid'
                  ? 'bg-[var(--glass-glow)] text-[var(--gold-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              icon={<Grid3X3 className="w-4 h-4" />}
            />
            <IconButton
              type="button"
              onClick={() => handleViewChange('list')}
              className={
                viewMode === 'list'
                  ? 'bg-[var(--glass-glow)] text-[var(--gold-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              icon={<List className="w-4 h-4" />}
            />
          </div>
        </div>

        {/* Grid or List view */}
        {viewMode === 'grid' ? (
          <CardGrid>
            {paginated.map((horse) => (
              <HorseCard
                key={horse.id}
                horse={horse}
                onClick={() => navigate(`/horses/${horse.id}`)}
              />
            ))}
          </CardGrid>
        ) : (
          <div className="space-y-1">
            {/* List header */}
            <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2 px-3 py-2 text-2xs text-[var(--text-secondary)] uppercase tracking-wider font-medium border-b border-[var(--glass-border)]">
              <span>Horse</span>
              <span>Top Stat</span>
              <span>Status</span>
              <span>Cooldown</span>
            </div>
            {paginated.map((horse) => {
              const allStats: (keyof SimpleHorseStats)[] = [
                'speed',
                'agility',
                'stamina',
                'precision',
                'strength',
                'intelligence',
                'balance',
                'flexibility',
                'obedience',
                'focus',
              ];
              const topStat = allStats.reduce(
                (best, stat) => {
                  const val = getStat(horse, stat);
                  return val > best.value ? { label: stat, value: val } : best;
                },
                { label: '', value: 0 }
              );
              const cooldown = trainingCooldownChip(horse.trainingCooldown);
              return (
                <button
                  key={horse.id}
                  type="button"
                  onClick={() => navigate(`/horses/${horse.id}`)}
                  className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-2 px-3 py-2.5 items-center text-left rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--glass-glow)] cursor-pointer border border-transparent hover:border-[var(--glass-border)]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <img
                      src={getHorseImage(horse.imageUrl, horse.breed)}
                      alt=""
                      className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/images/horse-placeholder.png';
                      }}
                    />
                    <span className="truncate text-sm text-[var(--text-primary)] font-medium">
                      {horse.name}
                    </span>
                  </span>
                  <span className="text-sm text-[var(--text-primary)] capitalize">
                    {topStat.label ? `${topStat.label} ${topStat.value}` : '—'}
                  </span>
                  <span className="flex gap-1 text-xs">
                    <CareChip label="Fed" status={careChipStatus(horse.lastFedDate, 1, 3)} />
                    <CareChip label="Shod" status={careChipStatus(horse.lastShod, 7, 14)} />
                    <CareChip label={cooldown.label} status={cooldown.status} />
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {cooldown.status === 'warn' ? 'On cooldown' : 'Ready'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <RosterPagination page={safePage} totalPages={totalPages} onPage={setCurrentPage} />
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
            onSelectBarn={(barnId) => handleCategoryChange(`custom:${barnId}`)}
            onBarnDeleted={() => handleCategoryChange('all')}
          />
        )}
        <p className="sr-only" role="status">
          {showRosterControls &&
            arrival.horses &&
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
                onChange={(event) => handleSearchChange(event.target.value)}
              />
            </label>
            <label className="grid min-w-44 gap-1 text-sm text-role-secondary">
              Sort horses
              <Select
                value={sortOrder}
                options={horseSortOptions}
                onChange={(event) => handleSortChange(event.target.value)}
              />
            </label>
          </div>
        )}
        {showRosterControls && (
          <RosterFilters
            horses={horsesData ?? []}
            assignments={riderAssignments}
            filters={rosterFilters}
            onChange={handleFiltersChange}
          />
        )}
        <div ref={categoryTabs}>
          <CanonicalTabs tabs={tabs} value={activeCategory} onValueChange={handleCategoryChange} />
        </div>
        {selectedCustomBarnId !== null && renderHorseList()}
      </div>
    </PageContainer>
  );
};

export default StableView;
