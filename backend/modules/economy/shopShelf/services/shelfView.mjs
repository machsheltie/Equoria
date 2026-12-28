/**
 * What one player sees of a World shop's shelves (Equoria-8o83w.1, Equoria-t4ekc.2).
 *
 * Nothing here says who is selling. The seller is anonymous, so a block between two players
 * changes nothing, and a frozen or banned player's pieces stay on sale (Q-DESK-997 A).
 */

import prisma, { Prisma } from '../../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { tackCategoryLabel } from '../../tackShop/services/tackBonusLabels.mjs';
import { usableUnits } from '../../inventory/services/withoutOneItem.mjs';
import { tackEffectFields } from '../../tackShop/services/tackInventory.mjs';
import { goodsAlwaysInView, shelfGoodDefinition } from './shelfGoods.mjs';
import { inventoryOf } from './shelfInventory.mjs';
import { homeShopOf, isWorn, shelfLimit } from './shelfRules.mjs';

/** The authored words for a good, always from its definition, and its set price if it has one. */
const goodWords = (goodId, recipe) => ({
  goodId,
  name: recipe.resultName,
  category: recipe.resultCategory,
  categoryLabel: tackCategoryLabel(recipe.resultCategory),
  ...tackEffectFields(recipe),
  ...('setPrice' in recipe ? { setPrice: recipe.setPrice } : {}),
});

const asOffer = piece => ({ pieceId: piece.id, price: piece.price });
const cheapestFirst = [{ price: 'asc' }, { listedAt: 'asc' }, { id: 'asc' }];
const offerFields = { id: true, price: true };

/**
 * @param {{ shop: string, viewerId: string }} request `shop` as a recipe's `homeShop` names it
 * @returns {Promise<{ shelves: object[], sellable: object[] }>} a good is in `shelves` once
 *   anyone has listed it, an herb always, and stays there with `forSale: null` when it is sold out
 *   (Q-DESK-957 A).
 *   `forSale` is the cheapest piece that is not the viewer's, the one listed first at equal
 *   prices (Q-DESK-995 A). `sellable` is what the viewer owns that this shop takes;
 *   a record that holds nothing is left out.
 */
export async function readShopShelves({ shop, viewerId }) {
  // One snapshot, so a piece on its way to the shelf is never in both lists or in neither.
  const { shelves, settings } = await withRetryableTxMapping(
    prisma.$transaction(
      async tx => {
        const stored = await tx.shopShelf.findMany({
          orderBy: [{ createdAt: 'asc' }, { goodId: 'asc' }],
          select: {
            goodId: true,
            _count: { select: { pieces: true } },
            pieces: {
              where: { sellerId: viewerId },
              orderBy: cheapestFirst,
              select: offerFields,
            },
          },
        });
        const always = goodsAlwaysInView(shop);
        const inView = [
          ...always.map(
            goodId =>
              stored.find(row => row.goodId === goodId) ?? {
                goodId,
                _count: { pieces: 0 },
                pieces: [],
              },
          ),
          ...stored.filter(row => !always.includes(row.goodId)),
        ];
        const rows = [];
        for (const { goodId, _count, pieces } of inView) {
          const recipe = shelfGoodDefinition(goodId);
          if (homeShopOf(recipe) !== shop) {
            continue;
          }
          const forSale = await tx.shopShelfPiece.findFirst({
            where: { goodId, sellerId: { not: viewerId } },
            orderBy: cheapestFirst,
            select: offerFields,
          });
          rows.push({
            ...goodWords(goodId, recipe),
            description: recipe.description,
            count: _count.pieces,
            forSale: forSale && asOffer(forSale),
            yours: pieces.map(asOffer),
            limitReached: pieces.length >= shelfLimit,
          });
        }
        const viewer = await tx.user.findUnique({
          where: { id: viewerId },
          select: { settings: true },
        });
        return { shelves: rows, settings: viewer?.settings };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    ),
  );

  const sellable = inventoryOf(settings).flatMap(record => {
    const recipe = shelfGoodDefinition(record?.itemId);
    return homeShopOf(recipe) === shop && usableUnits(record) > 0
      ? [
          {
            inventoryItemId: record.id,
            ...goodWords(record.itemId, recipe),
            worn: isWorn(record),
          },
        ]
      : [];
  });
  return { shelves, sellable };
}
