/**
 * Equoria-nh9na: how strongly a horse's own splashed white variants add to its hidden face
 * and leg white. The table is a game choice, approved with its sources before any code; a
 * splash of unknown type stays as it was. The effect is a likelihood, never a certainty
 * (Q-DESK-591 A), and a value that is saved can always be read back.
 *
 * No test ranks one single variant against another: the table may change with better
 * evidence. Real code, seeded random sources, no database.
 */

import { describe, it, expect, jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import { splashMarkingStrength } from '../services/splashMarkingStrength.mjs';
import {
  ordinaryWhitePatternFacts,
  ordinaryWhitePatternShifts,
  saveWhiteLeftOutOfFit,
} from '../services/appearanceMarkingModel.mjs';
import {
  builders,
  freeBuilders,
  legNames,
  listedSeeds,
  plainMarks,
  regions,
  usable,
  whiteMarks,
  withSplash,
  wordsOf,
} from './splashWhiteTestUtils.mjs';

/** Every row of the approved table, written out: pair, face, legs. */
const strengthTable = [
  ['SW1/n', 1, 1],
  ['SW2/n', 1, 1],
  ['SW3/n', 1.3, 1.3],
  ['SW4/n', 1, 1],
  ['SW5/n', 1, 1],
  ['SW6/n', 1, 1],
  ['SW7/n', 1, 1],
  ['SW8/n', 1, 1],
  ['SW9/n', 1, 1],
  ['SW10/n', 1, 1],
  ['SW/n', 1, 1],
  ['SW/SW', 1, 1],
  ['SW/SW1', 1, 1],
  ['SW/SW3', 1.3, 1.3],
  ['SW1/SW1', 2.5, 3],
  ['SW2/SW2', 3, 4],
  ['SW1/SW3', 3, 4],
  ['SW1/SW5', 3, 4],
  ['SW1/SW6', 3, 4],
  ['SW1/SW7', 3, 4],
  ['SW1/SW2', 1.5, 1.5],
  ['SW1/SW4', 1.5, 1.5],
  ['SW1/SW10', 1.5, 1.5],
  ['SW2/SW3', 1.8, 1.8],
  ['SW3/SW4', 1.8, 1.8],
  ['SW2/SW5', 1.5, 1.5],
  ['SW8/SW10', 1.5, 1.5],
];

const swapped = pair => pair.split('/').reverse().join('/');
const blocksOf = (builder, seeds, input) =>
  seeds.map(seed => usable(builders[builder]({ seed, ...input })).ordinaryWhite);

describe('the strength of a splash pair', () => {
  it.each(strengthTable)('%s', (pair, face, legs) => {
    for (const written of [pair, swapped(pair)]) {
      const strength = splashMarkingStrength(written);
      expect(Object.keys(strength).sort()).toEqual(['face', 'legs']);
      expect(strength.face).toBeCloseTo(face, 10);
      expect(strength.legs).toBeCloseTo(legs, 10);
    }
  });

  it.each([
    ['n/n'],
    [undefined],
    [null],
    [''],
    [42],
    [{}],
    ['SW1'],
    ['SW1/SW3/n'],
    ['SW99/n'],
    ['SW99/SW3'],
    ['toString/n'],
  ])('none or unreadable (%p) stays at one', pair => {
    expect(splashMarkingStrength(pair)).toEqual({ face: 1, legs: 1 });
  });
});

describe('the strength reaches the saved white', () => {
  const single = Object.fromEntries(
    freeBuilders.map(builder => [builder, blocksOf(builder, listedSeeds(25), { colorGenotype: withSplash('SW1/n') })]),
  );

  it.each(strengthTable)('%s: the splash part is that many times the SW1 part', (pair, face, legs) => {
    for (const builder of freeBuilders) {
      const blocks = blocksOf(builder, listedSeeds(25), { colorGenotype: withSplash(pair) });
      blocks.forEach((block, i) => {
        for (const region of regions) {
          const expected = single[builder][i].patternShifts[region] * (region === 'face' ? face : legs);
          expect(expected).toBeLessThan(12);
          expect(Math.abs(block.patternShifts[region] - expected)).toBeLessThan(0.0003);
        }
      });
    }
  });

  it('the pair never moves a random draw: the genes drawn after splash keep their effect', () => {
    const others = { SB1_Sabino1: 'SB1/n', W_DominantWhite: 'W5/w' };
    const shiftsFor = (seed, genes) =>
      ordinaryWhitePatternShifts({
        seed,
        facts: ordinaryWhitePatternFacts(genes),
        splashStrength: splashMarkingStrength(genes.SW_SplashWhite),
      });
    for (const seed of listedSeeds(40).map(String)) {
      const alone = shiftsFor(seed, others);
      for (const [pair] of strengthTable) {
        const both = shiftsFor(seed, withSplash(pair, others));
        const splash = shiftsFor(seed, withSplash(pair));
        for (const region of regions) {
          expect(Math.abs(both[region] - splash[region] - alone[region])).toBeLessThan(0.0002);
        }
      }
    }
  });

  // The pattern step draws from a source of its own, opened by hashing its purpose and the
  // horse's seed. Only watched here: every hash is still the real one.
  it.each(Object.keys(builders))('%s: the pattern draws are made once for each seed it tries', builder => {
    const hashed = jest.spyOn(Object.getPrototypeOf(createHash('sha256')), 'update');
    try {
      const fits = [plainMarks, whiteMarks];
      for (const marks of builder === 'oldHorse' ? fits : [undefined, ...fits]) {
        for (const pair of [undefined, 'SW1/n', 'SW1/SW3']) {
          for (const seed of listedSeeds(10)) {
            hashed.mockClear();
            const { development } = usable(builders[builder]({ seed, colorGenotype: withSplash(pair), marks }));
            const opened = hashed.mock.calls
              .map(([text]) => String(text))
              .filter(text => text.includes(':patternExpressivity:'));
            expect(opened.at(-1)).toContain(development.seed);
            expect(new Set(opened).size).toBe(opened.length);
          }
        }
      }
    } finally {
      hashed.mockRestore();
    }
  });
});

/**
 * Saved from master d48eb25e1 before the change: 40 seeds for each builder, beside no other
 * white gene and beside W20, tobiano and sabino.
 */
describe('what stays exactly as it was', () => {
  const beside = { W_DominantWhite: 'W20/w', TO_Tobiano: 'TO/to', SB1_Sabino1: 'SB1/n' };
  const digest = builds => createHash('sha256').update(JSON.stringify(builds)).digest('hex').slice(0, 24);

  it.each([
    ['storeHorse', undefined, 'ade7dbd57c5cef31fa895cdd', 'd88b18200ea2fc71ae51ffe1'],
    ['foal', undefined, '5275c03ff18da09da4851da2', '9f202f853007f8f87911e9ed'],
    ['lateFoal', undefined, 'bf01b17d8e82627825504ad0', '3a4b3a21d22e6ad3ed066ea8'],
    ['storeHorse', 'SW1/n', '0315abddbc6740f2788ae6e7', 'c0ec6f36929a4479d6bc733e'],
    ['foal', 'SW1/n', '4057a63d14062c8636479543', 'fa113b58237a8d3a6d987631'],
    ['lateFoal', 'SW1/n', 'ee28abbde225029b9fa8a689', 'de2a18d95284e3a307a4b1fc'],
    ['storeHorse', 'SW/n', '0315abddbc6740f2788ae6e7', 'c0ec6f36929a4479d6bc733e'],
    ['foal', 'SW/n', '4057a63d14062c8636479543', 'fa113b58237a8d3a6d987631'],
    ['lateFoal', 'SW/n', 'ee28abbde225029b9fa8a689', 'de2a18d95284e3a307a4b1fc'],
  ])('a free draw: %s, splash %s', (builder, pair, alone, besideOthers) => {
    const digestFor = others =>
      digest(listedSeeds(40).map(seed => usable(builders[builder]({ seed, colorGenotype: withSplash(pair, others) }))));
    expect(digestFor({})).toBe(alone);
    expect(digestFor(beside)).toBe(besideOthers);
  });

  // Old contract: beside W20, tobiano and sabino too, a fitted horse is what it was. New: beside
  // W20 only, because tobiano and sabino are left out of the fit like splash (Q-DESK-1328;
  // storeHorsePatternWhite holds them to their twins). The W20 values are from master e19caaa83.
  it.each([
    ['storeHorse', 'f5a78d62add60cb5f7729283', '5f76a2ba44120cc8c23fe2c6'],
    ['foal', 'd09585b921dcdc0ad2f2c514', 'fc93602d43765f1cdd3b400a'],
    ['lateFoal', '331c55bd8063ab8a8729441b', '94125467e9849077d8f1d142'],
    ['oldHorse', 'efca6fb2451fded152f2c62b', '9b671372c0f60433e844df80'],
  ])('fitted to its marks, no splash: %s', (builder, alone, besideW20) => {
    const digestFor = colorGenotype =>
      digest(
        listedSeeds(40).flatMap(seed =>
          [plainMarks, whiteMarks].map(marks => usable(builders[builder]({ seed, colorGenotype, marks }))),
        ),
      );
    expect(digestFor({})).toBe(alone);
    expect(digestFor({ W_DominantWhite: 'W20/w' })).toBe(besideW20);
  });

  // Their inherited part, own part and mask details change on purpose (splashInheritedWhite).
  it.each(Object.keys(builders))('fitted with one splash gene, the marking words: %s', builder => {
    for (const seed of listedSeeds(40)) {
      for (const pair of ['SW1/n', 'SW/n']) {
        for (const marks of [plainMarks, whiteMarks]) {
          const { development } = usable(builders[builder]({ seed, colorGenotype: withSplash(pair), marks }));
          expect(wordsOf(development)).toEqual(marks);
        }
      }
    }
  });
});

describe('a horse’s own white: more of it, never a certainty', () => {
  const wordsFor = (pair, count) =>
    listedSeeds(count).map(seed =>
      wordsOf(usable(builders.storeHorse({ seed, colorGenotype: withSplash(pair) })).development),
    );
  const faceShare = words => words.filter(({ faceMarking }) => faceMarking !== 'none').length / words.length;
  const legShare = words =>
    words.flatMap(({ legMarkings }) => Object.values(legMarkings)).filter(word => word !== 'none').length /
    (words.length * legNames.length);

  it('two splash genes show more face and leg white than one, and one more than none', () => {
    const [none, one, two] = [undefined, 'SW1/n', 'SW1/SW3'].map(pair => wordsFor(pair, 600));
    for (const share of [faceShare, legShare]) {
      expect(share(one)).toBeGreaterThan(share(none) + 0.1);
      expect(share(two)).toBeGreaterThan(share(one) + 0.1);
    }
  });

  it.each(['SW1/SW3', 'SW2/SW2'])('%s: some horse still has a plain face and some a plain leg', pair => {
    const words = wordsFor(pair, 600);
    expect(faceShare(words)).toBeLessThan(1);
    expect(legShare(words)).toBeLessThan(1);
  });
});

describe('a saved value never goes past its limit', () => {
  const large = (id, fact) => ({
    id,
    fact,
    face: { meanShift: 9, sd: 0.1 },
    legs: { meanShift: 9, sd: 0.1 },
    enabledByDefault: true,
  });
  const byRegion = value => Object.fromEntries(regions.map(region => [region, value]));
  const sumOf = values =>
    Object.fromEntries(
      regions.map(region => [
        region,
        values.breedingValues[region] + values.residuals[region] + values.patternShifts[region],
      ]),
    );

  it('the white of all genes together is cut at the limit in every region', () => {
    const covariates = [large('tobiano', 'tobiano'), large('splashWhite', 'splash')];
    for (const facts of [{ splash: true }, { tobiano: true, splash: true }]) {
      const splashStrength = facts.tobiano ? undefined : { face: 2, legs: 2 };
      expect(ordinaryWhitePatternShifts({ seed: 'cut', facts, covariates, splashStrength })).toEqual(byRegion(12));
    }
    expect(ordinaryWhitePatternShifts({ seed: 'cut', facts: { splash: true }, covariates }).face).toBeLessThan(12);
  });

  it('white the marks did not know comes off the own part, the inherited part is untouched', () => {
    const fitted = {
      breedingValues: byRegion(-0.2),
      residuals: byRegion(0.2),
      patternShifts: byRegion(0),
    };
    expect(saveWhiteLeftOutOfFit(fitted, byRegion(0.9))).toEqual({
      breedingValues: byRegion(-0.2),
      residuals: byRegion(-0.7),
      patternShifts: byRegion(0.9),
    });
    // The sum the masks are drawn from is the fit's own, exactly zero.
    expect(sumOf(fitted)).toEqual(byRegion(0));
  });

  it('no more comes off than keeps the own part inside the limit, and the parts still add up', () => {
    for (const own of [-12, -11.5, -3.2468, 0, 7.7531]) {
      for (const [before, whole] of [
        [0, 12],
        [1.2345, 12],
        [0.5, 0.5],
        [2, 5.4321],
      ]) {
        const fitted = {
          breedingValues: byRegion(0.1234),
          residuals: byRegion(own),
          patternShifts: byRegion(before),
        };
        const saved = saveWhiteLeftOutOfFit(fitted, byRegion(whole));
        expect(saved.breedingValues).toEqual(fitted.breedingValues);
        for (const region of regions) {
          expect(saved.residuals[region]).toBeCloseTo(Math.max(-12, own - (whole - before)), 4);
          expect(saved.residuals[region]).toBeGreaterThanOrEqual(-12);
          expect(sumOf(saved)[region]).toBeCloseTo(sumOf(fitted)[region], 6);
        }
      }
    }
  });
});
