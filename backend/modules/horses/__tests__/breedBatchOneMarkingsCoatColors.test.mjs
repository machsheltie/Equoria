/**
 * Markings, modifiers and foals of the six breeds in breed color batch 1 (Equoria-25hex, Equoria-rpdov, Equoria-x5irg,
 * Equoria-xs9v1, Equoria-swxqo, Equoria-a44iv), rolled through the real generators from the real seed files.
 *
 * Old contract -> new contract:
 *   rabicano: Skyros and Pony Of The Americas 5%, Racking 6% -> 0 (Q-DESK-760). The Shetland pony keeps its 5% and the
 *   Tennessee Walking Horse its 6% until the owner answers Q-DESK-1091 (their societies allow it).
 *   The Hackney Pony keeps its 8% (owner 2026-12-22: the breed has rabicano).
 *   Skyros: bare face 55% -> 60%, strip 12% -> 7%, each leg 25% -> 20%, pangare 15% -> 20% (Q-DESK-682 B, Q-DESK-783 A).
 *   Racking and Tennessee Walking Horse parents with Splash White 1 no longer pass it on (Q-DESK-760).
 * Shares are hard-coded, never read from the seed. A tolerance is 4.2 sampling deviations of its own share.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { misses, readBreed } from './coatStreamSuite.mjs';

const rolls = 100000;

function rollMarkings(profile, seed, forced = {}) {
  const use = { ...profile, alleleWeights: { ...profile.alleleWeights, ...forced } };
  const rng = seededRng(seed);
  const counts = new Map();
  const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const { colorName } = calculateBreedPhenotype(genotype, use, rng);
    const { faceMarking, legMarkings, modifiers } = generateMarkings(use, colorName, rng, genotype, 'Mare');
    bump(`face ${faceMarking}`);
    if (legMarkings.frontLeft !== 'none') {
      bump('front left leg');
    }
    if (Object.values(legMarkings).some(marking => marking !== 'none')) {
      bump('any leg');
    }
    for (const [modifier, shows] of Object.entries(modifiers)) {
      if (shows === true) {
        bump(modifier);
      }
    }
  }
  return counts;
}

describe('breed color batch 1: markings and modifiers of new horses', () => {
  it.each([
    ['Hackney Pony', 8],
    ['Shetland pony', 5],
    ['Skyros Pony', 0],
    ['Pony Of The Americas', 0],
    ['Racking', 0],
    ['Tennessee Walking Horse', 6],
  ])('%s: rabicano shows on %i in 100', (breed, percent) => {
    const counts = rollMarkings(readBreed(breed).profile, 20262301);
    expect(misses(counts, [['isRabicano', percent]], rolls, 0.4)).toEqual([]);
  });

  it('Skyros Pony: less face and leg white, more pangare', () => {
    const counts = rollMarkings(readBreed('Skyros Pony').profile, 20262302);
    const expected = [
      ['face none', 60],
      ['face star', 20],
      ['face strip', 7],
      ['face blaze', 5],
      ['face snip', 8],
      ['front left leg', 20],
      ['any leg', 59.04],
      ['hasPangare', 20],
    ];
    expect(misses(counts, expected, rolls, 0.7)).toEqual([]);
  });

  it.each(['Shetland pony', 'Pony Of The Americas', 'Tennessee Walking Horse'])(
    '%s: a W20 horse has fewer bare faces and legs, and is never a white horse',
    breed => {
      const { profile } = readBreed(breed);
      const plain = rollMarkings(profile, 20262303, { W_DominantWhite: { 'w/w': 1 } });
      const enhanced = rollMarkings(profile, 20262303, { W_DominantWhite: { 'W20/w': 1 } });
      expect(enhanced.get('face none')).toBeLessThan(plain.get('face none') * 0.95);
      expect(enhanced.get('any leg')).toBeGreaterThan(plain.get('any leg') * 1.02);
      const genotype = { ...generateGenotype(profile, seededRng(20262304)), W_DominantWhite: 'W20/w' };
      expect(calculateBreedPhenotype(genotype, profile, () => 0.5).isWhite).toBe(false);
    },
  );
});

describe('breed color batch 1: foals', () => {
  const foals = (breed, locus, pair) => {
    const { profile } = readBreed(breed);
    const rng = seededRng(20262305);
    const parent = { [locus]: pair };
    const met = new Set();
    for (let i = 0; i < 400; i++) {
      met.add(inheritColorGenotype(parent, parent, profile, rng)[locus]);
    }
    return [...met].sort();
  };

  it.each(['Racking', 'Tennessee Walking Horse'])('%s: a splash parent no longer passes splash on', breed => {
    expect(foals(breed, 'SW_SplashWhite', 'SW1/n')).toEqual(['n/n']);
  });

  it.each(['Shetland pony', 'Tennessee Walking Horse'])('%s: two frame parents never have a two-copy foal', breed => {
    expect(foals(breed, 'O_FrameOvero', 'O/n')).toEqual(['O/n', 'n/n']);
  });

  it.each([
    ['Hackney Pony', 'SB1_Sabino1', 'SB1/n', ['SB1/SB1', 'SB1/n', 'n/n']],
    ['Shetland pony', 'SB1_Sabino1', 'SB1/n', ['SB1/SB1', 'SB1/n', 'n/n']],
    ['Shetland pony', 'SW_SplashWhite', 'SW1/n', ['SW1/SW1', 'SW1/n', 'n/n']],
    ['Shetland pony', 'W_DominantWhite', 'W20/w', ['W20/W20', 'W20/w', 'w/w']],
    ['Pony Of The Americas', 'W_DominantWhite', 'W20/w', ['W20/W20', 'W20/w', 'w/w']],
    ['Pony Of The Americas', 'Z_Silver', 'Z/n', ['Z/Z', 'Z/n', 'n/n']],
    ['Tennessee Walking Horse', 'W_DominantWhite', 'W20/w', ['W20/W20', 'W20/w', 'w/w']],
    ['Tennessee Walking Horse', 'Z_Silver', 'Z/n', ['Z/Z', 'Z/n', 'n/n']],
    ['Racking', 'Ch_Champagne', 'Ch/n', ['Ch/Ch', 'Ch/n', 'n/n']],
  ])('%s: two %s carriers (%s) pass the new gene on', (breed, locus, pair, expected) => {
    expect(foals(breed, locus, pair)).toEqual(expected);
  });
});
