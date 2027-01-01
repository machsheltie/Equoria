/**
 * RiderList Component — Rider Marketplace (Epic 9C — Story 9C-1)
 *
 * The riders for hire: one shared list, the same for every player (owner ruling
 * Q-DESK-873, 2026-12-18; Equoria-cs5sh.7).
 * - New riders and riders let go or left unpaid (owner rulings 2026-10-28 q153/q177) in
 *   one list, with no separate section (owner ruling 2026-10-29, q284, Equoria-hwboq)
 * - The server orders (Expert first), filters and pages the list
 * - One-click rider hiring, fee on the button (owner ruling 2026-10-28, q230): one week's
 *   pay, once (owner ruling 2026-10-22, Equoria-yw6w1)
 *
 * Design-system migration (Equoria-o5hub, world-services family): Surface
 * for panels/cards, form Select for filters, Currency for all money amounts,
 * canonical SectionLoading / ErrorState / EmptyState, semantic role tokens (no raw
 * palette / text-white/NN).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Users, AlertCircle, Wallet } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import RiderPersonalityBadge from './RiderPersonalityBadge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { actionMessageFor, hireRefusalCodes, hireRefused } from '@/lib/http/actionMessage';
import EmptyState from '@/components/ui/EmptyState';
import StaffJoinedSlip from '@/components/common/StaffJoinedSlip';
import { useFocusAfterHire } from '@/hooks/useFocusAfterHire';
import { useShowMore } from '@/hooks/useShowMore';
import { RefreshedListLine } from '@/components/common/RefreshedListLine';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import ReturningStaffCard from '@/components/common/ReturningStaffCard';
import { riderHireKey, useHireRiderFromPool, useRiderPool } from '@/hooks/api/useStaffPool';
import type { PoolRider } from '@/lib/api/staffPoolTypes';
import { staffLevelLabel, staffLevelOrder } from '@/lib/staffLevels';
import '@/styles/returningStaff.css';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

/** A refused hire from the shared list, beyond the shared hire copy. */
const poolHireRefused = {
  ...hireRefused,
  404: 'That rider has already left the hiring list.',
  409: 'Another stable hired that rider a moment ago.',
};

/** The sorts beside the server's own order, which is stars, high to low. */
const comparators: Record<string, (_a: PoolRider, _b: PoolRider) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  'rate-asc': (a, b) => a.weeklyRate - b.weeklyRate,
  'rate-desc': (a, b) => b.weeklyRate - a.weeklyRate,
};

/** A rider whose Hire was pressed, and where the card stood. */
type Pressed = { rider: PoolRider; index: number };

interface RiderListProps {
  /** The horse whose page sent the player here: a hire offers the way back to it. */
  backTo?: HorseToReturnTo;
}

