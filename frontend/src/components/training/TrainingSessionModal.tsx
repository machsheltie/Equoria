/**
 * TrainingSessionModal Component
 *
 * A modal dialog for managing horse training sessions. Allows users to:
 * - Select a training discipline from 24 available options
 * - View current training status and scores
 * - Check eligibility before training
 * - Execute training sessions
 *
 * Features:
 * - Discipline selection
 * - The gain a session adds, as the server reports it (+5, or +6 with a revealed
 *   Eager Learner; Equoria-i6lbj)
 * - Eligibility checking with server-side validation
 * - Training execution; on success the popup closes and the Training Center
 *   row updates in place (owner ruling q173, 2026-10-28: no popups, no log).
 *   Old contract: a "Training Complete" results view (TrainingResultsDisplay,
 *   removed) stayed open until Close.
 * - Error handling with user-friendly messages
 * - The assigned trainer's fee on the train button (Equoria-yucph; owner rulings
 *   2026-10-22 and 2026-10-26: one click, one advertised charge, no receipt)
 *
 * Story: Training Trait Modifiers - Task 4
 * Migrated from hand-rolled `fixed inset-0` portal overlay → GameDialog
 * (Equoria-8l8zc, DECISIONS.md §8). The modal is mount-controlled by its
 * consumer (rendered only while a horse is selected), so GameDialog is held
 * `open` for its lifetime and `onOpenChange` routes Escape / backdrop /
 * outside-click dismissal back to `onClose`. Focus trap, scroll-lock, and focus
 * restoration come from the native Dialog primitive — no longer re-implemented.
 */

import { userMessageFor } from '@/lib/http/userMessage';
import { actionMessageFor, trainRefused } from '@/lib/http/actionMessage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GameDialog, GameDialogContent, GameDialogTitle } from '@/components/ui/game/GameDialog';
import {
  useTrainingEligibility,
  useTrainingSession,
  useTrainingStatus,
} from '@/hooks/api/useTraining';
import { useHorseTrainer } from '@/hooks/api/useTrainers';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import { Button } from '@/components/ui/button';
import type { TrainableHorse, TrainingResult } from '@/lib/api-client';
import DisciplineSelector from './DisciplineSelector';
import HorseStatsCard from './HorseStatsCard';
import EligibilityAlternatives from './EligibilityAlternatives';

interface TrainingSessionModalProps {
  horse: TrainableHorse;
  onClose: () => void;
  onCompleted?: (_result: TrainingResult) => void;
  /**
   * Equoria-9zluc: the user's real trainable-horses list, used to suggest
   * currently-eligible alternatives when this horse is ineligible
   * ("No dead ends" UX-spec rule). Optional — when omitted, the
   * alternatives block is skipped (the modal still shows the reason).
   */
  trainableHorses?: TrainableHorse[];
  /** Loading state of the trainable-horses query. */
  trainableHorsesLoading?: boolean;
  /**
   * Called when the user picks an eligible alternative horse; the caller
   * re-targets the flow to that horse.
   */
  onSwitchHorse?: (_horse: TrainableHorse) => void;
}

// Equoria-2dnd2: the krjw5 invalid-date guard + date+time formatting now come
// from the shared util. The prior bare toLocaleString() (locale-default
// "12/10/2025, 12:00:00 AM") is normalized to the canonical app format
// ("Dec 10, 2025, 12:00 AM"); the 'Date unavailable' fallback is preserved.
import { formatDateTime } from '@/lib/formatDate';

