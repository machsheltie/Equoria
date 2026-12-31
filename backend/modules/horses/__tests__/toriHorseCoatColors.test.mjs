/**
 * Tori horse coat colors (Equoria-3i8kk, Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760, Q-DESK-650). Game estimates, never
 * observations, never shown to players.
 *
 * Old contract: E_Extension e/e 0.55, E/e 0.32, E/E 0.13; Splash White n/n only; rabicano 0.04.
 * New contract: chestnut one 5-point step (e/e 0.60, E/e 0.29, E/E 0.11; Sild 2012 typed 35 of 45 Tori as e/e); one copy
 * Splash White 1 (SW1/n) at 0.005 of founders (OMIA 000214-9796 lists Tori, Hauswirth 2012), never SW1/SW1 at the start;
 * rabicano 0 (no pure-breed evidence). No Grey. Sooty 0.15, flaxen 0.2 and pangare 0.06 and every other weight are unchanged.
 *
 * Whole-breed shares (percent), solved by hand from the seed weights (never read from the seed under test):
 *   E/_ 40, Cream carriers 7, Agouti a/a 25, bay-capable 64, At without A 11.
 *   Chestnut 55.8 (was 51.15) | Palomino 4.2 | Bay 23.808 | Buckskin 1.792 | Seal Brown 4.092 | Seal Buckskin 0.308 |
 *   Black 9.3 | Smoky Black 0.7.
 *
 * Coverage table (family, founder share percent, stream, rolls, tolerance in points, sd multiple at the measured stream;
 * sd multiple = tolerance over the sampling deviation at the target; worst = largest absolute deviation in points
 * over 6 seed sets (the committed one and 5 offsets, scratch run of the same code)):
 *   stream   | check                 | share % |   rolls | tol  | sd x | worst
 *   whole    | chestnut family       |    55.8 | 1800000 | 0.15 |  4.1 | 0.0399
 *   whole    | palomino family       |     4.2 | 1800000 | 0.15 |   10 | 0.0221
 *   whole    | bay family            |  23.808 | 1800000 | 0.15 |  4.7 | 0.0744
 *   whole    | buckskin family       |   1.792 | 1800000 | 0.15 | 15.2 | 0.0107
 *   whole    | seal brown family     |   4.092 | 1800000 | 0.15 | 10.2 | 0.0203
 *   whole    | Seal Buckskin         |   0.308 | 1800000 | 0.15 | 36.3 | 0.0091
 *   whole    | black family          |     9.3 | 1800000 | 0.15 |  6.9 | 0.0491
 *   whole    | Smoky Black           |     0.7 | 1800000 | 0.15 | 24.1 | 0.0093
 *   whole    | cream carriers        |       7 | 1800000 | 0.1  |  5.3 | 0.0297
 *   whole    | splash carriers       |     0.5 | 1800000 | 0.05 |  9.5 | 0.0125
 *   whole    | chestnut light        |   16.74 | 1800000 | 0.15 |  5.4 | 0.0454
 *   whole    | chestnut medium       |   22.32 | 1800000 | 0.15 |  4.8 | 0.0415
 *   whole    | chestnut dark         |   16.74 | 1800000 | 0.15 |  5.4 | 0.0363
 *   whole    | bay standard          |  9.5232 | 1800000 | 0.15 |  6.9 | 0.0251
 *   whole    | bay golden            |  7.1424 | 1800000 | 0.15 |  7.8 | 0.0382
 *   whole    | bay mahogany          |  7.1424 | 1800000 | 0.15 |  7.8 | 0.0317
 *   whole    | black nonfading       |    4.65 | 1800000 | 0.15 |  9.6 | 0.0377
 *   whole    | black fading          |    4.65 | 1800000 | 0.15 |  9.6 | 0.0333
 *   modifier | sooty                 |      15 | 1200000 | 0.15 |  4.6 | 0.0570
 *   modifier | pangare               |       6 | 1200000 | 0.15 |  6.9 | 0.0566
 *   modifier | flaxen                |      20 | 1200000 | 0.15 |  4.1 | 0.0727
 * Rabicano: 40000 whole-breed markings, exactly 0 (old 0.04 gives about 1600).
 * The forced Cream, seal brown, Palomino and Buckskin streams are in toriHorseShadeStreams.test.mjs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  allowedListGaps,
  differingDraws,
  loadToriSeed,
  misses,
  newPatternTally,
  notePatterns,
  rollStream,
  sdOfShare,
} from './toriHorseStreams.mjs';

const wholeRolls = 1800000;
const modifierRolls = 1200000;
const markingRolls = 40000;
const sameDrawRolls = 20000;

const chestnut = {
  standard: ['Standard Chestnut'],
  medium: ['Red Chestnut'],
  light: ['Light Chestnut'],
  golden: ['Golden Chestnut'],
  dark: ['Dark Chestnut', 'Liver Chestnut'],
};
const bay = {
  standard: ['Standard Bay'],
  golden: ['Golden Bay'],
  mahogany: ['Mahogany Bay'],
  blood: ['Blood Bay'],
  copper: ['Copper Bay'],
  honey: ['Honey Bay'],
  wild: ['Wild Bay'],
};
const black = { nonfading: ['Nonfading Black'], fading: ['Fading Black'] };
const palomino = {
  classic: ['Classic Palomino'],
  golden: ['Golden Palomino'],
  light: ['Light Palomino'],
  dark: ['Dark Palomino'],
  chocolate: ['Chocolate Palomino'],
  isabella: ['Isabella Palomino'],
};
const buckskin = {
  classic: ['Classic Buckskin'],
  golden: ['Golden Buckskin'],
  buttermilk: ['Buttermilk Buckskin'],
  copper: ['Copper Buckskin'],
  wild: ['Wild Buckskin'],
};
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const namesOf = family => Object.values(family).flat();
const allNames = [
  ...[chestnut, bay, black, palomino, buckskin].flatMap(namesOf),
  ...sealBrownNames,
  'Seal Buckskin',
  'Smoky Black',
];

// Every statistical check of this file as [label, target percent, tolerance in points]; each stream has its own roll count
// above. The sizing test below goes through every row, so a new check cannot escape it.
const wholeChecks = [
  ['chestnut family', 55.8, 0.15],
  ['palomino family', 4.2, 0.15],
  ['bay family', 23.808, 0.15],
  ['buckskin family', 1.792, 0.15],
  ['seal brown family', 4.092, 0.15],
  ['Seal Buckskin', 0.308, 0.05],
  ['black family', 9.3, 0.15],
  ['Smoky Black', 0.7, 0.15],
  ['cream carriers', 7, 0.1],
  ['splash carriers', 0.5, 0.05],
  ['chestnut standard', 16.182, 0.15],
  ['chestnut medium', 17.856, 0.15],
  ['chestnut light', 6.138, 0.15],
  ['chestnut golden', 3.906, 0.15],
  ['chestnut dark', 11.718, 0.15],
  ['bay standard', 11.5638, 0.15],
  ['bay golden', 2.124, 0.15],
  ['bay mahogany', 3.7759, 0.15],
  ['bay blood', 2.832, 0.15],
  ['bay copper', 2.124, 0.15],
  ['bay honey', 1.18, 0.15],
  ['bay wild', 0.2083, 0.05],
  ['black nonfading', 4.65, 0.15],
  ['black fading', 4.65, 0.15],
];
const modifierChecks = [
  ['sooty', 15, 0.15],
  ['pangare', 6, 0.15],
  ['flaxen', 20, 0.15],
];
const namesByLabel = {
  'chestnut family': namesOf(chestnut),
  'palomino family': namesOf(palomino),
  'bay family': namesOf(bay),
  'buckskin family': namesOf(buckskin),
  'seal brown family': sealBrownNames,
  'black family': namesOf(black),
  ...Object.fromEntries(
    Object.entries({ chestnut, bay, black, palomino, buckskin }).flatMap(([family, shades]) =>
      Object.entries(shades).map(([shade, names]) => [`${family} ${shade}`, names]),
    ),
  ),
  ...Object.fromEntries([...sealBrownNames, 'Seal Buckskin', 'Smoky Black'].map(name => [name, [name]])),
};

// Every weight of the new seed, hard-coded: any other locus moving fails here.
const expectedWeights = {
  E_Extension: { 'e/e': 0.6, 'E/e': 0.29, 'E/E': 0.11 },
  A_Agouti: {
    'a/a': 0.25,
    'A/a': 0.396,
    'A/A': 0.1584,
    'A/At': 0.08,
    'At/At': 0.01,
    'At/a': 0.1,
    'A+/A': 0.0016,
    'A+/a': 0.004,
  },
  Cr_Cream: { 'n/n': 0.93, 'n/Cr': 0.07 },
  D_Dun: { 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 },
  Z_Silver: { 'n/n': 1 },
  Ch_Champagne: { 'n/n': 1 },
  G_Gray: { 'g/g': 1 },
  Rn_Roan: { 'rn/rn': 1 },
  W_DominantWhite: { 'w/w': 1 },
  TO_Tobiano: { 'to/to': 1 },
  O_FrameOvero: { 'n/n': 1 },
  SB1_Sabino1: { 'n/n': 1 },
  SW_SplashWhite: { 'n/n': 0.995, 'SW1/n': 0.005 },
  LP_LeopardComplex: { 'lp/lp': 1 },
  PATN1_Pattern1: { 'patn1/patn1': 1 },
  EDXW: { 'n/n': 1 },
  MFSD12_Mushroom: { 'N/N': 1 },
  Prl_Pearl: { 'n/n': 1 },
  BR1_Brindle1: { 'n/n': 1 },
};

describe('Tori horse coat colors (Equoria-3i8kk)', () => {
  let profile;
  let breedName;
  const whole = new Map();
  const patterns = { whole: newPatternTally(), markings: newPatternTally() };
  let creamCarriers = 0;
  let rabicanoFlags = 0;
  let rabicanoHorses = 0;
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0 };

  beforeAll(() => {
    ({ profile, name: breedName } = loadToriSeed());
    rollStream({
      profile,
      rolls: wholeRolls,
      seed: 20261241,
      counts: whole,
      tally: patterns.whole,
      onHorse: genotype => {
        creamCarriers += genotype.Cr_Cream === 'n/Cr' ? 1 : 0;
      },
    });

    const markingRng = seededRng(20261247);
    for (let i = 0; i < markingRolls; i++) {
      const genotype = generateGenotype(profile, markingRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, markingRng);
      const markings = generateMarkings(
        profile,
        phenotype.colorName,
        markingRng,
        genotype,
        i % 2 ? 'mare' : 'stallion',
        'Tori horse',
      );
      notePatterns(patterns.markings, genotype, phenotype);
      rabicanoFlags += typeof markings.modifiers.isRabicano === 'boolean' ? 1 : 0;
      rabicanoHorses += markings.modifiers.isRabicano ? 1 : 0;
    }

    const modifierRng = seededRng(20261249);
    for (let i = 0; i < modifierRolls; i++) {
      const plain = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', modifierRng);
      const red = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Red Chestnut', modifierRng);
      modifierCounts.sooty += plain.isSooty ? 1 : 0;
      modifierCounts.pangare += plain.hasPangare ? 1 : 0;
      modifierCounts.flaxen += red.isFlaxen ? 1 : 0;
    }
  }, 180000);

  const percent = (counts, rolls, label) =>
    (namesByLabel[label].reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;

  it('parses as the Tori horse seed with exactly the new weights and no other change', () => {
    expect(breedName).toBe('Tori horse');
    expect(profile.alleleWeights).toEqual(expectedWeights);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'SW_SplashWhite' && locus !== 'A_Agouti') {
        expect([locus, pairs]).toEqual([locus, Object.keys(expectedWeights[locus])]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(Object.keys(profile.allowedAlleles).sort()).toEqual(Object.keys(expectedWeights).sort());
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.2, pangare: 0.06, rabicano: 0 });
    expect(profile.markingBias).toEqual({
      face: { none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 },
      legsGeneralProbability: 0.35,
      legSpecificProbabilities: { coronet: 0.28, pastern: 0.27, sock: 0.25, stocking: 0.2 },
      maxLegsMarked: 4,
    });
  });

  it('draws the same genotypes without the allowed lists as with them', () => {
    expect(allowedListGaps(profile)).toEqual([]);
    expect(differingDraws(profile, {}, 20261255, sameDrawRolls)).toBe(0);
  });

  it('rolls only the expected coat names and no grey, roan or other pattern, on every stream', () => {
    for (const [stream, { flags }] of Object.entries(patterns)) {
      expect([stream, [...flags]]).toEqual([stream, []]);
    }
    expect([...whole.keys()].filter(name => !allNames.includes(name))).toEqual([]);
  });

  it('shows Splash White on exactly the SW1 carriers, none with two copies, on every stream', () => {
    for (const [stream, { carriers, homozygous, splashMismatches }] of Object.entries(patterns)) {
      expect([stream, carriers > 0, homozygous, splashMismatches]).toEqual([stream, true, 0, 0]);
    }
  });

  it('rolls every whole-breed family, shade and carrier share', () => {
    const carriers = {
      'cream carriers': (creamCarriers / wholeRolls) * 100,
      'splash carriers': (patterns.whole.carriers / wholeRolls) * 100,
    };
    expect(misses(wholeChecks, label => carriers[label] ?? percent(whole, wholeRolls, label))).toEqual([]);
  });

  it('rolls no Rabicano horse', () => {
    expect(rabicanoFlags).toBe(markingRolls);
    expect(rabicanoHorses).toBe(0);
  });

  it('keeps sooty 15, pangare 6 and chestnut flaxen 20 per cent', () => {
    expect(misses(modifierChecks, label => (modifierCounts[label] / modifierRolls) * 100)).toEqual([]);
  });

  it('sizes every check at 4 sampling deviations or more and below half its own share', () => {
    const rows = [
      ...wholeChecks.map(check => [...check, wholeRolls]),
      ...modifierChecks.map(check => [...check, modifierRolls]),
    ];
    expect(rows).toHaveLength(27);
    expect(rows.filter(([, share, tolerance, rolls]) => tolerance / sdOfShare(share, rolls) < 4)).toEqual([]);
    expect(rows.filter(([, share, tolerance]) => tolerance >= share / 2)).toEqual([]);
  });

  it('leaves the derived appearance tendency means as the rule computes them', () => {
    const expected = { bayBlackDistribution: 542, sooty: 396, pangare: 345, flaxen: 416 };
    expect(ruleComputedMeans(profile)).toEqual(expected);
    for (const [trait, value] of Object.entries(expected)) {
      expect(profile.appearanceTendencyMeans[trait]).toEqual({ value, status: 'derived' });
    }
  });
});
// throwaway: run by name for Equoria-lvdh1
