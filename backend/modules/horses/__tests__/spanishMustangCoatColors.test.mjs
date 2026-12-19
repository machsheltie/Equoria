/**
 * Spanish Mustang coat colors (Equoria-z1ys9, Q-DESK-680 A, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (pinned seed d7440739f and master c77fb4dab): TO_Tobiano allowed [to/to, TO/to], weights to/to 0.96, TO/to 0.04,
 * so 4.0191% of founders on the 1M-roll whole-breed stream (seed 20264201) rolled the Tobiano gene and showed
 * visible Tobiano (hasTobiano 4.0191%).
 * New ruling: the Spanish Mustang Registry characteristics page excludes visible Tobiano, and a breed stands for its home
 * registry (Q-DESK-680 A), so the Tobiano gene leaves the breed: allowed [to/to], weight to/to 1. The 4 points go to one class
 * only, the plain non-Tobiano pattern state (96 -> 100, +4 points, within the 5-point step of Q-DESK-682 B); no color, family or
 * other locus gains or loses. Champagne stays out (one breed-labelled horse of unknown studbook is not breed evidence): undecided.
 * Existing horses keep their coats (data-only migration 20261222190000, no horses row touched).
 *
 * Every number below was measured by scratch script on the real generator and namer, never read from the seed under test, and
 * is a hard-coded percent of the stream. Name and family constants are the mean of 6 independent seeds (the test seed plus
 * five others). Checks: name/shade tolerance min(0.15 points, 4.2 sampling deviations), family tolerance min(0.3, 4.2),
 * genotype tolerance min(0.3, 4.2). Worst single-seed deviation of any genotype share over the 6 whole-breed seeds:
 * 2.61 sd; of any flag share below 2.06 sd; of any name 3.71 sd.
 *
 * Coverage table (families, shares of the stream, tolerance in points, multiple = tolerance / sampling deviation, worst = largest
 * single-seed deviation of the family share from its constant in sampling deviations, over 6 seeds per stream):
 *   kind      family                   share      stream        rolls    tolerance multiple worst
 *   family    Bay                      23.948%    whole         1000000  0.1792   4.20  1.83
 *   family    Dun (not Roan)           17.870%    whole         1000000  0.1609   4.20  1.49
 *   family    Chestnut                 13.305%    whole         1000000  0.1426   4.20  2.03
 *   family    Black                    11.958%    whole         1000000  0.1363   4.20  1.98
 *   family    Roan (any base)          10.434%    whole         1000000  0.1284   4.20  0.95
 *   family    Grey                     10.002%    whole         1000000  0.1260   4.20  0.94
 *   family    Cream (not Dun or Roan)  6.705%     whole         1000000  0.1050   4.20  1.56
 *   family    Seal Brown               3.982%     whole         1000000  0.0821   4.20  0.73
 *   family    Appaloosa pattern        1.797%     whole         1000000  0.0558   4.20  1.16
 *   family    Seal Brown               59.076%    seal-forced   1100000  0.1969   4.20  1.01
 *   family    Dun (not Roan)           19.452%    seal-forced   1100000  0.1585   4.20  1.66
 *   family    Roan (any base)          11.519%    seal-forced   1100000  0.1278   4.20  0.54
 *   family    Cream (not Dun or Roan)  7.945%     seal-forced   1100000  0.1083   4.20  1.39
 *   family    Appaloosa pattern        2.007%     seal-forced   1100000  0.0562   4.20  1.79
 *   family    Appaloosa pattern        89.990%    lp-forced     1600000  0.0997   4.20  0.72
 *   family    Grey                     10.009%    lp-forced     1600000  0.0997   4.20  0.71
 *   whole stream names: 66 names, tolerance min(0.15, 4.2 sd) each (largest 0.1236, smallest multiple 4.20 sd), worst single-seed deviation of any name 3.21 sd over 6 seeds
 *   seal-forced names: 23 names, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.13 sd), worst single-seed deviation of any name 2.23 sd over 6 seeds
 *   lp-forced names: 17 names, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.10 sd), worst single-seed deviation of any name 3.71 sd over 6 seeds
 *   Seal Brown is 3.98% of founders and Appaloosa patterns 1.80%, both under 5%, so each gets a forced-loci
 *   stream checked within the base: seal-forced (E/e 0.42, E/E 0.33; At/a 0.09, At/At 0.01; g/g; every other locus at the seed's
 *   weights) names every Seal Brown shade and every seal-brown modifier the namer produced (Seal Dun, Seal Brown Roan, Seal
 *   Buckskin, Seal Perlino, Seal Brown Dunskin) by its own name; lp-forced (LP/lp 1) names every Appaloosa pattern.
 * Seeds (fixed arbitrary before any run): whole 20264201, seal-forced 20264202, lp-forced 20264203. The five other seeds per
 * stream (whole 20264211-15, seal 20264221-25, lp 20264231-35) were measured by the same script; none was picked to pass.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Spanish Mustang.txt');
const wholeSeed = 20264201;
const sealSeed = 20264202;
const lpSeed = 20264203;
const wholeRolls = 1000000;
const sealRolls = 1100000;
const lpRolls = 1600000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const tolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const multiple = (percent, count, cap) => tolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of the whole-breed stream for each coat name the namer rolls.
const wholeTargets = [
  { names: ['Standard Bay'], percent: 9.5839 },
  { names: ['Golden Bay'], percent: 7.1828 },
  { names: ['Mahogany Bay'], percent: 7.1808 },
  { names: ['Bay Dun'], percent: 7.1479 },
  { names: ['Fading Black'], percent: 5.9859 },
  { names: ['Nonfading Black'], percent: 5.9724 },
  { names: ['Red Chestnut'], percent: 5.3364 },
  { names: ['Light Chestnut'], percent: 3.9834 },
  { names: ['Red Dun'], percent: 3.9804 },
  { names: ['Grulla'], percent: 3.5805 },
  { names: ['Bay Roan'], percent: 3.3613 },
  { names: ['Rose Grey'], percent: 2.9749 },
  { names: ['Dark Chestnut'], percent: 2.7035 },
  { names: ['White Grey'], percent: 2.0931 },
  { names: ['Dapple Grey'], percent: 2.0768 },
  { names: ['Red Roan'], percent: 1.864 },
  { names: ['Blue Roan'], percent: 1.8392 },
  { names: ['Liver Chestnut'], percent: 1.2816 },
  { names: ['Smoky Black'], percent: 1.2162 },
  { names: ['Seal Dun'], percent: 1.1855 },
  { names: ['Light Dapple Grey'], percent: 1.0162 },
  { names: ['Steel Grey'], percent: 1.0135 },
  { names: ['Golden Buckskin'], percent: 0.972 },
  { names: ['Bay Dun Roan'], percent: 0.9713 },
  { names: ['Fleabitten Grey'], percent: 0.8271 },
  { names: ['Seal Brown Roan'], percent: 0.7808 },
  { names: ['Buttermilk Buckskin'], percent: 0.7288 },
  { names: ['Classic Buckskin'], percent: 0.7286 },
  { names: ['Dunskin'], percent: 0.7229 },
  { names: ['Snowcap'], percent: 0.6175 },
  { names: ['Fewspot Leopard'], percent: 0.5791 },
  { names: ['Black Seal Brown'], percent: 0.572 },
  { names: ['Sealskin'], percent: 0.5702 },
  { names: ['Mahogany Seal Brown'], percent: 0.5696 },
  { names: ['Dark Seal Brown'], percent: 0.5695 },
  { names: ['Light Seal Brown'], percent: 0.5691 },
  { names: ['Chocolate Seal Brown'], percent: 0.5686 },
  { names: ['Standard Seal Brown'], percent: 0.5633 },
  { names: ['Red Dun Roan'], percent: 0.5438 },
  { names: ['Golden Palomino'], percent: 0.5365 },
  { names: ['Perlino'], percent: 0.5346 },
  { names: ['Grulla Roan'], percent: 0.4893 },
  { names: ['Varnish Roan'], percent: 0.4566 },
  { names: ['Seal Buckskin'], percent: 0.4065 },
  { names: ['Light Palomino'], percent: 0.4042 },
  { names: ['Dark Palomino'], percent: 0.4027 },
  { names: ['Dunalino'], percent: 0.3987 },
  { names: ['Smoky Grulla'], percent: 0.3615 },
  { names: ['Cremello'], percent: 0.3405 },
  { names: ['Buckskin Roan'], percent: 0.3254 },
  { names: ['Smoky Cream'], percent: 0.3042 },
  { names: ['Palomino Roan'], percent: 0.1848 },
  { names: ['Perlino Dun'], percent: 0.1824 },
  { names: ['Seal Perlino'], percent: 0.1307 },
  { names: ['Seal Brown Dunskin'], percent: 0.1196 },
  { names: ['Cremello Dun'], percent: 0.1003 },
  { names: ['Smoky Cream Dun'], percent: 0.09 },
  { names: ['Perlino Roan'], percent: 0.0738 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0333 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0249 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0196 },
  { names: ['Light Frost Roan Varnish'], percent: 0.0158 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0152 },
  { names: ['Blanket'], percent: 0.0139 },
  { names: ['Leopard'], percent: 0.0114 },
  { names: ['Light Snowflake Leopard'], percent: 0.0095 },
];
const wholeFamilies = [
  { label: 'Bay', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 23.9475 },
  {
    label: 'Dun (not Roan)',
    names: [
      'Bay Dun',
      'Red Dun',
      'Grulla',
      'Seal Dun',
      'Dunskin',
      'Dunalino',
      'Smoky Grulla',
      'Perlino Dun',
      'Seal Brown Dunskin',
      'Cremello Dun',
      'Smoky Cream Dun',
    ],
    percent: 17.8697,
  },
  { label: 'Chestnut', names: ['Red Chestnut', 'Light Chestnut', 'Dark Chestnut', 'Liver Chestnut'], percent: 13.3049 },
  { label: 'Black', names: ['Fading Black', 'Nonfading Black'], percent: 11.9583 },
  {
    label: 'Roan (any base)',
    names: [
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Bay Dun Roan',
      'Seal Brown Roan',
      'Red Dun Roan',
      'Grulla Roan',
      'Buckskin Roan',
      'Palomino Roan',
      'Perlino Roan',
    ],
    percent: 10.4337,
  },
  {
    label: 'Grey',
    names: ['Rose Grey', 'White Grey', 'Dapple Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'],
    percent: 10.0016,
  },
  {
    label: 'Cream (not Dun or Roan)',
    names: [
      'Smoky Black',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Classic Buckskin',
      'Golden Palomino',
      'Perlino',
      'Seal Buckskin',
      'Light Palomino',
      'Dark Palomino',
      'Cremello',
      'Smoky Cream',
      'Seal Perlino',
    ],
    percent: 6.7055,
  },
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Sealskin',
      'Mahogany Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Chocolate Seal Brown',
      'Standard Seal Brown',
    ],
    percent: 3.9823,
  },
  {
    label: 'Appaloosa pattern',
    names: [
      'Snowcap',
      'Fewspot Leopard',
      'Varnish Roan',
      'Moderate Frost Roan Varnish',
      'Moderate Snowflake Leopard',
      'Heavy Snowflake Leopard',
      'Light Frost Roan Varnish',
      'Heavy Frost Roan Varnish',
      'Blanket',
      'Leopard',
      'Light Snowflake Leopard',
    ],
    percent: 1.7968,
  },
];
// Percent of the seal-forced stream (horses with a seal brown base, before modifiers).
const sealTargets = [
  { names: ['Seal Dun'], percent: 17.6616 },
  { names: ['Seal Brown Roan'], percent: 11.5194 },
  { names: ['Black Seal Brown'], percent: 8.4589 },
  { names: ['Sealskin'], percent: 8.4541 },
  { names: ['Mahogany Seal Brown'], percent: 8.4457 },
  { names: ['Chocolate Seal Brown'], percent: 8.4405 },
  { names: ['Standard Seal Brown'], percent: 8.4374 },
  { names: ['Dark Seal Brown'], percent: 8.4234 },
  { names: ['Light Seal Brown'], percent: 8.4161 },
  { names: ['Seal Buckskin'], percent: 5.9849 },
  { names: ['Seal Perlino'], percent: 1.9601 },
  { names: ['Seal Brown Dunskin'], percent: 1.7905 },
  { names: ['Snowcap'], percent: 0.8165 },
  { names: ['Varnish Roan'], percent: 0.7761 },
  { names: ['Fewspot Leopard'], percent: 0.2559 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0373 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0326 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.022 },
  { names: ['Light Frost Roan Varnish'], percent: 0.0201 },
  { names: ['Blanket'], percent: 0.0167 },
  { names: ['Light Snowflake Leopard'], percent: 0.0131 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0087 },
  { names: ['Leopard'], percent: 0.0084 },
];
const sealFamilies = [
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Sealskin',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
    ],
    percent: 59.0761,
  },
  { label: 'Dun (not Roan)', names: ['Seal Dun', 'Seal Brown Dunskin'], percent: 19.4521 },
  { label: 'Roan (any base)', names: ['Seal Brown Roan'], percent: 11.5194 },
  { label: 'Cream (not Dun or Roan)', names: ['Seal Buckskin', 'Seal Perlino'], percent: 7.945 },
  {
    label: 'Appaloosa pattern',
    names: [
      'Snowcap',
      'Varnish Roan',
      'Fewspot Leopard',
      'Heavy Snowflake Leopard',
      'Heavy Frost Roan Varnish',
      'Moderate Frost Roan Varnish',
      'Light Frost Roan Varnish',
      'Blanket',
      'Light Snowflake Leopard',
      'Moderate Snowflake Leopard',
      'Leopard',
    ],
    percent: 2.0074,
  },
];
// Percent of the lp-forced stream (every horse carries LP/lp).
const lpTargets = [
  { names: ['Snowcap'], percent: 31.0922 },
  { names: ['Fewspot Leopard'], percent: 28.9153 },
  { names: ['Varnish Roan'], percent: 22.7872 },
  { names: ['Rose Grey'], percent: 3.0661 },
  { names: ['Dapple Grey'], percent: 2.4092 },
  { names: ['Moderate Frost Roan Varnish'], percent: 1.6481 },
  { names: ['Steel Grey'], percent: 1.4754 },
  { names: ['Light Dapple Grey'], percent: 1.2782 },
  { names: ['Moderate Snowflake Leopard'], percent: 1.2632 },
  { names: ['Fleabitten Grey'], percent: 1.2521 },
  { names: ['Heavy Snowflake Leopard'], percent: 1.0459 },
  { names: ['Light Frost Roan Varnish'], percent: 0.7756 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.7522 },
  { names: ['Blanket'], percent: 0.7202 },
  { names: ['Leopard'], percent: 0.5518 },
  { names: ['White Grey'], percent: 0.5284 },
  { names: ['Light Snowflake Leopard'], percent: 0.4386 },
];
// Percent of the whole-breed stream showing each pattern flag.
const flagTargets = [
  { flag: 'hasFrameOvero', percent: 5.0063 },
  { flag: 'hasSabino', percent: 8.0222 },
  { flag: 'hasSplash', percent: 2.0059 },
  { flag: 'isAppaloosa', percent: 1.9956 },
];
// Genotype shares of the whole-breed stream, read from the seed's documented weights (percent).
const genotypeTargets = {
  E_Extension: {
    'e/e': 25,
    'E/e': 42,
    'E/E': 33,
  },
  A_Agouti: {
    'a/a': 30,
    'A/a': 36,
    'A/A': 16,
    'A/At': 8,
    'At/At': 1,
    'At/a': 9,
  },
  Cr_Cream: {
    'n/n': 89,
    'n/Cr': 9,
    'Cr/Cr': 2,
  },
  D_Dun: {
    'D/nd1': 16,
    'D/nd2': 7,
    'nd1/nd1': 10,
    'nd1/nd2': 15,
    'nd2/nd2': 52,
  },
  G_Gray: {
    'g/g': 90,
    'G/g': 10,
  },
  Rn_Roan: {
    'rn/rn': 88,
    'Rn/rn': 12,
  },
  TO_Tobiano: {
    'to/to': 100,
  },
  O_FrameOvero: {
    'n/n': 95,
    'O/n': 5,
  },
  SB1_Sabino1: {
    'n/n': 92,
    'SB1/n': 8,
  },
  SW_SplashWhite: {
    'n/n': 98,
    'SW1/n': 2,
  },
  LP_LeopardComplex: {
    'lp/lp': 98,
    'LP/lp': 2,
  },
  PATN1_Pattern1: {
    'patn1/patn1': 92,
    'PATN1/patn1': 8,
  },
};
// Every seal-brown modifier name the namer produced on the seal-forced stream, each checked by its own name above.
const sealModifierNames = ['Seal Dun', 'Seal Brown Roan', 'Seal Buckskin', 'Seal Perlino', 'Seal Brown Dunskin'];

describe('Spanish Mustang coat colors (Equoria-z1ys9)', () => {
  let breedName;
  let profile;
  let offList = 0;
  let tobianoGenes = 0;
  const flagCounts = { hasTobiano: 0, hasFrameOvero: 0, hasSabino: 0, hasSplash: 0, isAppaloosa: 0, isWhite: 0 };
  const genotypeCounts = {};
  const wholeCounts = new Map();
  const sealCounts = new Map();
  const lpCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Spanish Mustang.txt'));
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
      for (const flag of Object.keys(flagCounts)) {
        if (phenotype[flag]) {
          flagCounts[flag]++;
        }
      }
      wholeCounts.set(phenotype.colorName, (wholeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const forcedStream = (mutate, seed, rolls, counts) => {
      const forced = JSON.parse(JSON.stringify(profile));
      mutate(forced.alleleWeights);
      const forcedRng = seededRng(seed);
      for (let i = 0; i < rolls; i++) {
        const genotype = generateGenotype(forced, forcedRng);
        const phenotype = calculateBreedPhenotype(genotype, forced, forcedRng);
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    };
    forcedStream(
      weights => {
        weights.E_Extension = { 'E/e': 0.42, 'E/E': 0.33 };
        weights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.01 };
        weights.G_Gray = { 'g/g': 1 };
      },
      sealSeed,
      sealRolls,
      sealCounts,
    );
    forcedStream(
      weights => {
        weights.LP_LeopardComplex = { 'LP/lp': 1 };
      },
      lpSeed,
      lpRolls,
      lpCounts,
    );
  }, 330000);

  const near = (counts, rolls, names, percent, cap) => {
    const got = (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
    expect([names, Math.abs(got - percent) < tolerance(percent, rolls, cap)]).toEqual([names, true]);
  };

  it('reads its own seed file: the parsed breed name is exactly Spanish Mustang, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Spanish Mustang');
    expect(offList).toBe(0);
    expect([...wholeCounts.values()].reduce((a, b) => a + b, 0)).toBe(wholeRolls);
    expect([...sealCounts.values()].reduce((a, b) => a + b, 0)).toBe(sealRolls);
    expect([...lpCounts.values()].reduce((a, b) => a + b, 0)).toBe(lpRolls);
  });

  it('has no Tobiano gene: allowed to/to only at weight 1, no TO/to genotype and no visible Tobiano over a whole-breed stream (SMR excludes it)', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(tobianoGenes).toBe(0);
    expect(flagCounts.hasTobiano).toBe(0);
    expect(genotypeCounts['TO_Tobiano=to/to']).toBe(wholeRolls);
  });

  it('leaves Champagne out (undecided: one breed-labelled horse, studbook unknown) and rolls no white or silver', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(flagCounts.isWhite).toBe(0);
    expect([...wholeCounts.keys()].filter(name => /Champagne|Silver|Tobiano/.test(name))).toEqual([]);
  });

  it('keeps the other pinto loci at the seed weights (Frame 5, Sabino 1 8, Splash 2, Leopard 2) and the other pattern flags', () => {
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.95, 'O/n': 0.05 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.92, 'SB1/n': 0.08 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.98, 'SW1/n': 0.02 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.98, 'LP/lp': 0.02 });
    for (const { flag, percent } of flagTargets) {
      const got = (flagCounts[flag] / wholeRolls) * 100;
      expect([flag, Math.abs(got - percent) < tolerance(percent, wholeRolls, familyCap)]).toEqual([flag, true]);
    }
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

  it('rolls only the named coats on each stream, with no Wild Bay and no Champagne', () => {
    const known = names => new Set(names.map(target => target.names[0]));
    expect([...wholeCounts.keys()].filter(name => !known(wholeTargets).has(name))).toEqual([]);
    expect([...sealCounts.keys()].filter(name => !known(sealTargets).has(name))).toEqual([]);
    expect([...lpCounts.keys()].filter(name => !known(lpTargets).has(name))).toEqual([]);
    expect(wholeCounts.has('Wild Bay')).toBe(false);
  });

  it('rolls every coat name of the whole-breed stream within its tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of wholeTargets) {
      near(wholeCounts, wholeRolls, names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Chestnut, Black, Seal Brown, Grey, Dun, Roan, Cream, Appaloosa; cap 0.3 points)', () => {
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

  it('names every Appaloosa pattern on the lp-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const { names, percent } of lpTargets) {
      near(lpCounts, lpRolls, names, percent, shadeCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more unless a cap binds, and each below half its own share (halving or doubling fails)', () => {
    const rows = [
      ...wholeTargets.map(({ names, percent }) => [names[0], percent, wholeRolls, shadeCap]),
      ...wholeFamilies.map(({ label, percent }) => [label, percent, wholeRolls, familyCap]),
      ...sealTargets.map(({ names, percent }) => [`seal ${names[0]}`, percent, sealRolls, shadeCap]),
      ...lpTargets.map(({ names, percent }) => [`lp ${names[0]}`, percent, lpRolls, shadeCap]),
    ];
    expect(rows.filter(([, percent, rolls, cap]) => multiple(percent, rolls, cap) < 4)).toEqual([]);
    expect(rows.filter(([, percent, rolls, cap]) => tolerance(percent, rolls, cap) >= percent / 2)).toEqual([]);
    // A 0.05 move of the Tobiano weight (5 points of founders) is far outside the genotype tolerance.
    expect(tolerance(4, wholeRolls, familyCap)).toBeLessThan(0.1);
  });
});
