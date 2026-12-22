/**
 * Auvergne founder colors (Equoria-euu1q, owner-requested breed color audit; seal brown per
 * Q-DESK-672). The registry takes Bay for new ancestry, so every starting horse is bay-family.
 * Targets, as shares of the whole generated breed (A_Agouti A/A 0.3392, A/At 0.1696, At/At 0.0212,
 * A/a 0.376, At/a 0.094; At/At and At/a are seal brown, 11.52%):
 *   Bay 88.48%   Golden 20, Standard 40, Mahogany 40 of it (17.70 / 35.39 / 35.39)
 *   Seal Brown 11.52%   seven shades at one seventh each (1.646 apiece)
 * No Black or Chestnut horse is rolled at the start. The e and a alleles stay in the breed as
 * carriers (E/e and A/a, At/a founders), so a bred foal may inherit them; the odds are the bead's
 * game estimates, never shown to players.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Auvergne.txt');
// Raised from 100,000 (Equoria-j6cg4) for the rarer shades that joined.
const rolls = 200000;

describe('Auvergne coat colors (Equoria-euu1q)', () => {
  let profile;
  const counts = new Map();
  const extension = new Map();
  const agouti = new Map();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Auvergne.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      extension.set(genotype.E_Extension, (extension.get(genotype.E_Extension) ?? 0) + 1);
      agouti.set(genotype.A_Agouti, (agouti.get(genotype.A_Agouti) ?? 0) + 1);
    }
  });

  const near = (map, key, percent, tolerance) =>
    expect([key, Math.abs(((map.get(key) ?? 0) / rolls) * 100 - percent) < tolerance]).toEqual([key, true]);

  const sealNames = [
    'Standard Seal Brown',
    'Dark Seal Brown',
    'Light Seal Brown',
    'Black Seal Brown',
    'Mahogany Seal Brown',
    'Chocolate Seal Brown',
  ];

  it('rolls only the three Bay shades and the six Seal Brown shades: no Black, Chestnut or other base', () => {
    expect([...counts.keys()].sort()).toEqual(
      [
        'Golden Bay',
        'Mahogany Bay',
        'Standard Bay',
        'Blood Bay',
        'Copper Bay',
        'Honey Bay',
        'Wild Bay',
        ...sealNames,
      ].sort(),
    );
  });

  it('rolls every Bay shade of the 88.48% bay share, the researched three still 20 / 40 / 40 of their part', () => {
    // Blood 12, Copper 9 and Honey 5 in a hundred join; the researched three share the other 74.
    near(counts, 'Golden Bay', 12.99, 0.5);
    near(counts, 'Standard Bay', 25.98, 0.5);
    near(counts, 'Mahogany Bay', 25.98, 0.5);
    near(counts, 'Blood Bay', 10.53, 0.5);
    near(counts, 'Copper Bay', 7.9, 0.5);
    near(counts, 'Honey Bay', 4.39, 0.3);
    near(counts, 'Wild Bay', 0.72, 0.1);
  });

  it('rolls Seal Brown at 11.52%, one sixth to each shade', () => {
    for (const name of sealNames) {
      near(counts, name, 1.92, 0.2);
    }
    const seal = sealNames.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
    expect(Math.abs((seal / rolls) * 100 - 11.52) < 0.5).toBe(true);
  });

  it('keeps the carriers: E/e and A/a founders roll, e/e and a/a never do', () => {
    expect(extension.has('e/e')).toBe(false);
    expect(agouti.has('a/a')).toBe(false);
    near(extension, 'E/e', 38, 0.5);
    near(extension, 'E/E', 62, 0.5);
    near(agouti, 'A/a', 37.6, 0.5);
    near(agouti, 'A/A', 33.92, 0.5);
    near(agouti, 'A/At', 16.96, 0.5);
    near(agouti, 'At/At', 2.12, 0.3);
    near(agouti, 'At/a', 9.4, 0.4);
  });

  it('adds the missing Bay shades to the researched three and gives Seal Brown six equal shades', () => {
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.148,
      standard: 0.296,
      dark: 0.296,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
    // Black and Chestnut hold tables for foals only: this breed's founders roll neither.
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].sort(),
    );
  });
});
