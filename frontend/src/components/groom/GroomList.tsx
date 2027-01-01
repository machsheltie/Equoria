/**
 * GroomList Component
 *
 * Groom marketplace interface providing:
 * - Marketplace groom listing with filtering and sorting capabilities
 * - One-click groom hiring, fee on the button (owner ruling 2026-10-28, q230)
 * - Marketplace refresh: free daily, or paid in one click with the fee on the button
 * - Grooms back for hire (released or unpaid grooms, owner rulings 2026-10-28 q153/q177)
 *   in the same list as the new grooms, filtered and sorted with them, with no separate
 *   section (owner ruling 2026-10-29, q284, Equoria-hwboq)
 * - Responsive design with mobile and desktop layouts
 * - Real-time data updates using React Query
 * - Accessibility support with ARIA labels and keyboard navigation
 * - Error handling and loading states
 *
 * Design-system migration (Equoria-o5hub, world-services family): Surface
 * for panels/cards, form Select for filters (replaces celestial-input),
 * Currency for all money amounts (no USD formatting), canonical
 * SectionLoading / ErrorState, semantic role tokens.
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { formatTime } from '@/lib/formatDate';
import { useQueryClient } from '@tanstack/react-query';
import { Users, RefreshCw, Clock, AlertCircle, Wallet } from 'lucide-react';
import {
  groomKeys,
  useGroomMarketplace,
  useHireGroom,
  useRefreshMarketplace,
} from '../../hooks/api/useGrooms';
import { useAuth } from '../../contexts/AuthContext';
import { MarketplaceGroom, MarketplaceData } from '../../lib/api-client';
import GroomOfferCard from './GroomOfferCard';
import { compareEntries, entryKey, type GroomEntry } from './groomHireList';
import GroomPersonalityBadge from './GroomPersonalityBadge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import {
  actionMessageFor,
  hireRefusalCodes,
  hireRefused,
  refreshRefused,
  priceChangedCopy,
} from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';
import StaffJoinedSlip from '@/components/common/StaffJoinedSlip';
import { useFocusAfterHire } from '@/hooks/useFocusAfterHire';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import ListReloadNotice from '@/components/common/ListReloadNotice';
import ReturningStaffCard from '@/components/common/ReturningStaffCard';
import { useGroomPool, useHireGroomFromPool } from '@/hooks/api/useStaffPool';
import type { PoolGroom } from '@/lib/api/staffPoolTypes';
import { staffLevelLabel, staffLevelOrder } from '@/lib/staffLevels';
import '@/styles/returningStaff.css';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

// Owner rulings 2026-10-28 (q226, q228): a groom costs their star level's price per
// week, however many horses; hiring charges that one week. The server sends it as
// weeklyFee on every offer.
const calculateHiringCost = (groom: MarketplaceGroom): number => groom.weeklyFee;

/** A refused hire of a groom back for hire, beyond the shared hire copy. */
const poolHireRefused = {
  ...hireRefused,
  404: 'That groom has already left the hiring list.',
  409: 'Another stable hired that groom a moment ago.',
};

interface GroomListProps {
  // Optional data props for testing (NO MOCKING)
  marketplaceData?: MarketplaceData;
  /** The horse whose page sent the player here: a hire offers the way back to it. */
  backTo?: HorseToReturnTo;
  /** A groom just given that horse: when they are the one just hired, the slip says so. */
  lookingAfter?: { groomId: number; horseName: string } | null;
}

/** A groom just hired, and where their card stood. */
type Joined = { key: string; name: string; groomId?: number; index: number };

