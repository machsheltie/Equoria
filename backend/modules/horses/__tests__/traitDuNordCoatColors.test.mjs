/**
 * Trait du Nord founder colors (Equoria-oc271; Q-DESK-680 A, Q-DESK-682 B, Q-DESK-760). Targets are game estimates, never shown
 * to players.
 *
 * Evidence (studbook society stallion directories 2023-2026, ENRx): among the Trait du Nord-registered stallions (n=12) black base
 * 5 and chestnut base 2, so Chestnut gives one 5-point step to Black. The directory list has no true grey and no dun; rabicano has
 * no purebred evidence. Stallions admitted from other studbooks are not counted, so Roan stays 30%.
 *
 * Old contract (seed on master): E_Extension e/e 0.25, E/e 0.45, E/E 0.30; A_Agouti a/a 0.20, A/a 0.40, A/A 0.192, A/At 0.096,
 * At/At 0.012, At/a 0.10; D_Dun D/nd1 0.02, nd2/nd2 0.73; G_Gray G/g 0.03; rabicano 0.06; bay-to-black mean 542. New contract:
 * e/e 0.20, E/e 0.48, E/E 0.32; a/a 0.25 and the other five x 0.9375 (Seal Brown split unchanged, Q-DESK-672); no D, no G;
 * rabicano 0; mean 541 (543 before the Wild Bay pairs). Existing horses keep their genes.
 *
 * Base coats before roan, percent of founders: Bay family 60 (bay 51.6, seal brown 8.4) unchanged, Black 15 -> 20, Chestnut 25 ->
 * 20. Expected shares are hard-coded percents of the whole breed, never read from the seed under test: chestnut e/e 0.20; black
 * 0.80 x a/a 0.25; bay 0.80 x 0.645; seal brown 0.80 x 0.105; Roan on 0.30 of each. Shade weights split each family; the Red
 * Roan weights 0.45 / 0.35 / 0.20 fill 5, 4 and 2 of the engine's 11 slots. Dark and Liver Chestnut are one shade split by the
 * genotype hash (enumerated over the chestnut genotypes through the real namer). Tolerances are 4.2 sampling deviations capped
 * at 0.15 points for a name or shade and 0.3 for a family or a genotype share.
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the committed
 * seeds plus offsets 11, 22, 33, 44, 55 and 66, against a limit of 4.2). No family with a shade map is under 5% of founders, so
 * no forced-loci stream is needed. The Grulla, Bay Dun and Red Dun
 * shade maps come out of the seed with the Dun allele.
 *   family / check             share %    stream          tolerance      sd mult   worst
 *   Chestnut family            14         whole (1.5M)    0.1190         4.20      1.52
 *     Chestnut names/shades               whole (1.5M)    0.0336-0.0788  4.20      1.83-2.05
 *   Bay family                 36.12      whole (1.5M)    0.1647         4.20      2.26
 *     Bay names/shades                    whole (1.5M)    0.1066-0.1206  4.20      1.36-2.35
 *   Seal Brown family          5.88       whole (1.5M)    0.0807         4.20      2.26
 *     Seal Brown names/shades             whole (1.5M)    0.0313         4.20      1.32-3.01
 *   Black family               14         whole (1.5M)    0.1190         4.20      1.62
 *     Black names/shades                  whole (1.5M)    0.0875         4.20      1.10-1.13
 *   Bay Roan family            15.48      whole (1.5M)    0.1240         4.20      1.63
 *     Bay Roan coat                       whole (1.5M)    0.1240         4.20      1.63
 *   Red Roan family            6          whole (1.5M)    0.0814         4.20      1.52
 *     Red Roan names/shades               whole (1.5M)    0.0356-0.0559  4.20      1.50-1.61
 *   Blue Roan family           6          whole (1.5M)    0.0814         4.20      2.47
 *     Blue Roan names/shades              whole (1.5M)    0.0373-0.0525  4.20      1.65-1.99
 *   Seal Brown Roan family     2.52       whole (1.5M)    0.0537         4.20      2.02
 *     Seal Brown Roan coat                whole (1.5M)    0.0537         4.20      2.02
 *   E_Extension genotypes                 whole (1.5M)    0.1372-0.1713  4.20      0.97-1.72
 *   A_Agouti genotypes                    whole (1.5M)    0.0362-0.1660  4.20      1.06-1.97
 *   D_Dun genotypes                       whole (1.5M)    0.1029-0.1485  4.20      0.98-1.12
 *   Rn_Roan genotypes                     whole (1.5M)    0.1571         4.20      2.70
 *   sooty                      15         modifier (1M)   0.1500         4.20      2.31
 *   pangare                    8          modifier (1M)   0.1139         4.20      0.69
 *   flaxen                     12         modifier (1M)   0.1365         4.20      2.22
 *   rabicano                   0          markings (40k)  exactly 0
 * Largest deviation over all seven seeds and every check: 3.01 sampling deviations. Seeds: whole-breed 20261222, markings
 * 20261223, modifiers 20261224; fixed before any run, none chosen to pass.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateBooleanModifiers, generateMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Trait du Nord.txt');
const wholeSeed = 20261222;
const markingSeed = 20261223;
const modifierSeed = 20261224;
const wholeRolls = 1500000;
const markingRolls = 40000;
const modifierRolls = 1000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Percent of the whole breed, hard-coded (see the header). Roan coats are keyed by name and stored shade.
const coatTargets = {
  'Standard Bay': 17.54514,
  'Fading Black': 7,
  'Nonfading Black': 7,
  'Bay Roan/standard': 6.192,
  'Mahogany Bay': 5.72902,
  'Bay Roan/dark': 4.644,
  'Bay Roan/light': 4.644,
  'Red Chestnut': 4.48,
  'Blood Bay': 4.29677,
  'Standard Chestnut': 4.06,
  'Copper Bay': 3.22258,
  'Golden Bay': 3.22258,
  'Red Roan/light': 2.72727,
  'Blue Roan/light': 2.4,
  'Blue Roan/standard': 2.4,
  'Red Roan/standard': 2.18182,
  'Honey Bay': 1.79032,
  'Light Chestnut': 1.54,
  'Dark Chestnut': 1.47,
  'Liver Chestnut': 1.47,
  'Blue Roan/dark': 1.2,
  'Red Roan/dark': 1.09091,
  'Seal Brown Roan/standard': 1.008,
  'Golden Chestnut': 0.98,
  'Black Seal Brown': 0.98,
  'Chocolate Seal Brown': 0.98,
  'Dark Seal Brown': 0.98,
  'Light Seal Brown': 0.98,
  'Mahogany Seal Brown': 0.98,
  'Standard Seal Brown': 0.98,
  'Seal Brown Roan/dark': 0.756,
  'Seal Brown Roan/light': 0.756,
  'Wild Bay': 0.3136,
};
const familyTargets = [
  {
    label: 'Chestnut',
    keys: ['Light Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Liver Chestnut', 'Standard Chestnut', 'Golden Chestnut'],
    percent: 14,
  },
  {
    label: 'Bay',
    keys: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 36.12,
  },
  { label: 'Seal Brown', keys: sealNames, percent: 5.88 },
  { label: 'Black', keys: ['Nonfading Black', 'Fading Black'], percent: 14 },
  { label: 'Bay Roan', keys: ['Bay Roan/light', 'Bay Roan/standard', 'Bay Roan/dark'], percent: 15.48 },
  { label: 'Red Roan', keys: ['Red Roan/light', 'Red Roan/standard', 'Red Roan/dark'], percent: 6 },
  { label: 'Blue Roan', keys: ['Blue Roan/light', 'Blue Roan/standard', 'Blue Roan/dark'], percent: 6 },
  {
    label: 'Seal Brown Roan',
    keys: ['Seal Brown Roan/light', 'Seal Brown Roan/standard', 'Seal Brown Roan/dark'],
    percent: 2.52,
  },
];
const genotypeTargets = {
  E_Extension: { 'e/e': 20, 'E/e': 48, 'E/E': 32 },
  A_Agouti: {
    'a/a': 25,
    'A/a': 37.12,
    'A/A': 17.82,
    'A+/A': 0.18,
    'A+/a': 0.38,
    'A/At': 9,
    'At/At': 1.125,
    'At/a': 9.375,
  },
  D_Dun: { 'nd1/nd1': 10, 'nd1/nd2': 15, 'nd2/nd2': 75 },
  Rn_Roan: { 'rn/rn': 70, 'Rn/rn': 30 },
};
// Names the namer gives that this profile cannot roll: no Grey, Dun, Cream or Silver.
const neverRollNames = [
  'Dapple Grey',
  'Steel Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Seal Buckskin',
  'Silver Bay',
];

describe('Trait du Nord coat colors (Equoria-oc271)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const coatCounts = new Map();
  const colorNames = new Set();
  const genotypeCounts = new Map();
  let greyHorses = 0;
  let rabicanoHorses = 0;
  let horsesWithRabicanoFlag = 0;
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0 };

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Trait du Nord.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of Object.keys(genotypeTargets)) {
        bump(genotypeCounts, `${locus} ${genotype[locus]}`);
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      colorNames.add(phenotype.colorName);
      const roan = phenotype.colorName.endsWith('Roan');
      bump(coatCounts, roan ? `${phenotype.colorName}/${phenotype.shade}` : phenotype.colorName);
      if (phenotype.isGrey) {
        greyHorses++;
      }
    }
    const markingRng = seededRng(markingSeed);
    for (let i = 0; i < markingRolls; i++) {
      const genotype = generateGenotype(profile, markingRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, markingRng);
      const sex = i % 2 ? 'mare' : 'stallion';
      const markings = generateMarkings(profile, phenotype.colorName, markingRng, genotype, sex, breedName);
      if (typeof markings.modifiers.isRabicano === 'boolean') {
        horsesWithRabicanoFlag++;
      }
      if (markings.modifiers.isRabicano) {
        rabicanoHorses++;
      }
    }
    const modifierRng = seededRng(modifierSeed);
    for (let i = 0; i < modifierRolls; i++) {
      const bay = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', modifierRng);
      const chestnut = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Chestnut', modifierRng);
      modifierCounts.sooty += bay.isSooty ? 1 : 0;
      modifierCounts.pangare += bay.hasPangare ? 1 : 0;
      modifierCounts.flaxen += chestnut.isFlaxen ? 1 : 0;
    }
  }, 600000);

  const shareOf = keys => (keys.reduce((sum, key) => sum + (coatCounts.get(key) ?? 0), 0) / wholeRolls) * 100;
  const near = (label, share, percent, count, cap) =>
    expect([label, Math.abs(share - percent) < shareTolerance(percent, count, cap)]).toEqual([label, true]);

  it('reads its own seed file: the parsed breed name is exactly Trait du Nord, and only listed genotypes roll', () => {
    expect(breedName).toBe('Trait du Nord');
    expect(offList).toBe(0);
  });

  it('steps Extension and Agouti so that base coats are Bay 60, Black 20, Chestnut 20', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.48, 'E/E': 0.32 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3712,
      'A/A': 0.1782,
      'A/At': 0.09,
      'At/At': 0.01125,
      'At/a': 0.09375,
      'A+/A': 0.0018,
      'A+/a': 0.0038,
    });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('removes Grey and true Dun from the allowed alleles and the weights', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(greyHorses).toBe(0);
  });

  it('keeps Roan at 30 per cent, the rolling shade weights and the markings as before', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.7, 'Rn/rn': 0.3 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias['Red Roan']).toEqual({ light: 0.45, standard: 0.35, dark: 0.2 });
    expect(profile.shadeBias['Blue Roan']).toEqual({ light: 0.4, standard: 0.4, dark: 0.2 });
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
  });

  it('rolls exactly the named coats', () => {
    expect([...coatCounts.keys()].sort()).toEqual(Object.keys(coatTargets).sort());
  });

  it.each(Object.entries(coatTargets))('rolls %s at its share (within 0.15 points)', (key, percent) => {
    near(key, shareOf([key]), percent, wholeRolls, shadeCap);
  });

  it.each(familyTargets)('rolls the $label family at its share (within 0.3 points)', ({ label, keys, percent }) => {
    near(label, shareOf(keys), percent, wholeRolls, familyCap);
  });

  it.each(Object.entries(genotypeTargets))('rolls the %s genotypes at their shares', (locus, targets) => {
    for (const [pair, percent] of Object.entries(targets)) {
      const share = ((genotypeCounts.get(`${locus} ${pair}`) ?? 0) / wholeRolls) * 100;
      near(pair, share, percent, wholeRolls, familyCap);
    }
  });

  it.each(neverRollNames)('never rolls %s', name => {
    expect([name, colorNames.has(name)]).toEqual([name, false]);
  });

  it('rolls no Rabicano horse (the old 0.06 rolled about 2400 of 40000)', () => {
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.12, pangare: 0.08, rabicano: 0 });
    expect(horsesWithRabicanoFlag).toBe(markingRolls);
    expect(rabicanoHorses).toBe(0);
  });

  it.each([
    ['sooty', 15],
    ['pangare', 8],
    ['flaxen', 12],
  ])('keeps %s at %i per cent within 0.15 points', (modifier, percent) => {
    near(modifier, (modifierCounts[modifier] / modifierRolls) * 100, percent, modifierRolls, shadeCap);
  });

  it('stores the appearance tendency means the generator rule gives for these weights', () => {
    const expected = { bayBlackDistribution: 541, sooty: 396, pangare: 359, flaxen: 383 };
    const stored = Object.fromEntries(
      Object.keys(expected).map(trait => [trait, profile.appearanceTendencyMeans[trait].value]),
    );
    expect(stored).toEqual(expected);
    expect(ruleComputedMeans(profile)).toEqual(expected);
  });

  it('sizes every sampled check at 4 sampling deviations or more, inside its cap', () => {
    const multiple = (percent, count, cap) => shareTolerance(percent, count, cap) / sampleDeviation(percent, count);
    const multiples = [
      ...Object.entries(coatTargets).map(([key, percent]) => [key, multiple(percent, wholeRolls, shadeCap)]),
      ...familyTargets.map(({ label, percent }) => [label, multiple(percent, wholeRolls, familyCap)]),
      ...Object.values(genotypeTargets)
        .flatMap(targets => Object.values(targets))
        .map(percent => [`genotype ${percent}`, multiple(percent, wholeRolls, familyCap)]),
      ...[8, 12, 15].map(percent => [`modifier ${percent}`, multiple(percent, modifierRolls, shadeCap)]),
    ];
    expect(multiples.filter(([, value]) => value < 4)).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
