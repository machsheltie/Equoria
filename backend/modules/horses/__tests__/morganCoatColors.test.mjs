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
 *     the A+ agouti token, about 1 in 100 new Morgans, and two wild bay
 *     Morgans can have a wild bay foal.
 *   - Colors with no record in purebred Morgans never roll: champagne, pearl,
 *     mushroom, appaloosa, brindle and an all-white dominant white; and no
 *     Morgan carries tobiano or Sabino1 (0 of 465 Morgans, Avila et al. 2022).
 *
 * Drives the real generator, inheritance and color engine with the breed's
 * seed file profile and a seeded RNG.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Morgan USA.txt');
const rolls = 100000;

function sealBased(genotype) {
  const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti });
  return base.colorName === 'Standard Seal Brown';
}

function wildBased(genotype) {
  const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti });
  return base.colorName === 'Wild Bay';
}

describe('Morgan coat colors (Equoria-svj33)', () => {
  let profile;
  const colorCounts = new Map();
  let sealCount = 0;
  let wildCount = 0;
  let tobianoCount = 0;
  let sabinoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Morgan USA.txt'));
    const rng = seededRng(20261207);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      colorCounts.set(phenotype.colorName, (colorCounts.get(phenotype.colorName) ?? 0) + 1);
      if (sealBased(genotype)) {
        sealCount++;
      }
      if (wildBased(genotype)) {
        wildCount++;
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
    for (const name of ['Standard Seal Brown', 'Dark Seal Brown', 'Light Seal Brown', 'Sealskin']) {
      expect([name, colorCounts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('two seal brown Morgans can have a seal brown foal', () => {
    const parent = { E_Extension: 'E/E', A_Agouti: 'At/At' };
    const foal = inheritColorGenotype(parent, parent, profile, () => 0.1);
    expect(foal.A_Agouti).toBe('At/At');
    expect(calculatePhenotype(foal).colorName).toBe('Standard Seal Brown');
  });

  it('makes about 1 in 100 new Morgans wild bay-based (A+ allele 0.0075, Equoria-z8jy4)', () => {
    const share = wildCount / rolls;
    expect(share).toBeGreaterThan(0.0085);
    expect(share).toBeLessThan(0.012);
    expect(colorCounts.get('Wild Bay') > 0).toBe(true);
  });

  it('two wild bay Morgans can have a wild bay foal', () => {
    const parent = { E_Extension: 'E/E', A_Agouti: 'A+/A+' };
    const foal = inheritColorGenotype(parent, parent, profile, () => 0.1);
    expect(foal.A_Agouti).toBe('A+/A+');
    expect(calculatePhenotype(foal).colorName).toBe('Wild Bay');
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
