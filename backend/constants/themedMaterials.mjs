/**
 * The themed crafting materials (Q-DESK-981 A): one for each month, which that month's theme
 * shows give their top three, and Laurel Gold, which belongs to no month and comes from Horse
 * Prestige. The codes are the ones the database accepts (crafting_material_entries, and the
 * twelve monthly ones on SeasonalTheme.craftingMaterial); the names are what players read.
 */
export const themedMaterials = Object.freeze(
  [
    { code: 'starlightSilver', name: 'Starlight Silver', month: 1 },
    { code: 'roseRibbon', name: 'Rose Ribbon', month: 2 },
    { code: 'emeraldBraid', name: 'Emerald Braid', month: 3 },
    { code: 'pearlThread', name: 'Pearl Thread', month: 4 },
    { code: 'garlandBrocade', name: 'Garland Brocade', month: 5 },
    { code: 'goldenBraid', name: 'Golden Braid', month: 6 },
    { code: 'sapphireSilk', name: 'Sapphire Silk', month: 7 },
    { code: 'copperStuds', name: 'Copper Studs', month: 8 },
    { code: 'tapestryCloth', name: 'Tapestry Cloth', month: 9 },
    { code: 'nightshadeVelvet', name: 'Nightshade Velvet', month: 10 },
    { code: 'amberBeads', name: 'Amber Beads', month: 11 },
    { code: 'snowflakeLace', name: 'Snowflake Lace', month: 12 },
    { code: 'laurelGold', name: 'Laurel Gold', month: null },
  ].map(material => Object.freeze(material)),
);

/** The pieces a theme show gives for 1st, 2nd and 3rd place (Q-DESK-981 A); nothing below. */
export const themeShowMaterialCounts = Object.freeze([3, 2, 1]);

/** The pieces of Laurel Gold a horse's new overall Prestige rank gives (Q-DESK-981 A, 1056 A). */
export const laurelGoldByRank = Object.freeze({
  recognized: 3,
  accomplished: 5,
  distinguished: 7,
  elite: 10,
  renowned: 15,
  legendary: 20,
});

/**
 * The material a game month gives when its theme names no other.
 * @param {string} monthKey - an Eastern game month, 'YYYY-MM'
 * @returns {{ code: string, name: string, month: number }}
 */
export function materialOfMonth(monthKey) {
  const month = Number(/^\d{4}-(\d{2})$/.exec(monthKey)?.[1]);
  const material = themedMaterials.find(m => m.month === month);
  if (!material) {
    throw new Error(`No themed material for the month "${monthKey}"`);
  }
  return material;
}

/**
 * @param {string} code
 * @returns {{ code: string, name: string, month: number|null }}
 */
export function materialByCode(code) {
  const material = themedMaterials.find(m => m.code === code);
  if (!material) {
    throw new Error(`Unknown themed material "${code}"`);
  }
  return material;
}
