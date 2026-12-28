/**
 * Groom Retirement Service
 *
 * Equoria-m9lz1 — retirement belongs to the GAME, not the player.
 *
 * The owner's ruling (2026-09-08):
 *   "Players don't retire grooms. Grooms retire automatically at a randomly
 *    selected age by the game. They can retire any time between age 50-65 and
 *    that is not known until the week they retire. Grooms are hired from the
 *    marketplace. Player [does] not own them. The game should notify a player
 *    [when] their groom is retiring so they can select a new one."
 *
 * The invariants this module owns:
 *
 *   I1  ONLY THE GAME RETIRES A GROOM. No HTTP request flips `Groom.retired`;
 *       `POST /grooms/:id/retirement/process` is closed (403) — see
 *       routes/groomRetirementRoutes.mjs and its regression
 *       __tests__/groomRetirementEndpointClosed.integration.test.mjs. The only
 *       production caller of `processRetirement` is
 *       `processWeeklyCareerProgression`, which Equoria-ypb7d.1 moved to
 *       services/groomCareerProgressionService.mjs.
 *
 *   I2  AGE-DRIVEN, AT A HIDDEN PER-GROOM AGE IN [50, 65]. Drawn once and
 *       persisted in `GroomRetirementSchedule`, never recomputed, so it cannot
 *       drift between reads. Equoria-ypb7d.1 gave the comparison its missing
 *       origin: a groom's age is `startAge + careerWeeks`, where `startAge` is
 *       drawn from 18..24 at hire and `careerWeeks` still ticks once per weekly
 *       pass — one game-year on Equoria's clock (1 real week = 1 game-year, see
 *       backend/utils/horseAge.mjs). Pre-ypb7d the age WAS `careerWeeks` alone,
 *       so a groom hired today was age 0. See services/groomAgeService.mjs.
 *
 *   I3  THE AGE IS NOT DISCOVERABLE BEFORE IT TAKES EFFECT. It lives in its own
 *       table so no groom read path can return it (see the schema comment on
 *       `GroomRetirementSchedule`), and nothing here returns it, a countdown to
 *       it, or a value a client could invert to obtain it. Hence
 *       `checkRetirementEligibility` returns no `weeksUntilRetirement` /
 *       `noticeRequired`, and `getGroomsApproachingRetirement` and
 *       `statistics.approachingRetirement` are gone: each WAS the disclosure.
 *
 *   I4  THE NOTIFICATION IS ATOMIC WITH THE RETIREMENT, and reaches SOMEONE.
 *       Written by the same transaction that flips `retired` and ends the
 *       assignments (`createNotificationTx`) — it is the player's only warning,
 *       so it must not be able to fail independently. Recipient is the groom's
 *       own `userId`, falling back to the distinct owners of the assignments just
 *       ended, because `Groom.userId` is nullable while `GroomAssignment` carries
 *       its own; if neither names anyone the transaction logs loudly.
 *
 *   I5  RETIREMENT ENDS ASSIGNMENTS; IT NEVER DESTROYS HISTORY. Pre-m9lz1 this
 *       ran `prisma.groomAssignment.deleteMany({ where: { groomId } })` under a
 *       comment claiming it removed "active" assignments — the `where` matched
 *       EVERY row, so one retirement destroyed the groom's whole assignment
 *       history and, because `groom_interactions.assignmentId` is
 *       `ON DELETE SET NULL`, detached every past interaction from the assignment
 *       that produced it. Irreversibly. Now active rows are ENDED
 *       (`isActive: false` + `endDate`), mirroring
 *       marketplace/services/horseTransferReconciliation.endActiveAssignmentsOnHorse;
 *       inactive rows are untouched; open `GroomAssignmentLog` rows are closed.
 *
 * REMOVED TRIGGERS: the pre-m9lz1 pass also retired on level >= 10 and on 12+
 * assignment logs. Both retire a groom at any age, and the assignment-count one
 * fires after a dozen ordinary re-assignments — long before age 50 — so keeping
 * it would have meant the age rule almost never fired. The reason strings stay in
 * `retirementReasons` for existing `Groom.retirementReason` rows; nothing
 * computes them. Reinstating a
 * "master groom graduates" mechanic is a product decision (Equoria-8l6lg).
 *
 * THE SCHEDULER: backend/services/jobs/groomCareerProgressionJob.mjs (registry A,
 * so advisory-locked AND heartbeat-wrapped AND visible at
 * /api/v1/staff/server-health/job-health) — Mondays 09:45 UTC. It runs AFTER weeklySalaries
 * (09:00) because the weekly fee bills every groom ON STAFF (Equoria-ypb7d.3
 * changed the basis from per-ACTIVE-ASSIGNMENT to per-engagement), and the fee
 * pass's staff read carries `retired: false` — so a groom retired BEFORE payroll
 * is skipped and loses the final wage for the week it worked. It is that filter,
 * not the engagement closure, that does the excluding (fix round 1, F10: the
 * earlier wording named the wrong mechanism). Read that descriptor's header
 * before relying on it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { noticeWeekIsOver } from '../../../constants/staffRetirementNotice.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
// Equoria-m9lz1 fix round 1: `autoCreateLegacyOnRetirement` moved to
// groomLegacyService.mjs, where its constants, perk pool and `createLegacyLog`
// already live. It is a legacy-log concern that retirement happens to trigger,
// not retirement mechanics, and nothing outside this file called it.
import { autoCreateLegacyOnRetirement } from './groomLegacyService.mjs';
// The hidden retirement age lives in its own module so that every read or draw
// of it is one grep away (Equoria-m9lz1 invariant I3).
import {
  retirementAgeMin,
  retirementAgeMax,
  ensureRetirementSchedule,
  readRetirementAge,
} from './groomRetirementScheduleService.mjs';
// Equoria-ypb7d.1: the groom's ORDINARY age — `startAge + careerWeeks`, on the
// same 1-week-is-1-game-year clock horses use (backend/utils/horseAge.mjs). Not
// secret, unlike the retirement age above; see groomAgeService.mjs.
import { groomAgeYears } from './groomAgeService.mjs';
// Equoria-puj1e.5: each career week is recorded with its increment (outage time-back).
import { tickedSince, tickOneStaff } from '../../../utils/staffCareerTicks.mjs';
// Equoria-bgdfb (F3): the arrears vocabulary, so a career ending also ends the debt.
import { arrearsOwedStatuses, arrearsWrittenOffStatus } from './groomFeeBasisService.mjs';
// Equoria-ypb7d.2: retirement CLOSES the engagement (players never own grooms).
import { engagementEndReasons, endEngagementTx } from './groomEngagementService.mjs';
// Equoria-t08a4: recipient resolution and notice payload assembly, split out so
// this file's explanations stop being trimmed to fit the 600-line cap.
import {
  buildRetirementNotices,
  buildAdvanceRetirementNotices,
  reportUnattributedHorses,
} from './groomRetirementNoticeService.mjs';

// Fix round 3: nothing from groomRetirementScheduleService.mjs is re-exported here
// or on the default export. `export { drawRetirementAge, ensureRetirementSchedule }`
// sat on this line, and index.mjs star-exports this module, so it published the
// age-RETURNING `ensureRetirementSchedule` to the whole backend. Import by path.

/**
 * Retirement reasons enum.
 *
 * `AGE` is the only value the game computes after Equoria-m9lz1.
 * `mandatoryCareerLimit`, `earlyLevelCap`, `earlyAssignmentLimit` and
 * `VOLUNTARY` are retained for HISTORICAL rows only — `Groom.retirementReason`
 * already holds them.
 * Nothing produces them any more.
 */
