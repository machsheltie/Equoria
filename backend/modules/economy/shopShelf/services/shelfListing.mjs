/**
 * Putting a crafted piece or an herb on its World shop shelf, and taking it back (Equoria-8o83w.1,
 * Equoria-t4ekc.2; owner rulings Q-DESK-951 B, 953 A, 955 A, 971 A, 996 A to 1000 A).
 *
 * Lock order, for every shelf path: User rows in ascending id order, then the piece row. The
 * shelf row is never locked: the limit is each player's own, so their User row guards it. A
 * first listing may wait for another player's insert of the same shelf row; that player needs
 * nothing this one holds, so the wait always ends. Never take a User row, a system account or a
 * horse after a shelf or a piece.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { usableUnits } from '../../inventory/services/withoutOneItem.mjs';
import { shelfGoodDefinition } from './shelfGoods.mjs';
import {
  craftedInventoryRecord,
  lockInventoryTx,
  newRecordId,
  writeInventoryTx,
} from './shelfInventory.mjs';
import {
  homeShopOf,
  isPieceId,
  isShelfPrice,
  isWorn,
  ShelfRefusedError,
  shelfLimit,
} from './shelfRules.mjs';

/**
 * Take one piece out of the inventory at `index`. Only that record: two old records can share an
 * id. A record that counts more than one keeps the rest under a new id, so the same request sent
 * twice finds nothing the second time.
 */
function withoutOnePiece(inventory, index) {
  const record = inventory[index];
  const units = usableUnits(record);
  const rest =
    units > 1 ? [{ ...record, id: newRecordId(record.itemId), quantity: units - 1 }] : [];
  return [...inventory.slice(0, index), ...rest, ...inventory.slice(index + 1)];
}

/**
 * Put one of the player's pieces on its shelf: tack at the price they name, an herb at its set
 * price, whatever the request says.
 *
 * @param {{ sellerId: string, inventoryItemId: unknown, price: unknown }} listing the last two
 *   straight from the request; checked here.
 * @returns {Promise<{ pieceId: string, goodId: string, price: number }>}
 * @throws {ShelfRefusedError} when the shop turns it down
 */
export async function listPiece({ sellerId, inventoryItemId, price }) {
  if (typeof inventoryItemId !== 'string') {
    throw new ShelfRefusedError('goodGone');
  }
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const inventory = await lockInventoryTx(tx, sellerId);
      // A record that holds nothing is not a piece.
      const asked = record => record?.id === inventoryItemId && usableUnits(record) > 0;
      // Two old records can share an id. Take the one no horse is wearing, if there is one.
      const free = inventory.findIndex(record => asked(record) && !isWorn(record));
      const index = free === -1 ? inventory.findIndex(asked) : free;
      if (index === -1) {
        throw new ShelfRefusedError('goodGone');
      }
      const record = inventory[index];
      const goodId = record.itemId;
      const good = shelfGoodDefinition(goodId);
      if (homeShopOf(good) === null) {
        throw new ShelfRefusedError('notTakenHere');
      }
      const listedPrice = good.setPrice ?? price;
      if (!isShelfPrice(listedPrice)) {
        throw new ShelfRefusedError('priceOutOfRange');
      }
      if (isWorn(record)) {
        throw new ShelfRefusedError('pieceWorn');
      }
      // After the lock, so two listings at once cannot both count 19.
      if ((await tx.shopShelfPiece.count({ where: { sellerId, goodId } })) >= shelfLimit) {
        throw new ShelfRefusedError('shelfFull');
      }

      await tx.shopShelf.createMany({ data: [{ goodId }], skipDuplicates: true });
      await writeInventoryTx(tx, sellerId, withoutOnePiece(inventory, index));
      const piece = await tx.shopShelfPiece.create({
        data: { goodId, sellerId, price: listedPrice, origin: record.origin ?? null },
        select: { id: true },
      });
      return { pieceId: piece.id, goodId, price: listedPrice };
    }),
  );
}

/**
 * Take the player's own unsold piece off the shelf and back into their inventory.
 *
 * @param {{ sellerId: string, pieceId: unknown }} request `pieceId` straight from the request
 * @returns {Promise<{ goodId: string, inventoryItemId: string }>} the new inventory record's id
 * @throws {ShelfRefusedError} `pieceGone` when it is not there, or not theirs
 */
export async function takeBackPiece({ sellerId, pieceId }) {
  if (!isPieceId(pieceId)) {
    throw new ShelfRefusedError('pieceGone');
  }
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const inventory = await lockInventoryTx(tx, sellerId);
      const own = { id: pieceId, sellerId };
      const piece = await tx.shopShelfPiece.findFirst({
        where: own,
        select: { goodId: true, origin: true },
      });
      // The delete is the claim: whoever removes the row has the piece.
      if (!piece || (await tx.shopShelfPiece.deleteMany({ where: own })).count !== 1) {
        throw new ShelfRefusedError('pieceGone');
      }
      const record = craftedInventoryRecord(piece.goodId, piece.origin);
      await writeInventoryTx(tx, sellerId, [...inventory, record]);
      return { goodId: piece.goodId, inventoryItemId: record.id };
    }),
  );
}
