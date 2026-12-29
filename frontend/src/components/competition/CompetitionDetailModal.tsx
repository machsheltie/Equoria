/**
 * CompetitionDetailModal Component
 *
 * A modal dialog for displaying detailed competition information:
 * - Competition name, discipline, and description
 * - Event date with calendar icon
 * - Prize pool with breakdown (1st: 50%, 2nd: 30%, 3rd: 20%)
 * - Entry fee display
 * - Entry requirements list
 *
 * Features:
 * - Migrated from BaseModal → GameDialog (Equoria-o5hub.13, DECISIONS.md §8)
 * - Focus trap, scroll lock, Escape close, and focus restoration from Radix Dialog
 * - Responsive design (mobile/tablet/desktop)
 * - WCAG 2.1 AA compliance
 *
 * Story 5-1: Competition Entry System - Task 4
 */

import React, { memo } from 'react';
import { Calendar, Trophy, Users, AlertCircle, Ticket, Medal } from 'lucide-react';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import Currency from '@/components/ui/Currency';
import { CompetitionFieldPreview } from './CompetitionFieldPreview';
import type { ShowFieldResponse } from '@/lib/api-client';

/**
 * Competition data structure for the modal
 */
export interface Competition {
  id: number;
  name: string;
  discipline: string;
  date: string;
  prizePool: number;
  entryFee: number;
  description?: string;
  currentParticipants?: number;
  entryRequirements?: string[];
  location?: string;
  /** The show's level range (Equoria-eb13w). */
  levelMin?: number;
  levelMax?: number;
  /** The Prestige rank it asks for; such a show puts its fee on the button (Equoria-3siaj.6). */
  requirement?: string;
  /** Said in place of the prize amount when the entry fees are the prize. */
  prizeNote?: string;
}

/**
 * CompetitionDetailModal component props
 */
export interface CompetitionDetailModalProps {
  /** Whether the modal is open */
  isOpen: boolean;
  /** Callback when modal should close */
  onClose: () => void;
  /** Competition data to display (null hides modal) */
  competition: Competition | null;
  /** Called with competitionId when user clicks Enter Competition */
  onEnter?: (_competitionId: number) => void;
  /**
   * The player's horses, each with the server's verdict for this show
   * (Equoria-eb13w). One that cannot enter stays listed, disabled, with why.
   */
  entryHorses?: Array<{ id: number; name: string; eligible?: boolean; reason?: string | null }>;
  /** Said in place of the picker when there is no horse to list and the stable has some. */
  noHorsesNote?: string;
  /** Said when every listed horse is refused; names the Active barn while there is one. */
  noneCanEnterNote?: string;
  /** Whether those verdicts are still being read, failed to load, or are in. */
  entryListState?: 'loading' | 'error' | 'ready';
  /** Reads the verdicts again after a failure. */
  onRetryEntryList?: () => void;
  /** Selected horse id for the entry form */
  selectedHorseId?: number | '';
  /** Called when the selected horse changes */
  onSelectedHorseIdChange?: (_horseId: number) => void;
  /** Said under the horse picker: the chosen horse's active show types (Equoria-glwx5) */
  selectedHorseNote?: React.ReactNode;
  /** Loading state for entry submission */
  isSubmitting?: boolean;
  /** Error message to display */
  error?: string;
  /**
   * Equoria-lfkw1: the real scouting field for this show, fetched by the
   * container (CompetitionBrowserPage) via useShowField. Kept as a prop so
   * this modal stays presentational (no QueryClient coupling).
   */
  fieldData?: ShowFieldResponse | null;
  /** Loading state of the scouting-field query. */
  fieldLoading?: boolean;
}

/**
 * Money amount renderer — game currency uses the canonical Currency component
 * (DECISIONS.md §9; no USD formatting). Zero renders as "Free" via Currency's
 * zeroLabel prop (Equoria-o5hub ratchet — replaces the local ternary wrapper).
 */
const MoneyAmount = ({ amount }: { amount: number }) => (
  <Currency amount={amount} zeroLabel="Free" />
);

