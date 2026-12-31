/**
 * appearanceFoalGenes.mjs
 *
 * A foal's genes under its breed's rules (Equoria-8xxnf.37). The breeding code
 * (appearanceGenomeBreeding.mjs) knows chromosomes but no breeds; the live game's
 * breed rules (breedingColorInheritanceService.mjs: allowed genes, forbidden
 * pairs, q394, q422, q428, q430, Equoria-q39od) are read here in their own words,
 * so no foal is born with genes the live rules forbid:
 *
 *   - a foal the live rules would change is bred again. Nothing is swapped, so no
 *     foal gets a gene its parents could not give;
 *   - no fatal pair is ever born: it is bred again (q394);
 *   - the reverse does not hold for a few pairs of white genes. The viability rule
 *     (appearanceFoalViability.mjs) breeds again each pair of one gene's variants
 *     without proof that such a horse lives and without an owner ruling, W20/W31 for
 *     one; the live rules keep it. A strong white with a mild one is born in both, and
 *     two strong ones in neither (Q-DESK-1161);
 *   - a breed also has the genes it is approved to start new horses with
 *     (appearanceFounderCarrierRates.mjs, by breed name). Its file leaves them out
 *     until the cutover, because the live game would show them at once. Mushroom in
 *     Falabellas is one (Q-DESK-496). The curl genes and Tiger Eye need no such rule:
 *     they are not in the old genotype, so no breed rule removes them;
 *   - when no try fits, the answer is a refusal, never a throw. The caller then
 *     uses the live inheritance, so the foal is still born.
 *
 * Seal brown and wild bay are not genes of their own here (q417): a foal's black
 * distribution decides them. withBayBandTokens writes them in the old spelling
 * beside the genome, so the old genotype still says what the foal is.
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER). Pure: no database access.
 */

import { breedFoalAppearanceGenome } from './appearanceGenomeBreeding.mjs';
import { linkageModes } from './appearanceRecombinationMap.mjs';
import { readyParentGenome } from './appearanceParentGenome.mjs';
import { projectLegacyColorGenotype } from './appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome } from './appearanceGenome.mjs';
import { getApprovedFounderCarrierRate } from './appearanceFounderCarrierRates.mjs';
import { listFoundationGenerationUnits } from './appearanceVariantRegistry.mjs';
import {
  fromLegacyColorGenotype,
  toLegacyColorGenotype,
} from './legacyColorGenotypeConversion.mjs';
import { agoutiBandOf } from './appearanceTendencyModel.mjs';
import { enforceBreedRestrictions } from './breedingColorInheritanceService.mjs';
import {
  allelePairKey,
  buildDisallowedMap,
  isLethalCombination,
  splitAlleles,
} from './allelePairRules.mjs';

const maxBreedingAttempts = 100;

/** Old spellings of each band, by how many copies of `a` the foal has; the usual one first. */
const bandPairs = Object.freeze({
  'A+': [['A+/A', 'A+/A+', 'A+/At'], ['A+/a']],
  At: [['At/At'], ['At/a']],
});

function refused(reason, details = {}) {
  return { status: 'refused', reason, ...details };
}

/**
 * The breed's rules with Agouti read as plain A or a: the seal and wild spellings
 * are added after the foal's black distribution is known.
 */
function plainAgoutiProfile(profile) {
  const pairs = profile?.allowedAlleles?.A_Agouti;
  if (!Array.isArray(pairs)) {
    return profile;
  }
  const plain = pairs.map(pair =>
    splitAlleles(pair)
      .map(allele => (allele === 'a' ? 'a' : 'A'))
      .join('/'),
  );
  return {
    ...profile,
    allowedAlleles: { ...profile.allowedAlleles, A_Agouti: [...new Set(plain)] },
  };
}

/** The old-shape pairs of a horse with one copy of each of these variants, wild pairs left out. */
function carrierPairs(variantIds) {
  const wild = toLegacyColorGenotype(createEmptyAppearanceGenome()).genotype;
  const { genotype } = toLegacyColorGenotype({
    ...createEmptyAppearanceGenome(),
    unplacedCalls: variantIds.map(variantId => ({ variantId, dosage: 1 })),
  });
  return Object.entries(genotype).filter(([locus, pair]) => pair !== wild[locus]);
}

/**
 * The breed's rules with the pairs its new horses are approved to start with, for
 * every unit the founder code draws. Two copies then follow q428 like any gene the
 * breed has. The profile itself is never changed: it is the live game's.
 */
function withApprovedFounderPairs(profile, breedName) {
  if (!profile?.allowedAlleles) {
    return profile;
  }
  const allowedAlleles = { ...profile.allowedAlleles };
  for (const { unitId, variantIds } of listFoundationGenerationUnits()) {
    if (getApprovedFounderCarrierRate(unitId, breedName) === null) {
      continue;
    }
    for (const [locus, pair] of carrierPairs(variantIds)) {
      if (Array.isArray(allowedAlleles[locus])) {
        allowedAlleles[locus] = [...allowedAlleles[locus], pair];
      }
    }
  }
  return { ...profile, allowedAlleles };
}

