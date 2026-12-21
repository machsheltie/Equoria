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
 * over 6 seed sets (the committed one and 5 offsets, scratch run of this file's own code):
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
 *   cream    | palomino light        |      18 | 1350000 | 0.15 |  4.5 | 0.0599
 *   cream    | palomino golden       |      24 | 1350000 | 0.15 |  4.1 | 0.0542
 *   cream    | palomino dark         |      18 | 1350000 | 0.15 |  4.5 | 0.0456
 *   cream    | buckskin buttermilk   |    7.68 | 1350000 | 0.15 |  6.5 | 0.0341
 *   cream    | buckskin golden       |   10.24 | 1350000 | 0.15 |  5.7 | 0.0421
 *   cream    | buckskin classic      |    7.68 | 1350000 | 0.15 |  6.5 | 0.0684
 *   cream    | Seal Buckskin         |     4.4 | 1350000 | 0.15 |  8.5 | 0.0299
 *   cream    | Smoky Black           |      10 | 1350000 | 0.15 |  5.8 | 0.0181
 *   seal     | Standard Seal Brown   | 14.2857 |  900000 | 0.15 |  4.1 | 0.0606
 *   seal     | Dark Seal Brown       | 14.2857 |  900000 | 0.15 |  4.1 | 0.0834
 *   seal     | Light Seal Brown      | 14.2857 |  900000 | 0.15 |  4.1 | 0.0672
 *   seal     | Sealskin              | 14.2857 |  900000 | 0.15 |  4.1 | 0.0567
 *   seal     | Black Seal Brown      | 14.2857 |  900000 | 0.15 |  4.1 | 0.0540
 *   seal     | Mahogany Seal Brown   | 14.2857 |  900000 | 0.15 |  4.1 | 0.0782
 *   seal     | Chocolate Seal Brown  | 14.2857 |  900000 | 0.15 |  4.1 | 0.0784
 *   modifier | sooty                 |      15 | 1200000 | 0.15 |  4.6 | 0.0570
 *   modifier | pangare               |       6 | 1200000 | 0.15 |  6.9 | 0.0566
 *   modifier | flaxen                |      20 | 1200000 | 0.15 |  4.1 | 0.0727
 * Rabicano: 40000 whole-breed markings, exactly 0 (old 0.04 gives about 1600). Cream and seal streams are forced (n/Cr;
 * E/E At/a n/n) with every other weight the seed's.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Tori horse.txt', import.meta.url);
const wholeRolls = 1800000;
const creamRolls = 1350000;
const sealRolls = 900000;
const modifierRolls = 1200000;
const markingRolls = 40000;

