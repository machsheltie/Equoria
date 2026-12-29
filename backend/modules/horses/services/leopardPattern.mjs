/**
 * leopardPattern.mjs
 *
 * The pattern name of a new leopard-spotted horse (owner ruling Q-DESK-1252, Equoria-2shnm):
 * spotting is inherited with family likeness.
 *   - What a horse got from its parents, or a store horse from its breed, decides which names
 *     it can have: one copy of the leopard gene (LP) gives dark spots in the white (Blanket,
 *     Leopard), two copies give white with few or no spots (Snowcap, Fewspot Leopard), and
 *     PATN1 makes much white likely. The scattered names are open to both.
 *   - Inside those limits a foal leans toward its family's amount of white, by a little only.
 *   - The name is drawn once, when the horse is made, and stored. Nothing here renames a horse.
 *
 * The weights are game numbers, never shown to a player. Looks only: no health effect.
 * Pure: no database access.
 */

const scatteredNames = Object.freeze({
  'Varnish Roan': 6,
  'Light Snowflake Leopard': 1,
  'Moderate Snowflake Leopard': 1,
  'Heavy Snowflake Leopard': 1,
  'Light Frost Roan Varnish': 1,
  'Moderate Frost Roan Varnish': 1,
  'Heavy Frost Roan Varnish': 1,
});

/** The amounts of white, least first, with the names of each by copies of LP. */
const amountsOfWhite = Object.freeze([
  { white: -1, names: { 1: scatteredNames, 2: scatteredNames } },
  { white: 0, names: { 1: { Blanket: 1 }, 2: { Snowcap: 1 } } },
  { white: 1, names: { 1: { Leopard: 1 }, 2: { 'Fewspot Leopard': 1 } } },
]);

/** Of 100 horses, how many get each amount of white when the family leans neither way. */
const usualShares = Object.freeze({
  1: { withoutPattern1: [35, 60, 5], withPattern1: [5, 15, 80] },
  2: { withoutPattern1: [25, 70, 5], withPattern1: [5, 15, 80] },
});

/** The most horses in 100 a family's lean moves from one amount of white to the next. */
const largestShift = 10;

const lpCopiesOf = Object.freeze({ 'LP/lp': 1, 'LP/LP': 2 });

/** What a genotype says about leopard spotting, in the spellings the game writes. */
export function leopardGenes(genotype) {
  const pattern1 = genotype?.PATN1_Pattern1;
  return {
    lpCopies: lpCopiesOf[genotype?.LP_LeopardComplex] ?? 0,
    hasPattern1: pattern1 === 'PATN1/patn1' || pattern1 === 'PATN1/PATN1',
  };
}

const usualSharesOf = ({ lpCopies, hasPattern1 }) =>
  usualShares[lpCopies][hasPattern1 ? 'withPattern1' : 'withoutPattern1'];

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
 * @returns {[string, number][]}
 */
export function leopardNameShares(genes, familyWhite = 0) {
  const shares = leaningShares(usualSharesOf(genes), withinOne(familyWhite));
  return amountsOfWhite.flatMap(({ names }, index) => {
    const weights = Object.entries(names[genes.lpCopies]);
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
 * @returns {string}
 */
export function drawLeopardName(genes, familyWhite, rng) {
  const shares = leopardNameShares(genes, familyWhite);
  let left = rng() * 100;
  for (const [name, share] of shares) {
    left -= share;
    if (left < 0) {
      return name;
    }
  }
  return shares.at(-1)[0];
}

/** How much more (or less) white a horse shows than its genes usually give; null when it shows none. */
function whiteBeyondGenes(genotype, colorName) {
  const genes = leopardGenes(genotype);
  // The name decides, not the genes: a horse keeps the name it got before this rule.
  const shown = amountsOfWhite.find(({ names }) =>
    Object.values(names).some(of => Object.hasOwn(of, colorName)),
  );
  if (genes.lpCopies === 0 || !shown) {
    return null;
  }
  const usual = usualSharesOf(genes).reduce(
    (sum, share, index) => sum + (share * amountsOfWhite[index].white) / 100,
    0,
  );
  return shown.white - usual;
}

/**
 * What a horse passes on of its family's amount of white, -1 to 1: half of what its parents
 * passed on and what its own coat shows beyond its genes. The genes are left out because the
 * foal inherits those anyway. A horse whose coat shows no leopard pattern passes on its
 * parents' lean whole, so it is not lost behind a plain or grey coat.
 */
function passedOnWhite(horse) {
  const stored = horse?.phenotype?.familyWhite;
  const fromParents = Number.isFinite(stored) ? withinOne(stored) : 0;
  const own = whiteBeyondGenes(horse?.colorGenotype, horse?.phenotype?.colorName);
  return own === null ? fromParents : withinOne(fromParents / 2 + own);
}

/**
 * The family's lean a foal is born with: the middle of what its two parents pass on. A parent
 * that is missing, or says nothing, counts as leaning neither way. It is stored with the foal's
 * phenotype (`familyWhite`, never sent to a player) for its own foals.
 *
 * @param {{ sire?: object|null, dam?: object|null }|null} parents - rows with `colorGenotype`
 *   and `phenotype`
 * @returns {number} -1 (little white) to 1 (much)
 */
export function familyWhiteOf(parents) {
  return (passedOnWhite(parents?.sire) + passedOnWhite(parents?.dam)) / 2;
}
