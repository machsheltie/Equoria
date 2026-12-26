/**
 * The five herbs and supplements a Herbalist makes (Equoria-t4ekc.1; owner rulings Q-DESK-959 to
 * 962). Willow Bark is ruled out. What each one takes is in crafting's herbRecipes.mjs.
 *
 * `price` is what the Feed Shop's shelf sells it for, in EQ (Q-DESK-963 A, 971 A): the player who
 * lists one names no price. `line` is what players read about it. The order is the shelf's.
 */

/** The inventory category of every herb. It is never horse tack. */
export const herbCategory = 'herb';

export const herbCatalog = Object.freeze(
  [
    {
      itemId: 'sweetCloverBundle',
      name: 'Sweet Clover Bundle',
      price: 15,
      line: 'Given with a feeding, it lifts a hungry horse two steps instead of one.',
    },
    {
      itemId: 'rosehipTreat',
      name: 'Rosehip Treat',
      price: 12,
      line: 'A treat from your hand: +2 bond, on top of grooming.',
    },
    {
      itemId: 'raspberryLeafBlend',
      name: 'Raspberry Leaf Blend',
      price: 20,
      line: "For a mare in foal. That day's feeding does more for her foal.",
    },
    {
      itemId: 'goldenOatTonic',
      name: 'Golden Oat Tonic',
      price: 35,
      line: 'Given with a feeding, it makes a stat gain a little likelier that time.',
    },
    {
      itemId: 'maresGoldMash',
      name: "Mare's Gold Mash",
      price: 50,
      line: 'For a mare in foal. Like the Raspberry Leaf Blend, but stronger.',
    },
  ].map(herb => Object.freeze({ ...herb, homeShop: 'feedShop' })),
);
