/**
 * Horses for the checks that every spelling of the leopard genes reads the same (Equoria-yew2m, the approved LP
 * dosage plan, R1). Everything a check expects is written out here by hand, never read from the game: which names a
 * horse can have, and, for the answers the plan leaves alone, what the game gave before this change.
 */
import { createHash } from 'node:crypto';

export const scatteredNames = [
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
/**
 * The names that divide the share Leopard had alone. Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises
 * the changed checks that use this file). Old contract: eleven names, and all of that share is Leopard. New: thirteen;
 * Near Leopard and Peacock Leopard take part of it on new horses with one copy of LP, whatever their PATN1.
 */
export const leopardGroup = ['Leopard', 'Near Leopard', 'Peacock Leopard'];
/** The names a leopard horse can have, by its copies of LP. */
export const namesByLpCopies = {
  1: [...scatteredNames, 'Blanket', ...leopardGroup],
  2: [...scatteredNames, 'Snowcap', 'Fewspot Leopard'],
};
export const thirteenNames = [
  ...scatteredNames,
  'Blanket',
  ...leopardGroup,
  'Snowcap',
  'Fewspot Leopard',
];

export const wildType = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

/** 216 coats that differ in every gene but the leopard ones. */
export const baseCoats = Object.entries({
  E_Extension: ['E/E', 'E/e', 'e/e'],
  A_Agouti: ['A/A', 'A/a', 'a/a'],
  Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
  D_Dun: ['nd2/nd2', 'D/nd2'],
  Z_Silver: ['n/n', 'Z/n'],
  Ch_Champagne: ['n/n', 'Ch/n'],
}).reduce(
  (list, [locus, pairs]) => list.flatMap(coat => pairs.map(pair => ({ ...coat, [locus]: pair }))),
  [wildType],
);

/** Every spelling of each gene, with the usual one: [spelling, usual spelling]. */
export const lpSpellings = [
  ['LP/LP', 'LP/LP'],
  ['LP/lp', 'LP/lp'],
  ['lp/LP', 'LP/lp'],
  ['lp/lp', 'lp/lp'],
];
export const pattern1Spellings = [
  ['PATN1/PATN1', 'PATN1/PATN1'],
  ['PATN1/patn1', 'PATN1/patn1'],
  ['patn1/PATN1', 'PATN1/patn1'],
  ['patn1/patn1', 'patn1/patn1'],
];
export const copiesIn = pair => ({ 'LP/LP': 2, 'LP/lp': 1, 'lp/LP': 1 })[pair] ?? 0;

/** Every [lp, PATN1] spelling with its usual one, for the LP spellings that pass `wanted`. */
export const spellings = wanted =>
  lpSpellings
    .filter(([lp]) => wanted(copiesIn(lp)))
    .flatMap(([lp, usualLp]) =>
      pattern1Spellings.map(([pattern1, usualPattern1]) => [lp, pattern1, usualLp, usualPattern1]),
    );

export const withLeopardGenes = (coat, lp, pattern1, others = {}) => ({
  ...coat,
  ...others,
  LP_LeopardComplex: lp,
  PATN1_Pattern1: pattern1,
});

const threeShades = weights => name => [
  name,
  Object.fromEntries(weights.map((weight, i) => [`shade ${i + 1} of ${name}`, weight])),
];
/** Three made-up shades for each of the thirteen names; the second table has a weight under 0.05. */
export const madeUpShades = {
  'shades at 0.4, 0.4 and 0.2': Object.fromEntries(thirteenNames.map(threeShades([0.4, 0.4, 0.2]))),
  'a shade under 0.05': Object.fromEntries(thirteenNames.map(threeShades([0.55, 0.42, 0.03]))),
};

export const greyNames = [
  'Steel Grey',
  'Light Dapple Grey',
  'Dapple Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
];
/** Shades for the coats that show no leopard pattern. */
export const otherShades = {
  ...Object.fromEntries(
    [...greyNames, 'Dominant White', 'Brindle', 'Silver Bay', 'Grulla'].map(
      threeShades([0.4, 0.4, 0.2]),
    ),
  ),
  Bay: { light: 0.4, standard: 0.4, dark: 0.2 },
  Chestnut: { light: 0.4, standard: 0.3, dark: 0.3 },
  Black: { standard: 0.5, faded: 0.5 },
};

/** What hides the pattern. */
export const masks = {
  grey: { G_Gray: 'G/g' },
  white: { W_DominantWhite: 'W3/w' },
  brindle: { BR1_Brindle1: 'BR1/n' },
};

/** One short mark for a list of names and shades: any change of any one of them changes it. */
export const markOf = coats =>
  createHash('sha256').update(JSON.stringify(coats)).digest('hex').slice(0, 16);
