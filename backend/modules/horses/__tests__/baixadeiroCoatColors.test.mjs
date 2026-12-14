/**
 * Baixadeiro coat colors (Equoria-blj1u, corrected by Equoria-8j7tw). The research counts visible
 * coats of the Maranhao wetland horse (a 2016 study plus a later review: gray predominant, no
 * verified pampa, persa or leopard pattern; one Black horse among 305). The targets are game
 * estimates, never observations and never shown to players, as shares of the whole generated
 * breed in exclusive categories (every expected value below is a hard-coded constant, worked out
 * from the bead's figures by hand, never read from the seed under test):
 *   Gray 52 -> 53.07   every gray coat (age progressions are the engine's own)
 *   Bay 28 -> 28.58    Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4
 *   Roan 8 -> 8.16
 *   Buckskin 6 -> 6.12 Classic 2.7, Golden 1.68, Buttermilk 1.02, Copper 0.6
 *   Chestnut 3 -> 3.06 Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45 + Liver 0.18
 *   Black 1.00         rare default per Q-DESK-752 (one sampled Black proves it exists, no frequency)
 *   Unknown 3          visually white and miscellaneous coats, spread in proportion (x / 0.97)
 * The old contract was no black route at all (every share x / 0.97). The new contract carves the
 * rare default of 1 in 100 for Black proportionally from every other family (each share x 0.99).
 * Order per the 2016 study (gray, bay, roan, baio, alazao, black); shares are the bead's, no swap
 * was needed. The categories are classified in the order gray, roan, then the plain base coat.
 * A roan horse can carry cream, which keeps it in the roan category. Seal brown (owner ruling
 * 2026-12-11, Q-DESK-672) is the At/At horse and rolls inside the bay and buckskin families.
 *
 * KNOWN COST (constants-only checks below; owner questions Q-DESK-664 for cream and Q-DESK-752 for
 * Black): cream is independent of base colour, so it also turns chestnut into Palomino (0.59 of the
 * breed, not in the bead) and smoky black, and bay, buckskin and chestnut land at 28.40, 5.92 and
 * 2.84 against 28.58, 6.12 and 3.06. Dark Chestnut never rolls on its own (the engine names it
 * Liver Chestnut), so Dark and Liver are tested together. Wild Bay has no shade weight.
 *
 * Main stream: `mainRolls` seeded rolls sized so every tolerance is at least four standard
 * deviations of the sampling error (checked on six other seeds before this seed was fixed, worst
 * deviations in the commit body). The black shade split is checked on a forced-loci stream. Drives the real generator and color engine with the breed's real seed file
 * profile and a seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Baixadeiro.txt');
const mainRolls = 900000;
const mainSeed = 20261217;
const blackSeed = 20261218;
const blackRolls = 200000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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
const roanNames = ['Bay Roan', 'Buckskin Roan', 'Red Roan', 'Seal Brown Roan', 'Blue Roan', 'Palomino Roan'];

// Hard-coded expected shares of the whole breed in percent, with the sampling tolerance of each.
const families = [
  { label: 'bay including seal brown', names: [...bayNames, ...sealBrownNames], expected: 28.4014, tolerance: 0.25 },
  { label: 'seal brown', names: sealBrownNames, expected: 1.137, tolerance: 0.1 },
  {
    label: 'buckskin including seal buckskin',
    names: [...buckskinNames, 'Seal Buckskin'],
    expected: 5.9247,
    tolerance: 0.15,
  },
  { label: 'seal buckskin', names: ['Seal Buckskin'], expected: 0.2372, tolerance: 0.06 },
  { label: 'chestnut', names: chestnutNames, expected: 2.8449, tolerance: 0.1 },
  { label: 'palomino', names: palominoNames, expected: 0.5935, tolerance: 0.08 },
  { label: 'black including smoky black', names: [...blackNames, 'Smoky Black'], expected: 1.0, tolerance: 0.08 },
  { label: 'smoky black', names: ['Smoky Black'], expected: 0.1726, tolerance: 0.05 },
];
const shades = [
  { family: 'Bay', key: 'standard', names: ['Standard Bay'], expected: 13.3596, tolerance: 0.15 },
  { family: 'Bay', key: 'light', names: ['Golden Bay'], expected: 2.4538, tolerance: 0.1 },
  { family: 'Bay', key: 'blood', names: ['Blood Bay'], expected: 3.2717, tolerance: 0.1 },
  { family: 'Bay', key: 'copper', names: ['Copper Bay'], expected: 2.4538, tolerance: 0.1 },
  { family: 'Bay', key: 'dark', names: ['Mahogany Bay'], expected: 4.3623, tolerance: 0.12 },
  { family: 'Bay', key: 'honey', names: ['Honey Bay'], expected: 1.3632, tolerance: 0.1 },
  { family: 'Buckskin', key: 'standard', names: ['Classic Buckskin'], expected: 2.5594, tolerance: 0.1 },
  { family: 'Buckskin', key: 'golden', names: ['Golden Buckskin'], expected: 1.5925, tolerance: 0.1 },
  { family: 'Buckskin', key: 'cream', names: ['Buttermilk Buckskin'], expected: 0.9669, tolerance: 0.08 },
  { family: 'Buckskin', key: 'copper', names: ['Copper Buckskin'], expected: 0.5687, tolerance: 0.06 },
  { family: 'Chestnut', key: 'standard', names: ['Standard Chestnut'], expected: 0.825, tolerance: 0.08 },
  { family: 'Chestnut', key: 'medium', names: ['Red Chestnut'], expected: 0.9104, tolerance: 0.08 },
  { family: 'Chestnut', key: 'light', names: ['Light Chestnut'], expected: 0.3129, tolerance: 0.06 },
  { family: 'Chestnut', key: 'golden', names: ['Golden Chestnut'], expected: 0.1991, tolerance: 0.05 },
  { family: 'Chestnut', key: 'dark', names: ['Dark Chestnut', 'Liver Chestnut'], expected: 0.5974, tolerance: 0.08 },
];
const roanShares = [
  { names: ['Bay Roan'], expected: 5.744, tolerance: 0.15 },
  { names: ['Buckskin Roan'], expected: 1.198, tolerance: 0.08 },
  { names: ['Red Roan'], expected: 0.598, tolerance: 0.06 },
  { names: ['Seal Brown Roan'], expected: 0.2895, tolerance: 0.05 },
  { names: ['Blue Roan'], expected: 0.2106, tolerance: 0.05 },
  { names: ['Palomino Roan'], expected: 0.125, tolerance: 0.04 },
];

describe('Baixadeiro coat colors (Equoria-blj1u, Equoria-8j7tw)', () => {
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
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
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
      bump(blackShadeCounts, calculateBreedPhenotype(genotype, profile, blackRng).colorName);
    }
  }, 120000);

  const percent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / mainRolls) * 100;
  const grayPercent = () => percent(['GRAY']);
  const roanPercent = () => percent(roanNames);
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(percent(names) - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 53.07 and roan 8.1658 of all horses (the bead shares x / 0.97 x 0.99)', () => {
    expect(Math.abs(grayPercent() - 53.07)).toBeLessThan(0.25);
    expect(Math.abs(roanPercent() - 8.1658)).toBeLessThan(0.15);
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
    // constants only: bead share x 0.99 against the least-squares fit
    const gaps = { bay: 28.577 - 28.4014, buckskin: 6.1237 - 5.9247, chestnut: 3.0619 - 2.8449, palomino: 0.5935 };
    expect(gaps.bay).toBeGreaterThan(0.1);
    expect(gaps.bay).toBeLessThan(0.25);
    expect(gaps.buckskin).toBeLessThan(0.25);
    expect(gaps.chestnut).toBeLessThan(0.25);
    expect(percent(chestnutNames) + percent(palominoNames)).toBeGreaterThan(3.06);
  });

  it('documented cost: black takes 1 in 100 founders from the other families (rare default per Q-DESK-752)', () => {
    // constants only: black 1.0 is the rare default; gray, roan, bay, buckskin and chestnut each x 0.99
    expect(Math.abs(percent([...blackNames, 'Smoky Black']) - 1.0)).toBeLessThan(0.08);
    expect(Math.abs(53.07 / 53.61 - 0.99)).toBeLessThan(0.001);
    expect(Math.abs(percent(['GRAY']) / 53.61 - 0.99)).toBeLessThan(0.006);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, expected, tolerance, family } of shades.filter(check => check.family === 'Bay')) {
      expect([family, names, Math.abs(percent(names) - expected) < tolerance]).toEqual([family, names, true]);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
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
    const familyPercent = { Bay: 27.2644, Buckskin: 5.6875, Chestnut: 2.8449 };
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

  it('keeps the seed file honest: the Baixadeiro profile, a/a black at the rare default, no dun, breeding may add other pairs', () => {
    expect(breedName).toBe('Baixadeiro');
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A/A', 'A/At', 'At/At', 'a/a']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.6218, 'A/At': 0.311, 'At/At': 0.0389, 'a/a': 0.0283 });
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
