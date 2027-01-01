/**
 * Marketplace buy controller — purchase of a player-listed horse.
 *
 * Split out of marketplaceController.mjs (file-size cap) with Equoria-b6zb2:
 * the request carries the price the buyer saw, and the purchase refuses when
 * the listing no longer says it. The purchase stays one Prisma transaction.
 *
 * It carries the color the buyer saw too (Equoria-li9s4.5): a seller can take a
 * horse off the market, buy it another shade and list it again at the same price.
 */

import logger from '../../../utils/logger.mjs';
import { createNotification } from '../../../utils/notificationService.mjs';
import {
  InsufficientFundsError,
  TransferPayeeNotFoundError,
  transferUserMoneyOrThrow,
} from '../../economy/index.mjs';
import { __TESTING_ONLY_awaitMarketplaceRaceBarrier as awaitRaceBarrier } from '../services/marketplaceRaceBarrier.mjs';
import { reconcileHorseOnTransfer } from '../services/horseTransferReconciliation.mjs';
import {
  claimHorseOwnershipTx,
  lockAccountsForHorseSaleTx,
  runWithAccountsFirst,
} from '../../horses/index.mjs';

/** The color as the Marketplace search shows it: null when the horse has none. */
const listedColor = ({ phenotype }) => phenotype?.colorName ?? null;

/** The refusal that makes an open page read the listing again (Equoria-li9s4.5). */
const colorChangedError = () =>
  Object.assign(
    new Error('This horse has changed color. Reload the page to see it as it is now.'),
    { statusCode: 409, refusalCode: 'colorChanged' },
  );

/** The refusal when the listing is no longer the one this purchase read. */
const listingChangedError = () =>
  Object.assign(new Error('This listing changed before your purchase completed'), {
    statusCode: 409,
  });

const busyMessage = 'The marketplace is busy right now, please retry in a moment.';

/**
 * Lock parents of the horse being sold, in their place among the horses, lowest id first
 * (Equoria-ki5aa).
 *
 * The sale updates the horse more than once, and from the second time on PostgreSQL checks all
 * its references again, its parents' rows included. Taken only then, a parent can be held by a
 * rider or trainer who is leaving: that holds all their horses FOR UPDATE, lowest id first, and
 * would by then wait for the horse this sale holds. FOR KEY SHARE is the lock that check takes.
 * The leaving keeps FOR UPDATE: a show entry relies on it (holdEntryStaffTx).
 */
