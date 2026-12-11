/**
 * Avatar save and own-read service (Equoria-e31ko.1; design draft R-02, R-03, D-09a,
 * D-12).
 *
 * `saveAvatar` replaces the whole document in one Prisma transaction. The transaction
 * locks the player's User row first (FOR NO KEY UPDATE), then reads her stored
 * document and attire entries, then validates, then writes. Both reads happen inside
 * the lock because the validator trusts them: a remover that also locks the User row
 * first (D-09a) cannot slip between the read and the write.
 *
 * Refusals are returned, never thrown, and never echo the rejected id.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';
import { avatarRefusals, validateAvatarDocument } from '../rules/avatarValidation.mjs';

/**
 * @param {string} userId the signed-in player (taken from the token, never the body)
 * @param {unknown} document the submitted document
 * @param {object} [catalog] always the real catalog in production; service tests pass a fixture
 * @returns {Promise<{ok: true, document: object} | {ok: false, reason: string, message: string}>}
 */
export async function saveAvatar(userId, document, catalog = avatarCatalog) {
  // R-03: the readiness refusal comes first, before any query.
  if (catalog.ready !== true) {
    return { ok: false, reason: 'notOpen', message: avatarRefusals.notOpen };
  }
  return prisma.$transaction(async tx => {
    const locked =
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    if (locked.length === 0) {
      return { ok: false, reason: 'unavailable', message: avatarRefusals.unavailable };
    }
    const row = await tx.user.findUnique({ where: { id: userId }, select: { avatar: true } });
    const ownedEntries = await tx.attireEntry.findMany({
      where: { userId },
      select: { id: true, itemId: true, color: true },
    });
    const result = validateAvatarDocument(document, {
      catalog,
      ownedEntries,
      // Re-parsed so the validator's plain-object check sees objects of this realm, whatever
      // produced the stored JSON.
      previousDocument: row?.avatar ? JSON.parse(JSON.stringify(row.avatar)) : null,
    });
    if (!result.ok) {
      return result;
    }
    await tx.user.update({ where: { id: userId }, data: { avatar: result.document } });
    return result;
  });
}

/**
 * Her own avatar and wardrobe (R-02): the only read, with `GET /auth/profile`, that
 * carries attire entry ids, and it answers only the signed-in player about herself.
 *
 * @param {string} userId
 * @param {object} [catalog]
 * @returns {Promise<{avatar: object|null, entries: Array<object>}>}
 */
export async function getOwnAvatar(userId, catalog = avatarCatalog) {
  const [row, entries] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } }),
    prisma.attireEntry.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, itemId: true, color: true },
    }),
  ]);
  const labelOf = (list, id) => list.find(entry => entry.id === id)?.label ?? null;
  return {
    avatar: row?.avatar ?? null,
    entries: entries.map(entry => ({
      id: entry.id,
      itemId: entry.itemId,
      color: entry.color,
      itemLabel: labelOf(catalog.items, entry.itemId),
      colorLabel: labelOf(catalog.garmentColors, entry.color),
    })),
  };
}
