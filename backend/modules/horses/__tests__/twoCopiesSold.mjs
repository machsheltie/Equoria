/**
 * What the breed tests share about new horses with two Pearls or two leopard copies (Equoria-dklvd.1; owner ruling
 * 2026-12-30, chat-1230-no-foal-only-colors: no color comes only in foals). Two Creams are in doubleCreamsSold.mjs.
 *
 * Most of these colors are too rare for a share check in a breed's stream of new horses. A test proves here, from the
 * breed's own genes, that the breed sells exactly the names it types.
 */
import { coreLoci, generateGenotype } from '../services/genotypeGenerationService.mjs';
import {
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

/** Genes that would name the horse themselves. */
const plainPairs = {
  G_Gray: 'g/g',
  LP_LeopardComplex: 'lp/lp',
  W_DominantWhite: 'w/w',
  BR1_Brindle1: 'n/n',
};

/** Every color name, sorted, a new horse without Cream can have with this Pearl pair; none when the breed does not sell it. */
export function namesWithPearls(profile, pearls) {
  const only = { ...plainPairs, Cr_Cream: 'n/n', Prl_Pearl: pearls };
  const genotypes = coreLoci.reduce(
    (list, locus) => {
      const pairs = Object.entries(profile.alleleWeights[locus])
        .filter(([pair, weight]) => weight > 0 && (!only[locus] || pair === only[locus]))
        .map(([pair]) => pair);
      return list.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));
    },
    [{}],
  );
  return [...new Set(genotypes.map(genotype => calculatePhenotype(genotype).colorName))].sort();
}

const namingRolls = 12000;

/**
 * Every color name, sorted, met on 12,000 new horses of the breed with this leopard pair, half of them with the pattern
 * gene; none when the breed does not sell the pair. The rarest name, one in 50 with that gene, is expected 120 times.
 */
export function namesWithLeopards(profile, leopards) {
  if (!(profile.alleleWeights.LP_LeopardComplex[leopards] > 0)) {
    return [];
  }
  const names = new Set();
  const rng = seededRng(20270102);
  for (let i = 0; i < namingRolls; i++) {
    const genotype = {
      ...generateGenotype(profile, rng),
      ...plainPairs,
      LP_LeopardComplex: leopards,
      PATN1_Pattern1: i % 2 ? 'PATN1/patn1' : 'patn1/patn1',
    };
    names.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
  }
  return [...names].sort();
}
