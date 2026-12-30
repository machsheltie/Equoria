/**
 * Rider retirement (owner ruling 2026-10-23, Equoria-or2ua).
 *
 * Riders retire when their age reaches a hidden, randomly rolled retirement age
 * (see riderRetirementScheduleService.mjs). Players who use the rider are
 * notified ONE WEEK before. This replaces the old career-weeks threshold
 * (80 weeks on the server, 104 on the client; Equoria-oey96.26).
 *
 * THE WEEKLY PASS (Mondays 09:30 Eastern, after the 00:15 tick that ages every
 * active rider by one game-year) does two things, in this order:
 *
 *   1. RETIRE every rider whose age has reached the retirement age AND whose
 *      notice was sent at least SEVEN GAME DAYS ago. A rider who is already past
 *      the age when first seen (a backfilled veteran) is therefore noticed this
 *      pass and retired a week later, so nobody ever retires without a week's
 *      warning. An earlier pass is not enough: a second run in the same week would
 *      retire a rider told seconds before (Equoria-kf5im). Nor is "told before this
 *      game week began", the career-week rule of Equoria-bvddn.18: a pass run late,
 *      on a Friday, would leave three days. A notice sent late in a week therefore
 *      runs to the second Monday after.
 *   2. NOTIFY every rider who will reach the retirement age at the next tick
 *      (age + 1 >= retirementAge) and has no notice yet. The notice row is
 *      claimed with a guarded `updateMany` on `noticeSentAt: null`, so a repeat
 *      or concurrent pass never sends a second notice. The RIDER row is locked
 *      before that claim, and the holder is read from the locked row: a hire from
 *      the pool locks the same row first (riderFreeAgentController.mjs), so either
 *      the hire is done and the new holder is told here, or the notice is done and
 *      the hire is refused (Equoria-cs5sh.2).
 *
 * Doing (1) before (2) is what makes the notice come a full week ahead for an
 * ordinary rider: notified at age R-1, aged to R at the next tick, retired in
 * the next pass.
 *
 * The notification names the rider and the horses that use them. It carries no
 * age, no retirement age and no countdown. Riders with no schedule row (not yet
 * backfilled) are left alone: the pass never draws an age itself.
 *
 * Retiring ends the RiderAssignment rows in one transaction, Horse rows locked
 * before staff rows (ascending ids; Equoria-r9u5k). The riders retire before their
 * assignments end, so an assign that was already holding a rider has its assignment
 * ended too (Equoria-n7mxo).
 *
 * The same transaction records when each rider retired and the player it worked for, for the
 * rider Hall of Fame (Equoria-75ypl.1, Q-DESK-1275 A). The player is read from the locked row:
 * a rider let go while the pass waited for it retires from nobody.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import { noticeWeekIsOver } from '../../../constants/staffRetirementNotice.mjs';
import { riderAgeYears } from './riderRetirementScheduleService.mjs';

/** The notification type players receive a week before a rider retires. */
export const riderRetiringNotificationType = 'riderRetiring';

/**
 * Riders with a schedule, with the hidden age read for this pass only. The age
 * stays inside this module: callers get ids and flags, never the number.
 */
async function loadScheduledRiders() {
  const rows = await prisma.rider.findMany({
    where: { retired: false, riderRetirementSchedule: { isNot: null } },
    select: {
      id: true,
      startAge: true,
      careerWeeks: true,
      riderRetirementSchedule: { select: { retirementAge: true, noticeSentAt: true } },
    },
  });
  return rows.filter(r => riderAgeYears(r) !== null);
}

/**
 * Retire riders who have reached their retirement age and have had their week's
 * notice. Deactivates their active assignments.
 *
 * @param {{ now?: Date }} [options] - the moment of the pass, stored as each rider's `retiredAt`
 * @returns {Promise<{retiredCount: number, deactivatedAssignmentCount: number, retiredIds: number[]}>}
 */
