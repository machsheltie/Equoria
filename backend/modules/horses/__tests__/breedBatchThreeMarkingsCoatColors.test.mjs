/**
 * Markings, modifiers and foals of five breeds in breed color batch 3 (Equoria-tdkbo Rocky Mountain, Equoria-s10kg
 * Senner, Equoria-hea6s Warlander, Equoria-718a9 Spiti Horse, Equoria-r1hmx Spanish Jennet), rolled through the real
 * generators from the real seed files. The American Saddlebred is in saddlebredW22Founders.test.mjs.
 *
 * Old contract -> new contract:
 *   rabicano: Rocky Mountain 5%, Senner and Spiti Horse 4% -> 0 (Q-DESK-760). Warlander keeps its 4% and the Spanish
 *   Jennet its 5% (Q-DESK-1091 A).
 *   Spiti Horse: bare face 55% -> 60%, star 22% -> 20%, strip 12% -> 10%, blaze 4% -> 3%; leg white stays
 *   (Q-DESK-783 A).
 *   Senner parents with dun no longer pass it on (Q-DESK-760).
 *   Rocky Mountain, Warlander and Spanish Jennet can carry dun and pass it on (Q-DESK-681 A).
 * Shares are hard-coded, never read from the seed. A tolerance is at least 4.2 sampling deviations of its own share.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { everyAllowedGenotype, foalPairs, misses, readBreed, rollMarkings } from './coatStreamSuite.mjs';

const rolls = 100000;
const nameOf = (genotype, profile) => calculateBreedPhenotype(genotype, profile, () => 0.5).colorName;

/** Every coat name met in 400 foals of two parents of the same genotype. */
function foalNames(profile, parent, seed) {
  const rng = seededRng(seed);
  const names = new Set();
  for (let i = 0; i < 400; i++) {
    names.add(nameOf(inheritColorGenotype(parent, parent, profile, rng), profile));
  }
  return [...names];
}

/** Every allowed genotype whose coat name changes when `locus` goes from `plain` to one of `pairs`. */
function renamedBy(profile, locus, plain, pairs, only = () => true) {
  const look = genotype => {
    const { isGrey, isWhite } = calculateBreedPhenotype(genotype, profile, () => 0.5);
    return `${isGrey ? 'GREY' : nameOf(genotype, profile)} ${isWhite}`;
  };
  return everyAllowedGenotype(profile)
    .filter(genotype => genotype[locus] === plain && only(genotype))
    .flatMap(genotype =>
      pairs.filter(pair => look({ ...genotype, [locus]: pair }) !== look(genotype)).map(pair => [pair, look(genotype)]),
    );
}

