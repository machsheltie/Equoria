/**
 * Petiso Argentino coat colors (Equoria-dkjwv). The bead's targets (game estimates: the Sociedad Rural
 * Argentina standard allows every coat and gives no counts; never shown to players), as shares of the
 * whole generated breed, in exclusive categories that sum to 100:
 *   Bay 28%         Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Chestnut 23%    Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Black 12%       Nonfading 9.24, Fading 2.76
 *   Gray 10%        every gray coat together
 *   Tobiano 10%     a pattern on top of any coat (tobiano horses are counted apart here)
 *   Overo or painted 7%   NOT ROLLED (Q-DESK-703): a research target only, no overo or Sabino 1 allele is
 *                          rolled. It is not held as a share: the 7 falls into the plain pool, and every other
 *                          coat is scaled up by about 1.084
 *   Buckskin 5%     Classic 2.25, Golden 1.4, Buttermilk 0.85, Copper 0.5
 *   Palomino 3%     Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Roan 2%         every roan coat together
 * OLD CONTRACT -> NEW CONTRACT (Q-DESK-703, 2026-12-14; Q-DESK-683 and 684): the old seed rolled frame
 * overo (O/n 0.0444 of the rest, 4 percent) and Sabino 1 (SB1/n 0.0349 of the rest, 3 percent) from the
 * generic "overo or painted 7" category. The owner ruled that frame and Sabino 1 are not inferred from
 * generic overo and unsupported alleles are held, so both loci are n/n only now. The one assertion
 * that asserted the removed inference (frame 4, sabino 3, together 7) is replaced by a check that no
 * frame or sabino horse ever rolls. Every other weight is unchanged, so the whole-breed shares below
 * are the old ones scaled by 0.7699 / 0.7102 = 1.084 (the plain pool grew from 71 to 76.99 percent).
 * Solved in order: tobiano (TO/to 0.10), gray (G/g 0.1205 of the rest = 10.845), roan (Rn/rn 0.0274 of
 * the rest = 2.169), then the E and A loci and cream (n/Cr 0.137) on the remaining 76.99 percent. No
 * dun, silver, champagne, leopard or splash.
 *
 * KNOWN COST (owner question Q-DESK-702; Q-DESK-703 hold): cream rolls independently of base colour, so
 * palomino : buckskin follows chestnut : bay and the bead's palomino 3 / buckskin 5 cannot both be hit,
 * and the unrolled painted 7 lifts every coat above its bead target. Shares of the whole breed at the
 * shipped weights: palomino 3.94 (bead 3), buckskin 4.83 (bead 5), bay 30.41 (bead 28), chestnut 24.80
 * (bead 23); cream on black makes Smoky Black (1.78, counted in the black family of 12), so plain
 * Nonfading and Fading Black total 11.23 and keep their 0.77 / 0.23 weights; gray 10.85 (bead 10) and
 * roan 2.17 (bead 2). These are constants worked out from the weights by hand, not read from the seed. Dark and
 * Liver Chestnut share one shade weight and split it evenly, so the two are tested together. Wild Bay has no shade
 * weight: it comes from the A+ pairs, rarely.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-dkjwv), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Shades are measured on a stream of their own per family (genotypes first, the
 * plain horses of the family only), so they are not at the mercy of one sample of the whole breed.
 * The last test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's
 * own weight would cause. The 33 seal brown modifier names the real namer can produce are split into the
 * ones this breed rolls and the ones it has no gene for, each absent name checked, with a lockstep test.
 *
 * Sizing (hard-coded counts; the sizing test reads the very same wholeChecks and shadeChecks tables the asserts
 * use, so loosening a tolerance there fails it): whole-breed checks use 400000 rolls (tobiano and gray at
 * 0.3, bay and chestnut at 0.3, black 0.25, roan 0.1, palomino 0.15, Smoky Black 0.12, seal brown 0.2,
 * Seal Buckskin 0.1); shade checks use the 1000000
 * genotype stream per family (about 37.9 thousand Palomino and 46.5 thousand Buckskin plain horses, the smallest).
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
import { describe, it, expect, beforeAll, afterEach } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namedDilutedColor, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Petiso Argentino.txt');
const rolls = 400000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At; At/a (0.073) and At/At (0.0146) horses are seal brown, the brown end of the
// researched bay share. A bay-based horse is 0.7303 of the E/- horses (everything but a/a), so the
// bay coats keep 0.88 (bayKept) of each bay target and 0.12 are seal brown.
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

// Family shares of the whole breed at the shipped fit (e/e 0.3732, a/a 0.2697, one Cream 0.132 on 76.99
// percent). The bay and buckskin groups include their seal brown horses.
const fitPercent = { Bay: 30.41, Chestnut: 24.8, Black: 11.23, Palomino: 3.79, Buckskin: 4.65 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-dkjwv ("Equoria profile targets": named shade targets are
// percentages of all generated horses). Family totals are the bead coat odds.
const beadShade = {
  'Standard Bay': 13.6078,
  'Golden Bay': 2.4994,
  'Blood Bay': 3.3325,
  'Copper Bay': 2.4994,
  'Mahogany Bay': 4.4433,
  'Honey Bay': 1.3885,
  'Standard Chestnut': 6.67,
  'Red Chestnut': 7.36,
  'Light Chestnut': 2.53,
  'Golden Chestnut': 1.61,
  'Dark Chestnut': 2.415,
  'Liver Chestnut': 2.415,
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

// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

// Whole-breed checks: one table read by the asserts AND the sizing test. Each is a category count (key) or
// the colour names counted (names); percent of the whole breed, tolerance in points.
const wholeChecks = [
  { label: 'tobiano', key: 'tobiano', percent: 10, tolerance: 0.3 },
  { label: 'gray', key: 'gray', percent: 10.85, tolerance: 0.3 },
  { label: 'roan', key: 'roan', percent: 2.17, tolerance: 0.1 },
  { label: 'bay + seal brown', names: [...bayNames, ...sealBrownNames], percent: 30.41, tolerance: 0.3 },
  { label: 'seal brown', names: sealBrownNames, percent: 30.41 * (1 - bayKept), tolerance: 0.2 },
  { label: 'chestnut', names: chestnutNames, percent: 24.8, tolerance: 0.3 },
  { label: 'black family', names: blackNames, percent: 12.95, tolerance: 0.25 },
  { label: 'palomino', names: palominoNames, percent: 3.79, tolerance: 0.15 },
  {
    label: 'buckskin + seal buckskin',
    names: [...buckskinNames, 'Seal Buckskin'],
    percent: 4.65,
    tolerance: 0.2,
  },
  { label: 'seal buckskin', names: ['Seal Buckskin'], percent: 4.65 * (1 - bayKept), tolerance: 0.1 },
  { label: 'smoky black', names: ['Smoky Black'], percent: 1.72, tolerance: 0.12 },
  { label: 'two Creams', names: twoCreamNames, percent: 0.385, tolerance: 0.05 },
];
const wholeCheck = label => wholeChecks.find(check => check.label === label);

// Seal brown modifier names the real namer can produce besides plain Seal Brown (named by shade): the three this
// breed's cream (one copy or two) and roan genes roll, and the 30 it has no gene for. The lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Brown Roan', 'Seal Perlino'];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];

const isPlain = genotype =>
  genotype.TO_Tobiano === 'to/to' &&
  genotype.O_FrameOvero === 'n/n' &&
  genotype.SB1_Sabino1 === 'n/n' &&
  genotype.G_Gray === 'g/g' &&
  genotype.Rn_Roan === 'rn/rn';
const hasBay = genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti !== 'a/a';
const noCream = genotype => genotype.Cr_Cream === 'n/n';
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
// The plain horses that make up each family (the bay and buckskin groups include seal brown). Horses with two Creams
// belong to none; their share is a check of its own.
const inFamily = {
  Bay: genotype => hasBay(genotype) && noCream(genotype),
  Chestnut: genotype => genotype.E_Extension === 'e/e' && noCream(genotype),
  Black: genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti === 'a/a' && noCream(genotype),
  Palomino: genotype => genotype.E_Extension === 'e/e' && creamed(genotype),
  Buckskin: genotype => hasBay(genotype) && creamed(genotype),
};

describe('Petiso Argentino coat colors (Equoria-dkjwv)', () => {
  // Memory guard (global test rule): the suite opens no resource, so a leak fails loudly at 1.5 GB rss.
  afterEach(() => {
    expect(process.memoryUsage().rss).toBeLessThan(1.5 * 1024 * 1024 * 1024);
  });

  let profile;
  const allNames = new Set(); // every colour name any horse of the whole-breed stream was given
  const counts = new Map();
  const flags = new Set();
  const categories = { tobiano: 0, frame: 0, sabino: 0, gray: 0, roan: 0 };
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Petiso Argentino.txt'));
    const rng = seededRng(20261214500);
    const shadeRng = seededRng(20261214501);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      allNames.add(phenotype.colorName);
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
          const name = namedBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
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
      'Wild Buckskin',
      ...twoCreamNames,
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

  it('rolls tobiano 10, gray 10.85 and roan 2.17 of the whole breed, and never a frame or sabino horse', () => {
    for (const check of wholeChecks.filter(c => c.key)) {
      expect([check.label, Math.abs(category(check.key) - check.percent) < check.tolerance]).toEqual([
        check.label,
        true,
      ]);
    }
    // Q-DESK-703: the painted 7 is not rolled, so no overo or Sabino 1 horse is ever generated
    expect(categories.frame).toBe(0);
    expect(categories.sabino).toBe(0);
  });

  it('rolls bay, chestnut, black, palomino and buckskin at the fit, cream coats and Smoky Black too', () => {
    for (const check of wholeChecks.filter(c => c.names)) {
      near(check.names, check.percent, check.tolerance);
    }
  });

  it('keeps the gap to the bead targets constant (Q-DESK-702 cream, Q-DESK-703 unrolled painted 7)', () => {
    // bead 28, 23, 12, 3 and 5: the fit is +2.41, +1.8, +0.95, +0.79 and -0.35 from them
    const gaps = [
      ['bay + seal brown', 28, 2.41],
      ['chestnut', 23, 1.8],
      ['black family', 12, 0.95],
      ['palomino', 3, 0.79],
      ['buckskin + seal buckskin', 5, -0.35],
    ];
    for (const [label, bead, gap] of gaps) {
      expect([label, Math.abs(wholeCheck(label).percent - (bead + gap)) < 0.001]).toEqual([label, true]);
    }
  });

  it('sizes every statistical check at 4 sd or more (literal 4, hard-coded counts, the same tables the asserts use)', () => {
    // whole-breed checks: the very wholeChecks the asserts read, on the 400000-horse stream
    for (const { label, percent, tolerance } of wholeChecks) {
      const sd = 100 * Math.sqrt(((percent / 100) * (1 - percent / 100)) / 400000);
      expect([label, tolerance / sd >= 4]).toEqual([label, true]);
      // and no looser than the 0.3 point cap, so a loosened assert fails here too
      expect([label, tolerance <= 0.3]).toEqual([label, true]);
    }
    // shade checks: within-family stream (the plain horses of the family), tolerance in whole-breed points
    const familyHorses = { Bay: 300000, Chestnut: 240000, Black: 110000, Palomino: 37000, Buckskin: 46000 };
    for (const { names, tolerance, family } of shadeChecks) {
      const q = names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];
      const sd = fitPercent[family] * Math.sqrt((q * (1 - q)) / familyHorses[family]);
      expect([names, tolerance / sd >= 4]).toEqual([names, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(200000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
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

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, allNames.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s', name => {
    expect([name, allNames.has(name)]).toEqual([name, true]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const producedNames = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        producedNames.add(namedDilutedColor(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(rollingSealModifierNames).toHaveLength(3);
    expect(absentSealModifierNames).toHaveLength(30);
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...producedNames].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !producedNames.has(name)).sort()).toEqual([]);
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

  it('keeps the seed file to base color, cream, gray, roan and tobiano (overo and Sabino 1 not rolled)', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.863, 'n/Cr': 0.132, 'Cr/Cr': 0.005 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    // Q-DESK-703: frame overo and Sabino 1 are not rolled (n/n only)
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });
});
