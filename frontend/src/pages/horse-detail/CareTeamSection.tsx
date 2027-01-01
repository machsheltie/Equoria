/**
 * CareTeamSection: the horse's Care Team on the horse page (owner request
 * 2026-10-28, Equoria-a6t0u). The section that showed the assigned trainer is
 * now "Care Team", a ledger of three lines: Assigned Trainer, Assigned Groom
 * and Assigned Rider, shown at every age (owner, 2026-10-28; visitor view is
 * separate and unchanged, q205).
 *
 * Each line reads data the game already serves elsewhere: the trainer from the
 * trainer assignments (the same read the train button uses), the groom from the
 * horse's daily care status (the same read as the Care area), and the rider
 * from the rider assignments. Each line keeps its own loading and error state,
 * so one failed read never blanks the others. With nobody assigned, a line
 * offers the same assign step the action bar does.
 *
 * Owner ruling 2026-10-28 (Equoria-67yn9, supersedes q217): Last Trained sits
 * on the Assigned Trainer line and Last Groomed on the Assigned Groom line;
 * they left Horse Details, so each date shows in one place only. The date
 * glows when the server says the horse can be trained / groomed now, with a
 * text note, never color alone.
 *
 * Equoria-40uae (owner ruling 2026-12-02): under each assigned person, how well
 * the horse knows them: the pair's familiarity out of 100, the days they have
 * spent assigned together, and the day's gain with how it adds up. Read from
 * the horse's own familiarity read; its failure leaves the staff lines alone.
 * The reasons are listed in words only, with no points beside them (Q-DESK-505
 * with q164, Equoria-tj2j9; old contract: 'Personalities suit each other +1').
 * A groom's day carries no gain (it would give away the groom's personality fit,
 * Q-DESK-546 A, Equoria-07ymp), so its line names the day without a number.
 */

import React from 'react';
import { Link } from 'react-router';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import TrainerPersonalityBadge from '@/components/trainer/TrainerPersonalityBadge';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { isStaffLevel } from '@/lib/staffLevels';
import { useHorseTrainer } from '@/hooks/api/useTrainers';
import { useCareStatus } from '@/hooks/api/useGroomCare';
import { useRiderAssignments } from '@/hooks/api/useRiders';
import { useHorseStaffFamiliarity } from '@/hooks/api/useHorses';
import type { StaffFamiliarity } from '@/lib/api/horses';
import { userMessageFor } from '@/lib/http/userMessage';
import { formatDate } from '@/lib/formatDate';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import type { HorseCareStatus } from '@/lib/api/horseCareStatus';
import '@/styles/horsePage.css';
import '@/styles/horseCare.css';