export async function retireRidersAtTheirAge({ now = new Date() } = {}) {
  const scheduled = await loadScheduledRiders();
  const ids = scheduled
    .filter(
      r =>
        r.riderRetirementSchedule.noticeSentAt !== null &&
        noticeWeekIsOver(r.riderRetirementSchedule.noticeSentAt, now) &&
        riderAgeYears(r) >= r.riderRetirementSchedule.retirementAge,
    )
    .map(r => r.id)
    .sort((a, b) => a - b);

  if (ids.length === 0) {
    return { retiredCount: 0, deactivatedAssignmentCount: 0, retiredIds: [] };
  }

  const { retiredCount, deactivated } = await prisma.$transaction(async tx => {
    const active = await tx.riderAssignment.findMany({
      where: { riderId: { in: ids }, isActive: true },
      select: { horseId: true },
    });
    const horseIds = [...new Set(active.map(a => a.horseId))].sort((a, b) => a - b);
    if (horseIds.length > 0) {
      await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ANY(${horseIds}) ORDER BY "id" FOR UPDATE`;
    }
    // In id order, as Pay Rider takes the same rows; an updateMany promises no order.
    const locked = await tx.$queryRaw`
      SELECT "id", "userId" FROM "riders" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR NO KEY UPDATE`;
    let flipped = 0;
    for (const [userId, riders] of Map.groupBy(locked, rider => rider.userId)) {
      const { count } = await tx.rider.updateMany({
        where: { id: { in: riders.map(rider => rider.id) }, retired: false },
        data: { retired: true, retiredAt: now, retiredFromUserId: userId },
      });
      flipped += count;
    }
    const ended = await tx.riderAssignment.updateMany({
      where: { riderId: { in: ids }, isActive: true },
      data: { isActive: false },
    });
    return { retiredCount: flipped, deactivated: ended };
  });

  logger.info(
    `[riderRetirementService] Retired ${retiredCount} riders (ids: ${ids.join(', ')}); ` +
      `deactivated ${deactivated.count} active assignments.`,
  );
  return {
    retiredCount,
    deactivatedAssignmentCount: deactivated.count,
    retiredIds: ids,
  };
}

/**
 * Send the one-week notice for every rider who retires at the next tick.
 *
 * @param {{ now?: Date }} [options] - the moment to date the notices; the clock when left out
 * @returns {Promise<{noticedCount: number, noticedIds: number[]}>}
 */
export async function noticeRidersRetiringNextWeek({ now } = {}) {
  const scheduled = await loadScheduledRiders();
  const due = scheduled.filter(
    r =>
      r.riderRetirementSchedule.noticeSentAt === null &&
      riderAgeYears(r) + 1 >= r.riderRetirementSchedule.retirementAge,
  );

  const noticedIds = [];
  for (const { id: riderId } of due) {
    const committed = await prisma.$transaction(async tx => {
      // Rider row first, then its schedule. The locked row, not the list read above,
      // says who holds the rider now: a player may have hired it since.
      const [rider] = await tx.$queryRaw`
        SELECT "id", "firstName", "lastName", "userId", "retired" FROM "riders"
        WHERE "id" = ${riderId} FOR UPDATE`;
      if (!rider || rider.retired) {
        return null;
      }
      // Guarded claim: only one pass ever sends this rider's notice.
      const claimed = await tx.riderRetirementSchedule.updateMany({
        where: { riderId: rider.id, noticeSentAt: null },
        data: { noticeSentAt: now ?? new Date() },
      });
      if (claimed.count !== 1) {
        return null;
      }
      const assignments = await tx.riderAssignment.findMany({
        where: { riderId: rider.id, isActive: true },
        select: { userId: true, horse: { select: { id: true, name: true, userId: true } } },
      });
      const recipients = new Set();
      if (rider.userId) {
        recipients.add(rider.userId);
      }
      for (const a of assignments) {
        const owner = a.userId ?? a.horse?.userId;
        if (owner) {
          recipients.add(owner);
        }
      }
      if (recipients.size === 0) {
        // An unowned free-agent pool rider has no player to notify; not an error.
        logger.info(
          `[riderRetirementService] Rider ${rider.id} retires next week; no player to notify.`,
        );
      }
      const riderName = `${rider.firstName} ${rider.lastName}`.trim();
      const sent = [];
      for (const recipientId of [...recipients].sort()) {
        const horses = assignments
          .filter(a => (a.userId ?? a.horse?.userId) === recipientId && a.horse)
          .map(a => ({ id: a.horse.id, name: a.horse.name }));
        const payload = { riderId: rider.id, riderName, horses };
        await createNotificationTx(tx, recipientId, riderRetiringNotificationType, payload);
        sent.push({ recipientId, payload });
      }
      return sent;
    });

    if (committed) {
      noticedIds.push(riderId);
      for (const { recipientId, payload } of committed) {
        finalizeNotificationAfterCommit(recipientId, riderRetiringNotificationType, payload);
      }
    }
  }

  if (noticedIds.length > 0) {
    logger.info(
      `[riderRetirementService] Sent one-week retirement notices for riders ${noticedIds.join(', ')}.`,
    );
  }
  return { noticedCount: noticedIds.length, noticedIds };
}

/**
 * The weekly rider pass: retire first, then send the one-week notices.
 *
 * @param {{ now?: Date }} [options] - the moment of the pass; the clock when left out
 * @returns {Promise<{retiredCount: number, deactivatedAssignmentCount: number, retiredIds: number[], noticedCount: number, noticedIds: number[]}>}
 */
export async function processRiderRetirement({ now } = {}) {
  const retirement = await retireRidersAtTheirAge({ now });
  const notices = await noticeRidersRetiringNextWeek({ now });
  return { ...retirement, ...notices };
}
