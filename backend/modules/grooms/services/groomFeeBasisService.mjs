/**
 * Groom Fee Basis — WHAT A GROOM COSTS, and how many horses one may take.
 *
 * Equoria-95yrv (the rate and the cap) and Equoria-bgdfb (what an unpaid week
 * becomes). Split out of groomSalaryService.mjs, which owns COLLECTING the fee and
 * reached its 600-line cap: this file is the basis itself — the numbers the ruling
 * fixed, the fee, and the one rule that has to hold at assignment
 * time for the cap to mean anything. groomSalaryService re-exports all of it, so
 * every existing importer is unchanged.
 */

// Equoria-95yrv fix round 1 (F1): the per-groom horse cap is enforced under the same
// transaction-scoped advisory lock the weekly fee pass uses.
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { liveAgeBelowClauses } from '../../../utils/horseAge.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { staffAssignRefusal } from '../../../errors/staffAssignRefusalCodes.mjs';

/**
 * The most horses one groom may be working at a time. Enforced where assignments
 * are CREATED (groomAssignmentService.validateAssignmentEligibility and
 * createAssignment), which is the only place it can be enforced
 * without lying to a player about a roster they can see.
 *
 * Owner ruling 2026-10-26 (q68): twenty horses (was ten). Players still press
 * "groom horse" for every horse every day.
 */
export const maxHorsesPerGroom = 20;

/**
 * Equoria-bgdfb, owner ruling 2026-09-14 10:23: "It's owed."
 *
 * A weekly fee that could not be taken is a DEBT, not a forgiven week. These are
 * the `GroomSalaryPayment.status` values that mean "this week is still owed":
 * the player had no money (`missedInsufficientFunds`, Equoria-ypb7d.3) or our own
 * collection threw (`missedCollectionError`, Equoria-2ti1j). Each such row carries
 * the amount of the week it records and is dated with that week's Monday, so the
 * outstanding debt is a sum over rows rather than a number stored anywhere — which
 * is why this needed no schema change.
 *
 * A row leaves the owed set exactly once, in one of two ways:
 *   arrearsSettledStatus     — collected with a later week's fee, in that week's
 *                                single debit. The row is never collected twice.
 *   arrearsWrittenOffStatus — the groom was released to the grooms-for-hire pool
 *                                for a full unpaid week. Losing the groom IS the
 *                                penalty; a debt for a groom the player no longer
 *                                has would be charging them for nothing.
 */
export const arrearsOwedStatuses = Object.freeze([
  'missedInsufficientFunds',
  'missedCollectionError',
]);
export const arrearsSettledStatus = 'arrearsSettled';
export const arrearsWrittenOffStatus = 'arrearsWrittenOff';
/** The status of the row that records the week a groom left for not being paid. */
export const leftUnpaidStatus = 'terminatedNonPayment';
/** Statuses that close a missed week: paid later, or gone with the groom. */
export const closedWeekStatuses = Object.freeze([
  arrearsSettledStatus,
  arrearsWrittenOffStatus,
  leftUnpaidStatus,
]);

/**
 * The weekly fee for ONE groom on a player's staff. Owner ruling 2026-10-28 (q228,
 * Equoria-nawn5): a groom is paid their star level's price per week, however many
 * horses they look after, like a rider: Rookie 100, Novice 200, Intermediate 300,
 * Advanced 400, Expert 500 (backend/constants/staffLevels.mjs). This replaces the
 * 70-per-horse basis of Equoria-95yrv (owner ruling 2026-09-14); a groom on no horses
 * costs their weekly price too.
 *
 * @param {{ starLevel?: string }} groom - the groom row (must carry starLevel)
 * @returns {number} Weekly fee in whole currency units
 */
export function calculateWeeklyFee(groom) {
  return hiredStaffFee(groom);
}

/**
 * Equoria-6p398.14 — RETIRED HORSES ARE NOT COUNTED (owner rulings 2026-10-23). A
 * horse aged 21+ is retired and its staff are released on that birthday; this
 * filter also covers a horse that was already 21+ before that release existed.
 * The one exception is a mare still in foal at 21: she keeps her groom until she
 * foals, and that groom's work on her is billed as usual.
 */
// Equoria-66qkj: under 21 on the live Eastern age (a pending birthday counts).
const billableHorse = (now = new Date()) => ({
  OR: [...liveAgeBelowClauses(retirementAgeYears, now), { inFoalSinceDate: { not: null } }],
});

/**
 * Count the ACTIVE assignments of each groom in `groomIds` that sit on a horse the
 * groom's employer still owns and that is not retired.
 *
 * One grouped read rather than a count per groom. Since owner ruling 2026-10-28
 * (q228) the weekly fee no longer depends on this number; the salary summary and
 * the groom salary read still report it so a player can see each groom's horses.
 *
 * Equoria-6p398.14 — OWNERSHIP PREDICATE. A sale ends the seller's assignments
 * (horseTransferReconciliation), but a horse can also change owner without that
 * running (an admin transfer, an anonymization). An active row left on a horse the
 * employer no longer owns is not work the employer is paying for, so it is not
 * counted. Prisma cannot compare two joined columns in a `where`, so the two owner
 * ids are selected and compared here; the rows are bounded by the ten-horse cap per
 * groom. A groom with no employer (the hire pool) has no horses to bill.
 *
 * @param {Object} client - Prisma client or transaction client
 * @param {number[]} groomIds
 * @returns {Promise<Map<number, number>>} groomId -> active owned-horse assignment count
 */
