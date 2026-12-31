/**
 * genotypeGenerationService.mjs
 *
 * Pure-function service for generating horse coat color genotypes.
 * Reads breed allele weights and allowed alleles from the breedGeneticProfile JSONB.
 * No Prisma imports — caller handles DB persistence.
 *
 * Used by: horseRoutes.mjs (POST /horses), horseController.mjs (createFoal)
 * Story: 31E-1a — Genotype Generation Service + Migration
 */

import {
  allelePairKey,
  buildDisallowedMap,
  isDisallowedCombination,
  isLethalCombination,
} from './allelePairRules.mjs';

// Core 19 loci always present in generated genotype output.
// Equoria-26qjf.1: Prl_Pearl + BR1_Brindle1 added so random-generated horses
// carry these loci even when a breed profile gives them nonzero alleleWeights
// (e.g. American Quarter Horse). phenotypeCalculationService already renders
// Pearl + Brindle colors but read these loci off the genotype — without them in
// coreLoci the generator never emitted them, so the colors were unreachable.
export const coreLoci = [
  'E_Extension',
  'A_Agouti',
  'Cr_Cream',
  'D_Dun',
  'Z_Silver',
  'Ch_Champagne',
  'G_Gray',
  'Rn_Roan',
  'W_DominantWhite',
  'TO_Tobiano',
  'O_FrameOvero',
  'SB1_Sabino1',
  'SW_SplashWhite',
  'LP_LeopardComplex',
  'PATN1_Pattern1',
  'EDXW',
  'MFSD12_Mushroom',
  'Prl_Pearl',
  'BR1_Brindle1',
];

/**
 * Generic fallback alleles used when the breed has no profile or a locus is absent.
 * These represent the most common "wild-type" or homozygous non-expressing states.
 * Exported so that breedingColorInheritanceService can use the correct per-locus default
 * when a parent's sparse genotype is missing a locus (instead of hardcoding 'n/n').
 */
export const genericDefaults = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  // Equoria-26qjf.1: wild-type / non-expressing defaults for the two new loci.
  // NOTE the case: phenotypeCalculationService treats LOWERCASE 'n/n' as the
  // no-op for both Pearl (`prl === 'prl/prl'`, `prl/n`) and Brindle
  // (`br1 !== 'n/n'` triggers Brindle). The wild-type fill MUST be lowercase
  // 'n/n' — using 'N/N' for BR1_Brindle1 would satisfy `br1 !== 'n/n'` and
  // falsely flag every sparse-parent foal as Brindle. (The breed *data* files
  // happen to spell these alleles uppercase, 'N/N'/'Prl' — that data/engine
  // case mismatch is a separate defect tracked under the verification gate;
  // genericDefaults follows the engine's casing, which is the consumer here.)
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

/**
 * genericStarterWeights (Equoria-mvrvb)
 *
 * Realistic population-level allele-pair frequencies used when NO breed genetic
 * profile is available (e.g. the starter horse minted at user registration, and
 * the fixtureColor() default path). Sampling from these instead of the fixed
 * genericDefaults set is what gives starter horses a varied, plausible coat-color
 * distribution instead of a 100%-Bay monoculture.
 *
 * WHY a separate map (not a change to genericDefaults):
 *   genericDefaults is the per-locus WILD-TYPE fill that
 *   breedingColorInheritanceService uses for sparse parents — it MUST stay fixed
 *   and non-random. This map is only consumed by the no-profile generation path.
 *
 * Design notes (frequencies are illustrative of real domestic-horse populations,
 * not breed-specific):
 *   - E_Extension / A_Agouti drive the base color (chestnut vs bay/seal/black).
 *     Chestnut (e/e) is intentionally common so starters are not black-base-only.
 *   - Dilutions (Cream/Dun/Silver/Champagne/Pearl) and Gray/Roan are kept at modest
 *     real-world rates so most starters are solid base colors, with occasional
 *     palominos, buckskins, grays, roans, duns.
 *   - Pattern loci (white-spotting, leopard complex, dominant white, etc.) are
 *     held at near-wild-type so starter horses don't spawn rare pinto/appaloosa
 *     patterns; pattern variety is reserved for bred horses with real profiles.
 *   - Every weight map's keys are valid allele pairs for that locus (mirrors the
 *     allowed-allele vocabulary the breed profiles use).
 *
 * Equoria-43cj5 — breed-default-aware tuning (considered alternatives):
 *   The follow-up suggestion was to derive starter color from a chosen/default
 *   breed profile for more game-coherent colors. Evaluated and DELIBERATELY NOT
 *   adopted wholesale, because:
 *     (a) At the time, the starter horse was breedless at the registration mint,
 *         so "which breed profile" was a product decision (player-chosen breed?
 *         a fixed 'GenericHorse'?), not an engine default.
 *         NO LONGER TRUE (Equoria-b9zgr, then Equoria-2wjp7): the registration
 *         mint now assigns the canonical default breed, and refuses to create
 *         the horse at all if that breed cannot be resolved — there is no
 *         breedless starter horse any more. The reasoning in (b) is what still
 *         holds these weights in place; (a) is retained only as history so
 *         nobody re-derives "starters are breedless" from it.
 *     (b) The GenericHorse profile carries HIGH pattern frequencies (Tobiano
 *         ~30%, broad dominant-white spread). Sourcing starter color from it
 *         would spawn rare pinto/dominant-white starters — the exact regression
 *         this map's pattern-suppression design prevents.
 *   What WAS done instead: these weights are kept as a curated, pattern-suppressed
 *   distribution whose game-coherence is now LOCKED by a sentinel test
 *   (genotypeGenerationService.test.mjs → 'genericStarterWeights coherence'):
 *   Bay + Chestnut are the dominant starter colors, all three base colors are
 *   reachable, and rare-pattern colors stay rare. Player-chosen-breed starter
 *   color remains a product decision tracked separately (not an engine change).
 */
