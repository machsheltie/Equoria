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
import { inheritColorGenotype } from '../../modules/horses/services/breedingColorInheritanceService.mjs';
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

function readProfile(breedName) {
  const file = new URL(`../../data/breeds/${breedName}.txt`, import.meta.url);
  return parseBreedSourceFile(readFileSync(file, 'utf8'), `${breedName}.txt`).profile;
}

/** `colorName|shade` for every color rolled. */
export function rollableCoatColors(breedName, { rolls = 100000, seed = 6971 } = {}) {
  const profile = readProfile(breedName);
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

/**
 * The color name of every foal rolled from two new horses of the breed (Equoria-gfhcu). A foal can
 * have a color no new horse comes in: one without Champagne from two parents with one copy each, or
 * one with two Creams. Every allele pair of new horses is equally likely in the parents.
 */
export function foalCoatColors(breedName, { rolls = 40000, seed = 77 } = {}) {
  const profile = readProfile(breedName);
  const odds = withEqualOdds(profile);
  const rng = seededRng(seed);
  const born = new Set();
  for (let i = 0; i < rolls; i++) {
    const genotype = inheritColorGenotype(
      generateGenotype(odds, rng),
      generateGenotype(odds, rng),
      profile,
      rng,
    );
    born.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
  }
  return born;
}
