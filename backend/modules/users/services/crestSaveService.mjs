/**
 * Crest save and own-read service (Equoria-e31ko.2; design draft CR-02, CR-03, CD-13,
 * CD-15).
 *
 * `saveCrest` replaces the whole document in one Prisma transaction. The transaction
 * locks the player's User row first (FOR NO KEY UPDATE), then reads her stored
 * document, then validates, then writes. The stored read happens inside the lock
 * because the validator trusts it (a retired option stays choosable only for a player
 * already holding it), so two simultaneous saves end with one complete document and
 * never a mix.
 *
 * Refusals are returned, never thrown, and never echo the rejected id (CR-07). Nothing
 * here takes a price: changing a crest follows the avatar rule (Q-DESK-569).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
import { crestRefusals, validateCrestDocument } from '../rules/crestValidation.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';

/**
 * @param {string} userId the signed-in player (taken from the token, never the body)
 * @param {unknown} document the submitted document
 * @param {object} [catalog] always the real catalog in production; service tests pass a fixture
 * @returns {Promise<{ok: true, document: object} | {ok: false, reason: string, message: string}>}
 */
export async function saveCrest(userId, document, catalog = crestCatalog) {
  // CR-03: the readiness refusal comes first, before any query.
  if (catalog.ready !== true) {
    return { ok: false, reason: 'notOpen', message: crestRefusals.notOpen };
  }
  return prisma.$transaction(async tx => {
    const locked =
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    if (locked.length === 0) {
      return { ok: false, reason: 'unavailable', message: crestRefusals.unavailable };
    }
    const row = await tx.user.findUnique({ where: { id: userId }, select: { stableCrest: true } });
    const result = validateCrestDocument(document, {
      catalog,
      // Re-parsed so the validator's plain-object check sees objects of this realm,
      // whatever produced the stored JSON.
      previousDocument: row?.stableCrest ? JSON.parse(JSON.stringify(row.stableCrest)) : null,
    });
    if (!result.ok) {
      return result;
    }
    await tx.user.update({ where: { id: userId }, data: { stableCrest: result.document } });
    return result;
  });
}

/**
 * Her own crest (CR-02): the document with render data for any retired part it uses, or
 * `null` when she has none (or the stored version is one this server does not know).
 *
 * @param {string} userId
 * @param {object} [catalog]
 * @returns {Promise<object|null>}
 */
export async function getOwnCrest(userId, catalog = crestCatalog) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { stableCrest: true },
  });
  return toPublicCrest(row?.stableCrest ?? null, catalog);
}
