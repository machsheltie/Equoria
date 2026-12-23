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
 *     a Bay shade rolled at birth, as for the American Saddlebred, so 1 in 10
 *     new Morgan bays (about 1 in 27 new Morgans) is Wild Bay.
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
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { familyShadeNames } from '../services/coatColorNaming.mjs';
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
  // Colors of horses without the wild bay allele: their Wild Bay comes only from the shade roll.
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

  it('rolls Wild Bay as a birth shade of bay, 1 in 10 Morgan bays without A+ (Equoria-7e379)', () => {
    const bayNames = new Set(Object.values(familyShadeNames.Bay));
    const bays = [...shadeRollCounts].filter(([name]) => bayNames.has(name)).reduce((sum, [, n]) => sum + n, 0);
    const wild = shadeRollCounts.get('Wild Bay') ?? 0;
    const withoutA = rolls - wildGeneCount;
    expect(wild / bays).toBeGreaterThan(0.085);
    expect(wild / bays).toBeLessThan(0.115);
    expect(wild / withoutA).toBeGreaterThan(0.032);
    expect(wild / withoutA).toBeLessThan(0.043);
  });

  it('carries the wild bay allele in about 4.6% of new Morgans, with Wild Buckskin and Wild Perlino (2026-12-15)', () => {
    expect(wildGeneCount / rolls).toBeGreaterThan(0.04);
    expect(wildGeneCount / rolls).toBeLessThan(0.052);
    expect(colorCounts.get('Wild Buckskin') > 0).toBe(true);
    const parent = { E_Extension: 'E/E', A_Agouti: 'A+/A+', Cr_Cream: 'Cr/Cr' };
    expect(calculatePhenotype(parent).colorName).toBe('Wild Perlino');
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
