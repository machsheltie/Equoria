/**
 * TrainerList Component — Trainer Marketplace (Epic 13 — Story 13-1 / 13-5)
 *
 * Trainer hiring marketplace interface:
 * - Fetches live data from /api/trainers/marketplace via useTrainerMarketplace()
 * - One-click "Assign Trainer" via useHireTrainer() (owner ruling 2026-10-28, q230:
 *   no confirmation box)
 * - Refresh button wired via useRefreshTrainerMarketplace()
 * - Real user balance from useAuth()
 * - Personality and skill-level filter controls
 *
 * Mirrors RiderList.tsx for the Trainer System.
 *
 * Design-system migration (Equoria-o5hub, world-services family): Surface
 * for panels/cards, form Select for filters, Currency for all money amounts,
 * canonical SectionLoading / ErrorState / EmptyState, semantic role tokens (no raw
 * palette / text-white/NN).
 *
 * "Assign Trainer" (owner ruling q14 2026-10-23, Equoria-1poxi): the card button hires
 * and assigns in one step, in one server transaction, with one click (q230). With a
 * horse in view (horseId) it assigns to that horse; without one the player picks the
 * horse once, above the list.
 *
 * Cost (owner ruling 2026-10-22, Equoria-3kegj): hiring a trainer is free. A
 * trainer's only cost is its advertised per-training fee (sessionRate), charged
 * once each time it trains one of the player's horses (one training per horse
 * per week).
 */

import React, { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { GraduationCap, RefreshCw, Wallet } from 'lucide-react';
import TrainerOfferCard from './TrainerOfferCard';
import {
  trainerKeys,
  useTrainerMarketplace,
  useHireTrainer,
  useRefreshTrainerMarketplace,
  type MarketplaceTrainer,
  type TrainerAssignmentEntry,
} from '@/hooks/api/useTrainers';
import { useAuth } from '@/contexts/AuthContext';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';
import { useHorses } from '@/hooks/api/useHorses';
import { Button } from '@/components/ui/button';
import { Select, WholeNameSelect } from '@/components/ui/form';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import { userMessageFor } from '@/lib/http/userMessage';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  hireRefusalCodes,
  hireRefused,
  refreshRefused,
  priceChangedCopy,
} from '@/lib/http/actionMessage';
import EmptyState from '@/components/ui/EmptyState';
import ListReloadNotice from '@/components/common/ListReloadNotice';
import StaffJoinedSlip from '@/components/common/StaffJoinedSlip';
import { useFocusAfterHire } from '@/hooks/useFocusAfterHire';
import { horseNotYoursWords, replacedWords, trainerHorseNote } from '@/lib/utils/trainerHorseNote';
import { staffLevelLabel, staffLevelOrder } from '@/lib/staffLevels';
import '@/styles/returningStaff.css';

interface TrainerListProps {
  // Auth user id is a UUID string (Equoria-ai6pw / j2a51), not a numeric DB int.
  userId?: string;
  // The horse being viewed, when the listing was opened from a horse's page.
  horseId?: number;
  /** That horse is not hers (sold meanwhile, or never was): she chooses another. */
  horseNotYours?: boolean;
  /** Who trains which horse now, to say whom a hire would replace. */
  assignments?: TrainerAssignmentEntry[];
  /** When that list was read; 0 if never. */
  assignmentsReadAt?: number;
  /** Given by a page that unmounts this list, so the memory outlasts it. */
  hiredMemory?: [HiredTrainers, React.Dispatch<React.SetStateAction<HiredTrainers>>];
}

/** Who was hired for each horse, and when. */
export type HiredTrainers = Record<number, { name: string; at: number }>;

/** A trainer just hired, for which horse, and where their card stood. */
type Joined = { trainer: MarketplaceTrainer; index: number; horseId: number };

const fullName = (t: MarketplaceTrainer) => `${t.firstName} ${t.lastName}`;

