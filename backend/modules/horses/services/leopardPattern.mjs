/**
 * leopardPattern.mjs
 *
 * The pattern name of a new leopard-spotted horse (owner ruling Q-DESK-1252, Equoria-2shnm):
 * spotting is inherited with family likeness.
 *   - What a horse got from its parents, or a store horse from its breed, decides which names
 *     it can have: one copy of the leopard gene (LP) gives dark spots in the white (Blanket,
 *     Leopard, Near Leopard, Peacock Leopard), two copies give white with few or no spots
 *     (Snowcap, Fewspot Leopard). The scattered names are open to both. PATN1 makes much white
 *     likely; it never decides a name.
 *   - Inside those limits a foal leans toward its family's amount of white, by a little only.
 *   - The name is drawn once, when the horse is made, and stored. Nothing here renames a horse,
 *     and keepsStoredCoat() tells the maintenance scripts which coats they may not work out again.
 *   - Near Leopard (a leopard's body with a colored head and legs) and Peacock Leopard (each spot
 *     ringed by a paler edge) came later, for new horses only (owner ruling Q-DESK-1284 A,
 *     Equoria-2kyao). They take their share from Leopard alone. A repair of a horse that is here
 *     already passes `existingHorse` and draws from the names there were before.
 *   - A drawn coat carries a small record of the family's lean (`leopardFamily`), so a horse named
 *     before the ruling, which has none, is known to say nothing about its family (Equoria-yew2m).
 *
 * This table is the only source of the names; every naming path draws from it.
 * The weights are game numbers, never shown to a player. Looks only: no health effect.
 * Pure: no database access.
 */

import { canonicalAllelePair } from './allelePairRules.mjs';

const scatteredNames = Object.freeze({
  'Varnish Roan': 6,
  'Light Snowflake Leopard': 1,
  'Moderate Snowflake Leopard': 1,
  'Heavy Snowflake Leopard': 1,
  'Light Frost Roan Varnish': 1,
  'Moderate Frost Roan Varnish': 1,
  'Heavy Frost Roan Varnish': 1,
});

/** The names of a new horse with much white and one copy of LP. */
const muchWhiteWithSpots = Object.freeze({
  Leopard: 70,
  'Near Leopard': 25,
  'Peacock Leopard': 5,
});

/** The same for a horse that was here before Near Leopard and Peacock Leopard. */
const muchWhiteBefore = Object.freeze({ Leopard: 1 });

/** Names whose shades are those of another name, unless the breed has a list of their own. */
export const shadesReadFrom = Object.freeze({
  'Near Leopard': 'Leopard',
  'Peacock Leopard': 'Leopard',
});

/** The amounts of white, least first, with the names of each by copies of LP. */
const amountsOfWhite = Object.freeze([
  { white: -1, names: { 1: scatteredNames, 2: scatteredNames } },
  { white: 0, names: { 1: { Blanket: 1 }, 2: { Snowcap: 1 } } },
  { white: 1, names: { 1: muchWhiteWithSpots, 2: { 'Fewspot Leopard': 1 } } },
]);

/** Every leopard pattern name. */
export const leopardPatternNames = Object.freeze([
  ...new Set(amountsOfWhite.flatMap(({ names }) => Object.values(names).flatMap(Object.keys))),
]);

/**
 * Of 100 horses, how many get each amount of white when the family leans neither way. The copies
 * of LP change the spots, not the amount of white.
 */
const usualShares = Object.freeze({ withoutPattern1: [35, 60, 5], withPattern1: [5, 15, 80] });

/** The most horses in 100 a family's lean moves from one amount of white to the next. */
const largestShift = 10;

const leopardLoci = Object.freeze(['LP_LeopardComplex', 'PATN1_Pattern1']);

/** The two alleles of a pair, or none when the text is not exactly two alleles. */
function allelesOf(pair) {
  const alleles = typeof pair === 'string' ? pair.split('/') : [];
  return alleles.length === 2 && alleles.every(allele => /^\S+$/.test(allele)) ? alleles : [];
}

const copiesOf = (allele, pair) => allelesOf(pair).filter(found => found === allele).length;

/**
 * What a genotype says about leopard spotting. Alleles are counted, so the order of a pair says
 * nothing; anything but two alleles counts as none.
 */
export function leopardGenes(genotype) {
  return {
    lpCopies: copiesOf('LP', genotype?.LP_LeopardComplex),
    hasPattern1: copiesOf('PATN1', genotype?.PATN1_Pattern1) > 0,
  };
}

/**
 * A copy of a genotype with its leopard pairs in the usual order, only for picking a name or shade
 * without a roll. Never stored: the genome record's fingerprint is of the stored text.
 */
export function withUsualLeopardPairs(genotype) {
  const usual = { ...genotype };
  for (const locus of leopardLoci) {
    if (allelesOf(usual[locus]).length > 0) {
      usual[locus] = canonicalAllelePair(locus, usual[locus]);
    }
  }
  return usual;
}

/**
 * Whether a stored horse's coat name may never be worked out from its genes again: it has a
 * leopard name, or it carries LP under any name. Its genes cannot give back what was drawn, and a
 * horse named before the ruling keeps its looks.
 *
 * @param {unknown} phenotype - horses.phenotype
 * @param {unknown} genotype - horses.colorGenotype
 * @returns {boolean}
 */
