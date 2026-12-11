/**
 * Guoxia coat colors (Equoria-tgwpb). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md,
 * 856 Debao ponies), as shares of the whole generated breed:
 *   Bay 54.91%       Standard 28, Golden 4.94, Blood 7.14, Copper 4.39, Mahogany 7.69, Honey 2.75
 *   Chestnut 14.95%  Standard 3.59, Red 3.89, Light 2.84, Golden 1.04, Dark + Liver 3.59
 *   Black 6.78%      Nonfading 5.09, Fading 1.69
 *   Gray 15.77%      Dun 3.27%      Roan-like 2.45%      Pinto 1.87%
 * Representation (the research leaves the dun base, the roan base and the pinto type open):
 *   - Pinto is tobiano (TO/to), rolled apart from the coat, so 1.87% of all horses carry it
 *     and the other families are read on the horses without it (98.13% of the breed): the
 *     research families are exclusive, so a pinto horse counts as pinto only.
 *   - Roan-like is roan (Rn/rn), named Bay Roan, Red Roan or Blue Roan (and the dun roans).
 *   - Dun takes the base mix of the breed's plain horses: Bay Dun, Red Dun, Grulla.
 *   - Gray hides roan and dun and takes the gray stage names; only the gray total is a target.
 * Documented differences from the research table:
 *   - Dark Chestnut and Liver Chestnut share one shade ("dark"); the genotype names which, so
 *     only their sum (3.59%) is a target. The research split is 2.69 : 0.9.
 *   - The few pinto horses that are also gray, roan or dun are counted as pinto only.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Guoxia.txt');
const rolls = 100000;

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.09% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8791;

describe('Guoxia coat colors (Equoria-tgwpb)', () => {
  let profile;
  const counts = new Map(); // horses without the pinto pattern, by color name
  const flags = new Set();
  let pintoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Guoxia.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        pintoCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const roanNames = () => [...counts.keys()].filter(name => name.includes('Roan'));
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points, so 0.4
  // points is about three deviations of the large shares; the small ones get 0.2. The sample
  // is fixed by the seed anyway.
  const near = (names, percent, tolerance = 0.2) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut, black, dun and roan names, the grays and the pinto pattern', () => {
    const known = new Set([
      ...sealBrownNames,
      'Seal Dun',
      'Seal Brown Roan',
      'Standard Bay',
      'Golden Bay',
      'Blood Bay',
      'Copper Bay',
      'Mahogany Bay',
      'Honey Bay',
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
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Bay Dun Roan',
      'Red Dun Roan',
      'Grulla Roan',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the coat families at the research shares: bay 54.91, chestnut 14.95, black 6.78, gray 15.77, dun 3.27, roan 2.45', () => {
    near(
      ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', ...sealBrownNames],
      54.91,
      0.4,
    );
    near(sealBrownNames, 54.91 * (1 - bayKept), 0.4);
    near(
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
      14.95,
      0.3,
    );
    near(['Nonfading Black', 'Fading Black'], 6.78);
    near(grayNames(), 15.77, 0.3);
    near(['Bay Dun', 'Seal Dun', 'Red Dun', 'Grulla'], 3.27);
    near(roanNames(), 2.45);
  });

  it('rolls the pinto pattern (tobiano) on 1.87% of the breed', () => {
    expect(Math.abs((pintoCount / rolls) * 100 - 1.87)).toBeLessThan(0.2);
  });

  it('rolls the bay shades at the research shares', () => {
    near(['Standard Bay'], 28 * bayKept, 0.4);
    near(['Golden Bay'], 4.94 * bayKept);
    near(['Blood Bay'], 7.14 * bayKept);
    near(['Copper Bay'], 4.39 * bayKept);
    near(['Mahogany Bay'], 7.69 * bayKept);
    near(['Honey Bay'], 2.75 * bayKept);
  });

  it('rolls the chestnut shades at the research shares (Dark and Liver Chestnut together 3.59)', () => {
    near(['Standard Chestnut'], 3.59);
    near(['Red Chestnut'], 3.89);
    near(['Light Chestnut'], 2.84);
    near(['Golden Chestnut'], 1.04);
    near(['Dark Chestnut', 'Liver Chestnut'], 3.59);
  });

  it('rolls the black shades at the research shares', () => {
    near(['Nonfading Black'], 5.09);
    near(['Fading Black'], 1.69);
  });

  it('keeps the seed file to supported genes: roan and tobiano only beyond base color, dun and gray', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      ['Bay', 'Bay Dun', 'Black', 'Chestnut', 'Grulla', 'Red Dun', 'Seal Brown'].sort(),
    );
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
