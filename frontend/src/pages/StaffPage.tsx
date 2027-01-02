/**
 * StaffPage — the people a player has already hired (Equoria-rdg0d, owner q69).
 *
 * Grooms, riders and trainers in one place, with the real weekly pay state.
 * Browsing and hiring stay under World (Groom Quarters, Rider Hall, Trainer
 * Academy); this page is for the staff a player already has.
 *
 * What the game actually does, read from the backend and not invented here:
 *  - Payday is the player's job (owner rulings 2026-10-28; q268, Equoria-hc96y): each
 *    groom and rider has a Pay button with the fee on it, pressed any time during the
 *    week. One click pays; the row updates in place, with no receipt or confirm step.
 *    The week ends Saturday night at midnight Eastern (Q-DESK-1077 A). A groom or rider left unpaid then cannot
 *    work or ride until paid, and leaves if the next week ends unpaid as well. Missed
 *    weeks are owed and are paid with the next press the coins cover (GET
 *    /groom-salaries/pay-status, GET /riders/pay-status); until then they cannot work,
 *    even with this week paid.
 *  - Trainers are paid per training session, when the player presses Train Horse, so
 *    they have no weekly pay state and none is shown. Leaving warnings are for unpaid
 *    grooms and riders, and only here.
 *
 * Composition: an open roll of names under three headings, separated by rules —
 * no cards, no stat tiles. Staff are fixed characters; no XP is shown.
 */

