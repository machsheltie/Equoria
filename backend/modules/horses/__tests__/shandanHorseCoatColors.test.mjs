/**
 * Shandan Horse coat colors (Equoria-rx96z). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md, Shandan),
 * as shares of the whole generated breed:
 *   Bay 65%        Standard 33.8, Golden 5.2, Blood 7.15, Copper 5.85, Mahogany 10.4, Honey 2.6
 *   Chestnut 15%   Standard 4.5, Red 4.8, Light 1.5, Golden 0.9, Dark + Liver 3.3
 *   Black 20%      Nonfading 16, Fading 4
 * Representation: base colour only (E and A loci: e/e 0.15 for chestnut, a/a 0.2353 among
 * E_ horses for black). No gray, dun, roan, tobiano or cream alleles are allowed; the
 * research reports none for this breed.
 * Documented difference from the research table: Dark Chestnut and Liver Chestnut share one
 * shade ("dark"), so only their sum (3.3%) is a target.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Shandan Horse.txt');
const rolls = 100000;

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.42% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8658;

describe('Shandan Horse coat colors (Equoria-rx96z)', () => {
  let profile;
  const counts = new Map(); // by color name
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Shandan Horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points, so 0.4
  // points is about three deviations of the large shares; the small ones get 0.2. The sample
  // is fixed by the seed anyway.
  const near = (names, percent, tolerance = 0.2) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black names', () => {
    const known = new Set([
      ...sealBrownNames,
      'Standard Bay',
      'Golden Bay',
      'Blood Bay',
      'Copper Bay',
      'Mahogany Bay',
      'Honey Bay',
      'Wild Bay',
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Nonfading Black',
      'Fading Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the coat families at the research shares: bay 65, chestnut 15, black 20', () => {
    near(
      [
        'Standard Bay',
        'Golden Bay',
        'Blood Bay',
        'Copper Bay',
        'Mahogany Bay',
        'Honey Bay',
        'Wild Bay',
        ...sealBrownNames,
      ],
      65,
      0.4,
    );
    near(sealBrownNames, 65 * (1 - bayKept), 0.4);
    near(
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
      15,
      0.4,
    );
    near(['Nonfading Black', 'Fading Black'], 20, 0.4);
  });

  it('rolls the bay shades at the research shares', () => {
    near(['Standard Bay'], 33.8 * bayKept, 0.4);
    near(['Golden Bay'], 5.2 * bayKept);
    near(['Blood Bay'], 7.15 * bayKept);
    near(['Copper Bay'], 5.85 * bayKept);
    near(['Mahogany Bay'], 10.4 * bayKept);
    near(['Honey Bay'], 2.6 * bayKept);
  });

  it('rolls the chestnut shades at the research shares (Dark and Liver Chestnut together 3.3)', () => {
    near(['Standard Chestnut'], 4.5);
    near(['Red Chestnut'], 4.8);
    near(['Light Chestnut'], 1.5);
    near(['Golden Chestnut'], 0.9);
    near(['Dark Chestnut', 'Liver Chestnut'], 3.3);
  });

  it('rolls the black shades at the research shares', () => {
    near(['Nonfading Black'], 16, 0.4);
    near(['Fading Black'], 4);
  });

  it('keeps the seed file to supported genes: base color only', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
