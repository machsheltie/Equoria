/**
 * Every coat color a breed can roll, from its seed file (Equoria-fowzj).
 *
 * Half the rolls use the breed's own odds. The other half make every allele the
 * breed carries equally likely, so a color that needs several rare genes at once
 * is seen too.
 */
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../../modules/horses/services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../../modules/horses/services/phenotypeCalculationService.mjs';
import { seededRng } from './seededRng.mjs';

function withEqualOdds(profile) {
  const alleleWeights = Object.fromEntries(
    Object.entries(profile.alleleWeights).map(([gene, weights]) => {
      const carried = Object.keys(weights).filter(pair => weights[pair] > 0);
      return [gene, Object.fromEntries(carried.map(pair => [pair, 1 / carried.length]))];
    }),
  );
  return { ...profile, alleleWeights };
}

/** `colorName|shade` for every color rolled. */
export function rollableCoatColors(breedName, { rolls = 100000, seed = 6971 } = {}) {
  const file = new URL(`../../data/breeds/${breedName}.txt`, import.meta.url);
  const { profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), `${breedName}.txt`);
  const equalOdds = withEqualOdds(profile);
  const rng = seededRng(seed);
  const rolled = new Set();
  for (const odds of [profile, equalOdds]) {
    for (let i = 0; i < rolls; i++) {
      const { colorName, shade } = calculateBreedPhenotype(
        generateGenotype(odds, rng),
        profile,
        rng,
      );
      rolled.add(`${colorName}|${shade}`);
    }
  }
  return rolled;
}
