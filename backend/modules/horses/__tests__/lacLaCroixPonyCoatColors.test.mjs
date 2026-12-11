/**
 * Lac La Croix Pony coat colors (Equoria-g1wmd). The bead's targets, as shares of the whole
 * generated breed (game estimates, never shown to players):
 *   Dun 70%       within it Bay Dun 55 : Grulla 30 : Red Dun 15 (38.5 / 21 / 10.5; illustrative)
 *   Bay 13%       Standard 6.37, Golden 1.17, Blood 1.56, Copper 1.17, Mahogany 2.08, Honey 0.65, Wild 0
 *   Black 9%      Nonfading 6.93, Fading 2.07
 *   Chestnut 6%   Standard 1.74, Red 1.92, Light 0.66, Golden 0.42, Dark 0.9 + Liver 0.36
 *   Gray 2%
 * Representation: the Ojibwe Horse Society emphasizes Bay Dun, Black Dun (Grulla) and Red Dun and
 * excludes patterned colors, white and cream variants, so no cream, silver, champagne, roan, pinto or
 * leopard is allowed. Solved in order: gray 2 (G/g 0.02, gray hides dun); dun 70 / 98 of the rest
 * (D/nd2 0.7143); then the E and A loci give ONE bay : black : chestnut mix for dun and plain horses
 * alike. KNOWN COST: the bead's two splits differ (dun 55 : 30 : 15, plain 46 : 32 : 21) and
 * independent loci cannot honor both, so a least-squares fit is used (e/e 0.159, a/a 0.36). It
 * measures Bay Dun 37.7 (target 38.5), Grulla 21.2 (21), Red Dun 11.1 (10.5), plain Bay 15.1 (13),
 * Black 8.5 (9), Chestnut 4.5 (6); the dun and gray totals are on target. The shade weights are the
 * bead's shade target / family total, so each shade is tested at its share of the measured family.
 * Dark Chestnut never rolls on its own; the engine names it Liver Chestnut, so the two are tested
 * together. Wild Bay has no shade weight. Each dun coat has one shade.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lac La Croix Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.5% of the researched bay share now rolls as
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
const bayKept = 0.885;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'];

describe('Lac La Croix Pony coat colors (Equoria-g1wmd)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lac La Croix Pony.txt'));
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
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls dun 70 and gray 2 on target, and the base coats at the fitted shares', () => {
    near(dunNames, 70, 0.5);
    near(grayNames(), 2, 0.25);
    near([...bayNames, ...sealBrownNames], 15.07, 0.4);
    near(sealBrownNames, 15.07 * (1 - bayKept), 0.4);
    near(blackNames, 8.48, 0.35);
    near(chestnutNames, 4.45, 0.25);
  });

  it('keeps every family within the stated cost of the bead target (at most 2.1 points)', () => {
    const miss = (names, percent) => Math.abs(share(names) * 100 - percent);
    for (const [names, percent] of [
      [['Bay Dun', 'Seal Dun'], 38.5],
      [['Grulla'], 21],
      [['Red Dun'], 10.5],
      [[...bayNames, ...sealBrownNames], 13],
      [blackNames, 9],
      [chestnutNames, 6],
    ]) {
      expect([names, miss(names, percent) < 2.1]).toEqual([names, true]);
    }
  });

  it('rolls the dun coats at the fitted split: Bay Dun 37.7, Grulla 21.2, Red Dun 11.1', () => {
    near(['Bay Dun'], 37.7 * bayKept, 0.6);
    near(['Seal Dun'], 37.7 * (1 - bayKept), 0.6);
    near(['Grulla'], 21.2, 0.5);
    near(['Red Dun'], 11.1, 0.4);
    expect(share(['Bay Dun', 'Seal Dun'])).toBeGreaterThan(share(['Grulla']));
    expect(share(['Grulla'])).toBeGreaterThan(share(['Red Dun']));
  });

  it('rolls each bay shade at its share of the measured bay family (15.07)', () => {
    near(['Standard Bay'], 7.38 * bayKept, 0.3);
    near(['Golden Bay'], 1.36 * bayKept, 0.2);
    near(['Blood Bay'], 1.81 * bayKept, 0.2);
    near(['Copper Bay'], 1.36 * bayKept, 0.2);
    near(['Mahogany Bay'], 2.41 * bayKept, 0.25);
    near(['Honey Bay'], 0.75 * bayKept, 0.15);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the measured black family (8.48)', () => {
    near(['Nonfading Black'], 6.53, 0.3);
    near(['Fading Black'], 1.95, 0.2);
  });

  it('rolls the chestnut shades at their share of the measured chestnut family (4.45)', () => {
    near(['Standard Chestnut'], 1.29, 0.15);
    near(['Red Chestnut'], 1.42, 0.15);
    near(['Light Chestnut'], 0.49, 0.1);
    near(['Golden Chestnut'], 0.31, 0.08);
    near(['Dark Chestnut', 'Liver Chestnut'], 0.93, 0.12);
  });

  it('keeps the seed file to supported genes: dun and gray beyond base color, no cream or pattern', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
