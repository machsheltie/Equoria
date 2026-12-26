/**
 * Daily care: "groom horse" and the care status the horse page's Care area
 * shows (Equoria-l7xag, Equoria-35qwc, Equoria-08luj, Equoria-j765w.2).
 *
 * Owner rulings this module carries:
 *  - Grooms never work on their own. The player presses "groom horse" once per
 *    horse per Eastern game day (2026-10-20, 2026-10-09).
 *  - Bond starts at 0 and each groom adds +5, up to 100 (2026-10-26, q87).
 *  - A foal's groom does one activity a day, which the player picks from the
 *    activities its day band offers (2026-10-14, q67, q70).
 *  - Each press also adds the day's familiarity to the one canonical groom–horse
 *    pair (GroomHorseSynergy), 0..5 a day by the staff familiarity rules
 *    (Equoria-40uae, owner ruling Q-DESK-445, 2026-12-07); a foal's press is its
 *    enrichment day, worth +1 more with an active Playful (Equoria-rqyh2,
 *    Q-DESK-444). The pair is its own
 *    store: the horse's bond above stays the horse-wide score the foal and
 *    badge rules read.
 *  - Each press counts the groom's day of work on its hidden growth profile, at most once
 *    a day for each kind (Equoria-ywieu.1, Q-DESK-543, 1036); players never see the counts.
 *  - No receipts (2026-10-26): a groom answers
 *    with the horse's care status, the same object the Care area always shows.
 *
 * This is the only way to groom a horse. The old door POST /grooms/interact is
 * retired; /grooms/enhanced was unmounted with its controller (Equoria-car5d.5).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { bondScoreMax, careStreakGraceDays, dailyBondGain } from '../../../config/groomConfig.mjs';
import { groomGrowthBondPoints } from '../../../constants/staffGrowth.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import { lockWeeklyTaskPlayerTx, recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { groomInteractionSource } from './foalActivityStore.mjs';
import {
  calendarDateDayIndex,
  gameDayBounds,
  gameDayIndex,
  startOfGameDayIndex,
} from '../../../utils/gameTime.mjs';
import { getHorseAgeDays } from '../../../utils/horseAge.mjs';
import { checkGroomMayWork } from '../rules/groomWorkRules.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  accrueStaffFamiliarityTx,
  detectAndRecordFoalMilestonesCore,
} from '../../horses/index.mjs';
import { foalActivityLabel, foalCareToday, lastFoalDay } from './foalCareSchedule.mjs';

/** The interaction type stored for a horse aged 3 or over (no activity choice). */
export const adultGroomType = 'groomHorse';

/** A refusal the route answers with its status, authored message and code. */
export class GroomCareRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'GroomCareRefusal';
    this.status = status;
    this.code = code;
  }
}

/** Starts a press makes when its horse keeps changing hands under it. */

const groomSelect = {
  id: true,
  name: true,
  // Equoria-nawn5: the Care Team shows the groom's star level with the name.
  starLevel: true,
  personality: true,
  userId: true,
  retired: true,
  isActive: true,
  feeUnpaidSince: true,
};

/**
 * The horse's active groom: its oldest active assignment whose groom is on
 * the owner's staff (there is no priority level: Equoria-ekrab).
 * @param {object} db - prisma or a transaction client
 * @param {number} horseId
 * @param {string|null} ownerId
 */