const TrainingSessionModal = ({
  horse,
  onClose,
  onCompleted,
  trainableHorses,
  trainableHorsesLoading,
  onSwitchHorse,
}: TrainingSessionModalProps) => {
  const [discipline, setDiscipline] = useState<string>('Barrel Racing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Owner ruling 2026-10-07: no discipline ranking or recommendation — the
  // player chooses.
  const {
    data: status,
    isError: statusReadFailed,
    refetch: refetchStatus,
  } = useTrainingStatus(horse.id, discipline);
  // Equoria-kuigk: while Try again runs, a first-time failure goes back to a pending
  // query (no error flag), so the retry is tracked here to keep the failure box, and
  // its locked button, on screen until the answer lands. Equoria-2fg5w: it names the
  // discipline being retried, so another discipline that is merely loading never
  // shows as failed.
  const [retryingDiscipline, setRetryingDiscipline] = useState<string | null>(null);
  const retrying = retryingDiscipline === discipline;
  const statusFailed = statusReadFailed || (retrying && !status);
  // Each failed retry gives the error a new identity, so a screen reader announces it
  // again instead of staying silent on an alert that never left the page.
  const [failedRetries, setFailedRetries] = useState(0);
  // Where focus goes once a retry settles (Equoria-2fg5w): the discipline retried,
  // and the two places it can land.
  const settledRetry = useRef<string | null>(null);
  const currentDiscipline = useRef(discipline);
  useEffect(() => {
    currentDiscipline.current = discipline;
  }, [discipline]);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);
  const {
    data: eligibility,
    isFetching: checking,
    refetch: checkEligibility,
  } = useTrainingEligibility(horse.id, discipline);
  const { mutateAsync: runTraining, isPending: isTraining } = useTrainingSession();
  // Equoria-yucph: the assigned trainer's per-session fee is the one charge this
  // click makes, so it goes on the button. No trainer read yet (or none assigned)
  // shows no price; the server stays the authority on what is charged.
  const { fee: trainerFee } = useHorseTrainer(horse.id);

  // Equoria-i6lbj: the gain comes from the server's status for this horse (the
  // same figure the training transaction adds), so a revealed Eager Learner's +6
  // shows and a hidden trait is never hinted at. Until the server answers, no
  // number is shown (async-state doctrine: never a plausible default).
  const currentScore = status?.score;
  const trainingGain = status?.expectedDisciplineGain;
  // Equoria-kuigk: a refetch that fails after an earlier success keeps the old
  // answer cached, but the number never sits beside the error.
  const expectedNewScore =
    !statusFailed && typeof currentScore === 'number' && typeof trainingGain === 'number'
      ? currentScore + trainingGain
      : null;

  useEffect(() => {
    setErrorMessage(null);
  }, [discipline]);

  // Equoria-2fg5w: the locked Try again button loses focus while it works, and on
  // success it is removed. When the retry settles, focus goes to Try again if it
  // failed again, otherwise to the value that arrived. Never when the player has
  // moved on to another discipline or another control.
  useEffect(() => {
    if (retryingDiscipline !== null || settledRetry.current === null) return;
    const settled = settledRetry.current;
    settledRetry.current = null;
    if (settled !== discipline) return;
    const active = document.activeElement;
    const adrift =
      !active ||
      active === document.body ||
      active === retryButtonRef.current ||
      active.getAttribute('role') === 'dialog';
    if (!adrift) return;
    (retryButtonRef.current ?? valueRef.current)?.focus();
  }, [retryingDiscipline, discipline]);

  const statusSummary = useMemo(() => {
    // Equoria-0oay8: a failed read never reads "Ready" (an older answer may still be
    // cached) and never sits on "Awaiting"; the retry is in the box below.
    if (statusFailed) return 'Status unavailable';
    if (!status) return 'Awaiting status...';
    // A null score is unknown, shown as the honest marker, never "Score null".
    const scoreText =
      status.score === undefined
        ? 'Score pending'
        : status.score === null
          ? 'Score —'
          : `Score ${status.score}`;
    // The server's verdict, not just the cooldown (Equoria-6m8zv): a refused
    // horse shows why instead of "Ready".
    const cooldownText = status.nextEligibleDate
      ? `Cooldown until ${formatDateTime(status.nextEligibleDate)}`
      : status.eligible === false
        ? status.reason || 'Cannot train right now'
        : 'Ready';
    return `${scoreText} - ${cooldownText}`;
  }, [status, statusFailed]);

  const handleCheckEligibility = async () => {
    try {
      setErrorMessage(null);
      await checkEligibility();
    } catch (error) {
      setErrorMessage(userMessageFor(error).message);
    }
  };

  const handleTrain = async () => {
    try {
      setErrorMessage(null);
      const result = await runTraining({ horseId: horse.id, discipline });
      onCompleted?.(result);
      // The popup closes; the row on the page shows the new state (q173).
      onClose();
    } catch (error) {
      setErrorMessage(actionMessageFor(error, trainRefused));
    }
  };

  return (
    <GameDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <GameDialogContent
        // Preserve the modal's bespoke deep-space surface + max-w-xl width and
        // make the long body scroll inside the panel (parity with the prior
        // max-h-[90vh] overflow-y-auto wrapper). max-w-xl overrides the default
        // max-w-lg from GameDialogContent.
        className="max-w-xl max-h-[90vh] overflow-y-auto"
        style={{ background: 'var(--bg-deep-space)', border: '1px solid rgba(200,168,78,0.25)' }}
        noDescription
        hideCloseButton
      >
        <>
          {/* Training Form */}
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-wide text-role-secondary">
                Training Session
              </p>
              <GameDialogTitle className="text-xl font-bold text-[var(--text-primary)]">
                {horse.name}
              </GameDialogTitle>
              <p className="text-sm text-role-secondary">
                Choose a discipline to train. Eligibility and cooldown are enforced server-side.
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-role-secondary hover:text-[var(--text-primary)] hover:bg-[var(--glass-glow)] transition-colors"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          {/* Horse Stats Display */}
          <div className="mt-4">
            <HorseStatsCard horse={horse} />
          </div>

          {/* Use new DisciplineSelector component */}
          <div className="mt-4">
            <DisciplineSelector
              selectedDiscipline={discipline}
              onDisciplineChange={setDiscipline}
            />
          </div>

          <div className="mt-3 rounded-md border border-[var(--role-neutral-border)] bg-[var(--role-neutral-bg)] px-3 py-2 text-sm text-[var(--text-primary)]">
            {statusSummary}
          </div>

          {/* Expected Score Display */}
          <div
            className="mt-3 rounded-md border border-[var(--alpha-gold-light-20)] bg-[var(--alpha-gold-light-5)] px-3 py-2 text-sm text-[var(--gold-300)]"
            data-testid="expected-score-display"
          >
            <span className="font-semibold">Expected New Score:</span>{' '}
            <span
              ref={valueRef}
              tabIndex={-1}
              className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-deep-space)]"
              data-testid="expected-score-value"
              role="status"
              aria-busy={(!status && !statusFailed) || (statusFailed && retrying)}
            >
              {expectedNewScore ?? (statusFailed ? 'Unavailable' : status ? '—' : 'Pending')}
            </span>
            {expectedNewScore !== null && (
              <span className="text-[var(--gold-400)] ml-2">
                (Current: {currentScore} + {trainingGain})
              </span>
            )}
            {statusFailed && (
              <div className="mt-1 flex items-center gap-3">
                <InlineError
                  key={failedRetries}
                  message="The training status could not be loaded."
                />
                <Button
                  ref={retryButtonRef}
                  type="button"
                  variant="secondary"
                  pending={retrying}
                  onClick={() => {
                    const retried = discipline;
                    setRetryingDiscipline(retried);
                    void refetchStatus()
                      .then((result) => {
                        // The result describes the observer's current discipline; only
                        // announce for the one that was retried.
                        if (result.isError && currentDiscipline.current === retried) {
                          setFailedRetries((count) => count + 1);
                        }
                      })
                      .finally(() => {
                        settledRetry.current = retried;
                        // Clear only this retry's own flag; another discipline's retry
                        // may have started since.
                        setRetryingDiscipline((cur) => (cur === retried ? null : cur));
                      });
                  }}
                >
                  Try again
                </Button>
              </div>
            )}
          </div>

          {eligibility && (
            <div
              className={`mt-3 rounded-md px-3 py-2 text-sm ${
                eligibility.eligible
                  ? 'border border-[var(--role-success-border)] bg-[var(--role-success-bg)] text-[var(--role-success-text)]'
                  : 'border border-[var(--role-warning-border)] bg-[var(--role-warning-bg)] text-[var(--role-warning-text)]'
              }`}
            >
              {eligibility.eligible
                ? 'Eligible to train'
                : eligibility.reason || 'Not eligible to train'}
            </div>
          )}

          {/* Equoria-9zluc — "No dead ends": when this horse is ineligible,
                suggest the user's real currently-eligible horses instead of
                stopping at the reason. */}
          {eligibility && !eligibility.eligible && onSwitchHorse && (
            <EligibilityAlternatives
              blockedHorseId={horse.horseId ?? horse.id}
              trainableHorses={trainableHorses}
              isLoading={trainableHorsesLoading}
              onSelectAlternative={onSwitchHorse}
            />
          )}

          {errorMessage && (
            <div className="mt-3 rounded-md border border-[var(--role-danger-border)] bg-[var(--role-danger-bg)] px-3 py-2 text-sm text-[var(--role-danger-text)]">
              {errorMessage}
            </div>
          )}

          <div className="mt-5 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleCheckEligibility}
              disabled={checking || isTraining}
              className="rounded-lg border border-[var(--btn-secondary-border)] px-4 py-2 text-sm font-semibold text-role-secondary hover:text-[var(--text-primary)] hover:border-[var(--btn-secondary-border-hover)] hover:bg-[var(--btn-secondary-bg-hover)] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checking ? 'Checking...' : 'Check Eligibility'}
            </button>
            <button
              type="button"
              onClick={handleTrain}
              disabled={isTraining}
              className="rounded-lg px-5 py-2 text-sm font-semibold transition-all hover:brightness-110 hover:shadow-[0_0_16px_rgba(200,168,78,0.3)] disabled:cursor-not-allowed disabled:opacity-70"
              style={{
                background:
                  'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-light) 100%)',
                color: 'var(--bg-deep-space)',
              }}
            >
              {isTraining ? (
                'Training...'
              ) : trainerFee > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  Train Horse <Currency amount={trainerFee} />
                </span>
              ) : (
                'Start Training'
              )}
            </button>
          </div>
        </>
      </GameDialogContent>
    </GameDialog>
  );
};

export default TrainingSessionModal;