describe('breed color batch 3: markings and modifiers of new horses', () => {
  it.each([
    ['Rocky Mountain', 0],
    ['Senner', 0],
    ['Warlander', 4],
    ['Spiti Horse', 0],
    ['Spanish Jennet', 5],
  ])('%s: rabicano shows on %i in 100', (breed, percent) => {
    const counts = rollMarkings(readBreed(breed).profile, 20263151);
    expect(misses(counts, [['isRabicano', percent]], rolls, 0.4)).toEqual([]);
  });

  it('Spiti Horse: less face white, and leg white as before', () => {
    const counts = rollMarkings(readBreed('Spiti Horse').profile, 20263152);
    const expected = [
      ['face none', 60],
      ['face star', 20],
      ['face strip', 10],
      ['face blaze', 3],
      ['face snip', 7],
      ['front left leg', 20],
      ['any leg', 59.04],
    ];
    expect(misses(counts, expected, rolls, 0.7)).toEqual([]);
  });

  it('Rocky Mountain: a W20 horse has fewer bare faces and legs', () => {
    const { profile } = readBreed('Rocky Mountain');
    const plain = rollMarkings(profile, 20263153, { W_DominantWhite: { 'w/w': 1 } });
    const enhanced = rollMarkings(profile, 20263153, { W_DominantWhite: { 'W20/w': 1 } });
    expect(enhanced.get('face none')).toBeLessThan(plain.get('face none') * 0.95);
    expect(enhanced.get('any leg')).toBeGreaterThan(plain.get('any leg') * 1.02);
  });

  it('Rocky Mountain: W20 changes no coat name and makes no white horse, on any genotype the seed allows', () => {
    const { profile } = readBreed('Rocky Mountain');
    expect(profile.allowedAlleles.W_DominantWhite).toContain('W20/w');
    expect(renamedBy(profile, 'W_DominantWhite', 'w/w', ['W20/w', 'W20/W20'])).toEqual([]);
  });

  it('Rocky Mountain: silver never shows on a chestnut base, and always shows on a black one', () => {
    const { profile } = readBreed('Rocky Mountain');
    const chestnut = genotype => genotype.E_Extension === 'e/e';
    expect(renamedBy(profile, 'Z_Silver', 'n/n', ['Z/n', 'Z/Z'], chestnut)).toEqual([]);
    expect(nameOf({ E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n' }, profile)).toBe('Silver Black');
  });

  // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: a
  // founder has at most one Pearl, so it shows only with cream. New contract: a founder can have two, and two show alone.
  it('Warlander: a founder with one Pearl shows it only with cream, one with two always shows them', () => {
    const { profile } = readBreed('Warlander');
    const pearls = everyAllowedGenotype(profile).filter(genotype => nameOf(genotype, profile).includes('Pearl'));
    expect(pearls.length).toBeGreaterThan(0);
    expect(pearls.filter(genotype => genotype.Cr_Cream === 'n/n' && genotype.Prl_Pearl !== 'prl/prl')).toEqual([]);
    const two = everyAllowedGenotype(profile).filter(genotype => genotype.Prl_Pearl === 'prl/prl');
    expect(two.length).toBeGreaterThan(0);
    const other = two.filter(genotype => genotype.Cr_Cream === 'n/n' && !nameOf(genotype, profile).includes('Pearl'));
    expect(other.filter(genotype => genotype.G_Gray === 'g/g')).toEqual([]);
  });

  it('Warlander: cream with dun has its own names', () => {
    const { profile } = readBreed('Warlander');
    const both = { Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' };
    const named = [
      { E_Extension: 'e/e' },
      { E_Extension: 'E/e', A_Agouti: 'A/a' },
      { E_Extension: 'E/e', A_Agouti: 'a/a' },
      { E_Extension: 'E/e', A_Agouti: 'At/a' },
    ].map(base => nameOf({ ...base, ...both }, profile));
    expect(named).toEqual(['Dunalino', 'Dunskin', 'Smoky Grulla', 'Seal Brown Dunskin']);
  });

  it('Spanish Jennet: no genotype the seed allows is gray or classic roan', () => {
    const { profile } = readBreed('Spanish Jennet');
    const shown = everyAllowedGenotype(profile).filter(genotype => {
      const { isGrey, isRoan } = calculateBreedPhenotype(genotype, profile, () => 0.5);
      return isGrey || isRoan;
    });
    expect(shown).toEqual([]);
  });

  it.each(['Senner', 'Spiti Horse'])('%s: carries no cream, so no cream coat', breed => {
    // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change). Old
    // contract: these breeds have no Sealskin table. New contract: no breed has (sealskinIsGone.test.mjs).
    const { profile } = readBreed(breed);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
  });
});

describe('breed color batch 3: foals', () => {
  const foals = (breed, locus, pair) => foalPairs(readBreed(breed).profile, locus, pair, 20263154);
  const base = { E_Extension: 'E/e', A_Agouti: 'A/a' };

  it('Senner: two dun parents have no dun foal', () => {
    expect(foals('Senner', 'D_Dun', 'D/nd1')).toEqual(['nd1/nd1']);
    const { profile } = readBreed('Senner');
    const names = foalNames(profile, { ...base, D_Dun: 'D/nd1' }, 20263155);
    expect(names.filter(name => /Dun|Grulla/.test(name))).toEqual([]);
  });

  it.each(['Rocky Mountain', 'Warlander', 'Spanish Jennet'])('%s: two dun carriers pass dun on', breed => {
    expect(foals(breed, 'D_Dun', 'D/nd2')).toEqual(['D/D', 'D/nd2', 'nd2/nd2']);
    const { profile } = readBreed(breed);
    const names = foalNames(profile, { ...base, D_Dun: 'D/nd2' }, 20263156);
    expect(names).toEqual(expect.arrayContaining(['Bay Dun', 'Grulla', 'Red Dun']));
  });

  it.each(['Rocky Mountain', 'Warlander', 'Spanish Jennet'])(
    '%s: two cream carriers can have a Cremello foal',
    breed => {
      const names = foalNames(readBreed(breed).profile, { E_Extension: 'e/e', Cr_Cream: 'n/Cr' }, 20263157);
      expect(names.filter(name => name.endsWith('Cremello'))).toEqual(['Cremello']);
    },
  );

  it('Rocky Mountain: champagne and W20 pass on', () => {
    expect(foals('Rocky Mountain', 'Ch_Champagne', 'Ch/n')).toEqual(['Ch/Ch', 'Ch/n', 'n/n']);
    expect(foals('Rocky Mountain', 'W_DominantWhite', 'W20/w')).toEqual(['W20/W20', 'W20/w', 'w/w']);
  });

  it('Warlander: two pearl carriers can have a pearl foal without cream, dun or not', () => {
    const { profile } = readBreed('Warlander');
    const names = foalNames(profile, { E_Extension: 'e/e', Prl_Pearl: 'n/prl', D_Dun: 'D/nd2' }, 20263158);
    expect(names).toEqual(expect.arrayContaining(['Chestnut Pearl', 'Chestnut Pearl Dun']));
  });
});