export const genericStarterWeights = Object.freeze({
  E_Extension: { 'E/e': 0.4, 'e/e': 0.4, 'E/E': 0.2 },
  A_Agouti: { 'A/a': 0.4, 'A/A': 0.3, 'a/a': 0.3 },
  Cr_Cream: { 'n/n': 0.86, 'Cr/n': 0.12, 'Cr/Cr': 0.02 },
  D_Dun: { 'nd2/nd2': 0.9, 'nd1/nd2': 0.06, 'D/nd2': 0.04 },
  Z_Silver: { 'n/n': 0.97, 'Z/n': 0.03 },
  Ch_Champagne: { 'n/n': 0.98, 'Ch/n': 0.02 },
  G_Gray: { 'g/g': 0.85, 'G/g': 0.15 },
  Rn_Roan: { 'rn/rn': 0.92, 'Rn/rn': 0.08 },
  W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
  TO_Tobiano: { 'to/to': 0.95, 'TO/to': 0.05 },
  O_FrameOvero: { 'n/n': 0.97, 'O/n': 0.03 },
  SB1_Sabino1: { 'n/n': 0.9, 'SB1/n': 0.1 },
  SW_SplashWhite: { 'n/n': 0.95, 'SW1/n': 0.05 },
  LP_LeopardComplex: { 'lp/lp': 0.98, 'LP/lp': 0.02 },
  PATN1_Pattern1: { 'patn1/patn1': 0.97, 'PATN1/patn1': 0.03 },
  EDXW: { 'n/n': 1.0 },
  // Equoria-rolqn (owner ruling Q-DESK-497, option A): Mushroom chance is zero
  // here. Only the breeds named in q324 may carry Mushroom, and they get it from
  // their own breed profile, never from this fallback. Keep 'M/N' out entirely
  // rather than at weight 0. (sampleWeightedAllele now skips zero-weight entries
  // itself, Equoria-ans1c; omitting the pair also keeps it out of the data.)
  MFSD12_Mushroom: { 'N/N': 1.0 },
  // Equoria-26qjf.1: starter-population frequencies for the two new loci.
  // Lowercase 'n/n' wild-type (see genericDefaults note). Pearl is a rare
  // recessive carrier in the general population; Brindle is rare and
  // sex-limited, so starters stay at wild-type (no Brindle starter horses).
  Prl_Pearl: { 'n/n': 0.98, 'prl/n': 0.02 },
  BR1_Brindle1: { 'n/n': 1.0 },
});

/**
 * Select a weighted random allele pair from a weight map.
 * Weights are keyed by genotype pair (e.g. "E/e": 0.4, "E/E": 0.2, "e/e": 0.4).
 * Weights should sum to ~1.0. An entry whose weight is 0 or less is never
 * returned (Equoria-ans1c): a roll of exactly 0 skips a leading zero entry, and
 * the floating-point fallback after the loop is the last entry with a positive
 * weight. Null when no entry has a positive weight.
 *
 * @param {Object} weights - { "genotypePair": probability }
 * @param {Function} rng - random number generator (defaults to Math.random for testability)
 * @returns {string} selected allele pair
 */
export function sampleWeightedAllele(weights, rng = Math.random) {
  return sampleEntries(Object.entries(weights), rng);
}

function sampleEntries(entries, rng) {
  if (entries.length === 0) {
    return null;
  }

  const roll = rng();
  let cumulative = 0;
  let lastPositive = null;

  for (const [allele, prob] of entries) {
    if (!(prob > 0)) {
      continue;
    }
    cumulative += prob;
    lastPositive = allele;
    if (roll <= cumulative) {
      return allele;
    }
  }

  // Floating-point safety: roll above the sum due to rounding gives the last
  // entry that has a positive weight, never a zero-weight one.
  return lastPositive;
}

/**
 * Whether a pair may be minted for this locus (Equoria-piiof): not lethal, not
 * breed-disallowed, and inside the breed's allowedAlleles when it lists any
 * (compared order-free, so 'Cr/n' matches a breed's 'n/Cr').
 *
 * @param {string} locus
 * @param {string} pair
 * @param {string[]|undefined} allowed - allowedAlleles[locus]
 * @param {Object} disallowedMap - buildDisallowedMap() output
 * @returns {boolean}
 */