/** "Last Trained: May 3, 2026" under a staff line; glows when ready now. */
const CareDate: React.FC<{
  label: string;
  date: string | null;
  ready: boolean | null;
  testId: string;
}> = ({ label, date, ready, testId }) => (
  <span
    className="horse-status__care-date"
    data-testid={testId}
    data-glow={ready === true ? 'ready' : 'none'}
  >
    {label}: {formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' }, 'Never')}
    {ready === true && <span className="horse-status__spoken"> (ready now)</span>}
  </span>
);

const signed = (points: number) => (points > 0 ? `+${points}` : `${points}`);

/** When a day still to come arrives: with the grooming, or overnight. */
const comingWhen = (staffType: StaffFamiliarity['staffType']) =>
  staffType === 'groom' ? "with today's grooming" : 'overnight';

/** The day's part of the line: "+3 today", or for a day without a gain (a groom's) its words only. */
const dayText = (entry: StaffFamiliarity, today: NonNullable<StaffFamiliarity['today']>) => {
  if (typeof today.gain !== 'number') {
    return today.accrued ? 'groomed today' : `counts ${comingWhen(entry.staffType)}`;
  }
  return today.accrued
    ? `${signed(today.gain)} today`
    : `${signed(today.gain)} ${comingWhen(entry.staffType)}`;
};

/**
 * "Familiarity 12 of 100 · 6 days together · +3 today", and the reasons behind
 * today's gain, in words. Shows nothing while loading or before the pair has a record; says so
 * plainly when the read failed.
 */
const FamiliarityNote: React.FC<{
  entry: StaffFamiliarity | null;
  isPending: boolean;
  isError: boolean;
  testId: string;
}> = ({ entry, isPending, isError, testId }) => {
  if (isPending) {
    return null;
  }
  if (isError) {
    return (
      <span className="horse-status__familiarity" data-testid={testId}>
        Familiarity could not be read just now.
      </span>
    );
  }
  // No record yet (an assignment older than familiarity, before its first day):
  // nothing to say, rather than a made-up zero.
  if (!entry) {
    return null;
  }
  const days = entry.activeAssignmentDays;
  const today = entry.today;
  return (
    <div className="horse-status__familiarity" data-testid={testId}>
      Familiarity {entry.score} of 100 · {days} {days === 1 ? 'day' : 'days'} together
      {today && (
        <>
          {' · '}
          {dayText(entry, today)}
          <details className="horse-status__familiarity-why">
            <summary>How today adds up</summary>
            <ul>
              {today.breakdown.map((line) => (
                <li key={`${line.key}-${line.label}`}>{line.label}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  );
};

/** One Care Team line: loading, then error with Try Again, then the content. */
const StaffRow: React.FC<{
  label: string;
  testId: string;
  isPending: boolean;
  error: unknown;
  loadingText: string;
  onRetry: () => void;
  children: React.ReactNode;
  /** Shown whatever this line's own read is doing (the care date). */
  after?: React.ReactNode;
}> = ({ label, testId, isPending, error, loadingText, onRetry, children, after }) => (
  <div className="horse-page-ledger__row">
    <dt className="horse-page-ledger__label">{label}</dt>
    <dd className="horse-page-ledger__value" data-testid={testId}>
      {isPending ? (
        <span className="horse-page-quiet" role="status">
          {loadingText}
        </span>
      ) : error ? (
        <span className="horse-care__line">
          <InlineError message={userMessageFor(error).message} />
          <button
            type="button"
            className="horse-page-link horse-page-link--standalone"
            onClick={onRetry}
          >
            Try Again
          </button>
        </span>
      ) : (
        children
      )}
      {after}
    </dd>
  </div>
);

const assignLinkClass = 'horse-page-link horse-page-link--standalone';

type VisitCareTeam = Record<
  'trainer' | 'groom' | 'rider',
  { name: string; starLevel: string } | null
>;

const visitorRoles = [
  { key: 'trainer', label: 'Assigned Trainer', none: 'No trainer assigned.' },
  { key: 'groom', label: 'Assigned Groom', none: 'No groom assigned.' },
  { key: 'rider', label: 'Assigned Rider', none: 'No rider assigned.' },
] as const;

/**
 * The Care Team on a visitor's page (q205): the same three lines, read from
 * the visit, with no assign links.
 */
export const VisitorCareTeam: React.FC<{ careTeam: VisitCareTeam | null }> = ({ careTeam }) => (
  <section
    className="horse-page-section"
    aria-labelledby="care-team-heading"
    data-testid="care-team"
  >
    <h3 id="care-team-heading" className="horse-page-title">
      Care Team
    </h3>
    <dl className="horse-page-ledger">
      {visitorRoles.map((role) => {
        const member = careTeam?.[role.key] ?? null;
        return (
          <div key={role.key} className="horse-page-ledger__row">
            <dt className="horse-page-ledger__label">{role.label}</dt>
            <dd className="horse-page-ledger__value" data-testid={`care-team-${role.key}`}>
              {member ? (
                <span>
                  {member.name}{' '}
                  {isStaffLevel(member.starLevel) && <StaffLevelStars level={member.starLevel} />}
                </span>
              ) : (
                <span className="horse-care__vacant">{role.none}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  </section>
);

const CareTeamSection: React.FC<{
  horseId: number;
  /** In game years. A foal is offered no trainer or rider; a horse too old to train, no trainer. */
  age?: number;
  onAssignRider?: () => void;
  /** The horse's care dates (Horse Details' read); absent while loading or failed. */
  careDates?: HorseCareStatus;
}> = ({ horseId, age, onAssignRider, careDates }) => {
  const trainer = useHorseTrainer(horseId);
  const care = useCareStatus(horseId);
  const riderAssignments = useRiderAssignments();
  const familiarity = useHorseStaffFamiliarity(horseId);
  const familiarityFor = (staffType: StaffFamiliarity['staffType'], staffId: number | undefined) =>
    (Array.isArray(familiarity.data) ? familiarity.data : []).find(
      (entry) => entry.staffType === staffType && entry.staff.id === Number(staffId)
    ) ?? null;
  const familiarityNote = (
    staffType: StaffFamiliarity['staffType'],
    staffId: number | undefined
  ) => (
    <FamiliarityNote
      entry={familiarityFor(staffType, staffId)}
      isPending={familiarity.isPending}
      isError={familiarity.isError}
      testId={`care-team-${staffType}-familiarity`}
    />
  );

  const groom = care.data?.groom ?? null;
  // The same guard useHorseTrainer applies to its assignment list: a body that
  // is not a list names no rider rather than breaking the page.
  const riderRows = Array.isArray(riderAssignments.data) ? riderAssignments.data : [];
  const riderAssignment =
    riderRows.find((a) => a.isActive && Number(a.horseId) === horseId) ?? null;

  return (
    <section
      className="horse-page-section"
      aria-labelledby="care-team-heading"
      data-testid="care-team"
    >
      <h3 id="care-team-heading" className="horse-page-title">
        Care Team
      </h3>
      <dl className="horse-page-ledger">
        <StaffRow
          label="Assigned Trainer"
          testId="care-team-trainer"
          // After a refused Train press named another fee, the trainer read before it is old.
          isPending={trainer.isLoading || (trainer.feeOnly && trainer.isFetching)}
          error={trainer.isError ? trainer.error : null}
          loadingText="Loading trainer…"
          onRetry={() => trainer.refetch()}
          after={
            <>
              {trainer.assignment &&
                !trainer.feeOnly &&
                familiarityNote('trainer', trainer.assignment.trainerId)}
              {careDates && (
                <CareDate
                  label="Last Trained"
                  date={careDates.lastTrainedAt}
                  ready={careDates.canTrainNow}
                  testId="last-trained"
                />
              )}
            </>
          }
        >
          {trainer.assignment ? (
            <span className="horse-care__line">
              <Link
                to={`/trainers/${trainer.assignment.trainerId}`}
                className="horse-page-link horse-page-link--standalone"
                data-testid="care-team-trainer-link"
              >
                {trainer.assignment.trainerName}
              </Link>
              {isStaffLevel(trainer.assignment.trainerStarLevel) && (
                <StaffLevelStars level={trainer.assignment.trainerStarLevel} />
              )}
              <TrainerPersonalityBadge
                personality={trainer.assignment.trainerPersonality}
                size="sm"
              />
              {!isTooOldToTrain(age) && (
                <span className="horse-care__fee">
                  <Currency amount={trainer.fee} /> per session
                </span>
              )}
            </span>
          ) : (
            <span className="horse-care__vacant">
              No trainer assigned.{' '}
              {!isTooOldToTrain(age) && !isTooYoungToTrain(age) && (
                <Link to={`/trainers?horseId=${horseId}`} className={assignLinkClass}>
                  Assign Trainer
                </Link>
              )}
            </span>
          )}
        </StaffRow>

        <StaffRow
          label="Assigned Groom"
          testId="care-team-groom"
          isPending={care.isPending}
          error={care.isError ? care.error : null}
          loadingText="Loading groom…"
          onRetry={() => care.refetch()}
          after={
            <>
              {groom && familiarityNote('groom', groom.id)}
              {careDates && (
                <CareDate
                  label="Last Groomed"
                  date={careDates.lastGroomed}
                  ready={careDates.canGroomToday}
                  testId="last-groomed"
                />
              )}
            </>
          }
        >
          {groom ? (
            <span>
              {groom.name}{' '}
              {isStaffLevel(groom.starLevel) && <StaffLevelStars level={groom.starLevel} />}
            </span>
          ) : (
            <span className="horse-care__vacant">
              No groom assigned.{' '}
              <Link to={`/grooms?horseId=${horseId}`} className={assignLinkClass}>
                Assign Groom
              </Link>
            </span>
          )}
        </StaffRow>

        <StaffRow
          label="Assigned Rider"
          testId="care-team-rider"
          isPending={riderAssignments.isPending}
          error={riderAssignments.isError ? riderAssignments.error : null}
          loadingText="Loading rider…"
          onRetry={() => riderAssignments.refetch()}
          after={riderAssignment && familiarityNote('rider', riderAssignment.riderId)}
        >
          {riderAssignment ? (
            <span>
              {riderAssignment.riderName ?? '—'}{' '}
              {isStaffLevel(riderAssignment.riderStarLevel) && (
                <StaffLevelStars level={riderAssignment.riderStarLevel} />
              )}
            </span>
          ) : (
            <span className="horse-care__vacant">
              No rider assigned.{' '}
              {!isTooYoungToTrain(age) &&
                (onAssignRider ? (
                  <button type="button" className={assignLinkClass} onClick={onAssignRider}>
                    Assign Rider
                  </button>
                ) : (
                  <Link to="/riders" className={assignLinkClass}>
                    Assign Rider
                  </Link>
                ))}
            </span>
          )}
        </StaffRow>
      </dl>
    </section>
  );
};

export default CareTeamSection;
