/**
 * Bridleway Clothiers: what the shop shows, and buying a piece (Equoria-e31ko.4; owner
 * ruling Q-DESK-467; avatar design draft X-04, D-08, X-02, §11 item 21).
 *
 *   GET  /api/v1/bridleway-clothiers/storefront → the pieces on sale, their colors, the price
 *   POST /api/v1/bridleway-clothiers/purchase   → { item, color, price }: buy one piece in one
 *        color; the Idempotency-Key header names the purchase
 *
 * Just a shop (owner rulings 2026-10-26): one click, the fee on the button, no receipt.
 * The bought piece goes to the player's wardrobe as an attire entry with origin "shop";
 * dressing in it happens in the dressing room. Every piece costs 500 coins
 * (Q-DESK-467) and fits both riders (Q-DESK-610).
 *
 * This is a reviewed write-seam file (R6's list in scripts/lib/avatarFirewallSeam.mjs).
 * The seam is the users barrel's `grantAttireEntryTx`, reached through the port the app
 * layer fills (../services/clothiersGrantPort.mjs; economy may not import users, R1).
 * The coins and the wardrobe entry are written in ONE transaction: the User row lock, the
 * debit, the ledger row, then the grant seam as the last statement, so a refused grant
 * rolls the coins back with it. The ids handed to the seam are the storefront's own
 * constants, never values taken from the request. The shop never reads the player's
 * wardrobe or look (X-02b): a second copy of a piece she already owns is a new entry (D-09,
 * entry ids survive duplicates); the page marks what she owns from her own GET /avatar.
 *
 * The same purchase is never charged twice (Equoria-e31ko.18). The player's ledger row
 * keeps a mark of the purchase key with the piece and color. A repeat waits for the User
 * row lock, finds the mark and is answered as bought; nothing is written. The mark lives
 * only in that row, so clearing old ledger rows would forget it. A key reused for another
 * piece, or by another player, is another purchase. The mark also keeps catalog ids out of
 * the ledger (X-02b); it is no secret, since the page's keys are fixed texts.
 *
 * A purchase charges only the price its button showed (Equoria-dhwh1): a missing or different
 * price is refused inside the transaction, before the debit. A repeat of a paid purchase is
 * answered as bought before that check, so the price is no part of the mark. The refusal is
 * written out in the handler: the seam rules allow no helper call in its catch. "Not on sale"
 * waits for the same look: a piece can leave sale between a purchase and its repeat
 * (Equoria-lfmj1).
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import {
  debitMoneyOrThrow,
  recordTransactionTx,
  systemAccountBurn,
  InsufficientFundsError,
} from '../../services/financialLedgerService.mjs';
import { assertShownPrice, PriceChangedError } from '../../services/shownPrice.mjs';
import { findEarlierPurchase, purchaseMarkOf } from '../../services/purchaseRepeat.mjs';
import { grantAttireEntryTx } from '../services/clothiersGrantPort.mjs';
import {
  clothiersStorefront,
  requestKeyRefusal,
  storefrontRefusal,
  storefrontView,
} from '../services/clothiersStorefront.mjs';

/** GET /storefront */
export function getStorefront(_req, res) {
  res.status(200).json({ success: true, message: 'Bridleway Clothiers', data: storefrontView() });
}

/** The shop knows the piece and color but does not sell it now (409); 404 is no piece of its own. */
const mayHaveBeenSold = refusal => refusal.status === 409;

/**
 * Buy one piece in one color. Not sold here and not on sale yet come back as
 * `{ ok: false, status, message }`. With a key, "not on sale yet" waits until the ledger
 * shows no earlier purchase: the piece may have left sale since. Too few coins throws
 * `InsufficientFundsError` from the debit, a `price` that is not the price now throws
 * `PriceChangedError`, and nothing is written.
 *
 * Without a `requestKey` every call is a purchase of its own. Players cannot reach that:
 * the handler below refuses a request with no key.
 *
 * @param {{userId: string, item: string, color: string, price: number, requestKey?: string}} purchase
 * @param {{storefront?: object}} [options] tests pass a storefront fixture; nothing in production does
 */