async function lockParentsTx(tx, ids) {
  if (ids.length > 0) {
    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ANY(${ids}::int[]) ORDER BY "id" FOR KEY SHARE`;
  }
}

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

    // Equoria-b6zb2: the buyer pays the price on the button. A price that is present
    // but not a whole number >= 0 is a bad request; no price at all is refused below
    // like any other price the listing does not say (Equoria-6ylxn.6).
    const shownPrice = req.body?.price;
    if (shownPrice !== undefined && (!Number.isInteger(shownPrice) || shownPrice < 0)) {
      return res.status(400).json({
        success: false,
        message: 'price must be the whole-number price shown on the listing',
      });
    }

    // Equoria-li9s4.5: null is a horse shown without a color. No field at all is a page
    // opened before this change; see the check below.
    const shownColor = req.body?.color;
    if (shownColor !== undefined && shownColor !== null && typeof shownColor !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'color must be the color shown on the listing',
      });
    }

    /** Whose listing the first start read. */
    let firstSellerId;

    const purchase = async tx => {
      // ── Authoritative listing read ────────────────────────────
      // Equoria-alei5 made the transfer a conditional claim so two
      // concurrent buyers cannot both be debited; Equoria-6p398.4 (finding
      // 4) made the claim bind THE LISTING, not just "a horse still for
      // sale". Under READ COMMITTED this snapshot can be superseded, so
      // every value taken from it is re-proved by the claim before it is
      // spent.
      const horseSnapshot = await tx.horse.findUnique({
        where: { id: horseId },
        include: {
          user: { select: { id: true, username: true } },
          birthShade: { select: { horseId: true } },
        },
      });

      if (!horseSnapshot) {
        throw Object.assign(new Error('Horse not found'), { statusCode: 404 });
      }
      if (!horseSnapshot.forSale) {
        // Equoria-aqxv4.6: the new owner presses again when the answer to the purchase was
        // lost, and must hear that the horse is theirs.
        throw Object.assign(new Error('Horse is not for sale'), {
          statusCode: 400,
          refusalCode: horseSnapshot.userId === buyerId ? 'alreadyYours' : 'notForSale',
        });
      }
      if (horseSnapshot.userId === buyerId) {
        throw Object.assign(new Error('You already own this horse'), {
          statusCode: 400,
          refusalCode: 'alreadyYours',
        });
      }

      const salePrice = horseSnapshot.salePrice;
      const sellerId = horseSnapshot.userId;
      if (!sellerId || !Number.isInteger(salePrice) || salePrice <= 0) {
        throw Object.assign(new Error('This listing is not purchasable'), { statusCode: 409 });
      }

      // Equoria-t0962: a purchase that starts over reads the listing again. Another player may
      // have bought the horse since and offered it alike; that is not the listing the buyer chose.
      firstSellerId ??= sellerId;
      if (sellerId !== firstSellerId) {
        throw listingChangedError();
      }

      // Equoria-b6zb2: the listing as read in this transaction must still
      // say the price the buyer saw. The claim below pins this same price,
      // so what is compared here is exactly what would be charged.
      if (salePrice !== shownPrice) {
        throw Object.assign(new Error('The price changed'), {
          statusCode: 409,
          refusalCode: 'priceChanged',
          data: { currentPrice: salePrice },
        });
      }

      // Equoria-li9s4.5: nor may the horse look different. A request that does not say
      // what it saw is refused when the horse has ever got another shade (its birth
      // shade is kept from the first time on); any other horse looks as it always did.
      const color = listedColor(horseSnapshot);
      const looksAsShown =
        shownColor === undefined ? !horseSnapshot.birthShade : shownColor === color;
      if (!looksAsShown) {
        throw colorChangedError();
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

      // ── Accounts first, all in one ascending-id pass ────────────
      // Equoria-t0962: the sale ends the horse's pending stud requests and tells the other
      // player, which needs that account. Taken after the horse, it deadlocks with the undo of
      // a time-back, which holds the Owner's account while it waits for the horse. Equoria-dtzxr:
      // so does the breeder's account, which the sale's second update of the horse needs.
      const lockedOwnerIds = await lockAccountsForHorseSaleTx(tx, {
        horseId,
        userIds: [buyerId, sellerId],
      });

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
          throw Object.assign(new Error('Insufficient funds'), {
            statusCode: 400,
            refusalCode: 'insufficientFunds',
          });
        }
        if (error instanceof TransferPayeeNotFoundError) {
          throw Object.assign(new Error('Seller account is unavailable'), { statusCode: 409 });
        }
        throw error;
      }

      // Equoria-ki5aa: the parents with a lower id, then the horse (the claim), then any other.
      const parentIds = [horseSnapshot.sireId, horseSnapshot.damId].filter(Number.isInteger);
      await lockParentsTx(
        tx,
        parentIds.filter(id => id < horseId),
      );

      // ── Guarded claim on the LISTING (the commit point) ────────
      // Equoria-6p398.4: pin the seller, price and sale state so an intervening
      // listing change rolls back as a 409 instead of re-aiming the purchase.
      // Equoria-li9s4.5: and the color. A horse without one can be bought no shade.
      const transferCount = await claimHorseOwnershipTx(tx, {
        horseId,
        fromUserId: sellerId,
        toUserId: buyerId,
        guard: {
          forSale: true,
          salePrice,
          ...(color !== null && { phenotype: { path: ['colorName'], equals: color } }),
        },
        data: { forSale: false, salePrice: 0 },
      });

      if (transferCount !== 1) {
        // Say it was the color only when that is all that differs from the listing read above.
        const now = await tx.horse.findUnique({
          where: { id: horseId },
          select: { userId: true, forSale: true, salePrice: true, phenotype: true },
        });
        const sameListing = now?.forSale && now.userId === sellerId && now.salePrice === salePrice;
        if (sameListing && listedColor(now) !== color) {
          throw colorChangedError();
        }
        throw listingChangedError();
      }
      await lockParentsTx(
        tx,
        parentIds.filter(id => id > horseId),
      );

      // Equoria-li9s4.5: a request that does not say what it saw must still find no birth
      // shade. Read after the claim, not inside it: the claim now holds the horse, so no shade
      // can be bought until this ends, and a claim that waited for the horse would have looked
      // for the birth shade as it was before the wait.
      if (shownColor === undefined) {
        const birthShade = await tx.horseBirthShade.findUnique({ where: { horseId } });
        if (birthShade) {
          throw colorChangedError();
        }
      }

      // Equoria-6p398.6/.12, q4uem.9: what the seller keeps and what a sale ends — see the service.
      const { finalizeAfterCommit } = await reconcileHorseOnTransfer(tx, {
        horseId,
        sellerId,
        lockedOwnerIds,
      });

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

      const sold = {
        horseName: horseSnapshot.name,
        salePrice,
        sellerId,
        sellerUsername: horseSnapshot.user?.username ?? 'Unknown',
        saleId: saleRecord.id,
        newBalance: postPurchaseBuyer.money,
      };
      return { sold, finalizeAfterCommit };
    };
    const { sold: result, finalizeAfterCommit } = await runWithAccountsFirst(purchase, {
      message: busyMessage,
      txOptions: { timeout: 30000 }, // 30s: 7+ DB ops can exceed the 5s default under load
    });
    finalizeAfterCommit(); // stud-request notices, of the start that committed (q4uem.9)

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
