/**
 * Lavradeiro coat colors (Equoria-eggr7). The bead's targets (game estimates: Embrapa lists gray,
 * castanha, baia and alaza as the prevalent local phenotypes and gives no counts; never shown to
 * players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Gray 34%        every gray coat together
 *   Bay 34%         Standard 16.66, Golden 3.06, Blood 4.08, Copper 3.06, Mahogany 5.44, Honey 1.7, Wild 0
 *   Buckskin 15%    Classic 6.75, Golden 4.2, Buttermilk 2.55, Copper 1.5
 *   Chestnut 17%    Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55 + Liver 1.02
 * Solved in order: gray (G/g 0.34), then the E locus (e/e 0.2969), cream (n/Cr 0.2606) and the A locus
 * (A/A, A/At, At/At only: the bead has no black) on the remaining 66 percent. No dun, roan, pinto,
 * silver, champagne, leopard or splash.
 *
 * KNOWN COST (owner question Q-DESK-705): cream rolls independently of base colour, so
 * palomino : buckskin follows chestnut : bay and the bead's buckskin 15 with no palomino target cannot
 * be hit. The least-squares fit gives bay about 34.31 (target 34), buckskin about 12.09 (target 15),
 * chestnut about 14.49 (target 17) and palomino about 5.11 (target 0). The bay and buckskin groups
 * include their seal brown horses (At/At, 4 percent of each, Q-DESK-672). Dark and Liver Chestnut share one shade
 * weight and split it evenly, so the two are tested together. Wild Bay has no shade weight: it comes from the A+
 * pairs, rarely. The palomino shades have no sourced figure; they use the common
 * palomino split (documented default).
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-eggr7), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Family and gray shares are counted on a stream of their own (genotypes, one
 * million rolls); shades are measured on a stream of their own per family (the plain horses of the
 * family only). The last test proves every shade tolerance is smaller than the shift a 0.05 change in
 * that shade's own weight would cause.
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
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lavradeiro.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At and this breed has no a allele, so A/A 0.64, A/At 0.32, At/At 0.04: only
// At/At horses are seal brown, so the bay and buckskin coats keep 0.96 (bayKept) of each target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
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

// Family shares of the whole breed at the shipped fit (gray 0.34; e/e 0.2969, one Cream 0.241 on 66 percent).
// The bay and buckskin groups include their seal brown horses.
const fitPercent = { Bay: 34.31, Chestnut: 14.49, Palomino: 4.72, Buckskin: 11.18 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-eggr7 ("Equoria profile targets": named shade targets are
// percentages of all generated horses). The palomino figures are the documented default split (shares
// of the palomino family, no bead target).
const beadShade = {
  'Standard Bay': 16.5489,
  'Golden Bay': 3.0396,
  'Blood Bay': 4.0528,
  'Copper Bay': 3.0396,
  'Mahogany Bay': 5.4037,
  'Honey Bay': 1.6887,
  'Standard Chestnut': 4.93,
  'Red Chestnut': 5.44,
  'Light Chestnut': 1.87,
  'Golden Chestnut': 1.19,
  'Dark Chestnut': 1.785,
  'Liver Chestnut': 1.785,
  'Classic Buckskin': 6.75,
  'Golden Buckskin': 4.2,
  'Buttermilk Buckskin': 2.55,
  'Copper Buckskin': 1.5,
  'Classic Palomino': 0.35,
  'Golden Palomino': 0.25,
  'Light Palomino': 0.15,
  'Dark Palomino': 0.12,
  'Chocolate Palomino': 0.08,
  'Isabella Palomino': 0.05,
};
const beadFamilyTotal = { Bay: 34, Chestnut: 17, Palomino: 1, Buckskin: 15 };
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
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.1 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.1 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.08 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.05 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.08 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.05 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.05 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.05 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.05 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.05 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.05 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.1 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.1 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.08 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.05 },
];

const isPlain = genotype => genotype.G_Gray === 'g/g';
const noCream = genotype => genotype.Cr_Cream === 'n/n';
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
// The plain (non-gray) horses that make up each family (the bay and buckskin groups include seal brown).
const inFamily = {
  Bay: genotype => genotype.E_Extension.includes('E') && noCream(genotype),
  Chestnut: genotype => genotype.E_Extension === 'e/e' && noCream(genotype),
  Palomino: genotype => genotype.E_Extension === 'e/e' && creamed(genotype),
  Buckskin: genotype => genotype.E_Extension.includes('E') && creamed(genotype),
  TwoCreams: genotype => genotype.Cr_Cream === 'Cr/Cr',
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino'];

describe('Lavradeiro coat colors (Equoria-eggr7)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayInSample = 0;
  let grayWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lavradeiro.txt'));
    const rng = seededRng(20261214530);
    const shadeRng = seededRng(20261214531);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasTobiano', 'hasFrameOvero']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        grayInSample++;
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families and shades: genotypes from one stream, the plain horses of each family named on a stream
    // of their own.
    const familyRng = seededRng(20261214532);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214533 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (!isPlain(genotype)) {
        grayWhole++;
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
  }, 900000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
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

  it('rolls only the named coats and the grays, with no pattern flags', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(grayInSample).toBeGreaterThan(0);
  });

  it('rolls gray 34 of the whole breed', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - 34)).toBeLessThan(0.15);
  });

  it('rolls bay 34 at the target, buckskin and chestnut and palomino at the documented fit', () => {
    expect(Math.abs(wholePercent('Bay') - 34.31)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Bay') - 34)).toBeLessThan(0.5);
    expect(Math.abs(wholePercent('Buckskin') - 11.18)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - 14.49)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Palomino') - 4.72)).toBeLessThan(0.15);
    // the documented cream cost keeps each family within three points of the bead target: bays with Cream, one or two
    const perlinoNames = ['Perlino', 'Seal Perlino', 'Wild Perlino'];
    const perlinos = perlinoNames.reduce((sum, name) => sum + families.TwoCreams.counts.get(name), 0);
    expect(Math.abs(wholePercent('Buckskin') + (perlinos / familyRolls) * 100 - 15)).toBeLessThan(3);
    expect(Math.abs(wholePercent('Chestnut') - 17)).toBeLessThan(3);
    // no black coat is ever rolled
    expect([...counts.keys()].filter(name => /Black|Smoky/.test(name) && !/Seal Brown/.test(name))).toEqual([]);
  });

  it('rolls seal brown inside bay and buckskin: 4 percent of each group', () => {
    const sealShare = (family, names) =>
      (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
      fitPercent[family];
    expect(Math.abs(sealShare('Bay', sealBrownNames) - 34.31 * 0.04)).toBeLessThan(0.1);
    expect(Math.abs(sealShare('Buckskin', ['Seal Buckskin']) - 11.18 * 0.04)).toBeLessThan(0.1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(200000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.57)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkFamily('Chestnut');
  });

  it('rolls the palomino shades at the documented default split', () => {
    expect(families.Palomino.horses).toBeGreaterThan(40000);
    checkFamily('Palomino');
  });

  it('rolls the buckskin shades at the fit (bead shares 6.75, 4.2, 2.55, 1.5 of 15)', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(100000);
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

  it('keeps the seed file to base color, cream and gray, with no black allele', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.7394, 'n/Cr': 0.241, 'Cr/Cr': 0.0196 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no gray covers, a group of their own
    expect(Math.abs(wholePercent('TwoCreams') - 1.294)).toBeLessThan(0.06);
    expect([...families.TwoCreams.counts.keys()].sort()).toEqual(twoCreamNames);
  });
});
