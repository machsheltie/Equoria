/**
 * Auvergne founder colors (Equoria-euu1q, owner-requested breed color audit; seal brown per
 * Q-DESK-672). The registry takes Bay for new ancestry, so nearly every starting horse is bay-family.
 * Targets, as shares of the whole generated breed: Bay 87.6% (the researched three shades still 20 / 40 / 40 of their
 * part), Seal Brown 11.403% (six shades at one sixth each), Chestnut 0.5%, Black 0.4975%. Game estimates, never shown to
 * players.
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: no Black or Chestnut
 * horse is rolled at the start; only the foals of two carriers have those colors. New contract: no color comes in foals
 * only, so e/e and a/a each roll at 0.005 and the other colors make room.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream.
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

  // A rare coat or pair is checked within 4.2 sampling deviations of its own share.
  const rareTolerance = percent => 4.2 * 100 * Math.sqrt(((percent / 100) * (1 - percent / 100)) / rolls);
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
  // Percent of the whole breed, from the approved weights.
  const rareCoats = [
    ['Standard Chestnut', 0.145],
    ['Red Chestnut', 0.16],
    ['Light Chestnut', 0.055],
    ['Golden Chestnut', 0.035],
    ['Dark Chestnut', 0.0525],
    ['Liver Chestnut', 0.0525],
    ['Nonfading Black', 0.24875],
    ['Fading Black', 0.24875],
  ];

  it('rolls the seven Bay names, the six Seal Brown shades and the rare Chestnut and Black ones: no other base', () => {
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
        ...rareCoats.map(([name]) => name),
      ].sort(),
    );
  });

  it('rolls every Bay shade of the 87.6% bay share, the researched three still 20 / 40 / 40 of their part', () => {
    // Blood 12, Copper 9 and Honey 5 in a hundred join; the researched three share the other 74.
    near(counts, 'Golden Bay', 12.859, 0.5);
    near(counts, 'Standard Bay', 25.717, 0.5);
    near(counts, 'Mahogany Bay', 25.717, 0.5);
    near(counts, 'Blood Bay', 10.426, 0.5);
    near(counts, 'Copper Bay', 7.82, 0.5);
    near(counts, 'Honey Bay', 4.344, 0.3);
    near(counts, 'Wild Bay', 0.716, 0.1);
  });

  it('rolls Seal Brown at 11.403%, one sixth to each shade', () => {
    for (const name of sealNames) {
      near(counts, name, 1.9, 0.2);
    }
    const seal = sealNames.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
    expect(Math.abs((seal / rolls) * 100 - 11.403) < 0.5).toBe(true);
  });

  it('rolls each Chestnut and Black shade at its own rare share', () => {
    for (const [name, percent] of rareCoats) {
      near(counts, name, percent, rareTolerance(percent));
    }
  });

  it('keeps the carriers, and rolls e/e and a/a at their rare share', () => {
    near(extension, 'e/e', 0.5, rareTolerance(0.5));
    near(agouti, 'a/a', 0.5, rareTolerance(0.5));
    near(extension, 'E/e', 37.5, 0.5);
    near(extension, 'E/E', 62, 0.5);
    near(agouti, 'A/a', 37.03, 0.5);
    near(agouti, 'A/A', 33.41, 0.5);
    near(agouti, 'A/At', 16.88, 0.5);
    near(agouti, 'At/At', 2.11, 0.3);
    near(agouti, 'At/a', 9.35, 0.4);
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
    // Black and Chestnut roll rarely, for founders too (Equoria-dklvd.2).
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].sort(),
    );
  });
});
