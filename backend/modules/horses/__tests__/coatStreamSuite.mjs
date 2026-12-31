/**
 * Coat checks shared by the breed color batch 1 and batch 2 suites.
 *
 * Each suite passes its own hard-coded expected shares; nothing here reads an expectation from the seed under test. Three
 * seeded streams run through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole   the seed as it is;
 *   forced  rare genes made common, so every coat they name is met often;
 *   seal    seal brown loci only, so each of the six shades is a sixth of the stream.
 * A sampled check allows the smaller of its cap and 4.2 sampling deviations of its own share. The shade shares of a
 * color use evenly spaced rolls of one genotype instead, so they carry no sampling error.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import {
  coreLoci,
  generateGenotype,
  genericDefaults,
} from '../services/genotypeGenerationService.mjs';
import {
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, familyShadeNames, getBaseColor } from '../services/coatColorNaming.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { shadeRollsFor } from './leopardShadeRolls.mjs';
import { leopardGroup } from './leopardSpellings.mjs';
import { namedBreedPhenotype, noteWrongCreamName } from './doubleCreamsSold.mjs';

const breedDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'data', 'breeds');
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const shadeSteps = 4200;
const patternFlags = [
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isAppaloosa',
  'isWhite',
  'isBrindle',
];

export const readBreed = name =>
  parseBreedSourceFile(readFileSync(join(breedDir, `${name}.txt`), 'utf8'), `${name}.txt`);

const deviation = (percent, rolls) =>
  Math.sqrt(((percent / 100) * (1 - percent / 100)) / rolls) * 100;
export const shareTolerance = (percent, rolls, cap) =>
  Math.min(cap, sigmas * deviation(percent, rolls));

/** Plain seal brown loci: every horse of the stream is one of the six seal browns. */
export const sealLoci = {
  G_Gray: { 'g/g': 1 },
  LP_LeopardComplex: { 'lp/lp': 1 },
  E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
  A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
  Cr_Cream: { 'n/n': 1 },
  D_Dun: { 'nd2/nd2': 1 },
  Rn_Roan: { 'rn/rn': 1 },
  Ch_Champagne: { 'n/n': 1 },
  Z_Silver: { 'n/n': 1 },
};
const sealNames = ['Standard', 'Dark', 'Light', 'Black', 'Mahogany', 'Chocolate'].map(
  shade => `${shade} Seal Brown`,
);

export function runStream(profile, { rolls, seeds, forced = {} }) {
  const use = { ...profile, alleleWeights: { ...profile.alleleWeights, ...forced } };
  const rng = seededRng(seeds[0]);
  const shadeRng = seededRng(seeds[1]);
  const names = new Map();
  const genotypes = new Map();
  const flags = new Map();
  const wrongCreamNames = new Set();
  let offList = 0;
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const phenotype = calculateBreedPhenotype(genotype, use, shadeRng);
    for (const locus of Object.keys(genotype)) {
      bump(genotypes, `${locus} ${genotype[locus]}`);
      if (!profile.allowedAlleles[locus].includes(genotype[locus])) {
        offList++;
      }
    }
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        bump(flags, flag);
      }
    }
    bump(names, phenotype.isGrey ? 'GREY' : phenotype.colorName);
    noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
  }
  return { rolls, names, genotypes, flags, offList, wrongCreamNames };
}

const percentIn = (map, key, rolls) => ((map.get(key) ?? 0) / rolls) * 100;
/** Every [key, expected percent] whose rolled share is outside its tolerance, with both numbers. */
export const misses = (map, expected, rolls, cap) =>
  expected
    .map(([key, percent]) => [key, percent, percentIn(map, key, rolls)])
    .filter(([, percent, share]) =>
      percent === 0 || percent === 100 // Never and always are exact: there the tolerance is 0.
        ? share !== percent
        : !(Math.abs(share - percent) < shareTolerance(percent, rolls, cap)),
    );

/**
 * The three names that divide the share Leopard had alone (owner ruling Q-DESK-1284 A, Equoria-2kyao), checked together:
 * dividing it may not change what all of them have.
 */
