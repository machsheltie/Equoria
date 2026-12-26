/**
 * The plants a Herbalist gathers, and what each herb takes to make (Equoria-t4ekc.1; owner rulings
 * Q-DESK-959 to 961 and 1136, with the fees of the approved proposal).
 *
 * Never add these to craftingRecipes: the Leathersmith's page draws every entry of that list.
 */

import { herbCatalog } from '../../economy/index.mjs';

/** One daily gather finds this many plants (Q-DESK-1136 A). */
export const plantsPerGather = 6;

/** The five plants, each as likely as the others. The page must never say the chances. */
export const herbPlants = Object.freeze(
  [
    { key: 'clover', name: 'Clover' },
    { key: 'rosehip', name: 'Rosehip' },
    { key: 'raspberryLeaf', name: 'Raspberry Leaf' },
    { key: 'oatSheaf', name: 'Oat Sheaf' },
    { key: 'honey', name: 'Honey' },
  ].map(Object.freeze),
);

/** Per herb: the fee in EQ and the plants. */
const makingOf = Object.freeze({
  sweetCloverBundle: { fee: 5, plants: { clover: 3 } },
  rosehipTreat: { fee: 5, plants: { rosehip: 2, honey: 1 } },
  raspberryLeafBlend: { fee: 8, plants: { raspberryLeaf: 3 } },
  goldenOatTonic: { fee: 12, plants: { rosehip: 1, oatSheaf: 2, honey: 1 } },
  maresGoldMash: { fee: 15, plants: { raspberryLeaf: 2, oatSheaf: 2, honey: 1 } },
});

/** Every herb of the catalogue with its `fee` and `plants`. */
export const herbRecipes = Object.freeze(
  herbCatalog.map(herb => Object.freeze({ ...herb, ...makingOf[herb.itemId] })),
);
