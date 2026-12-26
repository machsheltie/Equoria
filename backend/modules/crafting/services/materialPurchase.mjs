/**
 * Buying ordinary materials from the Leathersmith (Equoria-8kwrq.1; owner rulings
 * Q-DESK-994 A and Q-DESK-1059 A).
 *
 * The coins, the ledger rows and the materials move in one transaction. It locks the
 * player's User row first, the lock a craft's debit takes, so a craft and a purchase at
 * the same moment queue and neither overwrites the other.
 *
 * `requestKey` names one press of Buy. A repeat of a press that was already charged finds
 * its mark on the player's ledger row and is answered as bought, with the counts of now;
 * nothing is written (economy's purchaseRepeat.mjs, Equoria-7apqc). The count alone cannot
 * tell: a craft in another tab can use the material before the page looks again. The same
 * key for another material or quantity is another purchase. The look comes before "not sold"
 * too: a material can leave sale between a press and its repeat (Equoria-lfmj1).
 *
 * `have` is the count the player was looking at. Any other count is refused before coins
 * move, so a player buys only on top of what the page showed.
 *
 * `price` is the price of one that the button showed. A deploy can change a price while a
 * page is open, so any other price is refused: a player pays what was shown, or nothing.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import {
  debitMoneyOrThrow,
  findEarlierPurchase,
  InsufficientFundsError,
  purchaseMarkOf,
  recordTransactionTx,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { materialPrices } from '../data/materialPrices.mjs';
import { getMaterials, materialNames } from './materialStock.mjs';

/** The most of one material a single purchase may ask for. */
const maxQuantity = 99;

const refusals = Object.freeze({
  notSoldHere: { status: 404, message: "The leathersmith isn't selling that right now." },
  invalidQuantity: { status: 400, message: `Choose between 1 and ${maxQuantity}.` },
  stockChanged: { status: 409, message: 'Your shelf just changed. Here is what you have now.' },
  priceChanged: { status: 409, message: 'The price changed. The button shows the new price.' },
  insufficientFunds: { status: 400, message: 'Not enough EQ for that.' },
});

/** A purchase the shop turns down; nothing was charged. `message` is for the player. */
export class MaterialPurchaseRefusedError extends Error {
  /** @param {keyof typeof refusals} code */
  constructor(code) {
    super(refusals[code].message);
    this.name = 'MaterialPurchaseRefusedError';
    this.code = code;
    this.status = refusals[code].status;
  }
}

/** The materials on sale and what one of each costs. */
export function materialsForSale() {
  return Object.entries(materialPrices).map(([material, price]) => ({ material, price }));
}

/**
 * Buy `quantity` of one material.
 *
 * @param {{ userId: string, material: unknown, quantity: unknown, have: unknown,
 *   price: unknown, requestKey?: string }} purchase the first four after `userId` come straight
 *   from the request and are checked here; without a `requestKey` no repeat is recognized.
 * @param {{ prices?: Record<string, number> }} [options] tests pass prices; nothing in production does
 * @returns {Promise<{ material: string, have: number, remainingMoney: number }>} `have` is the new count
 * @throws {MaterialPurchaseRefusedError} when the shop turns it down
 */
export async function buyMaterial(
  { userId, material, quantity, have, price, requestKey },
  { prices = materialPrices } = {},
) {
  // hasOwn, and text only: "toString" is not on sale, and neither is ["leather"].
  const isOnSale = typeof material === 'string' && Object.hasOwn(prices, material);
  const isQuantity = Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity;
  // Only a press that may have been paid while it was on sale is looked up.
  const mayBeRepeat = Boolean(requestKey) && materialNames.includes(material) && isQuantity;
  if (!isOnSale && !mayBeRepeat) {
    throw new MaterialPurchaseRefusedError('notSoldHere');
  }
  if (!isQuantity) {
    throw new MaterialPurchaseRefusedError('invalidQuantity');
  }
  const purchaseMark = requestKey ? purchaseMarkOf(requestKey, material, quantity) : null;
  const entry = { description: 'Leathersmith materials', metadata: { material, quantity } };

  try {
    return await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
        const locked = await tx.user.findUnique({
          where: { id: userId },
          select: { settings: true, money: true },
        });
        const stock = getMaterials(locked?.settings)[material];
        // Before every other check: whatever has changed since, this press is already paid.
        if (
          purchaseMark &&
          (await findEarlierPurchase(tx, { userId, category: 'craftingMaterials', purchaseMark }))
        ) {
          return { material, have: stock, remainingMoney: locked.money };
        }
        if (!isOnSale) {
          throw new MaterialPurchaseRefusedError('notSoldHere');
        }
        // Before the coins, so a double click by a player with EQ for only one is not
        // told that the EQ ran out for something they just bought.
        // The second half: a count too large to add to exactly would be charged for nothing.
        if (stock !== have || !Number.isSafeInteger(have + quantity)) {
          throw new MaterialPurchaseRefusedError('stockChanged');
        }
        // Also before the coins. A request that names no price (a page left open from
        // before the price was sent) is refused like any other that does not match.
        if (price !== prices[material]) {
          throw new MaterialPurchaseRefusedError('priceChanged');
        }
        const cost = prices[material] * quantity;

        const remainingMoney = await debitMoneyOrThrow(tx, {
          userId,
          amount: cost,
          systemAccount: systemAccountBurn,
          category: 'craftingMaterialsBurn',
          ...entry,
        });
        // Not the category `crafting`: those rows are pieces made.
        await recordTransactionTx(tx, {
          userId,
          type: 'debit',
          amount: cost,
          category: 'craftingMaterials',
          ...entry,
          metadata: purchaseMark ? { ...entry.metadata, purchaseMark } : entry.metadata,
        });

        const haveNow = have + quantity;
        const written = await updateUserSettingsPaths(tx, userId, {
          merge: { craftingMaterials: { [material]: haveNow } },
        });
        if (written !== 1) {
          throw new Error('The bought materials were not written');
        }
        return { material, have: haveNow, remainingMoney };
      }),
      { message: 'The leathersmith is busy right now, please try again in a moment.' },
    );
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      throw new MaterialPurchaseRefusedError('insufficientFunds');
    }
    throw error;
  }
}
