/**
 * Adaev Wild Bay and base colors (Equoria-g3xl4).
 *
 * Owner ruling Q-DESK-1133 A (2026-12-24): "yes, make Wild Bay as rare in Adaev starting horses as in other breeds."
 * It replaces only the Wild Bay part of Q-DESK-941 A. Old contract: Wild Bay was one of seven equal birth shades of bay,
 * and the wild bay allele A+ had the founder weights A+/A+ .002, A+/A .012, A+/a .0323, with every other agouti weight
 * scaled down to make room. New contract, the one every other bay breed follows (Equoria-j6cg4): Bay has no Wild Bay
 * birth shade, and A+ is 1% of A/A and of A/a with no A+/A+ founder. The other agouti weights are the breed's own from
 * before A+ was added. The allowed pairs do not change, so a living horse keeps its genes and still passes them on.
 *
 * Base color coverage (the families this change moves; stream 20261224, 500,000 genotypes):
 *   family      founder share %   tolerance (points)   tolerance / sd
 *   chestnut        25.000              0.3                 4.9
 *   bay             48.186              0.3                 4.2
 *   wild bay         0.414              0.045               5.0
 *   seal brown       7.650              0.16                4.3
 *   black           18.750              0.3                 5.4
 *
 * Drives the real generator and color engine with the breed's real seed file and a seeded RNG; nothing is mocked.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const { profile } = readBreed('Adaev');

const founders = 500000;
// family: [founder share, tolerance], both as fractions of all new horses.
const baseColors = {
  chestnut: [0.25, 0.003],
  bay: [0.48186, 0.003],
  wildBay: [0.00414, 0.00045],
  sealBrown: [0.0765, 0.0016],
  black: [0.1875, 0.003],
};

/** Every name one genotype can get: the shade roll walked in even steps, never drawn. */
function namesOf(genotype, steps) {
  const counts = {};
  for (let i = 0; i < steps; i++) {
    const { colorName } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
    counts[colorName] = (counts[colorName] ?? 0) + 1;
  }
  return counts;
}

describe('Adaev Wild Bay comes only from the wild bay gene (Equoria-g3xl4, Q-DESK-1133 A)', () => {
  it('gives the wild bay gene the founder weights every other bay breed has', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.19008,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.00192,
      'A+/a': 0.0036,
    });
  });

  it('still allows every wild bay pair, so living horses keep and pass on their genes', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/A',
      'A+/a',
    ]);
  });

  it('gives the six bays one equal weight and Wild Bay no birth shade', () => {
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.167,
      standard: 0.167,
      dark: 0.167,
      honey: 0.167,
      copper: 0.167,
      blood: 0.167,
    });
  });

  it('splits plain bay in six equal parts of 10,000 even steps, with no Wild Bay', () => {
    expect(namesOf({ E_Extension: 'E/e', A_Agouti: 'A/a' }, 10000)).toEqual({
      'Golden Bay': 1667,
      'Standard Bay': 1666,
      'Mahogany Bay': 1667,
      'Honey Bay': 1667,
      'Copper Bay': 1666,
      'Blood Bay': 1667,
    });
  });

  it.each(['A+/A+', 'A+/A', 'A+/a'])('names every plain %s bay Wild Bay', pair => {
    expect(namesOf({ E_Extension: 'E/e', A_Agouti: pair }, 100)).toEqual({ 'Wild Bay': 100 });
  });

  it('gives no horse without the gene a Wild name, over every allowed coat the breed can carry', () => {
    const { E_Extension, A_Agouti, Cr_Cream, D_Dun, G_Gray, Rn_Roan } = profile.allowedAlleles;
    const plainPairs = A_Agouti.filter(pair => !pair.includes('A+'));
    expect(plainPairs).toHaveLength(6);
    const wild = [];
    let coats = 0;
    for (const extension of E_Extension) {
      for (const agouti of plainPairs) {
        for (const cream of Cr_Cream) {
          for (const dun of D_Dun) {
            for (const gray of G_Gray) {
              for (const roan of Rn_Roan) {
                const genotype = {
                  E_Extension: extension,
                  A_Agouti: agouti,
                  Cr_Cream: cream,
                  D_Dun: dun,
                  G_Gray: gray,
                  Rn_Roan: roan,
                };
                coats += 1;
                // 42 steps land in every shade: no table has a shade under a seventh.
                wild.push(...Object.keys(namesOf(genotype, 42)).filter(name => /wild/i.test(name)));
              }
            }
          }
        }
      }
    }
    expect(coats).toBe(1944);
    expect(wild).toEqual([]);
  });

  it('gives new Adaevs the base color shares of the coverage table', () => {
    const rng = seededRng(20261224);
    const counts = {};
    for (let i = 0; i < founders; i++) {
      const base = getBaseColor(generateGenotype(profile, rng));
      counts[base] = (counts[base] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(Object.keys(baseColors).sort());
    for (const [family, [share, tolerance]] of Object.entries(baseColors)) {
      expect([family, Math.abs(counts[family] / founders - share) <= tolerance]).toEqual([family, true]);
    }
  });

  it('allows each share at least 4 standard deviations of sampling noise', () => {
    const tooTight = Object.entries(baseColors).filter(
      ([, [share, tolerance]]) => tolerance / Math.sqrt((share * (1 - share)) / 500000) < 4,
    );
    expect(tooTight).toEqual([]);
  });
});
