/**
 * The player's inventory as the World shop shelves read and write it (Equoria-8o83w.1).
 */

import { randomUUID } from 'node:crypto';
import { updateUserSettingsPaths } from '../../../../utils/userSettingsPaths.mjs';
import { tackEffectFields } from '../../tackShop/services/tackInventory.mjs';
import { shelfGoodDefinition } from './shelfGoods.mjs';

/** The inventory in a stored settings document; [] when there is none. */
export function inventoryOf(settings) {
  return Array.isArray(settings?.inventory) ? settings.inventory : [];
}

/** A new inventory record id. One is never used twice, so an old request cannot name it. */
export const newRecordId = goodId => `shelf-${randomUUID()}-${goodId}`;

/**
 * Lock the player's User row, then read their inventory. Everything else that changes an
 * inventory writes that row, so what is read here holds until the transaction ends.
 */
export async function lockInventoryTx(tx, userId) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  const player = await tx.user.findUnique({ where: { id: userId }, select: { settings: true } });
  return inventoryOf(player?.settings);
}

/** Write the inventory and no other setting. The caller holds the lock of `lockInventoryTx`. */
export async function writeInventoryTx(tx, userId, inventory) {
  const written = await updateUserSettingsPaths(tx, userId, { set: { inventory } });
  if (written !== 1) {
    throw new Error('The inventory was not written');
  }
}

/**
 * The inventory record of a good players make, on no horse. What it is comes from its definition;
 * only `origin` is the piece's own. An herb gets no tack fields, as when it was made.
 *
 * @param {string} goodId
 * @param {string|null} origin where the piece came from, or null when that was never recorded
 */
export function craftedInventoryRecord(goodId, origin) {
  const recipe = shelfGoodDefinition(goodId);
  if (!recipe) {
    throw new Error(`No recipe makes the good ${goodId}`);
  }
  return {
    id: newRecordId(goodId),
    itemId: goodId,
    category: recipe.resultCategory,
    name: recipe.resultName,
    ...tackEffectFields(recipe),
    ...('isCosmetic' in recipe ? { isCosmetic: recipe.isCosmetic } : {}),
    quantity: 1,
    ...(origin === null ? {} : { origin }),
    equippedToHorseId: null,
    equippedToHorseName: null,
  };
}
