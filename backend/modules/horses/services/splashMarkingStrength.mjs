/**
 * splashMarkingStrength.mjs
 *
 * Equoria-nh9na: how strongly a horse's own splashed white variants add to its hidden face
 * and leg white. One SW1 copy is 1. The number multiplies the splash effect the horse has
 * drawn, spread included, so splash stays a likelihood, never a certainty (Q-DESK-591 A).
 *
 * Every size is a game choice, also where two are equal: the published measurements support
 * a direction at most (SW3 more than SW1, two splash genes more than one). SW1 and SW2 are
 * reported alike, and SW4 to SW10 cannot be ranked on what is known, so they stay at 1.
 * Sources: Hauswirth 2012 (PMC3325211), Avila 2022 (PMC9498372), Hauswirth 2013, Druml 2018
 * (PMC6001536), the 2024 review (PMC10854722).
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER). Appearance only (q410). Pure.
 */

const neutral = Object.freeze({ face: 1, legs: 1 });
const allWhiteReported = Object.freeze({ face: 3, legs: 4 });

/** One copy of each variant; SW is a splash of unknown type. */
const oneCopy = new Map([
  ['SW', neutral],
  ['SW1', neutral],
  ['SW2', neutral],
  ['SW3', Object.freeze({ face: 1.3, legs: 1.3 })],
  ['SW4', neutral],
  ['SW5', neutral],
  ['SW6', neutral],
  ['SW7', neutral],
  ['SW8', neutral],
  ['SW9', neutral],
  ['SW10', neutral],
]);

/** Pairs with horses of their own on record, in allele name order. */
const reportedPairs = new Map([
  ['SW1/SW1', Object.freeze({ face: 2.5, legs: 3 })],
  ['SW2/SW2', allWhiteReported],
  ['SW1/SW3', allWhiteReported],
  ['SW1/SW5', allWhiteReported],
  ['SW1/SW6', allWhiteReported],
  ['SW1/SW7', allWhiteReported],
]);

/** Any other two numbered variants: the stronger one plus this share of the weaker. */
const weakerShare = 0.5;
const together = (a, b) => Math.max(a, b) + weakerShare * Math.min(a, b);

/**
 * The strength of a stored splash pair, whichever allele is written first. No splash, or a
 * pair that cannot be read, is 1.
 *
 * @param {unknown} pair - e.g. 'SW1/n'
 * @returns {{ face: number, legs: number }}
 */
export function splashMarkingStrength(pair) {
  const alleles = typeof pair === 'string' ? pair.split('/') : [];
  if (alleles.length !== 2 || alleles.some(allele => allele !== 'n' && !oneCopy.has(allele))) {
    return neutral;
  }
  // An unknown splash adds nothing to a known variant beside it: it may be the same one.
  const numbered = alleles.filter(allele => allele !== 'n' && allele !== 'SW').sort();
  if (numbered.length < 2) {
    return oneCopy.get(numbered[0]) ?? neutral;
  }
  const reported = reportedPairs.get(numbered.join('/'));
  if (reported) {
    return reported;
  }
  const [first, second] = numbered.map(allele => oneCopy.get(allele));
  return { face: together(first.face, second.face), legs: together(first.legs, second.legs) };
}
