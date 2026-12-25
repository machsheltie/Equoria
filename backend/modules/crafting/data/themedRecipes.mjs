/**
 * Themed recipes (Equoria-hmm14.3; owner ruling Q-DESK-981 A): each ordinary recipe made
 * entirely from one themed material, in the ordinary recipe's own piece count. A themed item
 * costs the same coins and scores exactly like the ordinary one; only its name and look differ.
 *
 * This file must not import craftingRecipes.mjs, which builds its themed recipes from here.
 */

import { themedMaterials } from '../../../constants/themedMaterials.mjs';

/** What a themed item shares with the ordinary one. Never its `homeShop` (Q-DESK-955 A). */
const sharedFields = Object.freeze([
  'tier',
  'cost',
  'resultCategory',
  'isCosmetic',
  'disciplines',
  'bonus',
  'comingSoon',
]);

/** Per ordinary recipe: what the item is called, and where the material goes on it. */
const itemWords = Object.freeze({
  'basic-halter': { noun: 'Halter', placed: 'laid over the noseband and cheeks' },
  'cloth-blanket': { noun: 'Blanket', placed: 'worked along the hem and across the chest' },
  'overlay-saddle-pad': { noun: 'Saddle Pad', placed: 'set around the border and corners' },
  'precision-bridle': { noun: 'Precision Bridle', placed: 'run along the browband and cheeks' },
});

/** Per material: its finish, and the name before the item when it is not the material's own. */
const materialWords = Object.freeze({
  starlightSilver: { finish: 'Pale silver, bright as the first stars' },
  roseRibbon: { finish: 'Rose ribbon, tied in small flat bows' },
  emeraldBraid: { finish: 'Deep green braid, close and glossy' },
  pearlThread: { finish: 'Pearl thread, with a quiet shine' },
  garlandBrocade: { finish: 'Brocade, woven with spring garlands' },
  goldenBraid: { finish: 'Golden braid, warm as a midsummer evening' },
  sapphireSilk: { finish: 'Deep blue silk, smooth as still water' },
  copperStuds: { finish: 'Small copper studs, polished to a glow', named: 'Copper Stud' },
  tapestryCloth: { finish: 'Tapestry, woven in harvest colors', named: 'Tapestry' },
  nightshadeVelvet: { finish: 'Dark violet velvet, soft as dusk' },
  amberBeads: { finish: 'Amber beads, the color of late honey', named: 'Amber Bead' },
  snowflakeLace: { finish: 'White lace, fine as frost' },
  laurelGold: { finish: "Gold leaves, worked like a champion's laurel" },
});

const piecesOf = recipe => Object.values(recipe.materials).reduce((sum, count) => sum + count, 0);

function buildThemedRecipe(base, { code, name: materialName }) {
  const item = itemWords[base.id];
  if (!item) {
    throw new Error(`No themed words for the recipe "${base.id}"`);
  }
  const { finish, named = materialName } = materialWords[code];
  const name = `${named} ${item.noun}`;
  return {
    id: `${base.id}-${code}`,
    name,
    description: `${finish}, ${item.placed}.`,
    material: code,
    materialName,
    pieces: piecesOf(base),
    result: `${base.result}-${code}`,
    resultName: name,
    ...Object.fromEntries(
      sharedFields.filter(field => field in base).map(field => [field, base[field]]),
    ),
  };
}

/**
 * Every ordinary recipe in every themed material, material by material.
 * @param {Array<object>} baseRecipes
 * @returns {Array<object>} recipes with `material`, `materialName` and `pieces` in place of `materials`
 */
export function buildThemedRecipes(baseRecipes) {
  return themedMaterials.flatMap(material =>
    baseRecipes.map(base => buildThemedRecipe(base, material)),
  );
}
