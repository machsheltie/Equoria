/**
 * Groom Engagement — hiring is an ENGAGEMENT, never ownership.
 *
 * Equoria-ypb7d.2 / .3, implementing the owner's ruling of 2026-09-09
 * (Equoria-m0w8n), quoted because every rule below is a clause of it:
 *
 *   "players never own grooms. If anyone owns them, Equoria does. They are free
 *    agents. They are HIRED by players and charged a weekly fee. Each groom can
 *    groom up to 10 horses per week. A groom is working for a player and so long
 *    as they pay their weekly fee, they keep the groom on their staff. If they
 *    fail to pay for a groom for a week, the groom goes back to the Grooms for
 *    hire section of the marketplace and can be hired by other players. So for
 *    clarity, a player gets one weeks grace period. The groom can't groom horse
 *    until paid for that week but they don't officially lose the groom once until
 *    they fail to pay for a whole week."
 *
 * WHAT "HIRED, NEVER OWNED" MEANS CONCRETELY IN THIS SCHEMA
 *
 *   `Groom.userId`  — the player whose STAFF the groom is currently on. NULL is a
 *                     free agent. It stays the LIVE pointer: the roster cap
 *                     counts it, `requireOwnership('groom')` resolves it, and
 *                     ~20 reads select it. Renaming or removing it would have
 *                     been a 200-site change that bought nothing the comment on
 *                     the field does not already buy.
 *   `GroomEngagement` — the HISTORY of who has hired whom, in the same
 *                     relationship `GroomAssignmentLog` has to
 *                     `GroomAssignment`. At most one open row per groom, by the
 *                     partial unique index
 *                     `groom_engagements_active_groomId_key … WHERE "endedAt" IS
 *                     NULL`.
 *   `Groom.feeUnpaidSince` — non-NULL means some pay week is owed: the groom is
 *                     still on staff and STILL BELONGS TO NOBODY, but may not
 *                     work until every owed week is paid. See
 *                     `checkGroomMayWork` below.
 *
 *   The live pointer and the history are written in the SAME transaction by every
 *   function here, so they cannot drift. The invariant, for a non-retired groom:
 *       `Groom.userId IS NOT NULL`  <=>  an open engagement row exists.
 *
 * THE ONE DELIBERATE EXCEPTION: RETIREMENT
 *   Retirement CLOSES the engagement but leaves `Groom.userId` set. `retired`
 *   already bars the groom from working and from the hire pool, and keeping the
 *   pointer is what lets a player still read their retired grooms
 *   (`getUserGrooms`) — the readable history
 *   Equoria-m9lz1 established. Release for non-payment DOES clear it, because
 *   the whole point is that someone else can hire them.
 *
 * WHAT A RELEASE DOES *NOT* TOUCH, AND WHY (owner question, not a decision)
 *   Nothing about the groom themself is reset: `experience`, `starLevel`,
 *   `careerWeeks`, `startAge`, `GroomHorseSynergy` rows,
 *   `GroomInteraction` history and `GroomAssignmentLog` history all survive
 *   untouched, exactly as they do through retirement (invariant I5). Preserving
 *   is the reversible choice and destroying is not, so it is the safe default —
 *   but whether a groom returning to the pool should arrive with their bond
 *   history and accumulated experience intact is a PRODUCT question the code
 *   cannot answer. It is raised for the owner in the Equoria-ypb7d report; it has
 *   not been decided here.
 */

import logger from '../../../utils/logger.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { createNotificationTx } from '../../../utils/notificationService.mjs';
import { lockSystemAccountTx, systemAccountBurn } from '../../economy/index.mjs';
import { checkGroomMayWork } from '../rules/groomWorkRules.mjs';
import { groomNotGivenNoticeWhere } from './groomRetirementScheduleService.mjs';
import {
  ensureGrowthProfileTx,
  revealedGrowthViews,
} from '../../../services/staffGrowthService.mjs';

/**
 * Why an engagement ended. Written by the game only — no request reaches any of
 * these functions directly.
 */
