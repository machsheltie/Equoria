/**
 * Weekly task rewards owed after an outage time-back (Equoria-m1wpx slice 4, owner ruling
 * Q-DESK-581 A, the same shape as the Bank's owed claims in timeBackBankClaims.mjs).
 *
 * For each week the outage covered completely, every account that existed before that week
 * ended and had not claimed that week's reward is owed it once. A weekly task week is the
 * Eastern Monday-to-Monday week (the events module's own bounds); it is covered completely
 * when the outage began at or before its start and ended at or after its end, so a week the
 * outage touched only in part owes nothing. Only a week with a published set can owe
 * anything: the set carries the reward, and an unpublished week has none (Q-DESK-588).
 *
 * Storage: one `WeeklyRewardOwed` row per (set, account), naming the time-back that wrote it.
 * No progress or completion row is invented. The claim path pays an owed row once, without
 * the unlock count or the claim deadline, and links its claim to the row, so the database
 * refuses to delete a claimed row. Undo deletes the rows this time-back wrote that no claim
 * references; a claimed one stands, like every payment a time-back cannot take back.
 *
 * The waiting rewards' deadlines move separately, by the pending-deadline rule for
 * `WeeklyTaskSet.claimClosesAt` in timeBackRules.mjs.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { weeklyTaskWeekBounds } from '../../events/index.mjs';

/** The key the time-back summary counts owed weekly task rewards under. */
export const owedRewardsSummaryKey = 'WeeklyRewardOwed.rows';

const instant = date => Prisma.sql`${date.toISOString()}::timestamptz`;

/**
 * The published weeks lying wholly inside the window, oldest first.
 * @param {object} client prisma or a transaction
 * @param {{ start: Date, end: Date, startDate: string, endDate: string }} window
 * @returns {Promise<{ setId: number, weekKey: string, endsAt: Date }[]>}
 */
async function coveredWeeks(client, window) {
  // A week that starts inside the window has a Monday between the window's Eastern dates.
  const sets = await client.$queryRaw`
    SELECT "id", "weekKey" FROM "WeeklyTaskSet"
    WHERE "weekKey" >= ${window.startDate} AND "weekKey" <= ${window.endDate}
    ORDER BY "weekKey"`;
  const weeks = [];
  for (const set of sets) {
    const { startsAt, endsAt } = weeklyTaskWeekBounds(set.weekKey);
    if (startsAt.getTime() >= window.start.getTime() && endsAt.getTime() <= window.end.getTime()) {
      weeks.push({ setId: set.id, weekKey: set.weekKey, endsAt });
    }
  }
  return weeks;
}

/** The accounts (alias u) owed one covered week's reward. */
function owedCondition(week) {
  return Prisma.sql`
    u."createdAt" < (${instant(week.endsAt)} AT TIME ZONE 'UTC')
    AND NOT EXISTS (
      SELECT 1 FROM "WeeklyRewardClaim" c WHERE c."setId" = ${week.setId} AND c."userId" = u."id")
    AND NOT EXISTS (
      SELECT 1 FROM "WeeklyRewardOwed" o WHERE o."setId" = ${week.setId} AND o."userId" = u."id")`;
}

/**
 * The accounts (alias u) an apply would owe a weekly task reward: a SQL condition for the
 * apply's one ascending-id lock pass (lockApplyAccountsTx), or null when no published week
 * lies wholly inside the window. Locking them there, before any write, is what keeps the
 * owed rows below consistent with a player's own claim, which takes its account lock first
 * (Equoria-m1wpx slice 5 review note). The owed set can only shrink while the apply waits.
 * @param {object} client prisma or a transaction
 * @param {{ start: Date, end: Date, startDate: string, endDate: string }} window
 */
export async function owedWeeklyRewardPlayers(client, window) {
  const weeks = await coveredWeeks(client, window);
  if (weeks.length === 0) {
    return null;
  }
  return Prisma.join(
    weeks.map(week => Prisma.sql`(${owedCondition(week)})`),
    ' OR ',
  );
}

/**
 * How many owed rewards an apply would write now (preview; reads only).
 * @param {object} client prisma or a transaction
 * @param {{ start: Date, end: Date, startDate: string, endDate: string }} window
 */
export async function countOwedWeeklyRewards(client, window) {
  let total = 0;
  for (const week of await coveredWeeks(client, window)) {
    const [{ n }] = await client.$queryRaw`
      SELECT count(*)::int AS n FROM "User" u WHERE ${owedCondition(week)}`;
    total += n;
  }
  return total;
}

/**
 * Write the owed rewards inside the apply transaction. Returns how many were written. The
 * caller has already locked every account written here (owedWeeklyRewardPlayers).
 * @param {object} tx
 * @param {number} timeBackId
 * @param {{ start: Date, end: Date, startDate: string, endDate: string }} window
 */
export async function grantOwedWeeklyRewardsTx(tx, timeBackId, window) {
  let granted = 0;
  for (const week of await coveredWeeks(tx, window)) {
    granted += await tx.$executeRaw`
      INSERT INTO "WeeklyRewardOwed" ("setId", "userId", "timeBackId")
      SELECT ${week.setId}::int, u."id", ${timeBackId}::int FROM "User" u
      WHERE ${owedCondition(week)}
      ORDER BY u."id" COLLATE "C"
      ON CONFLICT ("setId", "userId") DO NOTHING`;
  }
  return granted;
}

/**
 * Undo: delete the owed rewards this time-back wrote that nobody has claimed. The caller has
 * locked each affected account first (lockUndoAccountsTx), the order a claim takes it in, so
 * a claim in flight either links its row before this runs or finds it gone.
 * @returns {Promise<{ restored: number, skipped: number }>}
 */
export async function removeOwedWeeklyRewardsTx(tx, timeBackId) {
  const [{ total }] = await tx.$queryRaw`
    SELECT count(*)::int AS total FROM "WeeklyRewardOwed" WHERE "timeBackId" = ${timeBackId}`;
  if (total === 0) {
    return { restored: 0, skipped: 0 };
  }
  const removed = await tx.$executeRaw`
    DELETE FROM "WeeklyRewardOwed" o
    WHERE o."timeBackId" = ${timeBackId}
      AND NOT EXISTS (SELECT 1 FROM "WeeklyRewardClaim" c WHERE c."owedRewardId" = o."id")`;
  return { restored: removed, skipped: total - removed };
}