export const retirementReasons = {
  AGE: 'age',
  mandatoryCareerLimit: 'mandatoryCareerLimit',
  earlyLevelCap: 'earlyLevelCap',
  earlyAssignmentLimit: 'earlyAssignmentLimit',
  VOLUNTARY: 'voluntary',
};

/**
 * Career progression constants.
 *
 * The inclusive random band for a groom's retirement age. The database also
 * enforces it: `groom_retirement_schedules_age_range` CHECK constraint in
 * migration 20260908180000_m9lz1_groom_retirement_schedule. Widening the band
 * here without widening that constraint produces a write error, deliberately.
 */
export const careerConstants = {
  retirementAgeMin,
  retirementAgeMax,
};

/** The notification type the game emits in the week a groom retires. */
export const groomRetiredNotificationType = 'groomRetired';

/** The notification type players receive one week before a groom retires. */
export const groomRetiringNotificationType = 'groomRetiring';

/**
 * Advance the groom's age by one game-year.
 *
 * One tick per weekly career pass; on Equoria's clock one real week is one
 * game-year. `careerWeeks` counts the YEARS WORKED since hire — it is the offset
 * from `startAge`, never the age itself. What `checkRetirementEligibility`
 * compares against the hidden retirement age is the AGE,
 * `groomAgeYears(groom) = startAge + careerWeeks` (Equoria-maeba, owner ruling
 * 2026-09-14). This docblock claimed `careerWeeks` WAS the career age, which is
 * the retired reading the ruling asked to be removed — the same claim its own
 * file already contradicts at `checkRetirementEligibility`.
 *
 * @param {number} groomId - The groom ID
 * @param {Object} client - Prisma client or transaction client
 * @returns {Promise<Object>} Updated groom, one game-year older
 */