export const engagementEndReasons = Object.freeze({
  /** A full pay week went unpaid; the groom returned to the hire pool. */
  feeUnpaid: 'feeUnpaid',
  /** The groom aged out (groomRetirementService.processRetirement). */
  RETIREMENT: 'retirement',
  /**
   * The player pressed Release (owner ruling 2026-10-29, q285, Equoria-hwboq); the
   * groom returned to the hire pool like any other leaver.
   */
  RELEASED: 'released',
});

/** The same reasons under the older name, for existing callers. */

/** The player is told their groom cannot work until this week's fee is paid. */
export const groomFeeUnpaidNotificationType = 'groomFeeUnpaid';

/** The player is told the groom has left for the grooms-for-hire pool. */
export const groomReleasedNotificationType = 'groomReleased';

/**
 * The predicate that defines the grooms-for-hire pool.
 *
 * A groom is hireable by anyone when they are a free agent (`userId: null`),
 * still working (`retired: false, isActive: true`), and have ALREADY BEEN
 * ENGAGED AT LEAST ONCE — the `engagements.some({ endedAt: not null })` clause.
 *
 * That last clause is not decoration. The local database holds 65 non-retired
 * grooms with a NULL `userId` that are leftover test fixtures and legacy rows,
 * none of which any player ever hired. Listing them as free agents would put
 * fixture debris in front of a player. Requiring a CLOSED engagement means the
 * pool contains exactly the grooms a player has released, which is what the
 * ruling describes ("the groom goes back to the Grooms for hire section"). If the
 * owner later wants Equoria to seed the pool with never-engaged free agents, that
 * is a deliberate widening of this predicate plus a way to mark such a groom, not
 * an accident of a NULL column.
 *
 * A groom about to leave the game is not in the pool either (Equoria-qct4l).
 */
export const freeAgentWhere = Object.freeze({
  userId: null,
  retired: false,
  isActive: true,
  engagements: { some: { endedAt: { not: null } } },
  ...groomNotGivenNoticeWhere,
});

/**
 * Take the per-(user, pay week) advisory lock. THE ONE DEFINITION of that lock key.
 *
 * It serializes everything that pays or settles ONE pay week for one player: the owner's
 * payday, Pay Groom, the week-end settlement, a failed payday and letting go. Every one of them
 * takes it through `lockGroomsForPayTx` below. Two paths working on different weeks (Pay Groom
 * for this week, the settlement of the one just ended) take different keys; the User row they
 * lock next is what makes them wait for each other.
 *
 * `hireFreeAgent` does NOT take it: its debit locks the User row first, in the same order.
 *
 * MUST be the first statement of the transaction. `$executeRaw`, not `$queryRaw`:
 * `pg_advisory_xact_lock` returns `void`, which `$queryRaw` cannot deserialize as a
 * column. The blocking variant, not `try_`: a loser should WAIT for the winner's
 * commit and then see its committed rows, not fail spuriously.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {string} userId
 * @param {Date} payWeekStart
 * @returns {Promise<void>}
 */
export async function acquirePayWeekLockTx(tx, userId, payWeekStart) {
  const lockKey = jobNameToLockKey(`groomSalary:${userId}:${payWeekStart.toISOString()}`);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey}::bigint)`;
}

const notOnStaffError = (groomId, userId) =>
  new Error(`Groom ${groomId} was no longer on user ${userId}'s staff when the release ran`);

/**
 * Take every lock a groom pay transaction needs, and read the grooms as they now are
 * (Equoria-c7zy5). THE LOCK ORDER of everything that touches a groom's pay:
 *
 *   the (player, pay week) advisory lock -> the User row -> the burn account (only when
 *   paying) -> the grooms by ascending id -> everything else (pay rows, engagements, growth
 *   profile, assignments, logs, notices).
 *
 * Pay Groom, the owner's payday and its re-run, the week-end settlement, a failed payday and
 * letting go all start here; a hire from the pool takes the same rows in the same order through
 * its debit and its own lock on the groom. One pay week per transaction, except the settlement of
 * weeks the server missed: it takes the locks of its pay weeks first, oldest first (Equoria-82zoc).
 *
 * FOR NO KEY UPDATE, never FOR UPDATE: a transaction that has written a row pointing at the
 * player or the groom (the groom's page making its growth profile) then checks that foreign
 * key. FOR UPDATE would make it wait, and it may hold what this transaction needs next.
 *
 * Every price and decision comes from the rows returned: a caller's own earlier read of a groom
 * may be long out of date.
 *
 * @param {Object} tx - Prisma transaction client; this must be its first statement
 * @param {Object} params
 * @param {string} params.userId
 * @param {number[]} params.groomIds
 * @param {Date} params.payWeekStart
 * @param {Date[]} [params.earlierWeeks] - older pay weeks settled in the same transaction, oldest
 *   first
 * @param {boolean} [params.paying] - money will move: lock the burn account too
 * @param {boolean} [params.required] - throw when one of the grooms is not on this staff
 * @returns {Promise<Array<{id: number, name: string, userId: string, starLevel: string,
 *   feeUnpaidSince: Date|null, isActive: boolean}>>} the grooms still on this player's staff,
 *   not retired, by ascending id
 */