function leopardGroupMisses(names, expected, rolls) {
  const totalOf = rows =>
    rows.filter(([name]) => leopardGroup.includes(name)).reduce((sum, [, value]) => sum + value, 0);
  const together = new Map([['Leopard group', totalOf([...names])]]);
  return misses(together, [['Leopard group', totalOf(expected)]], rolls, shadeCap);
}

const combinations = choices =>
  Object.entries(choices).reduce(
    (list, [locus, pairs]) => list.flatMap(base => pairs.map(pair => ({ ...base, [locus]: pair }))),
    [{}],
  );

const withDoubleCream = pairs =>
  pairs.includes('n/Cr') ? [...new Set([...pairs, 'Cr/Cr'])] : pairs;

/** Every genotype the seed allows, double cream included for a breed with cream (owner q428). */
export const everyAllowedGenotype = profile =>
  combinations(
    Object.fromEntries(
      coreLoci.map(locus => [
        locus,
        locus === 'Cr_Cream'
          ? withDoubleCream(profile.allowedAlleles[locus])
          : profile.allowedAlleles[locus],
      ]),
    ),
  );

const familyOf = new Map(
  Object.entries(familyShadeNames).map(([family, shades]) => [shades.standard, family]),
);

/**
 * Proves absences on the whole allowed list rather than on a sample: every coat name (before the shade roll, gray as one)
 * that any allowed genotype can be, and what Seal Buckskin needs.
 *
 * Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away. All are seal
 * buckskin"; they authorise changing this suite). Old contract: Sealskin was a Seal Buckskin shade. New contract: no
 * shade table has it.
 */
export function describeAllowedCoats(breed, expected) {
  describe(`${breed}: every genotype the seed allows`, () => {
    let profile;
    let named;
    const wrongCreamNames = new Set();

    beforeAll(() => {
      ({ profile } = readBreed(breed));
      named = everyAllowedGenotype(profile).map(genotype => {
        const { colorName, isGrey } = calculatePhenotype(genotype, null);
        noteWrongCreamName(wrongCreamNames, genotype, colorName);
        return [genotype, isGrey ? 'GREY' : (familyOf.get(colorName) ?? colorName)];
      });
    });

    it('can be exactly these coats', () => {
      expect([...new Set(named.map(([, name]) => name))].sort()).toEqual(expected.everyName);
    });

    it('gives a name of two Creams only to a genotype with two Creams, and the right one for its genes', () => {
      expect([...wrongCreamNames]).toEqual([]);
    });

    it('has no Sealskin in any shade table, and Seal Buckskin needs cream', () => {
      const tables = Object.entries(profile.shadeBias).filter(([, shades]) => 'sealskin' in shades);
      expect(tables.map(([color]) => color)).toEqual([]);
      const without = named.filter(
        ([genotype, name]) => name === 'Seal Buckskin' && genotype.Cr_Cream !== 'n/Cr',
      );
      expect(without).toEqual([]);
    });
  });
}

/** Faces, legs and modifiers of new horses, counted; forced loci replace the seed's weights. */
export function rollMarkings(profile, seed, forced = {}, rolls = 100000) {
  const use = { ...profile, alleleWeights: { ...profile.alleleWeights, ...forced } };
  const rng = seededRng(seed);
  const counts = new Map();
  const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const { colorName } = namedBreedPhenotype(genotype, use, rng);
    const { faceMarking, legMarkings, modifiers } = generateMarkings(
      use,
      colorName,
      rng,
      genotype,
      'Mare',
    );
    bump(`face ${faceMarking}`);
    if (legMarkings.frontLeft !== 'none') {
      bump('front left leg');
    }
    if (Object.values(legMarkings).some(marking => marking !== 'none')) {
      bump('any leg');
    }
    for (const [modifier, shows] of Object.entries(modifiers)) {
      if (shows === true) {
        bump(modifier);
      }
    }
  }
  return counts;
}