function isMintable(locus, pair, allowed, disallowedMap) {
  if (isLethalCombination(locus, pair) || isDisallowedCombination(disallowedMap, locus, pair)) {
    return false;
  }
  if (Array.isArray(allowed) && allowed.length > 0) {
    if (allowed.includes(pair)) {
      return true;
    }
    const key = allelePairKey(pair);
    return allowed.some(candidate => allelePairKey(candidate) === key);
  }
  return true;
}

/**
 * Sample one pair for a locus from its weights, never a pair that may not be
 * minted (Equoria-piiof). When every weighted pair is mintable the draw is
 * exactly sampleWeightedAllele's; otherwise the forbidden pairs are dropped and
 * the rest keep their relative weights. Null when no weighted pair is mintable.
 *
 * @param {string} locus
 * @param {Object} weights
 * @param {string[]|undefined} allowed
 * @param {Object} disallowedMap
 * @param {Function} rng
 * @returns {string|null}
 */
function sampleMintableAllele(locus, weights, allowed, disallowedMap, rng) {
  const entries = Object.entries(weights);
  if (entries.length === 0) {
    return null;
  }
  const mintable = entries.filter(([pair]) => isMintable(locus, pair, allowed, disallowedMap));
  if (mintable.length === entries.length) {
    return sampleEntries(entries, rng);
  }
  const usable = mintable.filter(([, weight]) => weight > 0);
  const total = usable.reduce((sum, [, weight]) => sum + weight, 0);
  if (usable.length === 0 || !(total > 0)) {
    return null;
  }
  const roll = rng() * total;
  let cumulative = 0;
  for (const [pair, weight] of usable) {
    cumulative += weight;
    if (roll < cumulative) {
      return pair;
    }
  }
  return usable[usable.length - 1][0];
}

/**
 * Generate a complete coat color genotype for a horse given its breed genetic profile.
 * Always includes all 19 coreLoci plus any additional loci present in the breed profile.
 *
 * Selection priority per locus:
 *   1. alleleWeights[locus] present → weighted random sampling
 *   2. allowedAlleles[locus] present (no weights) → first entry (most common by convention)
 *   3. Neither present → genericDefaults fallback
 *
 * Equoria-piiof: a lethal pair, a breed-disallowed pair or a pair outside
 * allowedAlleles is never minted, whatever its weight. A locus with no mintable
 * weighted pair falls through to the next rule.
 *
 * No-profile path (Equoria-mvrvb): when breedGeneticProfile is null/undefined,
 * the generic genericStarterWeights distribution is used so starter / fixture
 * horses get a varied, realistic coat color instead of always resolving to Bay.
 *
 * @param {Object|null} breedGeneticProfile - the breed's JSONB profile from DB
 * @param {Function} rng - optional RNG for deterministic testing
 * @returns {Object} genotype: { E_Extension: "E/e", A_Agouti: "A/A", ... }
 */
export function generateGenotype(breedGeneticProfile, rng = Math.random) {
  // No breed profile → sample from the generic starter distribution rather than
  // the fixed genericDefaults (which always yields Bay). Synthesizing a profile
  // keeps a single weighted-sampling code path below.
  const effectiveProfile =
    breedGeneticProfile &&
    typeof breedGeneticProfile === 'object' &&
    !Array.isArray(breedGeneticProfile)
      ? breedGeneticProfile
      : { alleleWeights: genericStarterWeights };

  const allowedAlleles = effectiveProfile?.allowedAlleles ?? {};
  const alleleWeights = effectiveProfile?.alleleWeights ?? {};

  // Union of core loci + any extra loci in the breed profile
  const profileLoci = Object.keys(allowedAlleles);
  const allLoci = [...new Set([...coreLoci, ...profileLoci])];

  const disallowedMap = buildDisallowedMap(effectiveProfile);
  const genotype = {};

  for (const locus of allLoci) {
    const weights = alleleWeights[locus];
    const allowed = allowedAlleles[locus];

    // Weighted sampling from breed-specific distribution
    const sampled =
      weights && typeof weights === 'object'
        ? sampleMintableAllele(locus, weights, allowed, disallowedMap, rng)
        : null;
    if (sampled !== null && sampled !== undefined) {
      genotype[locus] = sampled;
      continue;
    }
    // Equal-weight fallback: first mintable entry is most common by convention
    const firstAllowed = Array.isArray(allowed)
      ? allowed.find(pair => isMintable(locus, pair, allowed, disallowedMap))
      : undefined;
    // Unknown locus with no breed data: use generic default
    genotype[locus] = firstAllowed ?? genericDefaults[locus] ?? 'n/n';
  }

  if (genotype.SW_SplashWhite === 'SW1/SW1') {
    genotype.SW_SplashWhite = 'SW1/n'; // PLANT
  }
  return genotype;
}
