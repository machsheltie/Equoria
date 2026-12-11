/**
 * The one inventory grant for items a player is given rather than buys
 * (Equoria-m1wpx; design R-13). The weekly reward claim calls it; the show-prize writer
 * and the Premium Shop are meant to call it too.
 *
 * It runs inside the caller's transaction. It takes the User row lock (the same lock
 * the shop debit takes first, so every settings writer serialises), reads the inventory
 * AFTER that lock, appends one record, and writes only the `inventory` settings path, so
 * a concurrent purchase, craft or equip is never lost to a stale snapshot.
 *
 * It grants tack only: an id that is not a tack catalogue id (an attire id, a feed id, a
 * typo) is refused. The record carries its provenance in `origin` and `originRef`, so a
 * later correction can find every item a given claim or award granted.
 */
import { randomUUID } from 'node:crypto';
import { updateUserSettingsPaths } from '../../../../utils/userSettingsPaths.mjs';
import { allTackItems, tackEffectFields } from '../../tackShop/services/tackInventory.mjs';

/** Fixed message, no ids: the caller names the failing grant in its own log. */
export class InventoryGrantRefusedError extends Error {
  constructor(message = 'The inventory grant was refused') {
    super(message);
    this.name = 'InventoryGrantRefusedError';
  }
}

function inventoryOf(settings) {
  const inventory =
    settings !== null && typeof settings === 'object' && !Array.isArray(settings)
      ? settings.inventory
      : undefined;
  return Array.isArray(inventory) ? inventory : [];
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx the caller's transaction.
 * @param {object} grant
 * @param {string} grant.userId the receiving owner.
 * @param {string} grant.itemId a tack catalogue id.
 * @param {string} grant.origin provenance source, e.g. 'weeklyReward'.
 * @param {string} grant.originRef the caller's own pre-generated claim or award id.
 * @param {string} [grant.recordId] the inventory record id; unique per record. Defaults to
 *   a random one. A caller that retries passes a stable one derived from its own id.
 * @returns {Promise<{ record: object }>} the appended record.
 */
export async function grantInventoryItemTx(tx, { userId, itemId, origin, originRef, recordId }) {
  if (typeof userId !== 'string' || userId === '') {
    throw new InventoryGrantRefusedError();
  }
  if (
    typeof origin !== 'string' ||
    origin === '' ||
    typeof originRef !== 'string' ||
    originRef === ''
  ) {
    throw new InventoryGrantRefusedError();
  }
  const item = allTackItems().find(candidate => candidate.id === itemId);
  if (!item) {
    throw new InventoryGrantRefusedError();
  }

  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  const locked = await tx.user.findUnique({ where: { id: userId }, select: { settings: true } });
  if (!locked) {
    throw new InventoryGrantRefusedError();
  }
  const inventory = inventoryOf(locked.settings).map(entry => ({ ...entry }));
  const id = recordId ?? `grant-${randomUUID()}-${item.id}`;
  if (inventory.some(entry => entry?.id === id)) {
    throw new InventoryGrantRefusedError();
  }

  const record = {
    id,
    itemId: item.id,
    category: item.category,
    name: item.name,
    ...tackEffectFields(item),
    quantity: 1,
    origin,
    originRef,
    equippedToHorseId: null,
    equippedToHorseName: null,
  };
  inventory.push(record);
  await updateUserSettingsPaths(tx, userId, { set: { inventory } });
  return { record };
}