export async function incrementCareerWeeks(groomId, client = prisma) {
  // Explicit existence check — prisma.update() may not throw P2025 reliably
  // across all Prisma client versions when the record is not found.
  const exists = await client.groom.findUnique({ where: { id: groomId }, select: { id: true } });
  if (!exists) {
    throw new Error(`Groom with ID ${groomId} not found`);
  }

  // Equoria-puj1e.5 (Codex r2 #2/#3): the week and its record commit in one
  // statement, so an outage time-back gives back exactly the weeks this pass added.
  if ((await tickOneStaff(client, 'groom', groomId)) !== 1) {
    throw new Error(`Groom with ID ${groomId} not found`);
  }
  const updatedGroom = await client.groom.findUnique({
    where: { id: groomId },
    include: {
      groomAssignmentLogs: true,
    },
  });
  const action = client === prisma ? 'Incremented' : 'Provisionally incremented';
  logger.info(`${action} career weeks for groom ${groomId} to ${updatedGroom.careerWeeks}`);
  return updatedGroom;
}

/**
 * Make sure this groom has a retirement age drawn, and say only WHETHER one had
 * to be drawn. The safe accessor the weekly pass uses.
 *
 * WHY IT EXISTS HERE AND NOT IN THE PASS (Equoria-ypb7d.1). The pass moved to
 * groomCareerProgressionService.mjs when this file hit its 600-line cap, and it
 * needs the backstop that draws a schedule for grooms predating Equoria-m9lz1.
 * Calling `readRetirementAge` / `ensureRetirementSchedule` from there would be a
 * doctrine violation, correctly: this file and groomRetirementScheduleService.mjs
 * are the only two allowed to handle the hidden age, and
 * scripts/doctrine-checks/check-no-retirement-schedule-leak.mjs enforces it. Its
 * own failure message names the remedy — "expose a safe accessor from them" —
 * and this is that accessor. It returns a BOOLEAN. It never returns, logs or
 * interpolates the age, so no caller can obtain it through this door.
 *
 * @param {number} groomId
 * @returns {Promise<boolean>} true when a schedule was drawn on this call
 */
export async function ensureRetirementDrawn(groomId) {
  if ((await readRetirementAge(prisma, groomId)) !== null) {
    return false;
  }
  await ensureRetirementSchedule(prisma, groomId);
  return true;
}

