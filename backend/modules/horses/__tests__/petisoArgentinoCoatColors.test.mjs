/**
 * Petiso Argentino coat colors (Equoria-dkjwv). The bead's targets (game estimates: the Sociedad Rural
 * Argentina standard allows every coat and gives no counts; never shown to players), as shares of the
 * whole generated breed, in exclusive categories that sum to 100:
 *   Bay 28%         Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Chestnut 23%    Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Black 12%       Nonfading 9.24, Fading 2.76
 *   Gray 10%        every gray coat together
 *   Tobiano 10%     a pattern on top of any coat (tobiano horses are counted apart here)
 *   Overo or painted 7%   split frame overo 4 and sabino 3 (documented default, see the seed header)
 *   Buckskin 5%     Classic 2.25, Golden 1.4, Buttermilk 0.85, Copper 0.5
 *   Palomino 3%     Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Roan 2%         every roan coat together
 * Solved in order: tobiano (TO/to 0.10), frame overo (O/n 0.0444 of the rest), sabino (SB1/n 0.0349 of
 * the rest), gray (G/g 0.1205 of the rest), roan (Rn/rn 0.0274 of the rest), then the E and A loci and
 * cream (n/Cr 0.137) on the remaining 71 percent. No dun, silver, champagne, leopard or splash.
 *
 * KNOWN COST (owner question Q-DESK-702): cream rolls independently of base colour, so palomino :
 * buckskin follows chestnut : bay and the bead's palomino 3 / buckskin 5 cannot both be hit. The
 * least-squares fit gives palomino about 3.63 (target 3), buckskin about 4.45 (target 5), bay about
 * 28.05, chestnut about 22.87; cream on black makes Smoky Black (about 1.64, counted in the black
 * family of 12), so plain Nonfading and Fading Black total about 10.36 and keep their 0.77 / 0.23
 * weights. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so the
 * two are tested together. Wild Bay has no shade weight, so it never rolls.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-dkjwv), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Shades are measured on a stream of their own per family (genotypes first, the
 * plain horses of the family only), so they are not at the mercy of one sample of the whole breed.
 * The last test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's
 * own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Petiso Argentino.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At; At/a (0.073) and At/At (0.0146) horses are seal brown, the brown end of the
// researched bay share. A bay-based horse is 0.7303 of the E/- horses (everything but a/a), so the
// bay coats keep 0.88 (bayKept) of each bay target and 0.12 are seal brown.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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

// Family shares of the whole breed at the shipped fit (e/e 0.3732, a/a 0.2697, n/Cr 0.137 on 71 percent).
// The bay and buckskin groups include their seal brown horses.
const fitPercent = { Bay: 28.05, Chestnut: 22.87, Black: 10.36, Palomino: 3.63, Buckskin: 4.45 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-dkjwv ("Equoria profile targets": named shade targets are
// percentages of all generated horses). Family totals are the bead coat odds.
const beadShade = {
  'Standard Bay': 13.72,
  'Golden Bay': 2.52,
  'Blood Bay': 3.36,
  'Copper Bay': 2.52,
  'Mahogany Bay': 4.48,
  'Honey Bay': 1.4,
  'Standard Chestnut': 6.67,
  'Red Chestnut': 7.36,
  'Light Chestnut': 2.53,
  'Golden Chestnut': 1.61,
  'Dark Chestnut': 3.45,
  'Liver Chestnut': 1.38,
  'Nonfading Black': 9.24,
  'Fading Black': 2.76,
  'Classic Buckskin': 2.25,
  'Golden Buckskin': 1.4,
  'Buttermilk Buckskin': 0.85,
  'Copper Buckskin': 0.5,
  'Classic Palomino': 1.05,
  'Golden Palomino': 0.75,
  'Light Palomino': 0.45,
  'Dark Palomino': 0.36,
  'Chocolate Palomino': 0.24,
  'Isabella Palomino': 0.15,
};
const beadFamilyTotal = { Bay: 28, Chestnut: 23, Black: 12, Palomino: 3, Buckskin: 5 };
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
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.05 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.05 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.05 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.05 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.05 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.05 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.05 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.05 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.05 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.05 },
];

const isPlain = genotype =>
  genotype.TO_Tobiano === 'to/to' &&
  genotype.O_FrameOvero === 'n/n' &&
  genotype.SB1_Sabino1 === 'n/n' &&
  genotype.G_Gray === 'g/g' &&
  genotype.Rn_Roan === 'rn/rn';
const hasBay = genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti !== 'a/a';
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
// The plain horses that make up each family (the bay and buckskin groups include seal brown).
const inFamily = {
  Bay: genotype => hasBay(genotype) && !creamed(genotype),
  Chestnut: genotype => genotype.E_Extension === 'e/e' && !creamed(genotype),
  Black: genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti === 'a/a' && !creamed(genotype),
  Palomino: genotype => genotype.E_Extension === 'e/e' && creamed(genotype),
  Buckskin: genotype => hasBay(genotype) && creamed(genotype),
};

describe('Petiso Argentino coat colors (Equoria-dkjwv)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  const categories = { tobiano: 0, frame: 0, sabino: 0, gray: 0, roan: 0 };
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Petiso Argentino.txt'));
    const rng = seededRng(20261214500);
    const shadeRng = seededRng(20261214501);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        categories.tobiano++;
      } else if (phenotype.hasFrameOvero) {
        categories.frame++;
      } else if (phenotype.hasSabino) {
        categories.sabino++;
      } else if (phenotype.isGrey) {
        categories.gray++;
      } else if (phenotype.isRoan || phenotype.colorName.includes('Roan')) {
        categories.roan++;
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Shades: genotypes from one stream, the plain horses of each family named on a stream of their own.
    const familyRng = seededRng(20261214502);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214503 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (!isPlain(genotype)) {
        continue;
      }
      for (const [family, belongs] of Object.entries(inFamily)) {
        if (belongs(genotype)) {
          const name = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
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

  it('rolls only the named coats, the grays, the roans and the pinto patterns, with no other flags', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano 10, frame overo 4, sabino 3, gray 10 and roan 2 of the whole breed', () => {
    expect(Math.abs(category('tobiano') - 10)).toBeLessThan(0.15);
    expect(Math.abs(category('frame') - 4)).toBeLessThan(0.1);
    expect(Math.abs(category('sabino') - 3)).toBeLessThan(0.1);
    expect(Math.abs(category('gray') - 10)).toBeLessThan(0.2);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(0.1);
    // overo or painted together: the bead's 7
    expect(Math.abs(category('frame') + category('sabino') - 7)).toBeLessThan(0.15);
  });

  it('rolls bay 28, chestnut 23 and black 12 at the targets, the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], 28, 0.3);
    near(sealBrownNames, 28.05 * (1 - bayKept), 0.2);
    near(chestnutNames, 23, 0.3);
    near(blackNames, 12, 0.25);
    near(palominoNames, 3.63, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], 4.45, 0.2);
    near(['Seal Buckskin'], 4.45 * (1 - bayKept), 0.1);
    // the documented cream cost keeps each cream family within a point of the bead target
    near(palominoNames, 3, 0.7);
    near([...buckskinNames, 'Seal Buckskin'], 5, 0.6);
  });

  it('rolls Smoky Black from cream on black: about 1.64 of the whole breed', () => {
    near(['Smoky Black'], 1.64, 0.12);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(200000);
    checkFamily('Bay');
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 4.83)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(150000);
    checkFamily('Chestnut');
  });

  it('rolls the plain black shades 9.24 : 2.76 of the 12, less the Smoky Black cream takes', () => {
    expect(families.Black.horses).toBeGreaterThan(50000);
    expect([...families.Black.counts.keys()].sort()).toEqual([...plainBlackNames].sort());
    checkFamily('Black');
  });

  it('rolls the palomino shades at the fit (bead shares 1.05, 0.75, 0.45, 0.36, 0.24, 0.15 of 3)', () => {
    expect(families.Palomino.horses).toBeGreaterThan(20000);
    checkFamily('Palomino');
  });

  it('rolls the buckskin shades at the fit (bead shares 2.25, 1.4, 0.85, 0.5 of 5)', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(25000);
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

  it('keeps the seed file to base color, cream, gray, roan and the pinto patterns', () => {
    const open = [
      'E_Extension',
      'A_Agouti',
      'Cr_Cream',
      'G_Gray',
      'Rn_Roan',
      'TO_Tobiano',
      'O_FrameOvero',
      'SB1_Sabino1',
    ];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'] });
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
