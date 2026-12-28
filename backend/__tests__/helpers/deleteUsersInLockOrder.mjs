/**
 * Test teardown: delete the given accounts (Equoria-ei76j).
 */

import prisma from '../../../packages/database/prismaClient.mjs';

/**
 * @param {string[]} userIds the ids the suite created
 * @returns {Promise<{ count: number }>} what deleteMany returned
 */
export async function deleteUsersInLockOrder(userIds) {
  return prisma.user.deleteMany({ where: { id: { in: userIds } } });
}
