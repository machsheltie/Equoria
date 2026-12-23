/**
 * Markings, modifiers and foals of the six breeds in breed color batch 2 (Equoria-5npvh, Equoria-drutd, Equoria-mf18a,
 * Equoria-60j2b, Equoria-dd3o3, Equoria-tk0zq), rolled through the real generators from the real seed files.
 *
 * Old contract -> new contract:
 *   rabicano: South German Coldblood 5%, Standardbred, Ukrainian Riding, Wielkopolski and Tuva horse 4% -> 0
 *   (Q-DESK-760). The Spanish Trotter keeps its 4% until the owner answers Q-DESK-1091 (its society admits all coats).
 *   Spanish Trotter: bare face 35% -> 40%, strip 16% -> 14%, blaze 13% -> 10%, each leg 35% -> 30% (Q-DESK-783 A).
 *   Tuva horse: bare face 55% -> 60%, star 22% -> 17%, each leg 20% -> 15% (Q-DESK-783 A).
 *   South German Coldblood: flaxen chestnuts 22.76 -> 27.18 in 100 horses (Q-DESK-682 B).
 *   South German Coldblood parents with roan no longer pass it on; the leopard gene still passes (Q-DESK-760).
 * Shares are hard-coded, never read from the seed. A tolerance is at least 4.2 sampling deviations of its own share.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { everyAllowedGenotype, foalPairs, misses, readBreed, rollMarkings } from './coatStreamSuite.mjs';

const rolls = 100000;

describe('breed color batch 2: markings and modifiers of new horses', () => {
  it.each([
    ['South German Coldblood', 0],
    ['Standardbred', 0],
    ['Ukrainian Riding', 0],
    ['Wielkopolski', 0],
    ['Spanish Trotter', 4],
    ['Tuva horse', 0],
  ])('%s: rabicano shows on %i in 100', (breed, percent) => {
    const counts = rollMarkings(readBreed(breed).profile, 20263001);
    expect(misses(counts, [['isRabicano', percent]], rolls, 0.4)).toEqual([]);
  });

  it.each([
    [
      'Spanish Trotter',
      [
        ['face none', 40],
        ['face star', 24],
        ['face strip', 14],
        ['face blaze', 10],
        ['face snip', 12],
        ['front left leg', 30],
        ['any leg', 75.99],
      ],
    ],
    [
      'Tuva horse',
      [
        ['face none', 60],
        ['face star', 17],
        ['face strip', 12],
        ['face blaze', 4],
        ['face snip', 7],
        ['front left leg', 15],
        ['any leg', 47.7994],
      ],
    ],
  ])('%s: less face and leg white', (breed, expected) => {
    const counts = rollMarkings(readBreed(breed).profile, 20263002);
    expect(misses(counts, expected, rolls, 0.7)).toEqual([]);
  });

  it('South German Coldblood: 27.18 in 100 horses are flaxen chestnuts', () => {
    const counts = rollMarkings(readBreed('South German Coldblood').profile, 20263003);
    expect(misses(counts, [['isFlaxen', 27.1814]], rolls, 0.6)).toEqual([]);
  });

  it('Standardbred: a W20 horse has fewer bare faces and legs, and is never a white horse', () => {
    const { profile } = readBreed('Standardbred');
    const plain = rollMarkings(profile, 20263004, { W_DominantWhite: { 'w/w': 1 } });
    const enhanced = rollMarkings(profile, 20263004, { W_DominantWhite: { 'W20/w': 1 } });
    expect(enhanced.get('face none')).toBeLessThan(plain.get('face none') * 0.95);
    expect(enhanced.get('any leg')).toBeGreaterThan(plain.get('any leg') * 1.02);
    const genotype = { ...generateGenotype(profile, seededRng(20263005)), W_DominantWhite: 'W20/w' };
    expect(calculateBreedPhenotype(genotype, profile, () => 0.5).isWhite).toBe(false);
  });

  it('Standardbred: W20 changes no coat name, on any genotype the seed allows', () => {
    const { profile } = readBreed('Standardbred');
    const named = genotype => {
      const { colorName, isGrey, isWhite } = calculateBreedPhenotype(genotype, profile, () => 0.5);
      return `${isGrey ? 'GREY' : colorName} ${isWhite}`;
    };
    const changed = everyAllowedGenotype(profile)
      .filter(genotype => genotype.W_DominantWhite === 'w/w')
      .flatMap(genotype =>
        ['W20/w', 'W20/W20']
          .filter(pair => named({ ...genotype, W_DominantWhite: pair }) !== named(genotype))
          .map(pair => [pair, named(genotype)]),
      );
    expect(changed).toEqual([]);
  });
});

describe('breed color batch 2: foals', () => {
  const foals = (breed, locus, pair) => foalPairs(readBreed(breed).profile, locus, pair, 20263006);

  it.each(['Standardbred', 'Wielkopolski', 'Tuva horse'])('%s: two cream carriers can have a Cremello foal', breed => {
    const { profile } = readBreed(breed);
    const rng = seededRng(20263007);
    const parent = { E_Extension: 'e/e', Cr_Cream: 'n/Cr' };
    const names = new Set();
    for (let i = 0; i < 400; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      names.add(calculateBreedPhenotype(foal, profile, () => 0.5).colorName);
    }
    expect([...names].filter(name => name.endsWith('Cremello'))).toEqual(['Cremello']);
  });

  it('South German Coldblood: two roan parents have no roan foal', () => {
    expect(foals('South German Coldblood', 'Rn_Roan', 'Rn/rn')).toEqual(['rn/rn']);
  });

  it('South German Coldblood: the leopard gene still passes on', () => {
    expect(foals('South German Coldblood', 'LP_LeopardComplex', 'LP/lp')).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
  });

  it('Standardbred: two W20 carriers pass W20 on', () => {
    expect(foals('Standardbred', 'W_DominantWhite', 'W20/w')).toEqual(['W20/W20', 'W20/w', 'w/w']);
  });
});
