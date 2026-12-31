/**
 * New horses and foals of the 20 breeds of Equoria-0nmvf, rolled through the real generators from the real seed files
 * (owner rulings Q-DESK-969 A and Q-DESK-681 A; old and new contract in breedWhitePatternsContract.mjs).
 *
 * This file holds the checks of single breeds. The checks every breed has are in breedWhitePatternsSuite.mjs and run in
 * breedWhitePatternsCoatColorsGroupA to GroupD. The one Oldenburger gene that makes a white coat takes 0.5% of the new
 * horses from every other coat alike.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalPairs, misses, readBreed, runStream } from './coatStreamSuite.mjs';
import { plainMarkings, whitePatternGroups } from './breedWhitePatternsSuite.mjs';
import { whitePatternBreeds } from './breedWhitePatternsContract.mjs';

const rolls = 100000;
const dominantWhite = 'W_DominantWhite';

describe('the white pattern genes of 20 breeds (Equoria-0nmvf)', () => {
  it('covers 20 breeds, each in one group and with its own marking shares', () => {
    const sorted = [...whitePatternBreeds].sort();
    expect(sorted).toHaveLength(20);
    expect(Object.values(whitePatternGroups).flat().sort()).toEqual(sorted);
    expect(Object.keys(plainMarkings).sort()).toEqual(sorted);
  });

  it('Oldenburger: the second gene gives half a percent Dominant White Sabino horses and never two copies', () => {
    const { profile } = readBreed('Oldenburger');
    const { names, flags } = runStream(profile, { rolls, seeds: [20281406, 20281407] });
    expect(misses(names, [['Dominant White Sabino', 0.5]], rolls, 0.3)).toEqual([]);
    expect(names.get('Dominant White Sabino')).toBe(flags.get('isWhite'));
    expect([...names.keys()].filter(name => /White/.test(name))).toEqual(['Dominant White Sabino']);
    expect(foalPairs(profile, dominantWhite, 'W22/w', 20281408)).toEqual(['W22/w', 'w/w']);
  });

  it('Selle Français: half a percent of new horses are tobiano, and carriers pass it on', () => {
    const { profile } = readBreed('Selle Français');
    const { flags } = runStream(profile, { rolls, seeds: [20281409, 20281410] });
    expect(misses(flags, [['hasTobiano', 0.5]], rolls, 0.3)).toEqual([]);
    expect(foalPairs(profile, 'TO_Tobiano', 'TO/to', 20281411)).toEqual(['TO/TO', 'TO/to', 'to/to']);
  });

  it('Menorquín horse: a W20 horse still has at most two white legs', () => {
    const { profile } = readBreed('Menorquín horse');
    const rng = seededRng(20281412);
    let most = 0;
    for (let i = 0; i < 20000; i++) {
      const genotype = { ...generateGenotype(profile, rng), [dominantWhite]: 'W20/w' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, rng);
      const { legMarkings } = generateMarkings(profile, colorName, rng, genotype, 'Mare');
      most = Math.max(most, Object.values(legMarkings).filter(marking => marking !== 'none').length);
    }
    expect(most).toBe(2);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
