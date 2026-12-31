/**
 * Tori horse coat colors on forced streams (Equoria-3i8kk): the Cream coats, the six seal brown shades and the shade
 * split inside Palomino and inside Buckskin. The whole-breed shares, the seed weights and the ruling history are in
 * toriHorseCoatColors.test.mjs. Each stream forces only the named loci (cream n/Cr; seal E/E At/a n/n; palomino e/e
 * n/Cr; buckskin E/E A/A n/Cr) and keeps every other weight the seed's.
 *
 * The Palomino and Buckskin streams hold one family each, so their shade tolerance is in points of that family. The
 * shade is rolled from the phenotype random function whatever the genotype is, so those two streams draw a pool of
 * genotypes once and roll one shade per horse over it: the rolls stay independent and the sampling deviation is that of
 * the roll count.
 *
 * Coverage table (columns as in toriHorseCoatColors.test.mjs):
 *   stream   | check                 | share % |   rolls | tol  | sd x | worst
 *   cream    | palomino light        |      18 | 1350000 | 0.15 |  4.5 | 0.0599
 *   cream    | palomino golden       |      24 | 1350000 | 0.15 |  4.1 | 0.0542
 *   cream    | palomino dark         |      18 | 1350000 | 0.15 |  4.5 | 0.0456
 *   cream    | buckskin buttermilk   |    7.68 | 1350000 | 0.15 |  6.5 | 0.0341
 *   cream    | buckskin golden       |   10.24 | 1350000 | 0.15 |  5.7 | 0.0421
 *   cream    | buckskin classic      |    7.68 | 1350000 | 0.15 |  6.5 | 0.0684
 *   cream    | Seal Buckskin         |     4.4 | 1350000 | 0.15 |  8.5 | 0.0299
 *   cream    | Smoky Black           |      10 | 1350000 | 0.15 |  5.8 | 0.0181
 *   seal     | Standard Seal Brown   | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   seal     | Dark Seal Brown       | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   seal     | Light Seal Brown      | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   seal     | Black Seal Brown      | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   seal     | Mahogany Seal Brown   | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   seal     | Chocolate Seal Brown  | 16.6667 | 1000000 | 0.15 |  4.0 |
 *   palomino | light (of Palomino)   |      30 | 1800000 | 0.15 |  4.4 | 0.0270
 *   palomino | golden (of Palomino)  |      40 | 1800000 | 0.15 |  4.1 | 0.0577
 *   palomino | dark (of Palomino)    |      30 | 1800000 | 0.15 |  4.4 | 0.0635
 *   buckskin | buttermilk (of Buck.)  |      30 | 1800000 | 0.15 |  4.4 | 0.0343
 *   buckskin | golden (of Buckskin)  |      40 | 1800000 | 0.15 |  4.1 | 0.0233
 *   buckskin | classic (of Buckskin) |      30 | 1800000 | 0.15 |  4.4 | 0.0567
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * The Cream stream now rolls every palomino and buckskin shade, Wild Buckskin and Sealskin. The six seal brown rows hold
 * the new shares; every other row was measured before these rulings.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two splash genes are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: no horse of any stream has two copies of Splash White 1. New contract: 0.1 in 100
 * have, checked on the two large streams (the two pools of 5,000 genotypes are too small for a share). Two Creams are
 * sold too; the forced Cream streams still force one copy, so their names stay.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  allowedListGaps,
  countName,
  differingDraws,
  loadToriSeed,
  misses,
  newPatternTally,
  notePatterns,
  rollStream,
  sdOfShare,
  streamProfile,
} from './toriHorseStreams.mjs';
import { namedBreedPhenotype } from './doubleCreamsSold.mjs';

const creamRolls = 1350000;
const sealRolls = 1000000;
const familyShadeRolls = 1800000;
const poolSize = 5000;
const sameDrawRolls = 5000;

const forcedLoci = {
  cream: { Cr_Cream: { 'n/Cr': 1 } },
  seal: { E_Extension: { 'E/E': 1 }, A_Agouti: { 'At/a': 1 }, Cr_Cream: { 'n/n': 1 } },
  palomino: { E_Extension: { 'e/e': 1 }, Cr_Cream: { 'n/Cr': 1 } },
  buckskin: { E_Extension: { 'E/E': 1 }, A_Agouti: { 'A/A': 1 }, Cr_Cream: { 'n/Cr': 1 } },
};

const palomino = {
  classic: ['Classic Palomino'],
  golden: ['Golden Palomino'],
  light: ['Light Palomino'],
  dark: ['Dark Palomino'],
  chocolate: ['Chocolate Palomino'],
  isabella: ['Isabella Palomino'],
};
const buckskin = {
  buttermilk: ['Buttermilk Buckskin'],
  golden: ['Golden Buckskin'],
  classic: ['Classic Buckskin'],
  copper: ['Copper Buckskin'],
};
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const creamChecks = [
  ['palomino classic', 21, 0.15],
  ['palomino golden', 15, 0.15],
  ['palomino light', 9, 0.15],
  ['palomino dark', 7.2, 0.15],
  ['palomino chocolate', 4.8, 0.15],
  ['palomino isabella', 3, 0.15],
  ['buckskin classic', 11.4192, 0.15],
  ['buckskin golden', 7.1053, 0.15],
  ['buckskin buttermilk', 4.3139, 0.15],
  ['buckskin copper', 2.5376, 0.15],
  ['Wild Buckskin', 0.224, 0.03],
  ['Seal Buckskin', 4.4, 0.15],
  ['Smoky Black', 10, 0.15],
];
const sealChecks = sealBrownNames.map(name => [name, 100 / 6, 0.15]);
// Shares inside one color family, on that family's own stream.
const palominoShadeChecks = [
  ['Classic Palomino', 35, 0.15],
  ['Golden Palomino', 25, 0.15],
  ['Light Palomino', 15, 0.15],
  ['Dark Palomino', 12, 0.15],
  ['Chocolate Palomino', 8, 0.15],
  ['Isabella Palomino', 5, 0.15],
];
const buckskinShadeChecks = [
  ['Classic Buckskin', 45, 0.15],
  ['Golden Buckskin', 28, 0.15],
  ['Buttermilk Buckskin', 17, 0.15],
  ['Copper Buckskin', 10, 0.15],
];
// Horses with two splash genes, on the streams large enough for a share.
const largeRolls = { cream: creamRolls, seal: sealRolls };
const twoSplashChecks = [
  ['cream', 0.1, 0.013],
  ['seal', 0.1, 0.013],
];
const namesOf = family => Object.values(family).flat();
const creamNames = [...namesOf(palomino), ...namesOf(buckskin), 'Wild Buckskin', 'Seal Buckskin', 'Smoky Black'];
const creamNamesByLabel = {
  ...Object.fromEntries(
    Object.entries({ palomino, buckskin }).flatMap(([family, shades]) =>
      Object.entries(shades).map(([shade, names]) => [`${family} ${shade}`, names]),
    ),
  ),
  'Wild Buckskin': ['Wild Buckskin'],
  'Seal Buckskin': ['Seal Buckskin'],
  'Smoky Black': ['Smoky Black'],
};

describe('Tori horse coat colors on forced streams (Equoria-3i8kk)', () => {
  let profile;
  const counts = { cream: new Map(), seal: new Map(), palomino: new Map(), buckskin: new Map() };
  const patterns = Object.fromEntries(Object.keys(forcedLoci).map(stream => [stream, newPatternTally()]));

  const rollShades = (stream, seed) => {
    const drawn = streamProfile(profile, forcedLoci[stream]);
    const rng = seededRng(seed);
    const pool = Array.from({ length: poolSize }, () => generateGenotype(drawn, rng));
    const phenotypeRng = seededRng(seed + 1);
    for (let i = 0; i < familyShadeRolls; i++) {
      const genotype = pool[i % poolSize];
      const phenotype = namedBreedPhenotype(genotype, profile, phenotypeRng);
      countName(counts[stream], phenotype.colorName);
      notePatterns(patterns[stream], genotype, phenotype);
    }
  };

  beforeAll(() => {
    ({ profile } = loadToriSeed());
    for (const [stream, rolls, seed] of [
      ['cream', creamRolls, 20261243],
      ['seal', sealRolls, 20261245],
    ]) {
      rollStream({
        profile,
        weights: forcedLoci[stream],
        rolls,
        seed,
        counts: counts[stream],
        tally: patterns[stream],
      });
    }
    rollShades('palomino', 20261251);
    rollShades('buckskin', 20261253);
  }, 240000);

  const percent = (stream, names, rolls) =>
    (names.reduce((sum, name) => sum + (counts[stream].get(name) ?? 0), 0) / rolls) * 100;

  it('draws the same genotypes without the allowed lists as with them', () => {
    for (const [stream, weights] of Object.entries(forcedLoci)) {
      expect([stream, allowedListGaps(profile, weights)]).toEqual([stream, []]);
      expect([stream, differingDraws(profile, weights, 20261255, sameDrawRolls)]).toEqual([stream, 0]);
    }
  });

  it('rolls only the expected coat names and no grey, roan or other pattern, on every stream', () => {
    for (const [stream, { flags }] of Object.entries(patterns)) {
      expect([stream, [...flags]]).toEqual([stream, []]);
    }
    expect([...counts.cream.keys()].filter(name => !creamNames.includes(name))).toEqual([]);
    expect([...counts.seal.keys()].filter(name => !sealBrownNames.includes(name))).toEqual([]);
  });

  it('shows Splash White on exactly the SW1 carriers, with one copy or two, on every stream', () => {
    for (const [stream, { carriers, homozygous, splashMismatches }] of Object.entries(patterns)) {
      expect([stream, carriers > homozygous, splashMismatches]).toEqual([stream, true, 0]);
    }
    expect(misses(twoSplashChecks, stream => (patterns[stream].homozygous / largeRolls[stream]) * 100)).toEqual([]);
  });

  it('rolls every Cream coat at its share inside the forced Cream stream, Seal Buckskin included', () => {
    expect(misses(creamChecks, label => percent('cream', creamNamesByLabel[label], creamRolls))).toEqual([]);
  });

  it('rolls each of the six seal brown shades at one sixth inside the forced seal brown stream', () => {
    expect(misses(sealChecks, name => percent('seal', [name], sealRolls))).toEqual([]);
  });

  it('splits Palomino and Buckskin into their shades at the seed shares within each family', () => {
    for (const [stream, checks] of [
      ['palomino', palominoShadeChecks],
      ['buckskin', buckskinShadeChecks],
    ]) {
      expect([...counts[stream].keys()].sort()).toEqual(checks.map(([name]) => name).sort());
      expect(misses(checks, name => percent(stream, [name], familyShadeRolls))).toEqual([]);
    }
  });

  it('sizes every check at 4 sampling deviations or more and below half its own share', () => {
    const rows = [
      ...creamChecks.map(check => [...check, creamRolls]),
      ...sealChecks.map(check => [...check, sealRolls]),
      ...twoSplashChecks.map(check => [...check, largeRolls[check[0]]]),
      ...palominoShadeChecks.map(check => [...check, familyShadeRolls]),
      ...buckskinShadeChecks.map(check => [...check, familyShadeRolls]),
    ];
    expect(rows).toHaveLength(31);
    expect(rows.filter(([, share, tolerance, rolls]) => tolerance / sdOfShare(share, rolls) < 4)).toEqual([]);
    expect(rows.filter(([, share, tolerance]) => tolerance >= share / 2)).toEqual([]);
  });
});
