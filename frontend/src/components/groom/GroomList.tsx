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
import { Users, Star, RefreshCw, Clock, AlertCircle, Wallet } from 'lucide-react';
import {
  useGroomMarketplace,
  useHireGroom,
  useRefreshMarketplace,
} from '../../hooks/api/useGrooms';
import { useAuth } from '../../contexts/AuthContext';
import { MarketplaceGroom, MarketplaceData } from '../../lib/api-client';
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
} from '@/lib/http/actionMessage';
import { focusInView } from '@/lib/focusInView';
import { userMessageFor } from '@/lib/http/userMessage';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import ReturningStaffCard from '@/components/common/ReturningStaffCard';
import { useGroomPool, useHireGroomFromPool } from '@/hooks/api/useStaffPool';
import type { PoolGroom } from '@/lib/api/staffPoolTypes';
import { staffLevelLabel, staffLevelOrder } from '@/lib/staffLevels';
import '@/styles/returningStaff.css';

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

/** One card in the hire list: a new groom, or one back for hire (q284). */
type GroomEntry =
  | { kind: 'offer'; groom: MarketplaceGroom }
  | { kind: 'returning'; groom: PoolGroom };

const entryName = (e: GroomEntry) =>
  e.kind === 'offer' ? `${e.groom.firstName} ${e.groom.lastName}` : e.groom.name;
const entryPrice = (e: GroomEntry) => e.groom.weeklyFee;
const entryExperience = (e: GroomEntry) =>
  e.kind === 'offer' ? e.groom.experience : ((e.groom as { experience?: number }).experience ?? 0);

interface GroomListProps {
  onGroomHired?: (_groom: MarketplaceGroom) => void;
  // Optional data props for testing (NO MOCKING)
  marketplaceData?: MarketplaceData;
}

