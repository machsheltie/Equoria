/**
 * TrainingTab — lazy sub-panel for HorseDetailPage (Equoria-r22q)
 *
 * Integrates the full training flow with:
 * - DisciplinePicker for discipline selection, then one "Train — <fee>" button
 * - Training status and cooldown display
 *
 * Extracted from HorseDetailPage.tsx to enable React.lazy() code-splitting
 * so this ~330-line module only loads when the Training tab is first selected.
 *
 * Story 4-1: Training Session Interface - Task 6
 *
 * Owner ruling q163 (2026-10-28; Equoria-tjh8k, and "just a game: no
 * receipts" 2026-10-26): pick the discipline, then one "Train — 250" button,
 * the trainer's fee on the button. Old contract: picking a discipline opened a
 * Confirm Training dialog (TrainingConfirmModal, removed).
 *
 * Owner ruling q173 (2026-10-28; Equoria-6v2rt): success is the page itself
 * changing, no popup and no log. The discipline's score and the Training
 * Status update in place from the refetched horse and overview. Old contract:
 * a "Training Complete" result dialog (TrainingResultModal, removed).
 *
 * Equoria-mz0at.9: the horse page's shared authored look (styles/horsePage.css
 * and horseTraining.css). The flow, fee, refusals and result are unchanged.
 *
 * Equoria-wco76: a refusal and its link are said once, in Training Status. On
 * cooldown the status names the day and time the horse can train, and the
 * disciplines are listed with their training scores but none can be picked.
 */

import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, Clock, CheckCircle } from 'lucide-react';
import DisciplinePicker from '../../components/training/DisciplinePicker';
import Currency from '@/components/ui/Currency';
import { formatDateTime } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';
import { useTrainHorse, useTrainingOverview } from '../../hooks/api/useTraining';
import { canTrain, DISCIPLINES } from '../../lib/utils/training-utils';
import { isBadHealth } from '../../lib/healthWords';
import { useHorseTrainer } from '../../hooks/api/useTrainers';
import HorseTrainerPanel from './HorseTrainerPanel';
import type { Horse } from './HorseDetailPageTypes';
import '@/styles/horsePage.css';
import '@/styles/horseTraining.css';

/** "Wednesday, December 30 at 3:05 PM EST": a horse trains again a full week to the minute. */
const nextTrainingOptions: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
};

const allDisciplineIds = DISCIPLINES.map((discipline) => discipline.id);