const chestnut = {
  light: ['Light Chestnut'],
  medium: ['Red Chestnut'],
  dark: ['Dark Chestnut', 'Liver Chestnut'],
};
const bay = { standard: ['Standard Bay'], golden: ['Golden Bay'], mahogany: ['Mahogany Bay'] };
const black = { nonfading: ['Nonfading Black'], fading: ['Fading Black'] };
const palomino = { light: ['Light Palomino'], golden: ['Golden Palomino'], dark: ['Dark Palomino'] };
const buckskin = { buttermilk: ['Buttermilk Buckskin'], golden: ['Golden Buckskin'], classic: ['Classic Buckskin'] };
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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
  ['Seal Buckskin', 0.308, 0.15],
  ['black family', 9.3, 0.15],
  ['Smoky Black', 0.7, 0.15],
  ['cream carriers', 7, 0.1],
  ['splash carriers', 0.5, 0.05],
  ['chestnut light', 16.74, 0.15],
  ['chestnut medium', 22.32, 0.15],
  ['chestnut dark', 16.74, 0.15],
  ['bay standard', 9.5232, 0.15],
  ['bay golden', 7.1424, 0.15],
  ['bay mahogany', 7.1424, 0.15],
  ['black nonfading', 4.65, 0.15],
  ['black fading', 4.65, 0.15],
];
const creamChecks = [
  ['palomino light', 18, 0.15],
  ['palomino golden', 24, 0.15],
  ['palomino dark', 18, 0.15],
  ['buckskin buttermilk', 7.68, 0.15],
  ['buckskin golden', 10.24, 0.15],
  ['buckskin classic', 7.68, 0.15],
  ['Seal Buckskin', 4.4, 0.15],
  ['Smoky Black', 10, 0.15],
];
const sealChecks = sealBrownNames.map(name => [name, 100 / 7, 0.15]);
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
  A_Agouti: { 'a/a': 0.25, 'A/a': 0.4, 'A/A': 0.16, 'A/At': 0.08, 'At/At': 0.01, 'At/a': 0.1 },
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
  const cream = new Map();
  const seal = new Map();
  const flags = new Set();
  let splashCarriers = 0;
  let splashHomozygous = 0;
  let creamCarriers = 0;
  let rabicanoFlags = 0;
  let rabicanoHorses = 0;
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0 };

  const roll = (source, streamProfile, rolls, seed, counts, onHorse) => {
    const rng = seededRng(seed);
    const phenotypeRng = seededRng(seed + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(streamProfile, rng);
      const phenotype = calculateBreedPhenotype(genotype, source, phenotypeRng);
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      onHorse?.(genotype, phenotype);
    }
  };

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Tori horse.txt'));
    roll(profile, profile, wholeRolls, 20261241, whole, (genotype, phenotype) => {
      const copies = genotype.SW_SplashWhite.split('/').filter(allele => allele === 'SW1').length;
      splashCarriers += copies > 0 ? 1 : 0;
      splashHomozygous += copies > 1 ? 1 : 0;
      creamCarriers += genotype.Cr_Cream === 'n/Cr' ? 1 : 0;
      for (const flag of [
        'isGrey',
        'isRoan',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'isBrindle',
        'hasTobiano',
        'isAppaloosa',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    });

    // Forced streams: the seed's real profile with only the named loci replaced, so every other weight is the seed's.
    const forced = weights => ({ ...profile, alleleWeights: { ...profile.alleleWeights, ...weights } });
    roll(profile, forced({ Cr_Cream: { 'n/Cr': 1 } }), creamRolls, 20261243, cream);
    roll(
      profile,
      forced({ E_Extension: { 'E/E': 1 }, A_Agouti: { 'At/a': 1 }, Cr_Cream: { 'n/n': 1 } }),
      sealRolls,
      20261245,
      seal,
    );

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
  }, 300000);

  const percent = (counts, rolls, label) =>
    (namesByLabel[label].reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const misses = (checks, measure) =>
    checks
      .map(([label, target, tolerance]) => ({ label, target, value: measure(label), tolerance }))
      .filter(({ target, value, tolerance }) => !(Math.abs(value - target) <= tolerance));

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
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a']);
    expect(Object.keys(profile.allowedAlleles).sort()).toEqual(Object.keys(expectedWeights).sort());
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.2, pangare: 0.06, rabicano: 0 });
    expect(profile.markingBias).toEqual({
      face: { none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 },
      legsGeneralProbability: 0.35,
      legSpecificProbabilities: { coronet: 0.28, pastern: 0.27, sock: 0.25, stocking: 0.2 },
      maxLegsMarked: 4,
    });
  });

  it('rolls only the expected coat names and no grey, roan or other pattern, on every stream', () => {
    expect([...flags]).toEqual([]);
    for (const counts of [whole, cream, seal]) {
      expect([...counts.keys()].filter(name => !allNames.includes(name))).toEqual([]);
    }
  });

  it('rolls every whole-breed family, shade and carrier share', () => {
    const carriers = {
      'cream carriers': (creamCarriers / wholeRolls) * 100,
      'splash carriers': (splashCarriers / wholeRolls) * 100,
    };
    expect(misses(wholeChecks, label => carriers[label] ?? percent(whole, wholeRolls, label))).toEqual([]);
    expect(splashHomozygous).toBe(0);
  });

  it('rolls every Cream coat at its share inside the forced Cream stream, Seal Buckskin included', () => {
    expect(misses(creamChecks, label => percent(cream, creamRolls, label))).toEqual([]);
  });

  it('rolls each of the seven seal brown shades at one seventh inside the forced seal brown stream', () => {
    expect(misses(sealChecks, label => percent(seal, sealRolls, label))).toEqual([]);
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
      ...creamChecks.map(check => [...check, creamRolls]),
      ...sealChecks.map(check => [...check, sealRolls]),
      ...modifierChecks.map(check => [...check, modifierRolls]),
    ];
    expect(rows).toHaveLength(36);
    const sd = (share, rolls) => Math.sqrt(((share / 100) * (1 - share / 100)) / rolls) * 100;
    expect(rows.filter(([, share, tolerance, rolls]) => tolerance / sd(share, rolls) < 4)).toEqual([]);
    expect(rows.filter(([, share, tolerance]) => tolerance >= share / 2)).toEqual([]);
  });

  it('leaves the derived appearance tendency means as the rule computes them', () => {
    const expected = { bayBlackDistribution: 544, sooty: 396, pangare: 345, flaxen: 416 };
    expect(ruleComputedMeans(profile)).toEqual(expected);
    for (const [trait, value] of Object.entries(expected)) {
      expect(profile.appearanceTendencyMeans[trait]).toEqual({ value, status: 'derived' });
    }
  });
});
