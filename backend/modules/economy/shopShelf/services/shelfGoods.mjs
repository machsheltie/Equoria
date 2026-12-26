/**
 * Every good a World shop shelf knows: what a crafting recipe makes, and the Herbalists' herbs
 * (Equoria-t4ekc.2; owner rulings Q-DESK-957 A, 971 A).
 *
 * The herbs are added here and never in `craftedGoodDefinition`: the tack lookups read that one,
 * and an herb is not tack.
 */

import { herbCatalog, herbCategory } from '../../feedShop/services/herbCatalog.mjs';
import { craftedGoodDefinition } from '../../tackShop/services/craftedTackPort.mjs';

/** The herbs in a recipe's shape. `setPrice` is the only price one is ever listed at. */
const herbGoods = new Map(
  herbCatalog.map(({ itemId, name, line, price, homeShop }) => [
    itemId,
    Object.freeze({
      resultName: name,
      resultCategory: herbCategory,
      description: line,
      homeShop,
      setPrice: price,
    }),
  ]),
);

/**
 * What a good is, or null for everything no player makes: shop tack, event tack, feed, or an
 * item the game no longer knows.
 *
 * @param {unknown} goodId
 * @returns {object|null} a crafting recipe, or an herb in a recipe's shape with its `setPrice`
 */
export function shelfGoodDefinition(goodId) {
  return herbGoods.get(goodId) ?? craftedGoodDefinition(goodId);
}

/**
 * The goods a shop keeps in view before anyone has listed one, in the shelf's order: the herbs.
 *
 * @param {string} shop as a good's `homeShop` names it
 * @returns {string[]}
 */
export function goodsAlwaysInView(shop) {
  return [...herbGoods].flatMap(([goodId, good]) => (good.homeShop === shop ? [goodId] : []));
}