export async function countActiveAssignments(client, groomIds) {
  const counts = new Map(groomIds.map(id => [id, 0]));
  if (groomIds.length === 0) {
    return counts;
  }
  const rows = await client.groomAssignment.findMany({
    where: { groomId: { in: groomIds }, isActive: true, foal: billableHorse() },
    select: {
      groomId: true,
      groom: { select: { userId: true } },
      foal: { select: { userId: true } },
    },
  });
  for (const row of rows) {
    const employerId = row.groom.userId;
    if (employerId !== null && row.foal.userId === employerId) {
      counts.set(row.groomId, (counts.get(row.groomId) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Serialize every writer that is about to seat a horse with THIS groom.
 *
 * Equoria-95yrv fix round 1 (F1). The cap was a count followed by a create, with
 * nothing between them: two assignment requests (then `POST /api/grooms/assign`,
 * retired by Equoria-s6cd0; the one door now is `POST /api/v1/groom-assignments`)
 * for a groom at nine horses both counted nine, both passed, and both created — eleven active
 * assignments past the cap, with nothing ever bringing it back. The guard and the
 * write it guards must be one atomic act.
 *
 * WHY AN ADVISORY LOCK AND NOT A GUARDED `INSERT ... SELECT ... WHERE (COUNT) < 10`.
 * That shape is the first thing to reach for, and it does NOT hold here. The
 * campaign's atomic-path rule works because a conditional UPDATE takes a row lock on
 * the row it tests, so a second writer blocks on it. A COUNT over sibling rows takes
 * no lock and, under READ COMMITTED, cannot see an uncommitted sibling INSERT: two
 * transactions racing at nine would BOTH count nine inside their own snapshots and
 * both insert. It is the classic phantom, and a single statement does not cure it —
 * only SERIALIZABLE (which the app does not run) or a real lock does. There is no
 * row to guard and no unique constraint to lean on: expressing "at most ten rows in
 * this set" declaratively would need a slot column and a unique index, i.e. a schema
 * change.
 *
 * So: the same `pg_advisory_xact_lock` idiom the weekly fee pass already uses
 * (`groomEngagementService.acquirePayWeekLockTx`), keyed on the GROOM. The loser
 * WAITS for the winner's commit and then counts ten, so it refuses rather than
 * failing spuriously. Held for the length of the transaction, released by commit or
 * rollback. Different grooms take different keys and never contend.
 *
 * MUST be the first statement of the assignment transaction — the count below is
 * only race-safe while it is held.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {number} groomId
 * @returns {Promise<void>}
 */
export async function acquireGroomRosterLockTx(tx, groomId) {
  const lockKey = jobNameToLockKey(`groomRoster:${groomId}`);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey}::bigint)`;
}

/**
 * Refuse an eleventh horse. Equoria-95yrv.
 *
 * The one door that creates a `GroomAssignment` calls this —
 * groomAssignmentService.createAssignment. (A second door, the foal-assignment
 * service behind the retired POST /grooms/assign, had no limit at all before
 * Equoria-95yrv; it was deleted by Equoria-wjwhq.) The message is written for a player: horses, not
 * "assignments", and a number they can count on their own roster.
 *
 * CALL IT ON A TRANSACTION CLIENT, AFTER `acquireGroomRosterLockTx`, AND CREATE THE
 * ASSIGNMENT ON THAT SAME CLIENT. On the autocommit client this is a read whose
 * answer is stale the moment it returns (fix round 1, F1). It is still called on the
 * autocommit client in ONE place — `validateAssignmentEligibility`, which reports
 * eligibility to a caller that is not writing anything — and that is a report, not a
 * guard: the guard is the in-transaction call in `createAssignment`.
 *
 * @param {Object} client - Prisma client or transaction client
 * @param {number} groomId
 * @param {string} groomName
 * @returns {Promise<void>} resolves when there is room; throws when there is not
 */
export async function assertGroomHasRoomForAnotherHorse(client, groomId, groomName) {
  const active = await client.groomAssignment.count({
    where: { groomId, isActive: true },
  });
  if (active >= maxHorsesPerGroom) {
    throw Object.assign(new Error(atCapacityMessage(groomName)), {
      code: staffAssignRefusal.groomAtCapacity,
      maxAllowed: maxHorsesPerGroom,
    });
  }
}

/**
 * The player-facing refusal, in one place so the assignment pre-check
 * (groomAssignmentService) and the in-transaction refusal above say the same thing.
 */
export function atCapacityMessage(groomName) {
  return (
    `${groomName} is already caring for ${maxHorsesPerGroom} horses, which is as many as ` +
    'one groom can take. Free up a horse or assign a different groom.'
  );
}

export default {
  acquireGroomRosterLockTx,
  maxHorsesPerGroom,
  arrearsOwedStatuses,
  arrearsSettledStatus,
  arrearsWrittenOffStatus,
  leftUnpaidStatus,
  closedWeekStatuses,
  calculateWeeklyFee,
  countActiveAssignments,
  assertGroomHasRoomForAnotherHorse,
  atCapacityMessage,
};