const TrainingTab: React.FC<{ horse: Horse }> = ({ horse }) => {
  // Training flow state
  const [selectedDiscipline, setSelectedDiscipline] = useState<string | null>(null);
  const [trainingError, setTrainingError] = useState<string | null>(null);

  // Training hooks. Equoria-llhf6: destructure the query's error/refetch too —
  // a swallowed overview error (only `data`/`isLoading` read) let a FAILED fetch
  // fall through to the actionable "Ready to train!" state, because undefined
  // overview → null cooldown → isOnCooldown=false. A failed read must never
  // render a positive, actionable state (FRONTEND_ASYNC_STATE_DOCTRINE §1/§4).
  const {
    data: trainingOverview,
    isLoading: isStatusLoading,
    isError: isOverviewError,
    error: overviewError,
    refetch: refetchOverview,
  } = useTrainingOverview(horse.id);
  const trainHorse = useTrainHorse();
  // Equoria-r8a6h: the assigned trainer's per-session fee is what the button charges.
  const {
    assignment: horseTrainer,
    fee: trainerFee,
    isLoading: isTrainerLoading,
    isError: isTrainerError,
  } = useHorseTrainer(horse.id);
  // Owner ruling 2026-10-26 (q81): a trainer is required to train. With none assigned
  // the tab offers "Assign Trainer" instead of the discipline picker. A failed trainer
  // read says nothing here: the server's refusal stays the authority on a train click.
  const needsTrainer = !isTrainerLoading && !isTrainerError && horseTrainer === null;

  const trainerReason = `${horse.name} needs a trainer before training.`;

  // Check training eligibility
  const eligibility = canTrain({
    id: horse.id,
    name: horse.name,
    age: horse.age,
    // The server refuses a horse in Bad health (owner ruling 2026-10-23); never offer one.
    ineligibleReason: isBadHealth(horse.displayedHealth ?? horse.healthStatus)
      ? `${horse.name} is in Bad health and cannot train. Feed and vet to restore health.`
      : needsTrainer
        ? trainerReason
        : null,
    trainingCooldown: getGlobalCooldown(trainingOverview),
  });

  // Get global cooldown date (most recent cooldown across all disciplines)
  function getGlobalCooldown(
    overview: Array<{ discipline: string; nextEligibleDate?: string | null }> | undefined
  ): string | null {
    if (!overview || overview.length === 0) return null;

    const cooldowns = overview
      .filter((d) => d.nextEligibleDate)
      .map((d) => new Date(d.nextEligibleDate!))
      .filter((d) => d > new Date());

    if (cooldowns.length === 0) return null;

    // Return the earliest cooldown
    const earliest = cooldowns.sort((a, b) => a.getTime() - b.getTime())[0];
    return earliest.toISOString();
  }

  // Picking a discipline only selects it; the Train button below trains.
  const handleDisciplineSelect = (disciplineId: string) => {
    setSelectedDiscipline(disciplineId);
    setTrainingError(null);
  };

  // One click on Train, the fee on the button (owner ruling q163).
  const handleTrain = async () => {
    if (!selectedDiscipline) return;

    setTrainingError(null);

    try {
      await trainHorse.mutateAsync({
        horseId: horse.id,
        discipline: selectedDiscipline,
      });
      // The page changes in place: useTrainHorse refetches the horse and the
      // overview. Nothing stays picked, so the Train button goes.
      setSelectedDiscipline(null);
    } catch (error) {
      // The discipline stays picked so she can press Train again.
      setTrainingError(actionMessageFor(error, trainRefused, trainRefusalCodes));
    }
  };

  const globalCooldown = getGlobalCooldown(trainingOverview);
  const isOnCooldown = globalCooldown !== null;

  // Open the disciplines the moment the cooldown ends, without a page reload.
  const [, setCooldownEndedAt] = useState(0);
  useEffect(() => {
    if (!globalCooldown) return undefined;
    const timer = setTimeout(
      () => setCooldownEndedAt(Date.now()),
      new Date(globalCooldown).getTime() - Date.now() + 1000
    );
    return () => clearTimeout(timer);
  }, [globalCooldown]);

  // Determine if ineligibility is due to cooldown, or to a standing refusal (too
  // young, retired, Bad health): a refusal is never shown as "Ready to train".
  const isIneligibleDueToCooldown =
    !eligibility.eligible && eligibility.reason?.includes('cooldown');
  const isRefused = !eligibility.eligible && !isIneligibleDueToCooldown;
  // The missing trainer is the refusal: Training Status says it with the one
  // Assign Trainer link, so the trainer panel does not say it as well.
  const isRefusedForTrainer = isRefused && eligibility.reason === trainerReason;

  return (
    <div data-testid="training-tab">
      {!isRefusedForTrainer && <HorseTrainerPanel horseId={horse.id} />}

      {/* Training Status Section */}
      <section className="horse-page-section">
        <h3 className="horse-page-title">Training Status</h3>

        {isStatusLoading ? (
          <div className="horse-page-loading" data-testid="training-status-loading">
            Loading training status...
          </div>
        ) : isRefused ? (
          <div data-testid="training-status-ineligible">
            <div
              className="horse-page-notice horse-page-notice--danger"
              data-testid="training-eligibility-warning"
            >
              <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
              <div className="horse-page-notice__body">
                <h4 className="horse-page-notice__title">Training Not Available</h4>
                <p className="horse-page-text">{eligibility.reason}</p>
                {isRefusedForTrainer && (
                  <Link
                    to={`/trainers?horseId=${horse.id}`}
                    className="horse-page-link horse-page-link--standalone"
                    data-testid="training-assign-trainer"
                  >
                    Assign Trainer
                  </Link>
                )}
              </div>
            </div>
          </div>
        ) : isOnCooldown ? (
          <div
            className="horse-training__status horse-page-tone--gold"
            data-testid="training-status-cooldown"
          >
            <Clock className="horse-training__mark" aria-hidden="true" />
            <span>
              Next training available {formatDateTime(globalCooldown, nextTrainingOptions)}
            </span>
          </div>
        ) : isOverviewError ? (
          // Equoria-llhf6 — a FAILED overview fetch renders an honest error with
          // a retry (wired to the query's refetch), NEVER the actionable "Ready
          // to train!" state. Placed after the age/cooldown branches on purpose:
          // age-ineligibility is derived from horse.age (fetch-independent, so it
          // is honest even during an overview error), while cooldown/ready both
          // require a successful fetch — so gating the ready fallback behind the
          // error keeps "Ready to train!" reachable ONLY on a confirmed success.
          // Copy comes from the shared userMessageFor taxonomy (§3) — the raw
          // server error body is never surfaced.
          ((): React.ReactElement => {
            const { title, message, retryable } = userMessageFor(overviewError);
            return (
              <div
                className="horse-page-notice horse-page-notice--danger"
                data-testid="training-status-error"
                role="alert"
              >
                <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
                <div className="horse-page-notice__body">
                  <h4 className="horse-page-notice__title">
                    {title ?? 'Training status unavailable'}
                  </h4>
                  <p className="horse-page-text">{message}</p>
                  {retryable && (
                    <div className="horse-page-actions">
                      <button
                        type="button"
                        className="horse-page-button horse-page-button--quiet"
                        onClick={() => void refetchOverview()}
                      >
                        Try Again
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div
            className="horse-training__status horse-page-tone--good"
            data-testid="training-status-ready"
          >
            <CheckCircle className="horse-training__mark" aria-hidden="true" />
            <span>Ready to train!</span>
          </div>
        )}
      </section>

      {/* Discipline Picker Section — Equoria-llhf6: suppressed on a failed
          overview fetch. The picker is a positive-actionable surface whose
          disabled-discipline set is derived from the overview; with the fetch
          errored we can't know which disciplines are on cooldown, so presenting
          a fully-enabled picker would be the same false-actionable defect as the
          "Ready to train!" status (§1/§4). The error state's retry recovers it. */}
      {!isOverviewError &&
        !isTrainerLoading &&
        (eligibility.eligible || isIneligibleDueToCooldown) && (
          <section className="horse-page-section">
            <h3 className="horse-page-title">
              {isOnCooldown ? 'Training Scores' : 'Select Discipline'}
            </h3>
            <p className="horse-page-quiet horse-training__scores-note">
              Training scores are one part of a horse’s Discipline Scores. The full scores, with
              stats and tack added, are under Progression.
            </p>

            <DisciplinePicker
              selectedDiscipline={isOnCooldown ? null : selectedDiscipline}
              onSelectDiscipline={handleDisciplineSelect}
              disciplineScores={horse.disciplineScores || {}}
              disabledDisciplines={isOnCooldown ? allDisciplineIds : []}
              isLoading={isStatusLoading || trainHorse.isPending}
            />

            {selectedDiscipline && eligibility.eligible && (
              <div className="horse-page-actions horse-training__train">
                <button
                  type="button"
                  className="horse-page-button horse-page-button--primary"
                  data-testid="train-button"
                  disabled={trainHorse.isPending}
                  aria-busy={trainHorse.isPending || undefined}
                  onClick={() => void handleTrain()}
                >
                  {trainerFee > 0 ? (
                    <span>
                      Train — <Currency amount={trainerFee} />
                    </span>
                  ) : (
                    'Train'
                  )}
                </button>
              </div>
            )}
          </section>
        )}

      {/* Training Error Display */}
      {trainingError && (
        <div
          className="horse-page-section horse-page-notice horse-page-notice--danger"
          data-testid="training-error"
          role="alert"
        >
          <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <h4 className="horse-page-notice__title">Training Error</h4>
            <p className="horse-page-text">{trainingError}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrainingTab;
