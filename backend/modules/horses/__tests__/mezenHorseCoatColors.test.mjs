/**
 * Mezen horse coat colors (Equoria-er1mq). The bead's targets (game estimates: Russian breed descriptions
 * list black, bay and chestnut with gray, dun-type and roan less often and give no counts; never shown to
 * players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Black 27%      Nonfading 20.79, Fading 6.21
 *   Bay 29%        Standard 14.21, Golden 2.61, Blood 3.48, Copper 2.61, Mahogany 4.64, Honey 1.45, Wild 0
 *   Chestnut 18%   Standard 5.22, Red 5.76, Light 1.98, Golden 1.26, Dark 2.7 + Liver 1.08
 *   Dun 19%        every dun coat together (Grulla, Bay Dun, Red Dun and their cream and seal variants)
 *   Gray 4%        every gray coat together
 *   Roan 2%        every roan coat together
 *   Buckskin 1%    Classic 0.45, Golden 0.28, Buttermilk 0.17, Copper 0.1
 * Solved in order: gray (G/g 0.04), roan (Rn/rn 0.0208 of the rest), dun (D/nd2 0.2021 of the rest), then
 * the E and A loci and cream (n/Cr 0.026) on the remaining 75 percent. Only D is dun (nd1 and nd2 never
 * are; owner ruling). No silver, champagne, pinto, leopard or splash.
 *
 * The dun 19 splits by base in proportion to the base mix (a documented default; the bead gives no
 * per-base dun shares): Grulla based about 6.83, bay based about 7.52, Red Dun based about 4.66.
 *
 * KNOWN COST (owner question Q-DESK-704): cream rolls independently of base colour, so a buckskin
 * of 1 comes with a little palomino. The least-squares fit gives buckskin about 0.77 (target 1), palomino
 * about 0.48 (no target), bay about 28.9, chestnut about 17.9; cream on black makes Smoky Black (about
 * 0.70, counted in the black family of 27), so plain Nonfading and Fading Black total about 26.25 and keep
 * their 0.77 / 0.23 weights. Cream on a dun horse names it Dunskin, Dunalino or Smoky Grulla; those are
 * counted in the dun family. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 12 percent of the bay-based horses are seal brown (At/a and
 * At/At), so the bay coats keep 0.88 (bayKept) of each bay target.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-er1mq), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Shades are measured on a stream of their own per family (genotypes first, the
 * plain horses of the family only), so they are not at the mercy of one sample of the whole breed.
 * The last tests prove every shade tolerance is smaller than the shift a 0.05 change in that shade's
 * own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, noteWrongCreamName, sampledWithin } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mezen horse.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At; At/a and At/At horses are seal brown, 12 percent of the bay-based horses.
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
const grullaNames = ['Grulla', 'Smoky Grulla'];
const bayDunNames = ['Bay Dun', 'Seal Dun', 'Dunskin', 'Seal Brown Dunskin'];
const redDunNames = ['Red Dun', 'Dunalino'];
const dunNames = [...grullaNames, ...bayDunNames, ...redDunNames];

// Family shares of the whole breed at the shipped fit (e/e 0.245, a/a 0.476, n/Cr 0.025 on the 75 percent
// plain pool): plain (uncreamed) horses of each family. The bay and buckskin groups include seal brown.
const fitPercent = { Bay: 28.9, Chestnut: 17.9, Black: 26.25, Palomino: 0.4615, Buckskin: 0.7404 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-er1mq ("Equoria profile targets": named shade targets are
// percentages of all generated horses). Family totals are the bead coat odds.
const beadShade = {
  'Standard Bay': 14.0937,
  'Golden Bay': 2.5886,
  'Blood Bay': 3.4515,
  'Copper Bay': 2.5886,
  'Mahogany Bay': 4.602,
  'Honey Bay': 1.4381,
  'Standard Chestnut': 5.22,
  'Red Chestnut': 5.76,
  'Light Chestnut': 1.98,
  'Golden Chestnut': 1.26,
  'Dark Chestnut': 1.89,
  'Liver Chestnut': 1.89,
  'Nonfading Black': 20.79,
  'Fading Black': 6.21,
  'Classic Buckskin': 0.45,
  'Golden Buckskin': 0.28,
  'Buttermilk Buckskin': 0.17,
  'Copper Buckskin': 0.1,
};
const beadFamilyTotal = { Bay: 29, Chestnut: 18, Black: 27, Buckskin: 1 };
// Whole-breed percent of a shade: its share of the bead family, kept by the seal brown split, times the
// family's fitted percent of the whole breed.
const shadePercent = (names, family) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family]) *
  keptOfGroup[family] *
  fitPercent[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the
// tolerance in points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', tolerance: 0.1 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', tolerance: 0.1 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', tolerance: 0.1 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', tolerance: 0.12 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', tolerance: 0.06 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.15 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.15 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.1 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.08 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.12 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.1 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.1 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.015 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.015 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.015 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.015 },
];

const isPlain = genotype => genotype.G_Gray === 'g/g' && genotype.Rn_Roan === 'rn/rn' && genotype.D_Dun === 'nd2/nd2';
const hasBay = genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti !== 'a/a';
const creamed = genotype => genotype.Cr_Cream !== 'n/n';
const oneCream = genotype => genotype.Cr_Cream === 'n/Cr';
// The plain horses that make up each family (the bay and buckskin groups include seal brown).
// Horses with two Creams belong to none of them.
const inFamily = {
  Bay: genotype => hasBay(genotype) && !creamed(genotype),
  Chestnut: genotype => genotype.E_Extension === 'e/e' && !creamed(genotype),
  Black: genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti === 'a/a' && !creamed(genotype),
  Palomino: genotype => genotype.E_Extension === 'e/e' && oneCream(genotype),
  Buckskin: genotype => hasBay(genotype) && oneCream(genotype),
};

// Two Creams without Roan (the roan coats are counted together): too rare to ask the stream for each name.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('Mezen horse coat colors (Equoria-er1mq)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const wrongCreamNames = new Set();
  const categories = { gray: 0, roan: 0 };
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mezen horse.txt'));
    const rng = seededRng(20261214520);
    const shadeRng = seededRng(20261214521);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasTobiano', 'hasSabino']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        categories.gray++;
      } else if (phenotype.isRoan || phenotype.colorName.includes('Roan')) {
        categories.roan++;
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Shades: genotypes from one stream, the plain horses of each family named on a stream of their own.
    const familyRng = seededRng(20261214522);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214523 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (!isPlain(genotype)) {
        continue;
      }
      for (const [family, belongs] of Object.entries(inFamily)) {
        if (belongs(genotype)) {
          const name = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
          noteWrongCreamName(wrongCreamNames, genotype, name);
          families[family].horses++;
          families[family].counts.set(name, (families[family].counts.get(name) ?? 0) + 1);
        }
      }
    }
  }, 600000);

  const category = key => (categories[key] / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // Whole-breed share of a shade: its share of the plain horses of the family times the family percent.
  const measuredShade = ({ names, family }) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
    fitPercent[family];
  const checkFamily = family => {
    for (const check of shadeChecks.filter(c => c.family === family)) {
      expect([
        check.names,
        Math.abs(measuredShade(check) - shadePercent(check.names, family)) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats, the duns, the grays and the roans, with no other flags', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...dunNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls gray 4 and roan 2 of the whole breed', () => {
    expect(Math.abs(category('gray') - 4)).toBeLessThan(0.15);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(0.1);
  });

  it('rolls two Creams on 1 in 1,000 horses', () => {
    // 0.1 x 0.96 not gray x 0.9792 not roan.
    near(twoCreamNames, 0.094, sampledWithin(0.094, rolls));
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('rolls the dun coats (Grulla, Bay Dun, Red Dun and their variants) at 19 of the whole breed', () => {
    near(dunNames, 18.98, 0.3);
  });

  it('splits the dun by base: Grulla based 6.83, bay based 7.52, Red Dun based 4.66 (documented default)', () => {
    near(grullaNames, 6.823, 0.3);
    near(bayDunNames, 7.513, 0.3);
    near(redDunNames, 4.655, 0.3);
    // the bead favors grulla and bay dun over red dun
    expect(share(grullaNames)).toBeGreaterThan(share(redDunNames));
    expect(share(bayDunNames)).toBeGreaterThan(share(redDunNames));
  });

  it('rolls bay 29, chestnut 18 and black 27 at the targets, the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], 29, 0.3);
    near(sealBrownNames, 28.9 * (1 - bayKept), 0.2);
    near(chestnutNames, 18, 0.3);
    near(blackNames, 27, 0.25);
    near([...buckskinNames, 'Seal Buckskin'], 0.7404, 0.15);
    near(palominoNames, 0.4615, 0.1);
    // the documented cream cost keeps buckskin within a quarter point of the bead target
    near([...buckskinNames, 'Seal Buckskin'], 1, 0.3);
  });

  it('rolls Smoky Black from cream on black: about 0.67 of the whole breed', () => {
    near(['Smoky Black'], 0.673, 0.12);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(200000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.78)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkFamily('Chestnut');
  });

  it('rolls the plain black shades 20.79 : 6.21 of the 27, less the Smoky Black cream takes', () => {
    expect(families.Black.horses).toBeGreaterThan(150000);
    expect([...families.Black.counts.keys()].sort()).toEqual([...plainBlackNames].sort());
    checkFamily('Black');
  });

  it('rolls the buckskin shades at the fit (bead shares 0.45, 0.28, 0.17, 0.1 of 1)', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(5000);
    checkFamily('Buckskin');
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[family];
      const scale = fitPercent[family] * keptOfGroup[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, dun, gray and roan', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    // only D is dun (owner ruling): nd1 never appears, and nd2 only as the non-dun partner
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.disallowedCombinations).toEqual({});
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
  });
});