const GroomList: React.FC<GroomListProps> = ({
  marketplaceData: propMarketplaceData,
  backTo,
  lookingAfter,
}) => {
  const { user } = useAuth();
  // The groom the last Hire click was for: its card shows "Processing..." and any refusal.
  const [selectedGroom, setSelectedGroom] = useState<MarketplaceGroom | null>(null);
  const [filterStarLevel, setFilterStarLevel] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name');
  const [layout, setLayout] = useState<'mobile' | 'desktop'>('desktop');

  // Detect screen size for responsive layout
  useEffect(() => {
    const handleResize = () => {
      setLayout(window.innerWidth < 768 ? 'mobile' : 'desktop');
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Only fetch if not provided as props
  const marketplaceQuery = useGroomMarketplace({ enabled: !propMarketplaceData });

  // Use provided data or fetched data
  const marketplaceData = propMarketplaceData || marketplaceQuery.data;
  const marketplaceLoading = !propMarketplaceData && marketplaceQuery.isPending;
  const marketplaceError = !propMarketplaceData ? marketplaceQuery.error : null;

  // Hire groom mutation
  const hireMutation = useHireGroom();

  // Refresh marketplace mutation
  const refreshMutation = useRefreshMarketplace();

  // Grooms back for hire share the list (q284). Their load never holds up the new grooms.
  const pool = useGroomPool();
  const poolHire = useHireGroomFromPool();
  // The returning groom the last Hire click was for: its card shows "Hiring..." and any refusal.
  const [poolAttempt, setPoolAttempt] = useState<PoolGroom | null>(null);
  const [joined, setJoined] = useState<Joined | null>(null);
  // Either kind of hire on its way switches every Hire button off, and a refresh its button.
  // Both are also true for one started before the player left this page and came back.
  const queryClient = useQueryClient();
  const hirePending = useIsMutatingNow(groomKeys.hire());
  const refreshing = useIsMutatingNow(groomKeys.refresh());
  // Asked of the cache, not the last render: a second press can come before the redraw.
  const running = (mutationKey: readonly unknown[]) => queryClient.isMutating({ mutationKey }) > 0;

  // One message for whichever list failed to load. It never says that grooms are missing
  // while they are on screen (Equoria-srgmd).
  let loadProblem: string | null = null;
  if (marketplaceError) loadProblem = "The newest list of grooms didn't load.";
  else if (pool.isError) {
    loadProblem = pool.data
      ? "The newest grooms back for hire didn't load."
      : "The grooms back for hire didn't load.";
  }
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reloadLists = async () => {
    const answers = await Promise.all([
      marketplaceError ? marketplaceQuery.refetch() : null,
      pool.isError ? pool.refetch() : null,
    ]);
    return !answers.some((answer) => answer?.isError);
  };

  // Another stable got there first: the card stays, with the refusal in the Hire button's
  // place, until the player's next choice, whatever the reloaded list says (Equoria-00yz6).
  const refusedStatus = poolHire.error?.statusCode;
  const taken = refusedStatus === 404 || refusedStatus === 409 ? poolAttempt : null;
  // A hire still on its way, or refused, keeps its card even when a filter change leaves
  // the groom out, so its answer has somewhere to show (Equoria-srgmd).
  const held = poolHire.isPending || poolHire.isError ? poolAttempt : null;
  const heldOffer = hireMutation.isPending || hireMutation.isError ? selectedGroom : null;
  const onOffer = (groom: MarketplaceGroom) =>
    (marketplaceData?.grooms ?? []).some((g) => g.marketplaceId === groom.marketplaceId);

  // Filter and sort the new grooms and the grooms back for hire together
  const { shown, listed } = useMemo(() => {
    let filtered: GroomEntry[] = [
      ...(marketplaceData?.grooms || []).map((groom) => ({ kind: 'offer' as const, groom })),
      ...(pool.data?.grooms ?? []).map((groom) => ({ kind: 'returning' as const, groom })),
    ];

    // Apply filters
    if (filterStarLevel !== 'all') {
      filtered = filtered.filter((e) => e.groom.starLevel === filterStarLevel);
    }
    const inList = new Set(filtered.map(entryKey));
    const kept: GroomEntry[] = [
      ...(held ? [{ kind: 'returning' as const, groom: held }] : []),
      ...(heldOffer ? [{ kind: 'offer' as const, groom: heldOffer }] : []),
    ];
    filtered.push(...kept.filter((e) => !inList.has(entryKey(e))));

    // Apply sorting
    filtered.sort(compareEntries(sortBy));

    return { shown: filtered, listed: filtered.filter((e) => inList.has(entryKey(e))) };
  }, [marketplaceData, pool.data, filterStarLevel, sortBy, held, heldOffer]);

  const leftIndex =
    joined && !listed.some((e) => entryKey(e) === joined.key)
      ? Math.min(joined.index, shown.length - 1)
      : null;
  const cardLeft = leftIndex !== null;
  const { listRef, nextNameRef } = useFocusAfterHire(cardLeft);

  // A refusal belongs to the click that earned it; don't carry it to the next choice.
  // A hire still on its way keeps its card: its answer has yet to come.
  const clearAttempt = () => {
    if (hirePending) return;
    hireMutation.reset();
    poolHire.reset();
    setSelectedGroom(null);
    setPoolAttempt(null);
    setJoined(null);
  };

  const choose = (set: (_value: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    clearAttempt();
    set(e.target.value);
  };

  // Where the card will stand once this click has cleared an earlier refused card: its
  // place in the list itself. Only a kept card that the list lacks counts in `shown`.
  const placeOf = (entry: GroomEntry) => {
    const isEntry = (e: GroomEntry) => entryKey(e) === entryKey(entry);
    const at = listed.findIndex(isEntry);
    return { key: entryKey(entry), index: at >= 0 ? at : shown.findIndex(isEntry) };
  };

  // One click hires a groom back for hire, the weekly price on the button (q230).
  const handlePoolHire = (groom: PoolGroom) => {
    if (running(groomKeys.hire())) return;
    const place = placeOf({ kind: 'returning', groom });
    clearAttempt();
    setPoolAttempt(groom);
    poolHire.mutate(groom.id, {
      onSuccess: () => {
        setPoolAttempt(null);
        setJoined({ ...place, name: groom.name, groomId: groom.id });
      },
    });
  };

  // Check if user can afford groom
  const canAffordGroom = (groom: MarketplaceGroom) => {
    if (!user) return false;
    return (user.money || 0) >= calculateHiringCost(groom);
  };

  // Owner ruling 2026-10-28 (q230): one click hires; the fee is on the button.
  const handleHireClick = (groom: MarketplaceGroom) => {
    if (running(groomKeys.hire())) return;
    const place = placeOf({ kind: 'offer', groom });
    clearAttempt();
    setSelectedGroom(groom);
    hireMutation.mutate(groom.marketplaceId, {
      onSuccess: (data) => {
        setSelectedGroom(null);
        setJoined({
          ...place,
          name: `${groom.firstName} ${groom.lastName}`,
          groomId: data?.groom?.id,
        });
      },
    });
  };

  // Refresh the marketplace in one click, the fee on the button (owner rulings
  // 2026-10-26 "no receipts", q230 one-click; Equoria-1qf9n). A free refresh
  // sends force:false; a paid one sends force:true. Old contract: a paid
  // refresh opened a confirmation dialog first.
  const isFreeRefresh = Boolean(marketplaceData?.canRefreshFree);
  // The browser drops the keyboard's place when the pressed button is switched off. A keyboard
  // press gets it back when the refresh is over; a mouse press never leaves it on this button,
  // where a later Space or Enter would pay again (Equoria-4ixyu.2).
  const pressedRefresh = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const button = pressedRefresh.current;
    if (refreshing || !button) return;
    pressedRefresh.current = null;
    // Never take it from something the player has moved to since.
    if (document.activeElement === document.body) button.focus({ preventScroll: true });
  }, [refreshing]);

  const handleRefresh = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (running(groomKeys.refresh())) return;
    // A click made by Enter or Space counts no mouse clicks (detail 0); a mouse or a tap does.
    const byKeyboard = event.detail === 0;
    pressedRefresh.current = byKeyboard ? event.currentTarget : null;
    if (!byKeyboard) event.currentTarget.blur();
    clearAttempt();
    refreshMutation.mutate(isFreeRefresh ? undefined : marketplaceData?.refreshCost);
  };
  const refreshLabel = isFreeRefresh ? (
    <span>Free Refresh Available</span>
  ) : (
    <span className="inline-flex items-center gap-1">
      Refresh (<Currency amount={marketplaceData?.refreshCost ?? 0} />)
    </span>
  );

  if (marketplaceLoading && !propMarketplaceData) {
    return (
      <div data-testid="groom-list">
        <SectionLoading label="Loading marketplace" minHeight="256px" />
      </div>
    );
  }

  // A failed reload keeps the list already on screen, and with it the answer of a hire
  // (Equoria-srgmd).
  if (marketplaceError && !marketplaceData) {
    return (
      <div data-testid="groom-list">
        <ErrorState
          title="Error Loading Marketplace"
          message={userMessageFor(marketplaceError).message}
          retry={{ label: 'Retry', onClick: () => void marketplaceQuery.refetch() }}
        />
      </div>
    );
  }

  const joinedToo =
    joined && lookingAfter && joined.groomId === lookingAfter.groomId
      ? ` and now looks after ${lookingAfter.horseName}`
      : '';
  const cards = shown.map((entry, index) => {
    const nameRef = index === leftIndex ? nextNameRef : undefined;
    if (entry.kind === 'returning') {
      const returning = entry.groom;
      return (
        <ReturningStaffCard
          key={`returning-${returning.id}`}
          testId={`returning-groom-${returning.id}`}
          name={returning.name}
          starLevel={returning.starLevel}
          personality={<GroomPersonalityBadge personality={returning.personality} />}
          growth={returning.growth}
          bio={returning.bio}
          weeklyPrice={returning.weeklyFee}
          affordable={(user?.money ?? 0) >= returning.weeklyFee}
          hiring={poolHire.isPending && poolAttempt?.id === returning.id}
          disabled={hirePending}
          onHire={() => handlePoolHire(returning)}
          errorMessage={
            poolHire.isError && poolAttempt?.id === returning.id
              ? actionMessageFor(
                  poolHire.error,
                  poolHireRefused,
                  hireRefusalCodes('groom', poolHire.error)
                )
              : null
          }
          taken={taken?.id === returning.id}
          nameRef={nameRef}
        />
      );
    }
    const groom = entry.groom;
    const attempted = selectedGroom?.marketplaceId === groom.marketplaceId;
    return (
      <GroomOfferCard
        key={groom.marketplaceId}
        groom={groom}
        affordable={canAffordGroom(groom)}
        hiring={hireMutation.isPending && attempted}
        disabled={hirePending}
        onHire={() => handleHireClick(groom)}
        errorMessage={
          hireMutation.isError && attempted
            ? actionMessageFor(
                hireMutation.error,
                hireRefused,
                hireRefusalCodes('groom', hireMutation.error)
              )
            : null
        }
        gone={hireMutation.isError && attempted && !onOffer(groom)}
        nameRef={nameRef}
      />
    );
  });
  // Where the hired card stood, a slip says so. Screen readers hear the status line.
  if (joined && cardLeft) {
    cards.splice(
      joined.index,
      0,
      <StaffJoinedSlip
        key={`joined-${joined.key}`}
        name={joined.name}
        words={`Joined your grooms${joinedToo}.`}
        backTo={backTo}
      />
    );
  }

  return (
    <main
      role="main"
      aria-label="Groom marketplace"
      data-testid="groom-list"
      data-layout={layout}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="type-section-heading returning-staff__heading mb-2"
          >
            Groom Marketplace
          </h2>
          <p className="text-[var(--text-secondary)]">
            Hire professional grooms to care for your horses
          </p>
        </div>

        {/* Refresh Button */}
        <Button
          data-testid="refresh-button"
          variant="secondary"
          onClick={handleRefresh}
          disabled={refreshing}
          className="mt-4 lg:mt-0"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {refreshLabel}
        </Button>
      </div>

      {/* A refused refresh says why beside the button (owner ruling q161). */}
      {refreshMutation.isError && (
        <div data-testid="refresh-error" className="-mt-3 lg:text-right">
          <InlineError
            message={actionMessageFor(refreshMutation.error, refreshRefused, priceChangedCopy)}
          />
        </div>
      )}

      {/* So does a list that failed to load, where Refresh was pressed (Equoria-srgmd). */}
      <ListReloadNotice
        testId="groom-load-error"
        message={loadProblem}
        failure={marketplaceQuery.errorUpdatedAt + pool.errorUpdatedAt}
        onRetry={reloadLists}
        placeRef={headingRef}
      />

      {/* User Info & Refresh Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {marketplaceData?.nextFreeRefresh && (
          <div className="returning-staff__notice">
            <Clock className="returning-staff__notice-icon" aria-hidden="true" />
            <span>
              {/* Equoria-2dnd2: shared util (guard; normalized to "3:04 PM", was h:m:s). */}
              Next free refresh: {formatTime(marketplaceData.nextFreeRefresh)}
            </span>
          </div>
        )}
        {user && (
          <Surface variant="subtle" className="returning-staff__balance">
            <div className="flex items-center space-x-2">
              <Wallet className="w-5 h-5 text-[var(--gold-primary)]" aria-hidden="true" />
              <span className="text-sm font-medium text-[var(--text-secondary)]">Your Balance</span>
            </div>
            <Currency amount={user.money ?? 0} variant="balance" />
          </Surface>
        )}
      </div>

      {/* Filters and Sort */}
      <Surface variant="panel" data-testid="groom-filters">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Skill Level Filter */}
          <div>
            <label
              htmlFor="star-level-filter"
              className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-2"
            >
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

          {/* Sort */}
          <div>
            <label
              htmlFor="sort-select"
              className="block text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-2"
            >
              Sort By
            </label>
            <Select
              id="sort-select"
              data-testid="sort-select"
              value={sortBy}
              onChange={choose(setSortBy)}
              className="w-full"
            >
              <option value="name">Name</option>
              <option value="price-asc">Price (Low to High)</option>
              <option value="price-desc">Price (High to Low)</option>
              <option value="experience-asc">Experience (Low to High)</option>
              <option value="experience-desc">Experience (High to Low)</option>
            </Select>
          </div>
        </div>
      </Surface>

      {/* Groom Grid */}
      <div ref={listRef} tabIndex={-1} data-testid="groom-marketplace">
        {cards.length === 0 ? (
          <Surface variant="panel" className="p-12 text-center">
            <Users className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" aria-hidden="true" />
            <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              No Grooms Available
            </h3>
            <p className="text-[var(--text-secondary)] mb-6">
              Try refreshing the marketplace to see new grooms
            </p>
            <Button onClick={handleRefresh} disabled={refreshing}>
              {refreshLabel}
            </Button>
          </Surface>
        ) : (
          <div
            data-testid="groom-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {cards}
          </div>
        )}
      </div>

      <p role="status" className="returning-staff__announcement">
        {joined ? `${joined.name} has joined your grooms${joinedToo}.` : ''}
      </p>
      {pool.data && pool.data.total > pool.data.grooms.length && (
        <p className="returning-staff__more">
          Showing {pool.data.grooms.length} of the {pool.data.total} grooms back for hire.
        </p>
      )}

      {/* Insufficient Funds Warning */}
      {user && (user.money || 0) < 500 && (
        <div className="bg-[var(--role-warning-bg)] border border-[var(--role-warning-border)] rounded-[var(--radius-md)] p-4 flex items-start space-x-3">
          <AlertCircle
            className="w-5 h-5 text-[var(--role-warning-text)] flex-shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h4 className="font-bold text-[var(--role-warning-text)]">Low Balance</h4>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              You might not have enough to hire top-tier grooms. Remember that hiring requires
              paying the first week upfront.
            </p>
          </div>
        </div>
      )}
    </main>
  );
};

export default GroomList;
