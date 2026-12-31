/**
 * Marajoara coat colors (Equoria-sog0f). The bead's targets are game estimates (never observations,
 * never shown to players), as shares of the whole generated breed in exclusive categories:
 *   Gray 26%       every horse that carries the gray allele G (any base coat; gray hides it)
 *   Bay 36%        Standard 17.64, Golden 3.24, Blood 4.32, Copper 3.24, Mahogany 5.76, Honey 1.8, Wild 0
 *   Chestnut 17%   Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55 + Liver 1.02
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Buckskin 11%   Classic 4.95, Golden 3.08, Buttermilk 1.87, Copper 1.1
 * Loci are solved in order: gray G/g 0.25 + G/G 0.01 (= 26, hides every base coat and cream), then
 * the E, A and cream loci on the other 74 percent by least squares (e/e 0.265, a/a 0.175,
 * n/Cr 0.205). No pinto, white, dun, roan, splash or leopard: those loci have one allowed pair.
 *
 * KNOWN COST (queued as an owner question): the loci roll independently, so cream lands on chestnut
 * and black as well as bay. The bead's buckskin 11 cannot be reached without Palomino, a coat the
 * bead does not list, and Smoky Black (counted in the black family). The shipped fit, pinned below
 * from the 74 percent pool (bay 44.87 x 0.795 etc.), is: Bay 35.67, Buckskin 9.20, Chestnut 15.59,
 * Palomino 4.02 (unlisted), Black 9.52 of which Smoky Black 1.95 (unlisted by name). The Palomino
 * shade weights are an assumed default, not sourced. Bay, black, gray targets are hit; chestnut and
 * buckskin fall short by 1.4 and 1.8 points.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE Bay (At/a 0.07 and At/At 0.019 over the non-a/a 0.825 = 10.79%). Cream on that
 * base is named Seal Buckskin and counted with Buckskin; the six Seal Brown shades are each 1/6
 * of the seal coats. The bead's Bay and Buckskin shade shares apply to the A/A, A/At and A/a rest
 * (bayKept 89.21%). No roan, dun or other modifier is allowed on At, so there is no Seal Brown Roan
 * or Seal Dun; cream on seal is the only modifier and it is named and counted here.
 *
 * Expected shares are hard-coded constants from the bead's targets and the fit above, never computed
 * from the seed's weights. Every tolerance is at most 0.15 points on its own seeded stream of one
 * million rolls; the last tests prove every shade tolerance is smaller than the shift a 0.05 change
 * in that shade's own weight would cause (so a wrong weight cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Marajoara.txt');
const rolls = 1000000;
const tolerance = 0.15;
// The two plain black shades split 0.77 : 0.23, so a 0.05 weight change moves Nonfading Black only
// 0.08 points; their tolerance is 0.07 so a wrong weight cannot pass.
const blackTolerance = 0.07;
// The palomino family is only 3.79 points, so a 0.05 change of Classic Palomino's weight moves it
// 0.117 points; the palomino shade tolerance is 0.10.
const palominoTolerance = 0.1;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealBrownKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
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

// A-carrying bay genotypes (A/A 0.304 + A/At 0.152 + A/a 0.28) over the non-a/a 0.825.
const bayKept = 0.8921;
// Fitted family shares of the whole breed (see the header): bead targets Bay 36, Buckskin 11.
const bayFit = 35.67;
const buckskinFit = 8.67;
const chestnutFit = 15.59;
const paloFit = 3.79;
const plainBlackFit = 7.57;
const sealBrownFit = 3.85;

// Each shade check: the names counted, the percent of the whole breed (bead shade share scaled to
// the fitted family), the family and shadeBias key whose weight sets it, and the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 15.4632, family: 'Bay', key: 'standard', familyPercent: bayFit * bayKept },
  { names: ['Golden Bay'], percent: 2.8402, family: 'Bay', key: 'light', familyPercent: bayFit * bayKept },
  { names: ['Blood Bay'], percent: 3.7869, family: 'Bay', key: 'blood', familyPercent: bayFit * bayKept },
  { names: ['Copper Bay'], percent: 2.8402, family: 'Bay', key: 'copper', familyPercent: bayFit * bayKept },
  { names: ['Mahogany Bay'], percent: 5.0492, family: 'Bay', key: 'dark', familyPercent: bayFit * bayKept },
  { names: ['Honey Bay'], percent: 1.5779, family: 'Bay', key: 'honey', familyPercent: bayFit * bayKept },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: sealBrownFit / 6,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealBrownFit,
  })),
  { names: ['Nonfading Black'], percent: 5.83, family: 'Black', key: 'standard', familyPercent: plainBlackFit },
  { names: ['Fading Black'], percent: 1.74, family: 'Black', key: 'faded', familyPercent: plainBlackFit },
  { names: ['Standard Chestnut'], percent: 4.52, family: 'Chestnut', key: 'standard', familyPercent: chestnutFit },
  { names: ['Red Chestnut'], percent: 4.99, family: 'Chestnut', key: 'medium', familyPercent: chestnutFit },
  { names: ['Light Chestnut'], percent: 1.72, family: 'Chestnut', key: 'light', familyPercent: chestnutFit },
  { names: ['Golden Chestnut'], percent: 1.09, family: 'Chestnut', key: 'golden', familyPercent: chestnutFit },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 3.27,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFit,
  },
  {
    names: ['Classic Buckskin'],
    percent: 3.482,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: buckskinFit * bayKept,
  },
  {
    names: ['Golden Buckskin'],
    percent: 2.167,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: buckskinFit * bayKept,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: 1.315,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: buckskinFit * bayKept,
  },
  {
    names: ['Copper Buckskin'],
    percent: 0.774,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: buckskinFit * bayKept,
  },
  { names: ['Classic Palomino'], percent: 1.3267, family: 'Palomino', key: 'standard', familyPercent: paloFit },
  { names: ['Golden Palomino'], percent: 0.9476, family: 'Palomino', key: 'golden', familyPercent: paloFit },
  { names: ['Light Palomino'], percent: 0.5686, family: 'Palomino', key: 'light', familyPercent: paloFit },
  { names: ['Dark Palomino'], percent: 0.4549, family: 'Palomino', key: 'dark', familyPercent: paloFit },
  { names: ['Chocolate Palomino'], percent: 0.3032, family: 'Palomino', key: 'chocolate', familyPercent: paloFit },
  { names: ['Isabella Palomino'], percent: 0.1895, family: 'Palomino', key: 'isabella', familyPercent: paloFit },
];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Marajoara coat colors (Equoria-sog0f)', () => {
  let profile;
  const counts = new Map(); // non-gray coats by colour name
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Marajoara.txt'));
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.isGrey) {
        grays++;
        continue;
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.isRoan ||
        phenotype.isAppaloosa ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 240000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, allowed = tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < allowed]).toEqual([names, true]);

  it('rolls gray at the target 26 of the whole breed', () => {
    expect(Math.abs((grays / rolls) * 100 - 26)).toBeLessThan(tolerance);
  });

  it('rolls bay (seal brown inside it) at the fit 35.67 of the bead 36, and black at the fit 9.41 of the bead 10', () => {
    near([...bayNames, ...sealBrownNames], bayFit);
    near(sealBrownNames, sealBrownFit);
    near(blackNames, 9.41);
    near(plainBlackNames, plainBlackFit);
    near(['Smoky Black'], 1.84);
  });

  it('rolls chestnut 15.59 (bead 17), palomino 3.79 (unlisted), buckskin 8.67 with Seal Buckskin 0.94 (bead 11)', () => {
    near(chestnutNames, chestnutFit);
    near(palominoNames, paloFit);
    near([...buckskinNames, 'Seal Buckskin'], buckskinFit);
    near(['Seal Buckskin'], 0.94);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown coats', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Seal Brown')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the plain black shades 5.83 : 1.74 (0.77 : 0.23 of the plain black the cream leaves)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent, blackTolerance);
    }
  });

  it('rolls each chestnut shade at its share of the fitted chestnut (Dark and Liver together 3.27)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('rolls each buckskin shade at the bead share of the fitted buckskin (Seal Buckskin counted apart)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Buckskin')) {
      near(names, percent);
    }
  });

  it('rolls the palomino shades at the assumed default map', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Palomino')) {
      near(names, percent, palominoTolerance);
    }
  });

  it('rolls only the named coats, never dun, white, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
      const allowed = { Black: blackTolerance, Palomino: palominoTolerance }[family] ?? tolerance;
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, allowed < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: gray, cream and the base loci only', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.795, 'n/Cr': 0.1933, 'Cr/Cr': 0.0117 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(twoCreamNames, 0.8658, 0.06);
  });
});
