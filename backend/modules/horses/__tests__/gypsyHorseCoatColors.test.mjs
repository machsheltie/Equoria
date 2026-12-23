/**
 * Gypsy horse coat colors (Equoria-vzd96). The bead's targets (game estimates, never observations,
 * never shown to players), as shares of the whole generated breed, in eight exclusive categories
 * that sum to 100:
 *   Tobiano 50%    a pattern over any coat; tobiano horses are counted apart here
 *   Sabino 5%      a pattern over any coat, counted apart after tobiano
 *   Grey 3%        every gray coat that is not pinto
 *   Black 18%      Nonfading 13.86, Fading 4.14
 *   Bay 11%        Standard 5.39, Golden 0.99, Blood 1.32, Copper 0.99, Mahogany 1.76, Honey 0.55, Wild 0
 *   Chestnut 7%    Standard 2.03, Red 2.24, Light 0.77, Golden 0.49, Dark 1.05 + Liver 0.42
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.30
 * Classified in the order tobiano, sabino, gray, then the plain base coat; the seed file solves its
 * loci in the same order (TO/to 0.5, SB1/n 0.1 of the rest, G/g 0.0667 of the rest), leaving 42 per
 * cent of the breed to the E, A and cream loci. Breeding keeps any non-lethal genotype whose alleles
 * both belong to the breed, so this test covers starting horses only.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino :
 * buckskin follows chestnut : bay and the bead's palomino 3 / buckskin 3 cannot both be hit. The
 * least-squares fit (e/e 0.229, a/a 0.5559, n/Cr 0.244) gives palomino 2.35, buckskin 3.51,
 * chestnut 7.27 and bay 10.87, and cream on black makes Smoky Black (4.39, counted in the black
 * family of 18), so plain Nonfading and Fading Black total 13.61. The expected values below are
 * those fit values, written out as constants from the bead's targets (never computed from the
 * seed's weights).
 *
 * Seal brown (Q-DESK-672): 12% of the bay family is At/At or At/a, so the bay coats keep 0.88
 * (bayKept) and the seal brown coats are counted inside Bay 11. The only modifier on the seal brown
 * base is cream (Seal Buckskin, counted with the buckskin family); no roan, dun, silver, champagne
 * or leopard allele is allowed, so Seal Brown Roan and Seal Dun cannot occur.
 *
 * The genotype and the phenotype rolls each have their own seeded stream, 400,000 rolls, so the
 * small shares settle inside their tolerances.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Gypsy horse.txt');
const rolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.88;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Fit values (percent of the whole breed, Equoria-vzd96): the plain coats of each family and the
// shade key each shade name rolls from.
// Fitted family shares of the whole breed (percent), the numbers the cost check below compares with the bead.
const fitted = { bay: 10.87, black: 18, chestnut: 7.27, palomino: 2.35, buckskin: 3.51 };
const bayPlain = fitted.bay * bayKept;
const buckskinPlain = fitted.buckskin * bayKept;
const blackPlain = 18 - 4.39;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: bayPlain * 0.49,
    family: 'Bay',
    key: 'standard',
    familyPercent: bayPlain,
    tolerance: 0.15,
  },
  {
    names: ['Golden Bay'],
    percent: bayPlain * 0.09,
    family: 'Bay',
    key: 'light',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Blood Bay'],
    percent: bayPlain * 0.12,
    family: 'Bay',
    key: 'blood',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Copper Bay'],
    percent: bayPlain * 0.09,
    family: 'Bay',
    key: 'copper',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Mahogany Bay'],
    percent: bayPlain * 0.16,
    family: 'Bay',
    key: 'dark',
    familyPercent: bayPlain,
    tolerance: 0.12,
  },
  {
    names: ['Honey Bay'],
    percent: bayPlain * 0.05,
    family: 'Bay',
    key: 'honey',
    familyPercent: bayPlain,
    tolerance: 0.08,
  },
  {
    names: ['Standard Chestnut'],
    percent: 7.27 * 0.29,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: 7.27,
    tolerance: 0.12,
  },
  {
    names: ['Red Chestnut'],
    percent: 7.27 * 0.32,
    family: 'Chestnut',
    key: 'medium',
    familyPercent: 7.27,
    tolerance: 0.12,
  },
  {
    names: ['Light Chestnut'],
    percent: 7.27 * 0.11,
    family: 'Chestnut',
    key: 'light',
    familyPercent: 7.27,
    tolerance: 0.1,
  },
  {
    names: ['Golden Chestnut'],
    percent: 7.27 * 0.07,
    family: 'Chestnut',
    key: 'golden',
    familyPercent: 7.27,
    tolerance: 0.08,
  },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 7.27 * 0.21,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: 7.27,
    tolerance: 0.12,
  },
  {
    names: ['Nonfading Black'],
    percent: blackPlain * 0.77,
    family: 'Black',
    key: 'standard',
    familyPercent: blackPlain,
    tolerance: 0.14,
  },
  {
    names: ['Fading Black'],
    percent: blackPlain * 0.23,
    family: 'Black',
    key: 'faded',
    familyPercent: blackPlain,
    tolerance: 0.12,
  },
  {
    names: ['Classic Palomino'],
    percent: 2.35 * 0.35,
    family: 'Palomino',
    key: 'standard',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Golden Palomino'],
    percent: 2.35 * 0.25,
    family: 'Palomino',
    key: 'golden',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Light Palomino'],
    percent: 2.35 * 0.15,
    family: 'Palomino',
    key: 'light',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Dark Palomino'],
    percent: 2.35 * 0.12,
    family: 'Palomino',
    key: 'dark',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Chocolate Palomino'],
    percent: 2.35 * 0.08,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Isabella Palomino'],
    percent: 2.35 * 0.05,
    family: 'Palomino',
    key: 'isabella',
    familyPercent: 2.35,
    tolerance: 0.06,
  },
  {
    names: ['Classic Buckskin'],
    percent: buckskinPlain * 0.45,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: buckskinPlain,
    tolerance: 0.07,
  },
  {
    names: ['Golden Buckskin'],
    percent: buckskinPlain * 0.28,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: buckskinPlain,
    tolerance: 0.09,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: buckskinPlain * 0.17,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: buckskinPlain,
    tolerance: 0.1,
  },
  {
    names: ['Copper Buckskin'],
    percent: buckskinPlain * 0.1,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: buckskinPlain,
    tolerance: 0.08,
  },
];

describe('Gypsy horse coat colors (Equoria-vzd96)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // tobiano, sabino, gray
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Gypsy horse.txt'));
    const genotypeRng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSplash', 'isBrindle', 'isRoan']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        bump(categories, 'tobiano');
      } else if (phenotype.hasSabino) {
        bump(categories, 'sabino');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else {
        bump(counts, phenotype.colorName);
      }
    }
  }, 90000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls tobiano 50, sabino 5 and gray 3 of the whole breed', () => {
    expect(Math.abs(category('tobiano') - 50)).toBeLessThan(0.25);
    expect(Math.abs(category('sabino') - 5)).toBeLessThan(0.15);
    expect(Math.abs(category('gray') - 3)).toBeLessThan(0.15);
  });

  it('rolls only the named plain coats, with no white, leopard, roan, frame, splash or brindle', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...plainBlackNames,
      'Smoky Black',
      ...palominoNames,
      ...buckskinNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('rolls bay 11 and black 18 at the targets, chestnut and the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], fitted.bay, 0.2);
    near(sealBrownNames, fitted.bay * (1 - bayKept), 0.1);
    near([...plainBlackNames, 'Smoky Black'], fitted.black, 0.2);
    near(chestnutNames, fitted.chestnut, 0.2);
    near(palominoNames, fitted.palomino, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], fitted.buckskin, 0.15);
    near(['Seal Buckskin'], fitted.buckskin * (1 - bayKept), 0.1);
    near(['Smoky Black'], 4.39, 0.15);
  });

  // The documented cost (owner question Q-DESK-729, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 11, fitted.bay, -0.13],
    ['black with Smoky Black', 18, fitted.black, 0],
    ['chestnut', 7, fitted.chestnut, 0.27],
    ['palomino', 3, fitted.palomino, -0.65],
    ['buckskin with Seal Buckskin', 3, fitted.buckskin, 0.51],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-729): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls each shade at its share of the whole breed (Dark and Liver Chestnut together)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      near(names, percent, tolerance);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near([name], (fitted.bay * (1 - bayKept)) / 6, 0.06);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent, tolerance } of shadeChecks) {
      expect([names, tolerance <= 0.15]).toEqual([names, true]);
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

  it('keeps the seed file to base color, cream, gray, tobiano and sabino: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'TO_Tobiano', 'SB1_Sabino1'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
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
  });
});
