/**
 * Sparse mane and tail (owner rulings Q-DESK-552 A 2026-12-09 and Q-DESK-830 A
 * 2026-12-17, Equoria-41k97; q338: a visible feature, not a coat color).
 *
 * New horses of the five spotted breeds get the feature at random, about 1 in 4,
 * rolled independently (never inherited). No other breed ever gets it. Pure
 * generator, seeded rolls; the real creation paths are in
 * sparseManeAndTail.integration.test.mjs.
 */
import { describe, it, expect } from '@jest/globals';
import { generateMarkings, inheritMarkings } from '../services/markingGenerationService.mjs';
import { sparseManeTailBreeds } from '../services/sparseManeTail.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const spottedBreeds = ['Appaloosa', 'AraAppaloosa', 'Knabstrupper', 'Colorado Ranger', 'British Spotted Pony'];
const draws = 2000;
const rate = 0.25;
// 4 standard deviations of a binomial(2000, 0.25): about 78 horses.
const bound = 4 * Math.sqrt(draws * rate * (1 - rate));

describe('sparse mane and tail (Equoria-41k97)', () => {
  it('the spotted breed list is exactly the five owner-ruled breeds', () => {
    expect([...sparseManeTailBreeds].sort()).toEqual([...spottedBreeds].sort());
  });

  it.each(spottedBreeds)('%s founders get it about 1 in 4 (within 4 sd)', breed => {
    const rng = seededRng(41001 + breed.length);
    let count = 0;
    for (let i = 0; i < draws; i++) {
      const markings = generateMarkings(null, 'Bay', rng, null, 'Mare', breed);
      expect(typeof markings.advancedMarkings.sparseManeTailPresent).toBe('boolean');
      if (markings.advancedMarkings.sparseManeTailPresent) {
        count++;
      }
    }
    expect(Math.abs(count - draws * rate)).toBeLessThan(bound);
  });

  it.each(spottedBreeds)('%s foals roll it independently of their parents (4 sd)', breed => {
    const rng = seededRng(41101 + breed.length);
    const parent = {
      faceMarking: 'star',
      legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
      advancedMarkings: { sparseManeTailPresent: true },
      modifiers: {},
    };
    let count = 0;
    for (let i = 0; i < draws; i++) {
      const foal = inheritMarkings(parent, parent, null, 'Bay', rng, null, {}, breed);
      if (foal.advancedMarkings.sparseManeTailPresent) {
        count++;
      }
    }
    // Both parents have it: inheriting would give nearly every foal the feature.
    expect(Math.abs(count - draws * rate)).toBeLessThan(bound);
  });

  it('a foal of parents with no markings falls back to the same roll', () => {
    const rng = seededRng(41201);
    let count = 0;
    for (let i = 0; i < draws; i++) {
      const foal = inheritMarkings(null, null, null, 'Bay', rng, null, {}, 'Appaloosa');
      if (foal.advancedMarkings.sparseManeTailPresent) {
        count++;
      }
    }
    expect(Math.abs(count - draws * rate)).toBeLessThan(bound);
  });

  it('no other breed ever gets it, as a founder or a foal, even from parents that have it', () => {
    const rng = seededRng(41301);
    const parent = { advancedMarkings: { sparseManeTailPresent: true }, modifiers: {} };
    for (const breed of ['Thoroughbred', 'Spotted Saddle horse', 'Morgan USA', null, undefined]) {
      for (let i = 0; i < 1500; i++) {
        const founder = generateMarkings(null, 'Bay', rng, null, 'Mare', breed);
        expect(founder.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
        const foal = inheritMarkings(parent, parent, null, 'Bay', rng, null, {}, breed);
        expect(foal.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
      }
    }
  });

  it('draws the roll last, so every other marking is unchanged for the same seed', () => {
    const withBreed = generateMarkings(null, 'Bay', seededRng(77), null, 'Mare', 'Appaloosa');
    const without = generateMarkings(null, 'Bay', seededRng(77), null, 'Mare');
    const { sparseManeTailPresent, ...otherAdvanced } = withBreed.advancedMarkings;
    expect(typeof sparseManeTailPresent).toBe('boolean');
    expect({ ...withBreed, advancedMarkings: otherAdvanced }).toEqual(without);
  });
});