/**
 * Check whether the game will retire this groom.
 *
 * Age decides: `age >= retirementAge`, the groom's real age `startAge + careerWeeks`
 * (Equoria-ypb7d.1) against its hidden, once-drawn schedule value in 50..65. A notice
 * already sent must also be seven game days old (Equoria-b3511): one sent by a late pass
 * runs to the second Monday after, a game-year past that age. With no notice, age alone.
 *
 * WHY THE COMPARISON CHANGED. Pre-ypb7d it was `careerWeeks >= retirementAge`: a groom
 * hired today was age 0, effectively retiring at about 75-90 (Equoria-maeba). The owner
 * ruled: "grooms should have a built in start age. Anywhere from 18-24 years old."
 * With that origin the wait is 26 to 47 weekly passes, inherent to a year-per-week clock.
 *
 * NOTHING BUT CHANCE DECIDES THE TIMING: two independent uniform draws (18..24 and
 * 50..65) and no other input. "Math.random determines when they retire between
 * 50-65 years old. That is all." — owner, 2026-09-09. Do not reintroduce level,
 * experience, assignment-count or performance influence under any name.
 *
 * WHAT THIS DELIBERATELY DOES NOT RETURN (Equoria-m9lz1, invariant I3): the
 * retirement age, a countdown to it (`weeksUntilRetirement`), or a
 * within-one-week flag (`noticeRequired`). A client knows `careerWeeks`, so any
 * of those three hands it the hidden age by subtraction — which is precisely
 * the "not known until the week they retire" the owner's ruling requires. Do
 * not add them back. `eligible` itself is safe: it can only be true in the same
 * weekly pass that retires the groom, so it reveals nothing ahead of the event.
 *
 * @param {number} groomId - The groom ID
 * @returns {Promise<{eligible: boolean, reason: string, mandatory: boolean}>}
 */
export async function checkRetirementEligibility(groomId) {
  const groom = await prisma.groom.findUnique({
    where: { id: groomId },
    select: {
      id: true,
      retired: true,
      careerWeeks: true,
      startAge: true,
      retirementSchedule: true,
    },
  });

  if (!groom) {
    throw new Error(`Groom with ID ${groomId} not found`);
  }

  if (groom.retired) {
    return { eligible: false, reason: 'alreadyRetired', mandatory: false };
  }

  // No schedule drawn yet (a groom that predates Equoria-m9lz1, or one whose
  // first weekly pass has not run). Not retiring: the game draws the age on the
  // next pass via ensureRetirementSchedule. This branch never invents an age —
  // a computed-on-read age could differ between two reads, which is the drift
  // the persisted schedule exists to prevent.
  const retirementAge = groom.retirementSchedule?.retirementAge ?? null;
  if (retirementAge === null) {
    return { eligible: false, reason: 'notScheduled', mandatory: false };
  }

  // No start age drawn yet (a groom that predates Equoria-ypb7d and whose first
  // weekly pass has not run). Its age is UNKNOWN, and unknown is not 0: treating
  // it as 0 would postpone retirement by up to 24 game-years, and treating it as
  // anything else would be inventing an age. Refuse to decide; the weekly pass
  // draws one via `ensureStartAge` before it asks again.
  const age = groomAgeYears(groom);
  if (age === null) {
    return { eligible: false, reason: 'ageUnknown', mandatory: false };
  }

  const { noticeSentAt } = groom.retirementSchedule;
  if (age >= retirementAge && (noticeSentAt === null || noticeWeekIsOver(noticeSentAt))) {
    return { eligible: true, reason: retirementReasons.AGE, mandatory: true };
  }

  return { eligible: false, reason: 'notEligible', mandatory: false };
}

