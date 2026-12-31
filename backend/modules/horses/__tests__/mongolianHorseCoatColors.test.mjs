/**
 * Mongolian Horse coat colors (Equoria-7jp1f). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md, the 2024 paper's
 * Mongol column, 384 horses), as shares of the whole generated breed:
 *   Bay 24%       Standard 11.04, Golden 2.64, Blood 2.64, Copper 2.16, Mahogany 4.32, Honey 1.2
 *   Chestnut 15%  Standard 4.2, Red 4.5, Light 1.8, Golden 1.2, Dark + Liver 3.3
 *   Black 13.5%   Nonfading 10.13, Fading 3.37
 *   Gray 9.6%   Dun, base unspecified 14%   Red Dun 7.8%   Roan-like 1%   Pinto 6.3%
 *   Palomino 1.8% (Classic .63, Golden .45, Light .27, Dark .22, Chocolate .14, Isabella .09)
 *   Buckskin 7%   (Classic 3.15, Golden 1.89, Buttermilk 1.19, Copper .77)
 * Representation (the research leaves the dun bases, the roan base and the pinto type open):
 *   - Pinto is tobiano (TO/to), rolled apart from the coat: 6.3% of all horses carry it and the
 *     other families are read on the horses without it, as the research families are exclusive.
 *   - Roan-like is roan (Rn/rn): Bay, Red and Blue Roan and the dun/cream roans.
 *   - Gray hides roan, dun and cream; only the gray total is a target.
 *   - "Dun, base unspecified" is read as the bay and black based duns (Bay Dun, Grulla); Red Dun
 *     is the chestnut based dun.
 * Documented differences from the research table. The genotype loci are rolled independently,
 * so dun (D) and cream (Cr) land on every base color alike, and the research's category
 * boundaries cannot all hold at once. The profile fits the large families and the dun and
 * cream totals; what follows is what that costs (measured on these 100,000 seeded rolls):
 *   - Cream on a dun horse names it Dunskin (bay) or Dunalino (chestnut), and cream on black
 *     names it Smoky Black (Smoky Grulla with dun). The research has no such categories, so they
 *     are counted with their families: Black 13.5 = Nonfading + Fading + Smoky Black (2.5);
 *     the bay and black based duns 14 = Bay Dun + Grulla + Dunskin + Smoky Grulla (14.8);
 *     Red Dun 7.8 = Red Dun + Dunalino (6.3, short by about 1.5).
 *   - Palomino and Buckskin together hit 8.8, but Palomino rolls about 3.6 (research 1.8) and
 *     Buckskin about 5.5 (research 7): one cream rate cannot serve a small chestnut share and a
 *     large bay share.
 *   - Dark Chestnut and Liver Chestnut share one shade ("dark"); only their sum is a target.
 *   - Black shades are read as Nonfading : Fading of the plain black horses (75 : 25).
 *   - A few pinto horses are also gray, roan, dun or cream; they are counted as pinto only.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mongolian Horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.5% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.855;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunBayBlackNames = [
  'Bay Dun',
  'Grulla',
  'Dunskin',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Perlino Dun',
  'Smoky Cream Dun',
];
const dunRedNames = ['Red Dun', 'Dunalino', 'Cremello Dun'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('Mongolian Horse coat colors (Equoria-7jp1f)', () => {
  let profile;
  const counts = new Map(); // horses without the pinto pattern, by color name
  const flags = new Set();
  let pintoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mongolian Horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, rng);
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
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // A shade as a part of its family, in percent of the family.
  const withinFamily = (names, familyNames, percent, tolerance) =>
    expect([names, Math.abs((share(names) / share(familyNames)) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and the pinto pattern', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      'Seal Brown Roan',
      ...chestnutNames,
      ...blackNames,
      'Smoky Black',
      ...dunBayBlackNames,
      ...dunRedNames,
      ...palominoNames,
      ...buckskinNames,
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Bay Dun Roan',
      'Red Dun Roan',
      'Grulla Roan',
      'Buckskin Roan',
      'Palomino Roan',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the headline families at the research shares: bay 24, chestnut 15, black 13.5, gray 9.6, roan 1', () => {
    near([...bayNames, ...sealBrownNames], 24, 0.6);
    near(sealBrownNames, 24 * (1 - bayKept), 0.6);
    near(chestnutNames, 15, 0.3);
    near([...blackNames, 'Smoky Black'], 13.5, 0.3);
    near(grayNames(), 9.6, 0.3);
    near(roanNames(), 1, 0.2);
  });

  it('rolls the pinto pattern (tobiano) on 6.3% of the breed', () => {
    expect(Math.abs((pintoCount / rolls) * 100 - 6.3)).toBeLessThan(0.2);
  });

  it('rolls the duns near the research: bay and black based 14 (measured 14.8), red 7.8 (measured 6.3)', () => {
    near(dunBayBlackNames, 14, 1);
    near(dunRedNames, 7.8, 1.7);
    near([...dunBayBlackNames, ...dunRedNames], 21.8, 0.9);
  });

  it('rolls palomino and buckskin at 8.47 together (research 8.8): palomino 3.26, buckskin 5.21', () => {
    near([...palominoNames, ...buckskinNames, 'Seal Buckskin'], 8.47, 0.5);
    near(palominoNames, 3.26, 0.4);
    near([...buckskinNames, 'Seal Buckskin'], 5.21, 0.4);
    near(['Seal Buckskin'], 5.21 * (1 - bayKept), 0.4);
  });

  it('rolls the bay shades at the research shares of the bay family', () => {
    withinFamily(['Standard Bay'], bayNames, 46, 1.2);
    withinFamily(['Golden Bay'], bayNames, 11, 1.2);
    withinFamily(['Blood Bay'], bayNames, 11, 1.2);
    withinFamily(['Copper Bay'], bayNames, 9, 1.2);
    withinFamily(['Mahogany Bay'], bayNames, 18, 1.2);
    withinFamily(['Honey Bay'], bayNames, 5, 1.2);
  });

  it('rolls the chestnut shades at the research shares of the chestnut family (Dark and Liver together 22)', () => {
    withinFamily(['Standard Chestnut'], chestnutNames, 28, 1.5);
    withinFamily(['Red Chestnut'], chestnutNames, 30, 1.5);
    withinFamily(['Light Chestnut'], chestnutNames, 12, 1.5);
    withinFamily(['Golden Chestnut'], chestnutNames, 8, 1.5);
    withinFamily(['Dark Chestnut', 'Liver Chestnut'], chestnutNames, 22, 1.5);
  });

  it('rolls the black shades at the research proportion (nonfading 75, fading 25 of plain black)', () => {
    withinFamily(['Nonfading Black'], blackNames, 75.04, 1.5);
    withinFamily(['Fading Black'], blackNames, 24.96, 1.5);
  });

  it('rolls the palomino and buckskin shades at the research shares of their families', () => {
    withinFamily(['Classic Palomino'], palominoNames, 35, 3);
    withinFamily(['Golden Palomino'], palominoNames, 25, 3);
    withinFamily(['Light Palomino'], palominoNames, 15, 3);
    withinFamily(['Dark Palomino'], palominoNames, 12.22, 3);
    withinFamily(['Chocolate Palomino'], palominoNames, 7.78, 3);
    withinFamily(['Isabella Palomino'], palominoNames, 5, 3);
    withinFamily(['Classic Buckskin'], buckskinNames, 45, 3);
    withinFamily(['Golden Buckskin'], buckskinNames, 27, 3);
    withinFamily(['Buttermilk Buckskin'], buckskinNames, 17, 3);
    withinFamily(['Copper Buckskin'], buckskinNames, 11, 3);
  });

  it('keeps the seed file to supported genes: dun, cream, gray, roan and tobiano beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.815, 'n/Cr': 0.1755, 'Cr/Cr': 0.0095 });
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Bay Dun',
        'Bay Dun Roan',
        'Bay Roan',
        'Black',
        'Blue Roan',
        'Buckskin',
        'Buckskin Roan',
        'Chestnut',
        'Cremello',
        'Cremello Dun',
        'Dunalino',
        'Dunskin',
        'Grulla',
        'Grulla Roan',
        'Palomino',
        'Palomino Roan',
        'Perlino',
        'Perlino Dun',
        'Perlino Roan',
        'Red Dun',
        'Red Dun Roan',
        'Red Roan',
        'Seal Brown',
        'Seal Brown Dunskin',
        'Seal Brown Roan',
        'Seal Buckskin',
        'Seal Dun',
        'Seal Perlino',
        'Smoky Cream',
        'Smoky Cream Dun',
        'Smoky Grulla',
        'Wild Buckskin',
        'Wild Perlino',
      ].sort(),
    );
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // 0.8526 percent without gray, of the 0.937 that show no tobiano
    near(twoCreamNames, 0.799, 0.12);
  });
});
