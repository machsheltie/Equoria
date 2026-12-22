/**
 * Lijiang Pony coat colors (Equoria-jdw47). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md, New Lijiang),
 * as shares of the whole generated breed:
 *   Bay 44%        Standard 22, Golden 4.4, Blood 4.84, Copper 3.96, Mahogany 6.6, Honey 2.2
 *   Chestnut 25%   Standard 7.5, Red 8, Light 3, Golden 1.75, Dark + Liver 4.75
 *   Black 17%      Nonfading 12.75, Fading 4.25
 *   Gray 14%
 * Representation: gray is the overlay (G/g, G/G), so the base mix is the target shares
 * rescaled to the 86% non-gray horses. No dun, roan or tobiano alleles are allowed; the
 * reported mottling over the back has no supported game equivalent and is not modelled.
 * Documented difference from the research table: Dark Chestnut and Liver Chestnut share one
 * shade ("dark"), so only their sum (4.75%) is a target.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lijiang Pony.txt');
const rolls = 100000;

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.99% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8601;

describe('Lijiang Pony coat colors (Equoria-jdw47)', () => {
  let profile;
  const counts = new Map(); // by color name
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lijiang Pony.txt'));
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
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points, so 0.4
  // points is about three deviations of the large shares; the small ones get 0.2. The sample
  // is fixed by the seed anyway.
  const near = (names, percent, tolerance = 0.2) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black names and the grays', () => {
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
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the coat families at the research shares: bay 44, chestnut 25, black 17, gray 14', () => {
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
      44,
      0.4,
    );
    near(sealBrownNames, 44 * (1 - bayKept), 0.4);
    near(
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
      25,
      0.4,
    );
    near(['Nonfading Black', 'Fading Black'], 17, 0.4);
    near(grayNames(), 14, 0.3);
  });

  it('rolls the bay shades at the research shares', () => {
    near(['Standard Bay'], 22 * bayKept, 0.4);
    near(['Golden Bay'], 4.4 * bayKept);
    near(['Blood Bay'], 4.84 * bayKept);
    near(['Copper Bay'], 3.96 * bayKept);
    near(['Mahogany Bay'], 6.6 * bayKept);
    near(['Honey Bay'], 2.2 * bayKept);
  });

  it('rolls the chestnut shades at the research shares (Dark and Liver Chestnut together 4.75)', () => {
    near(['Standard Chestnut'], 7.5);
    near(['Red Chestnut'], 8);
    near(['Light Chestnut'], 3);
    near(['Golden Chestnut'], 1.75);
    near(['Dark Chestnut', 'Liver Chestnut'], 4.75);
  });

  it('rolls the black shades at the research shares', () => {
    near(['Nonfading Black'], 12.75);
    near(['Fading Black'], 4.25);
  });

  it('keeps the seed file to supported genes: base color and gray only', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