export async function lockGroomsForPayTx(
  tx,
  { userId, groomIds, payWeekStart, earlierWeeks = [], paying = false, required = false },
) {
  for (const week of [...earlierWeeks, payWeekStart]) {
    await acquirePayWeekLockTx(tx, userId, week);
  }
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  if (paying) {
    await lockSystemAccountTx(tx, systemAccountBurn);
  }
  const grooms = await tx.$queryRaw`
    SELECT "id", "name", "userId", "starLevel", "feeUnpaidSince", "isActive" FROM "grooms"
    WHERE "id" = ANY(${groomIds}) AND "userId" = ${userId} AND "retired" = false
    ORDER BY "id" FOR NO KEY UPDATE`;
  if (required) {
    const found = new Set(grooms.map(groom => groom.id));
    const missing = groomIds.find(groomId => !found.has(groomId));
    if (missing !== undefined) {
      throw notOnStaffError(missing, userId);
    }
  }
  return grooms;
}

/**
 * Open an engagement for a groom who has none. For the two hire paths, where the
 * groom row was just created (direct hire) or just claimed by a guarded
 * conditional update (free-agent hire), so no open row can exist.
 *
 * MUST be called on the same transaction client as the hire, so a rolled-back
 * hire leaves no orphan engagement.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {number} groomId
 * @param {string} userId
 * @param {Date} [startedAt] - the hire instant (default: now). The hire passes the one it wrote
 *   as `hiredDate`, so the two never disagree about which pay week it was in.
 * @returns {Promise<Object>} the created engagement row
 */
export async function openEngagementTx(tx, groomId, userId, startedAt) {
  if (!tx || typeof tx.groomEngagement?.create !== 'function') {
    throw new Error(
      '[groomEngagementService.openEngagementTx] a Prisma transaction client is required',
    );
  }
  return tx.groomEngagement.create({ data: { groomId, userId, startedAt } });
}

/**
 * Ensure a groom already carrying a `userId` has an OPEN engagement row.
 * Idempotent backstop for the 101 grooms that predate migration
 * 20260909120000_ypb7d_groom_age_and_engagement, which performs no backfill —
 * the same shape `ensureRetirementSchedule` uses for the retirement age.
 *
 * The partial unique index is what makes it safe: a concurrent second caller's
 * INSERT violates `groom_engagements_active_groomId_key` rather than producing a
 * second open row. That aborts the caller's transaction, which is the correct
 * outcome for the weekly fee pass (its per-user transaction retries or reports a
 * per-user failure); this function deliberately does NOT swallow it.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {number} groomId
 * @param {string} userId
 * @returns {Promise<Object>} the open engagement row (existing or newly created)
 */
export async function ensureEngagementTx(tx, groomId, userId) {
  const open = await tx.groomEngagement.findFirst({
    where: { groomId, endedAt: null },
  });
  if (open) {
    return open;
  }
  return openEngagementTx(tx, groomId, userId);
}

/**
 * `ensureEngagementTx` for several grooms of one player in two statements, one
 * lookup and (only when some have none) one createMany, whatever the staff size
 * (Equoria-cmw85.37). Same safety as the single form: no skipDuplicates, so a
 * concurrent second opener violates `groom_engagements_active_groomId_key` and
 * aborts the caller's transaction instead of producing a second open row.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {number[]} groomIds
 * @param {string} userId
 * @param {Array<{groomId: number}>} [openAlreadyRead] - these grooms' open engagements, when
 *   the caller has read them under the grooms' row locks; no second read is made
 * @returns {Promise<number>} engagements opened by this call
 */
