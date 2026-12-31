/**
 * Baixadeiro coat colors (Equoria-blj1u, corrected by Equoria-8j7tw, Black rate set by Equoria-eb2io).
 * The research counts visible coats of the Maranhao wetland horse (a 2016 study plus a later review:
 * gray predominant, no verified pampa, persa or leopard pattern; one Black horse among 305). The
 * targets are game estimates, never observations and never shown to players, as shares of the whole
 * generated breed in exclusive categories (every expected value below is a hard-coded constant,
 * worked out from the bead's figures by hand, never read from the seed under test):
 *   Gray 52 -> 53.43   every gray coat (age progressions are the engine's own)
 *   Bay 28 -> 28.77    Standard 13.45, Golden 2.47, Blood 3.29, Copper 2.47, Mahogany 4.39, Honey 1.37 (non-seal, fitted)
 *   Roan 8 -> 8.22
 *   Buckskin 6 -> 6.17 Classic 2.58, Golden 1.60, Buttermilk 0.97, Copper 0.57 (non-seal, fitted)
 *   Chestnut 3 -> 3.08 Standard 0.83, Red 0.92, Light 0.31, Golden 0.20, Dark and Liver together 0.60 (fitted)
 *   Black 0.33         the study's own share, one Black horse among 305 (Dot's batch-02 research)
 *   Unknown 3          visually white and miscellaneous coats, spread in proportion (x / 0.97)
 * Old contract (Equoria-8j7tw): Black was the interim rare default of 1.00 (1 in 100, Q-DESK-752) and
 * every other share was x / 0.97 x 0.99. New contract (owner answer to Q-DESK-752, real-world data
 * as close as possible): Black is 0.33, the study's visible share (1 / 305), and every other share
 * is x / 0.97 x 0.9967. The count is a visible-coat count of adults sampled in 2003-04, not a base
 * genotype frequency; there is no better number. Order per the 2016 study (gray, bay, roan, baio,
 * alazao, black); shares are the bead's, no swap was needed. The categories are classified in the
 * order gray, roan, then the plain base coat. A roan horse can carry cream, which keeps it in the
 * roan category. Seal brown (owner ruling 2026-12-11, Q-DESK-672) is the At/At horse and rolls
 * inside the bay and buckskin families.
 *
 * KNOWN COST (constants-only checks below; owner question Q-DESK-664 for cream): cream is
 * independent of base colour, so it also turns chestnut into Palomino (0.60 of the breed, not in
 * the bead) and smoky black, and bay, buckskin and chestnut land at 28.59, 5.97 and 2.86 against
 * 28.77, 6.17 and 3.08. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight.
 *
 * Main stream: `mainRolls` seeded rolls sized so every tolerance is at least four standard
 * deviations of the sampling error (checked on six other seeds before this seed was fixed, worst
 * deviations in the commit body). The black shade split is checked on a forced-loci stream. Drives
 * the real generator and color engine with the breed's real seed file profile and a seeded RNG, so
 * every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Baixadeiro.txt');
const mainRolls = 900000;
const mainSeed = 20261217;
const blackSeed = 20261218;
const blackRolls = 200000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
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
const blackNames = ['Nonfading Black', 'Fading Black'];
const roanNames = [
  'Bay Roan',
  'Buckskin Roan',
  'Red Roan',
  'Seal Brown Roan',
  'Blue Roan',
  'Palomino Roan',
  'Perlino Roan',
];

// Hard-coded expected shares of the whole breed in percent, with the sampling tolerance of each.
const families = [
  { label: 'bay including seal brown', names: [...bayNames, ...sealBrownNames], expected: 28.5947, tolerance: 0.25 },
  { label: 'seal brown', names: sealBrownNames, expected: 1.1432, tolerance: 0.1 },
  {
    label: 'buckskin including seal buckskin',
    names: [...buckskinNames, 'Seal Buckskin'],
    expected: 5.6455,
    tolerance: 0.15,
  },
  { label: 'seal buckskin', names: ['Seal Buckskin'], expected: 0.2272, tolerance: 0.06 },
  { label: 'chestnut', names: chestnutNames, expected: 2.8621, tolerance: 0.1 },
  { label: 'palomino', names: palominoNames, expected: 0.5687, tolerance: 0.08 },
  { label: 'black including smoky black', names: [...blackNames, 'Smoky Black'], expected: 0.3288, tolerance: 0.03 },
  { label: 'smoky black', names: ['Smoky Black'], expected: 0.0545, tolerance: 0.015 },
];
const shades = [
  { family: 'Bay', key: 'standard', names: ['Standard Bay'], expected: 13.4512, tolerance: 0.15 },
  { family: 'Bay', key: 'light', names: ['Golden Bay'], expected: 2.4706, tolerance: 0.1 },
  { family: 'Bay', key: 'blood', names: ['Blood Bay'], expected: 3.2942, tolerance: 0.1 },
  { family: 'Bay', key: 'copper', names: ['Copper Bay'], expected: 2.4706, tolerance: 0.1 },
  { family: 'Bay', key: 'dark', names: ['Mahogany Bay'], expected: 4.3922, tolerance: 0.12 },
  { family: 'Bay', key: 'honey', names: ['Honey Bay'], expected: 1.3726, tolerance: 0.1 },
  { family: 'Buckskin', key: 'standard', names: ['Classic Buckskin'], expected: 2.4382, tolerance: 0.1 },
  { family: 'Buckskin', key: 'golden', names: ['Golden Buckskin'], expected: 1.5171, tolerance: 0.1 },
  { family: 'Buckskin', key: 'cream', names: ['Buttermilk Buckskin'], expected: 0.9211, tolerance: 0.08 },
  { family: 'Buckskin', key: 'copper', names: ['Copper Buckskin'], expected: 0.5418, tolerance: 0.06 },
  { family: 'Chestnut', key: 'standard', names: ['Standard Chestnut'], expected: 0.83, tolerance: 0.08 },
  { family: 'Chestnut', key: 'medium', names: ['Red Chestnut'], expected: 0.9159, tolerance: 0.08 },
  { family: 'Chestnut', key: 'light', names: ['Light Chestnut'], expected: 0.3148, tolerance: 0.06 },
  { family: 'Chestnut', key: 'golden', names: ['Golden Chestnut'], expected: 0.2003, tolerance: 0.05 },
  { family: 'Chestnut', key: 'dark', names: ['Dark Chestnut', 'Liver Chestnut'], expected: 0.601, tolerance: 0.08 },
];
const roanShares = [
  { names: ['Bay Roan'], expected: 5.8837, tolerance: 0.15 },
  { names: ['Buckskin Roan'], expected: 1.1691, tolerance: 0.08 },
  { names: ['Red Roan'], expected: 0.6134, tolerance: 0.06 },
  { names: ['Seal Brown Roan'], expected: 0.2937, tolerance: 0.05 },
  { names: ['Blue Roan'], expected: 0.0705, tolerance: 0.02 },
  { names: ['Perlino Roan'], expected: 0.0583, tolerance: 0.02 },
  { names: ['Palomino Roan'], expected: 0.1219, tolerance: 0.02 },
];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Baixadeiro coat colors (Equoria-blj1u, Equoria-8j7tw, Equoria-eb2io)', () => {
  let profile;
  let breedName;
  const counts = new Map(); // coat name -> rolls, gray folded into one entry
  const flags = new Set();
  let offList = 0;
  const blackShadeCounts = new Map();

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Baixadeiro.txt'));
    const rng = seededRng(mainSeed);
    for (let i = 0; i < mainRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, rng);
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
      bump(counts, phenotype.isGrey ? 'GRAY' : phenotype.colorName);
    }
    // forced-loci stream: a plain black horse (E/E, a/a, no cream, not gray, not roan)
    const blackRng = seededRng(blackSeed);
    for (let i = 0; i < blackRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, blackRng),
        E_Extension: 'E/E',
        A_Agouti: 'a/a',
        Cr_Cream: 'n/n',
        G_Gray: 'g/g',
        Rn_Roan: 'rn/rn',
      };
      bump(blackShadeCounts, namedBreedPhenotype(genotype, profile, blackRng).colorName);
    }
  }, 120000);

  const percent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / mainRolls) * 100;
  const grayPercent = () => percent(['GRAY']);
  const roanPercent = () => percent(roanNames);
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(percent(names) - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 53.43 and roan 8.2106 of all horses (the bead shares x / 0.97 x 0.9967, less the roans two Creams hide)', () => {
    expect(Math.abs(grayPercent() - 53.43)).toBeLessThan(0.25);
    expect(Math.abs(roanPercent() - 8.2106)).toBeLessThan(0.15);
  });

  it('rolls each roan coat by its own name, Seal Brown Roan and Blue Roan included', () => {
    for (const { names, expected, tolerance } of roanShares) {
      nearTarget(names, expected, tolerance);
    }
  });

  it('rolls bay, seal brown, buckskin, seal buckskin, chestnut, palomino and black at their fitted shares', () => {
    for (const { names, expected, tolerance } of families) {
      nearTarget(names, expected, tolerance);
    }
  });

  it('keeps the study order: gray, bay, roan, buckskin, chestnut, then black last (rank order per the 2016 study)', () => {
    const chestnutFamily = percent([...chestnutNames, ...palominoNames]);
    const order = [
      grayPercent(),
      percent(families[0].names),
      roanPercent(),
      percent([...buckskinNames, 'Seal Buckskin']),
      chestnutFamily,
      percent([...blackNames, 'Smoky Black']),
    ];
    expect(order).toEqual([...order].sort((a, b) => b - a));
  });

  it('documented cost: bay, buckskin and chestnut sit under the bead shares by the cream fit (Q-DESK-664)', () => {
    // constants only: bead share x 0.9967 against the least-squares fit; buckskin and palomino with one Cream or two
    const gaps = { bay: 28.7707 - 28.5947, buckskin: 6.1652 - 5.965, chestnut: 3.0826 - 2.8621, palomino: 0.5971 };
    expect(gaps.bay).toBeGreaterThan(0.1);
    expect(gaps.bay).toBeLessThan(0.25);
    expect(gaps.buckskin).toBeLessThan(0.25);
    expect(gaps.chestnut).toBeLessThan(0.25);
    expect(percent(chestnutNames) + percent(palominoNames)).toBeGreaterThan(3.08);
  });

  it('documented cost: black is the 2016 study share, 1 in 305 (0.33), taken proportionally from the other families (Q-DESK-752)', () => {
    // constants only: black 0.33 is the study share (1 of 305); gray, roan, bay, buckskin and chestnut each x 0.9967
    expect(Math.abs(1 / 305 - 0.0033)).toBeLessThan(0.0001);
    expect(Math.abs(percent([...blackNames, 'Smoky Black']) - 0.3288)).toBeLessThan(0.03);
    expect(Math.abs(53.43 / 53.6082 - 0.9967)).toBeLessThan(0.001);
    expect(Math.abs(percent(['GRAY']) / 53.6082 - 0.9967)).toBeLessThan(0.006);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, expected, tolerance, family } of shades.filter(check => check.family === 'Bay')) {
      expect([family, names, Math.abs(percent(names) - expected) < tolerance]).toEqual([family, names, true]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each buckskin shade at its share of the whole breed', () => {
    for (const { names, expected, tolerance } of shades.filter(check => check.family === 'Buckskin')) {
      nearTarget(names, expected, tolerance);
    }
  });

  it('rolls each chestnut shade near its share of the whole breed (Dark and Liver together)', () => {
    for (const { names, expected, tolerance } of shades.filter(check => check.family === 'Chestnut')) {
      nearTarget(names, expected, tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const familyPercent = { Bay: 27.4515, Buckskin: 5.4183, Chestnut: 2.8621 };
    for (const { names, tolerance, family, key } of shades) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent[family];
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent[family] - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('rolls a plain black horse as Nonfading Black 0.77 and Fading Black 0.23 (forced-loci stream)', () => {
    // 0.05 of weight moves the split by 0.0109 / 0.0121, so a tolerance of 0.006 (more than 4 sigma at 200k) catches it
    const total = [...blackShadeCounts.values()].reduce((sum, value) => sum + value, 0);
    expect(total).toBe(blackRolls);
    expect(Math.abs((blackShadeCounts.get('Nonfading Black') ?? 0) / total - 0.77)).toBeLessThan(0.006);
    expect(Math.abs((blackShadeCounts.get('Fading Black') ?? 0) / total - 0.23)).toBeLessThan(0.006);
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
  });

  it('rolls only the named coats, never white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      'GRAY',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      'Smoky Black',
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      ...roanNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the Baixadeiro profile, a/a black at the study share, no dun, breeding may add other pairs', () => {
    expect(breedName).toBe('Baixadeiro');
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual([
      'A+/A',
      'A+/A+',
      'A+/At',
      'A+/a',
      'A/A',
      'A/At',
      'At/At',
      'a/a',
    ]);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'A/A': 0.6276,
      'A/At': 0.317,
      'At/At': 0.0396,
      'a/a': 0.0095,
      'A+/A': 0.0063,
    });
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.8274, 'n/Cr': 0.1644, 'Cr/Cr': 0.0082 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    nearTarget(
      twoCreamNames.filter(name => name !== 'Perlino Roan'),
      0.3236,
      0.05,
    );
  });
});