async function findPrimaryAssignment(db, horseId, ownerId) {
  if (!ownerId) {
    return null;
  }
  return db.groomAssignment.findFirst({
    where: { foalId: horseId, isActive: true, groom: { userId: ownerId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, groom: { select: groomSelect } },
  });
}

/** Today's groom interaction for a horse (Eastern game day), or null. */
async function findTodaysInteraction(db, horseId, now) {
  const { start, end } = gameDayBounds(now);
  return db.groomInteraction.findFirst({
    where: { foalId: horseId, timestamp: { gte: start, lt: end } },
    orderBy: { timestamp: 'asc' },
    select: { interactionType: true, timestamp: true },
  });
}

/**
 * The days of life (1..21, birth day = 1) on which the foal has a groom record,
 * ascending, each once. Every activity counts as a groomed day (Q-DESK-861 A);
 * this only reads the existing records (Q-DESK-862 A, the 21-day strip).
 */
async function findGroomedFoalDays(db, horseId, dateOfBirth) {
  const interactions = await db.groomInteraction.findMany({
    where: { foalId: horseId },
    select: { timestamp: true },
  });
  const birthIndex = calendarDateDayIndex(dateOfBirth);
  const days = new Set();
  for (const { timestamp } of interactions) {
    const day = gameDayIndex(timestamp) - birthIndex + 1;
    if (day >= 1 && day <= lastFoalDay) {
      days.add(day);
    }
  }
  return [...days].sort((a, b) => a - b);
}

/**
 * Why the horse cannot be groomed now, or null when it can. Order matters:
 * already groomed, then no groom, then a groom who cannot work.
 */
function refusalFor(horse, assignment, todaysInteraction) {
  if (todaysInteraction) {
    return {
      status: 409,
      code: 'alreadyGroomedToday',
      message: `${horse.name} has already been groomed today. Come back tomorrow.`,
    };
  }
  if (!assignment) {
    return {
      status: 409,
      code: 'noGroomAssigned',
      message: `${horse.name} has no groom yet. Assign a groom to care for this horse.`,
    };
  }
  const work = checkGroomMayWork(assignment.groom);
  if (!work.allowed) {
    return { status: 409, code: 'groomCannotWork', message: work.reason };
  }
  return null;
}

function todaysActivityFor(foalCare, todaysInteraction) {
  if (!foalCare || !todaysInteraction) {
    return null;
  }
  const id = todaysInteraction.interactionType;
  return { id, label: foalActivityLabel(id) ?? 'Daily Care' };
}

/** Build the CareStatus object (see the care CONTRACT.md). Pure. */
function buildCareStatus(horse, assignment, todaysInteraction, now, groomedDays = []) {
  const refusal = refusalFor(horse, assignment, todaysInteraction);
  const foalCare = foalCareToday(horse.dateOfBirth, now);
  return {
    horseId: horse.id,
    horseName: horse.name,
    bond: horse.bondScore,
    lastGroomedAt: horse.lastGroomed ? new Date(horse.lastGroomed).toISOString() : null,
    groomedToday: Boolean(todaysInteraction),
    canGroomToday: refusal === null,
    refusal: refusal ? { code: refusal.code, message: refusal.message } : null,
    groom: assignment
      ? {
          id: assignment.groom.id,
          name: assignment.groom.name,
          starLevel: assignment.groom.starLevel,
        }
      : null,
    foal: foalCare
      ? { ...foalCare, groomedDays, todaysActivity: todaysActivityFor(foalCare, todaysInteraction) }
      : null,
  };
}

const horseCareSelect = {
  id: true,
  name: true,
  userId: true,
  dateOfBirth: true,
  bondScore: true,
  // The groom's hidden temperament and favorite-breed items act on bond (q331).
  temperament: true,
  breedId: true,
  lastGroomed: true,
  daysGroomedInARow: true,
};

/**
 * The care status of one horse.
 * @param {number} horseId
 * @param {Date} [now]
 * @returns {Promise<object|null>} null when the horse does not exist
 */
export async function getCareStatus(horseId, now = new Date(), db = prisma) {
  const horse = await db.horse.findUnique({ where: { id: horseId }, select: horseCareSelect });
  if (!horse) {
    return null;
  }
  const isFoal = foalCareToday(horse.dateOfBirth, now) !== null;
  const [assignment, todaysInteraction, groomedDays] = await Promise.all([
    findPrimaryAssignment(db, horseId, horse.userId),
    findTodaysInteraction(db, horseId, now),
    isFoal ? findGroomedFoalDays(db, horseId, horse.dateOfBirth) : [],
  ]);
  return buildCareStatus(horse, assignment, todaysInteraction, now, groomedDays);
}

/**
 * Whether "groom horse" would succeed for this horse right now. The horse
 * page's overview reads this so it never disagrees with the action.
 * @param {number} horseId
 * @returns {Promise<boolean>}
 */
export async function canGroomHorseToday(horseId) {
  const status = await getCareStatus(horseId);
  return Boolean(status?.canGroomToday);
}

/** Care streak on the Eastern calendar: consecutive days, with the config grace. */
function nextStreak(lastGroomed, currentStreak, now) {
  if (!lastGroomed) {
    return 1;
  }
  const gap = gameDayIndex(now) - gameDayIndex(lastGroomed);
  if (gap >= 1 && gap <= careStreakGraceDays) {
    return currentStreak + 1;
  }
  return gap <= 0 ? Math.max(currentStreak, 1) : 1;
}

/** Which interaction type this groom stores, or a refusal for the activity. */
function chooseInteractionType(horse, foalCare, activity) {
  if (!foalCare) {
    if (activity !== undefined && activity !== null) {
      throw new GroomCareRefusal(
        400,
        'activityNotOffered',
        `${horse.name} is grown, so there is no activity to choose.`,
      );
    }
    return adultGroomType;
  }
  if (activity === undefined || activity === null || activity === '') {
    throw new GroomCareRefusal(
      400,
      'activityRequired',
      `Choose what the groom does with ${horse.name} today.`,
    );
  }
  if (!foalCare.activities.some(a => a.id === activity)) {
    throw new GroomCareRefusal(
      400,
      'activityNotOffered',
      `That activity is not on offer for ${horse.name} today.`,
    );
  }
  return activity;
}

/**
 * Count the press on the groom's hidden growth profile (Equoria-ywieu.1, owner rulings Q-DESK-543
 * and 1036): a day of Youngstock Handling for a horse under 3 or of Care and Turnout for an older
 * one, and a day of Bonding when this groom also groomed this horse the Eastern day before. A
 * groom gains at most one day of each kind per game day, whatever its stars. Call it with the
 * profile locked (`ensureGrowthProfileTx`).
 */
async function countGroomWorkTx(tx, { groomId, horseId, isFoal, now }) {
  const today = gameDayIndex(now);
  const countDay = (count, lastDay) =>
    tx.groomGrowthProfile.updateMany({
      where: { groomId, OR: [{ [lastDay]: null }, { [lastDay]: { lt: today } }] },
      data: { [count]: { increment: 1 }, [lastDay]: today },
    });
  await (isFoal
    ? countDay('youngstockDays', 'lastYoungstockDay')
    : countDay('careDays', 'lastCareDay'));
  // By day number, never 24 hours back: a clock-change day has 23 or 25.
  const groomedYesterday = await tx.groomInteraction.findFirst({
    where: {
      foalId: horseId,
      groomId,
      timestamp: { gte: startOfGameDayIndex(today - 1), lt: startOfGameDayIndex(today) },
    },
    select: { id: true },
  });
  if (groomedYesterday) {
    await countDay('bondingDays', 'lastBondingDay');
  }
}

/**
 * Groom a horse: the player's daily "groom horse" press.
 *
 * One transaction. The owner's User row is locked first and then the horse row (lock
 * order User -> Horse -> staff rows; care is free, so the User row is only locked, for
 * the weekly task count that this press makes). The owner is read before any lock, so a sale
 * can land before the horse is locked: the horse is then read again under its lock, and one
 * that is no longer the pressing player's ends the transaction with a 409 and records
 * nothing: the daily groom is a player action, so a sold horse is never groomed for its
 * new owner by the old owner's press (no User row is ever taken after the horse). Today's
 * interaction is re-read under that lock, so two presses in flight groom the
 * horse once. The time is read once, after both locks, so a press that waited past Eastern
 * midnight belongs to the new day (Equoria-a7fvr).
 * Each press writes one GroomInteraction row and one FoalActivity
 * row. Those two, the horse's bond / last groomed / streak, a foal's newly
 * reached bond milestones, the groom's work counts and the groom-horse synergy row all
 * commit together or not at all.
 *
 * @param {{horseId:number, activity?:string|null, now?:Date, actorUserId?:number|string}} input
 *   actorUserId is the player who pressed; left out, it is the owner read at the start.
 *   now is for tests; left out, it is the time the press has the horse.
 * @returns {Promise<object>} the horse's care status after grooming
 * @throws {GroomCareRefusal}
 */
export async function groomHorse({ horseId, activity, now, actorUserId }) {
  const groomedAt = await groomHorseOnce({ horseId, activity, givenNow: now, actorUserId });
  return getCareStatus(horseId, groomedAt);
}

/** The press: one transaction. Resolves to the time the horse was groomed. */
function groomHorseOnce({ horseId, activity, givenNow, actorUserId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      // Equoria-m1wpx: the owner's row before the horse (the weekly task recorder takes it
      // below, and a settlement or a purchase that holds the owner waits for the horse).
      const owner = await tx.horse.findUnique({ where: { id: horseId }, select: { userId: true } });
      await lockWeeklyTaskPlayerTx(tx, owner?.userId);
      await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`;
      const now = givenNow ?? new Date();
      const horse = await tx.horse.findUnique({
        where: { id: horseId },
        select: horseCareSelect,
      });
      if (!horse) {
        throw new GroomCareRefusal(404, 'horseNotFound', 'Horse not found');
      }
      if (horse.userId !== (actorUserId ?? owner?.userId ?? null)) {
        // Sold since the player pressed: the press was theirs, not the new owner's. The
        // daily groom is the new owner's own action, so nothing is recorded for them.
        throw new GroomCareRefusal(
          409,
          'horseChangedHands',
          'This horse has a new owner, so it was not groomed. Refresh to see your stable.',
        );
      }
      const [assignment, todaysInteraction] = await Promise.all([
        findPrimaryAssignment(tx, horseId, horse.userId),
        findTodaysInteraction(tx, horseId, now),
      ]);
      const refusal = refusalFor(horse, assignment, todaysInteraction);
      if (refusal) {
        throw new GroomCareRefusal(refusal.status, refusal.code, refusal.message);
      }

      const foalCare = foalCareToday(horse.dateOfBirth, now);
      const interactionType = chooseInteractionType(horse, foalCare, activity);

      // Owner ruling q331: the groom's hidden items add or take away bond, hidden or
      // revealed alike. The horse row is locked, so the staff row follows in lock order.
      const { items: groomItems } = await ensureGrowthProfileTx(tx, 'groom', assignment.groom.id);
      await countGroomWorkTx(tx, {
        groomId: assignment.groom.id,
        horseId,
        isFoal: foalCare !== null,
        now,
      });
      const groomBondPoints = groomGrowthBondPoints(groomItems, horse);
      const newBond = Math.min(
        bondScoreMax,
        Math.max(0, horse.bondScore) + dailyBondGain + groomBondPoints,
      );
      const bondAdded = newBond - horse.bondScore;

      await tx.horse.update({
        where: { id: horseId },
        data: {
          bondScore: newBond,
          lastGroomed: now,
          daysGroomedInARow: nextStreak(horse.lastGroomed, horse.daysGroomedInARow ?? 0, now),
        },
      });
      // A foal's bond milestones are recorded when grooming earns them, in this
      // transaction (Equoria-9rhf6). Idempotent; a grown horse has none.
      if (foalCare) {
        await detectAndRecordFoalMilestonesCore(tx, horseId, { now });
      }
      await tx.groomInteraction.create({
        data: {
          foalId: horseId,
          groomId: assignment.groom.id,
          assignmentId: assignment.id,
          interactionType,
          taskType: interactionType,
          duration: 0,
          bondingChange: bondAdded,
          milestoneWindowId: foalCare ? foalCare.band.id : null,
          timestamp: now,
        },
      });
      // The press's one FoalActivity row: task counts are derived from these rows
      // (foalActivityStore.mjs), with no cache beside them (Equoria-6iqw).
      await tx.foalActivity.create({
        data: {
          foalId: horseId,
          day: getHorseAgeDays(horse.dateOfBirth, now),
          activityType: interactionType,
          outcome: 'good',
          bondingChange: bondAdded,
          description: foalCare
            ? `${foalActivityLabel(interactionType)} with the groom`
            : 'Groomed by the groom',
          source: groomInteractionSource,
        },
      });
      // The day's familiarity on the one canonical groom–horse pair, its only write
      // and the last step (staff rows after the horse, in lock order). The horse
      // lock and today's-interaction check above make the press once a day; the
      // accrual guards the pair's game day as well. Reassignment never transfers
      // or resets a pair: each groom keeps their own.
      // For a foal this press is the day's enrichment: chooseInteractionType above
      // accepted only an activity the foal care schedule offers today, so the groom
      // has done one (Playful reads it, Equoria-rqyh2). The accrual does not take this
      // flag on trust: it finds the interaction written above (Equoria-40uae.4).
      await accrueStaffFamiliarityTx(tx, {
        kind: 'groom',
        horseId,
        staffId: assignment.groom.id,
        now,
        foalEnrichment: foalCare !== null,
      });
      // Equoria-m1wpx: the weekly "groom on 5 days" task counts this press (the owner's own).
      await recordWeeklyTaskProgressTx(tx, {
        userId: horse.userId,
        kind: 'groomDays',
        at: now,
      });
      return now;
    }),
  );
}

/**
 * The player's horses that have a groom and have not been groomed this Eastern
 * game day, for the home reminders. Foals first, then by name.
 * @param {string} userId
 * @param {Date} [now]
 */
export async function listUngroomedToday(userId, now = new Date()) {
  const { start, end } = gameDayBounds(now);
  const horses = await prisma.horse.findMany({
    where: {
      userId,
      groomAssignments: { some: { isActive: true, groom: { userId } } },
      groomInteractions: { none: { timestamp: { gte: start, lt: end } } },
    },
    select: {
      id: true,
      name: true,
      dateOfBirth: true,
      groomAssignments: {
        where: { isActive: true, groom: { userId } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 1,
        select: { groom: { select: groomSelect } },
      },
    },
  });
  return horses
    .map(h => ({
      horseId: h.id,
      horseName: h.name,
      isFoal: foalCareToday(h.dateOfBirth, now) !== null,
      canGroomToday: checkGroomMayWork(h.groomAssignments[0]?.groom).allowed,
    }))
    .sort((a, b) => Number(b.isFoal) - Number(a.isFoal) || a.horseName.localeCompare(b.horseName));
}