/** The pairs met at one locus in 400 foals of two parents who both hold `pair` there. */
export function foalPairs(profile, locus, pair, seed) {
  const rng = seededRng(seed);
  const parent = { [locus]: pair };
  const met = new Set();
  for (let i = 0; i < 400; i++) {
    met.add(inheritColorGenotype(parent, parent, profile, rng)[locus]);
  }
  return [...met].sort();
}

/**
 * @param {Object} suite
 * @param {string} suite.breed - seed file name
 * @param {string} suite.bead
 * @param {string} suite.discipline - the breed's default discipline
 * @param {Object} suite.streams - { whole, forced, seal }: rolls, seeds and forced loci
 * @param {Object} suite.expected - hard-coded shares: genotypes, flags, gray, whole, wholeRare, forced, foalOnly, shades
 */
export function describeBreedCoats({ breed, bead, discipline, streams, expected }) {
  describe(`${breed} coat colors (${bead})`, () => {
    let parsed;
    let profile;
    let whole;
    let forced;
    let seal;

    beforeAll(() => {
      parsed = readBreed(breed);
      ({ profile } = parsed);
      whole = runStream(profile, streams.whole);
      forced = runStream(profile, streams.forced);
      seal = runStream(profile, streams.seal);
    }, 400000);

    it('reads its own seed file, and only allowed, non-lethal genotypes roll', () => {
      expect(parsed.name).toBe(breed);
      expect(parsed.defaultTrait).toBe(discipline);
      expect(whole.offList + forced.offList + seal.offList).toBe(0);
      const lethal = Object.entries(profile.allowedAlleles).flatMap(([locus, pairs]) =>
        pairs.filter(pair => isLethalCombination(locus, pair)).map(pair => `${locus} ${pair}`),
      );
      expect(lethal).toEqual([]);
    });

    it('rolls every genotype at its approved share, and no other genotype', () => {
      expect(misses(whole.genotypes, expected.genotypes, whole.rolls, familyCap)).toEqual([]);
      const listed = new Set(expected.genotypes.map(([key]) => key));
      const varied = [...whole.genotypes]
        .filter(([, count]) => count < whole.rolls)
        .map(([key]) => key);
      expect(varied.filter(key => !listed.has(key))).toEqual([]);
    });

    it('shows each pattern at its share, and no pattern the breed lacks', () => {
      expect(misses(whole.flags, expected.flags, whole.rolls, familyCap)).toEqual([]);
      const listed = expected.flags.map(([flag]) => flag);
      expect([...whole.flags.keys()].filter(flag => !listed.includes(flag))).toEqual([]);
    });

    it('rolls gray and every coat of the whole breed at its share, and names no unlisted coat', () => {
      expect(misses(whole.names, [['GREY', expected.gray]], whole.rolls, familyCap)).toEqual([]);
      expect(misses(whole.names, expected.whole, whole.rolls, shadeCap)).toEqual([]);
      expect(leopardGroupMisses(whole.names, expected.whole, whole.rolls)).toEqual([]);
      const listed = new Set([
        'GREY',
        ...expected.whole.map(([name]) => name),
        ...expected.wholeRare,
      ]);
      expect([...whole.names.keys()].filter(name => !listed.has(name))).toEqual([]);
    });

    it('rolls every coat of the forced stream at its share, and names no unlisted coat', () => {
      expect(misses(forced.names, expected.forced, forced.rolls, shadeCap)).toEqual([]);
      expect(leopardGroupMisses(forced.names, expected.forced, forced.rolls)).toEqual([]);
      const listed = new Set(expected.forced.map(([name]) => name));
      expect([...forced.names.keys()].filter(name => !listed.has(name))).toEqual([]);
      // Every coat too rare for a check on the whole breed is checked here.
      expect(expected.wholeRare.filter(name => !listed.has(name))).toEqual([]);
    });

    it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
      expect([whole, forced, seal].flatMap(stream => [...stream.wrongCreamNames])).toEqual([]);
    });

    it('rolls each of the six seal browns at one sixth of the seal browns', () => {
      const sixths = sealNames.map(name => [name, 100 / 6]);
      expect(misses(seal.names, sixths, seal.rolls, shadeCap)).toEqual([]);
      expect([...seal.names.keys()].sort()).toEqual([...sealNames].sort());
    });

    it('checks every seal brown combination the real namer can give this breed', () => {
      const loci = ['Cr_Cream', 'D_Dun', 'Ch_Champagne', 'Z_Silver', 'Rn_Roan'];
      const allowed = Object.fromEntries(loci.map(locus => [locus, profile.allowedAlleles[locus]]));
      // Two cream carriers can have a double cream foal, listed or not (owner q428). A breed without cream has none.
      const choices = {
        ...allowed,
        Cr_Cream: withDoubleCream(allowed.Cr_Cream),
        A_Agouti: ['At/a', 'At/At'],
      };
      const wrongCreamNames = new Set();
      const named = combinations(choices).map(pairs => {
        const genotype = { ...genericDefaults, E_Extension: 'E/e', ...pairs };
        expect(getBaseColor(genotype)).toBe('sealBrown');
        const name = dilutedColorName(genotype, genotype.Rn_Roan === 'Rn/rn');
        noteWrongCreamName(wrongCreamNames, genotype, name);
        return name;
      });
      expect([...wrongCreamNames]).toEqual([]);
      const checked = new Set([...expected.forced.map(([name]) => name), ...expected.foalOnly]);
      expect(
        [...new Set(named)].filter(name => name !== 'Seal Brown' && !checked.has(name)),
      ).toEqual([]);
    });

    it.each(expected.shades)(
      'rolls the %s shades at their weights, within 0.15 points of the color',
      (color, loci, split) => {
        const genotype = { ...genericDefaults, ...loci };
        const counts = new Map();
        const rollsAt = shadeRollsFor(color, genotype, profile);
        for (let i = 0; i < shadeSteps; i++) {
          const { colorName, shade } = namedBreedPhenotype(
            genotype,
            profile,
            rollsAt((i + 0.5) / shadeSteps),
          );
          const key = shade === 'standard' ? colorName : `${colorName} / ${shade}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        expect([...counts.keys()].sort()).toEqual(Object.keys(split).sort());
        const off = Object.entries(split).filter(
          ([key, percent]) => Math.abs(percentIn(counts, key, shadeSteps) - percent) >= shadeCap,
        );
        expect([color, off]).toEqual([color, []]);
      },
    );

    it('has a shade check for every shade table of the seed, and one for every color only a foal can be', () => {
      const checked = expected.shades.map(([color]) => color);
      expect([...checked].sort()).toEqual(Object.keys(profile.shadeBias).sort());
      expect(expected.foalOnly.filter(color => !checked.includes(color))).toEqual([]);
    });

    it('would fail if any weight behind a sampled check were halved or doubled', () => {
      const loose = [
        ...expected.genotypes.map(row => [...row, whole.rolls, familyCap]),
        ...expected.flags.map(row => [...row, whole.rolls, familyCap]),
        ...expected.whole.map(row => [...row, whole.rolls, shadeCap]),
        ...expected.forced.map(row => [...row, forced.rolls, shadeCap]),
      ].filter(
        ([, percent, rolls, cap]) =>
          percent > 0 && percent / 2 <= shareTolerance(percent, rolls, cap),
      );
      expect(loose).toEqual([]);
    });

    it('keeps every tolerance at 4 sampling deviations or more', () => {
      const tight = [
        ...expected.genotypes.map(row => [...row, whole.rolls, familyCap]),
        ...expected.flags.map(row => [...row, whole.rolls, familyCap]),
        ['GREY', expected.gray, whole.rolls, familyCap],
        ...expected.whole.map(row => [...row, whole.rolls, shadeCap]),
        ...expected.forced.map(row => [...row, forced.rolls, shadeCap]),
        ['one sixth', 100 / 6, seal.rolls, shadeCap],
      ].filter(
        ([, percent, rolls, cap]) =>
          percent > 0 && shareTolerance(percent, rolls, cap) < 4 * deviation(percent, rolls),
      );
      expect(tight).toEqual([]);
    });
  });
}
