/**
 * Part-Arabian coat colors (Equoria-ch5x8). The bead's targets (founder-mix design weights, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 34%        Standard 16.66, Golden 3.06, Blood 4.08, Copper 3.06, Mahogany 5.44, Honey 1.7, Wild 0
 *   Chestnut 23%   Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Gray 20%       every gray coat together
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Pinto 5%       tobiano, a pattern on top of any coat (tobiano horses are counted apart here)
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 *   Roan 2%        every roan coat together
 * Solved in order: tobiano (TO/to 0.05), gray (G/g 0.2105 of the rest), roan (Rn/rn 0.0267 of the
 * rest), then the E and A loci and cream (n/Cr 0.094) on the remaining 73 percent. No dun, splash,
 * sabino, frame or leopard among starting horses. Breeding keeps any non-lethal genotype whose
 * alleles both belong to the breed, so two tobiano parents can foal a TO/TO, two gray parents a G/G,
 * two roan parents an Rn/Rn and two cream carriers a Cr/Cr; this test covers starting horses only.
 * Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the engine
 * names it Liver Chestnut by genotype, so the two are tested together.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay and the bead's palomino 3 / buckskin 3 cannot both be hit.
 * disallowedCombinations works per locus, so it cannot tie cream to base colour. The shipped
 * least-squares fit gives palomino about 2.4 (target 3) and buckskin about 3.5 (target 3), with
 * chestnut about 23.2 and bay about 33.8; cream on black makes Smoky Black (about 0.95, counted in
 * the black family, so plain Nonfading and Fading Black total about 9.05 of the 10).
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and the last tests prove every shade tolerance is smaller than the shift a 0.05
 * change in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs (genotypes and phenotype shade rolls draw from separate streams).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Part-Arabian.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At; At/a and At/At horses (0.0793 + 0.0156 of all E/- genotypes) are
// seal brown, the brown end of the researched bay share. A bay-based horse is 0.7865 of the E/-
// horses (everything but a/a), so the bay coats keep (0.7865 - 0.0949) / 0.7865 of the bay share.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = (0.3172 + 0.2496 + 0.1248) / 0.7865;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan', 'Buckskin Roan', 'Palomino Roan'];

// Family shares of the whole breed at the shipped fit (e/e 0.35, a/a 0.2135, n/Cr 0.094 on 73 percent).
const bayFamily = 33.8;
const chestnutFamily = 23.15;
const plainBlackFamily = 9.05;
const palominoFamily = 2.4;
const buckskinFamily = 3.5;

// Hard-coded targets from bead Equoria-ch5x8 ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 34, Chestnut 23, Black 10, Palomino 3, Buckskin 3).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 16.66,
  'Golden Bay': 3.06,
  'Blood Bay': 4.08,
  'Copper Bay': 3.06,
  'Mahogany Bay': 5.44,
  'Honey Bay': 1.7,
  'Standard Chestnut': 6.67,
  'Red Chestnut': 7.36,
  'Light Chestnut': 2.53,
  'Golden Chestnut': 1.61,
  'Dark Chestnut': 3.45,
  'Liver Chestnut': 1.38,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
  'Classic Palomino': 1.05,
  'Golden Palomino': 0.75,
  'Light Palomino': 0.45,
  'Dark Palomino': 0.36,
  'Chocolate Palomino': 0.24,
  'Isabella Palomino': 0.15,
  'Classic Buckskin': 1.35,
  'Golden Buckskin': 0.84,
  'Buttermilk Buckskin': 0.51,
  'Copper Buckskin': 0.3,
};
const beadFamilyTotal = { Bay: 34, Chestnut: 23, Black: 10, Palomino: 3, Buckskin: 3 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the target percent of the whole breed, the tolerance, the
// family and the shadeBias key whose weight sets it, and the family's percent of the whole breed.
const shadeChecks = [
  { names: ['Standard Bay'], tolerance: 0.2, family: 'Bay', key: 'standard', familyPercent: bayFamily * bayKept },
  { names: ['Golden Bay'], tolerance: 0.2, family: 'Bay', key: 'light', familyPercent: bayFamily * bayKept },
  { names: ['Blood Bay'], tolerance: 0.2, family: 'Bay', key: 'blood', familyPercent: bayFamily * bayKept },
  { names: ['Copper Bay'], tolerance: 0.2, family: 'Bay', key: 'copper', familyPercent: bayFamily * bayKept },
  { names: ['Mahogany Bay'], tolerance: 0.2, family: 'Bay', key: 'dark', familyPercent: bayFamily * bayKept },
  { names: ['Honey Bay'], tolerance: 0.15, family: 'Bay', key: 'honey', familyPercent: bayFamily * bayKept },
  {
    names: ['Standard Chestnut'],
    tolerance: 0.2,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: chestnutFamily,
  },
  { names: ['Red Chestnut'], tolerance: 0.2, family: 'Chestnut', key: 'medium', familyPercent: chestnutFamily },
  { names: ['Light Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'light', familyPercent: chestnutFamily },
  { names: ['Golden Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'golden', familyPercent: chestnutFamily },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    tolerance: 0.2,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFamily,
  },
  {
    names: ['Nonfading Black'],
    tolerance: 0.09,
    family: 'Black',
    key: 'standard',
    familyPercent: plainBlackFamily,
  },
  { names: ['Fading Black'], tolerance: 0.15, family: 'Black', key: 'faded', familyPercent: plainBlackFamily },
  {
    names: ['Classic Palomino'],
    tolerance: 0.05,
    family: 'Palomino',
    key: 'standard',
    familyPercent: palominoFamily,
  },
  { names: ['Golden Palomino'], tolerance: 0.05, family: 'Palomino', key: 'golden', familyPercent: palominoFamily },
  { names: ['Light Palomino'], tolerance: 0.05, family: 'Palomino', key: 'light', familyPercent: palominoFamily },
  { names: ['Dark Palomino'], tolerance: 0.05, family: 'Palomino', key: 'dark', familyPercent: palominoFamily },
  {
    names: ['Chocolate Palomino'],
    tolerance: 0.05,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: palominoFamily,
  },
  {
    names: ['Isabella Palomino'],
    tolerance: 0.05,
    family: 'Palomino',
    key: 'isabella',
    familyPercent: palominoFamily,
  },
  {
    names: ['Classic Buckskin'],
    tolerance: 0.05,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: buckskinFamily * bayKept,
  },
  {
    names: ['Golden Buckskin'],
    tolerance: 0.05,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: buckskinFamily * bayKept,
  },
  {
    names: ['Buttermilk Buckskin'],
    tolerance: 0.05,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: buckskinFamily * bayKept,
  },
  {
    names: ['Copper Buckskin'],
    tolerance: 0.05,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: buckskinFamily * bayKept,
  },
];

describe('Part-Arabian coat colors (Equoria-ch5x8)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Part-Arabian.txt'));
    const rng = seededRng(20261214);
    const shadeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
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
  const shadePercent = ({ names, family, familyPercent }) => beadShare(names, family) * familyPercent;

  it('rolls only the named coats, the grays, the roans and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...roanNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 5, gray at 20 and roan at 2 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 5) < 0.15).toBe(true);
    near(grayNames(), 20, 0.25);
    near(roanNames, 2, 0.1);
  });

  it('rolls bay 34, chestnut 23 and black 10 at the targets, the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], 34, 0.3);
    near(sealBrownNames, bayFamily * (1 - bayKept), 0.3);
    near(chestnutNames, 23, 0.3);
    near(blackNames, 10, 0.15);
    near(palominoNames, 2.4, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], 3.5, 0.2);
    near(['Seal Buckskin'], buckskinFamily * (1 - bayKept), 0.1);
  });

  it('rolls Smoky Black from cream on black: about 0.95 of the whole breed', () => {
    near(['Smoky Black'], 0.95, 0.12);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Bay')) {
      near(check.names, shadePercent(check), check.tolerance);
    }
    near(['Standard Bay'], 16.66 * bayKept, 0.2);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares (targets 6.67, 7.36, 2.53, 1.61, Dark and Liver 4.83)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Chestnut')) {
      near(check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the plain black shades 7.7 : 2.3 of the 10, less the Smoky Black cream takes', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Black')) {
      near(check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the palomino shades at the fit (targets 1.05, 0.75, 0.45, 0.36, 0.24, 0.15 of 3)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Palomino')) {
      near(check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the buckskin shades at the fit (targets 1.35, 0.84, 0.51, 0.3 of 3)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Buckskin')) {
      near(check.names, shadePercent(check), check.tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray, roan and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Palomino',
      'Seal Brown',
    ]);
  });
});
