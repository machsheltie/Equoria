/**
 * Buying a piece another player put on a World shop shelf (Equoria-8o83w.2; owner rulings
 * Q-DESK-970 A, 995 A, 997 A).
 *
 * Lock order: see shelfListing.mjs. Both User rows in ascending id order, then the piece row,
 * which is the last thing touched.
 *
 * The price is bound by the piece: a listed piece never changes its price, and one put back at
 * another price is a new piece. So the button's piece id is the price it showed.
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createNotification } from '../../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { InsufficientFundsError } from '../../services/financialLedgerService.mjs';
import {
  TransferPayeeNotFoundError,
  transferUserMoneyOrThrow,
} from '../../services/userMoneyTransfer.mjs';
import { craftedGoodDefinition } from '../../tackShop/services/craftedTackPort.mjs';
import { craftedInventoryRecord, lockInventoryTx, writeInventoryTx } from './shelfInventory.mjs';
import { homeShopNameOf, homeShopOf, isPieceId, ShelfRefusedError } from './shelfRules.mjs';

/** The purchase itself, whole or not at all. Never catch an error of it inside `tx`. */
async function buyPieceTx(tx, { buyerId, pieceId }) {
  const piece = await tx.shopShelfPiece.findUnique({
    where: { id: pieceId },
    select: { goodId: true, sellerId: true, price: true },
  });
  const recipe = craftedGoodDefinition(piece?.goodId);
  // The shelves hide a good no shop sells, so its pieces cannot be bought either.
  if (!piece || homeShopOf(recipe) === null) {
    throw new ShelfRefusedError('pieceGone');
  }
  const { goodId, sellerId, price } = piece;
  if (sellerId === buyerId) {
    throw new ShelfRefusedError('ownPiece');
  }

  // Locks both players. The seller gets the whole price: no fee, no system account.
  await transferUserMoneyOrThrow(tx, {
    fromUserId: buyerId,
    toUserId: sellerId,
    amount: price,
    debitCategory: 'shopShelfPurchase',
    creditCategory: 'shopShelfSale',
    debitDescription: `Purchased ${recipe.resultName}`,
    creditDescription: `Sold ${recipe.resultName}`,
    metadata: { pieceId, goodId },
  });
  const inventory = await lockInventoryTx(tx, buyerId);
  const record = craftedInventoryRecord(goodId, 'playerShop');
  await writeInventoryTx(tx, buyerId, [...inventory, record]);

  // The delete is the claim: whoever removes the row has the piece. For anyone else it is gone,
  // and everything above is undone.
  const claimed = await tx.shopShelfPiece.deleteMany({ where: { id: pieceId, sellerId, price } });
  if (claimed.count !== 1) {
    throw new ShelfRefusedError('pieceGone');
  }
  return { recipe, goodId, sellerId, price, inventoryItemId: record.id };
}

/** What the player is told when the purchase was undone. */
async function refusalFor(error, pieceId) {
  if (error instanceof TransferPayeeNotFoundError) {
    // The seller's account is gone, and its pieces with it.
    return new ShelfRefusedError('pieceGone');
  }
  if (error instanceof InsufficientFundsError) {
    // The second click of a double click is not short of EQ: the first one bought the piece.
    const left = await prisma.shopShelfPiece.count({ where: { id: pieceId } });
    return new ShelfRefusedError(left === 0 ? 'pieceGone' : 'insufficientFunds');
  }
  return error;
}

/**
 * Buy one piece at the price it is listed for.
 *
 * @param {{ buyerId: string, pieceId: unknown }} request `pieceId` straight from the request
 * @returns {Promise<{ goodId: string, inventoryItemId: string }>} the buyer's new inventory
 *   record; never who sold it
 * @throws {ShelfRefusedError} when it cannot be bought; no coin has moved
 */
export async function buyPiece({ buyerId, pieceId }) {
  if (!isPieceId(pieceId)) {
    throw new ShelfRefusedError('pieceGone');
  }
  let sale;
  try {
    sale = await withRetryableTxMapping(
      prisma.$transaction(tx => buyPieceTx(tx, { buyerId, pieceId }), { timeout: 30000 }),
    );
  } catch (error) {
    throw await refusalFor(error, pieceId);
  }
  // After the commit: a notice that fails must not undo a sale. It never says who bought.
  await createNotification(sale.sellerId, 'shopGoodSold', {
    goodName: sale.recipe.resultName,
    shopName: homeShopNameOf(sale.recipe),
    price: sale.price,
  });
  return { goodId: sale.goodId, inventoryItemId: sale.inventoryItemId };
}
