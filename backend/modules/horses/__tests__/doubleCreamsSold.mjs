/**
 * What the breed tests share about new horses with two Creams (Equoria-dklvd; owner ruling 2026-12-30,
 * chat-1230-no-foal-only-colors: no color comes only in foals).
 *
 * Many of these colors are too rare to be met in a test's stream of new horses. A test lets them appear there without
 * asking for them, and proves here, from the genes themselves, that the breed sells exactly the ones it types.
 */
import { coreLoci } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';

const plainPairs = {
  G_Gray: 'g/g',
  LP_LeopardComplex: 'lp/lp',
  W_DominantWhite: 'w/w',
  BR1_Brindle1: 'n/n',
};

/** Every color name, sorted, of a new horse with two Creams that no gray or pattern covers; none when no weight allows two. */
export function namesWithTwoCreams(profile) {
  const pairsAt = locus => {
    const sold = Object.entries(profile.alleleWeights[locus])
      .filter(([, weight]) => weight > 0)
      .map(([pair]) => pair);
    const only = locus === 'Cr_Cream' ? 'Cr/Cr' : plainPairs[locus];
    return only ? sold.filter(pair => pair === only) : sold;
  };
  const genotypes = coreLoci.reduce(
    (list, locus) =>
      list.flatMap(genotype => pairsAt(locus).map(pair => ({ ...genotype, [locus]: pair }))),
    [{}],
  );
  return [...new Set(genotypes.map(genotype => calculatePhenotype(genotype).colorName))].sort();
}

/** True for a name of two Creams on any base: the five plain ones, and the same with Dun, Roan or Silver. */
export const isDoubleCreamName = name => /Cremello|Perlino|Smoky Cream/.test(name);

/** How far a share in percent may be off in a stream of this many rolls: 4.2 sampling deviations. */
export const sampledWithin = (percent, rolls) =>
  4.2 * Math.sqrt((percent * (100 - percent)) / rolls);
