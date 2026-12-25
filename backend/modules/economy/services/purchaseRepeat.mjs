/**
 * Recognizing a purchase that is sent twice (Equoria-e31ko.18, Equoria-7apqc), or a craft
 * at the Leathersmith (Equoria-hmm14.4): its fee is a purchase too.
 *
 * The page names one purchase with a key (the Idempotency-Key header). The shop keeps a mark
 * of it in `metadata.purchaseMark` on the player's own ledger row, written in the purchase's
 * transaction. A repeat finds the mark and is answered as bought; nothing is written. A
 * refused purchase leaves no mark, so its key still buys. The mark lives only in that row:
 * clearing old ledger rows would forget it.
 */

import { createHash } from 'node:crypto';

const longestRequestKey = 100;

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

/** The mark of one purchase. `bought` is what it buys, so a key reused for something else is another purchase. */
export const purchaseMarkOf = (requestKey, ...bought) =>
  createHash('sha256')
    .update([requestKey, ...bought].join(':'))
    .digest('hex');

/**
 * The player's earlier purchase with this mark, or null. Call it holding the player's User
 * row lock: a repeat then waits for a first try that is still saving.
 * @returns {Promise<{amount: number}|null>}
 */
export function findEarlierPurchase(tx, { userId, category, purchaseMark }) {
  return tx.userTransaction.findFirst({
    where: {
      userId,
      type: 'debit',
      category,
      metadata: { path: ['purchaseMark'], equals: purchaseMark },
    },
    select: { amount: true },
  });
}
