/**
 * Campeiro coat colors (Equoria-kbwzg). The bead's targets (game estimates from a morphometric
 * study; never shown to players), as shares of the whole generated breed, in exclusive categories
 * that sum to 100:
 *   Bay 40%        Standard 19.6, Golden 3.6, Blood 4.8, Copper 3.6, Mahogany 6.4, Honey 2, Wild 0
 *   Buckskin 29%   Classic 13.05, Golden 8.12, Buttermilk 4.93, Copper 2.9
 *   Gray 16%       every gray coat (age progressions are the engine's own)
 *   Black 5%       Nonfading 3.85, Fading 1.15
 *   Roan 5%
 *   Unknown 5%     documented default: spread in proportion, so every other target is divided by 0.95
 * The categories are classified in the order gray, roan, then the plain base coat; the seed file
 * solves its loci in the same order (gray G/g 16 / 95, roan Rn/rn 5 / 79 of the gray-free horses,
 * then a/a 5 / 74 and cream n/Cr 29 / 69 on the rest). No chestnut is in the bead, so only E/E
 * rolls. The expected shares below are hard-coded from the bead's targets, never computed from the
 * seed file's weights.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 7.43 percent of the non-black bases carry seal brown (At/At
 * and At/a), so the bay and buckskin shades keep 0.9257 of each target (bayKept) and the seal brown
 * coats take the rest. Seal Brown is counted inside the bay family, Seal Buckskin inside the buckskin
 * family and Seal Brown Roan inside the roan family; gray hides them.
 *
 * KNOWN COST: cream is independent of base colour, so it also turns black into Smoky Black
 * (29 / 69 of the black family), counted in the black family here. Plain black is then 0.5797 of the
 * family, so the bead's Nonfading 3.85 / Fading 1.15 cannot both be met as shares of the breed; the
 * 0.77 / 0.23 split of plain black is tested instead.
 *
 * Phenotype rolls (shades) use their own seeded stream. Tolerances are tight on purpose: the sample is
 * fixed by the seed, so each is a statement about the fit, and the last tests prove every shade
 * tolerance is smaller than the shift a 0.05 change in that shade's own weight would cause (so a wrong
 * weight cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Campeiro.txt');
// 900,000 rolls (was 400,000; Equoria-j6cg4) keep every 0.15 tolerance above 3.5 sampling deviations; the fixed sample keeps every run identical
const rolls = 900000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Seal brown takes 0.0693 of the 0.9324 non-black genotypes (At/At 0.0293 + At/a 0.04): the bay and
// buckskin shades keep 0.9257 of their targets (hard-coded from the ruled split, Equoria-2raf5).
const bayKept = 0.9257;
// Wild Bay (Equoria-j6cg4) takes one in a hundred of the A/A and A/a weight: 0.0063 of the 0.8631 that shows bay. On
// the cream horses the same share shows as Wild Buckskin.
const plainKept = 1 - 0.0063 / 0.8631;
const unknownKept = 0.95;
// Of all horses 0.4203 (29 / 69, buckskin : bay + buckskin) carry Cream: 0.3634 one copy and 0.0569 two.
const oneCream = 0.3634;
const twoCreams = 0.0569;
const buckskinTarget = 29 * (oneCream / 0.4203);
const blackFamily = 5 / unknownKept;
const plainBlack = blackFamily * (1 - oneCream - twoCreams);
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Campeiro coat colors (Equoria-kbwzg)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  const roanNames = new Map();
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Campeiro.txt'));
    const rng = seededRng(20261214);
    const shadeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'isBrindle',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const name = phenotype.colorName;
      if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
        bump(roanNames, name);
      } else {
        bump(counts, name);
      }
    }
  }, 60000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  // each shade check: names, expected percent of all horses, tolerance, shade map, key, family percent
  const bayShades = [
    [['Standard Bay'], 19.6, 'standard', 0.15],
    [['Golden Bay'], 3.6, 'light', 0.15],
    [['Blood Bay'], 4.8, 'blood', 0.15],
    [['Copper Bay'], 3.6, 'copper', 0.15],
    [['Mahogany Bay'], 6.4, 'dark', 0.15],
    [['Honey Bay'], 2, 'honey', 0.15],
  ].map(([names, target, key, tolerance]) => ({
    names,
    percent: (target / unknownKept) * bayKept * plainKept,
    tolerance,
    family: 'Bay',
    key,
    familyPercent: (40 / unknownKept) * bayKept * plainKept,
  }));
  const buckskinShades = [
    [['Classic Buckskin'], 0.45 * buckskinTarget, 'standard', 0.15],
    [['Golden Buckskin'], 0.28 * buckskinTarget, 'golden', 0.15],
    [['Buttermilk Buckskin'], 0.17 * buckskinTarget, 'cream', 0.15],
    [['Copper Buckskin'], 0.1 * buckskinTarget, 'copper', 0.15],
  ].map(([names, target, key, tolerance]) => ({
    names,
    percent: (target / unknownKept) * bayKept * plainKept,
    tolerance,
    family: 'Buckskin',
    key,
    familyPercent: (buckskinTarget / unknownKept) * bayKept * plainKept,
  }));
  const sealShades = sealBrownNames.map((name, index) => ({
    names: [name],
    percent: ((40 / unknownKept) * (1 - bayKept)) / 6,
    tolerance: 0.1,
    family: 'Seal Brown',
    key: sealKeys[index],
    familyPercent: (40 / unknownKept) * (1 - bayKept),
  }));
  const shadeChecks = [...bayShades, ...buckskinShades, ...sealShades];

  it('rolls gray 16 and roan 5 of all horses, spread over the 95 percent that are not Unknown', () => {
    expect(Math.abs(category('gray') - 16 / unknownKept)).toBeLessThan(0.25);
    expect(Math.abs(category('roan') - 5 / unknownKept)).toBeLessThan(0.2);
  });

  it('counts the roans on a seal brown base as Seal Brown Roan, inside the roan family', () => {
    expect(roanNames.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Bay Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Blue Roan')).toBeGreaterThan(0);
    // 5 / 0.95 roan, of which the seal brown bases (At/At 0.0293 + At/a 0.04 of the genotypes) are 0.0693
    const sealRoan = (roanNames.get('Seal Brown Roan') / rolls) * 100;
    expect(Math.abs(sealRoan - (5 / unknownKept) * 0.0693 * (1 - twoCreams))).toBeLessThan(0.1);
  });

  it('rolls bay (with seal brown), buckskin (with Seal Buckskin) and black (with Smoky Black) at the targets', () => {
    nearTarget([...bayNames, ...sealBrownNames], 40 / unknownKept, 0.25);
    nearTarget(sealBrownNames, (40 / unknownKept) * (1 - bayKept), 0.15);
    nearTarget([...buckskinNames, 'Wild Buckskin', 'Seal Buckskin'], buckskinTarget / unknownKept, 0.25);
    nearTarget(['Wild Bay'], (40 / unknownKept) * bayKept * (1 - plainKept), 0.08);
    nearTarget(['Wild Buckskin'], (buckskinTarget / unknownKept) * bayKept * (1 - plainKept), 0.08);
    nearTarget(['Seal Buckskin'], (buckskinTarget / unknownKept) * (1 - bayKept), 0.15);
    nearTarget([...blackNames, 'Smoky Black'], blackFamily * (1 - twoCreams), 0.2);
    nearTarget(['Smoky Black'], blackFamily * oneCream, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of bayShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each buckskin shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of buckskinShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls each seal brown shade at one sixth of the seal brown share', () => {
    for (const { names, percent, tolerance } of sealShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls the plain black shades 77 : 23 (the bead split 3.85 : 1.15), the rest being Smoky Black', () => {
    const nonfading = share(['Nonfading Black']);
    const fading = share(['Fading Black']);
    // 0.01 is smaller than the shift a 0.05 change of either black weight causes (checked below)
    expect(Math.abs(nonfading / (nonfading + fading) - 0.77)).toBeLessThan(0.01);
    expect(Math.abs((nonfading + fading) * 100 - plainBlack)).toBeLessThan(0.15);
    // the bead's Nonfading 3.85 / Fading 1.15 cannot both be met: Cream takes 29 / 69 of the family
    expect(nonfading * 100).toBeLessThan(3.85 / unknownKept);
    expect(fading * 100).toBeLessThan(1.15 / unknownKept);
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance <= 0.15 && tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
    // the plain black split: 0.01 is smaller than the shift a 0.05 change of either weight causes
    const black = profile.shadeBias.Black;
    const total = black.standard + black.faded;
    for (const key of ['standard', 'faded']) {
      const shifts = [0.05, -0.05].map(delta => {
        const changed = black[key] + delta;
        return Math.abs(changed / (total + delta) - black[key] / total);
      });
      expect([key, Math.min(...shifts) > 0.01]).toEqual([key, true]);
    }
  });

  it('rolls only the named coats, never chestnut, palomino, white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: E/E only, no dun, no lethal listed, only the supported pairs start', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.5797, 'n/Cr': 0.3634, 'Cr/Cr': 0.0569 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // 5.69 percent without the 16.84 of gray, and without the 0.26 of Perlino Roan
    nearTarget(twoCreamNames, 4.4733, 0.15);
  });
});
