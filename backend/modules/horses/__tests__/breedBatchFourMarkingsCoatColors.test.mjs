/**
 * Modifiers, patterns and foals of the six breeds in breed color batch 4 (Equoria-7ffk9, Equoria-tt8bz, Equoria-fxaht,
 * Equoria-mkas3, Equoria-gkjln, Equoria-gxyf1), rolled through the real generators from the real seed files.
 *
 * Old contract -> new contract:
 *   rabicano: Zangersheide and Zaniskari 4%, Selale 5% -> 0 (Q-DESK-760). The Spotted Saddle horse keeps its 6% and the
 *   Westphalian horse its 4% until the owner answers Q-DESK-1091.
 *   American Warmblood parents with W4, Zangersheide parents with sabino and Selale parents with tobiano no longer pass
 *   that gene on (Q-DESK-760). W22 still passes.
 *   Equoria-983tc (Q-DESK-682 B and 760, which authorise changing this test). Old contract: two Selale sabino carriers
 *   can have a sabino foal. New contract: Selale sabino is out, so their foals have none.
 *   Zangersheide cream, Spotted Saddle champagne and Westphalian tobiano: two carriers can have a two-copy foal
 *   (owner q428).
 * Shares are hard-coded, never read from the seed. A tolerance is at least 4.2 sampling deviations of its own share.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { everyAllowedGenotype, foalPairs, misses, readBreed, rollMarkings } from './coatStreamSuite.mjs';

const rolls = 100000;

/** Every coat name before the shade roll, gray set aside, that some genotype the seed allows can be. */
const coatsOf = breed => {
  const { profile } = readBreed(breed);
  return [
    ...new Set(
      everyAllowedGenotype(profile).map(genotype => calculatePhenotype({ ...genotype, G_Gray: 'g/g' }).colorName),
    ),
  ];
};
const withWord = (names, word) => names.filter(name => new RegExp(`\\b${word}\\b`).test(name));
const creamNames = /Palomino|Buckskin|Smoky|Cremello|Perlino|Cream/;

describe('breed color batch 4: modifiers of new horses', () => {
  it.each([
    ['Zangersheide', 0],
    ['Selale', 0],
    ['Zaniskari', 0],
    ['Spotted Saddle horse', 6],
    ['Westphalian horse', 4],
    ['American Warmblood', 5],
  ])('%s: rabicano shows on %i in 100', (breed, percent) => {
    const counts = rollMarkings(readBreed(breed).profile, 20263501);
    expect(misses(counts, [['isRabicano', percent]], rolls, 0.4)).toEqual([]);
  });
});

describe('breed color batch 4: the coats each gene gives', () => {
  it('Zangersheide has cream, but no dun and no champagne', () => {
    const names = coatsOf('Zangersheide');
    expect(names).toEqual(expect.arrayContaining(['Classic Palomino', 'Cremello']));
    expect([...withWord(names, 'Dun'), ...withWord(names, 'Grulla'), ...withWord(names, 'Champagne')]).toEqual([]);
  });

  it('Spotted Saddle horse has champagne, but no dun and no silver', () => {
    const names = coatsOf('Spotted Saddle horse');
    expect(names).toEqual(expect.arrayContaining(['Gold Champagne', 'Amber Champagne', 'Classic Champagne']));
    expect([...withWord(names, 'Dun'), ...withWord(names, 'Grulla'), ...withWord(names, 'Silver')]).toEqual([]);
  });

  it.each(['Selale', 'Zaniskari'])('%s has no cream coat', breed => {
    // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change). Old
    // contract: these breeds have no Sealskin. New contract: no breed has (sealskinIsGone.test.mjs).
    const names = coatsOf(breed);
    expect(names.length).toBeGreaterThan(3);
    expect(names.filter(name => creamNames.test(name))).toEqual([]);
  });

  it('Zaniskari still has dun', () => {
    expect(coatsOf('Zaniskari')).toEqual(expect.arrayContaining(['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun']));
  });

  it.each(['Spotted Saddle horse', 'Zangersheide', 'Westphalian horse'])('%s: tobiano changes no coat name', breed => {
    const { profile } = readBreed(breed);
    const named = genotype => {
      const { colorName, isGrey } = calculateBreedPhenotype(genotype, profile, () => 0.5);
      return isGrey ? 'GREY' : colorName;
    };
    const solid = everyAllowedGenotype(profile).filter(genotype => genotype.TO_Tobiano === 'to/to');
    expect(solid.length).toBeGreaterThan(0);
    const changed = solid.filter(genotype => named({ ...genotype, TO_Tobiano: 'TO/to' }) !== named(genotype));
    expect(changed).toEqual([]);
  });
});

describe('breed color batch 4: foals', () => {
  const foals = (breed, locus, pair) => foalPairs(readBreed(breed).profile, locus, pair, 20263502);

  it.each([
    ['Zangersheide', 'SB1_Sabino1', 'SB1/n', ['n/n']],
    ['Selale', 'TO_Tobiano', 'TO/to', ['to/to']],
    ['Selale', 'SB1_Sabino1', 'SB1/n', ['n/n']],
    ['American Warmblood', 'W_DominantWhite', 'W4/w', ['w/w']],
  ])('%s: two parents with a removed %s pair %s have no foal with it', (breed, locus, pair, met) => {
    expect(foals(breed, locus, pair)).toEqual(met);
  });

  it.each([
    ['American Warmblood', 'W_DominantWhite', 'W22/w', ['W22/w', 'w/w']],
    ['Westphalian horse', 'TO_Tobiano', 'TO/to', ['TO/TO', 'TO/to', 'to/to']],
    ['Spotted Saddle horse', 'Ch_Champagne', 'Ch/n', ['Ch/Ch', 'Ch/n', 'n/n']],
  ])('%s: two %s %s carriers still pass it on', (breed, locus, pair, met) => {
    expect(foals(breed, locus, pair)).toEqual(met);
  });

  it('Zangersheide: two cream carriers can have a Cremello foal', () => {
    const { profile } = readBreed('Zangersheide');
    const rng = seededRng(20263503);
    const parent = { E_Extension: 'e/e', Cr_Cream: 'n/Cr' };
    const names = new Set();
    for (let i = 0; i < 400; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      names.add(calculateBreedPhenotype(foal, profile, () => 0.5).colorName);
    }
    expect([...names].filter(name => name.endsWith('Cremello'))).toEqual(['Cremello']);
  });
});
