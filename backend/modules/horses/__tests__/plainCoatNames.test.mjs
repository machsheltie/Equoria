/**
 * The typed name rules of plainCoatNames.mjs against the game's own namer (Equoria-dklvd.3). The coat tests check every horse
 * they name with these rules, so the rules must give the namer's names: none missing, none too many.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { noteWrongPlainName, plainNamesFor } from './plainCoatNames.mjs';

const pairs = {
  E_Extension: ['E/E', 'E/e', 'e/e'],
  A_Agouti: ['A/A', 'A/a', 'A/At', 'At/At', 'At/a', 'a/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'],
  D_Dun: ['D/nd2', 'D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  Rn_Roan: ['rn/rn', 'Rn/rn'],
  G_Gray: ['g/g', 'G/g', 'G/G'],
  W_DominantWhite: ['w/w', 'W4/w'],
};
const everyGenotype = Object.entries(pairs).reduce(
  (made, [locus, choices]) => made.flatMap(genes => choices.map(pair => ({ ...genes, [locus]: pair }))),
  [{}],
);
const namesPerGenotype = 300;

describe('the plain coat names the coat tests check horses with', () => {
  // This breed has a shade list for every plain family, and for every Dun and Roan form.
  const { profile } = readBreed('Orlov-Rostopchin');

  it('are the names the game gives: every one of them, and no other', () => {
    expect(everyGenotype).toHaveLength(3 * 10 * 5 * 2 * 3 * 2);
    const rng = seededRng(20261231700);
    const wrong = new Set();
    const seen = new Map();
    for (const genotype of everyGenotype) {
      const expected = [...plainNamesFor(genotype)].sort().join(', ');
      const given = seen.get(expected) ?? new Set();
      for (let i = 0; i < namesPerGenotype; i++) {
        const { colorName } = calculateBreedPhenotype(genotype, profile, rng);
        given.add(colorName);
        noteWrongPlainName(wrong, genotype, colorName);
      }
      seen.set(expected, given);
    }
    expect([...wrong]).toEqual([]);
    // Five plain families, their Dun and Roan forms, the greys and the dominant white.
    expect(seen.size).toBeGreaterThan(15);
    expect([...seen.values()].map(given => [...given].sort().join(', '))).toEqual([...seen.keys()]);
  });

  it('show a horse that has the name of another color, and refuse a horse with a Cream', () => {
    const black = { ...everyGenotype[0], A_Agouti: 'a/a', D_Dun: 'nd2/nd2' };
    const wrong = new Set();
    noteWrongPlainName(wrong, black, 'Fading Black');
    expect([...wrong]).toEqual([]);
    noteWrongPlainName(wrong, black, 'Standard Bay');
    noteWrongPlainName(wrong, { ...black, E_Extension: 'e/e' }, 'Fading Black');
    expect(wrong.size).toBe(2);
    expect(() => plainNamesFor({ ...black, Cr_Cream: 'n/Cr' })).toThrow('not a plain coat');
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
