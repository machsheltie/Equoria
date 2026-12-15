/**
 * Every genotype the real generator can mint for a breed profile (Equoria-bllre), enumerated once from the same
 * rules generateGenotype applies per locus: a weighted pair with weight above 0 that is not lethal, not
 * breed-disallowed and inside allowedAlleles; a locus with no such pair takes the first mintable allowed pair,
 * then the generic default. A coat test names each of these through the real namer, so an absence check covers
 * the whole space deterministically instead of hoping a rare roll lands in a sample.
 */
import {
  coreLoci,
  genericDefaults,
} from '../../modules/horses/services/genotypeGenerationService.mjs';
import {
  allelePairKey,
  buildDisallowedMap,
  isDisallowedCombination,
  isLethalCombination,
} from '../../modules/horses/services/allelePairRules.mjs';

const maxGenotypes = 20000;

export function allowedGenotypeSpace(profile) {
  const allowedAlleles = profile.allowedAlleles ?? {};
  const alleleWeights = profile.alleleWeights ?? {};
  const disallowedMap = buildDisallowedMap(profile);
  const mintable = (locus, pair) => {
    if (isLethalCombination(locus, pair) || isDisallowedCombination(disallowedMap, locus, pair)) {
      return false;
    }
    const allowed = allowedAlleles[locus];
    return (
      !(Array.isArray(allowed) && allowed.length > 0) ||
      allowed.some(c => allelePairKey(c) === allelePairKey(pair))
    );
  };
  const loci = [...new Set([...coreLoci, ...Object.keys(allowedAlleles)])];
  const options = {};
  for (const locus of loci) {
    const weighted = Object.entries(alleleWeights[locus] ?? {})
      .filter(([pair, weight]) => weight > 0 && mintable(locus, pair))
      .map(([pair]) => pair);
    const fallback =
      (allowedAlleles[locus] ?? []).find(pair => mintable(locus, pair)) ??
      genericDefaults[locus] ??
      'n/n';
    options[locus] = weighted.length > 0 ? weighted : [fallback];
  }
  const varying = loci.filter(locus => options[locus].length > 1);
  let genotypes = [Object.fromEntries(loci.map(locus => [locus, options[locus][0]]))];
  for (const locus of varying) {
    genotypes = genotypes.flatMap(base => options[locus].map(pair => ({ ...base, [locus]: pair })));
    if (genotypes.length > maxGenotypes) {
      throw new Error(`allowed genotype space passes ${maxGenotypes} genotypes at ${locus}`);
    }
  }
  return {
    varying,
    genotypes,
    signature: genotype => varying.map(locus => genotype[locus]).join('|'),
  };
}