const GroomList: React.FC<GroomListProps> = ({
  onGroomHired,
  marketplaceData: propMarketplaceData,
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
  const marketplaceLoading = !propMarketplaceData && marketplaceQuery.isLoading;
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
  const [joined, setJoined] = useState<string | null>(null);

  // One message for whichever list failed to load. It never says that grooms are missing
  // while they are on screen (Equoria-srgmd).
  let loadProblem: string | null = null;
  if (marketplaceError) loadProblem = "The newest list of grooms didn't load.";
  else if (pool.isError) {
    loadProblem = pool.data
      ? "The newest grooms back for hire didn't load."
      : "The grooms back for hire didn't load.";
  }
  // The message Try Again was pressed under: it stays, button and all, until the answer.
  const [retrying, setRetrying] = useState<string | null>(null);
  const loadMessage = retrying ?? loadProblem;
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const handleTryAgain = async () => {
    if (retrying) return;
    setRetrying(loadProblem);
    const answers = await Promise.all([
      marketplaceError ? marketplaceQuery.refetch() : null,
      pool.isError ? pool.refetch() : null,
    ]);
    // The button is about to go: its place goes to the heading beside it, never to
    // Refresh, where a second Enter could pay.
    const loaded = !answers.some((answer) => answer?.isError);
    if (loaded && document.activeElement === tryAgainRef.current) focusInView(headingRef.current);
    setRetrying(null);
  };

  // Another stable got there first: the card stays, with the refusal in the Hire button's
  // place, until the player's next choice, whatever the reloaded list says (Equoria-00yz6).
  const refusedStatus = poolHire.error?.statusCode;
  const taken = refusedStatus === 404 || refusedStatus === 409 ? poolAttempt : null;
  // A hire still on its way, or refused, keeps its card even when a filter change leaves
  // the groom out, so its answer has somewhere to show (Equoria-srgmd).
  const held = poolHire.isPending || poolHire.isError ? poolAttempt : null;

  // Filter and sort the new grooms and the grooms back for hire together
  const filteredAndSortedGrooms = useMemo(() => {
    let filtered: GroomEntry[] = [
      ...(marketplaceData?.grooms || []).map((groom) => ({ kind: 'offer' as const, groom })),
      ...(pool.data?.grooms ?? []).map((groom) => ({ kind: 'returning' as const, groom })),
    ];

    // Apply filters
    if (filterStarLevel !== 'all') {
      filtered = filtered.filter((e) => e.groom.starLevel === filterStarLevel);
    }
    if (held && !filtered.some((e) => e.kind === 'returning' && e.groom.id === held.id)) {
      filtered.push({ kind: 'returning', groom: held });
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'price-asc':
          return entryPrice(a) - entryPrice(b);
        case 'price-desc':
          return entryPrice(b) - entryPrice(a);
        case 'experience-asc':
          return entryExperience(a) - entryExperience(b);
        case 'experience-desc':
          return entryExperience(b) - entryExperience(a);
        case 'name':
        default:
          return entryName(a).localeCompare(entryName(b));
      }
    });

    return filtered;
  }, [marketplaceData, pool.data, filterStarLevel, sortBy, held]);

  // A refusal belongs to the click that earned it; don't carry it to the next choice.
  // A hire still on its way keeps its card: its answer has yet to come.
  const clearPoolAttempt = () => {
    if (poolHire.isPending) return;
    poolHire.reset();
    setPoolAttempt(null);
    setJoined(null);
  };

  const choose = (set: (_value: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    clearPoolAttempt();
    set(e.target.value);
  };

  // One click hires a groom back for hire, the weekly price on the button (q230).
  const handlePoolHire = (groom: PoolGroom) => {
    clearPoolAttempt();
    setPoolAttempt(groom);
    poolHire.mutate(groom.id, {
      onSuccess: () => {
        setPoolAttempt(null);
        setJoined(groom.name);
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
    // A refusal belongs to the attempt that earned it; don't carry it to the next.
    hireMutation.reset();
    clearPoolAttempt();
    setSelectedGroom(groom);
    {
      hireMutation.mutate(groom.marketplaceId, {
        onSuccess: (data) => {
          setSelectedGroom(null);
          setJoined(`${groom.firstName} ${groom.lastName}`);
          // Callback if provided
          if (onGroomHired && data) {
            // onGroomHired expects a groom object, but mutation might return success only.
            // Usually onGroomHired is used to update local state or navigate.
          }
        },
      });
    }
  };

  // Refresh the marketplace in one click, the fee on the button (owner rulings
  // 2026-10-26 "no receipts", q230 one-click; Equoria-1qf9n). A free refresh
  // sends force:false; a paid one sends force:true. Old contract: a paid
  // refresh opened a confirmation dialog first.
  const isFreeRefresh = Boolean(marketplaceData?.canRefreshFree);
  const handleRefresh = () => {
    clearPoolAttempt();
    refreshMutation.mutate(!isFreeRefresh);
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
          disabled={refreshMutation.isPending}
          className="mt-4 lg:mt-0"
        >
          <RefreshCw
            className={`w-4 h-4 ${refreshMutation.isPending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {refreshLabel}
        </Button>
      </div>

      {/* A refused refresh says why beside the button (owner ruling q161). */}
      {refreshMutation.isError && (
        <div data-testid="refresh-error" className="-mt-3 lg:text-right">
          <InlineError message={actionMessageFor(refreshMutation.error, refreshRefused)} />
        </div>
      )}

      {/* So does a list that failed to load, where Refresh was pressed (Equoria-srgmd). */}
      {loadMessage && (
        <div data-testid="groom-load-error" className="returning-staff__reload">
          {/* A new failure is a new alert, so a screen reader hears it again. */}
          <InlineError
            key={marketplaceQuery.errorUpdatedAt + pool.errorUpdatedAt}
            message={loadMessage}
          />
          <Button
            ref={tryAgainRef}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleTryAgain()}
            // Not `disabled`: that would drop the keyboard's place while the lists load.
            aria-disabled={retrying ? true : undefined}
            aria-busy={retrying ? true : undefined}
            className="returning-staff__try-again"
          >
            {retrying ? 'Trying Again...' : 'Try Again'}
          </Button>
        </div>
      )}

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
          <Surface variant="subtle" className="p-4 flex items-center justify-between">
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
      <div data-testid="groom-marketplace">
        {filteredAndSortedGrooms.length === 0 ? (
          <Surface variant="panel" className="p-12 text-center">
            <Users className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" aria-hidden="true" />
            <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              No Grooms Available
            </h3>
            <p className="text-[var(--text-secondary)] mb-6">
              Try refreshing the marketplace to see new grooms
            </p>
            <Button onClick={handleRefresh} disabled={refreshMutation.isPending}>
              {refreshLabel}
            </Button>
          </Surface>
        ) : (
          <div
            data-testid="groom-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {filteredAndSortedGrooms.map((entry) => {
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
                    disabled={poolHire.isPending}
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
                  />
                );
              }
              const groom = entry.groom;
              const hiringCost = calculateHiringCost(groom);
              const canAfford = canAffordGroom(groom);

              return (
                <Surface
                  variant="panel"
                  key={groom.marketplaceId}
                  data-testid={`groom-card-${groom.marketplaceId}`}
                  className="p-6"
                >
                  {/* Groom Header */}
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-xl font-bold text-[var(--text-primary)]">
                        {groom.firstName} {groom.lastName}
                      </h3>
                      <div className="flex items-center gap-2 mt-1">
                        <StaffLevelStars level={groom.starLevel} />
                      </div>
                    </div>
                    <Star className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />
                  </div>

                  {/* Groom Details */}
                  <div className="space-y-2 mb-4 text-sm border-y border-[var(--glass-border)] py-4">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Experience:</span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {groom.experience} years
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--text-secondary)]">Personality:</span>
                      <GroomPersonalityBadge personality={groom.personality} />
                    </div>
                    {/* Owner ruling 2026-10-28 (q228): the groom's star level price
                        each week, however many horses they look after. */}
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Weekly fee:</span>
                      <span className="font-bold inline-flex items-center gap-1">
                        <Currency amount={groom.weeklyFee} />
                        /wk
                      </span>
                    </div>
                  </div>

                  {/* Bio */}
                  <p className="text-sm text-[var(--text-secondary)] mb-6 line-clamp-2 italic">
                    "{groom.bio}"
                  </p>

                  {/* Hire Button */}
                  <Button
                    onClick={() => handleHireClick(groom)}
                    disabled={!canAfford || hireMutation.isPending}
                    variant={canAfford ? 'default' : 'outline'}
                    className="w-full"
                    aria-label={`Hire ${groom.firstName} ${groom.lastName}`}
                  >
                    {hireMutation.isPending &&
                    selectedGroom?.marketplaceId === groom.marketplaceId ? (
                      'Processing...'
                    ) : canAfford ? (
                      <span className="inline-flex items-center gap-1.5">
                        Hire for <Currency amount={hiringCost} />
                      </span>
                    ) : (
                      'Insufficient Funds'
                    )}
                  </Button>
                  {hireMutation.isError && selectedGroom?.marketplaceId === groom.marketplaceId && (
                    <InlineError
                      message={actionMessageFor(
                        hireMutation.error,
                        hireRefused,
                        hireRefusalCodes('groom', hireMutation.error)
                      )}
                      className="mt-3"
                    />
                  )}
                </Surface>
              );
            })}
          </div>
        )}
      </div>

      <p role="status" className="returning-staff__more">
        {joined ? `${joined} has joined your grooms.` : ''}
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
