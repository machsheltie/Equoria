/**
 * Bridleway Clothiers: what the shop shows, and buying a piece (Equoria-e31ko.4; owner
 * ruling Q-DESK-467; avatar design draft X-04, D-08, X-02, §11 item 21).
 *
 *   GET  /api/v1/bridleway-clothiers/storefront → the pieces on sale, their colors, the price
 *   POST /api/v1/bridleway-clothiers/purchase   → { item, color }: buy one piece in one color;
 *        the Idempotency-Key header names the purchase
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
 * piece, or by another player, is another purchase.
 */

import { createHash } from 'node:crypto';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import {
  debitMoneyOrThrow,
  recordTransactionTx,
  systemAccountBurn,
  InsufficientFundsError,
} from '../../services/financialLedgerService.mjs';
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

/**
 * What the ledger remembers of a purchase. It keeps catalog ids out of the ledger (X-02b); it
 * is no secret, since the page's keys are fixed texts. Only the player's own rows are searched.
 */
const purchaseMarkOf = (requestKey, item, color) =>
  createHash('sha256').update(`${requestKey}:${item}:${color}`).digest('hex');

/**
 * Buy one piece in one color. Refusals that need no database (not sold here, not on
 * sale yet) come back as `{ ok: false, status, message }`; too few coins throws
 * `InsufficientFundsError` from the debit and nothing is written.
 *
 * Without a `requestKey` every call is a purchase of its own. Players cannot reach that:
 * the handler below refuses a request with no key.
 *
 * @param {{userId: string, item: string, color: string, requestKey?: string}} purchase
 * @param {{storefront?: object}} [options] tests pass a storefront fixture; nothing in production does
 */
export async function buyClothiersPiece(
  { userId, item, color, requestKey },
  { storefront = clothiersStorefront } = {},
) {
  const refusal = storefrontRefusal(storefront, item, color);
  if (refusal) {
    return { ok: false, ...refusal };
  }
  // The storefront's own ids, not the request's strings.
  const entry = storefront.pieces.find(candidate => candidate.item === item);
  const soldItem = entry.item;
  const soldColor = entry.colors.find(candidate => candidate === color);
  const purchaseMark = requestKey ? purchaseMarkOf(requestKey, soldItem, soldColor) : null;
  let cost = storefront.price;
  let remainingMoney = null;
  await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      if (purchaseMark) {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
        const earlier = await tx.userTransaction.findFirst({
          where: {
            userId,
            type: 'debit',
            category: 'clothiersPurchase',
            metadata: { path: ['purchaseMark'], equals: purchaseMark },
          },
          select: { amount: true },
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
  return { ok: true, item: soldItem, color: soldColor, cost, remainingMoney };
}

/**
 * POST /purchase, body { item, color }, header Idempotency-Key. Only tests pass a storefront
 * (nothing is on sale yet); its default keeps this a three-argument Express handler.
 */
export async function purchaseClothiersPiece(
  req,
  res,
  next,
  { storefront = clothiersStorefront } = {},
) {
  const { item, color } = req.body;
  const requestKey = req.get('Idempotency-Key');
  const refusal = storefrontRefusal(storefront, item, color) ?? requestKeyRefusal(requestKey);
  if (refusal) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  let outcome;
  try {
    outcome = await buyClothiersPiece(
      { userId: req.user.id, item, color, requestKey },
      { storefront },
    );
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      return res.status(400).json({
        success: false,
        message: `Not enough EQ. Each piece costs ${storefront.price.toLocaleString('en-US')} EQ.`,
      });
    }
    return next(error);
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