/**
 * Retire a groom. GAME-INTERNAL — no HTTP route reaches this (invariant I1).
 *
 * Everything the player can observe about the retirement happens in ONE
 * transaction, in this order:
 *   1. `Groom` flipped to retired — a GUARDED conditional update
 *      (`updateMany` with `retired: false` in the `where`, then `count === 1`),
 *      the Equoria-zvp4 idiom. Two concurrent passes cannot both retire the same
 *      groom: the loser sees count 0 and throws, rolling its own transaction
 *      back with no second notification. No `SELECT ... FOR UPDATE` — the
 *      precondition fits in the WHERE clause, so mechanism (2) of the
 *      concurrency ruling applies and mechanism (3) is unnecessary.
 *   2. ACTIVE `GroomAssignment` rows ended (`isActive: false` + `endDate`).
 *      Inactive rows — the groom's history — are NOT matched and NOT touched.
 *   3. Open `GroomAssignmentLog` rows closed with `unassignedAt`.
 *   4. The `groomRetired` Notification, via `createNotificationTx` on the same
 *      `tx` (invariant I4). It throws on failure, so an unannounceable
 *      retirement does not happen at all.
 *
 * Write order is Groom → GroomAssignment → GroomAssignmentLog → Notification:
 * ascending by dependency depth, no `User` row touched, matching the campaign's
 * lock-ordering rule.
 *
 * @param {number} groomId - The groom ID
 * @param {string|null} reason - Retirement reason (defaults to the computed one)
 * @param {boolean} voluntary - Bypass the eligibility check. Retained for the
 *   legacy/mentor integration tests; NO production caller passes true.
 * @returns {Promise<Object>} Retired groom data
 */
