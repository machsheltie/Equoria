/**
 * Test teardown: delete several accounts without deadlocking against a ticket
 * filing in another suite (Equoria-ei76j).
 *
 * A filing, and a filer's reply, share-lock every admin and owner in the
 * database in ascending id order, compared code unit by code unit (COLLATE
 * "C": lockTicketAccounts in staffTicketService). A plain deleteMany locks its
 * rows in whatever order the planner reads them, so with two or more staff
 * accounts the two orders can cross and Postgres ends one of them (40P01).
 *
 * Sorting the ids in JavaScript would not help: the delete's order is the
 * planner's. Only the ordered SELECT below fixes it. It takes every row in the
 * filing's order; the delete then re-takes rows already held.
 *
 * Nothing is caught or retried: a failed delete still fails the suite.
 */

import prisma from '../../../packages/database/prismaClient.mjs';

/**
 * A plain deleteMany has no time limit of its own, but an interactive
 * transaction ends after 5 s unless told otherwise. The wait here is another
 * suite's filing committing. The suite's own teardown timeout still applies.
 */
const transactionLimits = { maxWait: 20_000, timeout: 60_000 };

/**
 * @param {string[]} userIds the ids the suite created
 * @returns {Promise<{ count: number }>} what deleteMany returned
 */
export async function deleteUsersInLockOrder(userIds) {
  if (userIds.length === 0) {
    return { count: 0 };
  }
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`
      SELECT id FROM "User" WHERE id = ANY(${userIds}) ORDER BY id COLLATE "C" FOR UPDATE`;
    return tx.user.deleteMany({ where: { id: { in: userIds } } });
  }, transactionLimits);
}