/** Genes with no known chromosome: a parent gives one copy, or none, like any gene. */
function inheritUnplaced(parentCalls, rng) {
  const inherited = new Map();
  for (const { dosage, assayId: _parentAssay, ...call } of parentCalls) {
    if (rng() < dosage / 2) {
      const copies = inherited.get(call.variantId)?.dosage ?? 0;
      inherited.set(call.variantId, { ...call, dosage: copies + 1 });
    }
  }
  return [...inherited.values()];
}

/** Whether the live game would let a foal of this breed be born with exactly these genes. */
function followsLiveRules(genome, profile, disallowedMap) {
  const { colorGenotype, problems } = projectLegacyColorGenotype(genome);
  if (problems.length > 0) {
    return false;
  }
  const allowed = enforceBreedRestrictions(colorGenotype, profile, disallowedMap);
  return Object.entries(colorGenotype).every(
    ([locus, pair]) => allowed[locus] === pair && !isLethalCombination(locus, pair),
  );
}

/**
 * Breed a foal's genome from two parents' rows under its breed's rules.
 *
 * @param {object} options
 * @param {{ id: number, sex: string, colorGenotype: unknown, appearanceGenome: unknown }} options.sire
 * @param {{ id: number, sex: string, colorGenotype: unknown, appearanceGenome: unknown }} options.dam
 * @param {string} options.foalSex - Horse.sex of the foal
 * @param {string|null} [options.breedName] - the foal's breed; without it, only the
 *   genes in its profile are allowed, and an approved founder gene never reaches the foal
 * @param {object|null} options.breedGeneticProfile - the foal's breed
 * @param {() => number} [options.rng] - returns [0, 1)
 * @returns {{ status: 'bred', genome: object }
 *   | { status: 'refused', reason: string, parent?: 'sire'|'dam', error?: Error }} never throws
 */
export function breedFoalGenes({
  sire,
  dam,
  foalSex,
  breedName = null,
  breedGeneticProfile,
  rng = Math.random,
}) {
  try {
    const parents = { sire: readyParentGenome(sire), dam: readyParentGenome(dam) };
    for (const [parent, ready] of Object.entries(parents)) {
      if (ready.status !== 'ready') {
        return { ...ready, parent };
      }
    }
    const profile = withApprovedFounderPairs(plainAgoutiProfile(breedGeneticProfile), breedName);
    const disallowedMap = buildDisallowedMap(breedGeneticProfile);
    const unplaced = [...parents.sire.unplaced, ...parents.dam.unplaced];
    for (let attempt = 0; attempt < maxBreedingAttempts; attempt++) {
      const bred = breedFoalAppearanceGenome({
        sireGenome: parents.sire.genome,
        damGenome: parents.dam.genome,
        foalSex,
        rng,
        mode: linkageModes.phasedMap,
      });
      if (bred.status !== 'bred') {
        return refused(bred.reason, bred.parent ? { parent: bred.parent } : {});
      }
      const genome = { ...bred.genome, unplacedCalls: inheritUnplaced(unplaced, rng) };
      if (followsLiveRules(genome, profile, disallowedMap)) {
        return { status: 'bred', genome };
      }
    }
    return refused('breedRulesUnreachable');
  } catch (error) {
    return refused('breedingFailed', { error });
  }
}

/**
 * The genome with its seal brown or wild bay written in the old spelling, chosen
 * by the foal's black distribution. A pair the breed does not list, or has no
 * alleles for (q428), is not written. An ordinary bay, a horse without `A` and
 * a foal without a score carry no such mark.
 *
 * @param {object} genome - a valid appearance genome; never changed
 * @param {number} score - bayBlackDistribution
 * @param {string[]} [allowedAgoutiPairs] - the breed's allowedAlleles.A_Agouti
 * @returns {object}
 */
export function withBayBandTokens(genome, score, allowedAgoutiPairs) {
  const plain = {
    ...genome,
    legacyObservations: genome.legacyObservations.filter(o => o.legacyLocus !== 'A_Agouti'),
  };
  const alleles = splitAlleles(projectLegacyColorGenotype(plain).colorGenotype.A_Agouti);
  const candidates = bandPairs[agoutiBandOf(score)]?.[alleles.filter(x => x === 'a').length] ?? [];
  const pair = Array.isArray(allowedAgoutiPairs)
    ? breedPair(candidates, allowedAgoutiPairs)
    : candidates[0];
  if (!pair) {
    return plain;
  }
  const { legacyObservations } = fromLegacyColorGenotype(
    { A_Agouti: pair },
    { sexChromosomes: genome.sexChromosomes },
  ).genome;
  return { ...plain, legacyObservations: [...plain.legacyObservations, ...legacyObservations] };
}

/** The first pair the breed lists, else the first made only of alleles it has. */
function breedPair(candidates, allowedPairs) {
  const listed = new Set(allowedPairs.map(allelePairKey));
  const alleles = new Set(allowedPairs.flatMap(splitAlleles));
  return (
    candidates.find(pair => listed.has(allelePairKey(pair))) ??
    candidates.find(pair => splitAlleles(pair).every(allele => alleles.has(allele)))
  );
}
