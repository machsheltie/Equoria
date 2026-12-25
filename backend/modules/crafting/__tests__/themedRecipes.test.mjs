/**
 * Themed recipes (Equoria-hmm14.3; Q-DESK-981 A, Q-DESK-955 A). Pure: no database.
 *
 * A themed item is made entirely from one themed material, in the ordinary recipe's own piece
 * count, costs the same coins and scores exactly like the ordinary item. No shop takes it.
 */

import { describe, it, expect } from '@jest/globals';
import { themedMaterials } from '../../../constants/themedMaterials.mjs';
import { craftedItemRecipe, craftedItemRecipes, craftingRecipes, findRecipe } from '../data/craftingRecipes.mjs';
import { buildThemedRecipes } from '../data/themedRecipes.mjs';

const themed = buildThemedRecipes(craftingRecipes);

/** The ruled piece counts (Q-DESK-981 A). */
const ruledPieces = {
  'basic-halter': 1,
  'cloth-blanket': 4,
  'precision-bridle': 5,
  'overlay-saddle-pad': 7,
};

const sameAsTheBase = ['tier', 'cost', 'resultCategory', 'isCosmetic', 'disciplines', 'bonus', 'comingSoon'];

describe('the themed recipes', () => {
  it('are the four recipes in each of the thirteen materials, with ids of their own', () => {
    expect(themed).toHaveLength(52);
    expect(new Set([...craftingRecipes, ...themed].map(recipe => recipe.id)).size).toBe(56);
    expect(new Set([...craftingRecipes, ...themed].map(recipe => recipe.result)).size).toBe(56);
    expect(new Set(themed.map(recipe => recipe.resultName)).size).toBe(52);
  });

  it.each(Object.entries(ruledPieces))('%s takes %i pieces and is otherwise the ordinary recipe', (id, pieces) => {
    const base = findRecipe(id);
    for (const { code } of themedMaterials) {
      const recipe = themed.find(r => r.id === `${id}-${code}`);
      expect(recipe).toMatchObject({ material: code, pieces, result: `${base.result}-${code}` });
      for (const field of sameAsTheBase) {
        expect({ field, value: recipe[field] }).toEqual({ field, value: base[field] });
      }
    }
  });

  it.each([
    ['basic-halter-starlightSilver', 'Starlight Silver Halter'],
    ['basic-halter-roseRibbon', 'Rose Ribbon Halter'],
    ['basic-halter-emeraldBraid', 'Emerald Braid Halter'],
    ['basic-halter-pearlThread', 'Pearl Thread Halter'],
    ['basic-halter-garlandBrocade', 'Garland Brocade Halter'],
    ['basic-halter-goldenBraid', 'Golden Braid Halter'],
    ['basic-halter-sapphireSilk', 'Sapphire Silk Halter'],
    ['basic-halter-copperStuds', 'Copper Stud Halter'],
    ['basic-halter-tapestryCloth', 'Tapestry Halter'],
    ['basic-halter-nightshadeVelvet', 'Nightshade Velvet Halter'],
    ['basic-halter-amberBeads', 'Amber Bead Halter'],
    ['basic-halter-snowflakeLace', 'Snowflake Lace Halter'],
    ['basic-halter-laurelGold', 'Laurel Gold Halter'],
    ['cloth-blanket-copperStuds', 'Copper Stud Blanket'],
    ['overlay-saddle-pad-tapestryCloth', 'Tapestry Saddle Pad'],
    ['precision-bridle-snowflakeLace', 'Snowflake Lace Precision Bridle'],
  ])('%s makes a %s', (id, name) => {
    expect(findRecipe(id)).toMatchObject({ name, resultName: name });
  });

  it('read as words, never as code names', () => {
    for (const { name, description, resultName, materialName } of themed) {
      for (const text of [name, description, resultName, materialName]) {
        expect(text).toMatch(/^[A-Z]/);
        expect(text).not.toMatch(/undefined|[a-z][A-Z]/);
      }
      expect(description).toMatch(/\.$/);
    }
    expect(new Set(themed.map(recipe => recipe.description)).size).toBe(52);
  });

  it('never carry over a shop, a rarity or the ordinary materials', () => {
    const base = { ...findRecipe('basic-halter'), homeShop: 'tackShop', rarity: 'rare', extra: 1 };
    for (const recipe of [...buildThemedRecipes([base]), ...themed]) {
      for (const field of ['homeShop', 'rarity', 'materials', 'extra']) {
        expect(recipe).not.toHaveProperty(field);
      }
    }
  });

  it('refuse to be made from a recipe that has no authored words', () => {
    expect(() => buildThemedRecipes([{ ...findRecipe('basic-halter'), id: 'new-surcingle' }])).toThrow(/new-surcingle/);
  });
});

describe('finding a recipe', () => {
  it('finds the one recipe that makes an item, ordinary or themed', () => {
    expect(craftedItemRecipe('crafted-basic-halter')).toBe(findRecipe('basic-halter'));
    expect(craftedItemRecipe('crafted-basic-halter-snowflakeLace')).toBe(findRecipe('basic-halter-snowflakeLace'));
  });

  it('finds nothing for anything else', () => {
    const others = ['show-halter', 'crafted-basic-halter-leather', 'constructor', '', null, undefined, 7, ['x']];
    for (const itemId of others) {
      expect(craftedItemRecipe(itemId)).toBeNull();
    }
  });

  it('keeps the ordinary lists at the four ordinary recipes', () => {
    expect(craftingRecipes.map(recipe => recipe.id).sort()).toEqual(Object.keys(ruledPieces).sort());
    expect(craftedItemRecipes('bridle').map(recipe => recipe.id)).toEqual(['precision-bridle']);
  });
});