import React, { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { AlertTriangle, CheckCircle2, UsersRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useUserGrooms } from '@/hooks/api/useGrooms';
import { useUserRiders } from '@/hooks/api/useRiders';
import { useUserTrainers } from '@/hooks/api/useTrainers';
import {
  useGroomPay,
  useGroomsBeingPaid,
  usePayGroom,
  usePayRider,
  useRiderPay,
  useRidersBeingPaid,
} from '@/hooks/api/useStaffPay';
import type { StaffPayLine } from '@/lib/api/staffPay';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/button';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { formatDate } from '@/lib/formatDate';
import { gameDateKey } from '@/lib/gameTime';
import { userMessageFor } from '@/lib/http/userMessage';
import { actionMessageFor, priceChangedCopy } from '@/lib/http/actionMessage';
import '@/styles/staffPage.css';

function coins(amount: number): string {
  return amount.toLocaleString();
}

const payRefusalCopy = {
  insufficientFunds: "Your balance doesn't cover this pay.",
  alreadyPaid: 'Already paid for this week.',
  ...priceChangedCopy,
};

interface RollProps {
  heading: string;
  headingId: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}

function Roll({ heading, headingId, children, footer }: RollProps) {
  return (
    <section aria-labelledby={headingId} className="mt-10 first:mt-0">
      <h2
        id={headingId}
        className="text-2xl text-[var(--gold-light)]"
        style={{ fontFamily: 'var(--font-entity)' }}
      >
        {heading}
      </h2>
      <div className="mt-1 h-px bg-gradient-to-r from-[var(--gold-primary)] via-[var(--gold-dim)]/40 to-transparent" />
      <div className="mt-2">{children}</div>
      <p className="mt-3 text-sm">{footer}</p>
    </section>
  );
}

function Row({
  name,
  line,
  side,
  note,
  testId,
}: {
  name: string;
  line: React.ReactNode;
  side: React.ReactNode;
  note?: React.ReactNode;
  testId: string;
}) {
  return (
    <li
      data-testid={testId}
      className="staff-row border-b border-[var(--glass-border)] py-4 last:border-b-0"
    >
      <div className="staff-row__who">
        <p className="text-base font-semibold text-[var(--text-primary)]">{name}</p>
        <div className="text-sm text-[var(--text-secondary)]">{line}</div>
      </div>
      <div className="staff-row__pay text-sm">{side}</div>
      {note && <div className="staff-row__note mt-2">{note}</div>}
    </li>
  );
}

/**
 * This week is paid and only older weeks are owed: the button takes just those. Not known from
 * the amount a refused press named, which may only happen to equal the older weeks.
 */
const onlyOlderPayLeft = (line: StaffPayLine) =>
  !line.amountOnly && line.owedDue > 0 && line.owedDue === line.amountDue;

/**
 * The last day to pay someone for whom it is not this week's Saturday: the game was late to say they
 * were unpaid, so they have a later week to be paid in (owner ruling Q-DESK-1156 A), or this week is
 * paid and older ones are owed, or their day has just passed. Null for everyone else.
 */
function laterLastDay(line?: StaffPayLine, weekEndsAt?: string): string | null {
  if (!line?.lastDayToPay || !weekEndsAt) return null;
  const lastDayOfWeek = gameDateKey(new Date(weekEndsAt).getTime() - 1);
  if (line.lastDayToPay === lastDayOfWeek) return null;
  return formatDate(line.lastDayToPay, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** When an unpaid groom or rider leaves, on their own row. */
const leavesNote = (name: string, laterDay: string | null) => (
  <p className="text-sm text-[var(--status-warning)]">
    {laterDay
      ? `${name} leaves if still unpaid after ${laterDay}.`
      : `${name} leaves if this week ends unpaid as well.`}
  </p>
);

/** The same at the top of the page, for one whose last day is not this week's Saturday. */
const leavesLater = (id: number, name: string, work: 'work' | 'ride', laterDay: string | null) => (
  <p key={`${work}-${id}`}>
    <span className="font-semibold">{name}</span> cannot {work} until paid, and leaves your stable
    if still unpaid after {laterDay}.
  </p>
);

/**
 * What a groom's unpaid weeks mean for them. With only older weeks owed they cannot work but do
 * not leave this Sunday (owner rulings Q-DESK-1017 B, Q-DESK-1075 A).
 */
function groomPayNote(name: string, line: StaffPayLine, weekEndsAt?: string): React.ReactNode {
  const laterDay = laterLastDay(line, weekEndsAt);
  if (onlyOlderPayLeft(line)) {
    return (
      <>
        <p className="text-sm text-[var(--status-warning)]">
          {name} cannot work until the older pay is paid.
        </p>
        {laterDay && leavesNote(name, laterDay)}
      </>
    );
  }
  const owedAfterThisPress = line.owed - line.owedDue;
  if (!line.feeUnpaid && owedAfterThisPress <= 0) return undefined;
  return (
    <>
      {line.feeUnpaid && leavesNote(name, laterDay)}
      {owedAfterThisPress > 0 && (
        <p className="text-sm text-[var(--status-warning)]">
          {coins(owedAfterThisPress)} EQ for older weeks is still owed. {name} cannot work until it
          is paid.
        </p>
      )}
    </>
  );
}

/**
 * One groom's or rider's weekly pay: the fee on the button, one click, no receipt.
 * Disabled once this week is paid or while the balance is short; the fee still shows.
 * After a refused press only the new amount is known, so the older figures go until the re-read.
 */
function PayAction({
  label,
  line,
  onPay,
  pending,
  reading,
  error,
  testId,
  unpaidLabel,
}: {
  label: string;
  line: StaffPayLine;
  /** The answer to the press; nothing when this one is already on its way. */
  onPay: () => Promise<unknown> | undefined;
  pending: boolean;
  /** The pay is being read again. */
  reading: boolean;
  error: unknown;
  testId: string;
  unpaidLabel: string;
}) {
  // A keyboard on the button rests on the line under it once there is nothing to press. After a
  // refusal the pay is read again, and that can say as much (Equoria-r4j5y).
  const rest = useRef<HTMLParagraphElement>(null);
  const focus = useReturnFocus(pending || (Boolean(error) && reading), rest);
  return (
    <>
      {!line.amountOnly && (
        <p className="text-[var(--text-secondary)]">{coins(line.weeklyFee)} EQ a week</p>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="mt-1"
        onClick={(event) => {
          const answer = onPay();
          if (!answer) return;
          focus.pressed(event.currentTarget);
          // A refusal is said below, from the mutation.
          void answer.catch(() => undefined).finally(focus.settled);
        }}
        onKeyDown={ignoreHeldEnter}
        disabled={line.paidThisWeek || !line.canAfford}
        pending={pending}
        data-testid={testId}
      >
        {label} · {coins(line.amountDue)}
        {'\u00a0'}EQ
      </Button>
      {line.paidThisWeek ? (
        <p
          ref={rest}
          tabIndex={-1}
          className="staff-row__rest mt-1 flex items-center gap-1.5 text-[var(--status-success)] sm:justify-end"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Paid this week
        </p>
      ) : line.feeUnpaid ? (
        <p
          ref={rest}
          tabIndex={-1}
          className="staff-row__rest mt-1 flex items-center gap-1.5 font-semibold text-[var(--status-warning)] sm:justify-end"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {unpaidLabel}
        </p>
      ) : !line.canAfford ? (
        <p ref={rest} tabIndex={-1} className="staff-row__rest mt-1 text-[var(--text-secondary)]">
          Not enough EQ
        </p>
      ) : null}
      {line.owedDue > 0 && !line.amountOnly && (
        <p className="text-xs text-[var(--text-secondary)]">
          Includes {coins(line.owedDue)} EQ owed from earlier weeks
        </p>
      )}
      {error ? (
        <div className="mt-1">
          <InlineError message={actionMessageFor(error, {}, payRefusalCopy)} />
        </div>
      ) : null}
    </>
  );
}

const StaffPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id ?? '';

  const grooms = useUserGrooms(userId);
  const groomPay = useGroomPay(Boolean(userId));
  const riders = useUserRiders(userId);
  const riderPay = useRiderPay(Boolean(userId));
  const trainers = useUserTrainers(userId);
  const payGroom = usePayGroom();
  const payRider = usePayRider();
  const groomsBeingPaid = useGroomsBeingPaid();
  const ridersBeingPaid = useRidersBeingPaid();

  const groomPayFor = (groomId: number) =>
    groomPay.data?.grooms.find((entry) => entry.groomId === groomId);
  const riderPayFor = (riderId: number) =>
    riderPay.data?.riders.find((entry) => entry.riderId === riderId);

  const groomLaterDay = (groomId: number) =>
    laterLastDay(groomPayFor(groomId), groomPay.data?.weekEndsAt);
  const riderLaterDay = (riderId: number) =>
    laterLastDay(riderPayFor(riderId), riderPay.data?.weekEndsAt);

  const unpaidGrooms = (grooms.data ?? []).filter((groom) => {
    const pay = groomPayFor(groom.id);
    return pay?.feeUnpaid && !onlyOlderPayLeft(pay);
  });
  // As for grooms: which week a rider has left is known only once their pay is read.
  const riderUnpaid = (riderId: number) => Boolean(riderPayFor(riderId)?.feeUnpaid);
  const unpaidRiders = (riders.data ?? []).filter((rider) => riderUnpaid(rider.id));
  const leavingSoon = unpaidGrooms.filter((groom) => !groomLaterDay(groom.id));
  const ridersLeavingSoon = unpaidRiders.filter((rider) => !riderLaterDay(rider.id));
  const leavingLater = [
    ...unpaidGrooms
      .filter((groom) => groomLaterDay(groom.id))
      .map((groom) => leavesLater(groom.id, groom.name, 'work', groomLaterDay(groom.id))),
    ...unpaidRiders
      .filter((rider) => riderLaterDay(rider.id))
      .map((rider) =>
        leavesLater(
          rider.id,
          rider.name || `${rider.firstName} ${rider.lastName}`,
          'ride',
          riderLaterDay(rider.id)
        )
      ),
  ];

  const emptyRoll = (title: string, description: string, label: string, to: string) => (
    <EmptyState
      variant="first-use"
      title={title}
      description={description}
      secondaryAction={{ label, onClick: () => navigate(to) }}
    />
  );

  const payUnavailable = (pending: boolean) => (
    <p className="text-[var(--text-secondary)]">
      {pending ? 'Checking pay…' : 'Pay status unavailable'}
    </p>
  );

  return (
    <PageContainer variant="wide" padded={false} className="pb-8">
      <PageHeader
        title="Staff"
        subtitle="The grooms, riders and trainers who work for your stable"
        icon={<UsersRound className="h-6 w-6 text-[var(--gold-primary)]" aria-hidden="true" />}
      />

      <p className="mt-4 text-sm text-[var(--text-secondary)]">
        The pay week for grooms and riders ends Saturday night at midnight (Eastern).
      </p>

      {unpaidGrooms.length + unpaidRiders.length > 0 && (
        <div
          role="alert"
          data-testid="staff-leaving-warning"
          className="staff-warning mt-6 flex gap-3 border-l-2 border-l-[var(--status-warning)] py-1 pl-4"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]"
            aria-hidden="true"
          />
          <div className="staff-warning__words space-y-2 text-[var(--text-primary)]">
            {leavingSoon.length > 0 && (
              <p>
                <span className="font-semibold">
                  {leavingSoon.map((groom) => groom.name).join(', ')}
                </span>{' '}
                {leavingSoon.length === 1 ? 'was' : 'were'} not paid last week and cannot work until
                paid. {leavingSoon.length === 1 ? 'This groom leaves' : 'They leave'} your stable if
                this week ends unpaid too.
              </p>
            )}
            {ridersLeavingSoon.length > 0 && (
              <p>
                <span className="font-semibold">
                  {ridersLeavingSoon
                    .map((rider) => rider.name || `${rider.firstName} ${rider.lastName}`)
                    .join(', ')}
                </span>{' '}
                {ridersLeavingSoon.length === 1 ? 'was' : 'were'} not paid last week and cannot ride
                until paid. {ridersLeavingSoon.length === 1 ? 'This rider leaves' : 'They leave'}{' '}
                your stable if this week ends unpaid too.
              </p>
            )}
            {leavingLater}
          </div>
        </div>
      )}

      <div className="mt-8">
        <Roll
          heading="Grooms"
          headingId="staff-grooms"
          footer={
            <Link
              to="/grooms"
              className="text-[var(--link-gold)] underline-offset-2 hover:underline"
            >
              Open Groom Quarters to assign or hire grooms
            </Link>
          }
        >
          {grooms.isPending ? (
            <SectionLoading label="Loading your grooms" />
          ) : grooms.isError && !grooms.data ? (
            <ErrorState
              message={userMessageFor(grooms.error).message}
              retry={{ label: 'Try Again', onClick: () => void grooms.refetch() }}
              focusOnMount={false}
            />
          ) : grooms.data.length === 0 ? (
            emptyRoll(
              'No grooms yet',
              'Hire a groom to keep your horses cared for.',
              'Visit Groom Quarters',
              '/grooms'
            )
          ) : (
            <>
              {groomPay.isError && (
                <ErrorState
                  title="Pay status unavailable"
                  message={userMessageFor(groomPay.error).message}
                  retry={{ label: 'Try Again', onClick: () => void groomPay.refetch() }}
                  focusOnMount={false}
                />
              )}
              <ul>
                {grooms.data.map((groom) => {
                  const pay = groomPayFor(groom.id);
                  return (
                    <Row
                      key={groom.id}
                      testId={`staff-groom-${groom.id}`}
                      name={groom.name}
                      line={<StaffLevelStars level={groom.starLevel} />}
                      side={
                        pay ? (
                          <PayAction
                            label="Pay Groom"
                            line={pay}
                            onPay={() => {
                              if (groomsBeingPaid.isBusy(groom.id)) return undefined;
                              return payGroom.mutateAsync({
                                groomId: groom.id,
                                price: pay.amountDue,
                              });
                            }}
                            pending={groomsBeingPaid.looksBusy(groom.id)}
                            reading={groomPay.isFetching}
                            error={payGroom.variables?.groomId === groom.id ? payGroom.error : null}
                            testId={`pay-groom-${groom.id}`}
                            unpaidLabel="Not paid — not working until paid"
                          />
                        ) : (
                          payUnavailable(groomPay.isPending)
                        )
                      }
                      note={
                        pay && !pay.amountOnly
                          ? groomPayNote(groom.name, pay, groomPay.data?.weekEndsAt)
                          : undefined
                      }
                    />
                  );
                })}
              </ul>
            </>
          )}
        </Roll>

        <Roll
          heading="Riders"
          headingId="staff-riders"
          footer={
            <Link
              to="/riders"
              className="text-[var(--link-gold)] underline-offset-2 hover:underline"
            >
              Open the Rider Hall to assign or hire riders
            </Link>
          }
        >
          {riders.isPending ? (
            <SectionLoading label="Loading your riders" />
          ) : riders.isError && !riders.data ? (
            <ErrorState
              message={userMessageFor(riders.error).message}
              retry={{ label: 'Try Again', onClick: () => void riders.refetch() }}
              focusOnMount={false}
            />
          ) : riders.data.length === 0 ? (
            emptyRoll(
              'No riders yet',
              'Hire a rider to put in the saddle at your shows.',
              'Visit the Rider Hall',
              '/riders'
            )
          ) : (
            <>
              {riderPay.isError && (
                <ErrorState
                  title="Pay status unavailable"
                  message={userMessageFor(riderPay.error).message}
                  retry={{ label: 'Try Again', onClick: () => void riderPay.refetch() }}
                  focusOnMount={false}
                />
              )}
              <ul>
                {riders.data.map((rider) => {
                  const pay = riderPayFor(rider.id);
                  return (
                    <Row
                      key={rider.id}
                      testId={`staff-rider-${rider.id}`}
                      name={rider.name || `${rider.firstName} ${rider.lastName}`}
                      line={<StaffLevelStars level={rider.starLevel} />}
                      side={
                        pay ? (
                          <PayAction
                            label="Pay Rider"
                            line={pay}
                            onPay={() => {
                              if (ridersBeingPaid.isBusy(rider.id)) return undefined;
                              return payRider.mutateAsync({
                                riderId: rider.id,
                                price: pay.amountDue,
                              });
                            }}
                            pending={ridersBeingPaid.looksBusy(rider.id)}
                            reading={riderPay.isFetching}
                            error={payRider.variables?.riderId === rider.id ? payRider.error : null}
                            testId={`pay-rider-${rider.id}`}
                            unpaidLabel="Not paid — not riding until paid"
                          />
                        ) : (
                          payUnavailable(riderPay.isPending)
                        )
                      }
                      note={
                        riderUnpaid(rider.id)
                          ? leavesNote(rider.firstName, riderLaterDay(rider.id))
                          : undefined
                      }
                    />
                  );
                })}
              </ul>
            </>
          )}
        </Roll>

        <Roll
          heading="Trainers"
          headingId="staff-trainers"
          footer={
            <Link
              to="/trainers"
              className="text-[var(--link-gold)] underline-offset-2 hover:underline"
            >
              Open the Trainer Academy to assign or hire trainers
            </Link>
          }
        >
          {trainers.isPending ? (
            <SectionLoading label="Loading your trainers" />
          ) : trainers.isError ? (
            <ErrorState
              message={userMessageFor(trainers.error).message}
              retry={{ label: 'Try Again', onClick: () => void trainers.refetch() }}
              focusOnMount={false}
            />
          ) : trainers.data.length === 0 ? (
            emptyRoll(
              'No trainers yet',
              'Hire a trainer to bring your horses along.',
              'Visit the Trainer Academy',
              '/trainers'
            )
          ) : (
            <ul>
              {trainers.data.map((trainer) => (
                <Row
                  key={trainer.id}
                  testId={`staff-trainer-${trainer.id}`}
                  name={trainer.name || `${trainer.firstName} ${trainer.lastName}`}
                  line={<StaffLevelStars level={trainer.starLevel} />}
                  side={
                    <p className="text-[var(--text-secondary)]">
                      {coins(trainer.sessionRate)} EQ a session
                    </p>
                  }
                />
              ))}
            </ul>
          )}
        </Roll>
      </div>
    </PageContainer>
  );
};

export default StaffPage;