export async function processRetirement(groomId, reason = null, voluntary = false) {
  const eligibility = await checkRetirementEligibility(groomId);

  if (!eligibility.eligible && !voluntary) {
    throw new Error(`Groom ${groomId} is not eligible for retirement`);
  }

  const retirementReason = reason || eligibility.reason || retirementReasons.AGE;
  const retirementTimestamp = new Date();

  const committed = await prisma.$transaction(async tx => {
    const flipped = await tx.groom.updateMany({
      where: { id: groomId, retired: false },
      data: {
        retired: true,
        retirementReason,
        retirementTimestamp,
        isActive: false, // Mark as inactive
      },
    });
    if (flipped.count !== 1) {
      throw new Error(`Groom ${groomId} was already retired by a concurrent pass`);
    }

    // Read the assignments about to end BEFORE ending them, because their own
    // `userId` is the fallback notification recipient (see below) and the
    // `updateMany` that follows does not return rows.
    // The HORSE comes with them (fix round 3): the notice used to carry a bare
    // count in a game where the player knows all three by name.
    const endingAssignments = await tx.groomAssignment.findMany({
      where: { groomId, isActive: true },
      select: { userId: true, foalId: true, foal: { select: { id: true, name: true } } },
    });

    // Equoria-m9lz1 / task-17 §7.1: END the active assignments. The pre-fix
    // `deleteMany({ where: { groomId } })` matched every row for the groom and
    // destroyed its whole assignment history (and detached every past
    // GroomInteraction, whose assignmentId FK is ON DELETE SET NULL).
    const endedAssignments = await tx.groomAssignment.updateMany({
      where: { groomId, isActive: true },
      data: { isActive: false, endDate: retirementTimestamp },
    });

    const closedLogs = await tx.groomAssignmentLog.updateMany({
      where: { groomId, unassignedAt: null },
      data: { unassignedAt: retirementTimestamp },
    });

    // Equoria-ypb7d.2: a career ending also ends the ENGAGEMENT — players never own
    // grooms, so what retirement terminates is a working relationship, and the
    // GroomEngagement row records why. Zero closed is normal (engagements predating
    // that table have no row) and must not stop the retirement.
    //
    // `Groom.userId` is deliberately NOT cleared, unlike a non-payment release:
    // `retired` already bars work and the hire pool, and keeping the pointer is what
    // lets the player still read their retired grooms (invariant I5). See the
    // field's comment in the Prisma schema.
    const closedEngagements = await endEngagementTx(
      tx,
      groomId,
      engagementEndReasons.RETIREMENT,
      retirementTimestamp,
    );

    // Equoria-bgdfb fix round 1 (review F3): a debt does not outlive the career it
    // was owed for. The weekly fee pass selects `retired: false`, so an unpaid week
    // on a groom who then ages out could never be collected — and a
    // `missedInsufficientFunds` row that will never be collected is a row whose
    // status misstates its state, which any later "what is outstanding?" reader over
    // this table would count. Written off for the same reason a non-payment release
    // writes it off (groomFeeArrearsService), in the same transaction as the
    // retirement, and never deleted: the week stays on the record.
    const writtenOffArrears = await tx.groomSalaryPayment.updateMany({
      where: {
        groomId,
        paymentType: 'weeklySalary',
        status: { in: [...arrearsOwedStatuses] },
      },
      data: { status: arrearsWrittenOffStatus },
    });

    const retiredGroom = await tx.groom.findUnique({
      where: { id: groomId },
      include: {
        groomAssignmentLogs: true,
        groomHorseSynergies: true,
      },
    });

    // Who is told and what each reads: pure assembly over the rows read above,
    // in groomRetirementNoticeService.mjs (Equoria-t08a4). The WRITE stays here,
    // on this `tx` (invariant I4): an unannounceable retirement does not happen.
    const notices = buildRetirementNotices({
      groomId,
      retiredGroom,
      endingAssignments,
      retirementReason,
    });
    const recipientIds = notices.recipientIds;
    const notificationPayloadsByRecipient = notices.payloadsByRecipient;
    const notificationIds = [];
    for (const [recipientId, payload] of notificationPayloadsByRecipient) {
      const notification = await createNotificationTx(
        tx,
        recipientId,
        groomRetiredNotificationType,
        payload,
      );
      notificationIds.push(notification.id);
    }

    // Loud (never fatal) when a horse's owner was not told.
    reportUnattributedHorses(groomId, notices, endedAssignments.count);

    return {
      retiredGroom,
      endedAssignmentCount: endedAssignments.count,
      closedAssignmentLogCount: closedLogs.count,
      closedEngagementCount: closedEngagements,
      writtenOffArrearsCount: writtenOffArrears.count,
      notificationIds,
      notificationRecipientIds: recipientIds,
      // Entries, so the post-commit publish sends each recipient EXACTLY the
      // payload their own stored row carries.
      notificationPayloadsByRecipient: [...notificationPayloadsByRecipient.entries()],
    };
  });

  const { retiredGroom } = committed;

  logger.info(
    `Processed retirement for groom ${groomId} with reason: ${retirementReason} ` +
      `(${committed.endedAssignmentCount} assignments ended, ` +
      `${committed.closedAssignmentLogCount} assignment logs closed)`,
  );

  // Post-commit, in ADR-011 / ADR-007 order: the real-time nudge and the
  // retention prune follow the durable write, once per recipient. Never throws.
  // The SAME payload each row carries is published, so the stream and the stored
  // notification can never describe different events. Driven by the RECIPIENT
  // list, not by `retiredGroom.userId`, so a fallback recipient gets its stream
  // nudge and its retention prune too.
  for (const [recipientId, payload] of committed.notificationPayloadsByRecipient) {
    finalizeNotificationAfterCommit(recipientId, groomRetiredNotificationType, payload);
  }

  // Equoria-c0vo: auto-create GroomLegacyLog for mentor-level retirees (Advanced,
  // see groomLegacyService) by pairing the mentor with the same user's least
  // experienced active groom as protégé.
  // If no eligible protégé exists, no legacy is made (players never create a
  // protégé: Equoria-bhoka removed the manual flow, owner ruling 2026-10-21 Q14).
  let legacyLog = null;
  try {
    legacyLog = await autoCreateLegacyOnRetirement(retiredGroom);
  } catch (legacyError) {
    logger.error(
      `[groomRetirementService.processRetirement] Failed to auto-create legacy for groom ${groomId}: ${legacyError.message}`,
    );
    // Don't fail the retirement if legacy creation fails
  }

  return {
    groom: retiredGroom,
    retirementReason,
    retirementTimestamp,
    assignmentCount: retiredGroom.groomAssignmentLogs.length,
    synergyRecords: retiredGroom.groomHorseSynergies.length,
    endedAssignmentCount: committed.endedAssignmentCount,
    closedAssignmentLogCount: committed.closedAssignmentLogCount,
    closedEngagementCount: committed.closedEngagementCount,
    // Equoria-bgdfb (F3): unpaid weeks this retirement wrote off, so the caller can
    // see a debt ended with the career rather than vanishing unremarked.
    writtenOffArrearsCount: committed.writtenOffArrearsCount,
    // Plural: one per notified player. Normally length 1 (the player whose staff
    // the groom was on); length 0 only when nobody could be notified, which the
    // transaction logs loudly when assignments were ended anyway.
    notificationIds: committed.notificationIds,
    notificationRecipientIds: committed.notificationRecipientIds,
    // [recipientId, payload] entries; `horses` is scoped to that player.
    notificationPayloadsByRecipient: committed.notificationPayloadsByRecipient,
    legacyLog,
  };
}

