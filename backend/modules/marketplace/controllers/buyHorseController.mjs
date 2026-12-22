/**
 * Marketplace buy controller — purchase of a player-listed horse.
 *
 * Split out of marketplaceController.mjs (file-size cap) with Equoria-b6zb2:
 * the request carries the price the buyer saw, and the purchase refuses when
 * the listing no longer says it. The purchase stays one Prisma transaction.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { createNotification } from '../../../utils/notificationService.mjs';
import {
  InsufficientFundsError,
  TransferPayeeNotFoundError,
  transferUserMoneyOrThrow,
} from '../../economy/index.mjs';
import { __TESTING_ONLY_awaitMarketplaceRaceBarrier as awaitRaceBarrier } from '../services/marketplaceRaceBarrier.mjs';
import { reconcileHorseOnTransfer } from '../services/horseTransferReconciliation.mjs';
import { claimHorseOwnershipTx } from '../../horses/index.mjs';

/**
 * POST /api/v1/marketplace/buy/:horseId
 * Purchase a horse atomically: deduct buyer coins, credit seller, transfer ownership.
 */
export async function buyHorse(req, res) {
  try {
    const buyerId = req.user.id;
    const horseId = parseInt(req.params.horseId, 10);

    if (isNaN(horseId)) {
      return res.status(400).json({ success: false, message: 'Invalid horseId' });
    }

    // Equoria-b6zb2: the buyer pays the price on the button. The game client
    // always sends it. A request with NO price field (a caller older than this
    // change) is still served at the current price; a price that is present
    // but not a whole number >= 0 is refused.
    const shownPrice = req.body?.price;
    if (shownPrice !== undefined && (!Number.isInteger(shownPrice) || shownPrice < 0)) {
      return res.status(400).json({
        success: false,
        message: 'price must be the whole-number price shown on the listing',
      });
    }

    let finalizeAfterCommit = committed => committed; // stud-request notices (q4uem.9)
    const result = await withRetryableTxMapping(
      prisma.$transaction(
        async tx => {
          // ── Authoritative listing read ────────────────────────────
          // Equoria-alei5 made the transfer a conditional claim so two
          // concurrent buyers cannot both be debited; Equoria-6p398.4 (finding
          // 4) made the claim bind THE LISTING, not just "a horse still for
          // sale". Under READ COMMITTED this snapshot can be superseded, so
          // every value taken from it is re-proved by the claim before it is
          // spent.
          const horseSnapshot = await tx.horse.findUnique({
            where: { id: horseId },
            include: { user: { select: { id: true, username: true } } },
          });

          if (!horseSnapshot) {
            throw Object.assign(new Error('Horse not found'), { statusCode: 404 });
          }
          if (!horseSnapshot.forSale) {
            throw Object.assign(new Error('Horse is not for sale'), { statusCode: 400 });
          }
          if (horseSnapshot.userId === buyerId) {
            throw Object.assign(new Error('You already own this horse'), { statusCode: 400 });
          }

          const salePrice = horseSnapshot.salePrice;
          const sellerId = horseSnapshot.userId;
          if (!sellerId || !Number.isInteger(salePrice) || salePrice <= 0) {
            throw Object.assign(new Error('This listing is not purchasable'), { statusCode: 409 });
          }

          // Equoria-b6zb2: the listing as read in this transaction must still
          // say the price the buyer saw. The claim below pins this same price,
          // so what is compared here is exactly what would be charged.
          if (shownPrice !== undefined && salePrice !== shownPrice) {
            throw Object.assign(new Error('The price changed'), {
              statusCode: 409,
              refusalCode: 'priceChanged',
              data: { currentPrice: salePrice },
            });
          }

          // Existence check (404) for the buyer — the conditional debit below
          // is the actual TOCTOU-safe insufficient-funds guard.
          const buyer = await tx.user.findUnique({ where: { id: buyerId } });
          if (!buyer) {
            throw Object.assign(new Error('Buyer not found'), { statusCode: 404 });
          }

          // Delay-only test seam: suspends ONE in-flight purchase between the
          // listing read and the first write. No-op unless armed in tests.
          await awaitRaceBarrier('buyHorse:afterListingRead', { horseId, buyerId });

          // ── Money moves: User rows first, ascending id ──────────────
          // Lock ordering: an UPDATE holds its row write-lock until commit, so
          // User rows are written before the Horse row, and
          // transferUserMoneyOrThrow (Equoria-e7tgc.3, Equoria-t8v8t) locks the
          // two User rows in ascending id order — two mutual purchases can
          // never hold each other's rows. Its debit is conditional
          // (Equoria-zz1ii: `money` never goes negative), it writes both
          // ledger rows on this tx (Equoria-9hja2), and a stale claim below
          // rolls all of it back untouched.
          try {
            await transferUserMoneyOrThrow(tx, {
              fromUserId: buyerId,
              toUserId: sellerId,
              amount: salePrice,
              debitCategory: 'marketplacePurchase',
              creditCategory: 'marketplaceSale',
              debitDescription: `Purchased ${horseSnapshot.name}`,
              creditDescription: `Sold ${horseSnapshot.name}`,
              metadata: { horseId, sellerId, buyerId },
            });
          } catch (error) {
            if (error instanceof InsufficientFundsError) {
              throw Object.assign(new Error('Insufficient funds'), { statusCode: 400 });
            }
            if (error instanceof TransferPayeeNotFoundError) {
              throw Object.assign(new Error('Seller account is unavailable'), { statusCode: 409 });
            }
            throw error;
          }

          // ── Guarded claim on the LISTING (the commit point) ────────
          // Equoria-6p398.4: pin the seller, price and sale state so an intervening
          // listing change rolls back as a 409 instead of re-aiming the purchase.
          const transferCount = await claimHorseOwnershipTx(tx, {
            horseId,
            fromUserId: sellerId,
            toUserId: buyerId,
            guard: { forSale: true, salePrice },
            data: { forSale: false, salePrice: 0 },
          });

          if (transferCount !== 1) {
            throw Object.assign(new Error('This listing changed before your purchase completed'), {
              statusCode: 409,
            });
          }

          // Equoria-6p398.6/.12, q4uem.9: what the seller keeps and what a sale ends — see the service.
          ({ finalizeAfterCommit } = await reconcileHorseOnTransfer(tx, { horseId, sellerId }));

          const saleRecord = await tx.horseSale.create({
            data: {
              horseId,
              sellerId,
              buyerId,
              salePrice,
              horseName: horseSnapshot.name,
            },
          });

          // Re-fetch buyer balance from within the transaction for an accurate post-purchase value
          const postPurchaseBuyer = await tx.user.findUnique({
            where: { id: buyerId },
            select: { money: true },
          });

          return {
            horseName: horseSnapshot.name,
            salePrice,
            sellerId,
            sellerUsername: horseSnapshot.user?.username ?? 'Unknown',
            saleId: saleRecord.id,
            newBalance: postPurchaseBuyer.money,
          };
        },
        { timeout: 30000 },
      ), // 30s — 7+ DB ops can exceed 5s default under full-suite load
      { message: 'The marketplace is busy right now, please retry in a moment.' },
    ).then(finalizeAfterCommit);

    await createNotification(buyerId, 'horsePurchased', {
      horseName: result.horseName,
      salePrice: result.salePrice,
      sellerUsername: result.sellerUsername,
    });
    await createNotification(result.sellerId, 'horseSold', {
      horseName: result.horseName,
      salePrice: result.salePrice,
    });

    return res.json({
      success: true,
      message: `You purchased ${result.horseName} for ${result.salePrice.toLocaleString('en-US')} EQ!`,
      data: result,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        ...(err.refusalCode ? { code: err.refusalCode } : {}),
        ...(err.refusalCode && err.data ? { data: err.data } : {}),
      });
    }
    logger.error('buyHorse error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
