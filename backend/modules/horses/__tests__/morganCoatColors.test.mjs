/**
 * Morgan coat colors follow the real breed (Equoria-svj33, owner ruling
 * 2026-12-07: "If it exists in the breed in real life, it exists in Equoria").
 *
 *   - Brown is one of the AMHA's recognized Morgan base colors: 6.28% of living
 *     registered Morgans (AMHA Registrar's Report, Jan/Feb 2024). Equoria's
 *     brown is seal brown, made by the At agouti token as for the Saddlebred,
 *     so a new Morgan can be seal brown and two seal brown Morgans can have a
 *     seal brown foal.
 *   - Wild bay exists in Morgans (owner ruling 2026-12-07, Equoria-z8jy4):
 *     a Bay shade rolled at birth, as for the American Saddlebred.
 *     Owner ruling Q-DESK-1098 (2026-12-23, "follow reality", Equoria-39078; authorises this change to an existing
 *     test): Wild Bay is one step rarer and Standard Bay takes its place. Old contract: 1 in 10 bays without A+
 *     (.085 to .115 of them, .032 to .043 of all horses without A+). New contract: 1 in 20 (.045 to .055, and .0169 to
 *     .0205). The new bounds are about 4 sampling deviations wide and narrower than the old ones.
 *     Owner ruling 2026-12-15 (Stacey, chat; authorises this change to an existing test): the Morgan also
 *     carries the wild bay allele A+ at the Abyssinian's rates (A+/A+ 0.0020, A+/A
 *     0.0120, A+/a 0.0323), so Wild Bay is also inherited and Wild Buckskin and Wild
 *     Perlino can roll. Old contract: "the A+ allele stays out of every breed until
 *     the genetics overhaul sets breed odds" (q313/q315, Equoria-7e379); the shade
 *     check below now counts only horses without A+.
 *   - Colors with no record in purebred Morgans never roll: champagne, pearl,
 *     mushroom, appaloosa, brindle and an all-white dominant white; and no
 *     Morgan carries tobiano or Sabino1 (0 of 465 Morgans, Avila et al. 2022).
 *
 * Drives the real generator, inheritance and color engine with the breed's
 * seed file profile and a seeded RNG.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Wild Bay is as rare as in the other bay breeds (Equoria-jjeol; owner ruling Q-DESK-1098 B, 2026-12-24: "Saddlebred
 * and Morgan starting horses become as rare in Wild Bay as other breeds"; it authorises changing this test).
 * Old contract: Wild Bay rolled as a birth shade of bay, 1 in 20 bays without A+, and A+ had the founder weights
 * A+/A+ .002, A+/A .012, A+/a .0323 (about 4.6% of new Morgans carried it). New contract, the one every other bay
 * breed follows (Equoria-j6cg4): no Wild Bay birth shade, and A+ is 1% of A/A and of A/a, with no A+/A+ founder
 * (about 0.55% of new Morgans carry it, about 0.9% of bay founders are Wild Bay). The other base colors go back to
 * their shares from before the wild bay allele was added. This replaces any Wild Bay line above.
 *
 * Base color coverage (the families this change moves; stream 20261224, 500,000 genotypes; measured over seeds
 * 20261224 and 1 to 7):
 *   family      founder share %   tolerance (points)   tolerance / sd   worst deviation (points)
 *   chestnut        32.000              0.3                 4.5                 0.137
 *   bay             41.376              0.3                 4.3                 0.112
 *   wild bay         0.376              0.045               5.2                 0.015
 *   seal brown       6.324              0.15                4.4                 0.061
 *   black           19.924              0.3                 5.3                 0.225
 * The Bay shade split is exact, not sampled (10,000 even steps of the roll).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Morgan.txt');
const rolls = 100000;

function sealBased(genotype) {
  const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti });
  return base.colorName === 'Standard Seal Brown';
}

describe('Morgan coat colors (Equoria-svj33)', () => {
  let profile;
  const colorCounts = new Map();
  // Colors of horses without the wild bay allele: none of them may be Wild Bay.
  const shadeRollCounts = new Map();
  let wildGeneCount = 0;
  let sealCount = 0;
  let tobianoCount = 0;
  let sabinoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Morgan.txt'));
    const rng = seededRng(20261207);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      colorCounts.set(phenotype.colorName, (colorCounts.get(phenotype.colorName) ?? 0) + 1);
      if (genotype.A_Agouti.includes('A+')) {
        wildGeneCount++;
      } else {
        shadeRollCounts.set(phenotype.colorName, (shadeRollCounts.get(phenotype.colorName) ?? 0) + 1);
      }
      if (sealBased(genotype)) {
        sealCount++;
      }
      if (phenotype.hasTobiano) {
        tobianoCount++;
      }
      if (phenotype.hasSabino) {
        sabinoCount++;
      }
    }
  });

  it('makes about as many new Morgans seal-based as the registry lists brown (6.28%)', () => {
    const share = sealCount / rolls;
    expect(share).toBeGreaterThan(0.055);
    expect(share).toBeLessThan(0.072);
  });

  it('rolls every Seal Brown shade', () => {
    for (const name of ['Standard Seal Brown', 'Dark Seal Brown', 'Light Seal Brown']) {
      expect([name, colorCounts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('two seal brown Morgans can have a seal brown foal', () => {
    const parent = { E_Extension: 'E/E', A_Agouti: 'At/At' };
    const foal = inheritColorGenotype(parent, parent, profile, () => 0.1);
    expect(foal.A_Agouti).toBe('At/At');
    expect(calculatePhenotype(foal).colorName).toBe('Standard Seal Brown');
  });

  it('never rolls Wild Bay as a birth shade of bay: it comes only from the A+ allele (Equoria-jjeol)', () => {
    expect(shadeRollCounts.get('Wild Bay') ?? 0).toBe(0);
    expect(colorCounts.get('Wild Bay') > 0).toBe(true);
  });

  it('splits plain bay exactly: no Wild Bay, and 3,000 Standard Bay in 10,000 (Equoria-jjeol)', () => {
    const steps = 10000;
    const counts = {};
    for (let i = 0; i < steps; i++) {
      const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
      counts[colorName] = (counts[colorName] ?? 0) + 1;
    }
    expect(counts).toEqual({
      'Standard Bay': 3000,
      'Mahogany Bay': 2000,
      'Blood Bay': 2000,
      'Golden Bay': 1000,
      'Copper Bay': 1000,
      'Honey Bay': 1000,
    });
  });

  it('carries the wild bay allele in about 0.55% of new Morgans, with Wild Buckskin and Wild Perlino', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.293,
      'A/a': 0.4059,
      'A/A': 0.14157,
      'A/At': 0.061,
      'At/At': 0.006,
      'At/a': 0.087,
      'A+/A': 0.00143,
      'A+/a': 0.0041,
    });
    expect(wildGeneCount / rolls).toBeGreaterThan(0.0045);
    expect(wildGeneCount / rolls).toBeLessThan(0.0066);
    expect(colorCounts.get('Wild Buckskin') > 0).toBe(true);
    const parent = { E_Extension: 'E/E', A_Agouti: 'A+/A+', Cr_Cream: 'Cr/Cr' };
    expect(calculatePhenotype(parent).colorName).toBe('Wild Perlino');
  });

  it('gives new Morgans the base color shares of the coverage table (Equoria-jjeol)', () => {
    const total = 500000;
    const rng = seededRng(20261224);
    const counts = {};
    for (let i = 0; i < total; i++) {
      const base = getBaseColor(generateGenotype(profile, rng));
      counts[base] = (counts[base] ?? 0) + 1;
    }
    // family: [founder share, tolerance], both as fractions of all new horses.
    const expected = {
      chestnut: [0.32, 0.003],
      bay: [0.41376, 0.003],
      wildBay: [0.00376, 0.00045],
      sealBrown: [0.06324, 0.0015],
      black: [0.19924, 0.003],
    };
    expect(Object.keys(counts).sort()).toEqual(Object.keys(expected).sort());
    for (const [family, [share, tolerance]] of Object.entries(expected)) {
      expect([family, Math.abs(counts[family] / total - share) <= tolerance]).toEqual([family, true]);
    }
  });

  it('never rolls a color the breed does not have', () => {
    const absent = [...colorCounts.keys()].filter(name =>
      /champagne|pearl|mushroom|dominant white|brindle|leopard|blanket|varnish|snowcap/i.test(name),
    );
    expect(absent).toEqual([]);
    expect(tobianoCount).toBe(0);
    expect(sabinoCount).toBe(0);
  });
});
// throwaway: run by name for Equoria-lvdh1