export async function ensureEngagementsTx(tx, groomIds, userId, openAlreadyRead = null) {
  if (groomIds.length === 0) {
    return 0;
  }
  const open =
    openAlreadyRead ??
    (await tx.groomEngagement.findMany({
      where: { groomId: { in: groomIds }, endedAt: null },
      select: { groomId: true },
    }));
  const haveOpen = new Set(open.map(row => row.groomId));
  const missing = groomIds.filter(groomId => !haveOpen.has(groomId));
  if (missing.length === 0) {
    return 0;
  }
  const created = await tx.groomEngagement.createMany({
    data: missing.map(groomId => ({ groomId, userId })),
  });
  return created.count;
}

/**
 * Close the open engagement for a groom. A no-op (count 0) for a groom whose
 * engagement predates the table, which is why callers must not assert on 1.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {number} groomId
 * @param {string} reason - one of engagementEndReasons
 * @param {Date} endedAt
 * @returns {Promise<number>} rows closed (0 or 1)
 */
export async function endEngagementTx(tx, groomId, reason, endedAt) {
  const closed = await tx.groomEngagement.updateMany({
    where: { groomId, endedAt: null },
    data: { endedAt, endReason: reason },
  });
  return closed.count;
}

/**
 * Release a groom back to the grooms-for-hire pool. The game calls it for an unpaid
 * groom; the player's Release button (POST /api/v1/grooms/:id/release, owner ruling
 * 2026-10-29, q285) calls it with `notify: false`: the player released the groom
 * themselves, so there is nothing to tell them (no receipts).
 *
 * Everything the player can observe happens in ONE transaction, in this order:
 *   1. `Groom` freed — a GUARDED conditional update (`updateMany` whose `where`
 *      carries the precondition `userId: <the releasing player>, retired: false`,
 *      then `count === 1`), the Equoria-zvp4 idiom that
 *      `processRetirement` uses for its flip. Two concurrent releases, or a
 *      release racing a re-hire, cannot both win: the loser sees count 0 and
 *      throws, rolling its own transaction back. No `SELECT ... FOR UPDATE` —
 *      the precondition fits in the WHERE clause, so mechanism (2) of the
 *      concurrency rule applies and mechanism (3) is unnecessary.
 *   2. The open `GroomEngagement` row closed with `endedAt` + `endReason`.
 *   3. ACTIVE `GroomAssignment` rows ENDED (`isActive: false` + `endDate`).
 *      Inactive rows — the groom's history — are NOT matched and NOT touched.
 *      Same rule as retirement's invariant I5: never destroy history. A released
 *      groom must not stay assigned to a stranger's horse.
 *   4. Open `GroomAssignmentLog` rows closed with `unassignedAt`.
 *   5. The notification, via `createNotificationTx` on the same `tx`. Losing a
 *      groom silently is the worst outcome in a game about attachment, so the
 *      notice cannot fail independently of the release it announces.
 *
 * Write order is Groom → GroomEngagement → GroomAssignment → GroomAssignmentLog
 * → Notification: ascending by dependency depth. No `User` row is written, so the
 * User-before-Horse-before-staff lock rule is satisfied trivially.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {Object} params
 * @param {number} params.groomId
 * @param {string} params.userId - the player releasing the groom (the precondition)
 * @param {string} params.reason - one of engagementEndReasons
 * @param {Object} [params.notificationPayloadExtras] - merged into the notice
 * @param {boolean} [params.notify] - false: write no notification (default true)
 * @param {Date} [params.now]
 * @returns {Promise<{released: Object, endedAssignmentCount: number,
 *   closedAssignmentLogCount: number, horses: Array, notificationId: number|null,
 *   notificationPayload: Object}>}
 */
