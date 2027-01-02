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
 * Equoria-iuh05: the cooldown rule is shared with the Quick Actions Train
 * button (hooks/useTrainingCooldown), and a horse too old to train is offered
 * no trainer.
 *
 * Equoria-6ylxn.3: Train sends the fee on its button. If the horse's trainer
 * charges another one now, nothing is charged and the button shows the new fee.
 *
 * Equoria-4ixyu.8: one press sends one session, and each horse has its own tab, so
 * an answer never clears the pick or shows a refusal on another horse's page.
 */

import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';
import React, { useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, Clock, CheckCircle } from 'lucide-react';
import DisciplinePicker from '../../components/training/DisciplinePicker';
import Currency from '@/components/ui/Currency';
import BusyStatus from '@/components/common/BusyStatus';
import { nextTrainingTime, useTrainingCooldown } from '@/hooks/useTrainingCooldown';
import { userMessageFor } from '@/lib/http/userMessage';
import { useTrainAtShownFee } from '../../hooks/api/useTrainAtShownFee';
import { useTrainingOverview } from '../../hooks/api/useTraining';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { canTrain, DISCIPLINES } from '../../lib/utils/training-utils';
import { isBadHealth } from '../../lib/healthWords';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import HorseTrainerPanel from './HorseTrainerPanel';
import type { Horse } from './HorseDetailPageTypes';
import '@/styles/horsePage.css';
import '@/styles/horseTraining.css';

const allDisciplineIds = DISCIPLINES.map((discipline) => discipline.id);

const TrainingOfHorse: React.FC<{ horse: Horse }> = ({ horse }) => {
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
    isFetching: isOverviewReading,
    isError: isOverviewError,
    error: overviewError,
    refetch: refetchOverview,
  } = useTrainingOverview(horse.id);
  // Equoria-r8a6h: the assigned trainer's per-session fee is what the button charges.
  const {
    train,
    isTraining,
    isTrainingNow,
    fee: trainerFee,
    feeOnly,
    trainer,
  } = useTrainAtShownFee(horse.id);
  // A fee just named by the server means there is a trainer, whatever the older read says.
  const isTrainerLoading = trainer.isLoading && !feeOnly;
  // Owner ruling 2026-10-26 (q81): a trainer is required to train. With none assigned
  // the tab offers "Assign Trainer" instead of the discipline picker. A failed trainer
  // read says nothing here: the server's refusal stays the authority on a train click.
  const needsTrainer =
    !feeOnly && !trainer.isLoading && !trainer.isError && trainer.assignment === null;

  const trainerReason = `${horse.name} needs a trainer before training.`;
  const globalCooldown = useTrainingCooldown(trainingOverview);
  const isOnCooldown = globalCooldown !== null;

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
    trainingCooldown: globalCooldown,
  });

  // The Train button is off while the session is sent and goes once it is counted. The keyboard
  // comes back once the rest has been read, to the button or to the status line (Equoria-r4j5y).
  const statusLine = useRef<HTMLDivElement>(null);
  // When that read failed the line is empty, and the keyboard goes to what says so.
  const readFailure = useRef<HTMLDivElement>(null);
  const tryAgain = useRef<HTMLButtonElement>(null);
  const isReadRetryable = isOverviewError && userMessageFor(overviewError).retryable;
  const isLineEmpty = isOverviewError && !isOnCooldown;
  const focus = useReturnFocus(
    isTraining,
    !isLineEmpty ? statusLine : isReadRetryable ? tryAgain : readFailure,
    isOverviewReading
  );

  // Picking a discipline only selects it; the Train button below trains.
  const handleDisciplineSelect = (disciplineId: string) => {
    setSelectedDiscipline(disciplineId);
    setTrainingError(null);
  };

  // One click on Train, the fee on the button (owner ruling q163).
  const handleTrain = async () => {
    if (!selectedDiscipline || isTrainingNow()) return;

    setTrainingError(null);

    try {
      await train(selectedDiscipline);
      // The page changes in place: useTrainHorse refetches the horse and the
      // overview. Nothing stays picked, so the Train button goes.
      setSelectedDiscipline(null);
    } catch (error) {
      // The discipline stays picked so she can press Train again.
      setTrainingError(actionMessageFor(error, trainRefused, trainRefusalCodes));
    }
  };

  // Determine if ineligibility is due to cooldown, or to a standing refusal (too
  // young, retired, Bad health): a refusal is never shown as "Ready to train".
  const isIneligibleDueToCooldown =
    !eligibility.eligible && eligibility.reason?.includes('cooldown');
  const isRefused = !eligibility.eligible && !isIneligibleDueToCooldown;
  // The missing trainer is the refusal: Training Status says it with the one
  // Assign Trainer link, so the trainer panel does not say it as well.
  const isRefusedForTrainer =
    isRefused &&
    eligibility.reason === trainerReason &&
    !isTooYoungToTrain(horse.age) &&
    !isTooOldToTrain(horse.age);

  return (
    <div data-testid="training-tab">
      {!isRefusedForTrainer && <HorseTrainerPanel horseId={horse.id} age={horse.age} />}

      {/* Training Status Section */}
      <section className="horse-page-section">
        <h3 className="horse-page-title">Training Status</h3>

        {/* Always here, so a screen reader hears the day the horse can train
            and, when the cooldown ends, that it can. */}
        <div
          ref={statusLine}
          tabIndex={-1}
          role="status"
          className="horse-training__rest"
          data-testid="training-status-line"
        >
          {!isStatusLoading &&
            !isRefused &&
            (globalCooldown ? (
              <div
                className="horse-training__status horse-page-tone--gold"
                data-testid="training-status-cooldown"
              >
                <Clock className="horse-training__mark" aria-hidden="true" />
                <span>Next training available {nextTrainingTime(globalCooldown)}</span>
              </div>
            ) : (
              !isOverviewError && (
                <div
                  className="horse-training__status horse-page-tone--good"
                  data-testid="training-status-ready"
                >
                  <CheckCircle className="horse-training__mark" aria-hidden="true" />
                  <span>Ready to train!</span>
                </div>
              )
            ))}
        </div>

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
        ) : !isOnCooldown && isOverviewError ? (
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
                ref={readFailure}
                tabIndex={-1}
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
                        ref={tryAgain}
                        type="button"
                        className="horse-page-button horse-page-button--quiet"
                        onClick={() => void refetchOverview()}
                        onKeyDown={ignoreHeldEnter}
                      >
                        Try Again
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : null}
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
              isLoading={isStatusLoading || isTraining}
            />

            {selectedDiscipline && eligibility.eligible && (
              <div className="horse-page-actions horse-training__train">
                <button
                  type="button"
                  className="horse-page-button horse-page-button--primary"
                  data-testid="train-button"
                  disabled={isTraining}
                  aria-busy={isTraining || undefined}
                  onClick={(event) => {
                    if (isTrainingNow()) return;
                    focus.pressed(event.currentTarget);
                    void handleTrain().finally(focus.settled);
                  }}
                  onKeyDown={ignoreHeldEnter}
                >
                  {trainerFee > 0 ? (
                    <span>
                      Train — <Currency amount={trainerFee} />
                    </span>
                  ) : (
                    'Train'
                  )}
                </button>
                <BusyStatus busy={isTraining} words="Sending your horse to train…" />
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

const TrainingTab: React.FC<{ horse: Horse }> = ({ horse }) => (
  <TrainingOfHorse key={horse.id} horse={horse} />
);

export default TrainingTab;
