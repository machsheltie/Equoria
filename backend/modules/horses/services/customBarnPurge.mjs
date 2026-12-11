/**
 * Fixture cleanup seam for custom barns (Equoria-zo8qx).
 *
 * CustomBarn.userId is ON DELETE RESTRICT, so a user who owns a barn cannot be
 * deleted until the barns are gone. The fixture purge and the test cleanup
 * helpers call this before their user delete. It is for test fixtures only:
 * a real player is never deleted.
 *
 * Lock order matches the rest of the codebase: the caller has already taken
 * (or is about to delete) the User rows; horses are touched here, then barns.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient | import('@prisma/client').PrismaClient} db
 * @param {string[]} userIds - fixture user ids only.
 * @returns {Promise<{ barnsDeleted: number }>}
 */
export async function purgeFixtureBarnsTx(db, userIds) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    return { barnsDeleted: 0 };
  }
  // A horse still in a barn would block the barn delete (composite FK RESTRICT).
  await db.horse.updateMany({
    where: { userId: { in: userIds }, customBarnId: { not: null } },
    data: { customBarnId: null },
  });
  const { count } = await db.customBarn.deleteMany({ where: { userId: { in: userIds } } });
  return { barnsDeleted: count };
}
