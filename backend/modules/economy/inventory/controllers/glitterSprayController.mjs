/**
 * Glitter Spray controller (economy / inventory, Equoria-7344q).
 *
 * POST /api/inventory/apply-glitter-spray  Body: { inventoryItemId, horseId }
 *
 * Owner ruling Q-DESK-486: Glitter Spray is used once on one horse, lasts a week, and
 * leaves the inventory at once. The spray and the horse's week are written in ONE
 * transaction, User row first (inventory compare-and-swap), then the Horse row, the same
 * lock order as the equip path. The week itself (Eastern game days, one spray at a time,
 * the four Parade places) is paradeDecorationPlaces.withGlitterSpray. This does not touch
 * the decorations comingSoon gate or any scoring.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { updateUserSettingsPaths } from '../../../../utils/userSettingsPaths.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import {
  glitterSprayItemId,
  glitterSprayRefusal,
  withGlitterSpray,
} from '../../tackShop/services/paradeDecorationPlaces.mjs';

const inventoryConflict = 'Your inventory changed while this request was in flight. Please retry.';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** The inventory after one Glitter Spray record is used: gone, or one fewer. */
function withoutOneSpray(inventory, index) {
  const record = inventory[index];
  const quantity = Number.isInteger(record.quantity) ? record.quantity : 1;
  if (quantity > 1) {
    return inventory.map((r, i) => (i === index ? { ...r, quantity: quantity - 1 } : r));
  }
  return inventory.filter((_, i) => i !== index);
}

export async function applyGlitterSpray(req, res) {
  try {
    const userId = req.user.id;
    const { inventoryItemId, horseId } = req.body;

    const outcome = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { settings: true, horses: { select: { id: true, name: true } } },
        });
        if (!user) {
          throw httpError(404, 'User not found');
        }
        const inventory = Array.isArray(user.settings?.inventory) ? user.settings.inventory : [];
        const index = inventory.findIndex(
          record => record.id === inventoryItemId && record.itemId === glitterSprayItemId,
        );
        if (index === -1) {
          throw httpError(404, 'Glitter Spray not found in your inventory');
        }
        const horse = user.horses.find(h => h.id === horseId);
        if (!horse) {
          throw httpError(404, 'Horse not found or not owned');
        }

        // USER row first: the compare-and-swap is the linearisation point, so a spray
        // used twice at once is consumed once; the loser rejects before any horse write.
        const next = withoutOneSpray(inventory, index);
        const swapped = await updateUserSettingsPaths(tx, userId, {
          set: { inventory: next },
          expect: { inventory: { equals: inventory, whenMissing: [] } },
        });
        if (swapped !== 1) {
          throw httpError(409, inventoryConflict);
        }

        // HORSE row second, tack re-read under the User row lock.
        const row = await tx.horse.findFirst({
          where: { id: horseId, userId },
          select: { tack: true },
        });
        if (!row) {
          throw httpError(409, 'That horse is no longer yours. Please reload your stable.');
        }
        const now = new Date();
        const refusal = glitterSprayRefusal(row.tack, now);
        if (refusal) {
          throw httpError(400, refusal);
        }
        const { count } = await tx.horse.updateMany({
          where: { id: horseId, userId },
          data: { tack: withGlitterSpray(row.tack, now) },
        });
        if (count !== 1) {
          throw httpError(409, 'That horse is no longer yours. Please reload your stable.');
        }
        return { horse };
      }),
      { message: 'Inventory is busy right now, please retry in a moment.' },
    );

    logger.info(`[glitterSprayController] User ${userId} sprayed horse ${horseId}`);
    res.status(200).json({
      success: true,
      message: `${outcome.horse.name} is glittering for a week.`,
      data: { horseId },
    });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[glitterSprayController] applyGlitterSpray error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to use Glitter Spray', data: null });
  }
}