export function keepsStoredCoat(phenotype, genotype) {
  return leopardPatternNames.includes(phenotype?.colorName) || leopardGenes(genotype).lpCopies > 0;
}

/** Whether a coat name is possible with these copies of LP. Any name but a leopard one is. */
export function leopardNameFits(colorName, lpCopies) {
  return (
    !leopardPatternNames.includes(colorName) ||
    amountsOfWhite.some(({ names }) => Object.hasOwn(names[lpCopies] ?? {}, colorName))
  );
}

const usualSharesOf = ({ hasPattern1 }) =>
  usualShares[hasPattern1 ? 'withPattern1' : 'withoutPattern1'];

const withinOne = value => Math.min(1, Math.max(-1, value));

/**
 * The shares moved toward more white (lean above 0) or less (below 0). No amount gives up more
 * than half of its own share, so a surprise stays possible in every family.
 */
function leaningShares([little, some, much], lean) {
  const wanted = Math.abs(lean) * largestShift;
  const moved = share => Math.min(wanted, share / 2);
  return lean >= 0
    ? [little - moved(little), some + moved(little) - moved(some), much + moved(some)]
    : [little + moved(some), some - moved(some) + moved(much), much - moved(much)];
}

/**
 * Every name a new leopard horse with these genes can get, with its share of 100.
 *
 * @param {{ lpCopies: 1|2, hasPattern1: boolean }} genes
 * @param {number} [familyWhite] - the family's lean, -1 (little white) to 1 (much)
 * @param {{ existingHorse?: boolean }} [options] - existingHorse: a repair of a stored horse
 * @returns {[string, number][]}
 */
export function leopardNameShares(genes, familyWhite = 0, { existingHorse = false } = {}) {
  const shares = leaningShares(usualSharesOf(genes), withinOne(familyWhite));
  return amountsOfWhite.flatMap(({ names }, index) => {
    const group = names[genes.lpCopies];
    const weights = Object.entries(
      existingHorse && group === muchWhiteWithSpots ? muchWhiteBefore : group,
    );
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    return weights.map(([name, weight]) => [name, (shares[index] * weight) / total]);
  });
}

/**
 * Draws a new leopard horse's pattern name. Takes one roll.
 *
 * @param {{ lpCopies: 1|2, hasPattern1: boolean }} genes
 * @param {number} familyWhite
 * @param {() => number} rng
 * @param {{ existingHorse?: boolean }} [options] - existingHorse: a repair of a stored horse
 * @returns {string}
 */
export function drawLeopardName(genes, familyWhite, rng, options) {
  const shares = leopardNameShares(genes, familyWhite, options);
  let left = rng() * 100;
  for (const [name, share] of shares) {
    left -= share;
    if (left < 0) {
      return name;
    }
  }
  return shares.at(-1)[0];
}

/**
 * How much more (or less) white a horse shows than its genes usually give; null when it shows no
 * pattern its genes allow.
 */
function whiteBeyondGenes(genotype, colorName) {
  const genes = leopardGenes(genotype);
  const shown =
    genes.lpCopies > 0 &&
    amountsOfWhite.find(({ names }) => Object.hasOwn(names[genes.lpCopies], colorName));
  if (!shown) {
    return null;
  }
  const usual = usualSharesOf(genes).reduce(
    (sum, share, index) => sum + (share * amountsOfWhite[index].white) / 100,
    0,
  );
  return shown.white - usual;
}

const familyRecordVersion = 1;

/** The record a newly drawn coat keeps of its family's lean. */
export const familyRecord = familyWhite => ({ version: familyRecordVersion, familyWhite });

/**
 * What a horse passes on of its family's amount of white, -1 to 1: half of what its parents
 * passed on and what its own coat shows beyond its genes. The genes are left out because the
 * foal inherits those anyway. A horse whose coat shows no leopard pattern passes on its
 * parents' lean whole, so it is not lost behind a plain or grey coat. A horse without a record
 * was named before the ruling, or has nothing to pass on: it leans neither way.
 */
function passedOnWhite(horse) {
  const record = horse?.phenotype?.leopardFamily;
  if (record?.version !== familyRecordVersion || !Number.isFinite(record.familyWhite)) {
    return 0;
  }
  const fromParents = withinOne(record.familyWhite);
  const own = whiteBeyondGenes(horse?.colorGenotype, horse?.phenotype?.colorName);
  return own === null ? fromParents : withinOne(fromParents / 2 + own);
}

/**
 * The family's lean a foal is born with: the middle of what its two parents pass on. A parent
 * that is missing, or says nothing, counts as leaning neither way. It is stored with the foal's
 * phenotype (familyRecord, never sent to a player) for its own foals.
 *
 * @param {{ sire?: object|null, dam?: object|null }|null} parents - rows with `colorGenotype`
 *   and `phenotype`
 * @returns {number} -1 (little white) to 1 (much)
 */
export function familyWhiteOf(parents) {
  return (passedOnWhite(parents?.sire) + passedOnWhite(parents?.dam)) / 2;
}
