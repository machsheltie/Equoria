/**
 * Yushu Horse coat colors (Equoria-phbfq; Tobiano removed by Equoria-0l4mw, Q-DESK-684). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master bcba5e95b, which this bead replaces): TO_Tobiano allowed [to/to, TO/to], weights to/to 0.96, TO/to 0.04, so
 * 4.0218% (64,349 of 1.6M; the TO/to genotype and hasTobiano agree) of founders rolled the Tobiano gene and showed visible Tobiano (whole-breed stream, seed 20264401, 1.6M rolls); this file used to
 * pin it at 4% of the breed as the "pinto" family and read every other family on the horses without it.
 * New ruling: the Gejihua small spots of the Yushu horse are untyped (XJAU breed page, Yushu horse: small spots on every colour,
 * no gene named), so the Tobiano was only a stand-in pattern, and Q-DESK-684 allows no stand-in pattern until the gene is known:
 * allowed [to/to], weight to/to 1. The 4 points go to the plain non-Tobiano state only; Grey, Dun (D/nd2) and Cream are kept exactly
 * (their weights are asserted below), no colour, family or other locus gains or loses. Every other family is read on all horses now.
 * Existing horses keep their coats and genomes (data-only migration 20261222440000 touches only the breeds table), and a horse that
 * already carries TO still shows Tobiano; breeding cannot hand the allele on (the breed whitelist replaces it, checked below).
 *
 * Every number below was measured by scratch script on the real generator and namer, never read from the seed under test, and
 * is a hard-coded percent of the stream. Name and family constants are the mean of 6 independent seeds (the test seed plus
 * five others). Checks: name/shade tolerance min(0.15 points, 4.2 sampling deviations), family tolerance min(0.3, 4.2),
 * genotype tolerance min(0.3, 4.2).
 *
 * Coverage table (every family with a shadeBias entry or produced by it; share of its stream, tolerance in points, multiple =
 * tolerance / sampling deviation, worst = largest single-seed deviation of the family share from its constant in sampling
 * deviations, over 6 seeds per stream):
 *   kind      family                                       share      stream  rolls    tolerance multiple worst
 *   family    Bay                                          50.5214%   whole   1600000  0.1660    4.20     1.84
 *   family    Chestnut                                     7.2971%    whole   1600000  0.0864    4.20     1.55
 *   family    Black                                        8.1447%    whole   1600000  0.0908    4.20     1.07
 *   family    Seal Brown                                   7.0281%    whole   1600000  0.0849    4.20     1.29
 *   family    Grey                                         18.7620%   whole   1600000  0.1296    4.20     1.64
 *   family    Dun                                          5.2121%    whole   1600000  0.0738    4.20     1.27
 *   family    Cream (not Dun): Buckskin, Palomino, Smoky Black 3.0347%    whole   1600000  0.0570    4.20     1.37
 *   family    Seal Brown                                   89.8447%   seal    1000000  0.1269    4.20     1.59
 *   family    Dun                                          6.4080%    seal    1000000  0.1029    4.20     1.39
 *   family    Cream                                        3.7473%    seal    1000000  0.0798    4.20     2.34
 *   family    Buckskin                                     73.7821%   cream   1700000  0.1417    4.20     1.29
 *   family    Palomino                                     9.3585%    cream   1700000  0.0938    4.20     2.23
 *   family    Smoky Black                                  10.4328%   cream   1700000  0.0985    4.20     1.35
 *   family    Cream Dun                                    6.4265%    cream   1700000  0.0790    4.20     0.92
 *   whole stream names: 47 names, tolerance min(0.15, 4.2 sd) each (largest 0.1461, smallest multiple 4.20 sd), worst single-seed deviation of any name 2.64 sd over 6 seeds; names under 200 expected rolls not individually checked (0: none)
 *   seal stream names: 10 names, tolerance min(0.15, 4.2 sd) each (largest 0.1406, smallest multiple 4.20 sd), worst single-seed deviation of any name 2.34 sd over 6 seeds; names under 200 expected rolls not individually checked (0: none)
 *   cream stream names: 16 names, tolerance min(0.15, 4.2 sd) each (largest 0.1464, smallest multiple 4.20 sd), worst single-seed deviation of any name 2.23 sd over 6 seeds; names under 200 expected rolls not individually checked (0: none)
 *   Whole-breed founder shares: Bay, Chestnut, Black, Seal Brown, Grey and Dun are each 5% or more of founders and sit on the whole
 *   stream. Cream (Palomino, Buckskin, Smoky Black; 3.0% of founders) and every cream-dun name are under 5%, so they get a forced-loci
 *   stream checked within the stream: cream-forced (Cr n/Cr 1, g/g; every other locus at the seed's weights). Seal Brown is 7.0% of
 *   founders, but its modifiers are rare, so seal-forced (E/e .45, E/E .45; At/a .09, At/At .017; g/g) names every seal brown shade and
 *   every seal-brown modifier the profile can produce: Seal Dun, Seal Buckskin and Seal Brown Dunskin. Seal Perlino and Seal Brown Roan
 *   cannot roll: Cr/Cr and Rn are not in the seed (asserted below). Small shades such as Palomino and Dunalino are checked on cream-forced.
 * Seeds (fixed arbitrary before any run): whole 20264401, seal-forced 20264402, cream-forced 20264403. The five other seeds per
 * stream (whole 20264411-15, seal 20264421-25, cream 20264431-35) were measured by the same script; none was picked to pass.
 * Deliberate cost: none; no shade or family moved. The old Yushu research gaps (palomino about 0.3 where the research table says 3,
 * buckskin about 2.4 where it says 0) are the existing fit, unchanged and pinned here as measured shares.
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
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { isDoubleCreamName, namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yushu Horse.txt');
const wholeSeed = 20264401;
const sealSeed = 20264402;
const creamSeed = 20264403;
const wholeRolls = 1600000;
const sealRolls = 1000000;
const creamRolls = 1700000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const tolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const multiple = (percent, count, cap) => tolerance(percent, count, cap) / sampleDeviation(percent, count);

// Every name of a horse with two Creams.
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
// Percent of the whole-breed stream for each coat name the namer rolls.
const wholeTargets = [
  { names: ['Standard Bay'], percent: 26.057 },
  { names: ['Mahogany Bay'], percent: 8.0175 },
  { names: ['Rose Grey'], percent: 6.25 },
  { names: ['Nonfading Black'], percent: 6.1109 },
  { names: ['Blood Bay'], percent: 5.011 },
  { names: ['Golden Bay'], percent: 4.5099 },
  { names: ['Dapple Grey'], percent: 4.1667 },
  { names: ['Copper Bay'], percent: 4.0088 },
  { names: ['Bay Dun'], percent: 3.4604 },
  { names: ['Honey Bay'], percent: 2.5055 },
  { names: ['Red Chestnut'], percent: 2.263 },
  { names: ['Standard Chestnut'], percent: 2.117 },
  { names: ['Steel Grey'], percent: 2.0833 },
  { names: ['White Grey'], percent: 2.0833 },
  { names: ['Fleabitten Grey'], percent: 2.0833 },
  { names: ['Light Dapple Grey'], percent: 2.0833 },
  { names: ['Fading Black'], percent: 2.0359 },
  { names: ['Standard Seal Brown'], percent: 1.1717 },
  { names: ['Dark Seal Brown'], percent: 1.1717 },
  { names: ['Light Seal Brown'], percent: 1.1717 },
  { names: ['Black Seal Brown'], percent: 1.1717 },
  { names: ['Mahogany Seal Brown'], percent: 1.1717 },
  { names: ['Chocolate Seal Brown'], percent: 1.1717 },
  { names: ['Classic Buckskin'], percent: 0.91611 },
  { names: ['Light Chestnut'], percent: 0.803 },
  { names: ['Dark Chestnut'], percent: 0.803 },
  { names: ['Liver Chestnut'], percent: 0.803 },
  { names: ['Golden Buckskin'], percent: 0.54961 },
  { names: ['Grulla'], percent: 0.558 },
  { names: ['Golden Chestnut'], percent: 0.511 },
  { names: ['Red Dun'], percent: 0.5 },
  { names: ['Seal Dun'], percent: 0.4815 },
  { names: ['Wild Bay'], percent: 0.4139 },
  { names: ['Buttermilk Buckskin'], percent: 0.34603 },
  { names: ['Smoky Black'], percent: 0.33101 },
  { names: ['Copper Buckskin'], percent: 0.22396 },
  { names: ['Seal Buckskin'], percent: 0.28558 },
  { names: ['Dunskin'], percent: 0.14059 },
  { names: ['Classic Palomino'], percent: 0.10384 },
  { names: ['Golden Palomino'], percent: 0.07117 },
  { names: ['Light Palomino'], percent: 0.04446 },
  { names: ['Dark Palomino'], percent: 0.03559 },
  { names: ['Chocolate Palomino'], percent: 0.02369 },
  { names: ['Smoky Grulla'], percent: 0.02262 },
  { names: ['Dunalino'], percent: 0.02028 },
  { names: ['Seal Brown Dunskin'], percent: 0.0196 },
  { names: ['Isabella Palomino'], percent: 0.01784 },
  { names: ['Wild Buckskin'], percent: 0.01677 },
  // Two Creams (with Dun or on a wild bay they are too rare for a check of their own; the family below counts them).
  { names: ['Perlino'], percent: 0.0522 },
  { names: ['Smoky Cream'], percent: 0.00849 },
  { names: ['Seal Perlino'], percent: 0.00782 },
  { names: ['Cremello'], percent: 0.0076 },
];
const wholeFamilies = [
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'],
    percent: 50.5234,
  },
  {
    label: 'Chestnut',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 7.3,
  },
  {
    label: 'Black',
    names: ['Nonfading Black', 'Fading Black'],
    percent: 8.1468,
  },
  {
    label: 'Seal Brown',
    names: [
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ],
    percent: 7.0299,
  },
  {
    label: 'Grey',
    names: ['Dapple Grey', 'Fleabitten Grey', 'Light Dapple Grey', 'Rose Grey', 'Steel Grey', 'White Grey'],
    percent: 18.75,
  },
  {
    label: 'Dun',
    names: ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun', 'Dunskin', 'Dunalino', 'Smoky Grulla', 'Seal Brown Dunskin'],
    percent: 5.2029,
  },
  {
    label: 'Cream (not Dun): Buckskin, Palomino, Smoky Black',
    names: [
      'Classic Buckskin',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Copper Buckskin',
      'Seal Buckskin',
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
      'Smoky Black',
      'Wild Buckskin',
    ],
    percent: 2.9657,
  },
  // 0.1 x 0.8125 not Grey.
  { label: 'two Creams', names: twoCreamNames, percent: 0.08125 },
];
// Percent of the seal-forced stream (horses with a seal brown base, before modifiers).
const sealTargets = [
  { names: ['Standard Seal Brown'], percent: 14.9744 },
  { names: ['Dark Seal Brown'], percent: 14.9744 },
  { names: ['Light Seal Brown'], percent: 14.9744 },
  { names: ['Black Seal Brown'], percent: 14.9744 },
  { names: ['Mahogany Seal Brown'], percent: 14.9744 },
  { names: ['Chocolate Seal Brown'], percent: 14.9744 },
  { names: ['Seal Dun'], percent: 6.1536 },
  { names: ['Seal Buckskin'], percent: 3.6501 },
  { names: ['Seal Perlino'], percent: 0.1 },
  { names: ['Seal Brown Dunskin'], percent: 0.25 },
];
const sealFamilies = [
  {
    label: 'Seal Brown',
    names: [
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ],
    percent: 89.8464,
  },
  {
    label: 'Dun',
    names: ['Seal Dun', 'Seal Brown Dunskin'],
    percent: 6.4036,
  },
  {
    label: 'Cream',
    names: ['Seal Buckskin'],
    percent: 3.6501,
  },
];
// Percent of the cream-forced stream (every horse carries n/Cr; Grey is off).
const creamTargets = [
  { names: ['Classic Buckskin'], percent: 28.9093 },
  { names: ['Golden Buckskin'], percent: 17.3456 },
  { names: ['Buttermilk Buckskin'], percent: 10.9213 },
  { names: ['Smoky Black'], percent: 10.4446 },
  { names: ['Copper Buckskin'], percent: 7.0667 },
  { names: ['Seal Buckskin'], percent: 9.0127 },
  { names: ['Dunskin'], percent: 4.4364 },
  { names: ['Classic Palomino'], percent: 3.2756 },
  { names: ['Golden Palomino'], percent: 2.2462 },
  { names: ['Light Palomino'], percent: 1.4038 },
  { names: ['Dark Palomino'], percent: 1.1231 },
  { names: ['Chocolate Palomino'], percent: 0.7487 },
  { names: ['Smoky Grulla'], percent: 0.7154 },
  { names: ['Dunalino'], percent: 0.641 },
  { names: ['Seal Brown Dunskin'], percent: 0.6173 },
  { names: ['Isabella Palomino'], percent: 0.5615 },
  { names: ['Wild Buckskin'], percent: 0.5307 },
];
const creamFamilies = [
  {
    label: 'Buckskin',
    names: [
      'Classic Buckskin',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Copper Buckskin',
      'Seal Buckskin',
      'Wild Buckskin',
    ],
    percent: 73.7864,
  },
  {
    label: 'Palomino',
    names: [
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 9.359,
  },
  {
    label: 'Smoky Black',
    names: ['Smoky Black'],
    percent: 10.4446,
  },
  {
    label: 'Cream Dun',
    names: ['Dunskin', 'Dunalino', 'Smoky Grulla', 'Seal Brown Dunskin'],
    percent: 6.41,
  },
];
// Every coat name any stream or seed rolled; a name outside this list on a stream is a new coat nobody checked.
const knownNames = new Set([
  'Bay Dun',
  'Black Seal Brown',
  'Blood Bay',
  'Buttermilk Buckskin',
  'Chocolate Palomino',
  'Chocolate Seal Brown',
  'Classic Buckskin',
  'Classic Palomino',
  'Copper Bay',
  'Copper Buckskin',
  'Dapple Grey',
  'Dark Chestnut',
  'Dark Palomino',
  'Dark Seal Brown',
  'Dunalino',
  'Dunskin',
  'Fading Black',
  'Fleabitten Grey',
  'Golden Bay',
  'Golden Buckskin',
  'Golden Chestnut',
  'Golden Palomino',
  'Grulla',
  'Honey Bay',
  'Isabella Palomino',
  'Light Chestnut',
  'Light Dapple Grey',
  'Light Palomino',
  'Light Seal Brown',
  'Liver Chestnut',
  'Mahogany Bay',
  'Mahogany Seal Brown',
  'Nonfading Black',
  'Red Chestnut',
  'Red Dun',
  'Rose Grey',
  'Seal Brown Dunskin',
  'Seal Buckskin',
  'Seal Dun',
  'Smoky Black',
  'Smoky Grulla',
  'Standard Bay',
  'Wild Bay',
  'Standard Chestnut',
  'Standard Seal Brown',
  'Steel Grey',
  'White Grey',
  'Wild Buckskin',
  ...twoCreamNames,
]);
// Genotype shares of the whole-breed stream, hard-coded from the seed's documented weights (percent).
const genotypeTargets = {
  E_Extension: { 'e/e': 10, 'E/e': 45, 'E/E': 45 },
  // Equoria-j6cg4: 1% of A/A and of A/a carries Wild Bay (A+).
  A_Agouti: {
    'a/a': 12.4,
    'A/a': 35.64,
    'A/A': 27,
    'A/At': 13.63,
    'At/At': 1.7,
    'At/a': 9,
    'A+/A': 0.27,
    'A+/a': 0.36,
  },
  Cr_Cream: { 'n/n': 96, 'n/Cr': 3.9, 'Cr/Cr': 0.1 },
  D_Dun: { 'D/nd2': 6.41, 'nd2/nd2': 93.59 },
  Z_Silver: { 'n/n': 100 },
  Ch_Champagne: { 'n/n': 100 },
  G_Gray: { 'g/g': 81.25, 'G/g': 17.75, 'G/G': 1 },
  Rn_Roan: { 'rn/rn': 100 },
  W_DominantWhite: { 'w/w': 100 },
  TO_Tobiano: { 'to/to': 100 },
  O_FrameOvero: { 'n/n': 100 },
  SB1_Sabino1: { 'n/n': 100 },
  SW_SplashWhite: { 'n/n': 100 },
  LP_LeopardComplex: { 'lp/lp': 100 },
  PATN1_Pattern1: { 'patn1/patn1': 100 },
};
// Every seal-brown modifier name the profile can produce, each checked by its own name on the seal-forced stream.
const sealModifierNames = ['Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin', 'Seal Perlino'];
const flagNames = ['hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isAppaloosa', 'isWhite', 'isBrindle'];

describe('Yushu Horse coat colors (Equoria-phbfq, Tobiano removed by Equoria-0l4mw)', () => {
  let breedName;
  let profile;
  let offList = 0;
  let tobianoGenes = 0;
  const flagCounts = Object.fromEntries(flagNames.map(flag => [flag, 0]));
  const streamFlags = { seal: 0, cream: 0 };
  const genotypeCounts = {};
  const wholeCounts = new Map();
  const sealCounts = new Map();
  const creamCounts = new Map();
  const wrongCreamNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yushu Horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
        const key = `${locus}=${pair}`;
        genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
      }
      if (genotype.TO_Tobiano.includes('TO')) {
        tobianoGenes++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of flagNames) {
        if (phenotype[flag]) {
          flagCounts[flag]++;
        }
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      wholeCounts.set(phenotype.colorName, (wholeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const forcedStream = (mutate, seed, rolls, counts, flagKey) => {
      const forced = JSON.parse(JSON.stringify(profile));
      mutate(forced.alleleWeights);
      const forcedRng = seededRng(seed);
      for (let i = 0; i < rolls; i++) {
        const genotype = generateGenotype(forced, forcedRng);
        const phenotype = calculateBreedPhenotype(genotype, forced, forcedRng);
        noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
        if (flagNames.some(flag => phenotype[flag])) {
          streamFlags[flagKey]++;
        }
      }
    };
    forcedStream(
      weights => {
        weights.E_Extension = { 'E/e': 0.45, 'E/E': 0.45 };
        weights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.017 };
        weights.G_Gray = { 'g/g': 1 };
      },
      sealSeed,
      sealRolls,
      sealCounts,
      'seal',
    );
    forcedStream(
      weights => {
        weights.Cr_Cream = { 'n/Cr': 1 };
        weights.G_Gray = { 'g/g': 1 };
      },
      creamSeed,
      creamRolls,
      creamCounts,
      'cream',
    );
  }, 330000);

  const near = (counts, rolls, names, percent, cap) => {
    const got = (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
    expect([names, Math.abs(got - percent) < tolerance(percent, rolls, cap)]).toEqual([names, true]);
  };

  it('reads its own seed file: the parsed breed name is exactly Yushu Horse, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Yushu Horse');
    expect(offList).toBe(0);
    expect([...wholeCounts.values()].reduce((a, b) => a + b, 0)).toBe(wholeRolls);
    expect([...sealCounts.values()].reduce((a, b) => a + b, 0)).toBe(sealRolls);
    expect([...creamCounts.values()].reduce((a, b) => a + b, 0)).toBe(creamRolls);
  });

  it('has no Tobiano gene: allowed to/to only at weight 1, no TO genotype and no visible Tobiano over the whole-breed stream (Gejihua spots are untyped, Q-DESK-684)', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(tobianoGenes).toBe(0);
    expect(flagCounts.hasTobiano).toBe(0);
    expect(genotypeCounts['TO_Tobiano=to/to']).toBe(wholeRolls);
    expect(
      Object.keys(genotypeCounts).filter(key => key.startsWith('TO_Tobiano=') && key !== 'TO_Tobiano=to/to'),
    ).toEqual([]);
  });

  it('shows no spotted or pinto look from any pattern gene: no pattern flag on any stream and no pattern name (the Gejihua spots are not Tobiano)', () => {
    for (const flag of flagNames) {
      expect([flag, flagCounts[flag]]).toEqual([flag, 0]);
    }
    expect(streamFlags).toEqual({ seal: 0, cream: 0 });
    for (const counts of [wholeCounts, sealCounts, creamCounts]) {
      expect(
        [...counts.keys()].filter(name => /Tobiano|Pinto|Paint|Spotted|Leopard|Blanket|Snowcap/.test(name)),
      ).toEqual([]);
    }
    for (const locus of ['O_FrameOvero', 'SB1_Sabino1', 'SW_SplashWhite', 'LP_LeopardComplex', 'PATN1_Pattern1']) {
      expect([locus, Object.values(profile.alleleWeights[locus])]).toEqual([locus, [1]]);
    }
  });

  it('keeps Grey and Dun (D/nd2) exactly as they were and the total of Cream carriers at 4, with no Roan, Champagne, Silver or White', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8125, 'G/g': 0.1775, 'G/G': 0.01 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.0641, 'nd2/nd2': 0.9359 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    for (const locus of ['Rn_Roan', 'Ch_Champagne', 'Z_Silver', 'W_DominantWhite']) {
      expect([locus, Object.values(profile.alleleWeights[locus])]).toEqual([locus, [1]]);
    }
    expect(flagCounts.isWhite).toBe(0);
  });

  it('cannot hand the Tobiano allele on by breeding: foals of a TO/to or TO/TO parent are all to/to, and an existing TO/to horse keeps its Tobiano coat', () => {
    const base = generateGenotype(profile, seededRng(20264404));
    const carriers = [
      { ...base, TO_Tobiano: 'TO/to' },
      { ...base, TO_Tobiano: 'TO/TO' },
    ];
    const damGenotype = { ...base, TO_Tobiano: 'to/to' };
    const rng = seededRng(20264405);
    for (const carrier of carriers) {
      for (let i = 0; i < 4000; i++) {
        expect(inheritColorGenotype(carrier, damGenotype, profile, rng).TO_Tobiano).toBe('to/to');
        expect(inheritColorGenotype(carrier, carrier, profile, rng).TO_Tobiano).toBe('to/to');
      }
    }
    const existing = namedBreedPhenotype({ ...base, TO_Tobiano: 'TO/to' }, profile, seededRng(20264406));
    expect(existing.hasTobiano).toBe(true);
  });

  it('rolls every genotype at its seeded share and nothing else (cap 0.3 points)', () => {
    for (const [locus, pairs] of Object.entries(genotypeTargets)) {
      for (const [pair, percent] of Object.entries(pairs)) {
        const got = ((genotypeCounts[`${locus}=${pair}`] ?? 0) / wholeRolls) * 100;
        const tol = percent === 100 ? 0.0001 : tolerance(percent, wholeRolls, familyCap);
        expect([locus, pair, Math.abs(got - percent) < tol]).toEqual([locus, pair, true]);
      }
    }
    const rolled = Object.keys(genotypeCounts).filter(key => genotypeTargets[key.split('=')[0]]);
    const listed = Object.entries(genotypeTargets).flatMap(([locus, pairs]) =>
      Object.keys(pairs).map(pair => `${locus}=${pair}`),
    );
    expect(rolled.filter(key => !listed.includes(key))).toEqual([]);
  });

  it('rolls only the named coats on each stream, Wild Bay among them, with no Roan and no Champagne', () => {
    for (const counts of [wholeCounts, sealCounts, creamCounts]) {
      expect([...counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    }
    expect(wholeCounts.has('Wild Bay')).toBe(true);
    expect(
      [...wholeCounts.keys(), ...sealCounts.keys(), ...creamCounts.keys()].filter(name => /Roan|Champagne/.test(name)),
    ).toEqual([]);
  });

  it('gives no name of two Creams on the stream forced to one Cream', () => {
    expect([...creamCounts.keys()].filter(name => twoCreamNames.includes(name) || isDoubleCreamName(name))).toEqual([]);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });

  it('rolls every coat name of the whole-breed stream within its tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of wholeTargets) {
      near(wholeCounts, wholeRolls, names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Chestnut, Black, Seal Brown, Grey, Dun, Cream; cap 0.3 points)', () => {
    for (const { names, percent } of wholeFamilies) {
      near(wholeCounts, wholeRolls, names, percent, familyCap);
    }
  });

  it('names every seal-brown modifier and every Seal Brown shade on the seal-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const name of sealModifierNames) {
      expect([name, sealCounts.has(name)]).toEqual([name, true]);
    }
    for (const { names, percent } of sealTargets) {
      near(sealCounts, sealRolls, names, percent, shadeCap);
    }
    for (const { names, percent } of sealFamilies) {
      near(sealCounts, sealRolls, names, percent, familyCap);
    }
  });

  it('names every Palomino, Buckskin, Smoky Black and cream-dun coat on the cream-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const { names, percent } of creamTargets) {
      near(creamCounts, creamRolls, names, percent, shadeCap);
    }
    for (const { names, percent } of creamFamilies) {
      near(creamCounts, creamRolls, names, percent, familyCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more unless a cap binds, and each below half its own share (halving or doubling fails)', () => {
    const rows = [
      ...wholeTargets.map(({ names, percent }) => [names[0], percent, wholeRolls, shadeCap]),
      ...wholeFamilies.map(({ label, percent }) => [label, percent, wholeRolls, familyCap]),
      ...sealTargets.map(({ names, percent }) => [`seal ${names[0]}`, percent, sealRolls, shadeCap]),
      ...sealFamilies.map(({ label, percent }) => [`seal ${label}`, percent, sealRolls, familyCap]),
      ...creamTargets.map(({ names, percent }) => [`cream ${names[0]}`, percent, creamRolls, shadeCap]),
      ...creamFamilies.map(({ label, percent }) => [`cream ${label}`, percent, creamRolls, familyCap]),
    ];
    expect(rows.filter(([, percent, rolls, cap]) => multiple(percent, rolls, cap) < 4)).toEqual([]);
    expect(rows.filter(([, percent, rolls, cap]) => tolerance(percent, rolls, cap) >= percent / 2)).toEqual([]);
    // A 0.05 move of a rare Cream or Dun weight is far outside the genotype tolerance.
    expect(tolerance(4, wholeRolls, familyCap)).toBeLessThan(0.1);
  });
});
