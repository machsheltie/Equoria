/**
 * The five herbs and supplements a Herbalist makes (Equoria-t4ekc.1; owner rulings Q-DESK-959 to
 * 962). Willow Bark is ruled out. What each one takes is in crafting's herbRecipes.mjs.
 */

/** The inventory category of every herb. It is never horse tack. */
export const herbCategory = 'herb';

export const herbCatalog = Object.freeze(
  [
    { itemId: 'sweetCloverBundle', name: 'Sweet Clover Bundle' },
    { itemId: 'rosehipTreat', name: 'Rosehip Treat' },
    { itemId: 'raspberryLeafBlend', name: 'Raspberry Leaf Blend' },
    { itemId: 'goldenOatTonic', name: 'Golden Oat Tonic' },
    { itemId: 'maresGoldMash', name: "Mare's Gold Mash" },
  ].map(Object.freeze),
);