export async function releaseGroomTx(tx, params) {
  const {
    groomId,
    userId,
    reason,
    notificationPayloadExtras = {},
    notify = true,
    now = new Date(),
  } = params;

  const groom = await tx.groom.findUnique({
    where: { id: groomId },
    select: { id: true, name: true, starLevel: true },
  });
  if (!groom) {
    throw new Error(`Groom with ID ${groomId} not found`);
  }

  const freed = await tx.groom.updateMany({
    where: { id: groomId, userId, retired: false },
    data: { userId: null, feeUnpaidSince: null },
  });
  if (freed.count !== 1) {
    throw notOnStaffError(groomId, userId);
  }

  await endEngagementTx(tx, groomId, reason, now);
  // Owner ruling 2026-10-28 (q177, Equoria-xlw03): the groom enters the pool at its
  // current level with its reveals intact; its growth profile is made now if it had none.
  await ensureGrowthProfileTx(tx, 'groom', groomId);

  // Read the assignments about to end BEFORE ending them: `updateMany` returns no
  // rows, and the notice names the horses the player has just lost care on. A
  // player in this game knows every horse by name, so a bare count would be the
  // wrong shape of notice (the same correction Equoria-m9lz1 made to retirement).
  const endingAssignments = await tx.groomAssignment.findMany({
    where: { groomId, isActive: true },
    select: { userId: true, foalId: true, foal: { select: { id: true, name: true } } },
  });

  const endedAssignments = await tx.groomAssignment.updateMany({
    where: { groomId, isActive: true },
    data: { isActive: false, endDate: now },
  });

  const closedLogs = await tx.groomAssignmentLog.updateMany({
    where: { groomId, unassignedAt: null },
    data: { unassignedAt: now },
  });

  // Only the releasing player's own horses are named — plus rows carrying no
  // `userId` of their own, because `GroomAssignment.userId` is `String?` and a
  // null there is far more likely to be this player's own legacy row than someone
  // else's. Fix round 1 (F13) withdraws the stronger claim this comment used to
  // make: a null-`userId` assignment pointing at ANOTHER player's horse would
  // still be named here. Zero such rows exist today (every active assignment
  // shares its `userId` with its groom), and the correct fix is upstream — either
  // make `GroomAssignment.userId` non-null or reject a cross-owner assignment at
  // creation — which is Equoria-m0w8n's ownership-model call, not this story's.
  const horses = endingAssignments
    .filter(a => a.userId === userId || !a.userId)
    .map(a => ({ id: a.foal?.id ?? a.foalId, name: a.foal?.name ?? null }))
    .sort((x, y) => x.id - y.id);

  const notificationPayload = {
    groomId,
    groomName: groom.name,
    // Owner ruling 2026-10-28 (q229): the star level, not the old 1-10 level.
    starLevel: groom.starLevel,
    reason,
    horsesLeftUnattended: horses.length,
    horses,
    ...notificationPayloadExtras,
  };

  const notification = notify
    ? await createNotificationTx(tx, userId, groomReleasedNotificationType, notificationPayload)
    : null;

  if (horses.length !== endedAssignments.count) {
    logger.error(
      `[groomEngagementService.releaseGroomTx] Groom ${groomId} left user ${userId} with ` +
        `${endedAssignments.count} active assignment(s) ended but only ${horses.length} named in ` +
        'the notice. A horse lost its groom without its owner being told. Investigate the userId ' +
        'on those GroomAssignment rows.',
    );
  }

  return {
    released: groom,
    endedAssignmentCount: endedAssignments.count,
    closedAssignmentLogCount: closedLogs.count,
    horses,
    notificationId: notification?.id ?? null,
    notificationPayload,
  };
}

/**
 * Enter the player's one-week grace period for one groom: the fee for `payWeekStart`
 * went unpaid, so the groom stays on staff but may not groom.
 *
 * Guarded, and the guard is the whole mechanic: the `where` carries
 * `feeUnpaidSince: null`, so re-entering grace cannot move the marker forward and
 * quietly extend the grace period past one week. A second missed week therefore
 * leaves the ORIGINAL pay week recorded, which is exactly what
 * `hasFullUnpaidWeek` needs to fire.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {Object} params
 * @param {number} params.groomId
 * @param {string} params.userId
 * @param {Date} params.payWeekStart
 * @param {number} params.fee
 * @returns {Promise<{entered: boolean, notificationId: number|null,
 *   notificationPayload: Object|null}>} `entered` is false when the groom was
 *   already in grace, in which case nothing is written and the player is not told
 *   twice. The payload is returned so the caller can run
 *   `finalizeNotificationAfterCommit` (ADR-011 stream nudge, ADR-007 prune) with
 *   exactly the payload the stored row carries.
 */
