/**
 * Abyssinian coat colors (Equoria-8tm3u). Owner ruling 2026-12-10 (chat), verbatim: "Abyssinians- all chestnut, bay,
 * black, seal shades. All palomino, buckskin shades. All gray shades. Yes to nd2. Smoky black, smoky cream, cremello,
 * perlino, seal perlino, wild perlino, sealskin. Anything else does not belong in Abyssinian." Q-DESK-648 A (Seal
 * Buckskin and Wild Buckskin follow from the list), Q-DESK-649 A (about 1 in 12 carries cream, 1 in 14 is seal based,
 * 1 in 30 is wild bay), Q-DESK-650 B (Sabino and Rabicano out; ordinary shading stays). Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): no cream, no wild bay allele, Dun nd1/nd1, nd1/nd2 and nd2/nd2, Roan Rn/rn
 * 4 per cent, Sabino SB1/n 3 per cent, Rabicano 5 per cent, shade tables of three shades per family and Red/Blue Roan
 * shades. New contract: the owner's allowed list below.
 *
 * Whole-breed targets (hard-coded): cream carriers n/Cr 7.83 + Cr/Cr 0.50 = 8.33 (1 in 12); seal based
 * 0.72 x (At/At 0.0096 + At/a 0.0896) = 7.1424 (1 in 14); wild bay base 0.72 x A+ pairs 0.0463 = 3.3336 (1 in 30);
 * gray 13 (g/g 0.87). Breeding keeps any non-lethal genotype whose alleles belong to the breed, so two carriers can
 * foal Cr/Cr, A+/A+ or G/G.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Owner ruling 2026-12-23 (Equoria-r8khw, chat; authorises changing this test), her words: "irl abyssinisns come in
 * roan and dun. fix it". Old contract (the 2026-12-10 list): Dun nd2/nd2 only and Roan rn/rn only, so no dun or roan
 * color and no roan shade. New contract: Dun D/D, D/nd2 and nd2/nd2 (still no nd1) and Roan Rn/rn, and the 21 dun
 * and roan colors of her paintings roll as well. Her words give no odds, so these are game estimates (hard-coded):
 * dun D/D 0.5 + D/nd2 9.5 = 10 (1 in 10); roan Rn/rn 5 (1 in 20).
 *
 * Equoria-r8khw fix round 1: every family and shade is rolled against typed constants. Streams: the whole breed
 * (600,000 horses, seed 20261217) for family shares, and one forced-loci stream per shade list (200,000 rolls each,
 * seeds 2026122300 to 2026122334) for shades. Every tolerance is 4.2 sampling deviations (whole stream: never above
 * 0.3 points). Halving or doubling an allele weight fails the exact-weights check. Coverage (share of all horses in
 * percent; whole-stream tolerance in points of all horses; widest forced tolerance in points within the family):
 *   family                share     whole    forced
 *   Bay                   28.9126   0.2458     0.350
 *   Chestnut              19.0928   0.2131     0.376
 *   Black                 13.0399   0.1826     0.470
 *   Seal Brown             4.8703   0.1167     0.350
 *   Bay Dun                3.4651   0.0992     0.460
 *   Buckskin               2.4696   0.0842     0.407
 *   Red Dun                2.1214   0.0781     0.460
 *   Bay Roan               1.6569   0.0692     0.460
 *   Palomino               1.6308   0.0687     0.350
 *   Grulla                 1.4489   0.0648     0.376
 *   Smoky Black            1.1138   0.0569     0.000
 *   Red Roan               1.0144   0.0543     0.468
 *   Blue Roan              0.7514   0.0468     0.460
 *   Seal Dun               0.5411   0.0398     0.460
 *   Seal Buckskin           0.416   0.0349     0.407
 *   Seal Brown Roan        0.3091   0.0301     0.460
 *   Dunskin                 0.296   0.0295     0.460
 *   Wild Buckskin          0.1942   0.0239     0.460
 *   Bay Dun Roan           0.1824   0.0231     0.460
 *   Dunalino               0.1812   0.0231     0.460
 *   Perlino                0.1577   0.0215     0.460
 *   Buckskin Roan          0.1402   0.0203     0.460
 *   Smoky Grulla           0.1238   0.0191     0.460
 *   Red Dun Roan           0.1117   0.0181     0.460
 *   Cremello               0.1096   0.0179     0.460
 *   Palomino Roan          0.0858   0.0159     0.460
 *   Grulla Roan            0.0763   0.0150     0.460
 *   Smoky Cream            0.0749   0.0148     0.470
 *   Seal Brown Dunskin     0.0462   0.0117     0.460
 *   Seal Perlino           0.0311   0.0096     0.460
 *   Perlino Dun            0.0199   0.0076     0.460
 *   Wild Perlino           0.0124   0.0060     0.460
 *   Cremello Dun           0.0122   0.0060     0.460
 *   Perlino Roan            0.009   0.0051     0.460
 *   Smoky Cream Dun        0.0083   0.0049     0.460
 *   Wild Bay (no shade)    2.2731   0.0808         -
 * Worst deviation over five other seeds (11, 222, 3333, 44444, 555555): 2.94 deviations (whole), 3.06 (forced).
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
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Abyssinian.txt');
const rolls = 600000;
const forcedRolls = 200000;
const sigmas = 4.2;

// Shade shares within one color family, in percent (hard-coded engine shares: a list of 0.05 steps is cut into slots).
const equalSix = names => Object.fromEntries(names.map(name => [`standard|${name}`, 100 / 6]));
const usual = name => ({ [`light|${name}`]: 30, [`standard|${name}`]: 40, [`dark|${name}`]: 30 });
const halfDark = name => ({ [`standard|${name}`]: 50, [`dark|${name}`]: 50 });

// family: its share of ALL horses (percent, gray taken out), the loci that make it (E, A, Cr, D, Rn) and its
// outcomes as `shade|name`. Every number is typed here, never read from the seed.
const families = [
  [
    'Bay',
    28.9126,
    'E/e A/a n/n nd2/nd2 rn/rn',
    equalSix(['Standard Bay', 'Mahogany Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay']),
  ],
  [
    'Chestnut',
    19.0928,
    'e/e A/a n/n nd2/nd2 rn/rn',
    {
      'standard|Standard Chestnut': 20,
      'standard|Red Chestnut': 20,
      'standard|Light Chestnut': 20,
      'standard|Golden Chestnut': 20,
      // one shade with two names, half each
      'standard|Dark Chestnut': 10,
      'standard|Liver Chestnut': 10,
    },
  ],
  ['Black', 13.0399, 'E/e a/a n/n nd2/nd2 rn/rn', { 'standard|Nonfading Black': 50, 'standard|Fading Black': 50 }],
  [
    'Seal Brown',
    4.8703,
    'E/e At/a n/n nd2/nd2 rn/rn',
    equalSix([
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ]),
  ],
  ['Bay Dun', 3.4651, 'E/e A/a n/n D/nd2 rn/rn', usual('Bay Dun')],
  [
    'Buckskin',
    2.4696,
    'E/e A/a n/Cr nd2/nd2 rn/rn',
    {
      'standard|Classic Buckskin': 25,
      'standard|Golden Buckskin': 25,
      'standard|Buttermilk Buckskin': 25,
      'standard|Copper Buckskin': 25,
    },
  ],
  ['Red Dun', 2.1214, 'e/e A/a n/n D/nd2 rn/rn', { 'light|Red Dun': 40, 'standard|Red Dun': 30, 'dark|Red Dun': 30 }],
  ['Bay Roan', 1.6569, 'E/e A/a n/n nd2/nd2 Rn/rn', usual('Bay Roan')],
  [
    'Palomino',
    1.6308,
    'e/e A/a n/Cr nd2/nd2 rn/rn',
    equalSix([
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ]),
  ],
  [
    'Grulla',
    1.4489,
    'E/e a/a n/n D/nd2 rn/rn',
    {
      'light|Grulla': 20,
      'standard|Grulla': 20,
      'mouse|Grulla': 20,
      'slate|Grulla': 20,
      'dark|Grulla': 20,
    },
  ],
  ['Smoky Black', 1.1138, 'E/e a/a n/Cr nd2/nd2 rn/rn', { 'standard|Smoky Black': 100 }],
  // 0.45, 0.35 and 0.2 are cut into 5, 4 and 2 slots of 11
  [
    'Red Roan',
    1.0144,
    'e/e A/a n/n nd2/nd2 Rn/rn',
    { 'light|Red Roan': 500 / 11, 'standard|Red Roan': 400 / 11, 'dark|Red Roan': 200 / 11 },
  ],
  [
    'Blue Roan',
    0.7514,
    'E/e a/a n/n nd2/nd2 Rn/rn',
    { 'light|Blue Roan': 40, 'standard|Blue Roan': 40, 'dark|Blue Roan': 20 },
  ],
  ['Seal Dun', 0.5411, 'E/e At/a n/n D/nd2 rn/rn', usual('Seal Dun')],
  [
    'Seal Buckskin',
    0.416,
    'E/e At/a n/Cr nd2/nd2 rn/rn',
    {
      'light|Seal Buckskin': 100 / 3,
      'standard|Seal Buckskin': 100 / 3,
      'dark|Seal Buckskin': 100 / 3,
    },
  ],
  ['Seal Brown Roan', 0.3091, 'E/e At/a n/n nd2/nd2 Rn/rn', usual('Seal Brown Roan')],
  ['Dunskin', 0.296, 'E/e A/a n/Cr D/nd2 rn/rn', usual('Dunskin')],
  ['Wild Buckskin', 0.1942, 'E/e A+/a n/Cr nd2/nd2 rn/rn', usual('Wild Buckskin')],
  ['Bay Dun Roan', 0.1824, 'E/e A/a n/n D/nd2 Rn/rn', usual('Bay Dun Roan')],
  ['Dunalino', 0.1812, 'e/e A/a n/Cr D/nd2 rn/rn', usual('Dunalino')],
  ['Perlino', 0.1577, 'E/e A/a Cr/Cr nd2/nd2 rn/rn', usual('Perlino')],
  ['Buckskin Roan', 0.1402, 'E/e A/a n/Cr nd2/nd2 Rn/rn', usual('Buckskin Roan')],
  ['Smoky Grulla', 0.1238, 'E/e a/a n/Cr D/nd2 rn/rn', usual('Smoky Grulla')],
  ['Red Dun Roan', 0.1117, 'e/e A/a n/n D/nd2 Rn/rn', usual('Red Dun Roan')],
  ['Cremello', 0.1096, 'e/e A/a Cr/Cr nd2/nd2 rn/rn', usual('Cremello')],
  ['Palomino Roan', 0.0858, 'e/e A/a n/Cr nd2/nd2 Rn/rn', usual('Palomino Roan')],
  ['Grulla Roan', 0.0763, 'E/e a/a n/n D/nd2 Rn/rn', usual('Grulla Roan')],
  ['Smoky Cream', 0.0749, 'E/e a/a Cr/Cr nd2/nd2 rn/rn', halfDark('Smoky Cream')],
  ['Seal Brown Dunskin', 0.0462, 'E/e At/a n/Cr D/nd2 rn/rn', usual('Seal Brown Dunskin')],
  ['Seal Perlino', 0.0311, 'E/e At/a Cr/Cr nd2/nd2 rn/rn', usual('Seal Perlino')],
  ['Perlino Dun', 0.0199, 'E/e A/a Cr/Cr D/nd2 rn/rn', usual('Perlino Dun')],
  ['Wild Perlino', 0.0124, 'E/e A+/a Cr/Cr nd2/nd2 rn/rn', usual('Wild Perlino')],
  ['Cremello Dun', 0.0122, 'e/e A/a Cr/Cr D/nd2 rn/rn', usual('Cremello Dun')],
  ['Perlino Roan', 0.009, 'E/e A/a Cr/Cr nd2/nd2 Rn/rn', usual('Perlino Roan')],
  ['Smoky Cream Dun', 0.0083, 'E/e a/a Cr/Cr D/nd2 rn/rn', usual('Smoky Cream Dun')],
].map(([family, percent, loci, outcomes], index) => {
  const [E_Extension, A_Agouti, Cr_Cream, D_Dun, Rn_Roan] = loci.split(' ');
  return {
    family,
    percent,
    outcomes,
    seed: 2026122300 + index,
    loci: { E_Extension, A_Agouti, Cr_Cream, D_Dun, Rn_Roan, G_Gray: 'g/g' },
  };
});
// Wild Bay has no shade list: one name, 2.2731 of all horses.
const wildBayPercent = 2.2731;

// Every name a seal brown base can show (its roans, with or without cream or dun, are all Seal Brown Roan).
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Seal Buckskin',
  'Seal Perlino',
];

const sampleDeviation = (percent, n) => Math.sqrt(Math.max(0, (percent / 100) * (1 - percent / 100)) / n) * 100;
// whole stream: 4.2 sampling deviations of the family's share, never above 0.3 points
const wholeTolerance = percent => Math.min(0.3, sigmas * sampleDeviation(percent, rolls));
// forced stream: 4.2 deviations of the outcome's share within its family, in points of the family
const forcedTolerance = percent => sigmas * sampleDeviation(percent, forcedRolls);

// The owner's list, every shade of each family by its owner name (gray names are any gray).
const allowedNames = [
  // Chestnut (5 shades; dark is Dark or Liver Chestnut)
  'Standard Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  // Bay (every shade; Wild Bay comes from the wild bay allele)
  'Standard Bay',
  'Mahogany Bay',
  'Golden Bay',
  'Blood Bay',
  'Copper Bay',
  'Honey Bay',
  'Wild Bay',
  // Black
  'Nonfading Black',
  'Fading Black',
  // Seal Brown (6 shades)
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  // Palomino (6 names) and Buckskin (4 names), with Seal and Wild Buckskin (Q-DESK-648 A)
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Seal Buckskin',
  'Wild Buckskin',
  // Double cream and smoky
  'Smoky Black',
  'Smoky Cream',
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Wild Perlino',
  // Dun (Equoria-r8khw): her 11 dun paintings
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Dunskin',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Dunalino',
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Grulla',
  'Smoky Cream Dun',
  // Roan (Equoria-r8khw): her 10 roan paintings
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Buckskin Roan',
  'Palomino Roan',
  'Perlino Roan',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
].sort();

describe('Abyssinian coat colors (Equoria-8tm3u)', () => {
  let profile;
  const names = new Map();
  const loci = new Map();
  let offList = 0;
  let sealBased = 0;
  let wildBayBase = 0;
  let grayHorses = 0;
  let space;
  const forced = new Map();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Abyssinian.txt'));
    const rng = seededRng(20261217);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of ['Cr_Cream', 'D_Dun', 'Rn_Roan', 'SB1_Sabino1']) {
        bump(loci, `${locus}:${genotype[locus]}`);
      }
      const base = calculatePhenotype({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti }).colorName;
      if (base === 'Standard Seal Brown') {
        sealBased++;
      }
      if (base === 'Wild Bay') {
        wildBayBase++;
      }
      if (phenotype.isGrey) {
        grayHorses++;
      } else {
        bump(names, phenotype.colorName);
      }
    }
    space = allowedGenotypeSpace(profile);
    for (const { family, loci: forcedLoci, seed } of families) {
      const familyRng = seededRng(seed);
      const genotype = { ...space.genotypes[0], ...forcedLoci };
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const { shade, colorName } = calculateBreedPhenotype(genotype, profile, familyRng);
        bump(tallies, `${shade}|${colorName}`);
      }
      forced.set(family, tallies);
    }
  }, 150000);

  const share = count => (count / rolls) * 100;

  it('parses the Abyssinian seed and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/A',
      'A+/a',
    ]);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/D', 'D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.booleanModifiersPrevalence.rabicano).toBe(0);
    expect(offList).toBe(0);
  });

  it('rolls dun and roan, but never nd1 or sabino (Equoria-r8khw)', () => {
    expect([...loci.keys()].filter(k => /^(D_Dun|Rn_Roan|SB1_Sabino1):/.test(k)).sort()).toEqual([
      'D_Dun:D/D',
      'D_Dun:D/nd2',
      'D_Dun:nd2/nd2',
      'Rn_Roan:Rn/rn',
      'Rn_Roan:rn/rn',
      'SB1_Sabino1:n/n',
    ]);
  });

  it('is dun in about 1 in 10 and roan in about 1 in 20 (Equoria-r8khw)', () => {
    expect(Math.abs(share(loci.get('D_Dun:D/D')) - 0.5)).toBeLessThan(0.1);
    expect(Math.abs(share(loci.get('D_Dun:D/D') + loci.get('D_Dun:D/nd2')) - 10)).toBeLessThan(0.3);
    expect(Math.abs(share(loci.get('Rn_Roan:Rn/rn')) - 5)).toBeLessThan(0.3);
  });

  it('rolls exactly the owner list (no other color, and every listed one)', () => {
    expect([...names.keys()].sort()).toEqual(allowedNames);
    for (const name of allowedNames) {
      expect([name, names.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('carries cream in about 1 in 12 (Q-DESK-649 A)', () => {
    expect(Math.abs(share(loci.get('Cr_Cream:n/Cr')) - 7.83)).toBeLessThan(0.3);
    expect(Math.abs(share(loci.get('Cr_Cream:Cr/Cr')) - 0.5)).toBeLessThan(0.15);
  });

  it('is seal based in about 1 in 14 and wild bay based in about 1 in 30 (Q-DESK-649 A)', () => {
    expect(Math.abs(share(sealBased) - 7.1424)).toBeLessThan(0.3);
    expect(Math.abs(share(wildBayBase) - 3.3336)).toBeLessThan(0.3);
  });

  it('keeps gray at 13 of 100 horses as before', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.11, 'G/G': 0.02 });
    expect(Math.abs(share(grayHorses) - 13)).toBeLessThan(0.3);
  });

  it('stores the owner-list weights exactly', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2656,
      'A/a': 0.3584,
      'A/A': 0.1537,
      'A/At': 0.0768,
      'At/At': 0.0096,
      'At/a': 0.0896,
      'A+/A+': 0.002,
      'A+/A': 0.012,
      'A+/a': 0.0323,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.9167, 'n/Cr': 0.0783, 'Cr/Cr': 0.005 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/D': 0.005, 'D/nd2': 0.095, 'nd2/nd2': 0.9 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 522, status: 'derived' });
  });

  it('lists every shade of each family, with a shade list for each dun and roan color', () => {
    const keys = family => Object.keys(profile.shadeBias[family]).sort();
    expect(keys('Chestnut')).toEqual(['dark', 'golden', 'light', 'medium', 'standard']);
    expect(keys('Bay')).toEqual(['blood', 'copper', 'dark', 'honey', 'light', 'standard']);
    expect(keys('Black')).toEqual(['faded', 'standard']);
    expect(keys('Seal Brown')).toEqual(['black', 'chocolate', 'dark', 'light', 'mahogany', 'standard']);
    expect(keys('Palomino')).toEqual(['chocolate', 'classic', 'dark', 'golden', 'isabella', 'light']);
    expect(keys('Buckskin')).toEqual(['copper', 'cream', 'golden', 'standard']);
    // Old contract: no roan shade at all. New (Equoria-r8khw): each of the 21 dun and roan colors has its shades.
    const duns = ['Grulla', 'Red Dun', 'Bay Dun', 'Dunalino', 'Cremello Dun', 'Smoky Grulla', 'Smoky Cream Dun'];
    const moreDuns = ['Dunskin', 'Perlino Dun', 'Seal Dun', 'Seal Brown Dunskin'];
    const roans = ['Red Roan', 'Blue Roan', 'Red Dun Roan', 'Palomino Roan', 'Grulla Roan', 'Bay Dun Roan'];
    const moreRoans = ['Bay Roan', 'Buckskin Roan', 'Perlino Roan', 'Seal Brown Roan'];
    for (const color of [...duns, ...moreDuns, ...roans, ...moreRoans]) {
      expect([color, Object.keys(profile.shadeBias[color] ?? {}).length >= 3]).toEqual([color, true]);
    }
    expect(keys('Grulla')).toEqual(['dark', 'light', 'mouse', 'slate', 'standard']);
  });

  it('rolls every color family at its share of all horses', () => {
    for (const { family, percent, outcomes } of families) {
      // one name can cover several shades, so each name is counted once
      const familyNames = new Set(Object.keys(outcomes).map(key => key.split('|')[1]));
      const measured = [...familyNames].reduce((sum, name) => sum + share(names.get(name) ?? 0), 0);
      expect([family, Math.abs(measured - percent) < wholeTolerance(percent)]).toEqual([family, true]);
    }
    expect(Math.abs(share(names.get('Wild Bay')) - wildBayPercent)).toBeLessThan(wholeTolerance(wildBayPercent));
    const everyFamily = families.reduce((sum, { percent }) => sum + percent, wildBayPercent);
    expect(Math.abs(everyFamily - 87)).toBeLessThan(0.01);
  });

  it('rolls every shade of every family at its share, and no other shade', () => {
    for (const { family, outcomes } of families) {
      const tallies = forced.get(family);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(outcomes).sort()]);
      for (const [key, percent] of Object.entries(outcomes)) {
        const measured = (tallies.get(key) / forcedRolls) * 100;
        expect([family, key, Math.abs(measured - percent) <= forcedTolerance(percent)]).toEqual([family, key, true]);
      }
    }
  });

  it('has a shade check for every shade list in the seed', () => {
    expect(Object.keys(profile.shadeBias).sort()).toEqual(families.map(({ family }) => family).sort());
  });

  it('keeps every shade check within 0.15 points of all horses', () => {
    for (const { family, percent, outcomes } of families) {
      for (const outcome of Object.values(outcomes)) {
        expect([family, (forcedTolerance(outcome) * percent) / 100 <= 0.15]).toEqual([family, true]);
      }
    }
  });

  const namesOfSpace = genotypes => {
    const rng = seededRng(20261223);
    const found = new Set();
    for (const genotype of genotypes) {
      for (let i = 0; i < 60; i++) {
        found.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
    }
    return [...found].sort();
  };

  it('names every genotype the breed allows within the owner list, gray aside', () => {
    expect(namesOfSpace(space.genotypes.filter(genotype => genotype.G_Gray === 'g/g'))).toEqual(allowedNames);
  });

  it('rolls every seal brown name, and a seal brown base shows no other', () => {
    const sealGenotypes = space.genotypes.filter(
      genotype =>
        genotype.G_Gray === 'g/g' &&
        getBaseColor({ E_Extension: genotype.E_Extension, A_Agouti: genotype.A_Agouti }) === 'sealBrown',
    );
    expect(namesOfSpace(sealGenotypes)).toEqual([...sealNames].sort());
    for (const name of sealNames) {
      expect([name, names.get(name) > 0]).toEqual([name, true]);
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
