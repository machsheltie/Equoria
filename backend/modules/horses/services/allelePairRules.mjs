/**
 * allelePairRules.mjs
 *
 * Allele-pair rules shared by coat colour generation and inheritance: lethal
 * pairs, breed-disallowed pairs, the canonical spelling of a pair, and an
 * order-free key for comparing pairs. Pure functions, no imports, so both
 * genotypeGenerationService and breedingColorInheritanceService can use them
 * without a circular import (Equoria-piiof).
 */

// ---------------------------------------------------------------------------
// Re-roll combination constants (not breed-specific)
// ---------------------------------------------------------------------------

/**
 * Map of locus → Set of allele pairs a foal is never born with. Every pair
 * here re-rolls during generation and inheritance (isLethalCombination). The
 * name `lethalCombinations` is historical: most entries are NOT proven lethal,
 * they are two-copy combinations with no recorded live horse.
 *
 * Owner rulings: q394 (2026-11-20) the game has no foal deaths or aborted
 * foals, and a combination that would kill the foal re-rolls; combinations
 * whose outcome is unknown also re-roll until the owner rules otherwise.
 * Two-copy W15, W19 and W20 horses live, so they are not listed. q416
 * (2026-11-30): two-copy EDXW1 and EDXW3 live; EDXW2 keeps re-rolling. q430
 * (2026-12-01): two-copy W3 has never been recorded alive, so it re-rolls.
 * q410: the re-roll is a modeling choice that keeps the game free of foal
 * deaths. It is not a health effect, and no horse carries a health
 * consequence from these genes.
 *
 * Evidence tier: the authority is the variant registry,
 * `zygosityEvidence.homozygous` on each entry (appearanceWhitePatternVariants
 * .mjs, read through appearanceVariantRegistry.mjs and
 * appearanceBreedProvenance.mjs evaluateHomozygousViability). Its tiers are
 * observedViable, UNOBSERVED, UNKNOWN, predictedNonviable and lethalConfirmed;
 * anything but observedViable re-rolls there too. Read the tier from the
 * registry rather than from this comment. When this list was checked against
 * it (registryVersion 2, 2026-12-07):
 *   - O/O (EDNRB_O): lethalConfirmed (Lethal White Overo Syndrome).
 *   - W3, W5, W10, W13, W22 two-copy: UNOBSERVED, not proven lethal.
 *   - SW splashed white two-copy: none is lethalConfirmed. SW3, SW4, SW5 and
 *     SW9 are UNOBSERVED; SW6, SW7, SW8 and SW10 are UNKNOWN. SW1 and SW2 are
 *     observedViable and are not listed.
 *   - EDXW2 two-copy: UNKNOWN, no live horse published (McFadden 2024).
 */
export const lethalCombinations = {
  O_FrameOvero: new Set(['O/O']),
  W_DominantWhite: new Set(['W3/W3', 'W5/W5', 'W10/W10', 'W13/W13', 'W22/W22']),
  SW_SplashWhite: new Set([
    'SW3/SW3',
    'SW4/SW4',
    'SW5/SW5',
    'SW6/SW6',
    'SW7/SW7',
    'SW8/SW8',
    'SW9/SW9',
    'SW10/SW10',
  ]),
  EDXW: new Set(['EDXW2/EDXW2']),
};

/**
 * Build a per-locus Set of breed-disallowed allele pairs from a breed profile's
 * `disallowedCombinations` (Equoria-26qjf.2).
 *
 * Shape: `{ locus: Set<allelePairKey> }` (order-free keys). A breed may
 * forbid genotypes that are not biologically lethal (e.g. AQH forbids the
 * dominant-white homozygote W4/W4; owner ruling q399 removed W20/W20 from
 * every breed's list because W20/W20 horses live). These are enforced exactly like lethals during
 * inheritance (reroll, then non-disallowed fallback).
 *
 * @param {Object|null} breedProfile - foal breed's breedGeneticProfile JSONB
 * @returns {Object} map of locus → Set of disallowed pairs (empty {} when none)
 */
export function buildDisallowedMap(breedProfile) {
  // JSONB type guard (CONTRIBUTING §1): null / non-object / array → no rules.
  if (
    breedProfile === null ||
    breedProfile === undefined ||
    typeof breedProfile !== 'object' ||
    Array.isArray(breedProfile)
  ) {
    return {};
  }
  const disallowed = breedProfile.disallowedCombinations;
  if (
    disallowed === null ||
    disallowed === undefined ||
    typeof disallowed !== 'object' ||
    Array.isArray(disallowed)
  ) {
    return {};
  }

  const map = {};
  for (const [locus, pairs] of Object.entries(disallowed)) {
    if (Array.isArray(pairs) && pairs.length > 0) {
      // Equoria-i5ah4: order-free keys, so 'W20/W4' matches a rule written 'W4/W20'.
      map[locus] = new Set(pairs.map(allelePairKey));
    }
  }
  return map;
}