const TrainerList: React.FC<TrainerListProps> = ({
  horseId,
  horseNotYours = false,
  assignments,
  assignmentsReadAt = 0,
  hiredMemory,
}) => {
  const { user } = useAuth();
  // The trainer the last Assign click was for: its card shows "Assigning..." and any refusal.
  const [selectedTrainer, setSelectedTrainer] = useState<{
    trainer: MarketplaceTrainer;
    index: number;
  } | null>(null);
  const [filterStarLevel, setFilterStarLevel] = useState<string>('all');
  const [filterPersonality, setFilterPersonality] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name');
  // The horse picked above the list when no horse is in view.
  const [pickedHorseId, setPickedHorseId] = useState<string>('');

  const { data: horses, isError: horsesFailed } = useHorses();
  const choosesHorse = horseId === undefined || horseNotYours;
  const pickedId = pickedHorseId ? Number(pickedHorseId) : null;
  const assignHorseId = choosesHorse ? pickedId : horseId;
  const nameOf = (id: number | null) => horses?.find((h) => Number(h.id) === id)?.name || undefined;

  const { data, isPending, isError, error, errorUpdatedAt, refetch } = useTrainerMarketplace();
  const hireMutation = useHireTrainer();
  const refreshMutation = useRefreshTrainerMarketplace();
  const [joined, setJoined] = useState<Joined | null>(null);
  // The next choice must not lose who was just hired (Equoria-am134).
  const ownMemory = useState<HiredTrainers>({});
  const [hired, setHired] = hiredMemory ?? ownMemory;
  // Also true for a request started before the player left this page and came back.
  const queryClient = useQueryClient();
  const hirePending = useIsMutatingNow(trainerKeys.hire());
  const refreshing = useIsMutatingNow(trainerKeys.refresh());
  // Asked of the cache, not the last render: a second press can come before the redraw.
  const running = (mutationKey: readonly unknown[]) => queryClient.isMutating({ mutationKey }) > 0;
  const headingRef = useRef<HTMLHeadingElement>(null);

  const listed = useMemo(() => {
    const trainers: MarketplaceTrainer[] = data?.trainers ?? [];
    let filtered = [...trainers];

    if (filterStarLevel !== 'all') {
      filtered = filtered.filter((t) => t.starLevel === filterStarLevel);
    }
    if (filterPersonality !== 'all') {
      filtered = filtered.filter((t) => t.personality === filterPersonality);
    }

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'rate-asc':
          return a.sessionRate - b.sessionRate;
        case 'rate-desc':
          return b.sessionRate - a.sessionRate;
        default:
          return fullName(a).localeCompare(fullName(b));
      }
    });

    return filtered;
  }, [data, filterStarLevel, filterPersonality, sortBy]);

  // A hire still on its way, or refused, keeps its card even when a filter change or the
  // reload leaves the trainer out, so its answer has somewhere to show (Equoria-k47sw).
  const isListed = (t: MarketplaceTrainer) =>
    listed.some((other) => other.marketplaceId === t.marketplaceId);
  const held = hireMutation.isPending || hireMutation.isError ? selectedTrainer : null;
  const shown = [...listed];
  if (held && !isListed(held.trainer)) shown.splice(held.index, 0, held.trainer);

  const leftIndex =
    joined && !isListed(joined.trainer) ? Math.min(joined.index, shown.length - 1) : null;
  const cardLeft = leftIndex !== null;
  const { listRef, nextNameRef } = useFocusAfterHire(cardLeft);

  // A refusal belongs to the click that earned it; don't carry it to the next choice.
  // A hire still on its way keeps its card: its answer has yet to come.
  const clearAttempt = () => {
    if (hireMutation.isPending) return;
    hireMutation.reset();
    setSelectedTrainer(null);
    setJoined(null);
  };
  const choose = (set: (_value: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    clearAttempt();
    set(e.target.value);
  };

  // Owner ruling 2026-10-28 (q230): one click hires and assigns; no confirmation box.
  const handleHireClick = (trainer: MarketplaceTrainer) => {
    if (assignHorseId === null || running(trainerKeys.hire())) return;
    // Where the card will stand once this click has cleared an earlier refused card.
    const at = listed.indexOf(trainer);
    const index = at >= 0 ? at : shown.indexOf(trainer);
    clearAttempt();
    setSelectedTrainer({ trainer, index });
    hireMutation.mutate(
      { marketplaceId: trainer.marketplaceId, horseId: assignHorseId },
      {
        onSuccess: () => {
          setSelectedTrainer(null);
          setJoined({ trainer, index, horseId: assignHorseId });
          const given = { name: fullName(trainer), at: Date.now() };
          setHired((before) => ({ ...before, [assignHorseId]: given }));
        },
      }
    );
  };

  const handleRefresh = () => {
    // Nothing to press until the list is read: the button shows no true fee before then.
    if (!data || running(trainerKeys.refresh())) return;
    clearAttempt();
    refreshMutation.mutate(data.canRefreshFree ? undefined : data.refreshCost);
  };

  const cards = shown.map((trainer, index) => {
    const attempted = selectedTrainer?.trainer.marketplaceId === trainer.marketplaceId;
    const refused = hireMutation.isError && attempted;
    const onOffer = data?.trainers.some((t) => t.marketplaceId === trainer.marketplaceId);
    return (
      <TrainerOfferCard
        key={trainer.marketplaceId}
        trainer={trainer}
        horseId={horseId}
        hiring={hireMutation.isPending && attempted}
        disabled={hirePending || assignHorseId === null}
        onHire={() => handleHireClick(trainer)}
        errorMessage={
          refused
            ? actionMessageFor(hireMutation.error, hireRefused, {
                ...assignStaffRefusalCodes(hireMutation.error),
                ...hireRefusalCodes('trainer'),
              })
            : null
        }
        gone={refused && !onOffer}
        nameRef={index === leftIndex ? nextNameRef : undefined}
      />
    );
  });
  const joinedWords = joined
    ? `joined your trainers and now trains ${nameOf(joined.horseId) ?? 'your horse'}.`
    : '';
  // Where the hired card stood, a slip says so. Screen readers hear the status line.
  if (joined && cardLeft) {
    cards.splice(
      joined.index,
      0,
      <StaffJoinedSlip
        key={`joined-${joined.trainer.marketplaceId}`}
        name={fullName(joined.trainer)}
        words={`J${joinedWords.slice(1)}`}
        backTo={
          horses || horsesFailed ? { id: joined.horseId, name: nameOf(joined.horseId) } : undefined
        }
      />
    );
  }

  // Who trains the chosen horse. Just after a hire, only that: the trainer she hired is not the
  // one to be replaced, and the list may not have been read again yet. Once she chooses again,
  // whom a hire would replace.
  const presentTrainer = () => {
    if (assignHorseId === null) return '';
    const horseName = nameOf(assignHorseId) ?? 'This horse';
    if (joined?.horseId === assignHorseId) {
      return `${horseName} is now with ${fullName(joined.trainer)}.`;
    }
    // A list read before the hire does not know of it: the failed re-read left the old one.
    const given = hired[assignHorseId];
    const words =
      given && assignmentsReadAt <= given.at
        ? replacedWords(given.name)
        : trainerHorseNote(assignments ?? [], assignHorseId)?.words;
    return words ? `${horseName}: ${words.replace(/^N/, 'n')}` : '';
  };

  return (
    <main
      role="main"
      aria-label="Trainer marketplace"
      data-testid="trainer-list"
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="type-section-heading">
            Trainer Marketplace
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Hire trainers to coach your horses
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="refresh-marketplace-button"
          onClick={handleRefresh}
          disabled={refreshing || !data}
          // Once the list is read the visible words name it, so that the fee is heard.
          aria-label={data ? undefined : 'Refresh marketplace'}
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {data?.canRefreshFree ? (
            'Free Refresh'
          ) : (
            <span className="inline-flex items-center gap-1">
              Refresh (<Currency amount={data?.refreshCost ?? 0} />)
            </span>
          )}
        </Button>
      </div>

      {refreshMutation.isError && (
        <InlineError
          message={actionMessageFor(refreshMutation.error, refreshRefused, priceChangedCopy)}
          className="-mt-3"
        />
      )}

      {/* A failed reload keeps the cards, and with them the answer of a hire (Equoria-k47sw). */}
      <ListReloadNotice
        testId="trainer-load-error"
        message={isError && data ? "The newest list of trainers didn't load." : null}
        failure={errorUpdatedAt}
        onRetry={async () => !(await refetch()).isError}
        placeRef={headingRef}
      />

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

      {/* What the level shows (q278) */}
      <div className="returning-staff__notice">
        <p>
          <strong>Only an Expert trainer&apos;s specialization is shown.</strong> Their level sets
          the fee you pay each time you train. A trainer with two or more stars also draws out an
          extra point now and then.
        </p>
      </div>

      {/* Filters */}
      <Surface
        variant="panel"
        data-testid="trainer-filters"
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
            <option value="focused">Focused</option>
            <option value="encouraging">Encouraging</option>
            <option value="technical">Technical</option>
            <option value="competitive">Competitive</option>
            <option value="patient">Patient</option>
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
            <option value="name">Name</option>
            <option value="rate-asc">Training fee (Low → High)</option>
            <option value="rate-desc">Training fee (High → Low)</option>
          </Select>
        </div>
      </Surface>

      {/* Which horse an assigned trainer goes to, when no horse is in view (q230). */}
      {choosesHorse && (
        <Surface variant="panel" className="space-y-1.5">
          {horseNotYours && <p className="returning-staff__gone-horse">{horseNotYoursWords}</p>}
          <label htmlFor="assign-horse-select" className="type-label block">
            Assign to which horse?
          </label>
          <WholeNameSelect
            id="assign-horse-select"
            value={pickedHorseId}
            onChange={choose(setPickedHorseId)}
            wrapperClassName="returning-staff__horse-select"
            options={[
              { value: '', label: 'Choose a horse' },
              ...(horses ?? [])
                .filter((horse) => !isTooOldToTrain(horse.age) && !isTooYoungToTrain(horse.age))
                .map((horse) => ({ value: String(horse.id), label: horse.name })),
            ]}
          />
        </Surface>
      )}

      {/* Always present, so that a screen reader hears the first words that arrive in it. */}
      {/* Silent just after a hire: the status line below tells that news (Equoria-am134). */}
      <p
        role="status"
        aria-live={joined?.horseId === assignHorseId ? 'off' : 'polite'}
        className="returning-staff__present-trainer"
      >
        {presentTrainer()}
      </p>

      {/* Trainer Grid */}
      <div ref={listRef} tabIndex={-1} data-testid="trainer-marketplace">
        {isPending && <SectionLoading label="Loading trainers" minHeight="192px" />}

        {isError && !data && (
          <ErrorState
            title="Failed to Load Trainers"
            message={userMessageFor(error).message}
            retry={{ label: 'Try Again', onClick: () => refetch() }}
          />
        )}

        {data && cards.length === 0 && (
          <EmptyState
            variant="filtered"
            icon={<GraduationCap className="w-8 h-8" aria-hidden="true" />}
            title="No Trainers Match"
            description="Try adjusting your filters"
          />
        )}

        {cards.length > 0 && (
          <div
            data-testid="trainer-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {cards}
          </div>
        )}
      </div>

      <p role="status" className="returning-staff__announcement">
        {joined ? `${fullName(joined.trainer)} has ${joinedWords}` : ''}
      </p>
    </main>
  );
};

export default TrainerList;