/**
 * The weekly pass commits the career week, tick and any due notice together.
 * Lock the groom first so a concurrent hire and the notice agree on who owns
 * the groom (Equoria-qct4l). The guarded claim keeps notice delivery idempotent.
 * A groom that starts a weekly pass one year from retirement without a notice,
 * including after a Time Back undo, can still retire unannounced on that pass.
 *
 * @param {number} groomId
 * @param {{addCareerWeek?: boolean, onceSince?: Date}} options - Age the groom before deciding if
 *   notice is due, unless it has a career week recorded since `onceSince`
 * @returns {Promise<boolean>} true when this call sent the notice
 */
export async function sendAdvanceRetirementNoticeIfDue(
  groomId,
  { addCareerWeek = false, onceSince } = {},
) {
  const committed = await prisma.$transaction(async tx => {
    const [current] = await tx.$queryRaw`
      SELECT "retired" FROM "grooms" WHERE "id" = ${groomId} FOR NO KEY UPDATE`;
    if (!current || current.retired) {
      return null;
    }
    if (addCareerWeek && !(onceSince && (await tickedSince(tx, 'groom', groomId, onceSince)))) {
      await incrementCareerWeeks(groomId, tx);
    }
    const groom = await tx.groom.findUniqueOrThrow({
      where: { id: groomId },
      select: {
        name: true,
        userId: true,
        careerWeeks: true,
        startAge: true,
        retirementSchedule: { select: { retirementAge: true, noticeSentAt: true } },
      },
    });
    const schedule = groom.retirementSchedule;
    if (!schedule || schedule.noticeSentAt !== null) {
      return null;
    }
    const age = groomAgeYears(groom);
    if (age === null || age >= schedule.retirementAge || age + 1 < schedule.retirementAge) {
      return null;
    }
    const claimed = await tx.groomRetirementSchedule.updateMany({
      where: { groomId, noticeSentAt: null },
      data: { noticeSentAt: new Date() },
    });
    if (claimed.count !== 1) {
      return null;
    }

    const activeAssignments = await tx.groomAssignment.findMany({
      where: { groomId, isActive: true },
      select: { userId: true, foalId: true, foal: { select: { id: true, name: true } } },
    });
    const notices = buildAdvanceRetirementNotices({
      groomId,
      groom,
      activeAssignments,
    });
    for (const [recipientId, payload] of notices.payloadsByRecipient) {
      await createNotificationTx(tx, recipientId, groomRetiringNotificationType, payload);
    }
    return [...notices.payloadsByRecipient.entries()];
  });

  if (!committed) {
    return false;
  }
  for (const [recipientId, payload] of committed) {
    finalizeNotificationAfterCommit(recipientId, groomRetiringNotificationType, payload);
  }
  logger.info(`[groomRetirementService] Sent one-week retirement notice for groom ${groomId}`);
  return true;
}

export default {
  incrementCareerWeeks,
  ensureRetirementDrawn,
  checkRetirementEligibility,
  processRetirement,
  sendAdvanceRetirementNoticeIfDue,
  retirementReasons,
  careerConstants,
  groomRetiredNotificationType,
  groomRetiringNotificationType,
};
