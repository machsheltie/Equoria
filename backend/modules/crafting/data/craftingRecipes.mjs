/**
 * Crafting Recipe Catalog
 * Defines all available recipes for the Leathersmith Workshop crafting system.
 *
 * Each recipe specifies:
 *   - id: unique recipe identifier
 *   - name: display name
 *   - description: flavor text
 *   - tier: how far the workshop must have grown. 0 is open to everyone; 1 and 2 open after
 *     the pieces of tack in services/workshopGrowth.mjs. A new tier needs a number there.
 *   - cost: coin cost to craft
 *   - materials: { leather, cloth, dye, metal, thread } quantities required
 *   - result: the inventory item produced (matches TACK_INVENTORY id or is crafting-only)
 *   - resultName: display name of produced item
 *   - resultCategory: tack category (saddle|bridle|halter|blanket|cosmetic)
 *   - bonus (saddles, bridles and halters): what the item scores, from the same
 *     labels the tack shop uses. Saddles and bridles score in ridden shows (owner
 *     decision A) and halters in Conformation Shows (Q-DESK-530); any other
 *     crafted item has no effect text.
 *   - comingSoon: true for crafted items that do not score yet (owner ruling q32,
 *     2026-10-23); the client says "Coming soon" and no effect. No recipe carries
 *     it today: the blanket and saddle pad are looks only (Q-DESK-1290 A).
 *   - isCosmetic: a stored mark on the recipe and the items made from it. It does
 *     not mean the item never scores: the Basic Halter carries it and scores.
 *   - homeShop: the one World shop whose shelf takes the item from players
 *     (Q-DESK-955 A, Equoria-8o83w.1). A recipe that names none cannot be sold, and
 *     neither can one with a rarity.
 *   - disciplines (saddles, bridles and halters only): the disciplines the item
 *     is made for, as in the tack shop catalogue; empty = All Purpose. Ridden show
 *     scoring reads it (owner decision A, Equoria-k1p62): discipline tack +5 in
 *     its own discipline, All Purpose +2 anywhere. Conformation Shows read a
 *     halter's (owner ruling 2026-12-08, Q-DESK-530): empty = a Basic Halter, +2.
 */

import { conformationTackBonusLabel, tackBonusLabel } from '../../economy/index.mjs';
import { buildThemedRecipes } from './themedRecipes.mjs';

const recipes = [
  // ── Tier 0 — Basic cosmetic tack ─────────────────────────────────────────
  {
    id: 'basic-halter',
    name: 'Basic Halter',
    description: 'A simple leather halter, well-made and durable.',
    tier: 0,
    cost: 75,
    materials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 },
    result: 'crafted-basic-halter',
    homeShop: 'tackShop',
    resultName: 'Handcrafted Halter',
    resultCategory: 'halter',
    isCosmetic: true,
    // A Basic Halter: +2 in Conformation Shows (owner ruling 2026-12-08, Q-DESK-530).
    disciplines: [],
    bonus: conformationTackBonusLabel([]),
  },
  {
    id: 'cloth-blanket',
    name: 'Cloth Blanket',
    description: 'A soft woven stable blanket in a cozy classic style.',
    tier: 0,
    cost: 120,
    materials: { leather: 0, cloth: 2, dye: 1, metal: 0, thread: 1 },
    result: 'crafted-cloth-blanket',
    homeShop: 'tackShop',
    resultName: 'Handwoven Blanket',
    resultCategory: 'blanket',
    isCosmetic: true,
  },

  // ── Tier 1 — After 10 pieces made (Q-DESK-1074 A) ─────────────────────────
  {
    id: 'overlay-saddle-pad',
    name: 'Overlay Saddle Pad',
    description:
      'A thick quilted saddle pad with decorative overlays. Adds a flair of artisanal craftsmanship.',
    tier: 1,
    cost: 280,
    materials: { leather: 0, cloth: 3, dye: 2, metal: 0, thread: 2 },
    result: 'crafted-overlay-saddle-pad',
    homeShop: 'tackShop',
    resultName: 'Artisan Saddle Pad',
    resultCategory: 'blanket',
    isCosmetic: true,
  },

  // ── Tier 2 — After 30 pieces made (Q-DESK-1074 A) ─────────────────────────
  {
    id: 'precision-bridle',
    name: 'Precision Bridle',
    description:
      'Engineered for exact control. Metal fittings and premium leather for optimal response.',
    tier: 2,
    cost: 400,
    materials: { leather: 2, cloth: 0, dye: 1, metal: 2, thread: 0 },
    result: 'crafted-precision-bridle',
    homeShop: 'tackShop',
    resultName: 'Artisan Precision Bridle',
    resultCategory: 'bridle',
    bonus: tackBonusLabel(['Dressage']),
    isCosmetic: false,
    disciplines: ['Dressage'],
  },
];

/** The same four in each themed material (Equoria-hmm14.3), never part of the list above. */
export const themedRecipes = buildThemedRecipes(recipes);

const everyRecipe = [...recipes, ...themedRecipes];

/**
 * Returns a recipe by id, ordinary or themed, or undefined if not found.
 * @param {string} recipeId
 */
export function findRecipe(recipeId) {
  return everyRecipe.find(r => r.id === recipeId);
}

/**
 * The one recipe, ordinary or themed, that makes an item, or null.
 * @param {unknown} itemId - e.g. 'crafted-basic-halter', 'crafted-basic-halter-snowflakeLace'.
 * @returns {object|null}
 */
export function craftedItemRecipe(itemId) {
  return everyRecipe.find(r => r.result === itemId) ?? null;
}

/**
 * The ordinary recipes whose crafted item goes in one tack category. To learn what a
 * worn or owned item is, use craftedItemRecipe, which also knows the themed ones.
 * @param {string} resultCategory - e.g. 'saddle', 'bridle'.
 * @returns {Array<object>}
 */
export function craftedItemRecipes(resultCategory) {
  return recipes.filter(r => r.resultCategory === resultCategory);
}

// The recipe list keeps its snake-case export name for its current consumers
// until the camelCase conversion renames them (Equoria-pjvp8).
export { recipes as craftingRecipes };