/**
 * Check whether an allele pair is forbidden for the given locus by the breed's
 * disallowedCombinations map (Equoria-26qjf.2).
 *
 * @param {Object} disallowedMap - output of buildDisallowedMap()
 * @param {string} locus - locus key
 * @param {string} allelePair - assembled pair
 * @returns {boolean}
 */
export function isDisallowedCombination(disallowedMap, locus, allelePair) {
  const set = disallowedMap?.[locus];
  return set ? set.has(allelePairKey(allelePair)) : false;
}

/**
 * Split an allele pair string into a two-element array.
 * Handles homozygous (`E/E` → `['E', 'E']`) and heterozygous (`E/e` → `['E', 'e']`).
 *
 * @param {string} allelePair - e.g. 'E/e', 'Cr/n', 'nd2/nd2'
 * @returns {[string, string]} array of two alleles
 */
export function splitAlleles(allelePair) {
  if (!allelePair || typeof allelePair !== 'string') {
    return ['n', 'n'];
  }
  const parts = allelePair.split('/');
  if (parts.length !== 2) {
    // Edge case: malformed allele pair — treat as homozygous wild-type
    return [allelePair, allelePair];
  }
  return [parts[0], parts[1]];
}

/**
 * Check whether an allele pair is lethal for the given locus.
 *
 * NOTE (Equoria-k8d7, 2026-05-15): Every entry in lethalCombinations is currently
 * a symmetric homozygous pair (e.g. 'O/O', 'W20/W20'). The reversed-pair check
 * that previously lived here was dead code under the current biological model.
 * If an asymmetric lethal becomes biologically known, restore reversed-ordering
 * logic with:
 *   const [a, b] = allelePair.split('/');
 *   if (lethalSet.has(`${b}/${a}`)) return true;
 *
 * @param {string} locus - genotype locus key (e.g. 'O_FrameOvero')
 * @param {string} allelePair - assembled pair (e.g. 'O/O')
 * @returns {boolean}
 */
export function isLethalCombination(locus, allelePair) {
  const lethalSet = lethalCombinations[locus];
  if (!lethalSet) {
    return false;
  }
  return lethalSet.has(allelePair);
}

/**
 * Per-locus allele order, most dominant first (Equoria-yp4sa). An allele not
 * listed for its locus (a W, SW or EDXW variant, Mushroom M/Mu, Brindle br1,
 * Pearl's cr) ranks ahead of every listed allele, so the wild-type always goes
 * second. Phenotype reads the dominant-first spelling (Z/n, Ch/n, G/g, TO/to).
 */
const alleleDominanceOrder = {
  E_Extension: ['E', 'e'],
  A_Agouti: ['A+', 'A', 'At', 'a'], // A+ wild bay (Equoria-7woyj, q315)
  Cr_Cream: ['Cr', 'n'],
  D_Dun: ['D', 'nd1', 'nd2'],
  Z_Silver: ['Z', 'n'],
  Ch_Champagne: ['Ch', 'n'],
  G_Gray: ['G', 'g'],
  Rn_Roan: ['Rn', 'rn'],
  W_DominantWhite: ['w'],
  TO_Tobiano: ['TO', 'to'],
  O_FrameOvero: ['O', 'n'],
  SB1_Sabino1: ['SB1', 'n'],
  SW_SplashWhite: ['n'],
  LP_LeopardComplex: ['LP', 'lp'],
  PATN1_Pattern1: ['PATN1', 'patn1'],
  EDXW: ['n'],
  MFSD12_Mushroom: ['N'],
  Prl_Pearl: ['prl', 'n'],
  Sdp_Snowdrop: ['sdp', 'n'], // Equoria-7woyj (q313)
  Sun_Sunshine: ['sun', 'n'],
  BR1_Brindle1: ['n'],
};

/** Wild-type order for a locus with no entry above. */
const unknownLocusOrder = ['n', 'N'];

function alleleRank(order, allele) {
  return order.indexOf(allele);
}

/**
 * The one spelling of an allele pair for its locus: dominant allele first
 * (Equoria-yp4sa), so a foal's pair never depends on which parent gave which
 * allele. Ties between two unlisted alleles sort by name (W4/W20, not W20/W4).
 *
 * @param {string} locus
 * @param {string} pair - e.g. 'n/Z'
 * @returns {string} e.g. 'Z/n'
 */
export function canonicalAllelePair(locus, pair) {
  const [first, second] = splitAlleles(pair);
  const order = alleleDominanceOrder[locus] ?? unknownLocusOrder;
  const firstRank = alleleRank(order, first);
  const secondRank = alleleRank(order, second);
  let swap;
  if (firstRank === secondRank) {
    swap = first.localeCompare(second, 'en', { numeric: true }) > 0;
  } else {
    // -1 (unlisted) ranks ahead of any listed allele.
    swap = firstRank !== -1 && (secondRank === -1 || secondRank < firstRank);
  }
  return swap ? `${second}/${first}` : `${first}/${second}`;
}

/**
 * An order-free key for comparing pairs (Equoria-i5ah4): 'a/A' and 'A/a' match.
 *
 * @param {string} pair
 * @returns {string}
 */
export function allelePairKey(pair) {
  return splitAlleles(pair).slice().sort().join('/');
}
