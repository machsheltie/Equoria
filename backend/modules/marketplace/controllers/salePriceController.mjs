/**
 * The seller changes the sale price of a horse that is for sale (Equoria-aqxv4.2, Q-DESK-1251 A).
 *
 * The horse stays listed throughout. The change is made to the listing the seller was shown:
 * the horse's row is locked, and it must still be theirs, for sale, at the price they saw. A
 * purchase, a take-off-sale or another price change at the same moment waits for this lock or
 * is waited for, and each of them checks the listing again when it gets the row.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import { isSalePriceInRange, salePriceRangeMessage } from '../services/salePriceRange.mjs';

/** A 409 that names its reason in `code`, and the price now when that is the reason. */
const refusal = (message, code, data) =>
  Object.assign(new Error(message), { statusCode: 409, body: { code, ...(data && { data }) } });

/**
 * PATCH /api/v1/marketplace/list/:horseId
 * Body: { price, expectedPrice }, the new price and the price the seller was shown.
 */
export async function changeSalePrice(req, res) {
  try {
    const { price, expectedPrice } = req.body ?? {};
    if (!Number.isInteger(price) || !Number.isInteger(expectedPrice)) {
      return res.status(400).json({
        success: false,
        message: 'price and expectedPrice must be whole numbers',
      });
    }
    if (!isSalePriceInRange(price)) {
      return res.status(400).json({ success: false, message: salePriceRangeMessage });
    }

    // requireOwnership read the horse before the lock: use its id and name, decide on the locked row.
    const { id: horseId, name } = req.horse;
    await runRetryableTransaction(
      prisma,
      async tx => {
        const [horse] = await tx.$queryRaw`
          SELECT "userId", "forSale", "salePrice"
          FROM "horses" WHERE "id" = ${horseId}
          FOR NO KEY UPDATE`;
        if (horse?.userId !== req.user.id || !horse.forSale) {
          throw refusal(
            'This horse is no longer one of your sale listings. It was sold or taken off sale.',
            'listingGone',
          );
        }
        if (horse.salePrice !== expectedPrice) {
          throw refusal('The price changed', 'priceChanged', { currentPrice: horse.salePrice });
        }
        await tx.horse.update({
          where: { id: horseId, userId: req.user.id, forSale: true, salePrice: expectedPrice },
          data: { salePrice: price },
          select: { id: true },
        });
      },
      { message: 'The marketplace is busy right now, please retry in a moment.' },
    );

    return res.json({
      success: true,
      message: `${name} is now listed for ${price.toLocaleString('en-US')} EQ`,
      data: { horseId, salePrice: price },
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message, ...err.body });
    }
    logger.error('changeSalePrice error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
