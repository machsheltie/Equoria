/**
 * Fixture-purge removal seam for owned attire (Equoria-e31ko.1; design draft D-09a).
 *
 * `AttireEntry.userId` is `onDelete: Restrict`, so the leaked-test-fixture purge
 * cannot delete a user who owns attire. This removes those users' whole wardrobes in
 * the purge's own transaction, first putting back any worn piece on their avatar.
 * It is the first path that removes attire entries, so it follows the removal contract:
 * every User row is locked first, in ascending id order, with FOR NO KEY UPDATE.
 */

import { avatarCatalog, avatarSlots } from '../rules/avatarCatalog.mjs';

/** Fixed message, no ids; deliberately not exported from the users barrel. */
export class AttirePurgeRefusedError extends Error {
  constructor() {
    super('The wardrobe purge was refused');
    this.name = 'AttirePurgeRefusedError';
  }
}

const isNonEmptyDistinctStrings = list =>
  Array.isArray(list) &&
  list.length > 0 &&
  list.every(id => typeof id === 'string' && id.length > 0) &&
  new Set(list).size === list.length;

/**
 * @param {object} tx the purge's Prisma transaction client
 * @param {object} args
 * @param {string[]} args.userIds the fixture users about to be deleted
 * @param {string[]} args.anchorRefs origin refs whose attire must not be held by anyone outside `userIds`
 * @param {object} [options]
 * @param {object} [options.catalog] the avatar catalog (tests pass a fixture)
 * @returns {Promise<undefined>}
 */
export async function purgeFixtureWardrobeTx(
  tx,
  { userIds, anchorRefs },
  { catalog = avatarCatalog } = {},
) {
  if (
    !isNonEmptyDistinctStrings(userIds) ||
    !Array.isArray(anchorRefs) ||
    !anchorRefs.every(ref => typeof ref === 'string')
  ) {
    throw new AttirePurgeRefusedError();
  }

  // Lock every User row first, ascending id order, before any other row is touched.
  const sorted = [...userIds].sort();
  for (const id of sorted) {
    const rows = await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE`;
    if (rows.length === 0) {
      throw new AttirePurgeRefusedError();
    }
  }

  if (anchorRefs.length > 0) {
    const outside = await tx.attireEntry.count({
      where: { originRef: { in: anchorRefs }, userId: { notIn: userIds } },
    });
    if (outside > 0) {
      throw new AttirePurgeRefusedError();
    }
  }

  const users = await tx.user.findMany({
    where: { id: { in: sorted }, avatar: { not: null } },
    select: { id: true, avatar: true },
  });
  const defaults = catalog.defaultLook?.outfit ?? {};
  for (const user of users) {
    const outfit = user.avatar?.outfit;
    if (!outfit || typeof outfit !== 'object') {
      continue;
    }
    const nextOutfit = { ...outfit };
    let changed = false;
    for (const { slot, required } of avatarSlots) {
      const piece = outfit[slot];
      if (piece && typeof piece === 'object' && piece.entry !== null && piece.entry !== undefined) {
        nextOutfit[slot] = required ? (defaults[slot] ?? null) : null;
        changed = true;
      }
    }
    if (changed) {
      await tx.user.update({
        where: { id: user.id },
        data: { avatar: { ...user.avatar, outfit: nextOutfit } },
      });
    }
  }

  await tx.attireEntry.deleteMany({ where: { userId: { in: userIds } } });
}