// Equoria-2dnd2: date formatting + honest invalid-date fallback now live in the
// shared util (was a duplicated, unguarded component-local formatDate).
import { formatDate } from '@/lib/formatDate';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import { entryFeeLabel } from '@/lib/utils/entryFeeLabel';
import { showLevelLabel } from '@/lib/utils/showLevelLabel';
import { InlineError } from '@/components/ui/state';
import '@/styles/showEntry.css';

/**
 * Calculate prize distribution (50%/30%/20%)
 */
const calculatePrizeDistribution = (
  prizePool: number
): { first: number; second: number; third: number } => {
  return {
    first: Math.floor(prizePool * 0.5),
    second: Math.floor(prizePool * 0.3),
    third: Math.floor(prizePool * 0.2),
  };
};

/**
 * CompetitionDetailModal Component
 *
 * Displays detailed competition information and entry actions.
 * Portal, focus trap, scroll lock, and keyboard handling come from Radix Dialog.
 */
const CompetitionDetailModal = memo(function CompetitionDetailModal({
  isOpen,
  onClose,
  competition,
  onEnter,
  entryHorses = [],
  noHorsesNote = 'Add a horse to your stable before entering competitions.',
  noneCanEnterNote = 'None of your horses can enter this show.',
  entryListState = 'ready',
  onRetryEntryList,
  selectedHorseId = '',
  onSelectedHorseIdChange,
  selectedHorseNote,
  isSubmitting = false,
  error,
  fieldData = null,
  fieldLoading = false,
}: CompetitionDetailModalProps) {
  // Equoria-lfkw1: scouting field is fetched by the container and passed in
  // as props; this modal stays presentational (no QueryClient coupling, so
  // existing render-only tests keep working).
  const fieldShowId = competition && isOpen ? competition.id : null;

  // Don't render if no competition
  if (!competition && isOpen) {
    return null;
  }

  // A show with no prize has no shares to list (Equoria-aw2wp).
  const prizeDistribution = competition?.prizePool
    ? calculatePrizeDistribution(competition.prizePool)
    : null;

  // Map the real backend scouting response into CompetitionFieldPreview's
  // shape (topStats[] → stats record). No fabricated values.
  const fieldPreviewEntries =
    fieldData?.entries.map((e) => ({
      id: e.horseId,
      name: e.name,
      breed: e.breed ?? undefined,
      stats: Object.fromEntries(e.topStats.map((s) => [s.name, s.value])),
    })) ?? [];
  const hasRequirements =
    competition?.entryRequirements && competition.entryRequirements.length > 0;

  const canEnter = onEnter != null && competition != null;
  const levels = competition ? showLevelLabel(competition.levelMin, competition.levelMax) : null;
  const selectedHorse = entryHorses.find((horse) => horse.id === selectedHorseId);
  const refusedReason = selectedHorse?.eligible === false ? selectedHorse.reason : null;
  const cannotEnter =
    entryHorses.length === 0 ||
    !selectedHorseId ||
    entryListState !== 'ready' ||
    selectedHorse?.eligible === false;

  // Action hierarchy (DECISIONS.md §5): one gold primary per surface —
  // "Enter Competition" is primary; Close is a secondary tier.
  const footerContent = (
    <div className="flex items-center gap-3">
      <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
        Close
      </Button>
      {canEnter && (
        <Button
          type="button"
          data-testid="enter-competition-button"
          onClick={() => onEnter!(competition!.id)}
          disabled={isSubmitting || cannotEnter}
          pending={isSubmitting}
        >
          {competition.requirement ? entryFeeLabel(competition.entryFee) : 'Enter Competition'}
        </Button>
      )}
    </div>
  );

  return (
    <GameDialog
      open={isOpen}
      onOpenChange={(open) => {
        // Block closing while an entry submission is pending (BaseModal parity)
        if (!open && !isSubmitting) {
          onClose();
        }
      }}
    >
      <GameDialogContent
        size="lg"
        data-testid="competition-detail-modal"
        aria-describedby={competition ? 'competition-modal-description' : undefined}
        onInteractOutside={(e) => {
          if (isSubmitting) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (isSubmitting) e.preventDefault();
        }}
      >
        <GameDialogHeader>
          <GameDialogTitle data-testid="competition-detail-modal-title">
            {competition?.name ?? ''}
          </GameDialogTitle>
        </GameDialogHeader>

        {competition && (
          <GameDialogBody>
            <div className="space-y-6">
              {/* Discipline badge */}
              <span
                className="inline-block px-3 py-1 bg-[var(--alpha-celestial-primary-10)] text-blue-400 text-sm font-medium rounded-full border border-blue-500/30"
                data-testid="competition-discipline"
              >
                {competitionDisciplineLabel(competition.discipline)}
              </span>

              {/* Equoria-lfkw1 — real scouting field (expanded variant in the
              show detail). Sourced from /competition/show/:id/entries. */}
              {fieldShowId !== null && (
                <CompetitionFieldPreview
                  show={{
                    id: competition.id,
                    name: competition.name,
                    discipline: competition.discipline,
                    entryFee: competition.entryFee,
                    entryCount: fieldData?.entryCount ?? competition.currentParticipants ?? 0,
                    closeDate: fieldData?.show.closeDate ?? null,
                    status: fieldData?.show.status ?? 'open',
                  }}
                  entries={fieldPreviewEntries}
                />
              )}
              {fieldShowId !== null && fieldLoading && !fieldData && (
                <p
                  className="text-xs text-[var(--text-secondary)]"
                  data-testid="competition-field-loading"
                >
                  Loading the entered field…
                </p>
              )}

              {/* Description */}
              {competition.description && (
                <p
                  id="competition-modal-description"
                  className="text-[var(--text-secondary)]"
                  data-testid="competition-description"
                >
                  {competition.description}
                </p>
              )}
              {!competition.description && (
                <p id="competition-modal-description" className="sr-only">
                  Competition details for {competition.name}
                </p>
              )}

              {/* Event Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Date */}
                <div
                  className="flex items-center space-x-3 p-3 bg-[var(--alpha-bg-midnight-50)] rounded-lg"
                  data-testid="competition-date"
                >
                  <Calendar className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
                      Event Date
                    </p>
                    <p className="text-[var(--text-primary)] font-medium">
                      {formatDate(competition.date)}
                    </p>
                  </div>
                </div>

                {/* Location */}
                {competition.location && (
                  <div className="flex items-center space-x-3 p-3 bg-[var(--alpha-bg-midnight-50)] rounded-lg">
                    <Users className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
                    <div>
                      <p className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
                        Location
                      </p>
                      <p className="text-[var(--text-primary)] font-medium">
                        {competition.location}
                      </p>
                    </div>
                  </div>
                )}

                {/* Prize Pool */}
                <div
                  className="flex items-center space-x-3 p-3 bg-[var(--alpha-gold-primary-10)] rounded-lg"
                  data-testid="competition-prize-pool"
                >
                  <Trophy className="h-5 w-5 text-[var(--gold-light)]" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[var(--gold-light)] uppercase tracking-wider">
                      Total Prize Pool
                    </p>
                    {competition.prizeNote ? (
                      <p className="show-prize-note">{competition.prizeNote}</p>
                    ) : (
                      <p className="text-[var(--text-primary)] font-bold text-lg">
                        <Currency amount={competition.prizePool} zeroLabel="None" />
                      </p>
                    )}
                  </div>
                </div>

                {/* Entry Fee */}
                <div
                  className="flex items-center space-x-3 p-3 bg-emerald-500/10 rounded-lg"
                  data-testid="competition-entry-fee"
                >
                  <Ticket className="h-5 w-5 text-[var(--gold-light)]" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[var(--status-success)] uppercase tracking-wider">
                      Entry Fee
                    </p>
                    <p className="text-[var(--text-primary)] font-bold text-lg">
                      <MoneyAmount amount={competition.entryFee} />
                    </p>
                  </div>
                </div>
              </div>

              {/* Prize Distribution */}
              {prizeDistribution && (
                <div
                  className="bg-[var(--alpha-gold-primary-10)] border border-amber-500/30 rounded-lg p-4"
                  data-testid="prize-distribution"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3 flex items-center">
                    <Trophy className="h-4 w-4 text-amber-500 mr-2" aria-hidden="true" />
                    Prize Distribution
                  </h3>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="text-center" data-testid="prize-1st">
                      <div className="text-2xl mb-1">1st</div>
                      <div className="text-[var(--gold-light)] font-bold">
                        <MoneyAmount amount={prizeDistribution.first} />
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">50%</div>
                    </div>
                    <div className="text-center" data-testid="prize-2nd">
                      <div className="text-2xl mb-1">2nd</div>
                      <div className="text-[var(--text-secondary)] font-bold">
                        <MoneyAmount amount={prizeDistribution.second} />
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">30%</div>
                    </div>
                    <div className="text-center" data-testid="prize-3rd">
                      <div className="text-2xl mb-1">3rd</div>
                      <div className="text-orange-600 font-bold">
                        <MoneyAmount amount={prizeDistribution.third} />
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">20%</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Entry Requirements */}
              <div data-testid="entry-requirements">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
                  Entry Requirements
                </h3>
                {levels && (
                  <p className="show-level" data-testid="show-level">
                    <Medal className="show-level__icon" aria-hidden="true" />
                    {levels}
                  </p>
                )}
                {competition.requirement && (
                  <p className="show-requirement" data-testid="show-requirement">
                    {competition.requirement}
                  </p>
                )}
                {hasRequirements && (
                  <ul className="space-y-2">
                    {competition.entryRequirements!.map((requirement, index) => (
                      <li
                        key={index}
                        className="flex items-start text-sm text-[var(--text-secondary)]"
                      >
                        <span className="inline-block w-1.5 h-1.5 bg-blue-500 rounded-full mt-2 mr-2 flex-shrink-0" />
                        {requirement}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {canEnter && (
                <div
                  className="bg-[var(--alpha-celestial-primary-10)] border border-[var(--alpha-celestial-primary-30)] rounded-lg p-4"
                  data-testid="competition-entry-form"
                >
                  <label
                    htmlFor="competition-entry-horse"
                    className="text-sm font-semibold text-[var(--text-primary)] mb-2 block"
                  >
                    Select horse to enter
                  </label>
                  {entryHorses.length > 0 ? (
                    /* Shared Select (D-13 field recipe) — the previous raw
                       <select> shipped bg-white/80, a light system control
                       punching through the night register (Equoria-izmsb). */
                    <Select
                      id="competition-entry-horse"
                      className="show-entry__horse"
                      data-testid="competition-entry-horse-select"
                      value={selectedHorseId}
                      onChange={(event) =>
                        onSelectedHorseIdChange?.(Number.parseInt(event.target.value, 10))
                      }
                      disabled={isSubmitting}
                    >
                      <option value="">Choose a horse</option>
                      {entryHorses.map((horse) => (
                        <option key={horse.id} value={horse.id} disabled={horse.eligible === false}>
                          {horse.eligible === false && horse.reason
                            ? `${horse.name}: ${horse.reason}`
                            : horse.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <p className="text-sm text-[var(--text-secondary)]">{noHorsesNote}</p>
                  )}
                  {entryHorses.length > 0 && entryListState === 'error' && (
                    <div className="show-entry__note">
                      <InlineError message="Couldn't check which of your horses can enter this show." />
                      <Button type="button" variant="outline" size="sm" onClick={onRetryEntryList}>
                        Try again
                      </Button>
                    </div>
                  )}
                  {/* Always here, so a screen reader hears its words change. */}
                  <div role="status">
                    {entryHorses.length > 0 && entryListState === 'loading' && (
                      <p className="show-entry__note" data-testid="competition-entry-checking">
                        Checking which horses can enter&hellip;
                      </p>
                    )}
                    {entryHorses.length > 0 &&
                      entryListState === 'ready' &&
                      entryHorses.every((horse) => horse.eligible === false) && (
                        <p className="show-entry__note">
                          {noneCanEnterNote} The list says why for each one.
                        </p>
                      )}
                    {refusedReason && (
                      <p
                        className="show-entry__note show-entry__note--refused"
                        data-testid="competition-entry-reason"
                      >
                        {refusedReason}
                      </p>
                    )}
                  </div>
                  {selectedHorseNote && <div className="mt-2">{selectedHorseNote}</div>}
                </div>
              )}

              {/* Error Message */}
              {error && (
                <div
                  className="flex items-center space-x-2 p-3 bg-red-500/10 border border-red-500/30 rounded-lg"
                  data-testid="error-message"
                >
                  <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" aria-hidden="true" />
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}
            </div>
          </GameDialogBody>
        )}

        <GameDialogFooter>{footerContent}</GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
});

export default CompetitionDetailModal;
