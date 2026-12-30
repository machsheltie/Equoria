/**
 * The Premium Shop's theme tack (Equoria-li9s4.7): a piece made for this month's theme costs 1
 * Premium Token (Q-DESK-1055) and goes into the inventory. It is on sale in the theme's Eastern
 * calendar month, and again only when a later theme lists it (Q-DESK-615).
 *
 * A purchase is one transaction: the token and the piece. The wallet takes the player's User row
 * lock and the grant takes the same row; no theme or horse is locked. A refusal throws, so the
 * token goes back. Two presses with two keys are two copies, as in the Tack Shop.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import AppError from '../../../../errors/AppError.mjs';
import { gameMonthKey } from '../../../../utils/gameTime.mjs';
import { runRetryableTransaction } from '../../../../utils/retryableTransaction.mjs';
import { grantInventoryItemTx } from '../../inventory/services/inventoryGrant.mjs';
import {
  findPremiumTokenEntry,
  lockPremiumTokenWalletTx,
  readPremiumTokenBalance,
  spendPremiumTokensTx,
} from '../../services/premiumTokenLedgerService.mjs';
import { assertShownPrice } from '../../services/shownPrice.mjs';
import { withCategoryLabel } from '../../tackShop/services/tackBonusLabels.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import { isThemeItemReleasable } from '../../tackShop/services/themeItemReleaseGate.mjs';

/** What a theme piece costs in Premium Tokens (Q-DESK-1055 A). */
export const themeTackPriceInTokens = 1;

/**
 * Which of a theme's pieces are sold for tokens: only those made for a theme, not the ordinary
 * tack a theme may also list (Q-DESK-1334, built as answer A; answer B is `() => true`).
 */
const isSoldForTokens = item => item.monthlyThemeItem === true;

/** A refused purchase: nothing was charged or changed. The message is for the player. */
export class ThemeItemSaleRefusedError extends AppError {
  constructor() {
    super('That piece is not on sale now. Please reload the Premium Shop.', 409);
    this.name = 'ThemeItemSaleRefusedError';
    this.code = 'themeItemNotOnSale';
  }
}

const catalogueItem = itemId => allTackItems().find(item => item.id === itemId);

/**
 * The published theme of the instant's month, with its pieces that can be bought: none when the
 * month has no published theme. A piece that does not score yet is left out.
 */
async function themeSaleAt(client, at) {
  const theme = await client.seasonalTheme.findUnique({
    where: { monthKey: gameMonthKey(at) },
    select: {
      monthKey: true,
      name: true,
      status: true,
      items: { select: { itemId: true }, orderBy: { id: 'asc' } },
    },
  });
  if (theme?.status !== 'published') {
    return { theme: null, pieces: [] };
  }
  const pieces = theme.items
    .map(({ itemId }) => catalogueItem(itemId))
    .filter(item => item && isSoldForTokens(item) && isThemeItemReleasable(item.id));
  return { theme: { monthKey: theme.monthKey, name: theme.name }, pieces };
}

const shownPiece = item => {
  const { id, name, description, category, categoryLabel, bonus } = withCategoryLabel(item);
  return {
    itemId: id,
    name,
    description,
    category,
    categoryLabel,
    bonus,
    price: themeTackPriceInTokens,
  };
};

/**
 * What the shop shows: this month's theme (or null), its pieces on sale, and the player's tokens.
 *
 * @param {string} userId
 */
export async function getThemeTackOffer(userId) {
  const [{ theme, pieces }, balance] = await Promise.all([
    themeSaleAt(prisma, new Date()),
    readPremiumTokenBalance(prisma, userId),
  ]);
  return { theme, items: pieces.map(shownPiece), balance };
}

/**
 * Buy one piece. The same `requestKey` again is the same press: it is charged once and answered
 * from the ledger as bought, whatever has happened to the sale or the piece since.
 *
 * @param {{ userId: string, itemId: string, price: number, requestKey: string }} purchase
 *   `price` is what the button showed; it is compared, never charged
 * @returns {Promise<{ item: { itemId: string, name: string|null }, balance: number }>} `name` is
 *   null only for a repeat whose piece the catalogue no longer has
 * @throws {ThemeItemSaleRefusedError}
 * @throws the wallet's PremiumTokenRefusedError and the shown price's PriceChangedError
 */
export async function buyThemeTack({ userId, itemId, price, requestKey }) {
  const named = catalogueItem(itemId);
  const answer = balance => ({ item: { itemId, name: named?.name ?? null }, balance });
  // The prefix keeps a key sent by a player away from the keys other features make.
  const operationKey = `themeItem:${requestKey}`;

  return runRetryableTransaction(prisma, async tx => {
    // An id the catalogue does not have goes to the wallet only under a key it already knows:
    // under a new key the wallet would take a token and try to store whatever it was given.
    // The wallet's lock comes before the look: a first press still being saved is waited for.
    if (!named) {
      await lockPremiumTokenWalletTx(tx, userId);
      if (!(await findPremiumTokenEntry(tx, { userId, operationKey }))) {
        throw new ThemeItemSaleRefusedError();
      }
    }
    // `details` is compared when the press is repeated: only what the request itself says.
    const { entry, balance, replayed } = await spendPremiumTokensTx(tx, {
      userId,
      price: themeTackPriceInTokens,
      source: 'themeItem',
      operationKey,
      details: { itemId },
    });
    if (replayed) {
      return answer(balance);
    }
    assertShownPrice(price, themeTackPriceInTokens);

    // The clock is read after the wallet's lock: a press that waited past the end of the month
    // is refused and not charged.
    const { pieces } = await themeSaleAt(tx, new Date());
    if (!pieces.some(piece => piece.id === named.id)) {
      throw new ThemeItemSaleRefusedError();
    }
    await grantInventoryItemTx(tx, {
      userId,
      itemId: named.id,
      origin: 'premiumShop',
      originRef: String(entry.id),
      recordId: `premiumShop-${entry.id}`,
    });
    return answer(balance);
  });
}