export async function buyClothiersPiece(
  { userId, item, color, price, requestKey },
  { storefront = clothiersStorefront } = {},
) {
  const refusal = storefrontRefusal(storefront, item, color);
  if (refusal && !(requestKey && mayHaveBeenSold(refusal))) {
    return { ok: false, ...refusal };
  }
  // The storefront's own ids, not the request's strings.
  const entry = storefront.pieces.find(candidate => candidate.item === item);
  const soldItem = entry.item;
  const soldColor = entry.colors.find(candidate => candidate === color);
  const purchaseMark = requestKey ? purchaseMarkOf(requestKey, soldItem, soldColor) : null;
  let cost = storefront.price;
  let remainingMoney = null;
  let isRefused = false;
  await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      if (purchaseMark) {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
        const earlier = await findEarlierPurchase(tx, {
          userId,
          category: 'clothiersPurchase',
          purchaseMark,
        });
        if (earlier) {
          const player = await tx.user.findUnique({
            where: { id: userId },
            select: { money: true },
          });
          cost = earlier.amount;
          remainingMoney = player.money;
          return;
        }
      }
      if (refusal) {
        isRefused = true;
        return;
      }
      assertShownPrice(price, cost);
      remainingMoney = await debitMoneyOrThrow(tx, {
        userId,
        amount: cost,
        systemAccount: systemAccountBurn,
        category: 'clothiersPurchaseBurn',
        description: 'Bridleway Clothiers',
      });
      await recordTransactionTx(tx, {
        userId,
        type: 'debit',
        amount: cost,
        category: 'clothiersPurchase',
        description: 'Bridleway Clothiers',
        metadata: purchaseMark ? { purchaseMark } : {},
      });
      await grantAttireEntryTx(tx, {
        userId,
        itemId: soldItem,
        color: soldColor,
        origin: 'shop',
        originRef: null,
      });
    }),
    { message: 'Bridleway Clothiers is busy right now, please try again in a moment.' },
  );
  if (isRefused) {
    return { ok: false, ...refusal };
  }
  return { ok: true, item: soldItem, color: soldColor, cost, remainingMoney };
}

/**
 * POST /purchase, body { item, color, price }, header Idempotency-Key. Only tests pass a storefront
 * (nothing is on sale yet); its default keeps this a three-argument Express handler.
 */
export async function purchaseClothiersPiece(
  req,
  res,
  next,
  { storefront = clothiersStorefront } = {},
) {
  const { item, color, price } = req.body;
  const requestKey = req.get('Idempotency-Key');
  const keyRefusal = requestKeyRefusal(requestKey);
  const saleRefusal = storefrontRefusal(storefront, item, color);
  const refusal = saleRefusal ?? keyRefusal;
  // With a good key, "not on sale yet" waits for the look at earlier purchases.
  if (refusal && (keyRefusal || !mayHaveBeenSold(refusal))) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  let outcome;
  try {
    outcome = await buyClothiersPiece(
      { userId: req.user.id, item, color, price, requestKey },
      { storefront },
    );
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      return res.status(400).json({
        success: false,
        message: `Not enough EQ. Each piece costs ${storefront.price.toLocaleString('en-US')} EQ.`,
      });
    }
    if (error instanceof PriceChangedError) {
      return res.status(409).json({
        success: false,
        message: error.message,
        data: { code: 'priceChanged', currentPrice: error.currentPrice },
      });
    }
    return next(error);
  }
  if (!outcome.ok) {
    return res.status(outcome.status).json({ success: false, message: outcome.message });
  }
  return res.status(200).json({
    success: true,
    message: 'Bought',
    data: {
      item: outcome.item,
      color: outcome.color,
      cost: outcome.cost,
      remainingMoney: outcome.remainingMoney,
    },
  });
}