export async function enterFeeGraceTx(tx, params) {
  const { groomId, userId, payWeekStart, fee } = params;

  const marked = await tx.groom.updateMany({
    where: { id: groomId, userId, retired: false, feeUnpaidSince: null },
    data: { feeUnpaidSince: payWeekStart },
  });
  if (marked.count !== 1) {
    return { entered: false, notificationId: null, notificationPayload: null };
  }

  const groom = await tx.groom.findUnique({
    where: { id: groomId },
    select: { name: true },
  });

  const notificationPayload = {
    groomId,
    groomName: groom?.name ?? null,
    weeklyFee: fee,
    payWeekStart: payWeekStart.toISOString(),
    // The consequence, stated in the payload rather than left to prose: the groom
    // is still on staff, cannot work, and leaves if the next pay week arrives
    // with this week still unpaid.
    canWork: false,
    graceWeeks: 1,
  };

  const notification = await createNotificationTx(
    tx,
    userId,
    groomFeeUnpaidNotificationType,
    notificationPayload,
  );

  return { entered: true, notificationId: notification.id, notificationPayload };
}

/**
 * Has a FULL pay week gone unpaid for this groom?
 *
 * True only when the recorded unpaid pay week is STRICTLY EARLIER than the pay
 * week now being processed. Comparing pay-week starts rather than elapsed
 * milliseconds is deliberate: the fee pass runs at 09:00 UTC on Mondays, so a
 * `now > graceStart + 7 days` test decided the player's fate on a few seconds of
 * cron jitter. Pay weeks are the unit the fee is billed in, so they are the unit
 * the grace period is measured in.
 *
 * @param {Date|null|undefined} feeUnpaidSince
 * @param {Date} payWeekStart - the pay week currently being processed
 * @returns {boolean}
 */
export function hasFullUnpaidWeek(feeUnpaidSince, payWeekStart) {
  if (!feeUnpaidSince) {
    return false;
  }
  return new Date(feeUnpaidSince).getTime() < payWeekStart.getTime();
}

// May this groom work right now? The rule lives in rules/groomWorkRules.mjs and
// the grooms barrel exports it, so the conformation entry transaction applies it
// too (Equoria-mwjst, Equoria-car5d.5); it is re-exported here for every grooms caller.
export { checkGroomMayWork };

/**
 * List the grooms-for-hire pool: free agents any player may engage.
 *
 * @param {import('@prisma/client').PrismaClient|Object} client
 * @param {{ limit?: number, skip?: number }} [options]
 * @returns {Promise<{grooms: Array, total: number}>}
 */
export async function listFreeAgents(client, options = {}) {
  const { limit = 20, skip = 0 } = options;
  const [grooms, total] = await Promise.all([
    client.groom.findMany({
      where: freeAgentWhere,
      // Explicit projection, NOT a bare findMany: the pool is a player-facing
      // read, and an explicit select is what keeps a future column from
      // appearing here by accident.
      select: {
        id: true,
        name: true,
        starLevel: true,
        personality: true,
        experience: true,
        sessionRate: true,
        bio: true,
        imageUrl: true,
      },
      orderBy: [{ experience: 'desc' }, { id: 'asc' }],
      take: limit,
      skip,
    }),
    client.groom.count({ where: freeAgentWhere }),
  ]);
  // Owner ruling q177: a pool groom shows its level and only its revealed growth items.
  const views = await revealedGrowthViews(client, 'groom', grooms);
  return { grooms: grooms.map(g => ({ ...g, growth: views.get(g.id) })), total };
}

export default {
  acquirePayWeekLockTx,
  lockGroomsForPayTx,
  engagementEndReasons,
  groomFeeUnpaidNotificationType,
  groomReleasedNotificationType,
  freeAgentWhere,
  openEngagementTx,
  ensureEngagementTx,
  ensureEngagementsTx,
  endEngagementTx,
  releaseGroomTx,
  enterFeeGraceTx,
  hasFullUnpaidWeek,
  checkGroomMayWork,
  listFreeAgents,
};
