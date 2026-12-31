/**
 * Castillonnais founders (Equoria-al5q2). IFCE V5-2026 pp. 10, 18 governs
 * the palette and trim. The game keeps the prior relative weights among
 * eligible founders, independent of the survey counts on p. 26.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateMarkings, inheritMarkings } from '../services/markingGenerationService.mjs';

const file = new URL('../../../data/breeds/Castillonnais.txt', import.meta.url);
const { profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Castillonnais.txt');

// 10.8 / 90 of the eligible Agouti weight rolls Seal Brown. Old contract: three
// Bay shades and seven seal browns. New contract (Equoria-j6cg4): every Bay shade, Wild Bay and six seal browns.
const shadeTolerance = 0.15;
const coatTargets = {
  // Blood, Copper and Honey join at 12, 9 and 5 in a hundred; the three researched shades (0.15 / 0.35 / 0.50) keep
  // their proportions in the other 74, and Wild Bay is one part in a hundred of the A/A and A/a horses.
  'Standard Bay': 22.6055,
  'Mahogany Bay': 32.2936,
  'Golden Bay': 9.6881,
  'Blood Bay': 10.4736,
  'Copper Bay': 7.8552,
  'Honey Bay': 4.364,
  'Wild Bay': 0.72,
  'Standard Seal Brown': 12 / 6,
  'Light Seal Brown': 12 / 6,
  'Dark Seal Brown': 12 / 6,
  'Black Seal Brown': 12 / 6,
  'Mahogany Seal Brown': 12 / 6,
  'Chocolate Seal Brown': 12 / 6,
};

const markedLegs = markings => Object.values(markings.legMarkings).filter(mark => mark !== 'none');

describe('Castillonnais coat and ordinary white (Equoria-al5q2)', () => {
  it('removes only the two ineligible founder pairs and keeps their carriers', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/e': 0.3814, 'E/E': 0.6186 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'A/a': 0.396,
      'A/A': 0.3168,
      'A/At': 0.16,
      'At/At': 0.02,
      'At/a': 0.1,
      'A+/A': 0.0032,
      'A+/a': 0.004,
    });
    expect(profile.allowedAlleles.E_Extension).toContain('e/e');
    expect(profile.allowedAlleles.A_Agouti).toContain('a/a');
    expect(profile.disallowedCombinations).toEqual({});
    // The researched 0.15 / 0.35 / 0.50 keep their proportions in the 0.74 the three added shades leave.
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.111,
      standard: 0.259,
      dark: 0.37,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
  });

  it('keeps shade tolerances below the shift from a 0.05 change in any one weight', () => {
    for (const [family, percent] of Object.entries({ Bay: 88, 'Seal Brown': 12 })) {
      const weights = Object.values(profile.shadeBias[family]);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      for (const weight of weights) {
        for (const delta of [-0.05, 0.05]) {
          const shift = percent * Math.abs((weight + delta) / (total + delta) - weight / total);
          expect(shift).toBeGreaterThan(shadeTolerance);
        }
      }
    }
  });

  it('rolls only the weighted Bay and Seal Brown shades, a star and up to one coronet', () => {
    // Raised from 100,000 (Equoria-j6cg4): 0.15 is now 4 sampling deviations of the largest share.
    const rolls = 1400000;
    const genotypeRng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    const markingRng = seededRng(20261213);
    const counts = {};
    let stars = 0;
    let coronets = 0;
    let outsideTrim = 0;
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const { colorName } = calculateBreedPhenotype(genotype, profile, shadeRng);
      counts[colorName] = (counts[colorName] ?? 0) + 1;
      const markings = generateMarkings(profile, colorName, markingRng, genotype);
      const legs = markedLegs(markings);
      if (markings.faceMarking === 'star') {
        stars++;
      } else if (markings.faceMarking !== 'none') {
        outsideTrim++;
      }
      if (legs.length === 1 && legs[0] === 'coronet') {
        coronets++;
      } else if (legs.length > 0) {
        outsideTrim++;
      }
    }
    expect(Object.keys(counts).sort()).toEqual(Object.keys(coatTargets).sort());
    for (const [name, percent] of Object.entries(coatTargets)) {
      // A 0.05 weight change moves even the smallest Seal Brown shade by > 0.48 points.
      expect(Math.abs((counts[name] / rolls) * 100 - percent)).toBeLessThan(shadeTolerance);
    }
    expect(outsideTrim).toBe(0);
    expect(Math.abs(stars / rolls - 0.22)).toBeLessThan(0.0025);
    expect(Math.abs(coronets / rolls - (1 - 0.905 ** 4))).toBeLessThan(0.0025);
  }, 300000);

  it.each([
    ['E/e', 'e/e', /^(Standard|Red|Light|Golden|Dark|Liver) Chestnut$/],
    ['E/E', 'E/E', /^(Nonfading|Fading) Black$/],
  ])(
    'allows a pair of %s, A/a carriers to produce %s, a/a (%s), in any shade of that color',
    (extension, inherited, coat) => {
      const carrier = { E_Extension: extension, A_Agouti: 'A/a' };
      const foal = inheritColorGenotype(carrier, { ...carrier }, profile, () => 0.75);
      expect(foal).toMatchObject({ E_Extension: inherited, A_Agouti: 'a/a' });
      expect(calculateBreedPhenotype(foal, profile).colorName).toMatch(coat);
    },
  );

  it('caps both fresh foal markings and marks inherited on different legs', () => {
    const fresh = inheritMarkings(null, null, profile, 'Standard Bay', () => 0);
    expect(markedLegs(fresh)).toEqual(['coronet']);
    const sire = { legMarkings: { frontLeft: 'coronet' } };
    const dam = { legMarkings: { hindRight: 'coronet' } };
    const inherited = inheritMarkings(sire, dam, profile, 'Standard Bay', () => 0.3);
    expect(markedLegs(inherited)).toEqual(['coronet']);
  });
});
// throwaway: run by name for Equoria-lvdh1
