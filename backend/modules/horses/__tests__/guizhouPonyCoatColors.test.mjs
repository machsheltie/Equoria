/**
 * Guizhou Pony coat colors (Equoria-n67nc). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md),
 * as shares of the whole generated breed:
 *   Bay 49%       Standard 24.5, Golden 4.41, Blood 5.39, Copper 4.41, Mahogany 7.84, Honey 2.45
 *   Chestnut 25%  Standard 7.5, Red 8.25, Light 2.5, Golden 1.75, Dark + Liver 5.0
 *   Black 9%      Nonfading 6.75, Fading 2.25
 *   Gray 12.5%    (5 of 40 sampled Guizhou horses)
 *   Dun 4.5%      base not stated in the research
 * Documented differences from the research table:
 *   - Dark Chestnut and Liver Chestnut share one shade ("dark"); which of the two
 *     a horse is named comes from its genotype, not from the shade roll, so only
 *     their sum (5.0%) is a target. The research split is 3.75 : 1.25.
 *   - Dun has no stated base, so it takes the base mix of the breed's non-gray
 *     horses (bay 59.0 : chestnut 30.1 : black 10.8): Bay Dun, Red Dun, Grulla.
 *   - Grays take the breed's base mix underneath; the game names them by gray
 *     stage (Rose, Dapple, Steel, White, Fleabitten, Light Dapple), so only the
 *     gray total (12.5%) is a target.
 *
 * Drives the real generator and color engine with the breed's real seed file
 * profile and a seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Guizhou Pony.txt');
const rolls = 100000;

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.04% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8696;

describe('Guizhou Pony coat colors (Equoria-n67nc)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Guizhou Pony.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      for (const flag of [
        'isRoan',
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points, so 0.4
  // points is about three deviations; the sample is fixed by the seed anyway.
  const near = (names, percent, tolerance = 0.4) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut, black, grulla and dun names and the grays', () => {
    const known = new Set([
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
      'Bay Dun',
      'Red Dun',
      'Grulla',
      ...sealBrownNames,
      'Seal Dun',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the coat families at the research shares: bay 49, chestnut 25, black 9, gray 12.5, dun 4.5', () => {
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
      49,
    );
    near(sealBrownNames, 49 * (1 - bayKept));
    near(
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
      25,
    );
    near(['Nonfading Black', 'Fading Black'], 9);
    near(grayNames(), 12.5);
    near(['Bay Dun', 'Seal Dun', 'Red Dun', 'Grulla'], 4.5);
  });

  it('rolls the bay shades at the research shares', () => {
    near(['Standard Bay'], 24.5 * bayKept);
    near(['Golden Bay'], 4.41 * bayKept);
    near(['Blood Bay'], 5.39 * bayKept);
    near(['Copper Bay'], 4.41 * bayKept);
    near(['Mahogany Bay'], 7.84 * bayKept);
    near(['Honey Bay'], 2.45 * bayKept);
  });

  it('rolls the chestnut shades at the research shares (Dark and Liver Chestnut together 5.0)', () => {
    near(['Standard Chestnut'], 7.5);
    near(['Red Chestnut'], 8.25);
    near(['Light Chestnut'], 2.5);
    near(['Golden Chestnut'], 1.75);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.0);
  });

  it('rolls the black shades at the research shares', () => {
    near(['Nonfading Black'], 6.75);
    near(['Fading Black'], 2.25);
  });

  it('splits dun over the breed base mix: bay dun about 2.7, red dun about 1.4, grulla about 0.5', () => {
    near(['Bay Dun'], 2.66 * bayKept);
    near(['Seal Dun'], 2.66 * (1 - bayKept));
    near(['Red Dun'], 1.36);
    near(['Grulla'], 0.49);
  });

  it('keeps the seed file to supported genes: no cream, silver, roan, white, tobiano or sabino', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual([
      'A+/A',
      'A+/A+',
      'A+/At',
      'A+/a',
      'A/A',
      'A/At',
      'A/a',
      'At/At',
      'At/a',
      'a/a',
    ]);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      ['Bay', 'Bay Dun', 'Black', 'Chestnut', 'Grulla', 'Red Dun', 'Seal Brown', 'Seal Dun'].sort(),
    );
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