const RiderList: React.FC<RiderListProps> = ({ backTo }) => {
  const { user } = useAuth();
  const [filterStarLevel, setFilterStarLevel] = useState<string>('all');
  const [filterPersonality, setFilterPersonality] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('stars');

  const pool = useRiderPool({
    level: filterStarLevel === 'all' ? undefined : filterStarLevel,
    personality: filterPersonality === 'all' ? undefined : filterPersonality,
  });
  const { hasNextPage, isFetching, isFetchNextPageError, showMore } = pool;

  const poolHire = useHireRiderFromPool();
  const queryClient = useQueryClient();
  // Also true for a hire started before the player left this page and came back.
  const hirePending = useIsMutatingNow(riderHireKey);
  // The last Hire click: its card shows "Hiring..." and any refusal.
  const [attempt, setAttempt] = useState<Pressed | null>(null);
  const [joined, setJoined] = useState<Pressed | null>(null);

  // Any other order needs every rider: the server's pages run from the most stars down.
  useEffect(() => {
    if (sortBy !== 'stars' && hasNextPage && !isFetching && !isFetchNextPageError) {
      void showMore();
    }
  }, [sortBy, hasNextPage, isFetching, isFetchNextPageError, showMore]);

  const riders = useMemo(() => {
    // Hires move the list between two page reads, so a rider can be on both: show it once.
    const byId = new Map<number, PoolRider>();
    for (const page of pool.data?.pages ?? []) {
      for (const rider of page.riders) byId.set(rider.id, rider);
    }
    const shown = [...byId.values()];
    const compare = comparators[sortBy];
    return compare ? shown.sort(compare) : shown;
  }, [pool.data, sortBy]);
  const total = pool.data?.pages[pool.data.pages.length - 1]?.total ?? 0;

  const refusal =
    poolHire.isError && attempt
      ? actionMessageFor(poolHire.error, poolHireRefused, hireRefusalCodes('rider'))
      : null;
  const listed = (id: number) => riders.some((r) => r.id === id);
  // Another player got there first: the card stays where it is, with the refusal in the
  // Hire button's place, until the player's next choice. The list may still name the rider
  // after its reload (let go again since): that choice makes them hirable again.
  const refusedStatus = poolHire.error?.statusCode;
  const taken = refusedStatus === 404 || refusedStatus === 409 ? attempt : null;
  // A hire still on its way, or refused, keeps its card even when a filter change leaves
  // the rider out, so its answer has somewhere to show (Equoria-srgmd).
  const held = poolHire.isPending || poolHire.isError ? attempt : null;
  const shown = [...riders];
  if (held && !listed(held.rider.id)) shown.splice(held.index, 0, held.rider);

  const leftIndex =
    joined && !listed(joined.rider.id) ? Math.min(joined.index, shown.length - 1) : null;
  const cardLeft = leftIndex !== null;
  const { listRef, nextNameRef } = useFocusAfterHire(cardLeft);
  // A failed next page swaps "Show More" for "Try Again", and a good read swaps them back.
  const pagerRef = useRef<HTMLButtonElement>(null);
  const [pressMore, moreDropped] = useShowMore(
    listRef,
    '.returning-staff__name',
    pool.data?.pages.map((page) => page.riders.map((rider) => rider.id)) ?? [],
    // The filters change the list inside the same element.
    { standInRef: pagerRef, listName: `${filterStarLevel} ${filterPersonality}` }
  );

  // A refusal belongs to the click that earned it; don't carry it to the next choice.
  // A hire still on its way keeps its card: its answer has yet to come.
  const clearAttempt = () => {
    if (hirePending) return;
    poolHire.reset();
    setAttempt(null);
    setJoined(null);
  };

  // One click hires, the weekly price on the button (q230).
  const handleHire = (rider: PoolRider) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: riderHireKey }) > 0) return;
    // Where the card will stand once this click has cleared an earlier refused card: its
    // place in the list itself. Only a kept card that the list lacks counts in `shown`.
    const at = riders.indexOf(rider);
    const index = at >= 0 ? at : shown.indexOf(rider);
    clearAttempt();
    setAttempt({ rider, index });
    poolHire.mutate(rider.id, {
      onSuccess: () => {
        setAttempt(null);
        setJoined({ rider, index });
      },
    });
  };

  const choose = (set: (_value: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    clearAttempt();
    set(e.target.value);
  };

  const showAllRiders = () => {
    setFilterStarLevel('all');
    setFilterPersonality('all');
  };
  const filtered = filterStarLevel !== 'all' || filterPersonality !== 'all';

  const cards = shown.map((rider, index) => (
    <ReturningStaffCard
      key={rider.id}
      testId={`returning-rider-${rider.id}`}
      name={rider.name}
      starLevel={rider.starLevel}
      personality={<RiderPersonalityBadge personality={rider.personality} size="sm" />}
      growth={rider.growth}
      bio={rider.bio}
      weeklyPrice={rider.weeklyRate}
      affordable={(user?.money ?? 0) >= rider.weeklyRate}
      hiring={poolHire.isPending && attempt?.rider.id === rider.id}
      disabled={hirePending}
      onHire={() => handleHire(rider)}
      errorMessage={attempt?.rider.id === rider.id ? refusal : null}
      taken={taken?.rider.id === rider.id}
      nameRef={index === leftIndex ? nextNameRef : undefined}
      entryId={rider.id}
    />
  ));

  // Where the hired card stood, a slip says so, where the player is looking. Screen readers
  // hear the status line below instead (Equoria-00yz6).
  if (joined && cardLeft) {
    cards.splice(
      joined.index,
      0,
      <StaffJoinedSlip
        key={joined.rider.id}
        name={joined.rider.name}
        words="Joined your riders."
        backTo={backTo}
      />
    );
  }

  const grid = (
    <div data-testid="rider-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {cards}
    </div>
  );

  return (
    <main role="main" aria-label="Rider marketplace" data-testid="rider-list" className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="type-section-heading">Rider Marketplace</h2>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5">
          Hire riders to compete with your horses
        </p>
      </div>

      {/* User Balance */}
      {user && (
        <Surface variant="subtle" className="returning-staff__balance">
          <div className="flex items-center gap-2 text-[var(--text-secondary)]">
            <Wallet className="w-4 h-4 text-[var(--gold-primary)]" aria-hidden="true" />
            <span>Your Balance</span>
          </div>
          <Currency amount={user.money ?? 0} variant="balance" className="text-base" />
        </Surface>
      )}

      {/* Owner rulings 2026-10-28/29 (q160, q282, q283): every new rider is a Rookie whose
          strengths and weaknesses, disciplines included, show only as it grows. */}
      <div className="returning-staff__notice">
        Every player sees these same riders. When a new rider is hired, another new one takes their
        place. Each Monday, new riders who have waited a week or more move on and others arrive.
        Every new rider starts as a Rookie. What they are good at, disciplines included, shows
        itself as they ride in shows and climb the levels.
      </div>

      {/* Filters */}
      <Surface
        variant="panel"
        data-testid="rider-filters"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <div>
          <label htmlFor="star-level-filter" className="type-label block mb-1.5">
            Level
          </label>
          <Select
            id="star-level-filter"
            data-testid="star-level-filter"
            value={filterStarLevel}
            onChange={choose(setFilterStarLevel)}
            className="w-full"
          >
            <option value="all">All Levels</option>
            {staffLevelOrder.map((level) => (
              <option key={level} value={level}>
                {staffLevelLabel(level)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="personality-filter" className="type-label block mb-1.5">
            Personality
          </label>
          <Select
            id="personality-filter"
            data-testid="personality-filter"
            value={filterPersonality}
            onChange={choose(setFilterPersonality)}
            className="w-full"
          >
            <option value="all">All Personalities</option>
            <option value="daring">Daring</option>
            <option value="methodical">Methodical</option>
            <option value="intuitive">Intuitive</option>
            <option value="competitive">Competitive</option>
          </Select>
        </div>
        <div>
          <label htmlFor="sort-select" className="type-label block mb-1.5">
            Sort By
          </label>
          <Select
            id="sort-select"
            data-testid="sort-select"
            value={sortBy}
            onChange={choose(setSortBy)}
            className="w-full"
          >
            <option value="stars">Stars (High → Low)</option>
            <option value="name">Name</option>
            <option value="rate-asc">Rate (Low → High)</option>
            <option value="rate-desc">Rate (High → Low)</option>
          </Select>
        </div>
      </Surface>

      {/* Rider Grid */}
      <div ref={listRef} tabIndex={-1} data-testid="rider-marketplace">
        {pool.isPending ? (
          <SectionLoading label="Loading rider marketplace" minHeight="192px" />
        ) : !pool.data ? (
          <>
            <ErrorState
              title="Error Loading Marketplace"
              message={userMessageFor(pool.error).message}
              retry={{ label: 'Retry', onClick: () => void pool.refetch() }}
            />
            {/* The answer of a hire still shows when this list fails (Equoria-srgmd). */}
            {cards.length > 0 && grid}
          </>
        ) : cards.length === 0 ? (
          <EmptyState
            variant="no-results"
            icon={<Users className="w-8 h-8" aria-hidden="true" />}
            title="No Riders Available"
            description={
              filtered
                ? 'No rider waiting for hire fits those choices.'
                : 'No riders are waiting for hire right now.'
            }
            primaryAction={
              filtered ? { label: 'Show All Riders', onClick: showAllRiders } : undefined
            }
          />
        ) : (
          grid
        )}

        {pool.data && pool.isError && (
          <div data-testid="rider-pool-error" className="returning-staff__pager">
            <InlineError
              message={
                isFetchNextPageError
                  ? "More riders didn't load."
                  : "The newest list of riders didn't load."
              }
            />
            <Button
              type="button"
              variant="secondary"
              ref={pagerRef}
              onClick={(event) => {
                if (isFetchNextPageError) pressMore(event.currentTarget, showMore());
                else void pool.refetch();
              }}
            >
              Try Again
            </Button>
          </div>
        )}
        {hasNextPage && !pool.isError && (
          <div className="returning-staff__pager">
            <p className="returning-staff__more">
              Showing {riders.length} of {total} riders.
            </p>
            <Button
              type="button"
              variant="secondary"
              ref={pagerRef}
              onClick={(event) => pressMore(event.currentTarget, showMore())}
              pending={isFetching}
              // The keyboard stays here while it loads (Equoria-r4j5y).
              keepFocusWhilePending
            >
              Show More
            </Button>
            <RefreshedListLine shown={moreDropped} />
          </div>
        )}
      </div>

      <p role="status" className="returning-staff__announcement">
        {joined ? `${joined.rider.name} has joined your riders.` : ''}
      </p>

      {/* Low balance warning */}
      {user && (user.money ?? 0) < 5000 && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-[var(--radius-md)] bg-[var(--role-warning-bg)] border border-[var(--role-warning-border)] text-sm text-[var(--role-warning-text)]">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p>Low balance — hiring a rider takes one week's pay up front.</p>
        </div>
      )}
    </main>
  );
};

export default RiderList;
