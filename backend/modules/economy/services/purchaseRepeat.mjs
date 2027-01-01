/**
 * Recognizing a purchase that is sent twice (Equoria-e31ko.18, Equoria-7apqc), or a craft
 * at the Leathersmith (Equoria-hmm14.4): its fee is a purchase too.
 *
 * The page names one purchase with a key (the Idempotency-Key header). The shop keeps a mark
 * of it in `metadata.purchaseMark` on the player's own ledger row, written in the purchase's
 * transaction. A repeat finds the mark and is answered as bought; nothing is written. A
 * refused purchase leaves no mark, so its key still buys. The mark lives only in that row:
 * clearing old ledger rows would forget it.
 *
 * The Horse Trader, the Tack Shop and the Feed Shop keep `metadata.purchaseAnswer` beside the
 * mark: what a repeat needs to give the first answer again (Equoria-vnu9z). The Bank history
 * shows neither (ledgerPlayerSide.mjs).
 */

import { createHash } from 'node:crypto';

const longestRequestKey = 100;

/** The key a request names its purchase with, or undefined. A direct call may have no headers. */
export const sentRequestKey = req => req.headers?.['idempotency-key'];

/**
 * Why a purchase key cannot be used, or null when it can. 428 because the shops' pages read
 * 400, 404 and 409 as refusals of their own, which would be untrue.
 * @returns {{status: number, message: string}|null}
 */
export function requestKeyRefusal(requestKey) {
  if (typeof requestKey === 'string' && requestKey && requestKey.length <= longestRequestKey) {
    return null;
  }
  return { status: 428, message: 'Reload the page and try again.' };
}

/**
 * The same for a purchase whose key may be left out: a page from before the key sends none
 * and buys as it always did.
 */
export const optionalKeyRefusal = requestKey =>
  requestKey === undefined ? null : requestKeyRefusal(requestKey);

/** The mark of one purchase. `bought` is what it buys, so a key reused for something else is another purchase. */
export const purchaseMarkOf = (requestKey, ...bought) =>
  createHash('sha256')
    .update([requestKey, ...bought].join(':'))
    .digest('hex');

/**
 * The player's earlier purchase with this mark, or null. Call it holding the player's User
 * row lock: a repeat then waits for a first try that is still saving.
 * @returns {Promise<{amount: number, metadata: object}|null>}
 */
export function findEarlierPurchase(tx, { userId, category, purchaseMark }) {
  return tx.userTransaction.findFirst({
    where: {
      userId,
      type: 'debit',
      category,
      metadata: { path: ['purchaseMark'], equals: purchaseMark },
    },
    select: { amount: true, metadata: true },
  });
}

/**
 * For a transaction that has not locked the player's User row yet: locks it, then looks.
 * Without a mark (the page sent no key) it does neither and finds nothing.
 */
export async function findRepeatUnderLock(tx, { userId, category, purchaseMark }) {
  if (!purchaseMark) {
    return null;
  }
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  return findEarlierPurchase(tx, { userId, category, purchaseMark });
}
