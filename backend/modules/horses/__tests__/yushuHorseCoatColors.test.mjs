/**
 * Yushu Horse coat colors (Equoria-phbfq). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md; Qinghai Yushu
 * population, gray anchored to 10 of 56 horses, Geji line spotting), as shares of the whole
 * generated breed:
 *   Bay 55%       Standard 28.6, Golden 4.95, Blood 5.5, Copper 4.4, Mahogany 8.8, Honey 2.75
 *   Chestnut 7%   Standard 2.03, Red 2.17, Light 0.77, Golden 0.49, Dark + Liver 1.54
 *   Black 8%      Nonfading 6, Fading 2
 *   Gray 18%   Dun, base unspecified 5%   Pinto or spotted 4%
 *   Palomino 3%   (Classic 1.05, Golden .72, Light .45, Dark .36, Chocolate .24, Isabella .18)
 * Representation (the research leaves the dun bases and the pinto type open):
 *   - Pinto is tobiano (TO/to), rolled apart from the coat: 4% of all horses carry it and the
 *     other families are read on the horses without it, as the research families are exclusive.
 *     The Geji spotting has no verified pattern allele, so tobiano is the supported stand-in.
 *   - "Dun, base unspecified" is dun (D/nd2) on any base: Bay Dun, Grulla and Red Dun, with the
 *     cream leaks Dunskin, Dunalino and Smoky Grulla counted in the dun family.
 *   - Gray hides dun and cream; only the gray total is a target.
 *   - No roan, no Dominant White, no Seal Brown (zero in the research).
 * Documented differences from the research table. The genotype loci are rolled independently,
 * so cream (Cr) lands on every base color alike and one rate cannot give a 3% palomino beside a
 * 7% chestnut without turning about 16% of the bays into buckskin (the research lists buckskin
 * as unverified, zero). The profile therefore keeps cream rare (4% of horses carry it) and the
 * cost, measured on these 100,000 seeded rolls, is:
 *   - Palomino rolls about 0.3% (research 3), short by about 2.7 points.
 *   - Buckskin rolls about 2.4% (research 0, unverified) and Smoky Black about 0.3%; Smoky Black
 *     is counted with Black (8 = Nonfading + Fading + Smoky Black).
 *   - Bay measures about 55.4 (research 55).
 *   - Dark Chestnut and Liver Chestnut share one shade; only their sum is a target.
 *   - Black shades are read as Nonfading : Fading of the plain black horses (75 : 25).
 *   - A few pinto horses are also gray or dun; they are counted as pinto only.
 *   - The Buckskin shade map is the Mongolian Horse's (the research has none for this breed).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yushu Horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.21% of the researched bay share now rolls as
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
const bayKept = 0.8779;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = [
  'Bay Dun',
  'Grulla',
  'Red Dun',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

describe('Yushu Horse coat colors (Equoria-phbfq)', () => {
  let profile;
  const counts = new Map(); // horses without the pinto pattern, by color name
  const flags = new Set();
  let pintoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yushu Horse.txt'));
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
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // A shade as a part of its family, in percent of the family.
  const withinFamily = (names, familyNames, percent, tolerance) =>
    expect([names, Math.abs((share(names) / share(familyNames)) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and the pinto pattern', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...blackNames,
      'Smoky Black',
      ...dunNames,
      ...palominoNames,
      ...buckskinNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the headline families at the research shares: bay 55, chestnut 7, black 8, gray 18, dun 5', () => {
    near([...bayNames, ...sealBrownNames], 55, 0.6);
    near(sealBrownNames, 55 * (1 - bayKept), 0.6);
    near(chestnutNames, 7, 0.3);
    near([...blackNames, 'Smoky Black'], 8, 0.3);
    near(grayNames(), 18, 0.3);
    near(dunNames, 5, 0.3);
  });

  it('rolls the pinto pattern (tobiano) on 4% of the breed', () => {
    expect(Math.abs((pintoCount / rolls) * 100 - 4)).toBeLessThan(0.2);
  });

  it('keeps cream rare: palomino measures 0.3 (research 3), buckskin 2.4 (research 0)', () => {
    near(palominoNames, 0.3, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], 2.4, 0.4);
    near(['Seal Buckskin'], 2.4 * (1 - bayKept), 0.4);
  });

  it('rolls the bay shades at the research shares of the bay family', () => {
    withinFamily(['Standard Bay'], bayNames, 52, 1);
    withinFamily(['Golden Bay'], bayNames, 9, 1);
    withinFamily(['Blood Bay'], bayNames, 10, 1);
    withinFamily(['Copper Bay'], bayNames, 8, 1);
    withinFamily(['Mahogany Bay'], bayNames, 16, 1);
    withinFamily(['Honey Bay'], bayNames, 5, 1);
  });

  it('rolls the chestnut shades at the research shares of the chestnut family (Dark and Liver together 22)', () => {
    withinFamily(['Standard Chestnut'], chestnutNames, 29, 1.5);
    withinFamily(['Red Chestnut'], chestnutNames, 31, 1.5);
    withinFamily(['Light Chestnut'], chestnutNames, 11, 1.5);
    withinFamily(['Golden Chestnut'], chestnutNames, 7, 1.5);
    withinFamily(['Dark Chestnut', 'Liver Chestnut'], chestnutNames, 22, 1.5);
  });

  it('rolls the black shades at the research proportion (nonfading 75, fading 25 of plain black)', () => {
    withinFamily(['Nonfading Black'], blackNames, 75, 1.5);
    withinFamily(['Fading Black'], blackNames, 25, 1.5);
  });

  it('rolls the palomino and buckskin shades at the research shares of their families', () => {
    withinFamily(['Classic Palomino'], palominoNames, 35, 6);
    withinFamily(['Golden Palomino'], palominoNames, 24, 6);
    withinFamily(['Light Palomino'], palominoNames, 15, 6);
    withinFamily(['Dark Palomino'], palominoNames, 12, 6);
    withinFamily(['Chocolate Palomino'], palominoNames, 8, 6);
    withinFamily(['Isabella Palomino'], palominoNames, 6, 6);
    withinFamily(['Classic Buckskin'], buckskinNames, 45, 4);
    withinFamily(['Golden Buckskin'], buckskinNames, 27, 4);
    withinFamily(['Buttermilk Buckskin'], buckskinNames, 17, 4);
    withinFamily(['Copper Buckskin'], buckskinNames, 11, 4);
  });

  it('keeps the seed file to supported genes: dun, cream, gray and tobiano beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      ['Bay', 'Bay Dun', 'Black', 'Buckskin', 'Chestnut', 'Grulla', 'Palomino', 'Red Dun', 'Seal Brown'].sort(),
    );
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
