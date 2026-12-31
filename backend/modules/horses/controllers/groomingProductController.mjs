/**
 * Use a grooming product on a horse (Equoria-ool9i, owner ruling Q-DESK-975 A).
 *
 * POST /api/v1/horses/:id/use-grooming-product  Body: { inventoryItemId }
 *
 * One unit leaves the inventory and the use is written to `Horse.tack.groomingProducts` in ONE
 * transaction, or nothing changes. Lock order: the player's User row (the inventory
 * compare-and-swap), then the Horse row, as Glitter Spray, equipping, feeding and a sale take
 * them; a World shop shelf takes the User row and no horse. It lives in Horses because
 * Whitener needs the horse's markings and coat, and Economy cannot import Horses.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  activeGroomingProducts,
  groomingProductByItemId,
  groomingProductRefusal,
  groomingProductUsedWords,
  usableUnits,
  withGroomingProduct,
  withoutOneItem,
} from '../../economy/index.mjs';
import { showsWhite } from '../services/storedMarkings.mjs';

const horseGone = 'That horse is no longer yours. Please reload your stable.';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function applyGroomingProduct(req, res) {
  try {
    const userId = req.user.id;
    const horseId = req.horse.id;
    const { inventoryItemId } = req.body;

    const used = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { settings: true },
        });
        const inventory = Array.isArray(user?.settings?.inventory) ? user.settings.inventory : [];
        const index = inventory.findIndex(
          record =>
            record?.id === inventoryItemId &&
            groomingProductByItemId(record.itemId) !== null &&
            usableUnits(record) > 0,
        );
        if (index === -1) {
          throw httpError(404, 'That grooming product is not in your inventory.');
        }
        const product = groomingProductByItemId(inventory[index].itemId);

        // USER row first. The compare-and-swap decides which of two uses at once takes the
        // unit; the loser stops here, before any horse write.
        const swapped = await updateUserSettingsPaths(tx, userId, {
          set: { inventory: withoutOneItem(inventory, index) },
          expect: { inventory: { equals: inventory, whenMissing: [] } },
        });
        if (swapped !== 1) {
          throw httpError(
            409,
            'Your inventory changed while this request was in flight. Please retry.',
          );
        }

        // HORSE row second, held before it is read: a sale or another use that held a lock first
        // is seen here, and the tack written below is never an old one. The time is read after
        // the wait, so a use that waited past midnight starts on the new day (Equoria-a7fvr).
        // A refusal rolls the inventory back.
        await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
        const now = new Date();
        const horse = await tx.horse.findFirst({
          where: { id: horseId, userId },
          select: { name: true, tack: true, phenotype: true, colorGenotype: true },
        });
        if (!horse) {
          throw httpError(409, horseGone);
        }
        const refusal = groomingProductRefusal(
          product,
          {
            name: horse.name,
            tack: horse.tack,
            hasWhiteMarkings: showsWhite(horse),
          },
          now,
        );
        if (refusal) {
          throw httpError(400, refusal);
        }
        const tack = withGroomingProduct(horse.tack, product, now);
        const { count } = await tx.horse.updateMany({
          where: { id: horseId, userId },
          data: { tack },
        });
        if (count !== 1) {
          throw httpError(409, horseGone);
        }
        return {
          message: groomingProductUsedWords(product, horse.name, now),
          groomingProduct: activeGroomingProducts(tack, now).find(
            active => active.itemId === product.itemId,
          ),
        };
      }),
      { message: 'Your inventory is busy right now, please retry in a moment.' },
    );

    logger.info(
      `[groomingProductController] User ${userId} used ${used.groomingProduct.itemId} on horse ${horseId}`,
    );
    return res.status(200).json({
      success: true,
      message: used.message,
      data: { horseId, groomingProduct: used.groomingProduct },
    });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[groomingProductController] applyGroomingProduct error: ${error.message}`);
    return res
      .status(500)
      .json({ success: false, message: 'Failed to use the grooming product', data: null });
  }
}
