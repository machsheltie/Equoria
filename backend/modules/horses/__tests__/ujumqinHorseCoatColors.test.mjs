/**
 * Ujumqin Horse coat colors (Equoria-gawd4). Targets from the sourced profile
 * (Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md), as shares of the
 * whole generated breed:
 *   Bay 34%       Standard 16.32, Golden 3.4, Blood 3.74, Copper 2.72, Mahogany 6.12, Honey 1.7
 *   Chestnut 8%   Standard 2.24, Red 2.4, Light 0.88, Golden 0.56, Dark + Liver 1.92
 *   Black 10%     Nonfading 7.8, Fading 2.2
 *   Gray 25%      Dun, base unspecified 19%      Pinto or spotted, type unspecified 4%
 * Representation (the research leaves the dun bases, the pinto type and the white-line
 * mechanism open):
 *   - Pinto is tobiano (TO/to), rolled apart from the coat: 4% of all horses carry it and the
 *     other families are read on the horses without it, as the research families are exclusive.
 *   - The white-looking line that lightens with age is the gray target; Dominant White is not
 *     supported and not allowed.
 *   - "Dun, base unspecified" is every dun coat (Bay Dun, Grulla, Red Dun), 19% together; the
 *     dun gene lands on bay, black and chestnut alike.
 *   - Gray hides dun. No cream, roan, silver or champagne.
 *   - Dark Chestnut and Liver Chestnut share one shade ("dark"); only their sum is a target.
 *   - The research gives no dun shade split, so each dun coat has one shade.
 *   - A few pinto horses are also gray or dun; they are counted as pinto only.
 * Solved in order: tobiano 4%; gray 25 / 0.96; dun 19 / (0.96 x (1 - gray)); the E and A loci
 * then give the bay : chestnut : black mix 34 : 8 : 10 of what is left.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Ujumqin Horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.32% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8668;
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

describe('Ujumqin Horse coat colors (Equoria-gawd4)', () => {
  let profile;
  const counts = new Map(); // horses without the pinto pattern, by color name
  const flags = new Set();
  let pintoCount = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Ujumqin Horse.txt'));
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
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // A shade as a part of its family, in percent of the family.
  const withinFamily = (names, familyNames, percent, tolerance) =>
    expect([names, Math.abs((share(names) / share(familyNames)) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and the pinto pattern', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the research shares: bay 34, chestnut 8, black 10, gray 25, dun 19', () => {
    near([...bayNames, ...sealBrownNames], 34, 0.6);
    near(sealBrownNames, 34 * (1 - bayKept), 0.6);
    near(chestnutNames, 8, 0.4);
    near(blackNames, 10, 0.4);
    near(grayNames(), 25, 0.5);
    near(dunNames, 19, 0.6);
  });

  it('rolls the pinto pattern (tobiano) on 4% of the breed', () => {
    expect(Math.abs((pintoCount / rolls) * 100 - 4)).toBeLessThan(0.2);
  });

  it('rolls the bay shades at the research shares of the bay family', () => {
    withinFamily(['Standard Bay'], bayNames, 48, 1.5);
    withinFamily(['Golden Bay'], bayNames, 10, 1.5);
    withinFamily(['Blood Bay'], bayNames, 11, 1.5);
    withinFamily(['Copper Bay'], bayNames, 8, 1.5);
    withinFamily(['Mahogany Bay'], bayNames, 18, 1.5);
    withinFamily(['Honey Bay'], bayNames, 5, 1.5);
  });

  it('rolls the chestnut shades at the research shares of the chestnut family (Dark and Liver together 24)', () => {
    withinFamily(['Standard Chestnut'], chestnutNames, 28, 2.5);
    withinFamily(['Red Chestnut'], chestnutNames, 30, 2.5);
    withinFamily(['Light Chestnut'], chestnutNames, 11, 2.5);
    withinFamily(['Golden Chestnut'], chestnutNames, 7, 2.5);
    withinFamily(['Dark Chestnut', 'Liver Chestnut'], chestnutNames, 24, 2.5);
  });

  it('rolls the black shades at the research shares of the black family (nonfading 78, fading 22)', () => {
    withinFamily(['Nonfading Black'], blackNames, 78, 2.5);
    withinFamily(['Fading Black'], blackNames, 22, 2.5);
  });

  it('keeps the seed file to supported genes: dun, gray and tobiano beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
