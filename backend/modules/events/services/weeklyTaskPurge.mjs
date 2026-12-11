/**
 * Fixture-purge removal seam for weekly task rows (Equoria-zdd61; Equoria-m1wpx).
 *
 * WeeklyTaskProgress, WeeklyTaskCompletion, WeeklyRewardClaim and WeeklyRewardOwed all point at User with
 * onDelete Restrict, so a fixture user who acted in a weekly task week cannot be deleted
 * until those rows are gone. The leaked-test-fixture purge and the test cleanup helpers
 * call this before their user delete. It is for test fixtures only: the rows are
 * append-only and permanent for a real player, who is never deleted.
 *
 * The caller owns locking: the purge script has already taken the run's User locks, and
 * the test cleanup paths delete only their own users.
 */

/** Fixed message, no ids; deliberately not exported from the events barrel. */
export class WeeklyTaskPurgeRefusedError extends Error {
  constructor() {
    super('The weekly task purge was refused');
    this.name = 'WeeklyTaskPurgeRefusedError';
  }
}

const isDistinctStrings = list =>
  Array.isArray(list) &&
  list.every(id => typeof id === 'string' && id.length > 0) &&
  new Set(list).size === list.length;

/**
 * @param {import('@prisma/client').Prisma.TransactionClient | import('@prisma/client').PrismaClient} db
 * @param {{ userIds: string[] }} args fixture user ids only.
 * @returns {Promise<{ claimIds: string[], progressDeleted: number, completionsDeleted: number }>}
 *   claimIds are the deleted claims, for the caller's provenance anchor set. Claims go first: a
 *   claim of an owed reward references its owed row (Restrict), so the owed rows follow them.
 */
export async function purgeFixtureWeeklyTasksTx(db, { userIds } = {}) {
  if (!isDistinctStrings(userIds)) {
    throw new WeeklyTaskPurgeRefusedError();
  }
  if (userIds.length === 0) {
    return { claimIds: [], progressDeleted: 0, completionsDeleted: 0 };
  }

  const claims = await db.weeklyRewardClaim.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const claimIds = claims.map(claim => claim.id);

  // A granted record outside the purge that names one of these claims as its provenance
  // would lose its anchor. Refuse before deleting anything.
  if (claimIds.length > 0) {
    const outside = await db.attireEntry.count({
      where: { originRef: { in: claimIds }, userId: { notIn: userIds } },
    });
    if (outside > 0) {
      throw new WeeklyTaskPurgeRefusedError();
    }
  }

  await db.weeklyRewardClaim.deleteMany({ where: { userId: { in: userIds } } });
  await db.weeklyRewardOwed.deleteMany({ where: { userId: { in: userIds } } });
  const completions = await db.weeklyTaskCompletion.deleteMany({
    where: { userId: { in: userIds } },
  });
  const progress = await db.weeklyTaskProgress.deleteMany({ where: { userId: { in: userIds } } });
  return { claimIds, progressDeleted: progress.count, completionsDeleted: completions.count };
}
